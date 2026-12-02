"""디지털트윈 시나리오 시뮬레이션 (재난: 집중호우 / 교통: 공사 차량·도로 통제).

도시 공간 레이어(이상징후 그룹·시민 신고·시설물)를 겹쳐 '이 상황이 오면 어디가 영향을 받고 무엇을 먼저 해야 하는가'를
계산한다. 수리·교통 수치 모델이 아니라 과거 신고·시설물 데이터 기반의 규칙 산정이며, 산정 기준과 가정을 결과에 함께 돌려준다.
실증 단계에서 부산시 디지털트윈·교통량·하수관망 데이터와 연계해 보정한다.
"""

import math
from collections import Counter

from geoalchemy2.functions import ST_X, ST_Y
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from ..models import ActionTask, CitizenReport, IssueCluster, ReportClusterLink
from . import weather
from .linking import FACILITY_NAMES, _nearby_facilities

VULNERABLE_WORDS = ("아이", "어린이", "어르신", "유모차", "학교", "등교", "노인", "휠체어")
RAIN_WORDS = ("비", "빗물", "물이 고", "침수", "역류", "잠겨", "잠겼")
TRAFFIC_CATS = {"pedestrian", "traffic", "construction", "road", "lighting"}

TRAFFIC_MODES = {
    "peak": {"name": "출퇴근·등교 시간 공사 차량 집중", "radius": 500, "mult": 1.0},
    "partial": {"name": "도로 부분 통제 (1개 차로)", "radius": 800, "mult": 1.15},
    "detour": {"name": "전면 통제·우회 운영", "radius": 1100, "mult": 1.3},
}


def _dist_m(lat1, lng1, lat2, lng2) -> float:
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _clusters(db: Session) -> list[dict]:
    """좌표·구성 신고를 포함한 이상징후 그룹 목록 (오탐 제외)."""
    links: dict[int, list[int]] = {}
    for l in db.scalars(select(ReportClusterLink).where(ReportClusterLink.removed_by_admin.is_(False))):
        links.setdefault(l.cluster_id, []).append(l.report_id)
    reports = {r.id: r for r in db.scalars(select(CitizenReport).where(CitizenReport.status != "canceled"))}
    open_tasks = set(db.scalars(select(ActionTask.cluster_id).where(ActionTask.status != "done")))
    out = []
    for c, lng, lat in db.execute(select(IssueCluster, ST_X(IssueCluster.center), ST_Y(IssueCluster.center))
                                  .where(IssueCluster.status != "false_positive")):
        members = [reports[i] for i in links.get(c.id, []) if i in reports]
        out.append({"c": c, "lat": lat, "lng": lng, "members": members, "open_task": c.id in open_tasks})
    return out


def _facilities_within(db: Session, lat: float, lng: float, radius: float, kinds: tuple[str, ...]) -> list[dict]:
    rows = db.execute(text("""
        SELECT kind, name, ST_X(location) AS lng, ST_Y(location) AS lat,
               ST_Distance(location::geography, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography) AS d
        FROM facilities
        WHERE kind = ANY(:kinds)
          AND ST_DWithin(location::geography, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :r)
        ORDER BY d LIMIT 60
    """), {"lng": lng, "lat": lat, "r": radius, "kinds": list(kinds)}).all()
    return [{"kind": r.kind, "kind_name": FACILITY_NAMES.get(r.kind, r.kind), "name": r.name,
             "lat": r.lat, "lng": r.lng, "distance_m": round(r.d)} for r in rows]


def _zone(x: dict, score: float, reasons: list[str], facilities: list[dict], hi: float, mid: float) -> dict:
    c = x["c"]
    return {"cluster_id": c.id, "title": c.title, "lat": x["lat"], "lng": x["lng"], "radius_m": max(c.radius_m, 60),
            "score": round(score), "priority": "상" if score >= hi else "중" if score >= mid else "하",
            "reasons": reasons, "facilities": facilities[:6], "check_facilities": facilities[:6],
            "status": c.status, "risk_score": c.risk_score, "has_open_task": x["open_task"],
            "department": c.suggested_agency, "report_count": len(x["members"]),
            "reports": [{"id": r.id, "title": r.title, "category": r.category, "status": r.status} for r in x["members"]]}


