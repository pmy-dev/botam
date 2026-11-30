"""분석이력 재구성 + 시연용 업무 처리 내역 생성.

    docker compose exec api python -m seed.history

1) 클러스터·이력을 비우고, 2026-10-01 부터 하루 단위로 '그날까지 발생한 신고'만으로 클러스터를 다시 구성한다.
   → 그룹 생성 · 신고 합류 · 위험도 변경 이력이 실제 시간 흐름대로 쌓인다. (AI 판단은 DB에 저장된 결과 재사용 → 비용 0)
2) 마지막에 현재 시점으로 재구성하고, AI 요약이 없는 그룹만 요약(저가 모델 소량 호출).
3) 시연용 업무 처리 내역(현장 점검 요청 → 담당자 배정 → 처리 중 → 완료)을 가상으로 만든다.
"""

import random
from datetime import datetime, timedelta

from sqlalchemy import delete, select, text

from app.db import SessionLocal
from app.models import (ActionTask, AdminAction, AnalysisEvent, AutomationProposal, CitizenReport, IssueCluster, ReportClusterLink,
                        ReportPair)
from app.routers.ops import cluster_check_items, members_of
from app.services.linking import rebuild_clusters
from app.services.response import STAFF

NOW = datetime.fromisoformat("2026-11-30T10:00:00+09:00")
START = datetime.fromisoformat("2026-10-01T23:59:00+09:00")
rng = random.Random(11)


def ev(db, when, event, actor, cluster_id=None, report_id=None, **detail):
    db.add(AnalysisEvent(event=event, actor=actor, cluster_id=cluster_id, report_id=report_id,
                         detail=detail, created_at=when))


def replay(db):
    # 예전 요약을 재사용하기 위해 보관 (제목·요약·원인·권고)
    old = {frozenset(members_of(db, c.id)): (c.title, c.summary, c.cause_hypothesis, c.recommendation)
           for c in db.scalars(select(IssueCluster))}
    for t in (AnalysisEvent, ActionTask, AdminAction, AutomationProposal, ReportClusterLink, IssueCluster):
        db.execute(delete(t))
    db.execute(text("UPDATE report_pairs SET admin_override = NULL"))
    db.commit()

    day = START
    while day < NOW:
        rebuild_clusters(db, now=day, as_of=day, summarize=False)
        day += timedelta(days=1)
    # 최종 상태: 예전 요약 복원 → 구성원이 같은 그룹은 AI 를 다시 부르지 않음
    rebuild_clusters(db, now=NOW, as_of=NOW, summarize=False)
    for c in db.scalars(select(IssueCluster)):
        hit = old.get(frozenset(members_of(db, c.id)))
        if hit:
            c.title, c.summary, c.cause_hypothesis, c.recommendation = hit
    db.commit()
    r = rebuild_clusters(db, now=NOW, as_of=NOW, summarize=True)
    print("재구성 완료:", r)


