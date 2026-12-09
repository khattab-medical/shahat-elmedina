/* =========================================================================
   Render3D — three.js view of the شحات المدينة world.
   The 2D game logic stays authoritative (positions in world pixels); this
   module mirrors it into a real 3D city built from CC0 Kenney models.
   Models: Kenney (kenney.nl) — CC0 1.0. See LICENSE-ART.md.
   ========================================================================= */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

window.__THREE = THREE;

const PX = 22.5;               // world pixels per 3D unit
const ROAD_W = 7.6;            // units (170 px road)
const WALK_W = 2.4;            // sidewalk width in units
const CHAR_H = 1.75;           // target character height in units

const MODEL_DIR = 'models/';
const FILES = {
  buildings: [
    'city-kit-commercial__building-a', 'city-kit-commercial__building-c', 'city-kit-commercial__building-e',
    'city-kit-commercial__building-f', 'city-kit-commercial__building-g', 'city-kit-commercial__building-i',
    'city-kit-commercial__building-j', 'city-kit-commercial__building-k', 'city-kit-commercial__building-l',
    'city-kit-commercial__building-m', 'city-kit-commercial__building-n',
    'city-kit-commercial__low-detail-building-wide-a'
  ],
  towers: [
    'city-kit-commercial__building-skyscraper-a', 'city-kit-commercial__building-skyscraper-b',
    'city-kit-commercial__building-skyscraper-c', 'city-kit-commercial__building-skyscraper-d',
    'city-kit-commercial__building-skyscraper-e'
  ],
  cars: [
    'car-kit__sedan', 'car-kit__hatchback-sports', 'car-kit__suv', 'car-kit__taxi',
    'car-kit__van', 'car-kit__truck', 'car-kit__police'
  ],
  trees: ['nature-kit__tree_oak', 'nature-kit__tree_default', 'nature-kit__tree_simple', 'nature-kit__tree_palmTall'],
  bushes: ['nature-kit__plant_bushDetailed'],
  people: [
    'mini-characters__character-male-a', 'mini-characters__character-male-b', 'mini-characters__character-male-c',
    'mini-characters__character-male-d', 'mini-characters__character-male-e', 'mini-characters__character-male-f',
    'mini-characters__character-male-g', 'mini-characters__character-female-a', 'mini-characters__character-female-b',
    'mini-characters__character-female-c', 'mini-characters__character-worker'
  ],
  props: ['city-kit-roads__dumpster', 'city-kit-roads__construction-cone', 'city-kit-roads__light-square',
    'city-kit-roads__electricity-pole', 'city-kit-commercial__detail-parasol-a',
    'city-kit-commercial__detail-awning-wide']
};

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltfCache = new Map();

function loadModel(name) {
  if (gltfCache.has(name)) return gltfCache.get(name);
  const p = new Promise((resolve, reject) => {
    loader.load(MODEL_DIR + name + '.glb', (g) => resolve(g), undefined, reject);
  });
  gltfCache.set(name, p);
  return p;
}

function loadAll(onProgress) {
  const names = [];
  for (const k in FILES) names.push(...FILES[k]);
  let done = 0, failed = 0;
  const step = () => { done += 1; if (onProgress) onProgress(done, names.length, failed); };
  return Promise.all(names.map((n) => loadModel(n).then((g) => { step(); return g; })
    .catch((e) => { failed += 1; console.warn('model failed', n, e && e.message); step(); return null; })));
}

/* ------------------------------ state ------------------------------ */
const R = {
  ready: false, building: false, stamp: -1,
  renderer: null, scene: null, camera: null, sun: null, hemi: null, ambient: null,
  skyDay: new THREE.Color('#bcd9ef'), skyNight: new THREE.Color('#0d1a2e'),
  skyDusk: new THREE.Color('#f3a86a'),
  ground: null, roadGroup: null, cityGroup: null, actorGroup: null,
  models: {}, peds3d: new Map(), cars3d: new Map(), remotes3d: new Map(),
  coinMesh: null, shadowMesh: null, shadows: [],
  nightGlow: null, lampGlow: null,
  playerMesh: null, playerMixer: null, playerAction: null, playerPos: new THREE.Vector3(),
  lastPlayer: { x: 0, y: 0 }, face: 0,
  camPos: new THREE.Vector3(), camLook: new THREE.Vector3(),
  t: 0, night: 0
};
window.__r3d = R;

function pick(arr, seed) { return arr[Math.abs(Math.floor(seed)) % arr.length]; }

// A painted sign: the bus stop, and anything else that needs a name on it.
function makeSignTex(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = bg || '#12202f'; x.fillRect(0, 0, 256, 96);
  x.strokeStyle = fg || '#ffd75e'; x.lineWidth = 6; x.strokeRect(3, 3, 250, 90);
  x.fillStyle = fg || '#ffd75e';
  x.font = 'bold 52px Tahoma, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

/* --------------------------- scene skeleton -------------------------- */
function initRenderer() {
  const canvas = document.getElementById('cv3d');
  // WebGL2 first, then WebGL1, then a plainer context: never assume a modern GPU.
  const attempts = [
    { canvas, antialias: true, powerPreference: 'high-performance' },
    { canvas, antialias: false },
    { canvas, antialias: false, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: false }
  ];
  let lastErr = null;
  for (const opts of attempts) {
    try { R.renderer = new THREE.WebGLRenderer(opts); break; } catch (e) { lastErr = e; }
  }
  if (!R.renderer) {
    if (window.__diag) window.__diag('الجهاز مش قادر يشغل WebGL: ' + (lastErr && lastErr.message));
    throw lastErr || new Error('no WebGL');
  }
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    document.body.classList.remove('mode3d');
    if (window.__diag) window.__diag('الرسومات 3D اتوقفت (webglcontextlost) — رجعنا لوضع 2D');
  });
  R.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  R.renderer.outputColorSpace = THREE.SRGBColorSpace;
  R.renderer.shadowMap.enabled = false;
  R.scene = new THREE.Scene();
  R.scene.background = R.skyDay.clone();
  R.scene.fog = new THREE.Fog(R.skyDay.clone(), 55, 135);

  R.camera = new THREE.PerspectiveCamera(48, 1, 0.5, 400);
  R.camera.position.set(0, 7.4, 11.5);

  R.hemi = new THREE.HemisphereLight(0xdfefff, 0x9a8f70, 1.05);
  R.scene.add(R.hemi);
  R.sun = new THREE.DirectionalLight(0xfff3d6, 1.5);
  R.sun.position.set(-30, 46, 22);
  R.scene.add(R.sun);
  R.ambient = new THREE.AmbientLight(0xffffff, 0.25);
  R.scene.add(R.ambient);

  R.cityGroup = new THREE.Group();
  R.actorGroup = new THREE.Group();
  R.scene.add(R.cityGroup);
  R.scene.add(R.actorGroup);
  resize();
  window.addEventListener('resize', resize);
}

