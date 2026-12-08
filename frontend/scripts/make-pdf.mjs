import { fileURLToPath } from "node:url";
// 스크린샷을 설명과 함께 PDF 한 파일로 묶기 (Edge 인쇄 엔진 사용)
//   node scripts/make-pdf.mjs
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync } from "node:fs";

const DIR = fileURLToPath(new URL("../../screenshots/", import.meta.url)).replaceAll("\\", "/");
const OUT = `${DIR}보탬_화면설계_시제품.pdf`;
const img = (f) => `data:image/png;base64,${readFileSync(DIR + f).toString("base64")}`;

const citizen = [
  ["citizen-01-home.png", "① 첫 화면", "회원가입·앱 설치 없이 신고(선택 가입 시 '나의 보탬' 점수 적립). 우리 동네 신고 현황(숫자를 누르면 유형별·처리 단계·숨은 문제 상세)과 처리 흐름 안내"],
  ["citizen-02a-step1-category.png", "② 신고 1단계 · 불편 유형", "전문 용어 대신 '물이 고여요'처럼 쉬운 말과 큰 그림 버튼. 잘 모르면 AI가 알맞게 분류"],
  ["citizen-02b-step2-location.png", "③ 신고 2단계 · 위치 확인", "'여기가 맞나요?' 지도 핀으로 위치 확인, 주소 자동 표시. QR로 열면 위치 자동 입력"],
  ["citizen-03-similar.png", "④ 신고 3단계 · 내용과 비슷한 신고", "작성 중 AI가 근처의 같은 문제 신고를 찾아 '나도 겪었어요'로 합류 유도 → 중복 신고 감소"],
  ["citizen-03b-step4-confirm.png", "⑤ 신고 4단계 · 확인과 동의", "입력 내용 요약 확인, 처리 결과 알림(선택·암호화 저장), 개인정보 동의와 사진 자동 가림 안내"],
  ["citizen-04-done.png", "⑥ 접수 완료", "접수번호와 조회용 비밀번호 발급 (비밀번호는 해시로만 저장)"],
  ["citizen-05-lookup.png", "⑦ 처리 상태 조회", "처리 단계, 함께 묶인 신고 안내, 담당 부서 회신, 알림 내역. 현장 점검 전 신고 취소·사진 보완 가능"],
  ["citizen-06-reward.png", "⑦-2 시민 참여 리워드 '나의 보탬' 안내", "신고 건수보다 담당 부서가 확인(+10점)·처리(+10점)한 신고에 점수를 더 줌(활동기여). 신고참여(접수 +3·사진 +2)·공감참여(+1)는 합쳐 하루 10점 상한으로 도배 방지. 점수별 보탬 배지 5단계(새싹 이웃~명예 시민)와 혜택, 도전 배지 6종, 배지별 회원 수만 공개(닉네임·순위 비공개)"],
  ["citizen-08-me.png", "⑦-3 나의 보탬 (선택 회원)", "선택 회원가입(휴대전화 암호화·비밀번호 단방향 해시) 후 나의 보탬 점수와 신고참여·공감참여·활동기여 점수, 다음 배지까지 남은 점수·배지 혜택, 도전 배지 진행도, 보탬 기록, 접수번호 없이 모아 보는 내 신고. 탈퇴 시 회원 정보 즉시 삭제, 신고는 계정과 분리해 보존"],
];
const admin = [
  ["admin-00-login.png", "⑧ 관리자 로그인", "관리자·담당자 전용 로그인. 비밀번호는 PBKDF2 해시로 저장, 서명된 세션 쿠키(HttpOnly, 8시간). 관리자는 이상징후 판단·병합·분리·업무 생성, 담당자는 조회와 배정 업무 처리 (역할 기반 권한)"],
  ["admin-01-overview.png", "⑨ 통합현황", "맨 위 '오늘 할 일'에 승인 대기 AI 초안·업무 없는 고위험·기한 지난 업무·24시간 안 마감만 모아 표시하고, 오른쪽 위에서 성과지표 달성 현황으로 이동. 신고 현황 · 이상징후 현황 · 조치 현황을 한 화면에. 각 영역을 누르면 신고관리·이상징후 관리·업무처리 등 상세 화면으로 이동. 담당 업무 없는 고위험 이상징후 경고, 최근 분석·처리 이력, 기상청 실시간 기상"],
  ["admin-01b-alerts.png", "⑨-2 경보 센터", "담당 업무가 없는 고위험 이상징후, 점검 기한 지연, 새 이상징후 발견, 내 업무 배정을 상단 종 아이콘으로 알림. 메신저 웹훅을 설정하면 고위험 발생 시 즉시 전송"],
  ["admin-02-map.png", "⑩ 지도관제", "시민 신고·이상징후 그룹(색=위험도)·시설물 레이어를 켜고 끄며 유형별로 필터. 지도에서 신고나 그룹을 누르면 요약 패널이 열리고 상세 화면으로 이동"],
  ["admin-03-reports.png", "⑪ 신고관리", "신고 목록 검색·필터(유형·상태·이상징후 연결 여부·시민 유형≠AI 유형). 시민이 고른 유형과 AI가 판단한 유형을 나란히 표시. 행을 누르면 신고 상세로 이동"],
  ["admin-04-report-detail.png", "⑫ 신고 상세", "신고 내용·첨부 사진·위치, 시민 유형 vs AI 유형, AI 구조화 결과(시설·증상·위험), AI 연관성 판단과 근거, 비슷한 신고, 소속 이상징후 그룹, 처리 상태 변경과 처리 이력. (시민 앱에서 실제 접수한 신고)"],
  ["admin-05-ai.png", "⑬ AI 분석결과", "연결 후보 쌍·AI 판단 수행·연관 있음/없음/보류·최종 연결·관리자 검토와 일치율. 5단계 판단 기준 공개(설명 가능한 AI). 신고 쌍별 의미 유사도·거리·시간·규칙 점수·AI 판단 이유 목록"],
  ["admin-06-clusters.png", "⑭ 이상징후 관리", "AI가 발견한 문제 그룹(서로 연관된 신고 묶음)을 위험도 순으로 표시. 상태(검토 필요·연관 인정·조치 완료·오탐) 관리. 카드를 누르면 상세로 이동"],
  ["admin-07-cluster-detail.png", "⑮ 이상징후 상세", "AI 요약(무슨 일·원인·조치), 위험도 산출 근거, 연결된 신고 표(행을 누르면 원문과 AI 연결 근거 표시), 관리자 판단(연관 인정·오탐 처리·현장 점검 요청·연결 해제), 현장 점검 항목, 업무처리, 분석이력. ※ 실제 사례: 7번 '하천 산책로 악취'는 정답상 무관한 신고인데, 새로 접수된 6번 신고와의 AI 판단(연관 78%)으로 묶였습니다. AI는 후보만 제시하고, 담당자가 '이 신고를 그룹에서 빼기'로 바로잡으면 그 판단이 이후 재분석에도 우선 적용됩니다."],
  ["admin-07b-merge.png", "⑮-2 이상징후 병합·분리", "관리자가 같은 원인이라고 판단하면 반경 1.5km 이내 다른 그룹과 병합하고, 원인이 다른 신고는 선택해 새 그룹으로 분리. 관리자 판단은 신고 쌍 단위로 저장되어 AI 재분석 후에도 유지되며 분석이력에 기록"],
  ["admin-08-risk.png", "⑯ 위험도", "이상징후 그룹을 위험 점수(0~100) 순으로 한 줄씩 표시(총점·상태·제목). 높음·주의·관찰로 거르고, 행을 누르면 점수를 구성한 요인(연결 신고 수·시민 공감·안전 위험 표현·위험 요소·취약 이용자·단기간 집중)과 신고 유형, 위험도 변화가 펼쳐짐"],
  ["admin-09-response.png", "⑰ 대응권고", "이상징후별 위험도·제목·담당 부서·업무 상태를 한 줄로 표시. 행을 누르면 AI 권고 조치와 현장 점검 항목, 업무 보기 또는 점검 요청 버튼이 펼쳐짐. 담당 부서를 누르면 그 부서의 업무 목록으로 이동하고, 위쪽에서 부서별로 걸러 업무가 없는 이상징후를 확인"],
  ["admin-10-tasks.png", "⑱ 업무처리", "현장 점검 업무를 요청 → 담당자 배정 → 처리 중 → 완료 단계별 보드로 관리. 기한 지연·긴급·점검 항목 진행률 표시. 카드를 누르면 업무 상세로 이동"],
  ["admin-11-task-detail.png", "⑲ 업무 상세", "담당자 지정, 상태 변경, 점검 항목 체크. 내부 기록(비공개)과 시민 회신을 분리하며, 'AI 회신 초안'은 체크한 점검 항목·현장 메모에 있는 사실만으로 회신문을 작성(하지 않은 조치는 약속하지 않음). 회신 없이는 완료 불가, 완료하면 관련 신고가 '처리 완료'로 바뀌고 시민 앱·알림으로 전달"],
  ["admin-12-history.png", "⑳ 분석이력", "AI 엔진의 그룹 생성·신고 연결·위험도 변경과 관리자·담당자의 판단·업무 처리 이력을 시간순으로 기록. 기록 주체·이벤트 유형별 필터, 그룹명을 누르면 상세로 이동"],
  ["admin-13-simulation.png", "㉑ 디지털트윈 시뮬레이션 · 재난(집중호우)", "5-2 필요기술(재난·교통 시뮬레이션, AI 자율 운용, 디지털트윈) 대응. 강수 강도(기상청 예보 또는 10~80mm)를 바꾸면 이상징후·시민 신고·시설물 레이어를 겹쳐 영향 구역과 우선순위, 관련 시설물, 예상 점검 시간, AI 권고 사전 조치를 계산. 산정 기준과 가정을 함께 공개하고 결과는 GeoJSON으로 디지털트윈에 연계"],
  ["admin-13b-simulation-traffic.png", "㉑-2 디지털트윈 시뮬레이션 · 교통(공사 차량·도로 통제)", "공사 지점과 통제 수준(등교 시간 집중·부분 통제·전면 통제)을 고르면 영향 반경 안의 통학로·보행 위험 구역과 CCTV·가로등을 찾고 사전 조치를 제시. '업무 초안 만들기'로 업무가 없는 우선순위 상·중 구역을 AI 자율 운용 초안으로 넘김. 위쪽 숫자 칸(영향 구역·시설물·관련 신고 등)을 누르면 해당 목록과 상세 화면으로 이동"],
  ["admin-13c-simulation-action.png", "㉑-3 디지털트윈 시뮬레이션 · 사전 조치 상세", "AI 권고 사전 조치를 누르면 담당 부서와 담당자, 협조 기관, 시점, 처리 절차, 완료 기준, 조치 대상(CCTV·구역 등)이 표시됨. 대상을 누르면 지도에서 위치를 확인하고, 담당 부서 업무 목록으로 바로 이동"],
  ["admin-14-policy.png", "㉒ 정책 수요 리포트", "반복·구조적 도시문제를 정책·예산·정비 사업 수요로 정리. 핵심 발견은 우선순위(상·중·하)와 제목만 보이고 누르면 상세로 이동. 예산·정비 사업 제안과 추가로 필요한 데이터는 체크한 뒤 확인을 누르면 처리 화면으로 이동. 부산시 민원 통계를 기준선으로 활용"],
  ["admin-14b-policy-finding.png", "㉒-2 정책 수요 · 핵심 발견 상세", "근거 통계, 정책 수요, 제안 조치와 함께 근거가 된 이상징후로 바로 이동하고, 담당 부서의 대응권고·업무 목록으로 연결"],
  ["admin-14c-policy-actions.png", "㉒-3 정책 수요 · 선택 항목 처리", "체크한 예산 제안·필요 데이터마다 처리할 수 있는 화면(디지털트윈 시뮬레이션, 부서별 대응권고, 지도관제, 연계·보안 등)을 연결"],
  ["admin-14d-policy-print.png", "㉒-4 정책 수요 · 보고서 인쇄·PDF", "리포트 전체(요약 통계·핵심 발견·예산 제안·필요 데이터·근거 이상징후)를 A4 보고서 형식으로 펼침. 브라우저 인쇄에서 PDF로 저장해 예산 부서·의회 보고에 바로 사용. 관리자 메뉴는 인쇄에서 자동으로 빠짐"],
  ["admin-15-busan.png", "㉓ 부산 민원 동향 (실데이터)", "부산광역시 민원 통계 OpenAPI 4종(통합민원·국민신문고·120콜센터·상담민원) 실시간 연동. 월별 추이, 국민신문고 분야별(도시 인프라·생활환경 비중), 처리기간 분포, 접수 경로 — 문제 규모 근거와 기준선"],
  ["admin-16-security.png", "㉔ 연계·보안", "디지털트윈·통합플랫폼 연계용 GeoJSON과 엑셀 CSV 내보내기, 사진 가림·마스킹·연락처 암호화 현황, 처리 완료 1년 후 개인정보 자동 파기, 도배 신고 방지, 시민 알림 발송 내역, 로그인·내보내기 감사 기록"],
  ["admin-17-automation.png", "㉕ AI 자율 운용 (담당자 승인형)", "조건 감지 → AI 업무 초안 → 담당자 승인 → 현장 점검 업무. 규칙: 고위험 이상징후 업무 자동 배정, 기상청 예보 강우 대비 선제 점검, 시뮬레이션 결과 업무화. AI는 업무를 확정하지 않고 초안만 만들며, 반려 제안은 7일간 재생성하지 않음. 30분마다 자동 점검, 모든 제안·승인·반려는 분석이력에 기록"],
  ["admin-18-kpi.png", "㉖ 성과지표 (계획서 5-1 실측)", "계획서의 성과지표 7종(연결 정밀도·실제 문제 확인율·중복 신고 감소·착수 시간·근거 제공률·선제 점검 적중률·자율 운용 승인율)을 운영 데이터에서 그대로 계산. 데이터가 없으면 '측정 전'으로 두고 숫자를 만들지 않음. 지표를 누르면 산식·구성·근거 화면으로 이동"],
  ["admin-18b-kpi-hit.png", "㉖-2 성과지표 · 선제 점검 적중률", "저장된 시뮬레이션마다 이후 7일 동안 들어온 관련 신고를 구역과 대조. 신고가 생긴 구역 중 미리 상·중으로 산정한 비율이 적중률. 놓친 사례도 그대로 표시"],
  ["admin-18c-simulation-run.png", "㉖-3 시뮬레이션 기록 · 사후 신고 대조", "그날까지의 데이터로 돌린 시뮬레이션 구역(색=예측 우선순위)과 이후 실제 신고 위치를 겹쳐 적중·놓침을 구역별로 판정. 시뮬레이션 화면의 '결과 기록' 또는 '업무 초안 만들기' 때 자동 저장"],
];

