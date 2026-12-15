import fs from "fs";
import { evaluateAll } from "../js/engine.js";
import { PRESETS } from "../js/presets.js";
import { toDXF, toSVG, sheetPrimitives, encodeDxfText } from "../js/drawing.js";
import { solve, metrics, operatingYear } from "../js/pf.js";
import { configsFor } from "../js/pf_adapt.js";
import { toIFC } from "../js/ifc.js";
import { buildZip } from "../js/zip.js";
import { stagePlan, moneyAt, solidVisible, DEFAULT_MONTHS } from "../js/buildsched.js";
import { buildModel } from "../js/geom.js";
import { FACADES } from "../js/facade.js";

const p = PRESETS.dangsan;
const site = {
  address: p.address.v, area: p.area.v, zone: p.zone.v, frontage: p.frontage.v, roadWidth: p.roadWidth.v,
  heightLimit: p.heightLimit.v, northIsRear: p.northIsRear.v, landPrice: 0, econ: {},
};
const all = evaluateAll(site);
const hotel = all.find((r) => r.alt.id === "hotel");
console.log("hotel floors", hotel.floorsAbove, "gfa", hotel.gfaTotal, "rooms", hotel.unitCount, "h", hotel.height, "fp", hotel.footprint);
if (!(hotel.gfaTotal > 1000)) throw new Error("gfa");
if (!(hotel.unitCount > 20)) throw new Error("rooms");

for (const kind of ["plan", "site", "section", "basement", "roof"]) {
  const idx = Math.max(0, hotel.floors.findIndex((f) => f.layout));
  const prim = sheetPrimitives(hotel, site, kind, { floorIndex: idx, basementDepth: 4 });
  const svg = toSVG(prim);
  const dxf = toDXF(prim);
  if (!svg.includes("<svg") || !dxf.includes("EOF")) throw new Error("sheet " + kind);
  if (kind === "plan") {
    if (!svg.includes("사업검토용")) throw new Error("stamp missing");
    if (!dxf.includes("WALL") || !dxf.includes("WINDOW") || !dxf.includes("DOOR")) throw new Error("layers");
    if (!dxf.includes(encodeDxfText("사업검토용"))) throw new Error("korean dxf");
    const walls = prim.rects.filter((r) => r.layer === "WALL").length;
    const doors = prim.openings ? 0 : prim.rects.filter((r) => r.layer === "DOOR").length;
    console.log("plan walls", walls, "door rects", doors, "arcs", (prim.arcs || []).length, "circles", (prim.circles || []).length);
    if (walls < 8) throw new Error("walls too few");
  }
  if (kind === "basement" && !dxf.includes("ELEC")) throw new Error("mep layer");
  if (kind === "site" && !dxf.includes("EXCAV")) throw new Error("excav");
  if (kind === "section" && !svg.includes("최고높이")) throw new Error("section limit");
}

