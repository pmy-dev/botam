import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Building2, ChevronDown, ChevronRight, ClipboardCheck, Lightbulb, ListChecks, Users } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CLUSTER_STATUS, riskLevel } from "../lib/format";
import { Bullets, PageHeader, TASK_STATUS } from "../components/ui";

/** 대응권고: 한 줄 목록(위험도·제목·담당 부서·업무 상태), 누르면 AI 권고·점검 항목 펼침. 부서를 누르면 그 부서 업무로 이동 */
export default function Response() {
  const [rows, setRows] = useState<Json[]>([]);
  const [staff, setStaff] = useState<Json[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [sp, setSp] = useSearchParams();
  const dept = sp.get("dept") ?? "";
  const nav = useNavigate();
  useEffect(() => { api.get("/recommendations").then(setRows); api.get("/staff").then(setStaff); }, []);

  async function request(c: Json) {
    setBusy(c.id);
    const due = new Date(Date.now() + 3 * 86400000).toISOString();
    const r = await api.post(`/clusters/${c.id}/tasks`, { department: c.suggested_agency, priority: c.risk_score >= 70 ? "high" : "normal", due_date: due });
    nav(`/admin/tasks/${r.id}`);
  }

  const depts = [...new Set(rows.map((r) => r.suggested_agency))].map((d) => ({
    name: d, n: rows.filter((r) => r.suggested_agency === d).length, todo: rows.filter((r) => r.suggested_agency === d && !r.task).length,
  })).sort((a, b) => b.n - a.n);
  const shown = dept ? rows.filter((r) => r.suggested_agency === dept) : rows;
  const toDept = (d: string) => `/admin/tasks?dept=${encodeURIComponent(d)}`;

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="대응권고" desc="이상징후별 AI 권고 조치와 담당 부서입니다. 행을 누르면 권고 내용과 점검 항목이, 부서를 누르면 그 부서의 업무 목록이 열립니다." />

      <div className="flex items-center gap-3">
        <label className="flex h-11 items-center gap-2 rounded-full border border-outline-v bg-white pl-4 pr-2 text-[13.5px] font-bold text-on-surf-v">
          <Building2 size={16} /> 담당 부서
          <select value={dept} onChange={(e) => setSp(e.target.value ? { dept: e.target.value } : {})} className="h-9 rounded-full bg-surf-2 px-3 text-[13.5px] font-semibold text-on-surf outline-none">
            <option value="">전체 ({rows.length})</option>
            {depts.map((d) => <option key={d.name} value={d.name}>{d.name} ({d.n}{d.todo ? `, 업무 없음 ${d.todo}` : ""})</option>)}
          </select>
        </label>
        <span className="text-[13px] text-on-surf-v">점검 업무가 없는 이상징후 <b className="text-red-600">{shown.filter((r) => !r.task).length}건</b></span>
      </div>

      {dept && (
        <div className="card flex items-center gap-4 px-5 py-4">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-sc text-on-sc"><Building2 size={20} /></div>
          <div className="min-w-0 flex-1">
            <div className="text-[16px] font-extrabold text-on-surf">{dept}</div>
            <div className="flex items-center gap-1 text-[12.5px] text-on-surf-v"><Users size={13} /> {staff.filter((s) => s.department === dept).map((s) => s.name).join(" · ") || "등록된 담당자 없음"}</div>
          </div>
          <Link to={toDept(dept)} className="btn-primary">이 부서 업무 보기 <ChevronRight size={15} /></Link>
        </div>
      )}

      <div className="card overflow-hidden">
        {shown.map((c) => {
          const lv = riskLevel(c.risk_score);
          const st = CLUSTER_STATUS[c.status];
          const isOpen = open === c.id;
          return (
            <div key={c.id} className="border-t border-surf-3 first:border-t-0">
              <div onClick={() => setOpen(isOpen ? null : c.id)}
                className={`flex cursor-pointer items-center gap-4 px-5 py-3.5 transition hover:bg-surf-1 ${isOpen ? "bg-surf-1" : ""}`}>
                <span className="grid h-11 w-12 shrink-0 place-items-center rounded-xl text-[17px] font-extrabold text-white" style={{ background: lv.color }}>{Math.round(c.risk_score)}</span>
                <span className={`chip shrink-0 ${st.cls}`}>{st.name}</span>
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-on-surf">{c.title}</span>
                <Link to={toDept(c.suggested_agency)} onClick={(e) => e.stopPropagation()} title="이 부서의 업무 목록 보기"
                  className="flex shrink-0 items-center gap-1 rounded-full bg-surf-2 px-3 py-1.5 text-[12.5px] font-semibold text-navy-800 hover:bg-sc">
                  <Building2 size={13} /> {c.suggested_agency}
                </Link>
                <span className="w-[150px] shrink-0 text-right">
                  {c.task
                    ? <span className={`chip ${TASK_STATUS[c.task.status].cls}`}>업무 {TASK_STATUS[c.task.status].name}</span>
                    : <span className="chip bg-errc text-on-errc">점검 업무 없음</span>}
                </span>
                <ChevronDown size={18} className={`shrink-0 text-on-surf-v transition ${isOpen ? "rotate-180" : ""}`} />
              </div>

              {isOpen && (
                <div className="grid grid-cols-[1.2fr_1fr] gap-6 bg-surf-1 px-5 pb-5 pl-[84px] pt-1">
                  <div>
                    <div className="mb-1.5 flex items-center gap-1 text-[12px] font-bold text-on-surf-v"><Lightbulb size={13} /> AI 권고 조치</div>
                    <Bullets text={c.recommendation} className="text-[13.5px] leading-snug text-on-surf" />
                    <div className="mt-3 flex gap-2">
                      {c.task
                        ? <Link to={`/admin/tasks/${c.task.id}`} className="btn-primary">업무 보기 · {c.task.assignee ?? "담당자 미지정"} <ChevronRight size={15} /></Link>
                        : <button disabled={busy === c.id} onClick={() => request(c)} className="btn-primary"><ClipboardCheck size={15} /> {c.suggested_agency}에 현장 점검 요청</button>}
                      <Link to={`/admin/clusters/${c.id}`} className="btn-ghost">이상징후 상세</Link>
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 flex items-center gap-1 text-[12px] font-bold text-on-surf-v"><ListChecks size={13} /> 현장 점검 항목 {c.check_items.length}개</div>
                    <ul className="space-y-1 text-[13px] text-on-surf">
                      {c.check_items.map((i: string) => <li key={i}>☐ {i}</li>)}
                    </ul>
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
