"use strict";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const TAU = Math.PI * 2;
const S2 = Math.SQRT1_2;
const D2R = Math.PI / 180;
const deg = (t) => Math.round(t / D2R);

/* ==========================================================================
   QUANTUM ENGINE
   ========================================================================== */
const cm = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]];

function mat(g, th = 0) {
  const c = Math.cos(th / 2);
  const s = Math.sin(th / 2);
  switch (g) {
    case "H":
      return [[S2, 0], [S2, 0], [S2, 0], [-S2, 0]];
    case "X":
      return [[0, 0], [1, 0], [1, 0], [0, 0]];
    case "Y":
      return [[0, 0], [0, -1], [0, 1], [0, 0]];
    case "Z":
      return [[1, 0], [0, 0], [0, 0], [-1, 0]];
    case "S":
      return [[1, 0], [0, 0], [0, 0], [0, 1]];
    case "T":
      return [[1, 0], [0, 0], [0, 0], [S2, S2]];
    case "SX":
      return [[0.5, 0.5], [0.5, -0.5], [0.5, -0.5], [0.5, 0.5]];
    case "RX":
      return [[c, 0], [0, -s], [0, -s], [c, 0]];
    case "RY":
      return [[c, 0], [-s, 0], [s, 0], [c, 0]];
    case "RZ":
      return [[c, -s], [0, 0], [0, 0], [c, s]];
    default:
      return [[1, 0], [0, 0], [0, 0], [1, 0]];
  }
}

const initState = () => {
  const s = { r: new Float64Array(8), i: new Float64Array(8) };
  s.r[0] = 1;
  return s;
};

function apply(s, o) {
  const { g, q, c, th } = o;
  if (g === "CNOT" || g === "CZ") {
    for (let i = 0; i < 8; i++) {
      if (!((i >> c) & 1)) continue;
      if (g === "CNOT") {
        if ((i >> q) & 1) continue;
        const j = i | (1 << q);
        [s.r[i], s.r[j]] = [s.r[j], s.r[i]];
        [s.i[i], s.i[j]] = [s.i[j], s.i[i]];
      } else if ((i >> q) & 1) {
        s.r[i] = -s.r[i];
        s.i[i] = -s.i[i];
      }
    }
    return;
  }

  const m = mat(g, th);
  const b = 1 << q;
  for (let i = 0; i < 8; i++) {
    if (i & b) continue;
    const j = i | b;
    const a = [s.r[i], s.i[i]];
    const d = [s.r[j], s.i[j]];
    const x = cadd(cm(m[0], a), cm(m[1], d));
    const y = cadd(cm(m[2], a), cm(m[3], d));
    s.r[i] = x[0];
    s.i[i] = x[1];
    s.r[j] = y[0];
    s.i[j] = y[1];
  }
}

function stateAt(ops, n) {
  const s = initState();
  for (let i = 0; i < n; i++) apply(s, ops[i]);
  return s;
}

function bloch(s, k) {
  const b = 1 << k;
  let p0 = 0;
  let p1 = 0;
  let xr = 0;
  let xi = 0;
  for (let i = 0; i < 8; i++) {
    if (i & b) continue;
    const j = i | b;
    p0 += s.r[i] ** 2 + s.i[i] ** 2;
    p1 += s.r[j] ** 2 + s.i[j] ** 2;
    xr += s.r[i] * s.r[j] + s.i[i] * s.i[j];
    xi += s.i[i] * s.r[j] - s.r[i] * s.i[j];
  }
  return [2 * xr, -2 * xi, p0 - p1];
}

function sample(s, n = 1000) {
  const p = [...s.r].map((v, i) => v * v + s.i[i] ** 2);
  const c = new Array(8).fill(0);
  for (let t = 0; t < n; t++) {
    let u = Math.random();
    let i = 0;
    for (; i < 7 && u > p[i]; i++) u -= p[i];
    c[i]++;
  }
  return c;
}

function m2(A, B) {
  return [
    cadd(cm(A[0], B[0]), cm(A[1], B[2])),
    cadd(cm(A[0], B[1]), cm(A[1], B[3])),
    cadd(cm(A[2], B[0]), cm(A[3], B[2])),
    cadd(cm(A[2], B[1]), cm(A[3], B[3])),
  ];
}

function u3(t, p, l) {
  const c = Math.cos(t / 2);
  const s = Math.sin(t / 2);
  return [
    [c, 0],
    [-s * Math.cos(l), -s * Math.sin(l)],
    [s * Math.cos(p), s * Math.sin(p)],
    [c * Math.cos(p + l), c * Math.sin(p + l)],
  ];
}

function angles(U) {
  const ar = (z) => Math.atan2(z[1], z[0]);
  const n = (z) => Math.hypot(z[0], z[1]);
  const m1 = [-U[1][0], -U[1][1]];
  const t = 2 * Math.atan2(n(U[2]), n(U[0]));

  if (n(U[2]) < 1e-9) return [0, 0, ar(U[3]) - ar(U[0])];
  if (n(U[0]) < 1e-9) return [Math.PI, ar(U[2]), ar(m1)];
  return [t, ar(U[2]) - ar(U[0]), ar(m1) - ar(U[0])];
}

function decompose(U) {
  const [t, p, l] = angles(U);
  const P = Math.PI;
  const f = [mat("RZ", l), mat("SX"), mat("RZ", t + P), mat("SX"), mat("RZ", p + P)];
  const prod = f.reduce((acc, m) => m2(m, acc));

  let k = 0;
  for (let i = 1; i < 4; i++) {
    if (Math.hypot(...U[i]) > Math.hypot(...U[k])) k = i;
  }

  const ph = cm(prod[k], [U[k][0], -U[k][1]]);
  const pn = Math.hypot(...ph);
  const pu = [ph[0] / pn, ph[1] / pn];

  let err = 0;
  for (let i = 0; i < 4; i++) {
    const e = cm(pu, U[i]);
    err = Math.max(err, Math.hypot(prod[i][0] - e[0], prod[i][1] - e[1]));
  }
  return { t, p, l, f, prod, err };
}

/* ==========================================================================
   LEARNING CONTENT
   ========================================================================== */
const TERMS = {
  Qubit: {
    d: "The basic unit of quantum information. Unlike a bit, its state is an arrow on a sphere, so it can be 0, 1, or a blend of both.",
    a: "A dimmer switch instead of an on/off switch.",
  },
  Superposition: {
    d: "A state that is a blend of |0⟩ and |1⟩ at once. Measuring it gives 0 or 1 with probabilities set by the arrow’s height.",
    a: "A coin spinning in the air: not heads or tails yet, but with a definite spin.",
  },
  "Relative Phase": {
    d: "The angle between the |0⟩ and |1⟩ parts of a blend. It spins the arrow around the vertical axis. It does not change the odds of 0 or 1 directly, but it changes how blends combine later.",
    a: "Two singers holding the same note: in step they add up, out of step they cancel.",
  },
  Entanglement: {
    d: "Two or more qubits that share one joint state which cannot be split into separate states. Measuring one tells you about the other.",
    a: "A pair of gloves split between two suitcases: open one and you instantly know the other, but quantum gloves have no fixed hand until you look.",
  },
  "Measurement Collapse": {
    d: "Looking at a qubit forces it to give a plain 0 or 1 and discards the blend. Repeating the experiment many times (shots) reveals the odds.",
    a: "Stopping a spinning coin with your hand.",
  },
  Unitary: {
    d: "A reversible quantum operation. Every gate is unitary: it rotates the arrow without shrinking it or losing information.",
    a: "Turning a globe. You can always turn it back.",
  },
  "Bloch Sphere": {
    d: "A 3D picture of one qubit. North is |0⟩, South is |1⟩, the equator holds even blends, and the angle around the equator is the phase.",
    a: "A globe where every point is a possible qubit state.",
  },
  "No-Cloning Theorem": {
    d: "No machine can copy an unknown quantum state perfectly. You can move a state (teleportation), but the original is destroyed.",
    a: "A page that burns as you read it aloud. You can pass it on, never photocopy it.",
  },
  Oracle: {
    d: "A black-box function you may only query. In Deutsch-Jozsa it secretly hides a constant or balanced rule.",
    a: "A vending machine you can press but not open.",
  },
  Interference: {
    d: "Quantum paths add or cancel like waves. Algorithms arrange phases so wrong answers cancel and right ones reinforce.",
    a: "Ripples from two stones that boost or erase each other.",
  },
  "Global Phase": {
    d: "A spin that affects every part of a state equally. It never changes any measurement, so hardware ignores it.",
    a: "Rotating the whole room, not the furniture.",
  },
  "Native Gate": {
    d: "A gate a real chip can run directly. Superconducting chips typically use √X pulses plus virtual Rz frame changes; everything else is built from those.",
    a: "The few keys on a calculator that everything else is typed from.",
  },
  "Partial Trace": {
    d: "The math that discards the rest of the system to describe one qubit alone. For an entangled qubit it gives a shorter arrow inside the sphere.",
    a: "Describing one dancer while ignoring their partner.",
  },
  Shot: {
    d: "One run of a circuit ending in a measurement. Hardware repeats many shots (here 1,000) to estimate probabilities.",
    a: "One flip of the coin; 1,000 flips give you the odds.",
  },
};

const T = (...a) => a;

const GATES = {
  H: {
    what: "Turns a definite 0 or 1 into a perfect 50/50 blend.",
    how: "Rotates the arrow 180° around the diagonal axis halfway between X and Z. North lands on the equator at |+⟩.",
    why: "Nearly every algorithm opens with H, so one circuit can explore many answers at once.",
    terms: T("Superposition", "Unitary"),
  },
  X: {
    what: "Flips 0 to 1 and 1 to 0, the quantum NOT.",
    how: "Rotates the arrow 180° around the X-axis (left–right), swapping North and South.",
    why: "Loads inputs as |1⟩ and flips results. Also one third of the Pauli set used in error correction.",
    terms: T("Unitary", "Qubit"),
  },
  Y: {
    what: "Flips 0 and 1 and adds a quarter-turn of phase.",
    how: "Rotates the arrow 180° around the Y-axis, the one pointing toward you.",
    why: "Completes the Pauli set (X, Y, Z) that error-correcting codes are built from.",
    terms: T("Relative Phase", "Unitary"),
  },
  Z: {
    what: "Leaves 0 alone and gives 1 a minus sign: a pure phase flip.",
    how: "Rotates 180° around the vertical axis. North and South stay put, but on the equator |+⟩ becomes |−⟩.",
    why: "Phase flips are invisible to a direct measurement but steer interference, the engine of Grover and Deutsch-Jozsa.",
    terms: T("Relative Phase", "Interference"),
  },
  S: {
    what: "A quarter-turn of phase.",
    how: "Spins the arrow 90° around the vertical axis: |+⟩ moves to |+i⟩.",
    why: "Reaches the sideways states used to read the Y direction. Two S gates equal one Z.",
    terms: T("Relative Phase", "Unitary"),
  },
  T: {
    what: "An eighth-turn of phase, the finest standard twist.",
    how: "Spins the arrow 45° around the vertical axis.",
    why: "Clifford gates alone can be simulated on a laptop. Adding T makes circuits universal, so it is a key cost in fault-tolerant machines.",
    terms: T("Relative Phase", "Unitary"),
  },
  RX: {
    what: "Rotates the arrow by any angle you pick around the X-axis.",
    how: (o) => `Turns the arrow ${deg(o.th)}° around the left–right axis, like a wheel rolling toward you.`,
    why: "Gives continuous control. Variational and chemistry algorithms tune these angles.",
    terms: T("Unitary", "Superposition"),
  },
  RY: {
    what: "Rotates the arrow by any angle you pick around the Y-axis.",
    how: (o) => `Turns the arrow ${deg(o.th)}° around the front–back axis, tilting North toward ±X.`,
    why: "Prepares any odds of 0 and 1 using only real numbers, so it is the workhorse for loading data.",
    terms: T("Superposition", "Unitary"),
  },
  RZ: {
    what: "Spins the arrow by any angle around the vertical axis.",
    how: (o) => `Turns the arrow ${deg(o.th)}° around the North–South axis. Height is unchanged, only the phase moves.`,
    why: "On real chips Rz is a free software frame change, so it costs no time and adds no noise.",
    terms: T("Relative Phase", "Native Gate"),
  },
  CNOT: {
    what: "Flips the target qubit only if the control qubit is 1.",
    how: "With a control in superposition, both arrows shrink and an amber arc joins them: neither qubit has its own state any more.",
    why: "The standard entangler. With single-qubit gates it makes a universal toolkit.",
    terms: T("Entanglement", "Superposition", "Unitary"),
  },
  CZ: {
    what: "Puts a minus sign on the pair only when both qubits are 1.",
    how: "A phase flip on the target controlled by the control. It is symmetric, and entangles when the control is in superposition.",
    why: "A native entangler on many chips, and the fix-up gate in teleportation.",
    terms: T("Entanglement", "Relative Phase"),
  },
  I: {
    what: "Does nothing.",
    how: "The arrow stays exactly where it is.",
    why: "Stands for “the oracle returned a constant 0”: the black box did no work.",
    terms: T("Oracle"),
  },
};

const MEAS = {
  title: "Measurement ×1000",
  what: "Looks at all three qubits 1,000 times, each look giving one plain bit string.",
  how: "Each shot collapses the blend to a single outcome, chosen at random with the bar-chart odds. Dashed outlines show how often each one came up.",
  why: "Hardware cannot show you amplitudes, only shot counts. Algorithms are designed so the right answer dominates.",
  terms: T("Measurement Collapse", "Shot", "Superposition"),
};

const BLANK = {
  title: "Welcome to the sandbox",
  what: "A 3-qubit playground where every qubit starts at |0⟩, the North pole.",
  how: "Pick a target qubit, click a gate, and watch the arrow turn in 3D. Hover any gate to read about it first.",
  why: "Building tiny circuits by hand is the fastest way to feel how quantum programs work.",
  terms: T("Qubit", "Superposition", "Entanglement", "Measurement Collapse", "Unitary"),
};

const PRESET = {
  bell: {
    ops: [{ g: "H", q: 0 }, { g: "CNOT", q: 1, c: 0 }],
    info: {
      title: "Bell pair",
      what: "The simplest entangled pair: two qubits that always agree when measured.",
      how: "H blends q0, then CNOT copies that blend’s 0/1 pattern onto q1. Both arrows shrink to the center and an amber arc links them.",
      why: "Bell pairs power teleportation, secure keys and quantum networks.",
      terms: T("Entanglement", "Superposition", "Measurement Collapse"),
    },
  },
  ghz: {
    ops: [{ g: "H", q: 0 }, { g: "CNOT", q: 1, c: 0 }, { g: "CNOT", q: 2, c: 1 }],
    info: {
      title: "GHZ state",
      what: "Three qubits that are all 0 or all 1 together, nothing in between.",
      how: "One H, then CNOTs pass the blend down the line. The chart shows two equal bars: 000 and 111.",
      why: "Tests how well a machine keeps many qubits entangled, and is used in sensing.",
      terms: T("Entanglement", "Superposition", "Measurement Collapse"),
    },
  },
  walk: {
    ops: [{ g: "H", q: 0 }, { g: "S", q: 0 }, { g: "S", q: 0 }, { g: "S", q: 0 }],
    info: {
      title: "Walk the equator",
      what: "The same 50/50 odds, but four different quantum states.",
      how: "After H the arrow sits at |+⟩. Each S pushes it a quarter-turn: |+i⟩, |−⟩, |−i⟩. The chart bars never change, only the phase dial does.",
      why: "Shows that phase is hidden information that later gates can turn into real differences.",
      terms: T("Relative Phase", "Superposition", "Interference"),
    },
  },
};

