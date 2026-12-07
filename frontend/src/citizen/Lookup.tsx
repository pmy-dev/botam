import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BellRing, Camera, Check, MessageSquareText, Users, XCircle } from "lucide-react";
import { api, type Json } from "../lib/api";
import { fmtDate } from "../lib/format";

const STEPS = [
  { key: "received", label: "접수", desc: "신고가 접수되었어요" },
  { key: "analyzing", label: "AI 분석", desc: "비슷한 신고와 함께 분석했어요" },
  { key: "reviewing", label: "담당자 검토", desc: "담당 부서가 내용을 확인하고 있어요" },
  { key: "in_progress", label: "현장 확인", desc: "현장 점검이 진행 중이에요" },
  { key: "resolved", label: "처리 완료", desc: "조치가 완료되었어요" },
];

export default function Lookup() {
  const [sp] = useSearchParams();
  const [code, setCode] = useState(sp.get("code") ?? "");
  const [token, setToken] = useState(sp.get("token") ?? "");
  const [r, setR] = useState<Json>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  async function lookup() {
    setErr("");
    try { setR(await api.get(`/reports/lookup?receipt_code=${encodeURIComponent(code.trim())}&token=${encodeURIComponent(token.trim())}`)); }
    catch (e) { setR(null); setErr((e as Error).message); }
  }
  useEffect(() => { if (sp.get("code") && sp.get("token") && sp.get("auto")) lookup(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const form = () => { const fd = new FormData(); fd.append("token", token.trim()); return fd; };
  async function cancel() {
    if (!confirm("신고를 취소할까요? 취소하면 되돌릴 수 없습니다.")) return;
    try { await api.post(`/reports/${code.trim()}/cancel`, form()); setMsg("신고를 취소했습니다."); lookup(); }
    catch (e) { setMsg((e as Error).message); }
  }
  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const fd = form(); Array.from(files).forEach((f) => fd.append("images", f));
    try { await api.post(`/reports/${code.trim()}/images`, fd); setMsg("사진을 추가했습니다. 얼굴·번호판은 자동으로 가려집니다."); lookup(); }
    catch (e) { setMsg((e as Error).message); }
  }

  const cur = r ? STEPS.findIndex((s) => s.key === r.status) : -1;

  return (
    <div className="flex-1 space-y-4 px-4 pb-10 pt-5">
      <div className="space-y-2 rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
        <label htmlFor="lk-code" className="label block">접수번호</label>
        <input id="lk-code" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="CS-000000-0000" className="w-full rounded-xl bg-warm px-3.5 py-3 font-mono text-[15px] ring-1 ring-warm-line outline-none" />
        <label htmlFor="lk-token" className="label block pt-1">조회용 비밀번호 (6자리)</label>
        <input id="lk-token" autoComplete="off" value={token} onKeyDown={(e) => e.key === "Enter" && lookup()} onChange={(e) => setToken(e.target.value)} placeholder="영문·숫자 6자리" className="w-full rounded-xl bg-warm px-3.5 py-3 font-mono text-[15px] uppercase tracking-widest ring-1 ring-warm-line outline-none" />
        <button onClick={lookup} className="btn-primary !rounded-[22px] !bg-teal mt-2 w-full py-3">조회하기</button>
        <div role="alert" className="text-sm font-semibold text-red-700 empty:hidden">{err}</div>
      </div>

      {r && (
        <section aria-label="신고 처리 상황" className="rounded-[22px] bg-white p-5 ring-1 ring-warm-line">
          <div className="text-xs text-mute">{r.receipt_code} · {r.category} · {fmtDate(r.created_at)} 접수</div>
          <div className="mt-1 text-[17px] font-bold text-ink">{r.title}</div>
          <div className={`mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-bold ${r.status === "canceled" ? "bg-warm text-mute" : "bg-teal-l text-teal-d"}`}>현재 단계 · {r.status_label}</div>
          {r.status !== "canceled" && (
            <ol className="mt-5" aria-label="처리 단계">
              {STEPS.map((s, i) => {
                const done = i <= cur;
                return (
                  <li key={s.key} aria-current={i === cur ? "step" : undefined} className="relative flex gap-3 pb-5 last:pb-0">
                    {i < STEPS.length - 1 && <span className={`absolute left-[13px] top-7 h-[calc(100%-20px)] w-0.5 ${i < cur ? "bg-teal" : "bg-warm-line"}`} />}
                    <span aria-hidden="true" className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? "bg-teal text-white" : "bg-warm text-mute"} ${i === cur ? "ring-4 ring-teal/30" : ""}`}>
                      {i < cur ? <Check size={14} strokeWidth={3} /> : i + 1}
                    </span>
                    <div className={done ? "" : "opacity-70"}>
                      <div className="text-[14px] font-bold text-ink">{s.label}<span className="sr-only">{i < cur ? " (완료)" : i === cur ? " (현재 단계)" : " (예정)"}</span></div>
                      <div className="text-[12px] text-mute">{s.desc}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {r.linked_with_others && (
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-coral-l p-3 text-[12.5px] leading-relaxed text-[#8a3a24]">
              <Users size={15} className="mt-0.5 shrink-0" />
              근처에서 같은 문제로 보이는 신고{r.reply?.related_reports ? ` ${r.reply.related_reports - 1}건` : "들"}과 함께 묶여, 담당 부서가 한 번에 원인을 확인합니다.
            </div>
          )}
          {r.reply && (
            <div className="mt-3 rounded-xl bg-teal-l p-3.5 text-[13px] leading-relaxed text-teal-d">
              <div className="flex items-center gap-1.5 font-bold"><MessageSquareText size={15} /> 담당 부서 회신</div>
              <div className="mt-1 text-[12px] text-teal-d">{r.reply.department} · {r.reply.status}{r.reply.completed_at ? ` · ${fmtDate(r.reply.completed_at)}` : ""}</div>
              <p className="mt-1.5">{r.reply.result ?? "현장 점검이 진행 중입니다. 조치가 끝나면 결과를 이곳과 알림으로 알려드려요."}</p>
            </div>
          )}
          {r.notifications?.length > 0 && (
            <div className="mt-3 rounded-xl bg-warm p-3.5">
              <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink"><BellRing size={14} /> 알림 내역 · {r.notifications[0].to}</div>
              <ul className="mt-1.5 space-y-1.5 text-[12px] text-mute">
                {r.notifications.map((n: Json, i: number) => <li key={i}><span className="text-mute">{fmtDate(n.created_at)}</span> {n.message}</li>)}
              </ul>
            </div>
          )}

          {(r.can_add_images || r.can_cancel) && (
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-warm-line pt-4">
              {r.can_add_images ? (
                <label className="btn-ghost !rounded-[22px] !border-warm-line !bg-white !text-teal-d cursor-pointer py-2.5 text-[13px]">
                  <Camera size={15} /> 사진 보완 ({r.image_count}/3)
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => addPhotos(e.target.files)} />
                </label>
              ) : <div />}
              {r.can_cancel && <button onClick={cancel} className="btn-ghost !rounded-[22px] !border-warm-line !bg-white !text-coral py-2.5 text-[13px]"><XCircle size={15} /> 신고 취소</button>}
            </div>
          )}
          <div role="status" className="mt-2 text-[12px] font-semibold text-teal-d empty:hidden">{msg}</div>
        </section>
      )}
    </div>
  );
}
