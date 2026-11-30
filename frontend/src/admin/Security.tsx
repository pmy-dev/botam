import { useEffect, useState } from "react";
import { BellRing, Database, Download, EyeOff, FileClock, Image, KeyRound, ScrollText, ShieldBan, Trash2 } from "lucide-react";
import { api, type Json } from "../lib/api";
import { fmtDate } from "../lib/format";
import { PageHeader, Section, Stat } from "../components/ui";

const ACTION_KO: Record<string, string> = { login: "로그인", login_failed: "로그인 실패", export: "데이터 내보내기", retention_purge: "보관기간 파기 실행" };

const LINKS = [
  { href: "/api/export/clusters.geojson", name: "이상징후 그룹 GeoJSON", desc: "중심점·반경·위험도·권고 — 디지털트윈·도시통합운영센터 레이어 연계 (개인정보 없음)" },
  { href: "/api/export/reports.geojson", name: "시민 신고 GeoJSON", desc: "위치·유형·상태·소속 그룹 — 제목은 개인정보 마스킹, 본문·연락처·사진 제외" },
  { href: "/api/export/reports.csv", name: "신고 목록 CSV (엑셀)", desc: "접수번호·시민 유형·AI 유형·주소·상태·그룹 — 보고·통계용" },
  { href: "/api/export/tasks.csv", name: "점검 업무 CSV (엑셀)", desc: "담당 부서·담당자·상태·기한·점검 항목 진행률 — 업무 실적 보고용" },
];

