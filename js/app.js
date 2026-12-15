import { ZONES, ZONE_SOURCE, ALTERNATIVES, PARKING, SETBACK, SETBACK_STATUS, SUNLIGHT, FINANCE, HOTEL_SEED, LABEL, VERSION, USE_FAR_CAP } from "./config.js";
import { evaluate, allowedStatus } from "./engine.js";
import { planPrimitives, toSVG, toDXF, allFloorsPrimitives } from "./drawing.js";
import { PRESETS, ACTUAL_HOTEL } from "./presets.js";
import { init3D, render3D, snapshot } from "./view3d.js";
import { lookupVworld } from "./lookup.js";

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const eok = (v) => (v / 1e8).toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "억";
const n1 = (v) => (Math.round(v * 10) / 10).toLocaleString("ko-KR");
const pct = (v) => (v == null ? "—" : (v * 100).toFixed(1) + "%");
const STATUS = ["도면 확인", "공개자료 확인", "가정", "확인 필요"];
const badge = (s) => '<span class="b b' + STATUS.indexOf(s) + '">' + s + "</span>";

let state = { preset: qs.get("preset") || "dangsan", fields: {}, econ: {}, selected: qs.get("alt") || "hotel", floor: +(qs.get("floor") || 2), cut: 0, results: [] };
const FIELDS = [
  ["address", "주소(지번)", "text"], ["area", "대지면적(㎡)", "number"], ["zone", "용도지역", "zone"], ["frontage", "전면 폭(m)", "number"],
  ["roadWidth", "전면도로 폭(m)", "number"], ["heightLimit", "최고높이 제한(m, 0=없음)", "number"], ["northIsRear", "정북 인접대지가 뒤쪽", "bool"],
  ["landPrice", "토지 매입가(원, 0=미입력)", "number"], ["officialPrice", "개별공시지가(원/㎡)", "number"],
];
function loadPreset(id) {
  const p = PRESETS[id]; state.preset = id; state.fields = {};
  for (const [k] of FIELDS) state.fields[k] = { ...p[k] };
  state.extra = p.extra; state.econ = {};
}
function siteObj() {
  const f = state.fields; const v = (k) => f[k].v;
  return { address: v("address"), area: +v("area"), zone: v("zone"), frontage: +v("frontage"), roadWidth: +v("roadWidth"), heightLimit: +v("heightLimit"), northIsRear: !!v("northIsRear"), landPrice: +v("landPrice"), econ: state.econ };
}

function renderInputs() {
  const rows = FIELDS.map(([k, label, type]) => {
    const f = state.fields[k]; let input;
    if (type === "zone") input = '<select data-k="' + k + '">' + Object.keys(ZONES).map((z) => "<option" + (z === f.v ? " selected" : "") + ">" + z + "</option>").join("") + "</select>";
    else if (type === "bool") input = '<input type="checkbox" data-k="' + k + '"' + (f.v ? " checked" : "") + ">";
    else input = '<input type="' + type + '" step="any" data-k="' + k + '" value="' + (f.v ?? "") + '">';
    const st = '<select class="st" data-s="' + k + '">' + STATUS.map((s) => "<option" + (s === f.s ? " selected" : "") + ">" + s + "</option>").join("") + "</select>";
    return "<tr><th>" + label + "</th><td>" + input + "</td><td>" + st + " " + badge(f.s) + '</td><td class="src">' + (f.src || "") + "</td></tr>";
  }).join("");
  $("#inputs").innerHTML = "<table class='t'><tr><th>항목</th><th>값</th><th>상태</th><th>근거</th></tr>" + rows + "</table>" + (state.extra ? '<p class="warn">⚠ ' + state.extra + "</p>" : "");
  const pland = state.fields.landPrice.v > 0 ? "" : '<p class="warn">토지 매입가가 미입력이라 IRR은 계산하지 않고, <b>잔여 토지가치</b>(이 땅에 쓸 수 있는 최대 금액, 목표이익률 10% 가정)로 비교합니다.</p>';
  $("#landnote").innerHTML = pland;
  document.querySelectorAll("#inputs [data-k]").forEach((el) => el.addEventListener("change", (e) => {
    const k = e.target.dataset.k; state.fields[k].v = e.target.type === "checkbox" ? e.target.checked : e.target.type === "number" ? +e.target.value : e.target.value;
    if (state.fields[k].s.endsWith("확인") && !["도면 확인", "공개자료 확인"].includes("")) state.fields[k].s = "확인 필요";
    state.fields[k].src = "사용자 수정값"; update();
  }));
  document.querySelectorAll("#inputs [data-s]").forEach((el) => el.addEventListener("change", (e) => { state.fields[e.target.dataset.s].s = e.target.value; update(); }));
}

