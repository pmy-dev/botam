"""가상 신고 데이터 생성 → seed/data/synthetic_reports.json

    docker compose exec api python -m seed.generate

1) 위치·시각 배치 (정답 라벨 유지, random seed 고정)
2) Claude 로 시민 신고 문장 작성 (시나리오마다 다른 시민·다른 말투)
3) VWorld 역지오코딩으로 실제 도로명 주소 부여
생성 결과는 JSON 으로 저장해 재사용한다 (다시 적재할 때 LLM 을 다시 부르지 않음).
"""

import json
import math
import os
import random
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

from app.categories import CATEGORIES, compatibility
from app.llm.ai import call_json as _call_json

from .scenarios import BBOX, DECOYS, LINKED, NOISE_COUNTS, PERIOD_DAYS, PERIOD_START

OUT = Path(__file__).parent / "data" / "synthetic_reports.json"
rng = random.Random(42)
START = datetime.fromisoformat(PERIOD_START)

M_PER_DEG_LAT = 111_320
M_PER_DEG_LNG = 111_320 * math.cos(math.radians(35.14))


def dist_m(a, b):
    return math.hypot((a["lat"] - b["lat"]) * M_PER_DEG_LAT, (a["lng"] - b["lng"]) * M_PER_DEG_LNG)


def rand_point():
    return {"lat": rng.uniform(BBOX["lat_min"], BBOX["lat_max"]), "lng": rng.uniform(BBOX["lng_min"], BBOX["lng_max"])}


def offset(center, radius_m):
    r = abs(rng.gauss(0, radius_m / 2))
    r = min(r, radius_m)
    t = rng.uniform(0, 2 * math.pi)
    return {"lat": center["lat"] + r * math.sin(t) / M_PER_DEG_LAT,
            "lng": center["lng"] + r * math.cos(t) / M_PER_DEG_LNG}


def conflicts(p, when, category, placed):
    """단독 신고가 다른 신고와 '연관 있어 보일' 만큼 가깝지 않은지 검사 (400m & 14일 & 유형 호환)."""
    for q in placed:
        if compatibility(category, q["category"]) >= 0.5 and dist_m(p, q) < 400 \
                and abs((when - datetime.fromisoformat(q["occurred_at"])).days) < 14:
            return True
    return False


# ------------------------------------------------------------------ 배치


def place_all():
    placed = []
    centers = []
    windows = {}
    for sc in LINKED:
        while True:
            c = rand_point()
            if all(dist_m(c, o) > 500 for o in centers):
                break
        centers.append(c)
        t0 = START + timedelta(days=rng.uniform(0, PERIOD_DAYS - sc["duration_days"]))
        windows[sc["id"]] = (c, t0, sc)
        for i, (cat, hint) in enumerate(sc["items"]):
            p = offset(c, sc["radius_m"])
            when = t0 + timedelta(hours=rng.uniform(0, sc["duration_days"] * 24))
            placed.append({**p, "occurred_at": when.isoformat(timespec="minutes"), "category": cat,
                           "hint": hint, "scenario_id": sc["id"], "kind": "linked",
                           "cause": sc["cause"], "after_rain": sc["after_rain"]})

    # 어려운 함정: 연관 시나리오 바로 옆, 같은 시기
    for i, (cat, hint, near) in enumerate(d for d in DECOYS if d[2]):
        c, t0, sc = windows[near]
        p = offset(c, sc["radius_m"] + 60)
        when = t0 + timedelta(hours=rng.uniform(0, sc["duration_days"] * 24 + 24))
        placed.append({**p, "occurred_at": when.isoformat(timespec="minutes"), "category": cat,
                       "hint": hint, "scenario_id": None, "kind": "hard_decoy", "near": near})

    singles = [(cat, hint, "decoy") for cat, hint, near in DECOYS if not near]
    for cat, n in NOISE_COUNTS.items():
        singles += [(cat, None, "noise")] * n
    for cat, hint, kind in singles:
        for _ in range(500):
            p = rand_point()
            when = START + timedelta(days=rng.uniform(0, PERIOD_DAYS), hours=rng.uniform(7, 22))
            if not conflicts(p, when, cat, placed):
                break
        else:
            raise RuntimeError("단독 신고 배치 실패: 범위를 넓히세요")
        placed.append({**p, "occurred_at": when.isoformat(timespec="minutes"), "category": cat,
                       "hint": hint, "scenario_id": None, "kind": kind})
    return placed


# ------------------------------------------------------------------ 문장 생성

