import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type Json } from "../lib/api";
import { EVENT_STYLE, PageHeader, Timeline } from "../components/ui";

export default function HistoryPage() {
  const [sp, setSp] = useSearchParams();
  const [d, setD] = useState<Json>(null);
  const event = sp.get("event") ?? "";
  const actor = sp.get("actor") ?? "";
  useEffect(() => {
    const p = new URLSearchParams({ limit: "150" });
    if (event) p.set("event", event);
    if (actor) p.set("actor", actor);
    api.get(`/history?${p}`).then(setD);
  }, [event, actor]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n); };

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="분석이력" desc="AI 엔진의 신고 연결·그룹 생성·위험도 변경과 관리자·담당자의 판단·처리 이력을 시간순으로 기록합니다. 그룹명을 누르면 상세로 이동합니다." />
      {d && (
        <div className="grid grid-cols-[260px_1fr] gap-4">
          <div className="card h-fit space-y-3 p-4">
            <div>
              <div className="label mb-1.5">기록 주체</div>
              <div className="flex gap-1.5">
                {[["", "전체"], ["AI", "AI 엔진"], ["human", "관리자·담당자"]].map(([k, l]) => (
                  <button key={k} onClick={() => set("actor", k)} className={`rounded-full px-3 py-1 text-xs font-semibold ${actor === k ? "bg-navy-800 text-white" : "bg-surf-2 text-slate-600"}`}>{l}</button>
                ))}
              </div>
            </div>
            <div>
              <div className="label mb-1.5">이벤트 유형</div>
              <div className="space-y-0.5">
                <button onClick={() => set("event", "")} className={`flex w-full justify-between rounded-lg px-2 py-1.5 text-[13px] ${!event ? "bg-navy-50 font-bold text-navy-800" : "text-slate-600 hover:bg-surf-1"}`}><span>전체</span></button>
                {d.counts.map((c: Json) => (
                  <button key={c.event} onClick={() => set("event", c.event)} className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[13px] ${event === c.event ? "bg-navy-50 font-bold text-navy-800" : "text-slate-600 hover:bg-surf-1"}`}>
                    <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: EVENT_STYLE[c.event]?.color }} />{c.label}</span>
                    <span className="text-xs text-slate-400">{c.count}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="card p-5">
            <Timeline events={d.events} showCluster />
          </div>
        </div>
      )}
    </div>
  );
}
