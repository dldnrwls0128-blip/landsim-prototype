import { LABEL, VERSION, SUNLIGHT, ZONES } from "./config.js";
import { buildModel } from "./geom.js";

const f1 = (v) => (Math.round(v * 100) / 100).toFixed(2);
const mm = (v) => Math.round(v * 1000).toLocaleString("en-US");

function empty() { return { rects: [], lines: [], arcs: [], circles: [], texts: [], dims: [] }; }
const rect = (P, x, y, w, h, layer, opt = {}) => { if (w > 0.01 && h > 0.01) P.rects.push({ x, y, w, h, layer, ...opt }); };
const text = (P, x, y, s, size, layer = "TEXT", opt = {}) => P.texts.push({ x, y, s, size, layer, ...opt });
const line = (P, x1, y1, x2, y2, layer) => P.lines.push({ x1, y1, x2, y2, layer });
function dim(P, x1, y1, x2, y2, off, label) {
  P.dims.push({ x1, y1, x2, y2, off, label: label || mm(Math.hypot(x2 - x1, y2 - y1)) });
}

function doorArc(op) {
  const horiz = op.h < op.w;
  if (horiz) {
    const cx = op.x, cy = op.y + op.h / 2;
    const down = (op.into || 1) < 0;
    return { cx, cy, r: Math.min(op.w, 0.9), a0: down ? -80 : 10, a1: down ? -10 : 80, layer: "DOOR" };
  }
  const cx = op.x + op.w / 2, cy = op.y;
  return { cx, cy, r: Math.min(op.h, 0.9), a0: 10, a1: 80, layer: "DOOR" };
}

export function annotateFloor(P, floor, res, site, model) {
  const S = res.site;
  const p = floor.plate;
  rect(P, 0, 0, S.W, S.D, "SITE", { dash: true });
  const rw = site.roadWidth || 6;
  rect(P, 0, -rw, S.W, rw, "ROAD");
  text(P, S.W / 2, -rw / 2, "전면도로 " + rw + "m", 0.42, "TEXT");
  rect(P, S.side, S.front, S.W - 2 * S.side, S.D - S.front - S.rear, "SETBACK", { dash: true });
  text(P, S.side + 0.3, S.D - S.rear - 0.45, "건축가능선(이격 가정)", 0.32, "SETBACK", { anchor: "start" });
  for (const room of floor.rooms) {
    const fill = room.kind === "unit" ? "unit" : room.kind === "corridor" ? "corr" : room.kind === "stair" || room.kind === "elev" ? "core" : room.layer;
    rect(P, room.x, room.y, room.w, room.h, room.layer || "ROOM", { fill });
    if (room.kind !== "park") {
      text(P, room.x + room.w / 2, room.y + room.h / 2 + (room.area ? 0.22 : 0), room.name, room.kind === "unit" ? 0.28 : 0.26, "TEXT");
      if (room.area && room.kind !== "shaft") text(P, room.x + room.w / 2, room.y + room.h / 2 - 0.28, f1(room.area) + "㎡", 0.22, "TEXT");
    }
  }
  for (const w of floor.walls) rect(P, w.x, w.y, w.w, w.h, "WALL", { fill: "wall" });
  for (const op of floor.openings) {
    if (op.kind === "door") {
      rect(P, op.x, op.y, op.w, op.h, "DOOR", { fill: "void" });
      const a = doorArc(op);
      P.arcs.push(a);
      const rad = (deg) => deg * Math.PI / 180;
      line(P, a.cx, a.cy, a.cx + a.r * Math.cos(rad(a.a1)), a.cy + a.r * Math.sin(rad(a.a1)), "DOOR");
    } else {
      rect(P, op.x, op.y, op.w, op.h, "WINDOW", { fill: "glass" });
      if (op.w >= op.h) line(P, op.x, op.y + op.h / 2, op.x + op.w, op.y + op.h / 2, "WINDOW");
      else line(P, op.x + op.w / 2, op.y, op.x + op.w / 2, op.y + op.h, "WINDOW");
    }
  }
  for (const ln of floor.lines || []) line(P, ln.x1, ln.y1, ln.x2, ln.y2, "STAIR");
  for (const fu of floor.furniture || []) {
    rect(P, fu.x, fu.y, fu.w, fu.h, "FURN");
    text(P, fu.x + fu.w / 2, fu.y + fu.h / 2, fu.name, 0.2, "FURN");
  }
  if (floor.ramp) {
    rect(P, floor.ramp.x, floor.ramp.y, floor.ramp.w, floor.ramp.h, "RAMP", { fill: "ramp" });
    text(P, floor.ramp.x + floor.ramp.w / 2, floor.ramp.y + floor.ramp.h / 2, "램프", 0.28, "RAMP");
    const n = 5;
    for (let i = 1; i < n; i++) line(P, floor.ramp.x, floor.ramp.y + (floor.ramp.h * i) / n, floor.ramp.x + floor.ramp.w, floor.ramp.y + (floor.ramp.h * i) / n, "RAMP");
  }
  addGrid(P, p);
  dim(P, 0, 0, S.W, 0, -(rw + 1.3), "대지 " + mm(S.W));
  dim(P, S.W, 0, S.W, S.D, 2.2, "대지 " + mm(S.D));
  dim(P, p.x, p.y, p.x + p.w, p.y, -1.15);
  dim(P, p.x + p.w, p.y, p.x + p.w, p.y + p.h, 1.15);
  addNorth(P, S, site);
  addScale(P, -0.2, -rw - 2.6);
  addTitle(P, S.W + 1.2, -rw - 0.2, [
    (site.address || "") + "  " + res.alt.name,
    floor.name + " 평면도",
    LABEL,
    "치수 mm · 벽두께·창호 위치는 계획 가정",
    VERSION,
  ]);
}

