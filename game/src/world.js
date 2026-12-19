'use strict';
/* Ember Island: heightfield terrain with snow peaks, a lake, a harbour town,
   runway 09, forests, clouds and the eight-ring course. All procedural. */

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const gauss = (x, z, cx, cz, r, h) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

const RUNWAY = { x: 0, z: 1150, length: 980, width: 96, heading: Math.PI / 2 };
const RINGS = [
  { x: 820,  y: 185, z: 1150, yaw: Math.PI / 2 },
  { x: 1420, y: 275, z: 620,  yaw: deg(38) },
  { x: 1120, y: 350, z: -120, yaw: deg(-18) },
  { x: 300,  y: 592, z: -700, yaw: deg(-72) },
  { x: -680, y: 395, z: -560, yaw: deg(-105) },
  { x: -1320, y: 285, z: 160, yaw: deg(-155) },
  { x: -780, y: 215, z: 760,  yaw: deg(128) },
  { x: -360, y: 150, z: 1150, yaw: Math.PI / 2 }
];

function terrainHeight(x, z) {
  const d = Math.hypot(x, z + 100);
  let h = 150 * Math.exp(-(d * d) / (2100 * 2100)) - 26;
  h += gauss(x, z, 150, -950, 620, 430);    /* main snow peak */
  h += gauss(x, z, -750, -800, 520, 340);   /* west peak */
  h += gauss(x, z, 950, -650, 480, 260);    /* east ridge */
  h += gauss(x, z, -1450, -250, 460, 190);
  h += gauss(x, z, 1550, 350, 520, 150);
  h += 14 * Math.sin(x * 0.004 + z * 0.0027) + 9 * Math.sin(x * 0.011 - z * 0.008);
  h -= gauss(x, z, 980, -60, 430, 150);     /* the lake basin */
  /* Flatten the airfield bench and the town shelf. */
  const flat = (cx, cz, rx, rz, target) => {
    const d = Math.max(Math.abs(x - cx) / rx, Math.abs(z - cz) / rz);
    const t = clamp((1.35 - d) / 0.6, 0, 1);
    const s = t * t * (3 - 2 * t);
    h = lerp(h, target, s);
  };
  flat(RUNWAY.x, RUNWAY.z, 1250, 360, 14);
  flat(-760, 780, 430, 360, 16);
  return h;
}

function terrainColor(h, slope, jitter) {
  if (h < 4) return hex('#e8d29a');
  if (h < 26) return hex(jitter > 0.5 ? '#63ad50' : '#5da84e');
  if (h < 120) return hex(jitter > 0.45 ? '#4a9648' : '#458f46');
  if (h < 215) return hex(slope > 0.55 ? '#7d7a6e' : '#35704a');
  if (h < 310) return hex(slope > 0.4 ? '#8b8578' : '#6f7d72');
  return hex('#f4f8ff');
}

function buildTerrain() {
  const b = new MeshBuilder(), size = 5800, n = 118, step = size / n, rand = seededRandom(77);
  const heights = [];
  for (let j = 0; j <= n; j++) { heights.push([]);
    for (let i = 0; i <= n; i++)
      heights[j].push(terrainHeight(-size / 2 + i * step, -size / 2 + j * step));
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x0 = -size / 2 + i * step, z0 = -size / 2 + j * step;
    const h00 = heights[j][i], h10 = heights[j][i + 1], h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
    const hAvg = (h00 + h10 + h01 + h11) / 4;
    const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
    const col = terrainColor(hAvg, slope, rand());
    b.quad([x0, h00, z0], [x0, h01, z0 + step], [x0 + step, h11, z0 + step], [x0 + step, h10, z0], col);
  }
  return b;
}

function buildWater() {
  const b = new MeshBuilder();
  b.quad([-4200, 0, -4200], [-4200, 0, 4200], [4200, 0, 4200], [4200, 0, -4200], '#1d7fb8');
  /* Lake surface, a brighter disc inside its basin. */
  const cx = 980, cz = -60, r = 400, seg = 36;
  for (let i = 0; i < seg; i++) {
    const a1 = i / seg * Math.PI * 2, a2 = (i + 1) / seg * Math.PI * 2;
    b.tri([cx, 7, cz], [cx + Math.cos(a1) * r, 7, cz + Math.sin(a1) * r],
          [cx + Math.cos(a2) * r, 7, cz + Math.sin(a2) * r], '#2fa8d8');
  }
  /* Foam rings along a few beaches. */
  for (const [x, z, r2] of [[-1650, 620, 260], [1500, 1050, 320], [300, 1900, 420]]) {
    for (let i = 0; i < 28; i++) {
      const a1 = i / 28 * Math.PI * 2, a2 = (i + 1) / 28 * Math.PI * 2;
      b.quad([x + Math.cos(a1) * r2, 1.2, z + Math.sin(a1) * r2],
             [x + Math.cos(a2) * r2, 1.2, z + Math.sin(a2) * r2],
             [x + Math.cos(a2) * (r2 + 26), 1.2, z + Math.sin(a2) * (r2 + 26)],
             [x + Math.cos(a1) * (r2 + 26), 1.2, z + Math.sin(a1) * (r2 + 26)], '#dff4ff');
    }
  }
  return b;
}

