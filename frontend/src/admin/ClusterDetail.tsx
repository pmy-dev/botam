import { Fragment, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Circle, CircleMarker, Marker, Polyline, Tooltip } from "react-leaflet";
import L from "leaflet";
import {
  AlertCircle, ArrowLeft, Building2, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, History, Lightbulb, Link2, Link2Off, ListChecks, MapPin, Wrench,
  Merge, ShieldAlert, Sparkles, Split, Users, XCircle,
} from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, CLUSTER_STATUS, fmtDate, hoursText, riskLevel, STATUS } from "../lib/format";
import BaseMap from "../components/BaseMap";
import { Bullets, Section, TASK_STATUS, Timeline } from "../components/ui";

const numIcon = (n: number, color: string) =>
  L.divIcon({
    className: "num-icon",
    html: `<div style="background:${color};color:#fff;width:24px;height:24px;border-radius:999px;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3);display:grid;place-items:center;font:700 12px Pretendard">${n}</div>`,
    iconSize: [24, 24], iconAnchor: [12, 12],
  });

const FAC_COLOR: Record<string, string> = { storm_drain: "#0ea5e9", manhole: "#64748b", streetlight: "#f59e0b", cctv: "#8b5cf6" };

export default function ClusterDetail() {
  const { id } = useParams();
  const [c, setC] = useState<Json>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const nav = useNavigate();
  const [mergeOpen, setMergeOpen] = useState(false);
  const [cands, setCands] = useState<Json[]>([]);
  const [splitMode, setSplitMode] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  // 지도 번호를 누르면 아래 신고 표에서 해당 신고를 펼치고 그 위치로 이동
  function focusReport(rid: number) {
    setOpen(rid);
    setFlash(rid);
    requestAnimationFrame(() => document.getElementById(`report-row-${rid}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
    setTimeout(() => setFlash((f) => (f === rid ? null : f)), 1800);
  }
  const [more, setMore] = useState(false);
  const [allChecks, setAllChecks] = useState(false);
  const load = () => api.get(`/clusters/${id}`).then(setC);
  useEffect(() => { load(); setSplitMode(false); setPicked([]); setMergeOpen(false); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(action: string, report_id?: number) {
    setBusy(true);
    try {
      await api.post(`/clusters/${id}/actions`, { action, report_id });
      setMsg({ confirm: "연관을 인정했습니다.", false_positive: "오탐으로 처리했습니다.", resolve: "조치 완료로 기록했습니다.", unlink_report: "연결을 해제했습니다." }[action] ?? "");
      await load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  async function openMerge() {
    setMergeOpen(!mergeOpen); setSplitMode(false);
    if (!mergeOpen) { try { setCands(await api.get(`/clusters/${id}/merge-candidates`)); } catch (e) { setMsg((e as Error).message); } }
  }
  async function merge(targetId: number) {
    setBusy(true);
    try {
      const r = await api.post(`/clusters/${id}/merge`, { target_id: targetId, note: "같은 원인으로 판단" });
      setMsg("두 그룹을 병합했습니다."); setMergeOpen(false);
      if (r.cluster_id && String(r.cluster_id) !== id) nav(`/admin/clusters/${r.cluster_id}`); else await load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  async function split() {
    setBusy(true);
    try {
      const r = await api.post(`/clusters/${id}/split`, { report_ids: picked, note: "원인이 다른 신고로 판단" });
      setMsg(`선택한 신고 ${picked.length}건을 새 그룹 #${r.new_cluster_id ?? "-"}로 분리했습니다.`);
      setSplitMode(false); setPicked([]);
      if (r.cluster_id && String(r.cluster_id) !== id) nav(`/admin/clusters/${r.cluster_id}`); else await load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  async function requestCheck() {
    setBusy(true);
    try {
      const due = new Date(Date.now() + 2 * 86400000).toISOString();
      await api.post(`/clusters/${id}/tasks`, { department: c.suggested_agency, priority: c.risk_score >= 70 ? "high" : "normal", due_date: due });
      setMsg("현장 점검을 요청했습니다. 업무처리에서 담당자를 지정하세요.");
      await load();
    } finally { setBusy(false); }
  }

  if (!c) return <div className="p-8 text-slate-400">불러오는 중…</div>;
  const risk = riskLevel(c.risk_score);
  const st = CLUSTER_STATUS[c.status];
  const members = c.members.filter((m: Json) => !m.removed);
  const idx = Object.fromEntries(members.map((m: Json, i: number) => [m.id, i + 1]));
  const lines: [number, number][][] = [];
  members.forEach((m: Json) => m.edges.forEach((e: Json) => {
    const o = members.find((x: Json) => x.id === e.with);
    if (o && m.id < o.id) lines.push([[m.lat, m.lng], [o.lat, o.lng]]);
  }));
  const maxPts = Math.max(...c.risk_factors.map((f: Json) => f.points), 1);

  return (
    <div className="space-y-4 p-6">
      <Link to="/admin/clusters" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-navy-700"><ArrowLeft size={15} /> 이상징후 목록</Link>

      <div className="card flex items-center gap-5 p-5">
        <div className="grid h-[72px] w-[72px] shrink-0 place-items-center rounded-2xl text-white" style={{ background: risk.color }}>
          <div className="text-center leading-none"><div className="text-[26px] font-extrabold">{Math.round(c.risk_score)}</div><div className="mt-1 text-[11px] font-semibold">위험도 {risk.name}</div></div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={`chip ${st.cls}`}>{st.name}</span>
            <span className="chip bg-navy-50 text-navy-700"><Sparkles size={11} /> AI 잠재 문제 후보</span>
            <span className="text-xs text-slate-400">#{c.id} · {fmtDate(c.first_seen_at)} ~ {fmtDate(c.last_seen_at)}</span>
          </div>
          <h1 className="mt-1.5 text-[22px] font-extrabold tracking-tight text-on-surf">{c.title}</h1>
          <div className="mt-1 flex items-center gap-4 text-sm text-slate-500">
            <span className="flex items-center gap-1"><Users size={14} /> 연결된 신고 {members.length}건</span>
            <span className="flex items-center gap-1"><MapPin size={14} /> 반경 약 {Math.round(c.radius_m)}m</span>
            <span className="flex items-center gap-1"><Building2 size={14} /> 추천 담당 · {c.suggested_agency}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => act("confirm")} className="btn-ghost"><CheckCircle2 size={15} className="text-indigo-600" /> 연관 인정</button>
            <button disabled={busy} onClick={() => act("false_positive")} className="btn-ghost"><XCircle size={15} className="text-slate-500" /> 오탐 처리</button>
            <button disabled={busy} onClick={requestCheck} className="btn-primary"><ClipboardCheck size={15} /> 현장 점검 요청</button>
          </div>
          <div className="flex gap-2">
            <button disabled={busy} onClick={openMerge} className={`btn-ghost py-1.5 text-xs ${mergeOpen ? "ring-navy-500" : ""}`}><Merge size={14} /> 다른 그룹과 병합</button>
            <button disabled={busy || members.length < 3} onClick={() => { setSplitMode(!splitMode); setMergeOpen(false); setPicked([]); }}
              className={`btn-ghost py-1.5 text-xs ${splitMode ? "ring-navy-500" : ""}`} title={members.length < 3 ? "신고 3건 이상일 때 분리할 수 있습니다" : ""}><Split size={14} /> 그룹 분리</button>
          </div>
          {msg && <div className="text-xs font-semibold text-signal-600">{msg}</div>}
        </div>
      </div>

      {mergeOpen && (
        <div className="card p-4 ring-2 ring-navy-500/30">
          <div className="flex items-center gap-1.5 text-sm font-bold text-on-surf"><Merge size={15} /> 병합할 그룹 선택 <span className="font-normal text-slate-500">— 같은 원인이라고 판단되면 하나의 그룹으로 합칩니다 (반경 1.5km 이내, 가까운 순)</span></div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {cands.length === 0 && <div className="text-sm text-slate-400">근처에 병합할 수 있는 그룹이 없습니다.</div>}
            {cands.map((o) => (
              <div key={o.id} className="rounded-xl border border-outline-v p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <span className="h-2 w-2 rounded-full" style={{ background: riskLevel(o.risk_score).color }} />위험도 {Math.round(o.risk_score)} · 신고 {o.report_count}건 · {o.distance_m}m
                </div>
                <div className="mt-0.5 truncate text-[13px] font-bold text-slate-800">{o.title}</div>
                <div className="mt-2 flex gap-1.5">
                  <Link to={`/admin/clusters/${o.id}`} className="btn-ghost flex-1 py-1 text-[11px]">보기</Link>
                  <button disabled={busy} onClick={() => merge(o.id)} className="btn-primary flex-1 py-1 text-[11px]">이 그룹과 병합</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {splitMode && (
        <div className="card flex items-center gap-3 p-4 ring-2 ring-amber-400/40">
          <Split size={16} className="text-amber-600" />
          <div className="flex-1 text-sm text-slate-700">아래 신고 목록에서 <b>원인이 다른 신고</b>를 선택하세요. 선택한 신고는 새 그룹으로 분리됩니다. <span className="text-slate-400">({picked.length}건 선택)</span></div>
          <button onClick={() => { setSplitMode(false); setPicked([]); }} className="btn-ghost py-1.5 text-xs">취소</button>
          <button disabled={busy || picked.length === 0 || picked.length >= members.length} onClick={split} className="btn-primary py-1.5 text-xs disabled:opacity-40">선택한 {picked.length}건 분리</button>
        </div>
      )}

      <div className="grid grid-cols-[1.15fr_1fr] gap-4">
        <div className="card flex flex-col overflow-hidden">
          <BaseMap center={[c.lat, c.lng]} zoom={17} className="min-h-[430px] w-full flex-1" style="Base">
            <Circle center={[c.lat, c.lng]} radius={Math.max(c.radius_m, 40) + 25} pathOptions={{ color: risk.color, weight: 2, fillOpacity: 0.08, dashArray: "6 5" }} />
            {lines.map((l, i) => <Polyline key={i} positions={l} pathOptions={{ color: "#0f3d5c", weight: 2, opacity: 0.55, dashArray: "3 5" }} />)}
            {c.facilities.map((f: Json, i: number) => (
              <CircleMarker key={i} center={[f.lat, f.lng]} radius={5}
                pathOptions={{ color: "#fff", weight: 1.5, fillColor: FAC_COLOR[f.kind], fillOpacity: 1 }}>
                <Tooltip>{f.name} (가상) · {f.distance_m}m</Tooltip>
              </CircleMarker>
            ))}
            {members.map((m: Json) => (
              <Marker key={m.id} position={[m.lat, m.lng]} icon={numIcon(idx[m.id], CATEGORY[m.category]?.color)}
                eventHandlers={{ click: () => focusReport(m.id) }}>
                <Tooltip>{idx[m.id]}. {m.title} · 눌러서 신고 보기</Tooltip>
              </Marker>
            ))}
          </BaseMap>
          <FacilityLayerNote facilities={c.facilities} />
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sm font-bold text-navy-700"><Sparkles size={15} /> AI 분석 요약</div>
              <button onClick={() => setMore(!more)} className="text-[12px] font-semibold text-on-surf-v hover:text-navy-700">{more ? "간단히" : "자세히"}</button>
            </div>
            <div className="mt-3 space-y-2">
              {([["무슨 일인가요", c.summary, "bg-surf-2", <Sparkles key="s" size={14} className="text-navy-700" />],
                ["왜 생겼을까요", c.cause_hypothesis, "bg-sun-l", <Lightbulb key="l" size={14} className="text-[#a86a00]" />],
                ["무엇을 할까요", c.recommendation, "bg-teal-l", <ClipboardCheck key="c" size={14} className="text-teal-d" />]] as [string, string, string, JSX.Element][]).map(([k, v, bg, ic]) => (
                <div key={k} className={`flex gap-3 rounded-2xl px-4 py-3 ${bg}`}>
                  <div className="mt-0.5 shrink-0">{ic}</div>
                  <div className="min-w-0">
                    <div className="text-[12px] font-bold text-on-surf-v">{k}</div>
                    <Bullets text={v} max={more ? undefined : 2} className="mt-1 text-[14px] leading-snug text-on-surf" />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-start gap-1 text-[11px] text-on-surf-v"><AlertCircle size={12} className="mt-px shrink-0" /> AI가 제시한 후보입니다. 확정 전 현장 확인이 필요합니다.</p>
          </div>

          <div className="card p-5">
            <div className="flex items-center gap-1.5 text-sm font-bold text-on-surf"><ShieldAlert size={15} className="text-red-500" /> 위험도 산출 근거</div>
            <div className="mt-3 space-y-2">
              {c.risk_factors.map((f: Json) => (
                <div key={f.key} className="flex items-center gap-3 text-[13px]">
                  <div className="w-60 shrink-0 truncate text-on-surf" title={f.label}>{f.label}</div>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surf-2">
                    {!f.info && <div className="h-full rounded-full" style={{ width: `${(f.points / maxPts) * 100}%`, background: risk.color }} />}
                  </div>
                  <div className="w-10 text-right font-bold text-slate-700">{f.info ? "참고" : `+${f.points}`}</div>
                </div>
              ))}
            </div>
            {c.facilities.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-surf-3 pt-3">
                {c.facilities.slice(0, 3).map((f: Json, i: number) => (
                  <span key={i} className="chip bg-surf-2 text-slate-600">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: FAC_COLOR[f.kind] }} />{f.name} · {f.distance_m}m
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf"><Link2 size={16} /> 연결된 시민 신고 {members.length}건</h2>
          <span className="text-xs text-on-surf-v">행을 누르면 신고 원문과 AI 연결 근거를 볼 수 있습니다</span>
        </div>
        <table className="mt-3 w-full text-[13.5px]">
          <thead>
            <tr className="text-left text-[12px] text-on-surf-v">
              {splitMode && <th className="w-8" />}
              <th className="w-12 py-2 pl-2">번호</th><th className="w-28">유형</th><th>신고 제목</th><th className="w-28">발생</th>
              <th className="w-40">가장 강한 연결</th><th className="w-16 text-center">공감</th><th className="w-24">상태</th><th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {members.map((m: Json) => {
              const edges = m.edges.filter((e: Json) => idx[e.with]).sort((a: Json, b: Json) => (b.confidence ?? 0) - (a.confidence ?? 0));
              const top = edges[0]; const isOpen = open === m.id;
              return (
                <Fragment key={m.id}>
                  <tr id={`report-row-${m.id}`} onClick={() => setOpen(isOpen ? null : m.id)}
                    className={`cursor-pointer border-t border-surf-3 transition-colors duration-700 hover:bg-surf-1 ${flash === m.id ? "bg-sun-l" : picked.includes(m.id) ? "bg-amber-50" : isOpen ? "bg-surf-1" : ""}`}>
                    {splitMode && (
                      <td onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" checked={picked.includes(m.id)} className="h-4 w-4 accent-amber-600"
                          onChange={() => setPicked(picked.includes(m.id) ? picked.filter((x) => x !== m.id) : [...picked, m.id])} />
                      </td>
                    )}
                    <td className="py-3 pl-2"><span className="grid h-6 w-6 place-items-center rounded-full text-xs font-bold text-white" style={{ background: CATEGORY[m.category]?.color }}>{idx[m.id]}</span></td>
                    <td className="font-semibold" style={{ color: CATEGORY[m.category]?.color }}>{m.category_name}</td>
                    <td className="font-bold text-on-surf">{m.title}</td>
                    <td className="text-on-surf-v">{fmtDate(m.occurred_at)}</td>
                    <td>{top ? <span className="text-on-surf-v">↔ {idx[top.with]}번 · AI 연관 <b className="text-navy-800">{Math.round((top.confidence ?? 0) * 100)}%</b></span> : "-"}</td>
                    <td className="text-center text-on-surf-v">{m.empathy_count || "-"}</td>
                    <td><span className={`chip ${STATUS[m.status]?.cls}`}>{STATUS[m.status]?.name}</span></td>
                    <td><ChevronDown size={16} className={`text-on-surf-v transition ${isOpen ? "rotate-180" : ""}`} /></td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-surf-1">
                      <td colSpan={splitMode ? 9 : 8} className="px-4 pb-4 pt-1">
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <div className="text-[12px] font-bold text-on-surf-v">신고 원문 · {m.address?.replace("부산광역시 강서구 ", "")}</div>
                            <p className="mt-1 leading-relaxed text-on-surf">{m.description}</p>
                            {m.ai && (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {m.ai.facility && <span className="chip bg-sky-50 text-sky-700">시설 · {m.ai.facility}</span>}
                                {m.ai.hazards.slice(0, 2).map((h: string) => <span key={h} className="chip bg-red-50 text-red-700">위험 · {h}</span>)}
                              </div>
                            )}
                            <button disabled={busy} onClick={() => act("unlink_report", m.id)} className="mt-3 flex items-center gap-1 text-[12px] font-semibold text-on-surf-v hover:text-red-600">
                              <Link2Off size={12} /> 이 신고를 그룹에서 빼기
                            </button>
                          </div>
                          <div className="space-y-1.5">
                            <div className="text-[12px] font-bold text-on-surf-v">AI 연결 근거</div>
                            {edges.slice(0, 2).map((e: Json) => (
                              <div key={e.with} className="rounded-xl bg-white px-3 py-2 text-[12.5px] ring-1 ring-outline-v">
                                <div className="flex flex-wrap gap-x-2.5 text-on-surf-v">
                                  <b className="text-on-surf">↔ {idx[e.with]}번</b><span>{e.distance_m}m</span><span>{hoursText(e.hours_apart)}</span>
                                  <b className="text-navy-800">AI 연관 {Math.round((e.confidence ?? 0) * 100)}%</b>
                                </div>
                                {e.reason && <Bullets text={e.reason} className="mt-1 leading-snug text-on-surf" />}
                              </div>
                            ))}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Section title="대응권고 · 현장 점검 항목" icon={<ListChecks size={16} className="text-emerald-600" />} to="/admin/response" toLabel="대응권고">
          <ul className="space-y-1 text-[13px] text-slate-700">
            {(allChecks ? c.check_items : c.check_items.slice(0, 5)).map((i: string) => <li key={i} className="flex gap-1.5"><span className="text-slate-400">☐</span>{i}</li>)}
          </ul>
          {c.check_items.length > 5 && <button onClick={() => setAllChecks(!allChecks)} className="mt-2 text-[12px] font-semibold text-navy-700">{allChecks ? "접기" : `외 ${c.check_items.length - 5}개 더 보기`}</button>}
        </Section>
        <Section title="업무처리" icon={<Wrench size={16} className="text-orange-500" />} to="/admin/tasks" toLabel="업무 목록">
          {c.tasks.length === 0 ? (
            <div className="space-y-2">
              <p className="text-sm text-slate-500">아직 현장 점검 업무가 없습니다.</p>
              <button disabled={busy} onClick={requestCheck} className="btn-primary w-full"><ClipboardCheck size={15} /> 현장 점검 요청</button>
            </div>
          ) : c.tasks.map((t: Json) => (
            <Link key={t.id} to={`/admin/tasks/${t.id}`} className="mb-2 block rounded-xl bg-surf-1 p-3 hover:bg-surf-2">
              <div className="flex items-center gap-1.5"><span className={`chip ${TASK_STATUS[t.status].cls}`}>{TASK_STATUS[t.status].name}</span><b className="text-[13px] text-slate-800">업무 #{t.id}</b><ChevronRight size={14} className="ml-auto text-slate-400" /></div>
              <div className="mt-1 text-[12px] text-slate-500">{t.assignee ?? "담당자 미지정"} · 기한 {fmtDate(t.due_date, false)}</div>
              <div className="text-[12px] text-slate-500">점검 항목 {t.checklist.filter((x: Json) => x.done).length}/{t.checklist.length}</div>
              {t.result_note && <div className="mt-1 text-[12px] text-slate-600">{t.result_note}</div>}
            </Link>
          ))}
        </Section>
        <Section title="분석이력" icon={<History size={16} className="text-slate-500" />} to={`/admin/history`} toLabel="전체 이력">
          <Timeline events={[...c.history].reverse().slice(0, 4)} />
        </Section>
      </div>
    </div>
  );
}

function FacilityLayerNote({ facilities }: { facilities: Json[] }) {
  return (
    <div className="flex items-center justify-between border-t border-surf-3 px-4 py-2.5 text-[11px] text-slate-500">
      <span>번호 = 연결된 신고 (누르면 아래 신고로 이동) · 점선 = AI가 인정한 연결</span>
      <span>반경 내 시설물 {facilities.length}개 (가상 시설물 레이어)</span>
    </div>
  );
}
