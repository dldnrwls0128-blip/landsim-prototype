// 주변 건물·필지·위성·로드뷰 어댑터.
// 키는 이 파일에 넣지 않습니다. 응답에 없는 높이·좌표는 만들지 않습니다.
export const CONTEXT_SOURCES = [
  {
    name: "국토교통부 GIS건물통합정보",
    url: "https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?svcCde=NA&dsId=18",
    endpoint: "https://api.vworld.kr/req/data?data=LT_C_BLDGINFO",
    key: "브이월드 인증키와 등록 도메인",
    note: "브이월드 2D 데이터 API로 받습니다. height가 0보다 큰 건물만 입체로 올립니다. 높이가 없으면 바닥 윤곽만 그리고 확인 필요로 둡니다. 층수로 높이를 계산하지 않습니다.",
  },
  {
    name: "연속지적도(필지 경계)",
    url: "https://www.vworld.kr/dev/v4dv_2ddataguide2_s001.do",
    endpoint: "LP_PA_CBND_BUBUN",
    key: "브이월드 인증키",
    note: "주소 좌표가 나온 뒤에만 그 점의 필지 경계를 그립니다.",
  },
  {
    name: "도로 링크",
    url: "https://www.vworld.kr/dev/v4dv_2ddataguide2_s001.do",
    endpoint: "LT_L_MOCTLINK",
    key: "브이월드 인증키",
    note: "응답이 오면 선으로 표시합니다. 실패하면 도로 선을 만들지 않습니다.",
  },
  {
    name: "브이월드 위성영상",
    url: "https://www.vworld.kr/dev/v4dv_wmtsguide_s001.do",
    endpoint: "https://api.vworld.kr/req/wmts/1.0.0/{인증키}/Satellite/{z}/{y}/{x}.jpeg",
    key: "브이월드 인증키",
    note: "바닥은 평면입니다. 웹지엘 3D 지형(https://map.vworld.kr/js/webglMapInit.js.do?version=3.0)은 같은 키가 필요하지만 이 화면의 상세 모형과는 다른 엔진이라 겹치지 않습니다.",
  },
  {
    name: "카카오 로드뷰",
    url: "https://apis.map.kakao.com/web/sample/roadview/",
    endpoint: "https://dapi.kakao.com/v2/maps/sdk.js (Roadview)",
    key: "카카오 JavaScript 키와 등록 도메인",
    note: "공식 뷰어만 띄웁니다. 이미지를 내려받거나 저장·자르기·합성하지 않습니다. 좌표는 브이월드 조회가 된 뒤에만 넣습니다.",
  },
  {
    name: "네이버 거리뷰",
    url: "https://navermaps.github.io/maps.js.ncp/docs/tutorial-panorama.example.html",
    endpoint: "https://oapi.map.naver.com/openapi/v3/maps.js?submodules=panorama",
    key: "네이버 클라우드 Maps 키(ncpKeyId)와 등록 도메인",
    note: "카카오 키가 없을 때 이 키로 공식 파노라마를 띄웁니다. 이미지를 저장하지 않습니다.",
  },
];

function jsonp(url) {
  return new Promise((res, rej) => {
    const cb = "sr_" + Math.random().toString(36).slice(2);
    const s = document.createElement("script");
    const t = setTimeout(() => { cleanup(); rej(new Error("응답 시간 초과")); }, 15000);
    function cleanup() { clearTimeout(t); delete window[cb]; s.remove(); }
    window[cb] = (d) => { cleanup(); res(d); };
    s.src = url + (url.includes("?") ? "&" : "?") + "callback=" + cb;
    s.onerror = () => { cleanup(); rej(new Error("네트워크 오류")); };
    document.head.appendChild(s);
  });
}
function keyParam(key) {
  return /%[0-9A-Fa-f]{2}/.test(key) ? key : encodeURIComponent(key);
}
function prop(obj, names) {
  if (!obj) return "";
  const keys = Object.keys(obj);
  for (const name of names) {
    const hit = keys.find((k) => k.toLowerCase() === name.toLowerCase());
    if (hit != null && obj[hit] !== "" && obj[hit] != null) return obj[hit];
  }
  return "";
}
function featuresOf(data) {
  const feats = data?.response?.result?.featureCollection?.features;
  return Array.isArray(feats) ? feats : [];
}
function outerRings(geom) {
  if (!geom) return [];
  if (geom.type === "Polygon") return geom.coordinates?.[0] ? [geom.coordinates[0]] : [];
  if (geom.type === "MultiPolygon") return (geom.coordinates || []).map((p) => p[0]).filter(Boolean);
  if (geom.type === "LineString") return [geom.coordinates];
  if (geom.type === "MultiLineString") return geom.coordinates || [];
  return [];
}

