// landsim 엔진 결과 → PF 입력. 요율은 config의 가정·예시이며, 도면에서 확인된 값이 아닙니다.
import { FINANCE, DISCIPLINES, PF_DEFAULTS, RATE_CARD_SEED } from "./config.js";
import { deepMerge } from "./pf.js";

export function weeklyAdr(day) {
  return (day.monThu * 4 + day.fri + day.sat + day.sun) / 7;
}
export function blendedAdr(card) {
  const keys = ["winter", "spring", "summer", "fall"];
  return keys.reduce((s, k) => s + weeklyAdr(card[k]), 0) / keys.length;
}

function salesBlock(result, rate, site) {
  const alt = result.alt;
  const rev = alt.revenue;
  const units = result.unitCount;
  if (!units || rev.mode === "rent") return null;
  const price = (site && site.econ && site.econ[alt.id + "_price"]) || rev.pricePerNet || 0;
  if (!price) return null;
  const unitWon = price * alt.unitNet * units;
  const retailWon = result.retailGfa > 0 ? result.retailGfa * (rev.retailSalePerGfa || 0) : 0;
  return {
    units,
    avg_price: (unitWon + retailWon) / units / 1e6,
    sales_rate: rate,
    sales_months: 12,
    presale_start_offset_from_permit: 0,
    down_pct: 0.1,
    interim: [
      { pct: 0.1, at_progress: 0.3 },
      { pct: 0.1, at_progress: 0.5 },
      { pct: 0.1, at_progress: 0.7 },
      { pct: 0.1, at_progress: 0.9 },
    ],
    balance_lag_months: 1,
    agency_fee_pct: FINANCE.saleCost,
    marketing_fixed: 150,
    guarantee_rate_land_pa: 0.00133,
    guarantee_rate_building_pa: 0.0015,
    land_ratio_of_price: 0.3,
    interim_loan_rate_pa: 0.05,
    interim_interest_borne_by_developer: 1,
    unsold_exit_discount: 0.3,
  };
}

function hotelOps(result, adrWon, occ, extra) {
  const opex = result.alt.revenue.opex ?? 0.38;
  const ffe = 0.04;
  return {
    model: "hotel",
    rooms: result.unitCount,
    adr: adrWon / 1e6,
    occupancy_open: Math.min(0.45, occ),
    occupancy_stabilized: occ,
    ramp_months: 12,
    ancillary_rev_pct: 0,
    variable_opex_pct: Math.max(opex - ffe, 0),
    mgmt_fee_pct: 0,
    incentive_fee_pct_gop: 0,
    ffe_reserve_pct: ffe,
    fixed_opex_monthly: extra.fixed ?? 0,
    ffe_cost: (result.unitCount * FINANCE.ffePerRoom) / 1e6,
    preopening_cost: 100,
    ...extra.ops,
  };
}

function rentalOps(result, rentWon, vacancy, extra) {
  const occ = 1 - (vacancy ?? 0.07);
  const components = [];
  if (result.unitCount > 0 && rentWon > 0) {
    components.push({
      name: result.alt.use === "숙박" ? "객실" : "세대",
      qty: result.unitCount,
      rent_per_month: rentWon / 1e6,
      occupancy_open: Math.min(0.5, occ),
      occupancy_stabilized: occ,
    });
  }
  const rev = result.alt.revenue;
  if (result.retailGfa > 0 && rev.retailRentPerGfaMonth) {
    components.push({
      name: "근린생활",
      qty: 1,
      rent_per_month: (result.retailGfa * rev.retailRentPerGfaMonth) / 1e6,
      occupancy_open: 0.5,
      occupancy_stabilized: occ,
    });
  }
  return {
    model: "rental",
    components,
    ramp_months: 12,
    ancillary_rev_pct: 0,
    variable_opex_pct: rev.opex ?? 0.15,
    mgmt_fee_pct: 0,
    incentive_fee_pct_gop: 0,
    ffe_reserve_pct: 0.02,
    fixed_opex_monthly: extra.fixed ?? 0,
    ffe_cost: extra.ffe ?? 50,
    preopening_cost: 50,
    occupancy_scale: 1,
  };
}

