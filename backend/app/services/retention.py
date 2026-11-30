"""개인정보 보관기간 관리: 처리 완료·취소 후 1년이 지난 신고의 개인정보를 파기한다.

파기 대상: 첨부 사진(파일·기록), 알림용 연락처, 신고 본문(개인정보 마스킹 + 요약만 남김), 정밀 위치(약 100m 단위로 낮춤)
유지 대상: 유형·발생 시기·처리 결과 등 통계용 정보 (개인 식별 불가)
"""

from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..models import AuditLog, CitizenReport, ReportImage
from .privacy import mask_pii

RETENTION_DAYS = 365
_last_run: dict = {}


def candidates(db: Session, now: datetime | None = None):
    now = now or datetime.now(timezone.utc)
    return select(CitizenReport).where(CitizenReport.purged_at.is_(None),
                                       CitizenReport.status.in_(["resolved", "canceled"]),
                                       CitizenReport.closed_at.is_not(None),
                                       CitizenReport.closed_at < now - timedelta(days=RETENTION_DAYS))


def run(db: Session, actor: str = "시스템(자동)", dry_run: bool = False) -> dict:
    now = datetime.now(timezone.utc)
    targets = db.scalars(candidates(db, now)).all()
    images = 0
    if not dry_run:
        for r in targets:
            for img in db.scalars(select(ReportImage).where(ReportImage.report_id == r.id)):
                Path(img.file_path).unlink(missing_ok=True)
                db.delete(img)
                images += 1
            r.contact_enc = None
            r.description = f"[보관기간 경과로 상세 내용 파기] {mask_pii(r.title)}"
            r.title = mask_pii(r.title)
            r.purged_at = now
        if targets:  # 위치를 약 100m 단위로 낮춤
            db.execute(update(CitizenReport).where(CitizenReport.id.in_([t.id for t in targets]))
                       .values(location=func.ST_SnapToGrid(CitizenReport.location, 0.001)))
        db.add(AuditLog(actor=actor, action="retention_purge",
                        detail={"reports": len(targets), "images": images, "retention_days": RETENTION_DAYS}))
        db.commit()
    result = {"run_at": now.isoformat(), "dry_run": dry_run, "reports": len(targets), "images": images}
    if not dry_run:
        _last_run.update(result)
    return result


def status(db: Session) -> dict:
    now = datetime.now(timezone.utc)
    soon = db.scalar(select(func.count(CitizenReport.id)).where(
        CitizenReport.purged_at.is_(None), CitizenReport.closed_at.is_not(None),
        CitizenReport.closed_at < now - timedelta(days=RETENTION_DAYS - 30))) or 0
    return {
        "retention_days": RETENTION_DAYS,
        "due_now": len(db.scalars(candidates(db, now)).all()),
        "due_within_30d": soon,
        "purged_total": db.scalar(select(func.count(CitizenReport.id)).where(CitizenReport.purged_at.is_not(None))) or 0,
        "last_run": _last_run or None,
    }
