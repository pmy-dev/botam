import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2, Lock, ShieldCheck, User } from "lucide-react";
import { api } from "../lib/api";

export default function Login() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      await api.post("/auth/login", { username, password });
      nav(sp.get("next") || "/admin");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="grid min-h-full grid-cols-[1.1fr_1fr]">
      <div className="relative flex flex-col justify-between overflow-hidden bg-navy-900 p-12 text-white">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-signal-400/10 blur-3xl" />
        <div className="flex items-center gap-3">
          <img src="/icon.svg" className="h-11 w-11" alt="" />
          <div><div className="text-lg font-extrabold">CITY SIGNAL AI</div><div className="text-xs text-navy-100/70">에코델타시티 도시행정 AX</div></div>
        </div>
        <div>
          <h1 className="text-[34px] font-extrabold leading-tight tracking-tight">흩어진 시민 신고에서<br />도시문제의 신호를 먼저 찾습니다</h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-navy-100/80">AI가 신고의 내용·위치·시간을 비교해 연관된 문제를 묶고, 담당자는 근거와 권고를 검토해 현장 점검을 결정합니다.</p>
          <div className="mt-8 grid max-w-md grid-cols-3 gap-3 text-center text-xs">
            {[["신고 연결", "의미·위치·시간"], ["근거 공개", "AI 판단 이유"], ["사람의 결정", "관리자 최종 판단"]].map(([a, b]) => (
              <div key={a} className="rounded-xl bg-white/5 p-3 ring-1 ring-white/10"><div className="font-bold text-signal-300">{a}</div><div className="mt-0.5 text-navy-100/70">{b}</div></div>
            ))}
          </div>
        </div>
        <div className="text-xs text-navy-100/50">부산광역시 강서구 · 국가시범도시 에코델타시티</div>
      </div>

      <div className="grid place-items-center bg-white p-12">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="flex items-center gap-2 text-sm font-semibold text-navy-700"><ShieldCheck size={16} /> 관리자 · 담당자 전용</div>
          <h2 className="mt-2 text-2xl font-extrabold text-slate-900">로그인</h2>
          <p className="mt-1 text-sm text-slate-500">지자체 담당자 계정으로 로그인하세요.</p>
          <label className="mt-8 block text-xs font-semibold text-slate-500">아이디</label>
          <div className="mt-1 flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-3 ring-1 ring-slate-200 focus-within:ring-2 focus-within:ring-navy-500">
            <User size={17} className="text-slate-400" />
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" placeholder="아이디" className="flex-1 bg-transparent outline-none" />
          </div>
          <label className="mt-4 block text-xs font-semibold text-slate-500">비밀번호</label>
          <div className="mt-1 flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-3 ring-1 ring-slate-200 focus-within:ring-2 focus-within:ring-navy-500">
            <Lock size={17} className="text-slate-400" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="비밀번호" className="flex-1 bg-transparent outline-none" />
          </div>
          {err && <div className="mt-3 text-sm font-semibold text-red-600">{err}</div>}
          <button disabled={busy || !username || !password} className="btn-primary mt-6 w-full py-3 text-[15px] disabled:opacity-50">
            {busy && <Loader2 size={16} className="animate-spin" />} 로그인
          </button>
          <div className="mt-6 rounded-xl bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-800 ring-1 ring-amber-100">
            <b>시연용 계정</b> · 관리자 <code>admin</code> / 담당자 <code>staff1</code>~<code>staff9</code><br />
            비밀번호는 제출 자료에 별도로 기재합니다. 세션은 8시간 후 만료됩니다.
          </div>
        </form>
      </div>
    </div>
  );
}
