import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Circle, CircleMarker, Marker, Tooltip } from "react-leaflet";
import L from "leaflet";
import type { Map as LMap } from "leaflet";
import { Bot, Building2, History, Save, ChevronRight, CloudRain, Construction, Crosshair, Download, Info, Layers, ListChecks, MapPinned, Satellite, Sparkles, Users, X } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, EDC_CENTER, STATUS } from "../lib/format";
import BaseMap from "../components/BaseMap";
import { PageHeader } from "../components/ui";

const RAIN = [
  { key: "forecast", label: "기상청 예보", mm: undefined },
  { key: "10", label: "시간당 10mm", mm: 10 },
  { key: "30", label: "30mm 호우주의보급", mm: 30 },
  { key: "50", label: "50mm 호우경보급", mm: 50 },
  { key: "80", label: "80mm 극한호우", mm: 80 },
];
const MODES = [
  { key: "peak", label: "출퇴근·등교 시간 공사 차량 집중" },
  { key: "partial", label: "도로 부분 통제 (1개 차로)" },
  { key: "detour", label: "전면 통제·우회 운영" },
];
type Panel = "zones" | "high" | "notask" | "facilities" | "reports" | "hours" | "action";
const PRI: Record<string, string> = { 상: "#dc2626", 중: "#ea580c", 하: "#ca8a04" };
const FAC: Record<string, string> = { storm_drain: "#0ea5e9", manhole: "#64748b", streetlight: "#f59e0b", cctv: "#8b5cf6" };
const centerIcon = L.divIcon({
  className: "num-icon",
  html: `<div style="background:#002e2e;color:#fff;width:34px;height:34px;border-radius:12px;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:grid;place-items:center;font-size:16px">🚧</div>`,
  iconSize: [34, 34], iconAnchor: [17, 17],
});

