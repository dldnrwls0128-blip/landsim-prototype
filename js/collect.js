// 공공데이터로 토지 실거래·필지 속성을 모아 이 브라우저에만 저장합니다.
// 키는 소스에 넣지 않습니다. 응답이 없으면 숫자를 만들지 않습니다.
import { PRESETS } from "./presets.js";
import { lookupVworld } from "./lookup.js";
import { SIGUNGU } from "./regions.js";

export const STORE_KEY = "landsim.parcels.v1";

export const SOURCES = [
  {
    id: "land-trade",
    name: "국토교통부 토지 매매 실거래가",
    url: "https://www.data.go.kr/data/15126466/openapi.do",
    endpoint: "https://apis.data.go.kr/1613000/RTMSDataSvcLandTrade/getRTMSDataSvcLandTrade",
    key: "공공데이터포털 서비스키 (활용신청)",
    cors: "2026-12-15에 키 없이 호출한 401 응답에 Access-Control-Allow-Origin이 요청한 출처를 그대로 돌려주었습니다. 정상 자료도 같은 게이트웨이라면 브라우저에서 직접 부릅니다. 키는 이 브라우저에만 저장되며 주소에 보입니다. 키를 숨기려면 별도 중계가 필요합니다.",
    note: "LAWD_CD는 법정동코드 앞 5자리, DEAL_YMD는 계약년월(YYYYMM). 지번은 개인정보 보호로 일부만 공개됩니다. 이용허락범위 제한 없음(포털 표기).",
  },
  {
    id: "vworld-parcel",
    name: "브이월드 연속지적도·용도지역",
    url: "https://www.vworld.kr/dev/v4dv_2dData_s002.do",
    endpoint: "https://api.vworld.kr/req/data (LP_PA_CBND_BUBUN, LT_C_UQ111)",
    key: "브이월드 인증키와 등록 도메인",
    cors: "JSONP라 브라우저에서 바로 부릅니다. 키가 없으면 호출하지 않습니다.",
    note: "면적은 폴리곤으로 계산한 값이라 토지대장 면적으로 바꿔야 합니다. 용도지역은 레이어 속성입니다.",
  },
  {
    id: "price",
    name: "개별공시지가 (브이월드 국가중점데이터)",
    url: "https://www.data.go.kr/data/15124014/openapi.do",
    endpoint: "https://api.vworld.kr/ned/data/getIndvdLandPriceAttr",
    key: "브이월드 인증키",
    cors: "이 환경에서는 해당 주소 연결이 되지 않아 CORS를 확인하지 못했습니다. 키가 있을 때만 호출하고, 실패하면 값을 비웁니다.",
    note: "PNU(법정동+대장구분+본번·부번)가 완전한 지번일 때만 요청합니다. 별표로 가려진 지번으로는 요청하지 않습니다.",
  },
  {
    id: "landuse",
    name: "토지이용계획속성 (브이월드)",
    url: "https://www.vworld.kr",
    endpoint: "https://api.vworld.kr/ned/data/getLandUseAttr",
    key: "브이월드 인증키",
    cors: "공시지가와 같이 키가 있을 때만 호출합니다. 연결 실패 시 확인 필요로 남깁니다.",
    note: "지구단위 등 계획 이름은 응답에 있을 때만 적습니다.",
  },
  {
    id: "bjd",
    name: "법정동코드",
    url: "https://www.code.go.kr/stdcode/regCodeL.do",
    endpoint: "행정안전부 법정동코드 공개파일",
    key: "없음 (이 화면에 서울 존재 코드만 포함)",
    cors: "코드표는 앱에 포함되어 있어 호출하지 않습니다.",
    note: "실거래 지역코드는 이 코드의 앞 5자리입니다.",
  },
];

const field = (v, s, src) => ({ v, s, src });

