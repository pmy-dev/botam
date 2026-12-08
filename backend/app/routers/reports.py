import hashlib
import secrets
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, UploadFile
from geoalchemy2.functions import ST_Distance, ST_X, ST_Y
from geoalchemy2.types import Geography
from pydantic import BaseModel
from sqlalchemy import cast, func, select
from sqlalchemy.orm import Session

from ..categories import CATEGORIES, compatibility
from ..config import settings
from ..db import SessionLocal, get_db
from ..llm.embeddings import embed_texts
from ..auth import current_user
from ..models import ActionTask, AdminUser, AnalysisEvent, CitizenEmpathy, CitizenMember, CitizenReport, Notification, IssueCluster, ReportAnalysis, ReportClusterLink, ReportImage, ReportPair
from ..services.linking import analyze_new_report
from .members import member_id_of
from ..services import notify, ratelimit
from ..services.privacy import blur_image, mask_pii
from ..services.structuring import analyze_report

router = APIRouter(prefix="/api/reports", tags=["reports"])

ALLOWED_IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024
STATUS_LABELS = {
    "received": "접수",
    "analyzing": "분석 중",
    "reviewing": "담당자 검토 중",
    "in_progress": "현장 확인 중",
    "resolved": "처리 완료",
    "canceled": "신고 취소",
}


def _point(lng: float, lat: float):
    return func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _run_analysis(report_id: int) -> None:
    db = SessionLocal()
    try:
        report = db.get(CitizenReport, report_id)
        if report:
            analyze_report(db, report)
            analyze_new_report(db, report.id)
    finally:
        db.close()


@router.get("/categories")
def list_categories():
    return [{"code": k, "name": v} for k, v in CATEGORIES.items()]


@router.post("")
async def create_report(
    background: BackgroundTasks,
    category: str = Form(...),
    title: str = Form(..., max_length=200),
    description: str = Form(..., max_length=3000),
    lat: float = Form(...),
    lng: float = Form(...),
    occurred_at: datetime = Form(...),
    address: str | None = Form(None),
    privacy_agreed: bool = Form(...),
    contact: str | None = Form(None),          # 선택: 처리 결과 알림 받을 휴대전화
    notify_agreed: bool = Form(False),
    website: str | None = Form(None),          # 봇 차단용 숨김 필드 (사람은 비워 둠)
    images: list[UploadFile] = File(default=[]),
    request: Request = None,
    db: Session = Depends(get_db),
):
    ratelimit.limit(request, "report", 5, 600, "짧은 시간에 신고가 너무 많습니다. 10분 후 다시 시도해 주세요.")
    if website:
        raise HTTPException(400, "잘못된 요청입니다.")
    if not privacy_agreed:
        raise HTTPException(400, "개인정보 수집·이용 동의가 필요합니다.")
    if category not in CATEGORIES:
        raise HTTPException(400, "알 수 없는 신고 유형입니다.")
    if len(images) > 3:
        raise HTTPException(400, "사진은 최대 3장까지 첨부할 수 있습니다.")
    if len(description.strip()) < 5:
        raise HTTPException(400, "내용을 조금 더 자세히 적어 주세요.")
    try:
        phone = notify.normalize_phone(contact) if (contact and notify_agreed) else None
    except ValueError as e:
        raise HTTPException(400, str(e))

    member = db.get(CitizenMember, member_id_of(request)) if member_id_of(request) else None
    if member and not phone and member.notify_agreed:  # 회원은 가입 때 동의한 번호로 알림
        phone = notify.decrypt(member.phone_enc)
    token = secrets.token_hex(3).upper()  # 조회용 비밀키 6자리 (원문은 저장하지 않음)
    receipt = f"BT-{datetime.now():%y%m%d}-{secrets.token_hex(2).upper()}"
    report = CitizenReport(
        receipt_code=receipt,
        lookup_token_hash=_hash_token(token),
        category=category,
        title=title,
        description=description,
        location=_point(lng, lat),
        address=address,
        occurred_at=occurred_at,
        status="analyzing",
        contact_enc=notify.encrypt(phone) if phone else None,
        member_id=member.id if member else None,
    )
    db.add(report)
    db.flush()
    await _save_images(db, report, images)
    notify.notify_report(db, report, "received")
    db.commit()
    background.add_task(_run_analysis, report.id)
    return {"receipt_code": receipt, "lookup_token": token, "notify": bool(phone), "member": bool(member)}


