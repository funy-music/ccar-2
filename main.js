import { createMultiplayerController } from './multiplayer.js';
import { createOnlineMapsController } from './onlineMaps.js';
import { createMapsData } from './maps.js';
import { createGameTextures } from './textures.js';
import { createGameSound } from './sound.js';
import {
  loadSavedCustomMaps,
  deleteCustomMapFromStorage,
  createMapEditorController
} from './mapEditor.js';
import { createFeedbackController } from './feedback.js';
import {
  loadGarageConfig,
  buildCarModelMeshes,
  createGarageController
} from './garage.js';

// Road & vehicle physics config (1 unit = 1 meter)
const ROAD_Y = 0.04;
const WHEEL_RADIUS = 0.36;
const WHEEL_WIDTH = 0.28;
const FRONT_WHEEL_Z = 1.32;
const REAR_WHEEL_Z = -1.32;
const WHEEL_TRACK_X = 0.96;

// Speed & GTA-style physics config
const REAL_MAX_SPEED_KMH = 190;
const REAL_REVERSE_MAX_KMH = 42;
const ACCEL_MS2 = 13.5;
const REVERSE_ACCEL_MS2 = 12.5;
const BRAKE_MS2 = 20.0;
const HANDBRAKE_DECEL_MS2 = 11.0;
const GRAVITY_MS2 = 16.0;

// Drift & steering parameters
const DRIFT_MIN_SPEED_KMH = 26;
const MAX_SLIP_RAD = 0.68;
const NORMAL_MAX_STEER = 0.46;
const DRIFT_MAX_STEER = 0.64;

const STEER_SIGN = 1;
const SPIN_SIGN = 1;
const SPIN_AXIS = 'x';

// Discord Webhook configuration (replace with your Discord channel webhook URL)
const DISCORD_WEBHOOK_URL = 'https://discord.com/api/webhooks/1574654785414500472/1oEiJj1su4_sq0t1LgKI8-TnMrL1lWSyaH95bgQ4YmDBahq-5wrHPnfqCdBFeaB_wXE_';

// 1. SCENE, CAMERA, RENDERER SETUP
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 75, 290);

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.2,
  500
);

const renderer = new THREE.WebGLRenderer({
  antialias: false,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance'
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = false;
renderer.outputEncoding = THREE.sRGBEncoding;
document.body.appendChild(renderer.domElement);

// 2. LIGHTING
const ambLight = new THREE.AmbientLight(0xffffff, 1.25);
scene.add(ambLight);
const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
dirLight.position.set(40, 70, 35);
scene.add(dirLight);
scene.add(dirLight.target);

// =========================================================
// GRAPHICS PRESET SYSTEM (LOW / MEDIUM / HIGH)
// =========================================================
const GRAPHICS_STORAGE_KEY = 'dse_graphics_preset_v1';
const GRAPHICS_PRESETS = {
  low: {
    label: 'Low (Smooth)',
    pixelRatioCap: 1,
    shadows: false,
    shadowMapSize: 512,
    dirIntensity: 0.9,
    ambIntensity: 1.25
  },
  medium: {
    label: 'Medium (Balanced)',
    pixelRatioCap: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    dirIntensity: 1.15,
    ambIntensity: 1.05
  },
  high: {
    label: 'High (Ultra)',
    pixelRatioCap: 2,
    shadows: true,
    shadowMapSize: 2048,
    dirIntensity: 1.35,
    ambIntensity: 0.95
  }
};

let currentGraphicsPreset = (() => {
  try {
    const saved = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    return saved && GRAPHICS_PRESETS[saved] ? saved : 'low';
  } catch (_) {
    return 'low';
  }
})();

const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 0.35);
scene.add(hemiLight);

function configureShadowCamera() {
  dirLight.castShadow = true;
  const d = 75;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.camera.near = 10;
  dirLight.shadow.camera.far = 220;
  dirLight.shadow.bias = -0.0005;
}
configureShadowCamera();

function applyShadowToGroup(root, enabled, mapSize) {
  if (!root) return;
  dirLight.shadow.mapSize.set(mapSize, mapSize);
  if (dirLight.shadow.map) {
    dirLight.shadow.map.dispose();
    dirLight.shadow.map = null;
  }
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = enabled;
    obj.receiveShadow = enabled;
  });
}

let graphicsSelectEl = null;

function applyGraphicsPreset(presetKey) {
  const key = GRAPHICS_PRESETS[presetKey] ? presetKey : 'low';
  const cfg = GRAPHICS_PRESETS[key];
  currentGraphicsPreset = key;

  try {
    localStorage.setItem(GRAPHICS_STORAGE_KEY, key);
  } catch (_) {}

  const dpr = Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap);
  renderer.setPixelRatio(dpr);
  if (typeof screenMode !== 'undefined' && screenMode !== 'mapSelect') {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  renderer.shadowMap.enabled = cfg.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  dirLight.castShadow = cfg.shadows;
  dirLight.intensity = cfg.dirIntensity;
  ambLight.intensity = cfg.ambIntensity;
  hemiLight.intensity = key === 'low' ? 0.15 : key === 'medium' ? 0.35 : 0.5;

  if (typeof car !== 'undefined') {
    applyShadowToGroup(car, cfg.shadows, cfg.shadowMapSize);
  }
  if (typeof activeMap !== 'undefined' && activeMap && activeMap.mapGroup) {
    applyShadowToGroup(activeMap.mapGroup, cfg.shadows, cfg.shadowMapSize);
  }

  if (graphicsSelectEl) {
    graphicsSelectEl.value = key;
  }
}

// =========================================================
// EXTRA SETTINGS: CAR HEADLIGHTS & SKY CLOUDS
// =========================================================
const EXTRA_SETTINGS_KEY = 'dse_extra_settings_v1';
const extraSettings = (() => {
  try {
    const raw = localStorage.getItem(EXTRA_SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      headlights: typeof parsed.headlights === 'boolean' ? parsed.headlights : true,
      clouds: typeof parsed.clouds === 'boolean' ? parsed.clouds : true
    };
  } catch (_) {
    return { headlights: true, clouds: true };
  }
})();

function saveExtraSettings() {
  try {
    localStorage.setItem(EXTRA_SETTINGS_KEY, JSON.stringify(extraSettings));
  } catch (_) {}
}

// 3. MAPS, TEXTURES & AUDIO
let ramps = [];
let cones = [];
let barrels = [];
let obstacles = [];
let activeMap = null;
let currentMapIndex = 0;
let multiplayer = null;

function getRampSurfaceY(x, z, rampList = ramps) {
  let maxY = null;
  for (let i = 0; i < rampList.length; i++) {
    const r = rampList[i];
    const u = r.axisX ? z : x;
    const v = r.axisX ? x : z;

    if (u < r.minX || u > r.maxX) continue;
    const minV = Math.min(r.zStart, r.zEnd);
    const maxV = Math.max(r.zStart, r.zEnd);
    if (v >= minV && v <= maxV) {
      const t = (v - r.zStart) / (r.zEnd - r.zStart);
      const clampedT = Math.max(0, Math.min(1, t));
      const surfY = r.height * clampedT;
      if (maxY === null || surfY > maxY) {
        maxY = surfY;
      }
    }
  }
  return maxY;
}

function getGroundHeightAt(x, z, rampList = ramps) {
  const rampY = getRampSurfaceY(x, z, rampList);
  return rampY !== null ? ROAD_Y + Math.max(0, rampY) : ROAD_Y;
}

const gameTex = createGameTextures(THREE);
const mapsBundle = createMapsData(THREE, ROAD_Y, getGroundHeightAt, gameTex);
const sound = createGameSound();

let garageCfg = loadGarageConfig();

const feedback = createFeedbackController({
  webhookUrl: DISCORD_WEBHOOK_URL,
  cooldownMs: 15000,
  maxImageBytes: 8 * 1024 * 1024,
  getContext: () => ({
    mapName: activeMap && activeMap.name ? activeMap.name : `Map ${currentMapIndex + 1}`,
    carModel: garageCfg.modelId,
    username: garageCfg.username,
    graphics: currentGraphicsPreset,
    viewport: `${window.innerWidth}x${window.innerHeight}`
  })
});

function silenceDriveSound() {
  if (sound && typeof sound.update === 'function') {
    sound.update({
      speedKmh: 0,
      throttle: 0,
      isDrifting: false,
      slipAngle: 0,
      grounded: true
    });
  }
}

// 3D sky clouds
const cloudGroup = new THREE.Group();
scene.add(cloudGroup);

const cloudPuffGeo = new THREE.IcosahedronGeometry(1, 1);
const cloudMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.95,
  metalness: 0.0,
  flatShading: true
});

function buildCloudCluster(x, y, z, scale, speed) {
  const cluster = new THREE.Group();
  const puffs = [
    [0, 0, 0, 1.0],
    [-1.1, -0.15, 0.2, 0.72],
    [1.15, -0.1, -0.15, 0.76],
    [0.45, 0.45, 0.1, 0.65],
    [-0.4, 0.35, -0.1, 0.58]
  ];
  for (const [ox, oy, oz, r] of puffs) {
    const m = new THREE.Mesh(cloudPuffGeo, cloudMat);
    m.position.set(ox, oy, oz);
    m.scale.setScalar(r);
    cluster.add(m);
  }
  cluster.position.set(x, y, z);
  cluster.scale.setScalar(scale);
  cluster.userData.cloudSpeed = speed;
  cloudGroup.add(cluster);
}

for (let i = 0; i < 18; i++) {
  const angle = (i / 18) * Math.PI * 2;
  const radius = 85 + (i % 4) * 38;
  buildCloudCluster(
    Math.cos(angle) * radius,
    44 + (i % 3) * 9,
    Math.sin(angle) * radius,
    3.2 + (i % 4) * 1.1,
    1.4 + (i % 3) * 0.6
  );
}

