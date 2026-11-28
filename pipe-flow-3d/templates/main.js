import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------------------------------------------------------------------
// Cấu hình chung
// ---------------------------------------------------------------------------
const DURATION = Number(new URLSearchParams(location.search).get('duration') || 12);
const W = window.innerWidth, H = window.innerHeight;

// Mốc thời gian (giây) xuất hiện của từng nhãn — khớp với lời thuyết minh
const LABELS = {
    intake:      { show: 0.6, x: 40,  y: 330,  from: [70, 110],  target: [-9.3, 0.0, 3.0] },
    pump:        { show: 3.0, x: 330, y: 300,  from: [120, 110], target: [-4.6, 2.2, -3.0] },
    main:        { show: 6.0, x: 40,  y: 1010, from: [250, 40],  target: [-2.0, -0.2, 3.7] },
    dist_top:    { show: 9.0, x: 640, y: 330,  from: [120, 110], target: [5.0, -0.5, -3.2] },
    dist_bottom: { show: 9.8, x: 40,  y: 1290, from: [250, 40],  target: [0.5, -1.75, 6.3] },
};

// ---------------------------------------------------------------------------
// Ngẫu nhiên có hạt giống — mỗi lần render ra cùng một cảnh
// ---------------------------------------------------------------------------
function mulberry32(a) {
    return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
const rand = mulberry32(20261127);
const rr = (a, b) => a + (b - a) * rand();

// ---------------------------------------------------------------------------
// Texture vẽ bằng canvas (không cần file ảnh ngoài)
// ---------------------------------------------------------------------------
function canvasTex(size, draw, repeat = [1, 1], srgb = true) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    draw(g, size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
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

const texGrass = canvasTex(256, (g, s) => speckle(g, s, '#6fa83a', ['#5c9530', '#82bb47', '#4f8a2a', '#93c95a'], 2600, 0.8, 2.6), [6, 6]);
const texSoil = (rep) => canvasTex(256, (g, s) => {
    speckle(g, s, '#8a5a34', ['#6f4526', '#9c6a40', '#5e3a20', '#a77b52', '#b9a58c'], 2200, 0.6, 3.2);
}, rep);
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

// Texture dòng nước trong ống: u = quanh chu vi, v = dọc trục ống
const makeFlowTex = (rep) => canvasTex(256, (g, s) => {
    const grd = g.createLinearGradient(0, 0, s, 0);
    grd.addColorStop(0, '#1e88e5'); grd.addColorStop(0.5, '#4fc3f7'); grd.addColorStop(1, '#1e88e5');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {                     // vệt dòng chảy dọc trục
        g.strokeStyle = rand() < 0.5 ? 'rgba(255,255,255,0.55)' : 'rgba(178,235,255,0.7)';
        g.lineWidth = rr(1, 3.5);
        const x = rand() * s, y = rand() * s, L = rr(20, 90);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(-3, 3), y + L); g.stroke();
    }
    for (let i = 0; i < 70; i++) {                     // bọt khí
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

// ---------------------------------------------------------------------------
// Renderer, ánh sáng kiểu studio (PBR + môi trường + bóng mềm + AO)
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('canvas-container').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = canvasTex(512, (g, s) => {
    const grd = g.createLinearGradient(0, 0, 0, s);
    grd.addColorStop(0, '#dfeef3'); grd.addColorStop(0.45, '#c3dce6'); grd.addColorStop(1, '#6f9fb6');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
});
scene.background.repeat.set(1, 1);
scene.fog = new THREE.Fog(0xbcd6e0, 60, 140);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
scene.environmentIntensity = 0.55;

const hemi = new THREE.HemisphereLight(0xe8f4ff, 0x6b5a45, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dc, 3.0);
sun.position.set(14, 26, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -18;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 70;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
sun.shadow.radius = 4;
scene.add(sun);

const camera = new THREE.PerspectiveCamera(32, W / H, 0.5, 300);

// ---------------------------------------------------------------------------
// Helpers dựng hình
// ---------------------------------------------------------------------------
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.0, ...o });
function mesh(geo, mat, x = 0, y = 0, z = 0, parent = scene) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
}
// Hộp theo toạ độ min/max
function boxMM(x0, x1, y0, y1, z0, z1, mat, parent = scene) {
    return mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat,
        (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, parent);
}
// Trụ nối 2 điểm
function cylBetween(a, b, r, mat, parent = scene, seg = 32, open = false) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const len = A.distanceTo(B);
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1, open);
    const m = mesh(g, mat, 0, 0, 0, parent);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    return m;
}
// Mái hai mái (gable) — đỉnh chạy theo trục x
function gableRoof(w, d, h, mat, overhang = 0.15) {
    const s = new THREE.Shape();
    s.moveTo(-d / 2 - overhang, 0); s.lineTo(d / 2 + overhang, 0); s.lineTo(0, h); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: w + overhang * 2, bevelEnabled: false });
    g.translate(0, 0, -(w + overhang * 2) / 2);
    g.rotateY(Math.PI / 2);
    return new THREE.Mesh(g, mat);
}

