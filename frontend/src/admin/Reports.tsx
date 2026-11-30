import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Download, Image, Radar, Search, Sparkles } from "lucide-react";
import { api, type Json } from "../lib/api";
import { CATEGORY, fmtDate, STATUS } from "../lib/format";
import { PageHeader } from "../components/ui";

const SEV: Record<string, string> = { high: "bg-red-50 text-red-700", medium: "bg-orange-50 text-orange-700", low: "bg-surf-2 text-slate-500" };
const SEV_KO: Record<string, string> = { high: "높음", medium: "보통", low: "낮음" };

export default function Reports() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const [rows, setRows] = useState<Json[]>([]);
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [page, setPage] = useState(0);
  const PAGE = 50;
  const category = sp.get("category") ?? "";
  const status = sp.get("status") ?? "";
  const clustered = sp.get("clustered") ?? "";

  useEffect(() => {
    const p = new URLSearchParams();
    if (category) p.set("category", category);
    if (status) p.set("status", status);
    if (clustered) p.set("clustered", clustered);
    if (sp.get("q")) p.set("q", sp.get("q")!);
    if (sp.get("mismatch")) p.set("mismatch", "true");
    api.get(`/reports?${p}`).then((d) => { setRows(d); setPage(0); });
  }, [sp]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n); };

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="신고관리" desc="시민 신고의 내용·사진·유형(시민 선택 / AI 판단)을 확인하고 처리 상태를 관리합니다. 행을 누르면 상세 화면으로 이동합니다."
        right={<div className="flex gap-2"><a href="/api/export/reports.csv" className="btn-ghost py-1.5 text-xs"><Download size={13} /> 엑셀(CSV)</a><a href="/api/export/reports.geojson" className="btn-ghost py-1.5 text-xs"><Download size={13} /> GeoJSON</a></div>} />
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <div className="flex flex-1 items-center gap-2 rounded-xl bg-surf-1 px-3 py-2 ring-1 ring-outline-v">
          <Search size={15} className="text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && set("q", q)} placeholder="제목·내용·주소 검색" className="flex-1 bg-transparent text-sm outline-none" />
        </div>
        <select value={category} onChange={(e) => set("category", e.target.value)} className="rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-outline-v">
          <option value="">전체 유형</option>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
        </select>
        <select value={status} onChange={(e) => set("status", e.target.value)} className="rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-outline-v">
          <option value="">전체 상태</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
        </select>
        <select value={clustered} onChange={(e) => set("clustered", e.target.value)} className="rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-outline-v">
          <option value="">이상징후 연결 전체</option><option value="true">이상징후 그룹에 연결됨</option><option value="false">단독 신고</option>
        </select>
        <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={!!sp.get("mismatch")} onChange={(e) => set("mismatch", e.target.checked ? "1" : "")} className="accent-navy-800" /> 시민 유형≠AI 유형</label>
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-surf-3 px-4 py-2.5 text-xs text-slate-500">총 {rows.length}건</div>
        <table className="w-full text-[13px]">
          <thead className="bg-surf-1 text-left text-[11px] font-semibold text-slate-500">
            <tr>
              <th className="px-4 py-2">접수번호</th><th className="px-2 py-2">제목</th><th className="px-2 py-2">시민 선택 유형</th>
              <th className="px-2 py-2"><span className="flex items-center gap-1"><Sparkles size={11} />AI 판단 유형</span></th>
              <th className="px-2 py-2">위험</th><th className="px-2 py-2">발생</th><th className="px-2 py-2">이상징후</th><th className="px-2 py-2">상태</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(page * PAGE, (page + 1) * PAGE).map((r) => (
              <tr key={r.id} onClick={() => nav(`/admin/reports/${r.id}`)} className="cursor-pointer border-t border-surf-3 hover:bg-navy-50/50">
                <td className="px-4 py-2.5 font-mono text-[12px] text-slate-500">{r.receipt_code}</td>
                <td className="max-w-[320px] px-2 py-2.5">
                  <div className="flex items-center gap-1.5 truncate font-semibold text-slate-800">{r.title}{r.image_count > 0 && <Image size={13} className="shrink-0 text-slate-400" />}</div>
                  <div className="truncate text-[11px] text-slate-400">{r.address?.replace("부산광역시 강서구 ", "")}</div>
                </td>
                <td className="px-2 py-2.5"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: CATEGORY[r.category]?.color }} />{r.category_name}</span></td>
                <td className="px-2 py-2.5">{r.ai_category && (
                  <span className={r.ai_category !== r.category ? "font-semibold text-violet-700" : "text-slate-600"}>{CATEGORY[r.ai_category]?.name}{r.ai_category !== r.category && " ⚑"}</span>)}</td>
                <td className="px-2 py-2.5">{r.severity && <span className={`chip ${SEV[r.severity]}`}>{SEV_KO[r.severity]}</span>}</td>
                <td className="px-2 py-2.5 text-slate-500">{fmtDate(r.occurred_at)}</td>
                <td className="px-2 py-2.5">{r.cluster_id ? <Link onClick={(e) => e.stopPropagation()} to={`/admin/clusters/${r.cluster_id}`} className="chip bg-navy-50 text-navy-700"><Radar size={11} />그룹 #{r.cluster_id}</Link> : <span className="text-[11px] text-slate-400">단독</span>}</td>
                <td className="px-2 py-2.5"><span className={`chip ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.name}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center justify-between border-t border-surf-3 px-4 py-2.5 text-xs text-slate-500">
          <span>{rows.length ? `${page * PAGE + 1}–${Math.min((page + 1) * PAGE, rows.length)} / ${rows.length}건` : "0건"}</span>
          <div className="flex gap-1">
            <button disabled={page === 0} onClick={() => setPage(page - 1)} className="btn-ghost py-1 text-xs disabled:opacity-40">이전</button>
            <button disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)} className="btn-ghost py-1 text-xs disabled:opacity-40">다음</button>
          </div>
        </div>
      </div>
    </div>
  );
}
