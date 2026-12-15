import { LABEL, VERSION, PARKING_SUPPLY } from "./config.js";

const f1 = (v) => (Math.round(v * 100) / 100).toFixed(2);
const mm = (v) => Math.round(v * 1000).toLocaleString("en-US");

// 평면 프리미티브(대지 좌표, m). x: 도로 방향 폭, y: 도로에서 안쪽 깊이
export function planPrimitives(res, floorIdx, site) {
  const P = { rects: [], lines: [], texts: [], dims: [] };
  const S = res.site; const fl = res.floors[floorIdx];
  const rect = (x, y, w, h, layer, opt = {}) => P.rects.push({ x, y, w, h, layer, ...opt });
  const text = (x, y, s, size, layer = "TEXT", opt = {}) => P.texts.push({ x, y, s, size, layer, ...opt });
  const dim = (x1, y1, x2, y2, off, label) => P.dims.push({ x1, y1, x2, y2, off, label: label || mm(Math.hypot(x2 - x1, y2 - y1)) });
  // 대지·도로
  rect(0, 0, S.W, S.D, "SITE", { dash: true });
  rect(0, -(site.roadWidth || 6), S.W, site.roadWidth || 6, "ROAD", { dash: true });
  text(S.W / 2, -(site.roadWidth || 6) / 2, "전면도로 (폭 " + (site.roadWidth || "?") + "m, 확인 필요)", 0.5, "TEXT");
  rect(S.side, S.front, S.W - 2 * S.side, S.D - S.front - S.rear, "SETBACK", { dash: true });
  text(S.side + 0.2, S.D - S.rear - 0.4, "건축가능선(대지안의 공지 가정)", 0.35, "SETBACK", { anchor: "start" });
  const p = fl.plate;
  rect(p.x, p.y, p.w, p.h, "WALL", { bold: true });
  dim(0, 0, S.W, 0, -(site.roadWidth || 6) - 1.2, "대지 " + mm(S.W));
  dim(S.W, 0, S.W, S.D, 2.4, "대지 " + mm(S.D));
  dim(p.x, p.y, p.x + p.w, p.y, -1.0);
  dim(p.x + p.w, p.y, p.x + p.w, p.y + p.h, 1.0);
  dim(0, S.D, 0, S.D - S.rear, -1.0, mm(S.rear));
  dim(0, 0, 0, S.front, -1.0, mm(S.front));
  if (fl.layout) {
    const L = fl.layout; const o = (b) => ({ x: p.x + b.x, y: p.y + b.y, w: b.w, h: b.h });
    const c = o(L.core); rect(c.x, c.y, c.w, c.h, "CORE", { hatch: true }); text(c.x + c.w / 2, c.y + c.h / 2, "코어(계단·EV)", 0.4);
    const cr = o(L.corridor); rect(cr.x, cr.y, cr.w, cr.h, "CORR"); text(cr.x + cr.w / 2, cr.y + cr.h / 2, "복도 " + mm(Math.min(cr.w, cr.h)), 0.35);
    const front = [];
    L.units.forEach((u0, i) => {
      const u = o(u0);
      rect(u.x, u.y, u.w, u.h, "UNIT");
      const no = fl.level + String(i + 1).padStart(2, "0");
      text(u.x + u.w / 2, u.y + u.h / 2 + 0.3, (res.alt.use === "숙박" ? "객실 " : "") + no, 0.4);
      text(u.x + u.w / 2, u.y + u.h / 2 - 0.4, f1(u0.area) + "㎡", 0.35);
      interior(P, u, cr, res.alt);
      if (u0.side === "front") front.push(u);
    });
    // 전면 유닛 연속치수
    front.sort((a, b) => (L.swap ? a.y - b.y : a.x - b.x)).forEach((u) => {
      if (L.swap) dim(u.x, u.y, u.x, u.y + u.h, -0.4); else dim(u.x, u.y + u.h, u.x + u.w, u.y + u.h, 0.0001 + 0);
    });
  } else if (fl.level === 1) {
    const share = res.alt.ground === "piloti" ? 0.12 : res.alt.ground === "lobby" ? 0.2 : 0.55;
    const uh = p.h * share; const name = res.alt.ground === "retail" ? "근린생활시설" : res.alt.ground === "lobby" ? "로비·프런트·코어" : "코어·현관";
    rect(p.x, p.y + p.h - uh, p.w, uh, "ROOM"); text(p.x + p.w / 2, p.y + p.h - uh / 2, name + " " + f1(p.w * uh) + "㎡", 0.45);
    text(p.x + p.w / 2, p.y + (p.h - uh) / 2 + 1.6, "필로티 주차 (용적률 제외)", 0.4);
    const side = Math.sqrt(PARKING_SUPPLY.towerArea10);
    let x = p.x + 0.3;
    for (let t = 0; t < res.parking.towers; t++) { rect(x, p.y + p.h - uh - side - 0.2, side, side, "PARK", { hatch: true }); text(x + side / 2, p.y + p.h - uh - side / 2 - 0.2, "기계식주차 " + PARKING_SUPPLY.towerUnit + "대", 0.35); x += side + 0.3; }
    let k = 0;
    for (let i = 0; i < res.parking.surface; i++) { if (x + 2.5 > p.x + p.w) break; rect(x, p.y + 0.3, 2.5, 5.0, "PARK"); text(x + 1.25, p.y + 2.8, "P" + (++k), 0.35); x += 2.5; }
    const yard = S.D - S.rear - (p.y + p.h); let ox = S.side;
    for (let i = 0; i < (res.parking.outdoor || 0); i++) { if (yard < 5.3 || ox + 2.5 > S.W - S.side) break; rect(ox, p.y + p.h + 0.2, 2.5, 5.0, "PARK"); text(ox + 1.25, p.y + p.h + 2.7, "P" + (++k), 0.35); ox += 2.5; }
    if (res.parking.outdoor) text(S.W / 2, p.y + p.h + 5.6, "옥외주차 " + res.parking.outdoor + "대 (대지 내, 위치 가정)", 0.35);
  } else {
    text(p.x + p.w / 2, p.y + p.h / 2, "근린생활시설 " + f1(p.w * p.h) + "㎡", 0.5);
  }
  text(S.W / 2, S.D + 3.2, (site.address || "") + "  " + res.alt.name + "  " + fl.name + " 평면", 0.6, "TITLE");
  text(S.W / 2, S.D + 2.2, LABEL + " · 치수 mm · 대지 형상 직사각형 근사(가정)", 0.4, "TITLE");
  return P;
}

