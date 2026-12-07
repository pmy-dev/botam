"""신고 연관 분석 엔진.

1단계 후보 선정 (규칙): 400m·14일 이내 + 유형 호환 조합인 신고 쌍에 대해
        규칙 점수 = 0.45·의미유사도 + 0.20·거리근접 + 0.15·시간근접 + 0.20·유형호환
2단계 AI 판단: 규칙 점수가 기준 이상인 쌍만 LLM 이 '공통 원인 가능성'과 근거를 판단 (결과는 DB에 캐시)
3단계 클러스터: 인정된 연결(관리자 판단 우선)로 연결 요소를 묶고, 위험도·요약·권고·담당 부서를 붙인다.
"""

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from ..categories import CATEGORIES, compatibility
from ..config import settings
from ..llm import ai
from . import notify
from ..models import AiLog, AnalysisEvent, CitizenReport, IssueCluster, ReportClusterLink, ReportPair

MAX_DIST_M = 400
MAX_HOURS = 14 * 24
WEIGHTS = {"semantic": 0.45, "distance": 0.20, "time": 0.15, "compat": 0.20}
CANDIDATE_MIN = 0.50   # 이 점수 이상인 쌍만 AI 판단
ACCEPT_CONF = 0.60     # AI 가 related 이고 확신도가 이 이상이면 연결

AGENCY = {
    "drainage": "도로·하수 담당 부서", "road": "도로 담당 부서", "pedestrian": "도로(보도) 담당 부서",
    "lighting": "가로등 담당 부서", "facility": "시설 관리주체 확인 필요 (구청 / 사업시행자)",
    "construction": "공사장 관리 담당 부서", "traffic": "교통 담당 부서", "waste": "청소·자원순환 담당 부서",
    "odor_noise": "환경 담당 부서", "other": "민원 총괄 부서",
}
FACILITY_NAMES = {"storm_drain": "빗물받이", "manhole": "맨홀", "streetlight": "가로등", "cctv": "CCTV"}
VULNERABLE_WORDS = ["아이", "어린이", "학교", "등원", "통학", "어르신", "노인", "유모차", "늙은이"]


def _sim_norm(sim: float) -> float:
    """임베딩 코사인 유사도(대략 0.2~0.7 분포)를 0~1로 정규화."""
    return min(max((sim - 0.2) / 0.5, 0.0), 1.0)


def rule_score(sim: float, dist_m: float, hours: float, compat: float) -> float:
    return round(
        WEIGHTS["semantic"] * _sim_norm(sim)
        + WEIGHTS["distance"] * (1 - dist_m / MAX_DIST_M)
        + WEIGHTS["time"] * (1 - hours / MAX_HOURS)
        + WEIGHTS["compat"] * compat,
        4,
    )


# ------------------------------------------------------------------ 1. 후보 선정

_PAIR_SQL = text("""
SELECT a.id AS a_id, b.id AS b_id,
       1 - (aa.embedding <=> ab.embedding) AS sim,
       ST_Distance(a.location::geography, b.location::geography) AS dist,
       abs(extract(epoch FROM (a.occurred_at - b.occurred_at))) / 3600.0 AS hours,
       aa.category AS ca, ab.category AS cb
FROM citizen_reports a
JOIN report_analyses aa ON aa.report_id = a.id
JOIN citizen_reports b ON b.id > a.id
JOIN report_analyses ab ON ab.report_id = b.id
WHERE ST_DWithin(a.location::geography, b.location::geography, :maxd)
  AND a.status <> 'canceled' AND b.status <> 'canceled'
  AND abs(extract(epoch FROM (a.occurred_at - b.occurred_at))) <= :maxs
  AND (CAST(:rid AS integer) IS NULL OR a.id = :rid OR b.id = :rid)
""")


def update_candidates(db: Session, report_id: int | None = None) -> int:
    rows = db.execute(_PAIR_SQL, {"maxd": MAX_DIST_M, "maxs": MAX_HOURS * 3600, "rid": report_id}).all()
    n = 0
    for r in rows:
        compat = compatibility(r.ca, r.cb)
        if compat == 0:
            continue
        pair = db.get(ReportPair, (r.a_id, r.b_id)) or ReportPair(a_id=r.a_id, b_id=r.b_id)
        pair.semantic_sim, pair.distance_m, pair.hours_apart, pair.compat = float(r.sim), float(r.dist), float(r.hours), compat
        pair.rule_score = rule_score(pair.semantic_sim, pair.distance_m, pair.hours_apart, compat)
        db.add(pair)
        n += 1
    db.commit()
    return n


