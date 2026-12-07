import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronRight, Gauge, Info, Target } from "lucide-react";
import { api, type Json } from "../lib/api";
import { PageHeader, Section } from "../components/ui";

/** 성과지표 상태 표시 */
export const KPI_STATUS: Record<string, { name: string; cls: string; bar: string }> = {
  met: { name: "목표 달성", cls: "bg-teal-l text-teal-d", bar: "#0f9d8a" },
  below: { name: "목표 미달", cls: "bg-errc text-on-errc", bar: "#dc2626" },
  baseline: { name: "기준값 수집 중", cls: "bg-tc text-on-tc", bar: "#3b6ea8" },
  pending: { name: "측정 전", cls: "bg-surf-2 text-on-surf-v", bar: "#94a3b8" },
};

const fmt = (k: Json) => (k.value == null ? "—" : k.value);

function Bar({ k }: { k: Json }) {
  if (k.value == null || !k.target) return <div className="h-2 rounded-full bg-surf-2" />;
  const max = Math.max(k.target * 1.25, k.value, 1);
  return (
    <div className="relative h-2 rounded-full bg-surf-2" aria-hidden>
      <div className="h-2 rounded-full" style={{ width: `${Math.min(k.value / max, 1) * 100}%`, background: KPI_STATUS[k.status].bar }} />
      <div className="absolute -top-1 h-4 w-0.5 bg-on-surf" style={{ left: `${(k.target / max) * 100}%` }} title={`목표 ${k.target_text}`} />
    </div>
  );
}

