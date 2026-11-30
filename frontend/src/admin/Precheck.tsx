import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Circle, CircleMarker, Tooltip } from "react-leaflet";
import { Bar, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { CloudRain, Droplets, MapPinned, Satellite } from "lucide-react";
import { api, type Json } from "../lib/api";
import { EDC_CENTER } from "../lib/format";
import BaseMap from "../components/BaseMap";

const SCENARIOS = [
  { key: "forecast", label: "기상청 예보 기준", mm: undefined },
  { key: "10", label: "시간당 10mm", mm: 10 },
  { key: "30", label: "시간당 30mm (호우주의보급)", mm: 30 },
  { key: "50", label: "시간당 50mm (호우경보급)", mm: 50 },
];
const PRI: Record<string, string> = { 상: "#dc2626", 중: "#ea580c", 하: "#ca8a04" };
const LEVEL: Record<string, string> = { none: "강수 없음 — 점검 대상 없음", light: "약한 비 — 상습 구역만", moderate: "보통 비 — 중간 이상 구역", heavy: "강한 비 — 배수 이력 전 구역" };

export default function Precheck() {
  const [sc, setSc] = useState("30");
  const [d, setD] = useState<Json>(null);
  const [drains, setDrains] = useState<Json[]>([]);
  useEffect(() => { api.get("/facilities?kind=storm_drain").then(setDrains); }, []);
  useEffect(() => {
    const s = SCENARIOS.find((x) => x.key === sc)!;
    api.get(`/precheck${s.mm !== undefined ? `?rain_mm=${s.mm}` : ""}`).then(setD);
  }, [sc]);

  const wx = d?.weather;
  return (
    <div className="space-y-4 p-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-on-surf">강수 선제 점검 시뮬레이션</h1>
        <p className="mt-0.5 text-sm text-slate-500">기상청 예보 또는 강수 시나리오에 따라, 과거 배수·침수 잠재 이슈와 주변 빗물받이를 묶어 우선 점검 구역을 제시합니다.</p>
      </div>

      <div className="flex items-center gap-2">
        {SCENARIOS.map((s) => (
          <button key={s.key} onClick={() => setSc(s.key)}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold ${sc === s.key ? "bg-navy-800 text-white" : "bg-white text-slate-600 ring-1 ring-outline-v"}`}>
            {s.key === "forecast" ? <Satellite size={14} /> : <CloudRain size={14} />}{s.label}
          </button>
        ))}
      </div>

      {d && (
        <div className="grid grid-cols-[1fr_400px] gap-4">
          <div className="card relative overflow-hidden">
            <div className="absolute left-3 top-3 z-[500] rounded-xl bg-white/95 px-3.5 py-2.5 shadow ring-1 ring-outline-v">
              <div className="text-xs text-slate-500">{d.source === "forecast" ? "기상청 24시간 예보 강수량" : "시나리오 강수 강도"}</div>
              <div className="text-lg font-extrabold text-on-surf">{d.rain_mm}mm · 점검 구역 {d.spots.length}곳</div>
              <div className="text-xs font-semibold text-navy-700">{LEVEL[d.level]}</div>
            </div>
            <BaseMap center={EDC_CENTER} zoom={15} className="h-[560px] w-full">
              {drains.map((f) => (
                <CircleMarker key={f.id} center={[f.lat, f.lng]} radius={2.5} pathOptions={{ color: "#0ea5e9", weight: 0, fillOpacity: 0.55 }} />
              ))}
              {d.spots.map((s: Json) => (
                <Circle key={s.cluster_id} center={[s.lat, s.lng]} radius={s.radius_m + 40}
                  pathOptions={{ color: PRI[s.priority], weight: 2, fillColor: PRI[s.priority], fillOpacity: 0.2 }}>
                  <Tooltip direction="top"><b>[{s.priority}] {s.title}</b><br />{s.reasons.join(" · ")}</Tooltip>
                </Circle>
              ))}
            </BaseMap>
            <div className="flex items-center gap-4 border-t border-surf-3 px-4 py-2.5 text-[11px] text-slate-500">
              {Object.entries(PRI).map(([k, v]) => <span key={k} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: v }} />우선순위 {k}</span>)}
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-sky-500" />빗물받이 (가상 시설물 레이어)</span>
            </div>
          </div>

          <div className="space-y-4">
            <div className="card p-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf"><Droplets size={16} className="text-sky-600" /> 기상청 예보 (실시간 연동)</h2>
                {wx && <span className="text-[11px] text-slate-400">격자 {wx.grid.nx},{wx.grid.ny}</span>}
              </div>
              {wx ? (
                <>
                  <div className="mt-2 flex gap-4 text-sm">
                    <div><span className="text-slate-400">현재</span> <b>{wx.now.temp}℃</b></div>
                    <div><span className="text-slate-400">24시간 강수</span> <b>{wx.rain_24h_mm}mm</b></div>
                    <div><span className="text-slate-400">최대 강수확률</span> <b>{wx.max_pop}%</b></div>
                  </div>
                  <div className="mt-2 h-32">
                    <ResponsiveContainer>
                      <ComposedChart data={wx.next24} margin={{ left: -28, right: 0, top: 4 }}>
                        <CartesianGrid vertical={false} stroke="#eef2f6" />
                        <XAxis dataKey="time" tick={{ fontSize: 9, fill: "#94a3b8" }} interval={5} tickFormatter={(t: string) => t.split(" ")[1]} tickLine={false} axisLine={false} />
                        <YAxis yAxisId="p" domain={[0, 100]} tick={{ fontSize: 9, fill: "#94a3b8" }} tickLine={false} axisLine={false} />
                        <YAxis yAxisId="r" orientation="right" hide />
                        <RTooltip />
                        <Bar yAxisId="r" dataKey="rain_mm" name="강수량(mm)" fill="#0ea5e9" radius={[3, 3, 0, 0]} />
                        <Line yAxisId="p" dataKey="pop" name="강수확률(%)" stroke="#1f6a96" strokeWidth={2} dot={false} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="text-[10px] text-slate-400">{wx.source} · {wx.observed_at} 관측</div>
                </>
              ) : <div className="mt-2 text-sm text-slate-400">기상 정보 없음</div>}
            </div>

            <div className="card p-4">
              <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf"><MapPinned size={16} /> 우선 점검 구역</h2>
              <div className="mt-2 space-y-2 overflow-auto pr-1" style={{ maxHeight: 330 }}>
                {d.spots.length === 0 && <div className="text-sm text-slate-400">이 강수 조건에서는 사전 점검이 필요한 구역이 없습니다.</div>}
                {d.spots.map((s: Json) => (
                  <Link key={s.cluster_id} to={`/admin/clusters/${s.cluster_id}`} className="block rounded-xl border border-outline-v p-3 hover:border-navy-500/40">
                    <div className="flex items-center gap-2">
                      <span className="grid h-6 w-6 place-items-center rounded-md text-xs font-extrabold text-white" style={{ background: PRI[s.priority] }}>{s.priority}</span>
                      <span className="truncate text-[13px] font-bold text-on-surf">{s.title}</span>
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-[12px] text-slate-600">
                      {s.reasons.map((r: string) => <li key={r}>· {r}</li>)}
                    </ul>
                    {s.check_facilities.length > 0 && (
                      <div className="mt-1.5 text-[11px] text-sky-700">점검 대상: {s.check_facilities.map((f: Json) => f.name).join(", ")}</div>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