# ------------------------------------------------------------------ 2. AI 판단


def _report_dict(r: CitizenReport) -> dict:
    return {"title": r.title, "description": r.description,
            "category": CATEGORIES.get(r.analysis.category if r.analysis else r.category),
            "occurred_at": r.occurred_at.isoformat(timespec="minutes"), "address": r.address}


def judge_pending(db: Session, workers: int = 8) -> int:
    pairs = db.scalars(select(ReportPair).where(ReportPair.rule_score >= CANDIDATE_MIN,
                                                ReportPair.llm_verdict.is_(None))).all()
    if not pairs:
        return 0
    reports = {r.id: _report_dict(r) for r in db.scalars(
        select(CitizenReport).where(CitizenReport.id.in_({p.a_id for p in pairs} | {p.b_id for p in pairs})))}

    def work(p: ReportPair):
        metrics = {"distance_m": p.distance_m, "hours_apart": p.hours_apart, "semantic_sim": p.semantic_sim}
        try:
            return p, ai.judge_relation(reports[p.a_id], reports[p.b_id], metrics), None
        except ai.LlmUnavailable as e:
            return p, None, str(e)

    with ThreadPoolExecutor(max_workers=workers) as ex:
        for p, res, err in ex.map(work, pairs):
            if res:
                p.llm_verdict = res.data["related"]
                p.llm_confidence = float(res.data["confidence"])
                p.llm_reason = res.data["reason"]
                p.shared_cause = res.data["shared_cause"] or None
                db.add(AiLog(provider=settings.llm_provider, model=res.model, purpose="judge_relation",
                             report_id=p.a_id, request_id=res.request_id))
            else:  # 키 없음/오류 → 규칙 점수로 대체 판단
                p.llm_verdict = "related" if p.rule_score >= 0.65 else "uncertain"
                p.llm_confidence = p.rule_score
                p.llm_reason = "규칙 기반 판단 (AI 미사용)"
                db.add(AiLog(provider="mock", model="rule-based", purpose="judge_relation",
                             report_id=p.a_id, ok="미설정" in err, detail=err))
    db.commit()
    return len(pairs)


def is_linked(p: ReportPair) -> bool:
    if p.admin_override:
        return p.admin_override == "linked"
    return p.llm_verdict == "related" and (p.llm_confidence or 0) >= ACCEPT_CONF


# ------------------------------------------------------------------ 3. 클러스터


LEAF_MIN_CONF = 0.75  # 묶음 안에서 연결이 하나뿐인 신고는 이 확신도 이상이어야 유지


def prune_weak_leaves(edges: list[ReportPair]) -> list[ReportPair]:
    """사슬 현상 방지: 연결이 1개뿐인 신고(리프)의 연결이 약하면 제거한다. 관리자 판단 연결은 유지."""
    edges = list(edges)
    while True:
        degree = defaultdict(int)
        for e in edges:
            degree[e.a_id] += 1
            degree[e.b_id] += 1
        weak = [e for e in edges
                if e.admin_override != "linked"
                and (degree[e.a_id] == 1 or degree[e.b_id] == 1)
                and (e.llm_confidence or 0) < LEAF_MIN_CONF]
        if not weak:
            return edges
        weak_ids = {id(e) for e in weak}
        edges = [e for e in edges if id(e) not in weak_ids]


def _components(edges: list[ReportPair]) -> list[set[int]]:
    parent: dict[int, int] = {}

    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for e in edges:
        parent[find(e.a_id)] = find(e.b_id)
    groups = defaultdict(set)
    for x in parent:
        groups[find(x)].add(x)
    return [g for g in groups.values() if len(g) >= 2]


