"""연계·보안 API: 데이터 내보내기(디지털트윈 연계), 관리자 경보, 개인정보 보호 현황·파기, 감사 로그."""

import csv
import io
import json
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request
from fastapi.responses import Response
from geoalchemy2.functions import ST_X, ST_Y
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..auth import current_user, require_admin
from ..categories import CATEGORIES
from ..config import settings
from ..db import get_db
from ..models import (ActionTask, AdminUser, AnalysisEvent, AuditLog, CitizenReport, IssueCluster, Notification,
                      ReportClusterLink, ReportImage)
from ..services import ratelimit, retention
from ..services.privacy import _PATTERNS, mask_pii
from .ops import TASK_STATUS, members_of

router = APIRouter(prefix="/api", tags=["security"])
KST = timezone(timedelta(hours=9))
STATUS_KO = {"received": "접수", "analyzing": "AI 분석 중", "reviewing": "담당자 검토", "in_progress": "현장 확인 중",
             "resolved": "처리 완료", "canceled": "신고 취소"}


def audit(db: Session, user: AdminUser, request: Request, action: str, **detail) -> None:
    db.add(AuditLog(actor=user.name, action=action, detail=detail, ip=ratelimit.client_key(request)))
    db.commit()


# ------------------------------------------------------------------ 데이터 연계 (디지털트윈 · 도시통합플랫폼)


def _geojson(features: list[dict]) -> Response:
    body = {"type": "FeatureCollection", "crs": {"type": "name", "properties": {"name": "EPSG:4326"}},
            "generated_at": datetime.now(KST).isoformat(timespec="seconds"), "features": features}
    return Response(json.dumps(body, ensure_ascii=False, default=str), media_type="application/geo+json")


@router.get("/export/clusters.geojson")
def export_clusters(request: Request, db: Session = Depends(get_db), user: AdminUser = Depends(current_user)):
    """이상징후 그룹 (점 + 반경). 디지털트윈·도시통합운영센터 레이어 연계용. 개인정보 없음."""
    feats = []
    for c, x, y in db.execute(select(IssueCluster, ST_X(IssueCluster.center), ST_Y(IssueCluster.center))
                              .where(IssueCluster.status != "false_positive")):
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(x, 6), round(y, 6)]},
                      "properties": {"id": c.id, "title": c.title, "status": c.status, "risk_score": c.risk_score,
                                     "radius_m": c.radius_m, "report_count": len(members_of(db, c.id)),
                                     "first_seen_at": c.first_seen_at, "last_seen_at": c.last_seen_at,
                                     "suggested_agency": c.suggested_agency, "recommendation": c.recommendation}})
    audit(db, user, request, "export", target="clusters.geojson", count=len(feats))
    return _geojson(feats)


@router.get("/export/reports.geojson")
def export_reports(request: Request, db: Session = Depends(get_db), user: AdminUser = Depends(current_user)):
    """시민 신고 (제목만 개인정보 마스킹, 본문·연락처·사진 제외)."""
    cluster_of = {l.report_id: l.cluster_id for l in db.scalars(select(ReportClusterLink).where(ReportClusterLink.removed_by_admin.is_(False)))}
    feats = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(x, 6), round(y, 6)]},
              "properties": {"id": r.id, "category": r.category, "category_name": CATEGORIES[r.category],
                             "title": mask_pii(r.title), "status": r.status, "occurred_at": r.occurred_at,
                             "cluster_id": cluster_of.get(r.id)}}
             for r, x, y in db.execute(select(CitizenReport, ST_X(CitizenReport.location), ST_Y(CitizenReport.location))
                                       .where(CitizenReport.status != "canceled"))]
    audit(db, user, request, "export", target="reports.geojson", count=len(feats))
    return _geojson(feats)


