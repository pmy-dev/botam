import { useEffect, useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { Building2, Coins, FileBarChart2, RefreshCw, SearchX, Sparkles, Target } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, fmtDate } from "../lib/format";

const PRI: Record<string, string> = { 상: "bg-red-600", 중: "bg-orange-500", 하: "bg-yellow-500" };
const NAME_TO_CODE = Object.fromEntries(Object.entries(CATEGORY).map(([k, v]) => [v.name, k]));

export default function Policy() {
  const [r, setR] = useState<Json>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { api.get("/policy/report").then(setR); }, []);

  async function regenerate() {
    setBusy(true); setErr("");
    try { setR(await api.post("/policy/report?days=60")); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  if (r === undefined) return <div className="p-8 text-slate-400">불러오는 중…</div>;
  const c = r?.content;
  const cats = r ? Object.entries(r.stats["유형별 신고"]).map(([name, count]) => ({ name, count, code: NAME_TO_CODE[name] })) : [];

  return (
    <div className="space-y-4 p-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-on-surf">정책 수요 리포트</h1>
          <p className="mt-0.5 text-sm text-slate-500">개별 민원 처리를 넘어, 반복·구조적 도시문제를 정책·예산·정비 사업 수요로 정리합니다.</p>
        </div>
        <button onClick={regenerate} disabled={busy} className="btn-ghost"><RefreshCw size={15} className={busy ? "animate-spin" : ""} /> {r ? "다시 생성" : "리포트 생성"}</button>
      </div>
      {err && <div className="text-sm text-red-600">{err}</div>}
      {!r && <div className="card p-8 text-center text-slate-500">아직 생성된 리포트가 없습니다.</div>}

      {r && (
        <div className="grid grid-cols-[1fr_320px] gap-4">
          <div className="space-y-4">
            <div className="card bg-gradient-to-br from-navy-800 to-navy-900 p-6 text-white ring-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-signal-300"><FileBarChart2 size={14} /> {r.stats["기간"]} · 부산 에코델타시티</div>
              <p className="mt-2 text-[18px] font-bold leading-snug">{c.headline}</p>
              <div className="mt-4 grid grid-cols-4 gap-3 text-center">
                {[["전체 신고", `${r.stats["전체 신고"]}건`], ["클러스터로 묶인 신고", `${r.stats["클러스터로 묶인 신고"]}건`],
                  ["잠재 문제 클러스터", `${r.stats["잠재 문제 클러스터"].length}개`], ["처리 완료율", `${r.stats["처리 완료율(%)"]}%`]].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-white/10 p-2.5"><div className="text-[11px] text-navy-100">{k}</div><div className="text-lg font-extrabold">{v}</div></div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {c.key_findings.map((f: Json, i: number) => (
                <div key={i} className="card p-5">
                  <div className="flex items-start gap-3">
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-extrabold text-white ${PRI[f.priority]}`}>{f.priority}</span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[16px] font-bold text-on-surf">{f.title}</h3>
                      <p className="mt-1 text-[13px] leading-relaxed text-slate-500">{f.evidence}</p>
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-navy-50 p-3">
                          <div className="flex items-center gap-1 text-xs font-bold text-navy-700"><Target size={13} /> 정책 수요</div>
                          <p className="mt-1 text-[13px] leading-relaxed text-slate-700">{f.policy_need}</p>
                        </div>
                        <div className="rounded-xl bg-emerald-50 p-3">
                          <div className="flex items-center gap-1 text-xs font-bold text-emerald-800"><Sparkles size={13} /> 제안 조치</div>
                          <p className="mt-1 text-[13px] leading-relaxed text-slate-700">{f.suggested_action}</p>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-1 text-xs text-slate-500"><Building2 size={12} /> {f.department}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="card p-4">
              <h2 className="text-[15px] font-bold text-on-surf">유형별 신고</h2>
              <div className="mt-2 h-60">
                <ResponsiveContainer>
                  <BarChart data={cats} layout="vertical" margin={{ left: 4, right: 12 }}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" width={92} tick={{ fontSize: 11, fill: "#475569" }} tickLine={false} axisLine={false} />
                    <Bar dataKey="count" barSize={10} radius={[0, 4, 4, 0]}>{cats.map((x) => <Cell key={x.name} fill={CATEGORY[x.code]?.color ?? "#94a3b8"} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="card p-4">
              <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf"><Coins size={16} className="text-amber-600" /> 예산·정비 사업 제안</h2>
              <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-slate-700">{c.budget_suggestions.map((s: string) => <li key={s}>· {s}</li>)}</ul>
            </div>
            <div className="card p-4">
              <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf"><SearchX size={16} className="text-slate-500" /> 추가로 필요한 데이터</h2>
              <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-slate-600">{c.data_gaps.map((s: string) => <li key={s}>· {s}</li>)}</ul>
            </div>
            <div className="text-[11px] leading-relaxed text-slate-400">
              생성 {fmtDate(r.created_at)} · {r.llm_model}<br />제공된 통계만 근거로 AI가 작성했으며, 정책 결정 전 담당자 검토가 필요합니다.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
