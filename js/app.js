import { ZONES, ZONE_SOURCE, ALTERNATIVES, PARKING, SETBACK, SETBACK_STATUS, SUNLIGHT, FINANCE, HOTEL_SEED, LABEL, VERSION, USE_FAR_CAP, LAW_REFS, COST_INDEX, DISCIPLINE_NOTE, MEP_PLAN, RATE_CARD_SEED, PF_DEFAULTS } from "./config.js";
import { evaluate, allowedStatus } from "./engine.js";
import { toSVG, toDXF, sheetPrimitives, allFloorsPrimitives } from "./drawing.js";
import { PRESETS, ACTUAL_HOTEL } from "./presets.js";
import { init3D, render3D, snapshot } from "./view3d.js";
import { lookupVworld } from "./lookup.js";
import { SIGUNGU, DONGS, REGION_SOURCE } from "./regions.js";
import { SOURCES, loadParcels, saveParcels, upsertParcels, collect } from "./collect.js";
import { CONTEXT_SOURCES, loadSurround, mountRoadview } from "./surround.js";
import { LOOKS, GEN_PLACEHOLDER, requestGeneratedLooks, tintLook, paletteFromPixels } from "./looks.js";
import { STAGE_DEFS, DEFAULT_MONTHS, DURATION_NOTE, stagePlan, moneyAt } from "./buildsched.js";
import { splitCost, civilQuantities, indexFactor } from "./cost.js";
import { solve, metrics, sensitivity, breakevens, riskFlags, TIMELINE_STEPS, stageLabel, operatingYear } from "./pf.js";
import { configsFor, blendedAdr, weeklyAdr } from "./pf_adapt.js";
import { toIFC } from "./ifc.js";
import { buildZip } from "./zip.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eok = (v) => (v / 1e8).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "억";
const eokM = (v) => (v / 100).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "억";
const n1 = (v) => (Math.round(v * 10) / 10).toLocaleString("ko-KR");
const pct = (v) => (v == null || Number.isNaN(v) ? "—" : (v * 100).toFixed(1) + "%");
const badge = (s) => {
  const cls = s === "도면 확인" || s === "공개자료 확인" || s === "출처" || String(s).startsWith("확인됨") ? "ok" : s === "가정" || s === "추정" || s === "제안" || s === "예시 데이터" ? "as" : "need";
  return '<span class="badge ' + cls + '">' + esc(s) + "</span>";
};
const tip = (t) => '<span class="tip" tabindex="0">?<span class="tipbox">' + esc(t) + "</span></span>";

const TABS = [
  ["land", "땅"], ["sum", "결과"], ["view", "3D"], ["money", "돈"], ["report", "보고"],
];
const STEPS = TABS;
const HELP = {
  address: "지번까지 적으면 어떤 땅인지 구분됩니다.",
  area: "땅의 수평 면적입니다. 건폐율·용적률의 기준이 됩니다.",
  zone: "도시계획으로 정해진 땅의 용도입니다. 건폐율·용적률이 여기서 나옵니다.",
  frontage: "도로에 접한 변의 길이입니다. 땅 모양을 직사각형으로 볼 때 씁니다.",
  roadWidth: "건물 앞 도로의 폭입니다. 비어 있거나 확인 전이면 확인 필요로 표시합니다.",
  heightLimit: "이 땅에서 건물이 넘으면 안 되는 높이입니다. 0이면 높이 제한을 넣지 않습니다.",
  northIsRear: "북쪽 이웃 땅이 건물 뒤쪽에 있으면 주거지역에서 일조 사선을 적용합니다.",
  landPrice: "이 땅을 사는 돈입니다. 비어 있으면 수익률 대신 땅에 쓸 수 있는 최대 금액을 보여 줍니다.",
  officialPrice: "국가가 매긴 땅값입니다. 사업비 계산에는 매입가를 씁니다.",
};
const FIELDS = [
  ["address", "주소(지번)", "text"], ["area", "대지면적(㎡)", "number"], ["zone", "용도지역", "zone"], ["frontage", "도로에 접한 길이(m)", "number"],
  ["roadWidth", "앞 도로 폭(m)", "number"], ["heightLimit", "최고높이(m, 0이면 없음)", "number"], ["northIsRear", "북쪽 땅이 건물 뒤쪽", "bool"],
  ["landPrice", "토지 매입가(원)", "number"], ["officialPrice", "개별공시지가(원/㎡)", "number"],
];
const STATUS = ["확인됨(사용자 제공)", "도면 확인", "공개자료 확인", "가정", "확인 필요"];

const qs = new URLSearchParams(location.search);
const state = {
  step: qs.get("tab") || "sum",
  more: false,
  guide: 0,
  preset: qs.get("preset") || "dangsan",
  fields: {}, econ: {}, extra: "",
  selected: qs.get("alt") || "hotel",
  floor: +(qs.get("floor") || 2),
  sheet: "plan",
  results: [],
  useExampleLand: true,
  exampleLandMillion: PF_DEFAULTS.exampleLandMillion,
  costIndex: COST_INDEX.value,
  rate: {
    winter: { ...RATE_CARD_SEED.winter },
    spring: { ...RATE_CARD_SEED.winter },
    summer: { ...RATE_CARD_SEED.winter },
    fall: { ...RATE_CARD_SEED.winter },
  },
  hotelOcc: null,
  salesRate: 0.8,
  rentExtra: { officetel: 650000 },
  fixedStay: 24,
  fixedManaged: 18,
  risk: { depth: MEP_PLAN.basementDepth, adjacent: "", delay: 0 },
  excavPrice: 0,
  shorePrice: 0,
  civilApply: false,
  layers: { mep: true, civil: true },
  disciplines: { arch: true, mech: true, elec: true, fire: true, civil: true },
  explode: 0,
  section: 1,
  sun: true,
  sunHour: 15,
  sunDate: "2026-12-15",
  sceneMode: "model",
  surround: null,
  contextNote: "",
  lookFlow: 1,
  basisOk: false,
  basisMode: "calc",
  basisFileName: "",
  lookId: "brick",
  lookCustom: null,
  lookOn: false,
  lookWarm: 0,
  genNote: "",
  buildMonths: DEFAULT_MONTHS.slice(),
  buildAt: null,
  showRooms: false,
  isolate: 0,
  parcels: [],
  parcelUi: { lawd: "11560", dong: "1156011200", jimok: "", areaMin: "", areaMax: "", zone: "", from: "2026-10", to: "2026-12", auto: false, msg: "" },
  pf: null,
  sens: null,
  pfAlt: null,
  strategy: null,
};

function loadPreset(id) {
  const p = PRESETS[id] || PRESETS.dangsan;
  state.preset = id;
  state.fields = {};
  for (const [k] of FIELDS) state.fields[k] = { ...p[k] };
  state.extra = p.extra || "";
  state.useExampleLand = id === "dangsan" && !(p.landPrice.v > 0);
  state.surround = null;
  state.contextNote = "";
}
function activeLook() {
  if (!state.lookOn) return null;
  const base = state.lookCustom || LOOKS.find((l) => l.id === state.lookId);
  return base ? tintLook(base, state.lookWarm) : null;
}
function basisPack() {
  const r = cur();
  const site = siteObj();
  const zone = ZONES[site.zone];
  return {
    r, site, zone,
    floors: r ? r.floorsAbove : 0,
    height: r ? r.height : 0,
    footprint: r ? r.footprint : 0,
  };
}
function readRefFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 24; c.height = 24;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(img, 0, 0, 24, 24);
      const pal = paletteFromPixels(g.getImageData(0, 0, 24, 24).data);
      pal.src = reader.result;
      state.lookCustom = pal;
      state.lookId = "";
      if (state.step === "look") paintPanel();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}
function factor() { return indexFactor(state.costIndex); }
function siteObj() {
  const f = state.fields;
  const v = (k) => f[k].v;
  const econ = {};
  for (const a of ALTERNATIVES) econ[a.id + "_cost"] = (state.econ[a.id + "_cost"] || a.costPerGfa) * factor();
  for (const [k, val] of Object.entries(state.econ)) if (!k.endsWith("_cost")) econ[k] = val;
  if (state.hotelOcc != null) econ.hotel_occ = state.hotelOcc;
  const adr = Math.round(blendedAdr(state.rate));
  econ.hotel_adr = adr;
  return {
    address: v("address"), area: +v("area"), zone: v("zone"), frontage: +v("frontage"), roadWidth: +v("roadWidth"),
    heightLimit: +v("heightLimit"), northIsRear: !!v("northIsRear"), landPrice: +v("landPrice"), econ,
  };
}
function cur() { return state.results.find((r) => r.alt.id === state.selected) || state.results[0]; }
function landMillion() {
  const won = +state.fields.landPrice.v;
  if (won > 0) return won / 1e6;
  if (state.useExampleLand) return +state.exampleLandMillion || 0;
  return 0;
}
function landIsExample() { return !(+state.fields.landPrice.v > 0) && state.useExampleLand; }
function engineBest() {
  const land = +state.fields.landPrice.v > 0;
  const ok = state.results.filter((r) => !r.error && r.allowed !== "불가");
  ok.sort((a, b) => (land ? b.profit - a.profit : b.residual - a.residual));
  return ok[0];
}
function pfUi() {
  const q = cur() ? civilDelta(cur()) : null;
  return {
    landMillion: landMillion(),
    delayMonths: state.risk.delay | 0,
    adrWon: blendedAdr(state.rate),
    hotelOcc: state.hotelOcc,
    fixedStay: state.fixedStay,
    fixedManaged: state.fixedManaged,
    civilExtra: state.civilApply && q && q.qtyCost > 0 ? (q.qtyCost - q.share) / 1e6 : 0,
  };
}
function civilDelta(result) {
  const q = civilQuantities(result, siteObj(), +state.risk.depth || 0, MEP_PLAN.excavMargin);
  if (!q) return { q: null, qtyCost: 0, share: 0 };
  const share = splitCost(result).rows.find((r) => r.id === "civil").amount;
  const qtyCost = q.excavM3 * (+state.excavPrice || 0) + q.shoringM2 * (+state.shorePrice || 0);
  return { q, share, qtyCost };
}

let pfToken = 0;
function schedulePf() {
  const token = ++pfToken;
  const land = landMillion();
  if (!(land > 0)) { state.pf = null; paintDash(); return; }
  setTimeout(() => {
    if (token !== pfToken) return;
    const site = siteObj();
    const uiBase = pfUi();
    const rows = [];
    for (const result of state.results) {
      if (result.error) continue;
      const list = configsFor(site, result, { ...uiBase, rentWon: state.rentExtra[result.alt.id] || 0 });
      for (const st of list) {
        if (st.cfg && state.salesRate) st.cfg.sales.sales_rate = +state.salesRate;
        if (!st.eligible) { rows.push({ ...st, skip: true }); continue; }
        try {
          const res = solve(st.cfg);
          const m = metrics(st.cfg, res);
          const ops = operatingYear(st.cfg, res);
          rows.push({ altId: st.altId, altName: st.altName, sid: st.sid, label: st.label, eligible: true, terminal: st.terminal, eligibleNote: st.eligibleNote, m, sc: res.sc, ops });
        } catch (err) {
          rows.push({ altId: st.altId, altName: st.altName, sid: st.sid, label: st.label, eligible: false, eligibleNote: err.message, skip: true });
        }
      }
    }
    const operate = rows.filter((r) => r.ops && (r.sid === "operate_direct" || r.sid === "operate_managed"));
    const direct = operate.filter((r) => r.sid === "operate_direct");
    const ranked = (direct.length ? direct : operate).slice().sort((a, b) => b.ops.cash - a.ops.cash);
    state.pf = { rows, best: ranked[0] || null, land, example: landIsExample() };
    if (!state.userPicked && state.pf.best) {
      state.selected = state.pf.best.altId;
      state.strategy = state.pf.best.sid;
      state.pfAlt = state.pf.best.altId;
    }
    paintDash();
    if (["money", "cmp", "report", "sum", "land", "view"].includes(state.step)) paintPanel();
  }, 40);
}

function viewOpts(keep) {
  return {
    keepCamera: keep, explode: +state.explode, section: +state.section, sun: state.sun, sunHour: +state.sunHour,
    sunDate: state.sunDate, sceneMode: state.sceneMode, surround: state.surround, look: activeLook(),
    build: state.step === "air" ? buildPhase() : null,
    showRooms: state.showRooms, isolate: +state.isolate || 0, disciplines: state.disciplines,
    basementDepth: +state.risk.depth || 0,
  };
}
function readContextKeys() {
  const g = (id) => document.getElementById(id);
  const put = (id, key) => { const v = g(id)?.value.trim(); if (v) localStorage.setItem(key, v); };
  put("vkey3", "vworldKey");
  put("vdomain3", "vworldDomain");
  put("kakaoKey", "kakaoJsKey");
  put("naverKey", "naverKeyId");
}
async function loadContext() {
  readContextKeys();
  const address = state.fields.address?.v;
  state.contextNote = "조회 중…";
  const note = document.getElementById("ctxNote");
  if (note) note.textContent = state.contextNote;
  try {
    if (!address) throw new Error("주소가 없습니다");
    state.surround = await loadSurround(address, localStorage.getItem("vworldKey") || "", localStorage.getItem("vworldDomain") || "");
    state.contextNote = state.surround.message || "";
  } catch (err) {
    state.surround = null;
    state.contextNote = "조회 실패: " + err.message + " 건물과 좌표는 만들지 않았습니다.";
  }
  if (state.step === "3d") {
    const host = $("#view3d");
    if (host) document.body.appendChild(host);
    paintPanel();
    show3d(false);
    mountRoad();
  }
}
async function mountRoad() {
  if (state.step !== "3d" || state.sceneMode !== "context") return;
  const el = document.getElementById("roadHost");
  if (!el) return;
  const coord = state.surround?.ok ? { lat: state.surround.lat, lon: state.surround.lon } : null;
  try {
    await mountRoadview(el, coord, { kakao: localStorage.getItem("kakaoJsKey") || "", naver: localStorage.getItem("naverKeyId") || "" });
  } catch (err) {
    el.textContent = "뷰어를 열지 못했습니다: " + err.message;
  }
}
function show3d(keep) {
  const host = $("#view3d");
  const live = state.step === "3d" || state.step === "view" || state.step === "air" || (state.step === "look" && state.lookFlow >= 3);
  if (live) { host.classList.add("live"); host.classList.remove("parked"); const slot = $("#viewSlot"); if (slot && host.parentElement !== slot) slot.appendChild(host); }
  else { host.classList.add("parked"); host.classList.remove("live"); if (host.parentElement !== document.body) document.body.appendChild(host); }
  render3D(cur(), siteObj(), viewOpts(keep));
}

