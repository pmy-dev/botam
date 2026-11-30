import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, Clock, Database, Landmark, Phone } from "lucide-react";
import { api, type Json } from "../lib/api";
import { PageHeader, Section, Stat } from "../components/ui";

const n = (v: number) => v?.toLocaleString("ko-KR");

export default function Busan() {
  const [d, setD] = useState<Json>(null);
  useEffect(() => { api.get("/busan/stats").then(setD); }, []);
  if (!d) return <div className="p-8 text-slate-400">부산시 민원 통계 불러오는 중…</div>;
  if (d.error) return <div className="p-8 text-red-600">{d.error}</div>;

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="부산 민원 동향" desc="부산광역시가 공개한 실제 민원 통계(월 단위 집계)입니다. 시범도시 신고 분석의 기준선과 문제 규모 근거로 활용합니다."
        right={<span className="chip bg-emerald-50 py-1 text-emerald-700 ring-1 ring-emerald-200"><Database size={12} /> 실데이터 · OpenAPI 실시간 연동</span>} />

      <div className="grid grid-cols-4 gap-3">
        <div className="card p-4"><Stat label={`부산 통합민원 (${d.latest})`} value={n(d.latest_total)} unit="건" /><div className="mt-1 px-1 text-[11px] text-slate-500">전년 같은 달 대비 {d.yoy_change_pct > 0 ? "+" : ""}{d.yoy_change_pct}%</div></div>
        <div className="card p-4"><Stat label="국민신문고 민원" value={n(d.sinmungo_total)} unit="건" /><div className="mt-1 px-1 text-[11px] text-slate-500">{d.latest} 접수</div></div>
        <div className="card p-4"><Stat label="그중 도시 인프라·생활환경 분야" value={d.urban_share_pct} unit="%" tone="text-red-600" /><div className="mt-1 px-1 text-[11px] text-slate-500">도로·교통, 환경, 도시·건축, 상하수도, 소방·안전 {n(d.urban_total)}건</div></div>
        <div className="card p-4"><Stat label="국민신문고 평균 처리" value={d.processing.avg_days} unit="일" tone="text-amber-600" /><div className="mt-1 px-1 text-[11px] text-slate-500">7일 초과 처리 {d.processing.over7_pct}%</div></div>
      </div>

      <Section title="월별 민원 추이 (최근 24개월)" icon={<BarChart3 size={16} className="text-navy-500" />}>
        <div className="h-64">
          <ResponsiveContainer>
            <LineChart data={d.monthly} margin={{ left: 0, right: 8, top: 6 }}>
              <CartesianGrid vertical={false} stroke="#eef2f6" />
              <XAxis dataKey="ym" tick={{ fontSize: 10, fill: "#94a3b8" }} interval={2} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} tickFormatter={(v) => `${Math.round(v / 1000)}천`} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v) => `${n(v as number)}건`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line dataKey="total" name="통합민원 전체" stroke="#0f3d5c" strokeWidth={2} dot={false} />
              <Line dataKey="call120" name="120콜센터" stroke="#0ea5e9" strokeWidth={2} dot={false} />
              <Line dataKey="sinmungo" name="국민신문고" stroke="#7c3aed" strokeWidth={2} dot={false} />
              <Line dataKey="urban" name="신문고 중 도시 인프라·생활환경" stroke="#dc2626" strokeWidth={2} dot={false} strokeDasharray="4 3" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Section>

      <div className="grid grid-cols-3 gap-4">
        <Section title={`국민신문고 분야별 (${d.latest})`} icon={<Landmark size={16} className="text-violet-600" />}>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={d.sinmungo_fields} layout="vertical" margin={{ left: 8, right: 16 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" width={96} interval={0} tick={{ fontSize: 11, fill: "#475569" }} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v) => `${n(v as number)}건`} />
                <Bar dataKey="count" barSize={10} radius={[0, 4, 4, 0]}>{d.sinmungo_fields.map((f: Json) => <Cell key={f.name} fill={f.urban ? "#dc2626" : "#cbd5e1"} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="text-[11px] text-slate-500"><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-red-600" />CITY SIGNAL AI 분석 대상 분야</div>
        </Section>
        <Section title={`국민신문고 처리기간 분포 (${d.latest})`} icon={<Clock size={16} className="text-amber-600" />}>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={d.processing.dist} margin={{ left: -16, right: 4 }}>
                <CartesianGrid vertical={false} stroke="#eef2f6" />
                <XAxis dataKey="days" tick={{ fontSize: 9, fill: "#94a3b8" }} interval={1} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v) => `${n(v as number)}건`} />
                <Bar dataKey="count" name="민원 수" radius={[3, 3, 0, 0]}>
                  {d.processing.dist.map((x: Json, i: number) => <Cell key={x.days} fill={i > 7 ? "#f59e0b" : "#1f6a96"} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="text-[11px] text-slate-500">주황 = 7일 초과 처리. 반복 민원을 묶어 선제 점검하면 처리 지연을 줄일 수 있습니다.</div>
        </Section>
        <Section title={`접수 경로 (${d.latest})`} icon={<Phone size={16} className="text-sky-600" />}>
          <div className="space-y-1.5">
            {d.channels.map((c: Json) => (
              <div key={c.name} className="flex items-center gap-2 text-[12px]">
                <span className="w-16 shrink-0 text-slate-600">{c.name}</span>
                <span className="h-2.5 rounded-full bg-sky-500" style={{ width: `${(c.count / d.channels[0].count) * 70}%` }} />
                <span className="font-semibold text-slate-700">{n(c.count)}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded-xl bg-surf-1 p-3 text-[12px] leading-relaxed text-slate-600">
            민원이 전화·온라인·방문 등 여러 경로로 <b>흩어져</b> 접수됩니다. 같은 문제의 신고가 서로 다른 경로로 들어오면 연관성을 알아차리기 어렵습니다 — CITY SIGNAL AI가 해결하려는 문제입니다.
          </div>
        </Section>
      </div>
      <div className="text-[11px] text-slate-400">출처: {d.source} · 수록 기간 {d.period} ({d.months}개월) · 개별 민원·위치 정보가 없는 월 단위 집계 통계입니다.</div>
    </div>
  );
}