def _geometry(db: Session, ids: list[int]) -> tuple[float, float, float]:
    row = db.execute(text("""
        WITH c AS (SELECT ST_Centroid(ST_Collect(location)) AS g FROM citizen_reports WHERE id = ANY(:ids))
        SELECT ST_X(c.g), ST_Y(c.g),
               COALESCE(MAX(ST_Distance(r.location::geography, c.g::geography)), 0)
        FROM c, citizen_reports r WHERE r.id = ANY(:ids) GROUP BY c.g
    """), {"ids": ids}).one()
    return float(row[0]), float(row[1]), float(row[2])


def _nearby_facilities(db: Session, lng: float, lat: float, radius_m: float) -> list[dict]:
    rows = db.execute(text("""
        SELECT kind, name, agency, is_synthetic, ST_X(location) AS lng, ST_Y(location) AS lat,
               ST_Distance(location::geography, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography) AS d
        FROM facilities
        WHERE ST_DWithin(location::geography, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :r)
        ORDER BY d LIMIT 10
    """), {"lng": lng, "lat": lat, "r": radius_m + 50}).all()
    return [{"kind": r.kind, "kind_name": FACILITY_NAMES.get(r.kind, r.kind), "name": r.name, "lat": r.lat, "lng": r.lng,
             "agency": r.agency, "distance_m": round(r.d), "is_synthetic": r.is_synthetic} for r in rows]


def _risk(members: list[CitizenReport], facilities: list[dict], now: datetime) -> tuple[float, dict]:
    factors = []
    n = len(members)
    factors.append({"key": "count", "label": f"연결된 신고 {n}건", "points": round(min(n, 8) / 8 * 30, 1)})
    empathy = sum(m.empathy_count for m in members)
    if empathy:
        factors.append({"key": "empathy", "label": f"'나도 겪었어요' {empathy}회", "points": round(min(empathy, 10), 1)})
    sev = {m.analysis.severity for m in members if m.analysis}
    sev_points = 20 if "high" in sev else 10 if "medium" in sev else 0
    if sev_points:
        factors.append({"key": "severity", "label": "시민 안전 위험 표현 포함" if sev_points == 20 else "생활 불편·경미한 위험",
                        "points": sev_points})
    hazards = [h for m in members if m.analysis for h in m.analysis.extracted.get("hazards", [])]
    if hazards:
        factors.append({"key": "hazard", "label": f"위험 요소 언급 {len(hazards)}건 (예: {hazards[0]})",
                        "points": min(len(hazards) * 3, 15)})
    text_all = " ".join(m.title + m.description for m in members)
    if any(w in text_all for w in VULNERABLE_WORDS):
        factors.append({"key": "vulnerable", "label": "어린이·고령자 등 취약 이용자 언급", "points": 10})
    last = max(m.occurred_at for m in members)
    days = (now - last).days
    if days <= 3:
        factors.append({"key": "recent", "label": f"최근 {max(days, 0)}일 이내 신고", "points": 10})
    first = min(m.occurred_at for m in members)
    span_h = max((last - first).total_seconds() / 3600, 1)
    if n >= 3 and span_h <= 72:
        factors.append({"key": "burst", "label": f"{n}건이 {span_h:.0f}시간 안에 집중", "points": 5})
    if facilities:
        kinds = ", ".join(sorted({f["kind_name"] for f in facilities}))
        factors.append({"key": "facility", "label": f"반경 내 관련 시설물 ({kinds})", "points": 0, "info": True})
    score = min(sum(f["points"] for f in factors), 100)
    return round(score, 1), {"items": factors}


def _event(db: Session, when: datetime, event: str, cluster_id: int | None = None, report_id: int | None = None,
           actor: str = "AI", **detail) -> None:
    db.add(AnalysisEvent(cluster_id=cluster_id, report_id=report_id, event=event, actor=actor,
                         detail=detail, created_at=when))