function addGrid(P, p) {
  const baysX = Math.max(1, Math.round(p.w / 5));
  const baysY = Math.max(1, Math.round(p.h / 5));
  for (let i = 0; i <= baysX; i++) {
    const x = p.x + (p.w * i) / baysX;
    line(P, x, p.y - 1.5, x, p.y + p.h + 1.5, "GRID");
    const letter = String.fromCharCode(65 + i);
    P.circles.push({ cx: x, cy: p.y + p.h + 1.9, r: 0.38, layer: "GRID" });
    text(P, x, p.y + p.h + 1.9, letter, 0.28, "GRID");
  }
  for (let i = 0; i <= baysY; i++) {
    const y = p.y + (p.h * i) / baysY;
    line(P, p.x - 1.5, y, p.x + p.w + 1.5, y, "GRID");
    P.circles.push({ cx: p.x - 1.9, cy: y, r: 0.38, layer: "GRID" });
    text(P, p.x - 1.9, y, String(i + 1), 0.28, "GRID");
  }
}

function addNorth(P, S, site) {
  const x = -3.2, y = S.D - 1.2;
  P.circles.push({ cx: x, cy: y, r: 0.7, layer: "NORTH" });
  line(P, x, y - 0.45, x, y + 0.85, "NORTH");
  line(P, x, y + 0.85, x - 0.22, y + 0.45, "NORTH");
  line(P, x, y + 0.85, x + 0.22, y + 0.45, "NORTH");
  text(P, x, y + 1.25, "N", 0.35, "NORTH");
  text(P, x, y - 1.15, site.northIsRear ? "정북=뒤쪽" : "방위 미확인", 0.22, "NORTH");
}

function addScale(P, x, y) {
  line(P, x, y, x + 5, y, "DIM");
  for (let i = 0; i <= 5; i++) line(P, x + i, y - 0.12, x + i, y + 0.12, "DIM");
  text(P, x + 2.5, y + 0.35, "0  ———  5m", 0.28, "DIM");
}

function addTitle(P, x, y, lines) {
  const w = 16.5, h = 0.55 * lines.length + 0.4;
  rect(P, x, y, w, h, "TITLE", { bold: true });
  lines.forEach((s, i) => text(P, x + 0.3, y + h - 0.4 - i * 0.5, s, i === 2 ? 0.34 : 0.3, "TITLE", { anchor: "start" }));
}