_SCHEMA = {
    "type": "object",
    "properties": {
        "reports": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"title": {"type": "string"}, "description": {"type": "string"}},
                "required": ["title", "description"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["reports"],
    "additionalProperties": False,
}

_SYSTEM = (
    "당신은 신도시(입주 초기, 공사와 입주가 섞여 있는 지역)에 사는 여러 시민의 민원 신고문을 작성합니다. "
    "각 신고는 서로 다른 시민이 쓴 것처럼 말투·길이·표현을 다양하게 하세요 (짧고 급한 글, 정중한 글, 불만 섞인 글, 어르신 말투 등). "
    "시민은 겪은 현상만 쓰고, 원인을 확정해서 말하지 않습니다 (추측은 가능). "
    "실제 지명·단지명·상호는 쓰지 말고 '아파트 정문 앞', '상가 건물 옆', '공원 입구', '초등학교 앞'처럼 일반적으로 쓰세요. "
    "제목은 30자 이내, 내용은 1~3문장. 요청한 개수와 순서를 정확히 지키세요."
)


def _gen(prompt: str, n: int) -> list[dict]:
    for _ in range(3):
        res = _call_json(_SYSTEM, prompt, _SCHEMA, effort="low", max_tokens=8000)
        reports = res.data["reports"]
        if len(reports) == n:
            return reports
    raise RuntimeError(f"생성 개수 불일치 (요청 {n})")


def gen_linked(sc, items):
    lines = "\n".join(f"{i+1}. 유형={CATEGORIES[it['category']]}, 겪은 현상={it['hint']}" for i, it in enumerate(items))
    rain = " 비가 온 뒤의 상황입니다." if sc["after_rain"] else ""
    prompt = (f"같은 동네(반경 {sc['radius_m']}m 이내)에서 며칠 사이에 서로 다른 시민 {len(items)}명이 각각 신고했습니다.{rain}\n"
              f"(작성자만 아는 실제 원인: {sc['cause']} — 시민은 이 원인을 모르므로 그대로 쓰지 마세요)\n"
              f"각 시민의 신고:\n{lines}")
    return _gen(prompt, len(items))


def gen_singles(items):
    lines = "\n".join(
        f"{i+1}. 유형={CATEGORIES[it['category']]}" + (f", 내용={it['hint']}" if it["hint"] else ", 내용=이 유형에서 흔한 생활 불편 하나를 골라 구체적으로 (다른 항목과 겹치지 않게)")
        for i, it in enumerate(items))
    prompt = (f"신도시 여러 곳에서 서로 무관한 시민 {len(items)}명이 각각 신고했습니다. "
              f"내용이 서로 겹치지 않게 다양한 장소·상황으로 쓰세요.\n{lines}")
    return _gen(prompt, len(items))


def write_texts(placed):
    jobs = []
    for sc in LINKED:
        items = [p for p in placed if p["scenario_id"] == sc["id"]]
        jobs.append((lambda sc=sc, items=items: gen_linked(sc, items), items))
    singles = [p for p in placed if p["scenario_id"] is None]
    for i in range(0, len(singles), 20):
        chunk = singles[i : i + 20]
        jobs.append((lambda chunk=chunk: gen_singles(chunk), chunk))

    with ThreadPoolExecutor(max_workers=6) as ex:
        futures = [(ex.submit(fn), items) for fn, items in jobs]
        for n, (f, items) in enumerate(futures, 1):
            for item, text in zip(items, f.result()):
                item["title"], item["description"] = text["title"][:200], text["description"]
            print(f"  문장 생성 {n}/{len(futures)}")


# ------------------------------------------------------------------ 주소


def reverse_geocode(p):
    params = dict(service="address", request="getAddress", version="2.0", crs="epsg:4326",
                  point=f"{p['lng']},{p['lat']}", format="json", type="both",
                  key=os.environ.get("VWORLD_KEY", ""), domain="http://localhost:5173")
    try:
        d = json.load(urllib.request.urlopen("https://api.vworld.kr/req/address?" + urllib.parse.urlencode(params), timeout=10))
        results = d["response"].get("result") or []
        road = next((r["text"] for r in results if r["type"] == "road"), None)
        return road or (results[0]["text"] if results else None)
    except Exception:
        return None


def main():
    placed = place_all()
    print(f"배치 완료: {len(placed)}건 (연관 {sum(p['kind']=='linked' for p in placed)}, "
          f"어려운 함정 {sum(p['kind']=='hard_decoy' for p in placed)}, 쉬운 함정 {sum(p['kind']=='decoy' for p in placed)}, "
          f"단독 {sum(p['kind']=='noise' for p in placed)})")
    write_texts(placed)
    with ThreadPoolExecutor(max_workers=8) as ex:
        for p, addr in zip(placed, ex.map(reverse_geocode, placed)):
            p["address"] = addr
    print(f"주소 부여: {sum(1 for p in placed if p['address'])}/{len(placed)}")
    placed.sort(key=lambda p: p["occurred_at"])
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(placed, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"저장: {OUT}")


if __name__ == "__main__":
    main()