def demo_ops(db):
    """시연용 업무 처리 내역 (가상)."""
    staff_by_dept = {}
    for s in STAFF:
        staff_by_dept.setdefault(s["department"], []).append(s["name"])
    clusters = sorted(db.scalars(select(IssueCluster)), key=lambda c: c.last_seen_at)
    for r in db.scalars(select(CitizenReport).where(CitizenReport.status == "resolved")):  # 보관기간 기산점
        r.closed_at = r.occurred_at + timedelta(days=rng.randint(2, 7))
    for c in clusters:  # 그룹에 속한 신고는 우선 '담당자 검토'로 맞춤 (아래에서 업무 단계에 따라 갱신)
        for r in db.scalars(select(CitizenReport).where(CitizenReport.id.in_(members_of(db, c.id)))):
            r.status, r.closed_at = "reviewing", None
    plan = {}
    old = [c for c in clusters if (NOW - c.last_seen_at).days > 25]
    mid = [c for c in clusters if 10 < (NOW - c.last_seen_at).days <= 25]
    for c in old[:4]:
        plan[c.id] = "done"
    for c in mid[:2]:
        plan[c.id] = "in_progress"
    for c in mid[2:4]:
        plan[c.id] = "assigned"
    recent = [c for c in clusters if (NOW - c.last_seen_at).days <= 10 and c.id not in plan]
    for c in recent[:1]:
        plan[c.id] = "requested"

    for c in clusters:
        stage = plan.get(c.id)
        if not stage:
            continue
        t0 = c.last_seen_at + timedelta(hours=rng.randint(10, 30))
        ev(db, t0 - timedelta(hours=2), "status_changed", "관리자", cluster_id=c.id, before="candidate", after="confirmed",
           note="연결 근거 검토 후 연관 인정")
        c.status = "confirmed"
        mids = members_of(db, c.id)
        for p in db.scalars(select(ReportPair).where(ReportPair.a_id.in_(mids), ReportPair.b_id.in_(mids))):
            if p.llm_verdict == "related":
                p.admin_override = "linked"  # 관리자가 AI 연결을 인정
        assignee = rng.choice(staff_by_dept.get(c.suggested_agency, [STAFF[0]["name"]]))
        items = cluster_check_items(db, c)
        task = ActionTask(cluster_id=c.id, department=c.suggested_agency, priority="high" if c.risk_score >= 70 else "normal",
                          due_date=t0 + timedelta(days=3), status="requested", created_at=t0,
                          checklist=[{"item": i, "done": False} for i in items])
        db.add(task)
        db.flush()
        ev(db, t0, "task_created", "관리자", cluster_id=c.id, task_id=task.id, department=c.suggested_agency)
        ids = members_of(db, c.id)
        reports = db.scalars(select(CitizenReport).where(CitizenReport.id.in_(ids))).all()
        if stage != "done":  # 진행 중 업무는 현재 기준 기한 (한 건은 지연 사례로 남김)
            task.due_date = NOW + timedelta(days=rng.randint(1, 4)) if stage != "in_progress" or c.id != mid[0].id \
                else NOW - timedelta(days=1)
        if stage == "requested":
            continue
        task.assignee, task.status = assignee, "assigned"
        ev(db, t0 + timedelta(hours=3), "task_assigned", "관리자", cluster_id=c.id, task_id=task.id, assignee=assignee)
        for r in reports:
            r.status = "in_progress"
        if stage == "assigned":
            continue
        task.status = "in_progress"
        ev(db, t0 + timedelta(days=1), "task_status", assignee, cluster_id=c.id, task_id=task.id,
           before="담당자 배정", after="처리 중", note="현장 도착, 점검 시작")
        n_done = len(items) if stage == "done" else max(1, len(items) // 2)
        task.checklist = [{"item": i, "done": k < n_done} for k, i in enumerate(items)]
        if stage == "in_progress":
            continue
        task.status = "done"
        task.completed_at = t0 + timedelta(days=2, hours=4)
        task.result_note = "[내부] 현장 확인 결과 AI 추정 원인과 일치하는 결함 확인, 정비 완료. 재발 여부 2주 후 재점검 예정 (시연용 가상 기록)"
        task.citizen_reply = "신고해 주신 문제를 현장에서 확인하고 정비를 마쳤습니다. 같은 문제가 다시 생기면 언제든 신고해 주세요. 감사합니다." 
        ev(db, task.completed_at, "task_status", assignee, cluster_id=c.id, task_id=task.id,
           before="처리 중", after="완료", note=task.result_note)
        ev(db, task.completed_at, "status_changed", assignee, cluster_id=c.id, before="confirmed", after="resolved")
        c.status = "resolved"
        for r in reports:
            r.status, r.closed_at = "resolved", task.completed_at
    db.commit()
    print("시연용 업무 처리:", {k: list(plan.values()).count(k) for k in set(plan.values())})


if __name__ == "__main__":
    db = SessionLocal()
    replay(db)
    demo_ops(db)
    n = db.scalar(text("SELECT count(*) FROM analysis_events"))
    print("이력 이벤트:", n)
