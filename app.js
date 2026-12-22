/* 포르테피아노 콘서트홀 음향 — Google AI Studio(Gemini API) + Three.js + Web Audio
 * 가상의 홀(클랑발트 홀)에서 좌석을 고르면 이미지 소스 반사음·합성 잔향으로 그 자리의 소리를 들려주고,
 * Gemini가 좌석 지표를 해설하거나 취향에 맞는 좌석을 추천합니다. 서버 없음. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { HALL, BALCONY, SOURCE, buildSeats, hallState, seatMetrics, reflectionPoint } from "./acoustics.js";
import { HallAudio, PIECES } from "./piano.js";

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const DEMO = qs.has("demo");
const API = "https://generativelanguage.googleapis.com/v1beta/models/";
const state = {
  lang: qs.get("lang") || localStorage.getItem("fha.lang") || "ko",
  key: localStorage.getItem("fha.key") || "",
  model: localStorage.getItem("fha.model") || "gemini-2.5-flash",
  settings: JSON.parse(localStorage.getItem("fha.settings") || '{"material":"wood","occupancy":80,"lid":"open"}'),
  heat: "score", seatId: DEMO ? "H8" : "H11", A: null, B: null, side: null, cam: "overview", piece: "bach", tempo: 1, loop: false,
};
const t = (k) => I18N[state.lang][k] ?? k;
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), 2600); }

/* ---------- 좌석 · 지표 ---------- */
const SEATS = buildSeats();
const byId = new Map(SEATS.map((s, i) => [s.id, i]));
function price(s) {
  const ri = "ABCDEFGHJKLMNPQRSTUV".indexOf(s.row), c = Math.abs(s.x) < 6;
  if (s.level === "stalls") return ri < 8 && c ? 120000 : ri < 14 ? 90000 : 60000;
  return ["BA", "BB"].includes(s.row) && c ? 60000 : 40000;
}
let ST = hallState(state.settings);
let ALL = [];
let cur = null; // 선택 좌석 상세 지표
const audio = new HallAudio();

function recompute() {
  ST = hallState(state.settings);
  ALL = SEATS.map((s) => seatMetrics(s, state.settings, ST));
  audio.setReverb(ST.T, ST.Tlow, ST.Thigh);
  colorSeats();
  selectSeat(state.seatId, { quiet: true });
  renderSettings();
}

/* ---------- Three.js 홀 ---------- */
const view = $("#view");
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0607);
scene.fog = new THREE.Fog(0x0b0607, 70, 150);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 2; controls.maxDistance = 120;
const CAMS = {
  overview: () => ({ pos: new THREE.Vector3(27, 24, 46), tgt: new THREE.Vector3(0, 2.5, 9) }),
  seat: () => { const s = SEATS[byId.get(state.seatId)]; return { pos: new THREE.Vector3(s.x, s.y + 1.6, s.z + 0.4), tgt: new THREE.Vector3(SOURCE.x, 1.9, SOURCE.z) }; },
  stage: () => ({ pos: new THREE.Vector3(-3.5, 3.4, -8), tgt: new THREE.Vector3(1, 3.5, 20) }),
};
{ const c = CAMS.overview(); camera.position.copy(c.pos); controls.target.copy(c.tgt); }

scene.add(new THREE.HemisphereLight(0xffe2c4, 0x2a1410, 1.1));
const key = new THREE.DirectionalLight(0xfff0dc, 1.6); key.position.set(8, 30, 20); scene.add(key);
const spot = new THREE.SpotLight(0xffe0b0, 260, 40, 0.5, 0.6, 1.6); spot.position.set(SOURCE.x, 14, SOURCE.z + 4); spot.target.position.set(SOURCE.x, 1, SOURCE.z); scene.add(spot, spot.target);

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05, ...o });
const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); scene.add(m); return m; };
const W = HALL.x1 - HALL.x0, L = HALL.z1 - HALL.z0, Hh = HALL.y1;
const woodDark = M(0x3b2218), woodMid = M(0x6e4026, { roughness: 0.55 }), woodLight = M(0x9a6438, { roughness: 0.45 }), gold = M(0xc9973f, { metalness: 0.6, roughness: 0.35 });
const glass = (c, o) => new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, roughness: 0.8 });
// 바닥·무대
box(W, 0.2, HALL.z1, woodDark, 0, -0.1, HALL.z1 / 2);
box(W, 1.0, -HALL.z0, woodLight, 0, 0.5, HALL.z0 / 2);
box(W, 0.08, 0.12, gold, 0, 1.0, 0.02);
// 무대 뒷벽(세로 슬랫) + 반사판
box(W, Hh, 0.3, woodMid, 0, Hh / 2, HALL.z0 - 0.15);
{ const g = new THREE.BoxGeometry(0.18, Hh - 2, 0.2); const im = new THREE.InstancedMesh(g, woodLight, 40); const mm = new THREE.Matrix4();
  for (let i = 0; i < 40; i++) { mm.makeTranslation(HALL.x0 + 0.4 + i * 0.595, Hh / 2 + 1, HALL.z0 + 0.05); im.setMatrixAt(i, mm); } scene.add(im); }
