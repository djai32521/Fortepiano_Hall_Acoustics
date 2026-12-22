/* 포르테피아노 콘서트홀 음향 — 좌석별 음향 지표 계산 (가상의 슈박스 홀)
 * 이미지 소스법(Image-Source Method)으로 초기 반사음을, Barron의 수정 이론(revised theory)으로
 * 음압 강도 G·명료도 C80을, Sabine 식으로 잔향 시간 RT60을 계산합니다. 교육용 간이 모델입니다. */

export const C_SOUND = 343;
// 홀 내부 치수(m): x = 폭, y = 높이, z = 길이(무대 뒷벽 → 객석 뒷벽)
export const HALL = { x0: -12, x1: 12, y0: 0, y1: 17, z0: -10, z1: 32 };
export const STAGE = { y: 1.0, zFront: 0 };
export const BALCONY = { zFront: 21, soffit: 6.2, y0: 7.0 };
export const SOURCE = { x: -0.6, y: 2.05, z: -4.2 }; // 포르테피아노 향판 중심

export const MATERIALS = {
  wood: { alpha: 0.20, bass: 1.12, label: "wood" },
  plaster: { alpha: 0.10, bass: 1.22, label: "plaster" },
  velvet: { alpha: 0.38, bass: 0.95, label: "velvet" },
};

const ROWS_STALLS = "ABCDEFGHJKLMNPQRSTUV".split(""); // I, O 제외(관례)
const ROWS_BAL = ["BA", "BB", "BC", "BD", "BE", "BF", "BG"];

/** 좌석 배치 생성: 1층 20열 × 22석, 발코니 7열 × 22석 */
export function buildSeats() {
  const seats = [];
  const xs = [];
  for (let k = 0; k < 11; k++) xs.push(-10.4 + k * 0.9);
  for (let k = 0; k < 11; k++) xs.push(1.4 + k * 0.9);
  ROWS_STALLS.forEach((row, i) => {
    const z = 3 + i * 1.0;
    const y = 0.15 + i * 0.075; // 완만한 레이크
    xs.forEach((x, j) => seats.push({ id: `${row}${j + 1}`, row, num: j + 1, level: "stalls", x, y, z, under: z > BALCONY.zFront + 0.3 }));
  });
  ROWS_BAL.forEach((row, i) => {
    const z = BALCONY.zFront + 0.9 + i * 1.15;
    const y = BALCONY.y0 + i * 0.48;
    xs.forEach((x, j) => seats.push({ id: `${row}${j + 1}`, row, num: j + 1, level: "balcony", x, y, z, under: false }));
  });
  return seats;
}

/** 홀 설정 → 체적, 흡음력, 잔향시간 */
export function hallState(settings) {
  const L = HALL.z1 - HALL.z0, W = HALL.x1 - HALL.x0, H = HALL.y1 - HALL.y0;
  const V = L * W * H;
  const mat = MATERIALS[settings.material] || MATERIALS.wood;
  const surf = 2 * (L * W + L * H + W * H);
  const audArea = (22 * 18.5 + 9 * 22) * 1.4; // 1층 + 발코니 객석 면적(가장자리 효과 포함)
  const occ = settings.occupancy / 100;
  const audAlpha = 0.55 + 0.30 * occ; // 빈 좌석(천 의자) 0.55 → 만석 0.85
  const A = (surf - audArea) * mat.alpha + audArea * audAlpha + 0.003 * 4 * V * 0.25; // 공기 흡수 일부
  const T = Math.min(3.2, Math.max(0.6, (0.161 * V) / A));
  return { V, A, T, Tlow: T * mat.bass, Thigh: T * 0.78, mat, L, W, H };
}

// 축 하나에 대한 이미지 좌표와 벽면 반사 횟수
function axisImages(s, a, b, maxM) {
  const L = b - a, u = s - a, out = [];
  for (let m = -maxM; m <= maxM; m++) {
    out.push({ c: a + 2 * m * L + u, ha: Math.abs(m), hb: Math.abs(m) });
    const hb = m >= 1 ? m : -m, ha = m >= 1 ? m - 1 : -m + 1;
    out.push({ c: a + 2 * m * L - u, ha, hb });
  }
  return out;
}

