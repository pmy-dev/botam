from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import COOKIE, SESSION_HOURS, current_user, make_token, verify_password
from ..db import get_db
from ..models import AdminUser, AuditLog
from ..services import ratelimit

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginIn(BaseModel):
    username: str
    password: str


def _user(u: AdminUser) -> dict:
    return {"id": u.id, "username": u.username, "name": u.name, "role": u.role, "department": u.department}


@router.post("/login")
def login(body: LoginIn, response: Response, request: Request, db: Session = Depends(get_db)):
    ratelimit.limit(request, "login", 10, 600, "로그인 시도가 너무 많습니다. 10분 후 다시 시도해 주세요.")
    u = db.scalar(select(AdminUser).where(AdminUser.username == body.username.strip()))
    if not u or not u.active or not verify_password(body.password, u.password_hash):
        db.add(AuditLog(actor=body.username[:50], action="login_failed", ip=ratelimit.client_key(request)))
        db.commit()
        raise HTTPException(401, "아이디 또는 비밀번호가 올바르지 않습니다.")
    db.add(AuditLog(actor=u.name, action="login", ip=ratelimit.client_key(request)))
    u.last_login_at = datetime.now(timezone.utc)
    db.commit()
    response.set_cookie(COOKIE, make_token(u.id), max_age=SESSION_HOURS * 3600, httponly=True, samesite="lax")
    return _user(u)


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE)
    return {"ok": True}


@router.get("/me")
def me(user: AdminUser = Depends(current_user)):
    return _user(user)