function resize() {
  if (!R.renderer) return;
  const canvas = R.renderer.domElement;
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  R.renderer.setSize(w, h, false);
  R.camera.aspect = w / h;
  R.camera.updateProjectionMatrix();
}

/* ------------------------------ ground ------------------------------ */
function buildGround(world) {
  const W = world.width / PX, H = world.height / PX;
  const geo = new THREE.PlaneGeometry(W + 60, H + 60);
  const mat = new THREE.MeshLambertMaterial({ color: world.ground || 0xd8cba6 });
  R.groundTint = new THREE.Color(world.ground || '#d8cba6');
  R.ground = new THREE.Mesh(geo, mat);
  R.ground.rotation.x = -Math.PI / 2;
  R.ground.position.set(W / 2, -0.02, H / 2);
  R.scene.add(R.ground);
}

function buildRoads(world) {
  const g = new THREE.Group();
  const W = world.width / PX, H = world.height / PX;
  const asphalt = new THREE.MeshLambertMaterial({ color: 0x4a4f5c });
  const walkMat = new THREE.MeshLambertMaterial({ color: 0xbfbcb2 });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf0e6c8 });
  const lineGeos = [];

  const vRoads = world.roadsX.map((x) => x / PX);
  const hRoads = world.roadsY.map((y) => y / PX);

  for (const x of vRoads) {
    const road = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W, 0.12, H), asphalt);
    road.position.set(x, 0.0, H / 2);
    g.add(road);
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(WALK_W, 0.26, H), walkMat);
      w.position.set(x + side * (ROAD_W / 2 + WALK_W / 2), 0.13, H / 2);
      g.add(w);
    }
    for (let z = 2; z < H - 2; z += 4) {
      const lg = new THREE.BoxGeometry(0.28, 0.03, 2);
      lg.translate(x, 0.13, z);
      lineGeos.push(lg);
    }
  }
  for (const z of hRoads) {
    const road = new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, ROAD_W), asphalt);
    road.position.set(W / 2, 0.0, z);
    g.add(road);
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(W, 0.26, WALK_W), walkMat);
      w.position.set(W / 2, 0.13, z + side * (ROAD_W / 2 + WALK_W / 2));
      g.add(w);
    }
    for (let x = 2; x < W - 2; x += 4) {
      const lg = new THREE.BoxGeometry(2, 0.03, 0.28);
      lg.translate(x, 0.13, z);
      lineGeos.push(lg);
    }
  }
  // crosswalks
  const cwMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const x of vRoads) for (const z of hRoads) {
    for (let i = -2; i <= 2; i++) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 3.2), cwMat);
      a.position.set(x + i * 1.9, 0.14, z - ROAD_W / 2 - 1.4);
      g.add(a);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 3.2), cwMat);
      b.position.set(x + i * 1.9, 0.14, z + ROAD_W / 2 + 1.4);
      g.add(b);
      const c = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.03, 0.7), cwMat);
      c.position.set(x - ROAD_W / 2 - 1.4, 0.14, z + i * 1.9);
      g.add(c);
      const d = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.03, 0.7), cwMat);
      d.position.set(x + ROAD_W / 2 + 1.4, 0.14, z + i * 1.9);
      g.add(d);
    }
  }
  // merge the dashed centre lines into one mesh
  if (lineGeos.length) {
    const merged = mergeGeos(lineGeos);
    if (merged) g.add(new THREE.Mesh(merged, lineMat));
  }
  R.roadGroup = g;
  R.scene.add(g);
}

function mergeGeos(list) {
  try {
    const merged = new THREE.BufferGeometry();
    let total = 0;
    for (const g of list) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    let offset = 0;
    for (const g of list) {
      const p = g.attributes.position.array;
      const n = g.attributes.normal ? g.attributes.normal.array : null;
      pos.set(p, offset * 3);
      if (n) nor.set(n, offset * 3);
      offset += g.attributes.position.count;
    }
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    merged.computeVertexNormals();
    return merged;
  } catch (e) { return null; }
}

/* ----------------------------- the city ----------------------------- */
function bboxOf(obj) {
  const b = new THREE.Box3().setFromObject(obj);
  const size = b.getSize(new THREE.Vector3());
  return { box: b, size };
}

function placeBuilding(world, b, isTower, models, maxHIn) {
  const g = models[Math.abs(Math.floor(b.seed * 997)) % models.length];
  if (!g) return null;
  const root = g.scene;
  const { box, size } = bboxOf(root);
  const rw = b.w / PX, rd = b.h / PX;
  const rot = Math.random() < 0.5 ? 0 : Math.PI / 2;
  const mw = rot ? size.z : size.x, md = rot ? size.x : size.z;
  const maxH = maxHIn || (isTower ? 52 : 30);
  let s = Math.min(rw / mw, rd / md);
  s = Math.min(s, maxH / size.y);
  s = Math.max(s, maxH < 12 ? 0.2 : 0.5);
  const clone = root.clone(true);
  clone.scale.setScalar(s);
  clone.rotation.y = rot;
  clone.position.set((b.x + b.w / 2) / PX, -box.min.y * s, (b.y + b.h / 2) / PX);
  clone.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = true; } });
  R.cityGroup.add(clone);
  return clone;
}