export function sitePrimitives(res, site, model) {
  const P = empty();
  const S = res.site;
  const rw = site.roadWidth || 6;
  const p = res.floors[0].plate;
  rect(P, 0, 0, S.W, S.D, "SITE");
  rect(P, -4, -rw, S.W + 8, rw, "ROAD");
  text(P, S.W / 2, -rw / 2, "전면도로 " + rw + "m", 0.45, "TEXT");
  rect(P, -6, 0.4, 5.2, S.D * 0.7, "SITE", { dash: true });
  text(P, -3.4, S.D * 0.35, "인접필지", 0.28, "TEXT");
  rect(P, S.W + 0.8, 0.4, 5.2, S.D * 0.6, "SITE", { dash: true });
  text(P, S.W + 3.4, S.D * 0.3, "인접필지", 0.28, "TEXT");
  rect(P, S.side, S.front, S.W - 2 * S.side, S.D - S.front - S.rear, "SETBACK", { dash: true });
  text(P, S.W / 2, S.front / 2, "건축선 이격 " + f1(S.front) + "m (가정)", 0.3, "SETBACK");
  text(P, S.side / 2, S.D / 2, "측면 " + f1(S.side) + "m", 0.26, "SETBACK");
  const zone = ZONES[site.zone];
  const sunOn = zone && zone.residential && site.northIsRear;
  if (sunOn && site.heightLimit > 0) {
    const req = site.heightLimit <= SUNLIGHT.threshold ? SUNLIGHT.upto10 : site.heightLimit * SUNLIGHT.ratioAbove10;
    const yLine = S.D - req;
    line(P, 0, yLine, S.W, yLine, "SUN");
    text(P, S.W / 2, yLine + 0.4, "정북 일조 이격 " + f1(req) + "m (config 규칙)", 0.3, "SUN");
  } else {
    text(P, S.W / 2, S.D - S.rear / 2, "정북 일조 사선 비적용", 0.3, "SUN");
  }
  rect(P, p.x, p.y, p.w, p.h, "WALL", { bold: true });
  text(P, p.x + p.w / 2, p.y + p.h / 2, "건축물 외곽", 0.4, "TEXT");
  if (model.depth > 0) {
    const e = model.excav;
    rect(P, e.x, e.y, e.w, e.h, "EXCAV", { dash: true });
    text(P, e.x + 0.3, e.y - 0.35, "흙막이·터파기 범위 (여유 " + f1(model.margin) + "m, 깊이 " + f1(model.depth) + "m, 가정)", 0.28, "EXCAV", { anchor: "start" });
  }
  for (const pipe of model.pipes) {
    line(P, pipe.x1, pipe.y1, pipe.x2, pipe.y2, pipe.layer);
    text(P, (pipe.x1 + pipe.x2) / 2 + 0.3, (pipe.y1 + pipe.y2) / 2, pipe.name, 0.26, pipe.layer, { anchor: "start" });
  }
  addNorth(P, S, site);
  addScale(P, 0.2, -rw - 2.4);
  dim(P, 0, 0, S.W, 0, -(rw + 1.2));
  dim(P, 0, 0, 0, S.D, -1.4);
  addTitle(P, S.W + 1, -1, [(site.address || "") + "  배치도", res.alt.name, LABEL, "인접 필지 형상은 미확인(자리 표시)", VERSION]);
  return P;
}

