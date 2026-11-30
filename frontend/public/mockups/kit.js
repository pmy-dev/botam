// 시안 공통 도구: VWorld 타일 지도, 도넛·막대·선 차트(SVG). 시안 4종이 같은 데이터를 다른 스타일로 그린다.
const CAT = {
  drainage: ["배수·침수", "#2563eb"], road: ["도로·보도", "#7c3aed"], pedestrian: ["보행 안전", "#db2777"],
  lighting: ["가로등", "#d97706"], facility: ["공공시설물", "#0891b2"], construction: ["공사장", "#ea580c"],
  traffic: ["교통·주정차", "#4f46e5"], waste: ["쓰레기", "#65a30d"], odor_noise: ["악취·소음", "#9333ea"], other: ["기타", "#64748b"],
};
const riskColor = (r) => (r >= 70 ? "#e5484d" : r >= 50 ? "#f5a524" : "#eab308");

function worldPx(lat, lng, z) {
  const n = 256 * 2 ** z, r = (lat * Math.PI) / 180;
  return [((lng + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
}

/** el 안에 지도 렌더. opts: {zoom, style, center:[lat,lng], dots, clusters, dotSize, ring, clusterStyle} */
function renderMap(el, o = {}) {
  const z = o.zoom ?? 15, W = el.clientWidth, H = el.clientHeight;
  const [cx, cy] = worldPx(...(o.center ?? [35.1395, 128.9135]), z);
  const left = cx - W / 2, top = cy - H / 2;
  if (getComputedStyle(el).position === "static") el.style.position = "relative";
  el.style.overflow = "hidden";
  const layer = document.createElement("div");
  layer.style.cssText = `position:absolute;inset:0;${o.filter ? `filter:${o.filter};` : ""}`;
  for (let tx = Math.floor(left / 256); tx <= Math.floor((left + W) / 256); tx++)
    for (let ty = Math.floor(top / 256); ty <= Math.floor((top + H) / 256); ty++) {
      const img = new Image();
      img.src = `https://api.vworld.kr/req/wmts/1.0.0/${window.VWORLD_KEY}/${o.style ?? "white"}/${z}/${ty}/${tx}.png`;
      img.style.cssText = `position:absolute;left:${tx * 256 - left}px;top:${ty * 256 - top}px;width:257px;height:257px`;
      layer.appendChild(img);
    }
  el.appendChild(layer);
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", W); svg.setAttribute("height", H);
  svg.style.cssText = "position:absolute;inset:0";
  const mpp = (156543.03 * Math.cos((35.14 * Math.PI) / 180)) / 2 ** z; // m/px
  for (const c of o.clusters ?? []) {
    const [x, y] = worldPx(c.lat, c.lng, z);
    const rad = Math.max(60, c.n * 25) / mpp + 8;
    const col = o.clusterColor?.(c) ?? riskColor(c.risk);
    svg.insertAdjacentHTML("beforeend", `<circle cx="${x - left}" cy="${y - top}" r="${rad}" fill="${col}" fill-opacity="${o.fillOpacity ?? 0.16}" stroke="${col}" stroke-width="${o.ringWidth ?? 2}" ${o.dash ? 'stroke-dasharray="5 4"' : ""}/>`);
  }
  for (const d of o.dots ?? []) {
    const [x, y] = worldPx(d.lat, d.lng, z);
    svg.insertAdjacentHTML("beforeend", `<circle cx="${x - left}" cy="${y - top}" r="${o.dotSize ?? 3.5}" fill="${CAT[d.cat][1]}" stroke="#fff" stroke-width="1" opacity="${d.status === "resolved" ? 0.35 : 0.9}"/>`);
  }
  for (const c of o.pins ?? []) {
    const [x, y] = worldPx(c.lat, c.lng, z);
    svg.insertAdjacentHTML("beforeend", `<g transform="translate(${x - left},${y - top})"><circle r="15" fill="${riskColor(c.risk)}" stroke="#fff" stroke-width="3"/><text text-anchor="middle" dy="4.5" font-size="12" font-weight="800" fill="#fff" font-family="Pretendard Variable">${c.risk}</text></g>`);
  }
  el.appendChild(svg);
}

function donut(segs, { size = 150, thick = 20, gap = 2, center = "", sub = "" } = {}) {
  const r = (size - thick) / 2, C = 2 * Math.PI * r, total = segs.reduce((a, s) => a + s.v, 0);
  let off = 0, arcs = "";
  for (const s of segs) {
    const len = (s.v / total) * C;
    arcs += `<circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${s.c}" stroke-width="${thick}" stroke-dasharray="${Math.max(len - gap, 0)} ${C}" stroke-dashoffset="${-off}" stroke-linecap="${gap ? "round" : "butt"}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
    off += len;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${arcs}<text x="50%" y="48%" text-anchor="middle" font-size="${size / 6}" font-weight="800" fill="currentColor">${center}</text><text x="50%" y="62%" text-anchor="middle" font-size="${size / 13}" fill="#8a94a6">${sub}</text></svg>`;
}

function bars(vals, { w = 300, h = 120, color = "#4f46e5", soft = "#e0e7ff", labels = [], hi = -1, radius = 6 } = {}) {
  const max = Math.max(...vals), bw = w / vals.length;
  let s = "";
  vals.forEach((v, i) => {
    const bh = (v / max) * (h - 22), x = i * bw + bw * 0.2;
    s += `<rect x="${x}" y="${h - 18 - bh}" width="${bw * 0.6}" height="${bh}" rx="${radius}" fill="${i === hi ? color : soft}"/>`;
    if (labels[i]) s += `<text x="${x + bw * 0.3}" y="${h - 3}" text-anchor="middle" font-size="10.5" fill="#8a94a6">${labels[i]}</text>`;
  });
  return `<svg width="${w}" height="${h}">${s}</svg>`;
}

function line(vals, { w = 300, h = 90, color = "#4f46e5", fill = true, dots = false } = {}) {
  const max = Math.max(...vals) * 1.1, min = 0, step = w / (vals.length - 1);
  const pts = vals.map((v, i) => [i * step, h - 6 - ((v - min) / (max - min)) * (h - 12)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const id = "g" + Math.random().toString(36).slice(2, 7);
  return `<svg width="${w}" height="${h}"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    ${fill ? `<path d="${d} L${w},${h} L0,${h} Z" fill="url(#${id})"/>` : ""}<path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots ? pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="#fff" stroke="${color}" stroke-width="2"/>`).join("") : ""}</svg>`;
}

const DATA = {
  kpi: { total: 237, new7: 29, pending: 104, active: 12, high: 8, resolved: 38.4 },
  tasks: { requested: 1, assigned: 2, in_progress: 2, done: 4, overdue: 1 },
  weekly: [24, 31, 28, 35, 22, 30, 33, 29],
  weekLabels: ["10/5", "10/12", "10/19", "10/26", "11/2", "11/9", "11/16", "11/23"],
  cats: [["facility", 32], ["pedestrian", 31], ["road", 27], ["traffic", 27], ["drainage", 26], ["odor_noise", 25], ["lighting", 22], ["waste", 21]],
  alerts: [
    ["high", "고위험 이상징후에 점검 업무 없음", "인근 공사 영향 보행·주정차 혼잡 의심 · 위험도 74"],
    ["high", "점검 업무 기한 지연", "공사장 토사 유출·배수막힘 의심 · 도로하수팀 이주무관"],
    ["mid", "새 신고가 이상징후에 합류", "공원 산책로 배수 불량 의심 · AI 연관 94%"],
    ["info", "새 이상징후 그룹 발견", "교차로 신호제어 이상 의심 · 신고 3건"],
  ],
};
