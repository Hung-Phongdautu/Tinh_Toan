// SPDX-License-Identifier: GPL-3.0-or-later
// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu
// Phần mềm tự do theo GNU GPL phiên bản 3 hoặc mới hơn; KHÔNG CÓ BẢO HÀNH. Xem tệp LICENSE.

import * as THREE from 'three';
import { createOverview } from './overview.js';
import { createCfd, MATERIALS } from './cfd.js';
import { TIMELINE, NETWORK, COMPONENTS, sampleAt } from './data.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');

// ---------- renderer dùng chung cho cả hai cảnh ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (e) {
  $('err').style.display = 'grid';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const overview = createOverview(renderer);
const cfd = createCfd(renderer);
const views = { overview, cfd };
let active = 'overview';

// Màn hình rộng: dời tâm khung hình sang trái để cảnh không nằm dưới bảng thông số.
// Điện thoại (màn dọc): mở rộng góc nhìn và đẩy tâm cảnh lên trên tấm thông số.
const BASE_FOV = new Map();
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  const panel = $('panel');
  const wide = w > 760;
  const side = wide ? panel.offsetWidth + 16 : 0;
  const below = !wide && !panel.classList.contains('closed') ? Math.min(panel.offsetHeight, h * 0.48) * 0.8 : 0;
  for (const v of Object.values(views)) {
    if (!BASE_FOV.has(v)) BASE_FOV.set(v, v.camera.fov);
    const aspect = w / h;
    v.camera.aspect = aspect;
    // giữ góc nhìn ngang tối thiểu ~40° để cả khối địa hình lọt khung trên màn dọc
    const minV = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(20)) / aspect));
    v.camera.fov = Math.min(80, Math.max(BASE_FOV.get(v), minV));
    if (side) v.camera.setViewOffset(w + side, h, side, 0, w, h);
    else if (below) v.camera.setViewOffset(w, h + below, 0, below, w, h);
    else v.camera.clearViewOffset();
    v.camera.updateProjectionMatrix();
  }
}
window.addEventListener('resize', resize);
resize();

// ---------- chuyển tab (#tong-quan / #dong-chay) ----------
const HASH = { overview: 'tong-quan', cfd: 'dong-chay' };
function show(view, { pushHash = true } = {}) {
  active = view;
  for (const k of Object.keys(views)) {
    $('tab-' + k).setAttribute('aria-selected', String(k === view));
    $('view-' + k).hidden = k !== view;
    $('cam-' + k).hidden = k !== view;
    views[k].controls.enabled = k === view;
  }
  $('pins').hidden = view !== 'overview';
  renderer.toneMapping = view === 'overview' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.05;
  if (pushHash && location.hash !== '#' + HASH[view]) history.replaceState(null, '', '#' + HASH[view]);
}
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
window.addEventListener('hashchange', () => show(location.hash === '#dong-chay' ? 'cfd' : 'overview', { pushHash: false }));

// Điện thoại: thu gọn / mở bảng
$('panel-toggle').addEventListener('click', () => { $('panel').classList.toggle('closed'); setTimeout(resize, 320); });

let toastTimer;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

// =====================================================================
// TỔNG QUAN
// =====================================================================
const sim = { t: 0, playing: true, speed: 3600 / 45 };   // 60 phút mô phỏng trong 45 giây
let selected = null;

// Nhãn ghim theo vật thể 3D
const pins = {};
for (const c of COMPONENTS) {
  const b = document.createElement('button');
  b.className = 'pin'; b.type = 'button';
  b.innerHTML = `<span>${c.name}</span><i></i><b></b>`;
  b.addEventListener('click', () => select(c.key));
  $('pins').appendChild(b);
  pins[c.key] = b;
}
// Danh sách thành phần
const compBtns = {};
for (const c of COMPONENTS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = `<b>${c.name}</b><small>${c.note}</small>`;
  b.addEventListener('click', () => select(selected === c.key ? null : c.key));
  $('ov-comp').appendChild(b);
  compBtns[c.key] = b;
}
function select(key) {
  selected = key;
  for (const k in pins) { pins[k].classList.toggle('on', k === key); compBtns[k].classList.toggle('on', k === key); }
  overview.focus(key);
  document.querySelectorAll('#cam-overview button').forEach(b => b.classList.toggle('on', (b.dataset.cam === 'home' && !key) || b.dataset.cam === key));
}
document.querySelectorAll('#cam-overview button').forEach(b => b.addEventListener('click', () => select(b.dataset.cam === 'home' ? null : b.dataset.cam)));

// Bấm trực tiếp vào ống / trạm bơm trong cảnh
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (active !== 'overview' || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  const key = overview.pick(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1));
  if (key) select(key);
});