export function sampleParcel() {
  const p = PRESETS.dangsan;
  const now = null;
  return {
    id: "sample:dangsan-11-5",
    kind: "예시 데이터",
    lawd: "11560",
    umd: "당산동2가",
    jibun: "11-5",
    address: field(p.address.v, p.address.s, p.address.src),
    area: field(p.area.v, p.area.s, p.area.src),
    zone: field(p.zone.v, p.zone.s, p.zone.src),
    jimok: field("", "확인 필요", "이 샘플에는 지목이 없습니다. 추정하지 않습니다."),
    landPrice: field(p.landPrice.v, p.landPrice.s, p.landPrice.src),
    deal: null,
    heightLimit: field(p.heightLimit.v, p.heightLimit.s, p.heightLimit.src),
    frontage: field(p.frontage.v, p.frontage.s, p.frontage.src),
    roadWidth: field(p.roadWidth.v, p.roadWidth.s, p.roadWidth.src),
    northIsRear: field(p.northIsRear.v, p.northIsRear.s, p.northIsRear.src),
    officialPrice: field(p.officialPrice.v, p.officialPrice.s, p.officialPrice.src),
    landUsePlan: field("", "확인 필요", "토지이용계획 API를 호출하지 않은 샘플입니다."),
    source: "예시 데이터. 내장 샘플(사용자 제공 도면·토지비)이며 실거래 API 결과가 아닙니다.",
    fetchedAt: now,
  };
}

export function loadParcels() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
export function saveParcels(list) {
  localStorage.setItem(STORE_KEY, JSON.stringify(list));
}

export function upsertParcels(list, incoming) {
  const map = new Map(list.map((p) => [p.id, p]));
  let added = 0;
  for (const item of incoming) {
    if (!item || !item.id) continue;
    if (!map.has(item.id)) added += 1;
    map.set(item.id, { ...map.get(item.id), ...item, id: item.id });
  }
  return { list: [...map.values()], added };
}

