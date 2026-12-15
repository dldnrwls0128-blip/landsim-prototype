// 계획 평면의 벽·개구부·설비 자리. 치수는 검토용 가정이며 법규 최소치가 아닙니다.
import { MEP_PLAN } from "./config.js";
import { facadeShell } from "./facade.js";

const T_EXT = 0.2;
const T_INT = 0.15;

const r2 = (v) => Math.round(v * 100) / 100;

function absBox(plate, b) {
  return { x: plate.x + b.x, y: plate.y + b.y, w: b.w, h: b.h };
}

export function coreOnPlate(res) {
  const f = res.floors.find((fl) => fl.layout);
  if (!f) return null;
  const p = f.plate, c = f.layout.core;
  return { x: p.x + c.x, y: p.y + c.y, w: c.w, h: c.h };
}

function splitCore(core) {
  const { x, y, w, h } = core;
  const col = Math.min(Math.max(1.6, w * 0.42), w - 1.2);
  const stairW = Math.max(1.2, w - col);
  const tpsH = Math.min(0.9, h * 0.22);
  const epsH = tpsH;
  const evH = Math.max(0.8, h - tpsH - epsH);
  const sx = x + stairW;
  return [
    { name: "피난계단", layer: "STAIR", kind: "stair", x, y, w: stairW, h },
    { name: "TPS", layer: "SHAFT", kind: "shaft", x: sx, y, w: col, h: tpsH },
    { name: "엘리베이터", layer: "ELEV", kind: "elev", x: sx, y: y + tpsH, w: col, h: evH },
    { name: "EPS", layer: "SHAFT", kind: "shaft", x: sx, y: y + tpsH + evH, w: col, h: epsH },
  ];
}

function stairLines(room) {
  const lines = [];
  const { x, y, w, h } = room;
  const n = 7;
  if (w >= h) {
    const mid = y + h / 2;
    for (let i = 1; i < n; i++) {
      const xx = x + (w * i) / n;
      lines.push({ x1: xx, y1: y + 0.12, x2: xx, y2: mid - 0.1 });
      lines.push({ x1: xx, y1: mid + 0.1, x2: xx, y2: y + h - 0.12 });
    }
    lines.push({ x1: x + 0.2, y1: mid, x2: x + w - 0.2, y2: mid });
    lines.push({ x1: x + 0.35, y1: y + h * 0.72, x2: x + w * 0.45, y2: y + h * 0.72 });
  } else {
    const mid = x + w / 2;
    for (let i = 1; i < n; i++) {
      const yy = y + (h * i) / n;
      lines.push({ x1: x + 0.12, y1: yy, x2: mid - 0.1, y2: yy });
      lines.push({ x1: mid + 0.1, y1: yy, x2: x + w - 0.12, y2: yy });
    }
    lines.push({ x1: mid, y1: y + 0.2, x2: mid, y2: y + h - 0.2 });
  }
  return lines;
}