function paint() {
  paintDash(); paintSteps(); paintFoot();
  const host = $("#view3d");
  if (host && host.parentElement !== document.body) document.body.appendChild(host);
  if (state.step === "report") show3d(false);
  paintPanel();
  if (state.step === "3d" || state.step === "view" || state.step === "air" || (state.step === "look" && state.lookFlow >= 3)) { show3d(!!state.camLock); state.camLock = true; }
  if (state.step === "3d") mountRoad();
}
function paintFoot() { $(".foot").textContent = VERSION + " · " + LABEL + " · 공사비·분양가·임대료·금리·설비 배치는 근거가 적힌 것만 출처이고 나머지는 가정입니다."; }

function landEokShown() {
  if (+state.fields.landPrice.v > 0) return state.fields.landPrice.v / 1e8;
  return (state.exampleLandMillion || 0) / 100;
}
function opRow(altId, sid) {
  const rows = (state.pf && state.pf.rows) || [];
  return rows.find((x) => x.altId === altId && x.sid === (sid || "operate_direct") && x.ops)
    || rows.find((x) => x.altId === altId && x.sid === "operate_managed" && x.ops)
    || null;
}
function refRow(altId, sid) {
  return ((state.pf && state.pf.rows) || []).find((x) => x.altId === altId && x.sid === sid && x.m) || null;
}
function eokSigned(million) {
  const v = million / 100;
  const abs = Math.abs(v).toLocaleString("ko-KR", { maximumFractionDigits: 1 });
  if (v >= 0.05) return abs + "억";
  if (v <= -0.05) return "-" + abs + "억";
  return "0억";
}
function payText(ops) {
  if (!ops) return "—";
  if (ops.cash <= 1) return "매년 적자라 회수 안 됨";
  if (!(ops.netEquity > 1)) return "리파이로 투자금이 이미 돌아옴";
  if (ops.payback == null) return "—";
  return "약 " + ops.payback.toFixed(1) + "년";
}
function cocText(ops) {
  if (!ops) return "—";
  if (!(ops.netEquity > 1)) return "투자금이 이미 회수됨";
  if (ops.cash <= 1) return "적자라 수익률 없음";
  return pct(ops.coc);
}
function beText(ops) {
  if (!ops) return "—";
  if (ops.breakeven == null) return ops.model === "rental" ? "임대율 100%로도 상환을 못 덮음" : "가동률 100%로도 상환을 못 덮음";
  const label = ops.model === "rental" ? "임대율 " : "가동률 ";
  return label + pct(ops.breakeven);
}

function yearTrio(o) {
  const cost = o.opex + o.fee + o.tax + o.interest + o.principal;
  return { revenue: o.revenue, cost, profit: o.cash };
}
function trioHtml(o) {
  const t = yearTrio(o);
  const max = Math.max(t.revenue, t.cost, Math.abs(t.profit), 1);
  const cell = (k, v, s) => '<div><div class="k">' + k + '</div><div class="v">' + eokSigned(v) + '</div><div class="s">' + s + '</div><div class="track"><i style="width:' + Math.min(100, Math.abs(v) / max * 100) + '%"></i></div></div>';
  return '<div class="trio">' + cell("매출", t.revenue, "1년") + cell("비용", t.cost, "1년") + cell("순이익", t.profit, "세전") + "</div>"
    + '<p class="eq">매출 − 비용 = 순이익(세전) ' + badge("가정") + "</p>";
}
function heroPick() {
  const best = state.pf && state.pf.best;
  if (!state.userPicked && best) {
    const r = state.results.find((x) => x.alt.id === best.altId) || cur();
    return { r, row: opRow(best.altId), best: true };
  }
  const r = cur();
  return { r, row: r ? opRow(r.alt.id) : null, best: !!(best && r && best.altId === r.alt.id) };
}
function paintDash() {
  if (state.step === "sum") { $("#dash").innerHTML = ""; return; }
  const editing = document.activeElement && document.activeElement.id === "landEok";
  const caret = editing ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const r = cur();
  const opsRow = r ? opRow(r.alt.id) : null;
  const best = state.pf && state.pf.best;
  const example = landIsExample();
  const landVal = landEokShown();
  const prompt = example
    ? '<p class="prompt">매입가가 비어 있습니다. 숫자를 넣으면 바로 다시 계산합니다.</p>'
    : '<p class="note">' + (state.fields.landPrice.s === "확인됨(사용자 제공)" ? "사용자 제공 토지비입니다. 숫자를 바꾸면 다시 계산하고 상태는 가정으로 바뀝니다." : "넣은 매입가로 계산 중입니다.") + "</p>";
  if (state.step !== "land" && state.step !== "site" && state.step !== "list") { $("#dash").innerHTML = ""; return; }
  $("#dash").innerHTML = '<div class="landbox"><div><div class="k">토지 매입가</div><div class="v"><input id="landEok" type="number" step="1" min="0" value="' + (Number.isFinite(landVal) ? landVal : "") + '"> 억 원 ' + badge(example ? "가정" : (state.fields.landPrice.s || "가정")) + "</div>" + prompt + "</div>"
    + '<div class="note">이 돈은 사업비에 들어갑니다. 결과 탭에서 매출·비용·순이익을 봅니다.</div></div>';
  if (editing) {
    const el = $("#landEok");
    if (el) { el.focus(); if (caret) el.setSelectionRange(caret[0], caret[1]); }
  }
}
function opsPanel(r, row, best) {
  if (!r) return "";
  const area = '<div class="mini">' + esc(r.alt.name) + " · 연면적 " + n1(r.gfaTotal) + "㎡ · " + r.unitCount + (r.alt.use === "숙박" ? "실" : "세대") + " · " + r.floorsAbove + "개 층</div>";
  const bestNote = best && best.altId !== r.alt.id ? '<p class="note">매년 남는 돈이 가장 큰 안은 ' + esc(best.altName) + " " + esc(best.label) + " (" + eokSigned(best.ops.cash) + ")입니다. 카드에서 고르면 이 칸이 바뀝니다.</p>" : "";
  if (!row || !row.ops) {
    const sale = refRow(r.alt.id, "sale");
    return '<section class="ops"><h2>매년 내 손에 남는 돈</h2><p class="sentence">이 안은 운영 임대료·가동률이 없어 매년 남는 돈을 계산하지 않습니다.</p>'
      + area + bestNote
      + (sale ? '<p class="note">참고 · 분양(매각) 세전 손익 ' + eokM(sale.m.profit) + ". 기본 추천은 아닙니다.</p>" : "")
      + "</section>";
  }
  const o = row.ops;
  const sentence = o.cash >= 0
    ? "이 안으로 운영하면, 안정된 해에 세금 전 약 " + eokSigned(o.cash) + "이 매년 손에 남아요."
    : "이 안으로 운영하면, 안정된 해에도 세금 전 약 " + eokSigned(Math.abs(o.cash)) + "이 매년 빠져나가요.";
  const occNote = o.model === "rental"
    ? "임대율 " + pct(o.rentOcc) + " 가정"
    : "가동률 " + pct(o.occupancy) + " 가정";
  const maxAbs = Math.max(o.revenue, 1);
  const bar = (amt, color) => '<div class="track"><i style="width:' + Math.min(100, Math.abs(amt) / maxAbs * 100) + "%;background:" + color + '"></i></div>';
  const line = (name, amt, color, note, minus) => '<div class="r"><span>' + name + "</span><b>" + (Math.abs(amt) < 5 ? "0" : (minus ? "−" : "") + eokSigned(Math.abs(amt))) + "</b>" + bar(amt, color) + (note ? "<em>" + note + "</em>" : "") + "</div>";
  const sale = refRow(r.alt.id, "sale");
  const exit = refRow(r.alt.id, "operate_exit");
  return '<section class="ops"><h2>매년 내 손에 남는 돈 ' + badge("가정") + "</h2><p class=\"sentence\">" + sentence + "</p>"
    + '<p class="note">' + esc(r.alt.name) + " · " + esc(row.label) + " · " + occNote + " · 안정화 이후 1년, 리파이낸싱 대출의 이자와 원금. 매각 차익은 넣지 않았습니다.</p>"
    + area + bestNote
    + '<div class="wf">'
    + line("연 매출", o.revenue, "#1f4e79", "", false)
    + line("운영비", o.opex, "#b45309", "변동비·고정비·집기 적립", true)
    + line("위탁·수수료", o.fee, "#b45309", o.fee > 1 ? "" : "직영이라 0", true)
    + line("재산세 등", o.tax, "#94a3b8", "입력 없음", true)
    + line("이자", o.interest, "#9b2c2c", "", true)
    + line("원금 상환", o.principal, "#9b2c2c", "", true)
    + '<div class="r tot"><span>매년 남는 돈</span><b>' + eokSigned(o.cash) + "</b><span></span><em>매출 − 운영비 − 위탁 − 재산세 − 이자 − 원금</em></div></div>"
    + '<div class="kpis4">'
    + kpi("투자금 대비 연 수익률", cocText(o), "매년 남는 돈 ÷ 아직 안 돌아온 내 돈", false)
    + kpi("DSCR", o.dscr == null ? "상환 대출 없음" : o.dscr.toFixed(2), "운영이익 ÷ (이자+원금). 대출 한도를 1.25로 둔 가정이라 그 값에 걸릴 수 있습니다.", false)
    + kpi("투자금 회수기간", payText(o), "안 돌아온 내 돈 ÷ 매년 남는 돈", false)
    + kpi(o.model === "rental" ? "손익분기 임대율" : "손익분기 가동률", beText(o), "이 대출 상환액과 같아지는 점", false)
    + "</div>"
    + '<div class="devsum"><span><b>총사업비</b> ' + eokM(row.m.totalCost) + "</span><span><b>내 돈 투입</b> " + eokM(o.equityIn) + " (준공·대환까지)</span><span><b>리파이로 회수</b> " + (o.equityBack > 1 ? eokM(o.equityBack) : "0") + (o.equityExtra > 1 ? " · 오히려 " + eokM(o.equityExtra) + "을 더 넣음" : "") + "</span></div>"
    + '<p class="note">재산세·보험은 넣은 값이 없어 0입니다. ' + badge("확인 필요") + " 운영비·금리·고정비는 " + badge("가정") + ".</p>"
    + '<p class="note">참고(기본 추천 아님)' + (sale ? " · 분양 세전 " + eokM(sale.m.profit) : "") + (exit ? " · 운영 후 매각(준공 후 " + FINANCE.holdYears + "년) 세전 " + eokM(exit.m.profit) : "") + "</p></section>";
}
function kpi(k, v, s, rec) { return '<article class="kpi' + (rec ? " rec" : "") + '"><div class="k">' + k + "</div><div class=\"v\">" + v + '</div><div class="s">' + s + "</div></article>"; }

function tabOf(step) {
  if (step === "land" || step === "site" || step === "list") return "land";
  if (step === "view" || step === "3d" || step === "look" || step === "air") return "view";
  if (step === "money") return "money";
  if (step === "report") return "report";
  return "sum";
}
function paintSteps() {
  const on = tabOf(state.step);
  $("#steps").innerHTML = TABS.map(([id, name]) => '<button type="button" class="' + (on === id ? "on" : "") + '" data-act="step" data-step="' + id + '">' + name + "</button>").join("");
}

function paintPanel() {
  const fn = { land: viewLand, list: viewParcels, site: viewSite, sum: viewSum, rules: viewRules, cmp: viewCmp, money: viewMoney, plan: viewPlan, look: viewLook, air: viewAir, view: viewEasy3d, "3d": view3d, report: viewReport }[state.step];
  $("#panel").innerHTML = fn();
  if (state.step === "plan") $("#sheet").innerHTML = toSVG(filterSheet(sheetPrimitives(cur(), siteObj(), state.sheet, { floorIndex: state.floor - 1, basementDepth: +state.risk.depth || 0 })), null, { look: activeLook() });
  if (state.step === "look" && state.lookFlow >= 3) {
    const box = $("#lookSheet");
    if (box && cur()) box.innerHTML = toSVG(filterSheet(sheetPrimitives(cur(), siteObj(), "section", { floorIndex: 0, basementDepth: 0 })), null, { look: activeLook(), scale: 12 });
  }
}

function filterSheet(P) {
  const off = new Set();
  if (!state.layers.mep) ["ELEC", "GEN", "MECH", "FIRE", "WATER", "ODU", "SHAFT"].forEach((x) => off.add(x));
  if (!state.layers.civil) ["EXCAV", "STORM", "SEWER", "RAMP"].forEach((x) => off.add(x));
  const keep = (layer) => !off.has(layer);
  return {
    rects: P.rects.filter((r) => keep(r.layer)), lines: P.lines.filter((r) => keep(r.layer)),
    arcs: (P.arcs || []).filter((r) => keep(r.layer)), circles: (P.circles || []).filter((r) => keep(r.layer)),
    texts: P.texts.filter((r) => keep(r.layer)), dims: P.dims,
  };
}