// Kích thước khối địa hình (diorama cắt lớp)
const X0 = -9, X1 = 9, Z0 = -6, Z1 = 6;
const Y_GRASS = 0, Y_SOIL = -1.2, Y_GRAVEL = -3.2, Y_BASE = -5.6;
const TRENCH = { z0: 1.5, z1: 4.5 };        // rãnh ống chính (dọc trục x)
const BTRENCH = { x0: 4.3, x1: 5.7 };       // rãnh ống nhánh (dọc trục z)
const PIPE = { r: 0.72, y: Y_SOIL + 0.74, z: 3.0, x0: -7.2, x1: X1 + 0.02 };

// ---------------------------------------------------------------------------
// 1) Khối đất: lớp đất mặt + cỏ, lớp đá dăm, lớp đất nền
// ---------------------------------------------------------------------------
const matGrassTop = std(0xffffff, { map: texGrass, roughness: 0.95 });
function soilBlock(x0, x1, z0, z1) {
    const sx = x1 - x0, sz = z1 - z0, sy = Y_GRASS - Y_SOIL;
    const sideX = std(0xffffff, { map: texSoil([sz / 3, sy / 3]), roughness: 0.95 });
    const sideZ = std(0xffffff, { map: texSoil([sx / 3, sy / 3]), roughness: 0.95 });
    const top = matGrassTop.clone(); top.map = texGrass.clone(); top.map.repeat.set(sx / 3, sz / 3); top.map.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), [sideX, sideX, top, sideX, sideZ, sideZ]);
    m.position.set((x0 + x1) / 2, (Y_SOIL + Y_GRASS) / 2, (z0 + z1) / 2);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
}
soilBlock(X0, BTRENCH.x0, Z0, TRENCH.z0);           // phía sau, bên trái rãnh nhánh
soilBlock(BTRENCH.x1, X1, Z0, TRENCH.z0);           // phía sau, bên phải rãnh nhánh
soilBlock(X0, X1, TRENCH.z1, Z1);                   // dải đất phía trước rãnh
soilBlock(X0, -7.2, TRENCH.z0, TRENCH.z1);          // đầu rãnh phía cửa thu

const sx = X1 - X0, sz = Z1 - Z0;
const gravel = new THREE.Mesh(new THREE.BoxGeometry(sx, Y_SOIL - Y_GRAVEL, sz), [
    std(0xffffff, { map: texGravel([sz / 2, 1]), roughness: 1 }), std(0xffffff, { map: texGravel([sz / 2, 1]), roughness: 1 }),
    std(0xffffff, { map: texGravel([sx / 2, sz / 2]), roughness: 1 }), std(0x666666),
    std(0xffffff, { map: texGravel([sx / 2, 1]), roughness: 1 }), std(0xffffff, { map: texGravel([sx / 2, 1]), roughness: 1 }),
]);
gravel.position.set(0, (Y_SOIL + Y_GRAVEL) / 2, 0);
gravel.castShadow = gravel.receiveShadow = true;
scene.add(gravel);
boxMM(X0, X1, Y_BASE, Y_GRAVEL, Z0, Z1, [
    std(0xffffff, { map: texEarth([sz / 4, 1]), roughness: 1 }), std(0xffffff, { map: texEarth([sz / 4, 1]), roughness: 1 }),
    std(0x5a3a20), std(0x3b2414),
    std(0xffffff, { map: texEarth([sx / 4, 1]), roughness: 1 }), std(0xffffff, { map: texEarth([sx / 4, 1]), roughness: 1 }),
]);

