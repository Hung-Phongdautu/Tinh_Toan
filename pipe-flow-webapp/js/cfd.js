// SPDX-License-Identifier: GPL-3.0-or-later
// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu
// Phần mềm tự do theo GNU GPL phiên bản 3 hoặc mới hơn; KHÔNG CÓ BẢO HÀNH. Xem tệp LICENSE.

// Mô phỏng dòng chảy trong ống: biên dạng vận tốc v(r), số Reynolds, tổn thất Darcy-Weisbach
// Chuyển từ bản Three.js r128 sang r160 (ES module)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const NU = 1.004e-6;     // độ nhớt động học của nước ở 20 °C (m²/s)
export const GRAVITY = 9.81;
const PARTICLE_COUNT = 1400;
const WORLD = { pipeLength: 16.0, elbowBendRadius: 5.5 };

export const MATERIALS = [
  { key: 'hdpe', name: 'HDPE', eps: 0.007 },
  { key: 'upvc', name: 'uPVC', eps: 0.0015 },
  { key: 'di', name: 'Gang dẻo', eps: 0.25 },
  { key: 'steel', name: 'Thép', eps: 0.045 },
];

// Tính thuỷ lực từ Q (L/s), D (mm), ε (mm) — hàm thuần, dùng chung cho giao diện
export function hydraulics(flowLs, diameterMm, roughnessMm) {
  const Q = flowLs / 1000, D = diameterMm / 1000, eps = roughnessMm / 1000;
  const area = Math.PI * (D / 2) ** 2;
  const vAvg = Q / area;
  const Re = vAvg * D / NU;
  let f, regime, n = 7.0, vMax;
  if (Re < 2300) {
    regime = 'laminar';
    f = Re > 1 ? 64 / Re : 64;
    vMax = 2 * vAvg;                                   // Hagen-Poiseuille
  } else {
    regime = Re <= 4000 ? 'transitional' : 'turbulent';
    f = 0.25 / Math.log10(eps / (3.7 * D) + 5.74 / Math.max(Re, 2300) ** 0.9) ** 2;   // Swamee-Jain
    n = Math.min(10.5, Math.max(5.5, 1 / Math.sqrt(f)));
    vMax = vAvg / ((2 * n * n) / ((n + 1) * (2 * n + 1)));
  }
  const hf100 = f * (100 / D) * vAvg ** 2 / (2 * GRAVITY);
  return { vAvg, vMax, reynolds: Re, darcyF: f, hfPer100m: hf100, regime, powerN: n };
}