function viewParcels() {
  const ui = state.parcelUi;
  const dongs = DONGS[ui.lawd] || [];
  const gu = SIGUNGU.map((g) => '<option value="' + g.code + '"' + (g.code === ui.lawd ? " selected" : "") + ">" + esc(g.name) + "</option>").join("");
  const dongOpt = '<option value="">전체 법정동</option>' + dongs.map((d) => '<option value="' + d.code + '"' + (d.code === ui.dong ? " selected" : "") + ">" + esc(d.name) + "</option>").join("");
  const zones = '<option value="">전체</option>' + Object.keys(ZONES).map((z) => '<option' + (z === ui.zone ? " selected" : "") + ">" + esc(z) + "</option>").join("");
  const rows = state.parcels.map((p) => {
    const price = p.landPrice && p.landPrice.v !== "" && p.landPrice.v != null ? eok(p.landPrice.v) : "—";
    return "<tr><td>" + esc(p.address?.v || "") + "<div class='note'>" + badge(p.kind === "예시 데이터" ? "예시 데이터" : "공개자료 확인") + " " + esc(p.kind || "") + (p.share ? " · 지분" : "") + "</div></td>"
      + "<td>" + (p.area?.v ?? "—") + " " + badge(p.area?.s || "확인 필요") + "</td>"
      + "<td>" + esc(p.jimok?.v || "—") + " " + badge(p.jimok?.s || "확인 필요") + "</td>"
      + "<td>" + esc(p.zone?.v || "—") + " " + badge(p.zone?.s || "확인 필요") + "</td>"
      + "<td>" + price + " " + badge(p.landPrice?.s || "확인 필요") + "<div class='note'>" + esc(p.deal?.v || "거래일 없음") + "</div></td>"
      + "<td class='note'>" + esc(p.source || "") + "<br>" + esc(p.fetchedAt || "조회 전") + "</td>"
      + "<td><button type='button' class='btn primary' data-act='use-parcel' data-id='" + esc(p.id) + "'>사업성 보기</button> <button type='button' class='btn' data-act='drop-parcel' data-id='" + esc(p.id) + "'>빼기</button></td></tr>";
  }).join("");
  const srcRows = SOURCES.map((s) => "<tr><td>" + esc(s.name) + "</td><td class='note'><a href='" + s.url + "' target='_blank' rel='noopener'>출처</a><br>" + esc(s.endpoint) + "</td><td>" + esc(s.key) + "</td><td class='note'>" + esc(s.cors) + " " + esc(s.note) + "</td></tr>").join("");
  return '<h2>매물·필지 목록</h2><p class="lead">' + LABEL + '. 상업 매물 사이트는 긁지 않습니다. 키가 없으면 예시 데이터(내장 샘플 1필지)만 등록할 수 있습니다.</p>'
    + '<div class="row"><label>시군구 <select id="lawd">' + gu + '</select></label><label>법정동 <select id="dong">' + dongOpt + '</select></label></div>'
    + '<div class="row"><label>지목 <input id="jimok" placeholder="비우면 전체" value="' + esc(ui.jimok) + '" style="width:90px"></label>'
    + '<label>면적 <input id="amin" type="number" placeholder="최소" value="' + esc(ui.areaMin) + '" style="width:80px"> ~ <input id="amax" type="number" placeholder="최대" value="' + esc(ui.areaMax) + '" style="width:80px"> ㎡</label>'
    + '<label>용도지역 <select id="zfilter">' + zones + '</select></label></div>'
    + '<div class="row"><label>거래기간 <input id="dfrom" type="month" value="' + esc(ui.from) + '"> ~ <input id="dto" type="month" value="' + esc(ui.to) + '"></label>'
    + '<button type="button" class="btn primary" id="refreshParcels">지금 갱신</button>'
    + '<label><input type="checkbox" id="autoRefresh"' + (ui.auto ? " checked" : "") + '> 이 화면을 연 동안 10분마다 갱신</label></div>'
    + '<div class="row">공공데이터포털 키 <input id="dataKey" type="password" autocomplete="off" placeholder="본인 키" style="width:220px"> 브이월드 키 <input id="vkey2" type="password" autocomplete="off" placeholder="본인 키" style="width:180px"> 도메인 <input id="vdomain2" placeholder="등록 도메인" style="width:140px"></div>'
    + '<p class="note">키는 이 브라우저에만 저장됩니다. 소스 코드에는 넣지 않습니다. ' + esc(REGION_SOURCE) + '</p>'
    + (ui.msg ? '<p class="warn">' + esc(ui.msg) + '</p>' : '')
    + '<table class="t"><tr><th>필지</th><th>면적</th><th>지목</th><th>용도지역</th><th>금액</th><th>출처·조회일시</th><th></th></tr>'
    + (rows || '<tr><td colspan="7">아직 없습니다. 지금 갱신을 누르면, 키가 없을 때는 예시 데이터 1건만 등록됩니다.</td></tr>')
    + '</table>'
    + '<h3>쓰는 자료</h3><table class="t"><tr><th>자료</th><th>주소</th><th>키</th><th>브라우저에서</th></tr>' + srcRows + '</table>';
}

const GUIDE = [
  ["세 숫자만 보면 됩니다", "1년 매출, 1년 비용, 세금 내기 전 순이익입니다. 매출에서 비용을 빼면 순이익입니다."],
  ["1위 안이 먼저 나옵니다", "매년 손에 남는 돈이 가장 큰 건물을 보여 줍니다. 다른 안과 땅값은 더보기에 있습니다."],
  ["그림은 숫자를 바꾸지 않습니다", "3D에서 모습을 골라도 층수와 크기는 그대로입니다. 사업검토용 계획안이며 설계도서가 아닙니다."],
];
function viewSum() {
  const seen = localStorage.getItem("landsim.guide.v1");
  const guide = !seen && state.guide < 3
    ? '<section class="guide"><p class="k">' + (state.guide + 1) + " / 3</p><h2>" + GUIDE[state.guide][0] + "</h2><p>" + GUIDE[state.guide][1] + '</p><button type="button" class="btn primary" id="guideNext">' + (state.guide === 2 ? "시작하기" : "다음") + "</button></section>"
    : "";
  const h = heroPick();
  const r = h.r;
  const row = h.row;
  if (!r || !row || !row.ops) {
    return guide + '<h2>결과를 계산하는 중</h2><p class="lead">' + LABEL + '.</p><button type="button" class="btn primary" data-act="step" data-step="land">땅부터 보기</button>';
  }
  const o = row.ops;
  const line = o.cash >= 0
    ? "안정된 해에 세금 내기 전 약 " + eokSigned(o.cash) + "이 매년 남습니다."
    : "안정된 해에도 세금 내기 전 약 " + eokSigned(Math.abs(o.cash)) + "이 매년 빠져나갑니다.";
  const more = state.more ? moreBlock(r, row, o) : "";
  return guide + '<section class="hero"><p class="k">' + (h.best ? "1위" : "고른 안") + "</p><h2>" + esc(r.alt.name) + "</h2><p class=\"sentence\">" + line + "</p>"
    + trioHtml(o)
    + '<button type="button" class="btn" id="toggleMore">' + (state.more ? "접기" : "더보기") + "</button>"
    + more + "</section>"
    + '<div class="row"><button type="button" class="btn primary" data-act="step" data-step="view">다음 · 3D 보기</button></div>';
}
function moreBlock(r, row, o) {
  const lines = [
    ["운영비", o.opex], ["위탁·수수료", o.fee], ["재산세 등", o.tax], ["이자", o.interest], ["원금 상환", o.principal],
  ];
  const cards = state.results.map((x) => {
    const op = opRow(x.alt.id);
    if (!op) return "";
    const on = x.alt.id === r.alt.id ? " on" : "";
    return '<button type="button" class="card' + on + '" data-act="alt" data-alt="' + x.alt.id + '"><b>' + esc(x.alt.name) + "</b>" + trioHtml(op.ops) + "</button>";
  }).join("");
  return '<div class="more">'
    + '<h3>비용 내역 ' + badge("가정") + "</h3><table class=\"t\"><tr><th>항목</th><th>1년</th></tr>"
    + lines.map(([n, v]) => "<tr><td>" + n + "</td><td>" + eokSigned(v) + "</td></tr>").join("")
    + "<tr><th>비용 합</th><th>" + eokSigned(yearTrio(o).cost) + "</th></tr></table>"
    + '<p class="note">순이익은 세전입니다. 재산세·보험은 넣은 값이 없어 0입니다. ' + badge("확인 필요") + "</p>"
    + '<p class="mini"><b>총사업비</b> ' + eokM(row.m.totalCost) + " · <b>내 돈</b> " + eokM(o.equityIn) + " · <b>투자금 대비 연 수익률(CoC)</b> " + cocText(o) + "</p>"
    + '<p class="mini">대출 상환 여력(DSCR) ' + (o.dscr == null ? "—" : o.dscr.toFixed(2)) + " · 손익분기 가동률(BEP) " + beText(o) + "</p>"
    + "<h3>다른 안</h3><div class=\"cards\">" + cards + "</div>"
    + '<div class="row"><button type="button" class="btn" data-act="step" data-step="rules">법규 자세히</button><button type="button" class="btn" data-act="step" data-step="money">자금표 자세히</button><button type="button" class="btn" data-act="step" data-step="plan">도면</button><button type="button" class="btn" data-act="step" data-step="air">공사 단계</button></div>'
    + "</div>";
}
function viewLand() {
  return '<h2>땅 고르기</h2><p class="lead">' + LABEL + ". 주소와 크기만 확인한 뒤 결과를 봅니다.</p>"
    + '<div class="row"><button type="button" class="btn primary" data-act="step" data-step="sum">다음 · 결과 보기</button></div>'
    + "<details open><summary>더보기 · 대지 숫자</summary>" + viewSite() + "</details>"
    + '<details><summary>더보기 · 필지 목록</summary>' + viewParcels() + "</details>";
}
function viewEasy3d() {
  const cards = LOOKS.map((look) => '<button type="button" class="look-card' + (state.lookId === look.id && state.lookOn ? " on" : "") + '" data-act="pick-look" data-id="' + look.id + '"><img alt="생성된 참고 이미지 ' + esc(look.name) + '" src="' + look.image + '"><b>' + esc(look.name) + "</b></button>").join("");
  return '<h2>3D로 보기</h2><p class="lead">' + LABEL + ". 그림을 고르면 창 나누기, 1층, 띠, 재료가 모형에 들어갑니다. 층수와 크기는 그대로입니다.</p>"
    + '<div class="look-grid">' + cards + "</div>"
    + '<div id="viewSlot"></div>'
    + '<div class="row"><button type="button" class="btn primary" data-act="compare-look">다음 · 그림과 비교</button></div>'
    + '<details><summary>더보기 · 돌리기, 설비, 공사 단계</summary><p class="note">한 손가락으로 돌리고 두 손가락으로 확대합니다.</p>'
    + '<div class="row"><button type="button" class="btn" data-act="step" data-step="3d">조작 화면</button><button type="button" class="btn" data-act="step" data-step="air">공사 단계</button></div></details>';
}
function viewSite() {
  const rows = FIELDS.map(([k, label, type]) => {
    const f = state.fields[k];
    let input;
    if (type === "zone") input = '<select data-k="' + k + '">' + Object.keys(ZONES).map((z) => '<option' + (z === f.v ? " selected" : "") + ">" + esc(z) + "</option>").join("") + "</select>";
    else if (type === "bool") input = '<input type="checkbox" data-k="' + k + '"' + (f.v ? " checked" : "") + ">";
    else input = '<input type="' + type + '" step="any" data-k="' + k + '" value="' + esc(f.v ?? "") + '">';
    const st = '<select data-s="' + k + '">' + STATUS.map((s) => '<option' + (s === f.s ? " selected" : "") + ">" + esc(s) + "</option>").join("") + "</select>";
    return '<div class="field"><div class="lab">' + esc(label) + " " + tip(HELP[k] || "") + '</div><div>' + input + '</div><div>' + st + " " + badge(f.s) + '</div><div class="src">' + esc(f.src || "") + "</div></div>";
  }).join("");
  const econ = ALTERNATIVES.map((a) => {
    const r = a.revenue;
    const cost = '<input type="number" data-e="' + a.id + '_cost" value="' + (state.econ[a.id + "_cost"] || a.costPerGfa) + '">';
    let rv = "";
    if (r.mode === "sale") rv = '분양가(원/전용㎡) <input type="number" data-e="' + a.id + '_price" value="' + (state.econ[a.id + "_price"] || r.pricePerNet) + '">';
    if (r.mode === "rent") rv = '월세(원/세대) <input type="number" data-e="' + a.id + "_rent" + '" value="' + (state.econ[a.id + "_rent"] || r.rentPerUnitMonth) + '">';
    if (r.mode === "stay") rv = "ADR은 수익·자금 단계의 추천가 프로그램에서 바꿉니다. 기본 " + HOTEL_SEED.adr.toLocaleString("ko-KR") + "원";
    return "<tr><th>" + esc(a.name) + "</th><td>" + cost + "</td><td>" + rv + "</td><td>" + badge("가정") + "</td></tr>";
  }).join("");
  return '<h2>어떤 땅인지</h2><p class="lead">샘플은 당산동2가 11-5입니다. 숫자를 고치면 위 요약이 다시 계산되고, 확인된 값을 고치면 확인 필요로 바뀝니다.</p>'
    + '<div class="row"><label>샘플 <select id="presetSel">' + Object.entries(PRESETS).map(([k, p]) => '<option value="' + k + '"' + (k === state.preset ? " selected" : "") + ">" + esc(p.label) + "</option>").join("") + "</select></label></div>"
    + (state.extra ? '<p class="warn">' + esc(state.extra) + "</p>" : "")
    + '<div class="fields">' + rows + "</div>"
    + '<p class="warn">당산동 샘플 토지비는 사용자 제공 50억입니다. 다른 땅에서 매입가가 0이면 단순 비교는 잔여 토지가치로 하고, 자금 모델은 비워 둔 예시값으로만 돌릴 수 있습니다.</p>'
    + '<details class="noprint"><summary>자동 조회와 단가</summary>'
    + '<div class="row">브이월드 키 <input id="vkey" size="28" placeholder="본인 키"> 도메인 <input id="vdomain" size="18" placeholder="등록 도메인"> <button class="btn" id="lookupBtn" type="button">지번 조회</button> <span id="lookupMsg" class="note">키가 없으면 수동 입력입니다. 키는 이 브라우저에만 저장됩니다.</span></div>'
    + '<h3>공사비·매출 단가 ' + badge("가정") + "</h3><table class='t'><tr><th>대안</th><th>공사비(원/㎡)</th><th>매출</th><th></th></tr>" + econ + "</table>"
    + "<p class='note'>지수 배율 " + factor().toFixed(3) + "을 공사비에 곱합니다. 기준 지수 " + COST_INDEX.value + "와 같으면 배율은 1입니다. " + esc(COST_INDEX.source) + "</p>"
    + '<div class="row">적용 지수 <input id="cidx" type="number" step="0.01" value="' + state.costIndex + '" style="width:120px"> ' + badge("출처") + "</div></details>";
}