function placeModel(model, x, z, scale, rotY) {
  if (!model) return null;
  const clone = model.scene.clone(true);
  const { box } = bboxOf(clone);
  clone.scale.setScalar(scale);
  clone.rotation.y = rotY || 0;
  clone.position.set(x, -box.min.y * scale, z);
  R.cityGroup.add(clone);
  return clone;
}

function buildCity(world) {
  if (R.cityGroup) {
    R.scene.remove(R.cityGroup);
  }
  R.cityGroup = new THREE.Group();
  R.scene.add(R.cityGroup);

  R.worldGroups = world.groups || [];
  const zc = ZONE3D[world.style] || ZONE3D.city;
  const normalModels = zc.models();
  let towerBudget = zc.towers;
  for (const b of world.buildings) {
    const area = (b.w / PX) * (b.h / PX);
    const isTower = towerBudget > 0 && area > 190 && Math.random() < 0.5;
    if (isTower) towerBudget--;
    placeBuilding(world, b, isTower, isTower ? R.models.towers : normalModels, isTower ? 52 : zc.maxH);
  }

  // shopfronts: an awning and a lit sign with the shop's name
  const SHOP_NAMES = ['بقالة', 'كافيه', 'فرن', 'صيدلية', 'مخبز', 'حلاق', 'عصير', 'سوق'];
  function signTexture(text) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#12202f'; x.fillRect(0, 0, 256, 64);
    x.strokeStyle = '#ffd75e'; x.lineWidth = 4; x.strokeRect(2, 2, 252, 60);
    x.fillStyle = '#ffd75e';
    x.font = 'bold 34px Tahoma, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, 128, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }
  const awningModel = R.models.props[5];
  let signSeed = 0;
  for (const b of world.buildings) {
    if (!b.awning) continue;
    const cx = (b.x + b.w / 2) / PX;
    const frontZ = (b.y + b.h) / PX;
    if (awningModel) {
      const aw = placeModel(awningModel, cx, frontZ + 0.35, Math.min(2.2, (b.w / PX) * 0.35), 0);
      if (aw) aw.position.y = 1.9;
    }
    const tex = signTexture(SHOP_NAMES[(signSeed++) % SHOP_NAMES.length]);
    const w = Math.min(2.4, (b.w / PX) * 0.42);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.25), new THREE.MeshBasicMaterial({ map: tex }));
    sign.position.set(cx, 2.7, frontZ + 0.06);
    R.cityGroup.add(sign);
  }

  for (const d of (world.decor || [])) {
    if (d.kind === 'dumpster') placeModel(R.models.props[0], d.x / PX, d.y / PX, 1.6, Math.random() * 6.28);
    else placeModel(R.models.props[1], d.x / PX, d.y / PX, 1.2, Math.random() * 6.28);
  }

  for (const t of world.trees) {
    placeModel(pick(R.models.trees, t.x + t.y), t.x / PX, t.y / PX, 1.1 + (t.r - 20) / 30, Math.random() * 6.28);
  }
  for (const p of world.props) {
    if (p.kind === 'tree' && p.palm && R.models.palms.length) {
      placeModel(pick(R.models.palms, p.x), p.x / PX, p.y / PX, 1.15 + p.seed * 0.4, Math.random() * 6.28);
    } else if (p.kind === 'tree') placeModel(pick(R.models.trees, p.x), p.x / PX, p.y / PX, 0.9 + p.seed * 0.4, Math.random() * 6.28);
    else if (p.kind === 'planter') placeModel(R.models.bushes[0], p.x / PX, p.y / PX, 0.8, Math.random() * 6.28);
    else placeModel(R.models.props[0], p.x / PX, p.y / PX, 1.0, Math.random() * 6.28);
  }
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x6d7783 });
  const headMat = new THREE.MeshLambertMaterial({ color: 0x2f3944 });
  R.lampHeads = [];
  for (const l of world.lamps) {
    const x = l.x / PX, z = l.y / PX;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.6, 6), poleMat);
    pole.position.set(x, 2.3, z);
    R.cityGroup.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.1), poleMat);
    arm.position.set(x + 0.45, 4.55, z);
    R.cityGroup.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.3), headMat);
    head.position.set(x + 0.85, 4.5, z);
    R.cityGroup.add(head);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe6a8 }));
    bulb.position.set(x + 0.85, 4.4, z);
    bulb.visible = false;
    R.cityGroup.add(bulb);
    R.lampHeads.push(bulb);
  }

  const benchMat = new THREE.MeshLambertMaterial({ color: 0x9a6b3f });
  for (const b of world.benches) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.8), benchMat);
    m.position.set(b.x / PX, 0.6, b.y / PX);
    R.cityGroup.add(m);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 0.14), benchMat);
    back.position.set(b.x / PX, 0.95, b.y / PX - 0.34);
    R.cityGroup.add(back);
  }
  for (const s of world.stalls) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(s.w / PX, 1.0, s.h / PX), new THREE.MeshLambertMaterial({ color: 0xe8dcc4 }));
    base.position.set((s.x + s.w / 2) / PX, 0.5, (s.y + s.h / 2) / PX);
    R.cityGroup.add(base);
    placeModel(R.models.props[4], (s.x + s.w / 2) / PX, (s.y + s.h / 2) / PX, 4.5, 0);
  }
  if (world.fountain) {
    const f = world.fountain;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(f.r / PX, f.r / PX, 0.6, 20), new THREE.MeshLambertMaterial({ color: 0xb8c6d0 }));
    ring.position.set(f.x / PX, 0.3, f.y / PX);
    R.cityGroup.add(ring);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(f.r / PX * 0.86, f.r / PX * 0.86, 0.1, 20), new THREE.MeshLambertMaterial({ color: 0x7fc3e0 }));
    water.position.set(f.x / PX, 0.6, f.y / PX);
    R.cityGroup.add(water);
  }
  if (world.bridge) buildBridge(world.bridge);
  if (world.junctions && world.junctions.length) buildSignals(world);
  if (world.station) buildStation(world.station);
  buildNightGlow(world);
}