// Thanh thời gian
const scrub = $('ov-scrub');
let scrubbing = false;
scrub.addEventListener('pointerdown', () => { scrubbing = true; });
window.addEventListener('pointerup', () => { scrubbing = false; });
scrub.addEventListener('input', () => { sim.t = Number(scrub.value); });
function setPlay(p) { sim.playing = p; $('ov-play').textContent = p ? '❚❚ Tạm dừng' : '▶ Phát'; }
$('ov-play').addEventListener('click', () => setPlay(!sim.playing));

// Biểu đồ lưu lượng ống chính (bậc thang theo bước thuỷ lực 5 phút)
const SPARK = { w: 320, h: 86, l: 30, r: 8, t: 8, b: 20, qmax: 16 };
function buildSpark() {
  const s = SPARK, iw = s.w - s.l - s.r, ih = s.h - s.t - s.b;
  const X = t => s.l + t / NETWORK.duration * iw, Y = q => s.t + ih - q / s.qmax * ih;
  let d = '';
  TIMELINE.forEach((p, i) => {
    const x = X(p.t), y = Y(p.main.q);
    d += i === 0 ? `M${x},${y}` : `H${x}V${y}`;
  });
  const area = d + `H${X(NETWORK.duration)}V${Y(0)}H${X(0)}Z`;
  let g = '';
  for (const q of [0, 5, 10, 15]) g += `<line x1="${s.l}" x2="${s.w - s.r}" y1="${Y(q)}" y2="${Y(q)}" stroke="rgba(148,163,184,.15)"/><text x="${s.l - 6}" y="${Y(q) + 3.5}" text-anchor="end" fill="#8193a8" font-size="9.5" font-family="JetBrains Mono, monospace">${q}</text>`;
  for (const m of [0, 15, 30, 45, 60]) g += `<text x="${X(m * 60)}" y="${s.h - 5}" text-anchor="middle" fill="#8193a8" font-size="9.5" font-family="JetBrains Mono, monospace">${m}′</text>`;
  $('ov-spark').innerHTML = `${g}
    <path d="${area}" fill="rgba(56,189,248,.16)"/>
    <path d="${d}H${X(NETWORK.duration)}" fill="none" stroke="#38bdf8" stroke-width="2"/>
    <text x="${s.l + 4}" y="${s.t + 8}" fill="#8193a8" font-size="9.5">Q ống chính (L/s)</text>
    <line id="spark-cur" y1="${s.t}" y2="${s.t + ih}" stroke="#fbbf24" stroke-width="1.5"/>
    <circle id="spark-dot" r="4" fill="#fbbf24" stroke="#0a0f1a" stroke-width="1.5"/>`;
  return { X, Y };
}
const spark = buildSpark();

function velChip(el, v) {
  if (v < 0.3) { el.className = 'chip warn'; el.textContent = 'Vận tốc thấp < 0,3 m/s'; }
  else if (v > 2.0) { el.className = 'chip bad'; el.textContent = 'Vận tốc cao > 2 m/s'; }
  else { el.className = 'chip ok'; el.textContent = 'Vận tốc hợp lý'; }
}
let lastStep = -1;
function updateOverviewUI() {
  const s = sampleAt(sim.t);
  const mm = Math.floor(sim.t / 60), ss = Math.floor(sim.t % 60);
  $('ov-clock').textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  if (!scrubbing) scrub.value = Math.round(sim.t);
  const x = spark.X(sim.t);
  $('spark-cur').setAttribute('x1', x); $('spark-cur').setAttribute('x2', x);
  $('spark-dot').setAttribute('cx', x); $('spark-dot').setAttribute('cy', spark.Y(s.main.q));
  if (s.t === lastStep) return s;
  lastStep = s.t;
  $('ov-main-v').textContent = s.main.v.toFixed(2);
  $('ov-main-q').textContent = s.main.q.toFixed(1);
  $('ov-main-p').textContent = s.main.p.toFixed(1);
  $('ov-br-v').textContent = s.branch.v.toFixed(2);
  $('ov-br-q').textContent = s.branch.q.toFixed(1);
  $('ov-br-p').textContent = s.branch.p.toFixed(1);
  velChip($('ov-main-chip'), s.main.v);
  velChip($('ov-br-chip'), s.branch.v);
  return s;
}

const v3 = new THREE.Vector3();
function updatePins() {
  const w = window.innerWidth, h = window.innerHeight;
  for (const k in pins) {
    v3.copy(overview.anchors[k]).project(overview.camera);
    const vis = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1;
    pins[k].style.visibility = vis ? 'visible' : 'hidden';
    pins[k].style.transform = `translate(${(v3.x + 1) / 2 * w}px, ${(1 - v3.y) / 2 * h}px) translate(-50%, -100%)`;
  }
}