export function sectionPrimitives(res, site, model) {
  const P = empty();
  const S = res.site;
  const limit = site.heightLimit > 0 ? site.heightLimit : res.height + 1;
  const baseY = model.depth > 0 ? -model.depth - 0.4 : -0.4;
  line(P, -1, 0, S.D + 2, 0, "SITE");
  text(P, S.D / 2, -0.35, "지면", 0.3, "TEXT");
  for (const f of res.floors) {
    const p = f.plate;
    rect(P, p.y, f.z, p.h, 0.22, "SLAB", { fill: "wall" });
    rect(P, p.y, f.z + 0.22, 0.2, Math.max(0.2, f.h - 0.22), "WALL", { fill: "wall" });
    rect(P, p.y + p.h - 0.2, f.z + 0.22, 0.2, Math.max(0.2, f.h - 0.22), "WALL", { fill: "wall" });
    const layer = f.kind === "retail" || (f.level === 1 && res.alt.ground === "retail") ? "RETAIL" : f.level === 1 && res.alt.ground === "lobby" ? "LOBBY" : "UNIT";
    rect(P, p.y + 0.2, f.z + 0.22, Math.max(0.2, p.h - 0.4), Math.max(0.2, f.h - 0.3), layer, { fill: "unit" });
    text(P, p.y + p.h / 2, f.z + f.h / 2, f.name + "  " + f1(f.h) + "m", 0.28, "TEXT");
    dim(P, p.y - 0.2, f.z, p.y - 0.2, f.z + f.h, -1.3, f1(f.h) + "m");
  }
  if (model.basement) {
    const b = model.basement;
    const p = b.plate;
    rect(P, p.y, b.z, p.h, b.h, "EXCAV", { fill: "excav" });
    text(P, p.y + p.h / 2, b.z + b.h / 2, "지하1층 " + f1(b.h) + "m (가정)", 0.28, "EXCAV");
    if (b.ramp) rect(P, b.ramp.y, b.z, b.ramp.h, b.h, "RAMP", { fill: "ramp" });
  }
  if (site.heightLimit > 0) {
    line(P, -1, site.heightLimit, S.D + 3, site.heightLimit, "SUN");
    text(P, S.D + 0.2, site.heightLimit + 0.35, "최고높이 " + f1(site.heightLimit) + "m", 0.3, "SUN", { anchor: "start" });
  }
  rect(P, res.floors[res.floors.length - 1].plate.y, res.height, res.floors[res.floors.length - 1].plate.h, 0.2, "ROOF", { fill: "wall" });
  text(P, S.D / 2, res.height + 0.7, "건물 높이 " + f1(res.height) + "m", 0.32, "TEXT");
  dim(P, S.D + 1.6, 0, S.D + 1.6, res.height, 0, mm(res.height));
  addScale(P, 0, baseY - 1.6);
  addTitle(P, 0, limit + 1.2, [(site.address || "") + "  종단면", res.alt.name, LABEL, "층고는 계획 가정 · 최고높이와 비교", VERSION]);
  return P;
}

export function planPrimitives(res, floorIdx, site, opt = {}) {
  const model = opt.model || buildModel(res, site, opt.mep || {});
  const P = empty();
  const floor = floorIdx < 0 ? model.basement : model.floors[floorIdx];
  if (!floor) return P;
  annotateFloor(P, floor, res, site, model);
  return P;
}

export function sheetPrimitives(res, site, kind, opt = {}) {
  const mep = { basementDepth: opt.basementDepth, excavMargin: opt.excavMargin };
  const model = buildModel(res, site, mep);
  if (kind === "site") return sitePrimitives(res, site, model);
  if (kind === "section") return sectionPrimitives(res, site, model);
  if (kind === "basement") return model.basement ? planPrimitives(res, -1, site, { model }) : empty();
  if (kind === "roof") return roofPrimitives(res, site, model);
  const idx = Math.min(opt.floorIndex || 0, model.floors.length - 1);
  return planPrimitives(res, idx, site, { model });
}

function roofPrimitives(res, site, model) {
  const P = empty();
  const p = model.roof.plate;
  const S = res.site;
  rect(P, 0, 0, S.W, S.D, "SITE", { dash: true });
  rect(P, p.x, p.y, p.w, p.h, "ROOF", { fill: "unit" });
  rect(P, p.x, p.y, p.w, 0.15, "WALL", { fill: "wall" });
  rect(P, p.x, p.y + p.h - 0.15, p.w, 0.15, "WALL", { fill: "wall" });
  for (const it of model.roof.items) {
    rect(P, it.x, it.y, it.w, it.h, it.layer, { fill: "core" });
    text(P, it.x + it.w / 2, it.y + it.h / 2, it.name, 0.22, "TEXT");
  }
  addNorth(P, S, site);
  addScale(P, 0, -2);
  addTitle(P, S.W + 1, 0, [(site.address || "") + "  옥상 계획", res.alt.name, LABEL, "실외기·옥탑 위치는 가정", VERSION]);
  return P;
}