def rebuild_clusters(db: Session, now: datetime | None = None, summarize: bool = True, workers: int = 6,
                     as_of: datetime | None = None) -> dict:
    """인정된 연결로 클러스터를 다시 구성한다. as_of 를 주면 그 시점까지 발생한 신고만 사용(이력 재구성용).
    변화(생성·신고 합류/이탈·위험도 변경·해체)는 analysis_events 에 기록한다."""
    now = now or datetime.now(timezone.utc)
    when = as_of or now
    edges = [p for p in db.scalars(select(ReportPair).where(
        (ReportPair.admin_override.is_not(None)) | (ReportPair.llm_verdict == "related"))) if is_linked(p)]
    if as_of is not None:
        visible = set(db.scalars(select(CitizenReport.id).where(CitizenReport.occurred_at <= as_of)))
        edges = [e for e in edges if e.a_id in visible and e.b_id in visible]
    canceled = set(db.scalars(select(CitizenReport.id).where(CitizenReport.status == "canceled")))
    edges = [e for e in edges if e.a_id not in canceled and e.b_id not in canceled]
    edges = prune_weak_leaves(edges)
    comps = _components(edges)

    # 기존 클러스터와 겹치는 것을 찾아 ID·관리자 상태를 유지
    existing: dict[int, set[int]] = defaultdict(set)
    for link in db.scalars(select(ReportClusterLink).where(ReportClusterLink.removed_by_admin.is_(False))):
        existing[link.cluster_id].add(link.report_id)
    # 겹침(Jaccard)이 큰 쌍부터 매칭 → 분리 시 더 큰 쪽이 기존 그룹 ID·상태를 유지
    scored = sorted(((len(comp & m) / len(comp | m), i, cid) for i, comp in enumerate(comps)
                     for cid, m in existing.items() if comp & m), reverse=True)
    match: dict[int, int] = {}
    taken: set[int] = set()
    for _, i, cid in scored:
        if i not in match and cid not in taken:
            match[i] = cid
            taken.add(cid)
    plan: list[tuple[set[int], IssueCluster | None, bool]] = []
    for i, comp in enumerate(comps):
        cluster = db.get(IssueCluster, match[i]) if i in match else None
        changed = cluster is None or existing.get(cluster.id) != comp or not cluster.summary
        plan.append((comp, cluster, changed))

    covered = set().union(*comps) if comps else set()
    for cid in set(existing) - taken:  # 더 이상 묶이지 않는 클러스터 정리
        c = db.get(IssueCluster, cid)
        if not c:
            continue
        if c.status == "candidate":
            _event(db, when, "cluster_dissolved", cluster_id=cid, title=c.title, members=sorted(existing[cid]))
            db.delete(c)
        elif existing[cid] and existing[cid] <= covered:  # 관리자 판단이 있던 그룹이 다른 그룹에 흡수(병합)됨
            into = max((p for p in plan if p[1] is not None), key=lambda p: len(p[0] & existing[cid]), default=None)
            _event(db, when, "cluster_merged", cluster_id=cid, title=c.title, members=sorted(existing[cid]),
                   into=into[1].id if into else None)
            db.delete(c)
    db.flush()

    edge_by_report = defaultdict(list)
    for e in edges:
        edge_by_report[e.a_id].append(e)
        edge_by_report[e.b_id].append(e)

    to_summarize = []
    webhook_alerts: list[dict] = []
    for comp, cluster, changed in plan:
        ids = sorted(comp)
        members = db.scalars(select(CitizenReport).where(CitizenReport.id.in_(ids))).all()
        lng, lat, radius = _geometry(db, ids)
        facilities = _nearby_facilities(db, lng, lat, radius)
        risk, factors = _risk(members, facilities, now)
        cats = [m.analysis.category if m.analysis else m.category for m in members]
        main_cat = max(set(cats), key=cats.count)

        is_new = cluster is None
        prev_members = set() if is_new else existing.get(cluster.id, set())
        prev_risk = None if is_new else cluster.risk_score
        if is_new:
            cluster = IssueCluster(title=f"{CATEGORIES[main_cat]} 관련 잠재 문제 후보", status="candidate", created_at=when)
            db.add(cluster)
        cluster.center = f"SRID=4326;POINT({lng} {lat})"
        cluster.radius_m = round(radius, 1)
        cluster.first_seen_at = min(m.occurred_at for m in members)
        cluster.last_seen_at = max(m.occurred_at for m in members)
        cluster.risk_score, cluster.risk_factors = risk, factors
        cluster.suggested_agency = AGENCY.get(main_cat)
        db.flush()

        if is_new:
            _event(db, when, "cluster_created", cluster_id=cluster.id, members=ids, risk=risk,
                   categories=sorted(set(cats)))
            if risk >= 70 and as_of is None:
                webhook_alerts.append({"type": "high_risk_cluster", "cluster_id": cluster.id, "risk": risk, "reports": len(ids)})
        else:
            for rid in sorted(comp - prev_members):
                link_e = [e for e in edge_by_report[rid] if e.a_id in comp and e.b_id in comp]
                best_e = max(link_e, key=lambda e: e.llm_confidence or 0, default=None)
                _event(db, when, "report_linked", cluster_id=cluster.id, report_id=rid,
                       confidence=best_e.llm_confidence if best_e else None,
                       reason=best_e.llm_reason if best_e else None)
            for rid in sorted(prev_members - comp):
                _event(db, when, "report_unlinked", cluster_id=cluster.id, report_id=rid)
            if prev_risk is not None and prev_risk < 70 <= risk and as_of is None:
                webhook_alerts.append({"type": "risk_escalated", "cluster_id": cluster.id, "before": prev_risk, "risk": risk})
            if prev_risk is not None and abs(prev_risk - risk) >= 1:
                _event(db, when, "risk_changed", cluster_id=cluster.id, before=prev_risk, after=risk,
                       factors=[f["label"] for f in factors["items"] if not f.get("info")])

        db.execute(delete(ReportClusterLink).where(ReportClusterLink.cluster_id == cluster.id))
        for m in members:
            my_edges = [e for e in edge_by_report[m.id] if (e.a_id in comp and e.b_id in comp)]
            db.add(ReportClusterLink(
                report_id=m.id, cluster_id=cluster.id,
                relation_score=max((e.rule_score for e in my_edges), default=0),
                relation_reason={"edges": [{
                    "with": e.b_id if e.a_id == m.id else e.a_id, "rule_score": e.rule_score,
                    "semantic_sim": round(e.semantic_sim, 3), "distance_m": round(e.distance_m),
                    "hours_apart": round(e.hours_apart, 1), "compat": e.compat,
                    "verdict": e.admin_override or e.llm_verdict, "confidence": e.llm_confidence,
                    "reason": e.llm_reason, "shared_cause": e.shared_cause} for e in my_edges]}))
        if changed and summarize:
            to_summarize.append((cluster, members, facilities, edges_in(comp, edges)))
    db.commit()

    if to_summarize:
        def work(item):
            cluster, members, facilities, comp_edges = item
            payload = [{"category": CATEGORIES.get(m.analysis.category if m.analysis else m.category),
                        "title": m.title, "description": m.description,
                        "occurred_at": m.occurred_at.isoformat(timespec="minutes")} for m in members]
            times = sorted(m.occurred_at for m in members)
            span_h = round((times[-1] - times[0]).total_seconds() / 3600) if times else 0
            context = {"신고 건수": len(members), "첫 신고~마지막 신고(시간)": span_h,
                       "신고 간 최대 거리(m)": round(max((e.distance_m for e in comp_edges), default=0)),
                       "'나도 겪었어요' 공감 합계": sum(m.empathy_count or 0 for m in members),
                       "주변 시설물": [f"{f['kind_name']} {f['distance_m']}m" for f in facilities] or "정보 없음",
                       "연결 근거로 제시된 공통 원인 후보": sorted({e.shared_cause for e in comp_edges if e.shared_cause})[:5]}
            try:
                return cluster, ai.summarize_cluster(payload, context), None
            except ai.LlmUnavailable as e:
                return cluster, None, str(e)

        with ThreadPoolExecutor(max_workers=workers) as ex:
            for cluster, res, err in ex.map(work, to_summarize):
                if res:
                    cluster.title = res.data["title"][:200]
                    cluster.summary = res.data["summary"]
                    cluster.cause_hypothesis = res.data["cause_hypothesis"]
                    cluster.recommendation = res.data["recommendation"]
                    db.add(AiLog(provider=settings.llm_provider, model=res.model, purpose="summarize_cluster",
                                 cluster_id=cluster.id, request_id=res.request_id))
                    _event(db, when, "ai_summarized", cluster_id=cluster.id, title=cluster.title, model=res.model)
                else:
                    cluster.summary = "AI 요약 미사용 (규칙 기반 묶음)"
                    cluster.recommendation = "현장 확인 필요"
        db.commit()

    for a in webhook_alerts:  # 고위험 이상징후 메신저 경보 (ALERT_WEBHOOK_URL 설정 시)
        c = db.get(IssueCluster, a["cluster_id"])
        notify.send_webhook({**a, "title": c.title if c else "", "text": f"[CITY SIGNAL] 고위험 이상징후: {c.title if c else ''} (위험도 {a['risk']})"})
    return {"edges": len(edges), "clusters": len(plan), "summarized": len(to_summarize)}


