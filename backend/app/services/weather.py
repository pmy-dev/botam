"""기상청 단기예보 API (공공데이터포털) — 에코델타시티 격자의 실황·예보 강수.

결과는 10분간 메모리 캐시. 키가 없거나 호출 실패 시 None 을 돌려주고 화면에는 '기상 정보 없음'으로 표시.
"""

import json
import math
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from ..config import settings

KST = timezone(timedelta(hours=9))
EDC_CENTER = (35.140, 128.913)  # 에코델타시티 대략 중심 (위도, 경도)
BASE = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0"
_cache: dict[str, tuple[float, dict | None]] = {}


def latlng_to_grid(lat: float, lng: float) -> tuple[int, int]:
    """기상청 격자 변환 (Lambert Conformal Conic, 기상청 공개 공식)."""
    RE, GRID, SLAT1, SLAT2, OLON, OLAT, XO, YO = 6371.00877, 5.0, 30.0, 60.0, 126.0, 38.0, 43, 136
    D = math.pi / 180.0
    re = RE / GRID
    slat1, slat2, olon, olat = SLAT1 * D, SLAT2 * D, OLON * D, OLAT * D
    sn = math.log(math.cos(slat1) / math.cos(slat2)) / math.log(
        math.tan(math.pi * 0.25 + slat2 * 0.5) / math.tan(math.pi * 0.25 + slat1 * 0.5))
    sf = math.tan(math.pi * 0.25 + slat1 * 0.5) ** sn * math.cos(slat1) / sn
    ro = re * sf / math.tan(math.pi * 0.25 + olat * 0.5) ** sn
    ra = re * sf / math.tan(math.pi * 0.25 + lat * D * 0.5) ** sn
    theta = lng * D - olon
    theta = (theta + math.pi) % (2 * math.pi) - math.pi
    theta *= sn
    return int(ra * math.sin(theta) + XO + 0.5), int(ro - ra * math.cos(theta) + YO + 0.5)


def _get(op: str, params: dict) -> list[dict] | None:
    if not settings.data_go_kr_key:
        return None
    q = {"serviceKey": settings.data_go_kr_key, "pageNo": 1, "numOfRows": 1000, "dataType": "JSON", **params}
    try:
        with urllib.request.urlopen(f"{BASE}/{op}?{urllib.parse.urlencode(q)}", timeout=10) as r:
            d = json.load(r)
        return d["response"]["body"]["items"]["item"]
    except Exception:
        return None


def _cached(key: str, fn):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < 600:
        return hit[1]
    val = fn()
    _cache[key] = (time.time(), val)
    return val


def _rain_value(v: str) -> float:
    """예보 강수량 문자열 ('강수없음', '1mm 미만', '2.0mm', '30.0~50.0mm', '50.0mm 이상') → mm."""
    if not v or "없음" in v:
        return 0.0
    if "미만" in v:
        return 0.5
    v = v.replace("mm", "").replace("이상", "").strip()
    if "~" in v:
        return float(v.split("~")[1])
    try:
        return float(v)
    except ValueError:
        return 0.0


def current_and_forecast() -> dict | None:
    def fetch():
        nx, ny = latlng_to_grid(*EDC_CENTER)
        now = datetime.now(KST)
        # 초단기실황: 매시 정각 기준, 40분 이후 제공
        base = now - timedelta(minutes=45)
        ncst = _get("getUltraSrtNcst", {"base_date": f"{base:%Y%m%d}", "base_time": f"{base:%H}00", "nx": nx, "ny": ny})
        # 단기예보: 02,05,08,11,14,17,20,23시 발표 (+10분 후 제공)
        t = now - timedelta(minutes=15)
        hour = max([h for h in (2, 5, 8, 11, 14, 17, 20, 23) if h <= t.hour], default=None)
        if hour is None:
            t -= timedelta(days=1)
            hour = 23
        fcst = _get("getVilageFcst", {"base_date": f"{t:%Y%m%d}", "base_time": f"{hour:02d}00", "nx": nx, "ny": ny})
        if ncst is None and fcst is None:
            return None
        obs = {i["category"]: i["obsrValue"] for i in (ncst or [])}
        hourly: dict[str, dict] = {}
        for i in fcst or []:
            k = f"{i['fcstDate']}{i['fcstTime']}"
            hourly.setdefault(k, {"time": f"{i['fcstDate'][4:6]}/{i['fcstDate'][6:]} {i['fcstTime'][:2]}시"})
            if i["category"] == "PCP":
                hourly[k]["rain_mm"] = _rain_value(i["fcstValue"])
            elif i["category"] == "POP":
                hourly[k]["pop"] = int(i["fcstValue"])
            elif i["category"] == "TMP":
                hourly[k]["temp"] = float(i["fcstValue"])
        next24 = [hourly[k] for k in sorted(hourly)][:24]
        return {
            "grid": {"nx": nx, "ny": ny},
            "observed_at": f"{base:%m/%d %H}:00",
            "now": {"temp": obs.get("T1H"), "rain_1h": obs.get("RN1"), "humidity": obs.get("REH"),
                    "wind": obs.get("WSD"), "pty": obs.get("PTY")},
            "next24": next24,
            "rain_24h_mm": round(sum(h.get("rain_mm", 0) for h in next24), 1),
            "max_pop": max((h.get("pop", 0) for h in next24), default=0),
            "source": "기상청 단기예보 조회서비스 (공공데이터포털)",
        }

    return _cached("edc", fetch)
