// 토지 사업성 시뮬레이터 — 규칙·단가 설정 (데이터 기반, 코드와 분리)
// status: "검증"=공개자료/사용자 도면으로 확인, "가정"=시뮬레이터 기본 가정값, "확인 필요"=최신 개정·개별 대지 확인 필요
export const VERSION = "landsim v0.2 (2026-12-15)";
export const LABEL = "사업검토용 계획안 (설계도서 아님)";

// 서울특별시 도시계획 조례 제54조(건폐율)·제55조(용적률) 기준값. 지구단위계획·개정 여부는 대지별 확인 필요.
export const ZONES = {
  "제1종전용주거": { bcr: 50, far: 100, residential: true, group: "주거" },
  "제2종전용주거": { bcr: 40, far: 120, residential: true, group: "주거" },
  "제1종일반주거": { bcr: 60, far: 150, residential: true, group: "주거" },
  "제2종일반주거": { bcr: 60, far: 200, residential: true, group: "주거" },
  "제3종일반주거": { bcr: 50, far: 250, residential: true, group: "주거" },
  "준주거":       { bcr: 60, far: 400, residential: false, group: "주거" },
  "중심상업":     { bcr: 60, far: 1000, residential: false, group: "상업" },
  "일반상업":     { bcr: 60, far: 800, residential: false, group: "상업" },
  "근린상업":     { bcr: 60, far: 600, residential: false, group: "상업" },
  "유통상업":     { bcr: 60, far: 600, residential: false, group: "상업" },
  "전용공업":     { bcr: 60, far: 200, residential: false, group: "공업" },
  "일반공업":     { bcr: 60, far: 200, residential: false, group: "공업" },
  "준공업":       { bcr: 60, far: 400, residential: false, group: "공업" },
  "자연녹지":     { bcr: 20, far: 50, residential: false, group: "녹지" },
};
export const ZONE_SOURCE = "서울특별시 도시계획 조례 제54조·제55조 기준값 (지구단위계획·최근 개정은 확인 필요)";

// 용도별 용적률 상한(조례 단서 등). 준공업 공동주택: 조례상 별도 상한 — 2025 개정(지구단위계획 수립 시 400%) 반영 여부 확인 필요
export const USE_FAR_CAP = {
  "준공업": { "공동주택": { far: 250, status: "확인 필요", note: "서울시 도시계획조례 준공업지역 공동주택 용적률 단서(지구단위계획 시 최대 400%, 2025 개정). 소규모 단독 필지는 250% 가정" } },
};

// 용도 허용 (단순화). "조건부"=조례 거리제한·심의 등 별도 확인
export const USE_ALLOWED = {
  "주거": { "공동주택": "허용", "업무": "조건부", "근생": "허용", "숙박": "불가" },
  "상업": { "공동주택": "조건부", "업무": "허용", "근생": "허용", "숙박": "조건부" },
  "공업": { "공동주택": "조건부", "업무": "허용", "근생": "허용", "숙박": "조건부" },
  "녹지": { "공동주택": "불가", "업무": "불가", "근생": "조건부", "숙박": "불가" },
};
export const ZONE_OVERRIDE = { "준주거": { "숙박": "조건부" } };

// 대지안의 공지(서울시 건축조례 별표) — 단순화 가정값(m). 실제는 용도·규모·지역별 상이 → 확인 필요
export const SETBACK = {
  "공동주택": { front: 1.0, side: 0.5, rear: 0.5 },
  "업무":     { front: 1.0, side: 0.5, rear: 0.5 },
  "근생":     { front: 0.5, side: 0.5, rear: 0.5 },
  "숙박":     { front: 1.0, side: 0.5, rear: 0.5 },
};
export const SETBACK_STATUS = "가정";

// 정북방향 일조 사선 (건축법 시행령 제86조): 전용·일반주거지역. 높이 10m 이하 1.5m, 10m 초과 부분 높이의 1/2
export const SUNLIGHT = { upto10: 1.5, ratioAbove10: 0.5, threshold: 10, source: "건축법 시행령 제86조(정북방향 일조)" };

