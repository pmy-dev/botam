import { Link, useLocation } from "react-router-dom";
import { CheckCircle2, Copy, KeyRound, Sparkles } from "lucide-react";

export default function Done() {
  const { state } = useLocation() as { state: { receipt_code: string; lookup_token: string; notify?: boolean } | null };
  const r = state ?? { receipt_code: "CS-000000-0000", lookup_token: "------", notify: false };
  return (
    <div className="flex-1 px-5 pb-10 pt-10 text-center">
      <div aria-hidden="true" className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-50"><CheckCircle2 size={44} className="text-emerald-500" /></div>
      <h2 className="mt-4 text-[22px] font-extrabold text-ink">신고가 접수되었어요</h2>
      <p className="mt-1.5 text-[14px] text-mute">소중한 신고 감사합니다. 처리 상황은 아래 번호로 확인할 수 있어요.</p>

      <div className="mt-6 rounded-[22px] bg-white p-5 text-left ring-1 ring-warm-line">
        <div className="label">접수번호</div>
        <div className="mt-1 flex items-center justify-between">
          <span className="font-mono text-[22px] font-extrabold tracking-wide text-teal-d">{r.receipt_code}</span>
          <button onClick={() => navigator.clipboard?.writeText(`${r.receipt_code} / ${r.lookup_token}`)} aria-label="접수번호와 조회용 비밀번호 복사" className="flex items-center gap-1 text-xs font-semibold text-mute"><Copy size={14} /> 복사</button>
        </div>
        <div className="mt-4 flex items-center gap-1 label"><KeyRound size={12} /> 조회용 비밀번호</div>
        <div className="mt-1 font-mono text-[22px] font-extrabold tracking-[0.3em] text-ink">{r.lookup_token}</div>
        <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-[12px] leading-relaxed text-amber-800">비밀번호는 보안을 위해 다시 보여드릴 수 없어요. 화면을 캡처하거나 메모해 두세요.</p>
        {r.notify && <p className="mt-2 rounded-lg bg-emerald-50 p-2.5 text-[12px] leading-relaxed text-emerald-800">알림을 신청하셨어요. 현장 점검 시작과 조치 완료 때 문자로 알려드립니다.</p>}
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-2xl bg-teal-l p-4 text-left text-[13px] leading-relaxed text-teal-d">
        <Sparkles size={16} className="mt-0.5 shrink-0" />
        AI가 근처의 비슷한 신고와 함께 분석해, 공통 원인이 의심되면 담당 부서에 우선 점검을 제안합니다.
      </div>

      <div className="mt-6 grid grid-cols-2 gap-2">
        <Link to={`/citizen/lookup?code=${r.receipt_code}&token=${r.lookup_token}&auto=1`} className="btn-ghost !rounded-[22px] !border-warm-line !bg-white !text-teal-d py-3">처리 상태 조회</Link>
        <Link to="/citizen" className="btn-primary !rounded-[22px] !bg-teal py-3">처음으로</Link>
      </div>
    </div>
  );
}
