import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import { ChevronDown, ChevronRight } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, CLUSTER_STATUS, fmtDate, riskLevel } from "../lib/format";
import { PageHeader } from "../components/ui";

const FACTOR_COLOR: Record<string, string> = {
  count: "#0f3d5c", empathy: "#7c3aed", severity: "#dc2626", hazard: "#f97316", vulnerable: "#db2777", recent: "#0891b2", burst: "#ca8a04",
};
const LEVELS = [
  { key: "all", name: "전체", min: 0, max: 101 },
  { key: "high", name: "높음 70점↑", min: 70, max: 101 },
  { key: "mid", name: "주의 50~69점", min: 50, max: 70 },
  { key: "low", name: "관찰 50점 미만", min: 0, max: 50 },
];

/** 위험도: 목록은 총점·상태·제목만, 누르면 점수 구성 요인 펼침 */
export default function Risk() {
  const [rows, setRows] = useState<Json[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [lv, setLv] = useState("all");
  useEffect(() => { api.get("/risk").then(setRows); }, []);
  const band = LEVELS.find((l) => l.key === lv)!;
  const shown = rows.filter((r) => r.risk_score >= band.min && r.risk_score < band.max);
  const count = (l: typeof LEVELS[number]) => rows.filter((r) => r.risk_score >= l.min && r.risk_score < l.max).length;

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="위험도" desc="이상징후 그룹을 위험 점수(0~100) 순으로 보여줍니다. 행을 누르면 점수를 구성한 요인과 근거가 펼쳐집니다." />

      <div className="flex flex-wrap gap-2">
        {LEVELS.map((l) => (
          <button key={l.key} onClick={() => setLv(l.key)}
            className={`flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-bold ${lv === l.key ? "bg-navy-800 text-white" : "border border-outline-v bg-white text-on-surf-v"}`}>
            {l.name} <span className={`rounded-full px-2 text-[12px] ${lv === l.key ? "bg-white/20" : "bg-surf-2"}`}>{count(l)}</span>
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        {shown.length === 0 && <div className="p-6 text-sm text-on-surf-v">해당 위험도의 이상징후가 없습니다.</div>}
        {shown.map((r) => {
          const level = riskLevel(r.risk_score);
          const st = CLUSTER_STATUS[r.status];
          const isOpen = open === r.id;
          const factors = r.factors.filter((f: Json) => !f.info);
          const notes = r.factors.filter((f: Json) => f.info);
          const hist = [...r.history.map((h: Json) => h.before).slice(0, 1), ...r.history.map((h: Json) => h.after)];
          const rank = rows.indexOf(r) + 1;
          return (
            <div key={r.id} className="border-t border-surf-3 first:border-t-0">
              <button onClick={() => setOpen(isOpen ? null : r.id)}
                className={`flex w-full items-center gap-4 px-5 py-3.5 text-left transition hover:bg-surf-1 ${isOpen ? "bg-surf-1" : ""}`}>
                <span className="w-6 text-center text-[13px] font-bold text-on-surf-v">{rank}</span>
                <span className="grid h-11 w-14 shrink-0 place-items-center rounded-xl text-white" style={{ background: level.color }}>
                  <span className="text-center leading-none"><span className="block text-[18px] font-extrabold">{Math.round(r.risk_score)}</span><span className="mt-0.5 block text-[9.5px] font-semibold">{level.name}</span></span>
                </span>
                <span className={`chip shrink-0 ${st.cls}`}>{st.name}</span>
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-on-surf">{r.title}</span>
                <span className="shrink-0 text-[12px] text-on-surf-v">신고 {r.report_count}건</span>
                <ChevronDown size={18} className={`shrink-0 text-on-surf-v transition ${isOpen ? "rotate-180" : ""}`} />
              </button>

              {isOpen && (
                <div className="grid grid-cols-[1fr_300px] gap-6 bg-surf-1 px-5 pb-5 pl-[124px] pt-1">
                  <div>
                    <div className="mb-2 text-[12px] font-bold text-on-surf-v">점수 구성 (합계 {Math.round(r.risk_score)}점)</div>
                    <div className="space-y-2">
                      {factors.map((f: Json) => (
                        <div key={f.key} className="grid grid-cols-[1fr_200px_48px] items-center gap-3 text-[13px]">
                          <span className="text-on-surf">{f.label}</span>
                          <span className="h-2.5 overflow-hidden rounded-full bg-surf-3">
                            <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (f.points / 30) * 100)}%`, background: FACTOR_COLOR[f.key] ?? "#94a3b8" }} />
                          </span>
                          <b className="text-right text-on-surf">+{f.points}</b>
                        </div>
                      ))}
                    </div>
                    {notes.length > 0 && <div className="mt-2 text-[12px] text-on-surf-v">참고 · {notes.map((f: Json) => f.label).join(" · ")}</div>}
                  </div>
                  <div className="space-y-3">
                    <div>
                      <div className="mb-1.5 text-[12px] font-bold text-on-surf-v">신고 유형</div>
                      <div className="flex flex-wrap gap-1.5">
                        {r.categories.map((c: Json) => (
                          <span key={c.code} className="chip bg-white text-on-surf"><span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY[c.code]?.color }} />{c.name} {c.count}</span>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-bold text-on-surf-v">위험도 변화 {r.history.length}회 · 최근 신고 {fmtDate(r.last_seen_at, false)}</div>
                      <div className="h-10">
                        {hist.length > 1 ? (
                          <ResponsiveContainer><LineChart data={hist.map((v: number, k: number) => ({ k, v }))}><YAxis hide domain={[0, 100]} /><Line dataKey="v" stroke={level.color} strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer>
                        ) : <div className="pt-2 text-[12px] text-on-surf-v">변동 없음</div>}
                      </div>
                    </div>
                    <Link to={`/admin/clusters/${r.id}`} className="btn-primary w-full">이상징후 상세 보기 <ChevronRight size={15} /></Link>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