# ------------------------------------------------------------------ 재난: 집중호우


def rain_level(rain_mm: float) -> str:
    return "heavy" if rain_mm >= 30 else "moderate" if rain_mm >= 10 else "light" if rain_mm > 0 else "none"


def rain_zones(db: Session, rain_mm: float) -> list[dict]:
    """강수 강도별 사전 점검 구역: 과거 배수·침수 신고가 묶인 이상징후 + 반경 내 빗물받이·맨홀."""
    min_score = {"heavy": 0, "moderate": 25, "light": 45, "none": 999}[rain_level(rain_mm)]
    zones = []
    for x in _clusters(db):
        c, members = x["c"], x["members"]
        drain_n = sum(1 for r in members if r.category == "drainage")
        rain_words = sum(1 for r in members if r.category != "drainage" and any(k in r.title + r.description for k in RAIN_WORDS))
        if drain_n == 0 and rain_words == 0:
            continue
        fac = [f for f in _nearby_facilities(db, x["lng"], x["lat"], c.radius_m) if f["kind"] in ("storm_drain", "manhole")]
        reasons = [f"과거 배수·침수 관련 신고 {drain_n + rain_words}건 연결"]
        score = min(drain_n * 12 + rain_words * 6, 60)
        if fac:
            score += min(len(fac) * 5, 20)
            reasons.append(f"반경 내 빗물받이·맨홀 {len(fac)}개")
        if any(k in " ".join(r.description for r in members) for k in VULNERABLE_WORDS):
            score += 10
            reasons.append("취약 이용자(어린이·고령자) 통행 언급")
        if c.status == "resolved":
            score -= 15
            reasons.append("이전에 조치 완료 (재발 여부 확인)")
        if score < min_score:
            continue
        zones.append(_zone(x, score, reasons, fac, 50, 30))
    zones.sort(key=lambda z: -z["score"])
    return zones