// 반사 계수(진폭): 벽 x0/x1, 바닥(객석)/천장, 무대 뒷벽/객석 뒷벽
function coeffs(st, settings) {
  const r = (alpha) => Math.sqrt(1 - Math.min(0.95, alpha));
  const occ = settings.occupancy / 100;
  return {
    xa: r(st.mat.alpha * 1.1), xb: r(st.mat.alpha * 1.1),
    ya: r(0.6 + 0.25 * occ), yb: r(st.mat.alpha * 0.8),
    za: r(0.08), zb: r(st.mat.alpha * 2.2 + 0.12),
  };
}

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (v) => Math.hypot(v.x, v.y, v.z);

/** 뚜껑 방향성(간이): 뚜껑을 열면 객석 오른쪽 앞 방향(+x,+z)으로 고음이 강해짐 */
function lidGain(dir, lid) {
  const lobe = { x: 0.55, y: 0.25, z: 0.8 };
  const n = len(lobe), d = len(dir);
  const cos = (dir.x * lobe.x + dir.y * lobe.y + dir.z * lobe.z) / (n * d);
  if (lid === "closed") return { amp: 0.6, hf: 0.45 };
  if (lid === "half") return { amp: 0.85 + 0.15 * Math.max(0, cos), hf: 0.75 };
  return { amp: 0.75 + 0.4 * Math.max(0, cos), hf: 0.85 + 0.25 * Math.max(0, cos) };
}