for (const [x, z, r] of [[-5, -5, 0.25], [0, -3, 0.18], [5, -5, 0.25]]) { const p = box(4.2, 0.12, 3.2, woodLight, x, 9.5, z); p.rotation.x = r; }
// 왼쪽 벽(불투명) + 기둥 + 벽등
box(0.3, Hh, L, woodMid, HALL.x0 - 0.15, Hh / 2, (HALL.z0 + HALL.z1) / 2);
const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd38a });
for (let z = -8; z <= 30; z += 3.8) {
  box(0.4, Hh, 0.6, woodDark, HALL.x0 + 0.2, Hh / 2, z);
  const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), lampMat); l.position.set(HALL.x0 + 0.5, 4.2, z + 1.9); scene.add(l);
}
// 오른쪽 벽·뒷벽·천장: 반투명(모형처럼 안이 보이게)
{ const p = new THREE.Mesh(new THREE.PlaneGeometry(L, Hh), glass(0x6e4026, 0.13)); p.rotation.y = -Math.PI / 2; p.position.set(HALL.x1, Hh / 2, (HALL.z0 + HALL.z1) / 2); scene.add(p); }
{ const p = new THREE.Mesh(new THREE.PlaneGeometry(W, Hh), glass(0x6e4026, 0.1)); p.position.set(0, Hh / 2, HALL.z1); scene.add(p); }
{ const p = new THREE.Mesh(new THREE.PlaneGeometry(W, L), glass(0x8a6a40, 0.06)); p.rotation.x = Math.PI / 2; p.position.set(0, Hh, (HALL.z0 + HALL.z1) / 2); scene.add(p); }
{ const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, Hh, L)), new THREE.LineBasicMaterial({ color: 0xc9973f, transparent: true, opacity: 0.35 })); e.position.set(0, Hh / 2, (HALL.z0 + HALL.z1) / 2); scene.add(e); }
// 샹들리에
for (const z of [6, 16]) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })); c.position.set(0, 13.5, z); scene.add(c);
  const pl = new THREE.PointLight(0xffd59a, 60, 30, 1.8); pl.position.copy(c.position); scene.add(pl); }
// 1층 단(계단식) · 발코니
"ABCDEFGHJKLMNPQRSTUV".split("").forEach((_, i) => box(W - 0.6, 0.15 + i * 0.075, 1.0, woodDark, 0, (0.15 + i * 0.075) / 2, 3 + i * 1.0));
box(W, 0.8, HALL.z1 - BALCONY.zFront, woodMid, 0, BALCONY.soffit + 0.4, (BALCONY.zFront + HALL.z1) / 2);
for (let i = 0; i < 7; i++) box(W - 0.6, 0.48 * (i + 1), 1.15, woodDark, 0, BALCONY.y0 + 0.48 * (i + 1) / 2 - 0.5 + 0.02, BALCONY.zFront + 0.9 + i * 1.15);
box(W, 1.0, 0.18, woodMid, 0, BALCONY.y0 + 0.4, BALCONY.zFront + 0.1);
box(W, 0.08, 0.26, gold, 0, BALCONY.y0 + 0.92, BALCONY.zFront + 0.1);

/* 포르테피아노 모델 (1790년대 비엔나식을 단순화한 가상 모델) */
const piano = new THREE.Group();
{
  const sh = new THREE.Shape();
  sh.moveTo(0, 0); sh.lineTo(2.15, 0); sh.quadraticCurveTo(2.32, -0.05, 2.25, -0.3);
  sh.bezierCurveTo(2.0, -0.55, 1.35, -0.6, 1.0, -0.88); sh.quadraticCurveTo(0.85, -0.98, 0.6, -0.98); sh.lineTo(0, -0.98); sh.closePath();
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false }), M(0x4a2616, { roughness: 0.32, metalness: 0.1 }));
  body.rotation.x = -Math.PI / 2; piano.add(body);
  const inner = new THREE.Mesh(new THREE.ShapeGeometry(sh), M(0xb88a52, { roughness: 0.5 })); inner.rotation.x = -Math.PI / 2; inner.position.y = 0.22; inner.scale.set(0.97, 0.94, 1); inner.position.x = 0.03; piano.add(inner);
  const lid = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: false }), M(0x3e1f12, { roughness: 0.28, metalness: 0.12 }));
  lid.rotation.x = -Math.PI / 2; const hinge = new THREE.Group(); hinge.position.set(0, 0.3, 0); hinge.add(lid); piano.add(hinge); piano.userData.hinge = hinge;
  const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.8), gold); prop.position.set(1.3, 0.65, 0.62); piano.add(prop); piano.userData.prop = prop;
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.92), M(0x2a1a10)); kb.position.set(-0.1, 0.2, 0.49); piano.add(kb); // 포르테피아노: 흑백이 반전된 건반
  const keys = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.9), M(0x1c140e, { roughness: 0.4 })); keys.position.set(-0.1, 0.235, 0.49); piano.add(keys);
  const sharp = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.03, 0.012), M(0xeee4d0, { roughness: 0.4 }), 36); const mm = new THREE.Matrix4();
  for (let i = 0; i < 36; i++) { mm.makeTranslation(-0.06, 0.255, 0.07 + i * 0.024); sharp.setMatrixAt(i, mm); } piano.add(sharp);
  for (const [x, z] of [[0.15, 0.12], [0.15, 0.86], [1.85, 0.28]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.62, 10), M(0x4a2616)); leg.position.set(x, -0.31, z); piano.add(leg); }
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 0.6), M(0x7a2032)); bench.position.set(-0.6, -0.15, 0.49); piano.add(bench);
  piano.position.set(SOURCE.x - 1.1, 1.0 + 0.62, SOURCE.z - 0.49);
  piano.rotation.y = 0; scene.add(piano);
}
function setLid() {
  const a = { open: 0.62, half: 0.3, closed: 0 }[state.settings.lid];
  piano.userData.hinge.rotation.x = -a; piano.userData.prop.visible = a > 0;
  piano.userData.prop.position.set(1.3, 0.3 + Math.sin(a) * 0.45, 0.62); piano.userData.prop.scale.y = Math.max(0.05, Math.sin(a) * 1.5);
}

