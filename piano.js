/* 포르테피아노 음원 합성 + 좌석별 공간 음향 렌더링 (Web Audio API)
 * 녹음 파일은 하나도 쓰지 않습니다. 모든 소리는 이 파일에서 수식으로 만듭니다.
 *  - 음색: 비조화 배음(inharmonicity) + 2현 디튠 비트 + 2단 감쇠 + 가죽 해머 노이즈
 *  - 공간: 직접음(지연·필터·팬) + 초기 반사 탭(이미지 소스) + 합성 임펄스 응답 컨볼루션 잔향 */

const SR_FALLBACK = 44100;

/* ---------- 곡 데이터 (퍼블릭 도메인 작품을 직접 편곡/입력) ---------- */
function bach() {
  const bars = [[60, 64, 67, 72, 76], [60, 62, 69, 74, 77], [59, 62, 67, 74, 77], [60, 64, 67, 72, 76], [60, 64, 69, 76, 81], [60, 62, 66, 69, 74],
    [59, 62, 67, 74, 79], [59, 60, 64, 67, 72], [57, 60, 64, 67, 72], [50, 57, 62, 66, 72], [55, 59, 62, 67, 71]];
  const ev = [];
  bars.forEach((n, b) => {
    for (const h of [0, 2]) {
      const t = b * 4 + h;
      ev.push([t, n[0], 2, 0.55], [t + 0.25, n[1], 1.75, 0.5]);
      [2, 3, 4, 2, 3, 4].forEach((k, i) => ev.push([t + 0.5 + i * 0.25, n[k], 0.3, 0.42 + (i % 3 === 0 ? 0.06 : 0)]));
    }
  });
  const end = bars.length * 4;
  [48, 60, 64, 67, 72].forEach((m) => ev.push([end, m, 4, 0.5]));
  return { bpm: 66, len: end + 5, ev };
}
function mozart() {
  const ev = [];
  const rh = [[0, 72, 2], [2, 76, 1], [3, 79, 1], [4, 71, 1.5], [5.5, 72, 0.25], [5.75, 74, 0.25], [6, 72, 2], [8, 81, 2], [10, 79, 1], [11, 84, 1],
    [12, 79, 1], [13, 77, 0.5], [13.5, 76, 0.5], [14, 77, 0.5], [14.5, 76, 1.5]];
  rh.forEach(([t, m, d]) => ev.push([t, m, d * 0.95, 0.62]));
  const lh = [[48, 55, 52, 55, 48, 55, 52, 55], [50, 55, 53, 55, 48, 55, 52, 55], [48, 57, 53, 57, 48, 55, 52, 55], [47, 55, 50, 55, 48, 55, 52, 55]];
  lh.forEach((bar, b) => bar.forEach((m, i) => ev.push([b * 4 + i * 0.5, m, 0.45, 0.36])));
  const run1 = [69, 71, 72, 74, 76, 77, 79, 81, 79, 77, 76, 74, 72, 71, 69, 67];
  const run2 = [65, 67, 69, 71, 72, 74, 76, 77, 76, 74, 72, 71, 69, 67, 65, 64];
  run1.forEach((m, i) => ev.push([16 + i * 0.25, m, 0.24, 0.5]));
  run2.forEach((m, i) => ev.push([20 + i * 0.25, m, 0.24, 0.5]));
  [[16, 57], [18, 53], [20, 50], [22, 55]].forEach(([t, m]) => ev.push([t, m, 1.9, 0.4]));
  [48, 64, 67, 72].forEach((m) => ev.push([24, m, 3.5, 0.55]));
  return { bpm: 116, len: 30, ev };
}
function elise() {
  const ev = [];
  const s = (t, m, d = 0.25, v = 0.5) => ev.push([t, m, d, v]);
  const m1 = (t) => [76, 75, 76, 71, 74, 72].forEach((m, i) => s(t + i * 0.25, m, 0.24, 0.5));
  const lh = (t, a, b, c) => { s(t, a, 0.7, 0.36); s(t + 0.25, b, 0.45, 0.32); s(t + 0.5, c, 0.25, 0.32); };
  s(0, 76); s(0.25, 75);
  let t = 0.5;
  for (let rep = 0; rep < 2; rep++) {
    m1(t); t += 1.5;
    s(t, 69, 0.5, 0.55); lh(t, 45, 52, 57); s(t + 0.75, 60); s(t + 1, 64); s(t + 1.25, 69); t += 1.5;
    s(t, 71, 0.5, 0.55); lh(t, 40, 52, 56); s(t + 0.75, 64); s(t + 1, 68); s(t + 1.25, 71); t += 1.5;
    if (rep === 0) { s(t, 72, 0.5, 0.55); lh(t, 45, 52, 57); s(t + 0.75, 64); s(t + 1, 76); s(t + 1.25, 75); t += 1.5; }
    else { s(t, 69, 1.4, 0.5); lh(t, 45, 52, 57); t += 1.5; }
    if (rep === 0) {
      m1(t); t += 1.5;
      s(t, 69, 0.5, 0.55); lh(t, 45, 52, 57); s(t + 0.75, 60); s(t + 1, 64); s(t + 1.25, 69); t += 1.5;
      s(t, 71, 0.5, 0.55); lh(t, 40, 52, 56); s(t + 0.75, 64); s(t + 1, 72); s(t + 1.25, 71); t += 1.5;
      s(t, 69, 0.5, 0.55); lh(t, 45, 52, 57); s(t + 1, 76); s(t + 1.25, 75); t += 1.5;
    }
  }
  return { bpm: 72, len: t + 3, ev };
}
function hallTest() {
  const ev = [];
  const chord = (t, ms, v = 0.7) => ms.forEach((m) => ev.push([t, m, 0.18, v]));
  chord(0, [48, 60, 64, 67, 72]); chord(2, [43, 59, 62, 65, 71]); chord(4, [48, 60, 64, 67, 72], 0.8);
  ev.push([9, -1, 0.1, 1]); // 박수(임펄스)
  [60, 64, 67, 72, 76, 79, 84, 88, 91, 96].forEach((m, i) => ev.push([14 + i * 0.25, m, 0.2, 0.55]));
  return { bpm: 90, len: 22, ev };
}
export const PIECES = {
  bach: { title: { ko: "바흐 · 평균율 1권 C장조 전주곡 (도입부)", en: "Bach · Prelude in C, WTC I (opening)" }, ...bach() },
  mozart: { title: { ko: "모차르트 · 소나타 C장조 K.545 1악장 (도입부 편곡)", en: "Mozart · Sonata in C, K.545 I (opening, arr.)" }, ...mozart() },
  elise: { title: { ko: "베토벤 · 엘리제를 위하여 (주제)", en: "Beethoven · Für Elise (theme)" }, ...elise() },
  test: { title: { ko: "홀 테스트 · 스타카토 화음 + 박수 + 아르페지오", en: "Hall test · staccato chords + clap + arpeggio" }, ...hallTest() },
};