const css = `
@page { size: A4 landscape; margin: 12mm; }
* { box-sizing: border-box; }
body { font-family: "Malgun Gothic", "Pretendard", sans-serif; color: #0f172a; margin: 0; }
.page { page-break-after: always; height: 186mm; display: flex; flex-direction: column; }
.page:last-child { page-break-after: auto; }
h1 { font-size: 26pt; margin: 0; color: #0f3d5c; }
h2 { font-size: 15pt; margin: 0 0 2mm; color: #0f3d5c; }
.sub { color: #475569; font-size: 11pt; }
.badge { display: inline-block; background: #fef3c7; color: #92400e; border-radius: 99px; padding: 1mm 3mm; font-size: 9pt; font-weight: 700; }
.row { display: flex; gap: 5mm; flex: 1; min-height: 0; }
.cell { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.cell img { width: 100%; object-fit: contain; object-position: top; border: 0.3mm solid #cbd5e1; border-radius: 2mm; }
.shot { flex: 1; min-height: 0; overflow: hidden; border: 0.3mm solid #cbd5e1; border-radius: 2mm; }
.shot img { width: 100%; height: auto; display: block; border: 0; border-radius: 0; }
.cap { margin-top: 2mm; font-size: 9pt; color: #334155; line-height: 1.45; }
.cap b { color: #0f3d5c; font-size: 10.5pt; }
.full img { max-height: 150mm; width: auto; max-width: 100%; align-self: center; }
.long { display: flex; gap: 6mm; flex: 1; min-height: 0; }
.long img { height: 100%; width: auto; border: 0.3mm solid #cbd5e1; border-radius: 2mm; }
.long .cap { flex: 1; font-size: 10.5pt; }
.cover { justify-content: center; gap: 5mm; }
ul { margin: 2mm 0 0; padding-left: 5mm; font-size: 11pt; line-height: 1.7; color: #334155; }
`;

