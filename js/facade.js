// 참고 그림에서 읽은 입면 요소. 층수·높이·바닥 크기는 바꾸지 않습니다.
export const FACADES = {
  brick: {
    id: "brick",
    cols: 3,
    rows: 2,
    sideCols: 2,
    mullion: 0.1,
    lobbyRatio: 0.78,
    canopy: 1.15,
    door: true,
    band: 0.16,
    balcony: 0,
    louver: 0,
    parapet: 1.05,
    screen: true,
    applied: ["세로 3칸·가로 2단 창", "밝은 창틀", "1층 통유리와 캐노피", "층마다 띠", "높은 파라펫", "옥상 설비 가림", "벽돌 결"],
    skipped: ["그림의 7단 층수", "이웃 건물·나무·도로", "사진 속 실내", "층 높이 변경"],
  },
  stone: {
    id: "stone",
    cols: 2,
    rows: 1,
    sideCols: 2,
    mullion: 0.08,
    lobbyRatio: 0.86,
    canopy: 0.28,
    door: true,
    band: 0.1,
    balcony: 0,
    louver: 0,
    parapet: 0.65,
    screen: false,
    applied: ["넓은 2칸 창", "어두운 창틀", "1층 통유리", "얇은 층 띠", "낮은 파라펫", "돌 결"],
    skipped: ["이웃 건물·나무·도로", "사진 속 실내", "발코니(그림에 없음)", "층 높이 변경"],
  },
  metal: {
    id: "metal",
    cols: 4,
    rows: 2,
    sideCols: 3,
    mullion: 0.07,
    lobbyRatio: 0.8,
    canopy: 0.7,
    door: true,
    band: 0.08,
    balcony: 0,
    louver: 0.14,
    parapet: 0.9,
    screen: true,
    applied: ["잘게 나눈 창", "어두운 창틀", "세로 루버", "1층 통유리와 캐노피", "층 띠", "파라펫과 설비 가림", "청동 패널 결"],
    skipped: ["그림의 7단 층수", "이웃 건물·나무·도로", "사진 속 실내", "층 높이 변경"],
  },
};

export function facadeById(id) {
  return FACADES[id] || null;
}

export function facadeShell(plate, facade, lobby) {
  const p = plate;
  const t = 0.2;
  const walls = [
    { x: p.x, y: p.y, w: p.w, h: t, ext: true, side: "s", layer: "WALL" },
    { x: p.x, y: p.y + p.h - t, w: p.w, h: t, ext: true, side: "n", layer: "WALL" },
    { x: p.x, y: p.y, w: t, h: p.h, ext: true, side: "w", layer: "WALL" },
    { x: p.x + p.w - t, y: p.y, w: t, h: p.h, ext: true, side: "e", layer: "WALL" },
  ];
  const openings = [];
  const punch = (side, cols) => {
    const horiz = side === "s" || side === "n";
    const len = horiz ? p.w : p.h;
    const n = Math.max(1, cols);
    const margin = 0.4;
    const gap = facade.mullion;
    const usable = Math.max(0.4, len - margin * 2 - gap * (n - 1));
    const w = usable / n;
    for (let i = 0; i < n; i++) {
      const off = margin + i * (w + gap);
      if (horiz) {
        openings.push({
          kind: "window",
          x: p.x + off,
          y: side === "s" ? p.y : p.y + p.h - t,
          w, h: t, side, layer: "WINDOW", rows: facade.rows,
        });
      } else {
        openings.push({
          kind: "window",
          x: side === "w" ? p.x : p.x + p.w - t,
          y: p.y + off,
          w: t, h: w, side, layer: "WINDOW", rows: facade.rows,
        });
      }
    }
  };
  if (lobby) {
    openings.push({ kind: "window", x: p.x + 0.35, y: p.y, w: Math.max(0.6, p.w - 0.7), h: t, side: "s", layer: "WINDOW", rows: 1, lobby: true });
    punch("n", facade.cols);
    punch("w", facade.sideCols);
    punch("e", facade.sideCols);
  } else {
    punch("s", facade.cols);
    punch("n", facade.cols);
    punch("w", facade.sideCols);
    punch("e", facade.sideCols);
  }
  return { walls, openings };
}
