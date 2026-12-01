import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ------------------------------------------------------------------
   three.js 建模能力验证场景
   —— 全部几何体由代码程序化生成（无外部模型文件）
   低多边形「浮空岛」：地基 / 岩层 / 草地 / 树 / 石头 / 云 / 光球
------------------------------------------------------------------- */

const canvas = document.querySelector('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x0c1626, 30, 78);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(14, 11, 18);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2.2, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 8;
controls.maxDistance = 46;
controls.maxPolarAngle = Math.PI * 0.62;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.55;

/* ---------------------------- 灯光 ---------------------------- */
scene.add(new THREE.HemisphereLight(0x9fc8ff, 0x1a2438, 1.25));

const sun = new THREE.DirectionalLight(0xfff1d6, 3.1);
sun.position.set(11, 18, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -18;
sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18;
sun.shadow.camera.bottom = -18;
sun.shadow.camera.far = 60;
sun.shadow.bias = -0.0004;
scene.add(sun);

const rim = new THREE.DirectionalLight(0x6ea8ff, 1.4);
rim.position.set(-12, 6, -10);
scene.add(rim);

// 底部补光：让倒锥岩体不至於死黑，勾出轮廓
const bounce = new THREE.DirectionalLight(0x4f7bd8, 0.95);
bounce.position.set(-5, -12, 6);
scene.add(bounce);

/* --------------------------- 浮空岛 --------------------------- */
const island = new THREE.Group();
scene.add(island);
// 上层草皮 + 下层岩体的镂空结构：让下层只露出「倒锥」部分
const grassMat = new THREE.MeshStandardMaterial({ color: 0x4d9a5b, roughness: 0.92, flatShading: true });
const rockMat = new THREE.MeshStandardMaterial({ color: 0x5b4b45, roughness: 1, flatShading: true });
const dirtMat = new THREE.MeshStandardMaterial({ color: 0x6b5445, roughness: 1, flatShading: true });

// 顶面：圆柱 + 轻微顶点扰动，做出手捏黏土感
const topGeo = new THREE.CylinderGeometry(5.4, 5.1, 1.5, 14, 3);
jitter(topGeo, 0.16);
const topMesh = new THREE.Mesh(topGeo, grassMat);
topMesh.position.y = 1.15;
topMesh.receiveShadow = true;
topMesh.castShadow = true;
island.add(topMesh);

// 草皮边缘：低多边形环带
const rimGeo = new THREE.CylinderGeometry(5.15, 5.0, 0.55, 14, 1, true);
jitter(rimGeo, 0.1);
const rimMesh = new THREE.Mesh(rimGeo, dirtMat);
rimMesh.position.y = 0.55;
rimMesh.receiveShadow = true;
island.add(rimMesh);

// 倒锥形岩体：一体成型，越往下越尖
const rockGeo = new THREE.CylinderGeometry(5.0, 0.9, 7.4, 12, 5);
jitter(rockGeo, 0.3);
const rockMesh = new THREE.Mesh(rockGeo, rockMat);
rockMesh.position.y = -3.1;
rockMesh.castShadow = true;
rockMesh.receiveShadow = true;
island.add(rockMesh);

/* ---------------------------- 树 ---------------------------- */
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6d4b32, roughness: 1, flatShading: true });
const leafMats = [0x2f7d4f, 0x3f9a5e, 0x57b06e].map(
  (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true })
);

function makeTree(x, z, scale = 1) {
  const tree = new THREE.Group();
  const h = 1.05 * scale;

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.22 * scale, h, 6), trunkMat);
  trunk.position.y = h / 2;
  trunk.castShadow = true;
  tree.add(trunk);

  // 三层锥体树冠，逐层缩小并随机偏转
  let y = h * 0.78;
  for (let i = 0; i < 3; i++) {
    const r = (1.15 - i * 0.24) * scale;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, 1.1 * scale, 7, 1), leafMats[i % leafMats.length]);
    cone.position.y = y + 0.5 * scale;
    cone.rotation.y = Math.random() * Math.PI;
    cone.castShadow = true;
    cone.receiveShadow = true;
    tree.add(cone);
    y += 0.62 * scale;
  }

  tree.position.set(x, 1.85, z);
  return tree;
}

[
  [1.9, 2.4, 1.0],
  [-2.6, 1.5, 0.82],
  [0.2, -3.3, 1.12],
  [3.1, -1.1, 0.7],
  [-1.4, -2.2, 0.62],
  [-3.4, -0.6, 0.55],
].forEach(([x, z, s]) => island.add(makeTree(x, z, s)));

