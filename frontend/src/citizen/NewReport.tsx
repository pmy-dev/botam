import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMapEvents } from "react-leaflet";
import type { Map as LMap } from "leaflet";
import { Camera, Crosshair, HeartHandshake, Loader2, MapPin, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import { api, type Json } from "../lib/api";
import { useMember } from "./rewardUi";
import { EDC_CENTER } from "../lib/format";
import BaseMap from "../components/BaseMap";

/** 시민이 고르기 쉬운 말로 바꾼 유형 (값은 표준 유형 코드) */
const FRIENDLY: [string, string, string][] = [
  ["drainage", "💧", "물이 고여요"], ["pedestrian", "🚶", "걷기 위험해요"], ["lighting", "💡", "어두워요"],
  ["construction", "🚧", "공사 불편"], ["road", "🛣️", "길이 파손됐어요"], ["facility", "🛠️", "시설이 고장났어요"],
  ["traffic", "🚗", "차·주차 문제"], ["waste", "🗑️", "쓰레기"], ["odor_noise", "👃", "냄새·소음"], ["other", "🤔", "잘 모르겠어요"],
];
const STEPS = ["어떤 불편인지\n골라 주세요", "여기가\n맞나요?", "무슨 일이\n있었나요?", "마지막으로\n확인해 주세요"];

function CenterTracker({ onMove }: { onMove: (lat: number, lng: number) => void }) {
  useMapEvents({ moveend: (e) => { const c = e.target.getCenter(); onMove(c.lat, c.lng); } });
  return null;
}
function nowLocal() {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

export default function NewReport() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const init: [number, number] = sp.get("lat") ? [Number(sp.get("lat")), Number(sp.get("lng"))] : EDC_CENTER;
  const [step, setStep] = useState(0);
  const member = useMember();
  const [pos, setPos] = useState<[number, number]>(init);
  const [address, setAddress] = useState<string>("");
  const [category, setCategory] = useState(sp.get("category") ?? "");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [when, setWhen] = useState(nowLocal());
  const [files, setFiles] = useState<File[]>([]);
  const [agree, setAgree] = useState(false);
  const [phone, setPhone] = useState("");
  const [notifyAgree, setNotifyAgree] = useState(false);
  const [hp, setHp] = useState("");
  const [similar, setSimilar] = useState<Json[]>([]);
  const [joined, setJoined] = useState<Record<number, boolean>>({});
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Json[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const mapRef = useRef<LMap | null>(null);
  const headRef = useRef<HTMLHeadingElement | null>(null);
  // 단계가 바뀌면 화면 낭독기가 새 질문을 읽도록 제목으로 초점을 옮긴다
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } headRef.current?.focus(); }, [step]);

  useEffect(() => {
    const t = setTimeout(() => api.get(`/geo/reverse?lat=${pos[0]}&lng=${pos[1]}`).then((d) => setAddress(d.address ?? "")).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [pos]);
  useEffect(() => {
    const text = `${title} ${desc}`.trim();
    if (text.length < 6) { setSimilar([]); return; }
    const t = setTimeout(() => api.post("/reports/similar", { text, lat: pos[0], lng: pos[1], category: category || null }).then(setSimilar).catch(() => {}), 600);
    return () => clearTimeout(t);
  }, [title, desc, pos, category]);

  async function searchAddr() { if (q.trim()) setResults(await api.get(`/geo/search?q=${encodeURIComponent(q)}`)); }
  function moveTo(lat: number, lng: number) { mapRef.current?.setView([lat, lng], 18); setPos([lat, lng]); setResults([]); }
  function myLocation() { navigator.geolocation?.getCurrentPosition((p) => moveTo(p.coords.latitude, p.coords.longitude)); }
  async function empathy(id: number) {
    try { await api.post(`/reports/${id}/empathy`); } catch { /* 이미 공감 */ }
    setJoined({ ...joined, [id]: true });
  }

  function next() {
    setError("");
    if (step === 0 && !category) return setError("불편 유형을 하나 골라 주세요.");
    if (step === 2 && (!title.trim() || desc.trim().length < 5)) return setError("제목과 내용을 조금만 적어 주세요.");
    setStep(step + 1);
    window.scrollTo(0, 0);
  }
  async function submit() {
    setError("");
    if (!agree) return setError("개인정보 수집·이용에 동의해 주세요.");
    if (phone && !notifyAgree) return setError("알림을 받으려면 연락처 수집·이용에 동의해 주세요.");
    const fd = new FormData();
    Object.entries({ category, title, description: desc, lat: pos[0], lng: pos[1], address,
      occurred_at: new Date(when).toISOString(), privacy_agreed: true }).forEach(([k, v]) => fd.append(k, String(v)));
    if (phone && notifyAgree) { fd.append("contact", phone); fd.append("notify_agreed", "true"); }
    if (hp) fd.append("website", hp);
    files.forEach((f) => fd.append("images", f));
    setSubmitting(true);
    try { nav("/citizen/done", { state: await api.post("/reports", fd) }); }
    catch (e) { setError((e as Error).message); } finally { setSubmitting(false); }
  }

  const cat = FRIENDLY.find((f) => f[0] === category);
  return (
    <div className="flex flex-1 flex-col pb-32">
      <div className="px-5 pt-3">
        <div role="progressbar" aria-label="신고 진행 단계" aria-valuemin={1} aria-valuemax={4} aria-valuenow={step + 1} aria-valuetext={`4단계 중 ${step + 1}단계`} className="flex gap-1.5">
          {STEPS.map((_, i) => <i key={i} className={`h-2 flex-1 rounded-full ${i <= step ? "bg-teal" : "bg-warm-line"}`} />)}
        </div>
        <div className="mt-5 text-[13px] font-extrabold text-teal-d">{step + 1}단계 / 4</div>
        <h2 ref={headRef} tabIndex={-1} className="mt-1 whitespace-pre-line text-[27px] font-extrabold leading-tight text-ink outline-none">{STEPS[step]}</h2>
      </div>

      {step === 0 && (
        <div role="group" aria-label="불편 유형" className="grid grid-cols-2 gap-3 px-5 pt-5">
          {FRIENDLY.map(([k, emo, label]) => (
            <button key={k} onClick={() => setCategory(k)} aria-pressed={category === k}
              className={`rounded-[22px] border-2 px-2 py-4 text-[15px] font-extrabold transition ${category === k ? "border-teal bg-teal-l text-teal-d" : "border-warm-line bg-white text-ink"}`}>
              <div aria-hidden="true" className="text-[38px] leading-none">{emo}</div><div className="mt-2">{label}</div>
            </button>
          ))}
          <p className="col-span-2 mt-1 text-center text-[12.5px] text-mute">잘 모르겠으면 '잘 모르겠어요'를 골라도 AI가 알맞게 분류해 드려요</p>
        </div>
      )}

      {step === 1 && (
        <div className="px-5 pt-4">
          <p id="map-help" className="text-[14px] text-mute">지도를 움직여 핀을 정확한 위치에 맞춰 주세요. 지도를 쓰기 어려우면 주소 검색이나 '내 현재 위치로'를 이용하세요.</p>
          <div role="region" aria-label="신고 위치 지도" aria-describedby="map-help" className="relative mt-3 overflow-hidden rounded-[24px] border border-warm-line">
            <BaseMap center={pos} zoom={17} style="Base" className="h-[330px] w-full" onReady={(m) => (mapRef.current = m)}>
              <CenterTracker onMove={(lat, lng) => setPos([lat, lng])} />
            </BaseMap>
            <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-full">
              <MapPin size={44} className="fill-coral text-white drop-shadow-lg" strokeWidth={1.5} />
            </div>
            <div className="absolute left-3 right-3 top-3 z-[500]">
              <div className="flex items-center gap-2 rounded-2xl bg-white px-3.5 py-2.5 shadow">
                <Search size={16} className="text-mute" />
                <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && searchAddr()} placeholder="주소·장소 검색" aria-label="주소·장소 검색 (입력 후 Enter)" className="flex-1 bg-transparent text-sm outline-none" />
              </div>
              {results.length > 0 && (
                <div role="list" aria-label="주소 검색 결과" className="mt-1 max-h-44 overflow-auto rounded-2xl bg-white shadow-lg">
                  {results.map((r, i) => (
                    <button key={i} role="listitem" onClick={() => moveTo(r.lat, r.lng)} className="block w-full px-3.5 py-2 text-left text-sm hover:bg-warm">
                      <div className="font-semibold text-ink">{r.title}</div><div className="text-xs text-mute">{r.address}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div aria-live="polite" className="mt-3 flex items-center gap-2 rounded-2xl bg-white px-4 py-3.5 text-[14px] font-bold text-ink ring-1 ring-warm-line">
            <span className="sr-only">선택한 위치:</span>
            <MapPin size={17} className="shrink-0 text-coral" /> {address || "위치를 확인하는 중…"}
          </div>
          <button onClick={myLocation} className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[14px] font-bold text-teal-d ring-1 ring-warm-line"><Crosshair size={17} /> 내 현재 위치로</button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3 px-5 pt-4">
          <p className="text-[14px] text-mute">한두 문장이면 충분해요. 전화번호 같은 개인정보는 자동으로 가려져요.</p>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} aria-label="제목" aria-required="true" placeholder="제목 (예: 산책로에 물이 안 빠져요)"
            className="w-full rounded-2xl bg-white px-4 py-3.5 text-[16px] font-semibold ring-1 ring-warm-line outline-none focus:ring-2 focus:ring-teal" />
          <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={4} maxLength={1000} aria-label="내용 (5자 이상)" aria-required="true" placeholder="언제부터, 어떤 상황인지 알려주세요."
            className="w-full resize-none rounded-2xl bg-white px-4 py-3.5 text-[15px] leading-relaxed ring-1 ring-warm-line outline-none focus:ring-2 focus:ring-teal" />
          <div className="grid grid-cols-[1.5fr_1fr] gap-2">
            <label className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-warm-line">
              <div className="text-[11.5px] font-bold text-mute">언제 겪으셨나요?</div>
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="w-full bg-transparent text-[12.5px] font-semibold tracking-tight outline-none" />
            </label>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl bg-white text-[13px] font-bold text-teal-d ring-1 ring-warm-line">
              <Camera size={20} /> 사진 추가 ({files.length}/3)
              <input type="file" aria-label={`사진 추가, 최대 3장 중 ${files.length}장 선택됨`} accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 3))} />
            </label>
          </div>
          {files.length > 0 && (
            <div className="flex gap-2">
              {files.map((f, i) => (
                <div key={i} className="relative">
                  <img src={URL.createObjectURL(f)} className="h-16 w-16 rounded-xl object-cover" alt={`첨부 사진 ${i + 1}`} />
                  <button onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`첨부 사진 ${i + 1} 삭제`} className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-white"><X size={12} /></button>
                </div>
              ))}
            </div>
          )}
          {similar.length > 0 && (
            <section aria-live="polite" aria-label="근처 비슷한 신고" className="rounded-[22px] bg-coral-l p-4">
              <div className="flex items-center gap-1.5 text-[15px] font-extrabold text-[#c4492a]"><Sparkles size={16} /> 근처에 비슷한 신고가 있어요</div>
              <p className="mt-0.5 text-[12.5px] text-[#8a3a24]">같은 문제라면 '나도 겪었어요'를 눌러 주세요. 담당 부서가 더 빨리 확인해요.</p>
              <div className="mt-2.5 space-y-2">
                {similar.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 rounded-2xl bg-white p-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-extrabold text-ink">{s.title}</div>
                      <div className="mt-0.5 text-[11.5px] text-mute">{s.distance_m}m · {s.status_label} · 공감 {s.empathy_count + (joined[s.id] ? 1 : 0)}</div>
                    </div>
                    <button onClick={() => empathy(s.id)} disabled={joined[s.id]} aria-label={`'${s.title}' 신고에 나도 겪었어요`}
                      className={`flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-[12.5px] font-extrabold ${joined[s.id] ? "bg-coral-l text-coral" : "bg-coral text-white"}`}>
                      <HeartHandshake size={14} /> {joined[s.id] ? "공감했어요" : "나도 겪었어요"}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3 px-5 pt-4">
          <div className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
            {[["불편 유형", `${cat?.[1] ?? ""} ${cat?.[2] ?? ""}`], ["위치", address || "-"], ["내용", title], ["사진", `${files.length}장`]].map(([k, v]) => (
              <div key={k} className="flex gap-3 border-b border-dashed border-warm-line py-2 text-[14px] last:border-0">
                <span className="w-16 shrink-0 font-bold text-mute">{k}</span><span className="font-semibold text-ink">{v}</span>
              </div>
            ))}
          </div>
          {member && (
            <section className="flex items-center gap-3 rounded-[22px] bg-sun-l p-4">
              <span aria-hidden="true" className="text-[26px] leading-none">{member.tier.icon}</span>
              <div className="text-[12.5px] leading-relaxed text-[#6b5c3c]"><b className="text-[14px] text-ink">{member.nickname}님 이름으로 접수해요</b><br />담당 부서가 숨은 문제로 확인하거나 처리하면 나의 보탬 점수가 쌓여요. 알림은 가입한 번호로 보내요.</div>
            </section>
          )}
          {member === null && <section className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
            <div className="text-[14px] font-extrabold text-ink">🔔 처리 결과를 알려드릴까요? <span className="text-[12px] font-semibold text-mute">(선택)</span></div>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" aria-label="알림 받을 휴대전화 번호 (선택)" placeholder="휴대전화 번호 (예: 010-1234-5678)"
              className="mt-2 w-full rounded-xl bg-warm px-3.5 py-3 text-[15px] ring-1 ring-warm-line outline-none focus:ring-teal" />
            {phone && (
              <label className="mt-2 flex items-start gap-2 text-[12px] leading-relaxed text-mute">
                <input type="checkbox" checked={notifyAgree} onChange={(e) => setNotifyAgree(e.target.checked)} className="mt-0.5 h-4 w-4 accent-teal" />
                <span>[선택] 연락처 수집·이용 동의 — 접수·현장 점검·조치 완료 알림 발송 목적. 암호화해 보관하고 처리 완료 1년 후 파기합니다.</span>
              </label>
            )}
          </section>}
          <input value={hp} onChange={(e) => setHp(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" name="website" />
          <label className="flex items-start gap-2.5 rounded-[22px] bg-teal-l p-4">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} aria-required="true" className="mt-0.5 h-5 w-5 accent-teal" />
            <span className="text-[12px] leading-relaxed text-[#2b4a45]">
              <b className="text-[13.5px] text-teal-d">[필수] 개인정보 수집·이용 동의</b><br />
              수집 항목: 신고 위치, 내용, 사진 · 목적: 도시문제 확인·처리 · 보유: 처리 완료 후 1년(이후 자동 파기). 사진 속 얼굴·차량 번호판은 접수 즉시 자동으로 흐리게 처리하고 촬영 위치 등 사진 정보(EXIF)는 삭제합니다(원본 미보관). 자동 인식이 누락될 수 있어 사진은 담당 공무원만 열람하며 외부에 공개하지 않습니다. 내용 속 전화번호 등 개인정보는 AI 분석 전에 가립니다.
            </span>
          </label>
          <div className="flex items-center gap-1.5 px-1 text-[12px] text-mute"><ShieldCheck size={14} /> {member ? "접수한 신고는 '나의 보탬' 화면에서 바로 볼 수 있어요" : "회원가입 없이 접수번호와 비밀번호로 처리 상황을 볼 수 있어요"}</div>
        </div>
      )}

      <div role="alert" className="px-5 pt-3 text-[13.5px] font-bold text-coral empty:hidden">{error}</div>

      <div className="fixed inset-x-0 bottom-0 z-[1000] mx-auto flex max-w-[430px] gap-2 bg-gradient-to-t from-warm via-warm to-warm/0 px-5 pb-6 pt-8">
        {step > 0 && <button onClick={() => setStep(step - 1)} className="h-16 w-24 shrink-0 rounded-[22px] bg-white text-[15px] font-extrabold text-mute ring-1 ring-warm-line">이전</button>}
        {step < 3
          ? <button onClick={next} className="h-16 flex-1 rounded-[22px] bg-teal text-[18px] font-extrabold text-white shadow-lg shadow-teal/25">다음으로 <span aria-hidden="true">👉</span></button>
          : <button onClick={submit} disabled={submitting} aria-busy={submitting} className="flex h-16 flex-1 items-center justify-center gap-2 rounded-[22px] bg-coral text-[18px] font-extrabold text-white shadow-lg shadow-coral/25">
              {submitting && <Loader2 className="animate-spin" size={18} />} 신고 접수하기
            </button>}
      </div>
    </div>
  );
}