# 사전 조치 정의 (규칙 기반). target: 조치 대상 산정 방식
ACTIONS: dict[str, dict] = {
    "drain_clean": {
        "title": "우선순위 '{band}' 구역 빗물받이 덮개·유입구 사전 청소",
        "department": "도로·하수 담당 부서", "partners": ["하수도 유지관리 용역사"], "when": "강우 6시간 전까지",
        "steps": ["우선순위가 높은 구역부터 빗물받이 덮개를 열어 낙엽·토사·쓰레기 제거",
                  "유입구에 물을 흘려 통수 확인, 막힘이 심하면 흡입 준설 차량 요청",
                  "덮개 파손·이탈은 즉시 교체하거나 임시 덮개 설치",
                  "작업 전후 사진을 업무에 첨부"],
        "done": "대상 빗물받이·맨홀 모두 통수 확인", "target": "drains"},
    "rain_notice": {
        "title": "저지대 산책로·보행로 통행 주의 안내",
        "department": "스마트도시 통합운영센터", "partners": ["단지 관리사무소", "도로 담당 부서"], "when": "강우 3시간 전부터 강우 종료까지",
        "steps": ["영향 구역 주변 스마트폴·전광판에 '침수 주의, 우회 권장' 문구 송출",
                  "단지 관리사무소에 게시판 공지·안내 방송 요청",
                  "상습 물 고임 구간 입구에 이동식 안내판 설치 (도로 담당 부서)"],
        "done": "영향 구역 안내 송출·안내판 설치 확인", "target": "zones"},
    "rain_cctv": {
        "title": "강우 중 CCTV로 물 고임 확인, 신고가 몰리는 구역에 즉시 출동",
        "department": "스마트도시 통합운영센터", "partners": ["도로·하수 담당 부서"], "when": "강우 중",
        "steps": ["영향 구역 주변 CCTV를 관제 화면 그룹으로 묶어 30분 간격으로 확인",
                  "물 고임·역류가 보이거나 같은 구역 신고가 3건 이상 들어오면 도로·하수 담당 부서에 출동 요청",
                  "출동 결과와 조치 내용을 해당 이상징후 이력에 기록"],
        "done": "강우 종료까지 모니터링 기록 유지", "target": "cctv"},
    "rain_recheck": {
        "title": "강우 후 24시간 안에 재점검하고 관련 신고 시민에게 일괄 회신",
        "department": "도로·하수 담당 부서", "partners": ["민원 담당"], "when": "강우 종료 후 24시간 이내",
        "steps": ["영향 구역의 잔류 물 고임·포장 파손·빗물받이 상태 재점검",
                  "점검 결과를 업무에 기록하고 AI 회신 초안으로 시민 회신 작성",
                  "같은 구역이 반복되면 정책 수요 리포트에 정비 사업 수요로 반영"],
        "done": "재점검 기록과 관련 신고 회신 완료", "target": "zones"},
    "rain_patrol": {
        "title": "상습 침수 이력 구역만 순찰 시 확인",
        "department": "도로·하수 담당 부서", "partners": [], "when": "정기 순찰 시",
        "steps": ["상습 침수 이력 구역의 빗물받이 유입구를 육안으로 확인", "이상이 있으면 점검 업무 생성"],
        "done": "순찰 기록", "target": "zones"},
    "work_hours": {
        "title": "등교·출근 시간(07~09시) 공사 차량 통행 제한 또는 신호수 배치를 시공사와 협의",
        "department": "공사장 관리 담당 부서", "partners": ["시공사", "교통 담당 부서"], "when": "통제 시작 3일 전까지",
        "steps": ["시공사에 07~09시 공사 차량 운행 자제 요청 공문 발송",
                  "운행이 불가피하면 공사장 출입구에 신호수 배치 요구",
                  "운행 일지·신호수 배치 사진을 주 1회 제출받아 확인"],
        "done": "시공사 회신과 신호수 배치 확인", "target": "center"},
    "fence": {
        "title": "영향 구역 보행로에 임시 안전펜스·보행 유도선 설치",
        "department": "도로 담당 부서", "partners": ["시공사"], "when": "통제 시작 전",
        "steps": ["영향 구역 보행로 중 공사 차량 동선과 겹치는 구간 확인",
                  "임시 안전펜스와 바닥 보행 유도선 설치 (시공사 비용 부담 협의)",
                  "설치 후 보행 폭 1.5m 이상 확보 여부 점검"],
        "done": "펜스·유도선 설치와 보행 폭 확인", "target": "zones"},
    "traffic_cctv": {
        "title": "CCTV {cctv}대로 통행 혼잡·위험 상황 집중 모니터링",
        "department": "스마트도시 통합운영센터", "partners": ["교통 담당 부서"], "when": "통제 기간 중 (등교·출근 시간 집중)",
        "steps": ["영향 반경 안 CCTV를 관제 화면 그룹으로 지정",
                  "보행자·공사 차량 뒤엉킴, 불법 정차를 발견하면 교통 담당 부서에 현장 조치 요청",
                  "위험 장면은 캡처해 해당 이상징후 이력에 기록"],
        "done": "통제 기간 모니터링 기록 유지", "target": "cctv"},
    "school_notice": {
        "title": "학교·단지 게시판에 공사 차량 운행 시간 사전 안내",
        "department": "교통 담당 부서", "partners": ["인근 학교", "단지 관리사무소"], "when": "통제 시작 1주 전",
        "steps": ["인근 학교에 가정통신문·알림장 안내 요청",
                  "단지 게시판·스마트폴에 운행 시간과 우회 보행로 게시",
                  "시민 신고 앱 홈 화면 공지에 기간·구간 표시"],
        "done": "학교·단지 안내 완료 확인", "target": "zones"},
    "lane_sign": {
        "title": "통제 구간 200m 앞부터 차로 감소 안내 표지·전광판 표출",
        "department": "교통 담당 부서", "partners": ["관할 경찰서"], "when": "통제 시작 전날까지",
        "steps": ["통제 구간 200m·100m 앞에 차로 감소 표지 설치", "도로 전광판에 통제 기간·구간 표출", "관할 경찰서에 통제 내용 통보"],
        "done": "표지·전광판 설치 확인", "target": "center"},
    "night_path": {
        "title": "보행자 임시 통로 확보, 야간 조명 점검 (가로등 {light}개)",
        "department": "도로 담당 부서", "partners": ["가로등 담당 부서"], "when": "통제 시작 전",
        "steps": ["통제 구간 옆 보행자 임시 통로 확보", "임시 통로 주변 가로등 점등 상태 점검, 부족하면 임시 조명 설치 (가로등 담당 부서)"],
        "done": "임시 통로와 야간 조도 확인", "target": "lights"},
    "parking": {
        "title": "통제 구간 주변 불법 주정차 단속 강화",
        "department": "교통 담당 부서", "partners": ["관할 경찰서"], "when": "통제 기간 중",
        "steps": ["통제 구간과 우회로 주변 주정차 금지 안내", "출퇴근·등교 시간 집중 단속", "반복 위반 지점은 CCTV 단속 지점 지정 검토"],
        "done": "단속 실적 기록", "target": "zones"},
    "detour_guide": {
        "title": "우회 경로 안내 (도로 전광판·스마트폴·내비게이션 사업자 통보)",
        "department": "교통 담당 부서", "partners": ["스마트도시 통합운영센터"], "when": "통제 시작 3일 전부터",
        "steps": ["우회 경로 확정 후 도로 전광판·스마트폴에 표출", "내비게이션 사업자에 통제 정보 통보", "시 홈페이지·시민 앱 공지"],
        "done": "안내 송출과 사업자 통보 확인", "target": "center"},
    "detour_safety": {
        "title": "우회로 주변 보행 안전·통학로 점검",
        "department": "도로 담당 부서", "partners": ["인근 학교"], "when": "통제 시작 전",
        "steps": ["우회로와 겹치는 통학로·횡단보도 확인", "필요 시 임시 횡단보도·보행 신호 조정 요청 (교통 담당 부서)", "등교 시간 교통 안전 인력 배치 검토"],
        "done": "통학로 점검 기록", "target": "zones"},
    "detour_signal": {
        "title": "우회로 불법 주정차 단속 및 신호 운영 조정 협의",
        "department": "교통 담당 부서", "partners": ["관할 경찰서"], "when": "통제 기간 중",
        "steps": ["우회로 교차로 신호 주기 조정 협의", "우회로 불법 주정차 집중 단속"], "done": "신호 조정·단속 기록", "target": "zones"},
    "detour_cctv": {
        "title": "CCTV {cctv}대로 우회로 혼잡 모니터링, 민원 급증 시 즉시 대응",
        "department": "스마트도시 통합운영센터", "partners": ["교통 담당 부서"], "when": "통제 기간 중",
        "steps": ["우회로 CCTV를 관제 화면 그룹으로 지정", "정체·사고 위험 발견 시 교통 담당 부서에 현장 조치 요청", "같은 구역 신고가 몰리면 즉시 대응 업무 생성"],
        "done": "모니터링 기록 유지", "target": "cctv"},
}
RAIN_ACTIONS = {"heavy": ["drain_clean", "rain_notice", "rain_cctv", "rain_recheck"],
                "moderate": ["drain_clean", "rain_notice", "rain_recheck"], "light": ["rain_patrol"], "none": []}