function renderEcon() {
  const rows = ALTERNATIVES.map((a) => {
    const r = a.revenue; const e = state.econ;
    const cost = '<input type="number" data-e="' + a.id + '_cost" value="' + (e[a.id + "_cost"] || a.costPerGfa) + '">';
    let rv = "";
    if (r.mode === "sale") rv = '분양가(원/전용㎡) <input type="number" data-e="' + a.id + '_price" value="' + (e[a.id + "_price"] || r.pricePerNet) + '">';
    if (r.mode === "rent") rv = '월세(원/세대) <input type="number" data-e="' + a.id + '_rent" value="' + (e[a.id + "_rent"] || r.rentPerUnitMonth) + '">';
    if (r.mode === "stay") rv = 'ADR(원) <input type="number" data-e="hotel_adr" value="' + (e.hotel_adr || r.adr) + '"> 점유율 <input type="number" step="0.01" data-e="hotel_occ" value="' + (e.hotel_occ || r.occ) + '">';
    return "<tr><th>" + a.name + "</th><td>" + cost + "</td><td>" + rv + "</td><td>" + badge("가정") + "</td></tr>";
  }).join("");
  $("#econ").innerHTML = "<table class='t'><tr><th>대안</th><th>공사비(원/㎡, 연면적)</th><th>매출 단가</th><th></th></tr>" + rows + "</table><p class='small'>숙박 ADR 기본값 127,000원: " + HOTEL_SEED.source + ". 분양가·월세는 실거래 API 연결 전 <b>가정</b>이며 반드시 확인하세요. 설계·감리 " + FINANCE.designFee * 100 + "%, 인허가 " + FINANCE.permitEtc * 100 + "%, 예비비 " + FINANCE.contingency * 100 + "%, 취득세 " + FINANCE.acqTax * 100 + "%, 대출 " + FINANCE.loanLtc * 100 + "%·금리 " + FINANCE.interest * 100 + "%, 공사기간 " + FINANCE.buildYears + "년, 운영형 보유 " + FINANCE.holdYears + "년 (모두 가정).</p>";
  document.querySelectorAll("#econ [data-e]").forEach((el) => el.addEventListener("change", (e) => { state.econ[e.target.dataset.e] = +e.target.value; update(false); }));
}