function updateClouds(dt) {
  if (!extraSettings.clouds || !cloudGroup.visible) return;
  for (let i = 0; i < cloudGroup.children.length; i++) {
    const c = cloudGroup.children[i];
    c.position.x += (c.userData.cloudSpeed || 1.5) * dt;
    if (c.position.x > 240) c.position.x = -240;
  }
}

// Drift skid marks
const MAX_SKID_MARKS = 160;
const skidGeo = new THREE.PlaneGeometry(0.26, 0.95);
const skidMat = new THREE.MeshBasicMaterial({
  color: 0x111214,
  transparent: true,
  opacity: 0.42,
  depthWrite: false
});
const skidMarks = [];
for (let i = 0; i < MAX_SKID_MARKS; i++) {
  const m = new THREE.Mesh(skidGeo, skidMat);
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  scene.add(m);
  skidMarks.push(m);
}
let skidIndex = 0;

function spawnSkidMark(x, z, yaw, yGround) {
  const m = skidMarks[skidIndex];
  skidIndex = (skidIndex + 1) % MAX_SKID_MARKS;
  m.position.set(x, yGround + 0.015, z);
  m.rotation.y = yaw;
  m.visible = true;
}

// Tire smoke particles
const MAX_SMOKE = 36;
const smokeGeo = new THREE.PlaneGeometry(0.55, 0.55);
const smokePool = [];
for (let i = 0; i < MAX_SMOKE; i++) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(smokeGeo, mat);
  mesh.visible = false;
  scene.add(mesh);
  smokePool.push({
    mesh,
    mat,
    active: false,
    age: 0,
    life: 0.55,
    vx: 0,
    vy: 0,
    vz: 0,
    scale: 1
  });
}
let smokeCursor = 0;
let smokeSpawnTimer = 0;

function spawnSmokePuff(x, z, driftSide, yGround) {
  const p = smokePool[smokeCursor];
  smokeCursor = (smokeCursor + 1) % MAX_SMOKE;
  p.active = true;
  p.age = 0;
  p.life = 0.45 + Math.random() * 0.25;
  p.scale = 0.7 + Math.random() * 0.5;
  p.vx = driftSide * (0.8 + Math.random() * 1.2) + (Math.random() - 0.5) * 0.8;
  p.vy = 0.9 + Math.random() * 1.1;
  p.vz = (Math.random() - 0.5) * 1.2;
  p.mesh.position.set(x, yGround + 0.25, z);
  p.mesh.scale.setScalar(p.scale);
  p.mat.opacity = 0.36;
  p.mesh.visible = true;
}

function updateSmoke(dt) {
  for (let i = 0; i < MAX_SMOKE; i++) {
    const p = smokePool[i];
    if (!p.active) continue;
    p.age += dt;
    if (p.age >= p.life) {
      p.active = false;
      p.mesh.visible = false;
      continue;
    }
    const t = p.age / p.life;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mesh.scale.setScalar(p.scale * (1 + t * 1.6));
    p.mat.opacity = 0.36 * (1 - t);
    p.mesh.lookAt(camera.position);
  }
}

// 4. 4-WHEEL VEHICLE (CUSTOMIZABLE MODEL & PAINT IN GARAGE)
const car = new THREE.Group();
scene.add(car);

const carModelHolder = new THREE.Group();
car.add(carModelHolder);

const bodyMat = new THREE.MeshStandardMaterial({
  map: gameTex.carBodyTex,
  color: garageCfg.colorHex ?? 0xffffff,
  roughness: 0.45
});
const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
const cabinGlassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.2 });
const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
const taillightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
const spoilerMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });

const headlightBeamGroup = new THREE.Group();
car.add(headlightBeamGroup);

function createHeadlightSpot(offsetX) {
  const spot = new THREE.SpotLight(0xfffbeb, 3.0, 65, Math.PI * 0.24, 0.55, 1.3);
  spot.position.set(offsetX, 0.68, 2.0);
  const target = new THREE.Object3D();
  target.position.set(offsetX * 1.15, 0.15, 22);
  headlightBeamGroup.add(spot, target);
  spot.target = target;
  return spot;
}

const leftHeadlightSpot = createHeadlightSpot(-0.62);
const rightHeadlightSpot = createHeadlightSpot(0.62);

let hlL = null;
let hlR = null;

function disposeGroupGeometries(grp) {
  if (!grp) return;
  grp.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      obj.geometry.dispose();
    }
  });
}

const headlightCheckboxEls = [];
const cloudsCheckboxEls = [];

function applyExtraSettings() {
  headlightBeamGroup.visible = Boolean(extraSettings.headlights);
  leftHeadlightSpot.intensity = extraSettings.headlights ? 3.0 : 0;
  rightHeadlightSpot.intensity = extraSettings.headlights ? 3.0 : 0;
  if (hlL) hlL.visible = Boolean(extraSettings.headlights);
  if (hlR) hlR.visible = Boolean(extraSettings.headlights);

  cloudGroup.visible = Boolean(extraSettings.clouds);

  for (const cb of headlightCheckboxEls) cb.checked = Boolean(extraSettings.headlights);
  for (const cb of cloudsCheckboxEls) cb.checked = Boolean(extraSettings.clouds);
  saveExtraSettings();
}

let driverTagEl = null;

function updateDriverTagDisplay() {
  if (driverTagEl) {
    driverTagEl.textContent = garageCfg.username || 'Driver';
  }
}

function rebuildActiveCarModel(cfg) {
  while (carModelHolder.children.length > 0) {
    const oldChild = carModelHolder.children[0];
    carModelHolder.remove(oldChild);
    disposeGroupGeometries(oldChild);
  }

  bodyMat.color.setHex(cfg.colorHex ?? 0xffffff);

  const built = buildCarModelMeshes(THREE, cfg.modelId || 'sport', {
    bodyMat,
    darkTrimMat,
    cabinGlassMat,
    headlightMat,
    taillightMat,
    spoilerMat
  });

  carModelHolder.add(built.group);
  hlL = built.hlL;
  hlR = built.hlR;

  updateDriverTagDisplay();
  applyExtraSettings();
  if (typeof applyGraphicsPreset === 'function') {
    applyGraphicsPreset(currentGraphicsPreset);
  }
}

const wheelRig = [];
const tireGeo = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 18);
tireGeo.rotateZ(Math.PI / 2);
const tireMat = new THREE.MeshStandardMaterial({ map: gameTex.tireTex, roughness: 0.85 });
const rimGeo = new THREE.CylinderGeometry(WHEEL_RADIUS * 0.62, WHEEL_RADIUS * 0.62, WHEEL_WIDTH + 0.02, 12);
rimGeo.rotateZ(Math.PI / 2);
const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.4, roughness: 0.4 });

const wheelSpecs = [
  { x: -WHEEL_TRACK_X, z: FRONT_WHEEL_Z, isFront: true },
  { x: WHEEL_TRACK_X, z: FRONT_WHEEL_Z, isFront: true },
  { x: -WHEEL_TRACK_X, z: REAR_WHEEL_Z, isFront: false },
  { x: WHEEL_TRACK_X, z: REAR_WHEEL_Z, isFront: false }
];

for (let i = 0; i < wheelSpecs.length; i++) {
  const spec = wheelSpecs[i];
  const steerPivot = new THREE.Group();
  steerPivot.position.set(spec.x, WHEEL_RADIUS, spec.z);
  car.add(steerPivot);

  const spinPivot = new THREE.Group();
  steerPivot.add(spinPivot);

  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  spinPivot.add(tireMesh, rimMesh);

  wheelRig.push({ steerPivot, spinPivot, isFront: spec.isFront });
}

const loadingEl = document.getElementById('loading');
if (loadingEl) {
  loadingEl.style.opacity = '0';
  setTimeout(() => {
    if (loadingEl.parentNode) loadingEl.remove();
  }, 200);
}

const controlsGuideEl = document.getElementById('controls-guide');
const speedHudEl = document.getElementById('hud');

driverTagEl = document.createElement('div');
driverTagEl.style.cssText = [
  'position:fixed',
  'bottom:16px',
  'right:195px',
  'background:rgba(15,23,42,0.78)',
  'color:#f8fafc',
  'border:1px solid rgba(148,163,184,0.28)',
  'padding:6px 12px',
  'border-radius:8px',
  'font-family:system-ui,sans-serif',
  'font-size:12px',
  'font-weight:700',
  'pointer-events:none',
  'z-index:20',
  'display:none'
].join(';');
document.body.appendChild(driverTagEl);
updateDriverTagDisplay();

function createSettingCheckbox(labelText, initialChecked, onToggle, targetList) {
  const lbl = document.createElement('label');
  lbl.style.cssText =
    'display:inline-flex;align-items:center;gap:5px;cursor:pointer;user-select:none;' +
    'background:rgba(15,23,42,0.88);color:#f8fafc;padding:6px 10px;border-radius:8px;' +
    'border:1px solid rgba(148,163,184,0.28);font-size:12px;font-weight:600;';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = initialChecked;
  cb.style.cursor = 'pointer';
  cb.addEventListener('change', () => onToggle(cb.checked));
  const span = document.createElement('span');
  span.textContent = labelText;
  lbl.append(cb, span);
  targetList.push(cb);
  return lbl;
}

const driveTopBar = document.createElement('div');
driveTopBar.style.cssText = [
  'position:fixed',
  'top:16px',
  'left:16px',
  'display:none',
  'align-items:center',
  'flex-wrap:wrap',
  'gap:8px',
  'z-index:20',
  'font-family:system-ui,sans-serif'
].join(';');
document.body.appendChild(driveTopBar);

