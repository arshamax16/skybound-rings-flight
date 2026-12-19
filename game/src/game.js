'use strict';
/* Skybound Rings: flight model, input, HUD instruments, ring course,
   landing/crash rules, procedural audio and the render loop. */

const $ = id => document.getElementById(id);
const renderer = new Renderer($('gl'));
const meshes = {
  terrain: renderer.upload(buildTerrain()),
  water: renderer.upload(buildWater()),
  forest: renderer.upload(buildForest()),
  town: renderer.upload(buildTownAndAirfield()),
  clouds: renderer.upload(buildClouds()),
  plane: renderer.upload(buildAircraft()),
  canopy: renderer.upload(buildCanopy()),
  prop: renderer.upload(buildPropeller()),
  cockpit: renderer.upload(buildCockpit()),
  shadow: renderer.upload(buildShadowBlob()),
  ringNext: renderer.upload(buildRingMesh('#f59e0b', true)),
  ringTodo: renderer.upload(buildRingMesh('#38bdf8', true)),
  ringDone: renderer.upload(buildRingMesh('#22c55e', true)),
  beacon: renderer.upload(buildBeacon())
};
const RING_RADIUS = 62, GEAR = 4.4;

const plane = { pos: [0, 30, 0], yaw: 0, pitch: 0, roll: 0, speed: 0, throttle: 0.55 };
let mode = 'menu';            /* menu | flying | paused | ended */
let cameraMode = 'chase';     /* chase | cockpit */
let ringsDone = 0, score = 0, elapsed = 0, airborne = false, demoFreeze = false;
let messageUntil = 0, propAngle = 0, cloudDrift = 0, lastVertical = 0;
let camPos = null, muted = false, audio = null;
const keys = {};
const mouse = { down: false, x: 0, y: 0, pitchIn: 0, rollIn: 0 };

function forwardVector() {
  const cp = Math.cos(plane.pitch);
  return [Math.sin(plane.yaw) * cp, Math.sin(plane.pitch), -Math.cos(plane.yaw) * cp];
}
function basisVectors() {
  const f = forwardVector();
  const r0 = [Math.cos(plane.yaw), 0, Math.sin(plane.yaw)];
  const up0 = [r0[1] * f[2] - r0[2] * f[1], r0[2] * f[0] - r0[0] * f[2], r0[0] * f[1] - r0[1] * f[0]];
  const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
  const right = r0.map((v, i) => v * cr - up0[i] * sr);
  const up = r0.map((v, i) => v * sr + up0[i] * cr);
  return { f, right, up };
}
const headingDeg = () => ((plane.yaw * 180 / Math.PI) % 360 + 360) % 360;
const groundAt = () => Math.max(terrainHeight(plane.pos[0], plane.pos[2]), 0);
const onRunway = () => Math.abs(plane.pos[2] - RUNWAY.z) < RUNWAY.width / 2 + 14 &&
                       Math.abs(plane.pos[0] - RUNWAY.x) < RUNWAY.length / 2 + 30;

function resetFlight() {
  plane.pos = [-420, 15 + GEAR + 1.2, RUNWAY.z];
  plane.yaw = Math.PI / 2; plane.pitch = 0; plane.roll = 0;
  plane.speed = 0; plane.throttle = 0.72;
  ringsDone = 0; score = 0; elapsed = 0; airborne = false; camPos = null;
  showMessage('THROTTLE UP — ROTATE AT 55 KT!', 3400);
}
function showMessage(text, ms) {
  $('message').textContent = text;
  messageUntil = performance.now() + (ms || 2600);
}
function startGame() {
  resetFlight();
  mode = 'flying';
  $('overlay').classList.add('hidden');
  $('endcard').classList.add('hidden');
  $('hud').classList.remove('hidden');
  ensureAudio();
}
function endGame(title, text) {
  mode = 'ended';
  $('endTitle').textContent = title;
  $('endText').textContent = text;
  $('endcard').classList.remove('hidden');
  chime(title.includes('LANDED') ? [523, 659, 784, 1046] : [392, 330, 262]);
}