// Đá dăm 3D rải trên mặt cắt và đáy rãnh
{
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = std(0xffffff, { roughness: 0.9 });
    const spots = [];
    const addFace = (n, fn) => { for (let i = 0; i < n; i++) spots.push(fn()); };
    addFace(1700, () => [rr(X0, X1), rr(Y_GRAVEL + 0.05, Y_SOIL - 0.05), Z1 + rr(-0.04, 0.05)]);       // mặt trước
    addFace(1100, () => [X1 + rr(-0.04, 0.05), rr(Y_GRAVEL + 0.05, Y_SOIL - 0.05), rr(Z0, Z1)]);       // mặt phải
    addFace(900, () => {                                                                                // đáy rãnh chính
        let z = rr(TRENCH.z0, TRENCH.z1);
        return [rr(-7.2, X1), Y_SOIL + rr(-0.02, 0.04), z];
    });
    addFace(260, () => [rr(BTRENCH.x0, BTRENCH.x1), Y_SOIL + rr(-0.02, 0.04), rr(Z0, TRENCH.z0)]);       // đáy rãnh nhánh
    const im = new THREE.InstancedMesh(rockGeo, rockMat, spots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
    const c = new THREE.Color();
    const palette = [0x8e8b85, 0xa7a39b, 0x6e6b66, 0xbab4a8, 0x958b7d, 0x7d7872];
    spots.forEach((p, i) => {
        e.set(rand() * 6, rand() * 6, rand() * 6); q.setFromEuler(e);
        const s = rr(0.07, 0.17); sc.set(s * rr(0.8, 1.3), s * rr(0.6, 1), s * rr(0.8, 1.3));
        m4.compose(new THREE.Vector3(...p), q, sc);
        im.setMatrixAt(i, m4);
        im.setColorAt(i, c.setHex(palette[i % palette.length]).multiplyScalar(rr(0.85, 1.1)));
    });
    im.castShadow = true; im.receiveShadow = true;
    scene.add(im);
}

// Nền biển phía dưới + khối nước sông bên trái
const seaTex = texRipple.clone(); seaTex.repeat.set(30, 30); seaTex.needsUpdate = true;
const sea = mesh(new THREE.PlaneGeometry(400, 400), std(0x5d8ea3, { map: seaTex, roughness: 0.25, metalness: 0.1 }), 0, Y_BASE - 1.5, 0);
sea.rotation.x = -Math.PI / 2; sea.castShadow = false;

const riverMat = new THREE.MeshPhysicalMaterial({
    color: 0x2fb4e8, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.8,
    clearcoat: 1, clearcoatRoughness: 0.1, depthWrite: false,
});
const river = boxMM(-15, X0, Y_BASE, -0.45, Z0, Z1, riverMat);
river.castShadow = false;
const riverTop = mesh(new THREE.PlaneGeometry(6, 12), std(0xffffff, { map: texRipple, roughness: 0.15, transparent: true, opacity: 0.55 }), -12, -0.44, 0);
riverTop.rotation.x = -Math.PI / 2; riverTop.castShadow = false;

// ---------------------------------------------------------------------------
// 2) Cửa thu nước (bê tông + song chắn rác)
// ---------------------------------------------------------------------------
const matConcrete = std(0xffffff, { map: texConcrete([2, 2]), roughness: 0.85 });
boxMM(-9.4, -7.2, -2.4, 0.5, 1.2, 1.6, matConcrete);          // tường bên
boxMM(-9.4, -7.2, -2.4, 0.5, 4.4, 4.8, matConcrete);
boxMM(-7.6, -7.2, -2.4, 0.5, 1.6, 4.4, matConcrete);           // tường sau (nối ống)
boxMM(-9.4, -7.2, -2.4, -2.0, 1.6, 4.4, matConcrete);          // đáy
boxMM(-9.6, -7.0, 0.5, 0.75, 1.0, 5.0, matConcrete);           // dầm đỉnh
const intakeWater = boxMM(-9.38, -7.62, -2.0, -0.55, 1.62, 4.38, riverMat); intakeWater.castShadow = false;
const matSteel = std(0x5d6b73, { metalness: 0.7, roughness: 0.35 });
for (let z = 1.75; z <= 4.3; z += 0.22) boxMM(-9.48, -9.4, -1.8, 0.5, z - 0.03, z + 0.03, matSteel);
for (const y of [-1.0, -0.1]) boxMM(-9.5, -9.4, y - 0.04, y + 0.04, 1.6, 4.4, matSteel);

// ---------------------------------------------------------------------------
// 3) Ống chính trong suốt + dòng nước chuyển động, mặt bích
// ---------------------------------------------------------------------------
const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.03, transmission: 1.0, thickness: 0.08,
    ior: 1.45, transparent: true, opacity: 1, clearcoat: 1, clearcoatRoughness: 0.05,
    side: THREE.DoubleSide, envMapIntensity: 1.2,
});
const flowTexMain = makeFlowTex([3, 6]);
const flowTexBranch = makeFlowTex([2, 5]);
const flowTexRiser = makeFlowTex([1, 2]);
const matFlow = (map) => new THREE.MeshStandardMaterial({
    map, color: 0x9fd8ff, roughness: 0.2, metalness: 0, emissive: 0x0a4f96, emissiveIntensity: 0.35,
});

