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
