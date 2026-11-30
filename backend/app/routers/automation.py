"""디지털트윈 시뮬레이션 · AI 자율 운용(승인형) API."""

import json

from fastapi import APIRouter, Depends, Request
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import current_user, require_admin
from ..db import get_db
from ..models import AdminUser, AutomationProposal
from ..services import automation, simulation
from .security import audit

router = APIRouter(prefix="/api", tags=["automation"])


# ------------------------------------------------------------------ 디지털트윈 시뮬레이션


def _simulate(db: Session, scenario: str, rain_mm: float | None, site: int | None, mode: str) -> dict:
    if scenario == "traffic":
        return simulation.simulate_traffic(db, site, mode)
    return simulation.simulate_rain(db, rain_mm)


@router.get("/simulation")
def simulate(scenario: str = "rain", rain_mm: float | None = None, site: int | None = None, mode: str = "peak",
             db: Session = Depends(get_db)):
    return _simulate(db, scenario, rain_mm, site, mode)


@router.get("/simulation/geojson")
def simulate_geojson(request: Request, scenario: str = "rain", rain_mm: float | None = None, site: int | None = None,
                     mode: str = "peak", db: Session = Depends(get_db), user: AdminUser = Depends(current_user)):
    """시뮬레이션 결과 레이어 (디지털트윈·도시통합플랫폼 연계용)."""
    res = _simulate(db, scenario, rain_mm, site, mode)
    audit(db, user, request, "export", target=f"simulation_{scenario}.geojson", count=len(res["zones"]))
    return Response(json.dumps(simulation.to_geojson(res), ensure_ascii=False, default=str), media_type="application/geo+json",
                    headers={"Content-Disposition": f'attachment; filename="simulation_{scenario}.geojson"'})


class SimBody(BaseModel):
    scenario: str = "rain"
    rain_mm: float | None = None
    site: int | None = None
    mode: str = "peak"


@router.post("/simulation/propose")
def simulate_propose(body: SimBody, db: Session = Depends(get_db), _: AdminUser = Depends(current_user)):
    res = _simulate(db, body.scenario, body.rain_mm, body.site, body.mode)
    return {"created": automation.propose_from_simulation(db, res)}


# ------------------------------------------------------------------ AI 자율 운용


@router.get("/automation")
def automation_status(db: Session = Depends(get_db)):
    rules = automation.rule_view(db)
    db.commit()
    pending = db.scalars(select(AutomationProposal).where(AutomationProposal.status == "pending")
                         .order_by(AutomationProposal.created_at.desc())).all()
    decided = db.scalars(select(AutomationProposal).where(AutomationProposal.status != "pending")
                         .order_by(AutomationProposal.decided_at.desc()).limit(20)).all()
    all_ = db.scalars(select(AutomationProposal)).all()
    return {"rules": rules,
            "pending": [automation.proposal_dict(db, p) for p in pending],
            "decided": [automation.proposal_dict(db, p) for p in decided],
            "stats": {"total": len(all_), "pending": len(pending),
                      "approved": sum(1 for p in all_ if p.status == "approved"),
                      "rejected": sum(1 for p in all_ if p.status == "rejected")}}


@router.post("/automation/run")
def automation_run(db: Session = Depends(get_db), _: AdminUser = Depends(current_user)):
    return automation.run(db)


class RuleBody(BaseModel):
    enabled: bool


@router.patch("/automation/rules/{key}")
def automation_rule(key: str, body: RuleBody, db: Session = Depends(get_db), _: AdminUser = Depends(require_admin)):
    r = automation.rules(db).get(key)
    if r:
        r.enabled = body.enabled
    db.commit()
    return automation.rule_view(db)


class DecideBody(BaseModel):
    assignee: str | None = None
    note: str | None = None


@router.post("/automation/proposals/{pid}/approve")
def automation_approve(pid: int, body: DecideBody, db: Session = Depends(get_db), user: AdminUser = Depends(require_admin)):
    return automation.approve(db, pid, user, body.assignee)


@router.post("/automation/proposals/{pid}/reject")
def automation_reject(pid: int, body: DecideBody, db: Session = Depends(get_db), user: AdminUser = Depends(require_admin)):
    automation.reject(db, pid, user, body.note)
    return {"ok": True}