// Which models a zone is built from, so the four places do not look alike.
const ZONE3D = {
  city: { towers: 6, maxH: 30, models: () => R.models.buildings },
  market: { towers: 0, maxH: 15, models: () => R.models.shops },
  housing: { towers: 0, maxH: 19, models: () => R.models.houses },
  village: { towers: 0, maxH: 8, models: () => R.models.huts }
};

// Traffic lights standing at the corners of every junction, so the red the
// cars obey is a thing you can see. Colour comes from the game's own phase.
function buildSignals(world) {
  R.signalLamps = [];
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x4a4f55 });
  for (const j of world.junctions) {
    const corners = [[97, 97, 'ns'], [-97, -97, 'ns'], [97, -97, 'ew'], [-97, 97, 'ew']];
    for (const [dx, dy, axis] of corners) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 4.6, 6), poleMat);
      pole.position.y = 2.3;
      g.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.3, 0.55), poleMat);
      head.position.y = 4.9;
      g.add(head);
      const mat = new THREE.MeshBasicMaterial({ color: 0x3a3f45 });
      for (let i = 0; i < 3; i++) {
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), i === 1 ? mat : new THREE.MeshBasicMaterial({ color: 0x2a2e33 }));
        lamp.position.set(0, 5.35 - i * 0.42, 0.3);
        g.add(lamp);
      }
      // the walking lamp, at eye level, green only while the cars are held
      const walkMat = new THREE.MeshBasicMaterial({ color: 0x2a2e33 });
      const walk = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.2), walkMat);
      walk.position.set(0, 3.5, 0.16);
      g.add(walk);
      g.position.set((j.x + dx) / PX, 0, (j.y + dy) / PX);
      R.cityGroup.add(g);
      R.signalLamps.push({ mat, axis, color: 0 });
      R.walkLamps = R.walkLamps || [];
      R.walkLamps.push({ mat: walkMat, on: null });
    }
  }
}

// The underpass: a concrete deck over the road, with the shade under it left
// open as a place to sit.
function buildBridge(b) {
  const g = new THREE.Group();
  const bTop = new THREE.Group();
  g.add(bTop);
  R.bridgeTop = bTop;
  const concrete = new THREE.MeshLambertMaterial({ color: 0xb6b0a3 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x8d8879 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry((b.halfW * 2) / PX, 0.9, (b.halfD * 2) / PX), concrete);
  deck.position.y = 10.6;
  bTop.add(deck);
  const rail = new THREE.Mesh(new THREE.BoxGeometry((b.halfW * 2) / PX, 0.7, 0.18), dark);
  rail.position.set(0, 11.4, (b.halfD / PX) - 0.1);
  bTop.add(rail);
  const rail2 = rail.clone();
  rail2.position.z = -(b.halfD / PX) + 0.1;
  bTop.add(rail2);
  // The deck itself sits above the camera, so what the player actually sees
  // from the road is the girder edge and the joists under it.
  for (const dz of [-1, 1]) {
    const fascia = new THREE.Mesh(new THREE.BoxGeometry((b.halfW * 2) / PX, 3.4, 0.34), concrete);
    fascia.position.set(0, 8.5, dz * ((b.halfD / PX) - 0.17));
    bTop.add(fascia);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry((b.halfW * 2) / PX, 0.4, 0.36), dark);
    stripe.position.set(0, 6.95, dz * ((b.halfD / PX) - 0.17));
    bTop.add(stripe);
  }
  for (let i = -2; i <= 2; i++) {
    const joist = new THREE.Mesh(new THREE.BoxGeometry((b.halfW * 2) / PX, 0.7, 0.5), dark);
    joist.position.set(0, 8.3, i * 1.7);
    bTop.add(joist);
  }
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    const px = dx * ((b.halfW / PX) - 1.2), pz = dz * ((b.halfD / PX) - 1.0);
    const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 10.2, 8), dark);
    pil.position.set(px, 5.1, pz);
    g.add(pil);
  }
  g.position.set(b.x / PX, 0, b.y / PX);
  R.cityGroup.add(g);
  // the shade on the ground is what makes "under the bridge" read at this
  // camera height: the deck itself sits above the camera.
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry((b.halfW * 2) / PX, (b.halfD * 2) / PX),
    new THREE.MeshLambertMaterial({ color: 0x9a958a })
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.set(b.x / PX, 0.08, b.y / PX);
  R.cityGroup.add(shade);
  // a mat under each group, so the shade reads as somebody's spot
  const rugMat = new THREE.MeshLambertMaterial({ color: 0x9a5f4a });
  for (const grp of (R.worldGroups || [])) {
    const rug = new THREE.Mesh(new THREE.PlaneGeometry((grp.w || 150) / PX, (grp.h || 110) / PX), rugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(grp.x / PX, 0.03, grp.y / PX);
    R.cityGroup.add(rug);
  }
}

function buildStation(st) {
  const g = new THREE.Group();
  const post = new THREE.MeshLambertMaterial({ color: 0x8d98a6 });
  const roof = new THREE.MeshLambertMaterial({ color: 0x2f6fbf });
  const top = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 1.8), roof);
  top.position.set(0, 2.5, 0);
  g.add(top);
  for (const dx of [-1.4, 1.4]) for (const dz of [-0.7, 0.7]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.5, 6), post);
    p.position.set(dx, 1.25, dz);
    g.add(p);
  }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.55), new THREE.MeshLambertMaterial({ color: 0x9a6b3f }));
  seat.position.set(0, 0.55, 0.35);
  g.add(seat);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.75),
    new THREE.MeshBasicMaterial({ map: makeSignTex('مواصلات', '#12202f', '#f2c14e'), side: THREE.DoubleSide }));
  sign.position.set(0, 3.1, 0);
  g.add(sign);
  g.position.set(st.x / PX, 0, st.y / PX);
  R.cityGroup.add(g);
}

