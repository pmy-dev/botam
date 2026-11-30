import type { ReactNode } from "react";

export default function Kpi({ label, value, unit, sub, icon, tone = "slate" }: {
  label: string; value: ReactNode; unit?: string; sub?: ReactNode; icon?: ReactNode;
  tone?: "slate" | "red" | "amber" | "navy" | "signal";
}) {
  const tones = {
    slate: "bg-surf-2 text-slate-600", red: "bg-red-50 text-red-600", amber: "bg-amber-50 text-amber-600",
    navy: "bg-navy-50 text-navy-700", signal: "bg-emerald-50 text-signal-600",
  };
  return (
    <div className="card flex items-start justify-between p-4">
      <div>
        <div className="label">{label}</div>
        <div className="mt-1.5 text-[26px] font-extrabold leading-none tracking-tight text-on-surf">
          {value}<span className="ml-0.5 text-sm font-semibold text-slate-400">{unit}</span>
        </div>
        {sub && <div className="mt-1.5 text-xs text-slate-500">{sub}</div>}
      </div>
      {icon && <div className={`grid h-9 w-9 place-items-center rounded-xl ${tones[tone]}`}>{icon}</div>}
    </div>
  );
}