function glassPipe(a, b, r, flowTex) {
    const outer = cylBetween(a, b, r, matGlass, scene, 48, true);
    outer.castShadow = false;
    const inner = cylBetween(a, b, r * 0.86, matFlow(flowTex), scene, 40);
    inner.castShadow = false;
    return { outer, inner };
}
glassPipe([PIPE.x0, PIPE.y, PIPE.z], [PIPE.x1, PIPE.y, PIPE.z], PIPE.r, flowTexMain);
const matFlange = std(0x9aa5ab, { metalness: 0.8, roughness: 0.3 });
for (let x = -6.5; x <= 8.6; x += 3.0) cylBetween([x - 0.1, PIPE.y, PIPE.z], [x + 0.1, PIPE.y, PIPE.z], PIPE.r + 0.1, matFlange);
// gối đỡ ống trên lớp đá
for (let x = -5.0; x <= 8.0; x += 3.0) boxMM(x - 0.25, x + 0.25, Y_SOIL, PIPE.y - PIPE.r + 0.12, PIPE.z - 0.55, PIPE.z + 0.55, matConcrete);

// Ống nhánh phân phối (rãnh vuông góc) + tê nối
const BR = { r: 0.36, y: Y_SOIL + 0.38, x: 5.0 };
glassPipe([BR.x, BR.y, PIPE.z - PIPE.r * 0.6], [BR.x, BR.y, Z0 - 0.02], BR.r, flowTexBranch);
cylBetween([BR.x, BR.y, PIPE.z - PIPE.r * 0.9], [BR.x, BR.y, PIPE.z - PIPE.r - 0.25], BR.r + 0.08, matFlange);
for (let z = -4.5; z <= 0.5; z += 2.5) cylBetween([BR.x, BR.y, z - 0.07], [BR.x, BR.y, z + 0.07], BR.r + 0.07, matFlange);

// Hai ống phân phối nhỏ lộ ra ở mặt cắt phía trước
const matPVC = std(0xb9c2c8, { roughness: 0.35, metalness: 0.1 });
const matPVCin = std(0x2c3135, { roughness: 0.9 });
for (const [y, z] of [[-1.75, Z1 + 0.04], [-2.45, Z1 + 0.04]]) {
    cylBetween([-3.0, y, z], [X1 + 0.35, y, z], 0.26, matPVC);
    cylBetween([X1 + 0.36, y, z], [X1 + 0.37, y, z], 0.19, matPVCin);
}

// ---------------------------------------------------------------------------
// 4) Trạm bơm (mở mặt trước để thấy cụm bơm)
// ---------------------------------------------------------------------------
const pump = new THREE.Group(); pump.position.set(-4.6, 0, -3.3); scene.add(pump);
const matWall = std(0xffffff, { map: texConcrete([2, 1]), roughness: 0.8, color: 0xe9e6df });
boxMM(-2.0, 2.0, 0, 0.12, -1.7, 1.7, matConcrete, pump);              // sàn
boxMM(-2.0, 2.0, 0, 2.2, -1.7, -1.5, matWall, pump);                  // tường sau
boxMM(-2.0, -1.8, 0, 2.2, -1.5, 1.7, matWall, pump);                  // tường trái
boxMM(1.8, 2.0, 0, 2.2, -1.5, 1.7, matWall, pump);                    // tường phải
boxMM(1.78, 2.02, 0.9, 1.6, -0.9, 0.3, std(0x2d3e4a, { roughness: 0.15, metalness: 0.4 }), pump); // cửa sổ
boxMM(-2.0, -0.9, 0, 2.2, 1.5, 1.7, matWall, pump);                   // trụ mặt trước
boxMM(-2.0, 2.0, 1.75, 2.2, 1.5, 1.7, matWall, pump);                 // lanh tô
const roof = gableRoof(4.3, 3.4, 1.1, std(0x5b6470, { roughness: 0.55, metalness: 0.3 }), 0.25);
roof.position.set(0, 2.2, 0); roof.castShadow = roof.receiveShadow = true; pump.add(roof);
const matPumpBlue = std(0x1f6fbf, { roughness: 0.35, metalness: 0.4 });
const matPipeBlue = std(0x2a5d8f, { roughness: 0.35, metalness: 0.5 });
for (const px of [-1.0, 0.0, 1.0]) {
    boxMM(px - 0.35, px + 0.35, 0.12, 0.3, -0.8, 0.9, matSteel, pump);
    cylBetween([px, 0.6, 0.0], [px, 0.6, 0.85], 0.27, matPumpBlue, pump);           // động cơ
    cylBetween([px, 0.6, -0.15], [px, 0.6, -0.55], 0.42, matPumpBlue, pump);        // buồng bơm
    cylBetween([px, 1.0, -0.4], [px, 1.6, -0.4], 0.13, matPipeBlue, pump);          // ống đẩy
}
cylBetween([-1.4, 1.6, -0.4], [1.9, 1.6, -0.4], 0.17, matPipeBlue, pump);           // ống góp
// ống đẩy từ trạm bơm nối vào ống chính
{
    const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.7, 1.6, -3.7), new THREE.Vector3(-2.2, 1.5, -3.7),
        new THREE.Vector3(-2.0, 1.1, -2.6), new THREE.Vector3(-2.0, 0.6, 0.5),
        new THREE.Vector3(-2.0, 0.55, 2.2), new THREE.Vector3(-2.0, PIPE.y + 0.4, PIPE.z - 0.1),
    ], false, 'catmullrom', 0.2);
    const tube = mesh(new THREE.TubeGeometry(path, 80, 0.2, 20, false), matPipeBlue);
    tube.castShadow = true;
}

