// SPDX-License-Identifier: GPL-3.0-or-later
// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu
// Phần mềm tự do theo GNU GPL phiên bản 3 hoặc mới hơn; KHÔNG CÓ BẢO HÀNH. Xem tệp LICENSE.

// Cảnh tổng quan: khối địa hình cắt lớp với cửa thu, trạm bơm, ống chính, ống nhánh
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function createOverview(renderer) {
  const rand = mulberry32(20261127);
  const rr = (a, b) => a + (b - a) * rand();

  // ---------- texture vẽ bằng canvas ----------
  function canvasTex(size, draw, repeat = [1, 1]) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = 4;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function speckle(g, s, base, cols, n, rmin, rmax) {
    g.fillStyle = base; g.fillRect(0, 0, s, s);
    for (let i = 0; i < n; i++) {
      g.fillStyle = cols[Math.floor(rand() * cols.length)];
      g.globalAlpha = rr(0.25, 0.9);
      g.beginPath(); g.arc(rand() * s, rand() * s, rr(rmin, rmax), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }
  const texGrass = canvasTex(256, (g, s) => speckle(g, s, '#6fa83a', ['#5c9530', '#82bb47', '#4f8a2a', '#93c95a'], 2600, 0.8, 2.6));
  const texSoil = (rep) => canvasTex(256, (g, s) => speckle(g, s, '#8a5a34', ['#6f4526', '#9c6a40', '#5e3a20', '#a77b52', '#b9a58c'], 2200, 0.6, 3.2), rep);
  const texEarth = (rep) => canvasTex(256, (g, s) => {
    speckle(g, s, '#6b3f22', ['#5a331b', '#7a4a2a', '#4b2a16'], 1600, 0.8, 3.0);
    g.globalAlpha = 0.35;
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = rand() < 0.5 ? '#8c5a35' : '#4a2914';
      g.lineWidth = rr(1, 4);
      g.beginPath();
      const y0 = rand() * s;
      g.moveTo(0, y0);
      for (let x = 0; x <= s; x += 16) g.lineTo(x, y0 + Math.sin(x * 0.05 + i) * 4);
      g.stroke();
    }
    g.globalAlpha = 1;
  }, rep);
  const texGravel = (rep) => canvasTex(256, (g, s) => speckle(g, s, '#8d8a84', ['#6d6a66', '#a9a59e', '#bdb8ae', '#5a5753', '#9c9285'], 3000, 1.5, 4.5), rep);
  const texConcrete = (rep) => canvasTex(256, (g, s) => speckle(g, s, '#c9c7c1', ['#b8b6b0', '#d8d6d0', '#a9a7a2'], 1800, 0.5, 2.0), rep);
  const makeFlowTex = (rep) => canvasTex(256, (g, s) => {
    const grd = g.createLinearGradient(0, 0, s, 0);
    grd.addColorStop(0, '#1e88e5'); grd.addColorStop(0.5, '#4fc3f7'); grd.addColorStop(1, '#1e88e5');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = rand() < 0.5 ? 'rgba(255,255,255,0.55)' : 'rgba(178,235,255,0.7)';
      g.lineWidth = rr(1, 3.5);
      const x = rand() * s, y = rand() * s, L = rr(20, 90);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(-3, 3), y + L); g.stroke();
    }
    for (let i = 0; i < 70; i++) {
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath(); g.arc(rand() * s, rand() * s, rr(1, 3), 0, Math.PI * 2); g.fill();
    }
  }, rep);
  const texRipple = canvasTex(256, (g, s) => {
    g.fillStyle = '#3aa0cf'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) {
      g.strokeStyle = rand() < 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(20,90,140,0.35)';
      g.lineWidth = rr(1, 2.5);
      const x = rand() * s, y = rand() * s, L = rr(10, 40);
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + L / 2, y - 4, x + L, y); g.stroke();
    }
  }, [3, 3]);

  // ---------- cảnh, ánh sáng, camera ----------
  const scene = new THREE.Scene();
  scene.background = canvasTex(512, (g, s) => {
    const grd = g.createLinearGradient(0, 0, 0, s);
    grd.addColorStop(0, '#dfeef3'); grd.addColorStop(0.45, '#c3dce6'); grd.addColorStop(1, '#6f9fb6');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
  });
  scene.fog = new THREE.Fog(0xbcd6e0, 70, 160);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight(0xe8f4ff, 0x6b5a45, 0.9));
  const sun = new THREE.DirectionalLight(0xfff2dc, 3.0);
  sun.position.set(14, 26, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 300);
  const HOME = { pos: new THREE.Vector3(26, 22, 30), target: new THREE.Vector3(-0.8, -1.8, 0.2) };
  camera.position.copy(HOME.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(HOME.target);
  controls.enableDamping = true; controls.dampingFactor = 0.07;
  controls.minDistance = 8; controls.maxDistance = 80;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.update();

  // ---------- helpers ----------
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.0, ...o });
  function mesh(geo, mat, x = 0, y = 0, z = 0, parent = scene) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function boxMM(x0, x1, y0, y1, z0, z1, mat, parent = scene) {
    return mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, parent);
  }
  function cylBetween(a, b, r, mat, parent = scene, seg = 32, open = false) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const m = mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), seg, 1, open), mat, 0, 0, 0, parent);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    return m;
  }
  function gableRoof(w, d, h, mat, overhang = 0.15) {
    const s = new THREE.Shape();
    s.moveTo(-d / 2 - overhang, 0); s.lineTo(d / 2 + overhang, 0); s.lineTo(0, h); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: w + overhang * 2, bevelEnabled: false });
    g.translate(0, 0, -(w + overhang * 2) / 2);
    g.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  const X0 = -9, X1 = 9, Z0 = -6, Z1 = 6;
  const Y_GRASS = 0, Y_SOIL = -1.2, Y_GRAVEL = -3.2, Y_BASE = -5.6;
  const TRENCH = { z0: 1.5, z1: 4.5 };
  const BTRENCH = { x0: 4.3, x1: 5.7 };
  const PIPE = { r: 0.72, y: Y_SOIL + 0.74, z: 3.0, x0: -7.2, x1: X1 + 0.02 };

  // ---------- 1) khối đất ----------
  function soilBlock(x0, x1, z0, z1) {
    const sx = x1 - x0, sz = z1 - z0, sy = Y_GRASS - Y_SOIL;
    const sideX = std(0xffffff, { map: texSoil([sz / 3, sy / 3]), roughness: 0.95 });
    const sideZ = std(0xffffff, { map: texSoil([sx / 3, sy / 3]), roughness: 0.95 });
    const tmap = texGrass.clone(); tmap.repeat.set(sx / 3, sz / 3); tmap.needsUpdate = true;
    const top = std(0xffffff, { map: tmap, roughness: 0.95 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), [sideX, sideX, top, sideX, sideZ, sideZ]);
    m.position.set((x0 + x1) / 2, (Y_SOIL + Y_GRASS) / 2, (z0 + z1) / 2);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }
  soilBlock(X0, BTRENCH.x0, Z0, TRENCH.z0);
  soilBlock(BTRENCH.x1, X1, Z0, TRENCH.z0);
  soilBlock(X0, X1, TRENCH.z1, Z1);
  soilBlock(X0, -7.2, TRENCH.z0, TRENCH.z1);

  const SX = X1 - X0, SZ = Z1 - Z0;
  const gv = (rep) => std(0xffffff, { map: texGravel(rep), roughness: 1 });
  const gravel = new THREE.Mesh(new THREE.BoxGeometry(SX, Y_SOIL - Y_GRAVEL, SZ),
    [gv([SZ / 2, 1]), gv([SZ / 2, 1]), gv([SX / 2, SZ / 2]), std(0x666666), gv([SX / 2, 1]), gv([SX / 2, 1])]);
  gravel.position.set(0, (Y_SOIL + Y_GRAVEL) / 2, 0);
  gravel.castShadow = gravel.receiveShadow = true;
  scene.add(gravel);
  const ea = (rep) => std(0xffffff, { map: texEarth(rep), roughness: 1 });
  boxMM(X0, X1, Y_BASE, Y_GRAVEL, Z0, Z1, [ea([SZ / 4, 1]), ea([SZ / 4, 1]), std(0x5a3a20), std(0x3b2414), ea([SX / 4, 1]), ea([SX / 4, 1])]);

  {
    const spots = [];
    const add = (n, fn) => { for (let i = 0; i < n; i++) spots.push(fn()); };
    add(1500, () => [rr(X0, X1), rr(Y_GRAVEL + 0.05, Y_SOIL - 0.05), Z1 + rr(-0.04, 0.05)]);
    add(1000, () => [X1 + rr(-0.04, 0.05), rr(Y_GRAVEL + 0.05, Y_SOIL - 0.05), rr(Z0, Z1)]);
    add(800, () => [rr(-7.2, X1), Y_SOIL + rr(-0.02, 0.04), rr(TRENCH.z0, TRENCH.z1)]);
    add(240, () => [rr(BTRENCH.x0, BTRENCH.x1), Y_SOIL + rr(-0.02, 0.04), rr(Z0, TRENCH.z0)]);
    const im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), std(0xffffff, { roughness: 0.9 }), spots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), c = new THREE.Color();
    const palette = [0x8e8b85, 0xa7a39b, 0x6e6b66, 0xbab4a8, 0x958b7d, 0x7d7872];
    spots.forEach((p, i) => {
      e.set(rand() * 6, rand() * 6, rand() * 6); q.setFromEuler(e);
      const s = rr(0.07, 0.17); sc.set(s * rr(0.8, 1.3), s * rr(0.6, 1), s * rr(0.8, 1.3));
      m4.compose(new THREE.Vector3(...p), q, sc);
      im.setMatrixAt(i, m4);
      im.setColorAt(i, c.setHex(palette[i % palette.length]).multiplyScalar(rr(0.85, 1.1)));
    });
    im.castShadow = im.receiveShadow = true;
    scene.add(im);
  }

  const seaTex = texRipple.clone(); seaTex.repeat.set(30, 30); seaTex.needsUpdate = true;
  const sea = mesh(new THREE.PlaneGeometry(400, 400), std(0x5d8ea3, { map: seaTex, roughness: 0.25, metalness: 0.1 }), 0, Y_BASE - 1.5, 0);
  sea.rotation.x = -Math.PI / 2; sea.castShadow = false;
  const riverMat = new THREE.MeshPhysicalMaterial({
    color: 0x2fb4e8, roughness: 0.05, transparent: true, opacity: 0.8, clearcoat: 1, clearcoatRoughness: 0.1, depthWrite: false,
  });
  boxMM(-15, X0, Y_BASE, -0.45, Z0, Z1, riverMat).castShadow = false;
  const riverTop = mesh(new THREE.PlaneGeometry(6, 12), std(0xffffff, { map: texRipple, roughness: 0.15, transparent: true, opacity: 0.55 }), -12, -0.44, 0);
  riverTop.rotation.x = -Math.PI / 2; riverTop.castShadow = false;

  // ---------- 2) cửa thu nước ----------
  const matConcrete = std(0xffffff, { map: texConcrete([2, 2]), roughness: 0.85 });
  boxMM(-9.4, -7.2, -2.4, 0.5, 1.2, 1.6, matConcrete);
  boxMM(-9.4, -7.2, -2.4, 0.5, 4.4, 4.8, matConcrete);
  boxMM(-7.6, -7.2, -2.4, 0.5, 1.6, 4.4, matConcrete);
  boxMM(-9.4, -7.2, -2.4, -2.0, 1.6, 4.4, matConcrete);
  boxMM(-9.6, -7.0, 0.5, 0.75, 1.0, 5.0, matConcrete);
  boxMM(-9.38, -7.62, -2.0, -0.55, 1.62, 4.38, riverMat).castShadow = false;
  const matSteel = std(0x5d6b73, { metalness: 0.7, roughness: 0.35 });
  for (let z = 1.75; z <= 4.3; z += 0.22) boxMM(-9.48, -9.4, -1.8, 0.5, z - 0.03, z + 0.03, matSteel);
  for (const y of [-1.0, -0.1]) boxMM(-9.5, -9.4, y - 0.04, y + 0.04, 1.6, 4.4, matSteel);

  // ---------- 3) ống chính, ống nhánh ----------
  const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.03, transmission: 1.0, thickness: 0.08, ior: 1.45,
    transparent: true, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, envMapIntensity: 1.2,
  });
  const flowTexMain = makeFlowTex([3, 6]);
  const flowTexBranch = makeFlowTex([2, 5]);
  const matFlow = (map) => new THREE.MeshStandardMaterial({ map, color: 0x9fd8ff, roughness: 0.2, emissive: 0x0a4f96, emissiveIntensity: 0.35 });
  function glassPipe(a, b, r, flowTex, key) {
    cylBetween(a, b, r, matGlass, scene, 48, true).castShadow = false;
    const inner = cylBetween(a, b, r * 0.86, matFlow(flowTex), scene, 40);
    inner.castShadow = false;
    inner.userData.key = key;
    return inner;
  }
  const mainInner = glassPipe([PIPE.x0, PIPE.y, PIPE.z], [PIPE.x1, PIPE.y, PIPE.z], PIPE.r, flowTexMain, 'main');
  const matFlange = std(0x9aa5ab, { metalness: 0.8, roughness: 0.3 });
  for (let x = -6.5; x <= 8.6; x += 3.0) cylBetween([x - 0.1, PIPE.y, PIPE.z], [x + 0.1, PIPE.y, PIPE.z], PIPE.r + 0.1, matFlange);
  for (let x = -5.0; x <= 8.0; x += 3.0) boxMM(x - 0.25, x + 0.25, Y_SOIL, PIPE.y - PIPE.r + 0.12, PIPE.z - 0.55, PIPE.z + 0.55, matConcrete);

  const BR = { r: 0.36, y: Y_SOIL + 0.38, x: 5.0 };
  const branchInner = glassPipe([BR.x, BR.y, PIPE.z - PIPE.r * 0.6], [BR.x, BR.y, Z0 - 0.02], BR.r, flowTexBranch, 'branch');
  cylBetween([BR.x, BR.y, PIPE.z - PIPE.r * 0.9], [BR.x, BR.y, PIPE.z - PIPE.r - 0.25], BR.r + 0.08, matFlange);
  for (let z = -4.5; z <= 0.5; z += 2.5) cylBetween([BR.x, BR.y, z - 0.07], [BR.x, BR.y, z + 0.07], BR.r + 0.07, matFlange);

  const matPVC = std(0xb9c2c8, { roughness: 0.35, metalness: 0.1 });
  const matPVCin = std(0x2c3135, { roughness: 0.9 });
  const spares = [];
  for (const y of [-1.75, -2.45]) {
    const m = cylBetween([-3.0, y, Z1 + 0.04], [X1 + 0.35, y, Z1 + 0.04], 0.26, matPVC);
    m.userData.key = 'spare'; spares.push(m);
    cylBetween([X1 + 0.36, y, Z1 + 0.04], [X1 + 0.37, y, Z1 + 0.04], 0.19, matPVCin);
  }

  // ---------- 4) trạm bơm ----------
  const pump = new THREE.Group(); pump.position.set(-4.6, 0, -3.3); scene.add(pump);
  const matWall = std(0xe9e6df, { map: texConcrete([2, 1]), roughness: 0.8 });
  boxMM(-2.0, 2.0, 0, 0.12, -1.7, 1.7, matConcrete, pump);
  boxMM(-2.0, 2.0, 0, 2.2, -1.7, -1.5, matWall, pump);
  boxMM(-2.0, -1.8, 0, 2.2, -1.5, 1.7, matWall, pump);
  boxMM(1.8, 2.0, 0, 2.2, -1.5, 1.7, matWall, pump);
  boxMM(1.78, 2.02, 0.9, 1.6, -0.9, 0.3, std(0x2d3e4a, { roughness: 0.15, metalness: 0.4 }), pump);
  boxMM(-2.0, -0.9, 0, 2.2, 1.5, 1.7, matWall, pump);
  boxMM(-2.0, 2.0, 1.75, 2.2, 1.5, 1.7, matWall, pump);
  const roof = gableRoof(4.3, 3.4, 1.1, std(0x5b6470, { roughness: 0.55, metalness: 0.3 }), 0.25);
  roof.position.set(0, 2.2, 0); pump.add(roof);
  const matPumpBlue = std(0x1f6fbf, { roughness: 0.35, metalness: 0.4 });
  const matPipeBlue = std(0x2a5d8f, { roughness: 0.35, metalness: 0.5 });
  const impellers = [];
  for (const px of [-1.0, 0.0, 1.0]) {
    boxMM(px - 0.35, px + 0.35, 0.12, 0.3, -0.8, 0.9, matSteel, pump);
    cylBetween([px, 0.6, 0.0], [px, 0.6, 0.85], 0.27, matPumpBlue, pump);
    cylBetween([px, 0.6, -0.15], [px, 0.6, -0.55], 0.42, matPumpBlue, pump);
    cylBetween([px, 1.0, -0.4], [px, 1.6, -0.4], 0.13, matPipeBlue, pump);
    const fan = new THREE.Group(); fan.position.set(px, 0.6, 0.88); pump.add(fan);   // quạt làm mát động cơ
    for (let k = 0; k < 4; k++) {
      const b = boxMM(-0.03, 0.03, 0, 0.22, -0.01, 0.01, std(0xd0d7dc, { metalness: 0.6 }), fan);
      b.rotation.z = k * Math.PI / 2;
    }
    impellers.push(fan);
  }
  cylBetween([-1.4, 1.6, -0.4], [1.9, 1.6, -0.4], 0.17, matPipeBlue, pump);
  {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.7, 1.6, -3.7), new THREE.Vector3(-2.2, 1.5, -3.7),
      new THREE.Vector3(-2.0, 1.1, -2.6), new THREE.Vector3(-2.0, 0.6, 0.5),
      new THREE.Vector3(-2.0, 0.55, 2.2), new THREE.Vector3(-2.0, PIPE.y + 0.4, PIPE.z - 0.1),
    ], false, 'catmullrom', 0.2);
    mesh(new THREE.TubeGeometry(path, 80, 0.2, 20, false), matPipeBlue);
  }

  // ---------- 5) nhà, cây, bãi bê tông ----------
  function house(x, z, rot, wallColor, roofColor) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
    boxMM(-0.85, 0.85, 0, 1.1, -0.65, 0.65, std(wallColor, { roughness: 0.8 }), g);
    const r = gableRoof(1.7, 1.3, 0.75, std(roofColor, { roughness: 0.6 }), 0.15);
    r.position.y = 1.1; g.add(r);
    const win = std(0x34495e, { roughness: 0.1, metalness: 0.5 });
    boxMM(-0.6, -0.2, 0.5, 0.85, 0.651, 0.67, win, g);
    boxMM(0.2, 0.6, 0.5, 0.85, 0.651, 0.67, win, g);
    boxMM(-0.15, 0.15, 0, 0.6, 0.651, 0.68, std(0x7b4a2a), g);
  }
  house(6.6, -4.8, 0.1, 0xf3efe6, 0x4e5a66);
  house(8.2, -2.9, -0.15, 0xe8e2d6, 0x6b4f3f);
  house(6.6, -2.1, 0.05, 0xf6f3ec, 0x5b6470);
  house(8.3, -5.2, 0.2, 0xece6da, 0x4e5a66);
  for (const [x, z, s] of [[-8.3, -5.3, 1.1], [-7.5, -1.2, 0.9], [-1.0, -5.4, 1.0], [3.6, -5.3, 1.2], [8.6, -0.9, 0.9], [-8.4, 5.4, 0.8], [8.5, 5.4, 0.8]]) {
    mesh(new THREE.CylinderGeometry(0.06 * s, 0.09 * s, 0.6 * s, 8), std(0x6d4c2f), x, 0.3 * s, z);
    mesh(new THREE.IcosahedronGeometry(0.45 * s, 1), std(0x3f8f3a, { roughness: 0.9, flatShading: true }), x, 0.85 * s, z);
  }
  boxMM(5.8, 9.0, 0, 0.06, -1.1, 1.45, matConcrete);

  // ---------- 6) xe cẩu, máy đào ----------
  const matYellow = std(0xf2b51b, { roughness: 0.45, metalness: 0.25 });
  const matDark = std(0x2b2b2b, { roughness: 0.8 });
  const matCabGlass = std(0x3d5566, { roughness: 0.05, metalness: 0.6 });
  const crane = new THREE.Group(); crane.position.set(0.6, 0, -3.4); scene.add(crane);
  boxMM(-1.8, 1.8, 0.35, 0.95, -0.6, 0.6, matYellow, crane);
  for (const wx of [-1.3, -0.4, 1.2]) for (const wz of [-0.62, 0.62]) cylBetween([wx, 0.32, wz - 0.12], [wx, 0.32, wz + 0.12], 0.32, matDark, crane, 20);
  boxMM(1.0, 1.8, 0.95, 1.75, -0.55, 0.55, matYellow, crane);
  boxMM(1.45, 1.82, 1.15, 1.65, -0.5, 0.5, matCabGlass, crane);
  for (const a of [-1.7, 1.7]) for (const b of [-1, 1]) boxMM(a - 0.08, a + 0.08, 0, 0.5, b * 0.95 - 0.08, b * 0.95 + 0.08, matDark, crane);
  boxMM(-1.1, 0.1, 0.95, 1.55, -0.5, 0.5, matYellow, crane);
  const BOOM_PIVOT = new THREE.Vector3(0.2, 1.45, -3.4);
  const HOOK = new THREE.Vector2(1.6, PIPE.z + 0.1);
  const boomTip = new THREE.Vector3(HOOK.x, 6.6, HOOK.y);
  cylBetween(BOOM_PIVOT.toArray(), boomTip.toArray(), 0.16, matYellow);
  cylBetween(BOOM_PIVOT.clone().lerp(boomTip, 0.02).toArray(), BOOM_PIVOT.clone().lerp(boomTip, 0.55).toArray(), 0.21, matYellow);
  cylBetween([0.4, 1.4, -3.4], BOOM_PIVOT.clone().lerp(boomTip, 0.3).toArray(), 0.09, matSteel);
  const matCable = std(0x222222, { roughness: 0.5 });
  const cable = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), matCable);
  const hangPipe = new THREE.Group(); scene.add(hangPipe);
  cylBetween([-1.4, 0, 0], [1.4, 0, 0], 0.4, matPVC, hangPipe);
  cylBetween([-1.41, 0, 0], [-1.42, 0, 0], 0.3, matPVCin, hangPipe);
  cylBetween([1.41, 0, 0], [1.42, 0, 0], 0.3, matPVCin, hangPipe);
  for (const dx of [-0.9, 0.9]) {
    const s = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), matCable, 0, 0, 0, hangPipe);
    const A = new THREE.Vector3(dx, 0.38, 0), B = new THREE.Vector3(0, 1.1, 0);
    s.position.copy(A).add(B).multiplyScalar(0.5);
    s.scale.y = A.distanceTo(B);
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  }
  const exc = new THREE.Group(); exc.position.set(7.4, 0.06, 0.2); exc.rotation.y = -Math.PI / 2 - 0.35; scene.add(exc);
  boxMM(-1.1, 1.1, 0, 0.45, -0.85, -0.45, matDark, exc);
  boxMM(-1.1, 1.1, 0, 0.45, 0.45, 0.85, matDark, exc);
  boxMM(-1.0, 1.0, 0.45, 1.05, -0.75, 0.75, matYellow, exc);
  boxMM(-0.1, 0.75, 1.05, 1.85, -0.7, 0.05, matYellow, exc);
  boxMM(0.2, 0.77, 1.25, 1.75, -0.66, 0.0, matCabGlass, exc);
  const arm1 = new THREE.Group(); arm1.position.set(0.6, 1.0, 0.35); exc.add(arm1);
  boxMM(0, 2.2, -0.14, 0.14, -0.14, 0.14, matYellow, arm1);
  const arm2 = new THREE.Group(); arm2.position.set(2.2, 0, 0); arm1.add(arm2);
  boxMM(0, 1.6, -0.11, 0.11, -0.11, 0.11, matYellow, arm2);
  const bucket = new THREE.Group(); bucket.position.set(1.6, 0, 0); arm2.add(bucket);
  boxMM(-0.05, 0.45, -0.3, 0.1, -0.32, 0.32, matSteel, bucket);

  // ---------- 7) công nhân ----------
  const matVest = std(0xff7a1a, { roughness: 0.55 });
  const matReflect = std(0xe9f0f2, { roughness: 0.2, metalness: 0.3 });
  const matPants = std(0x24344d, { roughness: 0.8 });
  const matSkin = std(0xc98f62, { roughness: 0.7 });
  const matHatY = std(0xffd21f, { roughness: 0.35 });
  const matHatW = std(0xf4f4f4, { roughness: 0.35 });
  const workers = [];
  function worker(x, y, z, rot, o = {}) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; g.scale.setScalar(0.95); scene.add(g);
    for (const s of [-0.12, 0.12]) boxMM(s - 0.09, s + 0.09, 0, 0.78, -0.1, 0.1, matPants, g);
    boxMM(-0.25, 0.25, 0.78, 1.42, -0.15, 0.15, matVest, g);
    boxMM(-0.255, 0.255, 1.0, 1.06, -0.155, 0.155, matReflect, g);
    const armL = new THREE.Group(); armL.position.set(-0.31, 1.38, 0); g.add(armL);
    const armR = new THREE.Group(); armR.position.set(0.31, 1.38, 0); g.add(armR);
    boxMM(-0.07, 0.07, -0.62, 0, -0.07, 0.07, matVest, armL);
    boxMM(-0.07, 0.07, -0.62, 0, -0.07, 0.07, matVest, armR);
    mesh(new THREE.SphereGeometry(0.15, 16, 12), matSkin, 0, 1.6, 0, g);
    const hat = o.white ? matHatW : matHatY;
    mesh(new THREE.SphereGeometry(0.18, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hat, 0, 1.66, 0, g);
    mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 16), hat, 0, 1.67, 0, g);
    if (o.plan) {
      const p = mesh(new THREE.PlaneGeometry(0.7, 0.5), std(0xf0f4f8, { side: THREE.DoubleSide }), 0, 1.15, 0.38, g);
      p.rotation.x = -0.9; armL.rotation.x = armR.rotation.x = -0.9;
    }
    if (o.point) armR.rotation.set(-1.2, 0, -0.3);
    workers.push({ armL, armR, phase: rand() * 6, o });
  }
  worker(-0.6, Y_SOIL, 4.15, -0.4, { point: true });
  worker(2.6, Y_SOIL, 3.95, -1.4);
  worker(-4.2, Y_SOIL, 4.15, 0.3);
  worker(1.0, 0, 0.6, 2.6, { point: true });
  worker(6.6, 0.06, 0.55, 0.6, { plan: true, white: true });
  worker(7.5, 0.06, 0.9, -0.6, { white: true });
  worker(8.3, 0.06, 0.3, -1.4);
  worker(3.4, 0, 5.3, 0.2);

  // ---------- điểm neo nhãn + góc máy khi chọn thành phần ----------
  const anchors = {
    intake: new THREE.Vector3(-9.3, 0.9, 3.0),
    pump:   new THREE.Vector3(-4.6, 3.5, -3.3),
    main:   new THREE.Vector3(-3.2, 0.5, 3.0),
    branch: new THREE.Vector3(5.0, 0.2, -3.6),
    spare:  new THREE.Vector3(2.0, -1.75, 6.4),
  };
  const views = {
    intake: { pos: [-2, 9, 18], target: [-8.6, -0.6, 2.6] },
    pump:   { pos: [3, 8, 10], target: [-4.6, 0.8, -3.0] },
    main:   { pos: [8, 10, 20], target: [0, -0.6, 3.0] },
    branch: { pos: [16, 11, 6], target: [5.0, -0.6, -2.0] },
    spare:  { pos: [12, 2, 20], target: [3.0, -2.0, 5.8] },
  };
  pump.traverse(o => { if (o.isMesh) o.userData.key = 'pump'; });

  let fly = null;
  function focus(key) {
    const v = key ? views[key] : { pos: HOME.pos.toArray(), target: HOME.target.toArray() };
    fly = { pos: new THREE.Vector3(...v.pos), target: new THREE.Vector3(...v.target) };
  }
  controls.addEventListener('start', () => { fly = null; });

  // Chọn bằng cách bấm vào ống / trạm bơm
  const ray = new THREE.Raycaster();
  const pickList = [mainInner, branchInner, ...spares];
  pump.traverse(o => { if (o.isMesh) pickList.push(o); });
  function pick(ndc) {
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickList, false)[0];
    return hit ? hit.object.userData.key : null;
  }

  // ---------- cập nhật theo thời gian ----------
  let phaseMain = 0, phaseBranch = 0;
  const VIS = 2.6;   // hệ số phóng đại tốc độ hiển thị
  function update(dt, time, sample) {
    if (sample) {
      phaseMain += sample.main.v * dt * VIS;
      phaseBranch += sample.branch.v * dt * VIS * 1.4;
      flowTexMain.offset.y = -phaseMain;
      flowTexBranch.offset.y = phaseBranch;
      const spin = 2 + sample.main.q * 0.6;
      impellers.forEach(f => { f.rotation.z += spin * dt; });
    }
    texRipple.offset.set(time * 0.03, time * 0.012);
    seaTex.offset.set(time * 0.01, time * 0.004);

    const hookY = 3.6 + Math.sin(time * 0.35) * 0.9;
    const sw = Math.sin(time * 1.3) * 0.05;
    hangPipe.position.set(HOOK.x + sw, hookY - 1.1, HOOK.y);
    hangPipe.rotation.set(0, 0.25 + Math.sin(time * 0.9) * 0.06, sw * 0.5);
    const top = new THREE.Vector3(HOOK.x + sw, hookY, HOOK.y);
    cable.position.copy(boomTip).add(top).multiplyScalar(0.5);
    cable.scale.y = boomTip.distanceTo(top);
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(boomTip).normalize());

    arm1.rotation.z = 0.55 + Math.sin(time * 0.8) * 0.12;
    arm2.rotation.z = -1.55 + Math.sin(time * 0.8 + 1) * 0.15;
    bucket.rotation.z = -0.6 + Math.sin(time * 0.8 + 2) * 0.25;
    for (const w of workers) {
      if (w.o.plan) continue;
      const a = Math.sin(time * 2 + w.phase) * 0.25;
      if (!w.o.point) { w.armL.rotation.x = a; w.armR.rotation.x = -a; } else w.armL.rotation.x = a * 0.5;
    }

    if (fly) {
      const k = 1 - Math.pow(0.0015, dt);
      camera.position.lerp(fly.pos, k);
      controls.target.lerp(fly.target, k);
      if (camera.position.distanceTo(fly.pos) < 0.05) fly = null;
    }
    controls.update();
  }

  return { scene, camera, controls, anchors, update, focus, pick };
}
