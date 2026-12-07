import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CircleMarker, Tooltip } from "react-leaflet";
import { AlertTriangle, BrainCircuit, Camera, ChevronRight, HeartHandshake, ImageOff, MapPin, Radar, Sparkles } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, fmtDate, hoursText, riskLevel, STATUS } from "../lib/format";
import BaseMap from "../components/BaseMap";
import { Bullets, PageHeader, Section, Timeline } from "../components/ui";

const VERDICT: Record<string, { name: string; cls: string }> = {
  related: { name: "연관 있음", cls: "bg-indigo-50 text-indigo-700" },
  unrelated: { name: "연관 없음", cls: "bg-surf-2 text-slate-500" },
  uncertain: { name: "판단 보류", cls: "bg-amber-50 text-amber-700" },
};
const SEV_KO: Record<string, string> = { high: "높음", medium: "보통", low: "낮음" };

export default function ReportDetail() {
  const { id } = useParams();
  const [r, setR] = useState<Json>(null);
  const [status, setStatus] = useState("");
  const [msg, setMsg] = useState("");
  const [nearby, setNearby] = useState<Json[]>([]);
  const load = () => api.get(`/reports/${id}`).then((d) => {
    setR(d); setStatus(d.status);
    if (!d.cluster) api.get(`/nearby-clusters?lat=${d.lat}&lng=${d.lng}`).then(setNearby); else setNearby([]);
  });
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    await api.patch(`/reports/${id}`, { status });
    setMsg("상태를 변경했습니다."); load();
  }
  async function addTo(clusterId: number) {
    try { await api.post(`/clusters/${clusterId}/add-report`, { report_id: Number(id) }); setMsg("그룹에 추가했습니다."); load(); }
    catch (e) { setMsg((e as Error).message); }
  }
  if (!r) return <div className="p-8 text-slate-400">불러오는 중…</div>;
  const a = r.analysis;
  const mismatch = a && a.category !== r.category;

  return (
    <div className="space-y-4 p-6">
      <PageHeader back={{ to: "/admin/reports", label: "신고 목록" }} title={r.title}
        desc={`${r.receipt_code} · ${fmtDate(r.occurred_at)} 발생 · ${fmtDate(r.created_at)} 접수${r.is_synthetic ? " · 가상 데이터" : " · 시민 앱 접수"}`}
        right={
          <div className="flex items-center gap-2">
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-outline-v">
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
            </select>
            <button onClick={save} disabled={status === r.status} className="btn-primary disabled:opacity-40">상태 변경</button>
            {msg && <span className="text-xs font-semibold text-signal-600">{msg}</span>}
          </div>} />

      <div className="grid grid-cols-[1.2fr_1fr] gap-4">
        <div className="space-y-4">
          <Section title="신고 내용" icon={<MapPin size={16} className="text-navy-500" />}>
            <p className="text-[14px] leading-relaxed text-slate-700">{r.description}</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
              <div className="rounded-xl bg-surf-1 p-2.5"><div className="text-slate-400">시민이 고른 유형</div>
                <b className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: CATEGORY[r.category]?.color }} />{r.category_name}</b></div>
              <div className={`rounded-xl p-2.5 ${mismatch ? "bg-violet-50 ring-1 ring-violet-200" : "bg-surf-1"}`}><div className="flex items-center gap-1 text-slate-400"><Sparkles size={11} />AI 판단 유형</div>
                <b className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: CATEGORY[a?.category]?.color }} />{a?.category_name ?? "-"}</b>
                {mismatch && <div className="mt-0.5 text-[11px] text-violet-700">시민 선택과 다름 — 확인 필요</div>}</div>
              <div className="rounded-xl bg-surf-1 p-2.5"><div className="text-slate-400">처리 상태</div><span className={`chip mt-0.5 ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.name}</span></div>
            </div>
            <div className="mt-2 flex items-center gap-3 text-[12px] text-slate-500">
              <span className="flex items-center gap-1"><MapPin size={12} />{r.address}</span>
              <span className="flex items-center gap-1"><HeartHandshake size={12} />나도 겪었어요 {r.empathy_count}</span>
            </div>
          </Section>

          <Section title={`첨부 사진 ${r.images.length}장`} icon={<Camera size={16} className="text-slate-500" />}>
            {r.images.length ? (
              <div className="flex gap-3">{r.images.map((im: Json) => (
                <a key={im.url} href={im.url} target="_blank" rel="noreferrer" className="block">
                  <img src={im.url} className="h-36 w-36 rounded-xl object-cover ring-1 ring-outline-v" alt="" />
                  <div className="mt-1 text-[11px] text-slate-500">자동 가림 · 얼굴 {im.faces} · 번호판 {im.plates}</div>
                </a>))}
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl bg-surf-1 p-4 text-sm text-slate-400"><ImageOff size={18} /> 첨부된 사진이 없습니다.</div>
            )}
          </Section>

          {a && (
            <Section title="AI 구조화 결과" icon={<BrainCircuit size={16} className="text-navy-500" />}>
              <p className="text-[13px] text-slate-700">{a.extracted.summary}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {a.extracted.facility && <span className="chip bg-sky-50 text-sky-700">시설 · {a.extracted.facility}</span>}
                {a.extracted.symptoms?.map((s: string) => <span key={s} className="chip bg-surf-2 text-slate-600">증상 · {s}</span>)}
                {a.extracted.hazards?.map((h: string) => <span key={h} className="chip bg-red-50 text-red-700"><AlertTriangle size={10} />{h}</span>)}
                <span className="chip bg-orange-50 text-orange-700">위험 정도 · {SEV_KO[a.severity]}</span>
              </div>
              {a.extracted.uncertainty && <p className="mt-2 text-[12px] text-slate-500">불확실한 점: {a.extracted.uncertainty}</p>}
              <div className="mt-2 text-[11px] text-slate-400">구조화 {a.llm_model} · 임베딩 {a.embed_model}</div>
            </Section>
          )}
        </div>

        <div className="space-y-4">
          <div className="card overflow-hidden">
            <BaseMap center={[r.lat, r.lng]} zoom={17} style="Base" className="h-56 w-full" scrollWheelZoom={false}>
              <CircleMarker center={[r.lat, r.lng]} radius={9} pathOptions={{ color: "#fff", weight: 2, fillColor: CATEGORY[r.category]?.color, fillOpacity: 1 }}><Tooltip permanent direction="top">이 신고</Tooltip></CircleMarker>
            </BaseMap>
          </div>
          {r.cluster ? (
            <Link to={`/admin/clusters/${r.cluster.id}`} className="card flex items-center gap-3 p-4 hover:ring-navy-500/40">
              <div className="grid h-11 w-11 place-items-center rounded-xl text-white" style={{ background: riskLevel(r.cluster.risk_score).color }}><Radar size={20} /></div>
              <div className="min-w-0 flex-1"><div className="text-[11px] font-semibold text-slate-500">소속 이상징후 그룹 · 위험도 {Math.round(r.cluster.risk_score)}</div><div className="truncate font-bold text-on-surf">{r.cluster.title}</div></div>
              <ChevronRight className="text-slate-300" />
            </Link>
          ) : (
            <div className="card p-4">
              <div className="text-sm text-slate-500">이상징후 그룹에 연결되지 않은 단독 신고입니다.</div>
              {nearby.length > 0 && (
                <div className="mt-3 border-t border-surf-3 pt-3">
                  <div className="text-xs font-semibold text-slate-600">AI가 놓친 연결이라면 근처 그룹에 직접 추가할 수 있습니다</div>
                  <div className="mt-2 space-y-1.5">
                    {nearby.map((c) => (
                      <div key={c.id} className="flex items-center gap-2 rounded-lg bg-surf-1 px-2.5 py-2 text-[12.5px]">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: riskLevel(c.risk_score).color }} />
                        <span className="truncate font-semibold text-slate-700">{c.title}</span>
                        <span className="shrink-0 text-[11px] text-slate-400">{c.distance_m}m</span>
                        <button onClick={() => addTo(c.id)} className="ml-auto shrink-0 rounded-md bg-navy-800 px-2 py-1 text-[11px] font-bold text-white">그룹에 추가</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <Section title="AI 연관성 판단" icon={<Sparkles size={16} className="text-indigo-500" />} to={`/admin/ai?report=${r.id}`} toLabel="AI 분석결과">
            {r.pairs.length === 0 && <div className="text-sm text-slate-400">거리·시간·유형 조건을 만족하는 연결 후보가 없습니다.</div>}
            <div className="space-y-2">
              {r.pairs.slice(0, 5).map((p: Json) => (
                <Link key={p.other_id} to={`/admin/reports/${p.other_id}`} className="block rounded-xl bg-surf-1 p-2.5 text-[12px] hover:bg-surf-2">
                  <div className="flex items-center gap-1.5">
                    <span className={`chip ${VERDICT[p.verdict]?.cls ?? "bg-surf-2 text-slate-400"}`}>{VERDICT[p.verdict]?.name ?? "판단 전"}{p.confidence ? ` ${Math.round(p.confidence * 100)}%` : ""}</span>
                    <b className="truncate text-slate-800">{p.other_title}</b>
                  </div>
                  <div className="mt-1 text-slate-500">의미 {p.semantic_sim} · {p.distance_m}m · {hoursText(p.hours_apart)} · 규칙 점수 {p.rule_score.toFixed(2)}</div>
                  {p.reason && <Bullets text={p.reason} className="mt-1 leading-snug text-slate-700" />}
                </Link>
              ))}
            </div>
          </Section>

          <Section title="비슷한 신고 (반경 500m)" icon={<BrainCircuit size={16} className="text-slate-500" />}>
            <div className="space-y-1">
              {r.similar.map((s: Json) => (
                <Link key={s.id} to={`/admin/reports/${s.id}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] hover:bg-surf-1">
                  <span className="w-12 shrink-0 font-bold text-navy-700">{s.similarity.toFixed(2)}</span>
                  <span className="truncate text-slate-700">{s.title}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-slate-400">{s.distance_m}m · {hoursText(s.hours_apart)}</span>
                </Link>
              ))}
            </div>
          </Section>

          <Section title="처리 이력" icon={<ChevronRight size={16} className="text-slate-400" />}>
            <Timeline events={r.history.map((h: Json, i: number) => ({ ...h, id: i, label: { report_linked: "그룹 합류", report_unlinked: "연결 해제", report_status: "상태 변경" }[h.event as string] ?? h.event, report_title: r.title }))} />
          </Section>
        </div>
      </div>
    </div>
  );
}