async def _save_images(db: Session, report: CitizenReport, images: list[UploadFile]) -> None:
    upload_dir = Path(settings.upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    for img in images:
        ext = ALLOWED_IMAGE_TYPES.get(img.content_type or "")
        if not ext:
            raise HTTPException(400, "사진은 JPG, PNG, WEBP 형식만 가능합니다.")
        data = await img.read()
        if len(data) > MAX_IMAGE_BYTES:
            raise HTTPException(400, "사진 1장당 최대 10MB입니다.")
        try:  # 얼굴·번호판 가림 + EXIF(위치) 제거. 원본은 저장하지 않음
            data, found = blur_image(data, ext)
        except ValueError:
            raise HTTPException(400, "사진 파일을 읽을 수 없습니다.")
        out_ext = ".png" if ext == ".png" else ".jpg"
        path = upload_dir / f"{uuid.uuid4().hex}{out_ext}"
        path.write_bytes(data)
        db.add(ReportImage(report_id=report.id, file_path=str(path),
                           mime_type="image/png" if out_ext == ".png" else "image/jpeg",
                           blurred_faces=found["faces"], blurred_plates=found["plates"]))


def _own_report(db: Session, receipt_code: str, token: str, request: Request | None = None) -> CitizenReport:
    """본인 신고 확인: 접수번호+비밀키, 또는 로그인한 회원 본인의 신고."""
    report = db.scalar(select(CitizenReport).where(CitizenReport.receipt_code == receipt_code.strip()))
    mid = member_id_of(request) if request is not None else None
    if report and mid and report.member_id == mid:
        return report
    if not report or not token or not secrets.compare_digest(report.lookup_token_hash, _hash_token(token.strip().upper())):
        raise HTTPException(404, "접수번호 또는 비밀키가 맞지 않습니다.")
    return report


@router.post("/{receipt_code}/cancel")
def cancel_report(receipt_code: str, token: str = Form(""), request: Request = None, db: Session = Depends(get_db)):
    """시민 본인 신고 취소 (현장 점검 시작 전까지)."""
    ratelimit.limit(request, "own", 20, 600, "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.")
    r = _own_report(db, receipt_code, token, request)
    if r.status in ("in_progress", "resolved", "canceled"):
        raise HTTPException(400, "현장 점검이 시작되었거나 이미 처리된 신고는 취소할 수 없습니다.")
    r.status, r.closed_at = "canceled", datetime.now(timezone.utc)
    db.add(AnalysisEvent(event="report_status", actor="시민", report_id=r.id,
                         detail={"before": "접수", "after": "취소", "note": "시민이 직접 취소"}))
    db.commit()
    from ..services.linking import rebuild_clusters
    rebuild_clusters(db)  # 취소된 신고는 이상징후 그룹에서 빠짐
    return {"status": "canceled"}


@router.post("/{receipt_code}/images")
async def add_images(receipt_code: str, token: str = Form(""), images: list[UploadFile] = File(...),
                     request: Request = None, db: Session = Depends(get_db)):
    """시민 사진 보완 (최대 3장, 처리 완료 전까지)."""
    ratelimit.limit(request, "own", 20, 600, "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.")
    r = _own_report(db, receipt_code, token, request)
    if r.status in ("resolved", "canceled"):
        raise HTTPException(400, "처리가 끝난 신고에는 사진을 추가할 수 없습니다.")
    if len(r.images) + len(images) > 3:
        raise HTTPException(400, f"사진은 신고당 최대 3장입니다. (현재 {len(r.images)}장)")
    await _save_images(db, r, images)
    db.commit()
    db.refresh(r)
    return {"images": len(r.images)}


@router.get("/lookup")
def lookup_report(receipt_code: str, token: str = "", request: Request = None, db: Session = Depends(get_db)):
    ratelimit.limit(request, "lookup", 30, 600, "조회 시도가 너무 많습니다. 10분 후 다시 시도해 주세요.")
    report = _own_report(db, receipt_code, token, request)
    # 처리 결과 회신: 이 신고가 속한 이상징후 그룹의 현장 점검 업무 결과
    link = db.scalar(select(ReportClusterLink).where(ReportClusterLink.report_id == report.id,
                                                     ReportClusterLink.removed_by_admin.is_(False)))
    task = None
    if link:
        task = db.scalar(select(ActionTask).where(ActionTask.cluster_id == link.cluster_id)
                         .order_by(ActionTask.created_at.desc()))
    reply = None
    if task:
        reply = {"department": task.department,
                 "status": {"requested": "점검 요청됨", "assigned": "담당자 배정", "in_progress": "현장 점검 중",
                            "done": "조치 완료"}.get(task.status, task.status),
                 "result": task.citizen_reply if task.status == "done" else None,  # 내부 메모(result_note)는 노출하지 않음
                 "completed_at": task.completed_at,
                 "related_reports": len(db.scalars(select(ReportClusterLink.report_id).where(
                     ReportClusterLink.cluster_id == link.cluster_id)).all())}
    return {
        "receipt_code": report.receipt_code,
        "title": report.title,
        "category": CATEGORIES.get(report.category),
        "status": report.status,
        "status_label": STATUS_LABELS.get(report.status, report.status),
        "created_at": report.created_at,
        "linked_with_others": bool(link),
        "reply": reply,
        "can_cancel": report.status in ("received", "analyzing", "reviewing"),
        "can_add_images": report.status not in ("resolved", "canceled") and len(report.images) < 3,
        "image_count": len(report.images),
        "notifications": [{"message": n.message, "to": n.to_masked, "status": n.status, "created_at": n.created_at}
                          for n in db.scalars(select(Notification).where(Notification.report_id == report.id)
                                              .order_by(Notification.created_at))],
    }


class SimilarQuery(BaseModel):
    text: str
    lat: float
    lng: float
    radius_m: float = 300
    category: str | None = None  # 시민이 고른 유형 (호환되는 유형의 신고만 안내)


SIMILAR_MIN = 0.45  # 임베딩 유사도 기준 (text-embedding-3-small 실측 분포 기준)


@router.post("/similar")
def similar_reports(q: SimilarQuery, request: Request = None, db: Session = Depends(get_db)):
    """시민이 신고 작성 중일 때 근처의 비슷한 신고를 보여준다 (중복 신고 감소)."""
    ratelimit.limit(request, "similar", 40, 60, "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.")
    if len(q.text.strip()) < 5:
        return []
    [vec] = embed_texts([q.text])
    here = cast(_point(q.lng, q.lat), Geography)
    dist = ST_Distance(cast(CitizenReport.location, Geography), here)
    sim = (1 - ReportAnalysis.embedding.cosine_distance(vec)).label("sim")
    rows = db.execute(
        select(CitizenReport, dist.label("dist"), sim, ReportAnalysis.category)
        .join(ReportAnalysis)
        .where(func.ST_DWithin(cast(CitizenReport.location, Geography), here, q.radius_m))
        .where(CitizenReport.status.not_in(["resolved", "canceled"]))
        .order_by(sim.desc())
        .limit(10)
    ).all()
    rows = [(r, d, s) for r, d, s, ai_cat in rows
            if s >= SIMILAR_MIN and (not q.category or compatibility(q.category, ai_cat) >= 0.5)][:3]
    return [
        {
            "id": r.id,
            "title": mask_pii(r.title),
            "category": CATEGORIES.get(r.category),
            "distance_m": round(d),
            "similarity": round(s, 3),
            "empathy_count": r.empathy_count,
            "status_label": STATUS_LABELS.get(r.status, r.status),
        }
        for r, d, s in rows
    ]


@router.post("/{report_id}/empathy")
def add_empathy(report_id: int, request: Request = None, db: Session = Depends(get_db)):
    """'나도 겪었어요' — 새 신고를 만드는 대신 기존 신고에 합류."""
    report = db.get(CitizenReport, report_id)
    if not report:
        raise HTTPException(404)
    mid = member_id_of(request)
    if mid and db.get(CitizenEmpathy, (mid, report_id)):
        raise HTTPException(409, "이미 '나도 겪었어요'를 누른 신고입니다.")
    if not ratelimit.once(request, "empathy", report_id) and not mid:
        raise HTTPException(409, "이미 '나도 겪었어요'를 누른 신고입니다.")
    if mid and db.get(CitizenMember, mid):
        db.add(CitizenEmpathy(member_id=mid, report_id=report_id))
    report.empathy_count += 1
    db.commit()
    return {"empathy_count": report.empathy_count}


# ------------------------------------------------------------ 관리자용


@router.get("")
def list_reports(
    category: str | None = None,
    status: str | None = None,
    q: str | None = None,
    clustered: bool | None = None,
    mismatch: bool | None = None,
    limit: int = 500,
    db: Session = Depends(get_db),
    _: AdminUser = Depends(current_user),
):
    """관리자 신고 목록. q=제목·내용·주소 검색, clustered=이상징후 그룹 포함 여부, mismatch=시민 유형≠AI 유형."""
    cluster_of = {l.report_id: l.cluster_id for l in db.scalars(
        select(ReportClusterLink).where(ReportClusterLink.removed_by_admin.is_(False)))}
    stmt = (
        select(CitizenReport, ST_X(CitizenReport.location), ST_Y(CitizenReport.location))
        .order_by(CitizenReport.occurred_at.desc())
        .limit(limit)
    )
    if category:
        stmt = stmt.where(CitizenReport.category == category)
    if status:
        stmt = stmt.where(CitizenReport.status == status)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(CitizenReport.title.ilike(like) | CitizenReport.description.ilike(like) | CitizenReport.address.ilike(like))
    out = []
    for r, x, y in db.execute(stmt).all():
        a = r.analysis
        cid = cluster_of.get(r.id)
        if clustered is not None and bool(cid) != clustered:
            continue
        if mismatch and not (a and a.category != r.category):
            continue
        out.append({
            "id": r.id, "receipt_code": r.receipt_code, "category": r.category,
            "category_name": CATEGORIES.get(r.category), "title": r.title, "status": r.status,
            "lng": x, "lat": y, "address": r.address, "occurred_at": r.occurred_at,
            "empathy_count": r.empathy_count, "is_synthetic": r.is_synthetic, "image_count": len(r.images),
            "ai_category": a.category if a else None, "severity": a.severity if a else None, "cluster_id": cid,
        })
    return out


@router.get("/{report_id}")
def get_report(report_id: int, db: Session = Depends(get_db), _: AdminUser = Depends(current_user)):
    row = db.execute(
        select(CitizenReport, ST_X(CitizenReport.location), ST_Y(CitizenReport.location)).where(
            CitizenReport.id == report_id
        )
    ).first()
    if not row:
        raise HTTPException(404)
    r, x, y = row
    a = r.analysis
    link = db.scalar(select(ReportClusterLink).where(ReportClusterLink.report_id == r.id,
                                                     ReportClusterLink.removed_by_admin.is_(False)))
    cluster = db.get(IssueCluster, link.cluster_id) if link else None

    similar = []
    if a is not None and a.embedding is not None:
        here = cast(CitizenReport.location, Geography)
        me = cast(_point(x, y), Geography)
        sim = (1 - ReportAnalysis.embedding.cosine_distance(a.embedding)).label("sim")
        rows = db.execute(
            select(CitizenReport, sim, ST_Distance(here, me).label("dist"))
            .join(ReportAnalysis).where(CitizenReport.id != r.id, func.ST_DWithin(here, me, 500))
            .order_by(sim.desc()).limit(5)).all()
        similar = [{"id": o.id, "title": o.title, "category": o.category, "category_name": CATEGORIES[o.category],
                    "similarity": round(s, 3), "distance_m": round(d), "occurred_at": o.occurred_at,
                    "hours_apart": round(abs((o.occurred_at - r.occurred_at).total_seconds()) / 3600, 1)}
                   for o, s, d in rows]

    pairs = db.scalars(select(ReportPair).where((ReportPair.a_id == r.id) | (ReportPair.b_id == r.id))
                       .order_by(ReportPair.rule_score.desc())).all()
    others = {o.id: o for o in db.scalars(select(CitizenReport).where(
        CitizenReport.id.in_([p.b_id if p.a_id == r.id else p.a_id for p in pairs])))}
    events = db.scalars(select(AnalysisEvent).where(AnalysisEvent.report_id == r.id)
                        .order_by(AnalysisEvent.created_at)).all()
    return {
        "id": r.id, "receipt_code": r.receipt_code, "category": r.category,
        "category_name": CATEGORIES.get(r.category), "title": r.title, "description": r.description,
        "status": r.status, "lng": x, "lat": y, "address": r.address, "occurred_at": r.occurred_at,
        "created_at": r.created_at, "empathy_count": r.empathy_count, "is_synthetic": r.is_synthetic,
        "images": [{"url": f"/api/uploads/{Path(i.file_path).name}", "faces": i.blurred_faces or 0, "plates": i.blurred_plates or 0} for i in r.images],
        "analysis": None if not a else {
            "category": a.category, "category_name": CATEGORIES.get(a.category), "extracted": a.extracted,
            "severity": a.severity, "llm_model": a.llm_model, "embed_model": a.embed_model, "analyzed_at": a.analyzed_at},
        "cluster": None if not cluster else {"id": cluster.id, "title": cluster.title, "risk_score": cluster.risk_score,
                                             "status": cluster.status},
        "similar": similar,
        "pairs": [{"other_id": o_id, "other_title": others[o_id].title,
                   "other_category": others[o_id].category, "semantic_sim": round(p.semantic_sim, 3),
                   "distance_m": round(p.distance_m), "hours_apart": round(p.hours_apart, 1), "compat": p.compat,
                   "rule_score": p.rule_score, "verdict": p.llm_verdict, "confidence": p.llm_confidence,
                   "reason": p.llm_reason, "admin_override": p.admin_override}
                  for p in pairs for o_id in [p.b_id if p.a_id == r.id else p.a_id]],
        "history": [{"event": e.event, "actor": e.actor, "detail": e.detail, "created_at": e.created_at,
                     "cluster_id": e.cluster_id} for e in events],
    }


class ReportStatusIn(BaseModel):
    status: str
    note: str | None = None


@router.patch("/{report_id}")
def update_report_status(report_id: int, body: ReportStatusIn, db: Session = Depends(get_db),
                         user: AdminUser = Depends(current_user)):
    if body.status not in STATUS_LABELS:
        raise HTTPException(400, "알 수 없는 상태")
    r = db.get(CitizenReport, report_id)
    if not r:
        raise HTTPException(404)
    before = r.status
    r.status = body.status
    if body.status in ("resolved", "canceled"):
        r.closed_at = datetime.now(timezone.utc)
        if body.status == "resolved" and before != "resolved":
            notify.notify_report(db, r, "resolved", reply=body.note)
    db.add(AnalysisEvent(event="report_status", actor=user.name, report_id=r.id,
                         detail={"before": STATUS_LABELS.get(before), "after": STATUS_LABELS[body.status], "note": body.note}))
    db.commit()
    return {"status": r.status}


@router.post("/{report_id}/analyze")
def reanalyze(report_id: int, db: Session = Depends(get_db), _: AdminUser = Depends(current_user)):
    report = db.get(CitizenReport, report_id)
    if not report:
        raise HTTPException(404)
    a = analyze_report(db, report)
    return {"category": a.category, "extracted": a.extracted, "llm_model": a.llm_model}
