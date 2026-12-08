"""시민 선택 회원 (가입·로그인·나의 보탬·탈퇴).

가입하지 않아도 신고·조회는 그대로 가능하다. 가입하면 신고가 계정에 모여 보탬 점수·배지가 쌓인다.
- 로그인 아이디 = 휴대전화 번호. 원문은 저장하지 않고 조회용 해시와 알림용 암호문만 저장한다.
- 본인 인증(SMS)은 실증 단계에서 발송 대행사와 연동한다. 시제품은 번호 형식만 확인한다.
"""

import base64
import hashlib
import hmac
import json
import re
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..auth import _sign, hash_password, verify_password
from ..config import settings
from ..db import get_db
from ..models import CitizenMember, CitizenReport
from ..services import notify, ratelimit, reward

router = APIRouter(prefix="/api/citizen", tags=["citizen-members"])

COOKIE = "cs_citizen"
SESSION_DAYS = 30
NICK_RE = re.compile(r"^[가-힣A-Za-z0-9_ ]{2,12}$")


def phone_hash(phone: str) -> str:
    return hashlib.sha256(f"member:{settings.secret_key}:{phone}".encode()).hexdigest()


def _make(mid: int) -> str:
    payload = base64.urlsafe_b64encode(json.dumps({"mid": mid, "exp": int(time.time()) + SESSION_DAYS * 86400}).encode())
    return f"{payload.decode()}.{_sign(payload)}"


def member_id_of(request: Request) -> int | None:
    tok = request.cookies.get(COOKIE)
    if not tok or "." not in tok:
        return None
    payload, sig = tok.rsplit(".", 1)
    if not hmac.compare_digest(_sign(payload.encode()), sig):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(payload))
    except ValueError:
        return None
    return data.get("mid") if data.get("exp", 0) > time.time() else None


def optional_member(request: Request, db: Session = Depends(get_db)) -> CitizenMember | None:
    mid = member_id_of(request)
    return db.get(CitizenMember, mid) if mid else None


def current_member(m: CitizenMember | None = Depends(optional_member)) -> CitizenMember:
    if not m:
        raise HTTPException(401, "로그인이 필요합니다.")
    return m


def _set_cookie(resp: Response, mid: int) -> None:
    resp.set_cookie(COOKIE, _make(mid), max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax")


class JoinIn(BaseModel):
    nickname: str
    phone: str
    password: str
    privacy_agreed: bool
    notify_agreed: bool = False


class LoginIn(BaseModel):
    phone: str
    password: str


@router.post("/join")
def join(body: JoinIn, resp: Response, request: Request, db: Session = Depends(get_db)):
    ratelimit.limit(request, "join", 5, 3600, "가입 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.")
    if not body.privacy_agreed:
        raise HTTPException(400, "개인정보 수집·이용 동의가 필요합니다.")
    nick = body.nickname.strip()
    if not NICK_RE.match(nick):
        raise HTTPException(400, "닉네임은 한글·영문·숫자 2~12자로 정해 주세요.")
    try:
        phone = notify.normalize_phone(body.phone)
    except ValueError as e:
        raise HTTPException(400, str(e))
    if not phone:
        raise HTTPException(400, "휴대전화 번호를 입력해 주세요.")
    if len(body.password) < 8 or not re.search(r"[A-Za-z]", body.password) or not re.search(r"\d", body.password):
        raise HTTPException(400, "비밀번호는 영문과 숫자를 섞어 8자 이상으로 정해 주세요.")
    if db.scalar(select(CitizenMember.id).where(CitizenMember.phone_hash == phone_hash(phone))):
        raise HTTPException(409, "이미 가입된 휴대전화 번호입니다. 로그인해 주세요.")
    if db.scalar(select(CitizenMember.id).where(CitizenMember.nickname == nick)):
        raise HTTPException(409, "이미 쓰고 있는 닉네임입니다.")
    m = CitizenMember(nickname=nick, phone_hash=phone_hash(phone), phone_enc=notify.encrypt(phone),
                      password_hash=hash_password(body.password), notify_agreed=body.notify_agreed,
                      last_login_at=datetime.now(timezone.utc))
    db.add(m)
    db.commit()
    _set_cookie(resp, m.id)
    return {"nickname": m.nickname}


@router.post("/login")
def login(body: LoginIn, resp: Response, request: Request, db: Session = Depends(get_db)):
    ratelimit.limit(request, "member_login", 10, 600, "로그인 시도가 너무 많습니다. 10분 후 다시 시도해 주세요.")
    try:
        phone = notify.normalize_phone(body.phone)
    except ValueError:
        phone = None
    m = db.scalar(select(CitizenMember).where(CitizenMember.phone_hash == phone_hash(phone))) if phone else None
    if not m or not verify_password(body.password, m.password_hash):
        raise HTTPException(401, "휴대전화 번호 또는 비밀번호가 맞지 않습니다.")
    m.last_login_at = datetime.now(timezone.utc)
    db.commit()
    _set_cookie(resp, m.id)
    return {"nickname": m.nickname}


@router.post("/logout")
def logout(resp: Response):
    resp.delete_cookie(COOKIE)
    return {"ok": True}


@router.get("/session")
def session(m: CitizenMember | None = Depends(optional_member), db: Session = Depends(get_db)):
    """로그인 여부와 간단한 보탬 점수 (홈·신고 화면용). 로그인하지 않았으면 member=null."""
    if not m:
        return {"member": None}
    r = reward.compute(db, m.id)
    return {"member": {"nickname": m.nickname, "score": r["score"], "breakdown": r["breakdown"], "tier": r["tier"]}}


@router.get("/me")
def me(m: CitizenMember = Depends(current_member), db: Session = Depends(get_db)):
    r = reward.compute(db, m.id)
    phone = notify.decrypt(m.phone_enc)
    return {"nickname": m.nickname, "phone": notify.mask_phone(phone) if phone else None,
            "joined_at": m.created_at, "notify_agreed": m.notify_agreed, **r}


@router.get("/rules")
def rules():
    """보탬 점수·배지 규칙 (화면 안내용)."""
    return {
        "base": reward.BASE, "daily_cap": reward.DAILY_ACTIVITY_CAP, "points": reward.POINTS,
        "tiers": [{"at": a, "name": n, "icon": i, "desc": d, "benefit": reward.BENEFITS.get(n)} for a, n, i, d in reward.TIERS],
        "badges": [{"code": c, "name": n, "icon": i, "desc": d} for c, n, i, d in reward.BADGES],
    }


@router.get("/community")
def community(db: Session = Depends(get_db)):
    """공개 집계: 등급별 회원 수 (닉네임·순위는 공개하지 않음)."""
    return {"members": reward.member_count(db), "tiers": reward.tier_counts(db)}


@router.delete("/me")
def withdraw(resp: Response, m: CitizenMember = Depends(current_member), db: Session = Depends(get_db)):
    """탈퇴: 회원 정보를 지우고, 신고는 남기되 계정 연결만 끊는다 (도시문제 기록은 유지)."""
    db.execute(update(CitizenReport).where(CitizenReport.member_id == m.id).values(member_id=None))
    db.delete(m)
    db.commit()
    resp.delete_cookie(COOKIE)
    return {"ok": True}