function buildNightGlow(world) {
  if (R.nightGlow) { R.scene.remove(R.nightGlow); R.nightGlow = null; }
  const geos = [];
  // Lit windows are picked from the building's position, not Math.random, so every
  // player sees the same lit windows. Idea from IsoCity's seeded window lighting
  // (MIT, github.com/amilich/isometric-city).
  const seeded = (seed, n) => { const v = Math.sin(seed + n * 12.9898) * 43758.5453; return v - Math.floor(v); };
  for (const b of world.buildings) {
    const cx = (b.x + b.w / 2) / PX, cz = (b.y + b.h / 2) / PX;
    const seed = Math.round(b.x) * 1000 + Math.round(b.y);
    const n = 3 + Math.floor(seeded(seed, 1) * 4);
    for (let i = 0; i < n; i++) {
      const g = new THREE.PlaneGeometry(0.9, 0.7);
      const ang = seeded(seed, 10 + i) * 6.28;
      const h = 2 + seeded(seed, 40 + i) * 9;
      g.rotateY(ang);
      g.translate(cx + Math.cos(ang) * (b.w / PX / 2 + 0.06), h, cz + Math.sin(ang) * (b.h / PX / 2 + 0.06));
      geos.push(g);
    }
  }
  const merged = mergeGeos(geos);
  if (R.hospitalGlow) { R.scene.remove(R.hospitalGlow); R.hospitalGlow = null; }
  if (world.hospital) {
    // a soft red beacon over the hospital at night, so it can be found from afar
    // (coloured glow for service buildings: idea from IsoCity, MIT)
    const hg = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0, depthWrite: false }));
    hg.position.set(world.hospital.cx / PX, 13.5, world.hospital.cy / PX);
    hg.visible = false;
    R.scene.add(hg);
    R.hospitalGlow = hg;
  }
  if (!merged) return;
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.0, side: THREE.DoubleSide });
  R.nightGlow = new THREE.Mesh(merged, mat);
  R.nightGlow.visible = false;
  R.scene.add(R.nightGlow);
}

/* ------------------------------ actors ------------------------------ */
function makeCharacter(modelName, scale) {
  const src = R.models.people[modelName];
  if (!src) return null;
  const obj = skeletonClone(src.scene);
  const box = new THREE.Box3().setFromObject(obj);
  const h = box.max.y - box.min.y;
  const k = CHAR_H / (h || 1);
  obj.scale.setScalar(k);
  const box2 = new THREE.Box3().setFromObject(obj);
  obj.position.y = -box2.min.y;
  obj.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
  const mixer = new THREE.AnimationMixer(obj);
  const clips = src.animations || [];
  const walkClip = clips.find((c) => c.name === 'walk') || clips.find((c) => /walk/i.test(c.name));
  const idleClip = clips.find((c) => c.name === 'idle') || clips[0];
  const walk = walkClip ? mixer.clipAction(walkClip) : null;
  const idle = idleClip ? mixer.clipAction(idleClip) : null;
  if (walk) { walk.setLoop(THREE.LoopRepeat); walk.play(); walk.setEffectiveWeight(0); }
  if (idle) { idle.setLoop(THREE.LoopRepeat); idle.play(); idle.setEffectiveWeight(1); }
  mixer.update(0.016);
  return { obj, mixer, walk, idle, walking: null, modelName };
}

function setWalking(ch, moving, speed) {
  if (!ch) return;
  if (ch.walking === moving) return;
  ch.walking = moving;
  if (ch.walk) { ch.walk.setEffectiveWeight(moving ? 1 : 0); ch.walk.timeScale = speed || 1; }
  if (ch.idle) ch.idle.setEffectiveWeight(moving ? 0 : 1);
}

function buildActors(world) {
  while (R.actorGroup.children.length) R.actorGroup.remove(R.actorGroup.children[0]);
  R.peds3d.clear(); R.cars3d.clear(); R.remotes3d.clear();

  const names = FILES.people;
  world.peds.forEach((p, i) => {
    const ch = makeCharacter(names[i % names.length], 1);
    if (!ch) return;
    ch.obj.position.set(p.x / PX, 0, p.y / PX);
    R.actorGroup.add(ch.obj);
    R.peds3d.set(i, { ch, ped: p });
  });

  world.cars.forEach((c, i) => {
    const model = R.models.cars[i % R.models.cars.length];
    if (!model) return;
    const obj = model.scene.clone(true);
    const { size } = bboxOf(obj);
    const s = 4.4 / Math.max(size.x, size.z);
    obj.scale.setScalar(s);
    obj.position.set(c.x / PX, 0.1, c.y / PX);
    R.actorGroup.add(obj);
    R.cars3d.set(i, { obj, car: c });
  });

  const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 14);
  const coinMat = new THREE.MeshLambertMaterial({ color: 0xffc93c, emissive: 0x6a4b00 });
  R.coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, 40);
  R.coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  R.actorGroup.add(R.coinMesh);

  const me = makeCharacter('mini-characters__character-male-a', 1);
  if (me) {
    R.playerCh = me;
    R.actorGroup.add(me.obj);
    const ringGeo = new THREE.RingGeometry(0.75, 1.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    R.playerRing = new THREE.Mesh(ringGeo, ringMat);
    R.playerRing.position.y = 0.06;
    R.actorGroup.add(R.playerRing);
    const meTag = makeNameTag('أنت', me.obj.scale.x);
    me.obj.add(meTag);
  }

  const shGeo = new THREE.CircleGeometry(0.55, 12);
  shGeo.rotateX(-Math.PI / 2);
  const shMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
  R.shadowMesh = new THREE.InstancedMesh(shGeo, shMat, 90);
  R.shadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  R.actorGroup.add(R.shadowMesh);
}

/* --------------------------- name tags ------------------------------ */
function makeNameTag(text, parentScale) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(9,15,24,0.82)';
  g.font = 'bold 26px "Segoe UI",Tahoma,sans-serif';
  const w = Math.min(248, g.measureText(text).width + 44);
  const x0 = (256 - w) / 2;
  g.beginPath();
  if (g.roundRect) g.roundRect(x0, 8, w, 44, 14); else g.rect(x0, 8, w, 44);
  g.fill();
  g.strokeStyle = 'rgba(120,200,255,0.75)'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#d6ecff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 31);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  const inv = 1 / (parentScale || 1);
  sp.scale.set(2.2 * inv, 0.55 * inv, 1);
  sp.position.y = 2.35 * inv;
  return sp;
}

