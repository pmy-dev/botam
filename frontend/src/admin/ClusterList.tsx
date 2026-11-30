import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type Json } from "../lib/api";
import ClusterCard from "../components/ClusterCard";
import { Download } from "lucide-react";

const TABS = [
  { key: "", label: "전체" },
  { key: "candidate", label: "검토 필요" },
  { key: "confirmed", label: "연관 인정" },
  { key: "resolved", label: "조치 완료" },
  { key: "false_positive", label: "오탐 처리" },
];

export default function ClusterList() {
  const [sp] = useSearchParams();
  const [tab, setTab] = useState(sp.get("status") ?? "");
  const [list, setList] = useState<Json[]>([]);
  useEffect(() => { api.get(`/clusters${tab ? `?status=${tab}` : ""}`).then(setList); }, [tab]);

  return (
    <div className="space-y-4 p-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-on-surf">이상징후 관리</h1>
        <p className="mt-0.5 text-sm text-slate-500">AI가 발견한 문제 그룹(서로 연관된 신고 묶음)입니다. 확정이 아닌 후보이며, 카드를 누르면 근거를 확인하고 판단하는 상세 화면으로 이동합니다.</p>
      </div>
      <div className="flex items-center gap-1.5">
        <div className="ml-auto order-last"><a href="/api/export/clusters.geojson" className="btn-ghost py-1.5 text-xs"><Download size={13} /> 디지털트윈 연계 GeoJSON</a></div>
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${tab === t.key ? "bg-navy-800 text-white" : "bg-white text-slate-600 ring-1 ring-outline-v"}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {list.map((c) => <ClusterCard key={c.id} c={c} />)}
        {list.length === 0 && <div className="text-sm text-slate-400">해당하는 잠재 이슈가 없습니다.</div>}
      </div>
    </div>
  );
}
