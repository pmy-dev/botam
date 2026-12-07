import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BrainCircuit, Scale } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, hoursText } from "../lib/format";
import { Bullets, PageHeader, Section, Stat } from "../components/ui";

const VERDICT: Record<string, { name: string; short: string; cls: string }> = {
  related: { name: "연관 있음", short: "연관", cls: "bg-indigo-50 text-indigo-700" },
  unrelated: { name: "연관 없음", short: "무관", cls: "bg-surf-2 text-slate-500" },
  uncertain: { name: "판단 보류", short: "보류", cls: "bg-amber-50 text-amber-700" },
};

export default function AiResults() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const [s, setS] = useState<Json>(null);
  const [pairs, setPairs] = useState<Json[]>([]);
  const verdict = sp.get("verdict") ?? "";
  const report = sp.get("report") ?? "";
  useEffect(() => { api.get("/ai/summary").then(setS); }, []);
  useEffect(() => {
    const p = new URLSearchParams();
    if (verdict) p.set("verdict", verdict);
    if (report) p.set("report_id", report);
    api.get(`/ai/pairs?${p}`).then(setPairs);
  }, [verdict, report]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n); };
  if (!s) return <div className="p-8 text-slate-400">불러오는 중…</div>;

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="AI 분석결과" desc="신고 쌍마다 의미 유사도·거리·시간·유형으로 후보를 고르고, AI가 공통 원인 가능성과 근거를 판단한 결과입니다. 행을 누르면 신고 상세로 이동합니다." />

      <div className="grid grid-cols-[1.4fr_1fr] gap-4">
        <Section title="AI 판단 현황" icon={<BrainCircuit size={16} className="text-navy-500" />}>
          <div className="grid grid-cols-4 gap-2">
            <Stat label="연결 후보 쌍" value={s.candidate_pairs} unit="쌍" />
            <Stat label="AI 판단 수행" value={s.judged_pairs} unit="쌍" />
            <Stat label="연관 있음" value={s.related} unit="쌍" tone="text-indigo-600" to="/admin/ai?verdict=related" />
            <Stat label="최종 연결 인정" value={s.accepted_links} unit="쌍" tone="text-signal-600" />
            <Stat label="연관 없음" value={s.unrelated} unit="쌍" to="/admin/ai?verdict=unrelated" />
            <Stat label="판단 보류" value={s.uncertain} unit="쌍" tone="text-amber-600" to="/admin/ai?verdict=uncertain" />
            <Stat label="관리자 검토" value={s.admin_reviewed} unit="쌍" />
            <Stat label="AI·관리자 판단 일치" value={s.admin_agreement ?? "-"} unit={s.admin_agreement != null ? "%" : ""} tone="text-signal-600" />
          </div>
        </Section>
        <Section title="판단 기준 (설명 가능한 AI)" icon={<Scale size={16} className="text-slate-500" />}>
          <ol className="space-y-1.5 text-[12.5px] leading-relaxed text-slate-600">
            <li><b className="text-slate-800">① 후보 선정</b> — {s.max_dist_m}m · {s.max_hours / 24}일 이내, 같은 원인일 수 있는 유형 조합</li>
            <li><b className="text-slate-800">② 규칙 점수</b> — 의미 {s.weights.semantic} + 거리 {s.weights.distance} + 시간 {s.weights.time} + 유형 {s.weights.compat} (가중합)</li>
            <li><b className="text-slate-800">③ AI 판단</b> — 규칙 점수 {s.candidate_min} 이상만 AI가 공통 원인 가능성·근거 판단</li>
            <li><b className="text-slate-800">④ 연결 인정</b> — '연관 있음'·확신도 {s.accept_conf} 이상. 한 줄로만 이어진 신고는 {s.leaf_min_conf} 이상</li>
            <li><b className="text-slate-800">⑤ 사람의 최종 판단</b> — 관리자 인정·해제가 AI보다 우선</li>
          </ol>
        </Section>
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center gap-1.5 border-b border-surf-3 px-4 py-2.5">
          {[["", "전체"], ["related", "연관 있음"], ["unrelated", "연관 없음"], ["uncertain", "판단 보류"]].map(([k, l]) => (
            <button key={k} onClick={() => set("verdict", k)} className={`rounded-full px-3 py-1 text-xs font-semibold ${verdict === k ? "bg-navy-800 text-white" : "bg-surf-2 text-slate-600"}`}>{l}</button>
          ))}
          {report && <button onClick={() => set("report", "")} className="ml-2 chip bg-violet-50 py-1 text-violet-700">신고 #{report} 관련만 ✕</button>}
          <span className="ml-auto text-xs text-slate-400">연관·무관·보류 = AI 판단(확신도) · 연결 = 그룹 연결 · 인정·해제 = 관리자 판단 · {pairs.length}쌍, 규칙 점수 높은 순</span>
        </div>
        <div className="divide-y divide-slate-100">
          {pairs.slice(0, 60).map((p, i) => (
            <div key={i} onClick={() => nav(`/admin/reports/${p.a.id}`)} className="grid cursor-pointer grid-cols-[1fr_200px_1.3fr] gap-4 px-4 py-3 text-[12.5px] hover:bg-navy-50/40">
              <div className="min-w-0 space-y-1">
                {[p.a, p.b].map((r: Json) => (
                  <Link key={r.id} to={`/admin/reports/${r.id}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-1.5 truncate hover:underline">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CATEGORY[r.category]?.color }} />
                    <span className="truncate font-semibold text-slate-800">{r.title}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">{r.category_name}</span>
                  </Link>
                ))}
              </div>
              <div className="space-y-1 text-[11.5px] text-slate-500">
                <div>의미 {p.semantic_sim} · {p.distance_m}m · {hoursText(p.hours_apart)}</div>
                <div>규칙 점수 <b className="text-slate-700">{p.rule_score.toFixed(2)}</b></div>
                <div className="flex flex-nowrap items-center gap-1 whitespace-nowrap">
                  <span title={`AI 판단: ${VERDICT[p.verdict].name}${p.confidence ? ` · 확신도 ${Math.round(p.confidence * 100)}%` : ""}`}
                    className={`chip ${VERDICT[p.verdict].cls}`}>{VERDICT[p.verdict].short}{p.confidence ? ` ${Math.round(p.confidence * 100)}%` : ""}</span>
                  {p.linked && <span title="이상징후 그룹으로 연결됨" className="chip bg-emerald-50 text-emerald-700">연결</span>}
                  {p.admin_override && <span title={`관리자가 연결을 ${p.admin_override === "linked" ? "인정" : "해제"}함`}
                    className={`chip ${p.admin_override === "linked" ? "bg-amber-50 text-amber-700" : "bg-errc text-on-errc"}`}>{p.admin_override === "linked" ? "인정" : "해제"}</span>}
                </div>
              </div>
              <div className="text-slate-600">
                <Bullets text={p.reason} className="leading-snug" />
                {p.cluster_id && <Link to={`/admin/clusters/${p.cluster_id}`} onClick={(e) => e.stopPropagation()} className="mt-0.5 inline-block pl-3.5 font-semibold text-navy-700 hover:underline">→ 그룹 #{p.cluster_id}</Link>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