/* 좌석: 인스턴스 메시 2개(쿠션 + 등받이) */
const seatGeo = new THREE.BoxGeometry(0.62, 0.42, 0.5), backGeo = new THREE.BoxGeometry(0.62, 0.62, 0.1);
const seatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
const cushions = new THREE.InstancedMesh(seatGeo, seatMat, SEATS.length), backs = new THREE.InstancedMesh(backGeo, seatMat, SEATS.length);
{ const mm = new THREE.Matrix4(); SEATS.forEach((s, i) => { mm.makeTranslation(s.x, s.y + 0.21, s.z); cushions.setMatrixAt(i, mm); mm.makeTranslation(s.x, s.y + 0.55, s.z + 0.26); backs.setMatrixAt(i, mm); }); }
scene.add(cushions, backs);
const RAMP = ["#2c1747", "#5e1f5a", "#a3304d", "#dd6a3a", "#f5d27c"].map((c) => new THREE.Color(c));
function ramp(v) { v = Math.max(0, Math.min(1, v)) * (RAMP.length - 1); const i = Math.min(RAMP.length - 2, Math.floor(v)); return RAMP[i].clone().lerp(RAMP[i + 1], v - i); }
const HEAT = { score: { k: "score", fmt: (v) => v.toFixed(0) }, G: { k: "G", fmt: (v) => v.toFixed(1) + " dB" }, C80: { k: "C80", fmt: (v) => v.toFixed(1) + " dB" }, itdg: { k: "itdg", fmt: (v) => v.toFixed(0) + " ms", invert: true }, LEF: { k: "LEF", fmt: (v) => v.toFixed(2) } };
function colorSeats() {
  const h = HEAT[state.heat], vals = ALL.map((m) => m[h.k]);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  ALL.forEach((m, i) => {
    let v = (m[h.k] - lo) / (hi - lo || 1); if (h.invert) v = 1 - v;
    const c = SEATS[i].id === state.seatId ? new THREE.Color(0xffffff) : ramp(v);
    cushions.setColorAt(i, c); backs.setColorAt(i, c.clone().multiplyScalar(0.8));
  });
  cushions.instanceColor.needsUpdate = true; backs.instanceColor.needsUpdate = true;
  $("#legend").innerHTML = `<b>${esc(t("heatOpts")[state.heat])}</b><div class="bar" style="background:linear-gradient(90deg,${RAMP.map((c) => "#" + c.getHexString()).join(",")})"></div><div class="ends"><span>${h.fmt(h.invert ? hi : lo)}</span><span>${h.fmt(h.invert ? lo : hi)}</span></div>`;
}

/* 선택 표시 · 반사 경로 · A/B 마커 */
const marker = new THREE.Group();
{ const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 16), new THREE.MeshBasicMaterial({ color: 0xf5d27c })); cone.rotation.x = Math.PI; cone.position.y = 2.6; marker.add(cone);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.7, 32), new THREE.MeshBasicMaterial({ color: 0xf5d27c, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.48; marker.add(ring); }
scene.add(marker);
function label(text, color) {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  g.fillStyle = color; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill(); g.fillStyle = "#fff"; g.font = "bold 76px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 64, 68);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); s.scale.set(1.2, 1.2, 1); s.visible = false; scene.add(s); return s;
}
const tagA = label("A", "#7a2032"), tagB = label("B", "#2f5d7a");
const WALL_COL = { left: 0x6fc3ff, right: 0x6fc3ff, ceiling: 0xb98cff, floor: 0x8a7a6a, stage: 0x7cf0b0, rear: 0xff8f6b, soffit: 0xff5d8f };
const rays = new THREE.Group(); scene.add(rays);
const particles = [];
function drawRays(seat, m) {
  rays.clear(); particles.length = 0;
  const ear = new THREE.Vector3(seat.x, seat.y + 1.15, seat.z), src = new THREE.Vector3(SOURCE.x, SOURCE.y, SOURCE.z);
  const add = (pts, color, op) => {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity: op }));
    rays.add(line);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color })); rays.add(dot);
    const segs = []; let total = 0; for (let i = 1; i < pts.length; i++) { const d = pts[i].distanceTo(pts[i - 1]); segs.push(d); total += d; }
    particles.push({ dot, pts, segs, total, off: Math.random() });
  };
  add([src, ear], 0xffffff, 0.95);
  m.refl.filter((r) => r.order === 1 && r.wall !== "floor").forEach((r) => {
    const p = reflectionPoint(seat, r); if (!p) return;
    add([src, new THREE.Vector3(p.x, p.y, p.z), ear], WALL_COL[r.wall] || 0xffffff, Math.max(0.25, Math.min(0.85, r.amp * 1.4)));
  });
}
const rings = [];
const ringGeo = new THREE.SphereGeometry(1, 28, 14);
audio.onNote = (m, v) => {
  if (rings.length > 26) return;
  const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: m < 0 ? 0xffffff : 0xf5d27c, wireframe: true, transparent: true, opacity: 0.35 * v + 0.1, depthWrite: false }));
  mesh.position.set(SOURCE.x, SOURCE.y, SOURCE.z); mesh.scale.setScalar(0.3); scene.add(mesh); rings.push({ mesh, t: 0 });
};

/* 카메라 이동 */
let tween = null;
function fly(name) {
  state.cam = name;
  document.querySelectorAll("#camSeg button").forEach((b) => b.classList.toggle("on", b.dataset.cam === name));
  const c = CAMS[name]();
  tween = { t: 0, start: performance.now(), p0: camera.position.clone(), t0: controls.target.clone(), p1: c.pos, t1: c.tgt };
  controls.minDistance = name === "overview" ? 2 : 0.5;
}