def ensure_pair(db: Session, x: int, y: int, override: str) -> ReportPair:
    """관리자 판단으로 두 신고의 연결을 고정한다. 후보 조건(거리·시간·유형) 밖의 쌍이면 측정값을 계산해 새로 만든다."""
    a, b = min(x, y), max(x, y)
    pair = db.get(ReportPair, (a, b))
    if pair is None:
        r = db.execute(text("""
            SELECT 1 - (aa.embedding <=> ab.embedding) AS sim,
                   ST_Distance(ra.location::geography, rb.location::geography) AS dist,
                   abs(extract(epoch FROM (ra.occurred_at - rb.occurred_at))) / 3600.0 AS hours,
                   aa.category AS ca, ab.category AS cb
            FROM citizen_reports ra JOIN report_analyses aa ON aa.report_id = ra.id,
                 citizen_reports rb JOIN report_analyses ab ON ab.report_id = rb.id
            WHERE ra.id = :a AND rb.id = :b"""), {"a": a, "b": b}).one()
        compat = compatibility(r.ca, r.cb)
        pair = ReportPair(a_id=a, b_id=b, semantic_sim=float(r.sim), distance_m=float(r.dist), hours_apart=float(r.hours),
                          compat=compat, rule_score=rule_score(float(r.sim), min(float(r.dist), MAX_DIST_M),
                                                               min(float(r.hours), MAX_HOURS), compat))
        db.add(pair)
    pair.admin_override = override
    return pair


