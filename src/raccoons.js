// Loads the CC0 Quaternius raccoon GLB and builds rigged, gear-carrying unit visuals.
// Model: https://poly.pizza/m/xMmx6VQP3r (Quaternius, Public Domain / CC0)

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { UNITS, TEAMS, UNIT_ORDER } from './data.js';

let SOURCE = null;
const CLIPS = new Map();

const CLIP_KEYS = {
  Idle: 'idle', Walk: 'walk', Run: 'run', Headbutt: 'headbutt',
  Death: 'death', Idle_Eating: 'eat', Jump_Loop: 'jumpLoop', Jump_Start: 'jumpStart',
};

export async function loadRaccoons(onProgress) {
  const loader = new GLTFLoader();
  const modelUrl = `${import.meta.env.BASE_URL}models/raccoon.glb`;
  const gltf = await loader.loadAsync(modelUrl, (ev) => {
    if (ev.total && onProgress) onProgress(Math.min(1, ev.loaded / ev.total));
  });
  SOURCE = gltf.scene;
  CLIPS.clear();
  for (const clip of gltf.animations) {
    const raw = clip.name.split('|').pop();
    const key = CLIP_KEYS[raw] || raw;
    CLIPS.set(key, clip);
  }
  if (!CLIPS.has('idle') || !CLIPS.has('headbutt') || !CLIPS.has('death')) {
    throw new Error('Raccoon model is missing required animation clips');
  }
  document.documentElement.style.setProperty('--raccoon-ready', '1');
  return true;
}

// ---------- shared geometry / material caches for gear ----------
const geos = new Map();
const mats = new Map();
const geo = (key, make) => {
  if (!geos.has(key)) geos.set(key, make());
  return geos.get(key);
};
const mat = (key, params) => {
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05, flatShading: true, ...params }));
  return mats.get(key);
};

const PALETTE = {
  wood: { color: 0x9b6a3c, roughness: 0.85 },
  woodDark: { color: 0x5f3c22, roughness: 0.88 },
  metal: { color: 0xaeb7c2, roughness: 0.38, metalness: 0.55, flatShading: false },
  metalDark: { color: 0x6f7885, roughness: 0.45, metalness: 0.5, flatShading: false },
  leather: { color: 0x8b5a2b, roughness: 0.82 },
  leatherDark: { color: 0x5d3a1c, roughness: 0.85 },
  gold: { color: 0xffc83d, roughness: 0.34, metalness: 0.55, flatShading: false },
  hardhat: { color: 0xffc93c, roughness: 0.55 },
  red: { color: 0xb3262e, roughness: 0.8 },
  headband: { color: 0xff9f1c, roughness: 0.75 },
  gem: { color: 0xef4444, roughness: 0.25, metalness: 0.1, emissive: 0x551111, emissiveIntensity: 0.5, flatShading: false },
};

const mesh = (geometry, material, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  if (typeof scale === 'number') m.scale.setScalar(scale);
  else m.scale.set(scale[0], scale[1], scale[2]);
  m.castShadow = true;
  return m;
};

function teamMaterials(teamId) {
  const team = TEAMS[teamId];
  const scarf = mat(`scarf-${teamId}`, { color: team.scarf, roughness: 0.82 });
  const bib = mat(`bib-${teamId}`, { color: team.bib, roughness: 0.82, side: THREE.DoubleSide });
  return { scarf, bib };
}

function makeScarf(teamId) {
  const { scarf, bib } = teamMaterials(teamId);
  const g = new THREE.Group();
  g.add(mesh(
    geo('scarf', () => new THREE.TorusGeometry(0.455, 0.07, 8, 22)),
    scarf, [0, 0.68, 0.15], [0, 0, 0], [1.03, 1.12, 1.75],
  ));
  g.add(mesh(
    geo('scarf-knot', () => new THREE.IcosahedronGeometry(0.09, 0)),
    scarf, [0, 0.57, 0.39], [0, 0, 0], 1,
  ));
  const tri = geo('bib', () => {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute([
      -0.25, 0.68, 0.44, 0.25, 0.68, 0.44, 0.0, 0.34, 0.56,
    ], 3));
    bg.computeVertexNormals();
    return bg;
  });
  g.add(mesh(tri, bib, [0, 0, 0], [0, 0, 0], 1));
  return g;
}