function shell(site, result, landMillion, delayMonths) {
  const D = PF_DEFAULTS;
  const unit = result.cost.costPerGfa / 1e6;
  const gfa = result.gfaTotal;
  const hard = gfa * unit;
  return {
    meta: { project: (site.address || "대지") + " / " + result.alt.name, mode: "sale", units: "백만원", disclaimer: "사업검토용 계획안(설계도서 아님)" },
    schedule: {
      ...D.schedule,
      construction_months: Math.round(FINANCE.buildYears * 12),
      delay_permit_months: 0,
      delay_construction_months: delayMonths | 0,
    },
    land: {
      price: landMillion,
      down_payment_pct: 0.1,
      acquisition_tax_pct: FINANCE.acqTax,
      brokerage_etc_pct: D.fees.brokerage_etc_pct,
      demolition_cost: 0,
    },
    costs: {
      construction: {
        gfa_m2: gfa,
        unit_cost_per_m2: unit,
        contingency_pct: FINANCE.contingency,
        retention_pct: D.fees.retention_pct,
        retention_release_months: D.fees.retention_release_months,
        curve: "s",
        disciplines: DISCIPLINES.map((d) => ({ name: d.name, share_pct: d.share, start_pct: d.start, end_pct: d.end, curve: d.curve })),
      },
      design_fee_pct: D.fees.design_fee_pct,
      supervision_fee_pct: D.fees.supervision_fee_pct,
      permit_misc_cost: hard * FINANCE.permitEtc,
      completion_tax_pct: D.fees.completion_tax_pct,
      completion_guarantee_fee_pct_of_construction: D.fees.completion_guarantee_fee_pct_of_construction,
      trust_fee_upfront: D.fees.trust_fee_upfront,
      trust_fee_monthly: D.fees.trust_fee_monthly,
      ga_monthly: D.fees.ga_monthly,
      operating_reserve_at_completion: 0,
      other_items: [],
    },
    financing: {
      bridge: { ...D.bridge, appraisal: landMillion },
      pf: { funding_order: ["equity", "junior", "mezz", "senior"], draw_tail_months: 0, sweep_pct: 0, tranches: D.tranches.map((t) => ({ ...t })) },
      min_cash_reserve: 0,
    },
    refinance: { ...D.refinance, cap_rate: result.alt.revenue.capRate || 0.055 },
    exit: { hold_months_after_open: Math.round(FINANCE.holdYears * 12), cap_rate: result.alt.revenue.capRate || 0.055, sale_cost_pct: 0.01 },
    risk: { min_icr: 1.2, hurdle_irr: 0.12, max_ltc: 0.7, pf_conversion_min_sales_rate: 0.5, sales_margin_pp: 0.1, occupancy_margin_pp: 0.1 },
    sales: salesBlock(result, 0.8, site) || {
      units: result.unitCount, avg_price: 0, sales_rate: 0.8, sales_months: 12, down_pct: 0.1, interim: [], balance_lag_months: 1,
    },
  };
}