/** 디지털트윈 시나리오 시뮬레이션 (5-2 필요기술: 재난·교통 시뮬레이션 + AI 자율 운용) */
export default function Simulation() {
  const [sp] = useSearchParams();
  const [scenario, setScenario] = useState<"rain" | "traffic">(sp.get("scenario") === "traffic" ? "traffic" : "rain");
  const [rain, setRain] = useState("50");
  const [mode, setMode] = useState("peak");
  const [site, setSite] = useState<number | null>(null);
  const [d, setD] = useState<Json>(null);
  const [drains, setDrains] = useState<Json[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Json>(null);
  const [map, setMap] = useState<LMap | null>(null);
  const [panel, setPanel] = useState<{ kind: Panel; i?: number } | null>(null);
  const [staff, setStaff] = useState<Json[]>([]);
  useEffect(() => { api.get("/staff").then(setStaff); }, []);
  const focus = (lat: number, lng: number) => { setPanel(null); map?.flyTo([lat, lng], 17, { duration: 0.8 }); window.scrollTo({ top: 0, behavior: "smooth" }); };

  useEffect(() => { api.get("/facilities?kind=storm_drain").then(setDrains); }, []);
  const query = () => {
    if (scenario === "rain") { const r = RAIN.find((x) => x.key === rain)!; return `scenario=rain${r.mm !== undefined ? `&rain_mm=${r.mm}` : ""}`; }
    return `scenario=traffic&mode=${mode}${site ? `&site=${site}` : ""}`;
  };
  useEffect(() => {
    setMsg(null);
    api.get(`/simulation?${query()}`).then((r) => { setD(r); if (r.params?.site_id && !site) setSite(r.params.site_id); });
  }, [scenario, rain, mode, site]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!map || !d) return;
    if (d.center) map.flyTo([d.center.lat, d.center.lng], d.params.radius_m > 900 ? 14 : 15, { duration: 0.8 });
    else map.flyTo(EDC_CENTER, 14, { duration: 0.8 });
  }, [map, d?.scenario, d?.center?.lat, d?.params?.radius_m]); // eslint-disable-line react-hooks/exhaustive-deps

  async function propose() {
    setBusy(true);
    try {
      const body = scenario === "rain" ? { scenario, rain_mm: RAIN.find((x) => x.key === rain)!.mm ?? null } : { scenario, mode, site };
      const r = await api.post("/simulation/propose", body);
      setMsg(r);
      setD(await api.get(`/simulation?${query()}`));
    } finally { setBusy(false); }
  }

  async function saveRun() {
    setBusy(true);
    try {
      const body = scenario === "rain" ? { scenario, rain_mm: RAIN.find((x) => x.key === rain)!.mm ?? null } : { scenario, mode, site };
      const r = await api.post("/simulation/runs", body);
      setMsg({ saved: r.id });
    } finally { setBusy(false); }
  }

  const s = d?.summary;
  return (
    <div className="space-y-4 p-6">
      <PageHeader title="디지털트윈 시뮬레이션"
        desc="도시 공간 레이어(이상징후·시민 신고·시설물)에 재난·교통 시나리오를 적용해 영향 구역과 사전 조치를 계산하고, 결과를 AI 자율 운용 업무 초안으로 넘깁니다." />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-full bg-surf-2 p-1">
          {([["rain", "재난 · 집중호우", CloudRain], ["traffic", "교통 · 공사 차량·도로 통제", Construction]] as const).map(([k, l, I]) => (
            <button key={k} onClick={() => setScenario(k)} className={`flex h-9 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-bold ${scenario === k ? "bg-navy-800 text-white" : "text-on-surf-v"}`}><I size={15} /> {l}</button>
          ))}
        </div>
        <span className="mx-1 h-6 w-px bg-outline-v" />
        {scenario === "rain" ? RAIN.map((r) => (
          <button key={r.key} onClick={() => setRain(r.key)} className={`flex h-9 items-center gap-1 rounded-lg px-3 text-[13px] font-semibold ${rain === r.key ? "bg-sc text-on-sc" : "border border-outline-v text-on-surf-v"}`}>
            {r.key === "forecast" && <Satellite size={13} />}{r.label}
          </button>
        )) : (
          <>
            <select value={site ?? ""} onChange={(e) => setSite(Number(e.target.value))} className="h-9 rounded-lg border border-outline-v bg-white px-2 text-[13px] font-semibold">
              {(d?.sites ?? []).map((x: Json) => <option key={x.id} value={x.id}>🚧 {x.title}</option>)}
            </select>
            {MODES.map((m) => (
              <button key={m.key} onClick={() => setMode(m.key)} className={`h-9 rounded-lg px-3 text-[13px] font-semibold ${mode === m.key ? "bg-sc text-on-sc" : "border border-outline-v text-on-surf-v"}`}>{m.label}</button>
            ))}
          </>
        )}
      </div>

      {d && (
        <div className="grid grid-cols-[1fr_400px] gap-4">
          <div className="card relative overflow-hidden">
            <div className="glass absolute left-3 top-3 z-[500] max-w-[420px] px-4 py-3">
              <div className="flex items-center gap-1 text-[11.5px] font-bold text-navy-800"><Sparkles size={12} /> 시나리오</div>
              <div className="text-[17px] font-extrabold text-on-surf">{d.title}</div>
              <div className="mt-0.5 text-[12.5px] text-on-surf-v">영향 구역 {s.zones}곳 · 우선순위 상 {s.high} · 관련 시설물 {s.facilities}개</div>
            </div>
            <BaseMap center={EDC_CENTER} zoom={14} className="h-[640px] w-full" onReady={setMap}>
              {scenario === "rain" && drains.map((f) => <CircleMarker key={f.id} center={[f.lat, f.lng]} radius={2.5} pathOptions={{ color: FAC.storm_drain, weight: 0, fillOpacity: 0.5 }} />)}
              {d.center && <Circle center={[d.center.lat, d.center.lng]} radius={d.center.radius_m} pathOptions={{ color: "#002e2e", weight: 2, dashArray: "8 6", fillColor: "#1b7f7e", fillOpacity: 0.06 }} />}
              {d.center && <Marker position={[d.center.lat, d.center.lng]} icon={centerIcon}><Tooltip>기준 지점 · {d.center.title}</Tooltip></Marker>}
              {d.zones.map((z: Json) => (
                <Circle key={z.cluster_id} center={[z.lat, z.lng]} radius={z.radius_m + 40} pathOptions={{ color: PRI[z.priority], weight: 2.5, fillColor: PRI[z.priority], fillOpacity: 0.22 }}>
                  <Tooltip direction="top"><b>[{z.priority}] {z.title}</b><br />{z.reasons.join(" · ")}</Tooltip>
                </Circle>
              ))}
              {d.facilities.map((f: Json, i: number) => (
                <CircleMarker key={i} center={[f.lat, f.lng]} radius={4.5} pathOptions={{ color: "#fff", weight: 1.5, fillColor: FAC[f.kind], fillOpacity: 1 }}><Tooltip>{f.name} (가상)</Tooltip></CircleMarker>
              ))}
            </BaseMap>
            <div className="flex flex-wrap items-center gap-4 border-t border-surf-3 px-4 py-2.5 text-[11.5px] text-on-surf-v">
              <span className="flex items-center gap-1 font-bold"><Layers size={13} /> 레이어</span>
              {Object.entries(PRI).map(([k, v]) => <span key={k} className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full" style={{ background: v }} />영향 구역 {k}</span>)}
              {scenario === "rain"
                ? <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-sky-500" />빗물받이·맨홀</span>
                : <><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-violet-500" />CCTV</span><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-500" />가로등</span><span>점선 = 영향 반경 {d.params.radius_m}m</span></>}
              <span className="ml-auto">시설물은 시연용 가상 레이어</span>
            </div>
          </div>

          <div className="space-y-4">
            <div className="card p-4">
              <div className="grid grid-cols-3 gap-2">
                {([["zones", "영향 구역", s.zones, "곳", ""], ["high", "우선순위 상", s.high, "곳", "text-red-600"], ["notask", "업무 없는 상·중", s.without_task, "곳", "text-[#b76e00]"],
                  ["facilities", "관련 시설물", s.facilities, "개", ""], ["reports", "관련 신고", s.reports + (s.loose_reports ?? 0), "건", ""], ["hours", "예상 점검", s.est_hours, "시간", ""]] as [Panel, string, number, string, string][]).map(([k, l, v, u, c]) => (
                  <button key={k} onClick={() => setPanel({ kind: k })} title="눌러서 상세 보기"
                    className="group rounded-xl bg-surf-2 px-3 py-2 text-left transition hover:bg-sc">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-on-surf-v">{l}<ChevronRight size={12} className="opacity-40 group-hover:opacity-100" /></div>
                    <div className={`text-[20px] font-extrabold ${c}`}>{v}<span className="ml-0.5 text-[11px] text-on-surf-v">{u}</span></div>
                  </button>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                <button disabled={busy || s.without_task === 0} onClick={propose} className="btn-primary disabled:opacity-40"><Bot size={15} /> 업무 초안 만들기 ({s.without_task}곳)</button>
                <a href={`/api/simulation/geojson?${query()}`} className="btn-ghost" title="디지털트윈·도시통합플랫폼 연계용 GeoJSON"><Download size={15} /> GeoJSON</a>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button disabled={busy} onClick={saveRun} className="btn-tonal py-1.5 text-[13px] disabled:opacity-40" title="7일 뒤 실제 신고와 대조해 선제 점검 적중률을 계산합니다"><Save size={14} /> 결과 기록</button>
                <Link to="/admin/simulation/runs" className="btn-ghost py-1.5 text-[13px]"><History size={14} /> 기록·적중률</Link>
              </div>
              {msg?.created !== undefined && (
                <div role="status" className="mt-2 rounded-xl bg-teal-l px-3 py-2 text-[12.5px] text-teal-d">
                  AI가 업무 초안 {msg.created}건을 만들었습니다. <Link to="/admin/automation" className="font-bold underline">AI 자율 운용에서 승인</Link>
                  {msg.run_id && <> · 결과도 <Link to={`/admin/simulation/runs/${msg.run_id}`} className="font-bold underline">기록</Link>했습니다.</>}
                </div>
              )}
              {msg?.saved && (
                <div role="status" className="mt-2 rounded-xl bg-teal-l px-3 py-2 text-[12.5px] text-teal-d">
                  결과를 기록했습니다. 7일 뒤 실제 신고와 대조해 적중률을 계산합니다. <Link to={`/admin/simulation/runs/${msg.saved}`} className="font-bold underline">기록 보기</Link>
                </div>
              )}
            </div>

            <div className="card p-4">
              <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf"><ListChecks size={16} className="text-navy-800" /> AI 권고 사전 조치</h2>
              <div className="mt-3 space-y-2">
                {(d.action_details ?? []).length === 0 && <div className="text-[13px] text-on-surf-v">이 조건에서는 사전 조치가 필요하지 않습니다.</div>}
                {(d.action_details ?? []).map((a: Json, i: number) => (
                  <button key={a.key} onClick={() => setPanel({ kind: "action", i })} title="눌러서 담당 부서·처리 방법 보기"
                    className="group flex w-full items-center gap-3 rounded-xl bg-surf-1 p-3 text-left transition hover:bg-surf-2">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy-800 text-[14px] font-extrabold text-white">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-bold leading-snug text-on-surf">{a.title}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold">
                        <span className="flex items-center gap-1 rounded-full bg-navy-800 px-2 py-0.5 text-white"><Building2 size={11} /> {a.department}</span>
                        <span className="rounded-full bg-sun-l px-2 py-0.5 text-[#7a4b00]">{a.when}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-navy-800/10 px-2.5 py-1 text-[11.5px] font-bold text-navy-800 group-hover:bg-navy-800 group-hover:text-white">상세 <ChevronRight size={13} /></span>
                  </button>
                ))}
              </div>
            </div>

            <div className="card p-4">
              <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf"><MapPinned size={16} /> 영향 구역</h2>
              <div className="mt-2 space-y-2 overflow-auto pr-1" style={{ maxHeight: 260 }}>
                {d.zones.length === 0 && <div className="text-sm text-on-surf-v">영향 구역이 없습니다.</div>}
                {d.zones.map((z: Json) => (
                  <Link key={z.cluster_id} to={`/admin/clusters/${z.cluster_id}`} className="block rounded-xl bg-surf-1 p-3 hover:bg-surf-2">
                    <div className="flex items-center gap-2">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-extrabold text-white" style={{ background: PRI[z.priority] }}>{z.priority}</span>
                      <span className="truncate text-[13px] font-bold text-on-surf">{z.title}</span>
                      <span className={`chip ml-auto shrink-0 ${z.has_open_task ? "bg-sky-50 text-sky-700" : "bg-sun-l text-[#8a5100]"}`}>{z.has_open_task ? "업무 진행 중" : "업무 없음"}</span>
                    </div>
                    <div className="mt-1 text-[12px] text-on-surf-v">{z.reasons.join(" · ")}</div>
                  </Link>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-surf-2 p-3.5 text-[11.5px] leading-relaxed text-on-surf-v">
              <div className="mb-1 flex items-center gap-1 font-bold"><Info size={12} /> 산정 기준과 가정</div>
              {d.assumptions.map((a: string) => <div key={a}>· {a}</div>)}
              {d.weather && <div>· 기상청 단기예보 실시간 연동: 24시간 강수 {d.weather.rain_24h_mm}mm, 최대 강수확률 {d.weather.max_pop}%</div>}
            </div>
          </div>
        </div>
      )}
      {panel && d && <DetailPanel d={d} panel={panel} staff={staff} onClose={() => setPanel(null)} onFocus={focus} />}
    </div>
  );
}

const PANEL_TITLE: Record<string, string> = {
  zones: "영향 구역", high: "우선순위 상 구역", notask: "점검 업무가 없는 상·중 구역", facilities: "관련 시설물", reports: "관련 신고", hours: "예상 점검 시간 산정",
};

/** 숫자 칸·사전 조치를 눌렀을 때 뜨는 상세 창 */
function DetailPanel({ d, panel, staff, onClose, onFocus }: { d: Json; panel: { kind: Panel; i?: number }; staff: Json[]; onClose: () => void; onFocus: (lat: number, lng: number) => void }) {
  const zones: Json[] = panel.kind === "high" ? d.zones.filter((z: Json) => z.priority === "상")
    : panel.kind === "notask" ? d.zones.filter((z: Json) => !z.has_open_task && z.priority !== "하") : d.zones;
  const a = panel.kind === "action" ? d.action_details[panel.i ?? 0] : null;
  const toDept = (x: string) => `/admin/tasks?dept=${encodeURIComponent(x)}`;
  return (
    <div className="fixed inset-0 z-[2000] flex justify-end bg-black/25" onClick={onClose}>
      <div className="h-full w-[560px] overflow-auto bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-bold text-navy-800">{d.title}</div>
            <h2 className="mt-0.5 text-[20px] font-extrabold text-on-surf">{a ? "사전 조치 상세" : PANEL_TITLE[panel.kind]}</h2>
          </div>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full hover:bg-surf-2" title="닫기"><X size={18} /></button>
        </div>

        {a && (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl bg-surf-2 p-4 text-[15px] font-bold leading-snug text-on-surf">{a.title}</div>
            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div className="rounded-xl border border-outline-v p-3">
                <div className="text-[11.5px] font-bold text-on-surf-v">담당 부서</div>
                <div className="mt-0.5 font-bold text-on-surf">{a.department}</div>
                <div className="mt-1 flex items-center gap-1 text-[12px] text-on-surf-v"><Users size={12} />{staff.filter((x) => x.department === a.department).map((x) => x.name).join(" · ") || "담당자 미등록"}</div>
              </div>
              <div className="rounded-xl border border-outline-v p-3">
                <div className="text-[11.5px] font-bold text-on-surf-v">시점</div>
                <div className="mt-0.5 font-bold text-on-surf">{a.when}</div>
                {a.partners.length > 0 && <div className="mt-1 text-[12px] text-on-surf-v">협조 · {a.partners.join(", ")}</div>}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-[12px] font-bold text-on-surf-v">처리 절차</div>
              <ol className="space-y-1.5">
                {a.steps.map((st: string, k: number) => (
                  <li key={k} className="flex gap-2.5 text-[13.5px] leading-relaxed text-on-surf"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-navy-800 text-[12px] font-bold text-white">{k + 1}</span>{st}</li>
                ))}
              </ol>
            </div>
            <div className="rounded-xl bg-teal-l px-3.5 py-2.5 text-[13px] text-teal-d"><b>완료 기준</b> · {a.done}</div>
            <div>
              <div className="mb-1.5 text-[12px] font-bold text-on-surf-v">조치 대상 {a.targets.length}곳 (누르면 지도에서 위치 확인)</div>
              <div className="flex flex-wrap gap-1.5">
                {a.targets.map((t: Json, k: number) => (
                  <button key={k} onClick={() => onFocus(t.lat, t.lng)} className="flex items-center gap-1 rounded-full bg-surf-2 px-3 py-1.5 text-[12px] font-semibold text-on-surf hover:bg-sc">
                    <Crosshair size={11} />{t.kind ? `${t.kind} · ` : ""}{t.name}
                  </button>
                ))}
              </div>
            </div>
            <Link to={toDept(a.department)} className="btn-primary w-full"><Building2 size={15} /> {a.department} 업무 목록 보기</Link>
          </div>
        )}

        {["zones", "high", "notask"].includes(panel.kind) && (
          <div className="mt-4 space-y-2">
            {zones.length === 0 && <div className="text-sm text-on-surf-v">해당 구역이 없습니다.</div>}
            {zones.map((z: Json) => (
              <div key={z.cluster_id} className="rounded-xl border border-outline-v p-3">
                <div className="flex items-center gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-extrabold text-white" style={{ background: PRI[z.priority] }}>{z.priority}</span>
                  <b className="min-w-0 flex-1 truncate text-[14px] text-on-surf">{z.title}</b>
                  <span className={`chip shrink-0 ${z.has_open_task ? "bg-sky-50 text-sky-700" : "bg-sun-l text-[#8a5100]"}`}>{z.has_open_task ? "업무 진행 중" : "업무 없음"}</span>
                </div>
                <div className="mt-1 text-[12px] text-on-surf-v">{z.reasons.join(" · ")}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link to={`/admin/clusters/${z.cluster_id}`} className="btn-primary py-1.5 text-[12px]">이상징후 상세 <ChevronRight size={13} /></Link>
                  <button onClick={() => onFocus(z.lat, z.lng)} className="btn-ghost py-1.5 text-[12px]"><Crosshair size={13} /> 지도에서 보기</button>
                  <Link to={toDept(z.department)} className="btn-ghost py-1.5 text-[12px]"><Building2 size={13} /> {z.department}</Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {panel.kind === "facilities" && (
          <div className="mt-4 divide-y divide-surf-3 rounded-xl border border-outline-v">
            {d.facilities.map((f: Json, k: number) => (
              <button key={k} onClick={() => onFocus(f.lat, f.lng)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] hover:bg-surf-1">
                <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: FAC[f.kind] }} />
                <span className="w-16 shrink-0 text-on-surf-v">{f.kind_name}</span>
                <b className="flex-1 text-on-surf">{f.name}</b>
                {f.distance_m != null && <span className="text-[12px] text-on-surf-v">{f.distance_m}m</span>}
                <Crosshair size={13} className="text-on-surf-v" />
              </button>
            ))}
            <div className="px-3 py-2 text-[11.5px] text-on-surf-v">시연용 가상 시설물 레이어 · 실증 시 시설물 대장 연계</div>
          </div>
        )}

        {panel.kind === "reports" && (
          <div className="mt-4 space-y-4">
            {d.zones.map((z: Json) => (
              <div key={z.cluster_id}>
                <Link to={`/admin/clusters/${z.cluster_id}`} className="flex items-center gap-1.5 text-[13px] font-bold text-navy-800 hover:underline"><span className="grid h-5 w-5 place-items-center rounded text-[11px] text-white" style={{ background: PRI[z.priority] }}>{z.priority}</span>{z.title} · {z.reports.length}건</Link>
                <ReportRows rows={z.reports} />
              </div>
            ))}
            {(d.loose_reports ?? []).length > 0 && (
              <div>
                <div className="text-[13px] font-bold text-on-surf">이상징후로 묶이지 않은 영향 반경 안 개별 신고 · {d.summary.loose_reports}건</div>
                <ReportRows rows={d.loose_reports} />
              </div>
            )}
          </div>
        )}

        {panel.kind === "hours" && (
          <div className="mt-4 space-y-2 text-[14px]">
            <div className="flex justify-between rounded-xl bg-surf-2 px-4 py-3"><span>영향 구역 {d.summary.zones}곳 × 30분 (이동·현장 확인)</span><b>{(d.summary.zones * 0.5).toFixed(1)}시간</b></div>
            <div className="flex justify-between rounded-xl bg-surf-2 px-4 py-3"><span>관련 시설물 {d.summary.facilities}개 × 15분</span><b>{(d.summary.facilities * 0.25).toFixed(1)}시간</b></div>
            <div className="flex justify-between rounded-xl bg-navy-800 px-4 py-3 text-white"><span>합계 (1인 기준)</span><b>{d.summary.est_hours}시간</b></div>
            <p className="text-[12px] text-on-surf-v">구역당·시설물당 소요 시간은 가정값입니다. 실증에서 실제 점검 기록으로 보정합니다.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function ReportRows({ rows }: { rows: Json[] }) {
  return (
    <div className="mt-1.5 divide-y divide-surf-3 rounded-xl border border-outline-v">
      {rows.map((r) => (
        <Link key={r.id} to={`/admin/reports/${r.id}`} className="flex items-center gap-2 px-3 py-2 text-[13px] hover:bg-surf-1">
          <span className="w-24 shrink-0 truncate text-[12px] font-semibold" style={{ color: CATEGORY[r.category]?.color }}>{CATEGORY[r.category]?.name}</span>
          <span className="min-w-0 flex-1 truncate text-on-surf">{r.title}</span>
          <span className={`chip shrink-0 ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.name}</span>
          <ChevronRight size={13} className="shrink-0 text-on-surf-v" />
        </Link>
      ))}
    </div>
  );
}

