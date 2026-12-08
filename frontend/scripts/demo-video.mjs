// 시연 영상 자동 녹화 (Edge + Playwright 녹화 → ffmpeg-static으로 MP4 변환)
//   node scripts/demo-video.mjs   (개발 서버 :5173, API :8000 이 떠 있어야 함. 실행 전 시연 데이터 초기화 권장)
// 흐름: 시민 신고(4단계) → 담당자 대시보드·지도관제 → AI 연결 근거 확인 → 현장 점검 완료·시민 회신 → 시민이 결과 확인
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import ffmpeg from "ffmpeg-static";

const BASE = "http://localhost:5173";
const ROOT = new URL("../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const OUT = `${ROOT}screenshots/`;
const TMP = `${ROOT}screenshots/_video/`;
mkdirSync(TMP, { recursive: true });
const W = 1440, H = 900;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FONT = "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css";

// ---- API (대상 이상징후 찾기·분석 대기용)
const loginRes = await fetch("http://localhost:8000/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: "admin", password: "botam2026!" }) });
const cookie = loginRes.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const api = (p) => fetch(`http://localhost:8000/api${p}`, { headers: { cookie } }).then((r) => r.json());
const clusters = await api("/clusters");
const target = clusters.find((c) => c.categories.some((k) => k.code === "drainage") && c.categories.some((k) => k.code === "pedestrian")
  && c.status !== "resolved" && c.title.includes("산책로")) ?? clusters[0];
console.log("target", target.id, target.title);

const browser = await chromium.launch({ channel: "msedge", args: ["--disable-gpu-rasterization", "--force-color-profile=srgb"] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, locale: "ko-KR", recordVideo: { dir: TMP, size: { width: W, height: H } } });

// ---- 화면 위 오버레이: 가짜 커서 + 자막 (최상위 문서에만)
await ctx.addInitScript(() => {
  if (window.top !== window) return;
  const setup = () => {
    if (document.getElementById("__cur")) return;
    const st = document.createElement("style");
    st.textContent = `#__cur{position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;transition:transform .55s cubic-bezier(.4,.1,.2,1)}
      #__cur svg{filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
      .__rip{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:999px;background:rgba(255,122,89,.45);z-index:2147483646;pointer-events:none;animation:__r .5s ease-out forwards}
      @keyframes __r{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}
      #__cap{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:1100px;z-index:2147483645;pointer-events:none;
        background:rgba(0,46,46,.92);color:#fff;font:600 21px/1.45 'Pretendard Variable',Pretendard,sans-serif;padding:14px 26px;border-radius:16px;
        box-shadow:0 8px 30px rgba(0,0,0,.25);text-align:center;transition:opacity .3s}
      #__cap b{color:#6fd8d6}#__cap:empty{opacity:0}`;
    document.head.appendChild(st);
    const c = document.createElement("div");
    c.id = "__cur";
    c.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 2l7 19 2.5-7.5L20 11z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.body.appendChild(c);
    const cap = document.createElement("div"); cap.id = "__cap"; document.body.appendChild(cap);
    let pos = [720, 450]; try { pos = JSON.parse(sessionStorage.getItem("__pos") || "[720,450]"); } catch {}
    c.style.transition = "none"; c.style.transform = `translate(${pos[0]}px,${pos[1]}px)`;
    requestAnimationFrame(() => { c.style.transition = ""; });
  };
  window.__setup = setup;
  window.__cur = (x, y) => { setup(); try { sessionStorage.setItem("__pos", JSON.stringify([x, y])); } catch {} document.getElementById("__cur").style.transform = `translate(${x}px,${y}px)`; };
  window.__rip = (x, y) => { const r = document.createElement("div"); r.className = "__rip"; r.style.left = x + "px"; r.style.top = y + "px"; document.body.appendChild(r); setTimeout(() => r.remove(), 600); };
  window.__capSet = (html) => { setup(); const s = document.getElementById("stageCap"); if (s) { s.innerHTML = html; document.getElementById("__cap").innerHTML = ""; } else document.getElementById("__cap").innerHTML = html; };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup); else setup();
});

const page = await ctx.newPage();
const cap = async (html, wait = 0) => { await page.evaluate((h) => window.__capSet(h), html).catch(() => {}); if (wait) await sleep(wait); };
async function moveTo(loc) {
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  await sleep(200);
  const b = await loc.boundingBox();
  const x = b.x + Math.min(b.width / 2, 120), y = b.y + b.height / 2;
  await page.evaluate(([x, y]) => window.__cur(x, y), [x, y]);
  await sleep(650);
  return [x, y];
}
async function click(loc, after = 700) {
  const [x, y] = await moveTo(loc);
  await page.evaluate(([x, y]) => window.__rip(x, y), [x, y]);
  await page.mouse.click(x, y);
  await sleep(after);
}
async function type(loc, text, delay = 55) { await click(loc, 200); await loc.pressSequentially(text, { delay }); await sleep(400); }
async function smoothScroll(y, ms = 1200) {
  await page.evaluate(([y, ms]) => new Promise((res) => {
    const y0 = scrollY, t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / ms); scrollTo(0, y0 + (y - y0) * (0.5 - Math.cos(Math.PI * k) / 2)); k < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  }), [y, ms]);
}
async function go(path) { await page.goto(`${BASE}${path}`); await page.waitForLoadState("networkidle").catch(() => {}); await sleep(800); }

