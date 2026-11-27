import * as THREE from 'three';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe0f7fa);
scene.fog = new THREE.Fog(0xe0f7fa, 20, 60);

const aspect = window.innerWidth / window.innerHeight;
const d = 15;
const camera = new THREE.OrthographicCamera(-d * aspect, d * aspect, d, -d, 1, 1000);
camera.position.set(20, 20, 20);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.getElementById('canvas-container').appendChild(renderer.domElement);

const ambientLight = new THREE.AmbientLight(0xffffff, 1.5);
scene.add(ambientLight);
const dirLight = new THREE.DirectionalLight(0xffffff, 2);
dirLight.position.set(10, 20, 10);
dirLight.castShadow = true;
scene.add(dirLight);

const groundGeo = new THREE.PlaneGeometry(100, 100);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x8bc34a, roughness: 0.8 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -1;
ground.receiveShadow = true;
scene.add(ground);

const pipeRadius = 1.0;
const pipeLength = 20;

const pipeGeo = new THREE.CylinderGeometry(pipeRadius, pipeRadius, pipeLength, 32, 1, true);
pipeGeo.rotateZ(Math.PI / 2);
const pipeMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0.1, roughness: 0.05,
    transmission: 0.95, thickness: 0.5, transparent: true,
    opacity: 1, side: THREE.DoubleSide, clearcoat: 1.0
});
const pipe = new THREE.Mesh(pipeGeo, pipeMat);
pipe.position.set(0, 1, 0);
scene.add(pipe);

const canvas = document.createElement('canvas');
canvas.width = 128; canvas.height = 128;
const ctx = canvas.getContext('2d');
ctx.fillStyle = '#0288d1';
ctx.fillRect(0, 0, 128, 128);
ctx.strokeStyle = '#81d4fa';
ctx.lineWidth = 20;
ctx.beginPath();
ctx.moveTo(0, 64); ctx.lineTo(128, 64);
ctx.stroke();

const fluidTexture = new THREE.CanvasTexture(canvas);
fluidTexture.wrapS = THREE.RepeatWrapping;
fluidTexture.wrapT = THREE.RepeatWrapping;
fluidTexture.repeat.set(4, 2);

const fluidGeo = new THREE.CylinderGeometry(pipeRadius * 0.95, pipeRadius * 0.95, pipeLength, 32);
fluidGeo.rotateZ(Math.PI / 2);
const fluidMat = new THREE.MeshBasicMaterial({ map: fluidTexture, transparent: true, opacity: 0.9 });
const fluid = new THREE.Mesh(fluidGeo, fluidMat);
fluid.position.set(0, 1, 0);
scene.add(fluid);

const createPlaceholder = (x, z, color, h) => {
    const geo = new THREE.BoxGeometry(2, h, 2);
    const mat = new THREE.MeshStandardMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, h/2 - 1, z);
    mesh.castShadow = true;
    scene.add(mesh);
};
createPlaceholder(-8, 5, 0xffa000, 2);
createPlaceholder(8, -4, 0x1976d2, 1.5);
createPlaceholder(10, -5, 0x1976d2, 1.5);

let simulationData = null;
let currentTime = 0;
const clock = new THREE.Clock();
let isRendering = false;

fetch('../data/simulation_data.json')
    .then(res => res.json())
    .then(data => {
        simulationData = data;
        document.getElementById('video-title').innerText = data.project_info.title;
        document.getElementById('video-category').innerText = data.project_info.category;
        isRendering = true;
        animate();
    });

function updateUI(dataPoint) {
    document.getElementById('video-desc').innerText = dataPoint.description;
    document.getElementById('val-d').innerText = dataPoint.pipe_data.diameter.toFixed(2);
    document.getElementById('val-v').innerText = dataPoint.pipe_data.velocity.toFixed(2);
    document.getElementById('val-p').innerText = dataPoint.pipe_data.pressure.toFixed(1);
    document.getElementById('val-q').innerText = dataPoint.pipe_data.flowrate.toFixed(1);
    
    const newScale = dataPoint.pipe_data.diameter / 0.25;
    pipe.scale.set(1, newScale, newScale);
    fluid.scale.set(1, newScale, newScale);
    fluidTexture.offset.x -= dataPoint.pipe_data.velocity * 0.05; 
}

// Hàm animate hỗ trợ cả chế độ xem trực tiếp và render từng frame
function animate() {
    if (!isRendering) return;
    requestAnimationFrame(animate);
    
    // Xoay camera nhẹ
    const time = Date.now() * 0.0001;
    camera.position.x = 20 * Math.cos(time);
    camera.position.z = 20 * Math.sin(time);
    camera.lookAt(0, 1, 0);

    const delta = clock.getDelta();
    currentTime += delta;

    if (simulationData && simulationData.timeline.length > 0) {
        const totalVidTime = 10;
        const progress = (currentTime % totalVidTime) / totalVidTime;
        const index = Math.floor(progress * simulationData.timeline.length);
        const dataPoint = simulationData.timeline[Math.min(index, simulationData.timeline.length - 1)];
        updateUI(dataPoint);
    }
    renderer.render(scene, camera);
}

// Hàm này được Puppeteer gọi để ép thời gian chạy theo frame
window.setFrameTime = (time) => {
    isRendering = false; // dừng vòng rAF để frame do Puppeteer quyết định
    currentTime = time;
    const timeVal = time * 0.1;
    camera.position.x = 20 * Math.cos(timeVal);
    camera.position.z = 20 * Math.sin(timeVal);
    camera.lookAt(0, 1, 0);

    if (simulationData && simulationData.timeline.length > 0) {
        const totalVidTime = 10;
        const progress = (time % totalVidTime) / totalVidTime;
        const index = Math.floor(progress * simulationData.timeline.length);
        const dataPoint = simulationData.timeline[Math.min(index, simulationData.timeline.length - 1)];
        updateUI(dataPoint);
    }
    renderer.render(scene, camera);
};