function viewRules() {
  const site = siteObj();
  const z = ZONES[site.zone];
  if (!z) return "<p>용도지역을 고르세요.</p>";
  const cap = USE_FAR_CAP[site.zone];
  const sun = LAW_REFS.sunlight, bcr = LAW_REFS.bcrFar;
  return '<h2>이 땅에 적용한 한도</h2><p class="lead">숫자는 코드에 들어 있는 값을 그대로 씁니다. 조문 링크는 2026-12-15에 확인한 주소만 붙였습니다.</p>'
    + '<table class="t"><tr><th>용도지역</th><td>' + esc(site.zone) + " " + badge(state.fields.zone.s) + "</td></tr>"
    + "<tr><th>건폐율 / 용적률</th><td>" + z.bcr + "% / " + z.far + "% " + badge(bcr.status) + "<div class='note'>" + esc(bcr.configSource) + "</div><div class='note'>" + esc(bcr.note) + "</div><div class='links'>" + bcr.links.map((l) => '<a href="' + l.url + '" target="_blank" rel="noopener">' + esc(l.label) + "</a>").join(" · ") + "</div></td></tr>"
    + (cap ? "<tr><th>용도별 상한</th><td>" + Object.entries(cap).map(([k, v]) => esc(k) + " " + v.far + "% " + badge(v.status) + " <span class='note'>" + esc(v.note) + "</span>").join("<br>") + "</td></tr>" : "")
    + "<tr><th>최대 건축면적 / 연면적</th><td>" + n1(site.area * z.bcr / 100) + "㎡ / " + n1(site.area * z.far / 100) + "㎡</td></tr>"
    + "<tr><th>정북 일조</th><td>" + (z.residential ? "적용" : "비적용 (전용·일반주거가 아님)") + " " + badge(sun.status) + "<div class='note'>" + esc(sun.configSource) + "</div><div class='note'>" + esc(sun.note) + "</div><div class='links'>" + sun.links.map((l) => '<a href="' + l.url + '" target="_blank" rel="noopener">' + esc(l.label) + "</a>").join(" · ") + "</div></td></tr>"
    + "<tr><th>높이</th><td>" + (site.heightLimit > 0 ? site.heightLimit + "m " + badge(state.fields.heightLimit.s) : "제한 없음") + "</td></tr>"
    + "<tr><th>대지 안 공지</th><td>" + Object.entries(SETBACK).map(([k, v]) => esc(k) + " 전면 " + v.front + "m · 측면 " + v.side + "m").join("<br>") + " " + badge(SETBACK_STATUS) + "<div class='note'>서울시 건축조례 별표라고만 적혀 있어 조문 번호 링크는 붙이지 않았습니다.</div></td></tr>"
    + "<tr><th>주차</th><td>" + Object.entries(PARKING).map(([k, v]) => esc(k) + ": " + (v.per ? v.per + "㎡당 1대" : "세대당 " + v.perUnit.map((b) => b.v).join("/")) + " " + badge(v.status) + " <span class='note'>" + esc(v.note) + "</span>").join("<br>") + "</td></tr>"
    + "<tr><th>용도 허용</th><td>" + ["공동주택", "업무", "근생", "숙박"].map((u) => esc(u) + " " + allowedStatus(site.zone, u)).join(" · ") + "</td></tr></table>"
    + '<p class="note">지구단위계획·심의 조건은 반영하지 않습니다. 출처 문구: ' + esc(ZONE_SOURCE) + "</p>";
}

function viewCmp() {
  const best = state.pf && state.pf.best;
  const cashes = state.results.map((r) => { const o = opRow(r.alt.id); return o ? o.ops.cash : 0; });
  const max = Math.max(1, ...cashes.map(Math.abs));
  const cards = state.results.map((r) => {
    if (r.error) return "";
    const op = opRow(r.alt.id);
    const sale = refRow(r.alt.id, "sale");
    const exit = refRow(r.alt.id, "operate_exit");
    const on = r.alt.id === state.selected;
    const cash = op ? op.ops.cash : null;
    const simpleLand = "단순계산 최대 토지가(금융비 제외) " + eok(r.residual) + " " + tip("땅값 없이, 목표 이익 10%만 남기고 역산한 금액입니다. 대출 이자와 수수료는 빼지 않았습니다. 위 칸의 매년 남는 돈과는 다른 계산입니다.");
    return '<button type="button" class="card' + (on ? " on" : "") + '" data-act="alt" data-alt="' + r.alt.id + '"><div class="nm"><span><i class="sw" style="background:' + r.alt.color + '"></i>' + esc(r.alt.name) + "</span>" + (best && best.altId === r.alt.id ? "추천" : "") + "</div>"
      + (op ? trioHtml(op.ops) : "<p>운영 가정 없음</p>")
      + "<details><summary>더보기</summary>"
      + '<div class="metrics"><span>투자금 대비 연 수익률(CoC)</span><b>' + (op ? cocText(op.ops) : "—") + "</b>"
      + "<span>대출 상환 여력(DSCR)</span><b>" + (op && op.ops.dscr != null ? op.ops.dscr.toFixed(2) : "—") + "</b>"
      + "<span>회수</span><b>" + (op ? payText(op.ops) : "—") + "</b>"
      + "<span>손익분기 가동률(BEP)</span><b>" + (op ? beText(op.ops) : "—") + "</b>"
      + "<span>층·규모</span><b>" + r.floorsAbove + "층 · " + r.unitCount + (r.alt.use === "숙박" ? "실" : "세대") + "</b></div>"
      + (op ? '<div class="bar"><span style="width:' + (Math.abs(cash) / max * 100) + "%;background:" + (cash < 0 ? "#b91c1c" : r.alt.color) + '"></span></div>' : "")
      + '<div class="note">' + (op ? esc(op.label) + " · 위 요약과 같은 계산" : "임대료를 넣으면 매년 남는 돈을 계산합니다") + "</div>"
      + '<div class="note">참고 · ' + (sale ? "분양 " + eokM(sale.m.profit) : "분양 없음") + (exit ? " · " + FINANCE.holdYears + "년 뒤 매각 " + eokM(exit.m.profit) : "") + "<br>" + simpleLand + "</div></details></button>";
  }).join("");
  const cost = cur() ? costTable(cur()) : "";
  return '<h2>매출 · 비용 · 순이익</h2><p class="lead">' + LABEL + '. 카드의 세 숫자는 결과 화면과 같은 계산이고, 순이익은 세전입니다. 나머지 숫자는 더보기입니다.</p><div class="cards">' + cards + '</div><details><summary>더보기 · 공사비 나누기</summary>' + cost + "</details>";
}

function costTable(r) {
  const parts = splitCost(r);
  const rows = parts.rows.map((d) => "<tr><td>" + esc(d.name) + "</td><td>" + Math.round(d.share * 100) + "%</td><td>" + eok(d.amount) + "</td><td>" + badge(d.status) + "</td></tr>").join("");
  const q = civilDelta(r);
  return '<table class="t"><tr><th>공종</th><th>비중</th><th>금액</th><th></th></tr>' + rows + "<tr><th>합계</th><td></td><th>" + eok(parts.total) + "</th><td>지수 배율 " + factor().toFixed(3) + "</td></tr></table>"
    + '<p class="note">' + esc(DISCIPLINE_NOTE) + " " + esc(COST_INDEX.source) + "</p>"
    + (q.q ? '<p class="note">토목 물량 점검(가정): 터파기 ' + n1(q.q.excavM3) + "㎥, 흙막이 " + n1(q.q.shoringM2) + "㎡. 단가를 넣기 전에는 금액에 넣지 않고 비중법을 씁니다.</p>" : "");
}

function currentBuild() {
  const pack = selectedSolve();
  const sc = pack?.res.sc;
  const n = sc ? sc.n_constr : Math.round(FINANCE.buildYears * 12);
  const plan = stagePlan(state.buildMonths, n);
  const frame = plan.bars.find((b) => b.id === "frame");
  const elapsed = state.buildAt == null ? (frame ? frame.start : 0) : Math.max(0, Math.min(n, state.buildAt));
  const at = plan.at(elapsed);
  const floorsAbove = cur()?.floorsAbove || 1;
  const floors = at.id === "earth" || at.id === "found" ? 0 : at.id === "frame" ? Math.max(1, Math.ceil(at.floorsFrac * floorsAbove)) : floorsAbove;
  const month = sc ? Math.min(sc.m_complete, sc.m_start + Math.round(elapsed)) : Math.round(elapsed);
  const money = pack ? moneyAt(pack.res.rows, month) : null;
  return { pack, sc, n, plan, at, elapsed, floors, floorsAbove, month, money };
}
function buildPhase() {
  const b = currentBuild();
  return { id: b.at.id, floors: b.floors, floorsAbove: b.floorsAbove };
}
function viewAir() {
  const r = cur();
  if (!r) return "<h2>공사 단계</h2><p class='lead'>먼저 대지 크기가 있어야 합니다.</p>";
  const b = currentBuild();
  const span = Math.max(1, b.n);
  const colors = { earth: "#c4a574", found: "#a8a29e", frame: "#78716c", skin: "#1f4e79", mep: "#0369a1", finish: "#1e7a46", inspect: "#1e3a5f" };
  const rows = b.plan.bars.map((bar, i) => {
    const on = bar.id === b.at.id;
    return '<div class="grow"><span>' + esc(bar.name) + '</span><button type="button" class="gtrack" data-act="build-go" data-at="' + Math.max(bar.start, bar.end - 0.01) + '" aria-label="' + esc(bar.name) + '"><i class="' + (on ? "on" : "") + '" style="left:' + (bar.start / span * 100).toFixed(2) + '%;width:' + Math.max(1.2, bar.months / span * 100).toFixed(2) + '%;background:' + colors[bar.id] + '"></i></button><input type="number" min="0" data-bm="' + i + '" value="' + bar.input + '" aria-label="' + esc(bar.name) + ' 개월"></div>';
  }).join("");
  const miles = b.sc ? TIMELINE_STEPS.map(([k, name]) => b.sc[k] == null ? "" : '<span class="' + (k === "m_start" || k === "m_complete" ? "on" : "") + '">' + esc(name) + " M+" + b.sc[k] + "</span>").join("") : "";
  const money = b.money
    ? '<div class="kpis4"><article class="kpi"><div class="k">이 시점</div><div class="v">M+' + b.month + '</div><div class="s">' + esc(b.at.name) + (b.at.id === "frame" ? " · 골조 " + b.floors + "/" + b.floorsAbove + "층" : "") + "</div></article>"
      + '<article class="kpi"><div class="k">누적 공사비</div><div class="v">' + eokM(b.money.constr) + '</div><div class="s">자금 모델의 공사비 항목 ' + badge("가정") + "</div></article>"
      + '<article class="kpi"><div class="k">누적 대출 인출</div><div class="v">' + eokM(b.money.draw) + '</div><div class="s">그때까지 브릿지·본PF 인출 ' + badge("가정") + "</div></article></div><p class='note' id='buildMoney'></p>"
    : '<p class="warn">토지가가 있어야 공사비와 대출 인출이 계산됩니다. 단계 막대는 공사기간 ' + b.n + '개월 가정으로 그렸습니다.</p>';
  return '<h2>공사 단계</h2><p class="lead">' + LABEL + '. 착공부터 준공까지입니다. 아래 막대는 자금 일정의 착공과 준공 사이에 있습니다.</p>'
    + (miles ? '<div class="miles">' + miles + "</div>" : "")
    + (b.sc ? '<p class="note">착공 M+' + b.sc.m_start + " · 준공 M+" + b.sc.m_complete + " · 공사 " + b.n + "개월. 토지 계약, 잔금·브릿지, 건축허가, 본PF, 영업, 리파이낸싱은 위 눈금입니다.</p>" : "")
    + '<div class="gantt"><div class="grow head"><span>단계</span><span>착공 → 준공</span><span>개월</span></div>' + rows + "</div>"
    + '<p class="note">' + esc(DURATION_NOTE) + (b.plan.matched ? "" : " 지금 입력 합은 " + b.plan.sumInput + "개월, 자금 일정의 공사는 " + b.n + "개월입니다.") + "</p>"
    + '<label>시점 <input id="buildAt" type="range" min="0" max="' + b.n + '" step="1" value="' + Math.round(b.elapsed) + '"> <span id="buildLab">' + esc(b.at.name) + "</span></label>"
    + money
    + '<div id="viewSlot"></div><p class="note">한 손가락으로 돌리고, 두 손가락으로 확대합니다. 골조에서는 층이 올라가고, 외장 다음에 마감이 붙습니다. 층수와 바닥 크기는 바꾸지 않습니다.</p>';
}