function buildForest() {
  const b = new MeshBuilder(), rand = seededRandom(1234);
  let planted = 0;
  for (let tries = 0; tries < 6000 && planted < 850; tries++) {
    const x = (rand() - 0.5) * 4600, z = (rand() - 0.5) * 4600;
    const h = terrainHeight(x, z);
    if (h < 18 || h > 205) continue;
    if (Math.abs(z - RUNWAY.z) < 190 && Math.abs(x) < 760) continue;
    if (Math.hypot(x + 760, z - 780) < 400) continue;
    if (Math.hypot(x - 980, z + 60) < 430) continue;
    const s = 0.8 + rand() * 0.9;
    b.cylinder(x, h - 1, z, 1.6 * s, 9 * s, '#6b4632', 5);
    b.cone(x, h + 6 * s, z, 11 * s, 30 * s, rand() > 0.5 ? '#1f6b3a' : '#2a7d42', 7);
    b.cone(x, h + 20 * s, z, 7.5 * s, 22 * s, '#2f8f4c', 7);
    planted++;
  }
  return b;
}

function buildTownAndAirfield() {
  const b = new MeshBuilder(), rand = seededRandom(4242);
  const palette = ['#f6e3c5', '#f2b8a0', '#bcd9ea', '#f7f0d8', '#e8a2a2', '#cfe3c0', '#f9d976'];
  /* Harbour town: pastel blocks with lit windows and slab roofs. */
  for (let i = 0; i < 110; i++) {
    const x = -760 + (rand() - 0.5) * 680, z = 780 + (rand() - 0.5) * 520;
    if (Math.abs(z - 1150) < 130) continue;
    const w = 34 + rand() * 42, d = 34 + rand() * 42, h = 26 + rand() * 95;
    const yaw = (rand() - 0.5) * 0.5, base = Math.max(terrainHeight(x, z), 12);
    b.box(x, base + h / 2, z, w, h, d, palette[i % palette.length], yaw);
    b.box(x, base + h + 4, z, w + 8, 8, d + 8, i % 3 ? '#8a4b3a' : '#5b6b7a', yaw);
    const rows = Math.floor(h / 22), cols = Math.floor(w / 18);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (rand() < 0.45) continue;
      const wx = x - w / 2 + 10 + c * 18, wy = base + 14 + r * 22;
      b.quad([wx - 4, wy - 5, z + d / 2 + 0.6], [wx + 4, wy - 5, z + d / 2 + 0.6],
             [wx + 4, wy + 5, z + d / 2 + 0.6], [wx - 4, wy + 5, z + d / 2 + 0.6], '#ffe9a3', true);
    }
  }
  /* Church spire + lighthouse on the west point. */
  b.box(-700, 60, 700, 44, 92, 44, '#f7f0d8');
  b.cone(-700, 106, 700, 34, 74, '#37506b', 4);
  const lx = -1580, lz = 330, lh = Math.max(terrainHeight(lx, lz), 8);
  for (let i = 0; i < 5; i++)
    b.cylinder(lx, lh + i * 26, lz, 17 - i * 1.6, 26, i % 2 ? '#f8fafc' : '#dc2626', 12);
  b.ball(lx, lh + 142, lz, 13, 0.9, '#fef08a', true);
  b.cone(lx, lh + 150, lz, 17, 22, '#1e293b', 10);
  /* Pier and sailboats. */
  b.box(-1180, 6, 900, 340, 8, 42, '#8a6a4a');
  for (let i = 0; i < 7; i++) {
    const x = -1300 + rand() * 320, z = 1010 + rand() * 190, yaw = rand() * 3;
    b.box(x, 5, z, 42, 9, 13, i % 2 ? '#f8fafc' : '#2563eb', yaw);
    b.cylinder(x, 8, z, 1.4, 44, '#7c5a3a', 5);
    b.tri([x, 12, z], [x, 50, z], [x + Math.cos(yaw) * 26, 12, z - Math.sin(yaw) * 26], '#ffffff');
  }
  /* Roads: town to airfield, coast road. */
  b.box(-380, 15.4, 1010, 820, 1.6, 30, '#4b5563', deg(-14));
  b.box(-760, 15.4, 780, 760, 1.6, 26, '#4b5563');
  b.box(-760, 15.4, 780, 26, 1.6, 560, '#4b5563');

  /* Runway 09: asphalt, centreline, thresholds, edge lights, PAPI. */
  const ry = 15;
  b.box(RUNWAY.x, ry, RUNWAY.z, RUNWAY.length, 2.4, RUNWAY.width, '#2f3742');
  b.box(RUNWAY.x, ry + 1.3, RUNWAY.z, RUNWAY.length, 0.5, 5, '#f8fafc');
  for (let x = -RUNWAY.length / 2 + 70; x < RUNWAY.length / 2 - 40; x += 92)
    b.box(x, ry + 1.7, RUNWAY.z, 46, 0.6, 7, '#ffffff');
  for (const endX of [-RUNWAY.length / 2 + 26, RUNWAY.length / 2 - 26])
    for (let i = -3; i <= 3; i++)
      b.box(endX, ry + 1.7, RUNWAY.z + i * 12, 34, 0.6, 6, '#ffffff');
  for (let x = -RUNWAY.length / 2; x <= RUNWAY.length / 2; x += 82) {
    b.ball(x, ry + 5, RUNWAY.z - RUNWAY.width / 2 - 9, 3.4, 0.8, '#fef08a', true);
    b.ball(x, ry + 5, RUNWAY.z + RUNWAY.width / 2 + 9, 3.4, 0.8, '#fef08a', true);
  }
  for (let i = 0; i < 4; i++)
    b.box(-RUNWAY.length / 2 - 60, ry + 5, RUNWAY.z - 66 - i * 13, 12, 8, 9, i < 2 ? '#ffffff' : '#ef4444', 0, true);
  /* Taxiway, apron, hangars, tower, windsock. */
  b.box(-120, ry + 0.4, RUNWAY.z - 130, 560, 1.6, 44, '#3d4654');
  b.box(-120, ry + 0.4, RUNWAY.z - 235, 520, 1.6, 170, '#454f5e');
  for (let i = 0; i < 3; i++) {
    const x = -330 + i * 190, z = RUNWAY.z - 300;
    b.box(x, ry + 34, z, 150, 68, 110, i === 1 ? '#b45309' : '#64748b');
    b.box(x, ry + 74, z, 162, 14, 122, '#334155');
    b.box(x, ry + 30, z + 57, 110, 56, 4, '#1e293b');
  }
  const tx = 330, tz = RUNWAY.z - 280;
  b.cylinder(tx, ry, tz, 17, 118, '#e2e8f0', 10);
  b.cylinder(tx, ry + 118, tz, 30, 30, '#0ea5e9', 10, true);
  b.cone(tx, ry + 148, tz, 34, 20, '#1e293b', 10);
  b.cylinder(520, ry, RUNWAY.z - 110, 1.6, 52, '#f8fafc', 6);
  b.cone(545, ry + 40, RUNWAY.z - 110, 9, 34, '#f97316', 8);
  return b;
}

