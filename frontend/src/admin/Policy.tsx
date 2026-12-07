import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { ArrowLeft, Building2, Check, ChevronRight, Coins, FileBarChart2, Printer, RefreshCw, SearchX, Sparkles, Target } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, fmtDate, riskLevel } from "../lib/format";

const PRI: Record<string, string> = { 상: "bg-red-600", 중: "bg-orange-500", 하: "bg-yellow-500" };
const NAME_TO_CODE = Object.fromEntries(Object.entries(CATEGORY).map(([k, v]) => [v.name, k]));
const CHECK_KEY = "policy-checks";

const dept = (d: string) => `/admin/response?dept=${encodeURIComponent(d)}`;
/** 제안·데이터 항목의 낱말로 처리할 수 있는 화면을 고른다 (규칙 기반) */
const ROUTES: [RegExp, { label: string; to: string }[]][] = [
  [/배수|침수|빗물받이|준설|하수|우수/, [{ label: "디지털트윈 시뮬레이션 · 집중호우", to: "/admin/simulation" }, { label: "대응권고 · 도로·하수 담당 부서", to: dept("도로·하수 담당 부서") }]],
  [/공사장|세륜|토사|임시보행|임시점용|야간·주말|작업/, [{ label: "디지털트윈 시뮬레이션 · 교통(공사)", to: "/admin/simulation?scenario=traffic" }, { label: "대응권고 · 공사장 관리 담당 부서", to: dept("공사장 관리 담당 부서") }]],
  [/횡단보도|보도블록|보도|보행|통학/, [{ label: "대응권고 · 도로(보도) 담당 부서", to: dept("도로(보도) 담당 부서") }, { label: "위험도 순위", to: "/admin/risk" }]],
  [/주정차|신호|교통/, [{ label: "대응권고 · 교통 담당 부서", to: dept("교통 담당 부서") }]],
  [/가로등|조명|전기|정류장|소등/, [{ label: "대응권고 · 가로등 담당 부서", to: dept("가로등 담당 부서") }]],
  [/쓰레기|악취|청소|생활환경|방치/, [{ label: "대응권고 · 청소·자원순환 담당 부서", to: dept("청소·자원순환 담당 부서") }]],
  [/위치|분포|구간별|공간/, [{ label: "지도관제 · 위치별 분포", to: "/admin/map" }]],
  [/일정|시간대|강우|기상/, [{ label: "디지털트윈 시뮬레이션", to: "/admin/simulation" }]],
  [/지연|처리 완료율|처리율/, [{ label: "업무처리 · 처리 현황", to: "/admin/tasks" }, { label: "부산 민원 동향 · 처리 기간", to: "/admin/busan" }]],
  [/정비 전후|효과|재발|추적/, [{ label: "분석이력 · 처리 전후 기록", to: "/admin/history" }, { label: "이상징후 관리", to: "/admin/clusters" }]],
  [/소유|책임|관리주체|사업시행자/, [{ label: "연계·보안 · 시설물 대장 연계", to: "/admin/security" }, { label: "대응권고 · 시설 관리주체 확인", to: dept("시설 관리주체 확인 필요 (구청 / 사업시행자)") }]],
];
function routesFor(text: string) {
  const out: { label: string; to: string }[] = [];
  for (const [re, rs] of ROUTES) if (re.test(text)) rs.forEach((r) => { if (!out.some((o) => o.to === r.to)) out.push(r); });
  return out.length ? out.slice(0, 3) : [{ label: "이상징후 관리", to: "/admin/clusters" }];
}

function useReport() {
  const [r, setR] = useState<Json>(undefined);
  useEffect(() => { api.get("/policy/report").then(setR); }, []);
  return [r, setR] as const;
}

