// 제출용 스크린샷 자동 촬영 (Windows 기본 설치 Edge 사용)
//   npm run screenshot            (개발 서버 :5173, API :8000 이 떠 있어야 함)
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = "http://localhost:5173";
const OUT = new URL("../../screenshots/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const loginRes = await fetch("http://localhost:8000/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: "admin", password: "botam2026!" }) });
const adminCookie = loginRes.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const api = (p, init = {}) => fetch(`http://localhost:8000/api${p}`, { ...init, headers: { ...(init.headers ?? {}), cookie: adminCookie } }).then((r) => r.json());

// 지도 타일 경계선이 생기지 않도록 GPU 래스터 끔
const browser = await chromium.launch({ channel: "msedge", args: ["--disable-gpu-rasterization", "--force-color-profile=srgb"] });

async function shot(page, name, { full = false } = {}) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await sleep(1500); // 지도 타일·차트 애니메이션 대기
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: full });
  console.log("saved", name);
}

// 시연 대상: 배수 + 보행 신고가 섞인 잠재 이슈 (유형이 다른 신고가 연결된 사례)
const clusters = await api("/clusters");
const target = clusters.find((c) => c.categories.some((k) => k.code === "drainage") && c.categories.some((k) => k.code === "pedestrian")
  && c.status !== "resolved" && c.title.includes("산책로")) ?? clusters[0];
const before = target.report_count;
console.log("target cluster", target.id, target.title);

// ---------------- 시민 앱 (모바일)
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR" });
let p = await mobile.newPage();
await p.goto(`${BASE}/citizen`);
await shot(p, "citizen-01-home");
for (const [k, n] of [["reports", "b"], ["resolved", "c"], ["issues", "d"]]) {
  await p.goto(`${BASE}/citizen/stats/${k}`); await p.waitForLoadState("networkidle"); await p.waitForTimeout(600);
  await shot(p, `citizen-01${n}-stats-${k}`, { full: true });
}
await p.locator("a[href^=\"/citizen/issues/\"]").last().click(); await p.waitForURL("**/citizen/issues/**");
await shot(p, "citizen-01e-issue-detail", { full: true });

