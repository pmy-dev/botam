import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ChevronRight } from "lucide-react";

export function PageHeader({ title, desc, back, right }: { title: string; desc?: string; back?: { to: string; label: string }; right?: ReactNode }) {
  return (
    <div className="space-y-2">
      {back && <Link to={back.to} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-navy-700"><ArrowLeft size={15} /> {back.label}</Link>}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-on-surf">{title}</h1>
          {desc && <p className="mt-0.5 text-sm text-slate-500">{desc}</p>}
        </div>
        {right}
      </div>
    </div>
  );
}

export function Section({ title, icon, to, toLabel = "자세히", children, className = "" }: {
  title: ReactNode; icon?: ReactNode; to?: string; toLabel?: string; children: ReactNode; className?: string;
}) {
  return (
    <div className={`card p-4 ${className}`}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf">{icon}{title}</h2>
        {to && <Link to={to} className="flex items-center gap-0.5 text-xs font-semibold text-navy-500 hover:text-navy-800">{toLabel} <ChevronRight size={14} /></Link>}
      </div>
      {children}
    </div>
  );
}

export function Stat({ label, value, unit, tone = "text-on-surf", to }: { label: string; value: ReactNode; unit?: string; tone?: string; to?: string }) {
  const body = (
    <div className="rounded-xl bg-surf-1 px-3 py-2.5 transition hover:bg-surf-2">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className={`mt-0.5 text-[22px] font-extrabold leading-tight ${tone}`}>{value}<span className="ml-0.5 text-xs font-semibold text-slate-400">{unit}</span></div>
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

export const TASK_STATUS: Record<string, { name: string; cls: string }> = {
  requested: { name: "요청", cls: "bg-surf-2 text-slate-600" },
  assigned: { name: "담당자 배정", cls: "bg-sky-50 text-sky-700" },
  in_progress: { name: "처리 중", cls: "bg-indigo-50 text-indigo-700" },
  done: { name: "완료", cls: "bg-emerald-50 text-emerald-700" },
};

export const EVENT_STYLE: Record<string, { color: string; icon: string }> = {
  cluster_created: { color: "#0f3d5c", icon: "✦" }, report_linked: { color: "#4f46e5", icon: "＋" },
  report_unlinked: { color: "#64748b", icon: "－" }, risk_changed: { color: "#dc2626", icon: "▲" },
  cluster_dissolved: { color: "#94a3b8", icon: "×" }, ai_summarized: { color: "#109a84", icon: "AI" },
  status_changed: { color: "#ca8a04", icon: "●" }, task_created: { color: "#ea580c", icon: "📋" },
  task_assigned: { color: "#0891b2", icon: "👤" }, task_status: { color: "#16a34a", icon: "✓" },
  report_status: { color: "#7c3aed", icon: "●" },
  cluster_merged: { color: "#0f766e", icon: "⊕" }, cluster_split: { color: "#b45309", icon: "⊘" },
  automation_proposed: { color: "#006a6a", icon: "🤖" }, automation_approved: { color: "#16a34a", icon: "✔" },
  automation_rejected: { color: "#64748b", icon: "✕" },
};

const STATUS_KO: Record<string, string> = { candidate: "검토 필요", confirmed: "연관 인정", resolved: "조치 완료", false_positive: "오탐 처리" };

export function eventText(e: { event: string; detail: Record<string, unknown>; report_title?: string | null }) {
  const d = e.detail ?? {};
  switch (e.event) {
    case "cluster_created": return `신고 ${(d.members as number[])?.length ?? 0}건을 연결해 그룹 생성 (위험도 ${d.risk})`;
    case "report_linked": return `'${e.report_title ?? "신고"}' 합류${d.confidence ? ` · AI 연관 ${Math.round((d.confidence as number) * 100)}%` : ""}`;
    case "report_unlinked": return `'${e.report_title ?? "신고"}' 연결 해제${d.note ? ` · ${d.note}` : ""}`;
    case "risk_changed": return `위험도 ${d.before} → ${d.after}`;
    case "cluster_dissolved": return "연결이 약해져 그룹 해체";
    case "ai_summarized": return `AI 요약·원인 추정·권고 갱신`;
    case "status_changed": return `상태 ${STATUS_KO[d.before as string] ?? d.before} → ${STATUS_KO[d.after as string] ?? d.after}${d.note ? ` · ${d.note}` : ""}`;
    case "task_created": return `현장 점검 요청 · ${d.department ?? ""}${d.via ? ` (${d.via})` : ""}`;
    case "automation_proposed": return `[${d.rule_name}] 업무 초안 생성 · ${d.reason ?? ""}`;
    case "automation_approved": return `[${d.rule_name}] 초안 승인 → 업무 #${d.task_id}`;
    case "automation_rejected": return `[${d.rule_name}] 초안 반려${d.note ? ` · ${d.note}` : ""}`;
    case "task_assigned": return `담당자 지정 · ${d.assignee}`;
    case "task_status": return `업무 ${d.before} → ${d.after}${d.note ? ` · ${d.note}` : ""}`;
    case "report_status": return `신고 상태 ${d.before} → ${d.after}`;
    case "cluster_merged": return d.titles ? `'${(d.titles as string[]).join("' + '")}' 병합 → 신고 ${d.members}건${d.note ? ` · ${d.note}` : ""}` : `다른 그룹에 병합됨`;
    case "cluster_split": return d.new_cluster_id ? `신고 ${(d.moved as number[]).length}건을 새 그룹 #${d.new_cluster_id}로 분리${d.note ? ` · ${d.note}` : ""}` : `그룹 #${d.from_cluster_id}에서 신고 ${(d.moved as number[]).length}건이 분리되어 생성`;
    default: return e.event;
  }
}

export function Timeline({ events, showCluster = false }: { events: any[]; showCluster?: boolean }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!events.length) return <div className="text-sm text-slate-400">이력이 없습니다.</div>;
  return (
    <ol className="space-y-0">
      {events.map((e, i) => {
        let st = EVENT_STYLE[e.event] ?? { color: "#64748b", icon: "●" };
        if (e.event === "risk_changed" && e.detail?.after < e.detail?.before) st = { color: "#64748b", icon: "▼" };
        const when = new Date(e.created_at);
        return (
          <li key={e.id ?? i} className="relative flex gap-3 pb-3 last:pb-0">
            {i < events.length - 1 && <span className="absolute left-[11px] top-6 h-[calc(100%-16px)] w-px bg-slate-200" />}
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: st.color }}>{st.icon}</span>
            <div className="min-w-0 flex-1 text-[13px]">
              <div className="flex flex-wrap items-center gap-x-2">
                <b className="text-slate-800">{e.label}</b>
                <span className={`chip ${e.actor === "AI" ? "bg-navy-50 text-navy-700" : "bg-amber-50 text-amber-700"}`}>{e.actor}</span>
                <span className="text-[11px] text-slate-400">{when.getMonth() + 1}/{String(when.getDate()).padStart(2, "0")} {String(when.getHours()).padStart(2, "0")}:{String(when.getMinutes()).padStart(2, "0")}</span>
              </div>
              <div className="mt-0.5 text-slate-600">
                {showCluster && e.cluster_id && <Link to={`/admin/clusters/${e.cluster_id}`} className="mr-1 font-semibold text-navy-700 hover:underline">[{e.cluster_title}]</Link>}
                {eventText(e)}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const NUM = /(\d[\d,.]*(?:\s?(?:mm|m|km|건|시간|일|%|곳|개|회|점|분|명))?)/g;
/** AI 개조식 문장: 줄마다 항목으로, 수치는 굵게 */
export function Bullets({ text, max, className = "" }: { text?: string | null; max?: number; className?: string }) {
  const items = (text ?? "").split(/\n+/).map((s) => s.replace(/^\s*(?:[-•·*]|\d+[.)])\s*/, "").trim()).filter(Boolean);
  const shown = max ? items.slice(0, max) : items;
  const emph = (s: string) => s.split(NUM).map((part, i) => (i % 2 ? <b key={i} className="font-extrabold">{part}</b> : part));
  return (
    <ul className={`space-y-1 ${className}`}>
      {shown.map((t, i) => (
        <li key={i} className="flex gap-2"><span aria-hidden className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-40" /><span className="min-w-0">{emph(t)}</span></li>
      ))}
      {max && items.length > max && <li className="pl-3.5 text-[12px] opacity-60">외 {items.length - max}개 항목</li>}
    </ul>
  );
}