export function solarAzAlt(isoDate, hour, lat, lon) {
  const [y, m, d] = String(isoDate).split("-").map(Number);
  if (!y || !m || !d) return null;
  const utc = hour - 9;
  const day = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000);
  const gamma = (2 * Math.PI / 365) * (day - 1 + (utc - 12) / 24);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const tst = hour * 60 + eqtime + 4 * lon - 60 * 9;
  const ha = ((tst / 4) - 180) * Math.PI / 180;
  const phi = lat * Math.PI / 180;
  const cosZen = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  const zen = Math.acos(Math.min(1, Math.max(-1, cosZen)));
  const alt = Math.PI / 2 - zen;
  const cosAlt = Math.cos(alt) || 1e-6;
  const sinAz = -Math.sin(ha) * Math.cos(decl) / cosAlt;
  const cosAz = (Math.sin(decl) * Math.cos(phi) - Math.cos(decl) * Math.sin(phi) * Math.cos(ha)) / cosAlt;
  let az = Math.atan2(sinAz, cosAz);
  if (az < 0) az += 2 * Math.PI;
  return { azimuth: az, altitude: alt };
}

export async function loadSurround(address, key, domain) {
  if (!key) {
    return { ok: false, message: "브이월드 인증키가 없어 좌표·건물·위성·도로를 부르지 않았습니다. 위치 미확인 블록은 예시 위치가 아닙니다." };
  }
  const base = "https://api.vworld.kr/req/";
  const dom = domain ? "&domain=" + encodeURIComponent(domain) : "";
  const k = keyParam(key);
  const geo = await jsonp(base + "address?service=address&request=getcoord&version=2.0&crs=epsg:4326&format=json&type=parcel&refine=true&simple=false&address=" + encodeURIComponent(address) + "&key=" + k + dom);
  const pt = geo?.response?.result?.point;
  if (!pt) throw new Error("주소→좌표 실패(" + (geo?.response?.status || "?") + "). 값은 만들지 않았습니다.");
  const lon = Number(pt.x), lat = Number(pt.y);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) throw new Error("좌표가 숫자가 아닙니다.");
  const pad = 0.0009;
  const box = "BOX(" + (lon - pad) + "," + (lat - pad) + "," + (lon + pad) + "," + (lat + pad) + ")";
  const q = (layer, filter, size) => base + "data?service=data&request=GetFeature&format=json&size=" + size + "&crs=EPSG:4326&geometry=true&data=" + layer + "&geomFilter=" + encodeURIComponent(filter) + "&key=" + k + dom;
  const parcelData = await jsonp(q("LP_PA_CBND_BUBUN", "POINT(" + lon + " " + lat + ")", 1));
  const parcelFeat = featuresOf(parcelData)[0];
  const parcel = parcelFeat ? outerRings(parcelFeat.geometry)[0] || [] : [];
  const notes = [];
  let buildings = [];
  try {
    const bld = await jsonp(q("LT_C_BLDGINFO", box, 40));
    const status = bld?.response?.status;
    if (status && status !== "OK") notes.push("건물통합정보: " + status);
    buildings = featuresOf(bld).flatMap((f) => {
      const heightRaw = Number(String(prop(f.properties, ["height", "bldh_hg", "bldg_h"])).replace(/,/g, ""));
      const floors = prop(f.properties, ["grnd_flr", "gro_flo_co"]);
      const height = Number.isFinite(heightRaw) && heightRaw > 0 ? heightRaw : null;
      return outerRings(f.geometry).filter((ring) => ring.length >= 4).map((ring) => ({
        ring,
        height,
        floors: floors === "" ? null : floors,
        name: String(prop(f.properties, ["bld_nm", "buld_nm", "bldg_nm"]) || ""),
        src: height ? "공개자료 확인" : "확인 필요",
      }));
    });
  } catch (err) {
    notes.push("건물통합정보를 받지 못했습니다: " + err.message);
  }
  let roads = [];
  try {
    const roadData = await jsonp(q("LT_L_MOCTLINK", box, 40));
    const status = roadData?.response?.status;
    if (status && status !== "OK") notes.push("도로 링크: " + status);
    else roads = featuresOf(roadData).flatMap((f) => outerRings(f.geometry)).filter((ring) => ring.length >= 2);
  } catch (err) {
    notes.push("도로 링크를 받지 못했습니다: " + err.message);
  }
  const withHeight = buildings.filter((b) => b.height).length;
  notes.unshift("건물 " + buildings.length + "동 중 높이가 있는 " + withHeight + "동만 입체로 올립니다. 조회 " + new Date().toLocaleString("ko-KR") + ".");
  return {
    ok: true,
    lon, lat,
    parcel,
    buildings,
    roads,
    tiles: satelliteSpec(lon, lat, key),
    message: notes.join(" "),
    source: "브이월드 LT_C_BLDGINFO · LP_PA_CBND_BUBUN · LT_L_MOCTLINK · Satellite WMTS",
  };
}

