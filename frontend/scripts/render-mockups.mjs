import { fileURLToPath } from "node:url";
// 디자인 시안 보드 → PNG (개발 서버 :5173 에서 열어야 VWorld 지도 타일이 로드됨)
//   node scripts/render-mockups.mjs [a b c d]
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";

const VKEY = (readFileSync(new URL("../../.env", import.meta.url), "utf8").match(/^VWORLD_KEY=(.*)$/m)?.[1] ?? "").trim();

const OUT = fileURLToPath(new URL("../../screenshots/mockups/", import.meta.url)).replaceAll("\\", "/");
mkdirSync(OUT, { recursive: true });
const names = { a: "시안A_클린라이트", b: "시안B_머티리얼톤", c: "시안C_지도관제형", d: "시안D_친근한공공" };
const pick = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(names);

const b = await chromium.launch({ channel: "msedge" });
const p = await b.newPage({ viewport: { width: 2360, height: 600 }, deviceScaleFactor: 1.25 });
for (const k of pick) {
  await p.goto(`http://localhost:5173/mockups/${k}.html?vkey=${encodeURIComponent(VKEY)}`);
  await p.waitForLoadState("networkidle");
  await p.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 1200));
  await p.screenshot({ path: `${OUT}${names[k]}.png`, fullPage: true });
  console.log("saved", names[k]);
}
await b.close();
