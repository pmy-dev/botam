import { useEffect } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { ChevronLeft } from "lucide-react";

const TITLES: Record<string, string> = { "/citizen/new": "신고하기", "/citizen/done": "접수 완료", "/citizen/lookup": "내 신고 조회", "/citizen/join": "회원가입", "/citizen/login": "로그인", "/citizen/me": "나의 보탬", "/citizen/reward": "보탬 안내" };

export default function CitizenLayout() {
  const { pathname } = useLocation();
  useEffect(() => { if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); }, []);
  const title = TITLES[pathname];
  useEffect(() => { document.title = `${title ?? "시민 신고"} | 보탬`; }, [title]);
  return (
    <div className="min-h-full bg-[#efe9df]">
      <a href="#main" className="skip-link">본문 바로가기</a>
      <div className="relative mx-auto flex min-h-screen max-w-[430px] flex-col bg-warm shadow-xl">
        {title && (
          <header className="sticky top-0 z-[1000] flex h-14 items-center bg-warm/95 px-3 backdrop-blur">
            <Link to="/citizen" aria-label="처음 화면으로" className="grid h-10 w-10 place-items-center rounded-2xl bg-white text-ink ring-1 ring-warm-line"><ChevronLeft size={22} /></Link>
            <h1 className="flex-1 pr-10 text-center text-[16px] font-extrabold text-ink">{title}</h1>
          </header>
        )}
        <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none"><Outlet /></main>
      </div>
    </div>
  );
}
