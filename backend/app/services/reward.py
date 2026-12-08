"""시민 참여 리워드 '보탬': 나의 보탬 점수(신고참여·공감참여·활동기여)·보탬 배지·도전 배지.

원칙
- 신고 '건수'가 아니라 담당자가 확인한 '도움'에 점수를 더 준다 (도배·허위 신고 유인 차단).
  신고참여(접수·사진)·공감참여 점수는 합쳐서 하루 10점까지만 쌓이고, 활동기여(숨은 문제 확인·처리 완료)는 상한이 없다.
- 점수는 저장하지 않고 신고 상태에서 매번 다시 계산한다. 신고가 취소되거나 담당자 판단이 바뀌면 점수도 따라 바뀐다.
- 공개 화면에는 등급별 인원 같은 집계만 보이고 개인 순위·닉네임은 공개하지 않는다.
"""

from collections import defaultdict
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..categories import CATEGORIES
from ..models import CitizenEmpathy, CitizenMember, CitizenReport, IssueCluster, ReportClusterLink, ReportImage

BASE = 0             # 가입 시 시작 점수
DAILY_ACTIVITY_CAP = 10
POINTS = {
    "report": 3,         # 신고참여: 신고 접수 (취소 제외)
    "photo": 2,          # 신고참여: 사진 첨부
    "empathy": 1,        # 공감참여: '나도 겪었어요'
    "issue": 10,         # 활동기여: 내 신고가 담당자가 확인한 숨은 문제에 포함
    "resolved": 10,      # 활동기여: 내 신고가 처리 완료
}
GROUP = {"report": "report", "photo": "report", "empathy": "empathy", "issue": "contribution", "resolved": "contribution"}

TIERS = [  # 보탬 배지 (받는 점수, 이름, 상징, 설명)
    (0, "새싹 이웃", "🌱", "첫걸음을 뗀 이웃"),
    (20, "든든한 이웃", "🤝", "동네 불편을 함께 알리는 이웃"),
    (50, "동네 지킴이", "🛡️", "숨은 문제를 찾아내는 지킴이"),
    (90, "모범 시민", "🏅", "동네를 실제로 바꾼 시민"),
    (140, "명예 시민", "👑", "에코델타를 함께 만드는 시민"),
]
BENEFITS = {  # 배지 혜택 (실증 시 지자체와 협의해 확정)
    "동네 지킴이": "지킴이 배지 표시, 처리 결과 우선 알림",
    "모범 시민": "구청장 감사장, 지역화폐 포인트 지급 협의",
    "명예 시민": "명예 시민 인증서, 정책 간담회·리빙랩 초청",
}

BADGES = [  # 도전 배지 (코드, 이름, 상징, 조건 설명)
    ("first", "첫 신고", "📮", "처음으로 신고를 접수했어요"),
    ("photo", "사진 꼼꼼왕", "📸", "사진을 붙인 신고 5건"),
    ("empathy", "공감 이웃", "💬", "'나도 겪었어요' 5회"),
    ("finder", "숨은 문제 발견", "🔎", "내 신고가 숨은 문제로 확인됨"),
    ("solver", "해결 도우미", "🧰", "처리 완료된 신고 3건"),
    ("rain", "빗물 지킴이", "☔", "처리 완료된 배수·침수 신고 2건"),
]


def tier_of(score: int) -> dict:
    idx = max(i for i, t in enumerate(TIERS) if score >= t[0]) if score >= TIERS[0][0] else 0
    start, name, icon, desc = TIERS[idx]
    nxt = TIERS[idx + 1] if idx + 1 < len(TIERS) else None
    return {
        "level": idx + 1, "name": name, "icon": icon, "desc": desc, "benefit": BENEFITS.get(name),
        "next": None if not nxt else {"name": nxt[1], "icon": nxt[2], "at": nxt[0], "remaining": nxt[0] - score},
        "progress": 1.0 if not nxt else round((score - start) / (nxt[0] - start), 3),
    }


def _day(d: datetime | None) -> str:
    return (d or datetime.now(timezone.utc)).astimezone().strftime("%Y-%m-%d")