// 주차 (서울시 주차장 조례·주택건설기준 단순화). per = 시설면적 ㎡당 1대 / perUnit = 세대당 대수
export const PARKING = {
  "숙박": { per: 134, status: "검증", note: "관광숙박 1대/134㎡ — 실제 도면 주차 산정식과 일치" },
  "근생": { per: 134, status: "확인 필요", note: "서울시 조례 근린생활 134㎡당 1대 가정" },
  "업무": { per: 100, status: "확인 필요", note: "오피스텔: 업무시설 100㎡당 1대 가정(세대 기준 적용 여부 확인 필요)" },
  "공동주택": { perUnit: [ {maxNet: 30, v: 0.5}, {maxNet: 60, v: 0.8}, {maxNet: 9999, v: 1.0} ], status: "확인 필요", note: "서울시 조례 세대당 기준 단순화(전용30㎡ 이하 0.5, 60㎡ 이하 0.8)" },
  "도시형": { perUnit: [ {maxNet: 30, v: 0.5}, {maxNet: 60, v: 0.6}, {maxNet: 9999, v: 1.0} ], status: "확인 필요", note: "도시형생활주택 소형 세대당 0.5~0.6대 가정(역세권 완화 별도)" },
};
export const PARKING_SUPPLY = {
  surfaceAreaPerSpace: 25, // 필로티 자주식 1대당 소요(통로 포함) ㎡ — 가정
  surfaceShareOfFootprint: 0.75,
  towerArea10: 50.7, // 기계식 10대 1층 바닥면적 — 실제 도면값(사용자 제공) 참고
  towerUnit: 10,
  towerCostPerSpace: 25000000, // 가정
};

// 층고(m) — 가정
export const STOREY = { ground: 4.5, typical: 3.0, hotelTypical: 3.1, hotelGround: 6.0 };

// 코어·복도 (가정)
export const CORE = { area: 24, w: 4.0, corridorSingle: 1.2, corridorDouble: 1.5, corridorHotel: 1.5 };

// 개발 대안 정의. 모든 단가·가격은 "가정" — 실거래/시세 API 연결 전에는 반드시 사용자가 확인
export const ALTERNATIVES = [
  { id: "villa", name: "다세대주택(분양)", use: "공동주택", parkUse: "공동주택", ground: "piloti", unitNet: 45, unitDepth: 9.0,
    netRatio: 0.80, maxFloorsByLaw: 4, maxResGfa: 660, lawNote: "다세대: 주택 쓰는 층 4개 층 이하(필로티 주차 제외)",
    revenue: { mode: "sale", pricePerNet: 9000000 }, costPerGfa: 2600000, color: "#7fb3d5" },
  { id: "urban", name: "도시형생활주택(소형, 분양)", use: "공동주택", parkUse: "도시형", ground: "piloti", unitNet: 26, unitDepth: 7.5,
    netRatio: 0.72, revenue: { mode: "sale", pricePerNet: 11000000 }, costPerGfa: 2700000, color: "#76d7c4" },
  { id: "officetel", name: "오피스텔(분양)", use: "업무", parkUse: "업무", ground: "retail", unitNet: 25, unitDepth: 7.5,
    netRatio: 0.55, revenue: { mode: "sale", pricePerNet: 12000000, retailSalePerGfa: 9000000 }, costPerGfa: 2800000, color: "#f7dc6f" },
  { id: "mixed", name: "근린생활+주거(임대 운영)", use: "공동주택", parkUse: "공동주택", ground: "retail", unitNet: 30, unitDepth: 7.5,
    netRatio: 0.72, retailFloors: 2,
    revenue: { mode: "rent", rentPerUnitMonth: 1000000, retailRentPerGfaMonth: 35000, vacancy: 0.07, opex: 0.15, capRate: 0.045 }, costPerGfa: 2600000, color: "#f0b27a" },
  { id: "hotel", name: "가족호텔(관광숙박, 운영)", use: "숙박", parkUse: "숙박", ground: "lobby", unitNet: 19.3, unitDepth: 6.4,
    netRatio: 0.70, minRoom: 19, revenue: { mode: "stay", adr: 127000, occ: 0.75, opex: 0.38, capRate: 0.055 }, costPerGfa: 3000000, color: "#c39bd3" },
  { id: "lodging", name: "생활숙박시설(분양)", use: "숙박", parkUse: "숙박", ground: "lobby", unitNet: 24, unitDepth: 7.0,
    netRatio: 0.65, revenue: { mode: "sale", pricePerNet: 11000000 }, costPerGfa: 2900000, color: "#e59866" },
];

