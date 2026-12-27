// The Sahig home: one procedural Three.js scene, driven by a single number.
// progress 0 = blueprint, 1 = framed, 2 = walls up and level, 3 = floors laid, 4 = finished,
// 5 = kitchen close-up, 6 = bathroom close-up, 7 = choose finishes.
import * as THREE from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const W = 13, D = 8, H = 2.7;                      // home size in metres
const PX = 1.5, PZ = -1.1, LOW = 1.05;             // inner walls: great room | bath / bedroom, and their cut height
const X0 = -W / 2, Z0 = -D / 2;
const WINS = [{ x0: -3.6, x1: 0.2, y0: 0.95, y1: 2.3 }, { x0: 4.5, x1: 6.1, y0: 1.35, y1: 2.3 }];
const COPPER = 0xc79a4b, BLUE = 0x1a1b17;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t);
const outCubic = t => 1 - Math.pow(1 - t, 3);
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

/* ---------- textures, painted on a canvas so nothing is downloaded ---------- */
function paint(w, h, draw, colour = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const grain = () => paint(1024, 512, (g, w, h) => {
  const r = rng(7);
  g.fillStyle = '#f4f0ea'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 620; i++) {
    const y = r() * h, a = 1 + r() * 5, f = 1 + Math.floor(r() * 2), ph = r() * 6.3;
    g.strokeStyle = `rgba(${60 + r() * 50},${36 + r() * 30},${18 + r() * 20},${0.03 + r() * 0.13})`;
    g.lineWidth = 0.5 + r() * 2.2; g.beginPath();
    for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / w * 6.283 * f + ph) * a);
    g.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const x = r() * w, y = r() * h;
    for (let k = 5; k > 0; k--) {
      g.strokeStyle = `rgba(80,48,24,${0.05 + 0.03 * (5 - k)})`; g.lineWidth = 1.4;
      g.beginPath(); g.ellipse(x, y, k * 9, k * 2.6, 0, 0, 7); g.stroke();
    }
  }
});
const stone = () => paint(1024, 1024, (g, w, h) => {
  const r = rng(21);
  g.fillStyle = '#efeeeb'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    let x = r() * w, y = r() * h, a = 0.7 + r() * 0.5;
    g.strokeStyle = `rgba(110,116,126,${0.05 + r() * 0.2})`; g.lineWidth = 0.6 + r() * 3.2;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 22; k++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * 26; y += Math.sin(a) * 26; g.lineTo(x, y); }
    g.stroke();
  }
});
/* ---------- floor layouts: each returns pieces {x,z,l,w,rot,order} ---------- */
function strips(width, len, seed) {
  const r = rng(seed), out = [], rows = Math.ceil(D / width);
  for (let i = 0; i < rows; i++) {
    const z = Z0 + (i + 0.5) * width, w = Math.min(width, Z0 + D - (z - width / 2));
    let x = X0 - r() * len * 0.8;
    while (x < -X0) {
      const a = Math.max(x, X0), b = Math.min(x + len, -X0);
      if (b - a > 0.02 && w > 0.02) out.push({ x: (a + b) / 2, z: z - (width - w) / 2, l: b - a, w, rot: 0, order: i / rows * 0.82 + (a - X0) / W * 0.18 });
      x += len;
    }
  }
  return out;
}
function herringbone(w, n) {
  const l = w * n, out = [], c = Math.SQRT1_2, R = 8;
  const add = (u, v, rot) => {
    const x = (u - v) * c, z = (u + v) * c;
    if (Math.abs(x) < W / 2 + l * 0.6 && Math.abs(z) < D / 2 + l * 0.6)
      out.push({ x, z, l, w, rot, order: clamp((z - Z0) / D) * 0.8 + clamp((x - X0) / W) * 0.2 });
  };
  const m = Math.ceil(R * 2 / w);
  for (let k = -m; k <= m; k++) for (let j = -14; j <= 14; j++) {
    const o = j * 2 * n;
    add((k + o + n / 2) * w, (k + 0.5) * w, -Math.PI / 4);
    add((k + n + 0.5 + o) * w, (k + 1 - n / 2) * w, Math.PI / 4);
  }
  return out;
}
function grid(sx, sz) {
  const out = [], nx = Math.round(W / sx), nz = Math.round(D / sz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
    out.push({ x: X0 + (i + 0.5) * sx, z: Z0 + (j + 0.5) * sz, l: sx, w: sz, rot: 0, order: (i / nx + j / nz) / 2 });
  return out;
}
const FLOORS = {
  hardwood: { pieces: () => herringbone(0.16, 5), gap: 0.004, tex: 'grain', scale: [2.2, 0.6], tones: [0xb58c62, 0xab8158, 0xc09970, 0xa1784f, 0xb38a60], rough: 0.42 },
  laminate: { pieces: () => strips(0.19, 1.25, 31), gap: 0.005, tex: 'grain', scale: [2.2, 0.6], tones: [0xd9c3a1, 0xd1b995, 0xe0cdaf, 0xcbb28c], rough: 0.5 },
  lvp: { pieces: () => strips(0.24, 1.6, 77), gap: 0.005, tex: 'grain', scale: [2.4, 0.8], tones: [0x9c8f82, 0x90847a, 0xa89b8d, 0x877b71], rough: 0.6 },
  tile: { pieces: () => grid(1, 0.5), gap: 0.014, tex: 'stone', scale: [2, 2], tones: [0xb9bdc0, 0xafb4b8, 0xc3c6c8], rough: 0.2 },
};

export function createRoom(canvas, { reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;           // shadows are redrawn only while something moves
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.5, 80);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  pm.dispose();

  const sun = new THREE.DirectionalLight(0xfff1dd, 2.9);
  sun.position.set(8, 12, 7.5); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -9.5, right: 9.5, top: 8, bottom: -8, near: 1, far: 32 });
  scene.add(sun, new THREE.HemisphereLight(0xdfeaff, 0xb49a80, 0.7));
  const lamp = new THREE.PointLight(0xffb673, 0, 7, 1.8); lamp.position.set(-4.1, 1.55, -1.4); scene.add(lamp);
  const bathLamp = new THREE.PointLight(0xffd9ae, 0, 5, 1.8); bathLamp.position.set(3.1, 1.9, -3.2); scene.add(bathLamp);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.2 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.3; ground.receiveShadow = true; scene.add(ground);

  const mat = (color, roughness = 0.8, more) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const M = {
    stud: mat(0xe0b981, 0.85), ply: mat(0xd0a56b, 0.9), joist: mat(0xc99b60, 0.9), wall: mat(0xf4f2ed, 0.95), trim: mat(0xffffff, 0.6),
    level: mat(0xaeb2b5, 0.55), cab: mat(0x30363d, 0.5), top: mat(0xf4f3f0, 0.22), copper: mat(COPPER, 0.28, { metalness: 0.85 }),
    leather: mat(0xad6236, 0.55), leatherD: mat(0x99532c, 0.6), dark: mat(0x23282f, 0.5), rug: mat(0xe9e4da, 1), pot: mat(0xe4e0d8, 0.8),
    leaf: mat(0x3f7048, 0.7, { side: THREE.DoubleSide }), wood: mat(0x8a5a35, 0.55), steel: mat(0xc3c8cc, 0.3, { metalness: 0.8 }),
    tile0: mat(0x9aa6b1, 0.3), tile1: mat(0x909da9, 0.3), tile2: mat(0xa5b0ba, 0.3),
    linen: mat(0xf3f0ea, 0.95), throw: mat(0x6f6a5c, 0.95), porcelain: mat(0xffffff, 0.12), mirror: new THREE.MeshBasicMaterial({ color: 0xc4d6e4 }), splash: mat(0xa39d8e, 0.3),
    clear: new THREE.MeshStandardMaterial({ color: 0xd5e6f2, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false }),
    glow: mat(0xffe2b8, 0.6, { emissive: 0xffb763, emissiveIntensity: 0 }),
    glass: new THREE.MeshBasicMaterial({ map: paint(4, 128, (g, w, h) => { const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#9cc4ea'); s.addColorStop(0.75, '#e3eff8'); s.addColorStop(1, '#f6f3ea'); g.fillStyle = s; g.fillRect(0, 0, w, h); }), toneMapped: false })
  };
  const unit = new THREE.BoxGeometry(1, 1, 1);

  /* ---------- parts that move: each has a window [from, to] on the timeline ---------- */
  const parts = [];
  const wires = [];
  const wireMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  const wireClip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  wireMat.clippingPlanes = [wireClip];
  function wire(geo, obj) {
    const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), wireMat);
    obj.updateWorldMatrix(true, false); l.matrixAutoUpdate = false; l.matrix.copy(obj.matrixWorld);
    wires.push(l); scene.add(l);
  }
  function track(obj, from, to, style, lift = 1.6) {
    parts.push({ obj, from, to, style, lift, y: obj.position.y, s: obj.scale.clone() });
    return obj;
  }
  function box(material, w, h, d, x, y, z, parent = scene) {
    const m = new THREE.Mesh(unit, material); m.scale.set(w, h, d); m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  }
  function soft(material, w, h, d, x, y, z, r = 0.06, parent = scene) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), material); m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true; m.userData.wire = new THREE.BoxGeometry(w, h, d); parent.add(m); return m;
  }
  function round(material, r1, r2, h, x, y, z, parent = scene, seg = 28) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), material); m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  }

  // joists and rim
  for (let i = 0; i <= 32; i++) { const x = X0 + i * W / 32; track(box(M.joist, 0.05, 0.22, D, x, -0.17, 0), 0.02 + i * 0.008, 0.3 + i * 0.008, 'rise'); }
  for (const z of [Z0, -Z0]) track(box(M.joist, W + 0.05, 0.22, 0.05, 0, -0.17, z), 0, 0.3, 'rise');

  // wall framing: studs grow out of the bottom plate, left to right
  const T = 0.1, zb = Z0 - T / 2 - 0.02, xl = X0 - T / 2 - 0.02;
  const inner = [];                                // studs that end up hidden behind drywall
  const stud = (x, z, y0, y1, k, w = 0.045, d = T) => {
    const m = track(box(M.stud, w, y1 - y0, d, x, (y0 + y1) / 2, z), 0.22 + k * 0.42, 0.5 + k * 0.42, 'grow'); m.userData.base = y0;
    if (w !== 0.09 && x < -X0 - 0.1 && z < -Z0 - 0.1) inner.push(m);
  };
  const nb = Math.round(W / 0.4);
  for (let i = 0; i <= nb; i++) {
    const x = X0 + i * W / nb, w = WINS.find(q => x > q.x0 && x < q.x1);
    if (w) { stud(x, zb, 0.04, w.y0 - 0.04, i / nb); stud(x, zb, w.y1 + 0.16, H - 0.04, i / nb); }
    else stud(x, zb, 0.04, H - 0.04, i / nb);
  }
  for (const w of WINS) for (const x of [w.x0, w.x1]) stud(x, zb, 0.04, H - 0.04, 0.5, 0.09);
  for (let i = 0; i <= 20; i++) stud(xl, Z0 + i * D / 20, 0.04, H - 0.04, 1 - i / 20, T, 0.045);
  const plate = (w, d, x, y, z, a) => track(box(M.stud, w, 0.045, d, x, y, z), a, a + 0.25, 'drop', 0.8);
  plate(W + 0.2, T, -0.05, 0.02, zb, 0.18); plate(T, D, xl, 0.02, 0, 0.18);
  plate(W + 0.2, T, -0.05, H - 0.02, zb, 0.72); plate(T, D, xl, H - 0.02, 0, 0.72);
  for (const w of WINS) for (const [h, y] of [[0.16, w.y1 + 0.08], [0.045, w.y0 - 0.02]]) track(box(M.stud, w.x1 - w.x0, h, T, (w.x0 + w.x1) / 2, y, zb), 0.68, 0.92, 'drop', 0.8);

  // inner walls: framed full height, then lowered so you can see into every room
  const DOORS = { x: [2.0, 2.9], z: [2.3, 3.3] };
  const innerRuns = [['z', Z0, DOORS.z[0]], ['z', DOORS.z[1], -Z0], ['x', PX, DOORS.x[0]], ['x', DOORS.x[1], -X0]];
  for (const [axis, a, b] of innerRuns) {
    const n = Math.max(1, Math.round((b - a) / 0.4));
    for (let i = 0; i <= n; i++) {
      const v = a + (b - a) * i / n, m = axis === 'z' ? box(M.stud, T, H - 0.04, 0.045, PX, H / 2, v) : box(M.stud, 0.045, H - 0.04, T, v, H / 2, PZ);
      track(m, 0.4 + i / n * 0.3, 0.68 + i / n * 0.3, 'grow'); m.userData.base = 0.02; m.userData.lower = (LOW - 0.03) / (H - 0.04); inner.push(m);
    }
    const w = axis === 'z' ? box(M.wall, 0.13, LOW, b - a, PX, LOW / 2, (a + b) / 2) : box(M.wall, b - a, LOW, 0.13, (a + b) / 2, LOW / 2, PZ);
    track(w, 1.55, 1.8, 'grow'); w.userData.base = 0;
    const cap = axis === 'z' ? box(M.trim, 0.17, 0.035, b - a + 0.04, PX, LOW + 0.017, (a + b) / 2) : box(M.trim, b - a + 0.04, 0.035, 0.17, (a + b) / 2, LOW + 0.017, PZ);
    track(cap, 1.76, 1.92, 'drop', 0.3);
  }

  // plywood sheets, then drywall, then levelling compound flowing across
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    const a = 1.02 + (i + j) * 0.035;
    track(box(M.ply, W / 6 - 0.012, 0.035, D / 4 - 0.012, X0 + (i + 0.5) * W / 6, -0.04, Z0 + (j + 0.5) * D / 4), a, a + 0.24, 'drop', 1.4);
  }
  const wall = (w, h, d, x, y, z, a) => track(box(M.wall, w, h, d, x, y, z), a, a + 0.3, 'grow').userData.base = y - h / 2;
  const zi = Z0 - 0.01, xi = X0 - 0.01;
  { let from = X0;                                 // back wall, with an opening left for each window
    for (const w of WINS) {
      const c = (w.x0 + w.x1) / 2, ww = w.x1 - w.x0;
      wall(w.x0 - from, H, 0.025, (from + w.x0) / 2, H / 2, zi, 1.3); wall(ww, w.y0, 0.025, c, w.y0 / 2, zi, 1.34); wall(ww, H - w.y1, 0.025, c, (H + w.y1) / 2, zi, 1.46); from = w.x1;
    }
    wall(-X0 - from, H, 0.025, (from - X0) / 2, H / 2, zi, 1.4); }
  wall(0.025, H, D, xi, H / 2, 0, 1.24);
  const level = box(M.level, W, 0.024, D, 0, -0.012, 0); level.castShadow = false;

  // a slim edge strip hides the cut ends of the floor on the two open sides
  track(box(M.joist, W + 0.1, 0.1, 0.05, 0.025, -0.012, -Z0 + 0.025), 1.9, 2, 'drop', 0.2); track(box(M.joist, 0.05, 0.1, D, -X0 + 0.025, -0.012, 0), 1.9, 2, 'drop', 0.2);

  // trim and window
  const finish = (o, a, lift = 0.5) => track(o, a, a + 0.28, 'drop', lift);
  finish(box(M.trim, W, 0.11, 0.025, 0, 0.09, Z0 + 0.012), 3.0); finish(box(M.trim, 0.025, 0.11, D, X0 + 0.012, 0.09, 0), 3.0);
  const group = (x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g); return g; };
  for (const w of WINS) {
    const g = group(), c = (w.x0 + w.x1) / 2, ww = w.x1 - w.x0, h = w.y1 - w.y0, m = (w.y0 + w.y1) / 2;
    const bars = [[ww + 0.16, 0.08, c, w.y1 + 0.03], [ww + 0.24, 0.06, c, w.y0 - 0.02], [0.08, h, w.x0, m], [0.08, h, w.x1, m]];
    for (let k = 1, n = Math.round(ww / 1.3); k < n; k++) bars.push([0.05, h, w.x0 + ww * k / n, m]);
    for (const [bw, bh, x, y] of bars) box(M.dark, bw, bh, 0.14, x, y, Z0 - 0.02, g);
    box(M.glass, ww, h, 0.01, c, m, Z0 - 0.05, g).castShadow = false;
    track(g, 2.55, 2.8, 'drop', 0.7);
  }
  const legs = (m, g, x, z, h, r = 0.022) => { for (const a of [-x, x]) for (const b of [-z, z]) round(m, r, r * 0.8, h, a, h / 2, b, g, 10); };

  /* kitchen: wall run, tall units, shelves, island with stools */
  const kit = group(), kx = X0 + 0.34, kz = -1.5;
  for (let i = 0; i < 5; i++) {
    const z = kz - 1.44 + i * 0.72;
    box(M.cab, 0.58, 0.78, 0.7, kx, 0.5, z, kit); soft(M.cab, 0.03, 0.7, 0.66, kx + 0.3, 0.5, z, 0.012, kit); box(M.copper, 0.02, 0.018, 0.26, kx + 0.335, 0.78, z, kit);
  }
  box(M.dark, 0.5, 0.1, 3.58, kx - 0.03, 0.07, kz, kit); soft(M.top, 0.68, 0.05, 3.66, kx + 0.02, 0.92, kz, 0.015, kit); box(M.top, 0.02, 0.5, 3.6, X0 + 0.02, 1.19, kz, kit);
  box(M.dark, 0.44, 0.012, 0.62, kx, 0.95, kz + 0.72, kit); box(M.steel, 0.03, 0.5, 0.6, kx + 0.32, 0.5, kz + 0.72, kit);
  for (const [a, b] of [[-0.1, -0.15], [0.1, -0.15], [-0.1, 0.15], [0.1, 0.15]]) round(M.steel, 0.07, 0.07, 0.008, kx + a, 0.96, kz + 0.72 + b, kit, 24);
  box(M.steel, 0.36, 0.012, 0.56, kx, 0.95, kz - 0.72, kit); round(M.copper, 0.014, 0.014, 0.34, kx - 0.2, 1.11, kz - 0.72, kit, 12);
  { const t = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.013, 10, 24, Math.PI), M.copper); t.position.set(kx - 0.11, 1.28, kz - 0.72); t.castShadow = true; kit.add(t); }
  for (const z of [kz + 2.13, kz + 2.75]) { box(M.cab, 0.6, 2.15, 0.6, kx, 1.11, z, kit); soft(M.cab, 0.03, 2.06, 0.56, kx + 0.31, 1.11, z, 0.012, kit); box(M.copper, 0.02, 0.5, 0.018, kx + 0.345, 1.15, z + (z > kz + 2.4 ? -0.2 : 0.2), kit); }
  track(kit, 3.05, 3.4, 'drop', 1.4);
  const shelf = group();
  for (const y of [1.62, 2.02]) box(M.wood, 0.26, 0.04, 2.2, X0 + 0.14, y, kz - 0.6, shelf);
  { const r = rng(3); for (const y of [1.64, 2.04]) for (let i = 0; i < 7; i++) { const h = 0.09 + r() * 0.13; round([M.top, M.pot, M.copper, M.throw][Math.floor(r() * 4)], 0.045, 0.04, h, X0 + 0.15, y + h / 2, kz - 1.55 + i * 0.3 + r() * 0.05, shelf, 18); } }
  soft(M.steel, 0.42, 0.34, 0.66, X0 + 0.22, 1.86, kz + 0.98, 0.02, shelf); box(M.steel, 0.2, 0.5, 0.24, X0 + 0.12, 2.28, kz + 0.98, shelf);
  track(shelf, 3.2, 3.5, 'drop', 0.8);
  const isl = group(-4.1, 0, -1.4);
  box(M.cab, 0.72, 0.82, 1.9, -0.08, 0.45, 0, isl); for (const z of [-0.63, 0, 0.63]) soft(M.cab, 0.03, 0.72, 0.58, 0.29, 0.47, z, 0.012, isl);
  soft(M.top, 1.08, 0.06, 2.2, 0.06, 0.91, 0, 0.018, isl); box(M.top, 1.0, 0.86, 0.05, 0.06, 0.46, 1.07, isl); box(M.top, 1.0, 0.86, 0.05, 0.06, 0.46, -1.07, isl);
  round(M.pot, 0.17, 0.1, 0.09, 0, 0.985, 0.35, isl); { const r = rng(4); for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), M.copper); b.position.set((r() - 0.5) * 0.17, 1.045 + r() * 0.03, 0.35 + (r() - 0.5) * 0.17); isl.add(b); } }
  soft(M.wood, 0.3, 0.025, 0.42, 0.02, 0.955, -0.45, 0.01, isl);
  for (const z of [-0.68, 0, 0.68]) { round(M.leather, 0.18, 0.18, 0.06, 0.82, 0.68, z, isl); for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.785; round(M.dark, 0.013, 0.013, 0.65, 0.82 + Math.cos(a) * 0.13, 0.35, z + Math.sin(a) * 0.13, isl, 8); } }
  track(isl, 3.12, 3.46, 'drop', 1.4);
  const pend = group(-4.1, 0, -1.4);                // hung from a slim rail fixed to the left wall
  box(M.dark, 0.03, 0.03, 2, 0, H + 0.03, 0, pend); box(M.dark, 2.4, 0.03, 0.03, -1.2, H + 0.03, 0, pend);
  for (const z of [-0.7, 0, 0.7]) { round(M.dark, 0.006, 0.006, 0.86, 0, H - 0.4, z, pend, 6); round(M.copper, 0.05, 0.19, 0.19, 0, 1.8, z, pend); round(M.glow, 0.155, 0.155, 0.012, 0, 1.702, z, pend).castShadow = false; }
  track(pend, 3.45, 3.8, 'drop', 0.9);

  /* living and dining */
  const RUGS = [[-3.3, -0.1, -3.05, -0.75], [3.0, 5.9, 0.0, 3.2]];
  for (const r of RUGS) { const g = soft(M.rug, r[1] - r[0], 0.03, r[3] - r[2], (r[0] + r[1]) / 2, 0.055, (r[2] + r[3]) / 2, 0.012); g.castShadow = false; track(g, 3.12, 3.36, 'drop', 0.8); }
  const sofa = group(-1.7, 0.03, -3.3);
  soft(M.leatherD, 2.7, 0.26, 0.95, 0, 0.27, 0, 0.06, sofa); soft(M.leather, 2.7, 0.55, 0.24, 0, 0.6, -0.36, 0.09, sofa);
  for (const k of [-1, 1]) { soft(M.leather, 0.22, 0.42, 0.95, k * 1.26, 0.45, 0, 0.08, sofa); soft(M.leather, 1.13, 0.18, 0.72, k * 0.57, 0.47, 0.1, 0.07, sofa); soft(M.leather, 1.08, 0.4, 0.18, k * 0.57, 0.72, -0.2, 0.08, sofa); }
  { const c = soft(M.throw, 0.42, 0.42, 0.14, -0.86, 0.74, -0.04, 0.06, sofa); c.rotation.set(-0.25, 0.2, 0.1); const e = soft(M.rug, 0.4, 0.4, 0.14, 0.9, 0.73, -0.04, 0.06, sofa); e.rotation.set(-0.25, -0.25, -0.08); }
  legs(M.wood, sofa, 1.2, 0.36, 0.15); track(sofa, 3.2, 3.55, 'drop', 1.5);
  const table = group(-1.7, 0.07, -1.85);
  round(M.wood, 0.48, 0.48, 0.05, 0, 0.36, 0, table, 48); round(M.dark, 0.2, 0.26, 0.34, 0, 0.17, 0, table); soft(M.top, 0.3, 0.035, 0.22, -0.1, 0.403, 0.04, 0.01, table); round(M.copper, 0.05, 0.06, 0.12, 0.2, 0.445, -0.08, table);
  track(table, 3.35, 3.65, 'drop', 1.4);
  const dine = group(-2.5, 0.034, 2.1);
  soft(M.wood, 2.3, 0.06, 1.0, 0, 0.74, 0, 0.02, dine); for (const x of [-0.85, 0.85]) box(M.wood, 0.07, 0.72, 0.8, x, 0.36, 0, dine);
  round(M.pot, 0.07, 0.09, 0.2, 0, 0.87, 0, dine); round(M.top, 0.13, 0.13, 0.015, -0.6, 0.778, 0.28, dine); round(M.top, 0.13, 0.13, 0.015, 0.6, 0.778, 0.28, dine); round(M.top, 0.13, 0.13, 0.015, -0.6, 0.778, -0.28, dine); round(M.top, 0.13, 0.13, 0.015, 0.6, 0.778, -0.28, dine);
  for (const x of [-0.6, 0.6]) for (const k of [-1, 1]) { const c = new THREE.Group(); c.position.set(x, 0, k * 0.72); dine.add(c); soft(M.throw, 0.46, 0.06, 0.44, 0, 0.46, 0, 0.025, c); soft(M.throw, 0.46, 0.4, 0.05, 0, 0.7, k * 0.21, 0.022, c); legs(M.dark, c, 0.19, 0.18, 0.44, 0.014); }
  track(dine, 3.3, 3.65, 'drop', 1.4);
  function plant(x, z, size, seed, from) {
    const g = group(x, 0.03, z), r = rng(seed), q = new THREE.Shape(); round(M.pot, 0.24, 0.18, 0.42, 0, 0.21, 0, g);
    q.moveTo(0, 0); q.quadraticCurveTo(0.13, 0.22, 0, 0.62); q.quadraticCurveTo(-0.13, 0.22, 0, 0);
    const geo = new THREE.ShapeGeometry(q, 10), p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.66 * p.getY(i) ** 2); geo.computeVertexNormals();
    for (let i = 0; i < 22; i++) { const l = new THREE.Mesh(geo, M.leaf), t = i / 22; l.position.set(0, 0.42 + t * 0.6, 0); l.rotation.order = 'YXZ'; l.rotation.set(0.95 - t * 0.7, i * 2.4, (r() - 0.5) * 0.3); l.scale.setScalar(0.85 + r() * 0.4); l.castShadow = true; g.add(l); }
    round(M.wood, 0.018, 0.024, 0.75, 0, 0.72, 0, g, 8); g.scale.setScalar(size); track(g, from, from + 0.3, 'drop', 1.3);
  }
  plant(0.85, -3.4, 1, 9, 3.4); plant(5.95, 3.4, 0.85, 12, 3.5);
  const art = group();
  box(M.wood, 0.78, 1.0, 0.035, -4.6, 1.62, Z0 + 0.03, art); box(M.trim, 0.7, 0.92, 0.01, -4.6, 1.62, Z0 + 0.05, art); box(M.throw, 0.42, 0.3, 0.006, -4.6, 1.49, Z0 + 0.057, art);
  { const c = round(M.copper, 0.13, 0.13, 0.006, -4.57, 1.8, Z0 + 0.057, art, 40); c.rotation.x = Math.PI / 2; }
  track(art, 3.4, 3.7, 'drop', 0.5);

  /* bathroom: double vanity, round mirrors, freestanding tub, glass shower screen, toilet */
  track(box(M.splash, -X0 - PX - 0.08, 1.2, 0.02, (PX - X0) / 2 + 0.03, 0.66, Z0 + 0.012), 2.7, 2.95, 'drop', 0.6);
  const van = group(2.75, 0.05, Z0 + 0.3);
  soft(M.wood, 1.7, 0.42, 0.5, 0, 0.6, 0, 0.015, van); box(M.dark, 1.62, 0.012, 0.01, 0, 0.6, 0.255, van); soft(M.top, 1.76, 0.05, 0.55, 0, 0.84, 0, 0.015, van);
  for (const x of [-0.42, 0.42]) {
    round(M.porcelain, 0.2, 0.15, 0.12, x, 0.925, 0.03, van, 36); round(M.copper, 0.012, 0.012, 0.24, x, 0.98, -0.2, van, 10); box(M.copper, 0.02, 0.016, 0.14, x, 1.1, -0.14, van);
    const f = round(M.copper, 0.31, 0.31, 0.03, x, 1.6, -0.27, van, 48), g = round(M.mirror, 0.285, 0.285, 0.034, x, 1.6, -0.268, van, 48); f.rotation.x = g.rotation.x = Math.PI / 2;
  }
  track(van, 3.15, 3.5, 'drop', 1.2);
  const tub = group(5.25, 0.055, Z0 + 0.62);
  { const pts = [[0.02, 0.03], [0.6, 0.03], [0.68, 0.1], [0.76, 0.56], [0.79, 0.6], [0.75, 0.6], [0.7, 0.54], [0.62, 0.16], [0.02, 0.13]].map(a => new THREE.Vector2(...a)), m = new THREE.Mesh(new THREE.LatheGeometry(pts, 56), M.porcelain); m.scale.z = 0.54; m.castShadow = m.receiveShadow = true; tub.add(m); }
  round(M.copper, 0.018, 0.018, 0.95, -0.35, 0.475, -0.48, tub, 12); box(M.copper, 0.03, 0.03, 0.24, -0.35, 0.94, -0.37, tub);
  track(tub, 3.25, 3.6, 'drop', 1.4);
  const wc = group(4.0, 0.055, Z0 + 0.42);
  { soft(M.porcelain, 0.42, 0.42, 0.18, 0, 0.6, -0.27, 0.04, wc); const b = round(M.porcelain, 0.2, 0.13, 0.4, 0, 0.2, 0.05, wc, 36), l = round(M.porcelain, 0.215, 0.215, 0.035, 0, 0.42, 0.05, wc, 36); b.scale.z = l.scale.z = 1.3; }
  track(wc, 3.3, 3.62, 'drop', 1.2);
  const mat2 = soft(M.throw, 1.1, 0.025, 0.6, 2.75, 0.07, Z0 + 1.05, 0.01); mat2.castShadow = false; track(mat2, 3.4, 3.6, 'drop', 0.6);

  /* bedroom: bed with its head on the inner wall */
  const bed = group(PX + 1.25, 0.034, 1.2);
  soft(M.wood, 2.1, 0.24, 1.75, 0, 0.22, 0, 0.03, bed); soft(M.wood, 0.08, 1.0, 1.95, -1.07, 0.55, 0, 0.03, bed); soft(M.linen, 2.0, 0.24, 1.65, 0.02, 0.44, 0, 0.08, bed);
  soft(M.throw, 0.95, 0.27, 1.72, 0.56, 0.445, 0, 0.08, bed); for (const z of [-0.4, 0.4]) { const c = soft(M.trim, 0.42, 0.15, 0.64, -0.74, 0.62, z, 0.07, bed); c.rotation.z = 0.25; }
  track(bed, 3.25, 3.6, 'drop', 1.4);
  { const n = group(PX + 0.33, 0.034, -0.05); soft(M.wood, 0.42, 0.45, 0.42, 0, 0.24, 0, 0.02, n); round(M.copper, 0.06, 0.08, 0.14, 0, 0.53, 0, n); round(M.glow, 0.09, 0.14, 0.2, 0, 0.7, 0, n); track(n, 3.45, 3.75, 'drop', 1); }
  const dress = group(4.9, 0.034, PZ + 0.32);
  soft(M.wood, 1.6, 0.72, 0.46, 0, 0.42, 0, 0.02, dress); for (const x of [-0.4, 0.4]) for (const y of [0.27, 0.57]) { box(M.leatherD, 0.74, 0.27, 0.012, x, y, 0.235, dress); box(M.copper, 0.2, 0.016, 0.02, x, y + 0.07, 0.247, dress); }
  round(M.pot, 0.08, 0.1, 0.24, 0.5, 0.9, 0, dress); track(dress, 3.35, 3.65, 'drop', 1.2);

  /* ---------- blueprint: the edges of everything above, plus plan lines ---------- */
  scene.updateMatrixWorld(true);
  const skip = new Set([ground, level]);
  scene.traverse(o => { if (o.isMesh && !skip.has(o) && o.material !== M.joist && o.material !== M.stud && o.material !== M.ply && o.material !== M.leaf) wires.push(o); });
  const src = wires.splice(0); src.forEach(o => wire(o.userData.wire || o.geometry, o));
  {
    const p = [], y = -0.05, L = (x1, z1, x2, z2) => p.push(x1, y, z1, x2, y, z2), g = 0.7, a = 0.08;
    L(X0, Z0, -X0, Z0); L(-X0, Z0, -X0, -Z0); L(-X0, -Z0, X0, -Z0); L(X0, -Z0, X0, Z0);
    L(X0, -Z0 + g, -X0, -Z0 + g); L(-X0 + g, Z0, -X0 + g, -Z0);
    for (const x of [X0, PX, -X0]) { L(x, -Z0 + 0.12, x, -Z0 + g + 0.18); L(x - a, -Z0 + g + a, x + a, -Z0 + g - a); }
    for (const z of [Z0, PZ, -Z0]) { L(-X0 + 0.12, z, -X0 + g + 0.18, z); L(-X0 + g - a, z + a, -X0 + g + a, z - a); }
    let q = null; for (let i = 0; i <= 24; i++) { const t = i / 24 * Math.PI / 2, c = [PX + Math.sin(t), DOORS.z[0] + Math.cos(t)]; if (q) L(q[0], q[1], c[0], c[1]); q = c; }
    L(PX, DOORS.z[0], PX + 1, DOORS.z[0]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const l = new THREE.LineSegments(geo, wireMat); wires.push(l); scene.add(l);
  }

  /* ---------- floors ---------- */
  const tex = {}, makers = { grain, stone };
  const clip = [new THREE.Plane(new THREE.Vector3(1, 0, 0), W / 2), new THREE.Plane(new THREE.Vector3(-1, 0, 0), W / 2), new THREE.Plane(new THREE.Vector3(0, 0, 1), D / 2), new THREE.Plane(new THREE.Vector3(0, 0, -1), D / 2)];
  const cache = {};
  function floor(name) {
    if (cache[name]) return cache[name];
    const f = FLOORS[name], ps = f.pieces(), r = rng(name.length * 97 + 13);
    tex[f.tex] ??= makers[f.tex]();
    const m = new THREE.MeshPhysicalMaterial({ map: tex[f.tex], roughness: f.rough, clippingPlanes: clip, clipShadows: true });
    m.onBeforeCompile = s => {
      s.vertexShader = 'attribute vec4 aUv;\n' + s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vMapUv = uv * aUv.zw + aUv.xy;`);
    };
    const mesh = new THREE.InstancedMesh(unit.clone(), m, ps.length), uv = new Float32Array(ps.length * 4), col = new THREE.Color();
    ps.forEach((p, i) => {
      const [sx, sz] = f.scale;
      uv.set([r(), r(), p.l / sx, p.w / sz], i * 4);
      col.setHex(f.tones[Math.floor(r() * f.tones.length)]).multiplyScalar(0.94 + r() * 0.12); mesh.setColorAt(i, col);
      p.tilt = (r() - 0.5) * 0.9;
    });
    mesh.geometry.setAttribute('aUv', new THREE.InstancedBufferAttribute(uv, 4));
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
    return (cache[name] = { mesh, ps, gap: f.gap, at: -1, base: 0 });
  }
  // the bathroom always keeps its tile, set on top of the subfloor
  for (let i = 0; i < 10; i++) for (let j = 0; j < 6; j++) {
    const w = (-X0 - PX) / 10, d = (PZ - Z0) / 6;
    const m = box(M['tile' + (i * 7 + j * 3) % 3], w - 0.012, 0.02, d - 0.012, PX + (i + 0.5) * w, 0.046, Z0 + (j + 0.5) * d); m.castShadow = false;
    track(m, 2.45 + (i + j) * 0.02, 2.65 + (i + j) * 0.02, 'drop', 1.2);
  }
  { const g = box(M.level, -X0 - PX, 0.01, PZ - Z0, (PX - X0) / 2, 0.038, (Z0 + PZ) / 2); g.castShadow = false; track(g, 2.4, 2.45, 'rise'); }
  const o = new THREE.Object3D(), TH = 0.034;
  const reach = q => q.rot ? (q.l + q.w) * 0.354 : q.l / 2;
  const underRug = q => RUGS.some(r => q.x - reach(q) > r[0] && q.x + reach(q) < r[1] && q.z - (q.rot ? reach(q) : q.w / 2) > r[2] && q.z + (q.rot ? reach(q) : q.w / 2) < r[3]);
  function lay(f, t, base) {                       // t 0..1: pieces drop in laying order
    const rugged = state.p > 3.4;                  // boards fully covered by the rug are skipped
    if (f.at === t && f.base === base && f.rugged === rugged) return; f.at = t; f.base = base; f.rugged = rugged;
    f.mesh.visible = t > 0; if (!f.mesh.visible) return;
    f.ps.forEach((p, i) => {
      const k = clamp((t * 1.28 - p.order) / 0.28), e = outCubic(k);
      o.position.set(p.x, base + TH / 2 + (1 - e) * 1.5, p.z);
      o.rotation.set(p.tilt * (1 - e), p.rot + p.tilt * (1 - e), p.tilt * 0.6 * (1 - e));
      const s = k <= 0 || (rugged && underRug(p)) ? 0 : Math.min(1, 0.4 + e);
      o.scale.set((p.l - f.gap) * s, TH * (k > 0 ? 1 : 0), (p.w - f.gap) * s); o.updateMatrix(); f.mesh.setMatrixAt(i, o.matrix);
    });
    f.mesh.instanceMatrix.needsUpdate = true;
  }
  let current = floor('hardwood'), previous = null, swap = 1;

  /* ---------- camera ---------- */
  // azimuth, elevation, half-height in metres (0 = fit the whole home), look-at x, y, z, sideways shift
  const views = [[42, 34, 0, 0, 0.2, 0, 0.13], [33, 28, 0, 0, 0.3, 0, 0.1], [42, 40, 0, 0, 0, 0, 0.1], [37, 32, 0, 0, 0, 0, 0.1], [41, 33, 0, 0, 0, 0, 0.1],
    [60, 21, 1.95, -5.0, 1.02, -1.5, 0.17], [22, 27, 1.85, 4.0, 0.85, -3.1, 0.17], [50, 30, 3.3, -3.2, 0.5, -0.9, 0.17]];
  const LAST = views.length - 1;
  let size = { w: 1, h: 1, wide: true };
  const state = { p: 0, view: 0, px: 0, py: 0, intro: reduced ? 1 : 0 };
  function pose(i) {
    const v = [...views[i]], aspect = size.w / size.h;
    if (!size.wide) { v[1] += v[2] ? 4 : 12; if (!v[2]) v[0] += 6; }
    const az = v[0] * Math.PI / 180, el = v[1] * Math.PI / 180;
    if (!v[2]) {
      const halfW = W / 2 * Math.cos(az) + D / 2 * Math.sin(az), halfH = (W / 2 * Math.sin(az) + D / 2 * Math.cos(az)) * Math.sin(el) + H / 2 * Math.cos(el);
      v[2] = size.wide ? Math.max(halfH * 1.13, halfW / (aspect * 0.82)) : Math.max(halfW * 1.02 / aspect, halfH * 1.12 / 0.56);
    } else if (!size.wide) v[2] = Math.max(v[2] / 0.5, v[2] * 0.95 / aspect);
    return v;
  }
  function aim() {
    const i = clamp(Math.floor(state.view), 0, LAST - 1), t = smooth(clamp(state.view - i)), a = pose(i), b = pose(i + 1), v = a.map((x, k) => mix(x, b[k], t));
    const az = (v[0] + state.px * 4) * Math.PI / 180, el = (v[1] - state.py * 2.5) * Math.PI / 180;
    const dist = v[2] / Math.tan(camera.fov * Math.PI / 360);
    camera.position.set(v[3] + Math.sin(az) * Math.cos(el) * dist, v[4] + Math.sin(el) * dist, v[5] + Math.cos(az) * Math.cos(el) * dist);
    const { w, h } = size;
    if (size.wide) camera.setViewOffset(w, h, -w * v[6], 0, w, h); else camera.setViewOffset(w, h, 0, h * (0.2 - 0.07 * smooth(clamp(2.4 - Math.abs(state.view - 2.5)))), w, h);
    camera.near = Math.max(0.5, dist - 13); camera.far = dist + 24; camera.updateProjectionMatrix();   // tight range keeps phone depth buffers accurate
    camera.lookAt(v[3], v[4], v[5]);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    size = { w, h, wide: w > 860 };
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, size.wide ? 2 : 1.75)); renderer.setSize(w, h, false);
    camera.aspect = w / h;
  }

  /* ---------- one frame ---------- */
  let shadowAt = -1, shadowFloor = null;
  function draw() {
    const p = state.p;
    for (const a of parts) {
      const t = clamp((p - a.from) / (a.to - a.from)), e = outCubic(t), m = a.obj;
      m.visible = t > 0; if (!m.visible) continue;
      if (a.style === 'grow') { const h = a.s.y * Math.max(e, 0.001) * (m.userData.lower ? mix(1, m.userData.lower, smooth(clamp((p - 1.3) / 0.35))) : 1); m.scale.y = h; m.position.y = m.userData.base + h / 2; }
      else if (a.style === 'rise') { m.position.y = a.y; m.scale.set(a.s.x * e, a.s.y, a.s.z * e); }
      else { m.position.y = a.y + (1 - e) * a.lift; m.scale.copy(a.s).multiplyScalar(0.7 + 0.3 * e); }
    }
    if (p > 1.8) for (const m of inner) m.visible = false;
    const lv = smooth(clamp((p - 1.62) / 0.34)); level.visible = lv > 0; level.scale.x = Math.max(W * lv, 0.001); level.position.x = X0 + W * lv / 2;
    lay(current, previous ? swap : clamp((p - 2.05) / 0.9), 0);
    if (previous) lay(previous, 1, -0.012);
    const w = clamp(1 - (p - 0.35) / 0.6); wireMat.opacity = 0.85 * w; for (const l of wires) l.visible = w > 0;
    wireClip.constant = state.intro >= 1 ? 10 : -0.1 + smooth(state.intro) * 3.2;
    ground.material.opacity = 0.05 + 0.2 * clamp(p / 2);
    const on = smooth(clamp((p - 3.6) / 0.35)); lamp.intensity = on * 9; bathLamp.intensity = on * 4; M.glow.emissiveIntensity = on * 2.4;
    if (p !== shadowAt || previous || current !== shadowFloor) { renderer.shadowMap.needsUpdate = true; shadowAt = p; shadowFloor = previous ? null : current; }
    aim(); renderer.render(scene, camera);
  }
  resize();
  return {
    state, draw, resize, info: renderer.info, names: Object.keys(FLOORS),
    setCabinets(hex) { M.cab.color.set(hex); },
    setFloor(name) {
      if (cache[name] === current) return false;
      if (previous) { previous.mesh.visible = false; previous.at = -1; }
      previous = current; current = floor(name); current.at = -1; swap = reduced ? 1 : 0; return true;
    },
    // returns true while a floor change is still playing
    step(dt) {
      if (state.intro < 1) state.intro = Math.min(1, state.intro + dt / 2.2);
      if (previous) { swap = Math.min(1, swap + dt / 1.5); if (swap >= 1) { previous.mesh.visible = false; previous.at = -1; previous = null; current.at = -1; } }
      return state.intro < 1 || !!previous;
    }
  };
}
