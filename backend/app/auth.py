"""관리자 인증: PBKDF2 비밀번호 해시 + HMAC 서명 세션 쿠키(HttpOnly).

역할
- admin : 관리자. 이상징후 판단(인정·오탐·병합·분리), 업무 생성, 모든 기능
- staff : 담당자. 조회와 배정받은 업무 처리
"""

import base64
import hashlib
import hmac
import json
import secrets
import time

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import AdminUser

COOKIE = "cs_session"
SESSION_HOURS = 8


def hash_password(pw: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 200_000)
    return f"pbkdf2${salt}${dk.hex()}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, salt, _ = stored.split("$")
    except ValueError:
        return False
    return hmac.compare_digest(hash_password(pw, salt), stored)


def _signing_key() -> bytes:
    """SECRET_KEY 가 비었거나 기본값·짧은 값이면 실행마다 무작위 키를 쓴다 (빈 키로 세션 위조되는 것 방지)."""
    k = settings.secret_key or ""
    if len(k) < 16 or k == "dev-only-change-me":
        global _FALLBACK_KEY
        if _FALLBACK_KEY is None:
            _FALLBACK_KEY = secrets.token_bytes(32)
            print("WARNING: SECRET_KEY 미설정 — 임시 무작위 키 사용 (서버 재시작 시 로그인 세션 초기화). .env 에 32자 이상 무작위 값을 넣으세요.")
        return _FALLBACK_KEY
    return k.encode()


_FALLBACK_KEY: bytes | None = None


def _sign(payload: bytes) -> str:
    return hmac.new(_signing_key(), payload, hashlib.sha256).hexdigest()


def make_token(user_id: int) -> str:
    payload = base64.urlsafe_b64encode(json.dumps({"uid": user_id, "exp": int(time.time()) + SESSION_HOURS * 3600}).encode())
    return f"{payload.decode()}.{_sign(payload)}"


def read_token(token: str | None) -> int | None:
    if not token or "." not in token:
        return None
    payload, sig = token.rsplit(".", 1)
    if not hmac.compare_digest(_sign(payload.encode()), sig):
        return None
    data = json.loads(base64.urlsafe_b64decode(payload))
    return data["uid"] if data["exp"] > time.time() else None


def current_user(request: Request, db: Session = Depends(get_db)) -> AdminUser:
    uid = read_token(request.cookies.get(COOKIE))
    user = db.get(AdminUser, uid) if uid else None
    if not user or not user.active:
        raise HTTPException(401, "로그인이 필요합니다.")
    return user


def require_admin(user: AdminUser = Depends(current_user)) -> AdminUser:
    if user.role != "admin":
        raise HTTPException(403, "관리자 권한이 필요한 작업입니다.")
    return user


DEMO_PASSWORD = "citysignal2026!"


def seed_users(db: Session) -> None:
    """시연용 계정 (최초 1회). 운영 시에는 비밀번호를 바꾸고 이 함수를 끈다."""
    if db.scalar(select(AdminUser.id).limit(1)):
        return
    from .services.response import STAFF
    db.add(AdminUser(username="admin", name="도시시설 관리자", role="admin", department="스마트도시과",
                     password_hash=hash_password(DEMO_PASSWORD)))
    for i, s in enumerate(STAFF, 1):
        db.add(AdminUser(username=f"staff{i}", name=s["name"], role="staff", department=s["department"],
                         password_hash=hash_password(DEMO_PASSWORD)))
    db.commit()
