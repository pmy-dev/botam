import { Link } from "react-router-dom";
import { Building2, ChevronRight, FileText } from "lucide-react";
import type { Json } from "../lib/api";
import { CATEGORY, CLUSTER_STATUS, fmtDate, riskLevel } from "../lib/format";

export default function ClusterCard({ c, compact = false }: { c: Json; compact?: boolean }) {
  const risk = riskLevel(c.risk_score);
  const st = CLUSTER_STATUS[c.status];
  return (
    <Link to={`/admin/clusters/${c.id}`} className="group block rounded-xl border border-outline-v bg-white p-3.5 transition hover:border-navy-500/40 hover:shadow-sm">
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: risk.color }}>
          <div className="text-center leading-none">
            <div className="text-[15px] font-extrabold">{Math.round(c.risk_score)}</div>
            <div className="mt-0.5 text-[9px] font-semibold opacity-90">{risk.name}</div>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={`chip ${st.cls}`}>{st.name}</span>
            <span className="text-[11px] text-slate-400">{fmtDate(c.first_seen_at, false)} ~ {fmtDate(c.last_seen_at, false)}</span>
          </div>
          <div className="mt-1 truncate text-[14px] font-bold text-on-surf">{c.title}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {c.categories.map((k: Json) => (
              <span key={k.code} className="chip bg-surf-2 text-slate-600">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY[k.code]?.color }} />
                {k.name} {k.count}
              </span>
            ))}
          </div>
          {!compact && (
            <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><FileText size={12} /> 신고 {c.report_count}건</span>
              <span className="flex items-center gap-1 truncate"><Building2 size={12} /> {c.suggested_agency}</span>
            </div>
          )}
        </div>
        <ChevronRight size={16} className="mt-1 shrink-0 text-slate-300 group-hover:text-navy-500" />
      </div>
    </Link>
  );
}