def closest_pair(db: Session, group_a: list[int], group_b: list[int]) -> tuple[int, int]:
    row = db.execute(text("""
        SELECT a.id, b.id FROM citizen_reports a, citizen_reports b
        WHERE a.id = ANY(:ga) AND b.id = ANY(:gb)
        ORDER BY ST_Distance(a.location::geography, b.location::geography) LIMIT 1"""),
        {"ga": group_a, "gb": group_b}).one()
    return row[0], row[1]


def chain_link(db: Session, ids: list[int]) -> None:
    """관리자가 하나의 그룹으로 정한 신고들이 한 덩어리로 유지되도록 발생 시각 순으로 연결을 고정."""
    ordered = [r.id for r in db.scalars(select(CitizenReport).where(CitizenReport.id.in_(ids)).order_by(CitizenReport.occurred_at))]
    for x, y in zip(ordered, ordered[1:]):
        p = db.get(ReportPair, (min(x, y), max(x, y)))
        if p is None or not is_linked(p):
            ensure_pair(db, x, y, "linked")


def edges_in(comp: set[int], edges: list[ReportPair]) -> list[ReportPair]:
    return [e for e in edges if e.a_id in comp and e.b_id in comp]


def analyze_new_report(db: Session, report_id: int) -> None:
    """새 신고 1건이 분석된 뒤: 후보 갱신 → AI 판단 → 클러스터 재구성."""
    update_candidates(db, report_id)
    judge_pending(db)
    rebuild_clusters(db)
    # 이미 현장 점검이 진행 중인 그룹에 합류했다면 신고 상태도 맞추고 시민에게 알린다
    from ..models import ActionTask
    cid = db.scalar(select(ReportClusterLink.cluster_id).where(ReportClusterLink.report_id == report_id,
                                                               ReportClusterLink.removed_by_admin.is_(False)))
    if cid:
        task = db.scalar(select(ActionTask).where(ActionTask.cluster_id == cid).order_by(ActionTask.created_at.desc()))
        report = db.get(CitizenReport, report_id)
        if task and task.status in ("assigned", "in_progress") and report.status == "reviewing":
            report.status = "in_progress"
            notify.notify_report(db, report, "in_progress", dept=task.department)
            db.commit()


def run_full(db: Session, now: datetime | None = None) -> dict:
    n = update_candidates(db)
    judged = judge_pending(db)
    result = rebuild_clusters(db, now=now)
    return {"candidate_pairs": n, "judged": judged, **result}