const backToMenuBtn = document.createElement('button');
backToMenuBtn.textContent = 'Menu / Maps';
backToMenuBtn.style.cssText =
  'border:none;border-radius:8px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer;background:rgba(15,23,42,0.85);color:#f8fafc;';

const leaveGameBtn = document.createElement('button');
leaveGameBtn.textContent = 'Leave Game';
leaveGameBtn.style.cssText =
  'display:none;border:none;border-radius:8px;padding:7px 12px;font-size:12px;font-weight:800;cursor:pointer;background:#dc2626;color:#ffffff;';

const muteBtn = document.createElement('button');
function updateMuteText() {
  muteBtn.textContent = sound.isEnabled() ? 'Audio: On [M]' : 'Audio: Off [M]';
}
muteBtn.style.cssText =
  'border:none;border-radius:8px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer;background:#0f766e;color:#f8fafc;';
updateMuteText();
muteBtn.addEventListener('click', () => {
  sound.init();
  sound.toggleMute();
  updateMuteText();
});

const hudHeadlightTick = createSettingCheckbox(
  'Headlights',
  extraSettings.headlights,
  (checked) => {
    extraSettings.headlights = checked;
    applyExtraSettings();
  },
  headlightCheckboxEls
);

const hudCloudsTick = createSettingCheckbox(
  'Clouds',
  extraSettings.clouds,
  (checked) => {
    extraSettings.clouds = checked;
    applyExtraSettings();
  },
  cloudsCheckboxEls
);

driveTopBar.append(backToMenuBtn, leaveGameBtn, muteBtn, hudHeadlightTick, hudCloudsTick);

let driftHudEl = document.getElementById('drift-hud');
if (!driftHudEl) {
  driftHudEl = document.createElement('div');
  driftHudEl.id = 'drift-hud';
  driftHudEl.style.cssText = [
    'position:fixed',
    'top:16px',
    'right:16px',
    'background:rgba(15,23,42,0.72)',
    'color:#f8fafc',
    'padding:10px 14px',
    'border-radius:10px',
    'font-family:system-ui,sans-serif',
    'font-size:13px',
    'line-height:1.45',
    'pointer-events:none',
    'z-index:20',
    'min-width:175px',
    'text-align:right',
    'display:none'
  ].join(';');
  document.body.appendChild(driftHudEl);
}

// 5. MAIN MENU & MAP SELECTION SCREEN WITH THUMBNAILS + RIGHT-CLICK EDIT/DELETE
let screenMode = 'menu';
let mapsCatalog = [];
const mapThumbnails = new Map();

function applyBuiltMapObject(builtMap) {
  if (activeMap) {
    if (activeMap.mapGroup) scene.remove(activeMap.mapGroup);
    if (typeof activeMap.dispose === 'function') activeMap.dispose();
  }
  activeMap = builtMap;
  ramps = activeMap.ramps;
  cones = activeMap.cones;
  barrels = activeMap.barrels;
  obstacles = activeMap.obstacles;

  scene.background.setHex(activeMap.bgHex);
  scene.fog.color.setHex(activeMap.bgHex);
  scene.fog.near = activeMap.fogNear;
  scene.fog.far = activeMap.fogFar;
  scene.add(activeMap.mapGroup);

  for (let i = 0; i < skidMarks.length; i++) {
    skidMarks[i].visible = false;
  }

  resetCar();
  applyGraphicsPreset(currentGraphicsPreset);
}

const garageController = createGarageController({
  initialConfig: garageCfg,
  onApplyConfig: (nextCfg) => {
    garageCfg = nextCfg;
    rebuildActiveCarModel(garageCfg);
  }
});

const onlineMaps = createOnlineMapsController({
  getDefaultAuthor: () => garageCfg?.username || 'Driver',
  onPlayMapDef: (def) => {
    const tempBuilt = mapsBundle.buildCustomMapFromData(def);
    applyBuiltMapObject(tempBuilt);
    setScreenMode('playing');
  },
  onPrivateMapsChanged: (focusId) => {
    rebuildMapsCatalog(focusId);
    renderMapSelectCards();
  },
  onMapsChanged: () => {
    rebuildMapsCatalog();
    renderMapSelectCards();
  },
  onPlayDownloadedMap: (savedId) => {
    mapThumbnails.delete(savedId);
    const idx = rebuildMapsCatalog(savedId);
    renderMapSelectCards();
    startPlayingMap(idx >= 0 ? idx : 0);
  }
});

const menuOverlay = document.createElement('div');
menuOverlay.style.cssText = [
  'position:fixed',
  'inset:0',
  'display:flex',
  'flex-direction:column',
  'align-items:center',
  'justify-content:center',
  'gap:16px',
  'background:radial-gradient(circle at top, rgba(15,23,42,0.78), rgba(2,6,23,0.94))',
  'color:#f8fafc',
  'font-family:system-ui,sans-serif',
  'z-index:30'
].join(';');
document.body.appendChild(menuOverlay);

const gameTitleEl = document.createElement('div');
gameTitleEl.innerHTML =
  '<div style="font-size:40px;font-weight:900;letter-spacing:1px;text-align:center;">DRIFT & STUNT</div>' +
  '<div style="font-size:13px;color:#94a3b8;text-align:center;margin-top:6px;">Freestyle drifting, ramp jumps, and custom map builder</div>';

const playBtn = document.createElement('button');
playBtn.textContent = 'PLAY';
playBtn.style.cssText = [
  'border:none',
  'border-radius:12px',
  'padding:14px 48px',
  'font-size:18px',
  'font-weight:800',
  'cursor:pointer',
  'background:#16a34a',
  'color:#fff',
  'box-shadow:0 10px 25px rgba(22,163,74,0.35)'
].join(';');

const menuSecondaryRow = document.createElement('div');
menuSecondaryRow.style.cssText =
  'display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px;';

const menuMultiplayerBtn = document.createElement('button');
menuMultiplayerBtn.textContent = 'Multiplayer';
menuMultiplayerBtn.style.cssText = [
  'border:none',
  'border-radius:10px',
  'padding:10px 20px',
  'font-size:14px',
  'font-weight:800',
  'cursor:pointer',
  'background:#f59e0b',
  'color:#0f172a'
].join(';');
menuMultiplayerBtn.addEventListener('click', () => {
  sound.init();
  rebuildMapsCatalog();
  if (multiplayer && typeof multiplayer.openLobbyModal === 'function') {
    multiplayer.openLobbyModal();
  }
});

const menuGarageBtn = document.createElement('button');
menuGarageBtn.textContent = 'Garage';
menuGarageBtn.style.cssText = [
  'border:none',
  'border-radius:10px',
  'padding:10px 20px',
  'font-size:14px',
  'font-weight:700',
  'cursor:pointer',
  'background:#0284c7',
  'color:#fff'
].join(';');
menuGarageBtn.addEventListener('click', () => garageController.open());

const menuEditorBtn = document.createElement('button');
menuEditorBtn.textContent = '+ Create your own map';
menuEditorBtn.style.cssText = [
  'border:none',
  'border-radius:10px',
  'padding:10px 20px',
  'font-size:14px',
  'font-weight:700',
  'cursor:pointer',
  'background:#7c3aed',
  'color:#fff'
].join(';');

const menuBrowseBtn = document.createElement('button');
menuBrowseBtn.textContent = 'Browse Maps';
menuBrowseBtn.style.cssText = [
  'border:none',
  'border-radius:10px',
  'padding:10px 20px',
  'font-size:14px',
  'font-weight:700',
  'cursor:pointer',
  'background:#0d9488',
  'color:#fff'
].join(';');
menuBrowseBtn.addEventListener('click', () => {
  sound.init();
  onlineMaps.openBrowseModal();
});

const menuFeedbackBtn = document.createElement('button');
menuFeedbackBtn.textContent = 'Send Feedback';
menuFeedbackBtn.style.cssText = [
  'border:none',
  'border-radius:10px',
  'padding:10px 20px',
  'font-size:14px',
  'font-weight:700',
  'cursor:pointer',
  'background:#2563eb',
  'color:#fff'
].join(';');
menuFeedbackBtn.addEventListener('click', () => feedback.open());

menuSecondaryRow.append(menuMultiplayerBtn, menuGarageBtn, menuEditorBtn, menuBrowseBtn, menuFeedbackBtn);

const graphicsSettingRow = document.createElement('div');
graphicsSettingRow.style.cssText =
  'display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px;';

const graphicsPresetBox = document.createElement('div');
graphicsPresetBox.style.cssText =
  'display:inline-flex;align-items:center;gap:6px;background:rgba(15,23,42,0.88);' +
  'border:1px solid rgba(148,163,184,0.28);border-radius:8px;padding:6px 10px;font-size:12px;';

const graphicsPresetLabel = document.createElement('span');
graphicsPresetLabel.textContent = 'Graphics:';
graphicsPresetLabel.style.cssText = 'color:#94a3b8;font-weight:700;';

graphicsSelectEl = document.createElement('select');
graphicsSelectEl.style.cssText =
  'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:6px;' +
  'padding:3px 7px;font-size:12px;font-weight:700;cursor:pointer;';

Object.entries(GRAPHICS_PRESETS).forEach(([key, preset]) => {
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = preset.label;
  graphicsSelectEl.appendChild(opt);
});
graphicsSelectEl.value = currentGraphicsPreset;
graphicsSelectEl.addEventListener('change', (e) => {
  applyGraphicsPreset(e.target.value);
});
graphicsPresetBox.append(graphicsPresetLabel, graphicsSelectEl);

const menuHeadlightTick = createSettingCheckbox(
  'Headlights',
  extraSettings.headlights,
  (checked) => {
    extraSettings.headlights = checked;
    applyExtraSettings();
  },
  headlightCheckboxEls
);

