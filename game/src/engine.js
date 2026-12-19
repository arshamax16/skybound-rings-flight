'use strict';
/* Skybound Rings engine: a small hand-written WebGL renderer.
   Vertex-coloured flat-shaded meshes, one directional sun, distance fog,
   a gradient sky and emissive "glow" vertices for rings and lights. */

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const deg = d => d * Math.PI / 180;
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

function matIdentity() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
function matMultiply(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function matPerspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2), o = new Array(16).fill(0);
  o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far);
  o[11] = -1; o[14] = 2 * far * near / (near - far);
  return o;
}
function matLookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1];
}
function matTranslate(x, y, z) { const o = matIdentity(); o[12] = x; o[13] = y; o[14] = z; return o; }
function matRotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; }
function matRotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; }
function matRotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; }
function matScale(x, y, z) { return [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1]; }
function composeModel(pos, yaw, pitch, roll, scale) {
  /* Game yaw: 0 = north (-Z), +90deg = east. Pitch + = nose up,
     roll + = bank right; the signs below map those onto the matrices. */
  let m = matTranslate(pos[0], pos[1], pos[2]);
  m = matMultiply(m, matRotY(-yaw));
  m = matMultiply(m, matRotX(pitch));
  m = matMultiply(m, matRotZ(-roll));
  if (scale) m = matMultiply(m, matScale(scale, scale, scale));
  return m;
}

/* Mesh builder: collects flat-shaded triangles with a colour and glow flag. */
class MeshBuilder {
  constructor() { this.data = []; }
  tri(a, b, c, color, glow) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const col = typeof color === 'string' ? hex(color) : color;
    for (const p of [a, b, c])
      this.data.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], glow ? 1 : 0);
  }
  quad(a, b, c, d, color, glow) { this.tri(a, b, c, color, glow); this.tri(a, c, d, color, glow); }
  /* Axis-aligned or yaw-rotated box centred at (x,y,z) with full sizes. */
  box(x, y, z, sx, sy, sz, color, yaw, glow) {
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    const corner = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const p = [
      corner(-hx,-hy,-hz), corner(hx,-hy,-hz), corner(hx,hy,-hz), corner(-hx,hy,-hz),
      corner(-hx,-hy,hz), corner(hx,-hy,hz), corner(hx,hy,hz), corner(-hx,hy,hz)];
    const faces = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];
    for (const f of faces) this.quad(p[f[0]], p[f[1]], p[f[2]], p[f[3]], color, glow);
  }
  cone(x, y, z, radius, height, color, segments) {
    const n = segments || 8, apex = [x, y + height, z];
    for (let i = 0; i < n; i++) {
      const a1 = i / n * Math.PI * 2, a2 = (i + 1) / n * Math.PI * 2;
      this.tri([x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius],
               [x + Math.cos(a2) * radius, y, z + Math.sin(a2) * radius], apex, color);
    }
  }
  cylinder(x, y, z, radius, height, color, segments, glow) {
    const n = segments || 10;
    for (let i = 0; i < n; i++) {
      const a1 = i / n * Math.PI * 2, a2 = (i + 1) / n * Math.PI * 2;
      const b1 = [x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius];
      const b2 = [x + Math.cos(a2) * radius, y, z + Math.sin(a2) * radius];
      const t1 = [b1[0], y + height, b1[2]], t2 = [b2[0], y + height, b2[2]];
      this.quad(b1, b2, t2, t1, color, glow);
      this.tri([x, y + height, z], t1, t2, color, glow);
    }
  }
  /* Low-poly sphere (clouds, lamps, wheels) squashed by sy. */
  ball(x, y, z, r, sy, color, glow) {
    const rings = 7, segs = 12;
    const pt = (i, j) => {
      const phi = i / rings * Math.PI, th = j / segs * Math.PI * 2;
      return [x + r * Math.sin(phi) * Math.cos(th), y + r * sy * Math.cos(phi), z + r * Math.sin(phi) * Math.sin(th)];
    };
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++)
      this.quad(pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j), color, glow);
  }
  get vertexCount() { return this.data.length / 10; }
}

