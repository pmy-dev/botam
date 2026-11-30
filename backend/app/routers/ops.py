"""운영 API: 업무처리 · 분석이력 · AI 분석결과 · 위험도 · 대응권고 · 담당자."""

from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..categories import CATEGORIES
from ..auth import current_user
from ..db import get_db
from ..models import ActionTask, AdminUser, AnalysisEvent, CitizenReport, IssueCluster, ReportClusterLink, ReportPair
from ..services import linking
from ..services import notify
from ..services.response import STAFF, check_items

router = APIRouter(prefix="/api", tags=["ops"])
KST = timezone(timedelta(hours=9))

EVENT_LABELS = {
    "cluster_created": "이상징후 그룹 생성", "report_linked": "신고 연결", "report_unlinked": "신고 연결 해제",
    "risk_changed": "위험도 변경", "cluster_dissolved": "그룹 해체", "ai_summarized": "AI 분석 요약 갱신",
    "status_changed": "상태 변경", "task_created": "현장 점검 요청", "task_assigned": "담당자 지정",
    "task_status": "업무 상태 변경", "report_status": "신고 상태 변경",
    "cluster_merged": "그룹 병합", "cluster_split": "그룹 분리",
    "automation_proposed": "AI 자율 운용 제안", "automation_approved": "자율 운용 제안 승인", "automation_rejected": "자율 운용 제안 반려",
}
TASK_STATUS = {"requested": "요청", "assigned": "담당자 배정", "in_progress": "처리 중", "done": "완료"}


def _now() -> datetime:
    return datetime.now(KST)


def members_of(db: Session, cluster_id: int) -> list[int]:
    return list(db.scalars(select(ReportClusterLink.report_id).where(
        ReportClusterLink.cluster_id == cluster_id, ReportClusterLink.removed_by_admin.is_(False))))


def cluster_categories(db: Session, ids: list[int]) -> list[str]:
    return [c for c, _ in Counter(db.scalars(select(CitizenReport.category).where(CitizenReport.id.in_(ids)))).most_common()]


def cluster_check_items(db: Session, c: IssueCluster) -> list[str]:
    from geoalchemy2.functions import ST_X, ST_Y
    lng, lat = db.execute(select(ST_X(IssueCluster.center), ST_Y(IssueCluster.center)).where(IssueCluster.id == c.id)).one()
    facilities = linking._nearby_facilities(db, lng, lat, c.radius_m)
    return check_items(cluster_categories(db, members_of(db, c.id)), facilities)


def log(db: Session, event: str, actor: str, cluster_id=None, report_id=None, **detail):
    db.add(AnalysisEvent(event=event, actor=actor, cluster_id=cluster_id, report_id=report_id,
                         detail=detail, created_at=_now()))


# ------------------------------------------------------------------ 담당자


@router.get("/staff")
def staff():
    return STAFF


# ------------------------------------------------------------------ 업무처리


def _task_dict(db: Session, t: ActionTask) -> dict:
    c = db.get(IssueCluster, t.cluster_id)
    return {"id": t.id, "cluster_id": t.cluster_id, "cluster_title": c.title if c else "-",
            "risk_score": c.risk_score if c else None, "department": t.department, "assignee": t.assignee,
            "priority": t.priority, "due_date": t.due_date, "status": t.status,
            "status_label": TASK_STATUS.get(t.status, t.status), "result_note": t.result_note,
            "citizen_reply": t.citizen_reply,
            "checklist": t.checklist or [], "created_at": t.created_at, "completed_at": t.completed_at}


@router.get("/tasks")
def list_tasks(status: str | None = None, db: Session = Depends(get_db)):
    stmt = select(ActionTask).order_by(ActionTask.created_at.desc())
    if status:
        stmt = stmt.where(ActionTask.status == status)
    return [_task_dict(db, t) for t in db.scalars(stmt)]