const menuCloudsTick = createSettingCheckbox(
  'Clouds',
  extraSettings.clouds,
  (checked) => {
    extraSettings.clouds = checked;
    applyExtraSettings();
  },
  cloudsCheckboxEls
);

graphicsSettingRow.append(graphicsPresetBox, menuHeadlightTick, menuCloudsTick);

menuOverlay.append(gameTitleEl, playBtn, menuSecondaryRow, graphicsSettingRow);

const mapSelectOverlay = document.createElement('div');
mapSelectOverlay.style.cssText = [
  'position:fixed',
  'inset:0',
  'display:none',
  'flex-direction:column',
  'padding:28px 36px',
  'gap:18px',
  'overflow-y:auto',
  'background:rgba(2,6,23,0.93)',
  'color:#f8fafc',
  'font-family:system-ui,sans-serif',
  'z-index:30'
].join(';');
document.body.appendChild(mapSelectOverlay);

const selectTopRow = document.createElement('div');
selectTopRow.style.cssText =
  'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;';

const selectHeading = document.createElement('div');
selectHeading.innerHTML =
  '<div style="font-size:24px;font-weight:800;">SELECT A MAP</div>' +
  '<div style="font-size:12px;color:#94a3b8;margin-top:2px;">Left-click to play | Right-click a custom map to Edit or Delete</div>';

const selectActions = document.createElement('div');
selectActions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;';

const selectFeedbackBtn = document.createElement('button');
selectFeedbackBtn.textContent = 'Send Feedback';
selectFeedbackBtn.style.cssText =
  'border:none;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:700;cursor:pointer;background:#2563eb;color:#fff;';
selectFeedbackBtn.addEventListener('click', () => feedback.open());

const createNewMapFromSelectBtn = document.createElement('button');
createNewMapFromSelectBtn.textContent = '+ Create your own map';
createNewMapFromSelectBtn.style.cssText =
  'border:none;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:700;cursor:pointer;background:#7c3aed;color:#fff;';

const backFromSelectBtn = document.createElement('button');
backFromSelectBtn.textContent = 'Back';
backFromSelectBtn.style.cssText =
  'border:none;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:700;cursor:pointer;background:#334155;color:#fff;';

selectActions.append(selectFeedbackBtn, createNewMapFromSelectBtn, backFromSelectBtn);
selectTopRow.append(selectHeading, selectActions);
mapSelectOverlay.appendChild(selectTopRow);

const mapCardsGrid = document.createElement('div');
mapCardsGrid.style.cssText =
  'display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px;';
mapSelectOverlay.appendChild(mapCardsGrid);

const customMapContextMenu = document.createElement('div');
customMapContextMenu.style.cssText = [
  'position:fixed',
  'display:none',
  'flex-direction:column',
  'min-width:130px',
  'background:#0f172a',
  'border:1px solid rgba(148,163,184,0.35)',
  'border-radius:8px',
  'padding:4px',
  'box-shadow:0 12px 28px rgba(0,0,0,0.55)',
  'font-family:system-ui,sans-serif',
  'font-size:12px',
  'z-index:50'
].join(';');
document.body.appendChild(customMapContextMenu);

const ctxEditBtn = document.createElement('button');
ctxEditBtn.textContent = 'Edit';
ctxEditBtn.style.cssText =
  'border:none;border-radius:6px;padding:8px 12px;text-align:left;background:transparent;color:#f8fafc;font-weight:600;cursor:pointer;';
ctxEditBtn.addEventListener('mouseenter', () => (ctxEditBtn.style.background = '#1e293b'));
ctxEditBtn.addEventListener('mouseleave', () => (ctxEditBtn.style.background = 'transparent'));

const ctxDeleteBtn = document.createElement('button');
ctxDeleteBtn.textContent = 'Delete';
ctxDeleteBtn.style.cssText =
  'border:none;border-radius:6px;padding:8px 12px;text-align:left;background:transparent;color:#f87171;font-weight:600;cursor:pointer;';
ctxDeleteBtn.addEventListener('mouseenter', () => (ctxDeleteBtn.style.background = '#1e293b'));
ctxDeleteBtn.addEventListener('mouseleave', () => (ctxDeleteBtn.style.background = 'transparent'));

customMapContextMenu.append(ctxEditBtn, ctxDeleteBtn);
let contextTargetDef = null;

function hideContextMenu() {
  customMapContextMenu.style.display = 'none';
  contextTargetDef = null;
}

window.addEventListener('click', (e) => {
  if (!customMapContextMenu.contains(e.target)) {
    hideContextMenu();
  }
});

ctxEditBtn.addEventListener('click', () => {
  if (!contextTargetDef) return;
  const defCopy = { ...contextTargetDef };
  mapThumbnails.delete(defCopy.id);
  hideContextMenu();
  enterEditorMode(defCopy);
});

ctxDeleteBtn.addEventListener('click', () => {
  if (!contextTargetDef) return;
  const idToDel = contextTargetDef.id;
  hideContextMenu();
  deleteCustomMapFromStorage(idToDel);
  mapThumbnails.delete(idToDel);
  rebuildMapsCatalog();
  renderMapSelectCards();
});

function captureMapThumbnail(entry, key) {
  if (mapThumbnails.has(key)) return mapThumbnails.get(key);
  const prevVisible = car.visible;
  car.visible = false;

  const tempMap = entry.build();
  const prevBg = scene.background.getHex();
  scene.background.setHex(tempMap.bgHex);
  scene.add(tempMap.mapGroup);

  const sp = tempMap.spawn || { x: 0, y: 0, z: 25 };
  camera.position.set(sp.x + 16, 15, sp.z + 24);
  camera.lookAt(sp.x, ROAD_Y, sp.z - 10);

  renderer.setSize(320, 180, false);
  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');

  scene.remove(tempMap.mapGroup);
  if (typeof tempMap.dispose === 'function') tempMap.dispose();
  scene.background.setHex(prevBg);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  car.visible = prevVisible;

  mapThumbnails.set(key, dataUrl);
  return dataUrl;
}

function rebuildMapsCatalog(focusId = null) {
  const saved = loadSavedCustomMaps();
  const builtInEntries = mapsBundle.builtInMaps.map((m, i) => ({
    id: `builtin_${i}`,
    name: m.name,
    isCustom: false,
    rawDef: null,
    build: m.build
  }));
  const customEntries = saved.map((def) => ({
    id: def.id,
    name: def.name,
    isCustom: true,
    rawDef: def,
    build: () => mapsBundle.buildCustomMapFromData(def)
  }));
  mapsCatalog = [...builtInEntries, ...customEntries];

  if (focusId) {
    const idx = mapsCatalog.findIndex((m) => m.id === focusId);
    if (idx >= 0) return idx;
  }
  return 0;
}

function renderMapSelectCards() {
  mapCardsGrid.innerHTML = '';

  for (let i = 0; i < mapsCatalog.length; i++) {
    const entry = mapsCatalog[i];
    const thumbSrc = captureMapThumbnail(entry, entry.id);

    const card = document.createElement('div');
    card.style.cssText = [
      'display:flex',
      'flex-direction:column',
      'background:#0f172a',
      'border:1px solid rgba(148,163,184,0.22)',
      'border-radius:12px',
      'overflow:hidden',
      'cursor:pointer',
      'transition:transform 0.15s,border-color 0.15s'
    ].join(';');

    card.addEventListener('mouseenter', () => {
      card.style.borderColor = '#38bdf8';
      card.style.transform = 'translateY(-2px)';
    });
    card.addEventListener('mouseleave', () => {
      card.style.borderColor = 'rgba(148,163,184,0.22)';
      card.style.transform = 'none';
    });

    const img = document.createElement('img');
    img.src = thumbSrc;
    img.alt = entry.name;
    img.style.cssText = 'width:100%;height:125px;object-fit:cover;display:block;background:#1e293b;';

    const footer = document.createElement('div');
    footer.style.cssText =
      'padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;';

    const title = document.createElement('div');
    title.textContent = entry.name;
    title.style.cssText = 'font-size:13px;font-weight:700;color:#f8fafc;';

    const tag = document.createElement('span');
    tag.textContent = entry.isCustom ? 'Custom' : 'Map';
    tag.style.cssText = [
      'font-size:10px',
      'font-weight:700',
      'padding:2px 6px',
      'border-radius:999px',
      'background:',
      entry.isCustom ? '#7c3aed' : '#0284c7',
      'color:#fff'
    ].join('');

    footer.append(title, tag);
    card.append(img, footer);

    card.addEventListener('click', () => {
      sound.init();
      startPlayingMap(i);
    });

    if (entry.isCustom && entry.rawDef) {
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        contextTargetDef = entry.rawDef;
        customMapContextMenu.style.left = `${e.clientX}px`;
        customMapContextMenu.style.top = `${e.clientY}px`;
        customMapContextMenu.style.display = 'flex';
      });
    }

    mapCardsGrid.appendChild(card);
  }
}

function syncMultiplayerUiState() {
  const inMp = Boolean(multiplayer && typeof multiplayer.isInMultiplayerRoom === 'function' && multiplayer.isInMultiplayerRoom());
  leaveGameBtn.style.display = inMp && screenMode === 'playing' ? 'inline-block' : 'none';
  backToMenuBtn.style.display = inMp ? 'none' : 'inline-block';
}