const VERT_SRC = `
attribute vec3 aPos; attribute vec3 aNorm; attribute vec3 aCol; attribute float aGlow;
uniform mat4 uMVP; uniform mat4 uModel;
varying vec3 vCol; varying vec3 vNorm; varying float vGlow; varying float vDist;
void main(){
  vec4 world = uModel * vec4(aPos, 1.0);
  gl_Position = uMVP * vec4(aPos, 1.0);
  vCol = aCol; vGlow = aGlow;
  vNorm = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNorm);
  vDist = length(world.xyz - vec3(uModel[3][0], uModel[3][1], uModel[3][2])) ;
  vDist = gl_Position.w;
}`;
const FRAG_SRC = `
precision mediump float;
varying vec3 vCol; varying vec3 vNorm; varying float vGlow; varying float vDist;
uniform vec3 uSun; uniform vec3 uFog; uniform float uAlpha;
void main(){
  vec3 n = normalize(vNorm);
  float diff = max(dot(n, uSun), 0.0);
  vec3 lit = vCol * (0.42 + 0.72 * diff);
  lit = mix(lit, vCol * 1.55, vGlow);
  float fogF = smoothstep(900.0, 5200.0, vDist) * (1.0 - vGlow * 0.75);
  vec3 col = mix(lit, uFog, fogF);
  gl_FragColor = vec4(col, uAlpha);
}`;
const SKY_VERT = `
attribute vec2 aXY; varying vec2 vXY;
void main(){ vXY = aXY; gl_Position = vec4(aXY, 0.999, 1.0); }`;
const SKY_FRAG = `
precision mediump float; varying vec2 vXY; uniform float uSunX;
void main(){
  float t = clamp(vXY.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = vec3(0.86, 0.93, 0.99);
  vec3 mid = vec3(0.42, 0.68, 0.94);
  vec3 zenith = vec3(0.13, 0.38, 0.82);
  vec3 col = mix(horizon, mid, smoothstep(0.42, 0.62, t));
  col = mix(col, zenith, smoothstep(0.62, 1.0, t));
  float sun = pow(max(0.0, 1.0 - length(vec2(vXY.x - uSunX, (vXY.y - 0.55) * 1.6))), 6.0);
  col += vec3(1.0, 0.85, 0.45) * sun * 0.85;
  gl_FragColor = vec4(col, 1.0);
}`;

class Renderer {
  constructor(canvas) {
    this.gl = canvas.getContext('webgl', { antialias: true });
    if (!this.gl) throw new Error('WebGL is not available in this browser.');
    const gl = this.gl;
    this.program = this.makeProgram(VERT_SRC, FRAG_SRC);
    this.skyProgram = this.makeProgram(SKY_VERT, SKY_FRAG);
    this.skyBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
    this.sunDir = (() => { const v = [-0.45, 0.78, -0.42], l = Math.hypot(...v); return v.map(x => x / l); })();
    this.fogColor = [0.78, 0.88, 0.97];
  }
  makeProgram(vs, fs) {
    const gl = this.gl;
    const compile = (type, src) => {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    return prog;
  }
  upload(builder) {
    const gl = this.gl, buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(builder.data), gl.STATIC_DRAW);
    return { buffer, count: builder.vertexCount };
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(innerWidth * dpr), h = Math.floor(innerHeight * dpr);
    if (this.gl.canvas.width !== w || this.gl.canvas.height !== h) {
      this.gl.canvas.width = w; this.gl.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    this.aspect = w / h;
  }
  drawSky(sunScreenX) {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.skyProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    const loc = gl.getAttribLocation(this.skyProgram, 'aXY');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(gl.getUniformLocation(this.skyProgram, 'uSunX'), clamp(sunScreenX, -1.4, 1.4));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(loc);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
  }
  draw(mesh, viewProj, model, alpha) {
    const gl = this.gl, prog = this.program;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    const stride = 10 * 4;
    const bind = (name, size, offset) => {
      const loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset * 4);
      return loc;
    };
    const locs = [bind('aPos', 3, 0), bind('aNorm', 3, 3), bind('aCol', 3, 6), bind('aGlow', 1, 9)];
    const mvp = matMultiply(viewProj, model || matIdentity());
    gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'uMVP'), false, mvp);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'uModel'), false, model || matIdentity());
    gl.uniform3fv(gl.getUniformLocation(prog, 'uSun'), this.sunDir);
    gl.uniform3fv(gl.getUniformLocation(prog, 'uFog'), this.fogColor);
    gl.uniform1f(gl.getUniformLocation(prog, 'uAlpha'), alpha === undefined ? 1 : alpha);
    if (alpha !== undefined && alpha < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    if (alpha !== undefined && alpha < 1) { gl.disable(gl.BLEND); gl.depthMask(true); }
    for (const loc of locs) gl.disableVertexAttribArray(loc);
  }
}