function renderRules(site) {
  const z = ZONES[site.zone]; if (!z) return;
  const cap = USE_FAR_CAP[site.zone];
  let h = "<table class='t'><tr><th>용도지역</th><td>" + site.zone + " " + badge(state.fields.zone.s) + "</td></tr>";
  h += "<tr><th>건폐율 / 용적률</th><td>" + z.bcr + "% / " + z.far + "% <span class='small'>(" + ZONE_SOURCE + ")</span></td></tr>";
  if (cap) h += "<tr><th>용도별 상한</th><td>" + Object.entries(cap).map(([k, v]) => k + " " + v.far + "% " + badge(v.status) + " <span class='small'>" + v.note + "</span>").join("<br>") + "</td></tr>";
  h += "<tr><th>최대 건축면적 / 연면적(용적률)</th><td>" + n1(site.area * z.bcr / 100) + "㎡ / " + n1(site.area * z.far / 100) + "㎡</td></tr>";
  h += "<tr><th>정북 일조 사선</th><td>" + (z.residential ? "적용 (" + SUNLIGHT.source + ": 10m 이하 1.5m, 초과 부분 높이의 1/2)" : "비적용 (전용·일반주거지역 아님)") + "</td></tr>";
  h += "<tr><th>높이</th><td>" + (site.heightLimit > 0 ? site.heightLimit + "m " + badge(state.fields.heightLimit.s) : "제한 입력 없음") + "</td></tr>";
  h += "<tr><th>대지안의 공지(이격)</th><td>" + Object.entries(SETBACK).map(([k, v]) => k + " 건축선 " + v.front + "m·인접 " + v.side + "m").join(" / ") + " " + badge(SETBACK_STATUS) + "</td></tr>";
  h += "<tr><th>주차 기준</th><td>" + Object.entries(PARKING).map(([k, v]) => k + ": " + (v.per ? v.per + "㎡당 1대" : "세대당 " + v.perUnit.map((b) => b.v).join("/")) + " " + badge(v.status)).join("<br>") + "</td></tr>";
  h += "<tr><th>용도 허용</th><td>" + ["공동주택", "업무", "근생", "숙박"].map((u) => u + " " + allowedStatus(site.zone, u)).join(" · ") + " <span class='small'>(단순화, 조례·심의 확인 필요)</span></td></tr></table>";
  $("#rules").innerHTML = h;
}

function renderCompare() {
  const R = state.results; const land = state.fields.landPrice.v > 0;
  const head = "<tr><th>대안</th><th>허용</th><th>층수/높이</th><th>건축면적</th><th>연면적(용적률)</th><th>세대·실</th><th>주차 법정/계획</th><th>총사업비" + (land ? "" : "(토지 제외)") + "</th><th>매출·가치</th><th>개발이익</th><th>이익률</th><th>" + (land ? "IRR(무차입)" : "잔여 토지가치") + "</th><th>주의</th></tr>";
  const rows = R.map((r) => "<tr class='" + (r.alt.id === state.selected ? "sel" : "") + "' data-alt='" + r.alt.id + "'><th><span class='dot' style='background:" + r.alt.color + "'></span>" + r.alt.name + "</th><td>" + r.allowed + "</td><td>" + r.floorsAbove + "층 / " + n1(r.height) + "m</td><td>" + n1(r.footprint) + "㎡ (" + n1(r.bcrUsed) + "%)</td><td>" + n1(r.gfaTotal) + "㎡ (" + n1(r.farUsed) + "%)</td><td>" + r.unitCount + (r.alt.use === "숙박" ? "실" : "세대") + "</td><td>" + r.parking.need + " / " + r.parking.supply + (r.parking.towers ? " (기계식 " + r.parking.towers + "기)" : "") + (r.parking.outdoor ? "<div class=small>옥외 " + r.parking.outdoor + "대 포함</div>" : "") + "</td><td>" + eok(r.cost.total) + "</td><td>" + eok(r.value) + "<div class='small'>" + r.revDetail + "</div></td><td><b>" + eok(r.profit) + "</b></td><td>" + pct(r.margin) + "</td><td>" + (land ? pct(r.irr) : eok(r.residual)) + "</td><td class='small'>" + [...r.flags.map((f) => "⚠ " + f), ...r.notes].join("<br>") + "</td></tr>").join("");
  $("#compare").innerHTML = "<table class='t cmp'>" + head + rows + "</table>" + chart(R, land);
  document.querySelectorAll("#compare tr[data-alt]").forEach((tr) => tr.addEventListener("click", () => { state.selected = tr.dataset.alt; state.floor = 2; update(false); }));
}
function chart(R, land) {
  const vals = R.map((r) => (land ? r.profit : r.residual)); const max = Math.max(1, ...vals.map(Math.abs));
  const bw = 520, rh = 26;
  let s = "<svg class='chart' viewBox='0 0 760 " + (R.length * rh + 30) + "'><text x='0' y='14' font-size='13' font-weight='700'>" + (land ? "개발이익(토지비 포함)" : "잔여 토지가치 = 이 땅에 쓸 수 있는 최대 금액 (목표이익률 10% 가정)") + "</text>";
  R.forEach((r, i) => { const v = vals[i]; const w = (Math.abs(v) / max) * bw; const y = 24 + i * rh;
    s += "<text x='0' y='" + (y + 15) + "' font-size='12'>" + r.alt.name + "</text><rect x='200' y='" + y + "' width='" + w + "' height='18' fill='" + (v < 0 ? "#e74c3c" : r.alt.color) + "'/><text x='" + (205 + w) + "' y='" + (y + 14) + "' font-size='12'>" + eok(v) + "</text>"; });
  return s + "</svg>";
}