export function allFloorsPrimitives(res, site, opt = {}) {
  const model = buildModel(res, site, { basementDepth: opt.basementDepth, excavMargin: opt.excavMargin });
  const out = empty();
  const sheets = [];
  model.floors.forEach((f, i) => sheets.push(planPrimitives(res, i, site, { model })));
  if (model.basement) sheets.push(planPrimitives(res, -1, site, { model }));
  sheets.push(sitePrimitives(res, site, model));
  sheets.push(sectionPrimitives(res, site, model));
  sheets.push(roofPrimitives(res, site, model));
  const dx = res.site.W + 28;
  sheets.forEach((P, i) => {
    const ox = i * dx;
    for (const r of P.rects) out.rects.push({ ...r, x: r.x + ox });
    for (const l of P.lines) out.lines.push({ ...l, x1: l.x1 + ox, x2: l.x2 + ox });
    for (const a of P.arcs) out.arcs.push({ ...a, cx: a.cx + ox });
    for (const c of P.circles) out.circles.push({ ...c, cx: c.cx + ox });
    for (const t of P.texts) out.texts.push({ ...t, x: t.x + ox });
    for (const d of P.dims) out.dims.push({ ...d, x1: d.x1 + ox, x2: d.x2 + ox });
  });
  return out;
}

const COLORS = {
  SITE: "#6b7280", ROAD: "#9aa3ad", SETBACK: "#c2410c", WALL: "#1f2933", WINDOW: "#0e7490", DOOR: "#9a3412",
  CORE: "#4b5563", STAIR: "#374151", ELEV: "#1f2937", SHAFT: "#b45309", CORR: "#6b7280", UNIT: "#1f2937",
  FURN: "#6b7280", ROOM: "#1f2937", PARK: "#1d4e89", RETAIL: "#c2410c", LOBBY: "#57534e", RAMP: "#44403c",
  ELEC: "#a16207", GEN: "#b45309", MECH: "#0369a1", FIRE: "#b91c1c", WATER: "#0369a1", SEWER: "#854d0e",
  STORM: "#0369a1", EXCAV: "#92400e", ROOF: "#44403c", ODU: "#334155", SUN: "#b91c1c", GRID: "#64748b",
  NORTH: "#111827", TEXT: "#1f2933", TITLE: "#111827", DIM: "#9f1239", SLAB: "#334155",
};
const FILL = { wall: "#1f2933", unit: "#f8fafc", corr: "#f1f5f9", core: "#e5e7eb", glass: "#e0f2fe", void: "#ffffff", ramp: "#f5f5f4", excav: "#ffedd5" };

function boundsOf(P) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const add = (x, y) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
  for (const r of P.rects) { add(r.x, r.y); add(r.x + r.w, r.y + r.h); }
  for (const l of P.lines) { add(l.x1, l.y1); add(l.x2, l.y2); }
  for (const t of P.texts) { add(t.x, t.y); }
  for (const d of P.dims) { add(d.x1, d.y1); add(d.x2, d.y2); add(d.x1 + (Math.abs(d.y2 - d.y1) < 1e-6 ? 0 : d.off), d.y1 + (Math.abs(d.y2 - d.y1) < 1e-6 ? d.off : 0)); }
  for (const c of P.circles || []) { add(c.cx - c.r, c.cy - c.r); add(c.cx + c.r, c.cy + c.r); }
  for (const a of P.arcs || []) { add(a.cx - a.r, a.cy - a.r); add(a.cx + a.r, a.cy + a.r); }
  if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 10; maxY = 10; }
  return { minX: minX - 1.2, minY: minY - 1.2, maxX: maxX + 1.4, maxY: maxY + 1.2 };
}