function viewMoney() {
  const r = cur();
  const rows = (state.pf?.rows || []).filter((x) => x.altId === r.alt.id);
  const best = state.pf?.best;
  const head = rows.map((x) => {
    const on = state.strategy === x.sid && state.pfAlt === x.altId;
    if (!x.m) return "<tr><th>" + esc(x.label) + "</th><td colspan='5'>" + esc(x.eligibleNote || "계산 안 함") + " " + badge("확인 필요") + "</td></tr>";
    const star = best && best.altId === x.altId && best.sid === x.sid ? " ★" : "";
    return '<tr class="' + (on ? "on" : "") + '"><th><button type="button" class="btn' + (on ? " on" : "") + '" data-act="strategy" data-alt="' + x.altId + '" data-sid="' + x.sid + '">' + esc(x.label + star) + "</button></th><td>" + eokM(x.m.profit) + "</td><td>" + pct(x.m.irr) + "</td><td>" + eokM(x.m.peakFunding) + "</td><td>" + eokM(x.m.equityGap) + "</td><td>" + esc(x.terminal || "") + "</td></tr>";
  }).join("");
  const all = (state.pf?.rows || []).filter((x) => x.m).slice().sort((a, b) => b.m.profit - a.m.profit).slice(0, 8);
  const chart = moneyChart();
  const hop = opRow(r.alt.id);
  const lead = hop && hop.ops ? trioHtml(hop.ops) : "";
  return '<h2>' + esc(r.alt.name) + '</h2>' + lead + '<details><summary>더보기 · 자금표</summary><p class="lead">별표는 매년 손에 남는 돈이 가장 큰 직접 운영입니다. 분양과 운영 후 매각 줄은 비교용입니다. 순이익 칸은 세전입니다. ' + (landIsExample() ? badge("가정") + " 가정값 80억." : "매입가 " + eok(state.fields.landPrice.v) + ".") + "</p>"
    + '<div class="row">분양률 <input id="srate" type="number" step="0.05" min="0" max="1" value="' + state.salesRate + '" style="width:80px"> ' + badge("가정")
    + ' 직영 고정비(백만원/월) <input id="fstay" type="number" value="' + state.fixedStay + '" style="width:80px"> ' + badge("가정")
    + ' 오피스텔 월세(원) <input id="otRent" type="number" value="' + (state.rentExtra.officetel || 0) + '" style="width:110px"> ' + badge("추정") + tip("서울 오피스텔 전용 40㎡ 이하 평균 월세 81.2만원(2026-09, 한국부동산원 인용)에 0.8을 곱한 초기값입니다. 영등포구 실거래가 아닙니다.") + "</div>"
    + '<table class="t"><tr><th>' + esc(r.alt.name) + '</th><th>세전 순이익</th><th>자기자본 IRR</th><th>최대 자금</th><th>추가출자</th><th>끝나는 방식</th></tr>' + (head || "<tr><td colspan='6'>계산 중입니다.</td></tr>") + "</table>"
    + chart
    + '<h3>일정</h3>' + timeline()
    + '<h3>추천가 프로그램 ' + badge("추정") + "</h3>" + rateCard()
    + '<h3>현장 리스크</h3>' + riskBox(r)
    + '<details><summary>다른 대안까지 포함한 상위 안</summary><table class="t"><tr><th>대안</th><th>전략</th><th>순이익</th><th>IRR</th></tr>'
    + all.map((x) => "<tr><td>" + esc(x.altName) + "</td><td>" + esc(x.label) + "</td><td>" + eokM(x.m.profit) + "</td><td>" + pct(x.m.irr) + "</td></tr>").join("")
    + "</table></details>"
    + '<details><summary>민감도와 손익 하한</summary><p class="note">분양률 또는 점유율 3단 × 금리 3단, 공기 0·3·6개월입니다. 전체를 누르면 몇 초 걸릴 수 있습니다.</p><button type="button" class="btn" id="sensBtn">민감도 계산</button><div id="sensBox">' + sensHtml() + "</div></details>"
    + '<details><summary>금융 가정과 근거</summary><p class="note">' + esc(PF_DEFAULTS.note) + "</p><ul class='links'>" + PF_DEFAULTS.sources.map((s) => "<li><a href='" + s.url + "' target='_blank' rel='noopener'>" + esc(s.label) + "</a> " + badge(s.status) + "</li>").join("") + "</ul>"
    + "<p class='note'>중도금은 공정 30% 이후 나누는 규칙을 기본으로 두었습니다. 주택이 아닌 건물에는 그대로 적용되지 않을 수 있어 확인 필요합니다. 설계비 4%+감리 2%는 config의 설계·감리 6%를 나눈 값입니다. 공사기간은 " + FINANCE.buildYears * 12 + "개월(config 공사기간)입니다.</p></details>"
    + '<div class="row"><button type="button" class="btn" id="cfCsv">선택 안 현금흐름 CSV</button></div></details>';
}

function moneyChart() {
  const pack = selectedSolve();
  if (!pack) return "";
  const rows = pack.res.rows;
  const w = 720, h = 160, n = rows.length;
  const nets = rows.map((r) => r.eq_net);
  const max = Math.max(1, ...nets.map(Math.abs));
  let s = '<svg class="chart" viewBox="0 0 ' + w + " " + (h + 28) + '"><text x="8" y="16" font-size="12">월별 자기자본 유입(+)·유출(−) · 단위 백만원</text>';
  nets.forEach((v, i) => {
    const bh = Math.abs(v) / max * (h / 2 - 8);
    const x = 8 + (i * (w - 16)) / n;
    const y = v >= 0 ? h / 2 - bh : h / 2;
    s += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(1, (w - 16) / n - 0.4).toFixed(1) + '" height="' + bh.toFixed(1) + '" fill="' + (v >= 0 ? "#1f4e79" : "#b91c1c") + '"/>';
  });
  return s + "</svg>";
}
function selectedSolve() {
  if (!state.pf) return null;
  const r = state.results.find((x) => x.alt.id === (state.pfAlt || state.selected)) || cur();
  const sid = state.strategy || state.pf.best?.sid;
  const list = configsFor(siteObj(), r, { ...pfUi(), rentWon: state.rentExtra[r.alt.id] || 0 });
  const st = list.find((x) => x.sid === sid && x.eligible) || list.find((x) => x.eligible);
  if (!st) return null;
  if (state.salesRate) st.cfg.sales.sales_rate = +state.salesRate;
  const res = solve(st.cfg);
  return { st, res, m: metrics(st.cfg, res) };
}
function timeline() {
  const pack = selectedSolve();
  if (!pack) return '<p class="note">토지가가 있으면 일정이 나옵니다.</p>';
  const sc = pack.res.sc;
  return '<div class="tl">' + TIMELINE_STEPS.map(([k, name]) => sc[k] == null ? "" : '<div class="st"><strong>M+' + sc[k] + '</strong><div class="b"></div><span>' + name + "</span></div>").join("") + "</div><p class='note'>이번 달 단계: " + esc(stageLabel(Math.min(sc.m_end, sc.m_complete), sc, pack.st.mode)) + " 흐름의 한 지점입니다. 기간은 입력 가정입니다.</p>";
}
function rateCard() {
  const seasons = [["winter", "겨울(12–2)", "추정"], ["spring", "봄", "가정"], ["summer", "여름", "가정"], ["fall", "가을", "가정"]];
  const body = seasons.map(([k, name, st]) => {
    const d = state.rate[k];
    return "<tr><th>" + name + " " + badge(st) + "</th>" + ["monThu", "fri", "sat", "sun"].map((day) => '<td><input type="number" data-rate="' + k + "." + day + '" value="' + d[day] + '"></td>').join("") + "<td>" + Math.round(weeklyAdr(d)).toLocaleString("ko-KR") + "</td></tr>";
  }).join("");
  return '<p class="note">' + esc(RATE_CARD_SEED.note) + " 네 계절 평균 ADR " + Math.round(blendedAdr(state.rate)).toLocaleString("ko-KR") + "원. 시드: " + esc(HOTEL_SEED.source) + "</p>"
    + '<table class="t"><tr><th>계절</th><th>월–목</th><th>금</th><th>토</th><th>일</th><th>요일 가중</th></tr>' + body + "</table>"
    + '<div class="row">운영 점유율(비우면 대안 기본값) <input id="occ" type="number" step="0.01" placeholder="0.75" value="' + (state.hotelOcc ?? "") + '" style="width:90px"> ' + badge("가정") + "</div>";
}
function riskBox(r) {
  const rk = scoreRisk(r);
  const q = civilDelta(r);
  return '<div class="grid2"><div class="panel"><div class="score ' + rk.grade + '">' + rk.score + '</div><div>' + rk.grade + ' ' + badge("가정") + '</div><ul>' + rk.notes.map((n) => "<li>" + esc(n) + "</li>").join("") + '</ul></div>'
    + '<div><div class="row">터파기 깊이(m) <input id="depth" type="number" step="0.1" value="' + state.risk.depth + '" style="width:80px"> 인접 거리(m) <input id="adj" type="number" step="0.1" placeholder="모름" value="' + esc(state.risk.adjacent) + '" style="width:80px"> 공기 지연(월) <input id="delay" type="number" value="' + state.risk.delay + '" style="width:70px"></div>'
    + '<p class="note">점수 구간(깊이 4m·8m, 인접 2m·4m, 도로 4m·6m, 지연 3·6개월)은 점검용 가정입니다. 법규 기준이 아닙니다. ' + esc(MEP_PLAN.note) + "</p>"
    + (q.q ? '<div class="row">터파기 단가(원/㎥) <input id="exP" type="number" value="' + state.excavPrice + '" style="width:110px"> 흙막이 단가(원/㎡) <input id="shP" type="number" value="' + state.shorePrice + '" style="width:110px"></div><label><input type="checkbox" id="civilOn"' + (state.civilApply ? " checked" : "") + "> 물량식 토목이 비중과 다르면 차액을 자금 모델에 반영</label><p class='note'>물량식 " + eok(q.qtyCost) + " / 비중 " + eok(q.share) + ". 단가가 0이면 비중법을 유지합니다.</p>" : "")
    + "</div></div>";
}
function scoreRisk(r) {
  let score = 0;
  const notes = [];
  const depth = +state.risk.depth || 0;
  if (depth >= 8) { score += 30; notes.push("터파기 " + depth + "m. 흙막이 비용과 공기가 커질 수 있습니다."); }
  else if (depth >= 4) { score += 18; notes.push("지하 깊이 " + depth + "m 가정. 인접 건물과 매설물을 확인하세요."); }
  else if (depth > 0) { score += 8; notes.push("얕은 터파기입니다."); }
  else notes.push("지하층을 두지 않았습니다. 설비 실은 1층에 두기 어렵으면 도면에서 빠질 수 있습니다.");
  const adj = state.risk.adjacent === "" ? null : +state.risk.adjacent;
  if (adj == null || Number.isNaN(adj)) { score += 20; notes.push("인접 건물 거리가 비어 있습니다."); }
  else if (adj < 2) { score += 25; notes.push("인접 거리 " + adj + "m. 흙막이·소음을 확인하세요."); }
  else if (adj < 4) { score += 12; notes.push("인접 거리가 짧습니다."); }
  const road = +state.fields.roadWidth.v;
  if (!(road > 0)) { score += 10; notes.push("도로 폭이 없습니다."); }
  else if (road < 4) { score += 22; notes.push("도로 " + road + "m. 공사 차량 진출입을 확인하세요."); }
  else if (road < 6) { score += 12; notes.push("도로 폭이 6m보다 좁습니다. 상태 " + state.fields.roadWidth.s + "."); }
  else notes.push("앞 도로 " + road + "m (" + state.fields.roadWidth.s + ").");
  const delay = +state.risk.delay || 0;
  const allow = Math.max(6, Math.ceil(0.2 * FINANCE.buildYears * 12));
  if (delay >= 6) { score += 28; notes.push("공기 " + delay + "개월 지연. 책임준공 여유 " + allow + "개월과 겹치는지 확인이 필요합니다."); }
  else if (delay >= 3) { score += 14; notes.push("공기 지연은 이자 비용을 늘립니다. 자금 모델에 이 지연을 넣었습니다."); }
  else notes.push("공기 지연을 넣지 않았습니다.");
  if (r && r.parking.supply < r.parking.need) { score += 15; notes.push("주차 " + r.parking.supply + "대 / 법정 계산 " + r.parking.need + "대."); }
  return { score: Math.min(100, score), grade: score >= 60 ? "높음" : score >= 30 ? "중간" : "낮음", notes };
}
function sensHtml() {
  if (!state.sens) return "";
  return '<table class="t"><tr><th>구분</th><th>값</th><th>금리</th><th>IRR</th><th>순이익</th></tr>' + state.sens.map((s) => "<tr><td>" + esc(s.kind) + "</td><td>" + s.b + "</td><td>" + (s.bp > 0 ? "+" : "") + s.bp + "bp</td><td>" + pct(s.irr) + "</td><td>" + eokM(s.profit) + (s.debtEnd > 0.5 || s.gap > 0.5 ? " ⚠" : "") + "</td></tr>").join("") + "</table>";
}