// ---------------------------------------------------------------------------
// 5) Nhà dân, cây xanh, bãi bê tông
// ---------------------------------------------------------------------------
function house(x, z, rot, wallColor, roofColor) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
    boxMM(-0.85, 0.85, 0, 1.1, -0.65, 0.65, std(wallColor, { roughness: 0.8 }), g);
    const r = gableRoof(1.7, 1.3, 0.75, std(roofColor, { roughness: 0.6 }), 0.15);
    r.position.y = 1.1; r.castShadow = r.receiveShadow = true; g.add(r);
    const win = std(0x34495e, { roughness: 0.1, metalness: 0.5 });
    boxMM(-0.6, -0.2, 0.5, 0.85, 0.651, 0.67, win, g);
    boxMM(0.2, 0.6, 0.5, 0.85, 0.651, 0.67, win, g);
    boxMM(-0.15, 0.15, 0, 0.6, 0.651, 0.68, std(0x7b4a2a), g);
}
house(6.6, -4.8, 0.1, 0xf3efe6, 0x4e5a66);
house(8.2, -2.9, -0.15, 0xe8e2d6, 0x6b4f3f);
house(6.6, -2.1, 0.05, 0xf6f3ec, 0x5b6470);
house(8.3, -5.2, 0.2, 0xece6da, 0x4e5a66);
function tree(x, z, s = 1) {
    mesh(new THREE.CylinderGeometry(0.06 * s, 0.09 * s, 0.6 * s, 8), std(0x6d4c2f), x, 0.3 * s, z);
    mesh(new THREE.IcosahedronGeometry(0.45 * s, 1), std(0x3f8f3a, { roughness: 0.9, flatShading: true }), x, 0.85 * s, z);
}
[[-8.3, -5.3, 1.1], [-7.5, -1.2, 0.9], [-1.0, -5.4, 1.0], [3.6, -5.3, 1.2], [8.6, -0.9, 0.9], [-8.4, 5.4, 0.8], [8.5, 5.4, 0.8]]
    .forEach(([x, z, s]) => tree(x, z, s));
boxMM(5.8, 9.0, 0, 0.06, -1.1, 1.45, matConcrete);   // bãi tập kết

// ---------------------------------------------------------------------------
// 6) Máy móc: xe cẩu nâng đoạn ống, máy đào
// ---------------------------------------------------------------------------
const matYellow = std(0xf2b51b, { roughness: 0.45, metalness: 0.25 });
const matDark = std(0x2b2b2b, { roughness: 0.8 });
const matCabGlass = std(0x3d5566, { roughness: 0.05, metalness: 0.6 });

const crane = new THREE.Group(); crane.position.set(0.6, 0, -3.4); scene.add(crane);
boxMM(-1.8, 1.8, 0.35, 0.95, -0.6, 0.6, matYellow, crane);
for (const wx of [-1.3, -0.4, 1.2]) for (const wz of [-0.62, 0.62])
    cylBetween([wx, 0.32, wz - 0.12], [wx, 0.32, wz + 0.12], 0.32, matDark, crane, 20);