/* ---------- 포르테피아노 한 음 합성 ---------- */
const cache = new Map();
function renderNote(ctx, midi, vel) {
  const vb = vel > 0.6 ? 2 : vel > 0.42 ? 1 : 0;
  const key = midi + ":" + vb;
  if (cache.has(key)) return cache.get(key);
  const sr = ctx.sampleRate || SR_FALLBACK;
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const tau0 = Math.min(3.2, Math.max(0.45, 2.4 * Math.pow(261.6 / f0, 0.6)));
  const dur = Math.min(4.2, tau0 * 3.2 + 0.2);
  const n = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, n, sr);
  const out = buf.getChannelData(0);
  const B = 0.00012 * Math.pow(2, (midi - 60) / 24);
  const bright = [0.32, 0.22, 0.14][vb];
  const N = Math.max(3, Math.min(16, Math.floor(9000 / f0)));
  for (let k = 1; k <= N; k++) {
    const fk = k * f0 * Math.sqrt(1 + B * k * k);
    if (fk > sr * 0.45) break;
    const amp = Math.exp(-(k - 1) * bright) / Math.pow(k, 0.7) * (k === 1 ? 0.8 : 1);
    const tau = tau0 / (1 + 0.42 * (k - 1));
    const det = 1 + (0.6 + 0.15 * k) / 1731; // 약 0.6~1 cent 디튠 → 2현 비트
    const w1 = 2 * Math.PI * fk / sr, w2 = w1 * det, ph = Math.random() * 6.28;
    const a1 = Math.exp(-1 / (sr * tau * 0.3)), a2 = Math.exp(-1 / (sr * tau));
    let e1 = 0.65 * amp, e2 = 0.35 * amp;
    for (let i = 0; i < n; i++) {
      out[i] += (e1 + e2) * (Math.sin(w1 * i + ph) + 0.85 * Math.sin(w2 * i + ph * 1.3)) * 0.5;
      e1 *= a1; e2 *= a2;
      if (e1 + e2 < 1e-5) break;
    }
  }
  // 가죽 해머 노크 + 어택
  let lp = 0;
  const knock = 0.05 + 0.05 * vb, kc = Math.min(0.9, f0 / 2000 + 0.25);
  for (let i = 0; i < Math.min(n, sr * 0.03); i++) {
    lp += kc * ((Math.random() * 2 - 1) - lp);
    out[i] += lp * knock * Math.exp(-i / (sr * 0.005));
  }
  const atk = Math.floor(sr * 0.0015);
  for (let i = 0; i < atk; i++) out[i] *= i / atk;
  const fade = Math.floor(sr * 0.05);
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = 0.5 / (peak || 1);
  for (let i = 0; i < n; i++) out[i] *= g;
  cache.set(key, buf);
  return buf;
}
function renderClap(ctx) {
  if (cache.has("clap")) return cache.get("clap");
  const sr = ctx.sampleRate, n = Math.floor(sr * 0.06), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  let hp = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.random() * 2 - 1;
    hp = 0.85 * (hp + x - prev); prev = x;
    const env = (i < sr * 0.012 ? Math.exp(-(i % Math.floor(sr * 0.004)) / (sr * 0.0012)) : 1) * Math.exp(-i / (sr * 0.012));
    d[i] = hp * env * 0.9;
  }
  cache.set("clap", buf);
  return buf;
}