function viewLook() {
  const pack = basisPack();
  const r = pack.r;
  if (!r) return "<h2>모습</h2><p class=\"lead\">먼저 대지 크기가 있어야 기준을 정할 수 있습니다.</p>";
  const flow = state.lookFlow;
  const nav = [1, 2, 3, 4].map((n) => {
    const name = ["기준", "참고 그림", "입히기", "비교"][n - 1];
    const locked = (n > 1 && !state.basisOk) || (n > 2 && !state.lookOn && n > 2 && !(state.lookId || state.lookCustom));
    return '<button type="button" class="btn' + (flow === n ? " on" : "") + '" data-act="look-go" data-n="' + n + '"' + (n > 1 && !state.basisOk ? " disabled" : "") + ">" + n + ". " + name + "</button>";
  }).join("");
  const sunNote = pack.zone && pack.zone.residential ? "정북 일조 사선을 이 계산에 넣습니다. 수치는 설정값입니다." : "이 용도지역은 정북 일조를 이 계산에서 적용하지 않습니다.";
  let body = "";
  if (flow === 1) {
    const drawNote = state.basisMode === "sampleDrawing"
      ? '<p class="warn">샘플 도면은 지상 10층, 용적률 산정 연면적 1,465.33㎡, 객실 53입니다. 지금 만든 모형은 ' + r.floorsAbove + "층, " + r.unitCount + "실, 높이 " + n1(r.height) + 'm입니다. 숫자가 달라도 도면과 3D는 계산 결과를 유지합니다.</p>'
      : "";
    const fileNote = state.basisFileName
      ? '<p class="warn">올린 파일 ' + esc(state.basisFileName) + " 에서 치수를 읽지 않았습니다. 크기와 법규 숫자는 아래 계산을 기준으로 둡니다.</p>"
      : "";
    body = '<h2>1. 기준을 먼저 정합니다</h2><p class="lead">' + LABEL + '. 참고 그림보다 먼저, 법규와 크기를 고정합니다.</p>'
      + '<table class="t"><tr><th>항목</th><th>지금 기준</th></tr>'
      + "<tr><td>대지</td><td>" + esc(pack.site.address || "주소 없음") + " · " + n1(pack.site.area) + "㎡ · 접도 " + n1(pack.site.frontage) + "m " + badge(state.fields.frontage.s) + "</td></tr>"
      + "<tr><td>용도지역</td><td>" + esc(pack.site.zone) + " " + badge(state.fields.zone.s) + "</td></tr>"
      + "<tr><td>건폐율</td><td>한도 " + r.bcr + "% · 계획 " + n1(r.bcrUsed) + "%</td></tr>"
      + "<tr><td>용적률</td><td>한도 " + r.far + "% · 계획 " + n1(r.farUsed) + "% · 연면적 " + n1(r.gfaTotal) + "㎡</td></tr>"
      + "<tr><td>일조</td><td>" + sunNote + "</td></tr>"
      + "<tr><td>주차</td><td>계산 " + r.parking.need + "대 · 계획 " + r.parking.supply + "대</td></tr>"
      + "<tr><td>매스</td><td>바닥 " + n1(r.footprint) + "㎡ · " + r.floorsAbove + "층 · 높이 " + n1(r.height) + "m · " + r.unitCount + (r.alt.use === "숙박" ? "실" : "세대") + "</td></tr>"
      + "</table>"
      + '<div class="row"><label><input type="radio" name="basisMode" value="calc"' + (state.basisMode === "calc" ? " checked" : "") + "> 이 계산을 기준으로</label>"
      + (state.preset === "dangsan" ? '<label><input type="radio" name="basisMode" value="sampleDrawing"' + (state.basisMode === "sampleDrawing" ? " checked" : "") + "> 샘플에 들어 있는 도면 수치를 옆에 두기</label>" : "")
      + "</div>"
      + '<div class="row"><label>가진 도면이 있으면 올리기 <input id="basisFile" type="file" accept="image/*,.pdf,.dxf"></label>'
      + (state.basisFileName ? '<span class="note">' + esc(state.basisFileName) + "</span>" : "") + "</div>"
      + drawNote + fileNote
      + '<p class="note">올린 도면은 이 기기에만 잠깐 둡니다. 파일 안의 숫자를 자동으로 읽지는 않습니다.</p>'
      + '<button type="button" class="btn primary" id="basisNext">이 기준으로 다음</button>';
  } else if (flow === 2) {
    const cards = LOOKS.map((look) => '<button type="button" class="look-card' + (state.lookId === look.id && !state.lookCustom ? " on" : "") + '" data-act="pick-look" data-id="' + look.id + '">'
      + '<img alt="생성된 참고 이미지 ' + esc(look.name) + '" src="' + look.image + '">'
      + '<b>' + esc(look.name) + '</b><span class="badge as">생성된 참고 이미지</span>'
      + '<span class="note">' + esc(look.mood) + " · 실제 건물 사진이 아닙니다.</span>"
      + (look.floorNote ? '<span class="warn">' + esc(look.floorNote) + "</span>" : '<span class="note">1층 로비를 포함해 8단으로 보여, 기준 층수와 같습니다.</span>')
      + "</button>").join("");
    const upload = state.lookCustom
      ? '<div class="look-card on"><img alt="올린 참고 그림" src="' + state.lookCustom.src + '"><b>올린 그림</b><span class="note">색만 추정했습니다. 형태와 층수는 읽지 않았습니다.</span></div>'
      : "";
    body = '<h2>2. 참고 그림을 고릅니다</h2><p class="lead">' + LABEL + '. 세 장은 당산동2가 11-5 가족호텔용으로 만들어 둔 생성 참고 이미지입니다. 실제 건물 사진이 아닙니다. 바닥 크기와 법규 숫자, 그리고 모형 층수 ' + r.floorsAbove + '층은 그림이 바꾸지 않습니다.</p>'
      + '<div class="look-grid">' + cards + "</div>"
      + '<div class="row"><label>내 참고 그림 올리기 <input id="refFile" type="file" accept="image/*"></label></div>'
      + (upload ? '<div class="look-grid">' + upload + "</div>" : "")
      + '<details class="panel"><summary>나중에 그림을 만들 자리</summary><p class="note">' + esc(GEN_PLACEHOLDER) + '</p>'
      + '<div class="row">생성 키 <input id="genKey" type="password" autocomplete="off" placeholder="' + (localStorage.getItem("imageGenKey") ? "저장됨" : "넣지 않아도 됩니다") + '"><button type="button" class="btn" id="genLooks">만들어 보기</button></div>'
      + (state.genNote ? '<p class="warn">' + esc(state.genNote) + "</p>" : "") + "</details>"
      + '<button type="button" class="btn primary" id="lookNext">이 그림으로 입히기</button>';
  } else if (flow === 3) {
    const look = activeLook();
    body = '<h2>3. 고른 모습을 입힙니다</h2><p class="lead">' + esc(look ? look.name : "") + '의 외벽 결, 창틀 톤, 빛의 분위기를 옮깁니다. 층수 ' + r.floorsAbove + "층, 높이 " + n1(r.height) + "m, 바닥 " + n1(r.footprint) + '㎡, 실 배치는 기준 그대로입니다.</p>'
      + (state.lookCustom ? '<p class="warn">올린 그림의 층수·형태가 기준과 달라도, 도면과 3D는 기준을 유지합니다. 그림에서 읽은 것은 색뿐입니다.</p>' : "")
      + '<label>따뜻함 <input id="lookWarm" type="range" min="-1" max="1" step="0.1" value="' + state.lookWarm + '"></label>'
      + '<div class="compare"><div class="plan" id="lookSheet"></div><div id="viewSlot"></div></div>'
      + '<p class="note">' + LABEL + '. 왼쪽은 같은 치수의 단면 색, 오른쪽은 3D입니다.</p>'
      + '<button type="button" class="btn primary" id="toCompare">나란히 비교</button>';
  } else {
    const look = state.lookCustom || LOOKS.find((l) => l.id === state.lookId);
    const ref = look && look.uploaded && look.src
      ? '<img alt="올린 참고 그림" src="' + look.src + '">'
      : '<img alt="생성된 참고 이미지 ' + esc(look ? look.name : "") + '" src="' + (look && look.image ? look.image : "") + '">';
    const floorLine = look && look.floorsSeen && look.floorsSeen !== r.floorsAbove
      ? "이 그림은 1층 로비를 넣어 세면 " + look.floorsSeen + "단으로 보입니다. 기준은 " + r.floorsAbove + "층입니다. 모형과 도면은 " + r.floorsAbove + "층을 유지하고, 그림에 맞춰 층수를 바꾸지 않습니다."
      : (look && look.uploaded
        ? "올린 그림의 층 단은 세지 않습니다. 모형은 기준 " + r.floorsAbove + "층을 유지합니다."
        : "이 그림은 1층 로비를 넣어 세면 " + r.floorsAbove + "단으로, 기준 층수와 같습니다. 치수는 그림이 아니라 기준을 따릅니다.");
    const diffs = [
      "층수 " + r.floorsAbove + "층, 높이 " + n1(r.height) + "m, 바닥 " + n1(r.footprint) + "㎡, " + r.unitCount + (r.alt.use === "숙박" ? "실" : "세대") + " 는 1단계 기준 그대로입니다.",
      floorLine,
      "외벽 결, 창틀, 1층 유리, 캐노피, 층 띠, 파라펫은 고른 그림의 형태로 넣었습니다. 층수 " + r.floorsAbove + "층, 높이 " + n1(r.height) + "m, 바닥 " + n1(r.footprint) + "㎡, " + r.unitCount + "실은 기준 그대로입니다.",
      look && look.facade ? "반영: " + look.facade.applied.join(", ") + "." : "",
      look && look.facade ? "반영하지 않음: " + look.facade.skipped.join(", ") + "." : "",
      "그림 속 이웃 건물, 나무, 도로, 실내 가구는 넣지 않았습니다.",
      state.basisMode === "sampleDrawing" ? "샘플 도면의 10층·53실과 이 모형의 " + r.floorsAbove + "층·" + r.unitCount + "실이 다릅니다. 만든 결과물은 계산 쪽을 유지합니다." : "",
    ].filter(Boolean);
    body = '<h2>4. 기준 결과와 참고 그림을 나란히 봅니다</h2><p class="lead">' + LABEL + '.</p>'
      + '<div class="compare"><figure class="panel"><figcaption>고른 참고' + (look && look.uploaded ? "" : " · 생성된 참고 이미지") + '</figcaption>' + ref + '</figure><div><div id="viewSlot"></div></div></div>'
      + "<ul>" + diffs.map((d) => "<li>" + esc(d) + "</li>").join("") + "</ul>"
      + '<div class="row"><button type="button" class="btn" data-act="look-go" data-n="2">다른 그림 고르기</button><button type="button" class="btn" data-act="look-go" data-n="3">색 다시 맞추기</button></div>';
  }
  return '<div class="row">' + nav + "</div>" + body;
}

function viewPlan() {
  const r = cur();
  const floors = r.floors.map((f, i) => '<option value="' + (i + 1) + '"' + (i + 1 === state.floor ? " selected" : "") + ">" + esc(f.name) + (f.layout ? " (" + f.layout.units.length + (r.alt.use === "숙박" ? "실" : "세대") + ")" : "") + "</option>").join("");
  const sheets = [["plan", "평면도"], ["site", "배치도"], ["section", "단면도"], ["basement", "지하층"], ["roof", "옥상"]];
  return '<h2>도면 ' + esc(r.alt.name) + '</h2><p class="lead">' + LABEL + '. 벽 두께, 문·창, 계단·엘리베이터, 치수, 축, 방위, 스케일바를 넣었습니다. 설비·토목은 자리 표시이며 법정 최소 면적이 아닙니다.' + (state.lookOn ? " 색은 고른 참고 모습을 따릅니다. 치수와 층수는 그대로입니다." : "") + "</p>"
    + '<div class="row">' + sheets.map(([id, name]) => '<button type="button" class="btn' + (state.sheet === id ? " on" : "") + '" data-act="sheet" data-sheet="' + id + '">' + name + "</button>").join("")
    + (state.sheet === "plan" ? '<select id="floorSel">' + floors + "</select>" : "")
    + '</div><div class="checks"><label><input type="checkbox" id="lyMep"' + (state.layers.mep ? " checked" : "") + "> 전기·기계·소방</label><label><input type=\"checkbox\" id=\"lyCiv\"" + (state.layers.civil ? " checked" : "") + "> 토목·오수·우수·램프</label></div>"
    + '<div class="row"><button type="button" class="btn" id="dxfBtn">이 도면 DXF</button><button type="button" class="btn" id="dxfAllBtn">전층+배치+단면 DXF</button><button type="button" class="btn" id="svgBtn">SVG</button><button type="button" class="btn" id="pdfBtn">PDF(인쇄)</button><button type="button" class="btn" id="ifcBtn">IFC</button></div>'
    + '<div class="plan" id="sheet"></div>';
}