TRAFFIC_ACTIONS = {"peak": ["work_hours", "fence", "traffic_cctv", "school_notice"],
                   "partial": ["lane_sign", "night_path", "parking", "traffic_cctv"],
                   "detour": ["detour_guide", "detour_safety", "detour_signal", "detour_cctv"]}


def _build_actions(db: Session, keys: list[str], zones: list[dict], facilities: list[dict], center: dict | None = None,
                   band: str = "상") -> list[dict]:
    hm = [z for z in zones if z["priority"] in ("상", "중")] or zones
    zt = [{"type": "zone", "name": z["title"], "cluster_id": z["cluster_id"], "lat": z["lat"], "lng": z["lng"], "priority": z["priority"]} for z in hm]
    cctv = [f for f in facilities if f["kind"] == "cctv"]
    if not cctv:  # 재난 시나리오: 영향 구역 주변 CCTV
        seen = {}
        for z in hm:
            for f in _facilities_within(db, z["lat"], z["lng"], z["radius_m"] + 200, ("cctv",)):
                seen[f["name"]] = f
        cctv = list(seen.values())
    bands = ("상",) if band == "상" else ("상", "중")
    drains = {f["name"]: f for z in zones if z["priority"] in bands for f in z["facilities"] if f["kind"] in ("storm_drain", "manhole")}
    lights = [f for f in facilities if f["kind"] == "streetlight"]
    ft = lambda fs: [{"type": "facility", "name": f["name"], "kind": f["kind_name"], "lat": f["lat"], "lng": f["lng"]} for f in fs]
    out = []
    for k in keys:
        a = ACTIONS[k]
        targets = {"drains": ft(drains.values()), "zones": zt, "cctv": ft(cctv), "lights": ft(lights),
                   "center": [{"type": "zone", "name": center["title"], "lat": center["lat"], "lng": center["lng"]}] if center else zt}[a["target"]]
        out.append({"key": k, "title": a["title"].format(band="·".join(bands), cctv=len(cctv), light=len(lights)),
                    "department": a["department"], "partners": a["partners"], "when": a["when"], "steps": a["steps"],
                    "done": a["done"], "targets": targets[:30]})
    return out


