"""연관 신고 연결 성능 평가 (가상 데이터 정답 라벨 기준)

    docker compose exec api python -m seed.evaluate          # 현재 클러스터 결과 평가 + 규칙 단독 비교
    docker compose exec api python -m seed.evaluate --rule   # 규칙 단독 임계값 스윕만 (Claude 호출 없음)

지표 (신고 쌍 기준):
- 정밀도: 시스템이 같은 묶음으로 연결한 쌍 중 실제로 같은 원인인 비율 (오탐이 적을수록 높음)
- 재현율: 실제로 같은 원인인 쌍 중 시스템이 연결한 비율
- 시나리오 탐지율: 16개 연관 시나리오 중 2건 이상이 하나의 클러스터로 묶인 비율
"""

import json
import sys
from collections import defaultdict
from itertools import combinations
from pathlib import Path

from sqlalchemy import select

from app.db import SessionLocal
from app.models import CitizenReport, ReportClusterLink, ReportPair
from app.services.linking import CANDIDATE_MIN, _components, is_linked


def truth(db):
    label = {r.id: r.synthetic_label for r in db.scalars(select(CitizenReport))}
    pairs = {(a, b) for a, b in combinations(sorted(label), 2)
             if label[a] == label[b] and label[a] and label[a].startswith("S")}
    return label, pairs


def pairs_of(groups):
    return {tuple(sorted(p)) for g in groups for p in combinations(sorted(g), 2)}


def score(pred, gold, groups, label):
    tp = len(pred & gold)
    p = tp / len(pred) if pred else 0.0
    r = tp / len(gold) if gold else 0.0
    f1 = 2 * p * r / (p + r) if p + r else 0.0
    detected = set()
    for g in groups:
        counts = defaultdict(int)
        for rid in g:
            if label[rid].startswith("S"):
                counts[label[rid]] += 1
        detected |= {s for s, c in counts.items() if c >= 2}
    n_scen = len({l for l in label.values() if l.startswith("S")})
    n_hard = sum(1 for l in label.values() if l.startswith("hard_decoy"))
    hard_wrong = sum(1 for g in groups for rid in g if label[rid].startswith("hard_decoy"))
    return {"정밀도": round(p, 3), "재현율": round(r, 3), "F1": round(f1, 3),
            "예측 연결쌍": len(pred), "정답 연결쌍": len(gold),
            "시나리오 탐지": f"{len(detected)}/{n_scen}", "어려운 함정 오연결": f"{hard_wrong}/{n_hard}",
            "클러스터 수": len(groups)}


class _E:  # _components 용 간이 엣지
    def __init__(self, a, b):
        self.a_id, self.b_id = a, b


def main():
    db = SessionLocal()
    label, gold = truth(db)
    all_pairs = db.scalars(select(ReportPair)).all()
    result = {}

    print("== 규칙 점수 단독 (임계값별)")
    for th in [0.45, 0.50, 0.55, 0.60, 0.65, 0.70]:
        groups = _components([_E(p.a_id, p.b_id) for p in all_pairs if p.rule_score >= th])
        s = score(pairs_of(groups), gold, groups, label)
        print(f"  임계값 {th:.2f}: {s}")
        result[f"rule_{th:.2f}"] = s
    n_cand = sum(p.rule_score >= CANDIDATE_MIN for p in all_pairs)
    print(f"AI 판단 대상 (규칙 점수 ≥ {CANDIDATE_MIN}): {n_cand}쌍 / 전체 후보 {len(all_pairs)}쌍")

    if "--rule" not in sys.argv:
        clusters = defaultdict(set)
        for link in db.scalars(select(ReportClusterLink).where(ReportClusterLink.removed_by_admin.is_(False))):
            clusters[link.cluster_id].add(link.report_id)
        groups = list(clusters.values())
        s = score(pairs_of(groups), gold, groups, label)
        print(f"== 규칙 후보 + AI 판단 (최종 클러스터): {s}")
        result["final"] = s

        print("== 오류 사례")
        pred = pairs_of(groups)
        by_id = {r.id: r for r in db.scalars(select(CitizenReport))}
        for a, b in sorted(pred - gold)[:8]:
            print(f"  [오탐] {label[a]} '{by_id[a].title}'  ↔  {label[b]} '{by_id[b].title}'")
        missed = sorted(gold - pred)
        print(f"  [미탐] {len(missed)}쌍, 예시:")
        for a, b in missed[:8]:
            pair = db.get(ReportPair, (a, b))
            why = "후보 아님(거리·시간·유형 조건 밖)" if not pair else \
                f"규칙 {pair.rule_score:.2f}" + (f", AI={pair.llm_verdict}({pair.llm_confidence})" if pair.llm_verdict else ", 판단 대상 아님")
            print(f"    {label[a]} '{by_id[a].title}' ↔ '{by_id[b].title}' — {why}")

    out = Path(__file__).parent / "data" / "evaluation.json"
    out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    db.close()


if __name__ == "__main__":
    main()
