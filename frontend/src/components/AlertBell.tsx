import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Bell, Info, Radio } from "lucide-react";
import { api, type Json } from "../lib/api";

const LV: Record<string, { cls: string; icon: typeof Bell }> = {
  high: { cls: "text-red-600 bg-red-50", icon: AlertTriangle },
  mid: { cls: "text-amber-700 bg-amber-50", icon: AlertTriangle },
  info: { cls: "text-navy-700 bg-navy-50", icon: Info },
};

/** 관리자 경보 센터: 담당 업무 없는 고위험 이상징후, 기한 지연, 새 이상징후 발견, 내 업무 배정. */
export default function AlertBell() {
  const [d, setD] = useState<Json>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const load = () => api.get("/alerts").then(setD).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => { clearInterval(t); document.removeEventListener("mousedown", close); };
  }, []);
  const n = d?.items?.filter((a: Json) => a.level !== "info").length ?? 0;

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className="relative grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-surf-2" title="경보">
        <Bell size={18} />
        {n > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{n}</span>}
      </button>
      {open && d && (
        <div className="absolute right-0 top-11 z-[1200] w-[420px] rounded-2xl bg-white p-3 shadow-xl ring-1 ring-outline-v">
          <div className="flex items-center justify-between px-1 pb-2">
            <b className="text-sm text-on-surf">경보 {d.count}건</b>
            <span className="flex items-center gap-1 text-[11px] text-slate-400"><Radio size={11} /> 메신저 웹훅 {d.webhook ? "연결됨" : "미설정"}</span>
          </div>
          <div className="max-h-[420px] space-y-1.5 overflow-auto">
            {d.items.length === 0 && <div className="p-3 text-sm text-slate-400">새 경보가 없습니다.</div>}
            {d.items.map((a: Json, i: number) => {
              const lv = LV[a.level]; const I = lv.icon;
              return (
                <Link key={i} to={a.link} onClick={() => setOpen(false)} className="flex items-start gap-2 rounded-xl p-2.5 text-[12.5px] hover:bg-surf-1">
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${lv.cls}`}><I size={14} /></span>
                  <span className="leading-snug text-slate-700">{a.text}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
