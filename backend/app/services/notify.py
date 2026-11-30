"""시민 알림 + 관리자 경보.

- 시민 연락처는 선택 입력이며 Fernet(AES)으로 암호화 저장. 화면·로그에는 가린 번호만 남긴다.
- 시민 알림: 접수 / 현장 점검 시작 / 조치 완료(시민 회신) 시점에 발송.
  시제품은 문자·알림톡 대행사 연동 없이 '모의 발송'으로 기록만 남긴다 (실증 시 대행사 API 연결).
- 관리자 경보: 고위험 이상징후 발생 시 ALERT_WEBHOOK_URL(메신저 웹훅)이 설정돼 있으면 POST.
"""

import base64
import hashlib
import json
import re
import threading
import urllib.request

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy.orm import Session

from ..config import settings
from ..models import CitizenReport, Notification

_fernet = Fernet(base64.urlsafe_b64encode(hashlib.sha256(("contact:" + settings.secret_key).encode()).digest()))
PHONE_RE = re.compile(r"^01[016789]-?\d{3,4}-?\d{4}$")


def normalize_phone(raw: str | None) -> str | None:
    if not raw:
        return None
    p = re.sub(r"[\s-]", "", raw)
    if not PHONE_RE.match(p):
        raise ValueError("휴대전화 번호 형식이 올바르지 않습니다.")
    return p


def encrypt(v: str) -> str:
    return _fernet.encrypt(v.encode()).decode()


def decrypt(v: str | None) -> str | None:
    if not v:
        return None
    try:
        return _fernet.decrypt(v.encode()).decode()
    except InvalidToken:
        return None


def mask_phone(p: str) -> str:
    return f"{p[:3]}-****-{p[-4:]}"


TEMPLATES = {
    "received": "[CITY SIGNAL] 신고가 접수되었습니다. 접수번호 {code}. 처리 상황은 접수번호와 비밀번호로 확인할 수 있습니다.",
    "in_progress": "[CITY SIGNAL] 신고({code})에 대해 {dept}에서 현장 점검을 시작했습니다.",
    "resolved": "[CITY SIGNAL] 신고({code}) 처리가 완료되었습니다. {reply}",
}


def notify_report(db: Session, report: CitizenReport, kind: str, **kw) -> None:
    phone = decrypt(report.contact_enc)
    if not phone:
        return
    msg = TEMPLATES[kind].format(code=report.receipt_code, dept=kw.get("dept", "담당 부서"),
                                 reply=(kw.get("reply") or "자세한 내용은 신고 조회 화면에서 확인하세요.")[:120])
    db.add(Notification(report_id=report.id, channel="SMS", to_masked=mask_phone(phone), message=msg))


def send_webhook(payload: dict) -> None:
    """메신저 웹훅 (비동기, 실패 무시). URL 미설정이면 아무것도 하지 않음."""
    url = settings.alert_webhook_url
    if not url:
        return

    def _post():
        try:
            req = urllib.request.Request(url, data=json.dumps(payload, ensure_ascii=False).encode(),
                                         headers={"Content-Type": "application/json"})
            urllib.request.urlopen(req, timeout=3)
        except Exception:
            pass

    threading.Thread(target=_post, daemon=True).start()
