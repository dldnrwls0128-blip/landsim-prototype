// 착공~준공 사이 공사 단계. 기간은 가정이며 공표된 표준 공기를 쓰지 않습니다.
export const STAGE_DEFS = [
  { id: "earth", name: "가설·토공" },
  { id: "found", name: "기초" },
  { id: "frame", name: "골조" },
  { id: "skin", name: "외장" },
  { id: "mep", name: "전기·설비" },
  { id: "finish", name: "마감" },
  { id: "inspect", name: "준공 검사" },
];

export const DEFAULT_MONTHS = [2, 2, 10, 4, 3, 2, 1];

export const DURATION_NOTE = "단계 기간은 가정입니다. 공표된 표준 공기를 인용하지 않았습니다. 합이 자금 일정의 착공~준공 개월과 다르면 막대만 그 안에 비율로 넣습니다.";

export function scaleMonths(months, target) {
  const src = months.map((n) => Math.max(0, Math.round(+n || 0)));
  const sum = src.reduce((s, n) => s + n, 0);
  const goal = Math.max(0, target | 0);
  if (!goal) return src.map(() => 0);
  if (!sum) return src.map((_, i) => (i === 0 ? goal : 0));
  if (sum === goal) return src;
  const raw = src.map((n) => (n * goal) / sum);
  const base = raw.map((n) => Math.floor(n));
  let left = goal - base.reduce((s, n) => s + n, 0);
  const order = raw.map((n, i) => [n - Math.floor(n), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < left; k++) base[order[k % order.length][1]] += 1;
  return base;
}

export function stagePlan(months, nConstr) {
  const input = (months && months.length === STAGE_DEFS.length ? months : DEFAULT_MONTHS).map((n) => Math.max(0, Math.round(+n || 0)));
  const scaled = scaleMonths(input, nConstr);
  let t = 0;
  const bars = STAGE_DEFS.map((d, i) => {
    const len = scaled[i];
    const bar = { id: d.id, name: d.name, months: len, input: input[i], start: t, end: t + len };
    t += len;
    return bar;
  });
  const sumInput = input.reduce((s, n) => s + n, 0);
  return {
    bars,
    input,
    sumInput,
    nConstr: nConstr | 0,
    matched: sumInput === (nConstr | 0),
    at(elapsed) {
      const e = Math.max(0, Math.min(nConstr | 0, elapsed));
      let bar = bars[bars.length - 1];
      for (const b of bars) {
        if (e >= b.start && (e < b.end || b.end === b.start)) { bar = b; break; }
      }
      if (e >= (nConstr | 0) && bars.length) bar = bars[bars.length - 1];
      let floorsFrac = 1;
      if (bar.id === "earth" || bar.id === "found") floorsFrac = 0;
      else if (bar.id === "frame") floorsFrac = bar.months > 0 ? Math.min(1, (e - bar.start + 1) / bar.months) : 1;
      return { id: bar.id, name: bar.name, elapsed: e, floorsFrac, start: bar.start, end: bar.end };
    },
  };
}

const FRAME = new Set(["SLAB", "WALL", "STAIR", "ELEV", "EXCAV", "RAMP"]);
const SKIN = new Set([...FRAME, "WINDOW", "ROOF", "DOOR", "LOUVER"]);
const MEP = new Set([...SKIN, "MECH", "ELEC", "FIRE", "WATER", "SHAFT", "ODU", "GEN", "SEWER", "STORM"]);

export function solidVisible(s, phase) {
  if (!phase) return true;
  const id = phase.id;
  const fl = s.floor;
  if (id === "earth") return s.layer === "EXCAV" || s.layer === "STORM" || s.layer === "SEWER";
  if (id === "found") {
    if (fl >= 1) return false;
    return ["EXCAV", "STORM", "SEWER", "RAMP", "PARK", "SLAB", "WALL"].includes(s.layer);
  }
  if (fl >= 1 && fl !== 99 && fl > phase.floors) return false;
  if (fl === 99 && (id === "frame" || id === "earth" || id === "found")) return false;
  if (id === "frame") return FRAME.has(s.layer);
  if (id === "skin") return SKIN.has(s.layer);
  if (id === "mep") return MEP.has(s.layer);
  return true;
}

export function moneyAt(rows, month) {
  let constr = 0;
  let draw = 0;
  if (!rows) return { constr, draw };
  for (const row of rows) {
    if (row.month > month) break;
    for (const [k, v] of Object.entries(row)) {
      if (!v) continue;
      if (k.startsWith("use:공사비")) constr += v;
      if (k.startsWith("draw:") && k !== "draw:equity" && k !== "draw:equity_gap") draw += v;
    }
  }
  return { constr, draw };
}