export const FINANCE = {
  designFee: 0.06,        // 설계·감리 (공사비 대비) 가정
  permitEtc: 0.03,        // 인허가·부담금·각종 분담금 가정
  contingency: 0.03,      // 예비비 가정
  acqTax: 0.046,          // 토지 취득세 등 (토지비 대비) 가정
  saleCost: 0.03,         // 분양 대행·광고 (분양매출 대비) 가정
  ffePerRoom: 12000000,   // 숙박 객실 FF&E 가정
  loanLtc: 0.6, interest: 0.065, // 대출(총사업비 대비)·금리 가정
  buildYears: 2,          // 착공~준공 가정
  holdYears: 5,           // 운영형 보유기간 가정
};

// 숙박 수익 시드: 추천가 프로그램(호텔 디 아르떼) 정상가 평균 2026-12-15~2027-02-12, A타입 금·토 169,000 / 기타 110,000 → 주 가중 약 127,000원
export const HOTEL_SEED = { adr: 127000, source: "추천가 프로그램 정상가 평균(12/15~2/12, 겨울 기간) A타입 요일가중 — 연간값 아님, 추정" };

// 조문 링크 — 2026-12-15 국가법령정보센터에서 확인한 주소만. 수치는 위 ZONES·SUNLIGHT를 바꾸지 않는다.
export const LAW_REFS = {
  bcrFar: {
    configSource: ZONE_SOURCE,
    status: "확인 필요",
    note: "config.js는 서울특별시 도시계획 조례 제54조·제55조라고 적혀 있습니다. 2026-12-15에 확인한 시행본(2026. 3. 30. 서울특별시조례 제10067호)에서는 같은 비율이 제44조(건폐율)·제48조(용적률)에 있습니다. 화면의 건폐율·용적률 숫자는 config 값을 그대로 씁니다.",
    links: [
      { label: "도시계획 조례 제44조(건폐율)", url: "https://www.law.go.kr/LSW/ordinSideInfoP.do?chrClsCd=010202&docCls=jo&joNo=0044&ordinSeq=2116657" },
      { label: "도시계획 조례 제48조(용적률)", url: "https://www.law.go.kr/LSW/ordinSideInfoP.do?chrClsCd=010202&docCls=jo&joNo=0048&ordinSeq=2116657" },
    ],
  },
  sunlight: {
    configSource: SUNLIGHT.source + " — 화면 계산은 config의 10m 이하 1.5m, 초과분 높이의 1/2",
    status: "확인 필요",
    note: "2026-11-10 개정으로 건축법 시행령 제86조 제1항이 삭제되었습니다. 이 화면의 사선 이격은 config.js에 들어 있는 기존 규칙을 그대로 적용하고, 전용·일반주거가 아니면 적용하지 않습니다. 새 조문으로 숫자를 바꾸지 않았습니다.",
    links: [
      { label: "건축법 시행령 제86조", url: "https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%EA%B1%B4%EC%B6%95%EB%B2%95%EC%8B%9C%ED%96%89%EB%A0%B9/%EC%A0%9C86%EC%A1%B0" },
      { label: "건축법 제61조", url: "https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%EA%B1%B4%EC%B6%95%EB%B2%95/%EC%A0%9C61%EC%A1%B0" },
    ],
  },
};