@router.get("/tasks/{task_id}")
def get_task(task_id: int, db: Session = Depends(get_db)):
    t = db.get(ActionTask, task_id)
    if not t:
        raise HTTPException(404)
    d = _task_dict(db, t)
    d["history"] = [_event_dict(db, e) for e in db.scalars(
        select(AnalysisEvent).where(AnalysisEvent.cluster_id == t.cluster_id,
                                    AnalysisEvent.event.in_(["task_created", "task_assigned", "task_status", "status_changed"]))
        .order_by(AnalysisEvent.created_at))]
    return d


class TaskUpdate(BaseModel):
    assignee: str | None = None
    status: str | None = None
    checklist: list[dict] | None = None
    result_note: str | None = None       # 내부 기록 (시민에게 비공개)
    citizen_reply: str | None = None     # 시민 회신 (조회 화면·알림으로 전달)



@router.patch("/tasks/{task_id}")
def update_task(task_id: int, body: TaskUpdate, db: Session = Depends(get_db), user: AdminUser = Depends(current_user)):
    t = db.get(ActionTask, task_id)
    if not t:
        raise HTTPException(404)
    if user.role != "admin":  # 담당자: 본인 업무(또는 미배정 업무를 본인에게 배정)만 처리
        if t.assignee and t.assignee != user.name:
            raise HTTPException(403, "본인에게 배정된 업무만 처리할 수 있습니다.")
        if body.assignee and body.assignee != user.name:
            raise HTTPException(403, "담당자는 업무를 본인에게만 배정할 수 있습니다.")
    if body.assignee and body.assignee != t.assignee:
        t.assignee = body.assignee
        if t.status == "requested":
            t.status = "assigned"
        log(db, "task_assigned", user.name, cluster_id=t.cluster_id, task_id=t.id, assignee=body.assignee)
    if body.checklist is not None:
        t.checklist = body.checklist
    if body.result_note is not None:
        t.result_note = body.result_note
    if body.citizen_reply is not None:
        t.citizen_reply = body.citizen_reply.strip() or None
    if body.status and body.status != t.status:
        if body.status not in TASK_STATUS:
            raise HTTPException(400, "알 수 없는 상태")
        before = t.status
        t.status = body.status
        log(db, "task_status", user.name, cluster_id=t.cluster_id, task_id=t.id,
            before=TASK_STATUS[before], after=TASK_STATUS[body.status], note=body.result_note)
        ids = members_of(db, t.cluster_id)
        reports = db.scalars(select(CitizenReport).where(CitizenReport.id.in_(ids))).all()
        c = db.get(IssueCluster, t.cluster_id)
        if body.status == "done":
            if not t.citizen_reply:
                raise HTTPException(400, "완료 전에 시민에게 보낼 회신을 작성하세요.")
            t.completed_at = _now()
            if c and c.status != "resolved":
                log(db, "status_changed", user.name, cluster_id=c.id, before=c.status, after="resolved")
                c.status = "resolved"
            for r in reports:
                if r.status not in ("resolved", "canceled"):
                    notify.notify_report(db, r, "resolved", reply=t.citizen_reply)
                    r.status, r.closed_at = "resolved", _now()
        elif body.status in ("assigned", "in_progress"):
            for r in reports:
                if r.status not in ("resolved", "canceled", "in_progress"):
                    if body.status == "in_progress":
                        notify.notify_report(db, r, "in_progress", dept=t.department)
                    r.status = "in_progress"
    db.commit()
    return _task_dict(db, t)