boxMM(1.0, 1.8, 0.95, 1.75, -0.55, 0.55, matYellow, crane);
boxMM(1.45, 1.82, 1.15, 1.65, -0.5, 0.5, matCabGlass, crane);
for (const sx2 of [-1.7, 1.7]) for (const sz2 of [-1, 1]) boxMM(sx2 - 0.08, sx2 + 0.08, 0, 0.5, sz2 * 0.95 - 0.08, sz2 * 0.95 + 0.08, matDark, crane);
const turret = new THREE.Group(); turret.position.set(-0.4, 0.95, 0); crane.add(turret);
boxMM(-0.7, 0.5, 0, 0.6, -0.5, 0.5, matYellow, turret);
const BOOM_PIVOT = new THREE.Vector3(0.6 - 0.4, 0.95 + 0.5, -3.4);
const HOOK_XZ = new THREE.Vector2(1.6, PIPE.z + 0.1);
const boomTip = new THREE.Vector3(HOOK_XZ.x, 6.6, HOOK_XZ.y);
cylBetween(BOOM_PIVOT.toArray(), boomTip.toArray(), 0.16, matYellow);
cylBetween(BOOM_PIVOT.clone().lerp(boomTip, 0.02).toArray(), BOOM_PIVOT.clone().lerp(boomTip, 0.55).toArray(), 0.21, matYellow);
cylBetween([0.4, 1.4, -3.4], BOOM_PIVOT.clone().lerp(boomTip, 0.3).toArray(), 0.09, matSteel);   // xi lanh
const matCable = std(0x222222, { roughness: 0.5 });
const cable = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), matCable);
const hangPipe = new THREE.Group(); scene.add(hangPipe);
cylBetween([-1.4, 0, 0], [1.4, 0, 0], 0.4, matPVC, hangPipe);
cylBetween([-1.41, 0, 0], [-1.42, 0, 0], 0.3, matPVCin, hangPipe);
cylBetween([1.41, 0, 0], [1.42, 0, 0], 0.3, matPVCin, hangPipe);
const sling1 = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), matCable, 0, 0, 0, hangPipe);
const sling2 = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), matCable, 0, 0, 0, hangPipe);
for (const [s, dx] of [[sling1, -0.9], [sling2, 0.9]]) {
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
const excArm1 = new THREE.Group(); excArm1.position.set(0.6, 1.0, 0.35); exc.add(excArm1);
boxMM(0, 2.2, -0.14, 0.14, -0.14, 0.14, matYellow, excArm1);
excArm1.rotation.z = 0.55;
const excArm2 = new THREE.Group(); excArm2.position.set(2.2, 0, 0); excArm1.add(excArm2);
boxMM(0, 1.6, -0.11, 0.11, -0.11, 0.11, matYellow, excArm2);
excArm2.rotation.z = -1.55;
const bucket = new THREE.Group(); bucket.position.set(1.6, 0, 0); excArm2.add(bucket);
boxMM(-0.05, 0.45, -0.3, 0.1, -0.32, 0.32, matSteel, bucket);
bucket.rotation.z = -0.6;

// ---------------------------------------------------------------------------
// 7) Công nhân (áo phản quang, mũ bảo hộ)
// ---------------------------------------------------------------------------
const matVest = std(0xff7a1a, { roughness: 0.55 });
const matReflect = std(0xe9f0f2, { roughness: 0.2, metalness: 0.3 });
const matPants = std(0x24344d, { roughness: 0.8 });
const matSkin = std(0xc98f62, { roughness: 0.7 });
const matHelmetY = std(0xffd21f, { roughness: 0.35 });
const matHelmetW = std(0xf4f4f4, { roughness: 0.35 });
const workers = [];
function worker(x, y, z, rot, opts = {}) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; scene.add(g);
    g.scale.setScalar(0.95);
    for (const s of [-0.12, 0.12]) boxMM(s - 0.09, s + 0.09, 0, 0.78, -0.1, 0.1, matPants, g);
    boxMM(-0.25, 0.25, 0.78, 1.42, -0.15, 0.15, opts.vest === false ? std(0x3d6fb5) : matVest, g);
    boxMM(-0.255, 0.255, 1.0, 1.06, -0.155, 0.155, matReflect, g);
    const armL = new THREE.Group(); armL.position.set(-0.31, 1.38, 0); g.add(armL);
    const armR = new THREE.Group(); armR.position.set(0.31, 1.38, 0); g.add(armR);
    boxMM(-0.07, 0.07, -0.62, 0, -0.07, 0.07, matVest, armL);
    boxMM(-0.07, 0.07, -0.62, 0, -0.07, 0.07, matVest, armR);
    mesh(new THREE.SphereGeometry(0.15, 16, 12), matSkin, 0, 1.6, 0, g);
    const hat = mesh(new THREE.SphereGeometry(0.18, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), opts.white ? matHelmetW : matHelmetY, 0, 1.66, 0, g);
    mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 16), opts.white ? matHelmetW : matHelmetY, 0, 1.67, 0, g);
    if (opts.plan) {
        const p = mesh(new THREE.PlaneGeometry(0.7, 0.5), std(0xf0f4f8, { side: THREE.DoubleSide, roughness: 0.6 }), 0, 1.15, 0.38, g);
        p.rotation.x = -0.9;
        armL.rotation.x = armR.rotation.x = -0.9;
    }
    if (opts.point) armR.rotation.set(-1.2, 0, -0.3);
    workers.push({ g, armL, armR, phase: rand() * 6, opts });
    return g;
}
worker(-0.6, Y_SOIL, 4.15, -0.4, { point: true });
worker(2.6, Y_SOIL, 3.95, -1.4);
worker(-4.2, Y_SOIL, 4.15, 0.3);
worker(1.0, 0, 0.6, 2.6, { point: true });
worker(6.6, 0.06, 0.55, 0.6, { plan: true, white: true });
worker(7.5, 0.06, 0.9, -0.6, { white: true });
worker(8.3, 0.06, 0.3, -1.4);
worker(3.4, 0, 5.3, 0.2);

