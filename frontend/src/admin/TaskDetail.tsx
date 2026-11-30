import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Check, ChevronRight, ClipboardList, History, ListChecks, Loader2, Lock, MessageSquareText, Save, Sparkles, User } from "lucide-react";
import { api, type Json } from "../lib/api";
import { fmtDate, riskLevel } from "../lib/format";
import { PageHeader, Section, TASK_STATUS, Timeline } from "../components/ui";

const FLOW = ["requested", "assigned", "in_progress", "done"];

export default function TaskDetail() {
  const { id } = useParams();
  const [t, setT] = useState<Json>(null);
  const [staff, setStaff] = useState<Json[]>([]);
  const [assignee, setAssignee] = useState("");
  const [checklist, setChecklist] = useState<Json[]>([]);
  const [note, setNote] = useState("");
  const [reply, setReply] = useState("");
  const [me, setMe] = useState<Json>(null);
  const [msg, setMsg] = useState("");
  const [drafting, setDrafting] = useState(false);
  async function aiDraft() {
    setDrafting(true);
    try { const r = await api.post(`/tasks/${id}/reply-draft`, { checklist, result_note: note }); setReply(r.draft); setMsg(r.model === "template" ? "AI를 쓸 수 없어 기본 틀로 초안을 만들었습니다." : "AI가 점검 결과로 회신 초안을 만들었습니다. 확인 후 고쳐서 보내세요."); }
    catch (e) { setMsg((e as Error).message); } finally { setDrafting(false); }
  }
  const load = () => api.get(`/tasks/${id}`).then((d) => { setT(d); setAssignee(d.assignee ?? ""); setChecklist(d.checklist); setNote(d.result_note ?? ""); setReply(d.citizen_reply ?? ""); });
  useEffect(() => { load(); api.get("/staff").then(setStaff); api.get("/auth/me").then(setMe); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function patch(body: Json, m: string) {
    try { await api.patch(`/tasks/${id}`, body); } catch (e) { setMsg((e as Error).message); return; }
    setMsg(m); load();
  }
  if (!t) return <div className="p-8 text-slate-400">불러오는 중…</div>;
  const idx = FLOW.indexOf(t.status);
  const done = checklist.filter((c) => c.done).length;
  const sorted = [...staff].sort((a, b) => (b.department === t.department ? 1 : 0) - (a.department === t.department ? 1 : 0));

  return (
    <div className="space-y-4 p-6">
      <PageHeader back={{ to: "/admin/tasks", label: "업무 목록" }} title={`현장 점검 업무 #${t.id}`}
        desc={`${t.department} · ${fmtDate(t.created_at)} 요청 · 기한 ${fmtDate(t.due_date, false)}`}
        right={msg ? <span className="text-sm font-semibold text-signal-600">{msg}</span> : undefined} />

      <div className="card p-5">
        <div className="flex items-center">
          {FLOW.map((k, i) => (
            <div key={k} className="flex flex-1 items-center">
              <div className="flex items-center gap-2">
                <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${i <= idx ? "bg-signal-500 text-white" : "bg-surf-2 text-slate-400"} ${i === idx ? "ring-4 ring-signal-300/40" : ""}`}>{i < idx ? <Check size={15} /> : i + 1}</span>
                <span className={`text-sm font-bold ${i <= idx ? "text-slate-800" : "text-slate-400"}`}>{TASK_STATUS[k].name}</span>
              </div>
              {i < FLOW.length - 1 && <div className={`mx-3 h-0.5 flex-1 ${i < idx ? "bg-signal-500" : "bg-slate-200"}`} />}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[1.2fr_1fr] gap-4">
        <div className="space-y-4">
          <Link to={`/admin/clusters/${t.cluster_id}`} className="card flex items-center gap-3 p-4 hover:ring-navy-500/40">
            <div className="grid h-11 w-11 place-items-center rounded-xl font-extrabold text-white" style={{ background: riskLevel(t.risk_score ?? 0).color }}>{Math.round(t.risk_score ?? 0)}</div>
            <div className="min-w-0 flex-1"><div className="text-[11px] font-semibold text-slate-500">대상 이상징후 그룹</div><div className="truncate font-bold text-on-surf">{t.cluster_title}</div></div>
            <ChevronRight className="text-slate-300" />
          </Link>

          <Section title={`현장 점검 항목 (${done}/${checklist.length})`} icon={<ListChecks size={16} className="text-signal-600" />}>
            <div className="space-y-1.5">
              {checklist.map((c, i) => (
                <label key={i} className={`flex cursor-pointer items-start gap-2.5 rounded-xl p-2.5 text-[13px] ring-1 ${c.done ? "bg-emerald-50/60 ring-emerald-100" : "bg-white ring-outline-v"}`}>
                  <input type="checkbox" checked={c.done} onChange={() => setChecklist(checklist.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                  <span className={c.done ? "text-slate-500 line-through" : "text-slate-700"}>{c.item}</span>
                </label>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-slate-500"><Lock size={12} /> 내부 기록 (시민에게 공개되지 않음)</div>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="현장에서 확인한 실제 원인, 조치 내용, 후속 계획 (AI 분석 개선에 활용)"
              className="mt-1 w-full resize-none rounded-xl bg-surf-1 px-3 py-2 text-[13px] ring-1 ring-outline-v outline-none focus:ring-navy-500" />
            <div className="mt-3 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-navy-700"><MessageSquareText size={12} /> 시민 회신 (신고 조회 화면·알림으로 전달)</span>
              <span className="flex items-center gap-3">
                <button onClick={() => setReply("신고해 주신 문제를 현장에서 확인하고 조치를 마쳤습니다. 같은 문제가 다시 생기면 언제든 신고해 주세요. 감사합니다.")} className="text-[11px] font-semibold text-on-surf-v hover:underline">기본 문구 넣기</button>
                <button onClick={aiDraft} disabled={drafting} className="flex items-center gap-1 rounded-full bg-sc px-3 py-1 text-[12px] font-bold text-on-sc">{drafting ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} AI 회신 초안</button>
              </span>
            </div>
            <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} placeholder="시민이 이해하기 쉬운 말로 조치 결과를 안내하세요. 개인정보·내부 사정은 적지 마세요."
              className="mt-1 w-full resize-none rounded-xl bg-navy-50/50 px-3 py-2 text-[13px] ring-1 ring-navy-100 outline-none focus:ring-navy-500" />
            <button onClick={() => patch({ checklist, result_note: note, citizen_reply: reply }, "점검 내용을 저장했습니다.")} className="btn-ghost mt-2"><Save size={14} /> 저장</button>
          </Section>
        </div>

        <div className="space-y-4">
          <Section title="담당자 지정" icon={<User size={16} className="text-sky-600" />}>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-full rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-outline-v">
              <option value="">담당자 선택</option>
              {sorted.filter((s) => me?.role !== "staff" || s.name === me?.name).map((s) => <option key={s.name} value={s.name}>{s.name}{s.department === t.department ? " (추천 부서)" : ""}</option>)}
            </select>
            <button disabled={!assignee || assignee === t.assignee} onClick={() => patch({ assignee }, "담당자를 지정했습니다.")} className="btn-primary mt-2 w-full disabled:opacity-40">담당자 지정</button>
          </Section>

          <Section title="상태 변경" icon={<ClipboardList size={16} className="text-indigo-600" />}>
            <div className="grid grid-cols-2 gap-2">
              <button disabled={t.status === "in_progress" || !t.assignee} onClick={() => patch({ status: "in_progress", checklist, result_note: note, citizen_reply: reply }, "처리 중으로 변경했습니다. 알림 신청 시민에게 점검 시작을 알렸습니다.")} className="btn-ghost disabled:opacity-40">처리 시작</button>
              <button disabled={t.status === "done" || !t.assignee || !reply.trim()} onClick={() => patch({ status: "done", checklist, result_note: note, citizen_reply: reply }, "완료 처리했습니다. 관련 신고가 '처리 완료'로 바뀌고 시민 회신이 전달됩니다.")} className="btn-primary disabled:opacity-40">점검 완료</button>
            </div>
            {!t.assignee && <p className="mt-2 text-[12px] text-amber-700">담당자를 먼저 지정하세요.</p>}
            {t.assignee && !reply.trim() && t.status !== "done" && <p className="mt-2 text-[12px] text-amber-700">완료하려면 시민 회신을 작성하세요.</p>}
            {me?.role === "staff" && <p className="mt-2 text-[11px] text-slate-400">담당자 계정은 본인에게 배정된 업무만 처리할 수 있습니다.</p>}
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">완료하면 연결된 시민 신고가 모두 '처리 완료'로 바뀌어 시민 앱 조회 화면에 반영됩니다.</p>
          </Section>

          <Section title="업무 이력" icon={<History size={16} className="text-slate-500" />}>
            <Timeline events={t.history} />
          </Section>
        </div>
      </div>
    </div>
  );
}
