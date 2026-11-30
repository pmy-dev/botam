"""부산광역시 민원 통계 OpenAPI 연동 (공공데이터포털, 부산광역시 빅데이터담당관).

- 통합민원 분석 현황   IntgCvlcptService/getIntgCvlcpt   : 월별 접수 경로·요일·민원 종류
- 국민신문고 민원 분석 SinmungoService/getSinmungo       : 월별 분야·처리기간
- 120콜센터 민원 분석  CallCenterService/getCallCenter   : 월별 상담 유형
- 상담민원 분석        CounselService/getCounsel         : 월별 접수경로·성별·연령·분야
월 단위 집계 통계(개별 민원·좌표 없음) → 문제 규모 근거와 기준선으로 사용. 6시간 메모리 캐시.
"""

import json
import time
import urllib.parse
import urllib.request

from ..config import settings

BASE = "https://apis.data.go.kr/6260000"
APIS = {
    "intg": "IntgCvlcptService/getIntgCvlcpt",
    "sinmungo": "SinmungoService/getSinmungo",
    "call120": "CallCenterService/getCallCenter",
    "counsel": "CounselService/getCounsel",
}
FIELD_KO = {
    "roadTrafficCnt": "도로·교통", "envCnt": "환경", "cityBuildCnt": "도시·건축", "fireCnt": "소방·안전",
    "cultureCnt": "문화·관광", "welfareCnt": "복지", "econCnt": "경제", "waterCnt": "상하수도·수자원",
    "healthCnt": "보건", "publicAdminCnt": "일반행정", "marineCnt": "해양", "lawCnt": "법무", "etcCnt": "기타",
}
URBAN = ("roadTrafficCnt", "envCnt", "cityBuildCnt", "waterCnt", "fireCnt")  # 도시 인프라·생활환경 분야
CHANNEL_KO = {"telCnt": "전화", "onlineCnt": "온라인", "visitCnt": "방문", "mmsCnt": "문자", "chatCnt": "채팅",
              "callbackCnt": "콜백", "mailFaxCnt": "우편·팩스", "rsvCallCnt": "예약콜"}
_cache: dict[str, tuple[float, object]] = {}


def _fetch(key: str) -> list[dict] | None:
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < 6 * 3600:
        return hit[1]  # type: ignore[return-value]
    if not settings.data_go_kr_key:
        return None
    q = urllib.parse.urlencode({"serviceKey": settings.data_go_kr_key, "pageNo": 1, "numOfRows": 200, "resultType": "json"})
    try:
        with urllib.request.urlopen(f"{BASE}/{APIS[key]}?{q}", timeout=15) as r:
            items = json.load(r)["response"]["body"]["items"]["item"]
    except Exception:
        return hit[1] if hit else None  # type: ignore[return-value]
    rows = sorted(({k: (int(v) if str(v).isdigit() else v) for k, v in it.items()} for it in items),
                  key=lambda x: (int(x["rcptYr"]), int(x["rcptMm"])))
    _cache[key] = (time.time(), rows)
    return rows


def _ym(r: dict) -> str:
    return f"{r['rcptYr']}-{int(r['rcptMm']):02d}"


def summary() -> dict | None:
    intg, sin, call, counsel = (_fetch(k) for k in APIS)
    if not intg or not sin:
        return None
    by_ym_sin = {_ym(r): r for r in sin}
    by_ym_call = {_ym(r): r for r in (call or [])}
    monthly = []
    for r in intg[-24:]:
        s = by_ym_sin.get(_ym(r), {})
        monthly.append({
            "ym": _ym(r), "total": r["totalCnt"], "sinmungo": s.get("totalCnt"),
            "urban": sum(s.get(k, 0) for k in URBAN) if s else None,
            "call120": by_ym_call.get(_ym(r), {}).get("rcptNocsSum"),
        })
    last_i, last_s = intg[-1], sin[-1]
    prev_year = next((r for r in intg if int(r["rcptYr"]) == int(last_i["rcptYr"]) - 1 and r["rcptMm"] == last_i["rcptMm"]), None)

    # 국민신문고 처리기간 분포 (prcs0DCnt ~ prcs14DCnt, prcs1530DCnt)
    days = [(d, last_s.get(f"prcs{d}DCnt", 0)) for d in range(15)] + [(22, last_s.get("prcs1530DCnt", 0))]
    n_days = sum(c for _, c in days) or 1
    avg_days = round(sum(d * c for d, c in days) / n_days, 1)
    over7 = round(sum(c for d, c in days if d > 7) / n_days * 100, 1)

    fields = sorted(((FIELD_KO[k], last_s.get(k, 0), k in URBAN) for k in FIELD_KO), key=lambda x: -x[1])
    urban_total = sum(last_s.get(k, 0) for k in URBAN)
    channels = sorted(((CHANNEL_KO[k], last_i.get(k, 0)) for k in CHANNEL_KO), key=lambda x: -x[1])
    return {
        "source": "부산광역시 빅데이터담당관 · 공공데이터포털 OpenAPI 4종 (통합민원·국민신문고·120콜센터·상담민원)",
        "period": f"{_ym(intg[0])} ~ {_ym(last_i)}", "months": len(intg), "latest": _ym(last_i),
        "latest_total": last_i["totalCnt"],
        "yoy_change_pct": round((last_i["totalCnt"] - prev_year["totalCnt"]) / prev_year["totalCnt"] * 100, 1) if prev_year else None,
        "sinmungo_total": last_s["totalCnt"],
        "urban_total": urban_total, "urban_share_pct": round(urban_total / max(last_s["totalCnt"], 1) * 100, 1),
        "sinmungo_fields": [{"name": n, "count": c, "urban": u} for n, c, u in fields],
        "processing": {"avg_days": avg_days, "over7_pct": over7,
                       "dist": [{"days": "15~30일" if d == 22 else f"{d}일", "count": c} for d, c in days]},
        "channels": [{"name": n, "count": c} for n, c in channels],
        "kinds": {"국민신문고": last_i.get("sinmungoCnt"), "120콜센터": last_i.get("call120Cnt"),
                  "서식민원": last_i.get("formCnt"), "여권": last_i.get("passportCnt"),
                  "정보공개": last_i.get("infoRlsCnt"), "상담": last_i.get("cnslCnt")},
        "monthly": monthly,
    }