function view3d() {
  const floors = (cur()?.floors || []).map((f) => '<option value="' + f.level + '"' + (state.isolate == f.level ? " selected" : "") + ">" + esc(f.name) + "</option>").join("");
  const disc = (id, label) => '<label><input type="checkbox" data-disc="' + id + '"' + (state.disciplines[id] ? " checked" : "") + "> " + label + "</label>";
  const ctx = state.sceneMode === "context";
  const real = ctx && state.surround?.ok;
  const lead = ctx
    ? (real
      ? "계획 모형을 조회된 좌표에 두었습니다. 배치 방향은 동서·남북에 맞춘 가정입니다. 해는 그 위도·경도와 날짜로 계산하며 일조 규제 값이 아닙니다. 바닥은 평면입니다."
      : "키가 없으면 실건물·위성·도로를 부르지 않습니다. 보이는 인접 블록은 위치 미확인이며 예시 데이터가 아닙니다.")
    : "단독 모형입니다. 층을 끌어 올리고, 단면을 자르고, 해를 켜면 그림자가 납니다. 이 해의 위치는 시각용 가정이며 일조 계산이 아닙니다.";
  const srcRows = CONTEXT_SOURCES.map((s) => "<tr><td>" + esc(s.name) + "</td><td class='note'><a href='" + s.url + "' target='_blank' rel='noopener'>출처</a><br>" + esc(s.endpoint) + "</td><td>" + esc(s.key) + "</td><td class='note'>" + esc(s.note) + "</td></tr>").join("");
  const saved = (k) => localStorage.getItem(k) ? "저장됨" : "본인 키";
  const roadLinks = real
    ? '<p><a href="https://map.kakao.com/link/roadview/' + state.surround.lat + "," + state.surround.lon + '" target="_blank" rel="noopener">카카오맵 로드뷰 새 창</a> · <a href="https://map.naver.com/p/search/' + encodeURIComponent(state.fields.address?.v || "") + '" target="_blank" rel="noopener">네이버 지도에서 주소 검색</a></p>'
    : "";
  return '<h2>3D</h2><p class="lead">' + LABEL + '. ' + lead + '</p>'
    + '<div class="row"><button type="button" class="btn' + (state.sceneMode === "model" ? " on" : "") + '" data-act="scene" data-mode="model">단독 모형</button>'
    + '<button type="button" class="btn' + (ctx ? " on" : "") + '" data-act="scene" data-mode="context">주변 입지</button></div>'
    + '<div class="row"><label>층 간격 <input id="explode" type="range" min="0" max="6" step="0.1" value="' + state.explode + '"></label>'
    + '<label>단면 <input id="section" type="range" min="0.25" max="1" step="0.01" value="' + state.section + '"></label>'
    + (ctx ? '<label>날짜 <input id="sunDate" type="date" value="' + esc(state.sunDate) + '"></label>' : "")
    + '<label>시각 <input id="sunHour" type="range" min="8" max="17" step="1" value="' + state.sunHour + '"> <span id="sunHourLab">' + state.sunHour + '시</span></label>'
    + '<label><input type="checkbox" id="sun"' + (state.sun ? " checked" : "") + "> 해·그림자</label>"
    + '<label><input type="checkbox" id="rooms"' + (state.showRooms ? " checked" : "") + "> 가구</label>"
    + '<label>층만 <select id="isolate"><option value="0">전체</option>' + floors + "</select></label></div>"
    + '<div class="checks">' + disc("arch", "건축") + disc("mech", "기계") + disc("elec", "전기") + disc("fire", "소방") + disc("civil", "토목") + "</div>"
    + (ctx ? '<div class="row">브이월드 키 <input id="vkey3" type="password" autocomplete="off" placeholder="' + saved("vworldKey") + '" style="width:160px"> 도메인 <input id="vdomain3" placeholder="' + esc(localStorage.getItem("vworldDomain") || "등록 도메인") + '" style="width:140px">'
      + ' 카카오 JS 키 <input id="kakaoKey" type="password" autocomplete="off" placeholder="' + saved("kakaoJsKey") + '" style="width:140px">'
      + ' 네이버 키 <input id="naverKey" type="password" autocomplete="off" placeholder="' + saved("naverKeyId") + '" style="width:140px">'
      + '<button type="button" class="btn primary" id="loadSurround">주변 불러오기</button></div>'
      + '<p class="note" id="ctxNote">' + esc(state.contextNote || "키는 이 브라우저에만 저장됩니다.") + "</p>" : "")
    + '<div class="' + (ctx ? "context-split" : "") + '"><div><div id="viewSlot"></div><p class="note">한 손가락으로 돌리고, 두 손가락으로 확대합니다. 빨간 면은 최고높이입니다. 연두 사각형은 계획에 쓴 직사각형 대지(전면 폭은 가정일 수 있음)입니다.</p></div>'
    + (ctx ? '<aside class="roadpane"><h3>거리 비교</h3><p class="note">카카오 로드뷰 또는 네이버 거리뷰의 공식 뷰어만 옆에 둡니다. 사진을 내려받거나 저장·자르기·합성하지 않습니다.</p><div class="roadhost" id="roadHost"></div>' + roadLinks + '</aside>' : "")
    + '</div>'
    + (ctx ? '<h3>쓰는 자료</h3><table class="t"><tr><th>자료</th><th>주소</th><th>키</th><th>이 화면에서</th></tr>' + srcRows + '</table>' : "");
}

function viewReport() {
  const r = cur();
  const site = siteObj();
  const img = snapshot();
  const plan = toSVG(sheetPrimitives(r, site, "plan", { floorIndex: Math.max(0, r.floors.findIndex((f) => f.layout)), basementDepth: 0 }), null, { scale: 14, look: activeLook() });
  const best = state.pf?.best;
  const rk = scoreRisk(r);
  const act = state.preset === "dangsan" ? actualBlock() : "";
  return '<h2>보고서</h2><div class="row noprint"><button type="button" class="btn primary" id="repPdf">PDF로 저장(인쇄)</button><button type="button" class="btn" id="packBtn">건축사 검토 패키지</button><button type="button" class="btn" id="mailBtn">검토 요청 메일 초안</button></div>'
    + '<p class="note noprint">메일의 architect@example.com 은 자리표시자입니다. 실제 건축사 주소로 바꾸세요. 패키지에는 DXF·IFC·SVG·요약이 들어 있고, PDF는 인쇄로 저장합니다.</p>'
    + '<article class="rep" id="report">'
    + '<header class="row" style="justify-content:space-between"><strong>토지 사업성 검토</strong><span class="stamp">' + LABEL + "</span></header>"
    + "<p>" + esc(site.address) + " · " + esc(site.zone) + " · 대지 " + n1(site.area) + "㎡ · 최고높이 " + (site.heightLimit || "없음") + "m</p>"
    + "<h3>고른 안: " + esc(r.alt.name) + "</h3><p>" + r.floorsAbove + "개 층, 높이 " + n1(r.height) + "m, 연면적 " + n1(r.gfaTotal) + "㎡, " + r.unitCount + (r.alt.use === "숙박" ? "실" : "세대") + ". " + esc(r.revDetail) + "</p>"
    + (best ? "<p>자금 모델 추천: " + esc(best.altName) + " / " + esc(best.label) + " · 순이익 " + eokM(best.m.profit) + " · IRR " + pct(best.m.irr) + (state.pf.example ? " · 토지가는 예시 가정" : "") + "</p>" : "")
    + '<div class="grid2"><div>' + plan + '</div><div>' + (img ? '<img alt="3D" src="' + img + '" style="width:100%">' : "") + "</div></div>"
    + costTable(r)
    + "<h3>리스크 점수 " + rk.score + " (" + rk.grade + ", 가정)</h3><ul>" + rk.notes.map((n) => "<li>" + esc(n) + "</li>").join("") + "</ul>"
    + act
    + '<p class="note">' + VERSION + " · " + new Date().toLocaleDateString("ko-KR") + " · " + LABEL + " · 인허가·실시설계·구조 검토는 포함하지 않습니다.</p></article>";
}

function actualBlock() {
  const h = state.results.find((r) => r.alt.id === "hotel");
  if (!h) return "";
  const A = ACTUAL_HOTEL;
  const row = (k, sim, act, note) => "<tr><th>" + k + "</th><td>" + sim + "</td><td>" + act + "</td><td class='note'>" + note + "</td></tr>";
  return "<h3>실제 준공 도면과 비교 (당산동2가 11-5)</h3><table class='t'><tr><th>항목</th><th>이 화면의 가족호텔안</th><th>사용승인 예정도면</th><th></th></tr>"
    + row("용적률 산정 연면적", n1(h.gfaTotal) + "㎡", A.farArea + "㎡", "도면 1,465.33㎡와 나란히 봅니다.")
    + row("객실", h.unitCount + "실", A.rooms + "실", A.roomsNote)
    + row("층수", h.floorsAbove + "개 층", A.floors, "실제는 기준층을 줄여 층을 더 쌓았습니다.")
    + row("건축면적", n1(h.footprint) + "㎡ / " + n1(h.bcrUsed) + "%", A.buildingArea + "㎡ / " + A.bcr + "%", "이 화면은 건폐율 한도까지 채웁니다.")
    + row("높이", n1(h.height) + "m", A.height, "제한 31.09m")
    + "</table><p class='note'>" + esc(A.src) + "</p>";
}