/* 렌더 루프 */
function resize() { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(view);
resize();
const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(0.05, clock.getDelta()), now = clock.elapsedTime;
  if (tween) {
    tween.t = Math.min(1, (performance.now() - tween.start) / 1100); const e = tween.t < 0.5 ? 2 * tween.t * tween.t : 1 - Math.pow(-2 * tween.t + 2, 2) / 2;
    camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e);
    if (tween.t >= 1) tween = null;
  }
  controls.update();
  marker.children[0].position.y = 2.6 + Math.sin(now * 3) * 0.15;
  const inSeat = state.cam === "seat"; marker.visible = !inSeat;
  tagA.visible = !!state.A && !(inSeat && state.A === state.seatId); tagB.visible = !!state.B && !(inSeat && state.B === state.seatId);
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]; r.t += dt; r.mesh.scale.setScalar(0.3 + r.t * 17); r.mesh.material.opacity *= 0.965;
    if (r.t > 2.2) { scene.remove(r.mesh); r.mesh.material.dispose(); rings.splice(i, 1); }
  }
  const speed = audio.playing ? 9 : 4;
  for (const p of particles) {
    let d = ((now * speed / p.total + p.off) % 1) * p.total, k = 0;
    while (k < p.segs.length - 1 && d > p.segs[k]) { d -= p.segs[k]; k++; }
    p.dot.position.lerpVectors(p.pts[k], p.pts[k + 1], Math.min(1, d / p.segs[k]));
  }
  const lv = audio.level(); $("#meter").style.width = Math.min(100, lv * 260) + "%";
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

/* 좌석 선택 · 클릭 */
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
function pick(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects([cushions, backs])[0];
  return hit ? SEATS[hit.instanceId] : null;
}
let down = null;
renderer.domElement.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const s = pick(e); if (s) { state.side = null; selectSeat(s.id); }
});
let hoverPending = false;
renderer.domElement.addEventListener("pointermove", (e) => {
  if (hoverPending || e.pointerType !== "mouse") return; hoverPending = true;
  requestAnimationFrame(() => {
    hoverPending = false; const s = pick(e), tip = $("#hover");
    if (s) { const m = ALL[byId.get(s.id)]; tip.style.display = "block"; tip.textContent = `${s.id} · ${t("score")} ${m.score} · C80 ${m.C80.toFixed(1)} dB`; renderer.domElement.style.cursor = "pointer"; }
    else { tip.style.display = "none"; renderer.domElement.style.cursor = ""; }
  });
});

function selectSeat(id, { quiet = false } = {}) {
  if (!byId.has(id)) return;
  state.seatId = id;
  const seat = SEATS[byId.get(id)];
  cur = seatMetrics(seat, state.settings, ST, true);
  cur.price = price(seat);
  audio.setSeat(cur, seat);
  marker.position.set(seat.x, seat.y, seat.z);
  drawRays(seat, cur);
  colorSeats();
  renderSeat();
  if (state.cam === "seat") fly("seat");
  if (!quiet && audio.ctx && !audio.playing) audio.chord([48, 60, 64, 67, 72]); // 좌석을 바꾸면 짧은 화음으로 미리 듣기
}
function whereText(s) {
  const lv = t(s.level) + (s.under ? " · " + t("under") : "");
  return state.lang === "ko" ? `${lv} · ${s.row}${t("row")} ${s.num}${t("seatN")}` : `${lv} · ${t("row")} ${s.row}, seat ${s.num}`;
}
const sgn = (v) => (v > 0 ? "+" : "") + v.toFixed(1);
function renderSeat() {
  const s = SEATS[byId.get(state.seatId)], m = cur, L = t("m");
  $("#seatId").textContent = s.id; $("#seatWhere").textContent = whereText(s); $("#seatScore").textContent = m.score;
  const dir = Math.abs(m.az) < 6 ? t("center") : m.az > 0 ? t("right") : t("left");
  const rows = [["r", m.r.toFixed(1) + " m"], ["delay", (m.delay * 1000).toFixed(0) + " ms"], ["G", sgn(m.G) + " dB"], ["C80", sgn(m.C80) + " dB"],
    ["DR", sgn(m.DR) + " dB"], ["itdg", m.itdg.toFixed(0) + " ms"], ["LEF", m.LEF.toFixed(2)], ["az", `${Math.abs(m.az).toFixed(0)}° ${dir}`], ["price", t("won")(m.price)]];
  $("#metrics").innerHTML = rows.map(([k, v]) => `<div><span>${L[k]}</span><b>${v}</b></div>`).join("");
  drawEcho();
  renderAB();
}