export default function Security() {
  const [d, setD] = useState<Json>(null);
  const [msg, setMsg] = useState("");
  const load = () => api.get("/security/status").then(setD);
  useEffect(() => { load(); }, []);

  async function runRetention(dry: boolean) {
    try {
      const r = await api.post(`/security/retention/run?dry_run=${dry}`);
      setMsg(dry ? `점검 결과: 파기 대상 신고 ${r.reports}건` : `파기 완료: 신고 ${r.reports}건, 사진 ${r.images}장`);
      load();
    } catch (e) { setMsg((e as Error).message); }
  }
  if (!d) return <div className="p-8 text-slate-400">불러오는 중…</div>;
  const rt = d.retention;

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="연계·보안" desc="외부 시스템 데이터 연계(디지털트윈·통합플랫폼), 개인정보 보호 조치 현황, 보관기간 파기, 알림 발송과 감사 기록을 관리합니다." />

      <Section title="데이터 연계 (디지털트윈 · 도시통합플랫폼)" icon={<Database size={16} className="text-navy-500" />}>
        <div className="grid grid-cols-2 gap-2">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="flex items-start gap-3 rounded-xl border border-outline-v p-3 hover:border-navy-500/40">
              <Download size={16} className="mt-0.5 shrink-0 text-navy-500" />
              <div className="min-w-0"><div className="text-[13px] font-bold text-slate-800">{l.name}</div><div className="text-[12px] text-slate-500">{l.desc}</div>
                <code className="mt-1 block text-[11px] text-slate-400">GET {l.href}</code></div>
            </a>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-400">좌표계 EPSG:4326(WGS84). 로그인 세션이 필요하며 모든 내보내기는 감사 기록에 남습니다. 실증 시 기관 간 API 키 방식으로 전환.</p>
      </Section>

      <div className="grid grid-cols-3 gap-4">
        <Section title="개인정보 보호 조치" icon={<EyeOff size={16} className="text-violet-600" />}>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="가림 처리 사진" value={d.images.count} unit="장" />
            <Stat label="가린 얼굴" value={d.images.faces} unit="곳" />
            <Stat label="가린 번호판" value={d.images.plates} unit="곳" />
          </div>
          <div className="mt-3 flex items-start gap-1.5 text-[12px] text-slate-600"><Image size={13} className="mt-0.5 shrink-0" /> 업로드 즉시 얼굴·번호판 자동 가림, 사진 정보(EXIF) 삭제, 원본 미보관. 사진은 담당자만 열람.</div>
          <div className="mt-2 text-[12px] font-semibold text-slate-700">AI 전송 전 마스킹 항목</div>
          <div className="mt-1 flex flex-wrap gap-1">{d.masking_rules.map((r: string) => <span key={r} className="chip bg-violet-50 text-violet-700">{r}</span>)}</div>
          <div className="mt-3 flex items-center gap-1.5 text-[12px] text-slate-600"><KeyRound size={13} /> 알림 연락처 {d.contacts_encrypted}건 · AES 암호화 저장</div>
        </Section>

        <Section title={`보관기간 관리 (처리 완료 후 ${rt.retention_days}일)`} icon={<FileClock size={16} className="text-amber-600" />}>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="지금 파기 대상" value={rt.due_now} unit="건" tone={rt.due_now ? "text-red-600" : "text-on-surf"} />
            <Stat label="30일 내 도래" value={rt.due_within_30d} unit="건" />
            <Stat label="파기 완료 누계" value={rt.purged_total} unit="건" />
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-slate-600">매일 자동 실행. 사진·연락처 삭제, 본문은 개인정보를 가린 요약만 남기고 위치는 약 100m 단위로 낮춥니다. 유형·시기·처리 결과 등 통계 정보는 유지.</p>
          <div className="mt-2 flex gap-2">
            <button onClick={() => runRetention(true)} className="btn-ghost py-1.5 text-xs">대상 점검</button>
            <button onClick={() => runRetention(false)} className="btn-ghost py-1.5 text-xs text-red-600"><Trash2 size={13} /> 지금 파기 실행</button>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-400">마지막 실행 {rt.last_run ? fmtDate(rt.last_run.run_at) : "-"}{msg ? ` · ${msg}` : ""}</div>
        </Section>

        <Section title="장난·도배 신고 방지" icon={<ShieldBan size={16} className="text-red-500" />}>
          <ul className="space-y-1.5 text-[12.5px] text-slate-600">{d.rate_limits.map((r: string) => <li key={r}>· {r}</li>)}</ul>
          <p className="mt-2 text-[11px] text-slate-400">접속자 식별은 IP 해시로만 하며 IP 원문은 저장하지 않습니다.</p>
        </Section>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Section title={`시민 알림 발송 내역 (${d.notifications.count}건)`} icon={<BellRing size={16} className="text-navy-500" />}>
          {d.notifications.recent.length === 0 && <div className="text-sm text-slate-400">발송 내역이 없습니다.</div>}
          <ul className="space-y-2">
            {d.notifications.recent.map((n: Json, i: number) => (
              <li key={i} className="rounded-xl bg-surf-1 p-2.5 text-[12px]">
                <div className="flex items-center gap-2 text-slate-400"><span>{fmtDate(n.created_at)}</span><span>SMS · {n.to}</span><span className="chip bg-amber-50 text-amber-700">{n.status}</span></div>
                <div className="mt-0.5 text-slate-700">{n.message}</div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-400">시제품은 발송 대행사 연동 없이 기록만 남기는 모의 발송입니다. 실증 시 문자·알림톡 API를 연결합니다.</p>
        </Section>
        <Section title="감사 기록" icon={<ScrollText size={16} className="text-slate-500" />}>
          <table className="w-full text-[12px]">
            <tbody>
              {d.audit.map((a: Json, i: number) => (
                <tr key={i} className="border-t border-surf-3 first:border-0">
                  <td className="py-1.5 text-slate-400">{fmtDate(a.created_at)}</td>
                  <td className="py-1.5 font-semibold text-slate-700">{a.actor}</td>
                  <td className="py-1.5"><span className={`chip ${a.action === "login_failed" ? "bg-red-50 text-red-700" : "bg-surf-2 text-slate-600"}`}>{ACTION_KO[a.action] ?? a.action}</span></td>
                  <td className="py-1.5 text-slate-500">{a.detail?.target ?? (a.detail?.reports !== undefined ? `신고 ${a.detail.reports}건` : "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>
    </div>
  );
}
