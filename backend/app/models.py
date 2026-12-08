from datetime import datetime

from geoalchemy2 import Geometry
from pgvector.sqlalchemy import Vector
from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .config import settings
from .db import Base


class CitizenReport(Base):
    __tablename__ = "citizen_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    receipt_code: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    lookup_token_hash: Mapped[str] = mapped_column(String(128))
    category: Mapped[str] = mapped_column(String(30), index=True)  # 시민이 고른 유형
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    location = mapped_column(Geometry("POINT", srid=4326), nullable=False)
    address: Mapped[str | None] = mapped_column(String(300))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default="received")  # received/analyzing/reviewing/in_progress/resolved
    empathy_count: Mapped[int] = mapped_column(Integer, default=0)  # "나도 겪었어요"
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=False)  # 가상 데이터 표시
    synthetic_label: Mapped[str | None] = mapped_column(String(30))  # 가상 데이터 정답(시나리오 ID), 평가용
    contact_enc: Mapped[str | None] = mapped_column(Text)  # 알림용 연락처 (선택, 암호화 저장)
    member_id: Mapped[int | None] = mapped_column(ForeignKey("citizen_members.id", ondelete="SET NULL"), index=True)  # 선택 회원
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # 처리 완료·취소 시각 (보관기간 기산점)
    purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # 보관기간 경과로 개인정보 파기한 시각
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    images: Mapped[list["ReportImage"]] = relationship(back_populates="report")
    analysis: Mapped["ReportAnalysis | None"] = relationship(back_populates="report", uselist=False)


class ReportImage(Base):
    __tablename__ = "report_images"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("citizen_reports.id", ondelete="CASCADE"))
    file_path: Mapped[str] = mapped_column(String(500))
    mime_type: Mapped[str] = mapped_column(String(50))
    blurred_faces: Mapped[int] = mapped_column(Integer, default=0)   # 자동 가림 처리한 얼굴 수
    blurred_plates: Mapped[int] = mapped_column(Integer, default=0)  # 자동 가림 처리한 번호판 수
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    report: Mapped[CitizenReport] = relationship(back_populates="images")


class ReportAnalysis(Base):
    __tablename__ = "report_analyses"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("citizen_reports.id", ondelete="CASCADE"), unique=True)
    category: Mapped[str] = mapped_column(String(30), index=True)  # AI가 판단한 표준 유형
    extracted: Mapped[dict] = mapped_column(JSON)  # 시설물·증상·위험 표현·요약·불확실성
    severity: Mapped[str] = mapped_column(String(10))
    embedding = mapped_column(Vector(settings.embed_dim))
    llm_model: Mapped[str] = mapped_column(String(60))
    embed_model: Mapped[str] = mapped_column(String(60))
    analyzed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    report: Mapped[CitizenReport] = relationship(back_populates="analysis")


class IssueCluster(Base):
    __tablename__ = "issue_clusters"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    summary: Mapped[str] = mapped_column(Text, default="")
    cause_hypothesis: Mapped[str] = mapped_column(Text, default="")  # 공통 원인 후보
    recommendation: Mapped[str] = mapped_column(Text, default="")
    center = mapped_column(Geometry("POINT", srid=4326))
    radius_m: Mapped[float] = mapped_column(Float, default=0)
    first_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    risk_score: Mapped[float] = mapped_column(Float, default=0)
    risk_factors: Mapped[dict] = mapped_column(JSON, default=dict)
    suggested_agency: Mapped[str | None] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(20), default="candidate")  # candidate/confirmed/false_positive/resolved
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ReportPair(Base):
    """연결 후보 신고 쌍. 규칙 점수(의미·거리·시간·유형) + Claude 판단 결과를 저장(재호출 방지)."""

    __tablename__ = "report_pairs"

    a_id: Mapped[int] = mapped_column(ForeignKey("citizen_reports.id", ondelete="CASCADE"), primary_key=True)
    b_id: Mapped[int] = mapped_column(ForeignKey("citizen_reports.id", ondelete="CASCADE"), primary_key=True)
    semantic_sim: Mapped[float] = mapped_column(Float)
    distance_m: Mapped[float] = mapped_column(Float)
    hours_apart: Mapped[float] = mapped_column(Float)
    compat: Mapped[float] = mapped_column(Float)
    rule_score: Mapped[float] = mapped_column(Float, index=True)
    llm_verdict: Mapped[str | None] = mapped_column(String(12))  # related/unrelated/uncertain
    llm_confidence: Mapped[float | None] = mapped_column(Float)
    llm_reason: Mapped[str | None] = mapped_column(Text)
    shared_cause: Mapped[str | None] = mapped_column(Text)
    admin_override: Mapped[str | None] = mapped_column(String(12))  # linked/unlinked (관리자 판단 우선)