function setScreenMode(mode) {
  screenMode = mode;
  hideContextMenu();

  if (mode !== 'playing') {
    silenceDriveSound();
    if (multiplayer && typeof multiplayer.isInMultiplayerRoom === 'function' && multiplayer.isInMultiplayerRoom()) {
      multiplayer.leaveGame();
    }
  }
  sound.setActive(mode === 'playing');

  menuOverlay.style.display = mode === 'menu' ? 'flex' : 'none';
  mapSelectOverlay.style.display = mode === 'mapSelect' ? 'flex' : 'none';

  const playing = mode === 'playing';
  car.visible = playing;
  if (driverTagEl) driverTagEl.style.display = playing ? 'block' : 'none';
  driveTopBar.style.display = playing ? 'flex' : 'none';
  driftHudEl.style.display = playing ? 'block' : 'none';
  if (controlsGuideEl) controlsGuideEl.style.display = playing ? 'block' : 'none';
  if (speedHudEl) speedHudEl.style.display = playing ? 'block' : 'none';
  if (activeMap && activeMap.mapGroup) {
    activeMap.mapGroup.visible = playing;
  }

  syncMultiplayerUiState();
}

function enterEditorMode(existingDef = null) {
  setScreenMode('editor');
  if (existingDef) {
    mapEditor.openExistingProject(existingDef);
  } else {
    mapEditor.openNewProject();
  }
}

const mapEditor = createMapEditorController({
  THREE,
  scene,
  camera,
  renderer,
  ROAD_Y,
  gameTex,

  onRequestSaveMap: (mapDef) => onlineMaps.promptSaveVisibility(mapDef),

  onExitEditor: () => {
    rebuildMapsCatalog();
    renderMapSelectCards();
    setScreenMode('mapSelect');
  },
  onSaveComplete: (savedId) => {
    mapThumbnails.delete(savedId);
    const idx = rebuildMapsCatalog(savedId);
    renderMapSelectCards();
    startPlayingMap(idx >= 0 ? idx : 0);
  }
});

playBtn.addEventListener('click', () => {
  sound.init();
  silenceDriveSound();
  rebuildMapsCatalog();
  renderMapSelectCards();
  setScreenMode('mapSelect');
});

menuEditorBtn.addEventListener('click', () => {
  sound.init();
  enterEditorMode(null);
});

createNewMapFromSelectBtn.addEventListener('click', () => {
  sound.init();
  enterEditorMode(null);
});

backFromSelectBtn.addEventListener('click', () => {
  setScreenMode('menu');
});

backToMenuBtn.addEventListener('click', () => {
  rebuildMapsCatalog();
  renderMapSelectCards();
  setScreenMode('mapSelect');
});

leaveGameBtn.addEventListener('click', async () => {
  sound.init();
  if (multiplayer && typeof multiplayer.leaveGame === 'function') {
    await multiplayer.leaveGame();
  }
  setScreenMode('menu');
});

// 6. VEHICLE & CAMERA CONTROLS
const keys = { w: false, a: false, s: false, d: false, space: false };

function unlockAudio() {
  sound.init();
}
window.addEventListener('mousedown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

const camOrbit = {
  mode: 'orbit',
  isRightDragging: false,
  lastX: 0,
  lastY: 0,
  yaw: 0,
  pitch: 0.36,
  distance: 9.5,
  chaseDistance: 6.4,
  chasePitch: 0.24,
  minDistance: 4.5,
  maxDistance: 24,
  minPitch: 0.08,
  maxPitch: 1.25,
  rotateSpeed: 0.006,
  zoomSpeed: 0.006
};

let camShakeTimer = 0;
let camShakeMag = 0;

function triggerCameraShake(intensity, duration = 0.22) {
  camShakeMag = Math.max(camShakeMag, Math.min(0.45, intensity));
  camShakeTimer = Math.max(camShakeTimer, duration);
}

function toggleCameraMode() {
  camOrbit.mode = camOrbit.mode === 'orbit' ? 'chase' : 'orbit';
  if (camOrbit.mode === 'chase') camOrbit.yaw = 0;
}

renderer.domElement.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

renderer.domElement.addEventListener('mousedown', (e) => {
  if (screenMode !== 'playing') return;
  if (e.button === 2) {
    camOrbit.isRightDragging = true;
    camOrbit.lastX = e.clientX;
    camOrbit.lastY = e.clientY;
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 2) camOrbit.isRightDragging = false;
});

window.addEventListener('mousemove', (e) => {
  if (screenMode !== 'playing' || !camOrbit.isRightDragging || camOrbit.mode !== 'orbit') return;
  const dx = e.clientX - camOrbit.lastX;
  const dy = e.clientY - camOrbit.lastY;
  camOrbit.lastX = e.clientX;
  camOrbit.lastY = e.clientY;

  camOrbit.yaw -= dx * camOrbit.rotateSpeed;
  camOrbit.pitch = Math.max(
    camOrbit.minPitch,
    Math.min(camOrbit.maxPitch, camOrbit.pitch + dy * camOrbit.rotateSpeed)
  );
});

renderer.domElement.addEventListener(
  'wheel',
  (e) => {
    if (screenMode !== 'playing') return;
    e.preventDefault();
    if (camOrbit.mode === 'chase') {
      camOrbit.chaseDistance = Math.max(3.8, Math.min(13, camOrbit.chaseDistance + e.deltaY * camOrbit.zoomSpeed));
    } else {
      camOrbit.distance = Math.max(camOrbit.minDistance, Math.min(camOrbit.maxDistance, camOrbit.distance + e.deltaY * camOrbit.zoomSpeed));
    }
  },
  { passive: false }
);

window.addEventListener('keydown', (e) => {
  if (screenMode !== 'playing') return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (k === 'w' || e.key === 'ArrowUp') keys.w = true;
  if (k === 's' || e.key === 'ArrowDown') keys.s = true;
  if (k === 'a' || e.key === 'ArrowLeft') keys.a = true;
  if (k === 'd' || e.key === 'ArrowRight') keys.d = true;
  if (e.code === 'Space') keys.space = true;
  if (k === 'c') toggleCameraMode();
  if (k === 'r') resetCar();
  if (k === 'm') {
    sound.init();
    sound.toggleMute();
    updateMuteText();
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'w' || e.key === 'ArrowUp') keys.w = false;
  if (k === 's' || e.key === 'ArrowDown') keys.s = false;
  if (k === 'a' || e.key === 'ArrowLeft') keys.a = false;
  if (k === 'd' || e.key === 'ArrowRight') keys.d = false;
  if (e.code === 'Space') keys.space = false;
});

window.addEventListener('blur', () => {
  keys.w = false;
  keys.a = false;
  keys.s = false;
  keys.d = false;
  keys.space = false;
  camOrbit.isRightDragging = false;
});

const MAX_SPEED_MS = REAL_MAX_SPEED_KMH / 3.6;
const REVERSE_MAX_MS = -(REAL_REVERSE_MAX_KMH / 3.6);

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const carState = {
  vx: 0,
  vy: 0,
  vz: 0,
  rampLaunchVy: 0,
  suspensionBounce: 0,
  grounded: true,
  signedSpeed: 0,
  speedMs: 0,
  speedKmh: 0,
  steerAngle: 0,
  heading: 0,
  slipAngle: 0,
  isDrifting: false,
  roll: 0,
  pitch: 0,
  totalScore: 0,
  pendingScore: 0,
  combo: 1,
  driftHoldTime: 0
};

function resetConesAndBarrels() {
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    c.group.position.set(c.homeX, getGroundHeightAt(c.homeX, c.homeZ), c.homeZ);
    c.group.rotation.set(0, 0, 0);
    c.vx = 0;
    c.vz = 0;
    c.rotSpeed = 0;
  }
  for (let i = 0; i < barrels.length; i++) {
    const b = barrels[i];
    b.mesh.position.set(b.homeX, getGroundHeightAt(b.homeX, b.homeZ) + 0.46, b.homeZ);
    b.mesh.rotation.set(0, 0, 0);
    b.vx = 0;
    b.vz = 0;
    b.rotSpeed = 0;
  }
}

function resetCar() {
  const sp = activeMap ? activeMap.spawn : { x: 0, y: 0, z: 25, heading: Math.PI };
  car.position.set(sp.x, sp.y, sp.z);
  carState.vx = 0;
  carState.vy = 0;
  carState.vz = 0;
  carState.rampLaunchVy = 0;
  carState.suspensionBounce = 0;
  carState.grounded = true;
  carState.signedSpeed = 0;
  carState.speedMs = 0;
  carState.speedKmh = 0;
  carState.heading = sp.heading ?? Math.PI;
  carState.slipAngle = 0;
  carState.steerAngle = 0;
  carState.isDrifting = false;
  carState.roll = 0;
  carState.pitch = 0;
  carState.pendingScore = 0;
  carState.combo = 1;
  carState.driftHoldTime = 0;
  camShakeTimer = 0;
  camShakeMag = 0;
  car.rotation.y = carState.heading;
  carModelHolder.rotation.set(0, 0, 0);
  carModelHolder.position.y = 0;
  camOrbit.yaw = 0;
  camOrbit.pitch = 0.36;
  camOrbit.distance = 9.5;
  resetConesAndBarrels();
}

function loadMap(index) {
  if (!mapsCatalog[index]) return;
  currentMapIndex = index;
  applyBuiltMapObject(mapsCatalog[currentMapIndex].build());
}

function startPlayingMap(index) {
  loadMap(index);
  setScreenMode('playing');
}