await p.goto(`${BASE}/citizen/new?lat=${target.lat}&lng=${target.lng}`);
const next = () => p.getByRole("button", { name: /다음으로/ }).click();
// ① 유형
await p.getByRole("button", { name: /물이 고여요/ }).click();
await shot(p, "citizen-02a-step1-category");
// ② 위치
await next();
await shot(p, "citizen-02b-step2-location");
// ③ 내용·사진 + 유사 신고
await next();
await p.getByPlaceholder(/제목/).fill("산책로에 물이 안 빠져요");
// 발생 시각: 대상 이슈의 마지막 신고 다음 날 아침 (며칠 지난 일을 신고하는 상황)
const occurred = new Date(new Date(target.last_seen_at).getTime() + 16 * 3600 * 1000);
const local = new Date(occurred.getTime() - occurred.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
await p.locator('input[type="datetime-local"]').fill(local);
await p.getByPlaceholder("언제부터").fill("공원 산책로가 비 온 뒤 이틀째 물에 잠겨 있어요. 유모차 끌고 지나가기 힘들고 자전거 도로도 미끄럽습니다.");
const panel = p.getByText("근처에 비슷한 신고가 있어요");
await panel.waitFor({ timeout: 15000 }).catch(() => console.log("유사 신고 패널 없음"));
await shot(p, "citizen-03-similar");
// ④ 확인·동의
await next();
await p.getByPlaceholder("휴대전화 번호").fill("010-1234-5678");
await p.locator('label:has-text("[선택] 연락처") input').check();
await p.locator('label:has-text("[필수] 개인정보") input').check();
await shot(p, "citizen-03b-step4-confirm");
await p.getByRole("button", { name: "신고 접수하기" }).click();
await p.waitForURL("**/citizen/done");
await shot(p, "citizen-04-done");
const code = (await p.locator(".font-mono").nth(0).textContent()).trim();
const token = (await p.locator(".font-mono").nth(1).textContent()).trim();

// AI 분석·연관 연결 대기 (새 신고가 기존 잠재 이슈에 합류하는지)
for (let i = 0; i < 15; i++) {  // 조회 API 요청 제한(10분 20회) 안에서 대기
  const d = await api(`/clusters/${target.id}`).catch(() => null);
  const st = await api(`/reports/lookup?receipt_code=${code}&token=${token}`);
  if (st.status === "in_progress" || (st.status !== "analyzing" && i > 8)) break;
  await sleep(2000);
}
await p.goto(`${BASE}/citizen/lookup?code=${code}&token=${token}`);
await p.getByRole("button", { name: "조회하기" }).click();
await p.getByText(/^현재 단계 ·/).waitFor();
await shot(p, "citizen-05-lookup", { full: true });

// 시민 참여 리워드 (선택 회원가입 · 보탬)
await p.goto(`${BASE}/citizen/reward`);
await p.getByText("보탬 점수 받는 방법").waitFor();
await shot(p, "citizen-06-reward", { full: true });
await p.goto(`${BASE}/citizen/join`);
await shot(p, "citizen-07-join", { full: true });
await p.goto(`${BASE}/citizen/login`);
await p.getByLabel("휴대전화 번호").fill("010-0000-2026");
await p.getByLabel("비밀번호").fill("citizen2026");
await p.getByRole("button", { name: "로그인" }).click();
await p.waitForURL("**/citizen/me");
await p.getByText("도전 배지").waitFor();
await shot(p, "citizen-08-me", { full: true });
await p.goto(`${BASE}/citizen`);
await p.getByText("나의 보탬").first().waitFor();
await shot(p, "citizen-08b-home-member");
await mobile.close();

// ---------------- 관리자 사이트 (PC)
const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR" });
p = await desk.newPage();
await p.goto(`${BASE}/admin/login`);
await shot(p, "admin-00-login");
await p.getByPlaceholder("아이디").fill("admin");
await p.getByPlaceholder("비밀번호").fill("botam2026!");
await p.getByRole("button", { name: "로그인" }).click();
await p.waitForURL(`${BASE}/admin`);
const cookie = (await desk.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
const aapi = (path) => fetch(`http://localhost:8000/api${path}`, { headers: { cookie } }).then((r) => r.json());
const myReport = (await aapi(`/reports?q=${encodeURIComponent("산책로에 물이 안 빠져요")}`))[0];
const tasks = await aapi("/tasks");
const task = tasks.find((t) => t.status === "in_progress") ?? tasks[0];
const simRun = (await aapi("/simulation/runs")).find((r) => r.hit_zones > 0 && r.hit_rate < 100) ?? (await aapi("/simulation/runs"))[0];

const pages = [
  ["admin-01-overview", "/admin", true],                                   // 통합현황
  ["admin-02-map", `/admin/map?focus=${target.id}`, false],                // 지도관제 (선택 패널)
  ["admin-03-reports", "/admin/reports", false],                           // 신고관리 목록
  ["admin-04-report-detail", `/admin/reports/${myReport.id}`, true],       // 신고 상세 (시민 앱 접수 건)
  ["admin-05-ai", "/admin/ai", false],                                     // AI 분석결과
  ["admin-06-clusters", "/admin/clusters", false],                         // 이상징후 관리
  ["admin-07-cluster-detail", `/admin/clusters/${target.id}`, true],       // 이상징후 상세
  ["admin-08-risk", "/admin/risk", true],                                  // 위험도
  ["admin-09-response", "/admin/response", false],                         // 대응권고
  ["admin-10-tasks", "/admin/tasks", true],                                // 업무처리
  ["admin-11-task-detail", `/admin/tasks/${task.id}`, true],               // 업무 상세
  ["admin-12-history", "/admin/history", false],                           // 분석이력
  ["admin-13-simulation", "/admin/simulation", true],                      // 디지털트윈 시뮬레이션 (집중호우 50mm)
  ["admin-14-policy", "/admin/policy", true],                              // 정책 수요 리포트
  ["admin-15-busan", "/admin/busan", true],                                // 부산 민원 동향 (실데이터)
  ["admin-16-security", "/admin/security", true],                          // 연계·보안
  ["admin-17-automation", "/admin/automation", true],                      // AI 자율 운용 (시뮬레이션 초안 승인 대기)
  ["admin-18-kpi", "/admin/kpi", true],                                    // 성과지표 7종 실측
  ["admin-18b-kpi-hit", "/admin/kpi/hit", true],                           // 선제 점검 적중률 상세
  ["admin-18c-simulation-run", `/admin/simulation/runs/${simRun?.id}`, true], // 시뮬레이션 기록 ↔ 사후 신고 대조
];
for (const [name, path, full] of pages) {
  await p.goto(`${BASE}${path}`);
  if (name === "admin-07-cluster-detail") {  // 신고 한 건을 펼쳐 연결 근거를 함께 보여줌
    await p.locator("tbody tr").first().waitFor();
    await p.locator("tbody tr").first().click();
    await p.evaluate(() => window.scrollTo(0, 0));
  }
  if (name === "admin-09-response") {  // 1위 이상징후를 펼쳐 AI 권고·점검 항목을 함께 보여줌
    await p.locator(".card div.cursor-pointer").first().waitFor();
    await p.locator(".card div.cursor-pointer").first().click();
  }
  if (name === "admin-08-risk") {  // 1위 이상징후를 펼쳐 점수 구성 요인을 함께 보여줌
    await p.locator(".card button").first().waitFor();
    await p.locator(".card button").first().click();
  }
  if (name === "admin-11-task-detail") {  // 점검 항목 일부 체크 → AI 시민 회신 초안
    const boxes = p.locator("label:has(input[type=checkbox])");
    await boxes.first().waitFor();
    for (let i = 0, n = 0; i < (await boxes.count()) && n < 3; i++) {
      if (!(await boxes.nth(i).locator("input").isChecked())) { await boxes.nth(i).click(); n++; }
    }
    await p.getByRole("button", { name: /AI 회신 초안/ }).click();
    await p.getByText(/회신 초안을 만들었습니다|기본 틀로/).waitFor({ timeout: 30000 });
    await p.evaluate(() => window.scrollTo(0, 0));
  }
  if (name === "admin-17-automation") await p.getByText(/AI 제안 #/).first().waitFor({ timeout: 10000 }).catch(() => {});
  await shot(p, name, { full });
  if (name === "admin-14-policy") {  // 핵심 발견 상세, 체크 → 확인 → 처리 화면
    await p.locator("a[href^='/admin/policy/finding/']").first().click();
    await p.getByText("근거가 된 이상징후").waitFor();
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, "admin-14b-policy-finding", { full: true });
    await p.goBack();
    const boxes = p.locator("input[type=checkbox]");
    await boxes.first().waitFor();
    for (const k of [0, 2, 6, 9]) await boxes.nth(k).check();
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, "admin-14-policy", { full: true });  // 체크한 상태로 다시 촬영
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.getByRole("button", { name: /확인/ }).click();
    await p.getByText("선택 항목 처리").waitFor();
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, "admin-14c-policy-actions", { full: true });
    await p.goto(`${BASE}/admin/policy/print`);
    await p.getByText("1. 요약 통계").waitFor();
    await shot(p, "admin-14d-policy-print", { full: true });
  }
  if (name === "admin-13-simulation") {  // 교통 시나리오 → AI 자율 운용 업무 초안 생성
    await p.getByRole("button", { name: /교통/ }).click();
    await p.getByRole("button", { name: /전면 통제/ }).click();
    await p.getByText(/영향 반경 1100m/).waitFor();
    await p.getByRole("button", { name: /업무 초안 만들기/ }).click();
    await p.getByText(/업무 초안 [0-9]+건/).waitFor();
    await shot(p, "admin-13b-simulation-traffic", { full: true });
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.locator("button[title='눌러서 담당 부서·처리 방법 보기']").nth(1).click();  // 사전 조치 상세
    await p.getByText("사전 조치 상세").waitFor();
    await shot(p, "admin-13c-simulation-action");
    await p.getByTitle("닫기").click();
  }
  if (name === "admin-01-overview") {  // 경보 센터
    await p.getByTitle("경보").click();
    await p.getByText(/^경보 [0-9]+건/).waitFor();
    await shot(p, "admin-01b-alerts");
    await p.keyboard.press("Escape");
    await p.mouse.click(10, 300);
  }
  if (name === "admin-07-cluster-detail") {  // 병합 패널
    await p.getByRole("button", { name: "다른 그룹과 병합" }).click();
    await p.getByText("병합할 그룹 선택").waitFor();
    await shot(p, "admin-07b-merge");
  }
}

await browser.close();
console.log("done →", OUT);