function download(data, name, type) {
  const blob = data instanceof Uint8Array ? new Blob([data], { type }) : new Blob([data], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
}
function fname(ext) {
  const r = cur();
  return "landsim_" + state.preset + "_" + r.alt.id + "_" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + "." + ext;
}
function currentSheet() {
  return sheetPrimitives(cur(), siteObj(), state.sheet, { floorIndex: state.floor - 1, basementDepth: +state.risk.depth || 0 });
}
function summaryText() {
  const r = cur();
  const site = siteObj();
  const best = state.pf?.best;
  const lines = [
    LABEL,
    site.address + " / " + site.zone + " / 대지 " + site.area + "㎡",
    "선택 안: " + r.alt.name + " / 연면적 " + r.gfaTotal + "㎡ / " + r.unitCount + " / 높이 " + r.height + "m",
    best ? "자금 모델 추천: " + best.altName + " / " + best.label + " / 순이익 " + Math.round(best.m.profit) + "백만원 / IRR " + pct(best.m.irr) : "자금 모델 없음",
    landIsExample() ? "토지가 " + landMillion() + "백만원은 예시 가정이며 실제 매입가가 아닙니다." : "매입가 " + site.landPrice + "원",
    "공사비 공종 비중은 가정. 설비·토목 도면은 계획 자리이며 설계도서가 아닙니다.",
    VERSION,
  ];
  return lines.join("\n");
}

function siteReady() {
  const f = state.fields;
  return f && +f.area?.v > 0 && +f.frontage?.v > 0 && f.zone?.v;
}
function parcelFilters() {
  const dong = (DONGS[state.parcelUi.lawd] || []).find((d) => d.code === state.parcelUi.dong);
  return {
    lawd: state.parcelUi.lawd,
    dongCode: state.parcelUi.dong,
    umd: dong ? dong.name : "",
    jimok: (state.parcelUi.jimok || "").trim(),
    areaMin: state.parcelUi.areaMin,
    areaMax: state.parcelUi.areaMax,
    zone: state.parcelUi.zone,
    from: state.parcelUi.from,
    to: state.parcelUi.to,
  };
}
function readParcelForm() {
  const g = (id) => document.getElementById(id);
  if (!g("lawd")) return;
  state.parcelUi.lawd = g("lawd").value;
  state.parcelUi.dong = g("dong").value;
  state.parcelUi.jimok = g("jimok").value;
  state.parcelUi.areaMin = g("amin").value;
  state.parcelUi.areaMax = g("amax").value;
  state.parcelUi.zone = g("zfilter").value;
  state.parcelUi.from = g("dfrom").value;
  state.parcelUi.to = g("dto").value;
  const key = g("dataKey").value.trim();
  const vk = g("vkey2").value.trim();
  const domain = g("vdomain2").value.trim();
  if (key) localStorage.setItem("dataGoKrKey", key);
  if (vk) localStorage.setItem("vworldKey", vk);
  if (domain) localStorage.setItem("vworldDomain", domain);
}
async function refreshParcels() {
  readParcelForm();
  state.parcelUi.msg = "조회 중…";
  if (state.step === "list") paintPanel();
  try {
    const out = await collect(parcelFilters(), {
      dataKey: localStorage.getItem("dataGoKrKey") || "",
      vkey: localStorage.getItem("vworldKey") || "",
      domain: localStorage.getItem("vworldDomain") || "",
    });
    const merged = upsertParcels(state.parcels, out.incoming);
    state.parcels = merged.list;
    saveParcels(state.parcels);
    state.parcelUi.msg = out.messages.join(" ") + " 새로 " + merged.added + "건, 목록 " + state.parcels.length + "건.";
  } catch (err) {
    state.parcelUi.msg = "조회 실패: " + err.message + " 값은 바꾸지 않았습니다.";
  }
  if (state.step === "list") paintPanel();
}
function openParcel(id) {
  const p = state.parcels.find((x) => x.id === id);
  if (!p) return;
  loadPreset("blank");
  for (const k of ["address", "area", "zone", "landPrice", "heightLimit", "frontage", "roadWidth", "northIsRear", "officialPrice"]) {
    const f = p[k];
    if (!f) continue;
    if (k === "zone" && f.v && !ZONES[f.v]) {
      state.fields.zone = { v: "", s: "확인 필요", src: "받은 용도지역 '" + f.v + "' 이 화면 목록에 없습니다." };
      continue;
    }
    if (f.v === "" || f.v == null) state.fields[k] = { v: f.v, s: f.s || "확인 필요", src: f.src || "" };
    else state.fields[k] = { v: f.v, s: f.s, src: f.src };
  }
  state.userPicked = true;
  state.extra = (p.kind === "예시 데이터" ? "예시 데이터에서 불러왔습니다. 실거래가 아닙니다. " : "실거래 목록에서 불러왔습니다. ") + (p.landUsePlan?.v ? "토지이용계획: " + p.landUsePlan.v : "");
  state.step = +state.fields.frontage.v > 0 && ZONES[state.fields.zone.v] ? "cmp" : "site";
  recompute();
}
let parcelTimer = 0;
function armParcelTimer() {
  clearInterval(parcelTimer);
  if (!state.parcelUi.auto) return;
  parcelTimer = setInterval(() => { refreshParcels(); }, 10 * 60 * 1000);
}
function recompute() {
  if (!siteReady()) { state.results = []; state.pf = null; paint(); return; }
  state.results = ALTERNATIVES.map((a) => evaluate(siteObj(), a));
  if (!state.results.some((r) => r.alt.id === state.selected)) state.selected = state.results[0].alt.id;
  schedulePf();
  paint();
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-act]");
  if (!t) return;
  const act = t.dataset.act;
  if (act === "step") { state.step = t.dataset.step; paint(); }
  if (act === "scene") { state.sceneMode = t.dataset.mode; state.camLock = false; paint(); }
  if (act === "look-go") {
    const n = +t.dataset.n;
    if (n > 1 && !state.basisOk) return;
    if (n >= 3) state.lookOn = true;
    state.lookFlow = n;
    state.camLock = false;
    paint();
  }
  if (act === "build-go") { state.buildAt = +t.dataset.at; state.camLock = true; paint(); }
  if (act === "compare-look") {
    state.basisOk = true;
    state.lookOn = true;
    if (!state.lookId) state.lookId = "brick";
    state.lookFlow = 4;
    state.step = "look";
    state.camLock = false;
    paint();
  }
  if (act === "pick-look") {
    state.lookId = t.dataset.id;
    state.lookCustom = null;
    state.lookOn = true;
    state.camLock = false;
    if (state.step === "view" || state.step === "3d") { paint(); }
    else if (state.step === "look") paintPanel();
  }
  if (act === "use-parcel") openParcel(t.dataset.id);
  if (act === "drop-parcel") {
    state.parcels = state.parcels.filter((p) => p.id !== t.dataset.id);
    saveParcels(state.parcels);
    if (state.step === "list") paintPanel();
  }
  if (act === "alt") { state.userPicked = true; state.selected = t.dataset.alt; state.pfAlt = t.dataset.alt; state.strategy = "operate_direct"; state.floor = 2; state.sens = null; paint(); }
  if (act === "strategy") { state.strategy = t.dataset.sid; state.pfAlt = t.dataset.alt; state.selected = t.dataset.alt; if (state.step === "money") paintPanel(); paintDash(); }
  if (act === "sheet") { state.sheet = t.dataset.sheet; paintPanel(); }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.dataset.k) {
    const k = t.dataset.k;
    state.fields[k].v = t.type === "checkbox" ? t.checked : t.type === "number" ? +t.value : t.value;
    if (String(state.fields[k].s).endsWith("확인") || String(state.fields[k].s).startsWith("확인됨")) state.fields[k].s = "확인 필요";
    state.fields[k].src = "사용자 수정값";
    recompute();
  } else if (t.dataset.s) { state.fields[t.dataset.s].s = t.value; paint(); }
  else if (t.dataset.e) {
    state.econ[t.dataset.e] = +t.value;
    if (t.dataset.e.endsWith("_price") || t.dataset.e.endsWith("_rent") || t.dataset.e === "hotel_adr") {
      const id = t.dataset.e.split("_")[0];
      const alt = ALTERNATIVES.find((a) => a.id === id);
      if (alt && alt.revenue.mode === "sale" && t.dataset.e.endsWith("_price")) { /* price override read in evaluate via econ */ }
    }
    recompute();
  } else if (t.dataset.rate) {
    const [season, day] = t.dataset.rate.split(".");
    state.rate[season][day] = +t.value;
    recompute();
  } else if (t.dataset.disc) {
    state.disciplines[t.dataset.disc] = t.checked;
    show3d(true);
  } else if (t.id === "presetSel") { loadPreset(t.value); recompute(); }
  else if (t.id === "cidx") { state.costIndex = +t.value || COST_INDEX.value; recompute(); }
  else if (t.id === "floorSel") { state.floor = +t.value; paintPanel(); }
  else if (t.id === "exLand") { state.useExampleLand = t.checked; recompute(); }
  else if (t.id === "exLandVal") { state.exampleLandMillion = +t.value; recompute(); }
  else if (t.id === "srate") { state.salesRate = +t.value; recompute(); }
  else if (t.id === "otRent") { state.rentExtra.officetel = +t.value; recompute(); }
  else if (t.id === "fstay") { state.fixedStay = +t.value; recompute(); }
  else if (t.id === "occ") { state.hotelOcc = t.value === "" ? null : +t.value; recompute(); }
  else if (t.id === "depth") { state.risk.depth = +t.value; recompute(); }
  else if (t.id === "adj") { state.risk.adjacent = t.value; paint(); }
  else if (t.id === "delay") { state.risk.delay = +t.value; recompute(); }
  else if (t.id === "exP") { state.excavPrice = +t.value; paint(); }
  else if (t.id === "shP") { state.shorePrice = +t.value; paint(); }
  else if (t.id === "civilOn") { state.civilApply = t.checked; recompute(); }
  else if (t.id === "lyMep") { state.layers.mep = t.checked; paintPanel(); }
  else if (t.id === "lyCiv") { state.layers.civil = t.checked; paintPanel(); }
  else if (t.id === "sun") { state.sun = t.checked; show3d(true); }
  else if (t.id === "sunDate") { state.sunDate = t.value; show3d(true); }
  else if (t.dataset && t.dataset.bm != null) { state.buildMonths[+t.dataset.bm] = Math.max(0, Math.round(+t.value || 0)); if (state.step === "air") paint(); }
  else if (t.name === "basisMode") { state.basisMode = t.value; if (state.step === "look") paintPanel(); }
  else if (t.id === "basisFile" && t.files && t.files[0]) { state.basisFileName = t.files[0].name; if (state.step === "look") paintPanel(); }
  else if (t.id === "refFile" && t.files && t.files[0]) readRefFile(t.files[0]);
  else if (t.id === "rooms") { state.showRooms = t.checked; show3d(true); }
  else if (t.id === "isolate") { state.isolate = +t.value; show3d(true); }
  else if (t.id === "lawd") { state.parcelUi.lawd = t.value; state.parcelUi.dong = ""; if (state.step === "list") paintPanel(); }
  else if (t.id === "dong") state.parcelUi.dong = t.value;
  else if (t.id === "jimok") state.parcelUi.jimok = t.value;
  else if (t.id === "amin") state.parcelUi.areaMin = t.value;
  else if (t.id === "amax") state.parcelUi.areaMax = t.value;
  else if (t.id === "zfilter") state.parcelUi.zone = t.value;
  else if (t.id === "dfrom") state.parcelUi.from = t.value;
  else if (t.id === "dto") state.parcelUi.to = t.value;
  else if (t.id === "autoRefresh") { state.parcelUi.auto = t.checked; armParcelTimer(); }
});
let landTimer = 0;
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "landEok") {
    const raw = t.value.trim();
    if (raw === "") { state.fields.landPrice.v = 0; state.useExampleLand = true; }
    else {
      state.fields.landPrice.v = Math.round(+raw * 1e8);
      state.fields.landPrice.s = "가정";
      state.fields.landPrice.src = "화면에서 넣은 매입가(가정)";
      state.useExampleLand = false;
    }
    clearTimeout(landTimer);
    landTimer = setTimeout(() => recompute(), 280);
    return;
  }
  if (t.id === "explode") { state.explode = +t.value; show3d(true); }
  if (t.id === "section") { state.section = +t.value; show3d(true); }
  if (t.id === "sunHour") { state.sunHour = +t.value; const lab = document.getElementById("sunHourLab"); if (lab) lab.textContent = state.sunHour + "시"; show3d(true); }
  if (t.id === "buildAt") {
    state.buildAt = +t.value;
    show3d(true);
    const lab = document.getElementById("buildLab");
    const b = currentBuild();
    if (lab) lab.textContent = b.at.name + (b.at.id === "frame" ? " " + b.floors + "층" : "");
    const box = document.getElementById("buildMoney");
    if (box && b.money) box.innerHTML = "누적 공사비 " + eokM(b.money.constr) + " · 누적 대출 인출 " + eokM(b.money.draw);
    return;
  }
  if (t.id === "lookWarm") {
    state.lookWarm = +t.value;
    if (state.lookOn) {
      show3d(true);
      const box = $("#lookSheet");
      if (box && cur()) box.innerHTML = toSVG(filterSheet(sheetPrimitives(cur(), siteObj(), "section", { floorIndex: 0, basementDepth: 0 })), null, { look: activeLook(), scale: 12 });
    }
  }
});
document.addEventListener("click", (e) => {
  const id = e.target.id;
  if (id === "lookupBtn") doLookup();
  if (id === "refreshParcels") refreshParcels();
  if (id === "loadSurround") loadContext();
  if (id === "guideNext") {
    state.guide += 1;
    if (state.guide >= 3) localStorage.setItem("landsim.guide.v1", "1");
    paint();
  }
  if (id === "toggleMore") { state.more = !state.more; paint(); }
  if (id === "basisNext") { state.basisOk = true; state.lookFlow = 2; paint(); }
  if (id === "lookNext") { state.lookOn = true; state.lookFlow = 3; state.camLock = false; paint(); }
  if (id === "toCompare") { state.lookFlow = 4; state.camLock = false; paint(); }
  if (id === "genLooks") {
    const key = document.getElementById("genKey")?.value.trim();
    if (key) localStorage.setItem("imageGenKey", key);
    state.genNote = requestGeneratedLooks(localStorage.getItem("imageGenKey") || "").message;
    paintPanel();
  }
  if (id === "dxfBtn") download(toDXF(currentSheet()), fname("dxf"), "application/dxf");
  if (id === "dxfAllBtn") download(toDXF(allFloorsPrimitives(cur(), siteObj(), { basementDepth: +state.risk.depth || 0 })), fname("dxf"), "application/dxf");
  if (id === "svgBtn") download($("#sheet").innerHTML, fname("svg"), "image/svg+xml");
  if (id === "pdfBtn") { document.body.dataset.print = "plan"; window.print(); }
  if (id === "repPdf") { document.body.dataset.print = "report"; window.print(); }
  if (id === "ifcBtn") download(toIFC(cur(), siteObj(), { basementDepth: +state.risk.depth || 0 }), fname("ifc"), "application/x-step");
  if (id === "packBtn") {
    const r = cur(), site = siteObj();
    const zip = buildZip([
      { name: "요약.txt", data: summaryText() },
      { name: "도면_전층.dxf", data: toDXF(allFloorsPrimitives(r, site, { basementDepth: +state.risk.depth || 0 })) },
      { name: "모델.ifc", data: toIFC(r, site, { basementDepth: +state.risk.depth || 0 }) },
      { name: "기준층.svg", data: toSVG(sheetPrimitives(r, site, "plan", { floorIndex: Math.max(0, r.floors.findIndex((f) => f.layout)) })) },
      { name: "읽는법.txt", data: LABEL + "\nPDF는 화면의 인쇄 기능으로 저장하세요. DXF 한글은 \\U+ 코드입니다.\n" },
    ]);
    download(zip, fname("zip"), "application/zip");
  }
  if (id === "mailBtn") {
    const body = summaryText();
    location.href = "mailto:architect@example.com?subject=" + encodeURIComponent("사업검토 요청 — " + (state.fields.address.v || "")) + "&body=" + encodeURIComponent(body);
  }
  if (id === "cfCsv") {
    const pack = selectedSolve();
    if (!pack) return;
    const keys = ["month", "stage", "eq_contrib", "eq_dist", "cash_end"];
    const lines = [keys.join(",")];
    for (const row of pack.res.rows) lines.push(keys.map((k) => row[k] ?? "").join(","));
    download(lines.join("\n"), fname("csv"), "text/csv");
  }
  if (id === "sensBtn") {
    const pack = selectedSolve();
    if (!pack) return;
    $("#sensBox").textContent = "계산 중…";
    setTimeout(() => {
      state.sens = sensitivity(pack.st.cfg, { rate_delta_bp: [-100, 0, 100], values: pack.st.mode === "sale" ? [0.6, 0.8, 1] : [0.6, 0.75, 0.85], construction_delay_months: [0, 3, 6], delay_rate_bp: [0, 100] });
      const be = breakevens(pack.st.cfg);
      const flags = riskFlags(pack.st.cfg, pack.res, pack.m, be);
      $("#sensBox").innerHTML = "<p>상환 하한 " + (be.repay == null ? "불가" : pct(be.repay)) + " · 손익분기 " + (be.breakeven == null ? "불가" : pct(be.breakeven)) + " (" + esc(be.axis) + ")</p>"
        + flags.map((f) => "<p>" + badge(f.level === "높음" ? "확인 필요" : "가정") + " " + esc(f.msg) + "</p>").join("")
        + sensHtml();
    }, 30);
  }
});
window.addEventListener("afterprint", () => { delete document.body.dataset.print; });

async function doLookup() {
  const key = $("#vkey").value.trim();
  localStorage.setItem("vworldKey", key);
  $("#lookupMsg").textContent = "조회 중…";
  try {
    const out = await lookupVworld(state.fields.address.v, key, $("#vdomain").value.trim());
    for (const [k, v] of Object.entries(out.fields)) state.fields[k] = v;
    $("#lookupMsg").textContent = out.msg;
    recompute();
  } catch (err) { $("#lookupMsg").textContent = "자동 조회 실패: " + err.message; }
}

state.parcels = loadParcels();
loadPreset(state.preset in PRESETS ? state.preset : "dangsan");
init3D($("#view3d"));
const vkey = $("#vkey");
recompute();
setTimeout(() => { const el = $("#vkey"); if (el) el.value = localStorage.getItem("vworldKey") || ""; }, 0);

function appBase() {
  let path = location.pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"index.html".length);
  else if (!path.endsWith("/")) path += "/";
  return new URL(path, location.origin);
}
let installEvent = null;
const installBtn = $("#installBtn");
const installGuide = $("#installGuide");
const installNow = $("#installNow");
if (installBtn && installGuide) {
  installBtn.addEventListener("click", () => installGuide.showModal());
  installNow.addEventListener("click", async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    installNow.hidden = true;
    installGuide.close();
  });
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvent = e;
  const row = $("#installNativeRow");
  if (row) row.hidden = false;
});
window.addEventListener("appinstalled", () => {
  installEvent = null;
  if (installBtn) installBtn.textContent = "설치됨";
});
if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
  if (installBtn) installBtn.hidden = true;
}
if ("serviceWorker" in navigator) {
  const swUrl = new URL("sw.js", appBase());
  navigator.serviceWorker.register(swUrl).catch(() => {});
}
