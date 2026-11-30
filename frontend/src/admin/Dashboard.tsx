import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ChevronRight, CloudSun, History, Inbox, Map, Radar, Wrench } from "lucide-react";
import { Circle } from "react-leaflet";
import { api, type Json } from "../lib/api";
import BaseMap from "../components/BaseMap";
import { CATEGORY, EDC_CENTER, riskLevel } from "../lib/format";
import { PageHeader, Section, Stat, Timeline } from "../components/ui";
import ClusterCard from "../components/ClusterCard";

export default function Dashboard() {
  const [s, setS] = useState<Json>(null);
  const [clusters, setClusters] = useState<Json[]>([]);
  const [wx, setWx] = useState<Json>(null);
  useEffect(() => {
    api.get("/dashboard/summary").then(setS);
    api.get("/clusters").then(setClusters);
    api.get("/weather").then(setWx).catch(() => {});
  }, []);
  if (!s) return <div className="p-8 text-slate-400">불러오는 중…</div>;
  const a = s.actions;
  const cs = a.clusters_by_status;
  const active = clusters.filter((c) => c.status === "candidate" || c.status === "confirmed");
  const taskTotal = Math.max(a.tasks_total, 1);

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="통합현황" desc="신고 · 이상징후 · 조치 현황을 한눈에 확인하고, 각 영역을 눌러 상세 화면으로 이동합니다." />

      <div className="grid grid-cols-3 gap-4">
        <Section title="신고 현황" icon={<Inbox size={16} className="text-navy-500" />} to="/admin/reports" toLabel="신고관리">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="전체 신고 (60일)" value={s.total_reports} unit="건" to="/admin/reports" />
            <Stat label="최근 7일 신규" value={s.new_7d} unit="건" to="/admin/reports" />
            <Stat label="담당자 검토 대기" value={(s.by_status.reviewing ?? 0) + (s.by_status.analyzing ?? 0)} unit="건" tone="text-amber-600" to="/admin/reports?status=reviewing" />
            <Stat label="처리 완료율" value={s.resolved_rate} unit="%" tone="text-signal-600" />
          </div>
          <div className="mt-3 space-y-1">
            {s.by_category.slice(0, 5).map((c: Json) => (
              <Link key={c.code} to={`/admin/reports?category=${c.code}`} className="flex items-center gap-2 text-[12px] hover:opacity-80">
                <span className="w-24 shrink-0 text-slate-600">{c.name}</span>
                <span className="h-2 rounded-full" style={{ width: `${(c.count / s.by_category[0].count) * 100}%`, background: CATEGORY[c.code]?.color }} />
                <span className="font-semibold text-slate-700">{c.count}</span>
              </Link>
            ))}
          </div>
        </Section>

        <Section title="이상징후 현황" icon={<Radar size={16} className="text-signal-600" />} to="/admin/clusters" toLabel="이상징후 관리">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="활성 이상징후 그룹" value={s.active_clusters} unit="개" to="/admin/clusters" />
            <Stat label="고위험 (70점 이상)" value={s.high_risk_clusters} unit="개" tone="text-red-600" to="/admin/risk" />
            <Stat label="검토 필요" value={cs.candidate ?? 0} unit="개" tone="text-amber-600" to="/admin/clusters?status=candidate" />
            <Stat label="연관 인정" value={cs.confirmed ?? 0} unit="개" tone="text-indigo-600" to="/admin/clusters?status=confirmed" />
          </div>
          <div className="mt-3 rounded-xl bg-red-50 p-3 text-[12px] text-red-800 ring-1 ring-red-100">
            <div className="flex items-center gap-1 font-bold"><AlertTriangle size={13} /> 담당 업무가 없는 고위험 이상징후 {a.unassigned_high_risk}개</div>
            <Link to="/admin/response" className="mt-1 inline-flex items-center gap-0.5 font-semibold underline-offset-2 hover:underline">대응권고에서 점검 요청하기 <ChevronRight size={12} /></Link>
          </div>
        </Section>

        <Section title="조치 현황" icon={<Wrench size={16} className="text-orange-500" />} to="/admin/tasks" toLabel="업무처리">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="현장 점검 업무" value={a.tasks_total} unit="건" to="/admin/tasks" />
            <Stat label="처리 중" value={a.assigned + a.in_progress} unit="건" tone="text-indigo-600" to="/admin/tasks" />
            <Stat label="완료" value={a.done} unit="건" tone="text-signal-600" to="/admin/tasks" />
            <Stat label="기한 지연" value={a.overdue} unit="건" tone={a.overdue ? "text-red-600" : "text-on-surf"} to="/admin/tasks" />
          </div>
          <div className="mt-3">
            <div className="flex h-3 overflow-hidden rounded-full bg-surf-2">
              {[["requested", "#94a3b8"], ["assigned", "#0ea5e9"], ["in_progress", "#6366f1"], ["done", "#10b981"]].map(([k, c]) => (
                <div key={k} style={{ width: `${(a[k] / taskTotal) * 100}%`, background: c }} />
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
              <span>요청 {a.requested}</span><span>배정 {a.assigned}</span><span>처리 중 {a.in_progress}</span><span>완료 {a.done}</span>
            </div>
          </div>
        </Section>
      </div>

      <div className="grid grid-cols-[1fr_1fr] gap-4">
        <Section title="우선 확인할 이상징후" icon={<AlertTriangle size={16} className="text-red-500" />} to="/admin/risk" toLabel="위험도 전체">
          <div className="space-y-2">
            {active.slice(0, 4).map((c) => <ClusterCard key={c.id} c={c} compact />)}
          </div>
        </Section>
        <div className="space-y-4">
          <Section title="최근 분석·처리 이력" icon={<History size={16} className="text-slate-500" />} to="/admin/history" toLabel="분석이력">
            <Timeline events={s.recent_events.slice(0, 6)} showCluster />
          </Section>
          <Link to="/admin/map" className="card relative block h-[210px] overflow-hidden">
            <BaseMap center={EDC_CENTER} zoom={14} style="white" className="pointer-events-none h-full w-full" scrollWheelZoom={false}>
              {active.map((c) => (
                <Circle key={c.id} center={[c.lat, c.lng]} radius={Math.max(c.radius_m, 60) + 60}
                  pathOptions={{ color: riskLevel(c.risk_score).color, weight: 2, fillColor: riskLevel(c.risk_score).color, fillOpacity: 0.25 }} />
              ))}
            </BaseMap>
            <div className="glass absolute left-3 top-3 z-[500] flex items-center gap-1.5 px-3 py-2 text-[13px] font-bold text-on-surf"><Map size={15} className="text-navy-800" /> 지도관제 열기 <ChevronRight size={14} /></div>
            <div className="glass absolute bottom-3 right-3 z-[500] px-3 py-1.5 text-[11.5px] text-on-surf-v">활성 이상징후 {active.length}개 · 색 = 위험도</div>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-[1.6fr_1fr] gap-4">
        <Section title="일별 신고 추이">
          <div className="h-40">
            <ResponsiveContainer>
              <AreaChart data={s.trend} margin={{ left: -24, right: 4, top: 6 }}>
                <defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#1f6a96" stopOpacity={0.35} /><stop offset="100%" stopColor="#1f6a96" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="#eef2f6" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#94a3b8" }} interval={6} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} allowDecimals={false} tickLine={false} axisLine={false} />
                <RTooltip formatter={(v) => [`${v}건`, "신고"]} />
                <Area dataKey="count" stroke="#1f6a96" strokeWidth={2} fill="url(#g)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Section>
        <Section title="현재 기상 (기상청 실시간)" icon={<CloudSun size={16} className="text-navy-500" />} to="/admin/precheck" toLabel="강수 선제 점검">
          {wx?.now ? (
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-surf-1 p-2"><div className="text-slate-400">기온</div><b className="text-lg">{wx.now.temp}℃</b></div>
              <div className="rounded-lg bg-surf-1 p-2"><div className="text-slate-400">1시간 강수</div><b className="text-lg">{wx.now.rain_1h}mm</b></div>
              <div className="rounded-lg bg-surf-1 p-2"><div className="text-slate-400">24시간 예보</div><b className="text-lg">{wx.rain_24h_mm}mm</b></div>
              <div className="col-span-3 text-[10px] text-slate-400">격자 {wx.grid.nx},{wx.grid.ny} · {wx.observed_at} 관측 · 최대 강수확률 {wx.max_pop}%</div>
            </div>
          ) : <div className="text-sm text-slate-400">기상 정보 없음</div>}
        </Section>
      </div>
    </div>
  );
}
