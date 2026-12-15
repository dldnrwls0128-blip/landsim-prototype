// 시험 대지 프리셋. status: "공개자료 확인" | "도면 확인"(사용자 제공 도면) | "가정" | "확인 필요"
export const PRESETS = {
  dangsan: {
    label: "당산동2가 11-5 (호텔 디 아르떼 문래 대지)",
    address: { v: "서울특별시 영등포구 당산동2가 11-5", s: "도면 확인", src: "사용승인 예정도면(2026-10-15) 대지위치" },
    area: { v: 366.6, s: "도면 확인", src: "사용승인 예정도면 면적표·DXF 텍스트 '366.6' (토지대장 원본 미조회 → 공부 확인 필요)" },
    zone: { v: "준공업", s: "도면 확인", src: "도면 지역지구: 도시지역, 준공업지역, 교육환경보호구역(상대)" },
    frontage: { v: 16, s: "가정", src: "필지 형상 미확보(연속지적도 키 필요) — 직사각형 근사" },
    roadWidth: { v: 6, s: "확인 필요", src: "도면 높이산정식 H=(6.0+22.54/2)×1.8의 6.0을 전면도로 폭으로 해석" },
    heightLimit: { v: 31.09, s: "도면 확인", src: "도면: 가로구역별 최고높이 31.09m 이하" },
    northIsRear: { v: false, s: "가정", src: "준공업지역은 정북 일조 사선 비적용 — 방위 미확인" },
    landPrice: { v: 0, s: "확인 필요", src: "매입가·공시지가 미확인(공공데이터 키 필요) — 0이면 토지비 제외로 계산" },
    officialPrice: { v: 0, s: "확인 필요", src: "개별공시지가 — 공공데이터포털/브이월드 키 필요" },
    extra: "교육환경보호구역(상대보호구역): 숙박시설 등 금지행위·심의 대상 여부 확인 필요",
  },
  blank: {
    label: "직접 입력",
    address: { v: "", s: "확인 필요", src: "" }, area: { v: 500, s: "가정", src: "" }, zone: { v: "제2종일반주거", s: "가정", src: "" },
    frontage: { v: 18, s: "가정", src: "" }, roadWidth: { v: 8, s: "가정", src: "" }, heightLimit: { v: 0, s: "가정", src: "0=제한 없음" },
    northIsRear: { v: true, s: "가정", src: "" }, landPrice: { v: 0, s: "확인 필요", src: "" }, officialPrice: { v: 0, s: "확인 필요", src: "" }, extra: "",
  },
};

// 실제 준공 건물 비교값 (사용자 제공 사용승인 예정도면 2026-10-15 + DXF)
export const ACTUAL_HOTEL = {
  name: "호텔 디 아르떼(문래) 실제 계획",
  site: 366.6, buildingArea: 205.48, bcr: 56.05, gfa: 1611.45, gfaAbove: 1516.03, farArea: 1465.33, far: 399.71,
  floors: "지하1층·지상10층", rooms: 53, roomsNote: "2~9층 53실 + 10층 파티룸 1 (면적표 54실)", roomArea: "약 19.1~19.4㎡",
  parkingLegal: 12, parkingPlan: 14, parkingNote: "자주식 4 + 기계식 10 (1/134㎡: 11.65→12대)", height: "29.9m(개요)/28.3m(단면) 불일치",
  src: "도면 확인: 사용승인 예정도면-공사용 261015 면적표, out.dxf 텍스트(366.6·205.48·1465.33·1611.45·객실53개소)",
};