function infoFor(o) {
  const t = GATES[o.g];
  const f = (v) => (typeof v === "function" ? v(o) : v);
  const nm =
    o.g === "CNOT"
      ? `CNOT (control q${o.c} → target q${o.q})`
      : o.g === "CZ"
      ? `CZ (q${o.c}, q${o.q})`
      : o.g[0] === "R" && o.g.length === 2
      ? `R${o.g[1].toLowerCase()}(${deg(o.th)}°) on q${o.q}`
      : `${o.g === "I" ? "Identity" : o.g} on q${o.q}`;

  return { title: nm, what: f(t.what), how: f(t.how), why: f(t.why), terms: t.terms };
}

function renderCard(el, i) {
  if (!el) return;
  el.innerHTML = `<div class="lc">
    <h4>${i.title}</h4>
    <div class="sec"><b>What it is</b>${i.what}</div>
    <div class="sec"><b>How it works</b>${i.how}</div>
    <div class="sec"><b>Why we use it</b>${i.why}</div>
    <div class="sec"><b>Key terms used</b>${i.terms
      .map((t) => `<button class="pill" data-act="term" data-t="${t}">${t}</button>`)
      .join("")}</div>
    <div class="tbx" hidden></div>
  </div>`;
}

/* ==========================================================================
   LAB MODEL
   ========================================================================== */
const AX = {
  H: () => [[S2, 0, S2], Math.PI],
  X: () => [[1, 0, 0], Math.PI],
  Y: () => [[0, 1, 0], Math.PI],
  Z: () => [[0, 0, 1], Math.PI],
  S: () => [[0, 0, 1], Math.PI / 2],
  T: () => [[0, 0, 1], Math.PI / 4],
  RX: (o) => [[1, 0, 0], o.th],
  RY: (o) => [[0, 1, 0], o.th],
  RZ: (o) => [[0, 0, 1], o.th],
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (v) => Math.hypot(...v);

function rot(v, a, t) {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const k = dot(a, v);
  const x = [a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]];
  return v.map((e, i) => e * c + x[i] * s + a[i] * k * (1 - c));
}

const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

class Lab {
  constructor() {
    this.ops = [];
    this.cur = 0;
    this.disp = [[0, 0, 1], [0, 0, 1], [0, 0, 1]];
    this.an = [null, null, null];
    this.tgt = [[0, 0, 1], [0, 0, 1], [0, 0, 1]];
    this.sv = initState();
    this.ghost = null;
    this.counts = null;
    this.on = () => {};
    this.timer = 0;
  }

  add(o) {
    this.stop();
    this.ops.length = this.cur;
    this.ops.push(o);
    this.cur++;
    this.sync(o);
  }

  goto(n, o) {
    this.cur = n;
    this.sync(o);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = 0;
  }

  sync(o) {
    this.counts = null;
    const s = (this.sv = stateAt(this.ops, this.cur));
    const now = performance.now();
    for (let k = 0; k < 3; k++) {
      const to = bloch(s, k);
      const from = this.disp[k].slice();
      let ax = null;
      if (o && o.q === k && AX[o.g]) {
        const [a, t] = AX[o.g](o);
        if (len(rot(from, a, t).map((v, i) => v - to[i])) < 2e-3) ax = [a, t];
      }
      this.an[k] = { from, to, ax, t0: now, dur: ax ? 950 : 650 };
      this.tgt[k] = to;
    }
    this.on(o);
  }

  tick(now) {
    for (let k = 0; k < 3; k++) {
      const a = this.an[k];
      if (!a) continue;
      const p = Math.min(1, (now - a.t0) / a.dur);
      const e = ease(p);
      this.disp[k] =
        p >= 1
          ? a.to.slice()
          : a.ax
          ? rot(a.from, a.ax[0], a.ax[1] * e)
          : a.from.map((v, i) => v + (a.to[i] - v) * e);
      if (p >= 1) this.an[k] = null;
    }
  }

  play(from = 0, gap = 1150) {
    this.stop();
    this.goto(from);
    let i = from;
    this.timer = setInterval(() => {
      if (i >= this.ops.length) {
        this.stop();
        return;
      }
      this.goto(i + 1, this.ops[i]);
      i++;
    }, gap);
  }
}

const labs = { w: new Lab(), lab: new Lab(), m: new Lab() };
const ROUTE_LAB = { welcome: "w", story: "lab", lab: "lab", missions: "m", atlas: "w" };
let route = "welcome";
let mode = "one";
let sel = 0;
let tq = 0;
let cq = 1;
let story = false;

/* ==========================================================================
   FULL-SCREEN 3D SCENE (THREE.JS)
   ========================================================================== */
let R, scene, cam, ctl, stars;
let goal = null;
let G = [];
let arcs = [];
let has3D = typeof THREE !== "undefined";

/* Animation 04 · Bloch visual feedback */
const BFX_RIM = 0.5;
const BFX_GLOW = 0.55;
const BFX_DECAY = 3.4;
const BFX_MOVE = 0.12;
const BFX_PULSE = 0.55;
let bfx = null;
let bfxLast = 0;
let bfxT = 0;
let bfxTex = null;
let bfxV = null;
const bfxMQ = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;

/* Animation 03 · Ambient cosmic particles */
const AMB_N = 220;
const AMB_R_MIN = 1.9;
const AMB_R_MAX = 5.4;
const AMB_SIZE = 0.075;
const AMB_OPACITY = 0.65;
let amb = null;
let ambLast = 0;
let ambT = 0;
let ambA, ambR, ambW, ambY, ambP;
const ambMQ = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;

const cvw = $("#cv");
const cv = $("#gl");
const RAD = 1.5;
const toV = (v) => new THREE.Vector3(v[0] * RAD, v[2] * RAD, -v[1] * RAD);

function sprite(txt, col, sz) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 96;
  const x = c.getContext("2d");
  x.font = '600 44px "JetBrains Mono",monospace';
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = col;
  x.shadowColor = col;
  x.shadowBlur = 14;
  x.fillText(txt, 128, 48);

  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
  );
  s.scale.set(sz * 2.67, sz, 1);
  s.renderOrder = 5;
  return s;
}

function glow(col, sz) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, col);
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);

  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  s.scale.set(sz, sz, 1);
  return s;
}

function mkBloch(k) {
  const g = new THREE.Group();
  const B = (o) => new THREE.MeshBasicMaterial(o);

  g.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(RAD, 48, 32),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader:
          "varying vec3 n;varying vec3 v;void main(){vec4 m=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}",
        fragmentShader:
          "varying vec3 n;varying vec3 v;void main(){float f=pow(1.-abs(dot(n,v)),2.4);gl_FragColor=vec4(mix(vec3(.22,.74,.97),vec3(.66,.33,.97),f),f*.6+.05);}",
      })
    )
  );

  g.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(RAD * 0.66, 32, 20),
      B({ color: 0x38bdf8, transparent: true, opacity: 0.04, depthWrite: false })
    )
  );
  g.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(RAD * 0.98, 32, 20),
      B({ color: 0x0b1730, transparent: true, opacity: 0.35, side: THREE.BackSide, depthWrite: false })
    )
  );

  const P = [];
  const ring = (r, y, n = 64) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const b = ((i + 1) / n) * TAU;
      P.push(r * Math.cos(a), y, r * Math.sin(a), r * Math.cos(b), y, r * Math.sin(b));
    }
  };
  [-60, -30, 30, 60].forEach((d) => ring(RAD * Math.cos(d * D2R), RAD * Math.sin(d * D2R)));

  for (let m = 0; m < 6; m++) {
    const a = (m * Math.PI) / 6;
    for (let i = 0; i < 64; i++) {
      const t = (i / 64) * TAU;
      const u = ((i + 1) / 64) * TAU;
      P.push(
        RAD * Math.cos(t) * Math.cos(a),
        RAD * Math.sin(t),
        RAD * Math.cos(t) * Math.sin(a),
        RAD * Math.cos(u) * Math.cos(a),
        RAD * Math.sin(u),
        RAD * Math.cos(u) * Math.sin(a)
      );
    }
  }

  const wg = new THREE.BufferGeometry();
  wg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.add(
    new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x7d92c4, transparent: true, opacity: 0.22 }))
  );

  const eq = new THREE.Mesh(new THREE.TorusGeometry(RAD, 0.014, 8, 128), B({ color: 0x10b981 }));
  eq.rotation.x = Math.PI / 2;
  g.add(eq);

  const ax = [];
  [[1.3, 0, 0], [0, 1.3, 0], [0, 0, 1.3]].forEach((a) =>
    ax.push(
      0, 0, 0,
      a[0] * RAD * -1, a[1] * RAD * -1, a[2] * RAD * -1,
      0, 0, 0,
      a[0] * RAD, a[1] * RAD, a[2] * RAD
    )
  );
  const ag = new THREE.BufferGeometry();
  ag.setAttribute("position", new THREE.Float32BufferAttribute(ax, 3));
  g.add(
    new THREE.LineSegments(ag, new THREE.LineBasicMaterial({ color: 0x7d92c4, transparent: true, opacity: 0.35 }))
  );

  [
    [0, 1, 0, "|0⟩", "#38BDF8", 0x38bdf8],
    [0, -1, 0, "|1⟩", "#A855F7", 0xa855f7],
  ].forEach(([x, y, z, t, c, h]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), B({ color: h }));
    m.position.set(x * RAD, y * RAD, z * RAD);
    g.add(m);
    const gl = glow(c, 1.1);
    gl.position.copy(m.position);
    g.add(gl);
    const l = sprite(t, c, 0.42);
    l.position.set(0, y * RAD * 1.3, 0);
    g.add(l);
  });

  [
    ["|+⟩", 1, 0, 0],
    ["|−⟩", -1, 0, 0],
    ["|+i⟩", 0, 0, -1],
    ["|−i⟩", 0, 0, 1],
  ].forEach(([t, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), B({ color: 0x10b981 }));
    m.position.set(x * RAD, y * RAD, z * RAD);
    g.add(m);
    const l = sprite(t, "#6ee7b7", 0.3);
    l.position.set(x * RAD * 1.3, 0, z * RAD * 1.3);
    g.add(l);
  });

  const nm = sprite("q" + k, "#EEF0FF", 0.45);
  nm.position.set(0, -RAD * 1.75, 0);
  g.add(nm);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 12), B({ color: 0xffffff }));
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 16), B({ color: 0xffffff }));
  const tip = glow("rgba(255,255,255,.9)", 0.9);
  const core = glow("rgba(245,158,11,.9)", 1.2);
  g.add(shaft, cone, tip, core);

  const ghost = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]),
    new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.08, gapSize: 0.06, transparent: true, opacity: 0.9 })
  );
  ghost.visible = false;
  g.add(ghost);

  const gt = glow("rgba(255,255,255,.7)", 0.5);
  gt.visible = false;
  g.add(gt);

  const tr = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })
  );
  g.add(tr);

  return { g, shaft, cone, tip, core, ghost, gt, tr, pts: [] };
}

function init3D() {
  if (!has3D || !cv || !cvw) return;
  try {
    R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    scene = new THREE.Scene();
    cam = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);
    cam.position.set(4, 2.6, 5.2);

    if (THREE.OrbitControls) {
      ctl = new THREE.OrbitControls(cam, cv);
      ctl.enableDamping = true;
      ctl.dampingFactor = 0.08;
      ctl.minDistance = 3;
      ctl.maxDistance = 24;
      ctl.addEventListener("start", () => (goal = null));
    }

    const sp = [];
    for (let i = 0; i < 1400; i++) {
      const r = 18 + Math.random() * 45;
      const a = Math.random() * TAU;
      const b = Math.acos(2 * Math.random() - 1);
      sp.push(r * Math.sin(b) * Math.cos(a), r * Math.cos(b), r * Math.sin(b) * Math.sin(a));
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0x9ec5ff, size: 0.14, transparent: true, opacity: 0.72 })
    );
    scene.add(stars);

    for (let k = 0; k < 3; k++) {
      const b = mkBloch(k);
      G.push(b);
      scene.add(b.g);
    }

    for (let i = 0; i < 3; i++) {
      const l = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(new Array(41).fill(0).map(() => new THREE.Vector3())),
        new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, blending: THREE.AdditiveBlending })
      );
      const pulse = glow("rgba(253,224,71,1)", 0.8);
      scene.add(l, pulse);
      arcs.push({ l, pulse, pair: [[0, 1], [1, 2], [0, 2]][i] });
    }

    window.addEventListener("resize", resize);
    resize();
    requestAnimationFrame(frame);
    initAmbient();
  } catch (e) {
    has3D = false;
    console.warn(e);
  }
}

function resize() {
  if (!R) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!w || !h) return;
  R.setSize(w, h, false);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
}

const eff = () =>
  route === "welcome" || route === "atlas" ? { all: false, q: 0 } : { all: mode === "all", q: sel };

const PRE = { Front: [0, 0.25, 1], Top: [0, 1, 0.001], Side: [1, 0.25, 0], Iso: [0.7, 0.55, 0.75] };

function camDist() {
  const e = eff();
  const a = cam.aspect || 1.6;
  return e.all ? 9.5 * Math.max(1, 1.9 / a) : 5.4 * Math.max(1, 0.95 / a);
}

function setCam(n) {
  if (has3D && PRE[n]) goal = new THREE.Vector3(...PRE[n]).normalize();
}

function keepDir() {
  if (cam) goal = cam.position.clone().sub(ctl ? ctl.target : new THREE.Vector3()).normalize();
}

let lastHud = 0;