/* --------------------------- per-frame sync -------------------------- */
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, t);
}

function nearPlayer(x, z, r) {
  const dx = x - R.camLook.x, dz = z - R.camLook.z;
  return dx * dx + dz * dz < r * r;
}

function syncActors(dt, G) {
  const p = G.player;
  const px = p.x / PX, pz = p.y / PX;
  let shadowIndex = 0;
  const setShadow = (x, z, s) => {
    if (!R.shadowMesh || shadowIndex >= 90) return;
    _m4.compose(_v.set(x, 0.05, z), _q.set(0, 0, 0, 1), _s.set(s, 1, s));
    R.shadowMesh.setMatrixAt(shadowIndex++, _m4);
  };

  // pedestrians
  for (const rec of R.peds3d.values()) {
    const ped = rec.ped;
    const x = ped.x / PX, z = ped.y / PX;
    rec.ch.obj.position.set(x, ped.sit ? -0.42 : 0, z);
    let yaw;
    if (ped.sit) yaw = Math.atan2(R.camLook.x - x, R.camLook.z - z);
    else if (ped.mvx || ped.mvy) yaw = Math.atan2(ped.mvx, ped.mvy);
    else if (ped.line.axis === 'v') yaw = ped.dir > 0 ? 0 : Math.PI;
    else yaw = ped.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    rec.ch.obj.rotation.y = yaw;
    const moving = ped.wait <= 0;
    setWalking(rec.ch, moving, 1);
    rec.ch.mixer.update(dt);
    setShadow(x, z, 0.8);
  }

  // cars
  for (const rec of R.cars3d.values()) {
    const c = rec.car;
    const x = c.x / PX, z = c.y / PX;
    rec.obj.position.set(x, 0.1, z);
    let yaw;
    if (c.axis === 'v') yaw = c.dir > 0 ? 0 : Math.PI;
    else yaw = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    rec.obj.rotation.y = yaw;
    setShadow(x, z, 1.6);
  }

  // coins
  if (R.coinMesh) {
    const coins = G.world.coins;
    const n = Math.min(coins.length, 40);
    const _e = new THREE.Euler();
    for (let i = 0; i < n; i++) {
      const c = coins[i];
      const bob = Math.sin(c.phase) * 0.14 + 0.62;
      _e.set(Math.PI / 2, c.phase * 1.6, 0);
      _q.setFromEuler(_e);
      _m4.compose(_v.set(c.x / PX, bob, c.y / PX), _q, _s.set(1, 1, 1));
      R.coinMesh.setMatrixAt(i, _m4);
    }
    R.coinMesh.count = n;
    R.coinMesh.instanceMatrix.needsUpdate = true;
  }

  // me
  if (R.playerRing) { R.playerRing.position.set(px, 0.06, pz); R.playerRing.rotation.y = worldTime * 0.8; }
  if (R.playerCh) {
    const watching = !!(G.watchTarget && G.watchTarget());
    R.playerCh.obj.visible = !watching;
    if (R.playerRing) R.playerRing.visible = !watching;
    R.playerCh.obj.position.set(px, 0, pz);
    const dx = p.x - R.lastPlayer.x, dy = p.y - R.lastPlayer.y;
    if (Math.abs(dx) + Math.abs(dy) > 0.6) R.face = Math.atan2(dx, dy);
    R.playerCh.obj.rotation.y = lerpAngle(R.playerCh.obj.rotation.y, R.face, dt * 10);
    const fall = p.fallAngle || 0;
    R.playerCh.obj.rotation.z = fall * (p.face >= 0 ? 1 : -1);
    R.playerCh.obj.position.y = -Math.sin(fall) * 0.12;
    setWalking(R.playerCh, p.moving && fall < 0.05, 1);
    R.playerCh.mixer.update(dt);
    setShadow(px, pz, 0.85);
  }
  R.lastPlayer.x = p.x; R.lastPlayer.y = p.y;

  // other real players
  const net = G.net ? G.net() : null;
  const seen = new Set();
  if (net && net.players) {
    for (const rp of net.players) {
      if ((rp.zone || 'center') !== G.world.zone) continue;
      seen.add(rp.id);
      let rec = R.remotes3d.get(rp.id);
      if (!rec) {
        const ch = makeCharacter(FILES.people[(rp.id.charCodeAt(1) || 0) % FILES.people.length], 1);
        if (!ch) continue;
        const tag = makeNameTag(rp.name || 'لاعب', ch.obj.scale.x);
        ch.obj.add(tag);
        R.actorGroup.add(ch.obj);
        rec = { ch, tag };
        R.remotes3d.set(rp.id, rec);
      }
      const x = rp.x / PX, z = rp.y / PX;
      const prev = rec.ch.obj.position.clone();
      rec.ch.obj.position.set(x, 0, z);
      const dx = x - prev.x, dz = z - prev.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.02) rec.ch.obj.rotation.y = Math.atan2(dx, dz);
      setWalking(rec.ch, !!rp.m, 1);
      rec.ch.mixer.update(dt);
      setShadow(x, z, 0.85);
    }
  }
  for (const [id, rec] of R.remotes3d) {
    if (!seen.has(id)) { R.actorGroup.remove(rec.ch.obj); R.remotes3d.delete(id); }
  }

  if (R.shadowMesh) {
    R.shadowMesh.count = shadowIndex;
    R.shadowMesh.instanceMatrix.needsUpdate = true;
  }
}

/* ---------------------------- day / night --------------------------- */
const skyDay = new THREE.Color('#bcd9ef');
const skyDusk = new THREE.Color('#e8a06a');
const skyNight = new THREE.Color('#0a1424');
const sunDay = new THREE.Color('#fff3d6');
const sunDusk = new THREE.Color('#ffb072');
const _c1 = new THREE.Color();

