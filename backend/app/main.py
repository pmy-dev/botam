import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .auth import current_user, seed_users
from .config import settings
from .db import SessionLocal, init_db
from .routers import admin, auth_routes, automation, busan, geo, members, ops, public, reports, security
from .services import automation as automation_svc
from .services import retention


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    with SessionLocal() as db:
        seed_users(db)

    async def daily_retention():  # 매일 1회 보관기간 경과 개인정보 자동 파기
        while True:
            await asyncio.to_thread(lambda: retention.run(SessionLocal()))
            await asyncio.sleep(24 * 3600)

    async def automation_loop():  # 30분마다 AI 자율 운용 규칙 점검 (업무 초안 생성, 승인은 담당자)
        await asyncio.sleep(60)
        while True:
            def tick():
                with SessionLocal() as db:
                    automation_svc.run(db)
            try:
                await asyncio.to_thread(tick)
            except Exception as e:  # noqa: BLE001 — 주기 작업이 서버를 멈추지 않게
                print("automation run failed:", e)
            await asyncio.sleep(30 * 60)

    tasks = [asyncio.create_task(daily_retention()), asyncio.create_task(automation_loop())]
    yield
    for t in tasks:
        t.cancel()


app = FastAPI(title="보탬", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 시민용 (로그인 불필요): 신고 접수·조회·유사 신고·공감, 주소 검색, 공개 통계
app.include_router(reports.router)
app.include_router(geo.router)
app.include_router(public.router)
app.include_router(members.router)
app.include_router(auth_routes.router)

# 관리자용 (로그인 필요)
login_required = [Depends(current_user)]
app.include_router(admin.router, dependencies=login_required)
app.include_router(ops.router, dependencies=login_required)
app.include_router(busan.router, dependencies=login_required)
app.include_router(security.router, dependencies=login_required)
app.include_router(automation.router, dependencies=login_required)


@app.get("/api/health")
def health():
    return {
        "ok": True,
        "ai": {
            "llm": settings.llm_model_label,
            "embedding": settings.openai_embed_model if settings.openai_enabled else "mock(해시)",
        },
    }
