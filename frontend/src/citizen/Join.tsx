import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";

const field = "w-full rounded-2xl bg-white px-4 py-3.5 text-[15px] ring-1 ring-warm-line outline-none focus:ring-2 focus:ring-teal";

/** 시민 선택 회원가입 (가입하지 않아도 신고는 그대로 가능) */
export default function Join() {
  const nav = useNavigate();
  const [nickname, setNickname] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [notifyAgree, setNotifyAgree] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!agree) return setError("개인정보 수집·이용에 동의해 주세요.");
    setBusy(true);
    try {
      await api.post("/citizen/join", { nickname, phone, password, privacy_agreed: true, notify_agreed: notifyAgree });
      nav("/citizen/me", { replace: true });
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="flex-1 space-y-3 px-5 pb-10 pt-4">
      <div className="rounded-[22px] bg-sun-l p-4">
        <div className="text-[16px] font-extrabold text-ink"><span aria-hidden="true">🙌</span> 가입하면 '나의 보탬'이 쌓여요</div>
        <p className="mt-1 text-[13px] leading-relaxed text-[#6b5c3c]">신고한 불편이 숨은 문제로 확인되거나 처리되면 보탬 점수가 쌓이고, 보탬 배지를 받아요. 가입하지 않아도 신고는 그대로 할 수 있어요.</p>
        <Link to="/citizen/reward" className="mt-2 inline-block text-[13px] font-extrabold text-teal-d underline underline-offset-2">보탬 점수·배지 기준 보기</Link>
      </div>

      <label className="block">
        <span className="text-[13px] font-bold text-mute">닉네임 (2~12자)</span>
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={12} required autoComplete="nickname" placeholder="예: 강변산책러" className={`mt-1 ${field}`} />
      </label>
      <label className="block">
        <span className="text-[13px] font-bold text-mute">휴대전화 번호 (로그인 아이디)</span>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" autoComplete="tel" placeholder="010-1234-5678" className={`mt-1 ${field}`} />
      </label>
      <label className="block">
        <span className="text-[13px] font-bold text-mute">비밀번호 (영문·숫자 8자 이상)</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" className={`mt-1 ${field}`} />
      </label>

      <label className="flex items-start gap-2.5 rounded-[22px] bg-teal-l p-4">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} aria-required="true" className="mt-0.5 h-5 w-5 accent-teal" />
        <span className="text-[12px] leading-relaxed text-[#2b4a45]">
          <b className="text-[13.5px] text-teal-d">[필수] 개인정보 수집·이용 동의</b><br />
          수집 항목: 닉네임, 휴대전화 번호, 비밀번호 · 목적: 로그인, 내 신고 모아 보기, 보탬 점수 적립 · 보유: 탈퇴 시 즉시 삭제. 휴대전화 번호는 암호화해 보관하고 비밀번호는 복원할 수 없는 방식으로 저장합니다. 닉네임과 점수는 다른 시민에게 공개하지 않습니다.
        </span>
      </label>
      <label className="flex items-start gap-2.5 rounded-[22px] bg-white p-4 ring-1 ring-warm-line">
        <input type="checkbox" checked={notifyAgree} onChange={(e) => setNotifyAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-teal" />
        <span className="text-[12px] leading-relaxed text-mute"><b className="text-[13.5px] text-ink">[선택] 처리 결과 알림 받기</b><br />가입한 번호로 접수·현장 점검·조치 완료를 문자로 알려 드려요.</span>
      </label>

      <div role="alert" className="text-[13.5px] font-bold text-coral empty:hidden">{error}</div>
      <button disabled={busy} aria-busy={busy} className="flex h-14 w-full items-center justify-center gap-2 rounded-[20px] bg-teal text-[17px] font-extrabold text-white">
        {busy && <Loader2 className="animate-spin" size={18} />} 가입하고 시작하기
      </button>
      <p className="text-center text-[13px] text-mute">이미 가입하셨나요? <Link to="/citizen/login" className="font-extrabold text-teal-d">로그인</Link></p>
      <div className="flex items-start gap-1.5 px-1 text-[11px] leading-relaxed text-mute">
        <ShieldCheck size={13} className="mt-px shrink-0" />
        시제품은 번호 형식만 확인해요. 실제 서비스에서는 문자 인증으로 본인 번호인지 확인합니다.
      </div>
    </form>
  );
}