@router.post("/tasks/{task_id}/reply-draft")
def reply_draft(task_id: int, body: TaskUpdate, db: Session = Depends(get_db), user: AdminUser = Depends(current_user)):
    """점검 결과(체크한 항목·내부 메모)로 시민 회신 초안 작성. 담당자가 고쳐서 보낸다."""
    from ..llm import ai
    from ..models import AiLog
    from ..config import settings
    t = db.get(ActionTask, task_id)
    if not t:
        raise HTTPException(404)
    c = db.get(IssueCluster, t.cluster_id)
    checklist = body.checklist if body.checklist is not None else (t.checklist or [])
    done = [i["item"] for i in checklist if i.get("done")]
    ids = members_of(db, t.cluster_id)
    cats = [CATEGORIES[k] for k in cluster_categories(db, ids)]
    try:
        res = ai.draft_reply({"문제": c.title if c else "", "신고 유형": cats, "묶인 신고 수": len(ids), "담당 부서": t.department,
                              "완료한 점검 항목": done, "현장 메모(내부)": body.result_note if body.result_note is not None else (t.result_note or "")})
        db.add(AiLog(provider=settings.llm_provider, model=res.model, purpose="reply_draft", cluster_id=t.cluster_id, request_id=res.request_id))
        db.commit()
        return {"draft": res.data["reply"], "model": res.model}
    except ai.LlmUnavailable:
        did = f" 현장에서 {', '.join(done[:3])} 등을 확인했습니다." if done else ""
        return {"draft": f"신고해 주신 '{c.title if c else '문제'}'와 관련해 {t.department}에서 현장 점검을 진행했습니다.{did} "
                         "같은 문제가 다시 생기면 언제든 신고해 주세요. 감사합니다.", "model": "template"}


# ------------------------------------------------------------------ 분석이력


def _event_dict(db: Session, e: AnalysisEvent, titles: dict | None = None) -> dict:
    titles = titles or {}
    c_title = titles.get(("c", e.cluster_id))
    if c_title is None and e.cluster_id:
        c = db.get(IssueCluster, e.cluster_id)
        c_title = c.title if c else (e.detail or {}).get("title", f"#{e.cluster_id} (해체됨)")
    r_title = None
    if e.report_id:
        r = db.get(CitizenReport, e.report_id)
        r_title = r.title if r else None
    return {"id": e.id, "event": e.event, "label": EVENT_LABELS.get(e.event, e.event), "actor": e.actor,
            "cluster_id": e.cluster_id, "cluster_title": c_title, "report_id": e.report_id,
            "report_title": r_title, "detail": e.detail, "created_at": e.created_at}


@router.get("/history")
def history(cluster_id: int | None = None, event: str | None = None, actor: str | None = None,
            limit: int = 200, db: Session = Depends(get_db)):
    stmt = select(AnalysisEvent).order_by(AnalysisEvent.created_at.desc(), AnalysisEvent.id.desc()).limit(limit)
    if cluster_id:
        stmt = stmt.where(AnalysisEvent.cluster_id == cluster_id)
    if event:
        stmt = stmt.where(AnalysisEvent.event == event)
    if actor == "AI":
        stmt = stmt.where(AnalysisEvent.actor == "AI")
    elif actor == "human":
        stmt = stmt.where(AnalysisEvent.actor != "AI")
    titles = {("c", c.id): c.title for c in db.scalars(select(IssueCluster))}
    events = db.scalars(stmt).all()
    counts = Counter(db.scalars(select(AnalysisEvent.event)))
    return {"events": [_event_dict(db, e, titles) for e in events],
            "counts": [{"event": k, "label": EVENT_LABELS.get(k, k), "count": v} for k, v in counts.most_common()]}


# ------------------------------------------------------------------ AI 분석결과


@router.get("/ai/summary")
def ai_summary(db: Session = Depends(get_db)):
    pairs = db.scalars(select(ReportPair)).all()
    judged = [p for p in pairs if p.llm_verdict]
    verdicts = Counter(p.llm_verdict for p in judged)
    overrides = [p for p in pairs if p.admin_override]
    agree = sum(1 for p in overrides if (p.admin_override == "linked") == (p.llm_verdict == "related"))
    return {
        "candidate_pairs": len(pairs), "judged_pairs": len(judged),
        "related": verdicts.get("related", 0), "unrelated": verdicts.get("unrelated", 0),
        "uncertain": verdicts.get("uncertain", 0),
        "accepted_links": sum(1 for p in pairs if linking.is_linked(p)),
        "admin_reviewed": len(overrides), "admin_agreement": round(agree / len(overrides) * 100, 1) if overrides else None,
        "weights": linking.WEIGHTS, "candidate_min": linking.CANDIDATE_MIN, "accept_conf": linking.ACCEPT_CONF,
        "leaf_min_conf": linking.LEAF_MIN_CONF, "max_dist_m": linking.MAX_DIST_M, "max_hours": linking.MAX_HOURS,
    }