multiplayer = createMultiplayerController({
  THREE,
  scene,
  textures: gameTex,
  onRemoteDriftEffect: ({ leftX, leftZ, rightX, rightZ, yaw, yGround }) => {
    spawnSkidMark(leftX, leftZ, yaw, yGround);
    spawnSkidMark(rightX, rightZ, yaw, yGround);
    spawnSmokePuff(leftX, leftZ, 1, yGround);
    spawnSmokePuff(rightX, rightZ, -1, yGround);
  },
  getLocalProfile: () => ({
    name: garageCfg?.username || 'Driver',
    colorHex: garageCfg?.colorHex ?? 0xef4444,
    modelId: garageCfg?.modelId || 'sport'
  }),
  getAvailableMaps: () => {
    rebuildMapsCatalog();
    return mapsCatalog.map((m) => ({
      id: m.id,
      name: m.name,
      rawDef: m.rawDef || null
    }));
  },
onEnterMultiplayerRoom: (roomObj) => {
    rebuildMapsCatalog();
    if (roomObj?.mapData && Array.isArray(roomObj.mapData.objects)) {
      applyBuiltMapObject(mapsBundle.buildCustomMapFromData(roomObj.mapData));
    } else {
      const targetName = String(roomObj?.mapName || '').trim().toLowerCase();
      const idxByName = mapsCatalog.findIndex(
        (m) => String(m.name || '').trim().toLowerCase() === targetName
      );
      const idxById = mapsCatalog.findIndex((m) => m.id === roomObj?.mapId);
      const targetIdx = idxByName >= 0 ? idxByName : idxById >= 0 ? idxById : 0;
      loadMap(targetIdx);
    }
    setScreenMode('playing');
    syncMultiplayerUiState();
  },
  onLeaveMultiplayerRoom: () => {
    syncMultiplayerUiState();
    setScreenMode('menu');
  }
});

rebuildMapsCatalog();
loadMap(0);
rebuildActiveCarModel(garageCfg);
applyExtraSettings();
setScreenMode('menu');

function hitCarBodyOriented(px, pz, padX, padZ) {
  const dx = px - car.position.x;
  const dz = pz - car.position.z;
  const sinH = Math.sin(carState.heading);
  const cosH = Math.cos(carState.heading);
  const localX = Math.abs(cosH * dx - sinH * dz);
  const localZ = Math.abs(sinH * dx + cosH * dz);
  return localX <= 1.05 + padX && localZ <= 2.2 + padZ;
}

function updateMovingObstacles(dt, elapsedSec) {
  if (!obstacles || obstacles.length === 0) return;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (!obs || !obs.isMoving) {
      if (obs) {
        obs.vx = 0;
        obs.vz = 0;
      }
      continue;
    }

    const prevX = obs.x;
    const prevZ = obs.z;
    const phase = obs.phase || 0;
    const speed = obs.speed || 1.6;
    const amp = obs.amplitude || 8;
    const angle = elapsedSec * speed + phase;

    if (obs.moveType === 'x') {
      obs.x = obs.baseX + Math.sin(angle) * amp;
      obs.z = obs.baseZ;
    } else if (obs.moveType === 'z') {
      obs.x = obs.baseX;
      obs.z = obs.baseZ + Math.sin(angle) * amp;
    } else if (obs.moveType === 'y') {
      obs.x = obs.baseX;
      obs.z = obs.baseZ;
      if (obs.mesh) {
        obs.mesh.position.y = obs.baseY + Math.abs(Math.sin(angle)) * amp;
      }
    } else if (obs.moveType === 'spin') {
      const spinSpeed = obs.spinSpeed || 1.3;
      const nextYaw = (obs.yaw || 0) + elapsedSec * spinSpeed;
      if (obs.mesh) {
        obs.mesh.rotation.y = nextYaw;
      }
      if (typeof obs.computeExtents === 'function') {
        const ext = obs.computeExtents(nextYaw);
        obs.halfW = ext.halfW;
        obs.halfD = ext.halfD;
      }
    }

    if (obs.mesh && obs.moveType !== 'y') {
      obs.mesh.position.x = obs.x;
      obs.mesh.position.z = obs.z;
    }

    obs.vx = (obs.x - prevX) / dt;
    obs.vz = (obs.z - prevZ) / dt;
  }
}

function updateConesAndBarrels(dt) {
  const carX = car.position.x;
  const carZ = car.position.z;

  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    const dx = c.group.position.x - carX;
    const dz = c.group.position.z - carZ;

    if (
      hitCarBodyOriented(c.group.position.x, c.group.position.z, 0.32, 0.32) &&
      car.position.y < 1.2 &&
      Math.abs(carState.signedSpeed) > 1.0
    ) {
      const dist = Math.hypot(dx, dz) || 0.01;
      const nx = dx / dist;
      const nz = dz / dist;
      const push = Math.max(7, Math.abs(carState.signedSpeed) * 0.72);
      c.vx = nx * push + carState.vx * 0.38;
      c.vz = nz * push + carState.vz * 0.38;
      c.rotSpeed = (Math.random() > 0.5 ? 1 : -1) * 10;
    }

    if (Math.abs(c.vx) > 0.02 || Math.abs(c.vz) > 0.02 || Math.abs(c.rotSpeed) > 0.02) {
      c.group.position.x += c.vx * dt;
      c.group.position.z += c.vz * dt;
      c.group.position.y = getGroundHeightAt(c.group.position.x, c.group.position.z);
      c.group.rotation.z += c.rotSpeed * dt;
      c.group.rotation.x += c.rotSpeed * 0.6 * dt;

      const damp = Math.exp(-4.0 * dt);
      c.vx *= damp;
      c.vz *= damp;
      c.rotSpeed *= damp;
    }
  }

  for (let i = 0; i < barrels.length; i++) {
    const b = barrels[i];
    const dx = b.mesh.position.x - carX;
    const dz = b.mesh.position.z - carZ;

    if (
      hitCarBodyOriented(b.mesh.position.x, b.mesh.position.z, 0.4, 0.4) &&
      car.position.y < 1.2 &&
      Math.abs(carState.signedSpeed) > 0.8
    ) {
      const dist = Math.hypot(dx, dz) || 0.01;
      const nx = dx / dist;
      const nz = dz / dist;
      const push = Math.max(8.5, Math.abs(carState.signedSpeed) * 0.92);
      b.vx = nx * push + carState.vx * 0.48;
      b.vz = nz * push + carState.vz * 0.48;
      b.rotSpeed = (Math.random() > 0.5 ? 1 : -1) * 12;
    }

    if (Math.abs(b.vx) > 0.02 || Math.abs(b.vz) > 0.02 || Math.abs(b.rotSpeed) > 0.02) {
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.z += b.vz * dt;
      b.mesh.position.y = getGroundHeightAt(b.mesh.position.x, b.mesh.position.z) + 0.46;
      b.mesh.rotation.x += b.rotSpeed * dt;
      b.mesh.rotation.z += b.rotSpeed * 0.5 * dt;

      const damp = Math.exp(-3.4 * dt);
      b.vx *= damp;
      b.vz *= damp;
      b.rotSpeed *= damp;
    }
  }
}

// 7. MAIN GAME LOOP
const speedEl = document.getElementById('speed');
const lookTarget = new THREE.Vector3();
let lastTime = performance.now();

