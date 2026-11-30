"""AI 자율 운용 (담당자 승인형).

규칙 조건이 맞으면 AI가 현장 점검 업무 '초안'을 만들고, 담당자가 승인해야 실제 업무가 된다.
모든 제안·승인·반려는 분석이력(analysis_events)에 남는다. 실증 후 신뢰도가 확인된 규칙부터 자동 실행 단계로 올린다.
"""

from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import ActionTask, AdminUser, AnalysisEvent, AutomationProposal, AutomationRule, CitizenReport, IssueCluster
from . import simulation, weather

KST = timezone(timedelta(hours=9))

RULES: dict[str, dict] = {
    "unassigned_high_risk": {
        "name": "고위험 이상징후 업무 자동 배정",
        "trigger": "위험도 {min_risk}점 이상인 이상징후에 점검 업무가 없을 때",
        "action": "추천 담당 부서로 현장 점검 업무 초안(점검 항목 포함)을 만들어 승인 요청",
        "params": {"min_risk": 70, "due_hours": 48},
    },
    "rain_precheck": {
        "name": "강우 대비 선제 점검",
        "trigger": "기상청 예보 24시간 강수량이 {min_rain_mm}mm 이상일 때",
        "action": "디지털트윈 시뮬레이션으로 우선순위 상·중 구역을 찾아 선제 점검 업무 초안을 만들어 승인 요청",
        "params": {"min_rain_mm": 30, "due_hours": 12},
    },
    "simulation": {
        "name": "시뮬레이션 결과 업무화",
        "trigger": "디지털트윈 시뮬레이션 화면에서 담당자가 '업무 초안 만들기'를 누를 때",
        "action": "시나리오의 우선순위 상·중 구역 중 업무가 없는 곳에 사전 조치 업무 초안을 만들어 승인 요청",
        "params": {"due_hours": 24},
        "manual": True,
    },
}


def _now() -> datetime:
    return datetime.now(KST)


def _log(db: Session, event: str, actor: str, cluster_id: int | None, **detail):
    db.add(AnalysisEvent(event=event, actor=actor, cluster_id=cluster_id, detail=detail, created_at=_now()))


def rules(db: Session) -> dict[str, AutomationRule]:
    rows = {r.key: r for r in db.scalars(select(AutomationRule))}
    for k, spec in RULES.items():
        if k not in rows:
            rows[k] = AutomationRule(key=k, enabled=True, params=dict(spec["params"]))
            db.add(rows[k])
        else:
            rows[k].params = {**spec["params"], **(rows[k].params or {})}
    db.flush()
    return rows


def rule_view(db: Session) -> list[dict]:
    out = []
    for k, r in rules(db).items():
        spec = RULES[k]
        out.append({"key": k, "name": spec["name"], "trigger": spec["trigger"].format(**r.params), "action": spec["action"],
                    "enabled": r.enabled, "params": r.params, "manual": spec.get("manual", False)})
    return out


def _can_propose(db: Session, rule: str, cluster_id: int) -> bool:
    if db.scalar(select(ActionTask.id).where(ActionTask.cluster_id == cluster_id, ActionTask.status != "done")):
        return False
    if db.scalar(select(AutomationProposal.id).where(AutomationProposal.cluster_id == cluster_id,
                                                     AutomationProposal.status == "pending")):
        return False
    recent_reject = db.scalar(select(AutomationProposal.id).where(
        AutomationProposal.cluster_id == cluster_id, AutomationProposal.rule == rule,
        AutomationProposal.status == "rejected", AutomationProposal.decided_at >= _now() - timedelta(days=7)))
    return not recent_reject


def _checklist(db: Session, c: IssueCluster) -> list[str]:
    from ..routers.ops import cluster_check_items  # 순환 import 방지
    return cluster_check_items(db, c)


def _propose(db: Session, rule: str, c: IssueCluster, title: str, reason: str, due_hours: int,
             priority: str, extra_items: list[str] | None = None, scenario: str | None = None) -> AutomationProposal:
    items = (extra_items or []) + _checklist(db, c)
    p = AutomationProposal(rule=rule, cluster_id=c.id, title=title, reason=reason, status="pending", created_at=_now(),
                           payload={"department": c.suggested_agency, "priority": priority, "due_hours": due_hours,
                                    "checklist": list(dict.fromkeys(items))[:10], "scenario": scenario})
    db.add(p)
    db.flush()
    _log(db, "automation_proposed", "AI", c.id, proposal_id=p.id, rule=rule, rule_name=RULES[rule]["name"], reason=reason)
    return p