/* 에코그램 */
function drawEcho() {
  const c = $("#echo"), g = c.getContext("2d"), w = c.width, h = c.height, m = cur;
  const X = (ms) => 36 + (ms / 200) * (w - 48), Y = (db) => 14 + (-db / 42) * (h - 40);
  g.clearRect(0, 0, w, h); g.font = "12px sans-serif"; g.fillStyle = "#8a786e"; g.strokeStyle = "#3a2a2e"; g.lineWidth = 1;
  for (const db of [0, -10, -20, -30, -40]) { g.beginPath(); g.moveTo(36, Y(db)); g.lineTo(w - 10, Y(db)); g.stroke(); g.fillText(db, 4, Y(db) + 4); }
  for (const ms of [0, 50, 100, 150, 200]) g.fillText(ms + "ms", X(ms) - 12, h - 6);
  const { dE, eE, lE } = m.energies;
  const start = 10 * Math.log10((eE + lE) / dE) - 16, t0 = Math.max(4, m.itdg);
  g.beginPath(); g.moveTo(X(t0), Y(-42));
  for (let ms = t0; ms <= 200; ms += 4) g.lineTo(X(ms), Y(Math.max(-42, start - 60 * (ms - t0) / 1000 / m.T)));
  g.lineTo(X(200), Y(-42)); g.closePath(); g.fillStyle = "rgba(163,48,77,.35)"; g.fill(); g.strokeStyle = "#a3304d"; g.stroke();
  m.refl.filter((r) => r.delay * 1000 <= 200).forEach((r) => {
    const db = 20 * Math.log10(r.amp); if (db < -42) return;
    g.strokeStyle = r.order === 1 ? (r.wall === "floor" ? "#8a7a6a" : "#f5d27c") : r.order === 2 ? "#dd6a3a" : "#7d4a5a"; g.lineWidth = r.order === 1 ? 3 : 2;
    g.beginPath(); g.moveTo(X(r.delay * 1000), Y(-42)); g.lineTo(X(r.delay * 1000), Y(db)); g.stroke();
  });
  g.strokeStyle = "#ffffff"; g.lineWidth = 4; g.beginPath(); g.moveTo(X(0), Y(-42)); g.lineTo(X(0), Y(20 * Math.log10(m.lidAmp))); g.stroke();
}

