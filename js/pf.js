// PF 월별 자금 모델. pf_sim.py의 계산 순서를 옮긴 것입니다.
// 단위는 백만원. 금리·수수료는 입력값이며 이 파일에 시장 금리를 적지 않습니다.

const TRANCHE_ORDER = ["equity", "junior", "mezz", "senior"];
const REPAY_ORDER = ["senior", "mezz", "junior"];
export const TRANCHE_KO = { senior: "선순위", mezz: "중순위", junior: "후순위", bridge: "브릿지", refi: "리파이낸싱", interim: "중도금대출" };

export function g(d, k, def = 0) {
  if (d == null) return def;
  const v = d[k];
  return v == null ? def : v;
}

function clone(o) { return JSON.parse(JSON.stringify(o)); }

export function deepMerge(a, b) {
  const out = clone(a || {});
  for (const [k, v] of Object.entries(b || {})) {
    if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) out[k] = deepMerge(out[k], v);
    else out[k] = clone(v);
  }
  return out;
}

function scurveWeights(n, shape) {
  if (n <= 0) return [];
  if (shape === "linear") return Array(n).fill(1 / n);
  const F = (t) => (1 - Math.cos(Math.PI * t)) / 2;
  return Array.from({ length: n }, (_, i) => F((i + 1) / n) - F(i / n));
}

function discWeights(n, start, end, curve) {
  if (n <= 0) return [];
  const i0 = Math.max(0, Math.min(n - 1, Math.floor(start * n + 1e-9)));
  const i1 = Math.max(i0 + 1, Math.min(n, Math.ceil(end * n - 1e-9)));
  const k = i1 - i0;
  let base;
  if (curve === "linear") base = Array(k).fill(1 / k);
  else if (curve === "front") base = Array.from({ length: k }, (_, j) => k - j);
  else if (curve === "back") base = Array.from({ length: k }, (_, j) => j + 1);
  else base = scurveWeights(k, "s");
  const sm = base.reduce((s, x) => s + x, 0);
  base = base.map((x) => x / sm);
  return Array(i0).fill(0).concat(base, Array(n - i1).fill(0));
}