function interior(P, u, cr, alt) {
  // 복도에 닿은 변 찾기 → 국부좌표 a(변 방향), b(안쪽 방향)
  let edge = "py";
  if (Math.abs(u.y + u.h - cr.y) < 0.05) edge = "py"; else if (Math.abs(u.y - (cr.y + cr.h)) < 0.05) edge = "my";
  else if (Math.abs(u.x + u.w - cr.x) < 0.05) edge = "px"; else if (Math.abs(u.x - (cr.x + cr.w)) < 0.05) edge = "mx";
  const A = edge.endsWith("y") ? u.w : u.h, B = edge.endsWith("y") ? u.h : u.w;
  const map = (a, b, wa, wb) => {
    if (edge === "py") return { x: u.x + a, y: u.y + u.h - b - wb, w: wa, h: wb };
    if (edge === "my") return { x: u.x + a, y: u.y + b, w: wa, h: wb };
    if (edge === "px") return { x: u.x + u.w - b - wb, y: u.y + a, w: wb, h: wa };
    return { x: u.x + b, y: u.y + a, w: wb, h: wa };
  };
  const put = (a, b, wa, wb, label, layer = "FURN") => { const r = map(a, b, wa, wb); P.rects.push({ ...r, layer }); if (label) P.texts.push({ x: r.x + r.w / 2, y: r.y + r.h / 2, s: label, size: 0.25, layer: "FURN" }); };
  const bw = Math.min(1.7, A * 0.5), bd = Math.min(2.3, B * 0.4);
  put(0, 0, bw, bd, "욕실");
  if (A - bw > 1.5) put(A - 0.6, 0.9, 0.6, Math.min(1.8, B * 0.35), "주방");
  if (B > 4.5 && A > 2.4) { const bedW = Math.min(1.6, A - 0.8); put((A - bedW) / 2, B - 2.0 - 0.2, bedW, 2.0, "침대"); }
  if (alt.unitNet >= 40) P.lines.push({ ...lineFromLocal(map, A, B * 0.55), layer: "WALL2" });
}
function lineFromLocal(map, A, b) { const r = map(0, b, A, 0); return { x1: r.x, y1: r.y, x2: r.x + r.w, y2: r.y + r.h }; }