/* --------------------------- 石头 --------------------------- */
const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8b8f98, roughness: 0.9, flatShading: true });
for (let i = 0; i < 7; i++) {
  const r = 0.22 + Math.random() * 0.3;
  const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), stoneMat);
  const a = Math.random() * Math.PI * 2;
  const d = 3.2 + Math.random() * 1.5;
  stone.position.set(Math.cos(a) * d, 1.75 + r * 0.35, Math.sin(a) * d);
  stone.rotation.set(Math.random(), Math.random(), Math.random());
  stone.scale.y = 0.7;
  stone.castShadow = true;
  stone.receiveShadow = true;
  island.add(stone);
}

/* --------------------------- 木箱 / 标牌 --------------------------- */
const crate = new THREE.Mesh(
  new THREE.BoxGeometry(0.7, 0.7, 0.7),
  new THREE.MeshStandardMaterial({ color: 0xb07b47, roughness: 0.85 })
);
crate.position.set(-0.6, 2.2, 3.0);
crate.rotation.y = 0.5;
crate.castShadow = true;
crate.receiveShadow = true;
island.add(crate);

/* ---------------------------- 云 ---------------------------- */
const cloudMat = new THREE.MeshStandardMaterial({
  color: 0xdfe9ff,
  roughness: 1,
  flatShading: true,
  transparent: true,
  opacity: 0.9,
});
const clouds = new THREE.Group();
scene.add(clouds);

function makeCloud(x, y, z, s) {
  const cloud = new THREE.Group();
  const puffs = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < puffs; i++) {
    const r = (0.5 + Math.random() * 0.5) * s;
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), cloudMat);
    puff.position.set((i - puffs / 2) * 0.62 * s, Math.random() * 0.3 * s, (Math.random() - 0.5) * 0.5 * s);
    puff.castShadow = false;
    cloud.add(puff);
  }
  cloud.position.set(x, y, z);
  return cloud;
}

for (let i = 0; i < 10; i++) {
  const a = Math.random() * Math.PI * 2;
  const d = 21 + Math.random() * 20;
  clouds.add(makeCloud(Math.cos(a) * d, 5 + Math.random() * 11, Math.sin(a) * d, 0.9 + Math.random() * 0.7));
}

/* --------------------------- 光球 --------------------------- */
const orbMat = new THREE.MeshStandardMaterial({
  color: 0x8fd6ff,
  emissive: 0x2f7fff,
  emissiveIntensity: 2.4,
  roughness: 0.3,
});
const orbs = [];
for (let i = 0; i < 5; i++) {
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 2), orbMat);
  const a = (i / 5) * Math.PI * 2;
  orb.position.set(Math.cos(a) * 7.2, 4 + Math.sin(a * 2) * 1.2, Math.sin(a) * 7.2);
  orb.userData = { a, baseY: orb.position.y };
  scene.add(orb);
  orbs.push(orb);

  const light = new THREE.PointLight(0x66b3ff, 6, 9, 2);
  light.position.copy(orb.position);
  orb.add(light);
}

/* --------------------------- 星点背景 --------------------------- */
const starGeo = new THREE.BufferGeometry();
const starPos = new Float32Array(1400 * 3);
for (let i = 0; i < 1400; i++) {
  const r = 70 + Math.random() * 60;
  const t = Math.random() * Math.PI * 2;
  const p = Math.acos(2 * Math.random() - 1);
  starPos[i * 3] = r * Math.sin(p) * Math.cos(t);
  starPos[i * 3 + 1] = r * Math.cos(p);
  starPos[i * 3 + 2] = r * Math.sin(p) * Math.sin(t);
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
scene.add(
  new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0x9fc8ff, size: 0.55, sizeAttenuation: true, transparent: true, opacity: 0.75 })
  )
);

/* ---------------------------- 工具 ---------------------------- */
function jitter(geometry, amount) {
  const pos = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.x += (Math.random() - 0.5) * amount;
    v.y += (Math.random() - 0.5) * amount * 0.6;
    v.z += (Math.random() - 0.5) * amount;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/* --------------------------- 动画 --------------------------- */
const clock = new THREE.Clock();

function animate() {
  const t = clock.getElapsedTime();

  island.position.y = Math.sin(t * 0.7) * 0.18;
  island.rotation.y = Math.sin(t * 0.12) * 0.04;

  clouds.rotation.y = t * 0.005;

  for (const orb of orbs) {
    const { a, baseY } = orb.userData;
    orb.position.x = Math.cos(a + t * 0.25) * 7.2;
    orb.position.z = Math.sin(a + t * 0.25) * 7.2;
    orb.position.y = baseY + Math.sin(t * 1.4 + a) * 0.5;
  }

  controls.update();
  renderer.render(scene, camera);

  requestAnimationFrame(animate);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
