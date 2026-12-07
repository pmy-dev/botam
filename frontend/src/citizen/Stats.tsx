import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY } from "../lib/format";

const TABS = [
  { key: "reports", name: "접수된 신고" },
  { key: "resolved", name: "처리 완료" },
  { key: "issues", name: "AI 숨은 문제" },
];
const STEP = [
  ["received", "접수"], ["analyzing", "AI 분석"], ["reviewing", "담당자 검토"], ["in_progress", "현장 확인"], ["resolved", "처리 완료"],
];
const ISSUE_STATUS: Record<string, [string, string]> = {
  candidate: ["확인 중", "bg-sun-l text-[#7a5200]"],
  confirmed: ["담당 부서 확인", "bg-teal-l text-teal-d"],
  resolved: ["조치 완료", "bg-[#e3f4e6] text-[#1f6b33]"],
};
const md = (s: string) => { const d = new Date(s); return `${d.getMonth() + 1}/${d.getDate()}`; };

/** 우리 동네 신고 현황 상세 (홈의 숫자 3개에서 이동) */
export default function CitizenStats() {
  const { tab = "reports" } = useParams();
  const [d, setD] = useState<Json>(null);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { api.get("/public/stats/detail").then(setD).catch(() => {}); }, []);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } head.current?.focus(); }, [tab]);
  const max = d ? Math.max(...d.by_category.map((c: Json) => c.count), 1) : 1;
  const done = d?.by_status?.resolved ?? 0;

  return (
    <div className="flex-1 px-5 pb-10 pt-6">
      <Link to="/citizen" className="inline-flex items-center gap-1 text-[13px] font-bold text-mute"><ArrowLeft size={16} /> 처음으로</Link>
      <h1 ref={head} tabIndex={-1} className="mt-3 text-[24px] font-extrabold leading-tight text-ink outline-none">우리 동네 신고 현황</h1>
      <p className="text-[12.5px] text-mute">최근 {d?.days ?? 60}일 · 에코델타시티</p>

      <nav aria-label="현황 구분" className="mt-4 grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 ring-1 ring-warm-line">
        {TABS.map((t) => (
          <Link key={t.key} to={`/citizen/stats/${t.key}`} replace aria-current={tab === t.key ? "page" : undefined}
            className={`rounded-xl py-2.5 text-center text-[13px] font-extrabold ${tab === t.key ? "bg-teal text-white" : "text-mute"}`}>{t.name}</Link>
        ))}
      </nav>

      {!d ? <div className="mt-6 text-center text-[13px] text-mute">불러오는 중…</div> : (
        <div className="mt-4 space-y-3">
          {tab === "reports" && (<>
            <div className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
              <div className="text-[12.5px] text-mute">접수된 신고</div>
              <b className="text-[30px] text-ink">{d.total}건</b>
              <div className="mt-3 flex h-20 items-end gap-1.5" aria-label="주별 접수 건수">
                {d.weeks.map((w: Json) => {
                  const wm = Math.max(...d.weeks.map((x: Json) => x.count), 1);
                  return (
                    <div key={w.start} className="flex flex-1 flex-col items-center gap-1">
                      <span className="text-[10.5px] font-bold text-ink">{w.count || ""}</span>
                      <i className="w-full rounded-md bg-teal/80" style={{ height: `${Math.max(w.count / wm * 52, 3)}px` }} />
                      <span className="text-[10px] text-mute">{md(w.start)}</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 text-[11px] text-mute">주별 접수 건수</div>
            </div>
            <div className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
              <h2 className="font-extrabold text-ink">어떤 불편이 많았나요?</h2>
              <ul className="mt-2 space-y-2">
                {d.by_category.map((c: Json) => (
                  <li key={c.key} className="flex items-center gap-2 text-[13px]">
                    <span aria-hidden="true" className="w-5 text-center">{CATEGORY[c.key]?.emoji}</span>
                    <span className="w-28 shrink-0 font-semibold text-ink">{c.name}</span>
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-warm"><i className="block h-full rounded-full" style={{ width: `${c.count / max * 100}%`, background: CATEGORY[c.key]?.color }} /></span>
                    <b className="w-9 text-right text-ink">{c.count}</b>
                  </li>
                ))}
              </ul>
            </div>
          </>)}

          {tab === "resolved" && (<>
            <div className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
              <div className="text-[12.5px] text-mute">처리 완료</div>
              <b className="text-[30px] text-teal">{Math.round(done / Math.max(d.total, 1) * 1000) / 10}%</b>
              <span className="ml-2 text-[13px] text-mute">{d.total}건 중 {done}건</span>
              <h2 className="mt-4 text-[14px] font-extrabold text-ink">지금 어느 단계에 있나요?</h2>
              <ol className="mt-2 space-y-1.5">
                {STEP.map(([k, n], i) => (
                  <li key={k} className="flex items-center gap-2.5 rounded-xl bg-warm px-3 py-2 text-[13px]">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white text-[11px] font-extrabold text-teal-d ring-1 ring-warm-line">{i + 1}</span>
                    <span className="flex-1 font-semibold text-ink">{n}</span><b className="text-ink">{d.by_status[k] ?? 0}건</b>
                  </li>
                ))}
              </ol>
            </div>
            <div className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
              <h2 className="font-extrabold text-ink">유형별 처리 완료</h2>
              <ul className="mt-2 space-y-2">
                {d.by_category.map((c: Json) => {
                  const pct = Math.round(c.resolved / Math.max(c.count, 1) * 100);
                  return (
                    <li key={c.key} className="flex items-center gap-2 text-[13px]">
                      <span className="w-28 shrink-0 font-semibold text-ink">{c.name}</span>
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-warm"><i className="block h-full rounded-full bg-teal" style={{ width: `${pct}%` }} /></span>
                      <b className="w-20 text-right text-ink">{pct}% <span className="font-normal text-mute">({c.resolved})</span></b>
                    </li>
                  );
                })}
              </ul>
            </div>
          </>)}

          {tab === "issues" && (<>
            <div className="rounded-[22px] bg-coral-l p-4">
              <div className="text-[12.5px] text-[#7a3322]">AI가 찾은 숨은 문제</div>
              <b className="text-[30px] text-coral">{d.issues.length}건</b>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#7a3322]">따로 들어온 신고 중 같은 원인으로 보이는 것을 AI가 묶었어요. 담당 부서가 현장에서 확인해요.</p>
            </div>
            <ul className="space-y-2">
              {d.issues.map((x: Json, i: number) => {
                const st = ISSUE_STATUS[x.status] ?? ISSUE_STATUS.candidate;
                return (
                  <li key={i}><Link to={`/citizen/issues/${x.id}`} className="flex items-center gap-3 rounded-[18px] bg-white p-3.5 ring-1 ring-warm-line transition hover:bg-teal-l/40 active:scale-[0.99]">
                    <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-warm text-[20px]">{CATEGORY[x.category]?.emoji ?? "📌"}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-extrabold text-ink">{x.title}</div>
                      <div className="text-[12px] text-mute">신고 {x.reports}건 묶음 · 최근 {md(x.last_seen_at)}</div>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${st[1]}`}>{st[0]}</span>
                    <ChevronRight size={16} aria-hidden="true" className="-ml-1 shrink-0 text-mute" />
                  </Link></li>
                );
              })}
            </ul>
          </>)}
          <div className="px-1 text-[11px] text-mute">화면의 통계는 시연용 가상 데이터입니다.</div>
        </div>
      )}
    </div>
  );
}