function buildClouds() {
  const b = new MeshBuilder(), rand = seededRandom(999);
  for (let i = 0; i < 30; i++) {
    const x = (rand() - 0.5) * 5200, z = (rand() - 0.5) * 5200, y = 640 + rand() * 300;
    const puffs = 3 + Math.floor(rand() * 3);
    for (let p = 0; p < puffs; p++)
      b.ball(x + (rand() - 0.5) * 220, y + (rand() - 0.5) * 30, z + (rand() - 0.5) * 110,
             46 + rand() * 54, 0.58, '#c9daec', true);
  }
  return b;
}

/* Unit torus in the XY plane (hole facing +Z), scaled when drawn. */
function buildRingMesh(color, glow) {
  const b = new MeshBuilder(), seg = 40, tube = 10, R = 1, r = 0.045;
  const pt = (i, j) => {
    const a = i / seg * Math.PI * 2, t = j / tube * Math.PI * 2;
    const cx = Math.cos(a) * R, cy = Math.sin(a) * R;
    return [cx + Math.cos(a) * Math.cos(t) * r, cy + Math.sin(a) * Math.cos(t) * r, Math.sin(t) * r];
  };
  for (let i = 0; i < seg; i++) for (let j = 0; j < tube; j++)
    b.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), color, glow);
  /* Four chevron markers so the ring reads at thumbnail size. */
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    b.ball(Math.cos(a) * R, Math.sin(a) * R, 0, 0.085, 1, '#ffffff', true);
  }
  return b;
}

function buildBeacon() {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 9, 700, '#fbbf24', 12, true);
  return b;
}