def simulate_rain(db: Session, rain_mm: float | None = None) -> dict:
    w = weather.current_and_forecast()
    source = "scenario"
    if rain_mm is None:
        rain_mm = (w or {}).get("rain_24h_mm", 0.0)
        source = "forecast"
    level = rain_level(rain_mm)
    zones = rain_zones(db, rain_mm)
    fac = {f["name"]: f for z in zones for f in z["facilities"]}
    details = _build_actions(db, RAIN_ACTIONS[level], zones, list(fac.values()), band="상" if level == "heavy" else "상·중")
    res = _result(
        scenario="rain", title=f"집중호우 시간당 {rain_mm:g}mm" if source == "scenario" else f"기상청 예보 24시간 강수 {rain_mm:g}mm",
        params={"rain_mm": rain_mm, "level": level, "source": source}, zones=zones, facilities=list(fac.values()),
        actions=[a["title"] for a in details], weather_=w,
        assumptions=["점검 구역은 과거 배수·침수 신고가 연결된 이상징후와 반경 내 빗물받이·맨홀로 산정 (수리·수문 모델 아님)",
                     "시설물 위치는 시연용 가상 시설물 레이어 (실증 시 시설물 대장·하수관망도 연계)",
                     "소요 시간은 구역당 이동·확인 30분, 시설물 1개당 15분으로 가정"])
    res["action_details"] = details
    return res


# ------------------------------------------------------------------ 교통: 공사 차량·도로 통제


def traffic_sites(db: Session) -> list[dict]:
    """시나리오 기준 지점: 공사장 관련 신고가 묶인 활성 이상징후."""
    out = []
    allc = _clusters(db)
    for x in allc:
        cats = Counter(r.category for r in x["members"])
        if x["c"].status != "resolved" and cats.get("construction"):
            near = sum(1 for y in allc if y is not x and _dist_m(x["lat"], x["lng"], y["lat"], y["lng"]) <= 800)
            out.append({"id": x["c"].id, "title": x["c"].title, "lat": x["lat"], "lng": x["lng"],
                        "construction_reports": cats["construction"], "nearby_clusters": near})
    out.sort(key=lambda s: (-s["nearby_clusters"], -s["construction_reports"]))
    return out