// 건설공사비지수 — 단가 자체가 아니라 시점 배율의 근거. 기준지수와 같으면 배율 1이라 기존 단가와 금액이 같습니다.
export const COST_INDEX = {
  value: 139.48,
  baseYear: 2020,
  asOf: "2026-09 잠정",
  yoy: 0.059,
  status: "출처",
  source: "한국건설기술연구원 건설공사비지수 139.48 (2020=100, 2026년 9월 잠정). 건설산업연구원 월간 건설시장동향 2026년 11월호(2026-11-10)가 같은 수치를 인용.",
  links: [
    { label: "건설산업연구원 2026년 11월호", url: "https://cerik.re.kr/uploads/report/3143/%EC%9B%94%EA%B0%84%20%EA%B1%B4%EC%84%A4%EC%8B%9C%EC%9E%A5%EB%8F%99%ED%96%A5%202026%EB%85%84%2011%EC%9B%94%ED%98%B8.pdf" },
    { label: "한국건설기술연구원 공사비원가관리센터", url: "https://cost.kict.re.kr/" },
  ],
};

// 공종 비중·기성 곡선. 합이 1이 아니면 계산 시 정규화. 법정 비율이 아님.
export const DISCIPLINES = [
  { id: "civil", name: "토목(흙막이·터파기·부대)", share: 0.10, start: 0, end: 0.25, curve: "front", status: "가정" },
  { id: "arch", name: "건축", share: 0.58, start: 0.10, end: 1, curve: "s", status: "가정" },
  { id: "mech", name: "기계설비", share: 0.15, start: 0.40, end: 0.95, curve: "back", status: "가정" },
  { id: "elec", name: "전기·통신", share: 0.12, start: 0.40, end: 0.95, curve: "back", status: "가정" },
  { id: "fire", name: "소방", share: 0.05, start: 0.55, end: 0.95, curve: "back", status: "가정" },
];
export const DISCIPLINE_NOTE = "공종 비중과 기성 구간은 현장 견적 전 임시 배분입니다. 법정 공사비 구성비가 아니므로 상태 가정. 합이 100%가 아니면 비율대로 나눕니다.";

// 설비·전기·소방·토목 평면은 검토용 자리 표시. 소방법·전기설비 기준의 최소 면적을 계산하지 않음.
export const MEP_PLAN = {
  status: "가정",
  note: "전기실·발전기실·기계실·저수조·소화펌프실·정화조·램프·흙막이 범위의 크기와 위치는 계획 자리입니다. 설치 의무나 법정 최소 면적을 산정하지 않습니다.",
  basementDepth: 4.0,
  excavMargin: 1.0,
  rampWidth: 3.5,
  rooms: [
    { id: "elec", name: "전기실·수변전", w: 4.0, d: 3.0, layer: "ELEC" },
    { id: "gen", name: "발전기실", w: 3.2, d: 2.6, layer: "GEN" },
    { id: "mech", name: "기계실", w: 4.2, d: 3.0, layer: "MECH" },
    { id: "pump", name: "소화펌프실", w: 3.0, d: 2.4, layer: "FIRE" },
    { id: "tank", name: "저수조", w: 3.0, d: 2.2, layer: "WATER" },
    { id: "sewage", name: "오수집정·정화조", w: 2.4, d: 1.8, layer: "SEWER" },
  ],
};

// 추천가 프로그램 — 겨울 요일 단가만 시드. 다른 계절 기본값은 그 숫자를 복사한 것이며 조사값이 아님.
export const RATE_CARD_SEED = {
  winter: { monThu: 110000, fri: 169000, sat: 169000, sun: 110000 },
  source: HOTEL_SEED.source,
  note: "금·토 169,000원, 그 밖 110,000원은 추천가 프로그램 겨울 정상가(추정, 연간값 아님). 봄·여름·가을 칸의 처음 숫자는 이 값을 복사한 초기값이라 가정입니다.",
};