function animate(now = performance.now()) {
  requestAnimationFrame(animate);

  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  updateClouds(dt);

  if (screenMode === 'editor') {
    silenceDriveSound();
    mapEditor.update(dt);
    renderer.render(scene, camera);
    return;
  }

  if (screenMode !== 'playing') {
    silenceDriveSound();
    renderer.render(scene, camera);
    return;
  }

  updateMovingObstacles(dt, now / 1000);

  const steerInput = (keys.a ? 1 : 0) - (keys.d ? 1 : 0);

  let signedSpeed = carState.signedSpeed;
  const speedMag = Math.abs(signedSpeed);
  let velHeading =
    speedMag > 0.05
      ? signedSpeed >= 0
        ? Math.atan2(carState.vx, carState.vz)
        : normalizeAngle(Math.atan2(-carState.vx, -carState.vz))
      : carState.heading;

  const absSpeedKmh = speedMag * 3.6;
  const currentSlip = signedSpeed >= 0 ? normalizeAngle(velHeading - carState.heading) : 0;

  const wasDrifting = carState.isDrifting;
  if (
    carState.grounded &&
    signedSpeed > 0.5 &&
    (keys.space || Math.abs(currentSlip) > 0.24) &&
    absSpeedKmh >= DRIFT_MIN_SPEED_KMH &&
    (steerInput !== 0 || Math.abs(currentSlip) > 0.15)
  ) {
    carState.isDrifting = true;
  } else if (
    !carState.grounded ||
    signedSpeed <= 0.5 ||
    (!keys.space && Math.abs(currentSlip) < 0.09)
  ) {
    carState.isDrifting = false;
  }

  if (wasDrifting && !carState.isDrifting && carState.pendingScore > 0) {
    carState.totalScore += Math.round(carState.pendingScore * carState.combo);
    carState.pendingScore = 0;
    carState.combo = 1;
    carState.driftHoldTime = 0;
  }

  let currentSlopeGrade = 0;
  let downhillDirV = 0;
  let slopeAxisX = false;
  const curRampSurfYCheck = getRampSurfaceY(car.position.x, car.position.z);
  const onRampSurfaceNow =
    curRampSurfYCheck !== null &&
    (!carState.grounded || car.position.y >= curRampSurfYCheck - 0.85);

  if (onRampSurfaceNow) {
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      const u = r.axisX ? car.position.z : car.position.x;
      const v = r.axisX ? car.position.x : car.position.z;
      if (u < r.minX || u > r.maxX) continue;
      const minV = Math.min(r.zStart, r.zEnd);
      const maxV = Math.max(r.zStart, r.zEnd);
      if (v >= minV && v <= maxV) {
        const rampLen = Math.abs(r.zEnd - r.zStart) || 1;
        const grade = r.height / rampLen;
        if (grade > currentSlopeGrade) {
          currentSlopeGrade = grade;
          slopeAxisX = Boolean(r.axisX);
          downhillDirV = r.zEnd < r.zStart ? 1 : -1;
        }
      }
    }
  }

  let throttleInput = 0;
  let isBrakingOrReversing = false;
  if (keys.w) {
    if (signedSpeed < -0.3) {
      signedSpeed += BRAKE_MS2 * dt;
      throttleInput = -0.5;
      isBrakingOrReversing = true;
    } else {
      const driftFactor = carState.isDrifting ? 0.94 : 1.0;
      const speedLimitFactor = Math.max(0.18, 1 - Math.max(0, signedSpeed) / MAX_SPEED_MS);
      signedSpeed += ACCEL_MS2 * driftFactor * speedLimitFactor * dt;
      throttleInput = 1;
    }
  } else if (keys.s) {
    if (signedSpeed > 0.4) {
      signedSpeed -= BRAKE_MS2 * dt;
      throttleInput = -1;
      isBrakingOrReversing = true;
    } else {
      const revMag = Math.abs(Math.min(0, signedSpeed));
      const revMaxMag = Math.abs(REVERSE_MAX_MS);
      const revFactor = Math.max(0.22, 1 - revMag / revMaxMag);
      signedSpeed -= REVERSE_ACCEL_MS2 * revFactor * dt;
      throttleInput = -0.7;
      isBrakingOrReversing = true;
    }
  } else {
    const drag = !carState.grounded ? 0.1 : carState.isDrifting ? 0.38 : 0.65;
    signedSpeed *= Math.exp(-drag * dt);

    if (carState.grounded && !keys.space && currentSlopeGrade > 0.02 && downhillDirV !== 0) {
      const slideAccel = GRAVITY_MS2 * currentSlopeGrade * 0.55;
      const fwdComp = slopeAxisX ? Math.sin(carState.heading) : Math.cos(carState.heading);
      const downhillSign = fwdComp * downhillDirV >= 0 ? 1 : -1;
      signedSpeed += downhillSign * slideAccel * dt;
    }
  }

  if (keys.space && carState.grounded) {
    isBrakingOrReversing = true;
    if (Math.abs(signedSpeed) > 0.05) {
      const decel = HANDBRAKE_DECEL_MS2 * 1.15 * dt;
      if (signedSpeed > 0) signedSpeed = Math.max(0, signedSpeed - decel);
      else signedSpeed = Math.min(0, signedSpeed + decel);
    }
  }

  if (signedSpeed < -0.15) {
    taillightMat.color.setHex(0xf8fafc);
  } else if (isBrakingOrReversing) {
    taillightMat.color.setHex(0xff1e1e);
  } else {
    taillightMat.color.setHex(0x991b1b);
  }

  signedSpeed = Math.max(REVERSE_MAX_MS, Math.min(MAX_SPEED_MS, signedSpeed));
  if (Math.abs(signedSpeed) < 0.03 && !keys.w && !keys.s && currentSlopeGrade <= 0.02) {
    signedSpeed = 0;
  }

  const maxSteer = carState.isDrifting ? DRIFT_MAX_STEER : NORMAL_MAX_STEER;
  const steerLerp = 1 - Math.exp(-(steerInput !== 0 ? 16 : 12) * dt);
  carState.steerAngle += (steerInput * maxSteer - carState.steerAngle) * steerLerp;

  const activeMag = Math.abs(signedSpeed);
  const speedRatio = Math.min(1, activeMag / 12);
  const steerAirFactor = carState.grounded ? 1.0 : 0.25;

  if (signedSpeed > 0.25) {
    if (carState.isDrifting) {
      const yawRate = steerInput * 3.45 * Math.max(0.55, speedRatio) * steerAirFactor;
      carState.heading = normalizeAngle(carState.heading + yawRate * dt);

      let diff = normalizeAngle(velHeading - carState.heading);
      if (diff > MAX_SLIP_RAD) {
        diff = MAX_SLIP_RAD;
        velHeading = normalizeAngle(carState.heading + diff);
      } else if (diff < -MAX_SLIP_RAD) {
        diff = -MAX_SLIP_RAD;
        velHeading = normalizeAngle(carState.heading + diff);
      }

      const velPullRate = keys.w ? 1.65 : 2.35;
      velHeading = normalizeAngle(
        velHeading + normalizeAngle(carState.heading - velHeading) * (1 - Math.exp(-velPullRate * dt))
      );
    } else {
      const turnRate = 2.25;
      carState.heading = normalizeAngle(
        carState.heading + carState.steerAngle * turnRate * Math.max(0.4, speedRatio) * steerAirFactor * dt
      );
      if (carState.grounded) {
        const gripPull = 11.0;
        velHeading = normalizeAngle(
          velHeading + normalizeAngle(carState.heading - velHeading) * (1 - Math.exp(-gripPull * dt))
        );
      }
    }
    carState.slipAngle = normalizeAngle(velHeading - carState.heading);
    carState.vx = Math.sin(velHeading) * signedSpeed;
    carState.vz = Math.cos(velHeading) * signedSpeed;
  } else if (signedSpeed < -0.1) {
    const revTurnRate = 1.85;
    carState.heading = normalizeAngle(
      carState.heading - carState.steerAngle * revTurnRate * Math.max(0.45, Math.min(1, activeMag / 5)) * steerAirFactor * dt
    );
    carState.slipAngle = 0;
    carState.vx = Math.sin(carState.heading) * signedSpeed;
    carState.vz = Math.cos(carState.heading) * signedSpeed;
  } else {
    carState.slipAngle = 0;
    carState.vx = 0;
    carState.vz = 0;
  }

  carState.signedSpeed = signedSpeed;
  carState.speedMs = signedSpeed;
  carState.speedKmh = signedSpeed * 3.6;

  car.rotation.y = carState.heading;

  if (carState.isDrifting && Math.abs(carState.slipAngle) > 0.16 && signedSpeed > 5.5) {
    carState.driftHoldTime += dt;
    carState.combo = Math.min(5, 1 + Math.floor(carState.driftHoldTime / 1.5));
    const rate = Math.abs(carState.slipAngle) * 190 + signedSpeed * 13;
    carState.pendingScore += rate * dt;
  }

  let nextX = car.position.x + carState.vx * dt;
  let nextZ = car.position.z + carState.vz * dt;
  let collided = false;
  let hitMovingObs = null;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const dx = nextX - obs.x;
    const dz = nextZ - obs.z;
    const carHalfLength = 1.85;
    const carHalfWidth = 0.98;
    const sinHeading = Math.sin(carState.heading);
    const cosHeading = Math.cos(carState.heading);
    const projectedHalfX = Math.abs(sinHeading) * carHalfLength + Math.abs(cosHeading) * carHalfWidth;
    const projectedHalfZ = Math.abs(cosHeading) * carHalfLength + Math.abs(sinHeading) * carHalfWidth;
    const limitY = obs.topY !== undefined ? obs.topY : 2.2;

    const canClimbTop =
      obs.isPlatform === true &&
      car.position.y >= limitY - 0.75;

    if (
      !canClimbTop &&
      Math.abs(dx) < obs.halfW + projectedHalfX &&
      Math.abs(dz) < obs.halfD + projectedHalfZ &&
      car.position.y < limitY - 0.15
    ) {
      collided = true;
      if (obs.isMoving) hitMovingObs = obs;
      const overlapX = obs.halfW + projectedHalfX - Math.abs(dx);
      const overlapZ = obs.halfD + projectedHalfZ - Math.abs(dz);
      if (overlapX < overlapZ) {
        nextX += dx >= 0 ? overlapX : -overlapX;
      } else {
        nextZ += dz >= 0 ? overlapZ : -overlapZ;
      }
      break;
    }
  }

  car.position.x = nextX;
  car.position.z = nextZ;

  const sinH = Math.sin(carState.heading);
  const cosH = Math.cos(carState.heading);

  const frontX = car.position.x + sinH * FRONT_WHEEL_Z;
  const frontZ = car.position.z + cosH * FRONT_WHEEL_Z;
  const rearX = car.position.x + sinH * REAR_WHEEL_Z;
  const rearZ = car.position.z + cosH * REAR_WHEEL_Z;

  const frontRampY = getRampSurfaceY(frontX, frontZ);
  const rearRampY = getRampSurfaceY(rearX, rearZ);
  const curRampSurfY = getRampSurfaceY(car.position.x, car.position.z);

  const canAttachRamp =
    (curRampSurfY !== null || frontRampY !== null || rearRampY !== null) &&
    (!carState.grounded ||
      car.position.y >= Math.max(curRampSurfY ?? 0, frontRampY ?? 0, rearRampY ?? 0) - 0.85);

  const hCenter = canAttachRamp ? Math.max(0, curRampSurfY ?? 0) : 0;
  const hFront = canAttachRamp ? Math.max(0, frontRampY ?? hCenter) : 0;
  const hRear = canAttachRamp ? Math.max(0, rearRampY ?? hCenter) : 0;

  const wheelbase = Math.max(0.1, FRONT_WHEEL_Z - REAR_WHEEL_Z);
  const targetGroundY = canAttachRamp ? Math.max(hRear, hCenter - 0.05) : 0;
  const exactSlopePitch = canAttachRamp ? -Math.atan2(hFront - hRear, wheelbase) : 0;

  let platformTopY = 0;
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (!obs.isPlatform) continue;
    const withinX = Math.abs(car.position.x - obs.x) <= obs.halfW + 0.6;
    const withinZ = Math.abs(car.position.z - obs.z) <= obs.halfD + 0.6;
    if (withinX && withinZ && car.position.y >= obs.topY - 0.75) {
      platformTopY = Math.max(platformTopY, obs.topY);
    }
  }

  const finalTargetGroundY = Math.max(targetGroundY, platformTopY);

  let onClimbingRamp = false;
  let launchVyCandidate = 0;
  const fwdX = Math.sin(carState.heading);
  const fwdZ = Math.cos(carState.heading);

  if (canAttachRamp) {
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      const u = r.axisX ? car.position.z : car.position.x;
      const v = r.axisX ? car.position.x : car.position.z;

      if (u < r.minX || u > r.maxX) continue;
      const minV = Math.min(r.zStart, r.zEnd);
      const maxV = Math.max(r.zStart, r.zEnd);
      if (v >= minV && v <= maxV) {
        const rampLen = Math.abs(r.zEnd - r.zStart) || 1;
        const grade = r.height / rampLen;
        const dirV = r.zEnd < r.zStart ? -1 : 1;
        const fwdV = r.axisX ? fwdX : fwdZ;
        const velV = r.axisX ? carState.vx : carState.vz;
        const alignWithSlope = fwdV * dirV;
        const climbSpeed = velV * dirV;
        const tClimb = (v - r.zStart) / (r.zEnd - r.zStart);

        if (alignWithSlope > 0.65 && climbSpeed > 1.5 && tClimb >= 0.05 && tClimb <= 1.0) {
          onClimbingRamp = true;
          if (tClimb >= 0.45) {
            const rawLaunch = climbSpeed * grade * 1.15;
            launchVyCandidate = Math.max(launchVyCandidate, Math.min(11.0, rawLaunch));
          }
        }
      }
    }
  }

  if (carState.grounded) {
    if (onClimbingRamp) {
      carState.rampLaunchVy = launchVyCandidate;
      carState.vy = 0;
      car.position.y = finalTargetGroundY;
    } else if (carState.rampLaunchVy > 2.2 && speedMag > 9.5) {
      carState.grounded = false;
      carState.vy = carState.rampLaunchVy;
      carState.rampLaunchVy = 0;
      car.position.y = finalTargetGroundY + carState.vy * dt;
    } else {
      carState.rampLaunchVy = 0;
      carState.vy = 0;
      car.position.y = finalTargetGroundY;
    }
  } else {
    carState.vy -= GRAVITY_MS2 * dt;
    car.position.y += carState.vy * dt;

    if (car.position.y <= finalTargetGroundY) {
      const impactSpeed = Math.abs(carState.vy);
      car.position.y = finalTargetGroundY;
      carState.grounded = true;
      carState.vy = 0;
      carState.rampLaunchVy = 0;

      if (impactSpeed > 3.5) {
        carState.suspensionBounce = -Math.min(0.24, impactSpeed * 0.022);
        if (impactSpeed > 4.0) {
          sound.playImpact(Math.min(1, impactSpeed / 14));
          triggerCameraShake((impactSpeed / 14) * 0.25, 0.18);
        }
        if (impactSpeed > 6.5) carState.totalScore += Math.round(impactSpeed * 45);
        spawnSmokePuff(
          car.position.x - sinH * 1.3 + cosH * 0.85,
          car.position.z - cosH * 1.3 - sinH * 0.85,
          1,
          ROAD_Y + finalTargetGroundY
        );
        spawnSmokePuff(
          car.position.x - sinH * 1.3 - cosH * 0.85,
          car.position.z - cosH * 1.3 + sinH * 0.85,
          -1,
          ROAD_Y + finalTargetGroundY
        );
      }
    }
  }

  carState.suspensionBounce *= Math.exp(-14 * dt);
  carModelHolder.position.y = carState.suspensionBounce;

  const slopePitch = carState.grounded
    ? exactSlopePitch
    : Math.max(-0.34, Math.min(0.34, -carState.vy * 0.036));
  const slipRoll = -carState.slipAngle * 0.24;
  const steerRoll = -carState.steerAngle * 0.09 * (signedSpeed >= 0 ? 1 : -1);
  const targetRoll = slipRoll + steerRoll;
  const targetPitch = slopePitch - throttleInput * 0.025;
  const bodyLerp = 1 - Math.exp(-13 * dt);
  carState.roll += (targetRoll - carState.roll) * bodyLerp;
  carState.pitch += (targetPitch - carState.pitch) * bodyLerp;
  carModelHolder.rotation.z = carState.roll;
  carModelHolder.rotation.x = carState.pitch;

  const spinDelta = ((signedSpeed * dt) / WHEEL_RADIUS) * SPIN_SIGN;
  for (let i = 0; i < wheelRig.length; i++) {
    const w = wheelRig[i];
    w.steerPivot.rotation.y = w.isFront ? carState.steerAngle * STEER_SIGN : 0;
    w.spinPivot.rotation[SPIN_AXIS] += spinDelta;
  }

  if (collided) {
    const impactFactor = Math.min(1, Math.max(0.25, activeMag / 22));
    sound.playImpact(impactFactor);
    triggerCameraShake(impactFactor * 0.35, 0.22);
    carState.signedSpeed *= -0.35;
    carState.vx *= -0.35;
    carState.vz *= -0.35;
    if (hitMovingObs) {
      carState.vx += (hitMovingObs.vx || 0) * 0.45;
      carState.vz += (hitMovingObs.vz || 0) * 0.45;
    }
    carState.speedMs = carState.signedSpeed;
    carState.speedKmh = carState.signedSpeed * 3.6;
    carState.isDrifting = false;
    carState.pendingScore = 0;
    carState.combo = 1;
    carState.driftHoldTime = 0;
  }

  updateConesAndBarrels(dt);

  const curSurfaceY = ROAD_Y + finalTargetGroundY;
  smokeSpawnTimer -= dt;
  if (
    carState.grounded &&
    carState.isDrifting &&
    Math.abs(carState.slipAngle) > 0.16 &&
    signedSpeed > 5
  ) {
    const rearOffsetZ = -1.35;
    const rearTrackX = 0.85;
    const leftX = car.position.x + sinH * rearOffsetZ + cosH * rearTrackX;
    const leftZ = car.position.z + cosH * rearOffsetZ - sinH * rearTrackX;
    const rightX = car.position.x + sinH * rearOffsetZ - cosH * rearTrackX;
    const rightZ = car.position.z + cosH * rearOffsetZ + sinH * rearTrackX;

    spawnSkidMark(leftX, leftZ, velHeading, curSurfaceY);
    spawnSkidMark(rightX, rightZ, velHeading, curSurfaceY);

    if (smokeSpawnTimer <= 0) {
      smokeSpawnTimer = 0.045;
      const driftSide = carState.slipAngle >= 0 ? 1 : -1;
      spawnSmokePuff(leftX, leftZ, driftSide, curSurfaceY);
      spawnSmokePuff(rightX, rightZ, driftSide, curSurfaceY);
    }
  }
  updateSmoke(dt);

  const targetFov =
    60 +
    Math.min(
      11,
      (Math.abs(carState.speedKmh) / 190) * 6.5 +
        Math.abs(carState.slipAngle) * 3.2 +
        (!carState.grounded ? 3.5 : 0)
    );
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * dt));
    camera.updateProjectionMatrix();
  }

  const isChase = camOrbit.mode === 'chase';
  const baseYaw = isChase && speedMag > 1.5 ? velHeading : carState.heading;
  const totalYaw = baseYaw + (isChase ? 0 : camOrbit.yaw);
  const activePitch = isChase ? camOrbit.chasePitch : camOrbit.pitch;
  const activeDist = isChase ? camOrbit.chaseDistance : camOrbit.distance;

  const horizDist = Math.cos(activePitch) * activeDist;
  const vertDist = Math.max(0.5, Math.sin(activePitch) * activeDist);

  let shakeX = 0;
  let shakeY = 0;
  if (camShakeTimer > 0) {
    camShakeTimer = Math.max(0, camShakeTimer - dt);
    const s = camShakeMag * (camShakeTimer / 0.22);
    shakeX = (Math.random() - 0.5) * 2 * s;
    shakeY = (Math.random() - 0.5) * 2 * s;
    if (camShakeTimer === 0) camShakeMag = 0;
  }

  camera.position.set(
    car.position.x - Math.sin(totalYaw) * horizDist + shakeX,
    car.position.y + vertDist + shakeY,
    car.position.z - Math.cos(totalYaw) * horizDist
  );

  lookTarget.set(
    car.position.x + (isChase ? Math.sin(carState.heading) * 2.2 : 0),
    car.position.y + (carState.grounded ? 1.2 : 0.85) + ROAD_Y,
    car.position.z + (isChase ? Math.cos(carState.heading) * 2.2 : 0)
  );
  camera.lookAt(lookTarget);

  if (multiplayer && typeof multiplayer.update === 'function') {
    multiplayer.update(dt, {
      x: car.position.x,
      y: car.position.y + ROAD_Y,
      z: car.position.z,
      heading: carState.heading,
      steerAngle: carState.steerAngle,
      speedKmh: Math.abs(carState.speedKmh),
      isDrifting: carState.isDrifting
    });
  }

  if (speedEl) {
    speedEl.textContent = Math.round(Math.abs(carState.speedKmh));
  }

  const slipDeg = Math.round(Math.abs((carState.slipAngle * 180) / Math.PI));
  const airHeight = Math.max(0, car.position.y - finalTargetGroundY);
  driftHudEl.innerHTML =
    `<div><b>SCORE:</b> ${carState.totalScore.toLocaleString()}</div>` +
    (!carState.grounded
      ? `<div style="color:#f59e0b"><b>AIRBORNE!</b> ${airHeight.toFixed(1)}m</div>`
      : carState.isDrifting || carState.pendingScore > 0
      ? `<div style="color:#38bdf8"><b>DRIFT +${Math.round(carState.pendingScore)}</b> x${carState.combo} (${slipDeg}°)</div>`
      : `<div style="opacity:0.75">Slip angle: ${slipDeg}°</div>`) +
    `<div style="margin-top:4px;font-size:11px;opacity:0.8">Cam [C]: ${isChase ? 'Chase' : 'Right-Drag'} | Audio [M]</div>`;

  sound.setActive(true);
  sound.update({
    speedKmh: carState.speedKmh,
    throttle: throttleInput,
    isDrifting: carState.isDrifting,
    slipAngle: carState.slipAngle,
    grounded: carState.grounded
  });

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (screenMode !== 'mapSelect') {
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
});

animate();