import { useEffect, useState } from "react";
import { api, type Json } from "../lib/api";

/** 로그인한 시민 회원 (없으면 null, 확인 중이면 undefined) */
export function useMember() {
  const [m, setM] = useState<Json>(undefined);
  useEffect(() => { api.get("/citizen/session").then((d) => setM(d.member)).catch(() => setM(null)); }, []);
  return m;
}

/** 나의 보탬 점수 구성 (신고참여 · 공감참여 · 활동기여) */
export const PARTS: [string, string, string][] = [
  ["report", "신고참여", "text-teal-d"],
  ["empathy", "공감참여", "text-[#7a5200]"],
  ["contribution", "활동기여", "text-coral"],
];

export function Breakdown({ b, className = "" }: { b: Record<string, number>; className?: string }) {
  return (
    <dl className={`grid grid-cols-3 gap-2 text-center ${className}`}>
      {PARTS.map(([k, label, c]) => (
        <div key={k} className="rounded-2xl bg-warm py-2">
          <dt className="text-[11.5px] font-semibold text-mute">{label}</dt>
          <dd className={`text-[17px] font-extrabold ${c}`}>{b[k]}<span className="text-[12px]">점</span></dd>
        </div>
      ))}
    </dl>
  );
}

/** 다음 보탬 배지까지 진행 막대 */
export function NextBar({ tier, className = "" }: { tier: Json; className?: string }) {
  const pct = Math.max(3, Math.round((tier.progress ?? 1) * 100));
  return (
    <div role="progressbar" aria-label={tier.next ? `${tier.next.name} 배지까지 진행` : "최고 배지 달성"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
      className={`h-2.5 overflow-hidden rounded-full bg-warm-line ${className}`}>
      <i className="block h-full rounded-full bg-gradient-to-r from-teal to-coral transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}