// ---------------------------------------------------------------------------
// Dữ liệu, giao diện, camera theo thời gian
// ---------------------------------------------------------------------------
let simulationData = null;
const $ = (id) => document.getElementById(id);
const svg = $('arrows');
const arrowEls = {};

function setupLabels(data) {
    for (const [key, cfg] of Object.entries(LABELS)) {
        const el = $('lbl-' + key);
        const txt = (data.labels && data.labels[key]) || [key, ''];
        el.querySelector('b').textContent = txt[0];
        el.querySelector('span').textContent = '(' + txt[1] + ')';
        el.style.left = cfg.x + 'px'; el.style.top = cfg.y + 'px';
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', '#ffffff');
        path.setAttribute('stroke-width', '5');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('marker-end', 'url(#head)');
        path.setAttribute('filter', 'url(#shadow)');
        svg.appendChild(path);
        arrowEls[key] = { el, path, cfg };
    }
}

const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const clamp01 = (t) => Math.max(0, Math.min(1, t));

function updateCamera(time) {
    const p = ease(clamp01(time / DURATION));
    const theta = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(50, 38, p));
    const r = THREE.MathUtils.lerp(53, 50, p);
    const h = THREE.MathUtils.lerp(30, 27, p);
    const target = new THREE.Vector3(-1.6, -2.6, 0.2);
    camera.position.set(target.x + r * Math.sin(theta), h, target.z + r * Math.cos(theta));
    camera.lookAt(target);
    camera.updateMatrixWorld();
}

function updateArrows(time) {
    for (const [key, { el, path, cfg }] of Object.entries(arrowEls)) {
        const a = clamp01((time - cfg.show) / 0.6);
        el.style.opacity = a;
        el.style.transform = `translateY(${(1 - a) * 18}px)`;
        const v = new THREE.Vector3(...cfg.target).project(camera);
        const tx = (v.x + 1) / 2 * W, ty = (1 - v.y) / 2 * H;
        const sx0 = cfg.x + cfg.from[0], sy0 = cfg.y + cfg.from[1];
        const dx = tx - sx0, dy = ty - sy0, len = Math.hypot(dx, dy);
        const ux = dx / len, uy = dy / len;
        const ex = tx - ux * 10, ey = ty - uy * 10;           // dừng trước điểm đích một chút
        const bend = 0.22 * len * (dx > 0 ? 1 : -1);
        const cx = (sx0 + ex) / 2 - uy * bend, cy = (sy0 + ey) / 2 + ux * bend;
        path.setAttribute('d', `M${sx0.toFixed(1)},${sy0.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`);
        const total = len * 1.15 + 20;
        const draw = clamp01((time - cfg.show - 0.2) / 0.7);
        path.style.strokeDasharray = `${total}`;
        path.style.strokeDashoffset = `${total * (1 - draw)}`;
        path.style.opacity = draw > 0 ? 1 : 0;
    }
}

