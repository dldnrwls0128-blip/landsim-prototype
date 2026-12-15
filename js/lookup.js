// 브이월드 오픈API(JSONP) 자동 조회 — 사용자 본인 키가 있을 때만 동작. 키 없이는 아무 것도 채우지 않음.
// 주의: 키 없이 실제 응답으로 검증하지 못한 기능(시험판). 응답이 예상과 다르면 실패 메시지를 띄우고 수동 입력 유지.
import { ZONES } from "./config.js";
function jsonp(url) {
  return new Promise((res, rej) => {
    const cb = "vw_" + Math.random().toString(36).slice(2);
    const s = document.createElement("script"); const t = setTimeout(() => { cleanup(); rej(new Error("응답 시간 초과")); }, 12000);
    function cleanup() { clearTimeout(t); delete window[cb]; s.remove(); }
    window[cb] = (d) => { cleanup(); res(d); };
    s.src = url + "&callback=" + cb; s.onerror = () => { cleanup(); rej(new Error("네트워크 오류")); };
    document.head.appendChild(s);
  });
}
function ringArea(coords) { // 경위도 → 근사 평면 면적(㎡)
  const lat0 = coords[0][1] * Math.PI / 180, R = 6378137;
  let a = 0; for (let i = 0; i < coords.length - 1; i++) { const [x1, y1] = coords[i], [x2, y2] = coords[i + 1];
    a += (x1 * Math.PI / 180 * R * Math.cos(lat0)) * (y2 * Math.PI / 180 * R) - (x2 * Math.PI / 180 * R * Math.cos(lat0)) * (y1 * Math.PI / 180 * R); }
  return Math.abs(a / 2);
}
export async function lookupVworld(address, key, domain) {
  if (!key) throw new Error("브이월드 API 키가 없습니다");
  const base = "https://api.vworld.kr/req/";
  const d0 = await jsonp(base + "address?service=address&request=getcoord&version=2.0&crs=epsg:4326&format=json&type=parcel&refine=true&simple=false&address=" + encodeURIComponent(address) + "&key=" + key);
  const pt = d0?.response?.result?.point; if (!pt) throw new Error("주소→좌표 실패(" + (d0?.response?.status || "?") + ")");
  const q = (layer) => base + "data?service=data&request=GetFeature&format=json&size=1&crs=EPSG:4326&data=" + layer + "&geomFilter=POINT(" + pt.x + " " + pt.y + ")&key=" + key + (domain ? "&domain=" + encodeURIComponent(domain) : "");
  const [cad, uq] = await Promise.all([jsonp(q("LP_PA_CBND_BUBUN")), jsonp(q("LT_C_UQ111"))]);
  const fields = {}; const src = "브이월드 API " + new Date().toLocaleDateString("ko-KR");
  const f = cad?.response?.result?.featureCollection?.features?.[0];
  if (f) {
    const g = f.geometry; const ring = g.type === "MultiPolygon" ? g.coordinates[0][0] : g.coordinates[0];
    fields.area = { v: Math.round(ringArea(ring) * 10) / 10, s: "확인 필요", src: src + " 연속지적도 폴리곤 계산값(토지대장 면적으로 교체 필요)" };
    if (f.properties?.jiga) fields.officialPrice = { v: +f.properties.jiga, s: "공개자료 확인", src: src + " 연속지적도 jiga" };
  }
  const z = uq?.response?.result?.featureCollection?.features?.[0]?.properties?.uname;
  if (z) { const name = z.replace(/지역$/, ""); if (ZONES[name]) fields.zone = { v: name, s: "공개자료 확인", src: src + " 용도지역(" + z + ")" }; }
  return { fields, msg: "조회 완료: " + Object.keys(fields).join(", ") + " (값 옆 근거 확인)" };
}