function monthsBetween(from, to) {
  const a = (from || "").split("-").map(Number);
  const b = (to || "").split("-").map(Number);
  if (a.length < 2 || b.length < 2 || !a[0] || !b[0]) return [];
  const out = [];
  let y = a[0], m = a[1];
  const end = b[0] * 12 + b[1];
  while (y * 12 + m <= end && out.length < 36) {
    out.push(String(y) + String(m).padStart(2, "0"));
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

function num(s) {
  const n = Number(String(s || "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function parseItems(text) {
  const items = [];
  if (text.trim().startsWith("{") || text.trim().startsWith("[")) {
    const json = JSON.parse(text);
    const body = json?.response?.body;
    let raw = body?.items?.item || [];
    if (!Array.isArray(raw)) raw = raw ? [raw] : [];
    return raw;
  }
  const doc = new DOMParser().parseFromString(text, "text/xml");
  const err = doc.getElementsByTagName("errMsg")[0]?.textContent || doc.getElementsByTagName("returnAuthMsg")[0]?.textContent;
  if (err && !doc.getElementsByTagName("item").length) throw new Error(err.trim());
  for (const el of doc.getElementsByTagName("item")) {
    const o = {};
    for (const child of el.children) o[child.tagName] = child.textContent.trim();
    items.push(o);
  }
  return items;
}

export async function fetchLandTrades(key, lawd, yyyymm) {
  if (!key) throw new Error("공공데이터포털 서비스키가 없습니다");
  const url = new URL("https://apis.data.go.kr/1613000/RTMSDataSvcLandTrade/getRTMSDataSvcLandTrade");
  if (/%[0-9A-Fa-f]{2}/.test(key)) url.searchParams.set("serviceKey", key);
  else url.searchParams.set("serviceKey", key);
  url.searchParams.set("LAWD_CD", lawd);
  url.searchParams.set("DEAL_YMD", yyyymm);
  url.searchParams.set("numOfRows", "1000");
  url.searchParams.set("pageNo", "1");
  const res = await fetch(url.toString());
  const text = await res.text();
  if (!res.ok && !text.includes("item")) throw new Error("실거래 조회 실패 (" + res.status + ")");
  return parseItems(text);
}

function tradeToParcel(row, lawd, fetchedAt) {
  const umd = row.umdNm || "";
  const jibun = (row.jibun || "").replace(/\s/g, "");
  const amountMan = num(row.dealAmount);
  const area = num(row.dealArea);
  const y = row.dealYear, m = row.dealMonth, d = row.dealDay;
  const sgg = SIGUNGU.find((g) => g.code === lawd);
  const address = [sgg ? sgg.sido : "", sgg ? sgg.name : row.sggNm, umd, jibun].filter(Boolean).join(" ");
  const src = "국토교통부 토지 매매 실거래가 " + fetchedAt + " 조회. 지번은 일부만 공개됩니다.";
  const cancelled = (row.cdealType || "").includes("O") || (row.cdealType || "").includes("해제");
  const share = (row.shareDealingType || "").includes("지분");
  const id = ["trade", lawd, umd, jibun, y, m, d, amountMan, area].join("|");
  return {
    id,
    kind: "실거래",
    lawd,
    umd,
    jibun,
    cancelled,
    share,
    address: field(address, "확인 필요", src + " 가려진 지번이라 특정 필지와 다르면 확인이 필요합니다."),
    area: field(area, area == null ? "확인 필요" : "공개자료 확인", src),
    zone: field((row.landUse || "").replace(/지역$/, "").replace(/^제/, "제"), row.landUse ? "공개자료 확인" : "확인 필요", src),
    jimok: field(row.jimok || "", row.jimok ? "공개자료 확인" : "확인 필요", src),
    landPrice: field(amountMan == null ? "" : amountMan * 10000, share || cancelled ? "확인 필요" : "공개자료 확인", src + (share ? " 지분 거래." : "") + (cancelled ? " 해제된 거래." : " 거래금액(만원)을 원으로 바꿈.")),
    deal: field([y, m, d].filter(Boolean).join("-"), "공개자료 확인", src),
    heightLimit: field("", "확인 필요", "실거래 자료에 최고높이가 없습니다."),
    frontage: field("", "확인 필요", "실거래 자료에 전면 폭이 없습니다."),
    roadWidth: field("", "확인 필요", "실거래 자료에 도로 폭이 없습니다."),
    northIsRear: field(false, "확인 필요", "방위는 실거래 자료에 없습니다."),
    officialPrice: field("", "확인 필요", "이 조회에서는 공시지가를 받지 않았습니다."),
    landUsePlan: field("", "확인 필요", "이 조회에서는 토지이용계획을 받지 않았습니다."),
    source: "국토교통부 토지 매매 실거래가 (data.go.kr 15126466)",
    fetchedAt,
  };
}

function matchFilters(p, f) {
  if (f.lawd && p.lawd && p.lawd !== f.lawd) return false;
  if (f.umd && p.umd && p.umd !== f.umd) return false;
  if (f.jimok && (p.jimok?.v || "") !== f.jimok) return false;
  const area = Number(p.area?.v);
  if (f.areaMin !== "" && f.areaMin != null && !(area >= Number(f.areaMin))) return false;
  if (f.areaMax !== "" && f.areaMax != null && !(area <= Number(f.areaMax))) return false;
  if (f.zone && !(String(p.zone?.v || "").includes(f.zone))) return false;
  if ((f.from || f.to) && p.kind === "예시 데이터") return false;
  if (p.deal?.v && (f.from || f.to)) {
    const ym = String(p.deal.v).slice(0, 7);
    if (f.from && ym < f.from) return false;
    if (f.to && ym > f.to) return false;
  }
  return true;
}

async function jsonp(url) {
  return new Promise((res, rej) => {
    const cb = "ned_" + Math.random().toString(36).slice(2);
    const s = document.createElement("script");
    const t = setTimeout(() => { cleanup(); rej(new Error("응답 시간 초과")); }, 12000);
    function cleanup() { clearTimeout(t); delete window[cb]; s.remove(); }
    window[cb] = (d) => { cleanup(); res(d); };
    s.src = url + (url.includes("?") ? "&" : "?") + "callback=" + cb;
    s.onerror = () => { cleanup(); rej(new Error("네트워크 오류")); };
    document.head.appendChild(s);
  });
}

function pnuFromJibun(lawdDong, jibun) {
  if (!lawdDong || !jibun || /[*]/.test(jibun)) return "";
  const m = String(jibun).match(/^(\d+)(?:-(\d+))?$/);
  if (!m) return "";
  const bon = m[1].padStart(4, "0");
  const bu = (m[2] || "0").padStart(4, "0");
  return lawdDong + "1" + bon + bu;
}

async function enrich(parcel, vkey, domain, fetchedAt) {
  const out = { ...parcel };
  if (!vkey) return out;
  if (parcel.kind === "예시 데이터" && parcel.address?.v) {
    try {
      const looked = await lookupVworld(parcel.address.v, vkey, domain);
      if (looked.fields.area && parcel.area?.s !== "도면 확인") out.area = looked.fields.area;
      if (looked.fields.zone && parcel.zone?.s !== "도면 확인") out.zone = looked.fields.zone;
      if (looked.fields.officialPrice) out.officialPrice = looked.fields.officialPrice;
    } catch { /* 키 오류는 값을 바꾸지 않음 */ }
  }
  const dongCode = parcel.dongCode || "";
  const pnu = pnuFromJibun(dongCode, parcel.jibun);
  if (!pnu) return out;
  const year = String(new Date().getFullYear() - 1);
  try {
    const url = "https://api.vworld.kr/ned/data/getIndvdLandPriceAttr?format=json&numOfRows=1&pageNo=1&stdrYear=" + year + "&pnu=" + pnu + "&key=" + encodeURIComponent(vkey) + (domain ? "&domain=" + encodeURIComponent(domain) : "");
    const data = await jsonp(url);
    const price = data?.indvdLandPrices?.field?.[0]?.pblntfPclnd ?? data?.response?.indvdLandPrices?.field?.[0]?.pblntfPclnd;
    if (price) out.officialPrice = field(Number(price), "공개자료 확인", "브이월드 개별공시지가 " + fetchedAt + " 기준연도 " + year);
  } catch { /* 연결 실패 시 기존 값 유지 */ }
  try {
    const url = "https://api.vworld.kr/ned/data/getLandUseAttr?format=json&numOfRows=10&pageNo=1&pnu=" + pnu + "&key=" + encodeURIComponent(vkey) + (domain ? "&domain=" + encodeURIComponent(domain) : "");
    const data = await jsonp(url);
    const fields = data?.landUses?.field || data?.response?.landUses?.field || [];
    const names = (Array.isArray(fields) ? fields : [fields]).map((x) => x?.prposAreaDstrcCodeNm || x?.lndcgrCodeNm).filter(Boolean);
    if (names.length) out.landUsePlan = field(names.join(", "), "공개자료 확인", "브이월드 토지이용계획속성 " + fetchedAt);
  } catch { /* 유지 */ }
  return out;
}

export async function collect(filters, keys) {
  const fetchedAt = new Date().toLocaleString("ko-KR");
  const messages = [];
  let incoming = [];
  const months = monthsBetween(filters.from, filters.to);
  const queried = months.slice(-3);
  if (months.length > 3) messages.push("한 번에 최근 3개월만 조회했습니다 (" + queried.join(", ") + ").");
  if (keys.dataKey) {
    if (!filters.lawd) throw new Error("시군구를 고르세요");
    for (const ym of queried) {
      const rows = await fetchLandTrades(keys.dataKey, filters.lawd, ym);
      let skip = 0;
      for (const row of rows) {
        if ((row.cdealType || "").includes("O")) { skip += 1; continue; }
        const parcel = tradeToParcel(row, filters.lawd, fetchedAt);
        parcel.dongCode = filters.dongCode || "";
        if (matchFilters(parcel, filters)) incoming.push(parcel);
      }
      if (skip) messages.push(ym + " 해제 신고 " + skip + "건은 넣지 않았습니다.");
    }
    messages.push("실거래 " + incoming.length + "건을 필터에 맞췄습니다.");
  } else {
    messages.push("공공데이터포털 키가 없어 실거래를 부르지 않았습니다. 키를 넣으면 국토교통부 토지 매매 실거래를 조회합니다.");
    const sample = sampleParcel();
    sample.fetchedAt = fetchedAt;
    if (matchFilters(sample, { ...filters, from: "", to: "" })) {
      incoming.push(sample);
      messages.push("예시 데이터 1건(당산동2가 11-5, 내장 샘플)만 보여 줍니다. 실거래가 아닙니다.");
    } else messages.push("예시 샘플은 이 필터와 맞지 않아 넣지 않았습니다.");
  }
  if (keys.vkey && incoming.length) {
    const enriched = [];
    for (const item of incoming.slice(0, 8)) enriched.push(await enrich(item, keys.vkey, keys.domain, fetchedAt));
    incoming = enriched.concat(incoming.slice(8));
    messages.push("브이월드 키가 있어 완전한 지번 8건까지 공시지가·용도지역·토지이용계획을 시도했습니다. 실패한 칸은 비워 둡니다.");
  }
  return { incoming, messages, fetchedAt };
}