function makeHeadband() {
  const g = new THREE.Group();
  g.add(mesh(
    geo('headband', () => new THREE.TorusGeometry(0.39, 0.045, 7, 20)),
    mat('headband', PALETTE.headband), [0, 0.97, 0.73], [Math.PI / 2, 0, 0], [1.03, 1.14, 1.0],
  ));
  // little knot on the forehead
  g.add(mesh(
    geo('headband-knot', () => new THREE.IcosahedronGeometry(0.085, 0)),
    mat('headband', PALETTE.headband), [0, 1.0, 1.16], [0, 0, 0], 1,
  ));
  return g;
}

function makeHardHat() {
  const yellow = mat('hardhat', PALETTE.hardhat);
  const dark = mat('hardhat-band', { color: 0x2b2b30, roughness: 0.7 });
  const g = new THREE.Group();
  g.add(mesh(
    geo('hardhat-dome', () => new THREE.SphereGeometry(0.43, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
    yellow, [0, 0.01, 0], [0, 0, 0], [1, 0.82, 1.16],
  ));
  g.add(mesh(
    geo('hardhat-brim', () => new THREE.CylinderGeometry(0.52, 0.52, 0.065, 16)),
    yellow, [0, 0.0, 0.05], [0, 0, 0], [1, 1, 1.16],
  ));
  g.add(mesh(
    geo('hardhat-ridge', () => new THREE.BoxGeometry(0.08, 0.055, 0.72)),
    yellow, [0, 0.345, 0.03], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('hardhat-band', () => new THREE.TorusGeometry(0.435, 0.035, 6, 18)),
    dark, [0, 0.035, 0.0], [Math.PI / 2, 0, 0], [1, 1.16, 1],
  ));
  return g;
}

function makePotHelmet() {
  const metal = mat('metal', PALETTE.metal);
  const metalDark = mat('metalDark', PALETTE.metalDark);
  const g = new THREE.Group();
  g.add(mesh(
    geo('pot-body', () => new THREE.CylinderGeometry(0.37, 0.42, 0.25, 14)),
    metal, [0, 0.1, 0], [0, 0, 0], [1, 1, 1.14],
  ));
  g.add(mesh(
    geo('pot-rim', () => new THREE.TorusGeometry(0.425, 0.045, 7, 22)),
    metalDark, [0, -0.02, 0], [Math.PI / 2, 0, 0], [1, 1.14, 1],
  ));
  g.add(mesh(
    geo('pot-knob', () => new THREE.CylinderGeometry(0.09, 0.11, 0.08, 10)),
    metalDark, [0, 0.26, 0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('pot-handle', () => new THREE.TorusGeometry(0.2, 0.03, 6, 14, Math.PI)),
    metalDark, [0, 0.18, 0], [0, Math.PI / 2, 0], 1,
  ));
  return g;
}

function makeShield() {
  const metal = mat('metal', PALETTE.metal);
  const metalDark = mat('metalDark', PALETTE.metalDark);
  const g = new THREE.Group();
  g.add(mesh(
    geo('shield-disc', () => new THREE.CylinderGeometry(0.58, 0.58, 0.09, 20)),
    metal, [0, 0, 0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('shield-rim', () => new THREE.TorusGeometry(0.46, 0.035, 6, 22)),
    metalDark, [0, 0.055, 0], [Math.PI / 2, 0, 0], 1,
  ));
  g.add(mesh(
    geo('shield-handle', () => new THREE.BoxGeometry(0.26, 0.1, 0.08)),
    metalDark, [0, 0.13, 0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('shield-knob', () => new THREE.SphereGeometry(0.07, 8, 6)),
    metalDark, [0, 0.07, 0], [0, 0, 0], 1,
  ));
  return g;
}

function makeBat() {
  const wood = mat('wood', PALETTE.wood);
  const woodDark = mat('woodDark', PALETTE.woodDark);
  const metal = mat('metalDark', PALETTE.metalDark);
  const g = new THREE.Group();
  g.add(mesh(
    geo('bat', () => new THREE.CylinderGeometry(0.12, 0.045, 1.45, 7)),
    wood, [0, 0.62, 0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('bat-grip', () => new THREE.CylinderGeometry(0.055, 0.055, 0.3, 7)),
    woodDark, [0, -0.06, 0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('bat-band', () => new THREE.CylinderGeometry(0.1, 0.112, 0.1, 8)),
    metal, [0, 1.08, 0], [0, 0, 0], 1,
  ));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    g.add(mesh(
      geo('bat-nail', () => new THREE.ConeGeometry(0.035, 0.14, 5)),
      metal, [Math.cos(a) * 0.12, 1.26, Math.sin(a) * 0.12], [0, 0, 0], 1,
    ));
  }
  return g;
}

function makeSatchel() {
  const leather = mat('leather', PALETTE.leather);
  const leatherDark = mat('leatherDark', PALETTE.leatherDark);
  const metal = mat('metal', PALETTE.metal);
  const gold = mat('gold', PALETTE.gold);
  const g = new THREE.Group();
  g.add(mesh(
    geo('satchel-body', () => new THREE.BoxGeometry(0.27, 0.44, 0.52)),
    leather, [0, 0, 0], [0, 0, -0.06], 1,
  ));
  g.add(mesh(
    geo('satchel-flap', () => new THREE.BoxGeometry(0.3, 0.16, 0.56)),
    leatherDark, [0.02, 0.17, 0.0], [0, 0, -0.06], 1,
  ));
  g.add(mesh(
    geo('satchel-buckle', () => new THREE.BoxGeometry(0.05, 0.1, 0.11)),
    gold, [0.18, 0.12, 0.0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('satchel-can', () => new THREE.CylinderGeometry(0.075, 0.075, 0.24, 8)),
    metal, [-0.01, 0.29, 0.13], [0, 0, 0.12], 1,
  ));
  g.add(mesh(
    geo('satchel-can-label', () => new THREE.CylinderGeometry(0.08, 0.08, 0.1, 8)),
    mat('can-orange', { color: 0xff8c42, roughness: 0.6, metalness: 0.1 }),
    [-0.01, 0.29, 0.13], [0, 0, 0.12], 1,
  ));
  g.add(mesh(
    geo('satchel-can2', () => new THREE.CylinderGeometry(0.07, 0.07, 0.2, 8)),
    metal, [-0.03, 0.26, -0.12], [0.1, 0, -0.1], 1,
  ));
  return g;
}

function makeCrown() {
  const gold = mat('gold', PALETTE.gold);
  const gem = mat('gem', PALETTE.gem);
  const g = new THREE.Group();
  g.add(mesh(
    geo('crown-band', () => new THREE.CylinderGeometry(0.35, 0.33, 0.24, 12, 1, true)),
    mat('crown-band', { ...PALETTE.gold, side: THREE.DoubleSide }), [0, 0.12, 0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('crown-base', () => new THREE.TorusGeometry(0.335, 0.04, 7, 20)),
    gold, [0, 0.0, 0], [Math.PI / 2, 0, 0], 1,
  ));
  g.add(mesh(
    geo('crown-top', () => new THREE.TorusGeometry(0.35, 0.03, 6, 20)),
    gold, [0, 0.24, 0], [Math.PI / 2, 0, 0], 1,
  ));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const r = 0.31;
    g.add(mesh(
      geo('crown-spike', () => new THREE.ConeGeometry(0.085, 0.24, 5)),
      gold, [Math.cos(a) * r, 0.36, Math.sin(a) * r], [0, 0, 0], 1,
    ));
    g.add(mesh(
      geo('crown-tip', () => new THREE.SphereGeometry(0.05, 8, 6)),
      gold, [Math.cos(a) * r, 0.5, Math.sin(a) * r], [0, 0, 0], 1,
    ));
  }
  for (let i = 0; i < 3; i++) {
    const a = -0.5 + i * 0.5;
    g.add(mesh(
      geo('crown-gem', () => new THREE.SphereGeometry(0.055, 8, 6)),
      gem, [Math.sin(a) * 0.345, 0.12, Math.cos(a) * 0.345], [0, 0, 0], 1,
    ));
  }
  return g;
}

function makeCape() {
  const red = mat('cape', PALETTE.red);
  const gold = mat('gold', PALETTE.gold);
  const g = new THREE.Group();
  g.add(mesh(
    geo('cape-cloth', () => new THREE.BoxGeometry(1.02, 0.06, 1.18)),
    red, [0, 0, -0.06], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('cape-trim-l', () => new THREE.BoxGeometry(0.08, 0.075, 1.2)),
    gold, [-0.48, 0.015, -0.06], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('cape-trim-r', () => new THREE.BoxGeometry(0.08, 0.075, 1.2)),
    gold, [0.48, 0.015, -0.06], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('cape-trim-back', () => new THREE.BoxGeometry(1.02, 0.075, 0.09)),
    gold, [0, 0.015, -0.62], [0, 0, 0], 1,
  ));
  return g;
}

function makeScepter() {
  const wood = mat('woodDark', PALETTE.woodDark);
  const gold = mat('gold', PALETTE.gold);
  const gem = mat('gem', PALETTE.gem);
  const g = new THREE.Group();
  g.add(mesh(
    geo('scepter-shaft', () => new THREE.CylinderGeometry(0.055, 0.05, 1.5, 7)),
    wood, [0, 0.1, 0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('scepter-collar', () => new THREE.TorusGeometry(0.09, 0.035, 6, 12)),
    gold, [0, 0.82, 0], [Math.PI / 2, 0, 0], 1,
  ));
  g.add(mesh(
    geo('scepter-orb', () => new THREE.SphereGeometry(0.19, 12, 9)),
    gold, [0, 0.98, 0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('scepter-ring', () => new THREE.TorusGeometry(0.25, 0.03, 6, 16)),
    gold, [0, 0.98, 0], [0, 0, 0], 1,
  ));
  g.add(mesh(
    geo('scepter-gem', () => new THREE.IcosahedronGeometry(0.085, 0)),
    gem, [0, 0.98, 0.15], [0, 0, 0], 1,
  ));
  return g;
}

// Attaches gear groups to bones so they follow the Headbutt / Death animations.
// Positions are given in the model's rest-pose world coordinates (unscaled model units).
function attachGear(rig, model, defId, teamId) {
  const attach = (boneName, obj, pos = [0, 0, 0], rot = [0, 0, 0]) => {
    const bone = model.getObjectByName(boneName);
    if (!bone) return;
    obj.position.set(pos[0], pos[1], pos[2]);
    obj.rotation.set(rot[0], rot[1], rot[2]);
    rig.add(obj);
    rig.updateWorldMatrix(true, true);
    bone.attach(obj);
  };

  // Team scarf + bib around the neck (Body bone).
  attach('Body', makeScarf(teamId));

  switch (defId) {
    case 'scrapper':
      // makeHeadband() already uses rest-pose model coordinates.
      attach('Head', makeHeadband());
      break;
    case 'tumbler':
      attach('Head', makeHardHat(), [0, 1.16, 0.56], [-0.06, 0, 0]);
      break;
    case 'tank':
      attach('Head', makePotHelmet(), [0, 1.15, 0.56], [-0.04, 0, 0]);
      attach('Body', makeShield(), [0.86, 0.70, 0.2], [0.05, -0.1, -Math.PI / 2]);
      break;
    case 'bruiser':
      attach('Body', makeBat(), [0.82, 0.76, 0.08], [-0.72, 0.1, 0.24]);
      break;
    case 'slinger':
      attach('Body', makeSatchel(), [0.64, 0.66, -0.02], [0, 0, 0]);
      break;
    case 'king':
      attach('Head', makeCrown(), [0, 1.16, 0.56], [-0.05, 0, 0]);
      attach('Body', makeCape(), [0, 1.02, -0.28], [0.1, 0, 0]);
      attach('Body', makeScepter(), [0.84, 0.82, 0.62], [0.04, 0, -0.12]);
      break;
    default:
      break;
  }
}

const RING_GEO = () => geo('unit-ring', () => new THREE.RingGeometry(0.8, 1.0, 40));
const ringMats = new Map();
function ringMaterial(teamId) {
  const teamIdSafe = teamId === 'red' ? 'red' : 'blue';
  if (!ringMats.has(teamIdSafe)) {
    const c = TEAMS[teamIdSafe].color;
    ringMats.set(teamIdSafe, new THREE.MeshBasicMaterial({
      color: c, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    }));
  }
  return ringMats.get(teamIdSafe);
}

const GHOST_OK = { color: 0x6ee787, emissive: 0x1d6b34 };
const GHOST_BAD = { color: 0xff6b6b, emissive: 0x7a1f1f };

export function buildUnitVisual(def, teamId, opts = {}) {
  const { ghost = false, hideRing = false } = opts;
  const team = TEAMS[teamId];
  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.scale.setScalar(def.scale);
  root.add(rig);

  const model = skeletonClone(SOURCE);
  rig.add(model);

  const ghostMat = ghost ? new THREE.MeshStandardMaterial({
    color: GHOST_OK.color, emissive: GHOST_OK.emissive, emissiveIntensity: 0.55,
    roughness: 0.55, metalness: 0.0, transparent: true, opacity: 0.6, depthWrite: false,
  }) : null;
  const furMats = [];
  const tint = teamId === 'red' ? [1.0, 0.8, 0.76] : [0.78, 0.88, 1.0];

  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = false;
    o.frustumCulled = false;
    if (ghost) {
      o.material = ghostMat;
    } else {
      const m = o.material.clone();
      m.roughness = 0.84;
      m.metalness = 0.02;
      if (m.color) m.color.setRGB(tint[0], tint[1], tint[2]);
      m.emissive = new THREE.Color(0x000000);
      m.emissiveIntensity = 1;
      o.material = m;
      furMats.push(m);
    }
  });

  // Gear is attached while root sits at the origin with identity transform.
  root.updateMatrixWorld(true);
  attachGear(rig, model, def.id, teamId);
  if (ghost) {
    rig.traverse((o) => { if (o.isMesh) o.material = ghostMat; });
  }

  let ring = null;
  const ringScale = def.radius * 1.32;
  if (!hideRing) {
    const ringMat = ghost
      ? new THREE.MeshBasicMaterial({ color: GHOST_OK.color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
      : ringMaterial(teamId);
    ring = new THREE.Mesh(RING_GEO(), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    ring.scale.setScalar(ringScale);
    ring.renderOrder = 2;
    root.add(ring);
  }

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  let current = null;
  let currentKey = null;

  function play(key, { loop = true, clamp = false, reset = false, fade = 0.12, timeScale = 1 } = {}) {
    const clip = CLIPS.get(key);
    if (!clip) return null;
    let action = actions[key];
    if (!action) {
      action = mixer.clipAction(clip);
      actions[key] = action;
    }
    if (currentKey === key && action === current && !reset && loop) {
      action.setEffectiveTimeScale(timeScale);
      return action;
    }
    if (current && current !== action) current.fadeOut(fade);
    action.reset();
    action.enabled = true;
    action.setEffectiveTimeScale(timeScale);
    action.setEffectiveWeight(1);
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = clamp;
    action.fadeIn(fade);
    action.play();
    current = action;
    currentKey = key;
    return action;
  }

  function setFlash(v) {
    if (ghost) return;
    const f = Math.max(0, Math.min(1, v));
    for (const m of furMats) {
      m.emissive.setRGB(f * 0.9, f * 0.55, f * 0.25);
    }
  }

  function setGhostValid(valid) {
    if (!ghost) return;
    const c = valid ? GHOST_OK : GHOST_BAD;
    ghostMat.color.setHex(c.color);
    ghostMat.emissive.setHex(c.emissive);
    if (ring) ring.material.color.setHex(c.color);
  }

  function dispose() {
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
    for (const m of furMats) m.dispose();
    if (ghost) {
      ghostMat.dispose();
      if (ring) ring.material.dispose();
    }
  }

  play('idle', { fade: 0 });

  function update(dt) {
    mixer.update(dt);
  }

  return {
    root, rig, ring, ringScale, model, mixer, actions,
    def, teamId, ghost, furMats, ghostMat,
    play, update, setFlash, setGhostValid, dispose,
    get currentKey() { return currentKey; },
  };
}

// Renders real portraits of each unit class with the actual 3D model and gear.
export function makePortraits() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa6c4, 2.4));
  const key = new THREE.DirectionalLight(0xfff1dd, 2.8);
  key.position.set(2.5, 4, 4.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fc2ff, 1.5);
  rim.position.set(-3.5, 2.5, -2.5);
  scene.add(rim);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50);

  const portraits = {};
  for (const teamId of ['blue', 'red']) {
    for (const type of UNIT_ORDER) {
      const def = UNITS[type];
      const vis = buildUnitVisual(def, teamId, { hideRing: true });
      vis.root.rotation.y = -0.66;
      scene.add(vis.root);
      vis.play('idle');
      vis.update(0.25);

      const s = def.scale;
      cam.position.set(2.9 * s, 1.85 * s, 6.5 * s);
      cam.lookAt(-0.12 * s, 0.72 * s, 0.15 * s);
      cam.updateProjectionMatrix();
      renderer.render(scene, cam);
      portraits[teamId === 'red' ? `red:${type}` : type] = canvas.toDataURL('image/png');

      scene.remove(vis.root);
      vis.dispose();
    }
  }
  renderer.dispose();
  try { renderer.forceContextLoss(); } catch { /* ignore */ }
  return portraits;
}
