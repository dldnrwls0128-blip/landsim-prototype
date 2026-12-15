import { ZONES, USE_FAR_CAP, USE_ALLOWED, ZONE_OVERRIDE, SETBACK, SUNLIGHT, PARKING, PARKING_SUPPLY, STOREY, CORE, ALTERNATIVES, FINANCE } from "./config.js";

const r2 = (v) => Math.round(v * 100) / 100;
export const legalRound = (x) => (x - Math.floor(x) >= 0.5 ? Math.ceil(x) : Math.floor(x));

export function allowedStatus(zoneName, use) {
  const z = ZONES[zoneName]; if (!z) return "확인 필요";
  const ov = ZONE_OVERRIDE[zoneName]; if (ov && ov[use]) return ov[use];
  return (USE_ALLOWED[z.group] || {})[use] || "확인 필요";
}

// 기준층 평면 레이아웃: 사각형 판(W x D, 국부 좌표)에 코어·복도·유닛 배치
export function layoutPlate(W, D, alt) {
  const corr = alt.use === "숙박" ? CORE.corridorHotel : CORE.corridorDouble;
  const long = Math.max(W, D), short = Math.min(W, D);
  const swap = D > W; // 복도는 긴 변 방향으로
  const units = []; let core, corridor; let mode;
  const ud = alt.unitDepth;
  const minArea = alt.minRoom || alt.unitNet * 0.85;
  if (short >= 2 * ud * 0.85 + corr) {
    mode = "중복도";
    const rd = (short - corr) / 2;
    const cw = Math.max(3.6, CORE.area / rd);
    corridor = { x: 0, y: rd, w: long - 0, h: corr };
    core = { x: long - cw, y: rd + corr, w: cw, h: rd };
    const rows = [ { y: 0, h: rd, len: long, side: "front" }, { y: rd + corr, h: rd, len: long - cw, side: "back" } ];
    for (const row of rows) placeRow(row, rd);
  } else {
    mode = "편복도";
    const rd = short - corr;
    const cw = Math.max(3.6, CORE.area / short);
    corridor = { x: 0, y: rd, w: long - cw, h: corr };
    core = { x: long - cw, y: 0, w: cw, h: short };
    placeRow({ y: 0, h: rd, len: long - cw, side: "front" }, rd);
  }
  function placeRow(row, rd) {
    const m = alt.unitNet / rd;
    let n = Math.max(0, Math.floor(row.len / m + 1e-6));
    while (n > 0 && (row.len / n) * rd < minArea) n--;
    for (let i = 0; i < n; i++) {
      const w = row.len / n;
      units.push({ x: i * w, y: row.y, w, h: rd, side: row.side, area: w * rd });
    }
  }
  const map = (b) => (swap ? { ...b, x: b.y, y: b.x, w: b.h, h: b.w } : b);
  return { mode, swap, corridor: map(corridor), core: map(core), units: units.map((u) => ({ ...map(u), side: u.side, area: r2(u.area) })) };
}

