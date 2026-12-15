// 토지 사업성 시뮬레이터 — 규칙·단가 설정 (데이터 기반, 코드와 분리)
// status: "검증"=공개자료/사용자 도면으로 확인, "가정"=시뮬레이터 기본 가정값, "확인 필요"=최신 개정·개별 대지 확인 필요
export const VERSION = "landsim v0.1 (2026-12-15)";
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