const cap = (t, d) => `<div class="cap"><b>${t}</b><br>${d}</div>`;
let html = `<!doctype html><meta charset="utf-8"><style>${css}</style>`;

html += `<div class="page cover">
  <div class="badge">2026 국가시범도시 AI 아이디어·기술 공모전 · Track 02</div>
  <h1>보탬</h1>
  <div class="sub" style="font-size:14pt">시민 신고 연결 분석 기반 잠재 도시문제 조기발견 서비스 — 시제품 화면</div>
  <ul>
    <li>시민 신고 웹앱(PWA): 모바일 브라우저에서 바로 신고, 비슷한 신고 안내, 처리 상태 조회</li>
    <li>관리자 대시보드: 통합현황 · 지도관제 · 신고관리 · AI 분석결과 · 이상징후 관리 · 위험도 · 대응권고 · 업무처리 · 분석이력 + 강수 선제 점검 · 정책 수요 리포트</li>
    <li>AI: 임베딩(의미 유사도) + 공간·시간·유형 규칙 점수로 후보 선정 → LLM이 공통 원인 가능성과 근거 판단</li>
    <li>연계 데이터: 기상청 단기예보(실시간), 부산시 민원 통계 OpenAPI 4종(실시간), VWorld 배경지도·주소</li><li>개인정보 보호: 사진 얼굴·번호판 자동 가림·EXIF 삭제(원본 미보관), AI 전송 전 전화번호 등 마스킹, 관리자 로그인·역할 권한</li>
  </ul>
  <div class="sub" style="margin-top:4mm">※ 화면의 신고·시설물 데이터는 시연용 가상 데이터이며 실제 발생 사실을 의미하지 않습니다. 기상 정보는 실제 기상청 API 연동 값입니다.</div>
</div>`;

