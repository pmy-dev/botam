import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bot, Check, ClipboardList, Play, ShieldCheck, X } from "lucide-react";
import { api, type Json } from "../lib/api";
import { fmtDate, riskLevel } from "../lib/format";
import { PageHeader } from "../components/ui";

const RULE_CLS: Record<string, string> = {
  unassigned_high_risk: "bg-errc text-on-errc", rain_precheck: "bg-sky-50 text-sky-700", simulation: "bg-sc text-on-sc",
};
const FLOW = ["조건 감지", "AI 업무 초안", "담당자 승인", "현장 점검 업무", "이력 기록"];

/** AI 자율 운용 (담당자 승인형): 규칙 → 업무 초안 → 승인 */
export default function Automation() {
  const [d, setD] = useState<Json>(null);
  const [staff, setStaff] = useState<Json[]>([]);
  const [pick, setPick] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api.get("/automation").then(setD);
  useEffect(() => { load(); api.get("/staff").then(setStaff); }, []);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setMsg("");
    try { await fn(); setMsg(ok); await load(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  const run = () => act(async () => { const r = await api.post("/automation/run"); setMsg(`규칙 점검 완료 · 새 초안 ${r.created}건`); }, "");
  if (!d) return <div className="p-8 text-on-surf-v">불러오는 중…</div>;

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="AI 자율 운용"
        desc="조건이 맞으면 AI가 현장 점검 업무 초안을 만들고, 담당자가 승인해야 실제 업무가 됩니다. 실증으로 신뢰도가 확인된 규칙부터 자동 실행 단계로 올립니다."
        right={<button disabled={busy} onClick={run} className="btn-tonal"><Play size={15} /> 지금 규칙 점검</button>} />

      <div className="card flex items-center gap-2 px-5 py-4">
        {FLOW.map((f, i) => (
          <div key={f} className="flex flex-1 items-center gap-2">
            <div className={`flex h-10 flex-1 items-center justify-center rounded-full text-[13px] font-bold ${i === 2 ? "bg-navy-800 text-white" : "bg-surf-2 text-on-surf"}`}>
              {i === 2 && <ShieldCheck size={15} className="mr-1" />}{f}
            </div>
            {i < FLOW.length - 1 && <ArrowRight size={16} className="shrink-0 text-on-surf-v" />}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-[1fr_380px] gap-4">
        <div className="space-y-4">
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf"><Bot size={17} className="text-navy-800" /> 승인 대기 업무 초안 <span className="chip bg-sun-l text-[#8a5100]">{d.pending.length}건</span></h2>
              {msg && <span className="text-[12.5px] font-semibold text-teal-d">{msg}</span>}
            </div>
            <div className="mt-3 space-y-3">
              {d.pending.length === 0 && <div className="rounded-xl bg-surf-1 p-4 text-sm text-on-surf-v">승인 대기 중인 초안이 없습니다. 디지털트윈 시뮬레이션에서 초안을 만들거나 규칙 점검을 실행하세요.</div>}
              {d.pending.map((p: Json) => {
                const dept = staff.filter((s) => s.department === p.payload.department);
                return (
                  <div key={p.id} className="rounded-2xl border border-outline-v p-4">
                    <div className="flex items-center gap-2">
                      <span className={`chip ${RULE_CLS[p.rule]}`}>{p.rule_name}</span>
                      {p.risk_score != null && <span className="chip text-white" style={{ background: riskLevel(p.risk_score).color }}>위험도 {Math.round(p.risk_score)}</span>}
                      <span className="ml-auto text-[11.5px] text-on-surf-v">{fmtDate(p.created_at)} · AI 제안 #{p.id}</span>
                    </div>
                    <Link to={`/admin/clusters/${p.cluster_id}`} className="mt-1.5 block text-[16px] font-extrabold text-on-surf hover:underline">{p.title}</Link>
                    <div className="mt-0.5 text-[13px] text-on-surf-v">근거 · {p.reason}</div>
                    <div className="mt-3 grid grid-cols-[1fr_1.4fr] gap-3">
                      <div className="space-y-1 rounded-xl bg-surf-1 p-3 text-[12.5px]">
                        <div><span className="text-on-surf-v">담당 부서</span> <b>{p.payload.department}</b></div>
                        <div><span className="text-on-surf-v">우선순위</span> <b>{p.payload.priority === "high" ? "높음" : "보통"}</b> · <span className="text-on-surf-v">기한</span> <b>승인 후 {p.payload.due_hours}시간</b></div>
                        {p.payload.scenario && <div><span className="text-on-surf-v">시나리오</span> <b>{p.payload.scenario}</b></div>}
                      </div>
                      <div className="rounded-xl bg-surf-1 p-3 text-[12.5px]">
                        <div className="mb-1 flex items-center gap-1 font-bold text-on-surf-v"><ClipboardList size={13} /> 점검 항목 {p.payload.checklist.length}개</div>
                        {p.payload.checklist.slice(0, 4).map((c: string) => <div key={c} className="truncate">☐ {c}</div>)}
                        {p.payload.checklist.length > 4 && <div className="text-on-surf-v">외 {p.payload.checklist.length - 4}개</div>}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <select value={pick[p.id] ?? ""} onChange={(e) => setPick({ ...pick, [p.id]: e.target.value })} className="h-10 flex-1 rounded-full border border-outline-v bg-white px-3 text-[13px]">
                        <option value="">담당자는 나중에 지정</option>
                        {dept.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                      </select>
                      <button disabled={busy} onClick={() => act(() => api.post(`/automation/proposals/${p.id}/reject`, { note: "현장 상황상 불필요" }), "반려했습니다. 같은 제안은 7일간 다시 만들지 않습니다.")} className="btn-ghost"><X size={15} /> 반려</button>
                      <button disabled={busy} onClick={() => act(() => api.post(`/automation/proposals/${p.id}/approve`, { assignee: pick[p.id] || null }), "승인했습니다. 현장 점검 업무가 생성되었습니다.")} className="btn-primary"><Check size={15} /> 승인 → 업무 생성</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        <div className="space-y-4">
          <div className="card p-4">
            <div className="grid grid-cols-3 gap-2">
              {[["승인 대기", d.stats.pending, "text-[#b76e00]"], ["승인", d.stats.approved, "text-teal-d"], ["반려", d.stats.rejected, ""]].map(([l, v, c]) => (
                <div key={l as string} className="rounded-xl bg-surf-2 px-3 py-2"><div className="text-[11px] font-semibold text-on-surf-v">{l}</div><div className={`text-[22px] font-extrabold ${c}`}>{v}</div></div>
              ))}
            </div>
          </div>
          <div className="card p-4">
            <h2 className="text-[15px] font-bold text-on-surf">자율 운용 규칙</h2>
            <div className="mt-2 space-y-2">
              {d.rules.map((r: Json) => (
                <div key={r.key} className="rounded-xl bg-surf-1 p-3">
                  <div className="flex items-center gap-2">
                    <span className={`rounded-lg px-2.5 py-1 text-[14.5px] font-extrabold ${RULE_CLS[r.key]}`}>{r.name}</span>
                    <button onClick={() => act(() => api.patch(`/automation/rules/${r.key}`, { enabled: !r.enabled }), r.enabled ? "규칙을 껐습니다." : "규칙을 켰습니다.")}
                      className={`ml-auto h-6 w-11 rounded-full p-0.5 transition ${r.enabled ? "bg-navy-800" : "bg-outline-v"}`} title={r.enabled ? "켜짐" : "꺼짐"}>
                      <span className={`block h-5 w-5 rounded-full bg-white transition ${r.enabled ? "translate-x-5" : ""}`} />
                    </button>
                  </div>
                  <div className="mt-2 text-[12.5px] leading-relaxed"><b className="text-on-surf-v">조건</b> {r.trigger}</div>
                  <div className="text-[12.5px] leading-relaxed"><b className="text-on-surf-v">실행</b> {r.action}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl bg-surf-2 p-3.5 text-[11.5px] leading-relaxed text-on-surf-v">
            <b>운영 원칙</b><br />· AI는 업무를 직접 확정하지 않고 초안만 만듭니다.<br />· 진행 중인 업무가 있는 이상징후에는 초안을 만들지 않습니다.<br />· 반려된 제안은 7일간 다시 만들지 않습니다.<br />· 규칙 점검은 30분마다 자동으로 실행되며 모든 제안·승인·반려는 분석이력에 기록됩니다.
          </div>
        </div>
      </div>
        <div className="card p-5">
          <h2 className="text-[15px] font-bold text-on-surf">최근 판단 이력</h2>
          <table className="mt-2 w-full table-fixed whitespace-nowrap text-[13px]">
            <thead><tr className="text-left text-[12px] text-on-surf-v"><th className="w-16 py-2">결과</th><th className="w-52">규칙</th><th>업무 초안</th><th className="w-48">판단</th><th className="w-72">업무</th></tr></thead>
            <tbody>
              {d.decided.length === 0 && <tr><td colSpan={5} className="py-3 text-on-surf-v">아직 판단 이력이 없습니다.</td></tr>}
              {d.decided.map((p: Json) => (
                <tr key={p.id} className="border-t border-surf-3">
                  <td className="py-2.5"><span className={`chip ${p.status === "approved" ? "bg-emerald-50 text-emerald-700" : "bg-surf-2 text-on-surf-v"}`}>{p.status === "approved" ? "승인" : "반려"}</span></td>
                  <td className="truncate pr-3 text-on-surf-v">{p.rule_name}</td>
                  <td className="truncate pr-3 font-semibold text-on-surf" title={p.title}>{p.title}</td>
                  <td className="pr-3 text-on-surf-v">{p.decided_by} · {fmtDate(p.decided_at)}</td>
                  <td className="truncate" title={p.note ?? undefined}>{p.task_id ? <Link to={`/admin/tasks/${p.task_id}`} className="font-semibold text-navy-800 hover:underline">업무 #{p.task_id}</Link> : p.note ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
    </div>
  );
}