// ---------- SVG ----------
const COLORS = { SITE: "#888", ROAD: "#bbb", SETBACK: "#d35400", WALL: "#111", CORE: "#555", CORR: "#999", UNIT: "#2c3e50", FURN: "#7f8c8d", ROOM: "#2c3e50", PARK: "#2471a3", WALL2: "#2c3e50", TEXT: "#222", TITLE: "#000", DIM: "#c0392b" };
export function toSVG(P, S, opts = {}) {
  const k = opts.scale || 28; const pad = 4.5;
  const minY = -12, maxY = S.D + 4.5, minX = -pad, maxX = S.W + pad;
  const W = (maxX - minX) * k, H = (maxY - minY) * k;
  const X = (x) => (x - minX) * k, Y = (y) => (maxY - y) * k;
  let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W.toFixed(0) + " " + H.toFixed(0) + '" width="' + W.toFixed(0) + '" height="' + H.toFixed(0) + '" font-family="Noto Sans KR, Malgun Gothic, sans-serif">';
  s += '<defs><pattern id="h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#999" stroke-width="1"/></pattern></defs><rect width="100%" height="100%" fill="#fff"/>';
  for (const r of P.rects) {
    const fill = r.hatch ? "url(#h)" : r.layer === "CORR" ? "#f4f6f7" : r.layer === "UNIT" ? "#fdfefe" : "none";
    s += '<rect x="' + X(r.x).toFixed(1) + '" y="' + Y(r.y + r.h).toFixed(1) + '" width="' + (r.w * k).toFixed(1) + '" height="' + (r.h * k).toFixed(1) + '" fill="' + fill + '" stroke="' + (COLORS[r.layer] || "#333") + '" stroke-width="' + (r.bold ? 2.6 : r.layer === "FURN" ? 0.7 : 1.1) + '"' + (r.dash ? ' stroke-dasharray="6 4"' : "") + "/>";
  }
  for (const l of P.lines) s += '<line x1="' + X(l.x1) + '" y1="' + Y(l.y1) + '" x2="' + X(l.x2) + '" y2="' + Y(l.y2) + '" stroke="' + (COLORS[l.layer] || "#333") + '" stroke-width="0.9" stroke-dasharray="3 3"/>';
  for (const d of P.dims) {
    const horiz = Math.abs(d.y2 - d.y1) < 1e-6;
    const ox = horiz ? 0 : d.off, oy = horiz ? d.off : 0;
    const x1 = X(d.x1 + ox), y1 = Y(d.y1 + oy), x2 = X(d.x2 + ox), y2 = Y(d.y2 + oy);
    s += '<g stroke="#c0392b" stroke-width="0.8"><line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>';
    s += '<line x1="' + X(d.x1) + '" y1="' + Y(d.y1) + '" x2="' + x1 + '" y2="' + y1 + '" stroke-opacity=".4"/><line x1="' + X(d.x2) + '" y1="' + Y(d.y2) + '" x2="' + x2 + '" y2="' + y2 + '" stroke-opacity=".4"/>';
    for (const [a, b] of [[x1, y1], [x2, y2]]) s += '<line x1="' + (a - 4) + '" y1="' + (b + 4) + '" x2="' + (a + 4) + '" y2="' + (b - 4) + '"/>';
    s += "</g>";
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    s += '<text x="' + mx + '" y="' + my + '" font-size="' + (0.32 * k) + '" fill="#c0392b" text-anchor="middle" dy="-3"' + (horiz ? "" : ' transform="rotate(-90 ' + mx + " " + my + ')"') + ">" + esc(d.label) + "</text>";
  }
  for (const t of P.texts) s += '<text x="' + X(t.x) + '" y="' + Y(t.y) + '" font-size="' + (t.size * k).toFixed(1) + '" fill="' + (COLORS[t.layer] || "#222") + '" text-anchor="' + (t.anchor || "middle") + '" dominant-baseline="middle"' + (t.layer === "TITLE" ? ' font-weight="700"' : "") + ">" + esc(t.s) + "</text>";
  s += "</svg>";
  return s;
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

// ---------- DXF (R12 ASCII, 단위 mm, 한글은 \U+XXXX) ----------
const LAYERS = { SITE: 8, ROAD: 9, SETBACK: 30, WALL: 7, WALL2: 7, CORE: 8, CORR: 9, UNIT: 5, FURN: 252, ROOM: 5, PARK: 4, TEXT: 7, TITLE: 1, DIM: 1 };
const uenc = (s) => Array.from(String(s)).map((ch) => { const c = ch.codePointAt(0); return c < 128 ? ch : "\\U+" + c.toString(16).toUpperCase().padStart(4, "0"); }).join("");
export function toDXF(P) {
  const o = [];
  const g = (c, v) => o.push(String(c), String(v));
  const M = (v) => (v * 1000).toFixed(1);
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$INSUNITS"); g(70, 4); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, Object.keys(LAYERS).length);
  for (const [n, c] of Object.entries(LAYERS)) { g(0, "LAYER"); g(2, n); g(70, 0); g(62, c); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  const line = (x1, y1, x2, y2, layer) => { g(0, "LINE"); g(8, layer); g(10, M(x1)); g(20, M(y1)); g(30, 0); g(11, M(x2)); g(21, M(y2)); g(31, 0); };
  const text = (x, y, s, h, layer, rot = 0, center = true) => { g(0, "TEXT"); g(8, layer); g(10, M(x)); g(20, M(y)); g(30, 0); g(40, M(h)); g(1, uenc(s)); if (rot) g(50, rot); if (center) { g(72, 1); g(11, M(x)); g(21, M(y)); g(31, 0); g(73, 2); } };
  for (const r of P.rects) { const L = r.layer; line(r.x, r.y, r.x + r.w, r.y, L); line(r.x + r.w, r.y, r.x + r.w, r.y + r.h, L); line(r.x + r.w, r.y + r.h, r.x, r.y + r.h, L); line(r.x, r.y + r.h, r.x, r.y, L); }
  for (const l of P.lines) line(l.x1, l.y1, l.x2, l.y2, l.layer);
  for (const d of P.dims) {
    const horiz = Math.abs(d.y2 - d.y1) < 1e-6; const ox = horiz ? 0 : d.off, oy = horiz ? d.off : 0;
    line(d.x1 + ox, d.y1 + oy, d.x2 + ox, d.y2 + oy, "DIM");
    line(d.x1, d.y1, d.x1 + ox, d.y1 + oy, "DIM"); line(d.x2, d.y2, d.x2 + ox, d.y2 + oy, "DIM");
    for (const [a, b] of [[d.x1 + ox, d.y1 + oy], [d.x2 + ox, d.y2 + oy]]) line(a - 0.12, b - 0.12, a + 0.12, b + 0.12, "DIM");
    text((d.x1 + d.x2) / 2 + ox + (horiz ? 0 : -0.25), (d.y1 + d.y2) / 2 + oy + (horiz ? 0.25 : 0), d.label, 0.3, "DIM", horiz ? 0 : 90);
  }
  for (const t of P.texts) text(t.x, t.y, t.s, t.size, t.layer, 0, true);
  g(0, "ENDSEC"); g(0, "EOF");
  return o.join("\r\n") + "\r\n";
}
export function allFloorsPrimitives(res, site) {
  const out = { rects: [], lines: [], texts: [], dims: [] }; const dx = res.site.W + 14;
  res.floors.forEach((f, i) => { const P = planPrimitives(res, i, site); const ox = i * dx;
    for (const r of P.rects) out.rects.push({ ...r, x: r.x + ox }); for (const l of P.lines) out.lines.push({ ...l, x1: l.x1 + ox, x2: l.x2 + ox });
    for (const t of P.texts) out.texts.push({ ...t, x: t.x + ox }); for (const d of P.dims) out.dims.push({ ...d, x1: d.x1 + ox, x2: d.x2 + ox }); });
  return out;
}
export { VERSION };