/* ---------------- procedural audio ---------------- */
function ensureAudio() {
  if (audio) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
    osc.type = 'sawtooth'; osc.frequency.value = 70;
    filter.type = 'lowpass'; filter.frequency.value = 420;
    gain.gain.value = 0.0;
    osc.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
    osc.start();
    audio = { ctx, osc, gain };
  } catch (e) { audio = null; }
}
function chime(notes) {
  if (!audio || muted) return;
  notes.forEach((freq, i) => {
    const o = audio.ctx.createOscillator(), g = audio.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    const t = audio.ctx.currentTime + i * 0.13;
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); g.connect(audio.ctx.destination);
    o.start(t); o.stop(t + 0.55);
  });
}

/* ---------------- input ---------------- */
addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'KeyC') toggleCamera();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyR' && mode !== 'menu') startGame();
  if ((e.code === 'Enter' || e.code === 'Space') && mode === 'menu') startGame();
});
addEventListener('keyup', e => { keys[e.code] = false; });
const glCanvas = $('gl');
glCanvas.addEventListener('pointerdown', e => { mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('pointerup', () => { mouse.down = false; mouse.pitchIn = 0; mouse.rollIn = 0; });
addEventListener('pointermove', e => {
  if (!mouse.down) return;
  mouse.rollIn = clamp((e.clientX - mouse.x) / 160, -1, 1);
  mouse.pitchIn = clamp((e.clientY - mouse.y) / 160, -1, 1);
});
addEventListener('wheel', e => {
  if (mode === 'flying') plane.throttle = clamp(plane.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
}, { passive: true });
function toggleCamera() {
  cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
  $('cockpitDash').classList.toggle('hidden', cameraMode !== 'cockpit');
  showMessage(cameraMode === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW', 1200);
}
function togglePause() {
  if (mode === 'flying') { mode = 'paused'; showMessage('⏸ PAUSED — P TO RESUME', 60000); }
  else if (mode === 'paused') { mode = 'flying'; messageUntil = 0; $('message').textContent = ''; }
}
function toggleMute() {
  muted = !muted;
  $('btnSound').textContent = muted ? '🔇 Muted (M)' : '🔊 Sound (M)';
  if (audio) audio.gain.gain.value = 0;
}
$('btnStart').addEventListener('click', startGame);
$('btnAgain').addEventListener('click', startGame);
$('btnCam').addEventListener('click', toggleCamera);
$('btnPause').addEventListener('click', togglePause);
$('btnSound').addEventListener('click', toggleMute);
$('btnRestart').addEventListener('click', () => { if (mode !== 'menu') startGame(); });

/* ---------------- flight model ---------------- */
function stepFlight(dt) {
  const pitchIn = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) - mouse.pitchIn;
  const rollIn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + mouse.rollIn;
  const yawIn = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0);
  if (keys.ShiftLeft || keys.ShiftRight) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (keys.ControlLeft || keys.ControlRight) plane.throttle = clamp(plane.throttle - dt * 0.55, 0, 1);
  const boost = keys.Space ? 1 : 0, brake = keys.KeyB ? 1 : 0;
  const authority = clamp(plane.speed / 42, 0.25, 1.15);

  if (airborne) {
    plane.pitch = clamp(plane.pitch + pitchIn * dt * 0.85 * authority, -1.05, 1.0);
    plane.roll = clamp(plane.roll + rollIn * dt * 2.1, -1.25, 1.25);
    if (!rollIn) plane.roll -= plane.roll * Math.min(1, dt * 1.6);
    plane.yaw += (Math.sin(plane.roll) * 0.62 * authority + yawIn * 0.22) * dt;
    if (plane.speed < 27) plane.pitch -= dt * 0.35;            /* stall: nose drops */
  } else {
    plane.roll -= plane.roll * Math.min(1, dt * 4);
    plane.yaw += rollIn * dt * clamp(plane.speed / 30, 0, 0.5);
    plane.pitch = plane.speed > 27 ? clamp(plane.pitch + pitchIn * dt * 0.7, 0, 0.42) : 0;
  }
  const thrust = plane.throttle * 15 + boost * 9;
  const drag = plane.speed * plane.speed * 0.00155 + brake * plane.speed * 0.55;
  const gravityAlongPath = airborne ? Math.sin(plane.pitch) * 9.8 : 0;
  plane.speed = clamp(plane.speed + (thrust - drag - gravityAlongPath) * dt, 0, 118);

  const f = forwardVector();
  const sink = airborne && plane.speed < 30 ? (30 - plane.speed) * 0.55 : 0;
  const vy = f[1] * plane.speed - sink;
  lastVertical = vy;
  plane.pos[0] += f[0] * plane.speed * dt;
  plane.pos[1] += vy * dt;
  plane.pos[2] += f[2] * plane.speed * dt;
  plane.pos[0] = clamp(plane.pos[0], -3300, 3300);
  plane.pos[2] = clamp(plane.pos[2], -3300, 3300);
  plane.pos[1] = Math.min(plane.pos[1], 1250);
  elapsed += dt;

  const floor = groundAt() + GEAR + 1.2;
  if (!airborne && plane.pos[1] > floor + 6 && plane.speed > 26) {
    airborne = true;
    showMessage('AIRBORNE! FOLLOW THE GOLD RING ▲', 2800);
    chime([659, 880]);
  }
  if (plane.pos[1] <= floor) {
    plane.pos[1] = floor;
    if (airborne) touchDown(vy);
    else if (plane.speed > 34 && plane.pitch > 0.05) plane.pos[1] = floor + 2;
  }
  checkRing();
}
function touchDown(vy) {
  const gentle = vy > -9 && Math.abs(plane.roll) < 0.42 && plane.pitch > -0.22 && plane.pitch < 0.4;
  if (onRunway() && gentle && plane.speed < 68) {
    airborne = false;
    if (ringsDone >= RINGS.length) {
      const timeBonus = Math.max(0, Math.round(3200 - elapsed * 9));
      score += 1500 + timeBonus;
      endGame('🏁 LANDED — COURSE COMPLETE!',
        `All ${RINGS.length} rings threaded and a safe landing on runway 09.\n` +
        `Time ${formatTime(elapsed)} · Landing bonus 1500 · Time bonus ${timeBonus}\nFINAL SCORE ${score}`);
    } else {
      score += 250;
      showMessage(`TOUCHDOWN +250 — ${RINGS.length - ringsDone} RINGS STILL TO GO!`, 3400);
      chime([523, 659, 784]);
    }
  } else if (gentle && plane.speed < 40 && groundAt() > 4) {
    airborne = false;
    showMessage('ROUGH FIELD LANDING — THROTTLE UP TO FLY AGAIN', 3400);
  } else {
    const where = groundAt() <= 4 ? 'the sea' : onRunway() ? 'the runway, far too hard' : 'the island';
    endGame('💥 CRASHED', `You came down into ${where} at ${Math.round(plane.speed * 1.944)} kt.\n` +
      `Rings ${ringsDone}/${RINGS.length} · Time ${formatTime(elapsed)} · Score ${score}\nPress R to fly again.`);
  }
}
function checkRing() {
  if (ringsDone >= RINGS.length || !airborne) return;
  const ring = RINGS[ringsDone];
  const dist = Math.hypot(plane.pos[0] - ring.x, plane.pos[1] - ring.y, plane.pos[2] - ring.z);
  if (dist < RING_RADIUS) {
    const centreBonus = Math.round((1 - dist / RING_RADIUS) * 500);
    score += 1000 + centreBonus;
    ringsDone++;
    chime([784, 988, 1319]);
    showMessage(ringsDone >= RINGS.length
      ? 'ALL RINGS! NOW LAND ON RUNWAY 09 🛬'
      : `RING ${ringsDone}/${RINGS.length}  +${1000 + centreBonus}`, 3000);
  }
}
const formatTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* ---------------- HUD instruments ---------------- */
function updateHud() {
  const altFt = Math.max(0, Math.round(plane.pos[1] * 3.281));
  const spdKt = Math.round(plane.speed * 1.944);
  const hdg = String(Math.round(headingDeg()) % 360).padStart(3, '0') + '°';
  $('alt').textContent = altFt.toLocaleString('en-US');
  $('spd').textContent = spdKt;
  $('hdg').textContent = hdg;
  $('rings').textContent = `${ringsDone}/${RINGS.length}`;
  $('time').textContent = formatTime(elapsed);
  $('score').textContent = score;
  $('dAlt').textContent = altFt;
  $('dSpd').textContent = spdKt;
  $('dHdg').textContent = hdg.slice(0, 3);
  $('throttlePct').textContent = Math.round(plane.throttle * 100) + '%';
  $('throttleFill').style.width = (plane.throttle * 100) + '%';
  const fpm = Math.round(lastVertical * 196.85 / 10) * 10;
  $('vsi').textContent = `VS ${fpm >= 0 ? '+' : ''}${fpm} fpm` +
    (airborne && plane.speed < 29 ? '  ⚠ STALL' : '');
  if (ringsDone < RINGS.length) {
    const ring = RINGS[ringsDone];
    const dist = Math.round(Math.hypot(plane.pos[0] - ring.x, plane.pos[1] - ring.y, plane.pos[2] - ring.z));
    const bearing = (Math.atan2(ring.x - plane.pos[0], -(ring.z - plane.pos[2])) * 180 / Math.PI + 360) % 360;
    let rel = ((bearing - headingDeg() + 540) % 360) - 180;
    const arrow = Math.abs(rel) < 18 ? '▲' : rel > 0 ? '▶' : '◀';
    $('ringArrow').innerHTML = `${arrow} NEXT RING ${ringsDone + 1} · <span id="ringDist">${dist} m</span>`;
  } else {
    const dist = Math.round(Math.hypot(plane.pos[0] - RUNWAY.x, plane.pos[2] - RUNWAY.z));
    $('ringArrow').textContent = `🛬 LAND ON RUNWAY 09 · ${dist} m`;
  }
  if (performance.now() > messageUntil) $('message').textContent = '';
  drawCompass(); drawHorizon(); drawMinimap();
}
function drawCompass() {
  const c = $('compass'), g = c.getContext('2d'), hdg = headingDeg();
  g.clearRect(0, 0, c.width, c.height);
  g.font = 'bold 17px Arial'; g.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const degVal = ((Math.round(hdg / 15) * 15 + d) % 360 + 360) % 360;
    const x = c.width / 2 + (degVal - hdg + ((degVal - hdg + 540) % 360) - (degVal - hdg) - 180 + 180) * 0 +
              (((degVal - hdg + 540) % 360) - 180) * 4.2;
    if (x < 8 || x > c.width - 8) continue;
    const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[degVal];
    g.fillStyle = label ? '#fef08a' : '#bae6fd';
    g.fillText(label || String(degVal), x, 22);
    g.fillRect(x - 1, 26, 2, 6);
  }
  g.fillStyle = '#f59e0b';
  g.beginPath(); g.moveTo(c.width / 2 - 8, 0); g.lineTo(c.width / 2 + 8, 0); g.lineTo(c.width / 2, 11); g.fill();
}
function drawHorizon() {
  const c = $('horizon'), g = c.getContext('2d');
  g.save();
  g.beginPath(); g.arc(75, 75, 72, 0, Math.PI * 2); g.clip();
  g.translate(75, 75); g.rotate(-plane.roll);
  const pitchPx = plane.pitch * 90;
  g.fillStyle = '#38bdf8'; g.fillRect(-110, -110 + pitchPx, 220, 110);
  g.fillStyle = '#65a30d'; g.fillRect(-110, pitchPx, 220, 110);
  g.fillStyle = '#fff'; g.fillRect(-110, pitchPx - 1.5, 220, 3);
  g.restore();
  g.strokeStyle = '#facc15'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(38, 75); g.lineTo(66, 75); g.moveTo(84, 75); g.lineTo(112, 75); g.stroke();
  g.fillStyle = '#facc15'; g.beginPath(); g.arc(75, 75, 4.5, 0, Math.PI * 2); g.fill();
}
function drawMinimap() {
  const c = $('minimap'), g = c.getContext('2d'), S = c.width, scale = S / 5600;
  const px = x => S / 2 + x * scale, pz = z => S / 2 + z * scale;
  g.clearRect(0, 0, S, S);
  g.fillStyle = '#1d6fa8'; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 4, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#4c9a4a'; g.beginPath(); g.ellipse(S / 2, S / 2 - 4, 74, 70, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#f4f8ff'; g.beginPath(); g.ellipse(px(150), pz(-950), 17, 13, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2fa8d8'; g.beginPath(); g.ellipse(px(980), pz(-60), 14, 14, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f8fafc'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(px(-490), pz(RUNWAY.z)); g.lineTo(px(490), pz(RUNWAY.z)); g.stroke();
  g.fillStyle = '#fbbf24';
  for (let i = 0; i < RINGS.length; i++) {
    g.globalAlpha = i < ringsDone ? 0.35 : 1;
    g.beginPath(); g.arc(px(RINGS[i].x), pz(RINGS[i].z), i === ringsDone ? 7 : 5, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  g.save();
  g.translate(px(plane.pos[0]), pz(plane.pos[2]));
  g.rotate(deg(headingDeg()));
  g.fillStyle = '#ef4444';
  g.beginPath(); g.moveTo(0, -11); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill();
  g.restore();
  g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.textAlign = 'center';
  g.fillText('N', S / 2, 18);
}

/* ---------------- rendering ---------------- */
function render(now) {
  renderer.resize();
  const { f, right, up } = basisVectors();
  let eye, target, camUp = up;
  if (cameraMode === 'cockpit' && mode !== 'menu') {
    eye = plane.pos.map((v, i) => v + up[i] * 3.5 + f[i] * 1.2);
    target = eye.map((v, i) => v + f[i] * 120 - up[i] * 7);
  } else {
    const desired = plane.pos.map((v, i) => v - f[i] * 36 + up[i] * 12);
    if (!camPos) camPos = desired;
    const k = demoFreeze ? 1 : 0.16;
    camPos = camPos.map((v, i) => lerp(v, desired[i], k));
    eye = camPos;
    target = plane.pos.map((v, i) => v + f[i] * 55 + up[i] * 2);
    camUp = [0, 1, 0];
  }
  const view = matLookAt(eye, target, camUp);
  const proj = matPerspective(deg(62), renderer.aspect, 0.5, 9000);
  const vp = matMultiply(proj, view);
  const sunRel = Math.sin(plane.yaw - Math.atan2(-renderer.sunDir[0], renderer.sunDir[2]));
  renderer.drawSky(-sunRel * 0.8);
  renderer.draw(meshes.water, vp);
  renderer.draw(meshes.terrain, vp);
  renderer.draw(meshes.forest, vp);
  renderer.draw(meshes.town, vp);
  const drift = (cloudDrift % 900) - 450;
  renderer.draw(meshes.clouds, vp, matTranslate(drift, 0, drift * 0.3), 0.92);
  /* Course rings: gold next (pulsing + beacon), blue to come, green done. */
  RINGS.forEach((ring, i) => {
    const mesh = i < ringsDone ? meshes.ringDone : i === ringsDone ? meshes.ringNext : meshes.ringTodo;
    const pulse = i === ringsDone ? 1 + Math.sin(now * 0.005) * 0.045 : 1;
    const model = composeModel([ring.x, ring.y, ring.z], ring.yaw, 0, 0, RING_RADIUS * pulse);
    renderer.draw(mesh, vp, model);
    if (i === ringsDone)
      renderer.draw(meshes.beacon, vp, matTranslate(ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z), 0.16);
  });
  /* Ground shadow, then the aircraft and its spinning propeller. */
  const gy = groundAt() + 1.6;
  const shadowScale = clamp(1.6 - (plane.pos[1] - gy) / 700, 0.35, 1.6);
  renderer.draw(meshes.shadow, vp,
    matMultiply(matTranslate(plane.pos[0], gy, plane.pos[2]), matScale(shadowScale, 1, shadowScale)), 0.34);
  const planeModel = composeModel(plane.pos, plane.yaw, plane.pitch, plane.roll);
  renderer.draw(meshes.plane, vp, planeModel);
  if (cameraMode !== 'cockpit' || mode === 'menu')
    renderer.draw(meshes.canopy, vp, planeModel);
  const propModel = matMultiply(planeModel,
    matMultiply(matTranslate(0, 0, -8.15), matRotZ(propAngle)));
  renderer.draw(meshes.prop, vp, propModel);
  if (cameraMode === 'cockpit' && mode !== 'menu')
    renderer.draw(meshes.cockpit, vp, planeModel);
}

/* ---------------- deterministic screenshot poses (?shot=1..4) ---------------- */
function applyShotPose(n) {
  const poses = {
    1: { pos: [-1245, 418, 700], yaw: deg(93), pitch: deg(-4), roll: deg(-15), speed: 59,
         throttle: 0.74, rings: 6, score: 7450, time: 96, cam: 'chase', msg: '' },
    2: { pos: [1265, 368, 235], yaw: deg(-20), pitch: deg(-3), roll: deg(7), speed: 63,
         throttle: 0.78, rings: 2, score: 2650, time: 41, cam: 'cockpit', msg: '' },
    3: { pos: [392, 622, -415], yaw: deg(-17), pitch: deg(0), roll: deg(29), speed: 66,
         throttle: 0.82, rings: 3, score: 3980, time: 58, cam: 'chase', msg: '' },
    4: { pos: [-295, 102, RUNWAY.z], yaw: deg(90), pitch: deg(-5), roll: deg(-4), speed: 43,
         throttle: 0.38, rings: 8, score: 10150, time: 142, cam: 'chase', msg: 'FINAL — LAND ON RUNWAY 09 🛬' }
  };
  const p = poses[n];
  if (!p) return false;
  plane.pos = p.pos; plane.yaw = p.yaw; plane.pitch = p.pitch; plane.roll = p.roll;
  plane.speed = p.speed; plane.throttle = p.throttle;
  ringsDone = p.rings; score = p.score; elapsed = p.time;
  airborne = true; demoFreeze = true; mode = 'flying'; camPos = null;
  cameraMode = p.cam;
  $('overlay').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('cockpitDash').classList.toggle('hidden', cameraMode !== 'cockpit');
  lastVertical = Math.sin(p.pitch) * p.speed;
  if (p.msg) showMessage(p.msg, 60000);
  return true;
}

/* ---------------- main loop ---------------- */
resetFlight();
mode = 'menu';
$('message').textContent = '';
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) applyShotPose(parseInt(shotParam, 10));
let lastT = performance.now();
function frame(now) {
  const dt = clamp((now - lastT) / 1000, 0, 0.05);
  lastT = now;
  if (mode === 'flying' && !demoFreeze) stepFlight(dt);
  propAngle += dt * (6 + plane.throttle * 55 + plane.speed * 0.25);
  cloudDrift += dt * 7;
  if (audio && !muted) {
    audio.osc.frequency.value = 55 + plane.throttle * 85 + plane.speed * 0.35;
    audio.gain.gain.value = mode === 'flying' ? 0.028 + plane.throttle * 0.05 : 0.0;
  }
  render(now);
  if (mode !== 'menu') updateHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* Small handle for automated playtests (state only, no cheats). */
window.__skybound = {
  get state() {
    return { mode, cameraMode, ringsDone, score, elapsed,
      pos: [...plane.pos], yaw: plane.yaw, pitch: plane.pitch, roll: plane.roll,
      speed: plane.speed, throttle: plane.throttle, airborne };
  },
  start: startGame, camera: toggleCamera, pause: togglePause
};