// ---- 카드 화면 (인트로·아웃트로)
const card = (title, sub, foot) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${FONT}"><style>
  body{margin:0;height:100vh;display:grid;place-items:center;background:radial-gradient(circle at 75% 20%,#0d5c5a,#002e2e 60%);color:#fff;font-family:'Pretendard Variable',Pretendard,sans-serif}
  .w{width:1100px}.k{color:#6fd8d6;font-weight:700;font-size:22px}h1{font-size:64px;margin:14px 0 18px;letter-spacing:-1px;line-height:1.15}
  p{font-size:25px;line-height:1.6;color:#cce8e7;margin:0}.f{margin-top:46px;font-size:17px;color:#9cc}</style></head>
  <body><div class="w"><div class="k">보탬 · 에코델타시티 도시행정 AX</div><h1>${title}</h1><p>${sub}</p><div class="f">${foot}</div></div></body></html>`;

// ---- 시민 앱 무대 (왼쪽 설명 + 오른쪽 휴대폰)
const stage = (src, step) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${FONT}"><style>
  body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;gap:90px;background:#efe9df;font-family:'Pretendard Variable',Pretendard,sans-serif}
  .l{width:520px}.k{display:inline-block;background:#0f9d8a;color:#fff;font-weight:800;font-size:18px;padding:7px 16px;border-radius:999px}
  #stageCap{margin-top:22px;font-size:34px;font-weight:800;line-height:1.4;color:#1f2a28;letter-spacing:-.5px}#stageCap b{color:#0f9d8a}
  #stageCap small{display:block;margin-top:14px;font-size:20px;font-weight:500;color:#6b6257;line-height:1.6}
  .ph{width:390px;height:844px;border-radius:44px;padding:8px;background:#1f2a28;box-shadow:0 30px 60px rgba(0,0,0,.25)}
  iframe{width:390px;height:844px;border:0;border-radius:36px;background:#fbf7f1}</style></head>
  <body><div class="l"><div class="k">${step}</div><div id="stageCap"></div></div><div class="ph"><iframe id="app" src="${src}"></iframe></div></body></html>`;

async function setStage(src, step) {
  await page.setContent(stage(src, step), { waitUntil: "load" });
  await page.evaluate(() => window.__setup());
  await sleep(1500);
}
const app = () => page.frameLocator("#app");

// =========================================================== 0. 인트로
await page.setContent(card("흩어진 시민 신고에서<br>도시문제의 신호를 먼저 찾습니다",
  "시민 신고 → AI 연관 분석 → 담당자 판단·현장 점검 → 시민 회신까지 하나의 흐름",
  "시연 화면의 신고·업무 데이터는 가상 데이터이며, 기상청·부산시 민원 통계·VWorld 지도는 실제 API와 연동됩니다."), { waitUntil: "load" });
await sleep(5500);

// =========================================================== 1. 시민 신고
await setStage(`${BASE}/citizen`, "① 시민 신고");
await cap("회원가입 없이<br><b>1분이면 신고</b>할 수 있어요<small>시민 홈 화면 · 모바일 웹앱(PWA)으로 설치도 가능</small>", 3500);
await cap("산책로 스마트폴의 <b>QR을 찍으면</b><br>위치가 자동으로 들어갑니다", 2200);
await page.evaluate((src) => { document.getElementById("app").src = src; }, `${BASE}/citizen/new?lat=${target.lat}&lng=${target.lng}`);
await sleep(1800);
await cap("1단계 · <b>쉬운 말</b>로 불편 유형 고르기<small>전문 분류를 몰라도 AI가 알맞은 유형으로 정리합니다</small>", 1200);
await click(app().getByRole("button", { name: /물이 고여요/ }), 900);
await click(app().getByRole("button", { name: /다음으로/ }), 1000);
await cap("2단계 · <b>여기가 맞나요?</b><small>지도 핀으로 위치를 확인하고 주소가 자동으로 표시됩니다</small>", 3200);
await click(app().getByRole("button", { name: /다음으로/ }), 900);
await cap("3단계 · 무슨 일이 있었는지 <b>한두 문장</b>으로<small>전화번호 같은 개인정보는 AI 분석 전에 자동으로 가립니다</small>", 600);
await type(app().getByPlaceholder(/제목/), "산책로에 물이 안 빠져요");
const occurred = new Date(new Date(target.last_seen_at).getTime() + 16 * 3600 * 1000);
await app().locator('input[type="datetime-local"]').fill(new Date(occurred.getTime() - occurred.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
await type(app().getByPlaceholder("언제부터"), "공원 산책로가 비 온 뒤 이틀째 물에 잠겨 있어요. 유모차 끌고 지나가기 힘들어요.", 40);
await app().getByText("근처에 비슷한 신고가 있어요").waitFor({ timeout: 15000 }).catch(() => {});
await cap("작성하는 동안 AI가<br><b>근처의 비슷한 신고</b>를 찾아줍니다<small>같은 문제라면 '나도 겪었어요'로 힘을 보태 중복 신고를 줄입니다</small>", 600);
await moveTo(app().getByRole("button", { name: /나도 겪었어요/ }).first());
await sleep(3200);
await click(app().getByRole("button", { name: /다음으로/ }), 900);
await cap("4단계 · <b>확인과 동의</b><small>결과 알림 연락처는 선택이며 암호화해 보관합니다.<br>사진 속 얼굴·번호판은 자동으로 흐리게 처리됩니다.</small>", 600);
await type(app().getByPlaceholder("휴대전화 번호"), "010-1234-5678", 45);
await click(app().locator('label:has-text("[선택] 연락처") input'), 500);
await click(app().locator('label:has-text("[필수] 개인정보") input'), 1200);
await click(app().getByRole("button", { name: "신고 접수하기" }), 300);
await app().locator(".font-mono").first().waitFor({ timeout: 20000 });
await sleep(800);
await cap("접수 완료<br><b>접수번호와 조회 비밀번호</b>로<br>처리 상황을 확인합니다", 3500);
const code = (await app().locator(".font-mono").nth(0).textContent()).trim();
const token = (await app().locator(".font-mono").nth(1).textContent()).trim();
console.log("report", code);

// =========================================================== 2. 담당자
await go("/admin/login");
await cap("② 담당 공무원 · <b>관리자 대시보드</b> 로그인 (관리자·담당자 역할 권한, 접속 감사 기록)", 600);
await type(page.getByPlaceholder("아이디"), "admin", 80);
await type(page.getByPlaceholder("비밀번호"), "botam2026!", 50);
await click(page.getByRole("button", { name: "로그인" }), 300);
await page.waitForURL(`${BASE}/admin`);
await page.waitForLoadState("networkidle").catch(() => {});
await cap("<b>통합현황</b> · 신고, AI가 찾은 이상징후, 현장 조치 현황을 한 화면에", 3500);
await smoothScroll(420, 1500); await sleep(2200); await smoothScroll(0, 900);
await cap("위험도별 <b>경보</b> · 담당 업무가 없는 고위험 이상징후, 기한 지연 업무를 바로 알림", 300);
await click(page.getByTitle("경보"), 3200);
await page.keyboard.press("Escape"); await page.mouse.click(1000, 110); await sleep(400);

// 방금 접수한 신고의 AI 분석이 끝날 때까지 대기
for (let i = 0; i < 40; i++) {
  const st = await fetch(`http://localhost:8000/api/reports/lookup?receipt_code=${code}&token=${token}`).then((r) => r.json());
  if (st.status === "in_progress" || (st.status !== "analyzing" && st.status !== "received" && i > 15)) { console.log("status", st.status); break; }
  await sleep(1500);
}

await click(page.getByRole("link", { name: "지도관제" }), 200);
await go(`/admin/map?focus=${target.id}`);
await cap("<b>지도관제</b> · 위험도가 높은 이상징후와 AI 원인 추정·연결 근거를 지도 위에서 바로 확인", 4500);
await click(page.getByRole("button", { name: "상세·판단" }), 300);
await page.waitForLoadState("networkidle").catch(() => {});
await sleep(1000);
await cap("흩어진 시민 신고를 AI가 <b>하나의 잠재 문제</b>로 연결 · 위험도 산출 근거 공개", 4200);
await smoothScroll(980, 1600);
const mine = page.locator("tbody tr", { hasText: "산책로에 물이 안 빠져요" }).first();
await cap("방금 접수된 시민 신고가 <b>기존 이상징후에 합류</b> · 행을 누르면 AI 연결 근거", 600);
await click(mine, 900);
await sleep(3800);
await click(mine, 400); // 접기

// AI가 무관한 신고를 묶었다면 담당자가 바로잡는 장면 (있을 때만)
const odd = page.locator("tbody tr", { hasText: "악취" }).first();
if (await odd.count()) {
  await cap("AI가 무관한 신고를 묶으면? <b>담당자가 연결을 해제</b> · 이 판단은 이후 재분석보다 우선합니다", 300);
  await click(odd, 1500);
  await click(page.getByRole("button", { name: /그룹에서 빼기/ }), 2500);
}

await cap("<b>현장 점검 업무</b> · 담당 부서·담당자 배정, 유형별 점검 항목 자동 생성", 300);
const taskLink = page.locator("a[href^='/admin/tasks/']").first();
await click(taskLink, 300);
await page.waitForLoadState("networkidle").catch(() => {});
await sleep(1500);
const boxes = page.locator("label:has(input[type=checkbox])");
const n = await boxes.count();
let ticked = 0;
for (let i = 0; i < n && ticked < 4; i++) {
  if (!(await boxes.nth(i).locator("input").isChecked())) { await click(boxes.nth(i), 350); ticked++; }
}
await cap("<b>AI 회신 초안</b> · 체크한 점검 항목과 현장 메모에 있는 사실만으로 시민 회신문 작성 → 담당자 확인 후 완료", 300);
await click(page.getByRole("button", { name: /AI 회신 초안/ }), 300);
await page.getByText(/회신 초안을 만들었습니다|기본 틀로/).waitFor({ timeout: 30000 }).catch(() => {});
await sleep(3800);
await click(page.getByRole("button", { name: "점검 완료" }), 2600);
await cap("완료 처리하면 묶인 신고 전체가 <b>'처리 완료'</b>로 바뀌고, 알림을 신청한 시민에게 결과가 발송됩니다", 3500);

// =========================================================== 3. 시민 결과 확인
await setStage(`${BASE}/citizen/lookup?code=${code}&token=${token}&auto=1`, "③ 시민 결과 확인");
await cap("시민은 <b>처리 단계와 담당 부서 회신</b>을<br>바로 확인합니다<small>같은 문제로 묶인 신고들과 함께 한 번에 조치</small>", 3500);
await page.frameLocator("#app").locator("body").evaluate(() => {
  const y0 = scrollY, t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / 2200); scrollTo(0, y0 + 900 * (0.5 - Math.cos(Math.PI * k) / 2)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
});
await cap("담당 부서 회신과 <b>알림 발송 내역</b><small>문자·알림톡 연동은 실증 단계에서 적용 (현재 모의 발송)</small>", 5000);

// =========================================================== 3-2. 시민 참여 리워드 (선택 회원 · 보탬)
await page.request.post(`${BASE}/api/citizen/login`, { data: { phone: "010-0000-2026", password: "citizen2026" } });
await setStage(`${BASE}/citizen/me`, "③-2 시민 참여 리워드");
await cap("가입하면 <b>나의 보탬</b>이 쌓여요<small>신고참여 · 공감참여 · 활동기여 — 담당 부서가 확인·처리한 신고마다 +10점 · 가입은 선택</small>", 4000);
await page.frameLocator("#app").locator("body").evaluate(() => {
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / 2200); scrollTo(0, 620 * (0.5 - Math.cos(Math.PI * k) / 2)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
});
await cap("<b>보탬 배지 5단계·도전 배지</b>로 모범 시민 참여를 인정<small>신고·공감 점수는 하루 10점 상한으로 도배 방지 · 닉네임·순위는 비공개</small>", 4500);

// =========================================================== 4. 정책 수요
await go("/admin/policy");
await cap("반복되는 문제는 <b>정책 수요 리포트</b>로 · 부산시 실제 민원 통계와 비교해 예산·정책 근거로 활용", 4000);
await smoothScroll(600, 1800); await sleep(2500);

// =========================================================== 5. 디지털트윈 시뮬레이션 → AI 자율 운용
await go("/admin/simulation");
await cap("<b>디지털트윈 시뮬레이션</b> · 집중호우 시간당 50mm가 오면 어디가 먼저 위험한가 (기상청 예보 실시간 연동)", 4500);
await cap("영향 구역·관련 시설물·예상 점검 시간과 <b>AI 권고 사전 조치</b> · 산정 기준과 가정도 함께 공개", 3500);
await click(page.getByRole("button", { name: /교통/ }), 600);
await click(page.getByRole("button", { name: /전면 통제/ }), 1200);
await page.getByText(/영향 반경 1100m/).waitFor().catch(() => {});
await cap("교통 시나리오 · 공사 구간 <b>전면 통제·우회</b> 시 통학로·보행 위험 구역과 CCTV·가로등 확인", 4000);
await cap("결과를 <b>AI 자율 운용</b>으로 · 업무가 없는 위험 구역에 사전 조치 업무 초안 생성", 300);
await click(page.getByRole("button", { name: /업무 초안 만들기/ }), 1800);
await click(page.getByRole("link", { name: "AI 자율 운용에서 승인" }), 300);
await page.waitForLoadState("networkidle").catch(() => {});
await sleep(800);
await cap("<b>AI 자율 운용</b> · AI는 초안만 만들고 담당자가 승인해야 업무가 됩니다 (30분마다 규칙 자동 점검)", 4000);
const ap = page.getByRole("button", { name: /승인 → 업무 생성/ }).first();
if (await ap.count()) {
  await click(ap, 2500);
  await cap("승인하면 현장 점검 업무가 생성되고, 제안·승인·반려는 모두 <b>분석이력</b>에 기록됩니다", 3500);
}

// =========================================================== 5-2. 성과지표
await go("/admin/kpi");
await cap("<b>성과지표</b> · 계획서의 정량 지표 7종을 운영 데이터에서 같은 산식으로 실측 (시연 데이터 기준)", 4500);

// =========================================================== 6. 아웃트로
await page.setContent(card("보탬",
  "AI는 연결과 근거를 제시하고, 판단은 담당자가 합니다.<br>시민 신고가 현장 조치와 정책으로 이어지는 도시 행정 AX",
  "가상 신고 236건 기준 연결 정밀도 1.00 · 재현율 0.88 (실증 단계에서 실제 신고로 재측정 예정)"), { waitUntil: "load" });
await sleep(5500);

const vid = page.video();
await ctx.close();
await browser.close();
const webm = await vid.path();
const mp4 = `${OUT}보탬_시연영상.mp4`;
execFileSync(ffmpeg, ["-y", "-i", webm, "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", "30", mp4], { stdio: "ignore" });
rmSync(TMP, { recursive: true, force: true });
console.log("saved", mp4);