function applyTime(hour) {
  let k; // 1 = full day
  if (hour >= 6.5 && hour < 17) k = 1;
  else if (hour >= 17 && hour < 20) k = 1 - (hour - 17) / 3;
  else if (hour >= 4.5 && hour < 6.5) k = (hour - 4.5) / 2;
  else k = 0;
  const night = 1 - k;
  R.night = night;
  const dusk = Math.sin(Math.min(1, Math.max(0, (k > 0.02 && k < 0.98) ? 1 : 0)) * Math.PI) * 0.0 + (k > 0.02 && k < 0.98 ? 1 : 0);

  if (dusk) {
    _c1.copy(skyNight).lerp(skyDusk, k * 1.4 > 1 ? 1 : k * 1.4);
    R.scene.background.copy(_c1).lerp(skyDay, Math.max(0, (k - 0.35) / 0.65));
  } else {
    R.scene.background.copy(skyNight).lerp(skyDay, k);
  }
  R.scene.fog.color.copy(R.scene.background);

  R.sun.intensity = 0.18 + 1.5 * k;
  R.sun.color.copy(sunDusk).lerp(sunDay, Math.min(1, k * 1.6));
  R.hemi.intensity = 0.42 + 0.85 * k;
  R.hemi.color.copy(R.scene.background).lerp(new THREE.Color('#ffffff'), 0.4);
  R.ambient.intensity = 0.22 + 0.16 * k;

  if (R.lampHeads) for (const b of R.lampHeads) b.visible = night > 0.25;
  if (R.hospitalGlow) {
    R.hospitalGlow.visible = night > 0.1;
    R.hospitalGlow.material.opacity = night * (0.24 + 0.1 * Math.sin(performance.now() / 500));
  }
  if (R.nightGlow) {
    R.nightGlow.visible = night > 0.05;
    R.nightGlow.material.opacity = night * 0.95;
  }
  if (R.ground) {
    if (!R.groundTint) R.groundTint = new THREE.Color('#d8cba6');
    R.ground.material.color.copy(R.groundTint).multiplyScalar(0.38 + 0.66 * k);
  }
}

/* ------------------------------ camera ------------------------------ */
function updateCamera(dt, G) {
  const tgt = (G.watchTarget && G.watchTarget()) || G.player;
  const tx = tgt.x / PX, tz = tgt.y / PX;
  const wide = window.innerWidth >= 700;
  const desired = _v.set(tx, wide ? 7.4 : 8.2, tz + (wide ? 11.5 : 12.5));
  R.camera.position.lerp(desired, Math.min(1, dt * 4.5));
  R.camLook.lerp(new THREE.Vector3(tx, 1.5, tz - 1.5), Math.min(1, dt * 6));
  R.camera.lookAt(R.camLook);
}

/* ------------------------------- frame ------------------------------ */
function buildFor(G) {
  const world = G.world;
  R.stamp = G.stamp;
  if (!R.ground || R.builtZone !== world.zone) {
    if (R.ground) { R.scene.remove(R.ground); R.ground = null; }
    if (R.roadGroup) { R.scene.remove(R.roadGroup); R.roadGroup = null; }
    buildGround(world);
    buildRoads(world);
    R.builtZone = world.zone;
  }
  buildCity(world);
  buildActors(world);
  const p = G.player;
  R.camera.position.set(p.x / PX, 7.4, p.y / PX + 11.5);
  R.camLook.set(p.x / PX, 1.5, p.y / PX - 1.5);
  R.lastPlayer.x = p.x; R.lastPlayer.y = p.y;
}

let worldTime = 0;

function frame(dt) {
  worldTime += dt;
  const G = window.__bc;
  if (!R.ready || !G) return;
  if (!G.stamp || !G.world || !G.world.buildings || !G.world.buildings.length) return;
  if (G.stamp !== R.stamp) buildFor(G);
  const ph = G.world && G.world.lightPhase;
  if (ph && R.signalLamps) {
    for (const s of R.signalLamps) {
      const c = ph[s.axis] === 'green' ? 0x35d07f : ph[s.axis] === 'yellow' ? 0xf2c14e : 0xe0554b;
      if (s.color !== c) { s.color = c; s.mat.color.setHex(c); }
    }
    if (R.walkLamps) {
      const on = !!ph.ped;
      for (const w of R.walkLamps) {
        if (w.on !== on) { w.on = on; w.mat.color.setHex(on ? 0x35d07f : 0x2a2e33); }
      }
    }
  }
  const hour = (G.state.time || 0) * 24;
  applyTime(hour);
  syncActors(dt, G);
  updateCamera(dt, G);
  updateBubbles(G.world);
  R.renderer.render(R.scene, R.camera);
  R.frameCount = (R.frameCount || 0) + 1;
  if (R.frameCount === 45 && R.renderer.info.render.triangles === 0) {
    document.body.classList.remove('mode3d');
    if (window.__diag) window.__diag('الشاشة بتطلع فاضية: مفيش أي مجسمات ات رسمت. رجعنا لوضع 2D.');
  }
}

/* ---------------------------- speech bubbles ------------------------
   The characters talk in short bubbles. They are DOM elements pinned to the
   character's head with the camera projection, so Arabic text stays crisp and
   they never get buried under the world geometry. */