const golden = JSON.parse(fs.readFileSync(new URL("./fixtures/golden_hotel_direct.json", import.meta.url)));
const res = solve(golden.cfg);
const m = metrics(golden.cfg, res);
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
console.log("pf profit", m.profit, "irr", m.irr, "peak", m.peakFunding);
if (!near(m.profit, golden.expect.profit, 0.002)) throw new Error("profit mismatch " + m.profit);
if (!near(m.irr, golden.expect.irr, 0.002)) throw new Error("irr mismatch " + m.irr);
if (!near(m.peakFunding, golden.expect.peak, 0.002)) throw new Error("peak mismatch");
const hotelCfg = configsFor(site, hotel, { landMillion: 8000, delayMonths: 0, adrWon: 127000, hotelOcc: null, fixedStay: 24, fixedManaged: 18, civilExtra: 0, rentWon: 0 }).find((s) => s.sid === "operate_direct");
const hop = solve(hotelCfg.cfg);
const hm = metrics(hotelCfg.cfg, hop);
const hy = operatingYear(hotelCfg.cfg, hop);
const sumCash = hy.revenue - hy.opex - hy.fee - hy.tax - hy.interest - hy.principal;
if (!near(sumCash, hy.cash, 0.0001)) throw new Error("waterfall " + sumCash + " vs " + hy.cash);
const yearCost = hy.opex + hy.fee + hy.tax + hy.interest + hy.principal;
if (!near(hy.revenue - yearCost, hy.cash, 0.0001)) throw new Error("trio " + (hy.revenue - yearCost) + " vs " + hy.cash);
const faced = buildModel(hotel, { ...site, roadWidth: site.roadWidth }, { basementDepth: 0, facade: FACADES.brick });
if (faced.floors.length !== hotel.floors.length) throw new Error("facade floors");
if (!faced.floors.some((f) => (f.openings || []).some((op) => op.rows === 2))) throw new Error("window rows");
if (!faced.floors.some((f) => f.facade && f.facade.canopy)) throw new Error("canopy flag");
if (!(hy.noi > 0)) throw new Error("noi");
console.log("ops cash", hy.cash.toFixed(1), "coc", hy.coc, "dscr", hy.dscr && hy.dscr.toFixed(2), "pay", hy.payback && hy.payback.toFixed(1), "be", hy.breakeven && (hy.breakeven * 100).toFixed(1), "dev", hm.totalCost.toFixed(0), "equity", hy.equityIn.toFixed(0), "refiBack", hy.equityBack.toFixed(0));
if (m.equityGap > 0.5 || m.debtEnd > 0.5) throw new Error("feasibility");

const ifc = toIFC(hotel, site, { basementDepth: 4 });
if (!ifc.includes("FILE_SCHEMA(('IFC4'))")) throw new Error("ifc schema");
if (!ifc.includes("IFCSLAB")) throw new Error("ifc slab");
if (!ifc.includes("\\X2\\")) throw new Error("ifc korean");
const zip = buildZip([{ name: "요약.txt", data: "사업검토용 계획안 (설계도서 아님)" }, { name: "a.ifc", data: ifc }]);
if (zip[0] !== 0x50 || zip[1] !== 0x4b) throw new Error("zip");
const plan = stagePlan(DEFAULT_MONTHS, 24);
if (plan.bars.reduce((s, b) => s + b.months, 0) !== 24) throw new Error("stage sum");
if (!plan.matched) throw new Error("default months should match 24");
const early = plan.at(0);
if (early.id !== "earth") throw new Error("start stage " + early.id);
const frame = plan.at(4);
if (frame.id !== "frame" || !(frame.floorsFrac > 0 && frame.floorsFrac < 1)) throw new Error("frame rise");
const done = plan.at(24);
if (done.id !== "inspect") throw new Error("end stage");
const scaled = stagePlan([1, 1, 1, 1, 1, 1, 1], 24);
if (scaled.bars.reduce((s, b) => s + b.months, 0) !== 24) throw new Error("scale");
if (solidVisible({ layer: "WINDOW", floor: 3 }, { id: "frame", floors: 2, floorsAbove: 8 })) throw new Error("window in frame");
if (!solidVisible({ layer: "SLAB", floor: 2 }, { id: "frame", floors: 2, floorsAbove: 8 })) throw new Error("slab missing");
if (solidVisible({ layer: "SLAB", floor: 3 }, { id: "frame", floors: 2, floorsAbove: 8 })) throw new Error("future floor");
if (!solidVisible({ layer: "WINDOW", floor: 2 }, { id: "skin", floors: 8, floorsAbove: 8 })) throw new Error("skin window");
const money = moneyAt([{ month: 1, "use:공사비(골조)": 10, "draw:senior": 4, "draw:equity": 9 }, { month: 2, "use:공사비(외장)": 5, "draw:mezz": 2 }], 1);
if (money.constr !== 10 || money.draw !== 4) throw new Error("money " + JSON.stringify(money));
console.log("ok", "alts", all.map((r) => r.alt.id + ":" + r.unitCount + "/" + Math.round(r.gfaTotal)).join(" "));
