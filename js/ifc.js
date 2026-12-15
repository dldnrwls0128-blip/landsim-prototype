// 최소 IFC4. 슬래브·벽·공간만 넣고, 좌표는 도면과 같은 미터 단위입니다.
import { LABEL } from "./config.js";
import { buildModel, modelSolids } from "./geom.js";

const B64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
function ifcGuid(n) {
  let x = (BigInt(n) * 0x9E3779B97F4A7C15n) ^ 0x1234567890abcdefn;
  let s = "";
  for (let i = 0; i < 22; i++) { s += B64[Number(x & 63n)]; x >>= 6n; }
  return s;
}
function ifcStr(s) {
  let out = "";
  let buf = "";
  const flush = () => { if (buf) { out += "\\X2\\" + buf + "\\X0\\"; buf = ""; } };
  for (const ch of String(s)) {
    const c = ch.codePointAt(0);
    if (c < 128 && ch !== "'" && ch !== "\\") { flush(); out += ch; }
    else if (c < 128) { flush(); out += "\\" + ch; }
    else buf += c.toString(16).toUpperCase().padStart(4, "0");
  }
  flush();
  return "'" + out + "'";
}

export function toIFC(res, site, opt = {}) {
  const model = buildModel(res, site, { basementDepth: opt.basementDepth ?? 4, excavMargin: opt.excavMargin ?? 1 });
  const solids = modelSolids(model, res).filter((s) => s.h > 0.02 && s.w > 0.02 && s.d > 0.02);
  const rows = [];
  let id = 1;
  const nid = () => id++;
  const add = (s) => { const i = nid(); rows.push("#" + i + "=" + s); return i; };
  const person = add("IFCPERSON($,$,'landsim',$,$,$,$,$)");
  const org = add("IFCORGANIZATION($,'landsim',$,$,$)");
  const pao = add("IFCPERSONANDORGANIZATION(#" + person + ",#" + org + ",$)");
  const app = add("IFCAPPLICATION(#" + org + ",'0.2','landsim','landsim')");
  const hist = add("IFCOWNERHISTORY(#" + pao + ",#" + app + ",$,.ADDED.,$,$,$,0)");
  const dirX = add("IFCDIRECTION((1.,0.,0.))");
  const dirY = add("IFCDIRECTION((0.,1.,0.))");
  const dirZ = add("IFCDIRECTION((0.,0.,1.))");
  const dir2 = add("IFCDIRECTION((1.,0.))");
  const origin = add("IFCCARTESIANPOINT((0.,0.,0.))");
  const axis = add("IFCAXIS2PLACEMENT3D(#" + origin + ",#" + dirZ + ",#" + dirX + ")");
  const ctx = add("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#" + axis + ",#" + dirY + ")");
  const metre = add("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)");
  const units = add("IFCUNITASSIGNMENT((#" + metre + "))");
  const project = add("IFCPROJECT('" + ifcGuid(1) + "',#" + hist + "," + ifcStr(site.address || "대지") + "," + ifcStr(LABEL) + ",$,$,$,(#" + ctx + "),#" + units + ")");
  const sitePlc = add("IFCLOCALPLACEMENT($,#" + axis + ")");
  const siteId = add("IFCSITE('" + ifcGuid(2) + "',#" + hist + "," + ifcStr("대지") + ",$,$,#" + sitePlc + ",$,$,.ELEMENT.,$,$,$,$,$)");
  const bPlc = add("IFCLOCALPLACEMENT(#" + sitePlc + ",#" + axis + ")");
  const building = add("IFCBUILDING('" + ifcGuid(3) + "',#" + hist + "," + ifcStr(res.alt.name) + "," + ifcStr(LABEL) + ",$,#" + bPlc + ",$,$,.ELEMENT.,$,$,$)");
  add("IFCRELAGGREGATES('" + ifcGuid(4) + "',#" + hist + ",$,$,#" + project + ",(#" + siteId + "))");
  add("IFCRELAGGREGATES('" + ifcGuid(5) + "',#" + hist + ",$,$,#" + siteId + ",(#" + building + "))");

  const storeys = new Map();
  const storeyOf = (floor) => {
    if (storeys.has(floor)) return storeys.get(floor);
    const elev = floor === 0 ? -(opt.basementDepth ?? 4) : floor === 99 ? res.height : floor === -1 ? -(opt.basementDepth ?? 4) : (res.floors.find((f) => f.level === floor)?.z || 0);
    const name = floor === 0 ? "지하1층" : floor === 99 ? "옥상" : (res.floors.find((f) => f.level === floor)?.name || floor + "층");
    const plc = add("IFCLOCALPLACEMENT(#" + bPlc + ",#" + axis + ")");
    const sid = add("IFCBUILDINGSTOREY('" + ifcGuid(100 + storeys.size) + "',#" + hist + "," + ifcStr(name) + ",$,$,#" + plc + ",$,$,.ELEMENT.," + elev.toFixed(3) + ")");
    storeys.set(floor, { id: sid, plc, items: [] });
    return storeys.get(floor);
  };

  const placeBox = (sld, gid) => {
    const cx = sld.x + sld.w / 2, cy = sld.y + sld.d / 2, cz = sld.z;
    const p = add("IFCCARTESIANPOINT((" + cx.toFixed(3) + "," + cy.toFixed(3) + "," + cz.toFixed(3) + "))");
    const ax = add("IFCAXIS2PLACEMENT3D(#" + p + ",#" + dirZ + ",#" + dirX + ")");
    const p2 = add("IFCCARTESIANPOINT((0.,0.))");
    const ax2 = add("IFCAXIS2PLACEMENT2D(#" + p2 + ",#" + dir2 + ")");
    const prof = add("IFCRECTANGLEPROFILEDEF(.AREA.,$," + "#".concat(ax2) + "," + sld.w.toFixed(3) + "," + sld.d.toFixed(3) + ")");
    const solid = add("IFCEXTRUDEDAREASOLID(#" + prof + ",#" + ax + ",#" + dirZ + "," + sld.h.toFixed(3) + ")");
    const rep = add("IFCSHAPEREPRESENTATION(#" + ctx + ",'Body','SweptSolid',(#" + solid + "))");
    const shape = add("IFCPRODUCTDEFINITIONSHAPE($,$,(#" + rep + "))");
    const st = storeyOf(sld.floor);
    const plc = add("IFCLOCALPLACEMENT(#" + st.plc + ",#" + axis + ")");
    const cls = sld.layer === "SLAB" || sld.layer === "ROOF" ? "IFCSLAB" : sld.layer === "WALL" ? "IFCWALL" : "IFCBUILDINGELEMENTPROXY";
    const eid = add(cls + "('" + ifcGuid(gid) + "',#" + hist + "," + ifcStr(sld.name || sld.layer) + "," + ifcStr(sld.layer) + ",$,#" + plc + ",#" + shape + ",$,$)");
    st.items.push(eid);
    return eid;
  };
  solids.forEach((sld, i) => placeBox(sld, 1000 + i));
  let agg = 1;
  for (const st of storeys.values()) {
    add("IFCRELAGGREGATES('" + ifcGuid(8000 + agg) + "',#" + hist + ",$,$,#" + building + ",(#" + st.id + "))");
    if (st.items.length) add("IFCRELCONTAINEDINSPATIALSTRUCTURE('" + ifcGuid(9000 + agg) + "',#" + hist + ",$,$,(" + st.items.map((n) => "#" + n).join(",") + "),#" + st.id + ")");
    agg++;
  }
  const stamp = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]','" + LABEL + "'),'2;1');\nFILE_NAME('landsim.ifc','2026-12-15',('landsim'),(''),'landsim','landsim','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n";
  return stamp + rows.join(";\n") + ";\nENDSEC;\nEND-ISO-10303-21;\n";
}
