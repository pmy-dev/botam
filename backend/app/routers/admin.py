"""관리자 대시보드 API: 현황 · 지도 · 클러스터 · 관리자 판단 · 점검 업무 · 기상 · 선제 점검 · 정책 수요 리포트."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from geoalchemy2.functions import ST_X, ST_Y
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..categories import CATEGORIES
from ..config import settings
from ..db import get_db
from ..llm import ai
from ..models import (ActionTask, AdminAction, AnalysisEvent, AutomationProposal, CitizenReport, Facility, IssueCluster, PolicyReport,
                      ReportClusterLink, ReportPair)
from ..services import simulation
from ..services import linking, notify, weather
from ..auth import require_admin
from ..models import AdminUser
from ..services.response import check_items
from . import ops

router = APIRouter(prefix="/api", tags=["admin"])
KST = timezone(timedelta(hours=9))
DRAINAGE_CATS = {"drainage"}


def _now() -> datetime:
    return datetime.now(KST)


def _members(db: Session, cluster_id: int, include_removed: bool = False) -> list[int]:
    stmt = select(ReportClusterLink.report_id).where(ReportClusterLink.cluster_id == cluster_id)
    if not include_removed:
        stmt = stmt.where(ReportClusterLink.removed_by_admin.is_(False))
    return list(db.scalars(stmt))


def _cluster_brief(db: Session, c: IssueCluster) -> dict:
    lng, lat = db.execute(select(ST_X(IssueCluster.center), ST_Y(IssueCluster.center)).where(IssueCluster.id == c.id)).one()
    members = _members(db, c.id)
    cats = Counter(db.scalars(select(CitizenReport.category).where(CitizenReport.id.in_(members))))
    return {"id": c.id, "title": c.title, "status": c.status, "risk_score": c.risk_score,
            "lat": lat, "lng": lng, "radius_m": c.radius_m, "report_count": len(members),
            "categories": [{"code": k, "name": CATEGORIES[k], "count": v} for k, v in cats.most_common()],
            "first_seen_at": c.first_seen_at, "last_seen_at": c.last_seen_at,
            "suggested_agency": c.suggested_agency, "summary": c.summary}


# ------------------------------------------------------------------ 대시보드


@router.get("/dashboard/summary")
def dashboard_summary(db: Session = Depends(get_db)):
    now = _now()
    reports = db.execute(select(CitizenReport.occurred_at, CitizenReport.category, CitizenReport.status,
                                CitizenReport.is_synthetic)).all()
    clusters = db.scalars(select(IssueCluster)).all()
    daily = Counter((r.occurred_at.astimezone(KST)).date() for r in reports)
    start = (now - timedelta(days=59)).date()
    trend = [{"date": f"{d:%m/%d}", "count": daily.get(d, 0)} for d in (start + timedelta(days=i) for i in range(60))]
    active = [c for c in clusters if c.status in ("candidate", "confirmed")]
    tasks = db.scalars(select(ActionTask)).all()
    task_counts = Counter(t.status for t in tasks)
    recent = db.scalars(select(AnalysisEvent).order_by(AnalysisEvent.created_at.desc(), AnalysisEvent.id.desc()).limit(8)).all()
    titles = {("c", c.id): c.title for c in clusters}
    by_id = {c.id: c for c in clusters}
    tasked = {t.cluster_id for t in tasks}
    pending = db.scalars(select(AutomationProposal).where(AutomationProposal.status == "pending")
                         .order_by(AutomationProposal.created_at.desc())).all()
    open_tasks = [t for t in tasks if t.status != "done" and t.due_date]
    today = {  # 오늘 할 일: 승인 대기 AI 초안 · 업무 없는 고위험 · 기한 지연 · 24시간 안 마감
        "pending_count": len(pending),
        "unassigned_high_count": sum(1 for c in active if c.risk_score >= 70 and c.id not in tasked),
        "overdue_count": sum(1 for t in open_tasks if t.due_date < now),
        "due_soon_count": sum(1 for t in open_tasks if now <= t.due_date < now + timedelta(hours=24)),
        "pending": [{"id": p.id, "title": p.title, "cluster_id": p.cluster_id, "reason": p.reason, "created_at": p.created_at}
                    for p in pending[:3]],
        "unassigned_high": [{"id": c.id, "title": c.title, "risk_score": round(c.risk_score), "department": c.suggested_agency}
                            for c in sorted(active, key=lambda c: -c.risk_score) if c.risk_score >= 70 and c.id not in tasked][:3],
        "overdue": [{"id": t.id, "title": by_id[t.cluster_id].title if t.cluster_id in by_id else f"업무 #{t.id}",
                     "department": t.department, "assignee": t.assignee, "due_date": t.due_date,
                     "days": (now - t.due_date).days} for t in sorted(open_tasks, key=lambda t: t.due_date) if t.due_date < now][:3],
        "due_soon": [{"id": t.id, "title": by_id[t.cluster_id].title if t.cluster_id in by_id else f"업무 #{t.id}",
                      "department": t.department, "assignee": t.assignee, "due_date": t.due_date}
                     for t in sorted(open_tasks, key=lambda t: t.due_date) if now <= t.due_date < now + timedelta(hours=24)][:3],
    }
    return {
        "today": today,
        "actions": {
            "tasks_total": len(tasks),
            "requested": task_counts.get("requested", 0), "assigned": task_counts.get("assigned", 0),
            "in_progress": task_counts.get("in_progress", 0), "done": task_counts.get("done", 0),
            "overdue": sum(1 for t in tasks if t.status != "done" and t.due_date and t.due_date < now),
            "clusters_by_status": dict(Counter(c.status for c in clusters)),
            "unassigned_high_risk": sum(1 for c in active if c.risk_score >= 70 and not any(t.cluster_id == c.id for t in tasks)),
        },
        "recent_events": [ops._event_dict(db, e, titles) for e in recent],
        "total_reports": len(reports),
        "new_7d": sum(1 for r in reports if r.occurred_at >= now - timedelta(days=7)),
        "pending_review": sum(1 for r in reports if r.status in ("analyzing", "reviewing")),
        "active_clusters": len(active),
        "high_risk_clusters": sum(1 for c in active if c.risk_score >= 70),
        "resolved_rate": round(sum(1 for r in reports if r.status == "resolved") / max(len(reports), 1) * 100, 1),
        "by_category": [{"code": k, "name": CATEGORIES[k], "count": v}
                        for k, v in Counter(r.category for r in reports).most_common()],
        "by_status": dict(Counter(r.status for r in reports)),
        "trend": trend,
        "synthetic": any(r.is_synthetic for r in reports),
        "ai": {"llm": settings.llm_model_label, "embedding": settings.openai_embed_model},
    }


@router.get("/dashboard/map")
def dashboard_map(db: Session = Depends(get_db)):
    links = {l.report_id: l.cluster_id for l in db.scalars(
        select(ReportClusterLink).where(ReportClusterLink.removed_by_admin.is_(False)))}
    reports = [{"id": r.id, "lat": y, "lng": x, "category": r.category, "title": r.title, "status": r.status,
                "occurred_at": r.occurred_at, "cluster_id": links.get(r.id)}
               for r, x, y in db.execute(select(CitizenReport, ST_X(CitizenReport.location), ST_Y(CitizenReport.location)))]
    clusters = [_cluster_brief(db, c) for c in db.scalars(select(IssueCluster).where(IssueCluster.status != "false_positive"))]
    return {"reports": reports, "clusters": clusters}


@router.get("/facilities")
def facilities(kind: str | None = None, db: Session = Depends(get_db)):
    stmt = select(Facility, ST_X(Facility.location), ST_Y(Facility.location))
    if kind:
        stmt = stmt.where(Facility.kind == kind)
    return [{"id": f.id, "kind": f.kind, "name": f.name, "lat": y, "lng": x, "is_synthetic": f.is_synthetic}
            for f, x, y in db.execute(stmt)]


# ------------------------------------------------------------------ 클러스터


@router.get("/clusters")
def list_clusters(status: str | None = None, db: Session = Depends(get_db)):
    stmt = select(IssueCluster).order_by(IssueCluster.risk_score.desc())
    if status:
        stmt = stmt.where(IssueCluster.status == status)
    return [_cluster_brief(db, c) for c in db.scalars(stmt)]


@router.get("/clusters/{cluster_id}")
def cluster_detail(cluster_id: int, db: Session = Depends(get_db)):
    c = db.get(IssueCluster, cluster_id)
    if not c:
        raise HTTPException(404)
    brief = _cluster_brief(db, c)
    links = {l.report_id: l for l in db.scalars(select(ReportClusterLink).where(ReportClusterLink.cluster_id == c.id))}
    rows = db.execute(select(CitizenReport, ST_X(CitizenReport.location), ST_Y(CitizenReport.location))
                      .where(CitizenReport.id.in_(links)).order_by(CitizenReport.occurred_at)).all()
    members = []
    for r, x, y in rows:
        a = r.analysis
        members.append({
            "id": r.id, "receipt_code": r.receipt_code, "title": r.title, "description": r.description,
            "category": r.category, "category_name": CATEGORIES[r.category], "lat": y, "lng": x,
            "address": r.address, "occurred_at": r.occurred_at, "empathy_count": r.empathy_count,
            "status": r.status, "removed": links[r.id].removed_by_admin,
            "ai": a and {"category": a.category, "severity": a.severity, "summary": a.extracted.get("summary"),
                         "facility": a.extracted.get("facility"), "hazards": a.extracted.get("hazards", []),
                         "uncertainty": a.extracted.get("uncertainty"), "model": a.llm_model},
            "edges": links[r.id].relation_reason.get("edges", []),
        })
    lng, lat = brief["lng"], brief["lat"]
    near = linking._nearby_facilities(db, lng, lat, c.radius_m)
    tasks = db.scalars(select(ActionTask).where(ActionTask.cluster_id == c.id).order_by(ActionTask.created_at)).all()
    events = db.scalars(select(AnalysisEvent).where(AnalysisEvent.cluster_id == c.id)
                        .order_by(AnalysisEvent.created_at, AnalysisEvent.id)).all()
    return {**brief, "cause_hypothesis": c.cause_hypothesis, "recommendation": c.recommendation,
            "risk_factors": c.risk_factors.get("items", []), "members": members, "facilities": near,
            "check_items": check_items([m["category"] for m in members if not m["removed"]], near),
            "tasks": [ops._task_dict(db, t) for t in tasks],
            "history": [ops._event_dict(db, e, {("c", c.id): c.title}) for e in events]}


class ClusterAction(BaseModel):
    action: str  # confirm | false_positive | resolve | unlink_report
    report_id: int | None = None
    note: str | None = None


def _pairs_within(db: Session, ids: list[int]) -> list[ReportPair]:
    return db.scalars(select(ReportPair).where(ReportPair.a_id.in_(ids), ReportPair.b_id.in_(ids))).all()


@router.post("/clusters/{cluster_id}/actions")
def cluster_action(cluster_id: int, body: ClusterAction, db: Session = Depends(get_db),
                   user: AdminUser = Depends(require_admin)):
    c = db.get(IssueCluster, cluster_id)
    if not c:
        raise HTTPException(404)
    ids = _members(db, c.id)
    before = c.status
    if body.action == "confirm":
        c.status = "confirmed"
        for p in _pairs_within(db, ids):
            if linking.is_linked(p):
                p.admin_override = "linked"
    elif body.action == "false_positive":
        c.status = "false_positive"
        for p in _pairs_within(db, ids):
            p.admin_override = "unlinked"
    elif body.action == "resolve":
        c.status = "resolved"
        for r in db.scalars(select(CitizenReport).where(CitizenReport.id.in_(ids))):
            if r.status not in ("resolved", "canceled"):
                notify.notify_report(db, r, "resolved", reply=body.note)
                r.status, r.closed_at = "resolved", datetime.now(timezone.utc)
    elif body.action == "unlink_report":
        if body.report_id not in ids:
            raise HTTPException(400, "이 클러스터에 속한 신고가 아닙니다.")
        for p in _pairs_within(db, ids):
            if body.report_id in (p.a_id, p.b_id):
                p.admin_override = "unlinked"
        link = db.get(ReportClusterLink, (body.report_id, c.id))
        link.removed_by_admin = True
    else:
        raise HTTPException(400, "알 수 없는 조치")
    db.add(AdminAction(cluster_id=c.id, report_id=body.report_id, action=body.action, note=body.note))
    if body.action == "unlink_report":
        ops.log(db, "report_unlinked", user.name, cluster_id=c.id, report_id=body.report_id, note=body.note or "관리자 연결 해제")
    elif before != c.status:
        ops.log(db, "status_changed", user.name, cluster_id=c.id, before=before, after=c.status, note=body.note)
    db.commit()
    if body.action == "unlink_report" and c.status == "candidate":
        linking.rebuild_clusters(db)
    return {"ok": True, "status": c.status}


class TaskIn(BaseModel):
    department: str
    assignee: str | None = None
    priority: str = "normal"
    due_date: datetime | None = None


@router.post("/clusters/{cluster_id}/tasks")
def create_task(cluster_id: int, body: TaskIn, db: Session = Depends(get_db),
                user: AdminUser = Depends(require_admin)):
    c = db.get(IssueCluster, cluster_id)
    if not c:
        raise HTTPException(404)
    t = ActionTask(cluster_id=c.id, **body.model_dump(),
                   checklist=[{"item": i, "done": False} for i in ops.cluster_check_items(db, c)],
                   status="assigned" if body.assignee else "requested")
    db.add(t)
    for r in db.scalars(select(CitizenReport).where(CitizenReport.id.in_(_members(db, c.id)))):
        if r.status != "resolved":
            r.status = "in_progress"
    db.add(AdminAction(cluster_id=c.id, action="task_created", note=f"{body.department} 현장 점검 요청"))
    db.flush()
    ops.log(db, "task_created", user.name, cluster_id=c.id, task_id=t.id, department=body.department,
            assignee=body.assignee, due_date=body.due_date.isoformat() if body.due_date else None)
    db.commit()
    return {"id": t.id}


class MergeIn(BaseModel):
    target_id: int
    note: str | None = None


class SplitIn(BaseModel):
    report_ids: list[int]
    note: str | None = None


class AddReportIn(BaseModel):
    report_id: int
    note: str | None = None


def _cluster_of(db: Session, report_id: int) -> int | None:
    return db.scalar(select(ReportClusterLink.cluster_id).where(ReportClusterLink.report_id == report_id,
                                                                ReportClusterLink.removed_by_admin.is_(False)))


def _near_sql(point):
    return func.ST_Distance(func.Geography(IssueCluster.center), func.Geography(point))


@router.get("/nearby-clusters")
def nearby_clusters(lat: float, lng: float, db: Session = Depends(get_db)):
    """신고 위치 1km 이내 그룹 (신고 상세의 '그룹에 추가'용)."""
    d = _near_sql(func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326)).label("d")
    rows = db.execute(select(IssueCluster, d).where(IssueCluster.status != "false_positive").order_by(d).limit(5)).all()
    return [{"id": c.id, "title": c.title, "risk_score": c.risk_score, "status": c.status, "distance_m": round(dist)}
            for c, dist in rows if dist <= 1000]


@router.get("/clusters/{cluster_id}/merge-candidates")
def merge_candidates(cluster_id: int, db: Session = Depends(get_db)):
    """병합 후보: 중심 거리 1.5km 이내의 다른 이상징후 그룹."""
    c = db.get(IssueCluster, cluster_id)
    if not c:
        raise HTTPException(404)
    me = select(IssueCluster.center).where(IssueCluster.id == c.id).scalar_subquery()
    d = _near_sql(me).label("d")
    rows = db.execute(select(IssueCluster, d).where(IssueCluster.id != c.id, IssueCluster.status != "false_positive")
                      .order_by(d).limit(6)).all()
    return [{**_cluster_brief(db, o), "distance_m": round(dist)} for o, dist in rows if dist <= 1500]


@router.post("/clusters/{cluster_id}/merge")
def merge_clusters(cluster_id: int, body: MergeIn, db: Session = Depends(get_db), user: AdminUser = Depends(require_admin)):
    """관리자 병합: 두 그룹을 같은 원인으로 판단 → 두 그룹 사이 연결을 고정하고 재구성."""
    a, b = db.get(IssueCluster, cluster_id), db.get(IssueCluster, body.target_id)
    if not a or not b or a.id == b.id:
        raise HTTPException(400, "병합할 그룹을 확인하세요.")
    ma, mb = _members(db, a.id), _members(db, b.id)
    titles = [a.title, b.title]
    keep_status = "confirmed" if "confirmed" in (a.status, b.status) else a.status
    x, y = linking.closest_pair(db, ma, mb)
    linking.ensure_pair(db, x, y, "linked")
    linking.chain_link(db, ma + mb)
    db.add(AdminAction(cluster_id=a.id, action="merge", note=f"#{b.id} 병합. {body.note or ''}"))
    db.commit()
    linking.rebuild_clusters(db)
    new_id = _cluster_of(db, ma[0])
    merged = db.get(IssueCluster, new_id) if new_id else None
    if merged:
        merged.status = keep_status
        ops.log(db, "cluster_merged", user.name, cluster_id=merged.id, merged=[cluster_id, body.target_id],
                titles=titles, note=body.note, members=len(_members(db, merged.id)))
    db.commit()
    return {"cluster_id": new_id}


@router.post("/clusters/{cluster_id}/split")
def split_cluster(cluster_id: int, body: SplitIn, db: Session = Depends(get_db), user: AdminUser = Depends(require_admin)):
    """관리자 분리: 선택한 신고를 별도 그룹으로 떼어냄 (원인이 다르다고 판단)."""
    c = db.get(IssueCluster, cluster_id)
    if not c:
        raise HTTPException(404)
    members = _members(db, c.id)
    moved = [r for r in body.report_ids if r in members]
    rest = [r for r in members if r not in moved]
    if not moved or not rest:
        raise HTTPException(400, "분리할 신고를 1건 이상, 남길 신고를 1건 이상 선택하세요.")
    for p in _pairs_within(db, members):
        if (p.a_id in moved) != (p.b_id in moved):
            p.admin_override = "unlinked"
    if len(moved) > 1:
        linking.chain_link(db, moved)
    if len(rest) > 1:
        linking.chain_link(db, rest)
    db.add(AdminAction(cluster_id=c.id, action="split", note=f"{len(moved)}건 분리. {body.note or ''}"))
    db.commit()
    linking.rebuild_clusters(db)
    keep_id, new_id = _cluster_of(db, rest[0]), _cluster_of(db, moved[0])
    ops.log(db, "cluster_split", user.name, cluster_id=keep_id or c.id, new_cluster_id=new_id, moved=moved, note=body.note)
    if new_id:
        ops.log(db, "cluster_split", user.name, cluster_id=new_id, from_cluster_id=keep_id or c.id, moved=moved, note=body.note)
    db.commit()
    return {"cluster_id": keep_id, "new_cluster_id": new_id}


@router.post("/clusters/{cluster_id}/add-report")
def add_report(cluster_id: int, body: AddReportIn, db: Session = Depends(get_db), user: AdminUser = Depends(require_admin)):
    """관리자가 AI가 놓친 신고를 그룹에 직접 연결."""
    c = db.get(IssueCluster, cluster_id)
    if not c:
        raise HTTPException(404)
    members = _members(db, c.id)
    if body.report_id in members:
        raise HTTPException(400, "이미 이 그룹에 속한 신고입니다.")
    x, y = linking.closest_pair(db, [body.report_id], members)
    linking.ensure_pair(db, x, y, "linked")
    db.commit()
    linking.rebuild_clusters(db)
    cid = _cluster_of(db, body.report_id)
    ops.log(db, "report_linked", user.name, cluster_id=cid, report_id=body.report_id, note=body.note or "관리자 직접 연결")
    db.commit()
    return {"cluster_id": cid}


@router.post("/analysis/run")
def run_analysis(db: Session = Depends(get_db)):
    return linking.run_full(db)


# ------------------------------------------------------------------ 기상 · 강수 선제 점검


@router.get("/weather")
def get_weather():
    w = weather.current_and_forecast()
    return w or {"error": "기상 정보를 가져오지 못했습니다."}


@router.get("/precheck")
def precheck(rain_mm: float | None = None, db: Session = Depends(get_db)):
    """강수 시나리오별 사전 점검 구역 (디지털트윈 시뮬레이션 /simulation 의 재난 시나리오와 같은 엔진)."""
    res = simulation.simulate_rain(db, rain_mm)
    return {"rain_mm": res["params"]["rain_mm"], "level": res["params"]["level"], "source": res["params"]["source"],
            "weather": res["weather"], "spots": res["zones"]}


# ------------------------------------------------------------------ 정책 수요 리포트

_POLICY_SCHEMA = {
    "type": "object",
    "properties": {
        "headline": {"type": "string", "description": "기간 전체 핵심을 30자 안팎 한 줄로 (수치 1~2개 포함, 예: '보행·배수·공사 연동 민원 집중, 처리율 38.7%')"},
        "key_findings": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "evidence": {"type": "string", "description": "근거 수치 (신고 수, 클러스터 수 등 제공된 통계만 사용)"},
                    "policy_need": {"type": "string", "description": "필요한 정책·제도·정비 수요"},
                    "suggested_action": {"type": "string"},
                    "department": {"type": "string"},
                    "priority": {"type": "string", "enum": ["상", "중", "하"]},
                },
                "required": ["title", "evidence", "policy_need", "suggested_action", "department", "priority"],
                "additionalProperties": False,
            },
        },
        "budget_suggestions": {"type": "array", "items": {"type": "string"}},
        "data_gaps": {"type": "array", "items": {"type": "string"}, "description": "판단을 위해 추가로 필요한 데이터"},
        "budget_titles": {"type": "array", "items": {"type": "string"},
                          "description": "budget_suggestions 각 항목의 핵심 제목 (같은 순서, 15자 안팎 명사형, 예: '침수 구간 준설·빗물받이 보수')"},
        "data_gap_titles": {"type": "array", "items": {"type": "string"},
                            "description": "data_gaps 각 항목의 핵심 제목 (같은 순서, 15자 안팎 명사형, 예: '공사 일정·민원 시간대 연계')"},
    },
    "required": ["headline", "key_findings", "budget_suggestions", "data_gaps", "budget_titles", "data_gap_titles"],
    "additionalProperties": False,
}

_POLICY_SYSTEM = (
    "당신은 지방정부 도시행정 정책 분석가입니다. 신도시(국가시범도시)의 시민 신고 통계와 AI가 찾은 잠재 문제 클러스터를 보고 "
    "정책 수요 리포트를 씁니다. 제공된 수치만 근거로 쓰고 수치를 지어내지 마세요. "
    "개별 민원 처리가 아니라 반복·구조적 문제를 정책·예산·정비 사업 수요로 바꿔 제시하세요. "
    "핵심 발견은 4~6개, 우선순위가 높은 순서로 씁니다. 한국어로, 공문서체로 간결하게 씁니다."
)


def _policy_stats(db: Session, start: datetime, end: datetime) -> dict:
    reports = db.scalars(select(CitizenReport).where(CitizenReport.occurred_at.between(start, end))).all()
    clusters = db.scalars(select(IssueCluster).where(IssueCluster.status != "false_positive")).all()
    by_cat = Counter(r.category for r in reports)
    by_week = Counter(f"{r.occurred_at.astimezone(KST):%m/%d}주" for r in reports)
    cluster_items = []
    for c in sorted(clusters, key=lambda c: -c.risk_score):
        ids = _members(db, c.id)
        cats = Counter(db.scalars(select(CitizenReport.category).where(CitizenReport.id.in_(ids))))
        cluster_items.append({"제목": c.title, "신고수": len(ids), "위험도": c.risk_score, "상태": c.status,
                              "유형": {CATEGORIES[k]: v for k, v in cats.items()}, "원인추정": c.cause_hypothesis,
                              "담당": c.suggested_agency})
    clustered = {l.report_id for l in db.scalars(select(ReportClusterLink))}
    return {
        "기간": f"{start:%Y-%m-%d} ~ {end:%Y-%m-%d}",
        "전체 신고": len(reports),
        "유형별 신고": {CATEGORIES[k]: v for k, v in by_cat.most_common()},
        "처리 완료율(%)": round(sum(r.status == "resolved" for r in reports) / max(len(reports), 1) * 100, 1),
        "클러스터로 묶인 신고": len(clustered),
        "잠재 문제 클러스터": cluster_items,
        "공감('나도 겪었어요') 합계": sum(r.empathy_count for r in reports),
        "부산시 전체 민원 기준선(공공데이터)": _busan_baseline(),
    }


def _busan_baseline() -> dict | str:
    from ..services import busan_stats
    b = busan_stats.summary()
    if not b:
        return "조회 불가"
    return {"기준월": b["latest"], "통합민원": b["latest_total"], "국민신문고": b["sinmungo_total"],
            "국민신문고 중 도시 인프라·생활환경 분야 비중(%)": b["urban_share_pct"],
            "국민신문고 평균 처리일수": b["processing"]["avg_days"], "7일 초과 처리 비중(%)": b["processing"]["over7_pct"]}


@router.get("/policy/report")
def latest_policy_report(db: Session = Depends(get_db)):
    r = db.scalars(select(PolicyReport).order_by(PolicyReport.created_at.desc())).first()
    if not r:
        return None
    return {"id": r.id, "period_start": r.period_start, "period_end": r.period_end, "stats": r.stats,
            "content": r.content, "llm_model": r.llm_model, "created_at": r.created_at}


@router.post("/policy/report")
def generate_policy_report(days: int = 60, db: Session = Depends(get_db)):
    end = _now()
    start = end - timedelta(days=days)
    stats = _policy_stats(db, start, end)
    import json
    try:
        res = ai.call_json(_POLICY_SYSTEM, f"<통계>{json.dumps(stats, ensure_ascii=False, default=str)}</통계>",
                           _POLICY_SCHEMA, effort="medium", max_tokens=8000)
    except ai.LlmUnavailable as e:
        raise HTTPException(503, f"AI 리포트 생성 불가: {e}")
    r = PolicyReport(period_start=start, period_end=end, stats=stats, content=res.data, llm_model=res.model)
    db.add(r)
    db.commit()
    return latest_policy_report(db)


# ------------------------------------------------------------------ 첨부 사진


@router.get("/uploads/{name}")
def uploaded_image(name: str):
    path = Path(settings.upload_dir) / Path(name).name
    if not path.exists():
        raise HTTPException(404)
    return FileResponse(path)
