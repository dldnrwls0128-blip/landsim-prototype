import { DISCIPLINES, COST_INDEX, DISCIPLINE_NOTE } from "./config.js";

export function indexFactor(applied, base = COST_INDEX.value) {
  if (!base) return 1;
  return applied / base;
}

// 엔진이 이미 지수 배율을 단가에 곱한 뒤의 공사비를 공종 비중으로 나눈다.
// 비중은 가정. 배율 1이면 기존 총액과 같다.
export function splitCost(result) {
  const hard = result.cost.constr;
  const shareSum = DISCIPLINES.reduce((s, d) => s + d.share, 0) || 1;
  const rows = DISCIPLINES.map((d) => ({
    id: d.id,
    name: d.name,
    share: d.share / shareSum,
    amount: hard * (d.share / shareSum),
    status: d.status,
    curve: d.curve,
  }));
  return { rows, total: hard, note: DISCIPLINE_NOTE };
}

export function civilQuantities(result, site, depth, margin) {
  const fp = result.floors[0]?.plate;
  if (!fp || !(depth > 0)) return null;
  const w = fp.w + 2 * margin;
  const d = fp.h + 2 * margin;
  const area = w * d;
  const perim = 2 * (w + d);
  return {
    depth,
    margin,
    excavM3: area * depth,
    shoringM2: perim * depth,
    status: "가정",
    note: "터파기 체적과 흙막이 면적은 지하 1개 층 깊이와 건물 밖 여유를 사용자가 넣은 값으로 곱한 것입니다. 흙막이 공법이나 법정 이격이 아닙니다.",
  };
}