export default function Performance() {
  const [d, setD] = useState<Json>(null);
  useEffect(() => { api.get("/kpi").then(setD); }, []);
  if (!d) return <div className="p-8 text-on-surf-v">불러오는 중…</div>;
  const at = new Date(d.measured_at);
  return (
    <div className="space-y-4 p-6">
      <PageHeader title="성과지표"
        desc="기술적용계획서 5-1의 성과지표 7종을 운영 데이터에서 그대로 계산합니다. 데이터가 없으면 숫자를 만들지 않고 '측정 전'으로 둡니다."
        right={<div className="text-right text-[12px] text-on-surf-v">측정 {at.toLocaleString("ko-KR")}<div className="text-[11px]">시연용 가상 데이터 기준</div></div>} />

      <div className="grid grid-cols-4 gap-3">
        <div className="card flex items-center gap-3 p-4">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-navy-800 text-white"><Target size={20} /></div>
          <div><div className="label">목표 달성</div><div className="text-[26px] font-extrabold leading-none">{d.met}<span className="text-sm text-on-surf-v"> / {d.total}</span></div></div>
        </div>
        {(["below", "baseline", "pending"] as const).map((s) => (
          <div key={s} className="card flex items-center justify-between p-4">
            <span className={`chip ${KPI_STATUS[s].cls}`}>{KPI_STATUS[s].name}</span>
            <b className="text-[22px]">{d.kpis.filter((k: Json) => k.status === s).length}</b>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {d.kpis.map((k: Json, i: number) => (
          <Link key={k.key} to={`/admin/kpi/${k.key}`} className="card group block p-4 transition hover:shadow-md">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-navy-50 text-[12px] font-bold text-navy-800">{i + 1}</span>
                <b className="text-[15px] text-on-surf">{k.name}</b>
              </div>
              <span className={`chip shrink-0 ${KPI_STATUS[k.status].cls}`}>{KPI_STATUS[k.status].name}</span>
            </div>
            <div className="mt-3 flex items-end justify-between">
              <div className="text-[34px] font-extrabold leading-none tracking-tight text-on-surf">{fmt(k)}<span className="ml-1 text-[15px] font-semibold text-on-surf-v">{k.value != null && k.unit}</span></div>
              <div className="text-right text-[12px] text-on-surf-v">목표<div className="text-[13px] font-bold text-on-surf">{k.target_text}</div></div>
            </div>
            <div className="mt-3"><Bar k={k} /></div>
            <div className="mt-2.5 flex items-center justify-between text-[12px] text-on-surf-v">
              <span>{k.n_text}</span>
              <span className="flex items-center gap-0.5 font-semibold text-navy-800 opacity-70 group-hover:opacity-100">산식·근거 <ChevronRight size={13} /></span>
            </div>
          </Link>
        ))}
      </div>

      <div className="flex items-start gap-2 rounded-2xl bg-surf-1 p-4 text-[12.5px] leading-relaxed text-on-surf-v">
        <Info size={15} className="mt-0.5 shrink-0" />
        <div>지금 값은 시연용 가상 데이터(신고 236건·과거 처리 이력 재현)로 계산한 것입니다. 실증에서는 같은 산식을 실제 신고·처리 기록에 적용하고,
          착수 시간은 실증 전 부산시 처리 기록을 기준값으로 받아 단축률을 계산합니다.</div>
      </div>
    </div>
  );
}

export function PerformanceDetail() {
  const { key } = useParams();
  const [d, setD] = useState<Json>(null);
  const [runs, setRuns] = useState<Json[]>([]);
  useEffect(() => { api.get("/kpi").then(setD); if (key === "hit") api.get("/simulation/runs").then(setRuns); }, [key]);
  if (!d) return <div className="p-8 text-on-surf-v">불러오는 중…</div>;
  const k = d.kpis.find((x: Json) => x.key === key);
  if (!k) return <div className="p-8">지표를 찾을 수 없습니다.</div>;
  const total = Math.max(...k.breakdown.map((b: Json) => Number(b.value) || 0), 1);
  return (
    <div className="space-y-4 p-6">
      <PageHeader title={k.name} back={{ to: "/admin/kpi", label: "성과지표" }} desc={`목표 ${k.target_text} · ${k.n_text}`} />
      <div className="grid grid-cols-[360px_1fr] gap-4">
        <div className="card p-5">
          <span className={`chip ${KPI_STATUS[k.status].cls}`}>{KPI_STATUS[k.status].name}</span>
          <div className="mt-3 text-[52px] font-extrabold leading-none tracking-tight">{fmt(k)}<span className="ml-1 text-[20px] text-on-surf-v">{k.value != null && k.unit}</span></div>
          <div className="mt-2 text-[13px] text-on-surf-v">목표 <b className="text-on-surf">{k.target_text}</b></div>
          <div className="mt-4"><Bar k={k} /></div>
          <Link to={k.link} className="btn-primary mt-5 w-full">근거 화면 · {k.link_label} <ChevronRight size={15} /></Link>
        </div>
        <div className="space-y-4">
          <Section title="산식" icon={<Gauge size={16} className="text-navy-800" />}>
            <p className="text-[14px] leading-relaxed text-on-surf">{k.formula}</p>
            {k.note && <p className="mt-2 rounded-xl bg-surf-1 px-3 py-2 text-[12.5px] text-on-surf-v">{k.note}</p>}
          </Section>
          <Section title="구성">
            {k.breakdown.length === 0 ? <div className="text-sm text-on-surf-v">아직 측정할 데이터가 없습니다.</div> : (
              <div className="space-y-2">
                {k.breakdown.map((b: Json) => (
                  <div key={b.label} className="flex items-center gap-3 text-[13px]">
                    <span className="w-32 shrink-0 text-on-surf-v">{b.label}</span>
                    <div className="h-3 flex-1 rounded-full bg-surf-2"><div className="h-3 rounded-full bg-navy-500" style={{ width: `${((Number(b.value) || 0) / total) * 100}%` }} /></div>
                    <b className="w-16 text-right">{b.value ?? "—"}{k.unit === "시간" ? "시간" : "건"}</b>
                  </div>
                ))}
              </div>
            )}
          </Section>
          {key === "hit" && (
            <Section title="시뮬레이션 기록별 결과" to="/admin/simulation/runs" toLabel="기록 전체">
              <RunTable runs={runs} />
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}

export function RunTable({ runs }: { runs: Json[] }) {
  if (!runs.length) return <div className="text-sm text-on-surf-v">저장된 시뮬레이션 기록이 없습니다.</div>;
  return (
    <div className="divide-y divide-surf-3 overflow-hidden rounded-xl border border-outline-v">
      <div className="grid grid-cols-[110px_1fr_90px_90px_100px_24px] gap-2 bg-surf-1 px-3 py-2 text-[11.5px] font-bold text-on-surf-v">
        <span>실행 시각</span><span>시나리오</span><span className="text-right">상·중 / 구역</span><span className="text-right">사후 신고</span><span className="text-right">적중률</span><span />
      </div>
      {runs.map((r) => {
        const at = new Date(r.created_at);
        return (
          <Link key={r.id} to={`/admin/simulation/runs/${r.id}`} className="grid grid-cols-[110px_1fr_90px_90px_100px_24px] items-center gap-2 px-3 py-2.5 text-[13px] hover:bg-surf-1">
            <span className="text-on-surf-v">{at.getMonth() + 1}/{String(at.getDate()).padStart(2, "0")} {String(at.getHours()).padStart(2, "0")}:{String(at.getMinutes()).padStart(2, "0")}</span>
            <span className="min-w-0 truncate font-semibold text-on-surf">{r.title}</span>
            <span className="text-right">{r.high_mid} / {r.zone_count}</span>
            <span className="text-right">{r.after_reports}건</span>
            <span className="text-right font-bold">{r.observing ? <span className="chip bg-tc text-on-tc">관찰 중</span> : r.hit_rate == null ? <span className="chip bg-surf-2 text-on-surf-v">판정 불가</span> : `${r.hit_rate}%`}</span>
            <ChevronRight size={14} className="text-on-surf-v" />
          </Link>
        );
      })}
    </div>
  );
}