export function createCfd(renderer) {
  const state = {
    flowLs: 35.0, diameterMm: 200, roughnessMm: 0.007,
    pipeType: 'straight', showProfileMesh: true, isPlaying: true,
    ...hydraulics(35.0, 200, 0.007),
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x090d16);
  scene.fog = new THREE.FogExp2(0x090d16, 0.018);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  camera.position.set(11.5, 6.8, 13.5);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.06;
  controls.minDistance = 2.5; controls.maxDistance = 45;

  scene.add(new THREE.AmbientLight(0x94a3b8, 2.2));
  const d1 = new THREE.DirectionalLight(0xe0f2fe, 2.6); d1.position.set(10, 18, 12); scene.add(d1);
  const d2 = new THREE.DirectionalLight(0x38bdf8, 1.3); d2.position.set(-12, -8, -10); scene.add(d2);
  const grid = new THREE.GridHelper(36, 36, 0x1e293b, 0x111a2c);
  grid.position.y = -3.2; scene.add(grid);

  const pipeGroup = new THREE.Group(); scene.add(pipeGroup);
  const profileGroup = new THREE.Group(); scene.add(profileGroup);
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const particles = [];
  let particleMesh = null;
  let elbowCurve = createElbowCurve();

  function visualRadius() { return 0.85 + (state.diameterMm - 50) / 450 * 1.20; }

  function localVelocity(rho) {
    const r = Math.min(0.995, Math.max(0, rho));
    if (state.regime === 'laminar') return state.vMax * (1 - r * r);
    const vT = state.vMax * Math.pow(1 - r, 1 / state.powerN);
    if (state.regime === 'transitional') {
      const a = (state.reynolds - 2300) / 1700;
      return 2 * state.vAvg * (1 - r * r) * (1 - a) + vT * a;
    }
    return vT;
  }

  // Thang màu CFD: xanh đậm → cyan → xanh lá → vàng → đỏ (giá trị sRGB như bản gốc)
  function speedColor(t, out) {
    t = Math.min(1, Math.max(0, t));
    let r, g, b;
    if (t < 0.25) { r = 0.11 + t * 0.1; g = 0.30 + t * 1.6; b = 0.85 + t * 0.2; }
    else if (t < 0.5) { const k = (t - 0.25) / 0.25; r = 0.04 + k * 0.09; g = 0.71 + k * 0.06; b = 0.83 - k * 0.46; }
    else if (t < 0.78) { const k = (t - 0.5) / 0.28; r = 0.13 + k * 0.79; g = 0.77 - k * 0.07; b = 0.37 - k * 0.32; }
    else { const k = (t - 0.78) / 0.22; r = 0.92 + k * 0.04; g = 0.70 - k * 0.43; b = 0.05 + k * 0.22; }
    return out.setRGB(r, g, b, THREE.SRGBColorSpace);
  }

  function clear(group) {
    while (group.children.length) {
      const o = group.children[0];
      o.traverse(c => { c.geometry?.dispose(); c.material?.dispose?.(); });
      group.remove(o);
    }
  }

  function createElbowCurve() {
    const Rb = WORLD.elbowBendRadius, L = 4.2, ox = -1.2, oz = -1.2;
    const path = new THREE.CurvePath();
    path.add(new THREE.LineCurve3(new THREE.Vector3(-L + ox, 0, -Rb + oz), new THREE.Vector3(ox, 0, -Rb + oz)));
    const arc = [];
    for (let i = 0; i <= 24; i++) {
      const th = -Math.PI / 2 + (Math.PI / 2) * (i / 24);
      arc.push(new THREE.Vector3(ox + Rb * Math.cos(th), 0, oz + Rb * Math.sin(th)));
    }
    path.add(new THREE.CatmullRomCurve3(arc));
    path.add(new THREE.LineCurve3(new THREE.Vector3(Rb + ox, 0, oz), new THREE.Vector3(Rb + ox, 0, L + oz)));
    return path;
  }

  function buildPipe() {
    clear(pipeGroup);
    const R = visualRadius();
    const wall = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, roughness: 0.15, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 });
    const inMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.65, transparent: true, opacity: 0.78 });
    const outMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.65, transparent: true, opacity: 0.78 });

    if (state.pipeType === 'straight') {
      const L = WORLD.pipeLength;
      const g = new THREE.CylinderGeometry(R, R, L, 48, 1, true); g.rotateZ(Math.PI / 2);
      pipeGroup.add(new THREE.Mesh(g, wall));
      for (let i = 0; i <= 9; i++) {
        const tg = new THREE.TorusGeometry(R, (i === 0 || i === 9) ? 0.045 : 0.015, 12, 48); tg.rotateY(Math.PI / 2);
        const ring = new THREE.Mesh(tg, ringMat); ring.position.x = -L / 2 + L * i / 9; pipeGroup.add(ring);
      }
      const fg = new THREE.TorusGeometry(R + 0.16, 0.12, 16, 48); fg.rotateY(Math.PI / 2);
      const fi = new THREE.Mesh(fg, inMat); fi.position.x = -L / 2; pipeGroup.add(fi);
      const fo = new THREE.Mesh(fg.clone(), outMat); fo.position.x = L / 2; pipeGroup.add(fo);
      pipeGroup.add(new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(-L / 2 - 1.6, 0, 0), 1.2, 0x38bdf8, 0.35, 0.25));
    } else {
      const curve = elbowCurve;
      pipeGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 64, R, 36, false), wall));
      for (let i = 0; i <= 10; i++) {
        const u = i / 10;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(R, (i === 0 || i === 10) ? 0.045 : 0.015, 12, 36), ringMat);
        ring.position.copy(curve.getPointAt(u));
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangentAt(u).normalize());
        pipeGroup.add(ring);
      }
      const fg = new THREE.TorusGeometry(R + 0.16, 0.12, 16, 36);
      const t0 = curve.getTangentAt(0).normalize(), t1 = curve.getTangentAt(1).normalize();
      const fi = new THREE.Mesh(fg, inMat); fi.position.copy(curve.getPointAt(0)); fi.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t0); pipeGroup.add(fi);
      const fo = new THREE.Mesh(fg.clone(), outMat); fo.position.copy(curve.getPointAt(1)); fo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t1); pipeGroup.add(fo);
      pipeGroup.add(new THREE.ArrowHelper(t0, curve.getPointAt(0).addScaledVector(t0, -1.6), 1.2, 0x38bdf8, 0.35, 0.25));
    }
  }

  // Lưới mặt cắt 3D biểu diễn biên dạng vận tốc tại giữa ống
  function buildProfile() {
    clear(profileGroup);
    if (!state.showProfileMesh || state.pipeType !== 'straight') return;
    const R = visualRadius(), NR = 20, NA = 36, BULGE = 2.6;
    const pos = [], col = [], idx = [];
    for (let i = 0; i <= NR; i++) {
      const rho = i / NR;
      const nv = state.vMax > 0 ? localVelocity(rho) / state.vMax : 0;
      speedColor(nv, tmpColor);
      for (let j = 0; j <= NA; j++) {
        const th = j / NA * Math.PI * 2;
        pos.push(nv * BULGE, rho * R * Math.cos(th), rho * R * Math.sin(th));
        col.push(tmpColor.r, tmpColor.g, tmpColor.b);
      }
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
      const a = i * (NA + 1) + j, b = a + NA + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    profileGroup.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, wireframe: true, transparent: true, opacity: 0.5 })));
  }

  function initParticles() {
    if (particleMesh) { scene.remove(particleMesh); particleMesh.geometry.dispose(); particleMesh.material.dispose(); }
    particleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.052, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1 }), PARTICLE_COUNT);
    particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    particleMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PARTICLE_COUNT * 3), 3);
    particles.length = 0;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      particles.push({ s: Math.random(), rho: Math.sqrt(Math.random()) * 0.97, theta: Math.random() * Math.PI * 2, phase: Math.random() * Math.PI * 2 });
    }
    scene.add(particleMesh);
  }

  const UP = new THREE.Vector3(0, 1, 0), XAX = new THREE.Vector3(1, 0, 0);
  const cPt = new THREE.Vector3(), tan = new THREE.Vector3(), bin = new THREE.Vector3(), off = new THREE.Vector3();
  function updateParticles(dt, elapsed) {
    const R = visualRadius();
    const turbulent = state.regime !== 'laminar';
    const ti = turbulent ? Math.min(0.28, 0.04 * Math.log10(Math.max(state.reynolds, 2300) / 1000)) : 0;
    const totalLen = state.pipeType === 'straight' ? WORLD.pipeLength : elbowCurve.getLength();
    const VIS = 2.6;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = particles[i];
      if (turbulent && state.vAvg > 0.001) {
        p.rho = Math.min(0.97, Math.max(0.02, p.rho + Math.sin(elapsed * 5 + p.phase + p.s * 12) * ti * dt));
        p.theta += Math.cos(elapsed * 4.2 + p.phase) * ti * 2.2 * dt;
      }
      const vL = localVelocity(p.rho);
      p.s += vL * VIS / totalLen * dt;
      if (p.s >= 1) { p.s -= 1; p.rho = Math.sqrt(Math.random()) * 0.97; p.theta = Math.random() * Math.PI * 2; }
      const rd = p.rho * R;
      if (state.pipeType === 'straight') {
        dummy.position.set(-WORLD.pipeLength / 2 + p.s * WORLD.pipeLength, rd * Math.cos(p.theta), rd * Math.sin(p.theta));
        dummy.quaternion.identity();
      } else {
        const u = Math.min(0.9999, Math.max(0, p.s));
        elbowCurve.getPointAt(u, cPt);
        elbowCurve.getTangentAt(u, tan).normalize();
        bin.crossVectors(tan, UP).normalize();
        off.set(0, 0, 0).addScaledVector(UP, rd * Math.cos(p.theta)).addScaledVector(bin, rd * Math.sin(p.theta));
        dummy.position.copy(cPt).add(off);
        dummy.quaternion.setFromUnitVectors(XAX, tan);
      }
      dummy.scale.set(1 + Math.min(1.6, vL * 0.45), 1, 1);
      dummy.updateMatrix();
      particleMesh.setMatrixAt(i, dummy.matrix);
      particleMesh.setColorAt(i, speedColor(state.vMax > 0 ? vL / state.vMax : 0, tmpColor));
    }
    particleMesh.instanceMatrix.needsUpdate = true;
    particleMesh.instanceColor.needsUpdate = true;
  }

  // Thay đổi tham số; tự dựng lại hình học khi cần
  function set(params) {
    const geomChanged = ('diameterMm' in params && params.diameterMm !== state.diameterMm) ||
                        ('pipeType' in params && params.pipeType !== state.pipeType);
    Object.assign(state, params);
    Object.assign(state, hydraulics(state.flowLs, state.diameterMm, state.roughnessMm));
    if (geomChanged) buildPipe();
    buildProfile();
  }

  let fly = null;
  const PRESETS = { iso: [11.5, 6.8, 13.5], cross: [-13.5, 0.2, 0.01], side: [0, 0.6, 15.5] };
  function preset(name) { fly = { pos: new THREE.Vector3(...PRESETS[name]), target: new THREE.Vector3() }; }
  controls.addEventListener('start', () => { fly = null; });

  function update(dt, elapsed) {
    if (state.isPlaying) updateParticles(dt, elapsed);
    if (fly) {
      const k = 1 - Math.pow(0.004, dt);
      camera.position.lerp(fly.pos, k);
      controls.target.lerp(fly.target, k);
      if (camera.position.distanceTo(fly.pos) < 0.05) fly = null;
    }
    controls.update();
  }

  buildPipe(); buildProfile(); initParticles();
  return { scene, camera, controls, state, set, update, preset, resetParticles: initParticles };
}
