"""성과지표 (기술적용계획서 5-1) 실측 + 시뮬레이션 기록 적중률 평가.

계획서의 지표 7종을 운영 데이터에서 그대로 계산한다. 값이 없으면 '측정 전'으로 두고 숫자를 지어내지 않는다.
"""

import json
import statistics
from datetime import datetime, timedelta, timezone
from pathlib import Path

from geoalchemy2.functions import ST_X, ST_Y
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import (ActionTask, AutomationProposal, CitizenReport, IssueCluster, ReportClusterLink, ReportPair,
                      SimulationRun)
from .simulation import _dist_m

KST = timezone(timedelta(hours=9))

# 시나리오별로 '사후에 발생했는지' 볼 신고 유형과 관찰 기간
SCEN_CATS = {"rain": {"drainage", "road", "pedestrian", "facility"},
             "traffic": {"construction", "traffic", "pedestrian", "road"}}
WINDOW_DAYS = {"rain": 7, "traffic": 7}
ZONE_MARGIN_M = 100  # 구역 반경 바깥 여유 (신고 위치 오차)

EVAL_FILE = Path(__file__).resolve().parents[2] / "seed" / "data" / "evaluation.json"


def _now() -> datetime:
    return datetime.now(KST)


# ------------------------------------------------------------------ 시뮬레이션 기록


def save_run(db: Session, res: dict, actor: str, created_at: datetime | None = None, note: str | None = None) -> SimulationRun:
    run = SimulationRun(
        scenario=res["scenario"], title=res["title"], params=res.get("params", {}),
        zones=[{"cluster_id": z["cluster_id"], "title": z["title"], "priority": z["priority"], "lat": z["lat"], "lng": z["lng"],
                "radius_m": z["radius_m"], "score": z["score"]} for z in res["zones"]],
        summary=res.get("summary", {}), created_by=actor, note=note, created_at=created_at or _now())
    db.add(run)
    db.flush()
    return run


def _reports(db: Session) -> list[dict]:
    return [{"id": r.id, "title": r.title, "category": r.category, "at": r.occurred_at, "lat": y, "lng": x}
            for r, x, y in db.execute(select(CitizenReport, ST_X(CitizenReport.location), ST_Y(CitizenReport.location))
                                      .where(CitizenReport.status != "canceled"))]


def _brief(r: dict) -> dict:
    return {"id": r["id"], "title": r["title"], "category": r["category"], "at": r["at"], "lat": r["lat"], "lng": r["lng"]}


def evaluate_run(run: SimulationRun, reports: list[dict], now: datetime | None = None) -> dict:
    """시뮬레이션 이후 관찰 기간 안에 들어온 관련 신고를 구역과 대조한다.

    적중률 = 사후 신고가 발생한 구역 중 시뮬레이션이 미리 상·중으로 산정한 구역의 비율 (계획서 정의)
    """
    now = now or _now()
    days = WINDOW_DAYS.get(run.scenario, 7)
    end = run.created_at + timedelta(days=days)
    cats = SCEN_CATS.get(run.scenario, set())
    after = [r for r in reports if run.created_at <= r["at"] < end and r["category"] in cats]
    zones, inside = [], set()
    for z in run.zones:
        hit = [r for r in after if _dist_m(z["lat"], z["lng"], r["lat"], r["lng"]) <= z["radius_m"] + ZONE_MARGIN_M]
        inside |= {r["id"] for r in hit}
        zones.append({**z, "new_reports": [_brief(r) for r in sorted(hit, key=lambda r: r["at"])]})
    hit_zones = [z for z in zones if z["new_reports"]]
    good = [z for z in hit_zones if z["priority"] in ("상", "중")]
    return {
        "id": run.id, "scenario": run.scenario, "title": run.title, "params": run.params, "created_by": run.created_by,
        "created_at": run.created_at, "note": run.note, "window_days": days, "window_end": end,
        "observing": end > now,  # 관찰 기간이 아직 끝나지 않음
        "zones": zones, "zone_count": len(zones), "high_mid": sum(1 for z in zones if z["priority"] in ("상", "중")),
        "after_reports": len(after), "outside_reports": len(after) - len(inside),
        "outside": [_brief(r) for r in after if r["id"] not in inside],
        "hit_zones": len(hit_zones), "hit_high_mid": len(good),
        "hit_rate": round(len(good) / len(hit_zones) * 100, 1) if hit_zones else None,
    }


