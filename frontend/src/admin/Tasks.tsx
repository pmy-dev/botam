import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Building2, CalendarClock, Download, User, X } from "lucide-react";
import { api, type Json } from "../lib/api";
import { fmtDate, riskLevel } from "../lib/format";
import { PageHeader, TASK_STATUS } from "../components/ui";

const COLS = ["requested", "assigned", "in_progress", "done"];

export default function Tasks() {
  const [all, setAll] = useState<Json[]>([]);
  const [me, setMe] = useState<Json>(null);
  const [mine, setMine] = useState(false);
  const [sp, setSp] = useSearchParams();
  const dept = sp.get("dept");
  useEffect(() => { api.get("/tasks").then(setAll); api.get("/auth/me").then((u) => { setMe(u); setMine(u.role === "staff"); }); }, []);
  const byMe = mine && me ? all.filter((t) => t.assignee === me.name || (!t.assignee && t.department === me.department)) : all;
  const tasks = dept ? byMe.filter((t) => t.department === dept) : byMe;
  const now = Date.now();

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="업무처리" desc="현장 점검 업무의 담당자 지정과 진행 상태를 관리합니다. 카드를 누르면 업무 상세(담당자 지정·상태 변경·점검 결과 입력)로 이동합니다."
        right={<div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          {dept && <button onClick={() => setSp({})} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-sc px-3 py-1.5 text-xs font-bold text-on-sc" title="부서 필터 해제"><Building2 size={13} /> {dept} <X size={13} /></button>}
          <label className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-outline-v"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="accent-navy-800" /> 내 업무만{me ? ` (${me.name})` : ""}</label>
          <a href="/api/export/tasks.csv" className="btn-ghost py-1.5 text-xs"><Download size={13} /> 업무 CSV</a>
        </div>} />
      <div className="grid grid-cols-4 gap-3">
        {COLS.map((k) => {
          const list = tasks.filter((t) => t.status === k);
          return (
            <div key={k} className="rounded-2xl bg-surf-2 p-2.5">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className={`chip ${TASK_STATUS[k].cls}`}>{TASK_STATUS[k].name}</span>
                <span className="text-xs font-bold text-slate-500">{list.length}</span>
              </div>
              <div className="space-y-2">
                {list.map((t) => {
                  const overdue = t.status !== "done" && t.due_date && new Date(t.due_date).getTime() < now;
                  const done = (t.checklist ?? []).filter((c: Json) => c.done).length;
                  return (
                    <Link key={t.id} to={`/admin/tasks/${t.id}`} className="block rounded-xl bg-white p-3 shadow-sm ring-1 ring-outline-v hover:ring-navy-500/40">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: riskLevel(t.risk_score ?? 0).color }} />
                        <span className="text-[11px] text-slate-400">업무 #{t.id} · 위험도 {Math.round(t.risk_score ?? 0)}</span>
                        {t.priority === "high" && <span className="chip ml-auto bg-red-50 text-red-700">긴급</span>}
                      </div>
                      <div className="mt-1 text-[13px] font-bold leading-snug text-on-surf">{t.cluster_title}</div>
                      <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-500"><User size={11} />{t.assignee ?? <span className="text-red-500">담당자 미지정</span>}</div>
                      <div className={`mt-0.5 flex items-center gap-1 text-[11px] ${overdue ? "font-bold text-red-600" : "text-slate-500"}`}>
                        <CalendarClock size={11} />{t.status === "done" ? `${fmtDate(t.completed_at)} 완료` : `기한 ${fmtDate(t.due_date, false)}${overdue ? " · 지연" : ""}`}
                      </div>
                      {t.checklist?.length > 0 && (
                        <div className="mt-2">
                          <div className="h-1.5 overflow-hidden rounded-full bg-surf-2"><div className="h-full bg-signal-500" style={{ width: `${(done / t.checklist.length) * 100}%` }} /></div>
                          <div className="mt-0.5 text-[10px] text-slate-400">점검 항목 {done}/{t.checklist.length}</div>
                        </div>
                      )}
                    </Link>
                  );
                })}
                {list.length === 0 && <div className="px-1 py-4 text-center text-xs text-slate-400">없음</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
