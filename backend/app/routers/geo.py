"""VWorld 주소 검색 · 역지오코딩 프록시 (인증키를 서버에서만 사용)."""

import json
import urllib.parse
import urllib.request

from fastapi import APIRouter

from ..config import settings

router = APIRouter(prefix="/api/geo", tags=["geo"])
DOMAIN = "http://localhost:5173"


def _vworld(path: str, params: dict) -> dict | None:
    if not settings.vworld_key:
        return None
    q = {**params, "key": settings.vworld_key, "domain": DOMAIN, "format": "json"}
    try:
        with urllib.request.urlopen(f"https://api.vworld.kr/req/{path}?{urllib.parse.urlencode(q)}", timeout=8) as r:
            return json.load(r)["response"]
    except Exception:
        return None


@router.get("/reverse")
def reverse(lat: float, lng: float):
    d = _vworld("address", {"service": "address", "request": "getAddress", "version": "2.0", "crs": "epsg:4326",
                            "point": f"{lng},{lat}", "type": "both"})
    results = (d or {}).get("result") or []
    road = next((r["text"] for r in results if r["type"] == "road"), None)
    return {"address": road or (results[0]["text"] if results else None)}


@router.get("/search")
def search(q: str):
    out = []
    for typ in ("place", "address"):
        params = {"service": "search", "request": "search", "version": "2.0", "crs": "EPSG:4326", "size": "6",
                  "query": q, "type": typ, "bbox": "128.85,35.08,128.98,35.20"}
        if typ == "address":
            params["category"] = "road"
        d = _vworld("search", params)
        for it in ((d or {}).get("result") or {}).get("items", []):
            addr = it.get("address") or {}
            out.append({"title": it.get("title") or addr.get("road") or addr.get("parcel"),
                        "address": addr.get("road") or addr.get("parcel") or "",
                        "lat": float(it["point"]["y"]), "lng": float(it["point"]["x"])})
    return out[:8]
