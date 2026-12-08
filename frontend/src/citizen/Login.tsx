import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { api } from "../lib/api";

const field = "w-full rounded-2xl bg-white px-4 py-3.5 text-[15px] ring-1 ring-warm-line outline-none focus:ring-2 focus:ring-teal";

export default function CitizenLogin() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api.post("/citizen/login", { phone, password });
      nav(sp.get("next") ?? "/citizen/me", { replace: true });
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="flex-1 space-y-3 px-5 pb-10 pt-4">
      <p className="text-[14px] text-mute">로그인하면 내 신고를 접수번호 없이 모아 보고, 나의 보탬 점수를 확인할 수 있어요.</p>
      <label className="block">
        <span className="text-[13px] font-bold text-mute">휴대전화 번호</span>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" autoComplete="username" placeholder="010-1234-5678" className={`mt-1 ${field}`} />
      </label>
      <label className="block">
        <span className="text-[13px] font-bold text-mute">비밀번호</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" className={`mt-1 ${field}`} />
      </label>
      <div role="alert" className="text-[13.5px] font-bold text-coral empty:hidden">{error}</div>
      <button disabled={busy} aria-busy={busy} className="flex h-14 w-full items-center justify-center gap-2 rounded-[20px] bg-teal text-[17px] font-extrabold text-white">
        {busy && <Loader2 className="animate-spin" size={18} />} 로그인
      </button>
      <p className="text-center text-[13px] text-mute">처음이신가요? <Link to="/citizen/join" className="font-extrabold text-teal-d">회원가입</Link></p>
      <p className="rounded-2xl bg-white p-3 text-[12px] leading-relaxed text-mute ring-1 ring-warm-line">
        <b className="text-ink">시연용 계정</b> · <code>010-0000-2026</code> / <code>citizen2026</code>
      </p>
    </form>
  );
}