// Nội suy số liệu theo thời gian video
function sampleData(time) {
    const tl = simulationData.timeline;
    const f = clamp01(time / DURATION) * (tl.length - 1);
    const i = Math.min(Math.floor(f), tl.length - 2), k = f - i;
    const A = tl[i], B = tl[i + 1];
    const mix = (o1, o2) => Object.fromEntries(Object.keys(o1).map(key => [key, o1[key] + (o2[key] - o1[key]) * k]));
    return {
        description: tl[Math.min(Math.floor(clamp01(time / DURATION) * tl.length), tl.length - 1)].description,
        pipe: mix(A.pipe_data, B.pipe_data),
        branch: mix(A.branch_data, B.branch_data),
    };
}
// Quãng đường dòng chảy đã đi (tích phân vận tốc) — nước chảy mượt khi vận tốc thay đổi
function flowPhase(time, key) {
    let s = 0; const dt = 1 / 30;
    for (let t = 0; t < time; t += dt) s += sampleData(t)[key].velocity * dt;
    return s;
}

function updateUI(time) {
    const d = sampleData(time);
    $('video-desc').innerText = d.description;
    $('val-d').innerText = d.pipe.diameter.toFixed(2);
    $('val-v').innerText = d.pipe.velocity.toFixed(2);
    $('val-p').innerText = d.pipe.pressure.toFixed(1);
    $('val-q').innerText = d.pipe.flowrate.toFixed(1);
    const vis = 2.6;   // hệ số phóng đại tốc độ hiển thị
    flowTexMain.offset.y = -flowPhase(time, 'pipe') * vis;
    flowTexBranch.offset.y = flowPhase(time, 'branch') * vis * 1.4;
    texRipple.offset.set(time * 0.03, time * 0.012);
    seaTex.offset.set(time * 0.01, time * 0.004);
}

function updateScene(time) {
    // đoạn ống đang được cẩu hạ xuống rãnh
    const lower = clamp01((time - 1.0) / (DURATION - 2.0));
    const hookY = THREE.MathUtils.lerp(4.6, 2.6, ease(lower));
    const sw = Math.sin(time * 1.3) * 0.05;
    hangPipe.position.set(HOOK_XZ.x + sw, hookY - 1.1, HOOK_XZ.y);
    hangPipe.rotation.set(0, 0.25 + Math.sin(time * 0.9) * 0.06, sw * 0.5);
    const top = new THREE.Vector3(HOOK_XZ.x + sw, hookY, HOOK_XZ.y);
    cable.position.copy(boomTip).add(top).multiplyScalar(0.5);
    cable.scale.y = boomTip.distanceTo(top);
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(boomTip).normalize());
    // máy đào nhịp nhàng
    excArm1.rotation.z = 0.55 + Math.sin(time * 0.8) * 0.12;
    excArm2.rotation.z = -1.55 + Math.sin(time * 0.8 + 1) * 0.15;
    bucket.rotation.z = -0.6 + Math.sin(time * 0.8 + 2) * 0.25;
    // công nhân cử động nhẹ
    for (const w of workers) {
        if (w.opts.plan) continue;
        const a = Math.sin(time * 2 + w.phase) * 0.25;
        if (!w.opts.point) { w.armL.rotation.x = a; w.armR.rotation.x = -a; }
        else w.armL.rotation.x = a * 0.5;
    }
}

// Hậu kỳ: AO cho cảm giác render kiểu Blender
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, W, H);
gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.5, scale: 1.0, samples: 12 });
gtao.blendIntensity = 0.85;
composer.addPass(gtao);
composer.addPass(new OutputPass());

function renderAt(time) {
    updateCamera(time);
    if (simulationData) { updateUI(time); updateArrows(time); }
    updateScene(time);
    composer.render();
}

// Chế độ xem trực tiếp trong trình duyệt
let live = true;
const t0 = performance.now();
function animate() {
    if (!live) return;
    requestAnimationFrame(animate);
    renderAt(((performance.now() - t0) / 1000) % DURATION);
}

fetch('../data/simulation_data.json')
    .then(res => res.json())
    .then(data => {
        simulationData = data;
        $('video-title').innerText = data.project_info.title;
        $('video-category').innerText = data.project_info.category;
        setupLabels(data);
        window.sceneReady = true;
        animate();
    });

// Puppeteer gọi hàm này để render đúng từng frame
window.setFrameTime = (time) => {
    live = false;
    renderAt(time);
};
