import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Building2, ChevronRight, ClipboardCheck, ListChecks, Lightbulb } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CLUSTER_STATUS, riskLevel } from "../lib/format";
import { PageHeader, TASK_STATUS } from "../components/ui";

export default function Response() {
  const [rows, setRows] = useState<Json[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const nav = useNavigate();
  const load = () => api.get("/recommendations").then(setRows);
  useEffect(() => { load(); }, []);

  async function request(c: Json) {
    setBusy(c.id);
    const due = new Date(Date.now() + 3 * 86400000).toISOString();
    const r = await api.post(`/clusters/${c.id}/tasks`, { department: c.suggested_agency, priority: c.risk_score >= 70 ? "high" : "normal", due_date: due });
    nav(`/admin/tasks/${r.id}`);
  }

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="대응권고" desc="AI가 제시한 권고 조치와 유형·주변 시설물에 맞춘 현장 점검 항목입니다. 점검 요청을 누르면 업무가 생성되고 업무 상세로 이동합니다." />
      <div className="grid grid-cols-2 gap-4">
        {rows.map((c) => {
          const lv = riskLevel(c.risk_score);
          return (
            <div key={c.id} className="card flex flex-col p-4">
              <Link to={`/admin/clusters/${c.id}`} className="group flex items-start gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: lv.color }}><b>{Math.round(c.risk_score)}</b></div>
                <div className="min-w-0 flex-1">
                  <span className={`chip ${CLUSTER_STATUS[c.status].cls}`}>{CLUSTER_STATUS[c.status].name}</span>
                  <div className="mt-0.5 truncate text-[15px] font-bold text-on-surf group-hover:underline">{c.title}</div>
                  <div className="flex items-center gap-1 text-[11px] text-slate-500"><Building2 size={11} />{c.suggested_agency}</div>
                </div>
                <ChevronRight size={16} className="mt-1 text-slate-300" />
              </Link>
              <div className="mt-3 rounded-xl bg-emerald-50/70 p-3 ring-1 ring-emerald-100">
                <div className="flex items-center gap-1 text-xs font-bold text-emerald-800"><Lightbulb size={13} /> AI 권고 조치</div>
                <p className="mt-1 line-clamp-3 text-[12.5px] leading-relaxed text-slate-700">{c.recommendation}</p>
              </div>
              <div className="mt-2.5 flex-1">
                <div className="flex items-center gap-1 text-xs font-bold text-slate-700"><ListChecks size={13} /> 현장 점검 항목 {c.check_items.length}개</div>
                <ul className="mt-1 space-y-0.5 text-[12px] text-slate-600">
                  {c.check_items.slice(0, 4).map((i: string) => <li key={i}>☐ {i}</li>)}
                  {c.check_items.length > 4 && <li className="text-slate-400">외 {c.check_items.length - 4}개</li>}
                </ul>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-surf-3 pt-3">
                {c.task ? (
                  <>
                    <span className="flex items-center gap-1.5 text-[12px] text-slate-600">
                      <span className={`chip ${TASK_STATUS[c.task.status].cls}`}>{TASK_STATUS[c.task.status].name}</span>{c.task.assignee ?? "담당자 미지정"}
                    </span>
                    <Link to={`/admin/tasks/${c.task.id}`} className="btn-ghost py-1.5 text-xs">업무 보기 <ChevronRight size={13} /></Link>
                  </>
                ) : (
                  <>
                    <span className="text-[12px] font-semibold text-red-600">아직 점검 업무 없음</span>
                    <button disabled={busy === c.id} onClick={() => request(c)} className="btn-primary py-1.5 text-xs"><ClipboardCheck size={13} /> 현장 점검 요청</button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
