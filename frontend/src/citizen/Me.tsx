import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, LogOut } from "lucide-react";
import { api, type Json } from "../lib/api";
import { Breakdown, NextBar, PARTS } from "./rewardUi";

const STATUS: Record<string, string> = { received: "접수", analyzing: "분석 중", reviewing: "담당자 검토", in_progress: "현장 확인", resolved: "처리 완료", canceled: "취소" };
const md = (s: string) => { const d = new Date(s); return `${d.getMonth() + 1}/${d.getDate()}`; };

/** 나의 보탬 (시민 회원) */
export default function Me() {
  const nav = useNavigate();
  const [d, setD] = useState<Json>(undefined);
  const [rules, setRules] = useState<Json>(null);
  useEffect(() => {
    api.get("/citizen/me").then(setD).catch(() => nav("/citizen/login?next=/citizen/me", { replace: true }));
    api.get("/citizen/rules").then(setRules).catch(() => {});
  }, [nav]);
  if (!d) return <div className="flex-1 p-8 text-center text-[13px] text-mute">불러오는 중…</div>;
  const t = d.tier;

  async function logout() { await api.post("/citizen/logout"); nav("/citizen", { replace: true }); }
  async function withdraw() {
    if (!confirm("탈퇴하면 닉네임·휴대전화 번호와 보탬 점수가 바로 삭제돼요. 신고 기록은 도시문제 처리를 위해 계정과 분리해 남겨요. 탈퇴할까요?")) return;
    await fetch("/api/citizen/me", { method: "DELETE", credentials: "same-origin" });
    nav("/citizen", { replace: true });
  }

  return (
    <div className="flex-1 space-y-3 px-5 pb-10 pt-4">
      <section aria-label="나의 보탬" className="rounded-[26px] bg-white p-5 ring-1 ring-warm-line">
        <div className="flex items-center justify-between">
          <div><div className="text-[13px] text-mute">{d.nickname}님</div><div className="text-[15px] font-extrabold text-ink">나의 보탬</div></div>
          <span className="rounded-full bg-sun-l px-3 py-1.5 text-[14px] font-extrabold text-[#7a5200]"><span aria-hidden="true">{t.icon}</span> {t.name}</span>
        </div>
        <div className="mt-2 flex items-end gap-1">
          <b className="text-[44px] leading-none text-teal-d">{d.score.toLocaleString()}</b><span className="mb-1 text-[20px] font-extrabold text-mute">점</span>
        </div>
        <Breakdown b={d.breakdown} className="mt-3" />
        <NextBar tier={t} className="mt-3" />
        <p className="mt-2 text-[13px] text-ink">{t.next ? <>다음 배지 {t.next.icon} <b>{t.next.name}</b>까지 <b className="text-coral">{t.next.remaining}점</b></> : "가장 높은 배지를 받았어요. 고맙습니다!"}</p>
        {t.benefit && <p className="mt-2 rounded-xl bg-teal-l px-3 py-2 text-[12.5px] text-teal-d"><b>{t.name} 혜택</b> · {t.benefit} <span className="text-[11px]">(실증 시 지자체와 협의)</span></p>}
      </section>

      <div className="grid grid-cols-4 gap-2 text-center">
        {[["신고", d.stats.reports], ["숨은 문제", d.stats.issues], ["처리 완료", d.stats.resolved], ["공감", d.stats.empathies]].map(([l, v]) => (
          <div key={l} className="rounded-2xl bg-white py-2.5 ring-1 ring-warm-line"><b className="text-[19px] text-ink">{v}</b><div className="text-[11px] text-mute">{l}</div></div>
        ))}
      </div>

      {rules && (
        <section className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
          <h2 className="font-extrabold text-ink">보탬 배지</h2>
          <ol className="mt-2 space-y-1.5">
            {rules.tiers.map((x: Json, i: number) => {
              const now = x.name === t.name, done = i + 1 < t.level;
              return (
                <li key={x.name} aria-current={now ? "step" : undefined} className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] ${now ? "bg-sun-l ring-2 ring-sun" : done ? "bg-teal-l/60" : "bg-warm"}`}>
                  <span aria-hidden="true" className={`text-[18px] ${!now && !done ? "opacity-40 grayscale" : ""}`}>{x.icon}</span>
                  <span className={`flex-1 font-extrabold ${now || done ? "text-ink" : "text-mute"}`}>{x.name}{now && <span className="ml-1.5 rounded-full bg-white px-2 py-0.5 text-[10.5px] text-[#7a5200]">지금</span>}</span>
                  <span className="text-[12px] text-mute">{x.at}점~</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
        <h2 className="font-extrabold text-ink">도전 배지 <span className="text-[12.5px] font-semibold text-mute">{d.badges.filter((b: Json) => b.earned).length} / {d.badges.length}</span></h2>
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {d.badges.map((b: Json) => (
            <li key={b.code} className={`rounded-2xl p-2.5 text-center ${b.earned ? "bg-sun-l" : "bg-warm"}`}>
              <div aria-hidden="true" className={`text-[28px] leading-none ${b.earned ? "" : "opacity-35 grayscale"}`}>{b.icon}</div>
              <div className={`mt-1 text-[12.5px] font-extrabold ${b.earned ? "text-ink" : "text-mute"}`}>{b.name}</div>
              <div className="text-[10.5px] leading-tight text-mute">{b.earned ? "획득" : `${b.progress} / ${b.goal}`}</div>
              <span className="sr-only">{b.desc}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
        <h2 className="font-extrabold text-ink">보탬 기록</h2>
        <ul className="mt-2 divide-y divide-warm-line">
          {d.history.slice(0, 8).map((h: Json, i: number) => (
            <li key={i} className="flex items-center gap-3 py-2 text-[13px]">
              <b className={`w-12 shrink-0 text-right ${PARTS.find((p) => p[0] === h.group)?.[2] ?? "text-ink"}`}>+{h.points}점</b>
              <div className="min-w-0 flex-1"><div className="font-semibold text-ink"><span className="mr-1 text-[11px] font-bold text-mute">{PARTS.find((p) => p[0] === h.group)?.[1]}</span>{h.label}</div>{h.report && <div className="truncate text-[11.5px] text-mute">{h.report.title}</div>}</div>
              {h.at && <span className="shrink-0 text-[11.5px] text-mute">{md(h.at)}</span>}
            </li>
          ))}
        </ul>
        <Link to="/citizen/reward" className="mt-2 flex items-center justify-center gap-0.5 text-[12.5px] font-bold text-teal-d">보탬 점수 받는 방법 <ChevronRight size={14} /></Link>
      </section>

      <section className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
        <h2 className="font-extrabold text-ink">내 신고 <span className="text-[12.5px] font-semibold text-mute">{d.reports.length}건</span></h2>
        <ul className="mt-2 space-y-1.5">
          {d.reports.map((r: Json) => (
            <li key={r.receipt_code}><Link to={`/citizen/lookup?code=${r.receipt_code}&auto=1`} className="flex items-center gap-2 rounded-xl bg-warm px-3 py-2.5">
              <div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-extrabold text-ink">{r.title}</div>
                <div className="text-[11.5px] text-mute">{r.category} · {md(r.created_at)}{r.in_issue && <span className="ml-1 font-bold text-coral">· 숨은 문제로 확인</span>}</div></div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${r.status === "resolved" ? "bg-[#e3f4e6] text-[#1f6b33]" : "bg-white text-mute"}`}>{STATUS[r.status] ?? r.status}</span>
              <ChevronRight size={15} aria-hidden="true" className="shrink-0 text-mute" />
            </Link></li>
          ))}
        </ul>
      </section>

      <div className="flex items-center justify-between px-1 text-[12.5px]">
        <button onClick={logout} className="flex items-center gap-1 font-bold text-mute"><LogOut size={14} /> 로그아웃</button>
        <button onClick={withdraw} className="font-semibold text-mute underline underline-offset-2">회원 탈퇴</button>
      </div>
      <div className="px-1 text-[11px] text-mute">로그인 번호 {d.phone} · 닉네임과 점수는 다른 시민에게 공개되지 않아요. 화면의 신고는 시연용 가상 데이터입니다.</div>
    </div>
  );
}
