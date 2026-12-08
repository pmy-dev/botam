"""시연용 시민 회원과 리워드 데이터 (가상).

- 시연 계정: 휴대전화 010-0000-2026 / 비밀번호 citizen2026  (닉네임 '에코델타주민', 모범 시민 등급)
- 이웃 회원 11명: 가상 신고 일부를 나눠 맡겨 등급 분포를 만든다.
여러 번 실행해도 같은 결과가 나온다 (신고 배정은 매번 다시 계산).
"""

import random
from datetime import timedelta

from sqlalchemy import select, text, update

from app.auth import hash_password
from app.db import SessionLocal
from app.models import CitizenEmpathy, CitizenMember, CitizenReport, IssueCluster, ReportClusterLink
from app.routers.members import phone_hash
from app.services import notify, reward

DEMO = ("에코델타주민", "01000002026", "citizen2026")
NEIGHBORS = ["강변산책러", "명지동새벽", "세물머리", "평강천이웃", "자전거출근", "유모차산책",
             "맥도강아지", "둔치런닝", "에코델타새내기", "공원지킴", "퇴근길주민"]


def _member(db, nick, phone, pw):
    m = db.scalar(select(CitizenMember).where(CitizenMember.phone_hash == phone_hash(phone)))
    if not m:
        m = CitizenMember(nickname=nick, phone_hash=phone_hash(phone), phone_enc=notify.encrypt(phone),
                          password_hash=hash_password(pw), notify_agreed=True)
        db.add(m)
        db.flush()
    return m


def _reports_by_cluster_status(db, status):
    return db.execute(
        select(CitizenReport.id, CitizenReport.category, CitizenReport.status)
        .join(ReportClusterLink, ReportClusterLink.report_id == CitizenReport.id)
        .join(IssueCluster, IssueCluster.id == ReportClusterLink.cluster_id)
        .where(IssueCluster.status == status, ReportClusterLink.removed_by_admin.is_(False),
               CitizenReport.is_synthetic.is_(True))
        .order_by(CitizenReport.id)).all()


def run(db):
    rnd = random.Random(2026)
    demo = _member(db, *DEMO)
    neighbors = [_member(db, n, f"010000010{i:02d}", f"neighbor{i:02d}x") for i, n in enumerate(NEIGHBORS, 1)]
    ids = [demo.id] + [m.id for m in neighbors]
    db.execute(update(CitizenReport).where(CitizenReport.member_id.in_(ids)).values(member_id=None))
    db.execute(text("DELETE FROM citizen_empathies WHERE member_id = ANY(:ids)"), {"ids": ids})

    resolved = _reports_by_cluster_status(db, "resolved")
    confirmed = _reports_by_cluster_status(db, "confirmed")
    used: set[int] = set()

    def pick(rows, n, cond=lambda r: True):
        out = [r.id for r in rows if r.id not in used and cond(r)][:n]
        used.update(out)
        return out

    # 시연 계정: 처리 완료된 배수 신고 2 + 도로 1, 확인된 숨은 문제 2, 검토 중 일반 신고 2
    mine = (pick(resolved, 2, lambda r: r.category == "drainage" and r.status == "resolved")
            + pick(resolved, 1, lambda r: r.category == "road" and r.status == "resolved")
            + pick(confirmed, 2))
    plain = db.scalars(select(CitizenReport.id).where(
        CitizenReport.is_synthetic.is_(True), CitizenReport.status == "reviewing",
        ~CitizenReport.id.in_(select(ReportClusterLink.report_id))).order_by(CitizenReport.id).limit(2)).all()
    mine += [i for i in plain if i not in used]
    used.update(mine)
    db.execute(update(CitizenReport).where(CitizenReport.id.in_(mine)).values(member_id=demo.id))
    others = db.scalars(select(CitizenReport.id).where(CitizenReport.is_synthetic.is_(True),
                                                       ~CitizenReport.id.in_(mine)).order_by(CitizenReport.id)).all()
    for rid in rnd.sample(others, 5):  # 공감한 시각 = 그 신고가 들어온 뒤 몇 시간 안
        at = db.get(CitizenReport, rid).created_at + timedelta(hours=rnd.randint(2, 30))
        db.add(CitizenEmpathy(member_id=demo.id, report_id=rid, created_at=at))

    # 이웃 회원: 받는 신고 수를 다르게 해서 등급이 고르게 나뉘도록
    pool_res = [r.id for r in resolved if r.id not in used]
    pool_conf = [r.id for r in confirmed if r.id not in used]
    pool_plain = [i for i in others if i not in used]
    rnd.shuffle(pool_plain)
    plan = [(0, 0, 1), (0, 0, 2), (0, 1, 1), (0, 1, 2), (1, 0, 2), (1, 1, 2), (1, 2, 1), (2, 1, 2), (2, 2, 2), (5, 2, 2), (0, 0, 0)]
    for m, (n_res, n_conf, n_plain) in zip(neighbors, plan):
        got = [pool_res.pop() for _ in range(min(n_res, len(pool_res)))] + \
              [pool_conf.pop() for _ in range(min(n_conf, len(pool_conf)))] + \
              [pool_plain.pop() for _ in range(min(n_plain, len(pool_plain)))]
        if got:
            db.execute(update(CitizenReport).where(CitizenReport.id.in_(got)).values(member_id=m.id))
    db.commit()
    r = reward.compute(db, demo.id)
    print(f"시민 회원 {len(ids)}명, 시연 계정 {DEMO[0]}: 보탬 {r['score']}점 {r['tier']['name']}, "
          f"배지 {sum(b['earned'] for b in r['badges'])}개")
    print("등급 분포:", {t["name"]: t["count"] for t in reward.tier_counts(db)})


if __name__ == "__main__":
    run(SessionLocal())