def simulate_traffic(db: Session, site_id: int | None, mode: str = "peak") -> dict:
    m = TRAFFIC_MODES.get(mode, TRAFFIC_MODES["peak"])
    sites = traffic_sites(db)
    site = next((s for s in sites if s["id"] == site_id), sites[0] if sites else None)
    if not site:
        return _result("traffic", "공사장 기준 지점 없음", {"mode": mode}, [], [], [], assumptions=[])
    R = m["radius"]
    zones = []
    for x in _clusters(db):
        d = _dist_m(site["lat"], site["lng"], x["lat"], x["lng"])
        if d > R:
            continue
        rel = [r for r in x["members"] if r.category in TRAFFIC_CATS]
        if not rel and x["c"].id != site["id"]:
            continue
        reasons = ["시나리오 기준 지점" if x["c"].id == site["id"] else f"기준 지점에서 {round(d)}m"]
        score = 35 * (1 - d / R) + min(len(rel) * 8, 40)
        if rel:
            reasons.append(f"보행·교통·공사 관련 신고 {len(rel)}건")
        if any(k in " ".join(r.title + r.description for r in x["members"]) for k in VULNERABLE_WORDS):
            score += 15
            reasons.append("어린이·고령자 통행 언급 (통학로 가능성)")
        if x["c"].status == "resolved":
            score -= 10
            reasons.append("이전에 조치 완료 (재발 여부 확인)")
        score = min(score * m["mult"], 100)
        if score < 20:
            continue
        fac = [f for f in _nearby_facilities(db, x["lng"], x["lat"], x["c"].radius_m) if f["kind"] in ("cctv", "streetlight")]
        zones.append(_zone(x, score, reasons, fac, 55, 35))
    zones.sort(key=lambda z: -z["score"])

    fac = _facilities_within(db, site["lat"], site["lng"], R, ("cctv", "streetlight"))
    loose_rows = db.execute(text("""
        SELECT r.id, r.title, r.category, r.status FROM citizen_reports r
        WHERE r.category = ANY(:cats) AND r.status <> 'canceled'
          AND ST_DWithin(r.location::geography, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :r)
          AND NOT EXISTS (SELECT 1 FROM report_cluster_map l WHERE l.report_id = r.id AND NOT l.removed_by_admin)
        ORDER BY r.occurred_at DESC
    """), {"cats": list(TRAFFIC_CATS), "lng": site["lng"], "lat": site["lat"], "r": R}).all()
    loose = len(loose_rows)
    center = {"lat": site["lat"], "lng": site["lng"], "radius_m": R, "title": site["title"]}
    details = _build_actions(db, TRAFFIC_ACTIONS[mode if mode in TRAFFIC_ACTIONS else "peak"], zones, fac, center=center)
    actions = [a["title"] for a in details]
    res = _result(
        scenario="traffic", title=f"{m['name']} · {site['title']}", params={"mode": mode, "site_id": site["id"], "radius_m": R},
        zones=zones, facilities=fac, actions=actions,
        assumptions=[f"영향 반경은 통제 수준별 가정값 ({', '.join(str(v['radius']) + 'm' for v in TRAFFIC_MODES.values())}), 교통량 시뮬레이터 결과가 아님",
                     "기준 지점은 공사장 관련 신고가 묶인 이상징후 중심",
                     "실증 시 부산시 교통량·신호 데이터와 디지털트윈 도로망으로 보정"])
    res["center"] = center
    res["action_details"] = details
    res["loose_reports"] = [{"id": r.id, "title": r.title, "category": r.category, "status": r.status} for r in loose_rows[:40]]
    res["summary"]["loose_reports"] = loose
    res["sites"] = sites
    return res


# ------------------------------------------------------------------ 공통


def _result(scenario, title, params, zones, facilities, actions, weather_=None, assumptions=()) -> dict:
    hi = sum(1 for z in zones if z["priority"] == "상")
    mid = sum(1 for z in zones if z["priority"] == "중")
    return {
        "scenario": scenario, "title": title, "params": params, "weather": weather_,
        "zones": zones, "facilities": facilities, "actions": actions, "assumptions": list(assumptions),
        "summary": {"zones": len(zones), "high": hi, "mid": mid, "facilities": len(facilities),
                    "reports": sum(z["report_count"] for z in zones),
                    "vulnerable": sum(1 for z in zones if any("어린이" in r or "취약" in r for r in z["reasons"])),
                    "without_task": sum(1 for z in zones if not z["has_open_task"] and z["priority"] in ("상", "중")),
                    "est_hours": round(len(zones) * 0.5 + len(facilities) * 0.25, 1)},
    }


def to_geojson(res: dict) -> dict:
    feats = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(z["lng"], 6), round(z["lat"], 6)]},
              "properties": {"layer": "impact_zone", "cluster_id": z["cluster_id"], "title": z["title"], "priority": z["priority"],
                             "score": z["score"], "radius_m": z["radius_m"], "reasons": z["reasons"]}} for z in res["zones"]]
    feats += [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(f["lng"], 6), round(f["lat"], 6)]},
               "properties": {"layer": "facility", "kind": f["kind"], "name": f["name"]}} for f in res["facilities"]]
    if res.get("center"):
        c = res["center"]
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(c["lng"], 6), round(c["lat"], 6)]},
                      "properties": {"layer": "scenario_center", "radius_m": c["radius_m"], "title": c["title"]}})
    return {"type": "FeatureCollection", "name": f"simulation_{res['scenario']}",
            "properties": {"title": res["title"], "params": res["params"], "assumptions": res["assumptions"]}, "features": feats}
