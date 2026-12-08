import { fileURLToPath } from "node:url";
// 구성도 HTML → 고해상도 PNG (Edge)
//   node scripts/render-figures.mjs
import { chromium } from "playwright-core";

const SRC = fileURLToPath(new URL("../../docs/figures/src/", import.meta.url)).replaceAll("\\", "/");
const OUT = fileURLToPath(new URL("../../docs/figures/", import.meta.url)).replaceAll("\\", "/");
const figs = [["system.html", "구성도_시스템.png"], ["ai-flow.html", "구성도_AI흐름.png"]];

const b = await chromium.launch({ channel: "msedge" });
const p = await b.newPage({ viewport: { width: 1600, height: 400 }, deviceScaleFactor: 2 });
for (const [src, out] of figs) {
  await p.goto(`file:///${SRC}${src}`);
  await p.waitForLoadState("networkidle");
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: OUT + out, fullPage: true });
  console.log("saved", out);
}
await b.close();