const bubbleEls = new Map();
const bubbleVec = new THREE.Vector3();
function updateBubbles(world) {
  const layer = document.getElementById('bubbles');
  if (!layer || !R.camera) return;
  const peds = (world && world.peds) || [];
  const seen = new Set();
  R.camera.updateMatrixWorld();
  for (const p of peds) {
    if (!p.bubble) continue;
    seen.add(p);
    let el = bubbleEls.get(p);
    if (!el) {
      el = document.createElement('div');
      el.className = 'npc-bubble';
      layer.appendChild(el);
      bubbleEls.set(p, el);
    }
    if (el.textContent !== p.bubble.text) el.textContent = p.bubble.text;
    bubbleVec.set(p.x / PX, 2.05, p.y / PX).project(R.camera);
    if (bubbleVec.z > 1) { el.style.opacity = 0; continue; }
    const w = R.renderer.domElement.clientWidth || window.innerWidth;
    const h = R.renderer.domElement.clientHeight || window.innerHeight;
    let sx = (bubbleVec.x * 0.5 + 0.5) * w;
    const sy = (-bubbleVec.y * 0.5 + 0.5) * h;
    // keep the bubble on screen even when the speaker is at the edge
    const bw = el.offsetWidth || 120;
    sx = Math.max(bw / 2 + 6, Math.min(w - bw / 2 - 6, sx));
    el.style.transform = 'translate(-50%,-100%) translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
    el.style.opacity = Math.min(1, p.bubble.t / 0.35).toFixed(2);
  }
  for (const [p, el] of bubbleEls) {
    if (!seen.has(p)) { el.remove(); bubbleEls.delete(p); }
  }
}

/* ------------------------------- boot ------------------------------- */
function mapModels() {
  const arr = (list) => list.map((n) => gltfCache.get(n)).filter(Boolean).map((p) => p);
  return Promise.all([].concat(...Object.keys(FILES).map((k) => FILES[k].map((n) => loadModel(n).catch(() => null)))))
    .then(() => {
      const get = (n) => {
        const p = gltfCache.get(n);
        return p && p.then ? null : p;
      };
      return null;
    });
}

function loadUI() {
  const box = document.getElementById('load3d');
  const fill = document.getElementById('load3d-fill');
  const sub = document.getElementById('load3d-sub');
  const note = document.getElementById('load3d-note');
  return {
    progress(d, total, failed) {
      if (fill) fill.style.width = Math.round((d / Math.max(1, total)) * 100) + '%';
      if (sub) sub.textContent = d + ' / ' + total + (failed ? '  (فشل ' + failed + ')' : '');
    },
    note(text) { if (note) { note.textContent = text; note.style.display = 'block'; } },
    hide() {
      if (!box) return;
      box.classList.add('hide');
      setTimeout(() => { box.style.display = 'none'; }, 400);
    }
  };
}

async function boot() {
  const ui = loadUI();
  if (R.ready) { ui.hide(); return; }
  try {
    initRenderer();
  } catch (e) {
    console.warn('3D unavailable, staying on the 2D view', e);
    ui.note('جهازك مش بيدعم الرسومات 3D — بنلعب بوضع 2D');
    if (window.__diag) window.__diag('الرسومات 3D مش شغالة على الجهاز ده، بنلعب بوضع 2D.\n' + (e && e.message));
    setTimeout(() => ui.hide(), 2400);
    return;
  }
  let finished = false;
  const finish = () => { if (finished) return; finished = true; ui.hide(); };
  const slow = setTimeout(() => { ui.note('النت بطيء — بنكمل بالملفات اللي وصلت'); finish(); }, 22000);
  const results = await loadAll((d, t, f) => ui.progress(d, t, f));
  clearTimeout(slow);
  const byName = new Map();
  const allNames = [].concat(...Object.keys(FILES).map((k) => FILES[k]));
  allNames.forEach((n, i) => { if (results[i]) byName.set(n, results[i]); });
  R.models = {
    buildings: FILES.buildings.map((n) => byName.get(n)).filter(Boolean),
    towers: FILES.towers.map((n) => byName.get(n)).filter(Boolean),
    shops: ['city-kit-commercial__building-k', 'city-kit-commercial__building-l',
      'city-kit-commercial__building-m', 'city-kit-commercial__building-n',
      'city-kit-commercial__building-a'].map((n) => byName.get(n)).filter(Boolean),
    houses: ['city-kit-commercial__building-f', 'city-kit-commercial__building-g',
      'city-kit-commercial__building-i', 'city-kit-commercial__building-j',
      'city-kit-commercial__building-e'].map((n) => byName.get(n)).filter(Boolean),
    huts: ['city-kit-commercial__low-detail-building-wide-a', 'city-kit-commercial__building-a'].map((n) => byName.get(n)).filter(Boolean),
    palms: ['nature-kit__tree_palmTall'].map((n) => byName.get(n)).filter(Boolean),
    cars: FILES.cars.map((n) => byName.get(n)).filter(Boolean),
    trees: FILES.trees.map((n) => byName.get(n)).filter(Boolean),
    bushes: FILES.bushes.map((n) => byName.get(n)).filter(Boolean),
    people: {},
    props: FILES.props.map((n) => byName.get(n)).filter(Boolean)
  };
  for (const n of FILES.people) if (byName.get(n)) R.models.people[n] = byName.get(n);
  if (!R.models.buildings.length) {
    console.warn('no building models');
    ui.note('ملفات المدينة ماجاتش — بنلعب بوضع 2D');
    setTimeout(finish, 2600);
    return;
  }
  R.ready = true;
  document.body.classList.add('mode3d');
  finish();
  window.Render3D = {
    frame: frame,
    state: R,
    ready: () => R.ready,
    info: () => ({
      ready: R.ready, buildings: R.cityGroup ? R.cityGroup.children.length : 0,
      peds: R.peds3d.size, cars: R.cars3d.size, remotes: R.remotes3d.size,
      models: Object.keys(R.models).length
    })
  };
  console.log('Render3D ready', JSON.stringify(window.Render3D.info()));
}

// Do not fetch 3 MB of models on page load: the game starts the city in 2D at once and
// asks for 3D when the player actually starts playing.
let booted = false;
function bootOnce() {
  if (booted) return;
  booted = true;
  boot().catch((e) => { console.warn('3D boot failed', e); });
}
window.Render3D = Object.assign(window.Render3D || {}, {
  boot: bootOnce,
  state: R,
  frame: frame,
  ready: () => R.ready,
  info: () => ({
    ready: R.ready, buildings: R.cityGroup ? R.cityGroup.children.length : 0,
    peds: R.peds3d.size, cars: R.cars3d.size, remotes: R.remotes3d.size,
    models: Object.keys(R.models).length
  })
});