// 시민 앱: 신고 흐름 5장 + 조회·리워드 4장 (2쪽)
for (const [i, part] of [citizen.slice(0, 5), citizen.slice(5)].entries())
  html += `<div class="page"><h2>시민 신고 웹앱 (모바일)${i ? " — 조회·시민 참여 리워드" : ""}</h2><div class="row">${part
    .map(([f, t, d]) => `<div class="cell"><div class="shot"><img src="${img(f)}"></div>${cap(t, d)}</div>`).join("")}</div></div>`;

// PNG 크기 (IHDR)
const dims = (f) => { const b = readFileSync(DIR + f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

// 관리자: 한 장씩. 아주 긴 화면(상세)은 위·아래 두 조각을 나란히 배치해 글씨가 읽히게 함
for (const [f, t, d] of admin) {
  const [w, h] = dims(f);
  if (h / w > 1.4) {
    const colW = 134; // mm
    const halfH = (colW * h) / w / 2;
    const half = (top) => `<div style="width:${colW}mm;height:${halfH}mm;overflow:hidden;border:0.3mm solid #cbd5e1;border-radius:2mm">
      <img src="${img(f)}" style="width:${colW}mm;display:block;margin-top:${top ? 0 : -halfH}mm"></div>`;
    html += `<div class="page"><h2>관리자 대시보드 — ${t.slice(2)}</h2><div style="display:flex;gap:5mm">${half(true)}${half(false)}</div>${cap(t, d)}</div>`;
    continue;
  }
  const long = h / w > 0.9;
  html += long
    ? `<div class="page"><h2>관리자 대시보드 — ${t.slice(2)}</h2><div class="long"><img src="${img(f)}">${cap(t, d)}</div></div>`
    : `<div class="page full"><h2>관리자 대시보드 — ${t.slice(2)}</h2><img src="${img(f)}">${cap(t, d)}</div>`;
}

const tmp = `${DIR}_pdf.html`;
writeFileSync(tmp, html);
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
await page.goto(`file:///${tmp}`);
await page.pdf({ path: OUT, format: "A4", landscape: true, printBackground: true, preferCSSPageSize: true });
if (process.env.PREVIEW) {  // 인쇄 레이아웃 미리보기 이미지 (검수용)
  await page.setViewportSize({ width: 1047, height: 703 }); // A4 가로 - 여백
  await page.emulateMedia({ media: "print" });
  await page.screenshot({ path: process.env.PREVIEW, fullPage: true });
}
await browser.close();
console.log("saved", OUT);