/* ---------- 합성 임펄스 응답: 2대역 지수 감쇠 노이즈 ---------- */
function makeIR(ctx, T, Tlow, Thigh) {
  const sr = ctx.sampleRate, n = Math.floor(sr * Math.min(4.5, Tlow * 1.25 + 0.1));
  const ir = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp = 0, e = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const x = Math.random() * 2 - 1;
      lp += 0.08 * (x - lp); // 저역 성분
      const hi = x - lp;
      const v = lp * 2.2 * Math.exp(-6.91 * t / Tlow) + hi * 0.55 * Math.exp(-6.91 * t / Thigh);
      const onset = Math.min(1, t / 0.012);
      d[i] = v * onset;
      e += d[i] * d[i];
    }
    const g = 1 / Math.sqrt(e || 1);
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return ir;
}

/* ---------- 엔진 ---------- */
export class HallAudio {
  constructor() { this.ctx = null; this.mode = "hall"; this.active = new Set(); this.onNote = null; this.timer = null; this.playing = false; }
  init() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.input = ctx.createGain();
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 1024;
    this.master.connect(comp).connect(this.analyser).connect(ctx.destination);
    // 직접음
    this.dDelay = ctx.createDelay(0.2); this.dFilt = ctx.createBiquadFilter(); this.dFilt.type = "lowpass";
    this.dGain = ctx.createGain(); this.dPan = ctx.createStereoPanner();
    this.input.connect(this.dDelay).connect(this.dFilt).connect(this.dGain).connect(this.dPan).connect(this.master);
    // 초기 반사 탭
    this.taps = [];
    for (let i = 0; i < 12; i++) {
      const dl = ctx.createDelay(0.5), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
      f.type = "lowpass"; f.frequency.value = 6000; g.gain.value = 0;
      this.input.connect(dl).connect(f).connect(g).connect(p).connect(this.master);
      this.taps.push({ dl, f, g, p });
    }
    // 잔향
    this.pre = ctx.createDelay(0.3); this.conv = ctx.createConvolver(); this.wFilt = ctx.createBiquadFilter(); this.wFilt.type = "lowpass"; this.wGain = ctx.createGain();
    this.input.connect(this.pre).connect(this.conv).connect(this.wFilt).connect(this.wGain).connect(this.master);
    if (this.pendingIR) this.setReverb(...this.pendingIR);
    if (this.pendingSeat) this.setSeat(...this.pendingSeat);
  }
  setReverb(T, Tlow, Thigh) {
    if (!this.ctx) { this.pendingIR = [T, Tlow, Thigh]; return; }
    this.conv.buffer = makeIR(this.ctx, T, Tlow, Thigh);
  }
  /** m: seatMetrics(detail) 결과, seat: 좌석 좌표 */
  setSeat(m, seat) {
    if (!this.ctx) { this.pendingSeat = [m, seat]; return; }
    const now = this.ctx.currentTime, k = 0.06;
    const { dE, eE, lE } = m.energies;
    const tot = dE + eE + lE;
    const scale = Math.pow(10, (m.G - 8) / 40) / Math.sqrt(tot) * 0.9;
    const dry = this.mode === "dry";
    const ear = { x: seat.x, z: seat.z };
    this.dGain.gain.setTargetAtTime(dry ? Math.sqrt(tot) * scale * 0.8 : Math.sqrt(dE) * scale, now, k);
    this.dFilt.frequency.setTargetAtTime(m.hfCut, now, k);
    this.dPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, Math.sin(m.az * Math.PI / 180) * 0.85)), now, k);
    this.dDelay.delayTime.setTargetAtTime(0.002, now, k);
    const omni = Math.sqrt(dE) / (m.lidAmp || 1) * scale;
    const refl = m.refl.filter((r) => r.delay < 0.22).slice(0, this.taps.length);
    let tapE = 0;
    this.taps.forEach((tp, i) => {
      const r = refl[i];
      const g = r && !dry ? r.amp * omni : 0;
      if (r) {
        tp.dl.delayTime.setTargetAtTime(Math.min(0.45, r.delay + 0.002), now, k);
        const vx = r.img.x - ear.x, vz = r.img.z - ear.z;
        tp.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, (vx / Math.hypot(vx, vz)) * 0.9)), now, k);
        tp.f.frequency.setTargetAtTime(Math.max(1800, 9000 / r.order), now, k);
      }
      tp.g.gain.setTargetAtTime(g, now, k);
      tapE += (g / scale) ** 2;
    });
    const wetE = Math.max(lE, eE + lE - tapE);
    this.pre.delayTime.setTargetAtTime(Math.max(0.004, Math.min(0.08, m.itdg / 1000)), now, k);
    this.wFilt.frequency.setTargetAtTime(m.under ? 3500 : 8000, now, k);
    this.wGain.gain.setTargetAtTime(dry ? 0 : Math.sqrt(wetE) * scale, now, k);
  }
  note(midi, vel, t, dur) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = midi < 0 ? renderClap(ctx) : renderNote(ctx, midi, vel);
    const g = ctx.createGain();
    const v = midi < 0 ? 1 : 0.35 + vel;
    g.gain.setValueAtTime(v, t);
    if (midi >= 0) { g.gain.setValueAtTime(v, t + dur); g.gain.setTargetAtTime(0, t + dur, 0.09); } // 포르테피아노 댐퍼: 빠른 소거
    src.connect(g).connect(this.input);
    src.start(t); src.stop(t + Math.min(src.buffer.duration, dur + 0.6));
    this.active.add(src); src.onended = () => this.active.delete(src);
  }
  chord(notes) {
    this.init();
    const at = this.ctx.currentTime + 0.05;
    notes.forEach((m) => this.note(m, 0.62, at, 0.5));
    if (this.onNote) this.onNote(notes[0], 0.7);
  }
  play(pieceKey, { tempo = 1, loop = false, onEnd } = {}) {
    this.init(); this.stop();
    const P = PIECES[pieceKey];
    const spb = 60 / (P.bpm * tempo);
    const ev = [...P.ev].sort((a, b) => a[0] - b[0]);
    const t0 = this.ctx.currentTime + 0.15;
    let idx = 0;
    this.playing = true; this.started = t0; this.length = P.len * spb;
    const tick = () => {
      const horizon = this.ctx.currentTime + 0.3;
      while (idx < ev.length && t0 + ev[idx][0] * spb < horizon) {
        const [b, m, d, v] = ev[idx++];
        const at = t0 + b * spb;
        this.note(m, v, at, d * spb);
        if (this.onNote) setTimeout(() => this.playing && this.onNote(m, v), Math.max(0, (at - this.ctx.currentTime) * 1000));
      }
      if (this.ctx.currentTime > t0 + P.len * spb) {
        if (loop) return this.play(pieceKey, { tempo, loop, onEnd });
        this.stop(); onEnd && onEnd();
      }
    };
    tick();
    this.timer = setInterval(tick, 60);
  }
  stop() {
    clearInterval(this.timer); this.timer = null; this.playing = false;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const s of this.active) { try { s.stop(now + 0.05); } catch { /* already stopped */ } }
    this.active.clear();
  }
  level() {
    if (!this.analyser) return 0;
    const a = new Float32Array(this.analyser.fftSize); this.analyser.getFloatTimeDomainData(a);
    let s = 0; for (const x of a) s += x * x; return Math.sqrt(s / a.length);
  }
}