function cur() { return state.results.find((r) => r.alt.id === state.selected) || state.results[0]; }
function renderPlan() {
  const r = cur(); const site = siteObj();
  if (state.floor > r.floors.length) state.floor = r.floors.length;
  $("#floorSel").innerHTML = r.floors.map((f, i) => "<option value='" + (i + 1) + "'" + (i + 1 === state.floor ? " selected" : "") + ">" + f.name + (f.layout ? " (" + f.layout.units.length + (r.alt.use === "숙박" ? "실" : "세대") + ")" : "") + "</option>").join("");
  const P = planPrimitives(r, state.floor - 1, site);
  $("#plan").innerHTML = toSVG(P, r.site);
  $("#planTitle").textContent = r.alt.name + " · " + r.floors[state.floor - 1].name;
}
function render3(keep) {
  const r = cur(); const site = siteObj();
  $("#cut").max = r.floors.length; if (!state.cut || state.cut > r.floors.length) state.cut = r.floors.length;
  $("#cut").value = state.cut; $("#cutLabel").textContent = state.cut >= r.floors.length ? "전체" : state.cut + "층까지(내부 배치)";
  render3D(r, site, { cutLevel: state.cut >= r.floors.length ? 999 : state.cut, keepCamera: keep });
}

function reportHTML(img) {
  const r = cur(); const site = siteObj(); const R = state.results; const land = site.landPrice > 0;
  const f = state.fields; const typ = r.floors.findIndex((x) => x.layout);
  const plan = toSVG(planPrimitives(r, typ >= 0 ? typ : 0, site), r.site, { scale: 12 });
  let h = "<div class='rep'><div class='rh'><b>토지 사업성 검토 보고서</b><span>" + LABEL + "</span></div>";
  h += "<div class='rg'><div><h4>대지</h4><table class='t s'>" + [["주소", f.address], ["대지면적", { ...f.area, v: f.area.v + "㎡" }], ["용도지역", f.zone], ["최고높이", { ...f.heightLimit, v: f.heightLimit.v ? f.heightLimit.v + "m" : "없음" }], ["토지가", { ...f.landPrice, v: f.landPrice.v ? eok(f.landPrice.v) : "미입력" }]].map(([k, x]) => "<tr><th>" + k + "</th><td>" + x.v + " " + badge(x.s) + "</td></tr>").join("") + "</table>";
  h += "<h4>법적 한도</h4><p class='small'>건폐율 " + ZONES[site.zone].bcr + "% · 용적률 " + ZONES[site.zone].far + "% (서울시 조례) · 최대 연면적 " + n1(site.area * ZONES[site.zone].far / 100) + "㎡ · 정북일조 " + (ZONES[site.zone].residential ? "적용" : "비적용") + "</p></div>";
  h += "<div>" + (img ? "<img class='r3' src='" + img + "'>" : "") + "</div></div>";
  h += "<h4>대안 비교</h4><table class='t s'><tr><th>대안</th><th>층</th><th>연면적</th><th>세대·실</th><th>주차</th><th>총사업비</th><th>가치</th><th>개발이익</th><th>" + (land ? "IRR" : "잔여 토지가치") + "</th></tr>" + R.map((x) => "<tr" + (x.alt.id === r.alt.id ? " class='sel'" : "") + "><th>" + x.alt.name + (x.flags.length ? " ⚠" : "") + "</th><td>" + x.floorsAbove + "</td><td>" + n1(x.gfaTotal) + "</td><td>" + x.unitCount + "</td><td>" + x.parking.need + "/" + x.parking.supply + "</td><td>" + eok(x.cost.total) + "</td><td>" + eok(x.value) + "</td><td>" + eok(x.profit) + "</td><td>" + (land ? pct(x.irr) : eok(x.residual)) + "</td></tr>").join("") + "</table>";
  h += "<div class='rg'><div class='rp'>" + plan + "</div><div><h4>선택안: " + r.alt.name + "</h4><p class='small'>" + r.floorsAbove + "개 층, 높이 " + n1(r.height) + "m, 건축면적 " + n1(r.footprint) + "㎡, 연면적 " + n1(r.gfaTotal) + "㎡, " + r.unitCount + (r.alt.use === "숙박" ? "실" : "세대") + ", 매출 근거: " + r.revDetail + ".</p><p class='small'>" + [...r.flags, ...r.notes].join(" / ") + "</p>";
  h += "<h4>표시 기준</h4><p class='small'>도면 확인 = 사용자 제공 도면 값, 공개자료 확인 = 공공 페이지 확인, 가정 = 시뮬레이터 기본값, 확인 필요 = 공부·조례·현장 확인 전. 공사비·분양가·임대료·ADR·캡레이트·이격거리는 모두 가정입니다. 인허가·실시설계·구조·설비·소방 검토는 포함하지 않습니다.</p></div></div>";
  h += "<div class='rf'>" + VERSION + " · " + new Date().toLocaleDateString("ko-KR") + " · " + LABEL + "</div></div>";
  return h;
}
function renderReport() { $("#report").innerHTML = reportHTML(state.img); }

