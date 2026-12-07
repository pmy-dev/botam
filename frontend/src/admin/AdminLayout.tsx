import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  BarChart3, Bot, BrainCircuit, Boxes, FileBarChart2, Gauge, History, Inbox, LayoutDashboard, LockKeyhole, LogOut, Map, Radar,
  Search, ShieldAlert, Sparkles, Target, Wrench,
} from "lucide-react";
import { api, type Json } from "../lib/api";
import AlertBell from "../components/AlertBell";

const NAV = [
  { group: "운영", items: [
    { to: "/admin", label: "통합현황", icon: LayoutDashboard, end: true },
    { to: "/admin/map", label: "지도관제", icon: Map },
    { to: "/admin/reports", label: "신고관리", icon: Inbox },
  ] },
  { group: "AI 분석", items: [
    { to: "/admin/ai", label: "AI 분석결과", icon: BrainCircuit },
    { to: "/admin/clusters", label: "이상징후 관리", icon: Radar },
    { to: "/admin/risk", label: "위험도", icon: Gauge },
    { to: "/admin/response", label: "대응권고", icon: ShieldAlert },
  ] },
  { group: "처리", items: [
    { to: "/admin/automation", label: "AI 자율 운용", icon: Bot },
    { to: "/admin/tasks", label: "업무처리", icon: Wrench },
    { to: "/admin/history", label: "분석이력", icon: History },
    { to: "/admin/security", label: "연계·보안", icon: LockKeyhole },
  ] },
  { group: "분석 도구", items: [
    { to: "/admin/busan", label: "부산 민원 동향", icon: BarChart3 },
    { to: "/admin/simulation", label: "디지털트윈 시뮬레이션", icon: Boxes },
    { to: "/admin/policy", label: "정책 수요 리포트", icon: FileBarChart2 },
    { to: "/admin/kpi", label: "성과지표", icon: Target },
  ] },
];

/** Material 3 내비게이션 드로어 + 상단 검색 앱바. 지도관제는 전체 화면 지도(앱바 없음). */
export default function AdminLayout() {
  const [health, setHealth] = useState<Json>(null);
  const [me, setMe] = useState<Json>(null);
  const [q, setQ] = useState("");
  const nav = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => { api.get("/health").then(setHealth).catch(() => {}); api.get("/auth/me").then(setMe).catch(() => {}); }, []);
  async function logout() { await api.post("/auth/logout"); nav("/admin/login"); }
  if (!me) return <div className="grid h-full place-items-center text-on-surf-v">로그인 확인 중…</div>;
  const fullBleed = pathname === "/admin/map";

  return (
    <div className="flex min-h-full bg-surf print:bg-white">
      <div className="w-[256px] shrink-0 bg-surf-1 print:hidden">
        <aside className="sticky top-0 flex h-screen flex-col px-3 pb-3">
          <div className="flex items-center gap-2.5 px-3 pb-2 pt-4">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-navy-800 text-white"><img src="/icon.svg" className="h-10 w-10" alt="" /></div>
            <div>
              <div className="text-[15px] font-extrabold tracking-tight text-on-surf">CITY SIGNAL AI</div>
              <div className="text-[11px] text-on-surf-v">에코델타시티 도시행정 AX</div>
            </div>
          </div>
          <nav className="flex-1 space-y-1 overflow-auto">
            {NAV.map((g) => (
              <div key={g.group}>
                <div className="px-4 pb-0.5 pt-1.5 text-[11px] font-bold text-on-surf-v">{g.group}</div>
                {g.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink key={to} to={to} end={end}
                    className={({ isActive }) => `flex h-10 items-center gap-3 rounded-full px-4 text-[14px] font-semibold transition ${
                      isActive ? "bg-sc text-on-sc" : "text-on-surf-v hover:bg-surf-3"}`}>
                    <Icon size={19} strokeWidth={2} /> {label}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="mt-2 rounded-2xl bg-surf-3 p-3 text-[11px] leading-relaxed text-on-surf-v">
            <div className="mb-0.5 flex items-center gap-1 font-bold text-navy-800"><Sparkles size={12} /> AI 엔진</div>
            <div>분석 LLM · {health?.ai?.llm ?? "-"}</div>
            <div>임베딩 · {health?.ai?.embedding ?? "-"}</div>
          </div>
        </aside>
      </div>
      <main className="flex min-w-0 flex-1 flex-col">
        {!fullBleed && (
          <header className="sticky top-0 z-[1100] print:hidden flex h-[72px] shrink-0 items-center gap-4 bg-surf/95 px-6 backdrop-blur">
            <form onSubmit={(e) => { e.preventDefault(); nav(`/admin/reports?q=${encodeURIComponent(q)}`); }}
              className="flex h-12 max-w-[520px] flex-1 items-center gap-3 rounded-full bg-surf-3 px-5 text-on-surf-v">
              <Search size={18} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="신고·이상징후·주소 검색" className="flex-1 bg-transparent text-[14.5px] outline-none placeholder:text-on-surf-v" />
            </form>
            <div className="ml-auto flex items-center gap-2">
              <span className="chip bg-sun-l py-1 text-[#8a5100]">시연용 가상 데이터</span>
              <AlertBell />
              <UserChip me={me} onLogout={logout} />
            </div>
          </header>
        )}
        <div className="flex-1">
          <Outlet context={{ me, logout }} />
        </div>
      </main>
    </div>
  );
}

export function UserChip({ me, onLogout }: { me: Json; onLogout: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-full bg-surf-2 py-1 pl-1 pr-2 text-sm font-semibold text-on-surf">
      <div className="grid h-9 w-9 place-items-center rounded-full bg-navy-800 text-xs text-white">{me.name.slice(0, 1)}</div>
      <div className="leading-tight">{me.name}<div className="text-[11px] font-medium text-on-surf-v">{me.role === "admin" ? "관리자" : "담당자"} · {me.department}</div></div>
      <button onClick={onLogout} title="로그아웃" className="ml-1 grid h-8 w-8 place-items-center rounded-full text-on-surf-v hover:bg-surf-3"><LogOut size={16} /></button>
    </div>
  );
}