def compute(db: Session, member_id: int) -> dict:
    reports = db.scalars(select(CitizenReport).where(CitizenReport.member_id == member_id)
                         .order_by(CitizenReport.created_at)).all()
    ids = [r.id for r in reports]
    photos = {rid for (rid,) in db.execute(select(ReportImage.report_id).where(ReportImage.report_id.in_(ids)))} if ids else set()
    cluster_status: dict[int, str] = {}
    if ids:
        for rid, st in db.execute(select(ReportClusterLink.report_id, IssueCluster.status)
                                  .join(IssueCluster, IssueCluster.id == ReportClusterLink.cluster_id)
                                  .where(ReportClusterLink.report_id.in_(ids), ReportClusterLink.removed_by_admin.is_(False))):
            cluster_status[rid] = st
    empathies = db.scalars(select(CitizenEmpathy).where(CitizenEmpathy.member_id == member_id)
                           .order_by(CitizenEmpathy.created_at)).all()

    history: list[dict] = []   # 점수 내역 (최신순으로 돌려줌)
    activity_by_day: dict[str, int] = defaultdict(int)

    def add(kind: str, when, label: str, report: CitizenReport | None = None):
        pts = POINTS[kind]
        if kind in ("report", "photo", "empathy"):  # 활동 점수는 하루 상한
            day = _day(when)
            room = max(0, DAILY_ACTIVITY_CAP - activity_by_day[day])
            pts = min(pts, room)
            activity_by_day[day] += pts
        history.append({"kind": kind, "group": GROUP[kind], "points": pts, "label": label, "at": when,
                        "report": None if not report else {"title": report.title, "receipt_code": report.receipt_code},
                        "capped": pts < POINTS[kind]})

    valid = [r for r in reports if r.status != "canceled"]
    for r in valid:
        add("report", r.created_at, "신고 접수", r)
        if r.id in photos:
            add("photo", r.created_at, "사진을 붙여 정확하게 신고", r)
        if cluster_status.get(r.id) in ("confirmed", "resolved"):
            add("issue", r.closed_at or r.created_at, "담당 부서가 숨은 문제로 확인", r)
        if r.status == "resolved":
            add("resolved", r.closed_at or r.created_at, "신고한 불편이 처리 완료", r)
    for e in empathies:
        add("empathy", e.created_at, "'나도 겪었어요'로 힘 보탬")

    breakdown = {g: sum(h["points"] for h in history if h["group"] == g) for g in ("report", "empathy", "contribution")}
    score = BASE + sum(breakdown.values())
    resolved = [r for r in valid if r.status == "resolved"]
    counts = {
        "first": len(valid) >= 1,
        "photo": sum(1 for r in valid if r.id in photos) >= 5,
        "empathy": len(empathies) >= 5,
        "finder": any(cluster_status.get(r.id) in ("confirmed", "resolved") for r in valid),
        "solver": len(resolved) >= 3,
        "rain": sum(1 for r in resolved if r.category == "drainage") >= 2,
    }
    progress = {
        "first": (min(len(valid), 1), 1), "photo": (min(sum(1 for r in valid if r.id in photos), 5), 5),
        "empathy": (min(len(empathies), 5), 5), "finder": (1 if counts["finder"] else 0, 1),
        "solver": (min(len(resolved), 3), 3), "rain": (min(sum(1 for r in resolved if r.category == "drainage"), 2), 2),
    }
    history.sort(key=lambda h: h["at"] or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    return {
        "score": score,
        "breakdown": breakdown,
        "tier": tier_of(score),
        "badges": [{"code": c, "name": n, "icon": i, "desc": d, "earned": counts[c],
                    "progress": progress[c][0], "goal": progress[c][1]} for c, n, i, d in BADGES],
        "stats": {"reports": len(valid), "issues": sum(1 for r in valid if cluster_status.get(r.id) in ("confirmed", "resolved")),
                  "resolved": len(resolved), "empathies": len(empathies)},
        "history": [h for h in history if h["points"] > 0][:30],
        "reports": [{"receipt_code": r.receipt_code, "title": r.title, "category": CATEGORIES.get(r.category),
                     "status": r.status, "created_at": r.created_at,
                     "in_issue": cluster_status.get(r.id) in ("confirmed", "resolved")} for r in reversed(reports)],
    }


def tier_counts(db: Session) -> list[dict]:
    """공개용 집계: 등급별 회원 수 (개인 정보 없음)."""
    out = {t[1]: 0 for t in TIERS}
    for (mid,) in db.execute(select(CitizenMember.id)):
        out[compute(db, mid)["tier"]["name"]] += 1
    return [{"name": n, "icon": i, "count": out[n]} for _, n, i, _ in TIERS]


def member_count(db: Session) -> int:
    return db.scalar(select(func.count(CitizenMember.id))) or 0