// PF 기본 금융조건. 요율은 전부 사용자 입력용 가정. pf 명세의 예시와 맞추되 시장 평균 금리로 쓰지 않음.
export const PF_DEFAULTS = {
  status: "가정",
  note: "브릿지·본PF 금리와 수수료는 대주 견적 전 입력값입니다. 선순위 금리 6.5%와 트랜치 LTC 합 60%만 config의 단일 대출 가정(금리·LTC)과 같고, 중·후순위 금리는 구조를 보여 주기 위한 가정입니다.",
  schedule: {
    design_months: 5, review_months: 3, permit_months: 2, land_balance_month: 2,
    pf_after_permit_months: 2, construction_start_after_pf_months: 1,
    preopen_months: 1, tail_months: 3,
  },
  sources: [
    { id: "S1", label: "건축허가 처리기한 참고(40~50일), 사용승인 7일", url: "https://news.seoul.go.kr/citybuild/archives/179", status: "출처" },
    { id: "S2", label: "건축물분양법 시행령 중도금·공정률 규칙 참고", url: "http://www.yeslaw.com/lims/front/page/fulltext.html?pAct=view&pPromulgationNo=147335", status: "확인 필요" },
    { id: "S11", label: "책임준공 확약 모범규준(6개월 또는 공기 20%)", url: "https://www.kimchang.com/ko/insights/detail.kc?sch_section=4&idx=31793", status: "출처" },
    { id: "S15", label: "건설공사비지수 139.48", url: "https://cerik.re.kr/uploads/report/3143/%EC%9B%94%EA%B0%84%20%EA%B1%B4%EC%84%A4%EC%8B%9C%EC%9E%A5%EB%8F%99%ED%96%A5%202026%EB%85%84%2011%EC%9B%94%ED%98%B8.pdf", status: "출처" },
    { id: "S23", label: "위탁 기본수수료 약 3%·인센티브 약 10%·FF&E 4~5%는 해외 일반 관행", url: "https://apers.app/learn/asset-classes/hospitality/hotel-management-agreements-base-incentive-ffe", status: "가정" },
  ],
  bridge: { enabled: true, ltv: 0.6, rate_pa: 0.09, fee_pct: 0.02, term_months: 12, interest_reserve_months: 3, extension_fee_pct: 0, extension_rate_add_pa: 0.01 },
  tranches: [
    { name: "senior", ltc: 0.45, rate_pa: 0.065, arrangement_fee_pct: 0.01, advisory_fee_pct: 0.005, undrawn_fee_pa: 0.003, interest_reserve_months: 0 },
    { name: "mezz", ltc: 0.10, rate_pa: 0.09, arrangement_fee_pct: 0.01, advisory_fee_pct: 0.01, undrawn_fee_pa: 0, interest_reserve_months: 0 },
    { name: "junior", ltc: 0.05, rate_pa: 0.12, arrangement_fee_pct: 0.01, advisory_fee_pct: 0.01, undrawn_fee_pa: 0, interest_reserve_months: 0 },
  ],
  refinance: { enabled: true, months_after_open: 12, ltv_max: 0.6, dscr_min: 1.25, rate_pa: 0.06, fee_pct: 0.01, amort_years: 25 },
  fees: { design_fee_pct: 0.04, supervision_fee_pct: 0.02, completion_tax_pct: 0.032, completion_guarantee_fee_pct_of_construction: 0.01, trust_fee_upfront: 100, trust_fee_monthly: 4, ga_monthly: 12, retention_pct: 0.05, retention_release_months: 3, brokerage_etc_pct: 0.005 },
  exampleLandMillion: 8000,
  exampleLandNote: "8,000백만원(80억)은 매입가 칸이 비어 있을 때만 쓰는 예시입니다. 당산동2가 11-5 샘플은 사용자 제공 토지비 50억을 씁니다.",
};