export function strategyList(result, ui) {
  const alt = result.alt;
  const rev = alt.revenue;
  const adr = ui.adrWon || RATE_CARD_SEED.winter.monThu;
  const stayOcc = rev.mode === "stay" ? (ui.hotelOcc ?? rev.occ) : (ui.hotelOcc ?? 0.75);
  const list = [];
  const saleEligible = !(alt.id === "hotel");
  list.push({
    sid: "sale",
    label: "분양(매각)",
    mode: "sale",
    eligible: saleEligible && (rev.pricePerNet || 0) > 0,
    eligibleNote: alt.id === "hotel" ? "관광호텔 객실을 나눌 수 있는지는 관광진흥법·건축물분양법 확인 전이라 비교에서 빼 두었습니다." : (rev.pricePerNet ? "" : "분양 단가가 없어 계산하지 않습니다."),
    terminal: "분양대금 정산. 안 팔린 호실은 끝나는 달에 할인 처분(가정).",
    override: {},
  });
  if (rev.mode === "stay" || alt.use === "숙박") {
    const direct = hotelOps(result, adr, stayOcc, { fixed: ui.fixedStay ?? 24 });
    list.push({
      sid: "operate_direct",
      label: "직접 운영",
      mode: "operate",
      eligible: result.unitCount > 0,
      eligibleNote: alt.id === "lodging" ? "생활숙박을 숙박업으로 운영할 수 있는지는 확인 필요. 객실 단가·점유율은 가족호텔 시드를 빌려 쓴 가정입니다." : "",
      terminal: "보유 평가(매각비용 0, 미실현).",
      override: { operations: direct, exit: { hold_months_after_open: Math.round(FINANCE.holdYears * 12), sale_cost_pct: 0 } },
    });
    list.push({
      sid: "operate_managed",
      label: "위탁 운영",
      mode: "operate",
      eligible: result.unitCount > 0,
      eligibleNote: "위탁 수수료 3%와 인센티브 10%는 해외 일반 관행을 빌린 가정입니다.",
      terminal: "보유 평가(매각비용 0, 미실현).",
      override: {
        operations: { ...direct, mgmt_fee_pct: 0.03, incentive_fee_pct_gop: 0.1, fixed_opex_monthly: ui.fixedManaged ?? 18 },
        exit: { hold_months_after_open: Math.round(FINANCE.holdYears * 12), sale_cost_pct: 0 },
      },
    });
    list.push({
      sid: "operate_exit",
      label: "운영 후 매각",
      mode: "operate",
      eligible: result.unitCount > 0,
      eligibleNote: "",
      terminal: "보유 뒤 매각(매각비용 1%, 가정).",
      override: { operations: direct, exit: { hold_months_after_open: Math.round(FINANCE.holdYears * 12), sale_cost_pct: 0.01 } },
    });
  } else if (rev.mode === "rent" || (ui.rentWon || 0) > 0) {
    const rent = rev.mode === "rent" ? (ui.rentWon || rev.rentPerUnitMonth) : ui.rentWon;
    const vac = rev.vacancy ?? 0.07;
    const direct = rentalOps(result, rent, vac, { fixed: ui.fixedRent ?? (rev.mode === "rent" ? 3 : 0) });
    const ok = direct.components.length > 0;
    list.push({
      sid: "operate_direct", label: "직접 운영(임대)", mode: "operate", eligible: ok,
      eligibleNote: ok ? "" : "월 임대료를 넣으면 임대 운영을 계산합니다.",
      terminal: "보유 평가(매각비용 0, 미실현).",
      override: { operations: direct, refinance: { cap_rate: rev.capRate || 0.045 }, exit: { hold_months_after_open: Math.round(FINANCE.holdYears * 12), cap_rate: rev.capRate || 0.045, sale_cost_pct: 0 } },
    });
    list.push({
      sid: "operate_managed", label: "위탁 임대", mode: "operate", eligible: ok,
      eligibleNote: "임대관리 수수료 4%는 가정입니다.",
      terminal: "보유 평가(매각비용 0, 미실현).",
      override: {
        operations: { ...direct, mgmt_fee_pct: 0.04, fixed_opex_monthly: ui.fixedRentManaged ?? 1 },
        refinance: { cap_rate: rev.capRate || 0.045 },
        exit: { hold_months_after_open: Math.round(FINANCE.holdYears * 12), cap_rate: rev.capRate || 0.045, sale_cost_pct: 0 },
      },
    });
    list.push({
      sid: "operate_exit", label: "운영 후 매각", mode: "operate", eligible: ok,
      eligibleNote: "",
      terminal: "보유 뒤 매각(매각비용 1%, 가정).",
      override: {
        operations: direct,
        refinance: { cap_rate: rev.capRate || 0.045 },
        exit: { hold_months_after_open: Math.round(FINANCE.holdYears * 12), cap_rate: rev.capRate || 0.045, sale_cost_pct: 0.01 },
      },
    });
  }
  return list;
}

export function configsFor(site, result, ui) {
  const base = shell(site, result, ui.landMillion, ui.delayMonths || 0);
  if (ui.civilExtra) base.costs.other_items.push({ name: "토목 물량 차액", month: base.schedule.land_balance_month + 1, amount: ui.civilExtra });
  return strategyList(result, ui).map((st) => {
    const cfg = deepMerge(base, st.override || {});
    cfg.meta.mode = st.mode;
    cfg.meta.project = result.alt.name + " / " + st.label;
    if (st.mode === "sale" && !(cfg.sales && cfg.sales.avg_price > 0)) st = { ...st, eligible: false, eligibleNote: st.eligibleNote || "분양 단가가 없습니다." };
    return { ...st, altId: result.alt.id, altName: result.alt.name, cfg };
  });
}