/* ---------- Gemini ---------- */
async function gemini(parts, schema) {
  const body = { contents: [{ role: "user", parts }], generationConfig: { temperature: 0.5 } };
  if (schema) Object.assign(body.generationConfig, { responseMimeType: "application/json", responseSchema: schema });
  const r = await fetch(API + encodeURIComponent(state.model) + ":generateContent", {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": state.key }, body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.statusText);
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  return schema ? JSON.parse(text) : text;
}
const ANALYSIS_SCHEMA = {
  type: "OBJECT",
  properties: {
    verdict: { type: "STRING", description: "한 줄 평" },
    scores: { type: "OBJECT", properties: Object.fromEntries(["clarity", "warmth", "intimacy", "envelopment", "balance"].map((k) => [k, { type: "INTEGER", description: "0~10" }])), required: ["clarity", "warmth", "intimacy", "envelopment", "balance"] },
    summary: { type: "STRING", description: "2~3문장: 이 좌석에서 들리는 소리 묘사" },
    tips: { type: "ARRAY", items: { type: "STRING" }, description: "감상 팁 3개" },
    repertoire: { type: "STRING", description: "이 좌석에 어울리는 곡/양식" },
  },
  required: ["verdict", "scores", "summary", "tips", "repertoire"],
};
const REC_SCHEMA = {
  type: "OBJECT",
  properties: {
    seatId: { type: "STRING" }, headline: { type: "STRING" }, reason: { type: "STRING" },
    alternatives: { type: "ARRAY", items: { type: "OBJECT", properties: { seatId: { type: "STRING" }, why: { type: "STRING" } }, required: ["seatId", "why"] } },
  },
  required: ["seatId", "headline", "reason", "alternatives"],
};
const pack = (m) => ({ seat: m.id, level: m.level, underBalcony: m.under, distance_m: +m.r.toFixed(1), G_dB: +m.G.toFixed(1), C80_dB: +m.C80.toFixed(1), DR_dB: +m.DR.toFixed(1), ITDG_ms: Math.round(m.itdg), LEF: +m.LEF.toFixed(2), azimuth_deg: Math.round(m.az), price_krw: price(SEATS[byId.get(m.id)]), score: m.score });
const hallInfo = () => ({ hall: "Klangwald Hall (fictional shoebox, 24×17×42 m, 594 seats)", instrument: "Viennese-style fortepiano c.1795 (replica)", volume_m3: Math.round(ST.V), RT60_s: +ST.T.toFixed(2), wall: state.settings.material, occupancy_pct: state.settings.occupancy, lid: state.settings.lid });

async function aiSeat() {
  const out = $("#aiOut");
  if (!state.key && !DEMO) { toast(t("needKey")); openKey(); return; }
  out.classList.add("muted"); out.textContent = t("thinking");
  try {
    let r, src;
    if (state.key) {
      const firsts = cur.refl.filter((x) => x.order === 1).slice(0, 6).map((x) => ({ wall: x.wall, delay_ms: Math.round(x.delay * 1000), level_dB: +(20 * Math.log10(x.amp)).toFixed(1) }));
      r = await gemini([{ text: `당신은 콘서트홀 음향 컨설턴트이자 고전 시대 건반 음악 애호가입니다. 아래는 가상의 홀에서 포르테피아노 독주를 듣는 한 좌석의 시뮬레이션 지표입니다.
참고 기준: C80은 피아노 독주에서 +1~+4 dB가 선명하고 자연스러움(낮으면 흐릿·풍성, 높으면 건조), G는 클수록 소리가 크고 가깝게 느껴짐, ITDG 20ms 이하는 친밀감, LEF 0.15~0.35는 감싸이는 느낌, 방위가 0에서 멀면 좌우 밸런스가 치우침, 발코니 아래는 잔향이 줄고 고음이 둔해짐.
청중에게 말하듯 ${t("lang")}로 답하세요. 숫자를 그대로 나열하지 말고 귀에 들리는 표현으로 바꾸되, 근거가 되는 지표 1~2개는 괄호로 언급하세요.
홀: ${JSON.stringify(hallInfo())}
좌석: ${JSON.stringify(pack(cur))}
첫 반사음: ${JSON.stringify(firsts)}` }], ANALYSIS_SCHEMA);
      src = t("srcGemini");
    } else { r = offlineAnalysis(cur); src = t("srcDemo"); }
    renderAnalysis(r, src);
  } catch (e) { out.textContent = `${t("fail")}: ${e.message}`; }
}
function renderAnalysis(r, src) {
  const out = $("#aiOut"); out.classList.remove("muted");
  const sn = t("scoreNames");
  out.innerHTML = `<div class="verdict">${esc(r.verdict)}</div>
    <div class="bars5">${Object.keys(sn).map((k) => { const v = Math.max(0, Math.min(10, +r.scores?.[k] || 0)); return `<span>${sn[k]}</span><div class="tr"><i style="width:${v * 10}%"></i></div><b>${v}</b>`; }).join("")}</div>
    <p>${esc(r.summary)}</p><b>${t("tips")}</b><ul>${(r.tips || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <p><b>${t("rep")}:</b> ${esc(r.repertoire)}</p><p class="muted sm">${esc(src)}</p>`;
}

async function aiRecommend() {
  const pref = $("#pref").value.trim() || t("prefPh");
  if (!state.key && !DEMO) { toast(t("needKey")); openKey(); return; }
  const out = $("#recOut"); out.innerHTML = `<span class="muted">${t("thinking")}</span>`;
  try {
    let r, src;
    if (state.key) {
      const cands = ALL.filter((m) => [1, 4, 7, 9, 11, 12, 14, 16, 19, 22].includes(SEATS[byId.get(m.id)].num)).map(pack);
      r = await gemini([{ text: `당신은 콘서트홀 좌석 안내 전문가입니다. 관객의 취향에 맞는 좌석 1개와 대안 2개를 아래 후보 목록에서만 고르세요(seatId는 목록의 seat 값 그대로).
참고: 포르테피아노는 무대 왼쪽에 건반이 있어 객석 왼쪽(azimuth 음수, 좌석 번호 작은 쪽)에서 손이 보입니다. C80 높을수록 선명, 낮을수록 풍성. G 클수록 크고 가까움. ITDG 작을수록 친밀. LEF 클수록 감싸임. price_krw는 가상의 티켓 가격(원).
${t("lang")}로 답하세요. reason은 2~3문장, 지표 근거 포함.
홀: ${JSON.stringify(hallInfo())}
관객 취향: """${pref}"""
후보: ${JSON.stringify(cands)}` }], REC_SCHEMA);
      if (!byId.has(r.seatId)) throw new Error("unknown seat " + r.seatId);
      src = t("srcGemini");
    } else { r = offlineRecommend(pref); src = t("srcDemo"); }
    renderRec(r, src);
  } catch (e) { out.textContent = `${t("fail")}: ${e.message}`; }
}
function renderRec(r, src) {
  $("#recOut").innerHTML = `<div class="pick"><small class="muted">${t("recPick")}</small><br><b>${esc(r.seatId)}</b> — ${esc(r.headline)}<p>${esc(r.reason)}</p><span class="chip" data-go="${esc(r.seatId)}">▶ ${t("go")}</span></div>
    <small class="muted">${t("alt")}</small><div>${(r.alternatives || []).filter((a) => byId.has(a.seatId)).map((a) => `<div><span class="chip" data-go="${esc(a.seatId)}">${esc(a.seatId)}</span> ${esc(a.why)}</div>`).join("")}</div>
    <p class="muted sm">${esc(src)}</p>`;
}

/* 키 없이 쓰는 데모용 규칙 기반 해설(같은 JSON 구조) */
function offlineAnalysis(m) {
  const ko = state.lang === "ko", cl = (v) => Math.max(0, Math.min(10, Math.round(v)));
  const sc = { clarity: cl(5 + m.C80 * 0.9), warmth: cl(4 + (ST.Tlow / ST.T - 1) * 15 + (m.under ? -1.5 : 0) + (m.C80 < 1 ? 1.5 : 0) + (state.settings.material === "wood" ? 1 : 0)), intimacy: cl(10 - m.itdg / 6 - m.r / 8), envelopment: cl(m.LEF * 26 + (ST.T - 1.2) * 2), balance: cl(10 - Math.abs(m.az) / 6) };
  const band = m.score >= 75 ? 0 : m.score >= 60 ? 1 : 2;
  const verdict = ko ? ["음향 명당 — 선명함과 울림이 고르게 섞이는 자리", "무난한 자리 — 한두 가지만 감수하면 충분히 즐길 수 있어요", "아쉬운 자리 — 가격 대비로만 추천"][band]
    : ["A sweet spot — clarity and bloom in good balance", "A solid seat — enjoyable with a trade-off or two", "A compromise seat — mostly a value pick"][band];
  const parts = [];
  if (ko) {
    parts.push(m.C80 > 3 ? `빠른 음형 하나하나가 또렷하게 들리지만 울림은 짧게 느껴질 수 있습니다(C80 ${sgn(m.C80)} dB).` : m.C80 < 0 ? `음이 서로 겹치며 풍성하게 번지는 대신 빠른 패시지는 다소 흐려집니다(C80 ${sgn(m.C80)} dB).` : `선명함과 울림 사이의 균형이 좋아 고전 시대 레퍼토리에 잘 맞습니다(C80 ${sgn(m.C80)} dB).`);
    parts.push(m.itdg < 22 ? `첫 반사음이 ${m.itdg.toFixed(0)}ms 만에 도착해 무대와 가까운 친밀한 느낌을 줍니다.` : `첫 반사음이 ${m.itdg.toFixed(0)}ms 뒤에 와서 무대가 조금 멀게 느껴집니다.`);
    if (m.under) parts.push("발코니 아래라 잔향과 고음이 줄어 소리가 살짝 닫힌 듯 들립니다.");
    else if (m.level === "balcony") parts.push("발코니에서는 홀 전체의 울림이 모여 들리고 시야가 탁 트입니다.");
    else if (Math.abs(m.az) > 25) parts.push(`음원이 ${m.az > 0 ? "오른쪽" : "왼쪽"}으로 치우쳐 들립니다(방위 ${Math.abs(m.az).toFixed(0)}°).`);
  } else {
    parts.push(m.C80 > 3 ? `Fast figures come through crisply, though the bloom feels short (C80 ${sgn(m.C80)} dB).` : m.C80 < 0 ? `Notes blend into a rich halo, but fast passages blur a little (C80 ${sgn(m.C80)} dB).` : `A good balance of clarity and bloom — ideal for Classical-era repertoire (C80 ${sgn(m.C80)} dB).`);
    parts.push(m.itdg < 22 ? `The first reflection arrives after only ${m.itdg.toFixed(0)} ms, so the stage feels close and intimate.` : `The first reflection arrives after ${m.itdg.toFixed(0)} ms, so the stage feels a bit distant.`);
    if (m.under) parts.push("Under the balcony overhang the reverb and treble are reduced, so the sound feels slightly boxed in.");
    else if (m.level === "balcony") parts.push("Up in the balcony you hear the whole room's resonance gathered together, with an open view.");
    else if (Math.abs(m.az) > 25) parts.push(`The piano images toward the ${m.az > 0 ? "right" : "left"} (${Math.abs(m.az).toFixed(0)}° off-axis).`);
  }
  const tips = ko ? [SEATS[byId.get(m.id)].x < 0 ? "왼쪽 좌석이라 연주자의 손이 잘 보입니다 — 손놀림과 소리를 함께 즐기세요." : "오른쪽은 뚜껑이 소리를 반사해 보내는 방향이라 고음이 밝게 들립니다.", "‘직접음만’ 모드와 번갈아 들으면 홀이 더해 주는 울림을 확실히 느낄 수 있어요.", "A/B 비교에 발코니 좌석을 넣고 같은 구간을 번갈아 들어 보세요."]
    : [SEATS[byId.get(m.id)].x < 0 ? "Left-side seat: you can watch the pianist's hands — enjoy sight and sound together." : "The right side is where the lid throws the sound, so the treble sounds brighter.", "Toggle 'Direct only' to hear exactly what the hall adds.", "Put a balcony seat in A/B and switch during the same phrase."];
  const repertoire = m.C80 > 2 ? (ko ? "모차르트 소나타 K.545처럼 빠른 음계와 알베르티 베이스가 있는 곡" : "Mozart's K.545 — fast scales and Alberti bass") : (ko ? "바흐 C장조 전주곡처럼 화음이 겹쳐 울리는 곡" : "Bach's Prelude in C — overlapping arpeggiated harmony");
  return { verdict, scores: sc, summary: parts.join(" "), tips, repertoire };
}
function offlineRecommend(pref) {
  const p = pref.toLowerCase(), has = (...w) => w.some((x) => p.includes(x));
  const wClear = has("선명", "명료", "또렷", "clear", "crisp", "detail") ? 1 : 0, wRich = has("풍성", "울림", "잔향", "감싸", "warm", "rich", "immers", "따뜻") ? 1 : 0;
  const wClose = has("가까", "친밀", "intimate", "close", "앞"), wHands = has("손", "건반", "hand", "key");
  const budget = (() => { const mm = p.match(/(\d+)\s*만/); if (mm) return +mm[1] * 10000; const d = p.match(/\$\s*(\d+)/) || p.match(/(\d+)\s*(dollar|usd)/); return d ? +d[1] * 1300 : Infinity; })();
  const ranked = ALL.map((m) => {
    const s = SEATS[byId.get(m.id)];
    let v = m.score + wClear * m.C80 * 4 - wRich * m.C80 * 3 + wRich * m.LEF * 60 + (wClose ? -m.r * 1.2 : 0) + (wHands ? (s.x < -1 ? 12 : -8) : 0);
    if (price(s) > budget) v -= 200;
    return { m, s, v };
  }).sort((a, b) => b.v - a.v);
  const top = ranked[0], alts = [];
  for (const r of ranked.slice(1)) { if (alts.length >= 2) break; if (r.s.row !== top.s.row && !alts.some((a) => a.s.row === r.s.row)) alts.push(r); }
  const ko = state.lang === "ko", f = (r) => `C80 ${sgn(r.m.C80)} dB · ITDG ${r.m.itdg.toFixed(0)} ms · ${t("won")(price(r.s))}`;
  return {
    seatId: top.s.id,
    headline: ko ? `${whereText(top.s)} — 취향에 가장 가까운 자리` : `${whereText(top.s)} — closest to your taste`,
    reason: ko ? `좌석 점수 ${top.m.score}점, ${f(top)}. ${wHands ? "객석 왼쪽이라 건반 위 손이 보이고, " : ""}${top.m.C80 > 2 ? "음 하나하나가 또렷하면서도" : "울림이 풍성하면서도"} 첫 반사음이 빨리 와서 무대가 가깝게 느껴집니다.`
      : `Seat score ${top.m.score}, ${f(top)}. ${wHands ? "On the left side you can see the hands, and " : ""}${top.m.C80 > 2 ? "every note is distinct" : "the sound blooms richly"} while early reflections keep the stage close.`,
    alternatives: alts.map((r) => ({ seatId: r.s.id, why: `${whereText(r.s)} · ${f(r)}` })),
  };
}

/* ---------- 화면 ---------- */
function renderSettings() {
  $("#rtOut").innerHTML = t("rt")(ST.T, ST.Tlow, ST.Thigh);
  $("#occV").textContent = state.settings.occupancy + "%";
  setLid();
}
function renderAB() {
  for (const k of ["A", "B"]) {
    const id = state[k], el = $("#slot" + k);
    el.querySelector("span").textContent = id ? `${id} · ${ALL[byId.get(id)].score}` : "—";
    el.classList.toggle("on", state.side === k);
  }
  const place = (tag, id) => { tag.visible = !!id; if (id) { const s = SEATS[byId.get(id)]; tag.position.set(s.x, s.y + 1.9, s.z); } };
  place(tagA, state.A); place(tagB, state.B);
}
function renderPlay() { $("#playBtn").textContent = audio.playing ? t("stop") : t("play"); }
function render() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
  $("#langBtn").textContent = state.lang === "ko" ? "EN" : "한국어";
  $("#pref").placeholder = t("prefPh");
  $("#heatSel").innerHTML = Object.entries(t("heatOpts")).map(([k, v]) => `<option value="${k}" ${k === state.heat ? "selected" : ""}>${v}</option>`).join("");
  $("#matSel").innerHTML = Object.entries(t("mats")).map(([k, v]) => `<option value="${k}" ${k === state.settings.material ? "selected" : ""}>${v}</option>`).join("");
  $("#lidSel").innerHTML = Object.entries(t("lids")).map(([k, v]) => `<option value="${k}" ${k === state.settings.lid ? "selected" : ""}>${v}</option>`).join("");
  $("#pieceSel").innerHTML = Object.entries(PIECES).map(([k, p]) => `<option value="${k}" ${k === state.piece ? "selected" : ""}>${p.title[state.lang]}</option>`).join("");
  $("#modePill").textContent = audio.mode === "dry" ? t("modePillDry") : t("modePillHall");
  document.querySelectorAll("#modeSeg button").forEach((b) => b.classList.toggle("on", b.dataset.mode === audio.mode));
  document.querySelectorAll("#camSeg button").forEach((b) => b.classList.toggle("on", b.dataset.cam === state.cam));
  $("#tempoV").textContent = Math.round(state.tempo * 100) + "%";
  colorSeats(); renderSeat(); renderSettings(); renderPlay();
}

/* ---------- 이벤트 ---------- */
function openKey() { $("#keyIn").value = state.key; $("#modelIn").value = state.model; $("#keyDlg").showModal(); }
$("#keyBtn").onclick = openKey;
$("#keySave").onclick = () => {
  state.key = $("#keyIn").value.trim(); state.model = $("#modelIn").value.trim() || "gemini-2.5-flash";
  localStorage.setItem("fha.key", state.key); localStorage.setItem("fha.model", state.model); toast(t("saved"));
};
$("#langBtn").onclick = () => { state.lang = state.lang === "ko" ? "en" : "ko"; localStorage.setItem("fha.lang", state.lang); render(); };
$("#playBtn").onclick = () => {
  if (audio.playing) audio.stop();
  else audio.play(state.piece, { tempo: state.tempo, loop: state.loop, onEnd: renderPlay });
  renderPlay();
};
$("#pieceSel").onchange = (e) => { state.piece = e.target.value; if (audio.playing) { audio.play(state.piece, { tempo: state.tempo, loop: state.loop, onEnd: renderPlay }); } };
$("#tempo").oninput = (e) => { state.tempo = +e.target.value; $("#tempoV").textContent = Math.round(state.tempo * 100) + "%"; };
$("#loopChk").onchange = (e) => { state.loop = e.target.checked; };
$("#modeSeg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; audio.mode = b.dataset.mode; audio.setSeat(cur, SEATS[byId.get(state.seatId)]); render(); };
$("#camSeg").onclick = (e) => { const b = e.target.closest("button"); if (b) fly(b.dataset.cam); };
$("#heatSel").onchange = (e) => { state.heat = e.target.value; colorSeats(); };
const saveSettings = () => { localStorage.setItem("fha.settings", JSON.stringify(state.settings)); recompute(); };
$("#matSel").onchange = (e) => { state.settings.material = e.target.value; saveSettings(); };
$("#lidSel").onchange = (e) => { state.settings.lid = e.target.value; saveSettings(); };
$("#occ").oninput = (e) => { state.settings.occupancy = +e.target.value; $("#occV").textContent = e.target.value + "%"; };
$("#occ").onchange = saveSettings;
document.querySelectorAll("[data-ab]").forEach((b) => b.onclick = () => { state[b.dataset.ab] = state.seatId; state.side = b.dataset.ab; renderAB(); });
$("#abSwap").onclick = () => {
  if (!state.A || !state.B) return toast(state.lang === "ko" ? "A와 B 좌석을 먼저 지정하세요" : "Set seats A and B first");
  state.side = state.side === "A" ? "B" : "A";
  const id = state[state.side]; const s = state.side; selectSeat(id, { quiet: true }); state.side = s; renderAB();
};
$("#aiSeatBtn").onclick = aiSeat;
$("#aiRecBtn").onclick = aiRecommend;
$("#recOut").onclick = (e) => { const id = e.target.dataset.go; if (id) { selectSeat(id); fly("seat"); } };

/* ---------- 시작 ---------- */
$("#occ").value = state.settings.occupancy;
if (DEMO) { state.A = "H8"; state.B = "BD12"; state.side = "A"; }
recompute();
render();
$("#loading").remove();
loop();
if (DEMO) {
  renderAnalysis(offlineAnalysis(cur), t("srcDemo"));
  $("#pref").value = t("prefPh");
  renderRec(offlineRecommend(t("prefPh")), t("srcDemo"));
  toast(t("demoLoaded"));
}
window.__fha = { state, selectSeat, fly, audio, camera, controls };