function initAmbient() {
  if (amb || !scene) return;
  ambA = new Float32Array(AMB_N);
  ambR = new Float32Array(AMB_N);
  ambW = new Float32Array(AMB_N);
  ambY = new Float32Array(AMB_N);
  ambP = new Float32Array(AMB_N);

  const col = new Float32Array(AMB_N * 3);
  const cy = new THREE.Color(0x38bdf8);
  const vi = new THREE.Color(0xa855f7);
  const c = new THREE.Color();

  for (let i = 0; i < AMB_N; i++) {
    const k = Math.random();
    ambA[i] = Math.random() * Math.PI * 2;
    ambR[i] = AMB_R_MIN + Math.pow(k, 1.4) * (AMB_R_MAX - AMB_R_MIN);
    ambW[i] = (0.05 + 0.09 * (1 - k)) * (Math.random() < 0.5 ? 1 : -1) * 0.7;
    ambY[i] = (Math.random() - 0.5) * 3.8;
    ambP[i] = Math.random() * Math.PI * 2;
    c.copy(cy).lerp(vi, Math.random()).multiplyScalar(0.55 + Math.random() * 0.45);
    col.set([c.r, c.g, c.b], i * 3);
  }

  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const g = cv.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.35, "rgba(255,255,255,.45)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(AMB_N * 3), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));

  const mat = new THREE.PointsMaterial({
    size: AMB_SIZE,
    map: new THREE.CanvasTexture(cv),
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  amb = new THREE.Points(geo, mat);
  amb.frustumCulled = false;
  amb.visible = false;
  amb.rotation.x = 0.28;
  scene.add(amb);
  ambWrite(0);
}

function ambWrite(t) {
  const p = amb.geometry.attributes.position.array;
  for (let i = 0; i < AMB_N; i++) {
    const a = ambA[i] + ambW[i] * t;
    p[i * 3] = Math.cos(a) * ambR[i];
    p[i * 3 + 1] = ambY[i] + Math.sin(t * 0.35 + ambP[i]) * 0.18;
    p[i * 3 + 2] = Math.sin(a) * ambR[i];
  }
  amb.geometry.attributes.position.needsUpdate = true;
}

function tickAmbient(now) {
  if (!amb) return;
  const dt = Math.min(0.05, ambLast ? (now - ambLast) / 1000 : 0.016);
  ambLast = now;
  const reduce = ambMQ && ambMQ.matches;
  const targetOpacity = route === "welcome" ? AMB_OPACITY : AMB_OPACITY * 0.45;
  const want = !document.hidden ? (reduce ? targetOpacity * 0.6 : targetOpacity) : 0;
  const m = amb.material;
  m.opacity += (want - m.opacity) * Math.min(1, dt * 4);
  if (want === 0 && m.opacity < 0.01) {
    m.opacity = 0;
    amb.visible = false;
    return;
  }
  amb.visible = true;
  if (reduce) return;
  ambT += dt;
  ambWrite(ambT);
  amb.rotation.y += dt * 0.02;
}

function bfxLocate(k) {
  const e = G[k];
  if (!e) return null;
  let grp = e.isObject3D ? e : e.g || e.group || e.grp || e.root || null;
  if (!grp) {
    for (const key in e) {
      const v = e[key];
      if (v && v.isObject3D && v.isGroup) {
        grp = v;
        break;
      }
    }
  }
  if (!grp || !grp.isObject3D) return null;

  const isSph = (o) => o.isMesh && o.geometry && o.geometry.type === "SphereGeometry";
  let sphereR = 0;
  grp.traverse((o) => {
    if (isSph(o) && o.geometry.parameters.radius > sphereR) sphereR = o.geometry.parameters.radius;
  });
  if (!sphereR) sphereR = 1;

  let tip = (e.tip && e.tip.isObject3D && e.tip) || grp.getObjectByName("tip") || null;
  if (!tip) {
    let bd = -1;
    grp.traverse((o) => {
      if (isSph(o) && o.geometry.parameters.radius < sphereR * 0.3) {
        const d = o.position.length();
        if (d > bd) {
          bd = d;
          tip = o;
        }
      }
    });
  }
  if (!tip) return null;
  return { grp, tip, sphereR };
}

function initBlochFx() {
  if (bfx || !window.THREE || !G || G.length < 3) return;
  bfx = [];
  bfxV = new THREE.Vector3();

  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.3, "rgba(255,255,255,.4)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  bfxTex = new THREE.CanvasTexture(c);

  const vs =
    "varying vec3 vN;varying vec3 vV;void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}";
  const fs =
    "uniform vec3 uC;uniform float uI;varying vec3 vN;varying vec3 vV;void main(){float f=pow(1.0-abs(dot(normalize(vN),normalize(vV))),2.6);gl_FragColor=vec4(uC,f*uI);}";

  for (let k = 0; k < G.length; k++) {
    const f = bfxLocate(k);
    if (!f) continue;
    const { grp, tip, sphereR } = f;

    const rim = new THREE.Mesh(
      new THREE.SphereGeometry(sphereR * 1.025, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: { uC: { value: new THREE.Color(0x38bdf8) }, uI: { value: 0 } },
        vertexShader: vs,
        fragmentShader: fs,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    rim.raycast = () => {};
    rim.renderOrder = 2;
    grp.add(rim);

    const tc = tip.material && tip.material.color ? tip.material.color.clone() : new THREE.Color(0x38bdf8);
    const glowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: bfxTex,
        color: tc,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const tr = (tip.geometry && tip.geometry.parameters && tip.geometry.parameters.radius) || 0.06;
    glowSprite.raycast = () => {};
    glowSprite.renderOrder = 3;
    glowSprite.scale.setScalar(tr * 7);
    tip.add(glowSprite);

    bfx.push({
      k,
      grp,
      tip,
      rim,
      glow: glowSprite,
      base: tr * 7,
      sphereR,
      prev: new THREE.Vector3(),
      ready: false,
      still: 0,
      pulse: 0,
    });
  }
}

function tickBlochFx(now) {
  if (!bfx) {
    initBlochFx();
    if (!bfx) return;
  }
  if (!bfx.length) return;

  const dt = Math.min(0.05, bfxLast ? (now - bfxLast) / 1000 : 0.016);
  bfxLast = now;
  const reduce = bfxMQ && bfxMQ.matches;
  if (!reduce) bfxT += dt;
  const decay = Math.exp(-dt * BFX_DECAY);

  for (let i = 0; i < bfx.length; i++) {
    const it = bfx[i];
    if (!it.grp.visible || !it.tip.visible) {
      it.ready = false;
      continue;
    }
    it.tip.getWorldPosition(bfxV);
    it.grp.worldToLocal(bfxV);
    const l = Math.min(1, bfxV.length() / it.sphereR);
    if (!it.ready) {
      it.prev.copy(bfxV);
      it.ready = true;
    }
    const speed = bfxV.distanceTo(it.prev) / dt;
    it.prev.copy(bfxV);

    if (!reduce) {
      if (speed > BFX_MOVE) {
        if (it.still > 0.12) it.pulse = 1;
        it.still = 0;
      } else {
        it.still += dt;
      }
      it.pulse *= decay;
      if (it.pulse < 0.005) it.pulse = 0;
    } else {
      it.pulse = 0;
    }

    const p = it.pulse;
    const breath = reduce ? 0 : Math.sin(bfxT * 1.3 + it.k * 1.1);
    it.rim.material.uniforms.uI.value = BFX_RIM * (reduce ? 0.8 : 1 + 0.14 * breath) * (1 + 0.9 * p);
    const vis = Math.min(1, Math.max(0, (l - 0.12) / 0.4));
    it.glow.material.opacity = Math.min(
      1,
      BFX_GLOW * (reduce ? 0.85 : 0.88 + 0.12 * Math.sin(bfxT * 2 + it.k)) * (1 + BFX_PULSE * p) * vis
    );
    it.glow.scale.setScalar(it.base * (1 + BFX_PULSE * 0.8 * p));
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const lk = ROUTE_LAB[route];
  if (!lk || !R || !cvw || cvw.style.display === "none") return;

  const L = labs[lk];
  const e = eff();
  L.tick(now);
  tickAmbient(now);

  if (stars) {
    stars.rotation.y = now * 0.000035;
    stars.rotation.x = Math.sin(now * 0.00002) * 0.08;
  }

  const isHero = route === "welcome" && window.innerWidth > 1100;
  const heroX = isHero ? -1.45 : 0;
  const heroY = isHero ? -0.75 : 0;

  if (goal && cam) {
    const p = goal.clone().multiplyScalar(camDist());
    p.x += heroX;
    p.y += heroY;
    cam.position.lerp(p, 0.08);
    if (ctl) ctl.target.lerp(new THREE.Vector3(heroX, heroY, 0), 0.1);
    if (cam.position.distanceTo(p) < 0.03) goal = null;
  }

  if (ctl) {
    ctl.target.x += (heroX - ctl.target.x) * 0.1;
    ctl.target.y += (heroY - ctl.target.y) * 0.1;
    ctl.autoRotate = route === "welcome" || route === "atlas";
    ctl.autoRotateSpeed = 0.7;
    ctl.update();
  }

  const mixed = [];
  G.forEach((b, k) => {
    const sc = e.all ? 1 : e.q === k ? 1.25 : 0;
    const tx = e.all ? (k - 1) * 4.4 : 0;
    b.g.position.x += (tx - b.g.position.x) * 0.12;
    const s = b.g.scale.x + (sc - b.g.scale.x) * 0.12;
    b.g.scale.setScalar(Math.max(s, 0.001));
    b.g.visible = s > 0.03;

    const v = L.disp[k];
    const l = len(v);
    const z = v[2];
    const col = new THREE.Color(0x10b981).lerp(
      new THREE.Color(z > 0 ? 0x38bdf8 : 0xa855f7),
      Math.min(1, Math.abs(z))
    );

    mixed[k] = l < 0.96;
    const Lg = Math.max(l * RAD, 0.001);
    const d = l > 1e-4 ? toV(v).normalize() : new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    const body = Math.max(Lg - 0.26, 0.001);

    b.shaft.scale.y = body;
    b.shaft.position.copy(d).multiplyScalar(body / 2);
    b.shaft.quaternion.copy(q);

    b.cone.position.copy(d).multiplyScalar(Lg - 0.13);
    b.cone.quaternion.copy(q);

    b.shaft.visible = b.cone.visible = l > 0.06;
    b.shaft.material.color.copy(col);
    b.cone.material.color.copy(col);

    b.tip.position.copy(d).multiplyScalar(Lg);
    b.tip.material.color.copy(col);
    b.tip.visible = l > 0.06;

    b.core.material.opacity = Math.max(0, 1 - l * 1.1);
    b.core.visible = l < 0.9;

    const gh = L.ghost && k === (L.gq == null ? 2 : L.gq);
    b.ghost.visible = b.gt.visible = !!gh;
    if (gh) {
      const gp = toV(L.ghost);
      b.ghost.geometry.setFromPoints([new THREE.Vector3(), gp]);
      b.ghost.computeLineDistances();
      b.gt.position.copy(gp);
    }

    const anim = !!L.an[k];
    if (anim) b.pts.push(toV(v).clone());
    else if (b.pts.length) b.pts.shift();
    if (b.pts.length > 70) b.pts.shift();
    b.tr.geometry.setFromPoints(b.pts.length > 1 ? b.pts : [new THREE.Vector3(), new THREE.Vector3()]);
  });

  arcs.forEach((a) => {
    const [i, j] = a.pair;
    const on = e.all && mixed[i] && mixed[j] && G[i].g.visible && G[j].g.visible;
    a.l.visible = a.pulse.visible = on;
    if (!on) return;

    const p = G[i].g.position;
    const r = G[j].g.position;
    const m = p.clone().add(r).multiplyScalar(0.5);
    m.y += 1.5 + Math.abs(i - j) * 0.9;
    const c = new THREE.QuadraticBezierCurve3(p.clone(), m, r.clone());
    a.l.geometry.setFromPoints(c.getPoints(40));
    a.l.material.opacity = 0.55 + 0.4 * Math.sin(now / 220);
    a.pulse.position.copy(c.getPoint((now / 1400 + i * 0.3) % 1));
  });

  if (now - lastHud > 200) {
    lastHud = now;
    hud(L, e);
  }
  tickBlochFx(now);
  R.render(scene, cam);
}

function hud(L, e) {
  const hudEl = $("#hud");
  if (!hudEl) return;
  const ks = e.all ? [0, 1, 2] : [e.q];
  let s = ks
    .map((k) => {
      const v = L.tgt[k];
      return `<b>q${k}</b> x ${v[0].toFixed(2)} y ${v[1].toFixed(2)} z ${v[2].toFixed(2)} · length ${len(v).toFixed(2)}`;
    })
    .join("<br>");

  if (ks.some((k) => len(L.tgt[k]) < 0.96)) {
    s += '<br><span style="color:#F59E0B">Arrow shorter than the sphere = entangled: this qubit alone is a mix.</span>';
  }
  hudEl.innerHTML = s;
}

/* ==========================================================================
   SHARED UI & ROUTING
   ========================================================================== */
const visited = new Set();
let first = 1;

function keepDirOnce() {
  if (first && cam && has3D) {
    first = 0;
    goal = new THREE.Vector3(...PRE.Iso).normalize();
  }
}

function syncBar() {
  $$("#modeSeg button").forEach((b) => b.classList.toggle("on", b.dataset.m === mode));
  $$("#qSeg button").forEach((b) => b.classList.toggle("on", +b.dataset.q === sel));
  const qSeg = $("#qSeg");
  if (qSeg) qSeg.style.display = mode === "all" ? "none" : "flex";
  $$("#tqs button").forEach((b) => b.classList.toggle("on", +b.dataset.q === tq));
  $$("#cqs button").forEach((b) => b.classList.toggle("on", +b.dataset.q === cq));
}

function go(v) {
  if (!["welcome", "story", "lab", "missions", "atlas"].includes(v)) v = "welcome";
  route = v;
  story = v === "story";
  document.body.classList.toggle("story", story);
  if (!story) labs.lab.ghost = null;

  window.scrollTo({ top: 0, behavior: "instant" });

  $$(".view").forEach((e) => e.classList.toggle("on", e.id === "v-" + (v === "story" ? "lab" : v)));
  $$("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.v === v));

  const st = { welcome: "#stage-hero", story: "#stage-lab", lab: "#stage-lab", missions: "#stage-m" }[v];
  const stageEl = st ? $(st) : null;

  if (cvw) {
    if (cvw.parentElement !== document.body) document.body.appendChild(cvw);

    const tbar = $(".tbar");
    const hudEl = $("#hud");
    const hideControls = v === "welcome" || v === "atlas";

    cvw.style.display = "block";
    cvw.classList.toggle("herom", hideControls);

    if (stageEl) {
      if (tbar) {
        stageEl.appendChild(tbar);
        tbar.classList.toggle("hidden", hideControls);
      }
      if (hudEl) {
        stageEl.appendChild(hudEl);
        hudEl.classList.toggle("hidden", hideControls);
      }
    } else {
      if (tbar) tbar.classList.add("hidden");
      if (hudEl) hudEl.classList.add("hidden");
    }

    syncBar();
    resize();
    keepDirOnce();
  }

  if (v !== "welcome") visited.add(v);
  $$("[data-d]").forEach((e) => (e.textContent = visited.has(e.dataset.d) ? "✓ visited" : ""));
  if (v === "missions" && !mi0) {
    mi0 = 1;
    resetMission();
  }
  if (v === "lab" && !labs.lab.ops.length) renderCard($("#card-lab"), BLANK);
  applyLocks();
  if (story) storyEnter();
}

function chart(el, L) {
  if (!el) return;
  if (cmode === "amp") return ampChart(el, L);
  const s = L.sv;
  const c = L.counts;
  let h = '<div class="chart">';

  for (let i = 0; i < 8; i++) {
    const p = s.r[i] ** 2 + s.i[i] ** 2;
    const ph = Math.atan2(s.i[i], s.r[i]);
    const hue = ((ph / TAU) * 360 + 360) % 360;
    const on = p > 5e-4;
    const lab = [i & 1, (i >> 1) & 1, (i >> 2) & 1].join("");

    h += `<div class="col">
      <span class="mono">${on ? Math.round(p * 100) + "%" : ""}</span>
      <div class="bw">
        <div class="bar" style="height:${p * 100}%;background:hsl(${hue} 80% 60%)"></div>
        ${c ? `<div class="ghost" style="height:${c[i] / 10}%"></div>` : ""}
      </div>
      <svg width="22" height="22" viewBox="0 0 22 22">
        <circle cx="11" cy="11" r="9" fill="none" stroke="#3F465C"/>
        ${
          on
            ? `<line x1="11" y1="11" x2="${11 + 8 * Math.cos(ph)}" y2="${11 - 8 * Math.sin(ph)}" stroke="hsl(${hue} 80% 60%)" stroke-width="2"/>`
            : ""
        }
      </svg>
      <span class="k">${lab}</span>
    </div>`;
  }
  h += "</div>";
  if (c) {
    h += `<div class="sub mono">1000 shots: ${c
      .map((n, i) => (n ? `${[i & 1, (i >> 1) & 1, (i >> 2) & 1].join("")}×${n}` : ""))
      .filter(Boolean)
      .join(" · ")}</div>`;
  }
  el.innerHTML = h;
}

function drawCirc() {
  const circEl = $("#circ");
  if (!circEl) return;
  const L = labs.lab;

  circEl.innerHTML = L.ops.length
    ? L.ops
        .map((o, i) => {
          const hasC = o.c != null;
          const lo = Math.min(o.q, hasC ? o.c : o.q);
          const hi = Math.max(o.q, hasC ? o.c : o.q);
          const cell = (r) =>
            r === o.q
              ? o.g === "CNOT"
                ? '<b class="gt tg">⊕</b>'
                : o.g === "CZ"
                ? '<b class="ctl"></b>'
                : `<b class="gt ${o.g === "H" ? "h" : ""}">${
                    o.g[0] === "R" && o.g.length === 2 ? "R" + o.g[1].toLowerCase() + deg(o.th) : o.g
                  }</b>`
              : r === o.c
              ? '<b class="ctl"></b>'
              : "";

          return `<div class="cc ${i < L.cur ? "" : "fut"} ${i === L.cur - 1 ? "now" : ""}" data-act="step" data-i="${i}">
            ${hasC ? `<i class="lk" style="top:${lo * 44 + 22}px;height:${(hi - lo) * 44}px"></i>` : ""}
            ${[0, 1, 2].map((r) => `<div class="cell">${cell(r)}</div>`).join("")}
          </div>`;
        })
        .join("")
    : '<div class="muted" style="padding:50px 12px">Click a gate to add your first step.</div>';
}

labs.lab.on = (o) => {
  drawCirc();
  chart($("#chart-lab"), labs.lab);
  linAlg();
  storyCheck();
  if (o) {
    renderCard($("#card-lab"), infoFor(o));
    if (o.c != null && mode === "one") {
      mode = "all";
      syncBar();
      keepDir();
    }
  } else if (!labs.lab.cur && !labs.lab.ops.length) {
    renderCard($("#card-lab"), BLANK);
  }
};

labs.w.on = () => {
  const hr = $("#heroRead");
  if (!hr) return;
  const v = labs.w.tgt[0];
  const p1 = (1 - v[2]) / 2;
  hr.innerHTML = `If measured now: |0⟩ ${Math.round((1 - p1) * 100)}% · |1⟩ ${Math.round(p1 * 100)}%`;
};

const ggrid = $("#ggrid");
if (ggrid) {
  ggrid.innerHTML = ["H", "X", "Y", "Z", "S", "T", "RX", "RY", "RZ", "CNOT", "CZ"]
    .map(
      (g) =>
        `<button draggable="true" data-act="gate" data-g="${g}" class="${
          g === "H" ? "hh" : g[0] === "C" ? "two" : ""
        }">${g === "RX" ? "Rx" : g === "RY" ? "Ry" : g === "RZ" ? "Rz" : g}</button>`
    )
    .join("");
}
labs.w.sync(null);

/* ==========================================================================
   MISSIONS (TELEPORTATION & DEUTSCH-JOZSA)
   ========================================================================== */
let mk = "tele";
let mi = 0;
let mi0 = 0;
let busy = 0;
let sec = { th: 1.15, ph: 0.9 };
let dj = { f: 0, cq: 0, seen: [null, null], verdict: null, ms: 0 };
const M = labs.m;

const teleSteps = () => [
  {
    n: "Alice prepares a secret on q0",
    ops: [{ g: "RY", q: 0, th: sec.th }, { g: "RZ", q: 0, th: sec.ph }],
    i: {
      title: "Step 1 · Alice’s secret",
      what: "Alice dials an arbitrary state onto q0. Think of it as a message nobody has measured.",
      how: "Ry tilts the arrow, Rz twists it. A dashed white arrow appears on Bob’s sphere (q2) as the target he must end up with.",
      why: "The protocol must work for any state, not only 0 or 1, so we test it on a random one.",
      terms: T("Superposition", "Relative Phase"),
    },
  },
  {
    n: "Put helper q1 in a coin-flip",
    ops: [{ g: "H", q: 1 }],
    i: {
      title: "Step 2 · Start a shared pair",
      what: "Alice and Bob need a shared resource first. It starts with a blended qubit.",
      how: "H swings q1 from North to the equator.",
      why: "Superposition is the raw material for entanglement.",
      terms: T("Superposition", "Unitary"),
    },
  },
  {
    n: "Entangle q1 with Bob’s q2",
    ops: [{ g: "CNOT", q: 2, c: 1 }],
    i: {
      title: "Step 3 · Share a Bell pair",
      what: "q1 stays with Alice, q2 goes to Bob. They now share one joint state.",
      how: "Both arrows shrink and an amber arc joins them: neither has a state of its own.",
      why: "This link is the quantum channel that will carry the secret. No information travels yet.",
      terms: T("Entanglement", "Partial Trace"),
    },
  },
  {
    n: "Alice links secret and her half",
    ops: [{ g: "CNOT", q: 1, c: 0 }],
    i: {
      title: "Step 4 · Bell-measurement, part 1",
      what: "Alice ties her secret to her half of the pair.",
      how: "CNOT from q0 to q1 smears the secret’s information across all three qubits. Now all three arrows are short.",
      why: "The secret’s details are now hidden in the three-qubit correlations, which is why nobody can copy them.",
      terms: T("Entanglement", "Unitary"),
    },
  },
  {
    n: "Alice rotates q0 to measure",
    ops: [{ g: "H", q: 0 }],
    i: {
      title: "Step 5 · Bell-measurement, part 2",
      what: "One more turn prepares Alice’s qubits to be read out.",
      how: "H on q0 changes which direction the measurement is aligned with.",
      why: "Measuring q0 and q1 now would give two plain bits that tell Bob which fix-up to apply.",
      terms: T("Superposition", "Measurement Collapse"),
    },
  },
  {
    n: "Bob’s fix-up (CNOT q1→q2, CZ q0→q2)",
    ops: [{ g: "CNOT", q: 2, c: 1 }, { g: "CZ", q: 2, c: 0 }],
    i: {
      title: "Step 6 · Bob corrects",
      what: "Bob applies a bit-flip and a phase-flip depending on Alice’s results.",
      how: "We use deferred measurement: controlled gates stand in for “send two bits, then fix”. Watch q2 swing onto the dashed white arrow while q0 and q1 forget the secret and land on |+⟩.",
      why: "In real life Alice sends two classical bits, so teleportation can’t beat the speed of light. The original was destroyed, so nothing was cloned.",
      terms: T("Measurement Collapse", "Entanglement", "No-Cloning Theorem"),
    },
  },
];

const djSteps = () => [
  {
    n: "Prepare the helper qubit",
    ops: [{ g: "X", q: 1 }],
    i: {
      title: "Step 1 · Helper to |1⟩",
      what: "q1 is our answer-register. We set it to 1.",
      how: "X flips q1 from North to South.",
      why: "With H next, it becomes |−⟩, the ingredient that turns the oracle into a phase flip.",
      terms: T("Unitary", "Qubit"),
    },
  },
  {
    n: "Ask every question at once",
    ops: [{ g: "H", q: 0 }, { g: "H", q: 1 }],
    i: {
      title: "Step 2 · Superposition of inputs",
      what: "q0 now holds input 0 and input 1 at the same time.",
      how: "Both arrows move to the equator: q0 at |+⟩, q1 at |−⟩.",
      why: "One quantum query can feel every input together.",
      terms: T("Superposition", "Relative Phase"),
    },
  },
  {
    n: "Query the oracle (just once)",
    ops: null,
    i: {
      title: "Step 3 · The single query",
      what: "The black box runs once on both inputs together.",
      how: "A balanced function kicks a minus sign onto q0, so its arrow swings from |+⟩ to |−⟩ across the equator. A constant function leaves it alone.",
      why: "This is phase kickback. The function’s secret is now written into a phase, not an outcome.",
      terms: T("Oracle", "Relative Phase", "Interference"),
    },
  },
  {
    n: "Interfere with H on q0",
    ops: [{ g: "H", q: 0 }],
    i: {
      title: "Step 4 · Turn phase into an answer",
      what: "A final H converts the phase difference into a 0 or 1.",
      how: "|+⟩ rotates back to North (0) and |−⟩ rotates to South (1).",
      why: "Interference makes the right answer certain rather than merely likely.",
      terms: T("Interference", "Superposition"),
    },
  },
];

const oracleOps = () =>
  [[{ g: "I", q: 1 }], [{ g: "X", q: 1 }], [{ g: "CNOT", q: 1, c: 0 }], [{ g: "CNOT", q: 1, c: 0 }, { g: "X", q: 1 }]][
    dj.f
  ];
const oracleName = () => ["constant 0", "constant 1", "balanced (f(x)=x)", "balanced (f(x)=NOT x)"][dj.f];
const fx = (x) => [0, 1, x, 1 - x][dj.f];

const steps = () => {
  const s = mk === "tele" ? teleSteps() : djSteps();
  if (mk === "dj") s[2].ops = oracleOps();
  return s;
};

function resetMission() {
  M.stop();
  busy = 0;
  M.ops = [];
  M.cur = 0;
  mi = 0;
  M.ghost = null;
  if (mk === "dj") {
    dj = { f: Math.floor(Math.random() * 4), cq: 0, seen: [null, null], verdict: null, ms: 0 };
  }
  M.sync(null);
  renderMission();
  renderCard(
    $("#card-m"),
    mk === "tele"
      ? {
          title: "Quantum Teleportation",
          what: "Moving an unknown quantum state from Alice (q0) to Bob (q2) without ever copying it.",
          how: "Alice and Bob share an entangled pair. Alice blends her secret into her half, and Bob’s fix-up turns his half into the secret.",
          why: "It is the building block of quantum networks and of moving data between quantum chips.",
          terms: T("Entanglement", "No-Cloning Theorem", "Measurement Collapse"),
        }
      : {
          title: "Deutsch-Jozsa challenge",
          what: "Decide whether a hidden function always gives the same answer (constant) or splits answers evenly (balanced).",
          how: "A classical computer must ask twice to be certain. A quantum circuit asks once and reads the result off q0.",
          why: "The first clean proof that a quantum computer can need fewer queries than any classical one.",
          terms: T("Oracle", "Interference", "Superposition"),
        }
  );
}

function runStep() {
  if (busy || mi >= steps().length) return;
  const s = steps()[mi];
  busy = 1;
  renderCard($("#card-m"), s.i);
  if (mk === "tele" && mi === 0) {
    M.ghost = [Math.sin(sec.th) * Math.cos(sec.ph), Math.sin(sec.th) * Math.sin(sec.ph), Math.cos(sec.th)];
  }
  s.ops.forEach((o, k) =>
    setTimeout(() => {
      M.add(o);
      if (k === s.ops.length - 1) {
        setTimeout(() => {
          mi++;
          busy = 0;
          renderMission();
        }, 950);
      }
    }, k * 1100)
  );
  renderMission();
}

function runAll() {
  if (busy || mi >= steps().length) return;
  const go1 = () => {
    if (mi >= steps().length) return;
    runStep();
    const w = setInterval(() => {
      if (!busy) {
        clearInterval(w);
        setTimeout(go1, 350);
      }
    }, 150);
  };
  go1();
}

function fid() {
  if (!M.ghost) return null;
  const b = M.tgt[2];
  return (1 + dot(b, M.ghost)) / 2;
}

M.on = () => {
  chart($("#chart-m"), M);
  renderStat();
};

function renderStat() {
  const el = $("#mstat");
  if (!el) return;

  if (mk === "tele") {
    const f = fid();
    el.innerHTML =
      f == null
        ? '<div class="muted">Fidelity appears once the secret exists.</div>'
        : `<div class="stat">
            <div class="muted">Bob’s qubit vs the secret (fidelity)</div>
            <div class="big ${f > 0.99 ? "good" : f > 0.8 ? "warn" : ""}">${(f * 100).toFixed(1)}%</div>
          </div>
          <div class="stat">
            <div class="muted">Alice’s q0 arrow length</div>
            <div class="big mono">${len(M.tgt[0]).toFixed(2)}</div>
          </div>
          ${
            mi >= 6
              ? `<p class="good" style="margin-top:8px"><b>Teleported.</b> Bob holds the secret at ${(f * 100).toFixed(
                  0
                )}% fidelity, while q0 and q1 are plain |+⟩ states that carry no trace of it. The original was consumed, so the No-Cloning Theorem is respected.</p>`
              : ""
          }
          ${
            M.cloneTry
              ? `<p class="warn" style="margin-top:8px">A CNOT “copy” gives Bob’s qubit only ${(f * 100).toFixed(
                  0
                )}% fidelity and tangles it with q0. Perfect copies only work for plain 0 and 1, never for an unknown state.</p>`
              : ""
          }`;
  } else {
    const q = M.counts ? [0, 1].map((b) => M.counts.reduce((a, n, i) => a + ((i & 1) === b ? n : 0), 0)) : null;
    el.innerHTML = `<div class="cnt">
        <div class="stat"><div class="muted">Classical queries</div><div class="big">${dj.cq} <span class="muted">/ 2 needed</span></div></div>
        <div class="stat"><div class="muted">Quantum queries</div><div class="big good">${mi >= 3 ? 1 : 0} <span class="muted">/ 1 needed</span></div></div>
      </div>
      ${
        q
          ? `<div class="stat">q0 read as 0: <b>${q[0]}</b> · as 1: <b>${q[1]}</b> → <b class="good">${
              q[0] === 1000 ? "always 0: constant" : q[1] === 1000 ? "always 1: balanced" : "?"
            }</b></div>`
          : ""
      }
      ${
        dj.verdict
          ? `<p class="${dj.verdict.ok ? "good" : "bad"}" style="margin-top:8px"><b>${
              dj.verdict.ok ? "Correct!" : "Not quite."
            }</b> The oracle was ${oracleName()}.</p>`
          : ""
      }`;
  }
}

function renderMission() {
  const b = $("#mbody");
  if (!b) return;
  const S = steps();
  const L = S.map(
    (s, i) =>
      `<li class="${i < mi ? "done" : i === mi ? "next" : ""}" data-act="mstep" data-i="${i}"><i>${
        i < mi ? "✓" : ""
      }</i><span>${s.n}</span></li>`
  ).join("");

  const btns = `<div class="tr">
    <button class="btn pr" data-act="mnext" ${busy || mi >= S.length ? "disabled" : ""}>Run next step</button>
    <button class="btn" data-act="mall" ${busy || mi >= S.length ? "disabled" : ""}>Run all</button>
    <button class="btn" data-act="mreset">Reset</button>
  </div>`;

  if (mk === "tele") {
    b.innerHTML = `<h3>Problem A · Teleport an unknown state</h3>
      <p class="muted">Alice (q0) must hand Bob (q2) a state she cannot copy. No quantum object can be cloned, so she must <i>move</i> it using entanglement.</p>
      <div class="lbl"><span>Secret tilt θ</span><span class="mono">${deg(sec.th)}°</span></div>
      <input type="range" id="sth" min="10" max="170" value="${deg(sec.th)}">
      <div class="lbl"><span>Secret twist φ</span><span class="mono">${deg(sec.ph)}°</span></div>
      <input type="range" id="sph" min="0" max="360" value="${deg(sec.ph)}">
      <ol class="steps">${L}</ol>${btns}
      <div class="tr"><button class="btn am" data-act="clone">Try to clone with CNOT instead</button></div>
      <div id="mstat"></div>`;
  } else {
    b.innerHTML = `<h3>Problem B · Constant or balanced?</h3>
      <p class="muted">A hidden function f takes one bit and returns one bit. It is either <b>constant</b> (same answer for both inputs) or <b>balanced</b> (different answers). Classically you must ask twice.</p>
      <ol class="steps">${L}</ol>${btns}
      <div class="tr"><button class="btn am" data-act="dmeas" ${mi >= 4 ? "" : "disabled"}>Measure q0 ×1000</button></div>
      <div class="stat">
        <b>Classical route</b>
        <div class="tr" style="margin:6px 0">
          <button class="btn" data-act="cl" data-x="0">Ask f(0)</button>
          <button class="btn" data-act="cl" data-x="1">Ask f(1)</button>
        </div>
        <div class="mono muted">f(0)=${dj.seen[0] ?? "?"} · f(1)=${dj.seen[1] ?? "?"} ${
      dj.seen[0] != null && dj.seen[1] != null
        ? dj.seen[0] === dj.seen[1]
          ? "→ constant"
          : "→ balanced"
        : dj.cq === 1
        ? "→ one answer can’t tell you yet"
        : ""
    }</div>
      </div>
      <div class="stat">
        <b>Your verdict</b>
        <div class="tr" style="margin:6px 0">
          <button class="btn" data-act="guess" data-v="c">Constant</button>
          <button class="btn" data-act="guess" data-v="b">Balanced</button>
          <button class="btn" data-act="mreset">New oracle</button>
        </div>
      </div>
      <div id="mstat"></div>`;
  }
  chart($("#chart-m"), M);
  renderStat();
}

$("#mbody")?.addEventListener("input", (e) => {
  if (e.target.id === "sth" || e.target.id === "sph") {
    sec.th = +$("#sth").value * D2R;
    sec.ph = +$("#sph").value * D2R;
    if (!busy) {
      M.cloneTry = 0;
      resetMission();
    }
  }
});

/* ==========================================================================
   ATLAS & NATIVE GATE DECOMPOSER
   ========================================================================== */
function glossary() {
  const gl2 = $("#gl2");
  if (!gl2) return;
  const q = ($("#q")?.value || "").toLowerCase();
  gl2.innerHTML =
    Object.entries(TERMS)
      .filter(([n, t]) => (n + t.d + t.a).toLowerCase().includes(q))
      .map(([n, t]) => `<article><h4>${n}</h4><p class="an">Think of it as: ${t.a}</p><p>${t.d}</p></article>`)
      .join("") || '<p class="muted">No match. Try “phase” or “copy”.</p>';
}

const fz = (z) => {
  const [a, b] = z.map((v) => (Math.abs(v) < 5e-4 ? 0 : v));
  return !b ? a.toFixed(3) : !a ? b.toFixed(3) + "i" : a.toFixed(3) + (b < 0 ? "−" : "+") + Math.abs(b).toFixed(3) + "i";
};

const mx = (M, l) =>
  `<div class="mx"><b>${l}</b><table><tr><td>${fz(M[0])}</td><td>${fz(M[1])}</td></tr><tr><td>${fz(M[2])}</td><td>${fz(
    M[3]
  )}</td></tr></table></div>`;

function decomp() {
  const dg = $("#dg");
  const dout = $("#dout");
  if (!dg || !dout) return;

  const g = dg.value;
  const th = +$("#dth").value * D2R;
  const ph = +$("#dph").value * D2R;
  const la = +$("#dla").value * D2R;

  $("#dth").disabled = !["RX", "RY", "U3"].includes(g);
  $("#dph").disabled = $("#dla").disabled = g !== "U3";
  $("#oth").textContent = deg(th) + "°";
  $("#oph").textContent = deg(ph) + "°";
  $("#ola").textContent = deg(la) + "°";

  const U = g === "U3" ? u3(th, ph, la) : mat(g, th);
  const d = decompose(U);
  const P = Math.PI;
  const a = (x) => ((((x % TAU) + TAU) % TAU) / D2R).toFixed(1) + "°";

  dout.innerHTML = `<p class="mono" style="margin:10px 0 2px">θ=${a(d.t)} φ=${a(d.p)} λ=${a(d.l)}</p>
    <div class="chain">
      <span class="ph">Rz(λ=${a(d.l)})</span>
      <span class="v">√X</span>
      <span class="ph">Rz(θ+π=${a(d.t + P)})</span>
      <span class="v">√X</span>
      <span class="ph">Rz(φ+π=${a(d.p + P)})</span>
    </div>
    <div class="sub">Read left to right in time. Violet = real microwave pulse (~35 ns each). Amber Rz = virtual frame change, 0 ns, no noise. Total: 2 pulses, ~70 ns.</div>
    ${mx(U, "Target U")}
    ${mx(d.f[0], "Rz(λ)")}
    ${mx(d.f[1], "√X")}
    ${mx(d.f[2], "Rz(θ+π)")}
    ${mx(d.f[3], "√X")}
    ${mx(d.f[4], "Rz(φ+π)")}
    ${mx(d.prod, "Product")}
    <p class="${d.err < 1e-9 ? "good" : "bad"}">Product equals U up to a global phase. Max error ${d.err.toExponential(1)}.</p>`;
}

/* ==========================================================================
   GUIDED TOUR
   ========================================================================== */
const TOUR = [
  { v: "welcome", s: "#tp-nav", t: "Four rooms, one journey", x: "These tabs move between Welcome, the 3D Sandbox, the Problem Solver and the Atlas. Each builds on the last." },
  { v: "welcome", s: "#tp-hero", t: "A live qubit", x: "The glowing arrow is a qubit. Try Flip, Coin-flip and Twist, then drag the sphere to look around." },
  { v: "lab", s: "#tp-gates", t: "Pick a gate", x: "Choose a target qubit, then click or drag a gate onto a wire. Hover any gate to read what it does first." },
  { v: "lab", s: "#stage-lab", t: "The 3D Bloch sphere", x: "North is |0⟩ (cyan), South is |1⟩ (violet). Switch to “All three” and entangle with CNOT to watch amber arcs light up." },
  { v: "lab", s: "#tp-circuit", t: "Your circuit", x: "Every gate becomes a step. Click a step to travel back to that moment, or press Play to watch it all run." },
  { v: "lab", s: "#tp-chart", t: "Probabilities and phase", x: "Bar height is the chance of each outcome. Color and the little dial show phase. Press Measure to run 1,000 shots." },
  { v: "lab", s: "#tp-inspect", t: "What, how, why", x: "Every gate and step explains itself here. Click a purple term to open its definition without leaving." },
  { v: "missions", s: "#tp-mission", t: "Real problems", x: "Solve Quantum Teleportation or the Deutsch-Jozsa challenge step by step, with a live classical-vs-quantum query counter." },
  { v: "atlas", s: "#tp-atlas", t: "Atlas and hardware", x: "Search plain-English terms, then see how any gate becomes the √X and Rz pulses a real chip runs." },
];
let ti = -1;

function tour(i) {
  ti = i;
  const spot = $("#spot");
  const tip = $("#tip");
  if (!spot || !tip) return;

  if (i < 0 || i >= TOUR.length) {
    spot.style.display = tip.style.display = "none";
    ti = -1;
    return;
  }

  const s = TOUR[i];
  go(s.v);
  setTimeout(() => {
    const el = $(s.s);
    if (el) {
      el.scrollIntoView({ block: "center" });
      setTimeout(placeTour, 120);
    }
  }, 320);

  $("#tt").textContent = s.t;
  $("#tx").textContent = s.x;
  $("#tn").textContent = `${i + 1} / ${TOUR.length}`;
  $("#tnx").textContent = i === TOUR.length - 1 ? "Got it" : "Next";
  tip.style.display = "block";
  spot.style.display = "block";
}

function placeTour() {
  if (ti < 0) return;
  const el = $(TOUR[ti].s);
  const sp = $("#spot");
  const tp = $("#tip");
  if (!el || !sp || !tp) return;

  const r = el.getBoundingClientRect();
  const p = 6;
  sp.style.cssText += `;left:${r.left - p}px;top:${r.top - p}px;width:${r.width + 2 * p}px;height:${r.height + 2 * p}px`;

  const th = tp.offsetHeight;
  const tw = tp.offsetWidth;
  let y = r.bottom + 14;
  let x = Math.min(Math.max(10, r.left), innerWidth - tw - 10);

  if (y + th > innerHeight - 10) {
    y = r.top - th - 14;
    if (y < 10) {
      y = Math.max(10, innerHeight - th - 14);
      x = Math.min(Math.max(10, r.right - tw - 14), innerWidth - tw - 10);
    }
  }
  tp.style.left = x + "px";
  tp.style.top = y + "px";
}
addEventListener("resize", placeTour);

/* ==========================================================================
   AMPLITUDE CHART, LINEAR ALGEBRA & CIRCUIT SYNTHESIS
   ========================================================================== */
let cmode = "prob";

function ampChart(el, L) {
  const s = L.sv;
  let h = '<div class="chart">';
  for (let i = 0; i < 8; i++) {
    const b = (v, c) =>
      `<div class="ab" style="background:${c};${v >= 0 ? "bottom" : "top"}:50%;height:${Math.min(1, Math.abs(v)) * 50}%"></div>`;
    h += `<div class="col"><div class="bw amp">${b(s.r[i], "#38BDF8")}${b(s.i[i], "#A855F7")}<div class="zl"></div></div><span class="k">${[
      i & 1,
      (i >> 1) & 1,
      (i >> 2) & 1,
    ].join("")}</span></div>`;
  }
  el.innerHTML =
    h + '</div><div class="sub">Cyan = real part, violet = imaginary part of each amplitude. Probability = real² + imaginary².</div>';
}

function linAlg() {
  const lin = $("#lin");
  if (!lin) return;
  const L = labs.lab;
  const s = L.sv;
  const o = L.cur ? L.ops[L.cur - 1] : null;

  let h = `<div class="mx"><b>Statevector ψ</b><table>${[...Array(8)]
    .map((_, i) => `<tr><td class="k">|${[i & 1, (i >> 1) & 1, (i >> 2) & 1].join("")}⟩</td><td>${fz([s.r[i], s.i[i]])}</td></tr>`)
    .join("")}</table></div>`;

  if (o && o.c == null) {
    const pre = stateAt(L.ops, L.cur - 1);
    const b = 1 << o.q;
    let be = 0;
    let bp = -1;
    for (let i = 0; i < 8; i++) {
      if (i & b) continue;
      const p = pre.r[i] ** 2 + pre.i[i] ** 2 + pre.r[i | b] ** 2 + pre.i[i | b] ** 2;
      if (p > bp + 1e-9) {
        bp = p;
        be = i;
      }
    }
    const j = be | b;
    const col = (a, x) =>
      `<div class="mx"><b>${a}</b><table><tr><td>${fz([x.r[be], x.i[be]])}</td></tr><tr><td>${fz([x.r[j], x.i[j]])}</td></tr></table></div>`;
    h += mx(mat(o.g, o.th), `${o.g} matrix`) + col("times pair before", pre) + col("equals pair after", s);
  } else if (o) {
    h += `<p class="sub">${o.g} is a 4×4 matrix: it ${
      o.g === "CNOT" ? "swaps" : "negates"
    } amplitudes where control q${o.c} is 1.</p>`;
  }

  lin.innerHTML =
    h + '<p class="sub">Each gate multiplies pairs of amplitudes by its 2×2 matrix. The Bloch arrow and the bars are two pictures of this same column of numbers.</p>';
}

function synth(target) {
  const moves = [];
  for (let q = 0; q < 3; q++) ["H", "X", "Z", "S"].forEach((g) => moves.push({ g, q }));
  for (let c = 0; c < 3; c++) {
    for (let q = 0; q < 3; q++) {
      if (c !== q) moves.push({ g: "CNOT", q, c });
    }
  }

  const key = (s) => {
    let k = 0;
    for (; k < 8; k++) if (Math.hypot(s.r[k], s.i[k]) > 1e-6) break;
    const ph = Math.atan2(s.i[k], s.r[k]);
    const c = Math.cos(-ph);
    const n = Math.sin(-ph);
    let o = "";
    for (let i = 0; i < 8; i++) {
      o +=
        Math.round((s.r[i] * c - s.i[i] * n) * 1e4) +
        "," +
        Math.round((s.r[i] * n + s.i[i] * c) * 1e4) +
        ";";
    }
    return o;
  };

  const tk = key(target);
  const z = initState();
  const seen = new Set([key(z)]);
  if (key(z) === tk) return { p: [], n: 1 };

  let fr = [{ s: z, p: [] }];
  for (let d = 0; d < 10 && fr.length; d++) {
    const nx = [];
    for (const n of fr) {
      for (const m of moves) {
        const s = { r: n.s.r.slice(), i: n.s.i.slice() };
        apply(s, m);
        const k = key(s);
        if (seen.has(k)) continue;
        seen.add(k);
        const p = n.p.concat(m);
        if (k === tk) return { p, n: seen.size };
        nx.push({ s, p });
      }
    }
    fr = nx;
  }
  return null;
}

const TG = {
  "Bell Φ+": { 0: 1, 3: 1 },
  "Bell Φ−": { 0: 1, 3: -1 },
  "Bell Ψ+": { 1: 1, 2: 1 },
  "Bell Ψ−": { 1: 1, 2: -1 },
  GHZ: { 0: 1, 7: 1 },
  "GHZ−": { 0: 1, 7: -1 },
  "Uniform |+++⟩": { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1 },
};

const tvec = (o) => {
  const s = initState();
  s.r[0] = 0;
  const n = Math.sqrt(Object.keys(o).length);
  for (const k in o) s.r[k] = o[k] / n;
  return s;
};

const fidel = (s, t) => {
  let a = 0;
  let b = 0;
  for (let i = 0; i < 8; i++) {
    a += t.r[i] * s.r[i] + t.i[i] * s.i[i];
    b += t.r[i] * s.i[i] - t.i[i] * s.r[i];
  }
  return a * a + b * b;
};

const opName = (o) =>
  o.g === "CNOT"
    ? `CNOT(q${o.c}→q${o.q})`
    : o.g[0] === "R" && o.g.length === 2
    ? `R${o.g[1].toLowerCase()}(${deg(o.th)}°,q${o.q})`
    : `${o.g}(q${o.q})`;

function forge() {
  const L = labs.lab;
  const nm = $("#ft")?.value;
  const fout = $("#fout");
  if (!nm || !fout) return;

  let ops, t, n = "";
  if (nm === "custom") {
    const th = +$("#fth").value * D2R;
    const ph = +$("#fph").value * D2R;
    ops = [{ g: "RY", q: 0, th }, { g: "RZ", q: 0, th: ph }];
    t = initState();
    t.r[0] = Math.cos(th / 2);
    t.r[1] = Math.sin(th / 2) * Math.cos(ph);
    t.i[1] = Math.sin(th / 2) * Math.sin(ph);
    n = "Solved analytically: θ = 2·atan(|b|/|a|), φ = arg b − arg a.";
  } else {
    t = tvec(TG[nm]);
    const r = synth(t);
    if (!r) {
      fout.textContent = "No circuit found in this gate set.";
      return;
    }
    ops = r.p;
    n = `Breadth-first search over 21 moves (H, X, Z, S on any qubit; CNOT on any pair), shortest first. Explored ${r.n} states.`;
  }

  L.stop();
  L.ops = ops;
  L.cur = 0;
  S.f.forged = nm;
  L.sync(null);
  if (ops.some((o) => o.c != null)) {
    mode = "all";
    syncBar();
    keepDir();
  }
  setTimeout(() => L.play(0, 1000), 350);
  fout.innerHTML = `<b class="good">Found ${ops.length} gate${ops.length === 1 ? "" : "s"}:</b> ${ops
    .map(opName)
    .join(" → ")}<br>Fidelity with target: ${(fidel(stateAt(ops, ops.length), t) * 100).toFixed(1)}%.<br>${n}`;
}

/* ==========================================================================
   DRAG AND DROP
   ========================================================================== */
function placeGate(g, q, idx) {
  const L = labs.lab;
  const two = g === "CNOT" || g === "CZ";
  if (story && CH[S.ch] && CH[S.ch].view === "one") q = 0;
  let c = cq;
  if (c === q) c = (q + 1) % 3;
  const angVal = +($("#ang")?.value || 0);
  const o = { g, q, th: angVal * D2R };
  if (two) o.c = c;
  L.stop();

  if (idx == null) {
    L.add(o);
    return;
  }
  if (idx >= L.ops.length) {
    L.cur = L.ops.length;
    L.add(o);
    return;
  }
  L.ops.splice(idx, 0, o);
  L.cur = L.ops.length;
  L.sync(null);
  renderCard($("#card-lab"), infoFor(o));
}

document.addEventListener("dragstart", (e) => {
  const b = e.target.closest?.("#ggrid button");
  if (!b) return;
  if (!allowed(b.dataset.g)) {
    e.preventDefault();
    toast("Locked until a later chapter");
    return;
  }
  e.dataTransfer.setData("text/plain", b.dataset.g);
  e.dataTransfer.effectAllowed = "copy";
});

const cw = $(".circ");
if (cw) {
  cw.addEventListener("dragover", (e) => {
    e.preventDefault();
    cw.classList.add("dz");
  });
  cw.addEventListener("dragleave", () => cw.classList.remove("dz"));
  cw.addEventListener("drop", (e) => {
    e.preventDefault();
    cw.classList.remove("dz");
    const g = e.dataTransfer.getData("text/plain");
    if (!g || !allowed(g)) return;
    const r = cw.getBoundingClientRect();
    const row = Math.max(0, Math.min(2, Math.floor((e.clientY - r.top - 6) / 44)));
    const idx = $$("#circ .cc").filter((c) => c.getBoundingClientRect().left + 26 < e.clientX).length;
    placeGate(g, row, idx);
  });
  cw.addEventListener("dblclick", (e) => {
    const c = e.target.closest(".cc");
    if (!c) return;
    const i = +c.dataset.i;
    const L = labs.lab;
    if (i < preLen()) return;
    L.stop();
    L.ops.splice(i, 1);
    L.cur = L.ops.length;
    L.sync(null);
  });
}

function toast(t) {
  const e = $("#toast");
  if (!e) return;
  e.textContent = t;
  e.style.opacity = 1;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (e.style.opacity = 0), 1800);
}

/* ==========================================================================
   STORY QUEST & ANIMATED NARRATOR CHARACTER
   ========================================================================== */
const SP = {
  N: { n: "Prof. Nova Quill", role: "Hologram Lead · Quantum Navigation", c: "#38BDF8", g: "✦" },
  P: { n: "Pip the drone", role: "Ship Drone · Superposition Unit", c: "#10B981", g: "◉" },
  X: { n: "THE STATIC", role: "Signal Intruder · Noise Entity", c: "#FF5449", g: "▓" },
};

const PRO = [
  ["N", "2087. The research ship Meridian drifts past Neptune. Its navigation Lens, a quantum computer, was shattered by an intruder called THE STATIC."],
  ["X", "Every clean signal you send will turn to noise. Nobody is going home. Hee hee hee."],
  ["P", "Hi! I’m Pip, the ship’s drone. Right now I’m in the galley and the airlock at once. Don’t ask. You must be the new Lens-keeper!"],
  ["N", "I’m Professor Nova Quill, or her hologram backup. You are the last crew member who can wake the Lens. I’ll teach you one idea at a time. No physics needed, I promise."],
];

const P_ = (L, i) => L.sv.r[i] ** 2 + L.sv.i[i] ** 2;
const near = (v, t, e = 0.05) => len(v.map((x, i) => x - t[i])) < e;
const SEC = [Math.sin(1.15) * Math.cos(0.9), Math.sin(1.15) * Math.sin(0.9), Math.cos(1.15)];

const CH = [
  {
    t: "Boot the Lens",
    k: "Qubits and the Bloch sphere",
    allow: ["X"],
    view: "one",
    intro: [
      ["N", "One qubit still works. See the arrow? North is |0⟩, “off”. South is |1⟩, “on”. The airlock needs |1⟩."],
      ["P", "Use the X gate! Drag it onto the q0 wire, or just click it."],
    ],
    tasks: [["Flip q0 to |1⟩, the South pole", (L) => L.tgt[0][2] < -0.98]],
    hints: ["Drag X onto the q0 line, or click the X button.", "X turns the arrow 180° around the left–right axis."],
    out: [
      ["N", "Look at the Statevector panel: X is the matrix [[0,1],[1,0]]. Multiply it by the column [1,0] and you get [0,1]. Matrices are just recipes for turning arrows."],
      ["P", "Airlock open! Smells like space."],
    ],
    c: [
      "A qubit is one arrow on a sphere. North is |0⟩, South is |1⟩.",
      "X turns the arrow 180° around the left–right axis. In maths: the matrix [[0,1],[1,0]] times the column [1,0] gives [0,1].",
      "Every program loads data first, and flipping 0 and 1 is the simplest load.",
    ],
    terms: ["Qubit", "Unitary"],
  },
  {
    t: "The Coin Lock",
    k: "Superposition and measurement",
    allow: ["X", "H"],
    view: "one",
    intro: [
      ["X", "A lock that opens only if you guess its coin: heads or tails? Guess wrong and the hatch welds shut."],
      ["N", "Don’t guess. Be both. H swings the arrow to the equator, a perfect blend. Then press Measure ×1000 and watch what looking does."],
    ],
    tasks: [
      ["Put q0 on the equator with H", (L) => Math.abs(L.tgt[0][2]) < 0.03 && len(L.tgt[0]) > 0.97],
      ["Press Measure ×1000 while it is blended", () => S.f.mSup],
    ],
    hints: ["Click H, then press Measure ×1000 under the chart.", "The arrow’s height decides the odds: on the equator it is 50/50."],
    out: [
      ["N", "Each look gave a plain 0 or 1, about half each. That is measurement collapse. The blend was real, but you can only see it through odds."],
      ["X", "Hmph. Lucky coin."],
    ],
    c: [
      "Superposition: the arrow sits between the poles, a blend of 0 and 1.",
      "H rotates North down to the equator. Measuring then gives 0 or 1 with odds read from the arrow’s height: 50/50.",
      "One circuit can carry many possibilities at once. Algorithms later steer the odds.",
    ],
    terms: ["Superposition", "Measurement Collapse"],
  },
  {
    t: "Phase Glyphs",
    k: "Relative phase",
    allow: ["X", "H", "Z", "S", "T"],
    view: "one",
    intro: [
      ["X", "I hide my messages in PHASE. You can’t read them with odds alone. Try me."],
      ["N", "Phase is where the arrow points around the equator. Make H, then use Z, S or T to spin it. Watch the chart: same bars, but the little dial turns."],
    ],
    tasks: [
      ["Reach |−⟩ (the −X dot)", (L) => near(L.tgt[0], [-1, 0, 0])],
      ["Reach |+i⟩ (the +Y dot)", (L) => near(L.tgt[0], [0, 1, 0])],
    ],
    hints: ["|−⟩ is H then Z.", "|+i⟩ is H then S. Use Undo or Clear between tries."],
    out: [
      ["N", "Z, S and T spin the arrow by 180°, 90° and 45° without changing its height, so the probabilities never moved."],
      ["P", "Secret messages revealed! Very sneaky, Static."],
    ],
    c: [
      "Relative phase is where the arrow points around the equator.",
      "Z, S and T spin the arrow around the vertical axis. Heights (probabilities) don’t change, only the dial.",
      "Phase is invisible alone but decides how blends add or cancel (interference), the source of quantum speedups.",
    ],
    terms: ["Relative Phase", "Interference"],
  },
  {
    t: "The Rotation Dial",
    k: "Rotation gates Rx, Ry, Rz",
    allow: ["H", "X", "Z", "RX", "RY", "RZ"],
    view: "one",
    ghost: [0, 0.866, 0.5],
    gq: 0,
    intro: [
      ["P", "Look! A dashed white arrow: that’s the bearing of the rescue beacon. We have to aim the Lens exactly there."],
      ["N", "Use rotations with the angle slider. Ry tilts the arrow down from North, Rz twists it around the vertical axis."],
    ],
    tasks: [["Aim the arrow onto the dashed white beacon", (L) => near(L.tgt[0], L.ghost, 0.05)]],
    hints: ["Set the slider to 60° and apply Ry.", "Then set it to 90° and apply Rz."],
    out: [
      ["N", "Two rotations reach any point on the sphere. That is how every single-qubit gate is built."],
      ["P", "Beacon locked. Pew pew."],
    ],
    c: [
      "Rotation gates turn the arrow by any angle you choose.",
      "Rx, Ry and Rz spin about the X, Y and Z axes. Two rotations can reach any point on the sphere.",
      "Real algorithms tune these angles, and every gate can be written as rotations.",
    ],
    terms: ["Unitary", "Relative Phase"],
  },
  {
    t: "The Undo Spell",
    k: "Reversibility (unitary gates)",
    allow: ["X", "H", "Z", "S"],
    view: "one",
    intro: [
      ["X", "I’ll scramble your qubit so badly it can never be restored!"],
      ["N", "Don’t panic. Every gate is reversible. Apply H, then H again, and watch the numbers in the Statevector panel."],
    ],
    tasks: [
      ["Apply H twice and finish back at |0⟩", (L) => L.ops.slice(0, L.cur).filter((o) => o.g === "H").length >= 2 && L.tgt[0][2] > 0.99],
    ],
    hints: ["Click H two times in a row.", "The arrow goes to the equator and straight back."],
    out: [
      ["N", "H times H is the identity matrix, so nothing is lost. Quantum gates never destroy information. Only measuring does."],
      ["X", "Curses."],
    ],
    c: [
      "Unitary gates are reversible: no information is lost.",
      "H followed by H is the identity matrix, so the arrow returns home and the numbers come back exactly.",
      "Reversibility lets circuits run backwards and is why only measurement destroys information.",
    ],
    terms: ["Unitary", "Measurement Collapse"],
  },
  {
    t: "Entangled Twins",
    k: "Entanglement and CNOT",
    allow: ["X", "H", "Z", "S", "CNOT"],
    view: "all",
    intro: [
      ["P", "Whoa, two more qubits woke up. The Lens can now link them!"],
      ["N", "Put q0 on the equator with H. Then CNOT with control q0 and target q1: it flips q1 only when q0 is 1. Set the Control chip first."],
    ],
    tasks: [
      ["Make a Bell pair: 00 and 11 at 50% each", (L) => P_(L, 0) > 0.49 && P_(L, 3) > 0.49],
      ["Press Measure ×1000: only 00 and 11 appear", () => S.f.mBell],
    ],
    hints: ["Target q0, click H. Then Target q1, Control q0, click CNOT.", "Watch both arrows shrink and an amber arc join them."],
    out: [
      ["N", "Each arrow shrank: alone, neither qubit has a state of its own. Only the pair does. That is entanglement."],
      ["X", "They agree on everything. How rude."],
    ],
    c: [
      "Entanglement: two qubits sharing one joint state.",
      "H blends q0, then CNOT flips q1 only when q0 is 1. Now only 00 or 11 appear. Each arrow shrinks because alone it is a mix.",
      "Entanglement carries correlations no classical bits can. It is the key resource for teleportation.",
    ],
    terms: ["Entanglement", "Partial Trace", "Measurement Collapse"],
  },
  {
    t: "The Three-Way Knot",
    k: "Multi-qubit entanglement",
    allow: ["X", "H", "Z", "S", "CNOT"],
    view: "all",
    intro: [
      ["X", "Two is a pair. I will tie your qubits in a knot."],
      ["N", "Then tie a bigger one. H on q0, then pass the blend down the line with two CNOTs."],
    ],
    tasks: [["Make GHZ: 000 and 111 at 50% each", (L) => P_(L, 0) > 0.49 && P_(L, 7) > 0.49]],
    hints: ["H on q0. CNOT control q0 → target q1.", "Then CNOT control q1 → target q2."],
    out: [
      ["N", "Three qubits, one shared fate: all 0 or all 1. Bigger entangled states are where quantum power lives, and where noise tries to cut in."],
      ["P", "Knot achieved. Do not untie."],
    ],
    c: [
      "Entanglement can span many qubits.",
      "H then two CNOTs spread one blend over three qubits. Only 000 or 111 appear (a GHZ state).",
      "Larger entangled states give quantum computers their power and are what noise destroys.",
    ],
    terms: ["Entanglement", "Superposition"],
  },
  {
    t: "The Forge",
    k: "Automated circuit synthesis",
    allow: ["X", "H", "Z", "S", "CNOT"],
    view: "all",
    intro: [
      ["N", "Building by hand is slow. The Lens has a Forge: tell it the state you want and it finds the circuit for you."],
      ["P", "Open the Circuit Forge panel on the left, choose Bell Ψ−, and press Forge circuit!"],
    ],
    tasks: [["Forge the Bell Ψ− state automatically", (L) => S.f.forged === "Bell Ψ−" && P_(L, 1) + P_(L, 2) > 0.99]],
    hints: ["Look in the left column under Gate palette.", "Choose Bell Ψ− in the dropdown and press the amber button."],
    out: [
      ["N", "It searched every circuit shortest-first until one matched. Real quantum compilers work the same way: you state a goal, software writes the gates."],
      ["X", "It cheats! It’s not fair!"],
    ],
    c: [
      "Circuit synthesis: software finds gates that build a target state.",
      "The Forge searches all circuits in order of length until the state matches, so the answer is the shortest one.",
      "This is what a compiler does: you say what you want, it finds the gates.",
    ],
    terms: ["Unitary", "Entanglement"],
  },
  {
    t: "The Native Tongue",
    k: "Unitary to native hardware gates",
    allow: ["X", "H", "Z", "S", "CNOT"],
    view: "all",
    go: "atlas",
    intro: [
      ["P", "The Lens’s hardware doesn’t understand H or Ry. It only speaks two words."],
      ["N", "√X, a real microwave pulse, and Rz, a free software frame change. Open the Atlas, pick a gate in the decomposer and watch it turn into those. Come back with the Story Quest tab."],
    ],
    tasks: [["Open the Atlas and change a gate or slider in the decomposer", () => S.f.dec]],
    hints: ["Press “Open the Atlas” below.", "Pick a gate (like H) or drag the θ, φ, λ sliders."],
    out: [
      ["N", "Any single-qubit gate equals Rz · √X · Rz · √X · Rz, up to a global phase nothing can measure. Two real pulses, three free turns."],
      ["P", "Translated! I speak chip now."],
    ],
    c: [
      "Hardware only runs a few native gates.",
      "Any one-qubit gate becomes Rz, √X, Rz, √X, Rz. The Rz turns are free frame changes. The √X are real pulses.",
      "This is how a high-level circuit becomes pulses on a real chip.",
    ],
    terms: ["Native Gate", "Global Phase", "Unitary"],
  },
  {
    t: "The Beacon",
    k: "Quantum teleportation",
    allow: ["X", "H", "Z", "CNOT", "CZ"],
    view: "all",
    pre: [{ g: "RY", q: 0, th: 1.15 }, { g: "RZ", q: 0, th: 0.9 }],
    ghost: SEC,
    gq: 2,
    intro: [
      ["X", "The homing key is on q0. You cannot copy it, and I will drown any wire in noise. It is over."],
      ["N", "Then we don’t copy it, we teleport it. Bob’s qubit q2 must end on the dashed white arrow. Use entanglement between q1 and q2, as in Entangled Twins."],
    ],
    tasks: [
      ["Bob’s q2 lands on the dashed key (fidelity ≥ 99%)", (L) => (1 + dot(L.tgt[2], L.ghost)) / 2 > 0.99 && len(L.tgt[2]) > 0.97],
      ["Alice’s q0 ends on |+⟩: the original is gone", (L) => near(L.tgt[0], [1, 0, 0], 0.06)],
    ],
    hints: [
      "First H on q1, then CNOT control q1 → target q2 (a Bell pair).",
      "Then CNOT control q0 → target q1, then H on q0.",
      "Finally CNOT control q1 → target q2, then CZ control q0 → target q2.",
    ],
    out: [
      ["X", "No… the key arrived clean. Noise is not enough?"],
      ["N", "Every step was unitary, and the original was consumed: nothing was ever cloned. The signal is on its way home."],
      ["P", "Earth replied! They say hello, and that we’re late."],
    ],
    c: [
      "Teleportation moves an unknown state using entanglement and two classical bits.",
      "Bell pair on q1,q2 → entangle the key from q0 → rotate q0 → fix-up on q2. The q2 arrow swings onto the key while q0 forgets it.",
      "It respects No-Cloning and is the basis of quantum networks.",
    ],
    terms: ["No-Cloning Theorem", "Entanglement", "Measurement Collapse"],
  },
];

const S = { ch: 0, ph: "pro", li: 0, f: {}, h: 0, td: [], started: 0 };
try {
  S.ch = Math.min(+localStorage.getItem("ql_ch") || 0, CH.length - 1);
} catch (e) {}

const saveCh = () => {
  try {
    localStorage.setItem("ql_ch", S.ch);
  } catch (e) {}
};

const allowed = (g) => !story || S.ph === "pro" || S.ch >= CH.length || CH[S.ch].allow.includes(g);
const preLen = () => (story && S.ph !== "pro" && CH[S.ch] ? (CH[S.ch].pre || []).length : 0);

function applyLocks() {
  $$("#ggrid button").forEach((b) => b.classList.toggle("lock", !allowed(b.dataset.g)));
}

function lessonCard(c) {
  renderCard($("#card-lab"), {
    title: "Lesson: " + c.k,
    what: c.c[0],
    how: c.c[1],
    why: c.c[2],
    terms: c.terms,
  });
}

function chapterStart(i) {
  S.ch = i;
  saveCh();
  S.ph = "intro";
  S.li = 0;
  S.f = {};
  S.h = 0;
  S.td = [];
  const c = CH[i];
  const L = labs.lab;
  L.stop();
  L.ops = (c.pre || []).map((o) => ({ ...o }));
  L.cur = L.ops.length;
  L.ghost = c.ghost || null;
  L.gq = c.gq;
  mode = c.view;
  sel = 0;
  tq = 0;
  cq = 1;
  syncBar();
  keepDir();
  L.sync(null);
  lessonCard(c);
  document.body.classList.toggle("forge-on", i >= 7);
  applyLocks();
  storyUI();
}

function storyEnter() {
  const L = labs.lab;
  if (!S.started) {
    S.started = 1;
    if (S.ch > 0) chapterStart(S.ch);
    else {
      L.stop();
      L.ops = [];
      L.cur = 0;
      L.ghost = null;
      mode = "one";
      sel = 0;
      syncBar();
      L.sync(null);
      S.ph = "pro";
      S.li = 0;
      renderCard($("#card-lab"), BLANK);
    }
  } else if (S.ph !== "pro" && S.ch < CH.length) {
    L.ghost = CH[S.ch].ghost || null;
    L.gq = CH[S.ch].gq;
  }
  document.body.classList.toggle("forge-on", S.ch >= 7);
  applyLocks();
  storyUI();
  storyCheck();
}

function storyCheck() {
  if (!story || S.ph !== "play") return;
  const c = CH[S.ch];
  const L = labs.lab;
  let all = true;
  c.tasks.forEach((t, i) => {
    if (!S.td[i] && t[1](L)) S.td[i] = 1;
    if (!S.td[i]) all = false;
  });
  if (all) {
    S.ph = "wait";
    setTimeout(() => {
      if (S.ph === "wait") {
        S.ph = "out";
        S.li = 0;
        storyUI();
      }
    }, 1700);
  }
  storyUI();
}

/* ==========================================================================
   STORY NARRATOR CHARACTER ELEMENT & STATE SYNC
   ========================================================================== */
let narrEl = null;
let narrTimer = 0;

function ensureNarrator() {
  const st = $("#story");
  if (!st) return null;
  if (narrEl && narrEl.isConnected) return narrEl;

  narrEl = document.createElement("div");
  narrEl.className = "ql-narr";
  narrEl.setAttribute("data-mood", "idle");
  narrEl.innerHTML = `
    <div class="ql-av">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle class="ql-halo" cx="50" cy="52" r="36"/>
        <ellipse class="ql-ring" cx="50" cy="54" rx="44" ry="15" transform="rotate(-14 50 54)"/>
        <circle class="ql-el" cx="91" cy="44" r="3.4"/>
        <g class="ql-bob">
          <g class="ql-head">
            <circle cx="50" cy="52" r="24" fill="var(--nc)"/>
            <ellipse class="ql-blush" cx="38" cy="57" rx="4" ry="2.4"/>
            <ellipse class="ql-blush" cx="62" cy="57" rx="4" ry="2.4"/>
            <g class="ql-eyes">
              <ellipse class="ql-eye" cx="42" cy="49" rx="2.8" ry="3.8"/>
              <circle class="ql-glint" cx="41" cy="47.5" r="1.1"/>
              <ellipse class="ql-eye" cx="58" cy="49" rx="2.8" ry="3.8"/>
              <circle class="ql-glint" cx="57" cy="47.5" r="1.1"/>
            </g>
            <g class="ql-happy">
              <path d="M38 50 Q42 45 46 50"/>
              <path d="M54 50 Q58 45 62 50"/>
            </g>
            <path class="ql-smile" d="M44 58 Q50 63 56 58"/>
            <ellipse class="ql-mouth" cx="50" cy="59" rx="4.2" ry="3.2"/>
          </g>
        </g>
        <text class="ql-q" x="74" y="26">?</text>
      </svg>
    </div>
    <div class="ql-meta">
      <div class="ql-name" id="ql-n-name">Prof. Nova Quill</div>
      <div class="ql-say" id="ql-n-say">Hologram Lead · Quantum Navigation</div>
      <div class="ql-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    </div>
  `;
  st.parentNode.insertBefore(narrEl, st);
  return narrEl;
}

function setNarrator(speakerKey, mood, customSay) {
  const el = ensureNarrator();
  if (!el) return;
  const sp = SP[speakerKey] || SP.N;
  el.style.setProperty("--nc", sp.c);
  const nameEl = el.querySelector("#ql-n-name");
  const sayEl = el.querySelector("#ql-n-say");
  if (nameEl) nameEl.textContent = sp.n;
  if (sayEl) sayEl.textContent = customSay || sp.role;

  clearTimeout(narrTimer);
  el.setAttribute("data-mood", mood);

  if (mood === "talk") {
    narrTimer = setTimeout(() => {
      if (el.getAttribute("data-mood") === "talk") {
        el.setAttribute("data-mood", "idle");
      }
    }, 2400);
  }
}

const bub = (s, t, latest = true) => {
  const p = SP[s];
  return `<div class="bub ${latest ? "ql-latest" : ""}" style="--c:${p.c}"><i>${p.g}</i><div><b>${p.n}</b><p>${t}</p></div></div>`;
};

function storyUI() {
  const el = $("#story");
  if (!el) return;
  ensureNarrator();

  if (S.ph === "pro") {
    const [spKey, line] = PRO[S.li];
    setNarrator(spKey, "talk");
    el.innerHTML = `<div class="muted mono">Prologue</div>
      <h4>Adrift past Neptune</h4>
      ${bub(spKey, line, true)}
      <button class="btn pr" data-act="snext">${S.li < PRO.length - 1 ? "Continue ▶" : "Begin Chapter 1 ▶"}</button>`;
    return;
  }

  if (S.ch >= CH.length) {
    setNarrator("P", "cheer", "Mission Complete · Meridian Heading Home");
    el.innerHTML = `<h4>The Meridian is heading home</h4>
      ${bub("P", "Earth just replied! Also, I’m now in three rooms. Worth it.", false)}
      ${bub("N", "You started with one arrow. You now understand qubits, superposition, phase, rotations, reversibility, entanglement, synthesis, native gates and teleportation. Here is what you did:", true)}
      <div class="stat">${CH.map((c) => `<div><span class="good">✓</span> ${c.k}</div>`).join("")}</div>
      <div class="tr" style="margin-top:8px">
        <button class="btn pr" data-act="goto" data-v="lab">Free 3D sandbox</button>
        <button class="btn" data-act="goto" data-v="missions">Problem Solver</button>
        <button class="btn" data-act="srep">Replay story</button>
      </div>`;
    return;
  }

  const c = CH[S.ch];
  const lines = S.ph === "intro" ? c.intro : S.ph === "out" ? c.out : null;
  let h = `<div class="muted mono">Chapter ${S.ch + 1} of ${CH.length} · ${c.k}</div>
    <h4>${c.t}</h4>
    <div class="dots">${CH.map((_, i) => `<span class="dot ${i < S.ch ? "d" : i === S.ch ? "n" : ""}"></span>`).join("")}</div>`;

  if (lines) {
    const [spKey, line] = lines[S.li];
    setNarrator(spKey, S.ph === "out" && S.li === lines.length - 1 ? "cheer" : "talk");
    h +=
      bub(spKey, line, true) +
      `<button class="btn pr" data-act="snext">${
        S.li < lines.length - 1
          ? "Continue ▶"
          : S.ph === "intro"
          ? "Start the task ▶"
          : S.ch + 1 >= CH.length
          ? "Finish ▶"
          : "Next chapter ▶"
      }</button>`;
  } else {
    if (S.ph === "play") {
      setNarrator(
        S.h > 0 ? "N" : "P",
        "think",
        S.h > 0 ? "Hint unlocked · Check below" : "Watching your circuit live…"
      );
    } else {
      setNarrator("P", "cheer", "Objective verified!");
    }

    h += c.tasks
      .map((t, i) => `<div class="task"><i class="${S.td[i] ? "good" : ""}">${S.td[i] ? "✓" : "○"}</i><span>${t[0]}</span></div>`)
      .join("");
    h +=
      S.ph === "play"
        ? `<div class="tr" style="margin-top:6px">
            <button class="btn" data-act="shint">Hint${S.h ? ` (${S.h}/${c.hints.length})` : ""}</button>
            <button class="btn" data-act="sreset">Reset circuit</button>
            ${c.go ? `<button class="btn am" data-act="goto" data-v="${c.go}">Open the Atlas ▶</button>` : ""}
          </div>
          ${c.hints
            .slice(0, S.h)
            .map((x) => `<p class="warn" style="margin:6px 0 0">💡 ${x}</p>`)
            .join("")}`
        : '<p class="good"><b>Task complete!</b></p>';
  }
  el.innerHTML = h;
}

function measureFlags() {
  const L = labs.lab;
  S.f.mSup = Math.abs(L.tgt[0][2]) < 0.1;
  S.f.mBell = P_(L, 0) + P_(L, 3) > 0.99;
}

/* ==========================================================================
   EVENT LISTENERS & INITIALIZATION
   ========================================================================== */
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  const nv = e.target.closest("a[data-v]");
  if (nv) {
    e.preventDefault();
    go(nv.dataset.v);
    try {
      history.replaceState(null, "", "#" + nv.dataset.v);
    } catch (_) {}
    return;
  }
  if (!el) return;

  const a = el.dataset.act;
  const L = labs.lab;
  const d = el.dataset;

  switch (a) {
    case "tour":
      tour(0);
      break;
    case "tnext":
      tour(ti + 1);
      break;
    case "tskip":
      tour(-1);
      break;
    case "goto":
      go(d.v);
      try {
        location.hash = d.v;
      } catch (_) {}
      break;
    case "hero": {
      const W = labs.w;
      if (d.g === "R") {
        W.ops = [];
        W.cur = 0;
        W.sync(null);
      } else {
        W.add({ g: d.g, q: 0 });
      }
      break;
    }
    case "mode":
      mode = d.m;
      syncBar();
      keepDir();
      break;
    case "qsel":
      sel = +d.q;
      syncBar();
      break;
    case "cam":
      setCam(d.c);
      break;
    case "tq":
      tq = +d.q;
      sel = tq;
      syncBar();
      break;
    case "cq":
      cq = +d.q;
      syncBar();
      break;
    case "gate":
      if (!allowed(d.g)) {
        toast("Locked until a later chapter");
        break;
      }
      placeGate(d.g, tq, null);
      break;
    case "preset": {
      const p = PRESET[d.p];
      L.stop();
      L.ops = p.ops.map((o) => ({ ...o }));
      L.cur = 0;
      L.sync(null);
      renderCard($("#card-lab"), p.info);
      drawCirc();
      if (d.p !== "walk") {
        mode = "all";
        syncBar();
        keepDir();
      }
      setTimeout(() => L.play(0), 500);
      break;
    }
    case "t":
      L.stop();
      if (d.d === "reset") L.goto(0);
      else if (d.d === "back" && L.cur > 0) L.goto(L.cur - 1);
      else if (d.d === "fwd" && L.cur < L.ops.length) L.goto(L.cur + 1, L.ops[L.cur]);
      else if (d.d === "play") L.play(L.cur >= L.ops.length ? 0 : L.cur);
      else if (d.d === "undo" && L.ops.length > preLen()) {
        L.ops.pop();
        L.cur = Math.min(L.cur, L.ops.length);
        L.sync(null);
      } else if (d.d === "clear") {
        L.ops = L.ops.slice(0, preLen());
        L.cur = L.ops.length;
        L.sync(null);
      }
      if (d.d === "fwd" || d.d === "back" || d.d === "reset") drawCirc();
      break;
    case "step": {
      L.stop();
      const i = +d.i;
      L.goto(i + 1, L.ops[i]);
      break;
    }
    case "measure":
      labs.lab.counts = sample(labs.lab.sv);
      measureFlags();
      renderCard($("#card-lab"), MEAS);
      chart($("#chart-lab"), labs.lab);
      storyCheck();
      break;
    case "term": {
      const t = TERMS[d.t];
      const box = el.closest(".lc")?.querySelector(".tbx");
      if (box && t) {
        box.hidden = false;
        box.innerHTML = `<b>${d.t}</b> <button class="btn" style="float:right;padding:1px 8px" data-act="tclose">✕</button><p class="an">Think of it as: ${t.a}</p><p style="margin:0">${t.d}</p>`;
      }
      break;
    }
    case "tclose":
      if (el.closest(".tbx")) el.closest(".tbx").hidden = true;
      break;
    case "mk":
      mk = d.k;
      $$("[data-act=mk]").forEach((b) => b.classList.toggle("on", b === el));
      M.cloneTry = 0;
      resetMission();
      break;
    case "mnext":
      runStep();
      break;
    case "mall":
      runAll();
      break;
    case "mreset":
      M.cloneTry = 0;
      resetMission();
      break;
    case "mstep":
      renderCard($("#card-m"), steps()[+d.i].i);
      break;
    case "clone":
      M.stop();
      busy = 0;
      M.ops = [];
      M.cur = 0;
      mi = 0;
      M.sync(null);
      M.ghost = [Math.sin(sec.th) * Math.cos(sec.ph), Math.sin(sec.th) * Math.sin(sec.ph), Math.cos(sec.th)];
      M.cloneTry = 1;
      renderMission();
      renderCard($("#card-m"), {
        title: "Why you can’t clone",
        what: "We try to copy q0 onto q2 with a CNOT, the way you would copy a classical bit.",
        how: "CNOT copies 0 and 1 perfectly, but a tilted arrow is a blend. The result is an entangled pair where both arrows shrink, and neither matches the secret.",
        why: "The No-Cloning Theorem is why quantum data must be moved, not copied, and why quantum keys can’t be stolen unnoticed.",
        terms: T("No-Cloning Theorem", "Entanglement", "Superposition"),
      });
      M.add({ g: "RY", q: 0, th: sec.th });
      setTimeout(() => M.add({ g: "RZ", q: 0, th: sec.ph }), 1100);
      setTimeout(() => M.add({ g: "CNOT", q: 2, c: 0 }), 2200);
      break;
    case "cl": {
      const x = +d.x;
      if (dj.seen[x] == null) {
        dj.seen[x] = fx(x);
        dj.cq++;
      }
      renderMission();
      break;
    }
    case "guess":
      dj.verdict = { ok: (d.v === "c") === dj.f < 2 };
      renderMission();
      break;
    case "cmode":
      cmode = d.m;
      $$("[data-act=cmode]").forEach((b) => b.classList.toggle("on", b === el));
      chart($("#chart-lab"), labs.lab);
      chart($("#chart-m"), M);
      break;
    case "forge":
      forge();
      break;
    case "snext": {
      const c = CH[S.ch];
      const ln = S.ph === "pro" ? PRO : S.ph === "intro" ? c.intro : c.out;
      if (S.li < ln.length - 1) S.li++;
      else if (S.ph === "pro") chapterStart(0);
      else if (S.ph === "intro") {
        S.ph = "play";
        storyCheck();
      } else if (S.ch + 1 >= CH.length) {
        S.ch = CH.length;
        saveCh();
        document.body.classList.remove("forge-on");
      } else chapterStart(S.ch + 1);
      storyUI();
      break;
    }
    case "shint":
      S.h = Math.min(S.h + 1, CH[S.ch].hints.length);
      storyUI();
      break;
    case "sreset":
      L.stop();
      L.ops = L.ops.slice(0, preLen());
      L.cur = L.ops.length;
      L.sync(null);
      break;
    case "srep":
      S.ch = 0;
      S.started = 0;
      S.ph = "pro";
      storyEnter();
      break;
    case "dmeas":
      M.counts = sample(M.sv);
      chart($("#chart-m"), M);
      renderStat();
      renderCard($("#card-m"), { ...MEAS, title: "Reading the answer" });
      break;
  }
});

let lastHoveredGate = null;
document.addEventListener("mouseover", (e) => {
  const b = e.target.closest("#ggrid button");
  if (!b || route !== "lab" || b.dataset.g === lastHoveredGate) return;
  lastHoveredGate = b.dataset.g;
  const g = b.dataset.g;
  const angVal = +($("#ang")?.value || 0);
  renderCard($("#card-lab"), infoFor({ g, q: tq, c: cq, th: angVal * D2R }));
});

$("#ang")?.addEventListener("input", (e) => {
  if ($("#angv")) $("#angv").textContent = e.target.value + "°";
});
$("#q")?.addEventListener("input", glossary);
["dg", "dth", "dph", "dla"].forEach((i) =>
  $("#" + i)?.addEventListener("input", () => {
    S.f.dec = 1;
    decomp();
    storyCheck();
  })
);
$("#ft")?.addEventListener("change", (e) => {
  if ($("#fcus")) $("#fcus").hidden = e.target.value !== "custom";
});
$("#fth")?.addEventListener("input", (e) => {
  if ($("#fthv")) $("#fthv").textContent = e.target.value + "°";
});
$("#fph")?.addEventListener("input", (e) => {
  if ($("#fphv")) $("#fphv").textContent = e.target.value + "°";
});

addEventListener("hashchange", () => go(location.hash.slice(1)));

if (!has3D) {
  $$(".stage").forEach(
    (s) => (s.innerHTML = '<p class="muted" style="padding:20px">3D view needs WebGL and internet access for Three.js. Everything else still works.</p>')
  );
}

init3D();
glossary();
decomp();
go(location.hash.slice(1) || "welcome");

/* ==========================================================================
   DOM MUTATION ANIMATION OBSERVERS
   ========================================================================== */

/* Animation 06 · Circuit step pulse */
(function () {
  const host = document.getElementById("circ");
  if (!host || !window.MutationObserver) return;
  let last = -1;
  const mo = new MutationObserver(() => {
    const cols = host.querySelectorAll(".cc");
    const el = host.querySelector(".cc.now");
    const idx = el ? Array.prototype.indexOf.call(cols, el) : -1;
    if (idx === last) return;
    last = idx;
    if (!el) return;
    el.classList.add("ql-pulse");
    setTimeout(() => el.classList.remove("ql-pulse"), 900);
  });
  mo.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
})();

/* Animation 07 · Story Quest transitions */
(function () {
  const st = document.getElementById("story");
  if (!st || !window.MutationObserver) return;
  let head = null;
  let prevBubs = new Set();
  let prevDone = new Set();
  const isDone = (t) => t.classList.contains("done") || /[✓✔☑]/.test((t.querySelector("i") || {}).textContent || "");

  function run() {
    const h = st.querySelector("h1,h2,h3,h4");
    const ht = h ? h.textContent.trim() : "";
    const chapterChanged = ht !== head;
    head = ht;

    if (chapterChanged && h) {
      h.classList.add("ql-h");
      const dots = st.querySelector(".dots");
      if (dots) {
        dots.classList.add("ql-dots");
        dots.querySelectorAll(".dot").forEach((d, j) => d.style.setProperty("--j", j));
      }
    }

    const now = new Set();
    let n = 0;
    st.querySelectorAll(".bub").forEach((b) => {
      const key = b.textContent.trim();
      now.add(key);
      if (chapterChanged || !prevBubs.has(key)) {
        b.classList.add("ql-in");
        b.style.setProperty("--i", Math.min(n++, 5));
      }
    });
    prevBubs = now;

    const doneNow = new Set();
    st.querySelectorAll(".task").forEach((t, i) => {
      if (!isDone(t)) return;
      doneNow.add(i);
      if (!chapterChanged && !prevDone.has(i)) {
        t.classList.add("ql-done");
        setTimeout(() => t.classList.remove("ql-done"), 1000);
      }
    });
    prevDone = doneNow;
  }

  new MutationObserver(run).observe(st, { childList: true, subtree: true });
  run();
})();

/* Animation 08 · Problem Solver & Atlas reveals */
(function () {
  if (!window.MutationObserver) return;
  const q = (s) => document.querySelector(s);
  const qa = (r, s) => r.querySelectorAll(s);
  const kick = (el, cls, ms) => {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  };

  const mb = q("#mbody");
  const cm = q("#card-m");
  const gl = q("#gl2");
  const dout = q("#dout");
  const dg = q("#dg");

  document.addEventListener("animationend", (e) => {
    const c = e.target.classList;
    if (!c) return;
    c.remove("ql-m-in", "ql-g-in", "ql-d-in");
  });

  let mKey = null;
  let mDone = new Set();
  let mStat = [];

  function mission() {
    const b = q("#tp-mission .seg .on");
    const key = b ? b.dataset.k || b.textContent : "";
    const changed = key !== mKey;
    mKey = key;
    let n = 0;

    if (changed) {
      qa(mb, ":scope > *:not(.steps)").forEach((el) => {
        el.style.setProperty("--i", Math.min(n++, 6));
        el.classList.add("ql-m-in");
      });
      qa(mb, ".steps li").forEach((li, j) => {
        li.style.setProperty("--i", Math.min(n + j, 9));
        li.classList.add("ql-m-in");
      });
      mDone = new Set();
      mStat = [];
    }

    qa(mb, ".steps li").forEach((li, j) => {
      if (li.classList.contains("done")) {
        if (!changed && !mDone.has(j)) kick(li, "ql-m-done", 1000);
        mDone.add(j);
      } else {
        mDone.delete(j);
      }
    });

    const stats = qa(document, "#tp-mission .stat");
    stats.forEach((el, i) => {
      const sig = el.textContent.trim();
      if (!changed) {
        if (mStat[i] === undefined) {
          el.style.setProperty("--i", 0);
          kick(el, "ql-m-in", 700);
        } else if (mStat[i] !== sig) {
          kick(el.querySelector(".big") || el, "ql-m-upd", 600);
        }
      }
      mStat[i] = sig;
    });
    mStat.length = stats.length;
  }

  if (mb) {
    new MutationObserver(mission).observe(mb, { childList: true, subtree: true });
    mission();
  }

  let cmSig = null;
  function card() {
    const sig = cm.textContent.trim();
    if (cmSig !== null && sig && sig !== cmSig) kick(cm, "ql-m-fade", 500);
    cmSig = sig;
  }
  if (cm) {
    new MutationObserver(card).observe(cm, { childList: true, subtree: true });
    card();
  }

  let gPrev = new Set();
  function gloss() {
    const now = new Set();
    let n = 0;
    qa(gl, "article").forEach((a) => {
      const k = a.textContent.trim();
      now.add(k);
      if (!gPrev.has(k)) {
        a.style.setProperty("--i", Math.min(n++, 8));
        a.classList.add("ql-g-in");
      }
    });
    gPrev = now;
  }
  if (gl) {
    new MutationObserver(gloss).observe(gl, { childList: true });
    gloss();
  }

  let dKey = null;
  function animateDecomp() {
    const els = qa(dout, ".chain span,.mx");
    if (!els.length) return;
    const key = dg ? dg.value : "";
    if (key === dKey) return;
    dKey = key;
    els.forEach((el, n) => {
      el.style.setProperty("--i", Math.min(n, 10));
      el.classList.add("ql-d-in");
    });
  }
  if (dout) {
    new MutationObserver(animateDecomp).observe(dout, { childList: true, subtree: true });
    animateDecomp();
  }
})();