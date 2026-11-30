import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import { ChevronRight } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, CLUSTER_STATUS, fmtDate, riskLevel } from "../lib/format";
import { PageHeader } from "../components/ui";

const FACTOR_COLOR: Record<string, string> = {
  count: "#0f3d5c", empathy: "#7c3aed", severity: "#dc2626", hazard: "#f97316", vulnerable: "#db2777", recent: "#0891b2", burst: "#ca8a04",
};
const FACTOR_NAME: Record<string, string> = {
  count: "연결 신고 수", empathy: "시민 공감", severity: "안전 위험 표현", hazard: "위험 요소 언급", vulnerable: "취약 이용자", recent: "최근 발생", burst: "단기간 집중",
};

export default function Risk() {
  const [rows, setRows] = useState<Json[]>([]);
  const nav = useNavigate();
  useEffect(() => { api.get("/risk").then(setRows); }, []);

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="위험도" desc="이상징후 그룹의 위험 점수(0~100)와 점수를 구성한 판단 근거입니다. 점수만이 아니라 어떤 요인이 몇 점을 더했는지 공개합니다. 행을 누르면 상세로 이동합니다." />
      <div className="card flex flex-wrap items-center gap-3 px-4 py-3 text-[12px] text-slate-600">
        <b className="text-slate-800">점수 구성 요인</b>
        {Object.entries(FACTOR_NAME).map(([k, v]) => <span key={k} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: FACTOR_COLOR[k] }} />{v}</span>)}
        <span className="ml-auto text-slate-400">70점↑ 높음 · 50점↑ 주의 · 그 외 관찰</span>
      </div>
      <div className="card divide-y divide-slate-100">
        {rows.map((r, i) => {
          const lv = riskLevel(r.risk_score);
          const hist = [...r.history.map((h: Json) => h.before).slice(0, 1), ...r.history.map((h: Json) => h.after)];
          return (
            <div key={r.id} onClick={() => nav(`/admin/clusters/${r.id}`)} className="grid cursor-pointer grid-cols-[40px_64px_1fr_120px_20px] items-center gap-4 px-4 py-3.5 hover:bg-navy-50/40">
              <div className="text-center text-sm font-bold text-slate-400">{i + 1}</div>
              <div className="grid h-12 w-14 place-items-center rounded-xl text-white" style={{ background: lv.color }}>
                <div className="text-center leading-none"><div className="text-lg font-extrabold">{Math.round(r.risk_score)}</div><div className="mt-0.5 text-[9px] font-semibold">{lv.name}</div></div>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className={`chip ${CLUSTER_STATUS[r.status].cls}`}>{CLUSTER_STATUS[r.status].name}</span>
                  <span className="truncate text-[14px] font-bold text-on-surf">{r.title}</span>
                  <span className="shrink-0 text-[11px] text-slate-400">신고 {r.report_count}건 · {fmtDate(r.last_seen_at, false)} 최근</span>
                </div>
                <div className="mt-1.5 flex h-3 overflow-hidden rounded-full bg-surf-2" title="점수 구성">
                  {r.factors.filter((f: Json) => !f.info).map((f: Json) => (
                    <div key={f.key} style={{ width: `${f.points}%`, background: FACTOR_COLOR[f.key] ?? "#94a3b8" }} title={`${f.label} +${f.points}`} />
                  ))}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500">
                  {r.factors.filter((f: Json) => !f.info).map((f: Json) => <span key={f.key}>{f.label} <b className="text-slate-700">+{f.points}</b></span>)}
                  {r.categories.map((c: Json) => <span key={c.code} className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY[c.code]?.color }} />{c.name}</span>)}
                </div>
              </div>
              <div className="h-10">
                {hist.length > 1 ? (
                  <ResponsiveContainer><LineChart data={hist.map((v: number, k: number) => ({ k, v }))}><YAxis hide domain={[0, 100]} /><Line dataKey="v" stroke={lv.color} strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer>
                ) : <div className="pt-3 text-center text-[11px] text-slate-400">변동 없음</div>}
                <div className="text-center text-[10px] text-slate-400">위험도 변화 {r.history.length}회</div>
              </div>
              <ChevronRight size={16} className="text-slate-300" />
            </div>
          );
        })}
      </div>
    </div>
  );
}
