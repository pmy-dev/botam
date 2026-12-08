from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings

engine = create_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    from . import models  # noqa: F401  (테이블 등록)

    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    Base.metadata.create_all(engine)
    # 기존 DB 에 새 컬럼 추가 (간이 마이그레이션)
    with engine.begin() as conn:
        for stmt in (
            "ALTER TABLE action_tasks ADD COLUMN IF NOT EXISTS checklist JSON",
            "ALTER TABLE action_tasks ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ",
            "ALTER TABLE report_images ADD COLUMN IF NOT EXISTS blurred_faces INTEGER DEFAULT 0",
            "ALTER TABLE report_images ADD COLUMN IF NOT EXISTS blurred_plates INTEGER DEFAULT 0",
            "ALTER TABLE action_tasks ADD COLUMN IF NOT EXISTS citizen_reply TEXT",
            "ALTER TABLE citizen_reports ADD COLUMN IF NOT EXISTS contact_enc TEXT",
            "ALTER TABLE citizen_reports ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ",
            "ALTER TABLE citizen_reports ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ",
            "ALTER TABLE citizen_reports ADD COLUMN IF NOT EXISTS member_id INTEGER REFERENCES citizen_members(id) ON DELETE SET NULL",
            "CREATE INDEX IF NOT EXISTS ix_citizen_reports_member_id ON citizen_reports (member_id)",
        ):
            conn.execute(text(stmt))