function clip(box, plate) {
  const x1 = Math.max(box.x, plate.x), y1 = Math.max(box.y, plate.y);
  const x2 = Math.min(box.x + box.w, plate.x + plate.w), y2 = Math.min(box.y + box.h, plate.y + plate.h);
  if (x2 - x1 < 0.4 || y2 - y1 < 0.4) return null;
  return { ...box, x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function exteriorWalls(p) {
  return [
    { x: p.x, y: p.y, w: p.w, h: T_EXT, ext: true, side: "s", layer: "WALL" },
    { x: p.x, y: p.y + p.h - T_EXT, w: p.w, h: T_EXT, ext: true, side: "n", layer: "WALL" },
    { x: p.x, y: p.y, w: T_EXT, h: p.h, ext: true, side: "w", layer: "WALL" },
    { x: p.x + p.w - T_EXT, y: p.y, w: T_EXT, h: p.h, ext: true, side: "e", layer: "WALL" },
  ];
}

function curtainFacade(p) {
  const walls = [];
  const openings = [];
  const bay = 1.2, mw = 0.08;
  const addSide = (side) => {
    const horiz = side === "s" || side === "n";
    const len = horiz ? p.w : p.h;
    const y = side === "s" ? p.y : side === "n" ? p.y + p.h - T_EXT : p.y;
    const x = side === "w" ? p.x : side === "e" ? p.x + p.w - T_EXT : p.x;
    let t = 0;
    while (t < len - 0.02) {
      const mw2 = Math.min(mw, len - t);
      if (horiz) walls.push({ x: x + t, y, w: mw2, h: T_EXT, ext: true, side, layer: "WALL" });
      else walls.push({ x, y: y + t, w: T_EXT, h: mw2, ext: true, side, layer: "WALL" });
      const gw = Math.min(bay - mw, len - t - mw2);
      if (gw > 0.25) {
        if (horiz) openings.push({ kind: "curtain", x: x + t + mw2, y, w: gw, h: T_EXT, side, layer: "WINDOW" });
        else openings.push({ kind: "curtain", x, y: y + t + mw2, w: T_EXT, h: gw, side, layer: "WINDOW" });
      }
      t += bay;
    }
  };
  ["s", "n", "w", "e"].forEach(addSide);
  return { walls, openings };
}

function overlaps(a, b) {
  return a.x < b.x + b.w - 0.02 && b.x < a.x + a.w - 0.02 && a.y < b.y + b.h - 0.02 && b.y < a.y + a.h - 0.02;
}

function interiorEdges(rooms, plate) {
  const walls = [];
  const openings = [];
  const corridor = rooms.find((r) => r.kind === "corridor");
  for (const room of rooms) {
    if (room.kind === "corridor") continue;
    const edges = [
      { side: "n", x: room.x, y: room.y + room.h, w: room.w, h: 0, horiz: true },
      { side: "s", x: room.x, y: room.y, w: room.w, h: 0, horiz: true, corridorOnly: true },
      { side: "e", x: room.x + room.w, y: room.y, w: 0, h: room.h, horiz: false },
      { side: "w", x: room.x, y: room.y, w: 0, h: room.h, horiz: false, corridorOnly: true },
    ];
    for (const e of edges) {
      const onExt = e.horiz
        ? Math.abs(e.y - plate.y) < 0.06 || Math.abs(e.y - (plate.y + plate.h)) < 0.06
        : Math.abs(e.x - plate.x) < 0.06 || Math.abs(e.x - (plate.x + plate.w)) < 0.06;
      if (onExt) continue;
      const len = e.horiz ? e.w : e.h;
      if (len < 0.4) continue;
      const sample = e.horiz
        ? { x: e.x + Math.max(e.w, 0.2) / 2, y: e.y + (e.side === "s" ? -0.08 : 0.08) }
        : { x: e.x + (e.side === "w" ? -0.08 : 0.08), y: e.y + Math.max(e.h, 0.2) / 2 };
      const neighbor = rooms.find((r) => r !== room && sample.x > r.x + 0.02 && sample.x < r.x + r.w - 0.02 && sample.y > r.y + 0.02 && sample.y < r.y + r.h - 0.02);
      if (!neighbor && room.kind !== "stair" && room.kind !== "elev" && room.kind !== "shaft") continue;
      const t = T_INT;
      const wall = e.horiz
        ? { x: e.x, y: e.y - t / 2, w: e.w, h: t, ext: false, side: e.side, layer: "WALL" }
        : { x: e.x - t / 2, y: e.y, w: t, h: e.h, ext: false, side: e.side, layer: "WALL" };
      const toCorridor = neighbor && neighbor.kind === "corridor" && (room.kind === "unit" || room.kind === "room");
      if (e.corridorOnly && !toCorridor) continue;
      if (toCorridor && len > 1.05) {
        const dw = Math.min(0.9, len * 0.45);
        if (e.horiz) {
          const dx = e.x + (e.w - dw) / 2;
          const into = e.side === "s" ? 1 : -1;
          openings.push({ kind: "door", x: dx, y: wall.y, w: dw, h: t, side: e.side, layer: "DOOR", into });
        } else {
          const dy = e.y + (e.h - dw) / 2;
          openings.push({ kind: "door", x: wall.x, y: dy, w: t, h: dw, side: e.side, layer: "DOOR", into: -1 });
        }
      }
      walls.push(wall);
    }
  }
  return { walls, openings };
}

function punchedWindows(rooms, plate) {
  const openings = [];
  for (const room of rooms) {
    if (room.kind !== "unit" && room.kind !== "room") continue;
    const sides = [];
    if (Math.abs(room.y - plate.y) < 0.08) sides.push("s");
    if (Math.abs(room.y + room.h - (plate.y + plate.h)) < 0.08) sides.push("n");
    if (Math.abs(room.x - plate.x) < 0.08) sides.push("w");
    if (Math.abs(room.x + room.w - (plate.x + plate.w)) < 0.08) sides.push("e");
    for (const side of sides) {
      const horiz = side === "s" || side === "n";
      const len = horiz ? room.w : room.h;
      const ww = Math.min(1.6, len * 0.42);
      if (ww < 0.7) continue;
      if (horiz) {
        const y = side === "s" ? plate.y : plate.y + plate.h - T_EXT;
        openings.push({ kind: "window", x: room.x + (room.w - ww) / 2, y, w: ww, h: T_EXT, side, layer: "WINDOW" });
      } else {
        const x = side === "w" ? plate.x : plate.x + plate.w - T_EXT;
        openings.push({ kind: "window", x, y: room.y + (room.h - ww) / 2, w: T_EXT, h: ww, side, layer: "WINDOW" });
      }
    }
  }
  return openings;
}

function furniture(unit, corridor) {
  const items = [];
  let edge = "n";
  if (corridor) {
    if (Math.abs(unit.y + unit.h - corridor.y) < 0.08) edge = "n";
    else if (Math.abs(unit.y - (corridor.y + corridor.h)) < 0.08) edge = "s";
    else if (Math.abs(unit.x + unit.w - corridor.x) < 0.08) edge = "e";
    else if (Math.abs(unit.x - (corridor.x + corridor.w)) < 0.08) edge = "w";
  }
  const horiz = edge === "n" || edge === "s";
  const A = horiz ? unit.w : unit.h;
  const B = horiz ? unit.h : unit.w;
  const map = (a, b, wa, wb) => {
    if (edge === "n") return { x: unit.x + a, y: unit.y + unit.h - b - wb, w: wa, h: wb };
    if (edge === "s") return { x: unit.x + a, y: unit.y + b, w: wa, h: wb };
    if (edge === "e") return { x: unit.x + unit.w - b - wb, y: unit.y + a, w: wb, h: wa };
    return { x: unit.x + b, y: unit.y + a, w: wb, h: wa };
  };
  const bw = Math.min(1.6, A * 0.42), bd = Math.min(2.1, B * 0.36);
  if (bw > 0.8 && bd > 0.8) items.push({ ...map(0.05, 0.05, bw, bd), name: "욕실", layer: "FURN" });
  if (A - bw > 1.4) items.push({ ...map(A - 0.7, 0.8, 0.55, Math.min(1.6, B * 0.3)), name: "주방", layer: "FURN" });
  if (B > 4.2 && A > 2.2) {
    const bedW = Math.min(1.5, A - 0.8);
    items.push({ ...map((A - bedW) / 2, B - 2.15, bedW, 2.0), name: "침대", layer: "FURN" });
  }
  return items;
}

function buildTypical(res, f, curtain, facade) {
  const p = f.plate;
  const L = f.layout;
  const corr = absBox(p, L.corridor);
  const rooms = [];
  rooms.push({ name: "복도", layer: "CORR", kind: "corridor", ...corr, area: r2(corr.w * corr.h) });
  splitCore(absBox(p, L.core)).forEach((c) => rooms.push({ ...c, area: r2(c.w * c.h) }));
  const units = [];
  L.units.forEach((u0, i) => {
    const u = absBox(p, u0);
    const no = f.level + String(i + 1).padStart(2, "0");
    const room = { name: (res.alt.use === "숙박" ? "객실 " : "세대 ") + no, layer: "UNIT", kind: "unit", ...u, area: u0.area, no };
    rooms.push(room);
    units.push(room);
  });
  let walls, openings;
  if (facade) {
    const fac = facadeShell(p, facade, false);
    walls = fac.walls;
    openings = fac.openings;
  } else if (curtain) {
    const fac = curtainFacade(p);
    walls = fac.walls;
    openings = fac.openings;
  } else {
    walls = exteriorWalls(p);
    openings = punchedWindows(rooms, p);
  }
  const inner = interiorEdges(rooms, p);
  walls = walls.concat(inner.walls);
  openings = openings.concat(inner.openings);
  const furn = units.flatMap((u) => furniture(u, corr));
  const lines = rooms.filter((r) => r.kind === "stair").flatMap(stairLines);
  return packFloor(f, rooms, walls, openings, furn, lines, facade);
}

function buildOpenFloor(res, f, coreAbs, curtain, facade) {
  const p = f.plate;
  const rooms = [];
  if (f.level === 1) {
    const share = res.alt.ground === "piloti" ? 0.12 : res.alt.ground === "lobby" ? 0.2 : 0.55;
    const uh = p.h * share;
    const name = res.alt.ground === "retail" ? "근린생활시설" : res.alt.ground === "lobby" ? "로비·프런트" : "현관·관리";
    rooms.push({ name, layer: res.alt.ground === "retail" ? "RETAIL" : "LOBBY", kind: "room", x: p.x, y: p.y + p.h - uh, w: p.w, h: uh, area: r2(p.w * uh) });
    let stall = 0;
    let x = p.x + 0.4;
    const parkDepth = Math.max(0, p.h - uh - 0.6);
    if (parkDepth > 5) {
      for (let i = 0; i < (res.parking.surface || 0); i++) {
        if (x + 2.5 > p.x + p.w - 0.3) break;
        rooms.push({ name: "주차", layer: "PARK", kind: "park", x, y: p.y + 0.35, w: 2.4, h: 5.0, area: 12 });
        x += 2.5;
        stall++;
      }
    }
  } else {
    rooms.push({ name: "근린생활시설", layer: "RETAIL", kind: "room", x: p.x, y: p.y, w: p.w, h: p.h, area: r2(p.w * p.h) });
  }
  if (coreAbs) {
    const c = clip({ ...coreAbs, name: "코어", layer: "CORE", kind: "core" }, p);
    if (c) splitCore(c).forEach((part) => {
      const cc = clip(part, p);
      if (cc) rooms.push({ ...part, ...cc, area: r2(cc.w * cc.h) });
    });
  }
  let walls, openings;
  const storefront = f.level === 1 && res.alt.ground !== "piloti";
  if (facade) {
    const fac = facadeShell(p, facade, storefront);
    walls = fac.walls;
    openings = fac.openings;
  } else if (curtain || storefront) {
    const fac = curtainFacade(p);
    walls = fac.walls;
    openings = fac.openings;
  } else {
    walls = exteriorWalls(p);
    openings = punchedWindows(rooms, p);
  }
  const inner = interiorEdges(rooms, p);
  walls = walls.concat(inner.walls);
  openings = openings.concat(inner.openings);
  const lines = rooms.filter((r) => r.kind === "stair").flatMap(stairLines);
  return packFloor(f, rooms, walls, openings, [], lines, facade);
}

function packFloor(f, rooms, walls, openings, furniture, lines, facade) {
  return {
    level: f.level, name: f.name, z: f.z, h: f.h, kind: f.kind,
    plate: f.plate, rooms, walls, openings, furniture, lines, facade: facade || null,
  };
}

function buildBasement(res, depth, margin) {
  const p = res.floors[0].plate;
  const rampW = Math.min(MEP_PLAN.rampWidth, Math.max(2.8, p.w * 0.28));
  const rampLen = Math.min(7.2, Math.max(4.5, p.h * 0.42));
  const ramp = { x: p.x + 0.5, y: p.y + 0.4, w: rampW, h: rampLen, name: "지하 주차 램프", layer: "RAMP" };
  const specs = MEP_PLAN.rooms.map((r) => ({ ...r }));
  const gap = 0.25;
  const avail = Math.max(2, p.w - 0.8);
  const sumW = specs.reduce((s, r) => s + r.w, 0) + gap * (specs.length - 1);
  const scale = Math.min(1, avail / sumW);
  let x = p.x + 0.4;
  const rooms = [];
  for (const r of specs) {
    const w = r.w * scale;
    const d = Math.min(r.d, Math.max(1.6, p.h * 0.28));
    const y = p.y + p.h - d - 0.35;
    if (y < p.y + rampLen + 0.3 && x < p.x + rampW + 1) {
      rooms.push({ name: r.name, layer: r.layer, kind: "mep", x, y: p.y + rampLen + 0.5, w, h: Math.min(d, p.h - rampLen - 0.8), area: r2(w * d) });
    } else rooms.push({ name: r.name, layer: r.layer, kind: "mep", x, y, w, h: d, area: r2(w * d) });
    x += w + gap * scale;
  }
  const park = [];
  let px = p.x + rampW + 0.8;
  while (px + 2.4 < p.x + p.w - 0.3 && p.h - rampLen > 5.2) {
    park.push({ name: "주차", layer: "PARK", kind: "park", x: px, y: p.y + 0.4, w: 2.4, h: 5.0, area: 12 });
    px += 2.5;
  }
  const walls = exteriorWalls(p).map((w) => ({ ...w, layer: "WALL" }));
  return { level: 0, name: "지하1층(계획)", z: -depth, h: depth, plate: p, rooms: rooms.concat(park), walls, openings: [], furniture: [], lines: [], ramp, margin, kind: "basement" };
}

function buildRoof(res) {
  const top = res.floors[res.floors.length - 1];
  const p = top.plate;
  const core = coreOnPlate(res);
  const items = [];
  if (core) {
    const c = clip(core, p) || core;
    items.push({ name: "계단실 옥탑", layer: "STAIR", x: c.x, y: c.y, w: Math.min(c.w, 3.2), h: Math.min(c.h, 4.2) });
    items.push({ name: "EV 오버런", layer: "ELEV", x: c.x + Math.max(0, c.w - 2.2), y: c.y + Math.max(0, c.h - 2.4), w: Math.min(2.2, c.w), h: Math.min(2.2, c.h) });
  }
  const n = Math.max(2, Math.min(8, Math.ceil((res.unitCount || 4) / 8)));
  for (let i = 0; i < n; i++) {
    items.push({ name: "실외기", layer: "ODU", x: p.x + 0.6 + (i % 4) * 1.5, y: p.y + 0.5 + Math.floor(i / 4) * 1.3, w: 1.1, h: 0.8 });
  }
  return { plate: p, z: res.height, items };
}

function buildContext(res, site) {
  const S = res.site;
  const rw = site.roadWidth || 6;
  return {
    road: { x: -6, y: -rw, w: S.W + 12, h: rw },
    neighbors: [
      { name: "인접 건물(위치 미확인)", x: -7.5, y: 1.2, w: 6.5, h: Math.min(S.D * 0.72, 16), z: 0, elev: 9 },
      { name: "인접 건물(위치 미확인)", x: S.W + 1.2, y: 1.5, w: 6.2, h: Math.min(S.D * 0.62, 14), z: 0, elev: 11 },
      { name: "도로 맞은편(위치 미확인)", x: -1, y: -rw - 12, w: S.W + 2, h: 10, z: 0, elev: 8 },
    ],
  };
}

export function buildModel(res, site, opt = {}) {
  const depth = opt.basementDepth > 0 ? opt.basementDepth : 0;
  const margin = opt.excavMargin ?? MEP_PLAN.excavMargin;
  const curtain = res.alt.use === "숙박" || res.alt.id === "officetel";
  const facade = opt.facade || null;
  const coreAbs = coreOnPlate(res);
  const floors = res.floors.map((f) => (f.layout ? buildTypical(res, f, curtain, facade) : buildOpenFloor(res, f, coreAbs, curtain, facade)));
  const basement = depth > 0 ? buildBasement(res, depth, margin) : null;
  const roof = buildRoof(res);
  const context = buildContext(res, site);
  const p = res.floors[0].plate;
  const excav = { x: p.x - margin, y: p.y - margin, w: p.w + margin * 2, h: p.h + margin * 2, depth };
  const sewage = (basement?.rooms || []).find((r) => r.layer === "SEWER");
  const pipes = [];
  if (sewage) pipes.push({ layer: "SEWER", x1: sewage.x + sewage.w / 2, y1: sewage.y, x2: sewage.x + sewage.w / 2, y2: -0.6, name: "오수 인입(가정)" });
  pipes.push({ layer: "STORM", x1: p.x + p.w * 0.35, y1: p.y, x2: p.x + p.w * 0.35, y2: -0.7, name: "우수 인입(가정)" });
  return { floors, basement, roof, context, curtain, excav, pipes, margin, depth, facade };
}

function sliceWall(wall, horiz, a, b) {
  if (horiz) return { ...wall, x: wall.x + a, w: b - a };
  return { ...wall, y: wall.y + a, h: b - a };
}

function cutWall(wall, openings) {
  const horiz = wall.h <= wall.w;
  const len = horiz ? wall.w : wall.h;
  const origin = horiz ? wall.x : wall.y;
  const gaps = openings
    .filter((op) => overlaps(wall, op))
    .map((op) => ({ a: (horiz ? op.x : op.y) - origin, b: (horiz ? op.x + op.w : op.y + op.h) - origin }))
    .sort((a, b) => a.a - b.a);
  const pieces = [];
  let c = 0;
  for (const g of gaps) {
    const a = Math.max(0, g.a), b = Math.min(len, g.b);
    if (a > c + 0.03) pieces.push(sliceWall(wall, horiz, c, a));
    c = Math.max(c, b);
  }
  if (len - c > 0.03) pieces.push(sliceWall(wall, horiz, c, len));
  return pieces;
}

export function floorSolids(floor, res) {
  const solids = [];
  const slabT = 0.22;
  const p = floor.plate;
  solids.push({ name: floor.name + " 슬래브", layer: "SLAB", x: p.x, y: p.y, z: floor.z, w: p.w, d: p.h, h: Math.min(slabT, floor.h * 0.2) });
  const z0 = floor.z + slabT;
  const z1 = floor.z + floor.h;
  const wallH = Math.max(0.4, z1 - z0);
  for (const room of floor.rooms) {
    if (room.kind === "unit") solids.push({ name: room.name, layer: "UNIT", x: room.x + 0.08, y: room.y + 0.08, z: z0, w: Math.max(0.2, room.w - 0.16), d: Math.max(0.2, room.h - 0.16), h: 0.04 });
    if (room.kind === "stair" || room.kind === "elev" || room.kind === "shaft") {
      solids.push({ name: room.name, layer: room.layer, x: room.x, y: room.y, z: z0, w: room.w, d: room.h, h: wallH });
    }
    if (room.kind === "room" || room.kind === "mep") {
      solids.push({ name: room.name, layer: room.layer, x: room.x, y: room.y, z: z0, w: room.w, d: room.h, h: Math.min(wallH, room.layer === "PARK" ? 0.05 : wallH * 0.92) });
    }
    if (room.kind === "park") solids.push({ name: "주차", layer: "PARK", x: room.x, y: room.y, z: z0, w: room.w, d: room.h, h: 0.04 });
  }
  for (const wall of floor.walls) {
    const holes = floor.openings.filter((op) => overlaps(wall, op));
    const jambs = holes.length ? cutWall(wall, holes) : [wall];
    for (const j of jambs) solids.push({ name: "벽", layer: "WALL", x: j.x, y: j.y, z: z0, w: j.w, d: j.h, h: wallH });
    for (const op of holes) {
      if (op.kind === "door") {
        const head = Math.min(z0 + 2.1, z1 - 0.05);
        if (z1 - head > 0.05) solids.push({ name: "문 인방", layer: "WALL", x: op.x, y: op.y, z: head, w: op.w, d: op.h, h: z1 - head });
      } else if (op.kind === "window") {
        const rows = Math.max(1, op.rows || 1);
        const lobby = op.lobby;
        const span = Math.max(0.3, z1 - z0);
        const sill0 = lobby ? z0 + span * 0.08 : z0 + span * 0.22;
        const head1 = lobby ? z0 + span * 0.92 : z0 + span * 0.82;
        const band = (head1 - sill0) / rows;
        const gap = Math.min(0.08, band * 0.18);
        for (let i = 0; i < rows; i++) {
          const zs = sill0 + i * band + (i ? gap / 2 : 0);
          const zh = band - (rows > 1 ? gap : 0);
          solids.push({ name: "창", layer: "WINDOW", x: op.x, y: op.y, z: zs, w: op.w, d: op.h, h: Math.max(0.15, zh) });
        }
        if (sill0 - z0 > 0.04) solids.push({ name: "창대", layer: "WALL", x: op.x, y: op.y, z: z0, w: op.w, d: op.h, h: sill0 - z0 });
        if (z1 - head1 > 0.04) solids.push({ name: "창 인방", layer: "WALL", x: op.x, y: op.y, z: head1, w: op.w, d: op.h, h: z1 - head1 });
      } else if (op.kind === "curtain") {
        solids.push({ name: "커튼월", layer: "WINDOW", x: op.x, y: op.y, z: z0, w: op.w, d: op.h, h: wallH });
      }
    }
  }
  if (floor.ramp) {
    const r = floor.ramp;
    solids.push({ name: r.name, layer: "RAMP", x: r.x, y: r.y, z: floor.z, w: r.w, d: r.h, h: 0.25, ramp: true, rise: floor.h });
  }
  const fac = floor.facade;
  if (fac) {
    const p = floor.plate;
    if (fac.band) solids.push({ name: "층 띠", layer: "ROOF", x: p.x - 0.06, y: p.y - 0.08, z: floor.z + floor.h - fac.band, w: p.w + 0.12, d: 0.12, h: fac.band });
    if (floor.level === 1 && fac.canopy) {
      solids.push({ name: "캐노피", layer: "WINDOW", x: p.x + 0.3, y: p.y - fac.canopy, z: floor.z + floor.h * 0.78, w: Math.max(0.8, p.w - 0.6), d: fac.canopy, h: 0.12 });
      if (fac.door) solids.push({ name: "출입구", layer: "DOOR", x: p.x + p.w / 2 - 0.7, y: p.y - 0.05, z: floor.z + 0.05, w: 1.4, d: 0.08, h: Math.min(2.4, floor.h * 0.62) });
    }
    if (fac.louver && floor.level > 1) {
      const n = Math.max(3, fac.cols + 1);
      for (let i = 0; i < n; i++) {
        const x = p.x + 0.3 + ((p.w - 0.6) * i) / Math.max(1, n - 1);
        solids.push({ name: "루버", layer: "LOUVER", x, y: p.y - 0.16, z: floor.z + floor.h * 0.2, w: 0.08, d: 0.1, h: floor.h * 0.62 });
      }
    }
  }
  return solids;
}

export function modelSolids(model, res) {
  const out = [];
  for (const f of model.floors) out.push(...floorSolids(f, res).map((s) => ({ ...s, floor: f.level })));
  if (model.basement) out.push(...floorSolids(model.basement, res).map((s) => ({ ...s, floor: 0 })));
  const roof = model.roof;
  const para = model.facade?.parapet || 0.6;
  out.push({ name: "옥상 슬래브", layer: "ROOF", x: roof.plate.x, y: roof.plate.y, z: roof.z, w: roof.plate.w, d: roof.plate.h, h: 0.2, floor: 99 });
  out.push({ name: "파라펫", layer: "ROOF", x: roof.plate.x, y: roof.plate.y, z: roof.z + 0.2, w: roof.plate.w, d: 0.15, h: para, floor: 99 });
  out.push({ name: "파라펫", layer: "ROOF", x: roof.plate.x, y: roof.plate.y + roof.plate.h - 0.15, z: roof.z + 0.2, w: roof.plate.w, d: 0.15, h: para, floor: 99 });
  if (model.facade?.screen) {
    out.push({ name: "설비 가림", layer: "ROOF", x: roof.plate.x + 0.4, y: roof.plate.y + 0.35, z: roof.z + 0.4, w: Math.min(4.2, roof.plate.w - 0.8), d: 0.12, h: 1.3, floor: 99 });
  }
  for (const it of roof.items) out.push({ name: it.name, layer: it.layer, x: it.x, y: it.y, z: roof.z + 0.2, w: it.w, d: it.h, h: it.layer === "ODU" ? 0.9 : 1.6, floor: 99 });
  if (model.depth > 0) {
    const e = model.excav;
    out.push({ name: "터파기 바닥", layer: "EXCAV", x: e.x, y: e.y, z: -model.depth, w: e.w, d: e.h, h: 0.15, floor: -1 });
  }
  return out;
}