class ReportClusterLink(Base):
    __tablename__ = "report_cluster_map"

    report_id: Mapped[int] = mapped_column(ForeignKey("citizen_reports.id", ondelete="CASCADE"), primary_key=True)
    cluster_id: Mapped[int] = mapped_column(ForeignKey("issue_clusters.id", ondelete="CASCADE"), primary_key=True)
    relation_score: Mapped[float] = mapped_column(Float)
    relation_reason: Mapped[dict] = mapped_column(JSON)  # 의미 유사도·거리·시간·유형 근거 + LLM 설명
    removed_by_admin: Mapped[bool] = mapped_column(Boolean, default=False)


class ActionTask(Base):
    __tablename__ = "action_tasks"

    id: Mapped[int] = mapped_column(primary_key=True)
    cluster_id: Mapped[int] = mapped_column(ForeignKey("issue_clusters.id", ondelete="CASCADE"))
    department: Mapped[str] = mapped_column(String(100))
    assignee: Mapped[str | None] = mapped_column(String(50))
    priority: Mapped[str] = mapped_column(String(10), default="normal")
    due_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default="requested")  # requested/assigned/in_progress/done
    result_note: Mapped[str | None] = mapped_column(Text)
    checklist: Mapped[list | None] = mapped_column(JSON)  # [{item, done}]
    citizen_reply: Mapped[str | None] = mapped_column(Text)  # 시민에게 보이는 회신 (result_note 는 내부 기록)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Notification(Base):
    """시민 알림 발송 기록. 시제품은 발송 대행사 연동 없이 기록만 남긴다(모의 발송)."""

    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int | None] = mapped_column(ForeignKey("citizen_reports.id", ondelete="SET NULL"), index=True)
    channel: Mapped[str] = mapped_column(String(20), default="SMS")
    to_masked: Mapped[str] = mapped_column(String(30))
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="모의 발송")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuditLog(Base):
    """감사 로그: 로그인·데이터 내보내기·개인정보 파기 등."""

    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    actor: Mapped[str] = mapped_column(String(50))
    action: Mapped[str] = mapped_column(String(40), index=True)
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    ip: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class AdminUser(Base):
    __tablename__ = "admin_users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    name: Mapped[str] = mapped_column(String(50))
    role: Mapped[str] = mapped_column(String(10), default="staff")  # admin / staff
    department: Mapped[str | None] = mapped_column(String(100))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AnalysisEvent(Base):
    """분석·처리 이력: 클러스터 생성/해체, 신고 합류/이탈, 위험도 변경, AI 요약, 관리자 판단, 업무 처리."""

    __tablename__ = "analysis_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    cluster_id: Mapped[int | None] = mapped_column(Integer, index=True)  # 해체된 클러스터 이력도 남기려고 FK 없음
    report_id: Mapped[int | None] = mapped_column(Integer, index=True)
    event: Mapped[str] = mapped_column(String(30), index=True)
    actor: Mapped[str] = mapped_column(String(30), default="AI")  # AI / 관리자 / 담당자 이름
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class Facility(Base):
    """주변 시설물 레이어. 시제품은 에코델타 구역 가상 시설물(is_synthetic=True)."""

    __tablename__ = "facilities"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)  # storm_drain/manhole/streetlight/cctv/steep_slope
    name: Mapped[str] = mapped_column(String(100))
    location = mapped_column(Geometry("POINT", srid=4326))
    agency: Mapped[str | None] = mapped_column(String(100))
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True)