export function toSVG(P, _S, opts = {}) {
  const look = opts.look;
  const fillMap = look ? { ...FILL, wall: look.wall, glass: look.glass, unit: look.paper } : FILL;
  const colorMap = look ? { ...COLORS, WALL: look.wallInk, WINDOW: look.glassInk, ROOF: look.roof } : COLORS;
  const k = opts.scale || 26;
  const b = boundsOf(P);
  const W = (b.maxX - b.minX) * k, H = (b.maxY - b.minY) * k;
  const X = (x) => (x - b.minX) * k, Y = (y) => (b.maxY - y) * k;
  let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W.toFixed(0) + " " + H.toFixed(0) + '" font-family="Malgun Gothic, Apple SD Gothic Neo, Noto Sans KR, sans-serif">';
  s += '<rect width="100%" height="100%" fill="#fff"/>';
  for (const r of P.rects) {
    const fill = r.fill === "void" ? "#fff" : fillMap[r.fill] || (r.layer === "ROAD" ? "#e5e7eb" : "none");
    s += '<rect x="' + X(r.x).toFixed(1) + '" y="' + Y(r.y + r.h).toFixed(1) + '" width="' + (r.w * k).toFixed(1) + '" height="' + (r.h * k).toFixed(1) + '" fill="' + fill + '" stroke="' + (colorMap[r.layer] || "#333") + '" stroke-width="' + (r.bold ? 2.4 : r.layer === "WALL" ? 0.4 : 1) + '"' + (r.dash ? ' stroke-dasharray="7 4"' : "") + "/>";
  }
  for (const l of P.lines) s += '<line x1="' + X(l.x1).toFixed(1) + '" y1="' + Y(l.y1).toFixed(1) + '" x2="' + X(l.x2).toFixed(1) + '" y2="' + Y(l.y2).toFixed(1) + '" stroke="' + (colorMap[l.layer] || "#333") + '" stroke-width="' + (l.layer === "GRID" ? 0.6 : 1) + '"' + (l.layer === "GRID" || l.layer === "SUN" ? ' stroke-dasharray="4 3"' : "") + "/>";
  for (const c of P.circles || []) s += '<circle cx="' + X(c.cx).toFixed(1) + '" cy="' + Y(c.cy).toFixed(1) + '" r="' + (c.r * k).toFixed(1) + '" fill="#fff" stroke="' + (colorMap[c.layer] || "#333") + '" stroke-width="1"/>';
  for (const a of P.arcs || []) {
    const rad = (deg) => deg * Math.PI / 180;
    const x1 = a.cx + a.r * Math.cos(rad(a.a0)), y1 = a.cy + a.r * Math.sin(rad(a.a0));
    const x2 = a.cx + a.r * Math.cos(rad(a.a1)), y2 = a.cy + a.r * Math.sin(rad(a.a1));
    let delta = a.a1 - a.a0;
    while (delta < 0) delta += 360;
    while (delta >= 360) delta -= 360;
    const large = delta > 180 ? 1 : 0;
    s += '<path d="M ' + X(x1).toFixed(1) + " " + Y(y1).toFixed(1) + " A " + (a.r * k).toFixed(1) + " " + (a.r * k).toFixed(1) + " 0 " + large + " 0 " + X(x2).toFixed(1) + " " + Y(y2).toFixed(1) + '" fill="none" stroke="' + (colorMap[a.layer] || "#333") + '" stroke-width="1"/>';
  }
  for (const d of P.dims) {
    const horiz = Math.abs(d.y2 - d.y1) < 1e-6;
    const ox = horiz ? 0 : d.off, oy = horiz ? d.off : 0;
    const x1 = X(d.x1 + ox), y1 = Y(d.y1 + oy), x2 = X(d.x2 + ox), y2 = Y(d.y2 + oy);
    s += '<g stroke="#9f1239" stroke-width="0.7" fill="none"><line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>';
    s += '<line x1="' + X(d.x1) + '" y1="' + Y(d.y1) + '" x2="' + x1 + '" y2="' + y1 + '" stroke-opacity=".45"/><line x1="' + X(d.x2) + '" y1="' + Y(d.y2) + '" x2="' + x2 + '" y2="' + y2 + '" stroke-opacity=".45"/>';
    s += "</g>";
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    s += '<text x="' + mx + '" y="' + my + '" font-size="' + (0.28 * k).toFixed(1) + '" fill="#9f1239" text-anchor="middle" dy="-2"' + (horiz ? "" : ' transform="rotate(-90 ' + mx + " " + my + ')"') + ">" + esc(d.label) + "</text>";
  }
  for (const t of P.texts) s += '<text x="' + X(t.x).toFixed(1) + '" y="' + Y(t.y).toFixed(1) + '" font-size="' + (t.size * k).toFixed(1) + '" fill="' + (colorMap[t.layer] || "#222") + '" text-anchor="' + (t.anchor || "middle") + '" dominant-baseline="middle"' + (t.layer === "TITLE" ? ' font-weight="700"' : "") + ">" + esc(t.s) + "</text>";
  return s + "</svg>";
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

const LAYERS = ["SITE", "ROAD", "SETBACK", "SUN", "WALL", "WINDOW", "DOOR", "STAIR", "ELEV", "SHAFT", "CORR", "UNIT", "RETAIL", "LOBBY", "FURN", "PARK", "RAMP", "ELEC", "GEN", "MECH", "FIRE", "WATER", "SEWER", "STORM", "EXCAV", "ROOF", "ODU", "GRID", "NORTH", "SLAB", "TEXT", "TITLE", "DIM"];
const LAYER_COLOR = { SITE: 8, ROAD: 9, SETBACK: 30, SUN: 1, WALL: 7, WINDOW: 4, DOOR: 30, STAIR: 7, ELEV: 5, SHAFT: 30, CORR: 8, UNIT: 5, RETAIL: 30, LOBBY: 8, FURN: 252, PARK: 4, RAMP: 8, ELEC: 2, GEN: 30, MECH: 4, FIRE: 1, WATER: 4, SEWER: 30, STORM: 4, EXCAV: 30, ROOF: 8, ODU: 8, GRID: 8, NORTH: 7, SLAB: 8, TEXT: 7, TITLE: 1, DIM: 1 };

const uenc = (s) => Array.from(String(s)).map((ch) => { const c = ch.codePointAt(0); return c < 128 ? ch : "\\U+" + c.toString(16).toUpperCase().padStart(4, "0"); }).join("");

export function toDXF(P) {
  const o = [];
  const g = (c, v) => o.push(String(c), String(v));
  const M = (v) => (v * 1000).toFixed(1);
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$INSUNITS"); g(70, 4); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, LAYERS.length);
  for (const n of LAYERS) { g(0, "LAYER"); g(2, n); g(70, 0); g(62, LAYER_COLOR[n] || 7); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  const lineE = (x1, y1, x2, y2, layer) => { g(0, "LINE"); g(8, layer); g(10, M(x1)); g(20, M(y1)); g(30, 0); g(11, M(x2)); g(21, M(y2)); g(31, 0); };
  const textE = (x, y, s, h, layer) => { g(0, "TEXT"); g(8, layer); g(10, M(x)); g(20, M(y)); g(30, 0); g(40, M(h)); g(1, uenc(s)); g(72, 1); g(11, M(x)); g(21, M(y)); g(31, 0); g(73, 2); };
  for (const r of P.rects) { const L = r.layer || "WALL"; lineE(r.x, r.y, r.x + r.w, r.y, L); lineE(r.x + r.w, r.y, r.x + r.w, r.y + r.h, L); lineE(r.x + r.w, r.y + r.h, r.x, r.y + r.h, L); lineE(r.x, r.y + r.h, r.x, r.y, L); }
  for (const l of P.lines) lineE(l.x1, l.y1, l.x2, l.y2, l.layer || "WALL");
  for (const c of P.circles || []) { g(0, "CIRCLE"); g(8, c.layer || "GRID"); g(10, M(c.cx)); g(20, M(c.cy)); g(30, 0); g(40, M(c.r)); }
  for (const a of P.arcs || []) {
    let a0 = a.a0, a1 = a.a1;
    while (a0 < 0) a0 += 360;
    while (a1 < 0) a1 += 360;
    if (a1 < a0) a1 += 360;
    g(0, "ARC"); g(8, a.layer || "DOOR"); g(10, M(a.cx)); g(20, M(a.cy)); g(30, 0); g(40, M(a.r)); g(50, a0.toFixed(2)); g(51, a1.toFixed(2));
  }
  for (const d of P.dims) {
    const horiz = Math.abs(d.y2 - d.y1) < 1e-6;
    const ox = horiz ? 0 : d.off, oy = horiz ? d.off : 0;
    lineE(d.x1 + ox, d.y1 + oy, d.x2 + ox, d.y2 + oy, "DIM");
    lineE(d.x1, d.y1, d.x1 + ox, d.y1 + oy, "DIM");
    lineE(d.x2, d.y2, d.x2 + ox, d.y2 + oy, "DIM");
    textE((d.x1 + d.x2) / 2 + ox, (d.y1 + d.y2) / 2 + oy, d.label, 0.28, "DIM");
  }
  for (const t of P.texts) textE(t.x, t.y, t.s, t.size || 0.3, t.layer || "TEXT");
  g(0, "ENDSEC"); g(0, "EOF");
  return o.join("\r\n") + "\r\n";
}

export { buildModel, VERSION, uenc as encodeDxfText };