function tileXY(lon, lat, z) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = lat * Math.PI / 180;
  const y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
  return { x, y };
}
function tileBounds(x, y, z) {
  const n = 2 ** z;
  const lon0 = (x / n) * 360 - 180;
  const lon1 = ((x + 1) / n) * 360 - 180;
  const latOf = (yy) => {
    const t = Math.PI - (2 * Math.PI * yy) / n;
    return (180 / Math.PI) * Math.atan(Math.sinh(t));
  };
  return { lon0, lon1, lat1: latOf(y), lat0: latOf(y + 1) };
}
export function satelliteSpec(lon, lat, key) {
  const z = 18;
  const c = tileXY(lon, lat, z);
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = c.x + dx, y = c.y + dy;
      tiles.push({
        url: "https://api.vworld.kr/req/wmts/1.0.0/" + keyParam(key) + "/Satellite/" + z + "/" + y + "/" + x + ".jpeg",
        ...tileBounds(x, y, z),
        col: dx + 1,
        row: dy + 1,
      });
    }
  }
  return tiles;
}

let kakaoReady = null;
let naverReady = null;
function scriptOnce(src, marker) {
  if (document.querySelector("script[" + marker + "]")) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src;
    s.setAttribute(marker, "1");
    s.onload = () => res();
    s.onerror = () => rej(new Error("스크립트를 불러오지 못했습니다"));
    document.head.appendChild(s);
  });
}

export async function mountRoadview(el, coord, keys) {
  el.replaceChildren();
  if (!coord) {
    el.textContent = "좌표가 없습니다. 브이월드 키로 주소를 조회한 뒤에만 로드뷰 위치를 정합니다. 좌표를 추정하지 않습니다.";
    return "no-coord";
  }
  if (keys.kakao) {
    if (!kakaoReady) {
      kakaoReady = scriptOnce("https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&appkey=" + encodeURIComponent(keys.kakao), "data-kakao-sdk").then(() => new Promise((res) => window.kakao.maps.load(res)));
    }
    await kakaoReady;
    const pos = new window.kakao.maps.LatLng(coord.lat, coord.lon);
    const rv = new window.kakao.maps.Roadview(el);
    const client = new window.kakao.maps.RoadviewClient();
    return new Promise((res) => {
      client.getNearestPanoId(pos, 80, (panoId) => {
        if (!panoId) { el.textContent = "이 좌표 80m 안에 카카오 로드뷰가 없습니다."; res("empty"); return; }
        rv.setPanoId(panoId, pos);
        res("kakao");
      });
    });
  }
  if (keys.naver) {
    if (!naverReady) {
      naverReady = scriptOnce("https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=" + encodeURIComponent(keys.naver) + "&submodules=panorama", "data-naver-sdk");
    }
    await naverReady;
    const pos = new window.naver.maps.LatLng(coord.lat, coord.lon);
    const pano = new window.naver.maps.Panorama(el, { position: pos, pov: { pan: 0, tilt: 0, fov: 100 }, flightSpot: false, aroundControl: true });
    return pano ? "naver" : "empty";
  }
  el.textContent = "카카오 JavaScript 키 또는 네이버 지도 키가 없습니다. 공식 뷰어를 넣지 않았고, 거리 사진을 저장하지 않습니다.";
  return "no-key";
}
