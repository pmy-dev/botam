import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Circle, CircleMarker, Marker, Tooltip } from "react-leaflet";
import L from "leaflet";
import { ArrowLeft, Check } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY } from "../lib/format";
import BaseMap from "../components/BaseMap";
import { Bullets } from "../components/ui";

const FAC: Record<string, [string, string]> = { storm_drain: ["#2563eb", "빗물받이"], manhole: ["#475569", "맨홀"], streetlight: ["#d97706", "가로등"], cctv: ["#7c3aed", "CCTV"] };
/** 신고 지점 번호 표시 */
const numIcon = (n: number, color: string) => L.divIcon({
  className: "", iconSize: [26, 26], iconAnchor: [13, 13],
  html: `<div style="width:26px;height:26px;border-radius:50%;background:${color};color:#fff;border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:grid;place-items:center;font:800 12px/1 Pretendard,sans-serif">${n}</div>`,
});
const hm = (s: string) => { const d = new Date(s); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const md = (s?: string | null) => { if (!s) return ""; const d = new Date(s); return `${d.getMonth() + 1}/${d.getDate()}`; };

/** 진행 단계: AI 발견 → 담당 부서 확인 → 현장 점검 → 조치 완료 */
function stepOf(x: Json) {
  if (x.status === "resolved" || x.task?.status === "done") return 4; // 모든 단계 완료
  if (x.task && ["assigned", "in_progress"].includes(x.task.status)) return 2;
  if (x.status === "confirmed" || x.task) return 1;
  return 0;
}

/** AI가 찾은 숨은 문제 상세 (시민용) */
export default function CitizenIssue() {
  const { id } = useParams();
  const [x, setX] = useState<Json>(undefined);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { api.get(`/public/issues/${id}`).then(setX).catch(() => setX(null)); }, [id]);
  if (x === undefined) return <div className="flex-1 p-8 text-center text-[13px] text-mute">불러오는 중…</div>;
  if (x === null) return <div className="flex-1 p-8 text-center text-[13px] text-mute">찾을 수 없는 문제예요. <Link to="/citizen/stats/issues" className="font-bold text-teal-d">목록으로</Link></div>;
  const step = stepOf(x);
  const STEPS = [
    ["AI가 발견", `신고 ${x.reports}건을 하나로 묶음`],
    ["담당 부서 확인", x.department ?? "담당 부서 배정 중"],
    ["현장 점검", x.task?.due_date ? `${md(x.task.due_date)}까지 점검 예정` : "점검 일정 잡는 중"],
    ["조치 완료", x.task?.completed_at ? `${md(x.task.completed_at)} 정비 완료` : "정비가 끝나면 알려 드려요"],
  ];
  const cat = x.categories[0]?.key ?? "other";

  return (
    <div className="flex-1 px-5 pb-10 pt-6">
      <Link to="/citizen/stats/issues" className="inline-flex items-center gap-1 text-[13px] font-bold text-mute"><ArrowLeft size={16} /> 숨은 문제 목록</Link>
      <div className="mt-3 flex items-center gap-2">
        <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-[22px] ring-1 ring-warm-line">{CATEGORY[cat]?.emoji ?? "📌"}</span>
        <h1 ref={head} className="text-[21px] font-extrabold leading-snug text-ink">{x.title}</h1>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[["묶인 신고", `${x.reports}건`], ["나도 겪었어요", `${x.empathy}회`], ["기간", `${md(x.first_seen_at)}~${md(x.last_seen_at)}`]].map(([l, v]) => (
          <div key={l} className="rounded-2xl bg-white px-1 py-2.5 ring-1 ring-warm-line"><b className="text-[17px] text-ink">{v}</b><div className="text-[11.5px] text-mute">{l}</div></div>
        ))}
      </div>

      <section className="mt-3 rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
        <h2 className="font-extrabold text-ink">어떻게 처리되고 있나요?</h2>
        <ol className="mt-3">
          {STEPS.map(([t, d], i) => (
            <li key={t} aria-current={i === step ? "step" : undefined} className="relative flex gap-3 pb-4 last:pb-0">
              {i < STEPS.length - 1 && <span aria-hidden="true" className={`absolute left-[13px] top-7 h-[calc(100%-24px)] w-0.5 ${i < step ? "bg-teal" : "bg-warm-line"}`} />}
              <span className={`relative grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-extrabold ${i < step ? "bg-teal text-white" : i === step ? "bg-teal-l text-teal-d ring-2 ring-teal" : "bg-warm text-mute"}`}>
                {i < step ? <Check size={14} aria-hidden="true" /> : i + 1}
              </span>
              <div className="pt-0.5">
                <div className={`text-[14px] font-extrabold ${i <= step ? "text-ink" : "text-mute"}`}>{t}{(i === step || (step === 4 && i === 3)) && <span className="ml-1.5 rounded-full bg-teal-l px-2 py-0.5 text-[11px] text-teal-d">{step === 4 ? "완료" : "지금 단계"}</span>}</div>
                <div className="text-[12.5px] text-mute">{d}</div>
              </div>
            </li>
          ))}
        </ol>
        {x.task?.reply && <p className="mt-3 rounded-xl bg-teal-l p-3 text-[13px] leading-relaxed text-teal-d"><b>담당 부서 회신</b><br />{x.task.reply}</p>}
      </section>

      {x.summary && (
        <section className="mt-3 rounded-[22px] bg-sun-l p-4">
          <h2 className="font-extrabold text-ink">AI가 본 내용</h2>
          <Bullets text={x.summary} className="mt-2 text-[13.5px] leading-snug text-[#4d3f1f]" />
        </section>
      )}

      <section className="mt-3 overflow-hidden rounded-[22px] bg-white ring-1 ring-warm-line">
        <h2 className="px-4 pt-4 font-extrabold text-ink">어디에서 생겼나요?</h2>
        <p className="px-4 text-[12px] text-mute">번호는 신고가 들어온 순서예요. 점을 누르면 자세히 보여요.</p>
        <BaseMap center={[x.lat, x.lng]} zoom={17} style="Base" className="mt-2 h-72 w-full" scrollWheelZoom={false}
          onReady={(m) => { const pts = [[x.lat, x.lng], ...x.points.map((q: Json) => [q.lat, q.lng])] as [number, number][]; setTimeout(() => m.fitBounds(pts, { padding: [36, 36], maxZoom: 18 }), 0); }}>
          <Circle center={[x.lat, x.lng]} radius={Math.max(x.radius_m, 60)} pathOptions={{ color: "#bb3f24", weight: 2, dashArray: "6 5", fillColor: "#bb3f24", fillOpacity: 0.1 }} />
          {x.facilities.map((f: Json, i: number) => (
            <CircleMarker key={i} center={[f.lat, f.lng]} radius={4.5} pathOptions={{ color: FAC[f.kind]?.[0] ?? "#64748b", weight: 2.5, fillColor: "#fff", fillOpacity: 1 }}>
              <Tooltip>{f.name} · 중심에서 {f.distance_m}m</Tooltip>
            </CircleMarker>
          ))}
          {x.points.map((q: Json) => (
            <Marker key={q.n} position={[q.lat, q.lng]} icon={numIcon(q.n, CATEGORY[q.category]?.color ?? "#64748b")}>
              <Tooltip direction="top" offset={[0, -12]}>{q.n}번 · {CATEGORY[q.category]?.name} · {hm(q.occurred_at)}</Tooltip>
            </Marker>
          ))}
        </BaseMap>
        <ol className="grid grid-cols-1 gap-1 border-b border-warm-line px-4 py-3">
          {x.points.map((q: Json) => (
            <li key={q.n} className="flex items-center gap-2 text-[12.5px]">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10.5px] font-extrabold text-white" style={{ background: CATEGORY[q.category]?.color ?? "#64748b" }}>{q.n}</span>
              <span className="font-semibold text-ink">{CATEGORY[q.category]?.name}</span><span className="text-mute">{hm(q.occurred_at)}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-1.5 p-3">
          {x.categories.map((c: Json) => <span key={c.key} className="rounded-full bg-warm px-2.5 py-1 text-[12px] font-semibold text-ink">{CATEGORY[c.key]?.emoji} {c.name} {c.count}건</span>)}
          <span className="w-full text-[11.5px] text-mute">숫자 원 = 신고 지점 · 빈 원 = 주변 시설물 · 점선 = 반경 약 {x.radius_m}m</span>
          {Object.entries(FAC).filter(([k]) => x.facilities.some((f: Json) => f.kind === k)).map(([k, [c, n]]) => (
            <span key={k} className="flex items-center gap-1 self-center text-[11.5px] text-mute"><i className="h-2.5 w-2.5 rounded-full bg-white" style={{ border: `2.5px solid ${c}` }} />{n} {x.facilities.filter((f: Json) => f.kind === k).length}</span>
          ))}
        </div>
      </section>

      <Link to={`/citizen/new?lat=${x.lat}&lng=${x.lng}`} className="mt-4 flex h-14 items-center justify-center rounded-[18px] bg-teal text-[16px] font-extrabold text-white">
        이 근처에서 같은 불편을 겪었어요
      </Link>
      <div className="mt-3 px-1 text-[11px] text-mute">개별 신고 내용과 개인정보는 보여 주지 않아요. 화면의 통계는 시연용 가상 데이터입니다.</div>
    </div>
  );
}
