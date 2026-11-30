export const CATEGORY: Record<string, { name: string; color: string; emoji: string }> = {
  drainage: { name: "배수·침수", color: "#2563eb", emoji: "💧" },
  road: { name: "도로·보도 파손", color: "#7c3aed", emoji: "🛣️" },
  pedestrian: { name: "보행 안전", color: "#db2777", emoji: "🚶" },
  lighting: { name: "가로등·조명", color: "#d97706", emoji: "💡" },
  facility: { name: "공공시설물 고장", color: "#0891b2", emoji: "🛠️" },
  construction: { name: "공사장 안전·불편", color: "#ea580c", emoji: "🚧" },
  traffic: { name: "교통·주정차", color: "#4f46e5", emoji: "🚦" },
  waste: { name: "쓰레기·환경", color: "#65a30d", emoji: "🗑️" },
  odor_noise: { name: "악취·소음", color: "#9333ea", emoji: "👃" },
  other: { name: "기타", color: "#64748b", emoji: "📌" },
};

export const STATUS: Record<string, { name: string; cls: string }> = {
  received: { name: "접수", cls: "bg-slate-100 text-slate-600" },
  analyzing: { name: "AI 분석 중", cls: "bg-sky-50 text-sky-700" },
  reviewing: { name: "담당자 검토", cls: "bg-amber-50 text-amber-700" },
  in_progress: { name: "현장 확인 중", cls: "bg-indigo-50 text-indigo-700" },
  resolved: { name: "처리 완료", cls: "bg-emerald-50 text-emerald-700" },
};

export const CLUSTER_STATUS: Record<string, { name: string; cls: string }> = {
  candidate: { name: "검토 필요", cls: "bg-amber-50 text-amber-700 ring-1 ring-amber-200" },
  confirmed: { name: "연관 인정", cls: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200" },
  false_positive: { name: "오탐 처리", cls: "bg-slate-100 text-slate-500 ring-1 ring-slate-200" },
  resolved: { name: "조치 완료", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" },
};

export function riskLevel(score: number) {
  if (score >= 70) return { name: "높음", color: "#dc2626", cls: "bg-red-50 text-red-700 ring-1 ring-red-200" };
  if (score >= 50) return { name: "주의", color: "#ea580c", cls: "bg-orange-50 text-orange-700 ring-1 ring-orange-200" };
  return { name: "관찰", color: "#ca8a04", cls: "bg-yellow-50 text-yellow-800 ring-1 ring-yellow-200" };
}

export function fmtDate(s: string | null | undefined, withTime = true) {
  if (!s) return "-";
  const d = new Date(s);
  const p = (n: number) => String(n).padStart(2, "0");
  const base = `${d.getMonth() + 1}/${p(d.getDate())}`;
  return withTime ? `${base} ${p(d.getHours())}:${p(d.getMinutes())}` : base;
}

export function hoursText(h: number) {
  if (h < 1) return "1시간 이내";
  if (h < 48) return `${Math.round(h)}시간`;
  return `${(h / 24).toFixed(1)}일`;
}

export const EDC_CENTER: [number, number] = [35.1395, 128.9135];
