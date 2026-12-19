'use strict';
/* The player's aircraft: a red-and-white low-wing prop plane built from
   tapered fuselage rings, swept wings, tail feathers, canopy and gear.
   Local axes: nose -Z, right wing +X, up +Y. About 15 m long, 19 m span. */

function fuselageRing(z, radius, yOff) {
  const pts = [], n = 10;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    pts.push([Math.cos(a) * radius, (yOff || 0) + Math.sin(a) * radius * 0.92, z]);
  }
  return pts;
}

function buildAircraft() {
  const b = new MeshBuilder();
  const sections = [
    [-7.6, 0.55, 0], [-6.6, 1.55, 0], [-4.2, 2.0, 0.1], [-1.2, 2.15, 0.25],
    [1.8, 1.95, 0.35], [4.4, 1.35, 0.55], [6.6, 0.8, 0.85], [8.0, 0.34, 1.05]
  ];
  for (let s = 0; s < sections.length - 1; s++) {
    const r1 = fuselageRing(...sections[s]), r2 = fuselageRing(...sections[s + 1]);
    const color = s % 2 ? '#f8fafc' : '#dc2626';
    for (let i = 0; i < r1.length; i++) {
      const j = (i + 1) % r1.length;
      b.quad(r1[i], r1[j], r2[j], r2[i], i > 6 ? '#f8fafc' : color);
    }
  }
  /* Engine cowling face + exhausts. */
  b.cylinder(0, 0, 0, 0.01, 0.01, '#111827', 4);
  b.ball(0, 0, -7.7, 1.15, 0.95, '#991b1b');
  b.box(-1.5, -1.5, -5.6, 0.5, 0.5, 2.4, '#374151');
  b.box(1.5, -1.5, -5.6, 0.5, 0.5, 2.4, '#374151');
  /* Canopy sill (the tinted bubble is a separate mesh, hidden in cockpit view). */
  b.box(0, 1.15, -1.4, 3.1, 0.5, 4.6, '#991b1b');
  /* Main wing, swept tips, red stripes and navigation lights. */
  b.box(0, -0.55, -0.4, 17.5, 0.42, 3.4, '#f8fafc');
  b.box(-8.6, -0.35, 0.15, 3.4, 0.36, 2.5, '#dc2626', deg(14));
  b.box(8.6, -0.35, 0.15, 3.4, 0.36, 2.5, '#dc2626', deg(-14));
  b.box(-4.6, -0.3, -0.4, 1.5, 0.5, 3.45, '#dc2626');
  b.box(4.6, -0.3, -0.4, 1.5, 0.5, 3.45, '#dc2626');
  b.ball(-10.1, -0.25, 0.5, 0.42, 0.8, '#ef4444', true);
  b.ball(10.1, -0.25, 0.5, 0.42, 0.8, '#22c55e', true);
  /* Tail: fin, rudder stripe, stabiliser. */
  b.quad([-0.22, 1.0, 5.2], [-0.22, 4.6, 7.4], [-0.22, 4.7, 8.3], [-0.22, 1.2, 8.2], '#dc2626');
  b.quad([0.22, 1.2, 8.2], [0.22, 4.7, 8.3], [0.22, 4.6, 7.4], [0.22, 1.0, 5.2], '#dc2626');
  b.box(0, 1.35, 7.5, 7.6, 0.34, 2.2, '#f8fafc');
  b.box(-3.6, 1.35, 7.5, 1.1, 0.4, 2.2, '#dc2626');
  b.box(3.6, 1.35, 7.5, 1.1, 0.4, 2.2, '#dc2626');
  b.ball(0, 1.1, 8.35, 0.34, 0.8, '#ffffff', true);
  /* Fixed gear with wheel spats. */
  for (const sx of [-2.6, 2.6]) {
    b.cylinder(sx, -3.1, -1.6, 0.24, 2.5, '#9ca3af', 6);
    b.ball(sx, -3.35, -1.6, 1.05, 1.0, '#111827');
    b.ball(sx, -3.35, -1.6, 0.48, 1.0, '#d1d5db');
  }
  b.cylinder(0, -2.5, 7.2, 0.18, 1.8, '#9ca3af', 6);
  b.ball(0, -2.7, 7.2, 0.62, 1.0, '#111827');
  return b;
}

/* Tinted canopy bubble, drawn only in chase view. */
function buildCanopy() {
  const b = new MeshBuilder();
  b.ball(0, 1.8, -1.4, 1.6, 0.75, '#38bdf8', true);
  b.box(0, 2.55, -1.4, 0.34, 0.3, 3.4, '#7f1d1d');
  return b;
}

/* Three-blade propeller in the XY plane, spun around Z when drawn. */
function buildPropeller() {
  const b = new MeshBuilder();
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3, dx = Math.cos(a), dy = Math.sin(a);
    const px = -dy, py = dx;
    b.quad([px * 0.3, py * 0.3, 0], [-px * 0.3, -py * 0.3, 0],
           [dx * 3.15 - px * 0.46, dy * 3.15 - py * 0.46, 0],
           [dx * 3.15 + px * 0.46, dy * 3.15 + py * 0.46, 0], '#1f2937');
    b.ball(dx * 3.02, dy * 3.02, 0, 0.34, 1, '#facc15', true);
  }
  b.ball(0, 0, -0.35, 0.85, 0.9, '#facc15');
  return b;
}

/* Cockpit interior seen from the pilot seat: glareshield + lit panel. */
function buildCockpit() {
  const b = new MeshBuilder();
  b.box(0, -1.5, -4.3, 4.4, 1.5, 0.7, '#111827');
  b.box(0, -0.72, -4.45, 4.6, 0.3, 1.4, '#1f2937');
  const dialColors = ['#38bdf8', '#facc15', '#4ade80', '#f8fafc', '#fb923c'];
  for (let i = 0; i < 5; i++)
    b.ball(-1.6 + i * 0.8, -1.45, -3.92, 0.3, 1, dialColors[i], true);
  b.box(-4.3, 1.3, -6.4, 0.18, 5.6, 0.18, '#7f1d1d');
  b.box(4.3, 1.3, -6.4, 0.18, 5.6, 0.18, '#7f1d1d');
  b.box(0, 4.15, -6.4, 8.8, 0.18, 0.18, '#7f1d1d');
  return b;
}

/* Soft round shadow blob drawn on the ground under the plane. */
function buildShadowBlob() {
  const b = new MeshBuilder(), seg = 24;
  for (let i = 0; i < seg; i++) {
    const a1 = i / seg * Math.PI * 2, a2 = (i + 1) / seg * Math.PI * 2;
    b.tri([0, 0, 0], [Math.cos(a1) * 13, 0, Math.sin(a1) * 13],
          [Math.cos(a2) * 13, 0, Math.sin(a2) * 13], '#052e16');
  }
  return b;
}
