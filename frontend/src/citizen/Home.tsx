import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Download, ShieldCheck } from "lucide-react";
import { api, type Json } from "../lib/api";
import { NextBar, useMember } from "./rewardUi";

/** 시민 홈 (시안 D · 친근한 공공) */
export default function CitizenHome() {
  const [s, setS] = useState<Json>(null);
  const member = useMember();
  const [installEvt, setInstallEvt] = useState<Json>(null);
  const [installed, setInstalled] = useState(window.matchMedia?.("(display-mode: standalone)").matches);
  useEffect(() => {
    api.get("/public/stats").then(setS).catch(() => {});
    const h = (e: Event) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener("beforeinstallprompt", h);
    window.addEventListener("appinstalled", () => setInstalled(true));
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  return (
    <div className="flex-1 px-5 pb-10 pt-6">
      <div className="flex items-center gap-2">
        <img src="/icon.svg" className="h-9 w-9 rounded-xl" alt="" />
        <b className="text-[15px] text-ink">보탬</b>
        <span className="ml-auto rounded-full bg-white px-3 py-1 text-[12px] font-bold text-mute ring-1 ring-warm-line">에코델타시티</span>
        {member === null && <Link to="/citizen/login" className="rounded-full bg-teal px-3 py-1 text-[12px] font-extrabold text-white">로그인</Link>}
        {member && <Link to="/citizen/me" aria-label={`나의 보탬 ${member.score}점, ${member.tier.name}`} className="rounded-full bg-sun-l px-3 py-1 text-[12px] font-extrabold text-[#7a5200]"><span aria-hidden="true">{member.tier.icon}</span> {member.score}점</Link>}
      </div>
      <div className="mt-6 text-[14px] text-mute">{member ? `${member.nickname}님` : "에코델타시티 주민님"}</div>
      <h1 className="mt-1 text-[28px] font-extrabold leading-tight text-ink">불편한 곳이<br />있으셨나요? <span aria-hidden="true">🙋</span></h1>

      <div className="relative mt-5 overflow-hidden rounded-[28px] bg-teal p-6 text-white">
        <div aria-hidden="true" className="absolute -bottom-12 -right-10 h-40 w-40 rounded-full bg-sun/90" />
        <div aria-hidden="true" className="absolute -top-6 right-16 h-16 w-16 rounded-full bg-white/20" />
        <div className="relative text-[16px] font-extrabold">사진 한 장, 위치 한 번이면 끝!</div>
        <div className="relative mt-1 text-[13px]">{member ? "확인되고 처리되면 나의 보탬이 쌓여요" : "회원가입 없이 1분이면 신고할 수 있어요"}</div>
        <Link to="/citizen/new" className="relative mt-5 flex h-16 items-center justify-center gap-2 rounded-[22px] bg-white text-[18px] font-extrabold text-teal-d shadow-lg"><span aria-hidden="true" className="relative -top-[4px] text-[30px] leading-none">📷</span> 지금 신고하기</Link>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Link to="/citizen/lookup" className="rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
          <div aria-hidden="true" className="text-[26px]">🔍</div><div className="mt-1 font-extrabold text-ink">내 신고 조회</div><div className="text-[12px] text-mute">처리 상황 보기</div>
        </Link>
        <Link to="/citizen/new" className="rounded-[22px] bg-coral-l p-4">
          <div aria-hidden="true" className="text-[26px]">🤝</div><div className="mt-1 font-extrabold text-ink">나도 겪었어요</div><div className="text-[12px] text-mute">근처 같은 불편에 힘 보태기</div>
        </Link>
      </div>

      {member && (
        <Link to="/citizen/me" className="mt-3 block rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
          <div className="flex items-center gap-2">
            <h2 className="font-extrabold text-ink"><span aria-hidden="true">🙌</span> 나의 보탬</h2>
            <b className="ml-auto text-[20px] text-teal-d">{member.score}점</b>
            <ChevronRight size={16} aria-hidden="true" className="text-mute" />
          </div>
          <div className="mt-1.5 text-[12px] text-mute">신고참여 <b className="text-ink">{member.breakdown.report}점</b> · 공감참여 <b className="text-ink">{member.breakdown.empathy}점</b> · 활동기여 <b className="text-ink">{member.breakdown.contribution}점</b></div>
          <NextBar tier={member.tier} className="mt-2" />
          <div className="mt-2 text-[12.5px] text-mute"><b className="text-ink">{member.tier.icon} {member.tier.name}</b>{member.tier.next && <> · 다음 배지까지 <b className="text-coral">{member.tier.next.remaining}점</b></>}</div>
        </Link>
      )}
      {member === null && (
        <Link to="/citizen/reward" className="mt-3 flex items-center gap-3 rounded-[22px] bg-sun-l p-4">
          <span aria-hidden="true" className="text-[28px] leading-none">🙌</span>
          <div className="min-w-0 flex-1"><div className="text-[14.5px] font-extrabold text-ink">동네에 보탠 만큼 '나의 보탬'이 쌓여요</div><div className="text-[12px] text-[#6b5c3c]">가입하면 보탬 배지와 혜택 · 가입 없이도 신고는 그대로</div></div>
          <ChevronRight size={18} aria-hidden="true" className="text-[#7a5200]" />
        </Link>
      )}

      {s && (
        <div className="mt-3 rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
          <h2 className="font-extrabold text-ink"><span aria-hidden="true">🎉</span> 우리 동네 신고 현황 <span className="text-[12px] font-semibold text-mute">최근 60일</span></h2>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[["reports", s.total_reports, "text-ink", "접수된 신고"], ["resolved", `${s.resolved_rate}%`, "text-teal", "처리 완료"], ["issues", s.issues_found, "text-coral", "AI 숨은 문제"]].map(([k, v, c, l]) => (
              <Link key={k} to={`/citizen/stats/${k}`} aria-label={`${k === "issues" ? "AI가 찾은 숨은 문제" : l} ${v} 자세히 보기`} className="flex flex-col items-center rounded-2xl bg-warm px-1 pb-2 pt-2.5 ring-1 ring-warm-line transition hover:bg-teal-l active:scale-[0.98]">
                <b className={`text-[24px] leading-tight ${c}`}>{v}</b>
                <span className="mt-0.5 flex items-center whitespace-nowrap text-[11.5px] font-semibold text-mute">{l}<ChevronRight size={12} aria-hidden="true" /></span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 rounded-[22px] bg-sun-l p-4">
        <h2 className="font-extrabold text-ink"><span aria-hidden="true">✨</span> 이렇게 처리돼요</h2>
        {[["📍", "위치와 내용을 신고", "스마트폴·게시판 QR로 열면 위치가 자동 입력돼요"], ["🤝", "비슷한 신고와 연결", "같은 불편이면 '나도 겪었어요'로 힘을 보태요"], ["🔎", "AI가 숨은 원인 분석", "흩어진 신고를 묶어 담당 부서가 먼저 확인해요"]].map(([e, t, d]) => (
          <div key={t} className="mt-2.5 flex gap-3">
            <div aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-[17px]">{e}</div>
            <div><div className="text-[14px] font-extrabold text-ink">{t}</div><div className="text-[12px] text-[#6b5c3c]">{d}</div></div>
          </div>
        ))}
      </div>

      {!installed && (
        <div className="mt-3 flex items-center gap-3 rounded-[22px] bg-white p-3.5 ring-1 ring-warm-line">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-l text-teal-d"><Download size={18} /></div>
          <div className="min-w-0 flex-1 text-[12px] leading-snug text-mute"><b className="text-[13px] text-ink">앱처럼 설치해서 쓰기</b><br />{installEvt ? "버튼 한 번으로 홈 화면에 추가돼요" : "브라우저 메뉴 → '홈 화면에 추가'"}</div>
          {installEvt ? <button onClick={() => installEvt.prompt()} aria-label="홈 화면에 앱 설치" className="rounded-xl bg-teal px-3 py-2 text-[12px] font-extrabold text-white">설치</button> : <ChevronRight size={18} className="text-mute" />}
        </div>
      )}

      <div className="mt-5 flex items-start gap-1.5 px-1 text-[11px] leading-relaxed text-mute">
        <ShieldCheck size={13} className="mt-px shrink-0" />
        신고 위치와 내용은 도시문제 확인 목적으로만 쓰이며 연락처는 선택 항목이에요. 화면의 통계는 시연용 가상 데이터입니다.
      </div>
    </div>
  );
}
