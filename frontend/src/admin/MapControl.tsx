import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { Circle, CircleMarker, Marker, Tooltip } from "react-leaflet";
import L from "leaflet";
import type { Map as LMap } from "leaflet";
import { AlertTriangle, ChevronRight, ClipboardCheck, CloudSun, Layers, Lightbulb, Link2, X } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, CLUSTER_STATUS, EDC_CENTER, fmtDate, hoursText, riskLevel, STATUS } from "../lib/format";
import BaseMap from "../components/BaseMap";
import AlertBell from "../components/AlertBell";
import { Bullets, eventText } from "../components/ui";
import { UserChip } from "./AdminLayout";

const FAC: Record<string, { name: string; color: string }> = {
  storm_drain: { name: "빗물받이", color: "#0ea5e9" }, manhole: { name: "맨홀", color: "#64748b" },
  streetlight: { name: "가로등", color: "#f59e0b" }, cctv: { name: "CCTV", color: "#8b5cf6" },
};
const FACTOR_COLOR: Record<string, string> = { count: "#006a6a", empathy: "#7c3aed", severity: "#dc2626", hazard: "#f97316", vulnerable: "#db2777", recent: "#0891b2", burst: "#ca8a04" };

const riskPin = (score: number, on: boolean) => L.divIcon({
  className: "num-icon",
  html: `<div style="background:${riskLevel(score).color};color:#fff;width:${on ? 36 : 30}px;height:${on ? 36 : 30}px;border-radius:999px;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:grid;place-items:center;font:800 ${on ? 13 : 12}px Pretendard">${Math.round(score)}</div>`,
  iconSize: [on ? 36 : 30, on ? 36 : 30], iconAnchor: [on ? 18 : 15, on ? 18 : 15],
});