export function evaluate(site, alt) {
  const notes = []; const flags = [];
  const zone = ZONES[site.zone];
  if (!zone) return { alt, error: "용도지역을 선택하세요" };
  const allowed = allowedStatus(site.zone, alt.use);
  const bcr = site.bcrOverride > 0 ? site.bcrOverride : zone.bcr;
  let far = site.farOverride > 0 ? site.farOverride : zone.far;
  const capKey = alt.use === "공동주택" ? "공동주택" : alt.use;
  const cap = (USE_FAR_CAP[site.zone] || {})[capKey];
  if (cap && far > cap.far && !(site.farOverride > 0)) { far = cap.far; notes.push("용적률 " + cap.far + "% 적용: " + cap.note + " (" + cap.status + ")"); }
  const A = site.area, Wsite = site.frontage, Dsite = A / Wsite;
  const sb = SETBACK[alt.use];
  const W = Wsite - 2 * sb.side;
  let Dmax = Dsite - sb.front - sb.rear;
  const bcrArea = (A * bcr) / 100;
  let fpD = Math.min(Dmax, bcrArea / W);
  const footprint = W * fpD;
  const farArea = (A * far) / 100;
  const hLimit = site.heightLimit > 0 ? site.heightLimit : Infinity;
  const sunlight = zone.residential && site.northIsRear;

  // 1층 구성
  let groundUseShare = alt.ground === "piloti" ? 0.12 : alt.ground === "lobby" ? 0.2 : 0.55; // 가정: 1층 중 실(로비·상가·코어) 비율
  const gH = alt.ground === "lobby" ? STOREY.hotelGround : alt.ground === "retail" ? STOREY.ground : 3.3;
  const tH = alt.use === "숙박" ? STOREY.hotelTypical : STOREY.typical;
  const groundFloorArea = footprint * groundUseShare; // 용적률 산입(필로티 주차 제외)
  let farUsed = groundFloorArea;
  const floors = [];
  floors.push({ level: 1, name: "1층", kind: alt.ground, z: 0, h: gH, plate: { x: sb.side, y: sb.front, w: W, h: fpD }, area: r2(footprint), farArea: r2(groundFloorArea) });
  let z = gH; let level = 2;
  const retailFloors = alt.retailFloors ? alt.retailFloors - 1 : 0;
  let resFloors = 0; let resGfa = 0;
  while (true) {
    const top = z + tH;
    if (top > hLimit + 1e-6) { notes.push("높이 제한 " + hLimit + "m로 층수 제한"); break; }
    let d = fpD;
    if (sunlight) {
      const req = top <= SUNLIGHT.threshold ? SUNLIGHT.upto10 : top * SUNLIGHT.ratioAbove10;
      const lose = Math.max(0, req - sb.rear);
      d = Math.min(fpD, Dmax - lose);
    }
    if (d < alt.unitDepth * 0.9) { notes.push("정북 일조 사선으로 " + level + "층 이상 불가"); break; }
    const isRetail = level - 2 < retailFloors;
    if (!isRetail && alt.maxFloorsByLaw && resFloors >= alt.maxFloorsByLaw) { notes.push(alt.lawNote); break; }
    let plateArea = W * d;
    const remain = farArea - farUsed;
    if (remain < alt.unitNet * 1.5) break;
    if (alt.maxResGfa && !isRetail && resGfa + plateArea > alt.maxResGfa) plateArea = Math.max(0, alt.maxResGfa - resGfa);
    plateArea = Math.min(plateArea, remain);
    if (plateArea < alt.unitNet * 1.5) { if (alt.maxResGfa) notes.push("다세대 주택 바닥면적 합계 " + alt.maxResGfa + "㎡ 이하"); break; }
    const pw = Math.min(W, plateArea / d);
    const lay = isRetail ? null : layoutPlate(pw, d, alt);
    floors.push({ level, name: level + "층", kind: isRetail ? "retail" : "typical", z, h: tH, plate: { x: sb.side, y: sb.front, w: pw, h: d }, area: r2(pw * d), farArea: r2(pw * d), layout: lay });
    farUsed += pw * d; z = top; level++;
    if (!isRetail) { resFloors++; resGfa += pw * d; }
    if (level > 60) break;
  }
  const units = floors.flatMap((f) => (f.layout ? f.layout.units.map((u) => ({ ...u, level: f.level })) : []));
  const unitCount = units.length;
  const netTotal = units.reduce((s, u) => s + u.area, 0);
  const retailGfa = floors.filter((f) => f.kind === "retail").reduce((s, f) => s + f.farArea, 0) + (alt.ground === "retail" ? groundFloorArea : 0);
  const gfaAbove = floors.reduce((s, f) => s + f.farArea, 0);
  const height = z;

  // 주차
  let need = 0; const pk = PARKING[alt.parkUse];
  if (pk.per) need = legalRound((gfaAbove - (alt.ground === "retail" ? 0 : 0)) / pk.per);
  else { for (const u of units) { const net = alt.unitNet; need += pk.perUnit.find((b) => net <= b.maxNet).v; } need = legalRound(need); if (retailGfa > 0) need += legalRound(retailGfa / PARKING["근생"].per); }
  if (pk.per && retailGfa > 0 && alt.parkUse !== "근생") { need = legalRound((gfaAbove - retailGfa) / pk.per) + legalRound(retailGfa / PARKING["근생"].per); }
  let pilotiArea = footprint * (1 - groundUseShare);
  let towers = 0; let surface = 0;
  for (let t = 0; t < 6; t++) {
    const pa = pilotiArea - t * PARKING_SUPPLY.towerArea10;
    if (pa < 0) break;
    surface = Math.floor((pa * PARKING_SUPPLY.surfaceShareOfFootprint) / PARKING_SUPPLY.surfaceAreaPerSpace);
    towers = t;
    if (surface + t * PARKING_SUPPLY.towerUnit >= need) break;
  }
  // 대지 내 옥외 주차(건물 밖 공지) — 가정: 공지의 50%를 25㎡/대로 사용
  const outdoor = Math.floor(((A - footprint) * 0.5) / PARKING_SUPPLY.surfaceAreaPerSpace);
  towers = 0;
  for (let t = 0; t < 6; t++) {
    const pa = pilotiArea - t * PARKING_SUPPLY.towerArea10; if (pa < 0) break;
    surface = Math.floor((pa * PARKING_SUPPLY.surfaceShareOfFootprint) / PARKING_SUPPLY.surfaceAreaPerSpace); towers = t;
    if (surface + outdoor + t * PARKING_SUPPLY.towerUnit >= need) break;
  }
  const supply = surface + outdoor + towers * PARKING_SUPPLY.towerUnit;
  if (supply < need) flags.push("주차 부족(" + supply + "/" + need + "대) — 지하주차 검토");
  if (towers > 2) flags.push("기계식 " + towers + "기 필요 — 비현실적일 수 있음");
  if (allowed === "불가") flags.push("이 용도지역에서 " + alt.use + " 불가");
  if (allowed === "조건부") notes.push(alt.use + ": 조건부 허용(조례 거리제한·심의 등 확인 필요)");

  // 사업비
  const F = FINANCE; const rev = alt.revenue; const ex = site.econ || {};
  const costPerGfa = ex[alt.id + "_cost"] || alt.costPerGfa;
  const constr = gfaAbove * costPerGfa + pilotiArea * costPerGfa * 0.5 + towers * PARKING_SUPPLY.towerUnit * PARKING_SUPPLY.towerCostPerSpace + (alt.use === "숙박" && rev.mode === "stay" ? unitCount * F.ffePerRoom : 0);
  const soft = constr * (F.designFee + F.permitEtc + F.contingency);
  const land = site.landPrice > 0 ? site.landPrice : 0;
  const acq = land * F.acqTax;
  const finRate = F.loanLtc * F.interest * F.buildYears * 0.6;
  const fin = (land + acq + constr + soft) * finRate;
  const totalCost = land + acq + constr + soft + fin;

  let revenue = 0, value = 0, noi = 0, saleCost = 0, mode = rev.mode, revDetail = "";
  if (rev.mode === "sale") {
    const p = ex[alt.id + "_price"] || rev.pricePerNet;
    revenue = netTotal * p + (retailGfa > 0 ? retailGfa * (rev.retailSalePerGfa || 8000000) : 0);
    saleCost = revenue * F.saleCost; value = revenue;
    revDetail = "전용 " + Math.round(netTotal) + "㎡ × " + (p / 10000).toLocaleString() + "만원/㎡" + (retailGfa > 0 ? " + 상가" : "");
  } else if (rev.mode === "rent") {
    const rent = ex[alt.id + "_rent"] || rev.rentPerUnitMonth;
    const gross = unitCount * rent * 12 + retailGfa * rev.retailRentPerGfaMonth * 12;
    revenue = gross; noi = gross * (1 - rev.vacancy) * (1 - rev.opex); value = noi / rev.capRate;
    revDetail = unitCount + "세대 × 월 " + (rent / 10000) + "만 + 상가, 공실 " + rev.vacancy * 100 + "%, 캡레이트 " + rev.capRate * 100 + "%";
  } else if (rev.mode === "stay") {
    const adr = ex.hotel_adr || rev.adr, occ = ex.hotel_occ || rev.occ;
    revenue = unitCount * adr * occ * 365; noi = revenue * (1 - rev.opex); value = noi / rev.capRate;
    revDetail = unitCount + "실 × ADR " + adr.toLocaleString() + "원 × 점유 " + Math.round(occ * 100) + "% × 365, 운영비 " + rev.opex * 100 + "%, 캡레이트 " + rev.capRate * 100 + "%";
  }
  const profit = value - saleCost - totalCost;
  const margin = value > 0 ? profit / value : 0;
  // 연 단위 현금흐름 → 단순 IRR (무차입 기준)
  const cf = [-(land + acq)];
  const buildOut = (constr + soft + fin) / F.buildYears;
  for (let y = 1; y <= F.buildYears; y++) cf.push(-buildOut);
  if (rev.mode === "sale") cf[F.buildYears] += value - saleCost;
  else { for (let y = 1; y <= F.holdYears; y++) cf.push(noi + (y === F.holdYears ? value : 0)); }
  const irrV = irr(cf);
  // 잔여 토지가치: 목표이익률 10% 남기고 토지에 쓸 수 있는 최대 금액 (가정)
  const target = 0.10;
  const nonLand = constr + soft + (constr + soft) * finRate;
  const residual = (value - saleCost - value * target - nonLand) / (1 + F.acqTax + (1 + F.acqTax) * finRate);
  return {
    alt, allowed, bcr, far, notes, flags,
    site: { W: Wsite, D: Dsite, front: sb.front, side: sb.side, rear: sb.rear },
    footprint: r2(footprint), bcrUsed: r2((footprint / A) * 100), farArea: r2(gfaAbove), farUsed: r2((gfaAbove / A) * 100),
    gfaTotal: r2(gfaAbove), pilotiArea: r2(pilotiArea), height: r2(height), floorsAbove: floors.length,
    floors, units, unitCount, netTotal: r2(netTotal), retailGfa: r2(retailGfa),
    parking: { need, surface, outdoor, towers, supply },
    cost: { land, acq, constr, soft, fin, total: totalCost, costPerGfa },
    revenue, value, noi, saleCost, profit, margin, irr: irrV, cashflow: cf, residual, mode, revDetail, landKnown: land > 0,
  };
}

export function irr(cf) {
  const npv = (r) => cf.reduce((s, v, i) => s + v / Math.pow(1 + r, i), 0);
  let lo = -0.95, hi = 5; let flo = npv(lo), fhi = npv(hi);
  if (!isFinite(flo) || !isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; const fm = npv(m); if (flo * fm <= 0) { hi = m; fhi = fm; } else { lo = m; flo = fm; } }
  return (lo + hi) / 2;
}

export function evaluateAll(site, ids) {
  return ALTERNATIVES.filter((a) => !ids || ids.includes(a.id)).map((a) => evaluate(site, a));
}