/** 좌석 1개 지표. detail=true면 3차 반사까지 이미지 소스 목록 포함 */
export function seatMetrics(seat, settings, st, detail = false) {
  const ear = { x: seat.x, y: seat.y + 1.15, z: seat.z };
  const S = SOURCE;
  const dvec = sub(ear, S);
  const r = len(dvec);
  const k = coeffs(st, settings);
  const maxOrder = detail ? 3 : 1;
  const xi = axisImages(S.x, HALL.x0, HALL.x1, detail ? 2 : 1);
  const yi = axisImages(S.y, HALL.y0, HALL.y1, detail ? 2 : 1);
  const zi = axisImages(S.z, HALL.z0, HALL.z1, detail ? 2 : 1);
  const refl = [];
  for (const X of xi) for (const Y of yi) for (const Z of zi) {
    const order = X.ha + X.hb + Y.ha + Y.hb + Z.ha + Z.hb;
    if (order === 0 || order > maxOrder) continue;
    // 1층 발코니 아래 좌석: 천장 경로는 발코니 하부에 가려짐
    if (seat.under && Y.hb > 0) continue;
    const img = { x: X.c, y: Y.c, z: Z.c };
    const d = len(sub(ear, img));
    let g = Math.pow(k.xa, X.ha) * Math.pow(k.xb, X.hb) * Math.pow(k.ya, Y.ha) * Math.pow(k.yb, Y.hb) * Math.pow(k.za, Z.ha) * Math.pow(k.zb, Z.hb);
    const wall = order === 1 ? (X.ha ? "left" : X.hb ? "right" : Y.ha ? "floor" : Y.hb ? "ceiling" : Z.ha ? "stage" : "rear") : "multi";
    const lateral = (X.ha + X.hb) > 0;
    refl.push({ img, d, delay: (d - r) / C_SOUND, amp: g * (r / d), order, wall, lateral });
  }
  // 발코니 하부(soffit) 반사: 발코니 아래 좌석의 강한 초기 반사
  if (seat.under) {
    const img = { x: S.x, y: 2 * BALCONY.soffit - S.y, z: S.z };
    const d = len(sub(ear, img));
    const t = (BALCONY.soffit - ear.y) / (img.y - ear.y);
    const pz = ear.z + (img.z - ear.z) * t;
    if (pz > BALCONY.zFront) refl.push({ img, d, delay: (d - r) / C_SOUND, amp: 0.8 * (r / d), order: 1, wall: "soffit", lateral: false });
  }
  refl.sort((a, b) => a.delay - b.delay);

  // Barron revised theory (상대 에너지, 10 m 기준 무지향 음원 G)
  const T = st.T, V = st.V;
  const lid = lidGain(dvec, settings.lid);
  const dE = (100 / (r * r)) * lid.amp * lid.amp;
  const coup = seat.under ? 0.55 : seat.level === "balcony" ? 1.05 : 1;
  const base = (31200 * T / V) * Math.exp(-0.04 * r / T);
  let eE = base * (1 - Math.exp(-1.11 / T)) * coup;
  const lE = base * Math.exp(-1.11 / T) * coup;
  if (seat.under) eE += 0.25 * dE * 0.35; // 발코니 하부 반사로 초기 에너지 보강
  const G = 10 * Math.log10(dE + eE + lE);
  const C80 = 10 * Math.log10((dE + eE) / lE);
  const DR = 10 * Math.log10(dE / (eE + lE));
  const first = refl.find((x) => x.order === 1 && x.wall !== "floor" && x.amp > 0.05); // ITDG: 객석 바닥(좌석 딥) 반사 제외
  const itdg = first ? first.delay * 1000 : 60;
  const early = refl.filter((x) => x.delay < 0.08);
  const sumE = early.reduce((a, x) => a + x.amp * x.amp, 0) || 1e-6;
  const LEF = Math.min(0.5, early.filter((x) => x.lateral).reduce((a, x) => a + x.amp * x.amp, 0) / (sumE + lid.amp * lid.amp));
  const az = Math.atan2(-dvec.x, dvec.z) * 180 / Math.PI; // 청취자 기준 음원 방위(+ = 오른쪽)
  const hfCut = Math.min(18000, (16000 / (1 + r / 28)) * lid.hf * (seat.under ? 0.8 : 1));
  // 좌석 점수: 포르테피아노(소편성 실내악) 기준 이상치에 가까울수록 높음
  const sc = (v, ideal, tol) => Math.max(0, 1 - Math.abs(v - ideal) / tol);
  const sClar = sc(C80, 2.5, 6), sLoud = sc(G, 7, 9), sInt = itdg <= 20 ? 1 : Math.max(0, 1 - (itdg - 20) / 35);
  const sEnv = Math.min(1, LEF / 0.25), sBal = sc(Math.abs(az), 0, 60);
  const score = Math.round(100 * (0.28 * sClar + 0.24 * sLoud + 0.2 * sInt + 0.16 * sEnv + 0.12 * sBal) - (seat.under ? 6 : 0));
  return {
    id: seat.id, level: seat.level, under: seat.under, r, G, C80, DR, itdg, LEF, az, hfCut, T, score: Math.max(0, Math.min(100, score)),
    delay: r / C_SOUND, energies: { dE, eE, lE }, lidAmp: lid.amp, refl: detail ? refl : refl.slice(0, 8),
  };
}

/** 1차 반사점(벽에 닿는 지점) — 3D 광선 시각화용 */
export function reflectionPoint(seat, ref) {
  const ear = { x: seat.x, y: seat.y + 1.15, z: seat.z };
  const planes = { left: ["x", HALL.x0], right: ["x", HALL.x1], floor: ["y", HALL.y0], ceiling: ["y", HALL.y1], stage: ["z", HALL.z0], rear: ["z", HALL.z1], soffit: ["y", BALCONY.soffit] };
  const p = planes[ref.wall];
  if (!p) return null;
  const [ax, v] = p;
  const t = (v - ear[ax]) / (ref.img[ax] - ear[ax]);
  return { x: ear.x + (ref.img.x - ear.x) * t, y: ear.y + (ref.img.y - ear.y) * t, z: ear.z + (ref.img.z - ear.z) * t };
}