/** 지도관제 (시안 C): 지도가 전체 화면, 정보는 떠 있는 패널 */
export default function MapControl() {
  const [sp] = useSearchParams();
  const navTo = useNavigate();
  const { me, logout } = useOutletContext<Json>();
  const [data, setData] = useState<Json>(null);
  const [sum, setSum] = useState<Json>(null);
  const [fac, setFac] = useState<Json[]>([]);
  const [alerts, setAlerts] = useState<Json[]>([]);
  const [events, setEvents] = useState<Json[]>([]);
  const [wx, setWx] = useState<Json>(null);
  const [layers, setLayers] = useState({ reports: true, clusters: true, facilities: false, resolved: false });
  const [sel, setSel] = useState<{ type: "report" | "cluster"; id: number } | null>(null);
  const [detail, setDetail] = useState<Json>(null);
  const [map, setMap] = useState<LMap | null>(null);

  useEffect(() => {
    api.get("/dashboard/map").then(setData);
    api.get("/dashboard/summary").then(setSum);
    api.get("/facilities").then(setFac);
    api.get("/alerts").then((d) => setAlerts(d.items));
    api.get("/history?limit=4").then((d) => setEvents(d.events));
    api.get("/weather").then(setWx).catch(() => {});
  }, []);
  // 처음엔 위험도 가장 높은 활성 이상징후를 선택 (또는 ?focus=)
  useEffect(() => {
    if (!data || !map) return;
    const f = Number(sp.get("focus"));
    const c = data.clusters.find((x: Json) => x.id === f) ??
      [...data.clusters].filter((x: Json) => x.status !== "resolved").sort((a: Json, b: Json) => b.risk_score - a.risk_score)[0];
    if (c) { setSel({ type: "cluster", id: c.id }); map.setView([c.lat - 0.0015, c.lng + 0.004], 16); }
  }, [data, map]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setDetail(null);
    if (sel?.type === "cluster") api.get(`/clusters/${sel.id}`).then(setDetail);
  }, [sel]);

  const reports = useMemo(() => (data?.reports ?? []).filter((r: Json) => layers.resolved || r.status !== "resolved"), [data, layers.resolved]);
  const clusters = useMemo(() => (data?.clusters ?? []).filter((c: Json) => layers.resolved || c.status !== "resolved"), [data, layers.resolved]);
  const selReport = sel?.type === "report" ? data?.reports.find((r: Json) => r.id === sel.id) : null;
  const toggle = (k: keyof typeof layers) => setLayers({ ...layers, [k]: !layers[k] });
  const riskCount = (lo: number, hi: number) => clusters.filter((c: Json) => c.risk_score >= lo && c.risk_score < hi).length;

  return (
    <div className="relative h-screen">
      <BaseMap center={EDC_CENTER} zoom={15} style="Base" className="h-full w-full" onReady={setMap}>
        {layers.facilities && fac.map((f) => (
          <CircleMarker key={`f${f.id}`} center={[f.lat, f.lng]} radius={3.5} pathOptions={{ color: "#fff", weight: 1, fillColor: FAC[f.kind]?.color, fillOpacity: 0.9 }}>
            <Tooltip>{f.name} (가상 시설물)</Tooltip>
          </CircleMarker>
        ))}
        {layers.reports && reports.map((r: Json) => (
          <CircleMarker key={`r${r.id}`} center={[r.lat, r.lng]} radius={sel?.type === "report" && sel.id === r.id ? 9 : r.cluster_id ? 5.5 : 4}
            pathOptions={{ color: "#fff", weight: 1.3, fillColor: CATEGORY[r.category]?.color, fillOpacity: r.cluster_id ? 0.95 : 0.6 }}
            eventHandlers={{ click: () => setSel({ type: "report", id: r.id }) }}>
            <Tooltip>{CATEGORY[r.category]?.name} · {r.title}</Tooltip>
          </CircleMarker>
        ))}
        {layers.clusters && clusters.map((c: Json) => {
          const lv = riskLevel(c.risk_score); const on = sel?.type === "cluster" && sel.id === c.id;
          return [
            <Circle key={`c${c.id}`} center={[c.lat, c.lng]} radius={Math.max(c.radius_m, 40) + 25}
              pathOptions={{ color: lv.color, weight: on ? 3.5 : 2, fillColor: lv.color, fillOpacity: on ? 0.22 : 0.12, dashArray: c.status === "candidate" ? "5 4" : undefined }}
              eventHandlers={{ click: () => setSel({ type: "cluster", id: c.id }) }} />,
            <Marker key={`p${c.id}`} position={[c.lat, c.lng]} icon={riskPin(c.risk_score, on)} eventHandlers={{ click: () => setSel({ type: "cluster", id: c.id }) }}>
              <Tooltip direction="top" offset={[0, -14]}>{c.title}</Tooltip>
            </Marker>,
          ];
        })}
      </BaseMap>

      {/* 상단 앱바 */}
      <div className="glass absolute left-4 right-4 top-4 z-[600] flex h-14 items-center gap-3 px-4">
        <b className="text-[16px] text-on-surf">지도관제</b>
        <span className="text-[12.5px] text-on-surf-v">신고 {reports.length}건 · 이상징후 {clusters.length}개</span>
        <div className="ml-4 flex gap-1.5">
          {([["reports", "시민 신고"], ["clusters", "이상징후"], ["facilities", "시설물"], ["resolved", "조치 완료 포함"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => toggle(k)} className={`h-8 rounded-lg px-3 text-[12.5px] font-semibold ${layers[k] ? "bg-sc text-on-sc" : "border border-outline-v text-on-surf-v"}`}>{layers[k] ? "✓ " : ""}{l}</button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3">
          {wx?.now && <span className="flex items-center gap-1 text-[12.5px] text-on-surf-v"><CloudSun size={15} /> {wx.now.temp}℃ · 강수 {wx.now.rain_1h}mm</span>}
          <AlertBell />
          <UserChip me={me} onLogout={logout} />
        </div>
      </div>

      {/* 왼쪽: 현황 · 위험도 · 긴급 알림 */}
      <div className="glass absolute bottom-4 left-4 top-[88px] z-[600] flex w-[300px] flex-col gap-3 overflow-auto p-4">
        <div className="text-[12px] font-bold text-on-surf-v">실시간 현황</div>
        <div className="grid grid-cols-2 gap-2">
          {sum && [["최근 7일 신규", sum.new_7d, ""], ["검토 대기", sum.pending_review, "text-[#b76e00]"], ["활성 이상징후", sum.active_clusters, ""], ["고위험", sum.high_risk_clusters, "text-red-600"]].map(([l, v, c]) => (
            <div key={l as string} className="rounded-xl bg-surf-2 px-3 py-2.5"><div className="text-[11px] font-semibold text-on-surf-v">{l}</div><div className={`text-[22px] font-extrabold ${c}`}>{v}</div></div>
          ))}
        </div>
        <div className="text-[12px] font-bold text-on-surf-v">위험도</div>
        <div className="flex gap-1.5 text-[12px] font-bold">
          <span className="rounded-lg bg-red-50 px-2.5 py-1 text-red-600">높음 {riskCount(70, 101)}</span>
          <span className="rounded-lg bg-orange-50 px-2.5 py-1 text-orange-600">주의 {riskCount(50, 70)}</span>
          <span className="rounded-lg bg-yellow-50 px-2.5 py-1 text-yellow-700">관찰 {riskCount(0, 50)}</span>
        </div>
        <div className="flex items-center gap-1 text-[12px] font-bold text-on-surf-v"><Layers size={13} /> 신고 유형</div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-on-surf-v">
          {Object.entries(CATEGORY).filter(([k]) => k !== "other").map(([k, v]) => <span key={k} className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: v.color }} />{v.name}</span>)}
        </div>
        <div className="text-[12px] font-bold text-on-surf-v">긴급 알림</div>
        <div className="space-y-1.5">
          {alerts.slice(0, 4).map((a, i) => (
            <Link key={i} to={a.link} className={`flex gap-2 rounded-xl p-2.5 text-[12px] leading-snug ${a.level === "high" ? "bg-errc text-on-errc" : a.level === "mid" ? "bg-sun-l text-[#5a3d00]" : "bg-surf-2 text-on-surf"}`}>
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /><span>{a.text}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* 오른쪽: 선택 상세 */}
      {sel && (
        <div className="glass absolute bottom-4 right-4 top-[88px] z-[600] w-[380px] overflow-auto p-5">
          <button onClick={() => setSel(null)} className="absolute right-4 top-4 text-on-surf-v hover:text-on-surf"><X size={18} /></button>
          {sel.type === "cluster" && detail && <ClusterPanel d={detail} onOpen={() => navTo(`/admin/clusters/${detail.id}`)} />}
          {sel.type === "report" && selReport && (
            <>
              <div className="flex items-center gap-1.5 text-[12px]"><span className="font-bold" style={{ color: CATEGORY[selReport.category]?.color }}>{CATEGORY[selReport.category]?.name}</span><span className={`chip ${STATUS[selReport.status]?.cls}`}>{STATUS[selReport.status]?.name}</span></div>
              <div className="mt-1.5 pr-6 text-[19px] font-extrabold text-on-surf">{selReport.title}</div>
              <div className="mt-1 text-[12.5px] text-on-surf-v">{fmtDate(selReport.occurred_at)} 발생</div>
              <div className="mt-4 grid gap-2">
                <Link to={`/admin/reports/${selReport.id}`} className="btn-primary">신고 상세 보기 <ChevronRight size={15} /></Link>
                {selReport.cluster_id && <button onClick={() => setSel({ type: "cluster", id: selReport.cluster_id })} className="btn-tonal">소속 이상징후 보기</button>}
              </div>
            </>
          )}
        </div>
      )}

      {/* 하단: 실시간 흐름 */}
      <div className="glass absolute bottom-4 left-[332px] right-[412px] z-[600] flex h-[70px] items-center gap-3 px-4">
        <b className="shrink-0 text-[11.5px] leading-tight text-on-surf-v">실시간<br />흐름</b>
        {events.slice(0, 3).map((e) => (
          <Link key={e.id} to={e.cluster_id ? `/admin/clusters/${e.cluster_id}` : "/admin/history"} className="min-w-0 flex-1 border-l-[3px] pl-2.5 text-[11.5px] leading-snug text-on-surf" style={{ borderColor: e.event === "risk_changed" ? "#e5484d" : e.event === "report_linked" ? "#006a6a" : "#f5a524" }}>
            <b>{new Date(e.created_at).toTimeString().slice(0, 5)}</b> <span className="line-clamp-2">{e.cluster_title ? `[${e.cluster_title}] ` : ""}{eventText(e)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function ClusterPanel({ d, onOpen }: { d: Json; onOpen: () => void }) {
  const go = useNavigate();
  const lv = riskLevel(d.risk_score);
  const st = CLUSTER_STATUS[d.status];
  const members = d.members.filter((m: Json) => !m.removed);
  const edges: Json[] = [];
  members.forEach((m: Json) => m.edges.forEach((e: Json) => { if (m.id < e.with) edges.push({ ...e, a: m.title, b: members.find((x: Json) => x.id === e.with)?.title }); }));
  edges.sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
  const factors = d.risk_factors.filter((f: Json) => !f.info);
  return (
    <>
      <div className="text-[12px] font-bold text-navy-800">이상징후 #{d.id} · <span className={`chip ${st.cls}`}>{st.name}</span></div>
      <div className="mt-1.5 pr-6 text-[20px] font-extrabold leading-snug text-on-surf">{d.title}</div>
      <div className="mt-3 flex items-center gap-4">
        <div className="text-[46px] font-extrabold leading-none" style={{ color: lv.color }}>{Math.round(d.risk_score)}</div>
        <div className="text-[12.5px] leading-relaxed text-on-surf-v">위험도 {lv.name}<br />신고 {members.length}건 · {fmtDate(d.first_seen_at, false)} ~ {fmtDate(d.last_seen_at, false)}<br />{d.suggested_agency}</div>
      </div>
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-surf-3">
        {factors.map((f: Json) => <i key={f.key} style={{ width: `${f.points}%`, background: FACTOR_COLOR[f.key] ?? "#94a3b8" }} title={f.label} />)}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {factors.map((f: Json) => (
          <span key={f.key} title={f.label} className="flex max-w-full items-center gap-1 rounded-md bg-surf-2 px-1.5 py-0.5 text-[11px] text-on-surf-v">
            <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: FACTOR_COLOR[f.key] ?? "#94a3b8" }} />
            <span className="truncate">{f.label.replace(/\s*\(예:.*\)/, "")}</span><b className="text-on-surf">+{f.points}</b>
          </span>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-1 text-[12px] font-bold text-on-surf-v"><Lightbulb size={13} /> AI 원인 추정</div>
      <Bullets text={d.cause_hypothesis} max={4} className="mt-1.5 text-[13px] leading-snug text-on-surf" />
      <div className="mt-3 flex items-center gap-1 text-[12px] font-bold text-on-surf-v"><Link2 size={13} /> 연결 근거</div>
      {edges.slice(0, 2).map((e, i) => (
        <div key={i} className="mt-2 rounded-xl border border-outline-v p-2.5 text-[12px]">
          <b className="text-on-surf">{e.a} ↔ {e.b}</b>
          <div className="mt-0.5 text-on-surf-v">의미 {e.semantic_sim} · {e.distance_m}m · {hoursText(e.hours_apart)} · <b className="text-navy-800">AI 연관 {Math.round((e.confidence ?? 0) * 100)}%</b></div>
        </div>
      ))}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button onClick={onOpen} className="btn-ghost">상세·판단</button>
        <button onClick={() => (d.tasks.length ? go(`/admin/tasks/${d.tasks[0].id}`) : onOpen())} className="btn-primary"><ClipboardCheck size={15} /> {d.tasks.length ? "점검 업무 보기" : "점검 요청하기"}</button>
      </div>
    </>
  );
}
