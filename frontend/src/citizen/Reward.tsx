import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Json } from "../lib/api";
import { useMember } from "./rewardUi";

const EARN: [string, string, string, string][] = [
  ["report", "신고참여", "신고 접수", "취소하지 않은 신고"],
  ["photo", "신고참여", "사진 첨부", "현장 사진을 붙인 신고"],
  ["empathy", "공감참여", "나도 겪었어요", "근처 같은 불편에 힘 보태기"],
  ["issue", "활동기여", "숨은 문제 확인", "담당 부서가 내 신고를 숨은 문제로 확인"],
  ["resolved", "활동기여", "처리 완료", "내가 알린 불편이 실제로 고쳐짐"],
];

/** 보탬 안내 (점수 받는 방법 · 보탬 배지 · 도전 배지) */
export default function Reward() {
  const member = useMember();
  const [r, setR] = useState<Json>(null);
  const [c, setC] = useState<Json>(null);
  useEffect(() => {
    api.get("/citizen/rules").then(setR).catch(() => {});
    api.get("/citizen/community").then(setC).catch(() => {});
  }, []);
  if (!r) return <div className="flex-1 p-8 text-center text-[13px] text-mute">불러오는 중…</div>;
  const maxCount = c ? Math.max(...c.tiers.map((x: Json) => x.count), 1) : 1;

  return (
    <div className="flex-1 space-y-3 px-5 pb-10 pt-4">
      <div className="rounded-[24px] bg-teal p-5 text-white">
        <div className="text-[18px] font-extrabold"><span aria-hidden="true">🙌</span> 동네에 보탠 만큼, 나의 보탬</div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-white">신고를 많이 하는 것보다, 담당 부서가 확인하고 실제로 고친 신고에 점수를 더 드려요. 점수가 쌓이면 보탬 배지가 올라가요.</p>
      </div>

      <section className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
        <h2 className="font-extrabold text-ink">보탬 점수 받는 방법</h2>
        <table className="mt-2 w-full text-[13px]">
          <caption className="sr-only">활동별 보탬 점수</caption>
          <tbody className="divide-y divide-warm-line">
            {EARN.map(([k, part, name, desc]) => (
              <tr key={k}>
                <th scope="row" className="py-2 pr-2 text-left align-top"><div className="font-extrabold text-ink"><span className="mr-1 rounded-full bg-warm px-1.5 py-0.5 text-[10.5px] font-bold text-mute">{part}</span>{name}</div><div className="text-[11.5px] font-normal text-mute">{desc}</div></th>
                <td className={`w-16 py-2 text-right align-top font-extrabold ${r.points[k] >= 10 ? "text-coral" : "text-teal-d"}`}>+{r.points[k]}점</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 rounded-xl bg-warm px-3 py-2 text-[11.5px] leading-relaxed text-mute">신고참여·공감참여 점수는 합쳐서 하루 {r.daily_cap}점까지만 쌓여요. 신고가 취소되면 그 신고로 받은 점수도 빠져요.</p>
      </section>

      <section className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
        <h2 className="font-extrabold text-ink">보탬 배지와 혜택</h2>
        <ol className="mt-2 space-y-1.5">
          {r.tiers.map((t: Json) => (
            <li key={t.name} className="flex gap-2.5 rounded-xl bg-warm px-3 py-2.5">
              <span aria-hidden="true" className="text-[22px] leading-none">{t.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><b className="text-[14px] text-ink">{t.name}</b><span className="text-[11.5px] text-mute">{t.at}점부터</span></div>
                <div className="text-[12px] text-mute">{t.desc}</div>
                {t.benefit && <div className="mt-0.5 text-[12px] font-semibold text-teal-d">혜택 · {t.benefit}</div>}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-[11px] text-mute">혜택은 실증 단계에서 지자체와 협의해 확정해요.</p>
      </section>

      <section className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
        <h2 className="font-extrabold text-ink">도전 배지</h2>
        <ul className="mt-2 grid grid-cols-2 gap-2">
          {r.badges.map((b: Json) => (
            <li key={b.code} className="flex items-center gap-2 rounded-xl bg-sun-l px-3 py-2">
              <span aria-hidden="true" className="text-[22px]">{b.icon}</span>
              <div className="min-w-0"><div className="text-[13px] font-extrabold text-ink">{b.name}</div><div className="text-[11px] leading-tight text-[#6b5c3c]">{b.desc}</div></div>
            </li>
          ))}
        </ul>
      </section>

      {c && (
        <section className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
          <h2 className="font-extrabold text-ink">우리 동네 회원 {c.members}명</h2>
          <ul className="mt-2 space-y-1.5">
            {c.tiers.map((t: Json) => (
              <li key={t.name} className="flex items-center gap-2 text-[13px]">
                <span aria-hidden="true" className="w-5 text-center">{t.icon}</span>
                <span className="w-20 shrink-0 font-semibold text-ink">{t.name}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-warm"><i className="block h-full rounded-full bg-teal" style={{ width: `${(t.count / maxCount) * 100}%` }} /></span>
                <b className="w-9 text-right text-ink">{t.count}명</b>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-mute">배지별 인원만 보여 드려요. 닉네임·순위는 공개하지 않아요.</p>
        </section>
      )}

      {member === null && (
        <div className="grid grid-cols-2 gap-2">
          <Link to="/citizen/login" className="flex h-14 items-center justify-center rounded-[20px] bg-white text-[15px] font-extrabold text-teal-d ring-1 ring-warm-line">로그인</Link>
          <Link to="/citizen/join" className="flex h-14 items-center justify-center rounded-[20px] bg-teal text-[15px] font-extrabold text-white">가입하기</Link>
        </div>
      )}
      {member && <Link to="/citizen/me" className="flex h-14 items-center justify-center rounded-[20px] bg-teal text-[15px] font-extrabold text-white">나의 보탬 보기</Link>}
      <div className="px-1 text-[11px] text-mute">화면의 회원 수는 시연용 가상 데이터입니다.</div>
    </div>
  );
}