class AdminAction(Base):
    """관리자 판단 이력 (연관 인정/연결 해제/오탐 처리 등) → 임계값 재조정에 활용."""

    __tablename__ = "admin_actions"

    id: Mapped[int] = mapped_column(primary_key=True)
    cluster_id: Mapped[int | None] = mapped_column(ForeignKey("issue_clusters.id", ondelete="SET NULL"))
    report_id: Mapped[int | None] = mapped_column(ForeignKey("citizen_reports.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(30))
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PolicyReport(Base):
    """정책 수요 리포트 (AI 생성 결과 저장 → 같은 기간은 다시 생성하지 않음)."""

    __tablename__ = "policy_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    period_end: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    stats: Mapped[dict] = mapped_column(JSON)
    content: Mapped[dict] = mapped_column(JSON)
    llm_model: Mapped[str] = mapped_column(String(60))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AiLog(Base):
    __tablename__ = "ai_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    provider: Mapped[str] = mapped_column(String(20))  # anthropic/openai/mock
    model: Mapped[str] = mapped_column(String(60))
    purpose: Mapped[str] = mapped_column(String(40))
    report_id: Mapped[int | None] = mapped_column(Integer)
    cluster_id: Mapped[int | None] = mapped_column(Integer)
    request_id: Mapped[str | None] = mapped_column(String(80))
    ok: Mapped[bool] = mapped_column(Boolean, default=True)
    detail: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AutomationRule(Base):
    """AI 자율 운용 규칙 (켜고 끄기 + 기준값). 규칙 정의는 services/automation.py 의 RULES."""

    __tablename__ = "automation_rules"

    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    params: Mapped[dict] = mapped_column(JSON, default=dict)


class AutomationProposal(Base):
    """AI 자율 운용이 만든 업무 초안. 담당자가 승인해야 실제 현장 점검 업무가 된다."""

    __tablename__ = "automation_proposals"

    id: Mapped[int] = mapped_column(primary_key=True)
    rule: Mapped[str] = mapped_column(String(40), index=True)
    cluster_id: Mapped[int] = mapped_column(Integer, index=True)
    title: Mapped[str] = mapped_column(String(200))
    reason: Mapped[str] = mapped_column(Text)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)  # department, priority, due_hours, checklist, scenario
    status: Mapped[str] = mapped_column(String(12), default="pending", index=True)  # pending/approved/rejected
    decided_by: Mapped[str | None] = mapped_column(String(50))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    note: Mapped[str | None] = mapped_column(Text)
    task_id: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SimulationRun(Base):
    """저장한 시뮬레이션 결과 (선제 점검 적중률 측정용). 이후 실제 신고와 대조한다."""

    __tablename__ = "simulation_runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    scenario: Mapped[str] = mapped_column(String(20), index=True)  # rain / traffic
    title: Mapped[str] = mapped_column(String(200))
    params: Mapped[dict] = mapped_column(JSON, default=dict)
    zones: Mapped[list] = mapped_column(JSON, default=list)  # [{cluster_id, title, priority, lat, lng, radius_m}]
    summary: Mapped[dict] = mapped_column(JSON, default=dict)
    created_by: Mapped[str] = mapped_column(String(50), default="AI")
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class CitizenMember(Base):
    """시민 선택 회원 (가입하지 않아도 신고 가능). 가입하면 보탬 점수·배지가 쌓인다."""

    __tablename__ = "citizen_members"

    id: Mapped[int] = mapped_column(primary_key=True)
    nickname: Mapped[str] = mapped_column(String(20), unique=True)
    phone_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)  # 로그인 아이디 조회용 (원문 미저장)
    phone_enc: Mapped[str] = mapped_column(Text)  # 알림 발송용 (암호화)
    password_hash: Mapped[str] = mapped_column(String(200))
    notify_agreed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CitizenEmpathy(Base):
    """회원이 누른 '나도 겪었어요' (공감참여 점수 근거)."""

    __tablename__ = "citizen_empathies"

    member_id: Mapped[int] = mapped_column(ForeignKey("citizen_members.id", ondelete="CASCADE"), primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("citizen_reports.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