@router.get("/ai/pairs")
def ai_pairs(verdict: str | None = None, report_id: int | None = None, limit: int = 300, db: Session = Depends(get_db)):
    stmt = select(ReportPair).where(ReportPair.llm_verdict.is_not(None)).order_by(ReportPair.rule_score.desc()).limit(limit)
    if verdict:
        stmt = stmt.where(ReportPair.llm_verdict == verdict)
    if report_id:
        stmt = stmt.where((ReportPair.a_id == report_id) | (ReportPair.b_id == report_id))
    pairs = db.scalars(stmt).all()
    ids = {p.a_id for p in pairs} | {p.b_id for p in pairs}
    reports = {r.id: r for r in db.scalars(select(CitizenReport).where(CitizenReport.id.in_(ids)))}
    cluster_of = {l.report_id: l.cluster_id for l in db.scalars(
        select(ReportClusterLink).where(ReportClusterLink.removed_by_admin.is_(False)))}

    def brief(rid):
        r = reports[rid]
        return {"id": r.id, "title": r.title, "category": r.category, "category_name": CATEGORIES[r.category],
                "occurred_at": r.occurred_at}

    return [{"a": brief(p.a_id), "b": brief(p.b_id), "semantic_sim": round(p.semantic_sim, 3),
             "distance_m": round(p.distance_m), "hours_apart": round(p.hours_apart, 1), "compat": p.compat,
             "rule_score": p.rule_score, "verdict": p.llm_verdict, "confidence": p.llm_confidence,
             "reason": p.llm_reason, "shared_cause": p.shared_cause, "admin_override": p.admin_override,
             "linked": linking.is_linked(p),
             "cluster_id": cluster_of.get(p.a_id) if cluster_of.get(p.a_id) == cluster_of.get(p.b_id) else None}
            for p in pairs]


# ------------------------------------------------------------------ 위험도 · 대응권고


def _risk_row(db: Session, c: IssueCluster) -> dict:
    ids = members_of(db, c.id)
    return {"id": c.id, "title": c.title, "status": c.status, "risk_score": c.risk_score,
            "factors": c.risk_factors.get("items", []), "report_count": len(ids),
            "categories": [{"code": k, "name": CATEGORIES[k]} for k in cluster_categories(db, ids)],
            "first_seen_at": c.first_seen_at, "last_seen_at": c.last_seen_at}


@router.get("/risk")
def risk_ranking(db: Session = Depends(get_db)):
    clusters = db.scalars(select(IssueCluster).where(IssueCluster.status != "false_positive")
                          .order_by(IssueCluster.risk_score.desc())).all()
    rows = [_risk_row(db, c) for c in clusters]
    for r in rows:
        r["history"] = [{"at": e.created_at, "before": e.detail.get("before"), "after": e.detail.get("after")}
                        for e in db.scalars(select(AnalysisEvent).where(
                            AnalysisEvent.cluster_id == r["id"], AnalysisEvent.event == "risk_changed")
                            .order_by(AnalysisEvent.created_at))]
    return rows


@router.get("/recommendations")
def recommendations(db: Session = Depends(get_db)):
    out = []
    for c in db.scalars(select(IssueCluster).where(IssueCluster.status.in_(["candidate", "confirmed", "resolved"]))
                        .order_by(IssueCluster.risk_score.desc())):
        tasks = db.scalars(select(ActionTask).where(ActionTask.cluster_id == c.id).order_by(ActionTask.created_at.desc())).all()
        out.append({**_risk_row(db, c), "recommendation": c.recommendation, "cause_hypothesis": c.cause_hypothesis,
                    "suggested_agency": c.suggested_agency, "check_items": cluster_check_items(db, c),
                    "task": _task_dict(db, tasks[0]) if tasks else None})
    return out