function renderActual() {
  const el = $("#actual");
  if (state.preset !== "dangsan") { el.innerHTML = "<p class='small'>시험 대지(당산동2가 11-5)일 때만 실제 건물과 비교합니다.</p>"; return; }
  const h = state.results.find((r) => r.alt.id === "hotel"); const A = ACTUAL_HOTEL;
  const row = (k, sim, act, note = "") => "<tr><th>" + k + "</th><td>" + sim + "</td><td>" + act + "</td><td class='small'>" + note + "</td></tr>";
  el.innerHTML = "<table class='t'><tr><th>항목</th><th>시뮬레이터(가족호텔안)</th><th>실제 계획(도면)</th><th>해석</th></tr>" +
    row("건축면적 / 건폐율", n1(h.footprint) + "㎡ / " + n1(h.bcrUsed) + "%", A.buildingArea + "㎡ / " + A.bcr + "%", "시뮬레이터는 법정 최대(60%)까지 채움") +
    row("용적률 산정 연면적", n1(h.gfaTotal) + "㎡ / " + n1(h.farUsed) + "%", A.farArea + "㎡ / " + A.far + "%", "차이 " + n1(h.gfaTotal - A.farArea) + "㎡") +
    row("층수", h.floorsAbove + "개 층(지상)", A.floors, "실제는 기준층을 작게(약 154~168㎡) 해서 층을 더 쌓음") +
    row("객실 수", h.unitCount + "실", A.rooms + "실", A.roomsNote) +
    row("객실 면적", h.units.length ? n1(Math.min(...h.units.map((u) => u.area))) + "~" + n1(Math.max(...h.units.map((u) => u.area))) + "㎡" : "-", A.roomArea, "가족호텔 19㎡ 이상 조건") +
    row("주차 법정/계획", h.parking.need + " / " + h.parking.supply + "대", A.parkingLegal + " / " + A.parkingPlan + "대", A.parkingNote) +
    row("높이", n1(h.height) + "m", A.height, "제한 31.09m") + "</table><p class='small'>출처: " + A.src + "</p>";
}