def run(db: Session) -> dict:
    """주기 실행: 켜진 규칙의 조건을 확인해 업무 초안을 만든다."""
    rs = rules(db)
    created = []
    r = rs["unassigned_high_risk"]
    if r.enabled:
        for c in db.scalars(select(IssueCluster).where(IssueCluster.status.in_(["candidate", "confirmed"]),
                                                       IssueCluster.risk_score >= r.params["min_risk"])
                            .order_by(IssueCluster.risk_score.desc())):
            if _can_propose(db, "unassigned_high_risk", c.id):
                created.append(_propose(db, "unassigned_high_risk", c, f"현장 점검 · {c.title}",
                                        f"위험도 {round(c.risk_score)}점 (기준 {r.params['min_risk']}점) · 점검 업무 없음",
                                        r.params["due_hours"], "high"))
    rain = None
    r = rs["rain_precheck"]
    if r.enabled:
        w = weather.current_and_forecast() or {}
        rain = w.get("rain_24h_mm", 0.0)
        if rain >= r.params["min_rain_mm"]:
            for z in simulation.rain_zones(db, rain):
                c = db.get(IssueCluster, z["cluster_id"])
                if z["priority"] in ("상", "중") and c and _can_propose(db, "rain_precheck", c.id):
                    created.append(_propose(db, "rain_precheck", c, f"강우 대비 선제 점검 · {c.title}",
                                            f"기상청 예보 24시간 강수 {rain:g}mm (기준 {r.params['min_rain_mm']}mm) · " + " · ".join(z["reasons"][:2]),
                                            r.params["due_hours"], "high" if z["priority"] == "상" else "normal",
                                            extra_items=["강우 전 빗물받이 유입구·덮개 청소"]))
    db.commit()
    return {"created": len(created), "rain_24h_mm": rain, "checked_at": _now()}


def propose_from_simulation(db: Session, res: dict) -> int:
    r = rules(db)["simulation"]
    n = 0
    for z in res["zones"]:
        c = db.get(IssueCluster, z["cluster_id"])
        if z["priority"] in ("상", "중") and c and _can_propose(db, "simulation", c.id):
            _propose(db, "simulation", c, f"사전 조치 · {c.title}", f"시뮬레이션 [{res['title']}] 우선순위 {z['priority']} · " + " · ".join(z["reasons"][:2]),
                     r.params["due_hours"], "high" if z["priority"] == "상" else "normal",
                     extra_items=res["actions"][:2], scenario=res["title"])
            n += 1
    db.commit()
    return n


def approve(db: Session, pid: int, user: AdminUser, assignee: str | None = None) -> dict:
    p = db.get(AutomationProposal, pid)
    if not p or p.status != "pending":
        raise HTTPException(404, "승인 대기 중인 제안이 아닙니다.")
    if db.scalar(select(ActionTask.id).where(ActionTask.cluster_id == p.cluster_id, ActionTask.status != "done")):
        raise HTTPException(409, "이 이상징후에는 이미 진행 중인 점검 업무가 있습니다.")
    pl = p.payload
    t = ActionTask(cluster_id=p.cluster_id, department=pl["department"], priority=pl["priority"],
                   due_date=_now() + timedelta(hours=pl["due_hours"]), status="assigned" if assignee else "requested",
                   assignee=assignee, checklist=[{"item": i, "done": False} for i in pl["checklist"]], created_at=_now())
    db.add(t)
    db.flush()
    p.status, p.decided_by, p.decided_at, p.task_id = "approved", user.name, _now(), t.id
    _log(db, "automation_approved", user.name, p.cluster_id, proposal_id=p.id, rule_name=RULES[p.rule]["name"], task_id=t.id)
    _log(db, "task_created", user.name, p.cluster_id, task_id=t.id, department=t.department, via="AI 자율 운용 승인")
    if assignee:
        _log(db, "task_assigned", user.name, p.cluster_id, task_id=t.id, assignee=assignee)
        from ..routers.ops import members_of
        for r in db.scalars(select(CitizenReport).where(CitizenReport.id.in_(members_of(db, p.cluster_id)))):
            if r.status not in ("resolved", "canceled", "in_progress"):
                r.status = "in_progress"
    c = db.get(IssueCluster, p.cluster_id)
    if c and c.status == "candidate":
        _log(db, "status_changed", user.name, c.id, before="candidate", after="confirmed", note="AI 자율 운용 제안 승인")
        c.status = "confirmed"
    db.commit()
    return {"task_id": t.id}


def reject(db: Session, pid: int, user: AdminUser, note: str | None) -> None:
    p = db.get(AutomationProposal, pid)
    if not p or p.status != "pending":
        raise HTTPException(404, "승인 대기 중인 제안이 아닙니다.")
    p.status, p.decided_by, p.decided_at, p.note = "rejected", user.name, _now(), note
    _log(db, "automation_rejected", user.name, p.cluster_id, proposal_id=p.id, rule_name=RULES[p.rule]["name"], note=note)
    db.commit()


def proposal_dict(db: Session, p: AutomationProposal) -> dict:
    c = db.get(IssueCluster, p.cluster_id)
    return {"id": p.id, "rule": p.rule, "rule_name": RULES[p.rule]["name"], "cluster_id": p.cluster_id,
            "cluster_title": c.title if c else None, "risk_score": c.risk_score if c else None,
            "title": p.title, "reason": p.reason, "payload": p.payload, "status": p.status,
            "decided_by": p.decided_by, "decided_at": p.decided_at, "note": p.note, "task_id": p.task_id,
            "created_at": p.created_at}