// =====================================================================
// DÒNG CHẢY TRONG ỐNG
// =====================================================================
const qIn = $('cfd-q'), dIn = $('cfd-d');
for (const m of MATERIALS) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = m.name; b.dataset.eps = m.eps;
  if (m.eps === cfd.state.roughnessMm) b.classList.add('on');
  b.addEventListener('click', () => {
    document.querySelectorAll('#cfd-mats button').forEach(x => x.classList.toggle('on', x === b));
    cfd.set({ roughnessMm: m.eps });
    refreshCfdUI();
    toast(`Vật liệu ${m.name} (ε = ${m.eps} mm)`);
  });
  $('cfd-mats').appendChild(b);
}
qIn.addEventListener('input', () => { cfd.set({ flowLs: Number(qIn.value) }); refreshCfdUI(); });
dIn.addEventListener('input', () => { cfd.set({ diameterMm: Number(dIn.value) }); refreshCfdUI(); });
document.querySelectorAll('#cfd-type button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('#cfd-type button').forEach(x => x.classList.toggle('on', x === b));
  cfd.set({ pipeType: b.dataset.type });
  toast(b.dataset.type === 'straight' ? 'Mô hình: đoạn ống thẳng' : 'Mô hình: cút cong chuyển hướng 90°');
}));
$('cfd-profile').addEventListener('change', e => cfd.set({ showProfileMesh: e.target.checked }));
$('cfd-play').addEventListener('click', () => {
  cfd.state.isPlaying = !cfd.state.isPlaying;
  $('cfd-play').textContent = cfd.state.isPlaying ? '❚❚ Tạm dừng' : '▶ Tiếp tục';
});
$('cfd-reset').addEventListener('click', () => { cfd.resetParticles(); toast('Đã rải lại hạt chất lỏng'); });
document.querySelectorAll('#cam-cfd button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('#cam-cfd button').forEach(x => x.classList.toggle('on', x === b));
  cfd.preset(b.dataset.cam);
}));

const REGIME = {
  laminar: ['info', 'Chảy tầng'],
  transitional: ['warn', 'Quá độ'],
  turbulent: ['bad', 'Chảy rối'],
};
function refreshCfdUI() {
  const s = cfd.state;
  qIn.value = s.flowLs; dIn.value = s.diameterMm;
  $('cfd-q-val').textContent = s.flowLs.toFixed(1);
  $('cfd-q-m3h').textContent = (s.flowLs * 3.6).toFixed(1);
  $('cfd-d-val').textContent = s.diameterMm;
  $('cfd-eps').textContent = `ε = ${s.roughnessMm} mm`;
  $('cfd-v').textContent = s.vAvg.toFixed(2);
  $('cfd-vmax').textContent = s.vMax.toFixed(2);
  $('cfd-re').textContent = Math.round(s.reynolds).toLocaleString('vi-VN');
  $('cfd-hf').textContent = s.hfPer100m < 10 ? s.hfPer100m.toFixed(3) : s.hfPer100m.toFixed(2);
  $('cfd-f').textContent = s.darcyF.toFixed(4);
  $('cfd-leg-mid').textContent = (s.vMax / 2).toFixed(2);
  $('cfd-leg-max').textContent = s.vMax.toFixed(2);
  const [cls, txt] = REGIME[s.regime];
  $('cfd-regime').className = 'chip ' + cls; $('cfd-regime').textContent = txt;
}

// Nạp Q, D từ ống trong mạng lưới (tại thời điểm đang xem)
function loadPipe(which) {
  const s = sampleAt(sim.t);
  const dn = NETWORK[which].dn, q = s[which].q;
  cfd.set({ flowLs: q, diameterMm: dn });
  refreshCfdUI();
  const t = $('ov-clock').textContent;
  $('cfd-load-note').textContent = `Đang hiển thị ${NETWORK[which].id} DN${dn}, Q = ${q.toFixed(1)} L/s lúc ${t}.`;
  document.querySelectorAll('#cfd-load button').forEach(b => b.classList.toggle('on', b.dataset.pipe === which));
}
document.querySelectorAll('#cfd-load button').forEach(b => b.addEventListener('click', () => loadPipe(b.dataset.pipe)));
$('ov-open-cfd').addEventListener('click', () => { loadPipe('main'); show('cfd'); toast('Đã nạp Q và D của ống chính P1'); });

refreshCfdUI();

// =====================================================================
// VÒNG LẶP
// =====================================================================
show(location.hash === '#dong-chay' ? 'cfd' : 'overview', { pushHash: false });
const clock = new THREE.Clock();
let elapsed = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  if (active === 'overview') {
    if (sim.playing && !scrubbing) sim.t = (sim.t + dt * sim.speed) % NETWORK.duration;
    const s = updateOverviewUI();
    overview.update(dt, elapsed, s);
    renderer.render(overview.scene, overview.camera);
    updatePins();
  } else {
    cfd.update(dt, elapsed);
    renderer.render(cfd.scene, cfd.camera);
  }
}
renderer.setAnimationLoop(frame);

// Cho Puppeteer / kiểm thử
window.__app = { show, sim, select, loadPipe, cfd, setPlay };