def _csv(name: str, header: list[str], rows: list[list]) -> Response:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    return Response("﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8",  # BOM: 엑셀 한글 깨짐 방지
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/export/reports.csv")
def export_reports_csv(request: Request, db: Session = Depends(get_db), user: AdminUser = Depends(current_user)):
    cluster_of = {l.report_id: l.cluster_id for l in db.scalars(select(ReportClusterLink).where(ReportClusterLink.removed_by_admin.is_(False)))}
    rows = [[r.receipt_code, CATEGORIES[r.category], CATEGORIES.get(r.analysis.category) if r.analysis else "",
             mask_pii(r.title), r.address or "", r.occurred_at.astimezone(KST).strftime("%Y-%m-%d %H:%M"),
             STATUS_KO.get(r.status, r.status), cluster_of.get(r.id) or "", r.empathy_count]
            for r in db.scalars(select(CitizenReport).order_by(CitizenReport.occurred_at.desc()))]
    audit(db, user, request, "export", target="reports.csv", count=len(rows))
    return _csv("reports.csv", ["접수번호", "시민 선택 유형", "AI 판단 유형", "제목(마스킹)", "주소", "발생 시각", "상태", "이상징후 그룹", "공감 수"], rows)


@router.get("/export/tasks.csv")
def export_tasks_csv(request: Request, db: Session = Depends(get_db), user: AdminUser = Depends(current_user)):
    rows = []
    for t in db.scalars(select(ActionTask).order_by(ActionTask.created_at.desc())):
        c = db.get(IssueCluster, t.cluster_id)
        done = sum(1 for i in (t.checklist or []) if i.get("done"))
        rows.append([t.id, c.title if c else "", t.department, t.assignee or "", TASK_STATUS.get(t.status, t.status),
                     t.due_date.astimezone(KST).strftime("%Y-%m-%d") if t.due_date else "",
                     f"{done}/{len(t.checklist or [])}", t.completed_at.astimezone(KST).strftime("%Y-%m-%d %H:%M") if t.completed_at else ""])
    audit(db, user, request, "export", target="tasks.csv", count=len(rows))
    return _csv("tasks.csv", ["업무번호", "이상징후", "담당 부서", "담당자", "상태", "기한", "점검 항목", "완료 시각"], rows)


# ------------------------------------------------------------------ 관리자 경보


@router.get("/alerts")
def alerts(db: Session = Depends(get_db), user: AdminUser = Depends(current_user)):
    now = datetime.now(timezone.utc)
    out = []
    tasks = db.scalars(select(ActionTask)).all()
    tasked = {t.cluster_id for t in tasks}
    for c in db.scalars(select(IssueCluster).where(IssueCluster.status.in_(["candidate", "confirmed"]),
                                                   IssueCluster.risk_score >= 70).order_by(IssueCluster.risk_score.desc())):
        if c.id not in tasked:
            out.append({"level": "high" if c.risk_score >= 70 else "mid", "kind": "unassigned",
                        "text": f"고위험 이상징후에 점검 업무가 없습니다 · {c.title} (위험도 {round(c.risk_score)})",
                        "link": f"/admin/clusters/{c.id}", "at": c.updated_at})
    for t in tasks:
        if t.status != "done" and t.due_date and t.due_date < now:
            c = db.get(IssueCluster, t.cluster_id)
            out.append({"level": "high", "kind": "overdue", "text": f"점검 업무 기한 지연 · {c.title if c else ''} ({t.assignee or '담당자 미지정'})",
                        "link": f"/admin/tasks/{t.id}", "at": t.due_date})
        if user.role == "staff" and t.assignee == user.name and t.status in ("assigned",):
            out.append({"level": "mid", "kind": "mine", "text": f"나에게 배정된 업무 · 업무 #{t.id}", "link": f"/admin/tasks/{t.id}", "at": t.created_at})
    for e in db.scalars(select(AnalysisEvent).where(AnalysisEvent.event.in_(["cluster_created", "report_linked"]),
                                                    AnalysisEvent.actor == "AI",
                                                    AnalysisEvent.created_at >= now - timedelta(days=3))
                        .order_by(AnalysisEvent.created_at.desc()).limit(5)):
        c = db.get(IssueCluster, e.cluster_id) if e.cluster_id else None
        if c:
            out.append({"level": "info", "kind": e.event,
                        "text": ("새 이상징후 그룹 발견 · " if e.event == "cluster_created" else "새 신고가 이상징후에 합류 · ") + c.title,
                        "link": f"/admin/clusters/{c.id}", "at": e.created_at})
    from ..models import AutomationProposal
    pend = db.scalars(select(AutomationProposal).where(AutomationProposal.status == "pending")).all()
    if pend and user.role == "admin":
        out.append({"level": "mid", "kind": "automation", "text": f"AI 자율 운용 업무 초안 {len(pend)}건 승인 대기",
                    "link": "/admin/automation", "at": max(p.created_at for p in pend)})
    order = {"high": 0, "mid": 1, "info": 2}
    out.sort(key=lambda a: order[a["level"]])
    return {"count": len(out), "items": out[:20], "webhook": bool(settings.alert_webhook_url)}


# ------------------------------------------------------------------ 개인정보 보호 · 감사


@router.get("/security/status")
def security_status(db: Session = Depends(get_db), _: AdminUser = Depends(current_user)):
    img = db.execute(select(func.count(ReportImage.id), func.coalesce(func.sum(ReportImage.blurred_faces), 0),
                            func.coalesce(func.sum(ReportImage.blurred_plates), 0))).one()
    return {
        "masking_rules": [name for name, _, _ in _PATTERNS],
        "images": {"count": img[0], "faces": int(img[1]), "plates": int(img[2])},
        "contacts_encrypted": db.scalar(select(func.count(CitizenReport.id)).where(CitizenReport.contact_enc.is_not(None))) or 0,
        "retention": retention.status(db),
        "notifications": {"count": db.scalar(select(func.count(Notification.id))) or 0,
                          "recent": [{"to": n.to_masked, "message": n.message, "status": n.status, "created_at": n.created_at}
                                     for n in db.scalars(select(Notification).order_by(Notification.created_at.desc()).limit(8))]},
        "audit": [{"actor": a.actor, "action": a.action, "detail": a.detail, "created_at": a.created_at}
                  for a in db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(15))],
        "webhook": bool(settings.alert_webhook_url),
        "rate_limits": ["신고 접수: 같은 사용자 10분에 5건", "신고 조회: 10분에 30회", "유사 신고 검색: 1분에 40회",
                        "'나도 겪었어요': 신고당 1회", "봇 차단용 숨김 입력란"],
    }


@router.post("/security/retention/run")
def retention_run(request: Request, dry_run: bool = False, db: Session = Depends(get_db), user: AdminUser = Depends(require_admin)):
    return retention.run(db, actor=user.name, dry_run=dry_run)
