"""시민 앱용 공개 통계 (로그인 불필요, 개인정보 없음)."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import CitizenReport, IssueCluster

router = APIRouter(prefix="/api/public", tags=["public"])


@router.get("/stats")
def public_stats(db: Session = Depends(get_db)):
    since = datetime.now(timezone.utc) - timedelta(days=60)
    total = db.scalar(select(func.count(CitizenReport.id)).where(CitizenReport.occurred_at >= since)) or 0
    resolved = db.scalar(select(func.count(CitizenReport.id)).where(CitizenReport.occurred_at >= since,
                                                      CitizenReport.status == "resolved")) or 0
    found = db.scalar(select(func.count()).select_from(IssueCluster).where(IssueCluster.status != "false_positive")) or 0
    fixed = db.scalar(select(func.count()).select_from(IssueCluster).where(IssueCluster.status == "resolved")) or 0
    return {"total_reports": total, "resolved_rate": round(resolved / max(total, 1) * 100, 1),
            "issues_found": found, "issues_resolved": fixed}


@router.get("/stats/detail")
def public_stats_detail(db: Session = Depends(get_db)):
    """우리 동네 신고 현황 상세: 유형별 접수, 처리 단계, AI가 찾은 숨은 문제 (집계·제목만, 개인정보 없음)"""
    from collections import Counter

    from ..categories import CATEGORIES
    from ..models import ReportClusterLink

    now = datetime.now(timezone.utc)
    since = now - timedelta(days=60)
    reports = db.scalars(select(CitizenReport).where(CitizenReport.occurred_at >= since)).all()
    by_cat = Counter(r.category for r in reports)
    done_cat = Counter(r.category for r in reports if r.status == "resolved")
    weeks = []
    for i in range(8, 0, -1):
        a, b = now - timedelta(days=7 * i), now - timedelta(days=7 * (i - 1))
        weeks.append({"start": a.date().isoformat(), "count": sum(a <= r.occurred_at < b for r in reports)})
    clusters = db.scalars(select(IssueCluster).where(IssueCluster.status != "false_positive")
                          .order_by(IssueCluster.last_seen_at.desc())).all()
    issues = []
    for c in clusters:
        ids = db.scalars(select(ReportClusterLink.report_id).where(ReportClusterLink.cluster_id == c.id)).all()
        cats = Counter(db.scalars(select(CitizenReport.category).where(CitizenReport.id.in_(ids))))
        issues.append({"id": c.id, "title": c.title, "reports": len(ids), "status": c.status,
                       "category": cats.most_common(1)[0][0] if cats else "other", "last_seen_at": c.last_seen_at})
    return {
        "days": 60, "total": len(reports),
        "by_category": [{"key": k, "name": CATEGORIES.get(k, k), "count": v, "resolved": done_cat.get(k, 0)}
                        for k, v in by_cat.most_common()],
        "by_status": dict(Counter(r.status for r in reports)),
        "weeks": weeks,
        "issues": issues,
    }


@router.get("/issues/{cid}")
def public_issue(cid: int, db: Session = Depends(get_db)):
    """AI가 찾은 숨은 문제 상세 (시민 공개용: 요약·진행 단계·집계만, 개별 신고 내용·개인정보 없음)"""
    from collections import Counter

    from fastapi import HTTPException
    from geoalchemy2.functions import ST_X, ST_Y

    from ..categories import CATEGORIES
    from ..models import ActionTask, ReportClusterLink

    c = db.get(IssueCluster, cid)
    if not c or c.status == "false_positive":
        raise HTTPException(404, "찾을 수 없는 문제입니다.")
    lng, lat = db.execute(select(ST_X(IssueCluster.center), ST_Y(IssueCluster.center)).where(IssueCluster.id == cid)).one()
    ids = db.scalars(select(ReportClusterLink.report_id).where(ReportClusterLink.cluster_id == cid)).all()
    rows = db.execute(select(CitizenReport, ST_X(CitizenReport.location), ST_Y(CitizenReport.location))
                      .where(CitizenReport.id.in_(ids)).order_by(CitizenReport.occurred_at)).all()
    rs = [r for r, _, _ in rows]
    from ..services.linking import _nearby_facilities
    facilities = _nearby_facilities(db, lng, lat, c.radius_m or 0)
    cats = Counter(r.category for r in rs)
    task = db.scalars(select(ActionTask).where(ActionTask.cluster_id == cid).order_by(ActionTask.created_at.desc())).first()
    return {
        "id": c.id, "title": c.title, "status": c.status, "summary": c.summary,
        "reports": len(rs), "empathy": sum(r.empathy_count or 0 for r in rs),
        "categories": [{"key": k, "name": CATEGORIES.get(k, k), "count": v} for k, v in cats.most_common()],
        "first_seen_at": c.first_seen_at, "last_seen_at": c.last_seen_at,
        "lat": lat, "lng": lng, "radius_m": round(c.radius_m or 0),
        # 신고 위치는 약 10m 단위로 반올림해 공개 (정확한 위치는 관리자 화면에서만)
        "points": [{"n": i + 1, "lat": round(y, 4), "lng": round(x, 4), "category": r.category,
                    "occurred_at": r.occurred_at} for i, (r, x, y) in enumerate(rows)],
        "facilities": [{"kind": f["kind"], "name": f["kind_name"], "lat": f["lat"], "lng": f["lng"],
                        "distance_m": f["distance_m"]} for f in facilities],
        "department": (task.department if task else c.suggested_agency),
        "task": {"status": task.status, "due_date": task.due_date, "completed_at": task.completed_at,
                 "reply": task.citizen_reply} if task else None,
    }
