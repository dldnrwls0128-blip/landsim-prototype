import { FACADES } from "./facade.js";
// 참고 모습. 세 장은 당산동2가 11-5 가족호텔용으로 만들어 둔 생성 이미지입니다. 실제 건물 사진이 아닙니다.
export const LOOKS = [
  {
    id: "brick",
    name: "따뜻한 벽돌",
    mood: "낮 햇살, 적벽돌, 밝은 창틀",
    image: "./img/looks/ref-brick.jpg",
    kind: "brick",
    floorsSeen: 7,
    floorNote: "1층 로비를 포함해 세면 7단으로 보입니다. 기준은 8층입니다. 모형과 도면은 8층을 유지합니다.",
    wall: "#b85c45", wallInk: "#8a3e2c", glass: "#c5d0d8", glassInk: "#efe6d8",
    frame: "#efe6d8",
    roof: "#8d4a38", base: "#d9d2c8", paper: "#fff8f3", sky: "#d7e6f4", sun: "#fff1d6",
    rough: 0.9, metal: 0.02,
    facade: FACADES.brick,
  },
  {
    id: "stone",
    name: "담백한 돌",
    mood: "흐린 낮, 회백 돌, 어두운 창틀",
    image: "./img/looks/ref-stone.jpg",
    kind: "stone",
    floorsSeen: 8,
    floorNote: "",
    wall: "#e4dfd6", wallInk: "#8a847a", glass: "#b7c4ce", glassInk: "#2f3640",
    frame: "#2f3640",
    roof: "#c8c2b8", base: "#d8d2c8", paper: "#f7f6f3", sky: "#e6e8ea", sun: "#f4f7fb",
    rough: 0.82, metal: 0.03,
    facade: FACADES.stone,
  },
  {
    id: "metal",
    name: "짙은 청동",
    mood: "저녁 빛, 청동 금속, 어두운 유리",
    image: "./img/looks/ref-bronze.jpg",
    kind: "metal",
    floorsSeen: 7,
    floorNote: "1층 로비를 포함해 세면 7단으로 보입니다. 기준은 8층입니다. 모형과 도면은 8층을 유지합니다.",
    wall: "#6b5344", wallInk: "#3a3128", glass: "#8d7b6c", glassInk: "#3a3128",
    frame: "#3a3128",
    roof: "#2a2622", base: "#5c4636", paper: "#f3f0eb", sky: "#f0d5c0", sun: "#ffc48a",
    rough: 0.4, metal: 0.62,
    facade: FACADES.metal,
  },
];

export const GEN_PLACEHOLDER = "이미지 생성 키를 넣는 자리입니다. 키를 저장해도 그림을 만들지 않습니다. 연결은 나중에 이 함수에 붙입니다.";

export function requestGeneratedLooks(key) {
  if (!key) return { ok: false, message: "키가 없습니다. 넣어 둔 생성 참고 이미지 3장을 사용합니다." };
  return { ok: false, message: "생성 서비스는 아직 연결하지 않았습니다. 키는 이 브라우저에만 남고, 새 그림은 만들지 않습니다." };
}

export function tintLook(look, warm) {
  const w = Number(warm) || 0;
  if (!look || !w) return look;
  const shift = (hex) => {
    const n = parseInt(String(hex).slice(1), 16);
    const ch = (v) => Math.max(0, Math.min(255, v));
    const r = ch(((n >> 16) & 255) + w * 26);
    const g = ch(((n >> 8) & 255) + w * 8);
    const b = ch((n & 255) - w * 26);
    return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
  };
  return { ...look, wall: shift(look.wall), glass: shift(look.glass), roof: shift(look.roof), base: shift(look.base), sky: shift(look.sky) };
}

export function referenceSvg(look, basis) {
  const floors = Math.max(1, basis.floors || 1);
  const band = Math.min(18, 200 / floors);
  const bw = 96;
  const bh = band * floors;
  const x = 28;
  const y = 236 - bh;
  let bands = "";
  for (let i = 0; i < floors; i++) {
    const yy = y + i * band;
    const fill = i === floors - 1 ? look.base : look.wall;
    bands += '<rect x="' + x + '" y="' + yy.toFixed(1) + '" width="' + bw + '" height="' + (band - 1.2).toFixed(1) + '" fill="' + fill + '"/>';
    const win = i === floors - 1 ? 1 : 3;
    for (let k = 0; k < win; k++) {
      bands += '<rect x="' + (x + 10 + k * 28) + '" y="' + (yy + 3).toFixed(1) + '" width="16" height="' + Math.max(4, band - 8).toFixed(1) + '" fill="' + look.glass + '" stroke="' + look.glassInk + '" stroke-width="0.6"/>';
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 280" role="img" aria-label="' + look.name + '">'
    + '<rect width="320" height="280" fill="' + look.sky + '"/>'
    + '<text x="12" y="18" font-size="12" font-weight="700" fill="#3a2e24">' + look.name + "</text>"
    + '<text x="12" y="34" font-size="10" fill="#6b5c50">' + look.mood + "</text>"
    + '<rect x="8" y="214" width="304" height="28" fill="#d9d3c5"/>'
    + bands
    + '<rect x="' + x + '" y="' + (y - 6) + '" width="' + bw + '" height="6" fill="' + look.roof + '"/>'
    + '<rect x="150" y="48" width="78" height="70" fill="' + look.paper + '" stroke="#c8bfb4"/>'
    + '<text x="189" y="62" font-size="9" text-anchor="middle" fill="#6b5c50">로비</text>'
    + '<rect x="160" y="70" width="58" height="36" fill="' + look.base + '"/>'
    + '<rect x="238" y="48" width="70" height="70" fill="#efe8dc" stroke="#c8bfb4"/>'
    + '<text x="273" y="62" font-size="9" text-anchor="middle" fill="#6b5c50">주변</text>'
    + '<rect x="248" y="78" width="18" height="28" fill="#c5c9cc"/>'
    + '<rect x="270" y="70" width="22" height="36" fill="#b7b3ae"/>'
    + '<text x="12" y="258" font-size="9" fill="#6b5c50">준비된 샘플 그림 · 사진 아님 · 층 칸 ' + floors + "개(지금 기준)</text>"
    + '<text x="12" y="272" font-size="9" fill="#6b5c50">비율 스케치입니다. 치수 도면이 아닙니다.</text>'
    + "</svg>";
}

export function paletteFromPixels(data) {
  let r = 0, g = 0, b = 0, n = 0;
  let dark = { s: 999, hex: "#666666" };
  let light = { s: -1, hex: "#dddddd" };
  for (let i = 0; i < data.length; i += 4) {
    const R = data[i], G = data[i + 1], B = data[i + 2];
    r += R; g += G; b += B; n += 1;
    const lum = R + G + B;
    const hex = "#" + [R, G, B].map((v) => v.toString(16).padStart(2, "0")).join("");
    if (lum < dark.s) dark = { s: lum, hex };
    if (lum > light.s) light = { s: lum, hex };
  }
  const avg = "#" + [r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("");
  return {
    id: "upload",
    name: "올린 그림",
    mood: "올린 그림에서 색만 추정",
    wall: avg, wallInk: dark.hex, glass: light.hex, glassInk: dark.hex,
    roof: dark.hex, base: avg, paper: "#f7f4ef", sky: "#e7eef2", sun: "#fff6e8",
    rough: 0.8, metal: 0.05, uploaded: true,
  };
}