def runs(db: Session) -> list[dict]:
    reps = _reports(db)
    alive = set(db.scalars(select(IssueCluster.id)))  # 이후 재구성으로 사라진 그룹은 링크하지 않음
    out = [evaluate_run(r, reps) for r in db.scalars(select(SimulationRun).order_by(SimulationRun.created_at.desc()))]
    for e in out:
        for z in e["zones"]:
            z["exists"] = z["cluster_id"] in alive
    return out


# ------------------------------------------------------------------ 성과지표 7종


def _pct(a: int, b: int) -> float | None:
    return round(a / b * 100, 1) if b else None


def _status(value, target: float, lower_is_better: bool = False) -> str:
    if value is None:
        return "pending"
    return "met" if (value <= target if lower_is_better else value >= target) else "below"


def compute(db: Session) -> dict:
    now = _now()
    clusters = db.scalars(select(IssueCluster)).all()
    by_id = {c.id: c for c in clusters}
    tasks = db.scalars(select(ActionTask)).all()
    out = []

    # ① 연관 신고 연결 정밀도 — 담당자가 검토한 AI 연결 중 '연관 인정' 비율
    reviewed = db.scalars(select(ReportPair).where(ReportPair.admin_override.is_not(None))).all()
    linked = sum(1 for p in reviewed if p.admin_override == "linked")
    v = _pct(linked, len(reviewed))
    offline = {}
    try:
        offline = json.loads(EVAL_FILE.read_text(encoding="utf-8")).get("final", {})
    except (OSError, ValueError):
        pass
    out.append({
        "key": "precision", "name": "연관 신고 연결 정밀도", "value": v, "unit": "%", "target": 90, "target_text": "90% 이상",
        "status": _status(v, 90), "n": len(reviewed), "n_text": f"검토한 연결 {len(reviewed)}쌍",
        "formula": "담당자가 검토한 AI 연결 중 '연관 인정' 비율 = 인정 ÷ (인정 + 연결 해제)",
        "breakdown": [{"label": "연관 인정", "value": linked}, {"label": "연결 해제", "value": len(reviewed) - linked}],
        "note": (f"정답 라벨 오프라인 평가: 정밀도 {offline.get('정밀도')} · 재현율 {offline.get('재현율')} (가상 신고 기준)"
                 if offline else None),
        "link": "/admin/ai", "link_label": "AI 분석결과",
    })

    # ② 이상징후 그룹의 실제 문제 확인율 — 현장 점검 완료 결과와 대조
    done_clusters = {t.cluster_id for t in tasks if t.status == "done"}
    confirmed = sum(1 for cid in done_clusters if by_id.get(cid) and by_id[cid].status == "resolved")
    fp = [c for c in clusters if c.status == "false_positive"]
    n = len(done_clusters) + len(fp)
    v = _pct(confirmed, n)
    out.append({
        "key": "confirm", "name": "이상징후 실제 문제 확인율", "value": v, "unit": "%", "target": 60, "target_text": "60% 이상",
        "status": _status(v, 60), "n": n, "n_text": f"현장 점검 완료 {len(done_clusters)}건 · 오탐 처리 {len(fp)}건",
        "formula": "현장 점검을 마친 그룹 중 실제 결함을 확인·조치한 비율 = 조치 완료 ÷ (점검 완료 + 오탐 처리)",
        "breakdown": [{"label": "문제 확인·조치", "value": confirmed}, {"label": "오탐 처리", "value": len(fp)}],
        "link": "/admin/tasks", "link_label": "업무처리",
    })

    # ③ 중복 신고 감소 — 유사 신고 안내 후 '나도 겪었어요' 합류 비율
    rows = db.execute(select(CitizenReport.empathy_count).where(CitizenReport.status != "canceled")).scalars().all()
    emp = sum(x or 0 for x in rows)
    v = _pct(emp, emp + len(rows))
    out.append({
        "key": "dedup", "name": "중복 신고 감소", "value": v, "unit": "%", "target": 20, "target_text": "20% 이상",
        "status": _status(v, 20), "n": emp + len(rows), "n_text": f"신고 {len(rows)}건 + 합류 {emp}건",
        "formula": "새 신고 대신 기존 신고에 '나도 겪었어요'로 합류한 비율 = 합류 ÷ (신고 + 합류)",
        "breakdown": [{"label": "새 신고", "value": len(rows)}, {"label": "합류 (중복 방지)", "value": emp}],
        "link": "/admin/reports", "link_label": "신고관리",
    })

    # ④ 문제 인지~점검 착수 시간 — 첫 신고부터 점검 업무 생성까지
    first_task: dict[int, datetime] = {}
    for t in tasks:
        if t.cluster_id not in first_task or t.created_at < first_task[t.cluster_id]:
            first_task[t.cluster_id] = t.created_at
    lead = sorted(round((at - by_id[cid].first_seen_at).total_seconds() / 3600, 1)
                  for cid, at in first_task.items() if by_id.get(cid) and by_id[cid].first_seen_at and at >= by_id[cid].first_seen_at)
    med = round(statistics.median(lead), 1) if lead else None
    out.append({
        "key": "lead", "name": "문제 인지~점검 착수 시간", "value": med, "unit": "시간", "target": None, "target_text": "30% 이상 단축",
        "status": "baseline" if med is not None else "pending", "n": len(lead), "n_text": f"점검 업무 {len(lead)}건 (중앙값)",
        "formula": "이상징후 첫 신고 시각 → 첫 현장 점검 업무 생성 시각, 중앙값. 실증 전 같은 구역 처리 기록(기준값)과 비교",
        "breakdown": [{"label": "최소", "value": lead[0]}, {"label": "중앙값", "value": med}, {"label": "최대", "value": lead[-1]}] if lead else [],
        "note": "실증 전 기준값은 부산시 처리 기록 연계 후 입력 (현재는 측정값만 표시)",
        "link": "/admin/history", "link_label": "분석이력",
    })

    # ⑤ 판단 근거 제공률 — 연결 근거·위험도 요인을 모두 표시한 그룹 비율
    links: dict[int, list] = {}
    for l in db.scalars(select(ReportClusterLink).where(ReportClusterLink.removed_by_admin.is_(False))):
        links.setdefault(l.cluster_id, []).append(l)
    ok = sum(1 for c in clusters if c.risk_factors and links.get(c.id) and all(l.relation_reason for l in links[c.id]))
    v = _pct(ok, len(clusters))
    out.append({
        "key": "evidence", "name": "판단 근거 제공률", "value": v, "unit": "%", "target": 100, "target_text": "100%",
        "status": _status(v, 100), "n": len(clusters), "n_text": f"이상징후 그룹 {len(clusters)}개",
        "formula": "연결 근거(의미·거리·시간·유형)와 위험도 요인을 모두 표시한 그룹 ÷ 전체 그룹",
        "breakdown": [{"label": "근거 표시", "value": ok}, {"label": "누락", "value": len(clusters) - ok}],
        "link": "/admin/clusters", "link_label": "이상징후 관리",
    })

    # ⑥ 선제 점검 적중률 — 저장된 시뮬레이션과 이후 신고 대조
    evals = [e for e in runs(db) if not e["observing"]]
    hz = sum(e["hit_zones"] for e in evals)
    good = sum(e["hit_high_mid"] for e in evals)
    v = _pct(good, hz)
    out.append({
        "key": "hit", "name": "선제 점검 적중률", "value": v, "unit": "%", "target": 60, "target_text": "60% 이상",
        "status": _status(v, 60), "n": hz, "n_text": f"관찰 끝난 시뮬레이션 {len(evals)}회 · 사후 신고 구역 {hz}곳",
        "formula": "시뮬레이션 후 관찰 기간(7일)에 관련 신고가 생긴 구역 중, 미리 우선순위 상·중으로 산정한 구역 비율",
        "breakdown": [{"label": "상·중으로 예측", "value": good}, {"label": "하로 예측", "value": hz - good}],
        "link": "/admin/simulation/runs", "link_label": "시뮬레이션 기록",
    })

    # ⑦ AI 자율 운용 승인율
    props = db.scalars(select(AutomationProposal)).all()
    ap = sum(1 for p in props if p.status == "approved")
    rj = sum(1 for p in props if p.status == "rejected")
    pend = sum(1 for p in props if p.status == "pending")
    v = _pct(ap, ap + rj)
    out.append({
        "key": "approval", "name": "AI 자율 운용 승인율", "value": v, "unit": "%", "target": 70, "target_text": "70% 이상",
        "status": _status(v, 70), "n": ap + rj, "n_text": f"결정된 업무 초안 {ap + rj}건 (대기 {pend}건)",
        "formula": "AI 업무 초안 중 담당자가 승인한 비율 = 승인 ÷ (승인 + 반려)",
        "breakdown": [{"label": "승인", "value": ap}, {"label": "반려", "value": rj}, {"label": "승인 대기", "value": pend}],
        "link": "/admin/automation", "link_label": "AI 자율 운용",
    })

    return {"measured_at": now, "kpis": out,
            "met": sum(1 for k in out if k["status"] == "met"), "total": len(out)}
