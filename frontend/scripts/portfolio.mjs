// 포트폴리오용 개별 상세 스크린샷 (공모전 제출본과 별개, 화면·상태를 빠짐없이 촬영)
//   node scripts/portfolio.mjs     (개발 서버 :5173, API :8000, 제출용 screenshot.mjs 를 먼저 한 번 돌려 시민 앱 화면 확보)
// 결과: ../../portfolio/<구역>/<번호>-<이름>.png  +  portfolio/README.md (목록·설명)
// 데이터를 바꾸지 않는다 (조회·화면 조작만). 시뮬레이션 '결과 기록'·'업무 초안' 버튼은 누르지 않음.
import { chromium } from "playwright-core";
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";

const BASE = "http://localhost:5173";
const ROOT = new URL("../../portfolio/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const SHOTS = new URL("../../screenshots/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
rmSync(ROOT, { recursive: true, force: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const index = []; // [폴더, 파일, 설명]
const safe = (s) => String(s).replace(/\p{Extended_Pictographic}\s*/gu, "").replace(/[\\/:*?"<>|·()\[\]'’,]/g, "").replace(/\s+/g, "_").slice(0, 40);

const browser = await chromium.launch({ channel: "msedge", args: ["--disable-gpu-rasterization", "--force-color-profile=srgb"] });
const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR" });
const p = await desk.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`));
await p.request.post(`${BASE}/api/auth/login`, { data: { username: "admin", password: "botam2026!" } });
const api = async (path) => (await p.request.get(`${BASE}/api${path}`)).json();

const counters = {};
async function shot(dir, name, desc, { full = true, el = null, wait = 1200 } = {}) {
  mkdirSync(`${ROOT}${dir}`, { recursive: true });
  counters[dir] = (counters[dir] ?? 0) + 1;
  const file = `${String(counters[dir]).padStart(2, "0")}-${safe(name)}.png`;
  await p.waitForLoadState("networkidle").catch(() => {});
  await sleep(wait);
  if (el) await el.screenshot({ path: `${ROOT}${dir}/${file}` });
  else { if (full) await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${ROOT}${dir}/${file}`, fullPage: full }); }
  index.push([dir, file, desc]);
  process.stdout.write(".");
}
const go = (path) => p.goto(`${BASE}${path}`);

// ---------------------------------------------------------------- 01 시민 앱 (제출용 촬영본 재사용: 실제 접수 흐름)
mkdirSync(`${ROOT}01_시민앱`, { recursive: true });
const CIT = { "citizen-01-home": "홈", "citizen-01b-stats-reports": "우리 동네 현황 · 접수된 신고", "citizen-01c-stats-resolved": "우리 동네 현황 · 처리 완료", "citizen-01d-stats-issues": "우리 동네 현황 · AI가 찾은 숨은 문제", "citizen-01e-issue-detail": "숨은 문제 상세 · 처리 단계", "citizen-02a-step1-category": "신고 1단계 · 불편 유형", "citizen-02b-step2-location": "신고 2단계 · 위치",
  "citizen-03-similar": "신고 3단계 · 근처 비슷한 신고 안내", "citizen-03b-step4-confirm": "신고 4단계 · 확인·동의", "citizen-04-done": "접수 완료",
  "citizen-05-lookup": "내 신고 조회 · 처리 단계", "citizen-06-reward": "보탬 안내 · 시민 참여 리워드", "citizen-07-join": "선택 회원가입",
  "citizen-08-me": "나의 보탬 · 점수·배지", "citizen-08b-home-member": "홈 · 회원 로그인 상태" };
let ci = 0;
for (const f of readdirSync(SHOTS).filter((f) => f.startsWith("citizen-")).sort()) {
  const key = f.replace(".png", "");
  const file = `${String(++ci).padStart(2, "0")}-${safe(CIT[key] ?? key)}.png`;
  copyFileSync(`${SHOTS}${f}`, `${ROOT}01_시민앱/${file}`);
  index.push(["01_시민앱", file, CIT[key] ?? key]);
}

// ---------------------------------------------------------------- 02 관리자 메인 화면
const MAIN = [
  ["/admin", "통합현황", "오늘 할 일 · 신고/이상징후/조치 현황 · 최근 이력"], ["/admin/map", "지도관제", "신고·이상징후·시설물 레이어"],
  ["/admin/reports", "신고관리", "신고 목록·필터"], ["/admin/ai", "AI 분석결과", "연관 판단 쌍·근거"], ["/admin/clusters", "이상징후 관리", "이상징후 그룹 목록"],
  ["/admin/risk", "위험도", "위험도 순위"], ["/admin/response", "대응권고", "부서별 대응권고"], ["/admin/automation", "AI 자율 운용", "규칙·승인 대기·결정 이력"],
  ["/admin/tasks", "업무처리", "현장 점검 업무"], ["/admin/history", "분석이력", "AI·담당자 이력 타임라인"], ["/admin/security", "연계·보안", "내보내기·개인정보 보호·감사 기록"],
  ["/admin/busan", "부산 민원 동향", "부산시 민원 통계 OpenAPI"], ["/admin/simulation", "디지털트윈 시뮬레이션", "집중호우 50mm"],
  ["/admin/policy", "정책 수요 리포트", "핵심 발견·예산 제안·필요 데이터"], ["/admin/kpi", "성과지표", "계획서 5-1 성과지표 7종 실측"],
  ["/admin/simulation/runs", "시뮬레이션 기록", "저장한 시뮬레이션과 적중률"],
];
for (const [path, name, desc] of MAIN) { await go(path); await shot("02_관리자_메인", name, `${name} — ${desc}`); }
await go("/admin");
await p.getByTitle("경보").click(); await p.getByText(/^경보 [0-9]+건/).waitFor();
await shot("02_관리자_메인", "경보 센터", "상단 종 · 경보 센터", { full: false });
await p.keyboard.press("Escape");

// ---------------------------------------------------------------- 03 이상징후 상세 (전체)
const clusters = await api("/clusters");
for (const c of clusters) {
  await go(`/admin/clusters/${c.id}`);
  await shot("03_이상징후_상세", `${c.id}-${c.title}`, `이상징후 #${c.id} ${c.title} (위험도 ${Math.round(c.risk_score)})`);
}
// 상세 안의 상호작용: 신고 펼침·병합·분리
const top = clusters[0];
await go(`/admin/clusters/${top.id}`);
await p.locator("tbody tr").first().waitFor(); await p.locator("tbody tr").first().click();
await shot("03_이상징후_상세", "연결 근거 펼침", `#${top.id} 신고를 펼쳐 연결 근거 보기`);
await p.getByRole("button", { name: "다른 그룹과 병합" }).click(); await p.getByText("병합할 그룹 선택").waitFor();
await shot("03_이상징후_상세", "병합 패널", "다른 그룹과 병합 패널", { full: false });
await p.keyboard.press("Escape");
for (const st of ["candidate", "confirmed", "resolved"]) {
  await go(`/admin/clusters?status=${st}`);
  await shot("03_이상징후_상세", `목록-${st}`, `이상징후 목록 · 상태 필터 ${st}`);
}

// ---------------------------------------------------------------- 04 위험도 · 대응권고 (행마다 펼침)
await go("/admin/risk");
const rowBtns = p.locator("main .card.overflow-hidden > div > button");
await rowBtns.first().waitFor();
const rn = await rowBtns.count();
for (let i = 0; i < rn; i++) {
  const b = rowBtns.nth(i);
  const label = (await b.innerText()).replace(/s+/g, " ").trim();
  await b.click(); await sleep(300);
  await shot("04_위험도_대응권고", `위험도-${String(i + 1).padStart(2, "0")}`, `위험도 ${i + 1}위 펼침 · ${label.slice(0, 70)}`, { el: b.locator(".."), wait: 400 });
  await b.click();
}
for (const l of ["높음", "주의", "관찰"]) {
  await go("/admin/risk");
  await p.locator("main button").filter({ hasText: new RegExp("^" + l) }).first().click();
  await shot("04_위험도_대응권고", `위험도-필터-${l}`, `위험도 필터 · ${l}`);
}
const recs = await api("/recommendations");
const depts = [...new Set(recs.map((r) => r.suggested_agency).filter(Boolean))];
for (const d of depts) {
  await go(`/admin/response?dept=${encodeURIComponent(d)}`);
  const row = p.locator(".card div.cursor-pointer").first();
  if (await row.count()) await row.click();
  await shot("04_위험도_대응권고", `대응권고-${d}`, `대응권고 · ${d} (첫 행 펼침)`);
}

// ---------------------------------------------------------------- 05 신고 상세 (유형별 대표 + 상태별)
const reports = await api("/reports");
const list = Array.isArray(reports) ? reports : reports.items ?? [];
const picked = new Map();
for (const r of list) if (!picked.has(`c:${r.category}`)) picked.set(`c:${r.category}`, r);
for (const r of list) if (!picked.has(`s:${r.status}`)) picked.set(`s:${r.status}`, r);
const seen = new Set();
for (const [k, r] of picked) {
  if (seen.has(r.id)) continue; seen.add(r.id);
  await go(`/admin/reports/${r.id}`);
  await shot("05_신고_상세", `${r.id}-${r.title}`, `신고 #${r.id} ${r.title} (${k.startsWith("c:") ? "유형 대표" : "상태 대표"})`);
}
for (const st of ["reviewing", "in_progress", "resolved"]) { await go(`/admin/reports?status=${st}`); await shot("05_신고_상세", `목록-${st}`, `신고 목록 · 상태 ${st}`); }

// ---------------------------------------------------------------- 06 업무 상세 (전체)
const tasks = await api("/tasks");
for (const t of tasks) { await go(`/admin/tasks/${t.id}`); await shot("06_업무_상세", `${t.id}-${t.cluster_title ?? t.department}`, `업무 #${t.id} · ${t.department} · ${t.status}`); }
for (const d of [...new Set(tasks.map((t) => t.department))]) { await go(`/admin/tasks?dept=${encodeURIComponent(d)}`); await shot("06_업무_상세", `부서-${d}`, `업무 목록 · 부서 필터 ${d}`); }

// ---------------------------------------------------------------- 07 디지털트윈 시뮬레이션 (시나리오·상세 창 전부)
const RAIN = [["forecast", "기상청 예보"], ["10", "시간당 10mm"], ["30", "30mm"], ["50", "50mm"], ["80", "80mm"]];
const PANELS = [["영향 구역", "영향 구역"], ["우선순위 상", "우선순위 상 구역"], ["업무 없는 상·중", "업무 없는 상·중 구역"], ["관련 시설물", "관련 시설물"], ["관련 신고", "관련 신고"], ["예상 점검", "예상 점검 시간"]];
async function simDetails(prefix) {
  for (const [btn, name] of PANELS) {
    await p.locator("button[title='눌러서 상세 보기']").filter({ hasText: btn }).first().click();
    await sleep(400);
    await shot("07_시뮬레이션", `${prefix}-${name}`, `${prefix} · 숫자 칸 상세 · ${name}`, { full: false });
    await p.getByTitle("닫기").click();
  }
  const acts = p.locator("button[title='눌러서 담당 부서·처리 방법 보기']");
  const n = await acts.count();
  for (let i = 0; i < n; i++) {
    const t = (await acts.nth(i).innerText()).split("\n")[1] ?? `조치${i + 1}`;
    await acts.nth(i).click(); await p.getByText("사전 조치 상세").waitFor();
    await shot("07_시뮬레이션", `${prefix}-조치${i + 1}`, `${prefix} · 사전 조치 상세 · ${t}`, { full: false });
    await p.getByTitle("닫기").click();
  }
}
await go("/admin/simulation");
for (const [, label] of RAIN) {
  await p.getByRole("button", { name: new RegExp(label) }).first().click();
  await sleep(1500);
  await shot("07_시뮬레이션", `호우-${label}`, `재난 · 집중호우 ${label}`);
  if (label === "50mm" || label === "80mm") await simDetails(`호우 ${label}`);
}
await go("/admin/simulation?scenario=traffic");
await sleep(1500);
const sites = await p.locator("select option").evaluateAll((os) => os.map((o) => [o.value, o.textContent]));
for (const [v, name] of sites) {
  await p.locator("select").selectOption(v);
  for (const m of ["출퇴근·등교", "부분 통제", "전면 통제"]) {
    await p.getByRole("button", { name: new RegExp(m) }).click(); await sleep(1500);
    await shot("07_시뮬레이션", `교통-${name}-${m}`, `교통 · ${name?.replace("🚧 ", "")} · ${m}`);
  }
}
await p.locator("select").selectOption(sites[0][0]);
await p.getByRole("button", { name: /전면 통제/ }).click(); await sleep(1500);
await simDetails("교통 전면 통제");
const runs = await api("/simulation/runs");
for (const r of runs) { await go(`/admin/simulation/runs/${r.id}`); await shot("07_시뮬레이션", `기록-${r.id}-${r.title}`, `시뮬레이션 기록 #${r.id} · ${r.title} · 적중률 ${r.hit_rate ?? "판정 불가"}`); }

// ---------------------------------------------------------------- 08 정책 수요 리포트
const report = await api("/policy/report");
const nf = report?.content?.key_findings?.length ?? 0;
for (let i = 0; i < nf; i++) { await go(`/admin/policy/finding/${i}`); await shot("08_정책_리포트", `발견${i + 1}`, `핵심 발견 ${i + 1} · ${report.content.key_findings[i].title}`); }
const all = (k) => [...Array(report?.content?.[k]?.length ?? 0).keys()].join(",");
await go(`/admin/policy/actions?b=${all("budget_suggestions")}&g=${all("data_gaps")}`);
await shot("08_정책_리포트", "선택 항목 처리 전체", "예산 제안·필요 데이터 전부 선택 → 처리 화면 연결");
await go("/admin/policy/print"); await p.getByText("1. 요약 통계").waitFor();
await shot("08_정책_리포트", "보고서 인쇄 화면", "보고서 인쇄·PDF 화면");
await p.emulateMedia({ media: "print" });
await p.pdf({ path: `${ROOT}08_정책_리포트/정책수요리포트_인쇄본.pdf`, format: "A4", printBackground: true });
index.push(["08_정책_리포트", "정책수요리포트_인쇄본.pdf", "브라우저 인쇄로 만든 보고서 PDF (A4)"]);
await p.emulateMedia({ media: "screen" });

// ---------------------------------------------------------------- 09 성과지표
const kpi = await api("/kpi");
for (const k of kpi.kpis) { await go(`/admin/kpi/${k.key}`); await shot("09_성과지표", k.name, `${k.name} — ${k.value ?? "측정 전"}${k.value != null ? k.unit : ""} (목표 ${k.target_text})`); }

// ---------------------------------------------------------------- 10 AI 분석·이력·지도
await go(`/admin/map?focus=${top.id}`); await shot("10_AI분석_이력_지도", "지도관제-이상징후 선택", `지도관제 · 이상징후 #${top.id} 선택 패널`, { full: false });
for (const v of ["related", "unrelated", "uncertain"]) { await go(`/admin/ai?verdict=${v}`); await shot("10_AI분석_이력_지도", `AI판단-${v}`, `AI 분석결과 · 판단 ${v}`); }
for (const e of ["cluster_created", "report_linked", "risk_changed", "task_status", "automation_approved"]) { await go(`/admin/history?event=${e}`); await shot("10_AI분석_이력_지도", `이력-${e}`, `분석이력 · ${e}`); }

await browser.close();

// ---------------------------------------------------------------- 목록
const groups = [...new Set(index.map((x) => x[0]))];
const md = ["# 보탬 · 포트폴리오 화면", "", `촬영 ${new Date().toLocaleString("ko-KR")} · 1440×900 @2x (시민 앱 390×844 @2x) · 시연용 가상 데이터`, "",
  ...groups.flatMap((g) => [`## ${g.replace(/^\d+_/, "").replace(/_/g, " ")}`, "", "| 파일 | 내용 |", "|---|---|",
    ...index.filter((x) => x[0] === g).map(([d, f, t]) => `| [${f}](${encodeURI(`${d}/${f}`)}) | ${t.replace(/\|/g, "/")} |`), ""])];
writeFileSync(`${ROOT}README.md`, md.join("\n"), "utf8");
console.log(`\n${index.length}개 → ${ROOT}`);
if (errors.length) { console.log("페이지 오류:"); errors.forEach((e) => console.log(" ", e)); }
