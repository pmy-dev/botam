import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Circle, CircleMarker, Tooltip } from "react-leaflet";
import type { Map as LMap } from "leaflet";
import { Boxes, ChevronRight, Crosshair, Info } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, EDC_CENTER } from "../lib/format";
import BaseMap from "../components/BaseMap";
import { PageHeader, Section } from "../components/ui";
import { RunTable } from "./Performance";

const PRI: Record<string, string> = { 상: "#ba1a1a", 중: "#d97706", 하: "#64748b" };
const dt = (s: string) => { const d = new Date(s); return `${d.getMonth() + 1}/${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

/** 구역 판정: 사후 신고가 있고 상·중이면 적중, 하이면 놓침(과소 산정), 신고가 없으면 해당 없음 */
function verdict(z: Json) {
  if (!z.new_reports.length) return { name: "사후 신고 없음", cls: "bg-surf-2 text-on-surf-v" };
  return z.priority === "하" ? { name: "놓침 (하로 산정)", cls: "bg-errc text-on-errc" } : { name: "적중", cls: "bg-teal-l text-teal-d" };
}

export default function SimRuns() {
  const [runs, setRuns] = useState<Json[] | null>(null);
  useEffect(() => { api.get("/simulation/runs").then(setRuns); }, []);
  return (
    <div className="space-y-4 p-6">
      <PageHeader title="시뮬레이션 기록" back={{ to: "/admin/simulation", label: "디지털트윈 시뮬레이션" }}
        desc="저장한 시뮬레이션 결과를 이후 7일 동안 들어온 실제 신고와 대조해 선제 점검 적중률을 계산합니다." />
      <Section title={`기록 ${runs?.length ?? 0}건`} icon={<Boxes size={16} className="text-navy-800" />} to="/admin/kpi/hit" toLabel="성과지표 · 적중률">
        {runs ? <RunTable runs={runs} /> : <div className="text-sm text-on-surf-v">불러오는 중…</div>}
      </Section>
      <div className="flex items-start gap-2 rounded-2xl bg-surf-1 p-4 text-[12.5px] leading-relaxed text-on-surf-v">
        <Info size={15} className="mt-0.5 shrink-0" />
        <div>시뮬레이션 화면에서 '결과 기록'을 누르거나 '업무 초안 만들기'를 하면 자동으로 저장됩니다. 호우는 배수·도로·보행·시설물 신고, 교통은 공사·교통·보행·도로 신고를 사후 신고로 봅니다.
          구역 반경에서 100m 안에 들어온 신고를 그 구역 신고로 셉니다.</div>
      </div>
    </div>
  );
}

export function SimRunDetail() {
  const { id } = useParams();
  const [r, setR] = useState<Json>(null);
  const [map, setMap] = useState<LMap | null>(null);
  useEffect(() => { api.get(`/simulation/runs/${id}`).then(setR); }, [id]);
  useEffect(() => {
    if (!map || !r?.zones.length) return;
    const pts = [...r.zones.map((z: Json) => [z.lat, z.lng]), ...r.outside.map((x: Json) => [x.lat, x.lng])];
    map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
  }, [map, r]);
  if (!r) return <div className="p-8 text-on-surf-v">불러오는 중…</div>;
  const focus = (lat: number, lng: number) => map?.flyTo([lat, lng], 17, { duration: 0.8 });
  return (
    <div className="space-y-4 p-6">
      <PageHeader title={r.title} back={{ to: "/admin/simulation/runs", label: "시뮬레이션 기록" }}
        desc={`${dt(r.created_at)} 실행 · ${r.created_by} · 관찰 기간 ${r.window_days}일 (~${dt(r.window_end)})${r.note ? ` · ${r.note}` : ""}`} />
      <div className="grid grid-cols-4 gap-3">
        {[["영향 구역", `${r.zone_count}곳`, `상·중 ${r.high_mid}곳`], ["사후 관련 신고", `${r.after_reports}건`, `구역 밖 ${r.outside_reports}건`],
          ["신고가 생긴 구역", `${r.hit_zones}곳`, `그중 상·중 ${r.hit_high_mid}곳`],
          ["적중률", r.observing ? "관찰 중" : r.hit_rate == null ? "판정 불가" : `${r.hit_rate}%`, "목표 60% 이상"]].map(([l, v, s]) => (
          <div key={l} className="card p-4"><div className="label">{l}</div><div className="mt-1 text-[26px] font-extrabold leading-tight">{v}</div><div className="text-[12px] text-on-surf-v">{s}</div></div>
        ))}
      </div>
      <div className="grid grid-cols-[1fr_420px] items-start gap-4">
        <div className="card overflow-hidden">
          <BaseMap center={EDC_CENTER} zoom={14} className="h-[560px] w-full" onReady={setMap}>
            {r.zones.map((z: Json) => (
              <Circle key={z.cluster_id} center={[z.lat, z.lng]} radius={z.radius_m + 100}
                pathOptions={{ color: PRI[z.priority], weight: 2.5, fillColor: PRI[z.priority], fillOpacity: 0.18, dashArray: z.new_reports.length ? undefined : "6 5" }}>
                <Tooltip><b>[{z.priority}] {z.title}</b><br />사후 신고 {z.new_reports.length}건</Tooltip>
              </Circle>
            ))}
            {r.zones.flatMap((z: Json) => z.new_reports).map((x: Json) => (
              <CircleMarker key={`in${x.id}`} center={[x.lat, x.lng]} radius={6} pathOptions={{ color: "#fff", weight: 2, fillColor: "#006a6a", fillOpacity: 1 }}><Tooltip>{x.title} · {dt(x.at)}</Tooltip></CircleMarker>
            ))}
            {r.outside.map((x: Json) => (
              <CircleMarker key={`out${x.id}`} center={[x.lat, x.lng]} radius={4} pathOptions={{ color: "#fff", weight: 1, fillColor: "#94a3b8", fillOpacity: 0.9 }}><Tooltip>[구역 밖] {x.title}</Tooltip></CircleMarker>
            ))}
          </BaseMap>
          <div className="flex flex-wrap gap-4 border-t border-surf-3 px-4 py-2.5 text-[11.5px] text-on-surf-v">
            {Object.entries(PRI).map(([k, v]) => <span key={k} className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full" style={{ background: v }} />예측 {k}</span>)}
            <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full bg-navy-800" />구역 안 사후 신고</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-slate-400" />구역 밖 사후 신고</span>
            <span>점선 = 사후 신고 없음</span>
          </div>
        </div>
        <div className="space-y-2">
          {r.zones.map((z: Json) => {
            const v = verdict(z);
            return (
              <div key={z.cluster_id} className="card p-3">
                <div className="flex items-center gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-extrabold text-white" style={{ background: PRI[z.priority] }}>{z.priority}</span>
                  <b className="min-w-0 flex-1 truncate text-[13.5px]">{z.title}</b>
                  <span className={`chip shrink-0 ${v.cls}`}>{v.name}</span>
                </div>
                {z.new_reports.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {z.new_reports.map((x: Json) => (
                      <Link key={x.id} to={`/admin/reports/${x.id}`} className="flex items-center gap-2 rounded-lg bg-surf-1 px-2.5 py-1.5 text-[12.5px] hover:bg-surf-2">
                        <span className="w-10 shrink-0 text-on-surf-v">{dt(x.at).split(" ")[0]}</span>
                        <span className="w-20 shrink-0 truncate font-semibold" style={{ color: CATEGORY[x.category]?.color }}>{CATEGORY[x.category]?.name}</span>
                        <span className="min-w-0 flex-1 truncate">{x.title}</span><ChevronRight size={12} />
                      </Link>
                    ))}
                  </div>
                )}
                <div className="mt-2 flex gap-2">
                  <button onClick={() => focus(z.lat, z.lng)} className="inline-flex h-8 w-28 items-center justify-center gap-1 rounded-full border border-outline-v bg-white text-[12.5px] font-semibold leading-none text-navy-800 hover:bg-surf-1"><Crosshair size={13} />지도</button>
                  {z.exists ? <Link to={`/admin/clusters/${z.cluster_id}`} className="inline-flex h-8 w-28 items-center justify-center gap-1 rounded-full border border-outline-v bg-white text-[12.5px] font-semibold leading-none text-navy-800 hover:bg-surf-1">이상징후<ChevronRight size={13} /></Link>
                    : <span className="self-center text-[11.5px] text-on-surf-v">이후 재구성으로 다른 그룹에 합쳐짐</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
