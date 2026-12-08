"""가상 데이터 적재 + 전체 분석 실행 (DB 초기화 포함!)

    docker compose exec api python -m seed.load            # 적재 + 분석
    docker compose exec api python -m seed.load --no-analyze

- 신고 구조화(Claude) 결과는 seed/data/structured_cache.json 에 캐시해 재적재 시 다시 호출하지 않는다.
- 시설물(빗물받이·맨홀·가로등·CCTV)은 가상 레이어이며 is_synthetic=True 로 저장한다.
"""

import hashlib
import json
import math
import random
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

from app.db import Base, SessionLocal, engine, init_db
from app.llm import ai
from app.llm.embeddings import embed_model_name, embed_texts
from app.models import CitizenReport, Facility, ReportAnalysis
from app.services.linking import run_full
from app.services.structuring import _rule_based

from .scenarios import BBOX

DATA = Path(__file__).parent / "data"
CACHE = DATA / "structured_cache.json"
NOW = datetime.fromisoformat("2026-11-30T10:00:00+09:00")
rng = random.Random(7)


def _key(title: str, desc: str) -> str:
    return hashlib.sha1(f"{title}\n{desc}".encode()).hexdigest()


def structure_all(reports: list[CitizenReport]) -> dict[int, tuple[dict, str]]:
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    todo = [r for r in reports if _key(r.title, r.description) not in cache]
    print(f"구조화: 캐시 {len(reports) - len(todo)}건, AI 호출 {len(todo)}건")

    def work(r):
        try:
            res = ai.structure_report(r.title, r.description, r.category)
            return r, {"data": res.data, "model": res.model}
        except ai.LlmUnavailable as e:
            print("  AI 사용 불가 → 규칙 기반:", e)
            return r, None

    with ThreadPoolExecutor(max_workers=8) as ex:
        for i, (r, res) in enumerate(ex.map(work, todo), 1):
            if res:
                cache[_key(r.title, r.description)] = res
            if i % 25 == 0:
                print(f"  {i}/{len(todo)}")
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")

    out = {}
    for r in reports:
        hit = cache.get(_key(r.title, r.description))
        out[r.id] = (hit["data"], hit["model"]) if hit else (_rule_based(r), "rule-based")
    return out


M_LAT = 111_320
M_LNG = 111_320 * math.cos(math.radians(35.14))


def _near(lat, lng, r_m):
    t, d = rng.uniform(0, 2 * math.pi), rng.uniform(5, r_m)
    return lat + d * math.sin(t) / M_LAT, lng + d * math.cos(t) / M_LNG


def make_facilities(items: list[dict]) -> list[Facility]:
    centers = defaultdict(list)
    for it in items:
        if it["scenario_id"]:
            centers[it["scenario_id"]].append((it["lat"], it["lng"]))
    centers = {k: (sum(p[0] for p in v) / len(v), sum(p[1] for p in v) / len(v)) for k, v in centers.items()}

    specs = []  # (kind, lat, lng)
    near = {"S01": [("storm_drain", 3)], "S02": [("storm_drain", 2)], "S04": [("storm_drain", 1)],
            "S06": [("manhole", 2)], "S10": [("storm_drain", 3)], "S14": [("storm_drain", 1)],
            "S03": [("streetlight", 5)], "S15": [("streetlight", 1)], "S08": [("cctv", 1)], "S12": [("cctv", 1)]}
    for sid, kinds in near.items():
        lat, lng = centers[sid]
        for kind, n in kinds:
            specs += [(kind, *_near(lat, lng, 60)) for _ in range(n)]
    for kind, n in {"storm_drain": 90, "manhole": 20, "streetlight": 70, "cctv": 14}.items():
        specs += [(kind, rng.uniform(BBOX["lat_min"], BBOX["lat_max"]), rng.uniform(BBOX["lng_min"], BBOX["lng_max"]))
                  for _ in range(n)]

    names = {"storm_drain": "빗물받이", "manhole": "하수 맨홀", "streetlight": "가로등", "cctv": "방범 CCTV"}
    agency = {"storm_drain": "도로·하수 담당 부서", "manhole": "하수 담당 부서",
              "streetlight": "가로등 담당 부서", "cctv": "CCTV 관제 담당 부서"}
    counter = defaultdict(int)
    out = []
    for kind, lat, lng in specs:
        counter[kind] += 1
        out.append(Facility(kind=kind, name=f"{names[kind]} #{counter[kind]:03d}", agency=agency[kind],
                            location=f"SRID=4326;POINT({lng} {lat})", is_synthetic=True))
    return out


def main(analyze: bool = True):
    items = json.loads((DATA / "synthetic_reports.json").read_text(encoding="utf-8"))
    print(f"DB 초기화 후 가상 신고 {len(items)}건 적재")
    Base.metadata.drop_all(engine)
    init_db()
    db = SessionLocal()

    reports = []
    for i, it in enumerate(items, 1):
        occurred = datetime.fromisoformat(it["occurred_at"])
        created = occurred + timedelta(minutes=rng.randint(5, 600))
        age = (NOW - occurred).days
        if it["scenario_id"] is None and age > 21 and rng.random() < 0.7:
            status = "resolved"
        elif age > 10 and rng.random() < 0.3:
            status = "in_progress"
        else:
            status = "reviewing"
        reports.append(CitizenReport(
            receipt_code=f"BT-{occurred:%y%m%d}-{i:04d}",
            lookup_token_hash=hashlib.sha256(b"DEMO00").hexdigest(),
            category=it["category"], title=it["title"], description=it["description"],
            location=f"SRID=4326;POINT({it['lng']} {it['lat']})", address=it.get("address"),
            occurred_at=occurred, created_at=created, status=status,
            empathy_count=rng.randint(0, 5) if it["scenario_id"] else rng.choice([0, 0, 0, 1, 2]),
            is_synthetic=True, synthetic_label=it["scenario_id"] or f"{it['kind']}-{i}",
        ))
    db.add_all(reports)
    db.commit()

    structured = structure_all(reports)
    vectors = embed_texts([f"{r.title}\n{r.description}" for r in reports])
    print(f"임베딩: {len(vectors)}건 ({embed_model_name()})")
    for r, vec in zip(reports, vectors):
        data, model = structured[r.id]
        db.add(ReportAnalysis(report_id=r.id, category=data["category"], extracted=data, severity=data["severity"],
                              embedding=vec, llm_model=model, embed_model=embed_model_name()))
    facilities = make_facilities(items)
    db.add_all(facilities)
    db.commit()
    print(f"가상 시설물 {len(facilities)}개 적재")

    if analyze:
        print("연관 분석 실행 중 (AI 판단 포함, 몇 분 걸릴 수 있음)...")
        print(run_full(db, now=NOW))
    db.close()


if __name__ == "__main__":
    main(analyze="--no-analyze" not in sys.argv)