function update(rebuildInputs = true) {
  const site = siteObj();
  state.results = ALTERNATIVES.map((a) => evaluate(site, a));
  if (rebuildInputs) renderInputs();
  renderRules(site); renderCompare(); renderPlan(); render3(false); renderActual();
  setTimeout(() => { state.img = snapshot(); renderReport(); }, 400);
}

// 이벤트
$("#presetSel").innerHTML = Object.entries(PRESETS).map(([k, p]) => "<option value='" + k + "'>" + p.label + "</option>").join("");
$("#presetSel").addEventListener("change", (e) => { loadPreset(e.target.value); renderEcon(); update(); });
$("#floorSel").addEventListener("change", (e) => { state.floor = +e.target.value; renderPlan(); });
$("#cut").addEventListener("input", (e) => { state.cut = +e.target.value; render3(true); });
const dl = (name, data, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); };
const fname = (ext, all) => { const r = cur(); return "landsim_" + (state.preset) + "_" + r.alt.id + (all ? "_전층" : "_" + r.floors[state.floor - 1].level + "F") + "_" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + "." + ext; };
$("#dxfBtn").addEventListener("click", () => { const r = cur(); dl(fname("dxf"), toDXF(planPrimitives(r, state.floor - 1, siteObj())), "application/dxf"); });
$("#dxfAllBtn").addEventListener("click", () => dl(fname("dxf", true), toDXF(allFloorsPrimitives(cur(), siteObj())), "application/dxf"));
$("#svgBtn").addEventListener("click", () => dl(fname("svg"), $("#plan").innerHTML, "image/svg+xml"));
$("#planPdfBtn").addEventListener("click", () => { document.body.dataset.print = "plan"; window.print(); });
$("#repPdfBtn").addEventListener("click", () => { state.img = snapshot(); renderReport(); document.body.dataset.print = "report"; setTimeout(() => window.print(), 100); });
window.addEventListener("afterprint", () => { delete document.body.dataset.print; });
$("#lookupBtn").addEventListener("click", async () => {
  const key = $("#vkey").value.trim(); localStorage.setItem("vworldKey", key);
  $("#lookupMsg").textContent = "조회 중…";
  try {
    const out = await lookupVworld(state.fields.address.v, key, $("#vdomain").value.trim());
    for (const [k, v] of Object.entries(out.fields)) state.fields[k] = v;
    $("#lookupMsg").textContent = out.msg; update();
  } catch (e) { $("#lookupMsg").textContent = "자동 조회 실패: " + e.message + " — 값은 직접 입력하세요."; }
});
$("#vkey").value = localStorage.getItem("vworldKey") || "";
document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
function showTab(t) { document.querySelectorAll("section.tab").forEach((s) => (s.hidden = s.id !== "tab-" + t)); document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t)); if (t === "3d") setTimeout(() => render3(true), 50); if (t === "report") { state.img = snapshot(); renderReport(); } }

loadPreset(state.preset in PRESETS ? state.preset : "dangsan");
$("#presetSel").value = state.preset;
init3D($("#view3d"));
renderEcon(); update();
showTab(qs.get("tab") || "site");
if (qs.get("cut")) { state.cut = +qs.get("cut"); render3(false); }
if (qs.get("print")) setTimeout(() => { state.img = snapshot(); renderReport(); document.body.dataset.print = qs.get("print"); document.body.classList.add("ready"); }, 1500);
else setTimeout(() => document.body.classList.add("ready"), 1200);