export function irrMonthly(flows) {
  if (!flows || !flows.some((x) => x < 0) || !flows.some((x) => x > 0)) return null;
  const f = (r) => flows.reduce((s, x, i) => s + x / Math.pow(1 + r, i), 0);
  let lo = -0.5, hi = 1;
  if (f(lo) * f(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export function annualize(rm) { return rm == null ? null : Math.pow(1 + rm, 12) - 1; }

export function npvEquity(flows, ratePa) {
  const r = Math.pow(1 + ratePa, 1 / 12) - 1;
  return flows.reduce((s, x, i) => s + x / Math.pow(1 + r, i), 0);
}

export function buildSchedule(cfg) {
  const s = cfg.schedule;
  const dp = g(s, "delay_permit_months", 0) | 0;
  const dc = g(s, "delay_construction_months", 0) | 0;
  const sc = {};
  sc.m_land_contract = 0;
  sc.m_land_balance = s.land_balance_month | 0;
  sc.m_design_end = s.design_months | 0;
  sc.m_review_end = sc.m_design_end + (s.review_months | 0);
  sc.m_permit = sc.m_review_end + (s.permit_months | 0) + dp;
  sc.m_pf = Math.max(sc.m_permit + (s.pf_after_permit_months | 0), sc.m_land_balance + 1);
  sc.m_start = sc.m_pf + (s.construction_start_after_pf_months | 0);
  sc.n_constr = (s.construction_months | 0) + dc;
  sc.m_complete = sc.m_start + sc.n_constr;
  sc.m_open = sc.m_complete + (g(s, "preopen_months", 1) | 0);
  const mode = cfg.meta.mode;
  if (mode === "sale") sc.m_end = sc.m_complete + (g(cfg.sales, "balance_lag_months", 1) | 0) + (g(s, "tail_months", 3) | 0);
  else {
    sc.m_end = sc.m_open + (cfg.exit.hold_months_after_open | 0);
    sc.m_refi = cfg.refinance && cfg.refinance.enabled ? sc.m_open + (cfg.refinance.months_after_open | 0) : null;
  }
  sc.bridge_maturity = sc.m_land_balance + (g(cfg.financing.bridge, "term_months", 12) | 0);
  return sc;
}

export function stageLabel(m, sc, mode) {
  if (m < sc.m_land_balance) return "토지계약(계약금)";
  if (m === sc.m_land_balance) return "토지잔금·브릿지 실행";
  if (m < sc.m_permit) return "설계·건축심의·허가(브릿지)";
  if (m < sc.m_pf) return "허가완료·본PF 협의";
  if (m === sc.m_pf) return "본PF 전환(브릿지 상환)·신탁·시공사 책준";
  if (m <= sc.m_start) return "착공 준비";
  if (m < sc.m_complete) return mode === "sale" ? "공사(분양/중도금)" : "공사";
  if (m === sc.m_complete) return "준공(사용승인)";
  if (mode === "sale") return "잔금·PF 상환·정산";
  if (sc.m_refi != null && m < sc.m_refi) return "운영 램프업(PF 이자)";
  if (sc.m_refi != null && m === sc.m_refi) return "리파이낸싱";
  if (m >= sc.m_end) return "엑시트(매각)";
  return "운영";
}

function zeros(n) { return Array(n).fill(0); }

export function planFlows(cfg, sc) {
  const mode = cfg.meta.mode;
  const M = sc.m_end + 1;
  const L = cfg.land, C = cfg.costs;
  const uses = {};
  const add = (key, m, amt) => {
    if (m < 0 || m >= M || !amt) return;
    if (!uses[key]) uses[key] = zeros(M);
    uses[key][m] += amt;
  };
  const price = L.price;
  add("토지대(계약금)", 0, price * L.down_payment_pct);
  add("토지대(잔금)", sc.m_land_balance, price * (1 - L.down_payment_pct));
  add("취득세·등기·중개", sc.m_land_balance, price * (g(L, "acquisition_tax_pct") + g(L, "brokerage_etc_pct")));
  add("철거·부지정리", sc.m_land_balance + 1, g(L, "demolition_cost"));
  const K = C.construction;
  const base = K.gfa_m2 * K.unit_cost_per_m2;
  const constr = base * (1 + g(K, "contingency_pct"));
  const nC = sc.n_constr;
  const disc = K.disciplines;
  let parts;
  if (disc && disc.length) {
    const totSh = disc.reduce((s, d) => s + d.share_pct, 0);
    parts = disc.map((d) => [d.name, d.share_pct / totSh, discWeights(nC, g(d, "start_pct", 0), g(d, "end_pct", 1), d.curve || "s")]);
  } else parts = [["기성", 1, scurveWeights(nC, typeof K.curve === "string" ? K.curve : "s")]];
  const prog = zeros(M);
  let cum = 0;
  const retPct = g(K, "retention_pct");
  for (let i = 0; i < nC; i++) {
    const m = sc.m_start + 1 + i;
    const wi = parts.reduce((s, p) => s + p[1] * p[2][i], 0);
    cum += wi;
    if (m < M) prog[m] = cum;
    for (const [nm, sh, w] of parts) add("공사비(" + nm + ")", m, constr * sh * w[i] * (1 - retPct));
  }
  for (let m = sc.m_complete; m < M; m++) prog[m] = 1;
  add("공사비(유보금 지급)", sc.m_complete + (g(K, "retention_release_months", 3) | 0), constr * retPct);
  for (let i = 0; i < sc.m_design_end; i++) add("설계비", i, constr * g(C, "design_fee_pct") / Math.max(sc.m_design_end, 1));
  const nrp = sc.m_permit - sc.m_design_end;
  for (let i = 0; i < nrp; i++) add("심의·허가·부담금 등", sc.m_design_end + i, g(C, "permit_misc_cost") / Math.max(nrp, 1));
  for (let i = 0; i < sc.n_constr; i++) add("감리비", sc.m_start + 1 + i, constr * g(C, "supervision_fee_pct") / sc.n_constr);
  add("보존등기·준공 제세", sc.m_complete, constr * g(C, "completion_tax_pct"));
  add("책임준공 수수료(시공사/신탁)", sc.m_start, constr * g(C, "completion_guarantee_fee_pct_of_construction"));
  add("운영·이자 유보금(적립, 현금보유)", sc.m_complete, g(C, "operating_reserve_at_completion"));
  add("신탁 수수료(일시)", sc.m_pf, g(C, "trust_fee_upfront"));
  for (let m = sc.m_pf; m <= sc.m_complete; m++) add("신탁 수수료(월)", m, g(C, "trust_fee_monthly"));
  const gaEnd = mode === "sale" ? sc.m_end : sc.m_open;
  for (let m = 0; m <= Math.min(gaEnd, M - 1); m++) add("시행사 관리비", m, g(C, "ga_monthly"));
  for (const it of C.other_items || []) add("기타:" + it.name, it.month | 0, it.amount);
  if (mode === "operate") {
    const O = cfg.operations;
    add("FF&E·집기", sc.m_complete, g(O, "ffe_cost"));
    add("개업준비비", sc.m_complete, g(O, "preopening_cost"));
  }
  const receipts = zeros(M);
  const interimBal = zeros(M);
  let unsoldValue = 0, soldAtPf = 0;
  if (mode === "sale") {
    const S = cfg.sales;
    const gross = S.units * S.avg_price;
    const rate = S.sales_rate;
    const s0 = sc.m_permit + (g(S, "presale_start_offset_from_permit", 0) | 0);
    const s1 = Math.min(sc.m_complete, s0 + (S.sales_months | 0) - 1);
    const nsm = Math.max(s1 - s0 + 1, 1);
    const interim = S.interim || [];
    const down = S.down_pct;
    const balPct = 1 - down - interim.reduce((s, x) => s + x.pct, 0);
    if (balPct < -1e-9) throw new Error("계약금+중도금 비율이 100%를 넘습니다");
    const lag = g(S, "balance_lag_months", 1) | 0;
    const saleFee = zeros(M);
    for (let k = 0; k < nsm; k++) {
      const s = s0 + k;
      const share = gross * rate / nsm;
      if (s <= sc.m_pf) soldAtPf += rate / nsm;
      const addR = (m, a) => { if (m >= 0 && m < M) receipts[m] += a; };
      addR(s, share * down);
      for (const it of interim) {
        let mm = s + 1;
        while (mm < M && prog[mm] < it.at_progress - 1e-9) mm++;
        mm = Math.min(mm, sc.m_complete);
        addR(mm, share * it.pct);
        for (let x = mm; x <= Math.min(sc.m_complete + lag, M - 1); x++) interimBal[x] += share * it.pct;
      }
      addR(sc.m_complete + lag, share * balPct);
      if (s >= 0 && s < M) saleFee[s] += share * g(S, "agency_fee_pct");
    }
    add("분양대행·마케팅", s0, g(S, "marketing_fixed"));
    for (let m = 0; m < M; m++) add("분양대행·마케팅", m, saleFee[m]);
    const gamt = gross * rate * (down + interim.reduce((s, x) => s + x.pct, 0));
    const lr = g(S, "land_ratio_of_price", 0.3);
    const brate = lr * g(S, "guarantee_rate_land_pa") + (1 - lr) * g(S, "guarantee_rate_building_pa");
    add("분양보증료(HUG등)", s0, gamt * brate * (sc.m_complete + 1 - s0) / 12);
    unsoldValue = gross * (1 - rate) * (1 - g(S, "unsold_exit_discount", 0.3)) * (1 - g(S, "agency_fee_pct"));
  }
  const noi = zeros(M), rev = zeros(M);
  let noiStab = 0;
  if (mode === "operate") {
    const O = cfg.operations;
    const rn = O.ramp_months | 0;
    const scl = g(O, "occupancy_scale", 1);
    const inc = g(O, "incentive_fee_pct_gop");
    const revK = (k, stab = false) => {
      if (O.model === "rental") {
        let tot = 0;
        for (const c of O.components || []) {
          const oS = Math.min(c.occupancy_stabilized * scl, 1);
          const oO = Math.min(Math.min(g(c, "occupancy_open", c.occupancy_stabilized) * scl, 1), oS);
          const occ = stab || k >= rn ? oS : oO + (oS - oO) * k / Math.max(rn, 1);
          tot += c.qty * c.rent_per_month * occ;
        }
        return tot * (1 + g(O, "ancillary_rev_pct"));
      }
      const occS = O.occupancy_stabilized, occO = Math.min(O.occupancy_open, occS);
      const occ = stab || k >= rn ? occS : occO + (occS - occO) * k / Math.max(rn, 1);
      return O.rooms * O.adr * occ * 365 / 12 * (1 + g(O, "ancillary_rev_pct"));
    };
    const noiOf = (rv) => {
      const gop = rv * (1 - g(O, "variable_opex_pct")) - g(O, "fixed_opex_monthly");
      return rv * (1 - g(O, "variable_opex_pct") - g(O, "mgmt_fee_pct") - g(O, "ffe_reserve_pct")) - g(O, "fixed_opex_monthly") - inc * Math.max(gop, 0);
    };
    for (let m = sc.m_open; m < M; m++) { rev[m] = revK(m - sc.m_open); noi[m] = noiOf(rev[m]); }
    noiStab = noiOf(revK(0, true)) * 12;
  }
  const keys = Object.keys(uses);
  const totM = zeros(M);
  for (let i = 0; i < M; i++) totM[i] = keys.reduce((s, k) => s + (uses[k][i] || 0), 0);
  const future = zeros(M + 1);
  for (let i = M - 1; i >= 0; i--) future[i] = future[i + 1] + totM[i];
  const dep = zeros(M);
  if (sc.m_complete < M) dep[sc.m_complete] = g(C, "operating_reserve_at_completion");
  return { future, dep, uses, prog, receipts, noi, rev, noiStab, constr, unsoldValue, soldAtPf, interimOut: interimBal, M };
}

function num(row, k) { return row[k] || 0; }

export function runOnce(cfg, sc, pl, commits, eqTarget, rateDelta) {
  const mode = cfg.meta.mode;
  const F = cfg.financing, M = pl.M;
  const BR = F.bridge, PF = F.pf;
  const tr = {};
  for (const t of PF.tranches) tr[t.name] = t;
  const names = ["senior", "mezz", "junior"].filter((n) => tr[n]);
  const order = (PF.funding_order || TRANCHE_ORDER).filter((x) => x === "equity" || tr[x]);
  const bal = {}, R = {}, cumdraw = {};
  let cashC = 0, eqIn = 0, eqGap = 0, cumDist = 0;
  const rows = [], eqFlows = [];
  let refiPmt = 0;
  const intTot = {}, feeTot = {};
  let devCost = 0, bridgeTotal = 0, refiShortTot = 0;
  let peakF = [-1e18, 0], peakDebt = [0, 0];
  const sweepPct = g(PF, "sweep_pct", mode === "sale" ? 1 : 0);
  const interimRate = mode === "sale" ? g(cfg.sales, "interim_loan_rate_pa", 0) + rateDelta : 0;
  const interimBorne = mode === "sale" ? !!g(cfg.sales, "interim_interest_borne_by_developer", 1) : false;
  const icrList = [], dscrList = [];
  const loans = ["bridge", ...names, "refi"];
  for (let m = 0; m < M; m++) {
    const row = { month: m, stage: stageLabel(m, sc, mode) };
    for (const [k, arr] of Object.entries(pl.uses)) if (arr[m]) row["use:" + k] = arr[m];
    const baseUses = Object.values(pl.uses).reduce((s, arr) => s + (arr[m] || 0), 0);
    let finCost = 0, interestCash = 0;
    for (const ln of loans) {
      if ((bal[ln] || 0) <= 1e-9) continue;
      let r;
      if (ln === "bridge") { r = BR.rate_pa + rateDelta; if (m > sc.bridge_maturity) r += g(BR, "extension_rate_add_pa"); }
      else if (ln === "refi") r = cfg.refinance.rate_pa + rateDelta;
      else r = tr[ln].rate_pa + rateDelta;
      const iAmt = bal[ln] * r / 12;
      intTot[ln] = (intTot[ln] || 0) + iAmt;
      finCost += iAmt;
      row["int:" + ln] = iAmt;
      if (tr[ln] && tr[ln].pik) { bal[ln] += iAmt; row["pik:" + ln] = iAmt; }
      else {
        const p = Math.min(R[ln] || 0, iAmt);
        R[ln] = (R[ln] || 0) - p;
        interestCash += iAmt - p;
        row["reserve_used:" + ln] = p;
      }
    }
    if (mode === "sale" && interimBorne && pl.interimOut[m] > 0) {
      const ii = pl.interimOut[m] * interimRate / 12;
      intTot.interim = (intTot.interim || 0) + ii;
      finCost += ii; interestCash += ii; row["int:interim"] = ii;
    }
    let fees = 0;
    if (m === sc.m_land_balance && g(BR, "enabled", true)) {
      bridgeTotal = Math.min(BR.ltv * g(BR, "appraisal", cfg.land.price), g(BR, "max_amount", 1e18));
      const f = bridgeTotal * g(BR, "fee_pct");
      fees += f; feeTot.bridge = (feeTot.bridge || 0) + f; row["fee:bridge"] = f;
    }
    if (m === sc.bridge_maturity && sc.m_pf > sc.bridge_maturity && (bal.bridge || 0) > 0) {
      const f = bal.bridge * g(BR, "extension_fee_pct");
      fees += f; feeTot.bridge_ext = (feeTot.bridge_ext || 0) + f; row["fee:bridge_ext"] = f;
    }
    if (m === sc.m_pf) {
      for (const n of names) {
        const f = commits[n] * (g(tr[n], "arrangement_fee_pct") + g(tr[n], "advisory_fee_pct"));
        fees += f; feeTot[n] = (feeTot[n] || 0) + f; row["fee:" + n] = f;
      }
    }
    if (m >= sc.m_pf && m <= sc.m_complete) {
      for (const n of names) {
        const u = Math.max(commits[n] - (cumdraw[n] || 0), 0) * g(tr[n], "undrawn_fee_pa") / 12;
        if (u) { fees += u; feeTot[n + "_undrawn"] = (feeTot[n + "_undrawn"] || 0) + u; row["fee:" + n + "_undrawn"] = u; }
      }
    }
    const cashIn = pl.receipts[m] + pl.noi[m];
    row["in:sales"] = pl.receipts[m];
    row["in:noi"] = pl.noi[m];
    let srcOther = 0;
    if (m === sc.m_land_balance && g(BR, "enabled", true)) {
      const resv = Math.min(bridgeTotal, g(BR, "interest_reserve_months") * bridgeTotal * (BR.rate_pa + rateDelta) / 12);
      bal.bridge = (bal.bridge || 0) + bridgeTotal;
      cumdraw.bridge = (cumdraw.bridge || 0) + bridgeTotal;
      R.bridge = (R.bridge || 0) + resv;
      srcOther += bridgeTotal - resv;
      row["draw:bridge"] = bridgeTotal;
      row.bridge_reserve = resv;
    }
    let mandatory = 0, extraIn = 0;
    if (m === sc.m_pf && (bal.bridge || 0) > 0) {
      cashC += R.bridge || 0; R.bridge = 0;
      mandatory += bal.bridge; row["repay:bridge"] = bal.bridge; bal.bridge = 0;
    }
    if (mode === "operate" && sc.m_refi === m) {
      const RF = cfg.refinance;
      const value = pl.noiStab / RF.cap_rate;
      const r = RF.rate_pa + rateDelta;
      const am = g(RF, "amort_years", 0) | 0;
      const const_ = am > 0 && r > 0 ? (r / 12) / (1 - Math.pow(1 + r / 12, -12 * am)) * 12 : r;
      const size = Math.min(RF.ltv_max * value, const_ > 0 ? pl.noiStab / (RF.dscr_min * const_) : 1e18);
      refiPmt = am > 0 ? size * const_ / 12 : 0;
      const f = size * g(RF, "fee_pct");
      fees += f; feeTot.refi = (feeTot.refi || 0) + f; row["fee:refi"] = f;
      for (const n of names) {
        cashC += R[n] || 0; R[n] = 0;
        if ((bal[n] || 0) > 0) { mandatory += bal[n]; row["repay:" + n] = bal[n]; bal[n] = 0; }
      }
      bal.refi = (bal.refi || 0) + size;
      extraIn += size;
      row["draw:refi"] = size;
      row.refi_value = value;
      const short = Math.max(mandatory + f - size, 0);
      row.refi_shortfall = short;
      refiShortTot += short;
      row.refi_size = size;
    }
    if (mode === "operate" && refiPmt > 0 && sc.m_refi != null && m > sc.m_refi && (bal.refi || 0) > 1e-9 && m < sc.m_end) {
      const pr = Math.min(bal.refi, Math.max(refiPmt - num(row, "int:refi"), 0));
      mandatory += pr; bal.refi -= pr;
      row["repay:refi"] = num(row, "repay:refi") + pr;
      row.amort_principal = pr;
    }
    let exitProceeds = 0;
    if (m === sc.m_end) {
      if (mode === "operate") {
        const EX = cfg.exit;
        const value = pl.noiStab / EX.cap_rate;
        exitProceeds = value * (1 - g(EX, "sale_cost_pct"));
        row.exit_value = value;
        row["in:exit"] = exitProceeds;
      } else { exitProceeds = pl.unsoldValue; row["in:unsold_liq"] = exitProceeds; }
      if (mode === "operate") {
        for (const ln of ["refi", ...names]) {
          cashC += R[ln] || 0; R[ln] = 0;
          if ((bal[ln] || 0) > 0) { mandatory += bal[ln]; row["repay:" + ln] = num(row, "repay:" + ln) + bal[ln]; bal[ln] = 0; }
        }
      }
    }
    const usesTotal = baseUses + fees + interestCash;
    if (m <= sc.m_complete) devCost += baseUses + fees + finCost;
    let need = usesTotal + mandatory - cashIn - srcOther - extraIn - exitProceeds - cashC;
    cashC = 0;
    let eqContrib = 0;
    const dep = pl.dep[m];
    if (need > 0) {
      for (const src of order) {
        if (need <= 1e-9) break;
        if (src === "equity") {
          const a = Math.min(need, Math.max(eqTarget - eqIn, 0));
          eqIn += a; eqContrib += a; need -= a; row["draw:equity"] = a;
        } else {
          if (m < sc.m_pf || m > sc.m_complete + (g(PF, "draw_tail_months", 0) | 0)) continue;
          const a = Math.min(need, Math.max(commits[src] - (cumdraw[src] || 0), 0));
          if (a > 0) { bal[src] = (bal[src] || 0) + a; cumdraw[src] = (cumdraw[src] || 0) + a; need -= a; row["draw:" + src] = a; }
        }
      }
      if (need > 1e-9) { eqGap += need; eqIn += need; eqContrib += need; row["draw:equity_gap"] = need; need = 0; }
      cashC = 0;
    } else cashC = -need;
    cashC += dep;
    row.reserve_deposit = dep;
    if (m === sc.m_pf) {
      for (const n of names) {
        const rm = g(tr[n], "interest_reserve_months");
        if (rm > 0) {
          const a = Math.min(Math.max(commits[n] - (cumdraw[n] || 0), 0), rm * commits[n] * (tr[n].rate_pa + rateDelta) / 12);
          bal[n] = (bal[n] || 0) + a; cumdraw[n] = (cumdraw[n] || 0) + a; R[n] = (R[n] || 0) + a;
          row["reserve_draw:" + n] = a;
        }
      }
    }
    let eqDist = 0;
    const sweepOk = (mode === "sale" && m >= sc.m_complete) || (mode === "operate" && sweepPct > 0 && m >= sc.m_open);
    if (cashC > 1e-9 && sweepOk) {
      let avail = Math.max(cashC - pl.future[m + 1], 0) * (sweepPct > 0 ? sweepPct : 1);
      for (const n of REPAY_ORDER) {
        if (names.includes(n) && (bal[n] || 0) > 0 && avail > 0) {
          const a = Math.min(avail, bal[n]);
          bal[n] -= a; avail -= a; cashC -= a;
          row["repay:" + n] = num(row, "repay:" + n) + a;
          if (bal[n] <= 1e-9) { cashC += R[n] || 0; R[n] = 0; }
        }
      }
    }
    if (cashC > 1e-9) {
      const totDebt = ["bridge", "refi", ...names].reduce((s, x) => s + (bal[x] || 0), 0);
      const allow = mode === "sale" ? ((m >= sc.m_complete && totDebt <= 1e-6) || m === sc.m_end) : ((sc.m_refi != null && m >= sc.m_refi) || m === sc.m_end);
      if (allow) {
        const keep = m === sc.m_end ? 0 : Math.max(g(cfg.financing, "min_cash_reserve", 0), pl.future[m + 1]);
        eqDist = Math.max(cashC - keep, 0);
        cashC -= eqDist;
        cumDist += eqDist;
      }
    }
    if (mode === "operate" && m > sc.m_open) {
      const inte = ["refi", ...names].reduce((s, x) => s + num(row, "int:" + x), 0);
      if (inte > 0 && pl.noi[m] > 0 && m >= sc.m_open + (cfg.operations.ramp_months | 0)) {
        icrList.push(pl.noi[m] / inte);
        const ds = inte + num(row, "amort_principal");
        if (sc.m_refi != null && m > sc.m_refi && ds > 0) dscrList.push(pl.noi[m] / ds);
      }
    }
    const debt = ["bridge", "refi", ...names].reduce((s, x) => s + (bal[x] || 0), 0);
    row["bal:bridge"] = bal.bridge || 0;
    row["bal:refi"] = bal.refi || 0;
    for (const n of names) row["bal:" + n] = bal[n] || 0;
    const reserveSum = Object.values(R).reduce((s, v) => s + (v || 0), 0);
    row.cash_end = cashC + reserveSum;
    row.uses_total = usesTotal + mandatory - dep;
    row.eq_contrib = eqContrib;
    row.eq_dist = eqDist;
    row.eq_net = eqDist - eqContrib;
    eqFlows.push(eqDist - eqContrib);
    const pf = (eqIn - cumDist) + debt - cashC - reserveSum;
    if (pf > peakF[0]) peakF = [pf, m];
    if (debt > peakDebt[0]) peakDebt = [debt, m];
    rows.push(row);
  }
  const debtEnd = ["bridge", "refi", ...names].reduce((s, x) => s + (bal[x] || 0), 0);
  return {
    rows, eqFlows, devCost, eqIn, eqGap, peakFunding: peakF, peakDebt, intTot, feeTot, debtEnd,
    icr: icrList, refiShort: refiShortTot, dscr: dscrList, names, commits, eqTarget,
  };
}

export function solve(cfg, rateDelta = 0) {
  const sc = buildSchedule(cfg);
  const pl = planFlows(cfg, sc);
  const PF = cfg.financing.pf;
  let total = Object.values(pl.uses).reduce((s, a) => s + a.reduce((x, y) => x + y, 0), 0) * 1.1 + 1;
  let res, iters = 0;
  for (let it = 0; it < 80; it++) {
    const commits = {};
    for (const t of PF.tranches) commits[t.name] = t.ltc * total;
    const eqTarget = Math.max(total - Object.values(commits).reduce((s, v) => s + v, 0), 0);
    res = runOnce(cfg, sc, pl, commits, eqTarget, rateDelta);
    const neu = res.devCost;
    iters = it + 1;
    if (Math.abs(neu - total) < 0.005) break;
    total = 0.5 * total + 0.5 * neu;
  }
  res.sc = sc;
  res.pl = pl;
  res.totalCost = res.devCost;
  res.iters = iters;
  return res;
}

export function metrics(cfg, res) {
  const flows = res.eqFlows;
  const contrib = res.rows.reduce((s, r) => s + r.eq_contrib, 0);
  const dist = res.rows.reduce((s, r) => s + r.eq_dist, 0);
  const profit = dist - contrib;
  const irrA = annualize(irrMonthly(flows));
  const yrs = res.sc.m_end / 12;
  const roe = contrib > 0 ? profit / contrib : null;
  const tot = res.totalCost;
  const interest = Object.values(res.intTot).reduce((s, v) => s + v, 0);
  const fees = Object.values(res.feeTot).reduce((s, v) => s + v, 0);
  return {
    totalCost: tot,
    equityIn: contrib,
    equityOut: dist,
    profit,
    multiple: contrib > 0 ? dist / contrib : null,
    irr: irrA,
    roe,
    roeAnnual: roe != null && yrs > 0 ? roe / yrs : null,
    margin: tot > 0 ? profit / tot : null,
    peakFunding: res.peakFunding[0],
    peakFundingMonth: res.peakFunding[1],
    peakDebt: res.peakDebt[0],
    peakDebtMonth: res.peakDebt[1],
    interest,
    fees,
    financeCost: interest + fees,
    equityGap: res.eqGap,
    debtEnd: res.debtEnd,
    commits: res.commits,
    equityTarget: res.eqTarget,
    months: res.sc.m_end,
    iters: res.iters,
    refiShort: res.refiShort,
    minDscr: res.dscr.length ? Math.min(...res.dscr) : null,
    minIcr: res.icr.length ? Math.min(...res.icr) : null,
    ltc: tot > 0 ? Object.values(res.commits).reduce((s, v) => s + v, 0) / tot : null,
    intTot: res.intTot,
    feeTot: res.feeTot,
  };
}

// 안정화된 해의 운영현금. 매각 차익은 넣지 않는다.
// 재산세·보험은 입력에 없으면 0이고, 호출하는 쪽에서 확인 필요로 표시한다.
export function operatingYear(cfg, res) {
  if (!cfg || cfg.meta.mode !== "operate" || !cfg.operations) return null;
  const O = cfg.operations;
  const sc = res.sc;
  const start = sc.m_refi != null ? sc.m_refi + 1 : sc.m_open;
  const slice = res.rows.filter((r) => r.month >= start && r.month < start + 12);
  const interest = slice.reduce((s, r) => s + (r["int:refi"] || 0) + (r["int:senior"] || 0) + (r["int:mezz"] || 0) + (r["int:junior"] || 0), 0);
  const principal = slice.reduce((s, r) => s + (r.amort_principal || 0), 0);
  const at = annualAt(O, O.occupancy_stabilized, 1);
  const tax = 0;
  const noi = at.noi - tax;
  const cash = noi - interest - principal;
  const ds = interest + principal;
  let eqIn = 0, eqOut = 0, refiBack = 0, refiExtra = 0;
  for (const r of res.rows) {
    if (sc.m_refi != null && r.month > sc.m_refi) break;
    eqIn += r.eq_contrib || 0;
    eqOut += r.eq_dist || 0;
    if (r.month === sc.m_refi) { refiBack += r.eq_dist || 0; refiExtra += r["draw:equity_gap"] || 0; }
  }
  const netEquity = eqIn - eqOut;
  const be = breakevenOcc(O, ds);
  return {
    revenue: at.annRev,
    opex: at.opex,
    variable: at.variable,
    fixed: at.fixed,
    ffe: at.ffe,
    fee: at.fee,
    mgmt: at.mgmt,
    incentive: at.incentive,
    tax,
    noi,
    interest,
    principal,
    cash,
    dscr: ds > 1 ? noi / ds : null,
    equityIn: eqIn,
    equityBack: refiBack,
    equityExtra: refiExtra,
    netEquity,
    coc: netEquity > 1 ? cash / netEquity : null,
    payback: cash > 1 && netEquity > 1 ? netEquity / cash : null,
    breakeven: be,
    model: O.model === "rental" ? "rental" : "hotel",
    occupancy: O.model === "rental" ? null : O.occupancy_stabilized,
    rentOcc: O.model === "rental" && O.components && O.components[0] ? O.components[0].occupancy_stabilized : null,
  };
}

function annualAt(O, hotelOcc, rentScale) {
  let rvM = 0;
  if (O.model === "rental") {
    for (const c of O.components || []) {
      const occ = Math.min(Math.max(c.occupancy_stabilized, 0) * rentScale, 1);
      rvM += c.qty * c.rent_per_month * occ;
    }
    rvM *= 1 + g(O, "ancillary_rev_pct");
  } else {
    const occ = Math.min(Math.max(hotelOcc, 0), 1);
    rvM = O.rooms * O.adr * occ * 365 / 12 * (1 + g(O, "ancillary_rev_pct"));
  }
  const annRev = rvM * 12;
  const variable = annRev * g(O, "variable_opex_pct");
  const fixed = g(O, "fixed_opex_monthly") * 12;
  const mgmt = annRev * g(O, "mgmt_fee_pct");
  const ffe = annRev * g(O, "ffe_reserve_pct");
  const gop = annRev * (1 - g(O, "variable_opex_pct")) - fixed;
  const incentive = g(O, "incentive_fee_pct_gop") * Math.max(gop, 0);
  return { annRev, variable, fixed, ffe, opex: variable + fixed + ffe, mgmt, incentive, fee: mgmt + incentive, noi: annRev - (variable + fixed + ffe) - (mgmt + incentive) };
}

function breakevenOcc(O, ds) {
  const noiAt = (x) => (O.model === "rental" ? annualAt(O, 0, x).noi : annualAt(O, x, 1).noi);
  const max = O.model === "rental" ? 1 / Math.max(0.05, ...((O.components || []).map((c) => c.occupancy_stabilized || 0.05))) : 1;
  if (noiAt(1e-6) >= ds) return 0;
  if (noiAt(max) < ds) return null;
  let lo = 0, hi = max;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (noiAt(mid) >= ds) hi = mid;
    else lo = mid;
  }
  if (O.model === "rental") {
    const base = (O.components && O.components[0] && O.components[0].occupancy_stabilized) || 1;
    return Math.min(1, base * hi);
  }
  return hi;
}

function withParam(cfg, path, value) {
  const c = clone(cfg);
  let d = c;
  for (let i = 0; i < path.length - 1; i++) d = d[path[i]];
  d[path[path.length - 1]] = value;
  return c;
}

function opsAxis(cfg) {
  if (cfg.meta.mode === "sale") return { path: ["sales", "sales_rate"], name: "분양률", cur: cfg.sales.sales_rate };
  if (cfg.operations && cfg.operations.model === "rental") return { path: ["operations", "occupancy_scale"], name: "입주율배율", cur: g(cfg.operations, "occupancy_scale", 1) };
  return { path: ["operations", "occupancy_stabilized"], name: "안정화점유율", cur: cfg.operations.occupancy_stabilized };
}

export function breakevens(cfg) {
  const axis = opsAxis(cfg);
  const ev = (x) => metrics(cfg, solve(withParam(cfg, axis.path, x)));
  const bis = (pred) => {
    const hi0 = 1;
    if (!pred(ev(hi0))) return null;
    if (pred(ev(0))) return 0;
    let lo = 0, hi = hi0;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (pred(ev(mid))) hi = mid;
      else lo = mid;
    }
    return hi;
  };
  return {
    axis: axis.name,
    repay: bis((m) => m.debtEnd <= 0.5 && m.equityGap <= 0.5),
    breakeven: bis((m) => m.profit >= 0),
  };
}

export function riskFlags(cfg, res, m, be) {
  const mode = cfg.meta.mode, sc = res.sc, R = cfg.risk || {};
  const flags = [];
  const F = (level, tag, msg) => flags.push({ level, tag, msg });
  if (m.equityGap > 0.5) F("높음", "추가출자", "약정이 모자라면 계획 밖 추가출자 " + Math.round(m.equityGap) + "백만원이 필요합니다.");
  if ((m.refiShort || 0) > 0.5) F("높음", "리파이낸싱", "운영 대출 한도가 PF 잔액보다 " + Math.round(m.refiShort) + "백만원 부족합니다.");
  if (m.debtEnd > 0.5) F("높음", "상환불가", "끝나는 달에 갚지 못한 차입이 " + Math.round(m.debtEnd) + "백만원 남습니다.");
  if (sc.m_pf > sc.bridge_maturity) F("높음", "브릿지만기", "본PF 전환(월 " + sc.m_pf + ")이 브릿지 만기(월 " + sc.bridge_maturity + ")보다 늦습니다.");
  const dc = g(cfg.schedule, "delay_construction_months", 0) | 0;
  const allow = Math.max(6, Math.ceil(0.2 * cfg.schedule.construction_months));
  if (dc > 0) F("중간", "공기지연", "공사를 " + dc + "개월 늦춘 가정입니다. 책임준공 여유(6개월 또는 공기 20% 중 긴 쪽=" + allow + "개월)와 겹치는지 확인이 필요합니다.");
  if (mode === "sale") {
    const mn = g(R, "pf_conversion_min_sales_rate", 0);
    if (mn && res.pl.soldAtPf < mn) F("높음", "본PF전환", "본PF를 돌리는 달의 분양률이 가정한 최소 분양률보다 낮습니다.");
    if (be && be.repay == null) F("높음", "상환불가", "분양률 100%로도 차입을 갚지 못합니다.");
    else if (be && be.repay != null && cfg.sales.sales_rate - be.repay < g(R, "sales_margin_pp", 0.1)) F("중간", "분양률여유", "지금 분양률과 상환 하한의 차이가 작습니다.");
  } else if (m.minIcr != null && m.minIcr < g(R, "min_icr", 1.2)) F("높음", "ICR", "안정화 뒤 이자보상배율이 입력 기준보다 낮습니다.");
  const h = g(R, "hurdle_irr", 0);
  if (h && (m.irr == null || m.irr < h)) F("중간", "IRR", "자기자본 IRR이 목표(" + Math.round(h * 100) + "%, 입력값)에 못 미칩니다.");
  if (g(R, "max_ltc", 0) && m.ltc && m.ltc > R.max_ltc) F("중간", "LTC", "차입 약정 비율이 입력한 한도보다 큽니다.");
  return flags;
}

export function sensitivity(cfg, grid) {
  const S = grid || cfg.sensitivity || {};
  const deltas = S.rate_delta_bp || [-100, 0, 100];
  const axis = opsAxis(cfg);
  const vals = S.values || (cfg.meta.mode === "sale" ? [0.6, 0.8, 1] : [0.6, 0.75, 0.85]);
  const out = [];
  const rec = (kind, a, b, c2, d) => {
    const r = solve(c2, d / 10000);
    const m = metrics(c2, r);
    out.push({ kind, a, b, bp: d, irr: m.irr, profit: m.profit, interest: m.interest, peak: m.peakFunding, gap: m.equityGap, debtEnd: m.debtEnd });
  };
  for (const v of vals) for (const d of deltas) rec(axis.name + "×금리", axis.name, v, withParam(cfg, axis.path, v), d);
  for (const dl of S.construction_delay_months || [0, 3, 6]) for (const d of (S.delay_rate_bp || [0])) rec("공기지연×금리", "공사지연(개월)", dl, withParam(cfg, ["schedule", "delay_construction_months"], dl), d);
  return out;
}

export const TIMELINE_STEPS = [
  ["m_land_contract", "토지 계약"],
  ["m_land_balance", "잔금·브릿지"],
  ["m_permit", "건축허가"],
  ["m_pf", "본PF 전환"],
  ["m_start", "착공"],
  ["m_complete", "준공"],
  ["m_open", "영업·잔금"],
  ["m_refi", "리파이낸싱"],
  ["m_end", "상환·매각"],
];