/** 정책 수요 리포트: 핵심 발견은 우선순위·제목만, 제안·데이터는 체크 후 확인 */
export default function Policy() {
  const [r, setR] = useReport();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [checks, setChecks] = useState<{ b: number[]; g: number[] }>(() => JSON.parse(sessionStorage.getItem(CHECK_KEY) || '{"b":[],"g":[]}'));
  const nav = useNavigate();
  useEffect(() => { sessionStorage.setItem(CHECK_KEY, JSON.stringify(checks)); }, [checks]);

  async function regenerate() {
    setBusy(true); setErr("");
    try { setR(await api.post("/policy/report?days=60")); setChecks({ b: [], g: [] }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const toggle = (k: "b" | "g", i: number) => setChecks({ ...checks, [k]: checks[k].includes(i) ? checks[k].filter((x) => x !== i) : [...checks[k], i] });

  if (r === undefined) return <div className="p-8 text-on-surf-v">불러오는 중…</div>;
  const c = r?.content;
  const cats = r ? Object.entries(r.stats["유형별 신고"]).map(([name, count]) => ({ name, count, code: NAME_TO_CODE[name] })) : [];
  const n = checks.b.length + checks.g.length;

  return (
    <div className="space-y-4 p-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-on-surf">정책 수요 리포트</h1>
          <p className="mt-0.5 text-sm text-on-surf-v">반복·구조적 도시문제를 정책·예산·정비 사업 수요로 정리합니다. 항목을 누르면 상세 내용으로 이동합니다.</p>
        </div>
        <div className="flex gap-2">
          {r && <Link to="/admin/policy/print" className="btn-primary"><Printer size={15} /> 보고서 인쇄 · PDF</Link>}
          <button onClick={regenerate} disabled={busy} className="btn-ghost"><RefreshCw size={15} className={busy ? "animate-spin" : ""} /> {r ? "다시 생성" : "리포트 생성"}</button>
        </div>
      </div>
      {err && <div className="text-sm text-red-600">{err}</div>}
      {!r && <div className="card p-8 text-center text-on-surf-v">아직 생성된 리포트가 없습니다.</div>}

      {r && (
        <div className="grid grid-cols-[1fr_340px] gap-4">
          <div className="space-y-4">
            <div className="card bg-gradient-to-br from-navy-800 to-navy-900 p-6 text-white ring-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-signal-300"><FileBarChart2 size={14} /> {r.stats["기간"]} · 부산 에코델타시티</div>
              <p className="mt-2 text-[24px] font-extrabold leading-snug tracking-tight">{c.headline}</p>
              <div className="mt-4 grid grid-cols-4 gap-3 text-center">
                {[["전체 신고", `${r.stats["전체 신고"]}건`], ["클러스터로 묶인 신고", `${r.stats["클러스터로 묶인 신고"]}건`],
                  ["잠재 문제 클러스터", `${r.stats["잠재 문제 클러스터"].length}개`], ["처리 완료율", `${r.stats["처리 완료율(%)"]}%`]].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-white/10 p-2.5"><div className="text-[11px] text-navy-100">{k}</div><div className="text-lg font-extrabold">{v}</div></div>
                ))}
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="px-5 pb-2 pt-4 text-[15px] font-bold text-on-surf">핵심 발견 {c.key_findings.length}건</div>
              {c.key_findings.map((f: Json, i: number) => (
                <Link key={i} to={`/admin/policy/finding/${i}`} className="group flex items-center gap-3 border-t border-surf-3 px-5 py-3.5 transition hover:bg-surf-1">
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[13px] font-extrabold text-white ${PRI[f.priority]}`}>{f.priority}</span>
                  <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-on-surf">{f.title}</span>
                  <ChevronRight size={18} className="shrink-0 text-on-surf-v group-hover:text-navy-800" />
                </Link>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="card p-4">
              <h2 className="text-[15px] font-bold text-on-surf">유형별 신고</h2>
              <div className="mt-2 h-56">
                <ResponsiveContainer>
                  <BarChart data={cats} layout="vertical" margin={{ left: 4, right: 12 }}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" width={92} tick={{ fontSize: 11, fill: "#475569" }} tickLine={false} axisLine={false} />
                    <Bar dataKey="count" barSize={10} radius={[0, 4, 4, 0]}>{cats.map((x) => <Cell key={x.name} fill={CATEGORY[x.code]?.color ?? "#94a3b8"} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-4">
              <CheckList title="예산·정비 사업 제안" icon={<Coins size={16} className="text-amber-600" />} items={c.budget_suggestions} titles={c.budget_titles} picked={checks.b} onToggle={(i) => toggle("b", i)} />
              <div className="my-4 border-t border-surf-3" />
              <CheckList title="추가로 필요한 데이터" icon={<SearchX size={16} className="text-on-surf-v" />} items={c.data_gaps} titles={c.data_gap_titles} picked={checks.g} onToggle={(i) => toggle("g", i)} />
              <button disabled={n === 0} onClick={() => nav(`/admin/policy/actions?b=${checks.b.join(",")}&g=${checks.g.join(",")}`)}
                className="btn-primary mt-4 w-full disabled:opacity-40"><Check size={15} /> 확인 · 선택한 {n}건 처리하기</button>
              {n === 0 && <p className="mt-1.5 text-center text-[11.5px] text-on-surf-v">처리할 항목을 체크하세요</p>}
            </div>
            <div className="text-[11px] leading-relaxed text-on-surf-v">
              생성 {fmtDate(r.created_at)} · {r.llm_model}<br />제공된 통계만 근거로 AI가 작성했으며, 정책 결정 전 담당자 검토가 필요합니다.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 긴 문장은 짧은 제목으로 보여 주고 전체 문장은 툴팁·처리 화면에서 본다 (제목이 없던 옛 리포트는 첫 쉼표 앞까지) */
const short = (s: string, t?: string) => t || s.split(/[,，]|s+및s+/)[0].replace(/(이|가|을|를)?s*(필요|필요함|필요합니다).?$/, "").trim();

function CheckList({ title, icon, items, titles, picked, onToggle }: { title: string; icon: React.ReactNode; items: string[]; titles?: string[]; picked: number[]; onToggle: (i: number) => void }) {
  return (
    <div>
      <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf">{icon} {title}</h2>
      <div className="mt-2 space-y-1.5">
        {items.map((s, i) => (
          <label key={i} title={s} className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold leading-snug transition ${picked.includes(i) ? "bg-sc text-on-sc" : "bg-surf-1 text-on-surf hover:bg-surf-2"}`}>
            <input type="checkbox" checked={picked.includes(i)} onChange={() => onToggle(i)} className="h-4 w-4 shrink-0 accent-navy-800" />
            <span>{short(s, titles?.[i])}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** 핵심 발견 상세 */
export function PolicyFinding() {
  const { idx } = useParams();
  const [r] = useReport();
  const [clusters, setClusters] = useState<Json[]>([]);
  useEffect(() => { api.get("/clusters").then(setClusters); }, []);
  if (r === undefined) return <div className="p-8 text-on-surf-v">불러오는 중…</div>;
  const f = r?.content?.key_findings?.[Number(idx)];
  if (!f) return <div className="p-8 text-on-surf-v">항목을 찾을 수 없습니다. <Link to="/admin/policy" className="font-bold text-navy-800">목록으로</Link></div>;
  const quoted = [...f.evidence.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  // AI가 이상징후 제목을 다시 쓰면 리포트 속 이름과 조금 달라질 수 있어, 낱말이 절반 이상 겹치면 같은 것으로 본다
  const STOP = new Set(["의심", "인근", "및", "앞", "이상"]);
  const grams = (t: string) => new Set(t.split(/[·\s]+/).filter((w) => w && !STOP.has(w)).flatMap((w) => w.length > 2 ? [...Array(w.length - 1)].map((_, k) => w.slice(k, k + 2)) : [w]));
  const score = (a: string, b: string) => { const A = grams(a), B = grams(b); return [...A].filter((w) => B.has(w)).length / Math.max(1, Math.min(A.size, B.size)); };
  const related = [...new Map(quoted.map((q) => {
    const best = clusters.map((c) => ({ c, s: c.title === q ? 1 : score(c.title, q) })).sort((x, y) => y.s - x.s)[0];
    return best && best.s >= 0.5 ? [best.c.id, best.c] : null;
  }).filter((x): x is [number, Json] => !!x)).values()];
  return (
    <div className="space-y-4 p-6">
      <Link to="/admin/policy" className="inline-flex items-center gap-1 text-sm font-semibold text-on-surf-v hover:text-navy-800"><ArrowLeft size={15} /> 정책 수요 리포트</Link>
      <div className="card flex items-start gap-4 p-6">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[17px] font-extrabold text-white ${PRI[f.priority]}`}>{f.priority}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-bold text-navy-800">핵심 발견 {Number(idx) + 1} · {r.stats["기간"]}</div>
          <h1 className="mt-1 text-[22px] font-extrabold leading-snug text-on-surf">{f.title}</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-on-surf-v">{f.evidence}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="card p-5">
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-navy-800"><Target size={15} /> 정책 수요</div>
          <p className="mt-2 text-[15px] leading-relaxed text-on-surf">{f.policy_need}</p>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-teal-d"><Sparkles size={15} /> 제안 조치</div>
          <p className="mt-2 text-[15px] leading-relaxed text-on-surf">{f.suggested_action}</p>
        </div>
      </div>
      <div className="grid grid-cols-[1fr_360px] gap-4">
        <div className="card p-5">
          <div className="text-[13px] font-bold text-on-surf">근거가 된 이상징후 {related.length}개</div>
          <div className="mt-2 space-y-2">
            {related.length === 0 && <div className="text-[13px] text-on-surf-v">리포트 문장에서 이상징후를 찾지 못했습니다.</div>}
            {related.map((c) => (
              <Link key={c.id} to={`/admin/clusters/${c.id}`} className="flex items-center gap-3 rounded-xl bg-surf-1 p-3 hover:bg-surf-2">
                <span className="grid h-9 w-10 place-items-center rounded-lg text-[14px] font-extrabold text-white" style={{ background: riskLevel(c.risk_score).color }}>{Math.round(c.risk_score)}</span>
                <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-on-surf">{c.title}</span>
                <span className="text-[12px] text-on-surf-v">신고 {c.report_count}건</span>
                <ChevronRight size={15} className="text-on-surf-v" />
              </Link>
            ))}
          </div>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-on-surf"><Building2 size={15} /> 담당 부서</div>
          <div className="mt-1 text-[17px] font-extrabold text-on-surf">{f.department}</div>
          <div className="mt-3 grid gap-2">
            <Link to={dept(f.department)} className="btn-primary">이 부서 대응권고 보기 <ChevronRight size={15} /></Link>
            <Link to={`/admin/tasks?dept=${encodeURIComponent(f.department)}`} className="btn-ghost">이 부서 업무 목록</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 체크한 제안·데이터 항목을 처리할 화면으로 연결 */
export function PolicyActions() {
  const [sp] = useSearchParams();
  const [r] = useReport();
  if (r === undefined) return <div className="p-8 text-on-surf-v">불러오는 중…</div>;
  const parse = (k: string) => (sp.get(k) || "").split(",").filter(Boolean).map(Number);
  const c = r?.content;
  const groups = [
    { title: "예산·정비 사업 제안", icon: <Coins size={16} className="text-amber-600" />, items: parse("b").map((i) => c?.budget_suggestions?.[i]).filter(Boolean) as string[], titles: parse("b").map((i) => short(c?.budget_suggestions?.[i] ?? "", c?.budget_titles?.[i])) },
    { title: "추가로 필요한 데이터", icon: <SearchX size={16} className="text-on-surf-v" />, items: parse("g").map((i) => c?.data_gaps?.[i]).filter(Boolean) as string[], titles: parse("g").map((i) => short(c?.data_gaps?.[i] ?? "", c?.data_gap_titles?.[i])) },
  ];
  return (
    <div className="space-y-4 p-6">
      <Link to="/admin/policy" className="inline-flex items-center gap-1 text-sm font-semibold text-on-surf-v hover:text-navy-800"><ArrowLeft size={15} /> 정책 수요 리포트 (체크 유지)</Link>
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-on-surf">선택 항목 처리</h1>
        <p className="mt-0.5 text-sm text-on-surf-v">체크한 항목마다 처리할 수 있는 화면을 연결했습니다. 버튼을 누르면 해당 화면으로 이동합니다.</p>
      </div>
      {groups.map((g) => g.items.length > 0 && (
        <div key={g.title} className="card p-5">
          <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-on-surf">{g.icon} {g.title} {g.items.length}건</h2>
          <div className="mt-3 space-y-2.5">
            {g.items.map((s, i) => (
              <div key={i} className="rounded-xl bg-surf-1 p-4">
                <b className="text-[15px] text-on-surf">{g.titles[i]}</b>
                <p className="mt-0.5 text-[13px] leading-relaxed text-on-surf-v">{s}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {routesFor(s).map((rt) => <Link key={rt.to} to={rt.to} className="btn-primary py-1.5 text-[12.5px]">{rt.label} <ChevronRight size={13} /></Link>)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      {groups.every((g) => g.items.length === 0) && <div className="card p-6 text-on-surf-v">선택한 항목이 없습니다.</div>}
    </div>
  );
}

const STATUS_NAME: Record<string, string> = { candidate: "검토 필요", confirmed: "연관 인정", resolved: "조치 완료", false_positive: "오탐" };

/** 보고용 인쇄 화면: 리포트 전체를 문서 형태로 펼친다 (브라우저 인쇄 → PDF 저장) */
export function PolicyPrint() {
  const [r] = useReport();
  if (r === undefined) return <div className="p-8 text-on-surf-v">불러오는 중…</div>;
  if (!r) return <div className="p-8 text-on-surf-v">생성된 리포트가 없습니다.</div>;
  const c = r.content, st = r.stats;
  const base = st["부산시 전체 민원 기준선(공공데이터)"];
  const H = ({ n, children }: { n: number; children: React.ReactNode }) => (
    <h2 className="mt-7 break-after-avoid border-b-2 border-navy-800 pb-1 text-[16px] font-extrabold text-navy-900">{n}. {children}</h2>
  );
  return (
    <div className="p-6 print:p-0">
      <div className="mx-auto mb-4 flex max-w-[820px] items-center gap-2 print:hidden">
        <Link to="/admin/policy" className="inline-flex items-center gap-1 text-sm font-semibold text-on-surf-v hover:text-navy-800"><ArrowLeft size={15} /> 정책 수요 리포트</Link>
        <span className="ml-auto text-[12px] text-on-surf-v">인쇄 창에서 'PDF로 저장'을 고르면 파일로 받을 수 있습니다.</span>
        <button onClick={() => window.print()} className="btn-primary"><Printer size={15} /> 인쇄 · PDF 저장</button>
      </div>
      <article className="policy-doc mx-auto max-w-[820px] bg-white px-14 py-12 text-[13px] leading-relaxed text-on-surf shadow-sm print:max-w-none print:px-0 print:py-0 print:shadow-none">
        <header className="border-b border-outline-v pb-4">
          <div className="text-[11px] font-bold tracking-wide text-navy-800">CITY SIGNAL AI · 부산 에코델타시티 · 정책 수요 리포트</div>
          <h1 className="mt-1 text-[24px] font-extrabold leading-tight">{c.headline_full ?? c.headline}</h1>
          <div className="mt-2 flex flex-wrap gap-x-4 text-[11.5px] text-on-surf-v">
            <span>분석 기간 {st["기간"]}</span><span>작성 {fmtDate(r.created_at)}</span><span>작성 모델 {r.llm_model}</span><span>시연용 가상 데이터</span>
          </div>
        </header>

        <H n={1}>요약 통계</H>
        <table className="mt-2 w-full border-collapse text-[12.5px]">
          <tbody>
            {[["전체 신고", `${st["전체 신고"]}건`], ["이상징후로 묶인 신고", `${st["클러스터로 묶인 신고"]}건`],
              ["잠재 문제 이상징후", `${st["잠재 문제 클러스터"].length}개`], ["처리 완료율", `${st["처리 완료율(%)"]}%`],
              ["'나도 겪었어요' 공감", `${st["공감('나도 겪었어요') 합계"]}건`]].map(([k, v]) => (
              <tr key={k} className="border-b border-surf-3"><th className="w-48 bg-surf-1 px-3 py-1.5 text-left font-semibold">{k}</th><td className="px-3 py-1.5">{v}</td></tr>
            ))}
            {base && <tr className="border-b border-surf-3"><th className="bg-surf-1 px-3 py-1.5 text-left font-semibold">부산시 민원 기준선</th>
              <td className="px-3 py-1.5">{base["기준월"]} 통합민원 {base["통합민원"].toLocaleString()}건 · 국민신문고 평균 처리 {base["국민신문고 평균 처리일수"]}일 · 7일 초과 {base["7일 초과 처리 비중(%)"]}% (공공데이터)</td></tr>}
          </tbody>
        </table>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-on-surf-v">
          유형별: {Object.entries(st["유형별 신고"]).map(([k, v]) => <span key={k}>{k} {String(v)}</span>)}
        </div>

        <H n={2}>핵심 발견</H>
        {c.key_findings.map((f: Json, i: number) => (
          <section key={i} className="mt-3 break-inside-avoid rounded-lg border border-outline-v p-4">
            <div className="flex items-center gap-2">
              <span className={`grid h-6 w-6 place-items-center rounded text-[12px] font-extrabold text-white ${PRI[f.priority]}`}>{f.priority}</span>
              <b className="text-[14.5px]">{i + 1}. {f.title}</b>
              <span className="ml-auto text-[11.5px] text-on-surf-v">담당 {f.department}</span>
            </div>
            <dl className="mt-2 divide-y divide-outline-v border-t border-outline-v">
              {[["근거", f.evidence], ["정책 수요", f.policy_need], ["제안 조치", f.suggested_action]].map(([k, v]) => (
                <div key={k} className="grid grid-cols-[72px_1fr] gap-x-3 py-2"><dt className="font-bold text-on-surf-v">{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          </section>
        ))}

        <H n={3}>예산·정비 사업 제안</H>
        <ol className="mt-2 list-decimal space-y-1 pl-5">{c.budget_suggestions.map((s: string, i: number) => <li key={i}>{s}</li>)}</ol>

        <H n={4}>추가로 필요한 데이터</H>
        <ol className="mt-2 list-decimal space-y-1 pl-5">{c.data_gaps.map((s: string, i: number) => <li key={i}>{s}</li>)}</ol>

        <H n={5}>참고 · 잠재 문제 이상징후</H>
        <table className="mt-2 w-full border-collapse text-[12px]">
          <thead><tr className="bg-surf-1 text-left"><th className="px-2 py-1.5">제목</th><th className="px-2 py-1.5 text-right">신고</th><th className="px-2 py-1.5 text-right">위험도</th><th className="px-2 py-1.5">상태</th></tr></thead>
          <tbody>
            {st["잠재 문제 클러스터"].map((x: Json, i: number) => (
              <tr key={i} className="break-inside-avoid border-b border-surf-3"><td className="px-2 py-1.5">{x["제목"]}</td><td className="px-2 py-1.5 text-right">{x["신고수"]}건</td>
                <td className="px-2 py-1.5 text-right">{Math.round(x["위험도"])}</td><td className="px-2 py-1.5">{STATUS_NAME[x["상태"]] ?? x["상태"]}</td></tr>
            ))}
          </tbody>
        </table>

        <footer className="mt-8 border-t border-outline-v pt-3 text-[11px] text-on-surf-v">
          이 리포트는 CITY SIGNAL AI가 집계 통계만 근거로 작성한 초안입니다. 개인정보는 포함하지 않으며, 정책·예산 결정 전에 담당 부서 검토가 필요합니다.
        </footer>
      </article>
    </div>
  );
}
