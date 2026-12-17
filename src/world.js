// 3D world: renderer, floating-island diorama, themed prop sets, camera rig, particles.

import * as THREE from 'three';
import { THEMES } from './data.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ============================================================
// Camera rig
// ============================================================
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.target = new THREE.Vector3(0, 0.8, 0);
    this.desiredTarget = new THREE.Vector3(0, 0.8, 0);
    this.yaw = 0;
    this.pitch = 0.62;
    this.dist = 22;
    this.desiredYaw = 0;
    this.desiredPitch = 0.62;
    this.desiredDist = 22;
    this.fov = 38;
    this.desiredFov = 38;
    this.limits = { yawMin: -1.05, yawMax: 1.05, pitchMin: 0.16, pitchMax: 1.2, distMin: 8, distMax: 30 };
    this.targetBounds = { xMin: -8, xMax: 8, zMin: -4, zMax: 4 };
    this.swayAmp = 0;
    this.swaySpeed = 0.25;
    this.shakeAmp = 0;
    this.time = 0;
  }

  setView({ target, yaw = 0, pitch = 0.62, dist = 22, fov = 38, immediate = false, sway = null }) {
    if (target) this.desiredTarget.copy(target);
    this.desiredYaw = clamp(yaw, this.limits.yawMin, this.limits.yawMax);
    this.desiredPitch = clamp(pitch, this.limits.pitchMin, this.limits.pitchMax);
    this.desiredDist = clamp(dist, this.limits.distMin, this.limits.distMax);
    this.desiredFov = fov;
    if (sway !== null) this.swayAmp = sway;
    if (immediate) {
      this.target.copy(this.desiredTarget);
      this.yaw = this.desiredYaw;
      this.pitch = this.desiredPitch;
      this.dist = this.desiredDist;
      this.fov = this.desiredFov;
    }
  }

  orbit(dx, dy) {
    this.desiredYaw = clamp(this.desiredYaw - dx * 0.0052, this.limits.yawMin, this.limits.yawMax);
    this.desiredPitch = clamp(this.desiredPitch + dy * 0.0042, this.limits.pitchMin, this.limits.pitchMax);
  }

  zoom(delta) {
    this.desiredDist = clamp(this.desiredDist * Math.exp(delta * 0.0011), this.limits.distMin, this.limits.distMax);
  }

  addShake(amount) {
    this.shakeAmp = Math.min(0.9, Math.max(this.shakeAmp, amount));
  }

  update(dt, realTime) {
    this.time = realTime;
    const k = 1 - Math.exp(-6.5 * dt);
    this.target.lerp(this.desiredTarget, k);
    this.yaw += (this.desiredYaw - this.yaw) * k;
    this.pitch += (this.desiredPitch - this.pitch) * k;
    this.dist += (this.desiredDist - this.dist) * k;
    this.fov += (this.desiredFov - this.fov) * k;

    const swayYaw = this.swayAmp ? Math.sin(realTime * this.swaySpeed) * this.swayAmp : 0;
    const swayPitch = this.swayAmp ? Math.sin(realTime * this.swaySpeed * 0.7 + 1.3) * this.swayAmp * 0.12 : 0;
    const yaw = this.yaw + swayYaw;
    const pitch = clamp(this.pitch + swayPitch, 0.08, 1.35);
    const cp = Math.cos(pitch);
    this.camera.position.set(
      this.target.x + this.dist * cp * Math.sin(yaw),
      this.target.y + this.dist * Math.sin(pitch),
      this.target.z + this.dist * cp * Math.cos(yaw),
    );
    this.camera.lookAt(this.target);

    if (this.shakeAmp > 0.002) {
      const a = this.shakeAmp;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
      this.camera.position.z += (Math.random() - 0.5) * a;
      this.shakeAmp *= Math.exp(-8 * dt);
    } else {
      this.shakeAmp = 0;
    }
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}

// ============================================================
// Particles + shockwaves
// ============================================================
const P_GEO = {
  star: new THREE.OctahedronGeometry(0.2, 0),
  puff: new THREE.IcosahedronGeometry(0.28, 1),
  fur: new THREE.TetrahedronGeometry(0.11, 0),
  confetti: new THREE.PlaneGeometry(0.22, 0.3),
};
const P_COLOR = {
  star: 0xffd447, puff: 0xf0e2c8, fur: 0x7a5236, confetti: 0xff9f1c,
};

class Particles {
  constructor(scene, count = 120) {
    this.scene = scene;
    this.pool = [];
    this.active = [];
    for (let i = 0; i < count; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff, toneMapped: false, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(P_GEO.puff, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.pool.push({ mesh, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, grav: 14, spin: 5, size: 1, drag: 0, fade: true, ground: false, rx: 2, ry: 3 });
    }
  }

  spawn(opts) {
    let p = this.pool.pop();
    if (!p) {
      p = this.active.shift();
      if (!p) return;
    }
    p.kind = opts.kind || 'puff';
    p.mesh.geometry = P_GEO[p.kind] || P_GEO.puff;
    p.mesh.material.color.setHex(opts.color ?? P_COLOR[p.kind] ?? 0xffffff);
    p.mesh.position.copy(opts.pos);
    p.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    p.vx = opts.vx || 0;
    p.vy = opts.vy || 0;
    p.vz = opts.vz || 0;
    p.grav = opts.grav ?? 14;
    p.spin = opts.spin ?? 5;
    p.size = opts.size ?? 1;
    p.life = opts.life ?? 0.6;
    p.maxLife = p.life;
    p.drag = opts.drag ?? 0;
    p.fade = opts.fade !== false;
    p.ground = !!opts.ground;
    p.mesh.scale.setScalar(p.size);
    p.mesh.material.opacity = 1;
    p.mesh.visible = true;
    this.active.push(p);
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        this.active.splice(i, 1);
        this.pool.push(p);
        continue;
      }
      p.vy -= p.grav * dt;
      if (p.drag > 0) {
        const d = Math.exp(-p.drag * dt);
        p.vx *= d; p.vz *= d;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.ground && p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        p.vy *= -0.35;
        p.vx *= 0.65;
        p.vz *= 0.65;
        p.spin *= 0.5;
      }
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * 0.7 * dt;
      const t = p.life / p.maxLife;
      const s = p.kind === 'confetti' ? p.size : p.size * Math.min(1, t * 2.4 + 0.15);
      p.mesh.scale.setScalar(Math.max(0.01, s));
      if (p.fade) p.mesh.material.opacity = Math.min(1, t * 2.6);
    }
  }
}

// ============================================================
// Theme prop builder context
// ============================================================
class PropCtx {
  constructor(group, seed = 7) {
    this.root = group;
    this.rng = seeded(seed);
    this.geos = new Set();
    this.mats = new Set();
    this.textures = new Set();
    this._matCache = new Map();
    this.bulbs = [];
    this.lights = [];
    this.clouds = [];
  }

  mat(color, opts = {}) {
    const key = String(color) + '|' + JSON.stringify(opts);
    if (this._matCache.has(key)) return this._matCache.get(key);
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color), roughness: 0.88, metalness: 0.02, flatShading: true, ...opts,
    });
    this._matCache.set(key, m);
    this.mats.add(m);
    return m;
  }

  geo(g) {
    this.geos.add(g);
    return g;
  }

  mesh(geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true, receive = true) {
    const m = new THREE.Mesh(this.geo(geo), material);
    if (!this.mats.has(material)) this.mats.add(material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  }

  box(w, h, d, color, x = 0, y = 0, z = 0, opts = {}, rx = 0, ry = 0, rz = 0) {
    return this.mesh(new THREE.BoxGeometry(w, h, d), this.mat(color, opts), x, y, z, rx, ry, rz);
  }

  cyl(rTop, rBottom, h, color, x = 0, y = 0, z = 0, seg = 10, opts = {}, rx = 0, ry = 0, rz = 0) {
    return this.mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), this.mat(color, opts), x, y, z, rx, ry, rz);
  }

  ico(r, color, x = 0, y = 0, z = 0, detail = 0, opts = {}, sx = 1, sy = 1, sz = 1) {
    const m = this.mesh(new THREE.IcosahedronGeometry(r, detail), this.mat(color, opts), x, y, z);
    m.scale.set(sx, sy, sz);
    return m;
  }

  dodeca(r, color, x = 0, y = 0, z = 0, opts = {}, sx = 1, sy = 1, sz = 1) {
    const m = this.mesh(new THREE.DodecahedronGeometry(r, 0), this.mat(color, opts), x, y, z);
    m.scale.set(sx, sy, sz);
    return m;
  }

  cone(r, h, color, x = 0, y = 0, z = 0, seg = 6, opts = {}, rx = 0, ry = 0, rz = 0) {
    return this.mesh(new THREE.ConeGeometry(r, h, seg), this.mat(color, opts), x, y, z, rx, ry, rz);
  }

  torus(R, tube, color, x = 0, y = 0, z = 0, rs = 6, ts = 16, opts = {}, rx = 0, ry = 0, rz = 0) {
    return this.mesh(new THREE.TorusGeometry(R, tube, rs, ts), this.mat(color, opts), x, y, z, rx, ry, rz);
  }

  group(x = 0, y = 0, z = 0, ry = 0, parent = null) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    (parent || this.root).add(g);
    return g;
  }

  dispose() {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}

// ---------- prop factories (all append to a parent group) ----------
function addTree(ctx, parent, x, z, s, leafColors, trunkColor, rng = ctx.rng) {
  const g = ctx.group(x, 0, z, rng() * Math.PI * 2, parent);
  g.scale.setScalar(s);
  g.add(ctx.cyl(0.3, 0.46, 2.9, trunkColor, 0, 1.45, 0, 7));
  g.add(ctx.cyl(0.14, 0.22, 1.3, trunkColor, 0.45, 2.5, 0.1, 6, {}, 0, 0, -0.5));
  const blobs = [
    [0, 3.55, 0, 1.35], [0.95, 3.0, 0.2, 1.0], [-0.9, 3.1, -0.2, 1.05],
    [0.15, 4.45, -0.1, 0.95], [-0.35, 3.3, 0.85, 0.85], [0.45, 3.4, -0.8, 0.8],
  ];
  blobs.forEach((b, i) => {
    const leaf = leafColors[i % leafColors.length];
    const m = ctx.ico(b[3], leaf, b[0], b[1], b[2], 0, {}, 1, 0.86, 1);
    m.castShadow = true;
    g.add(m);
  });
  return g;
}

function addBush(ctx, parent, x, z, s, colors) {
  const g = ctx.group(x, 0, z, ctx.rng() * 6.28, parent);
  g.scale.setScalar(s);
  g.add(ctx.dodeca(0.62, colors[0], 0, 0.48, 0, {}, 1.1, 0.85, 1));
  g.add(ctx.dodeca(0.46, colors[1 % colors.length], 0.62, 0.36, 0.1, {}, 1, 0.8, 1));
  g.add(ctx.dodeca(0.42, colors[2 % colors.length], -0.55, 0.34, -0.1, {}, 1, 0.8, 1));
  return g;
}

function addTrashCan(ctx, parent, x, z, opts = {}) {
  const { metal = '#9aa5b1', accent = '#3d8361', rot = 0, tilt = 0, tipped = false, scale = 1, lid = true } = opts;
  const g = ctx.group(x, tipped ? 0.52 : 0, z, rot, parent);
  g.scale.setScalar(scale);
  if (tipped) g.rotation.z = Math.PI / 2;
  else g.rotation.z = tilt;
  g.add(ctx.cyl(0.52, 0.44, 1.14, metal, 0, 0.62, 0, 12, { metalness: 0.5, roughness: 0.4, flatShading: true }));
  g.add(ctx.cyl(0.535, 0.5, 0.2, accent, 0, 0.86, 0, 12, { metalness: 0.2, roughness: 0.55 }));
  for (const y of [0.28, 0.58, 1.06]) {
    g.add(ctx.torus(0.5, 0.035, '#7d8794', 0, y, 0, 5, 16, { metalness: 0.5, roughness: 0.4 }, Math.PI / 2));
  }
  g.add(ctx.torus(0.53, 0.045, '#7d8794', 0, 1.2, 0, 5, 16, { metalness: 0.5, roughness: 0.4 }, Math.PI / 2));
  // side handles
  for (const sx of [-1, 1]) {
    g.add(ctx.torus(0.16, 0.035, '#6f7885', sx * 0.53, 0.9, 0, 5, 10, { metalness: 0.5, roughness: 0.4, flatShading: false }, 0, Math.PI / 2, 0));
  }
  if (lid) {
    g.add(ctx.cyl(0.6, 0.56, 0.11, metal, 0, 1.27, 0, 12, { metalness: 0.5, roughness: 0.4 }));
    g.add(ctx.cyl(0.5, 0.55, 0.05, accent, 0, 1.34, 0, 12, { metalness: 0.2, roughness: 0.55 }));
    g.add(ctx.box(0.3, 0.09, 0.1, '#6f7885', 0, 1.42, 0, { metalness: 0.5, roughness: 0.4 }));
  }
  return g;
}

function addTrashBag(ctx, parent, x, z, s = 1, color = '#2f3540') {
  const g = ctx.group(x, 0, z, ctx.rng() * 6.28, parent);
  g.scale.setScalar(s);
  g.add(ctx.ico(0.45, color, 0, 0.36, 0, 1, { roughness: 0.55, metalness: 0.05 }, 1, 0.82, 0.95));
  g.add(ctx.cone(0.13, 0.22, color, 0, 0.8, 0, 6, { roughness: 0.55 }));
  return g;
}

function addCrate(ctx, parent, x, y, z, s = 1, rot = 0, color = '#bd8a54') {
  const g = ctx.group(x, y, z, rot, parent);
  g.scale.setScalar(s);
  const dark = '#7e5630';
  g.add(ctx.box(1, 1, 1, color, 0, 0.5, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(ctx.box(0.13, 1.04, 0.13, dark, sx * 0.45, 0.52, sz * 0.45));
  }
  for (const sz of [-1, 1]) {
    for (const yy of [0.2, 0.8]) g.add(ctx.box(1.04, 0.12, 0.08, dark, 0, yy, sz * 0.47));
    g.add(ctx.box(1.18, 0.12, 0.05, dark, 0, 0.5, sz * 0.5, {}, 0, 0, sz * 0.72));
  }
  for (const sx of [-1, 1]) {
    for (const yy of [0.2, 0.8]) g.add(ctx.box(0.08, 0.12, 1.04, dark, sx * 0.47, yy, 0));
  }
  g.add(ctx.box(1.06, 0.08, 1.06, dark, 0, 1.02, 0));
  return g;
}

function addBarrel(ctx, parent, x, z, color = '#3b6ea8', opts = {}) {
  const { fire = false, scale = 1, rot = 0 } = opts;
  const g = ctx.group(x, 0, z, rot, parent);
  g.scale.setScalar(scale);
  g.add(ctx.cyl(0.46, 0.44, 1.15, color, 0, 0.58, 0, 12, { metalness: 0.3, roughness: 0.55 }));
  for (const y of [0.22, 0.66, 1.0]) g.add(ctx.torus(0.46, 0.035, '#2d3440', 0, y, 0, 5, 16, { metalness: 0.4, roughness: 0.5 }, Math.PI / 2));
  g.add(ctx.cyl(0.38, 0.38, 0.05, fire ? '#2a1c18' : '#2d3440', 0, 1.16, 0, 12, { metalness: 0.3 }));
  if (fire) {
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa53b, toneMapped: false });
    const flameMat2 = new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false });
    ctx.mats.add(flameMat); ctx.mats.add(flameMat2);
    g.add(ctx.mesh(new THREE.ConeGeometry(0.28, 0.7, 6), flameMat, 0, 1.48, 0));
    g.add(ctx.mesh(new THREE.ConeGeometry(0.17, 0.46, 6), flameMat2, 0.05, 1.36, 0.03));
    const light = new THREE.PointLight(0xff9a3c, 26, 12, 2);
    light.position.set(x, 2.0, z);
    parent.add(light);
    ctx.lights.push({ light, base: 26, flicker: 0.25 });
  }
  return g;
}

function addTire(ctx, parent, x, y, z, rotY = 0, scale = 1) {
  const g = ctx.group(x, y, z, rotY, parent);
  g.scale.setScalar(scale);
  g.add(ctx.torus(0.46, 0.2, '#26282e', 0, 0.2, 0, 7, 16, { roughness: 0.95, metalness: 0.0 }, Math.PI / 2));
  return g;
}

function addRock(ctx, parent, x, z, s = 1, color = '#8a8279') {
  const r = ctx.rng();
  const m = ctx.dodeca(1, color, x, s * 0.34, z, { roughness: 0.95 }, s * 1.2, s * 0.8, s);
  m.rotation.set(r * 0.4, r * 6, r * 0.3);
  return m;
}

function addFence(ctx, parent, z, width, wood = '#f3e8d2', postColor = '#e2d2b4') {
  const g = ctx.group(0, 0, z, 0, parent);
  const step = 0.5;
  const n = Math.floor(width / step);
  const start = -((n - 1) * step) / 2;
  for (let i = 0; i < n; i++) {
    const h = 1.42 + ctx.rng() * 0.1;
    const px = start + i * step;
    g.add(ctx.box(0.36, h, 0.11, wood, px, 0.72 + h / 2 - 0.1, 0));
    const tip = ctx.cone(0.255, 0.25, wood, px, 0.72 + h + 0.08, 0, 4);
    tip.rotation.y = Math.PI / 4;
    g.add(tip);
  }
  for (let px = -width / 2; px <= width / 2 + 0.01; px += 2.45) {
    g.add(ctx.box(0.26, 1.95, 0.26, postColor, px, 0.97, -0.1));
    g.add(ctx.cone(0.22, 0.24, postColor, px, 2.06, -0.1, 4));
  }
  for (const y of [0.5, 1.15]) g.add(ctx.box(width, 0.14, 0.1, postColor, 0, y, -0.1));
  return g;
}

function addBrickWall(ctx, parent, z, width, height, wallTex) {
  const g = ctx.group(0, 0, z, 0, parent);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92, metalness: 0 });
  ctx.mats.add(wallMat);
  g.add(ctx.mesh(new THREE.BoxGeometry(width, height, 0.6), wallMat, 0, height / 2, 0));
  g.add(ctx.box(width + 0.4, 0.28, 0.95, '#8b7c72', 0, height + 0.12, 0));
  g.add(ctx.box(width + 0.2, 0.3, 0.75, '#6a5e57', 0, 0.15, 0.1));
  // windows
  for (const wx of [-4.6, 5.0]) {
    g.add(ctx.box(1.9, 1.5, 0.1, '#26364d', wx, 2.95, 0.33, { roughness: 0.25, metalness: 0.2 }));
    g.add(ctx.box(2.12, 0.13, 0.16, '#3b2d25', wx, 3.74, 0.36));
    g.add(ctx.box(2.12, 0.13, 0.16, '#3b2d25', wx, 2.16, 0.36));
    for (const sx of [-1, 1]) g.add(ctx.box(0.13, 1.72, 0.16, '#3b2d25', wx + sx * 1.0, 2.95, 0.36));
    g.add(ctx.box(0.08, 1.5, 0.15, '#3b2d25', wx, 2.95, 0.37));
    g.add(ctx.box(1.9, 0.08, 0.15, '#3b2d25', wx, 2.95, 0.37));
    // warm glow inside one window
    g.add(ctx.box(0.8, 1.25, 0.05, '#ffcf7a', wx + 0.45, 2.9, 0.39, { roughness: 1 }));
    g.add(ctx.box(0.08, 1.5, 0.16, '#3b2d25', wx + 0.45, 2.95, 0.4));
  }
  // pipes
  g.add(ctx.cyl(0.11, 0.11, height - 0.4, '#7c8792', -9.0, (height - 0.3) / 2, 0.48, 8, { metalness: 0.55, roughness: 0.4 }));
  g.add(ctx.cyl(0.09, 0.09, width - 1.5, '#7c8792', 0.4, 1.15, 0.46, 8, { metalness: 0.55, roughness: 0.4 }, 0, 0, Math.PI / 2));
  for (const y of [1.2, 2.7, 4.1]) g.add(ctx.box(0.3, 0.16, 0.1, '#5b646e', -9.0, y, 0.44));
  // posters
  const posters = [
    [-1.6, 2.1, '#ffd166', 0.95, 1.2, 0.08], [0.2, 2.7, '#90dbf4', 0.8, 1.0, -0.05],
    [8.8, 2.2, '#ff9f1c', 0.95, 1.3, -0.06], [-7.3, 2.1, '#c8f7c5', 0.8, 1.0, 0.04],
  ];
  for (const [px, py, col, w, h, rot] of posters) {
    g.add(ctx.box(w, h, 0.05, col, px, py, 0.33, { roughness: 0.95 }, 0, 0, rot));
    g.add(ctx.box(w * 0.7, 0.1, 0.055, '#2e2118', px, py + h * 0.2, 0.34, {}, 0, 0, rot));
    g.add(ctx.box(w * 0.5, 0.08, 0.055, '#2e2118', px, py - h * 0.05, 0.34, {}, 0, 0, rot));
  }
  return g;
}

function addDumpster(ctx, parent, x, z, rot, color = '#2f6b4f', accent = '#ffd166') {
  const g = ctx.group(x, 0, z, rot, parent);
  const metalOpts = { metalness: 0.45, roughness: 0.5 };
  g.add(ctx.box(3.4, 1.75, 1.9, color, 0, 1.15, 0, metalOpts));
  for (const sx of [-1.15, -0.4, 0.4, 1.15]) {
    g.add(ctx.box(0.14, 1.6, 0.1, color, sx, 1.15, 0.97, { ...metalOpts, roughness: 0.6 }));
  }
  g.add(ctx.box(3.0, 0.25, 0.12, accent, 0, 1.18, 0.99, { roughness: 0.6 }));
  // lid hinged open
  g.add(ctx.box(3.46, 0.14, 2.08, '#264f3d', 0, 2.2, -0.35, metalOpts, -0.55, 0, 0));
  g.add(ctx.box(3.46, 0.16, 0.2, '#1f4233', 0, 2.02, 0.92, metalOpts));
  // side pockets & trim
  for (const sx of [-1, 1]) {
    g.add(ctx.box(0.2, 0.45, 1.4, '#245440', sx * 1.72, 1.4, 0, metalOpts));
    g.add(ctx.box(0.24, 0.14, 0.5, '#1f4233', sx * 1.78, 0.72, 0.4, metalOpts));
  }
  for (const sx of [-1.2, 1.2]) for (const sz of [-0.68, 0.68]) {
    g.add(ctx.cyl(0.28, 0.28, 0.22, '#202228', sx, 0.28, sz, 10, { roughness: 0.9 }, 0, 0, Math.PI / 2));
  }
  // overflowing trash bags inside
  addTrashBag(ctx, g, -0.8, -0.2, 0.85, '#343b46').position.y = 1.95;
  addTrashBag(ctx, g, 0.5, 0.1, 0.95, '#2b313b').position.y = 2.05;
  return g;
}

function addBench(ctx, parent, x, z, rot = 0, wood = '#a86d3f') {
  const g = ctx.group(x, 0, z, rot, parent);
  const metal = ctx.mat('#3f4a52', { metalness: 0.5, roughness: 0.5 });
  for (const sz of [-0.23, 0, 0.23]) g.add(ctx.box(2.9, 0.09, 0.19, wood, 0, 0.74, sz));
  for (const yy of [1.1, 1.38]) g.add(ctx.box(2.9, 0.2, 0.08, wood, 0, yy, -0.4, {}, -0.13, 0, 0));
  for (const sx of [-1.15, 1.15]) {
    g.add(ctx.box(0.1, 0.74, 0.7, '#3f4a52', sx, 0.38, 0, { metalness: 0.5, roughness: 0.5 }));
    g.add(ctx.box(0.1, 0.62, 0.09, '#3f4a52', sx, 1.02, -0.42, { metalness: 0.5, roughness: 0.5 }, -0.13, 0, 0));
    g.add(ctx.box(0.1, 0.08, 0.68, '#3f4a52', sx, 0.86, 0.02, { metalness: 0.5, roughness: 0.5 }));
  }
  g.add(ctx.box(2.3, 0.07, 0.07, '#3f4a52', 0, 0.28, 0.24, { metalness: 0.5, roughness: 0.5 }));
  return g;
}

function addPicnicTable(ctx, parent, x, z, rot = 0) {
  const g = ctx.group(x, 0, z, rot, parent);
  const wood = '#b07a48';
  const woodDark = '#8b5d34';
  for (const sz of [-0.22, 0, 0.22]) g.add(ctx.box(2.9, 0.1, 0.2, wood, 0, 1.02, sz));
  for (const sz of [-1.0, 1.0]) g.add(ctx.box(2.9, 0.1, 0.38, wood, 0, 0.58, sz));
  for (const sx of [-0.95, 0.95]) {
    g.add(ctx.box(0.14, 1.0, 0.14, woodDark, sx, 0.52, -0.48, {}, 0.42, 0, 0));
    g.add(ctx.box(0.14, 1.0, 0.14, woodDark, sx, 0.52, 0.48, {}, -0.42, 0, 0));
    g.add(ctx.box(0.14, 0.1, 2.35, woodDark, sx, 0.52, 0));
  }
  return g;
}

function addLampPost(ctx, parent, x, z, height = 4.3, color = '#33494a') {
  const g = ctx.group(x, 0, z, 0, parent);
  g.add(ctx.cyl(0.2, 0.26, 0.22, color, 0, 0.11, 0, 8, { metalness: 0.5, roughness: 0.45 }));
  g.add(ctx.cyl(0.08, 0.11, height, color, 0, height / 2, 0, 8, { metalness: 0.5, roughness: 0.45 }));
  g.add(ctx.box(0.9, 0.08, 0.08, color, 0.38, height - 0.1, 0, { metalness: 0.5, roughness: 0.45 }));
  g.add(ctx.cone(0.32, 0.25, color, 0.78, height - 0.32, 0, 8, { metalness: 0.5, roughness: 0.45 }));
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe3a3, toneMapped: false });
  ctx.mats.add(glowMat);
  const bulb = ctx.mesh(new THREE.SphereGeometry(0.22, 10, 8), glowMat, 0.78, height - 0.56, 0);
  bulb.castShadow = false;
  g.add(bulb);
  const light = new THREE.PointLight(0xffd28a, 18, 11, 2);
  light.position.set(x + 0.78, height - 0.6, z);
  parent.add(light); ctx.lights.push({ light, base: 18 });
  return g;
}

function addStall(ctx, parent, x, z, rot, colorA, colorB, goodsColors = ['#ff9f1c', '#ef476f', '#ffd166', '#06d6a0']) {
  const g = ctx.group(x, 0, z, rot, parent);
  g.scale.y = 0.86;
  const wood = '#a87343';
  const woodDark = '#7a5230';
  // counter
  g.add(ctx.box(4.4, 1.05, 1.7, wood, 0, 0.55, 0));
  g.add(ctx.box(4.5, 0.14, 1.85, woodDark, 0, 1.12, 0));
  for (let i = 0; i < 5; i++) {
    g.add(ctx.box(0.12, 0.95, 0.08, woodDark, -2.0 + i * 1.0, 0.55, 0.88));
  }
  // posts
  for (const sx of [-2.1, 2.1]) for (const sz of [-0.75, 0.75]) {
    g.add(ctx.box(0.14, 3.0, 0.14, woodDark, sx, 1.5, sz));
  }
  g.add(ctx.box(4.5, 0.16, 0.16, woodDark, 0, 2.95, -0.75));
  g.add(ctx.box(4.5, 0.16, 0.16, woodDark, 0, 2.95, 0.75));
  // awning strips
  const n = 9;
  for (let i = 0; i < n; i++) {
    const px = -2.05 + i * (4.1 / (n - 1));
    const col = i % 2 === 0 ? colorA : colorB;
    g.add(ctx.box(0.46, 0.08, 2.25, col, px, 3.12 + Math.abs(px) * -0.03, 0.18, { roughness: 0.85 }, 0.24, 0, 0));
  }
  // valance
  for (let i = 0; i < n; i++) {
    const px = -2.05 + i * (4.1 / (n - 1));
    g.add(ctx.box(0.44, 0.28, 0.05, i % 2 === 0 ? colorA : colorB, px, 2.83, 1.2));
  }
  // crates & goods
  g.add(ctx.box(0.95, 0.36, 0.6, woodDark, -1.35, 1.38, 0.15));
  g.add(ctx.box(0.95, 0.36, 0.6, woodDark, 1.35, 1.38, 0.15));
  for (let i = 0; i < 4; i++) {
    const col = goodsColors[i % goodsColors.length];
    g.add(ctx.ico(0.14, col, -1.65 + i * 0.2, 1.64, 0.15 + (i % 2) * 0.14, 0, { roughness: 0.6 }));
    g.add(ctx.ico(0.14, goodsColors[(i + 1) % goodsColors.length], 1.05 + i * 0.2, 1.64, 0.15 - (i % 2) * 0.12, 0, { roughness: 0.6 }));
  }
  // hanging sign
  g.add(ctx.box(2.4, 0.56, 0.08, '#fff1d0', 0, 2.55, 1.17, {}, 0.2, 0, 0));
  g.add(ctx.box(1.8, 0.12, 0.09, colorA, 0, 2.55, 1.2, {}, 0.2, 0, 0));
  // jars on counter
  for (const sx of [-0.35, 0.2]) {
    g.add(ctx.cyl(0.13, 0.13, 0.32, '#d9f2f0', sx, 1.35, 0.1, 8, { roughness: 0.25 }));
  }
  return g;
}

function addShed(ctx, parent, x, z, rot, signTexture) {
  const g = ctx.group(x, 0, z, rot, parent);
  const body = '#5d6c7a';
  const dark = '#465360';
  const metalOpts = { metalness: 0.45, roughness: 0.55 };
  g.add(ctx.box(9.6, 3.5, 2.7, body, 0, 1.75, 0, metalOpts));
  g.add(ctx.box(10.2, 0.28, 3.1, dark, 0, 3.62, 0, metalOpts));
  g.add(ctx.box(9.8, 0.42, 0.2, dark, 0, 0.21, 1.36, metalOpts));
  for (let i = 0; i < 3; i++) {
    const dx = -3.0 + i * 3.0;
    g.add(ctx.box(2.35, 2.25, 0.12, '#93a0ac', dx, 1.32, 1.38, { metalness: 0.4, roughness: 0.55 }));
    for (let s = 0; s < 5; s++) g.add(ctx.box(2.2, 0.055, 0.06, '#6d7a87', dx, 0.38 + s * 0.44, 1.45, metalOpts));
    for (const sx of [-1.22, 1.22]) g.add(ctx.box(0.13, 2.45, 0.18, dark, dx + sx, 1.32, 1.4, metalOpts));
    g.add(ctx.box(2.6, 0.15, 0.2, dark, dx, 2.5, 1.4, metalOpts));
  }
  const signMat = new THREE.MeshStandardMaterial({ map: signTexture, roughness: 0.8 });
  ctx.mats.add(signMat);
  g.add(ctx.mesh(new THREE.BoxGeometry(4.2, 0.72, 0.12), signMat, 0, 3.03, 1.44));
  return g;
}

function addConveyor(ctx, parent, x, z, rot) {
  const g = ctx.group(x, 0, z, rot, parent);
  const beltMat = ctx.mat('#2c3239', { roughness: 0.9 });
  const frame = '#7d898f';
  const metalOpts = { metalness: 0.5, roughness: 0.45 };
  g.add(ctx.box(5.6, 0.26, 1.5, '#2c3239', 0, 1.0, 0, { roughness: 0.9 }));
  for (const sz of [-0.8, 0.8]) g.add(ctx.box(5.8, 0.22, 0.14, frame, 0, 1.1, sz, metalOpts));
  for (const sx of [-2.3, 2.3]) for (const sz of [-0.6, 0.6]) g.add(ctx.box(0.16, 1.0, 0.16, frame, sx, 0.5, sz, metalOpts));
  for (const sx of [-2.95, 2.95]) {
    g.add(ctx.cyl(0.32, 0.32, 1.5, '#aeb7c2', sx, 0.95, 0, 12, { ...metalOpts, flatShading: false }, Math.PI / 2, 0, Math.PI / 2));
  }
  for (let i = 0; i < 4; i++) g.add(ctx.box(0.12, 0.06, 1.34, '#555e66', -2.0 + i * 1.33, 1.15, 0, metalOpts));
  addCrate(ctx, g, -1.35, 1.14, 0, 0.62, 0.15, '#c69c6d');
  addCrate(ctx, g, 0.95, 1.14, 0, 0.58, -0.2, '#b98a57');
  addCrate(ctx, g, 2.0, 1.14, 0, 0.52, 0.35, '#c9a273');
  return g;
}

function addFridge(ctx, parent, x, y, z, rot, color = '#9ab8ad') {
  const g = ctx.group(x, y, z, rot, parent);
  const metalOpts = { metalness: 0.25, roughness: 0.55 };
  g.add(ctx.box(1.25, 2.3, 1.05, color, 0, 1.15, 0, metalOpts));
  g.add(ctx.box(1.12, 1.25, 0.08, '#86a69b', 0, 1.56, 0.55, metalOpts));
  g.add(ctx.box(1.12, 0.75, 0.08, '#86a69b', 0, 0.52, 0.55, metalOpts));
  g.add(ctx.box(0.08, 0.55, 0.12, '#e6edf0', 0.42, 1.35, 0.62, metalOpts));
  g.add(ctx.box(0.08, 0.4, 0.12, '#e6edf0', 0.42, 0.6, 0.62, metalOpts));
  g.add(ctx.box(1.3, 0.12, 1.1, '#7d968d', 0, 2.36, 0));
  return g;
}

function addJunkMound(ctx, parent, signTexture) {
  const g = ctx.group(4.8, 0, -9.3, 0, parent);
  // tiers
  g.add(ctx.box(7.2, 1.5, 3.6, '#72665c', 0, 0.75, 0, {}, 0, 0.04, 0));
  g.add(ctx.box(5.4, 1.4, 2.8, '#837563', 0, 2.1, -0.15, {}, 0, -0.03, 0));
  g.add(ctx.box(3.6, 1.0, 2.2, '#6c6159', 0, 3.25, -0.25, {}, 0, 0.05, 0));
  // junk embedded on the pile
  addFridge(ctx, g, -3.1, 1.45, -0.2, 0.28, '#e0b05a');
  addTire(ctx, g, 2.7, 2.5, 0.4, 0.3, 1.1);
  addTire(ctx, g, 2.5, 3.0, 0.0, 0.8, 1.0);
  g.add(ctx.box(1.3, 0.95, 0.55, '#4e5560', 2.5, 4.0, 0.4, { metalness: 0.3, roughness: 0.5 }, -0.2, 0.2, 0));
  g.add(ctx.box(1.1, 0.72, 0.05, '#2f3a44', 2.5, 4.02, 0.69, { roughness: 0.3, metalness: 0.2, flatShading: false }, -0.2, 0.2, 0));
  addTrashCan(ctx, g, -1.6, 0.5, { rot: 0.4, scale: 0.85, accent: '#ff8c42' }).position.set(-1.6, 3.4, 0.2);
  addBarrel(ctx, g, 1.0, -0.2, '#3b6ea8', { scale: 0.85, rot: 0.4 }).position.y = 3.5;
  // golden throne
  const t = ctx.group(0, 3.72, -0.25, 0, g);
  const red = ctx.mat('#b23b3b', { roughness: 0.55 });
  const gold = '#ffd166';
  t.add(ctx.box(1.9, 0.55, 1.55, red, 0, 0.28, 0.05));
  t.add(ctx.box(1.9, 2.0, 0.38, red, 0, 1.45, -0.68, {}, -0.06, 0, 0));
  for (const sx of [-0.95, 0.95]) {
    t.add(ctx.box(0.32, 1.0, 1.5, red, sx, 0.85, 0.05));
    t.add(ctx.ico(0.2, gold, sx, 1.42, 0.82, 0, { metalness: 0.5, roughness: 0.35 }));
  }
  t.add(ctx.box(2.0, 0.16, 1.6, gold, 0, 0.58, 0.06, { metalness: 0.5, roughness: 0.35 }));
  t.add(ctx.box(2.0, 0.2, 0.42, gold, 0, 2.48, -0.7, { metalness: 0.5, roughness: 0.35 }, -0.06, 0, 0));
  // crown atop throne
  const crown = ctx.group(0, 2.68, -0.72, 0, g);
  crown.add(ctx.cyl(0.6, 0.52, 0.42, gold, 0, 0.2, 0, 10, { metalness: 0.5, roughness: 0.35 }));
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45;
    crown.add(ctx.cone(0.17, 0.5, gold, Math.sin(a) * 0.5, 0.64, Math.cos(a) * 0.12, 5, { metalness: 0.5, roughness: 0.35 }));
    crown.add(ctx.ico(0.1, '#ffe08a', Math.sin(a) * 0.5, 0.92, Math.cos(a) * 0.12, 0, { metalness: 0.4, roughness: 0.3 }));
  }
  g.add(t);
  g.add(crown);
  // sign board on pile front
  const signMat = new THREE.MeshStandardMaterial({ map: signTexture, roughness: 0.72 });
  ctx.mats.add(signMat);
  g.add(ctx.mesh(new THREE.BoxGeometry(5.0, 1.12, 0.16), signMat, 0, 2.33, 1.56, -0.08, 0, 0));
  return g;
}

function addLanternString(ctx, parent, x1, y1, z1, x2, y2, z2, sag, bulbs = 9, addLights = false) {
  const pts = [];
  const segs = 12;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push(new THREE.Vector3(
      lerp(x1, x2, t),
      lerp(y1, y2, t) - sag * 4 * t * (1 - t),
      lerp(z1, z2, t),
    ));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const wireGeo = new THREE.TubeGeometry(curve, 24, 0.028, 4, false);
  const wireMat = ctx.mat('#1d1a24', { roughness: 0.9 });
  const wire = ctx.mesh(wireGeo, wireMat, 0, 0, 0, 0, 0, 0, false, false);
  parent.add(wire);
  const bulbColors = [0xffd27a, 0xffb45e, 0xffe6a8, 0xff9f6b];
  for (let i = 0; i < bulbs; i++) {
    const t = (i + 0.7) / (bulbs + 0.4);
    const p = curve.getPoint(t);
    const col = bulbColors[i % bulbColors.length];
    const m = new THREE.MeshBasicMaterial({ color: col, toneMapped: false });
    ctx.mats.add(m);
    ctx.bulbs.push({ mat: m, base: new THREE.Color(col), phase: ctx.rng() * 6.28 });
    const b = ctx.mesh(new THREE.SphereGeometry(0.16, 10, 8), m, p.x, p.y - 0.14, p.z, 0, 0, 0, false, false);
    b.scale.set(1, 1.15, 1);
    parent.add(b);
    const cap = ctx.mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 8), ctx.mat('#2c2a33'), p.x, p.y - 0.02, p.z, 0, 0, 0, false, false);
    parent.add(cap);
  }
  if (addLights) {
    for (const t of [0.28, 0.72]) {
      const p = curve.getPoint(t);
      const light = new THREE.PointLight(0xffb76a, 42, 17, 2);
      light.position.set(p.x, Math.max(2.6, p.y - 0.8), p.z + 0.4);
      parent.add(light);
      ctx.lights.push({ light, base: 42, flicker: 0.06 });
    }
  }
}

function addStars(ctx, parent, count = 170) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = ctx.rng() * Math.PI * 2;
    const phi = Math.acos(0.18 + ctx.rng() * 0.82);
    const r = 110 + ctx.rng() * 40;
    pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    pos[i * 3 + 1] = Math.cos(phi) * r * 0.8 + 10;
    pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r - 20;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xfff1cf, size: 1.15, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false, fog: false });
  ctx.geos.add(geo); ctx.mats.add(mat);
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  parent.add(pts);
  return pts;
}

function addMoon(ctx, parent) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff2c8, toneMapped: false, fog: false });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0.13, toneMapped: false, fog: false, depthWrite: false });
  ctx.mats.add(mat); ctx.mats.add(glowMat);
  const moon = ctx.mesh(new THREE.SphereGeometry(5.2, 24, 16), mat, -38, 29, -88, 0, 0, 0, false, false);
  const glow = ctx.mesh(new THREE.SphereGeometry(8.5, 24, 16), glowMat, -38, 29, -90, 0, 0, 0, false, false);
  parent.add(moon); parent.add(glow);
}

function addClouds(ctx, parent, count = 7) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, fog: false, depthWrite: false });
  ctx.mats.add(mat);
  const geo = new THREE.SphereGeometry(1, 10, 7);
  ctx.geos.add(geo);
  for (let i = 0; i < count; i++) {
    const g = new THREE.Group();
    const x = -45 + ctx.rng() * 90;
    const y = 11 + ctx.rng() * 9;
    const z = -32 - ctx.rng() * 22;
    g.position.set(x, y, z);
    const n = 3 + Math.floor(ctx.rng() * 3);
    for (let j = 0; j < n; j++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set((j - n / 2) * 2.4 + ctx.rng(), ctx.rng() * 0.8, ctx.rng() * 1.6);
      const s = 2.2 + ctx.rng() * 2.2;
      m.scale.set(s * 1.35, s * 0.72, s);
      m.frustumCulled = false;
      g.add(m);
    }
    parent.add(g);
    ctx.clouds.push({ group: g, speed: 0.35 + ctx.rng() * 0.5 });
  }
}

function makeBrickTexture(ctx) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d9a88a';
  g.fillRect(0, 0, 512, 256);
  const rows = 8, cols = 4;
  const bh = 256 / rows, bw = 512 / cols;
  const tones = ['#b55f49', '#a9543f', '#c16b53', '#b1624d', '#ae5a44', '#bf6a50'];
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (bw / 2);
    for (let cc = -1; cc <= cols; cc++) {
      const x = cc * bw + off + 2;
      const y = r * bh + 2;
      g.fillStyle = tones[(k++ * 7 + r * 3) % tones.length];
      g.fillRect(x, y, bw - 4, bh - 4);
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(x, y, bw - 4, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.anisotropy = 4;
  ctx.textures.add(tex);
  return tex;
}

function makeSignTexture(ctx, text, opts = {}) {
  const { bg = '#ffe9c2', fg = '#3a2a20', w = 1024, h = 224, font = '800 128px "Lilita One", "Arial Black", sans-serif', border = null } = opts;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  if (border) {
    g.strokeStyle = border; g.lineWidth = 16; g.strokeRect(12, 12, w - 24, h - 24);
  }
  g.fillStyle = fg;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  ctx.textures.add(tex);
  return tex;
}

// ============================================================
// Theme prop layouts
// ============================================================
const THEME_BUILDERS = {
  backyard(ctx, parent) {
    addFence(ctx, parent, -8.7, 23.5, '#f4ead6', '#dcc8a6');
    addTree(ctx, parent, -12.1, -6.4, 1.15, ['#4f9d4f', '#69b35c', '#3f8b46'], '#7a5236');
    addTree(ctx, parent, 12.2, -6.5, 1.08, ['#5aa856', '#74bd60', '#468f4a'], '#7a5236');
    addBush(ctx, parent, -3.4, -8.1, 1.05, ['#4c9a4f', '#5fae58', '#3e8644']);
    addBush(ctx, parent, 2.2, -8.15, 1.25, ['#5aa856', '#4c9a4f', '#6fbb5f']);
    addBush(ctx, parent, 9.3, -8.0, 0.9, ['#4c9a4f', '#5fae58', '#3e8644']);
    addBush(ctx, parent, -11.7, 7.2, 0.75, ['#4c9a4f', '#5fae58', '#3e8644']);
    addBush(ctx, parent, 11.6, 7.15, 0.82, ['#5aa856', '#4c9a4f', '#6fbb5f']);
    // bins behind the blue side
    addTrashCan(ctx, parent, -8.5, -7.75, { rot: 0.4, accent: '#3d8361' });
    addTrashCan(ctx, parent, -7.25, -8.1, { rot: -0.2, tilt: 0.06, accent: '#3b82f6' });
    addTrashCan(ctx, parent, -6.05, -7.55, { rot: 2.3, tipped: true, accent: '#3d8361', lid: true });
    addTrashBag(ctx, parent, -4.95, -7.35, 1.05);
    addTrashBag(ctx, parent, -5.55, -7.8, 0.85, '#3b4350');
    addTrashBag(ctx, parent, -4.35, -7.95, 0.72, '#2b313b');
    addCrate(ctx, parent, -10.1, 0, -8.1, 0.8, 0.25);
    // a little garden shed on the right
    const shed = ctx.group(7.6, 0, -8.9, -0.1);
    shed.add(ctx.box(2.9, 1.9, 1.7, '#c9a06d', 0, 0.95, 0));
    shed.add(ctx.box(3.3, 0.18, 2.0, '#9d6f43', 0, 2.02, 0, {}, 0, 0, 0));
    shed.add(ctx.box(1.1, 1.35, 0.1, '#8b5d34', 0, 0.72, 0.86));
    shed.add(ctx.ico(0.09, '#ffd166', 0.35, 0.78, 0.93, 0, { metalness: 0.4, roughness: 0.4 }));
  },

  alley(ctx, parent) {
    const brickTex = makeBrickTexture(ctx);
    addBrickWall(ctx, parent, -9.5, 23, 4.8, brickTex);
    addDumpster(ctx, parent, 6.3, -8.0, -0.08, '#2f6b4f', '#ffd166');
    addCrate(ctx, parent, -8.3, 0, -8.0, 1.15, 0.22);
    addCrate(ctx, parent, -8.25, 1.13, -8.05, 0.82, -0.25, '#c69c6d');
    addCrate(ctx, parent, -10.15, 0, -7.8, 0.88, 0.5, '#b98a57');
    addCrate(ctx, parent, -7.05, 0, -8.25, 0.8, 0.1, '#c9a273');
    addTrashCan(ctx, parent, -4.5, -7.9, { rot: 0.2, accent: '#ff8c42' });
    addTrashCan(ctx, parent, -5.55, -7.55, { rot: 1.3, tipped: true, accent: '#ff8c42' });
    addTrashBag(ctx, parent, -3.6, -7.4, 0.95);
    addTrashBag(ctx, parent, -4.15, -7.85, 0.72, '#3b4350');
    addBarrel(ctx, parent, 2.3, -8.1, '#4a4f57', { fire: true, rot: 0.5 });
    addTire(ctx, parent, 9.85, 0, -7.5, 0.3);
    addTire(ctx, parent, 9.8, 0.36, -7.5, 1.1);
    addTire(ctx, parent, 10.7, 0, -7.0, 2.0, 0.9);
    addTrashBag(ctx, parent, 8.6, -7.25, 0.8, '#2b313b');
    addTrashCan(ctx, parent, 11.0, -7.6, { rot: -0.4, accent: '#ff8c42', scale: 0.9 });
    addTree(ctx, parent, -12.3, -6.3, 0.95, ['#4f7a5b', '#5f8a62', '#3f6a55'], '#5f4334');
  },

  park(ctx, parent) {
    // pond
    const pondMat = ctx.mat('#4aa7d8', { roughness: 0.2, metalness: 0.15, flatShading: false });
    const pond = ctx.mesh(new THREE.CircleGeometry(3.0, 40), pondMat, -8.0, 0.018, -9.5, -Math.PI / 2, 0, 0, false, true);
    pond.scale.set(1.15, 1, 0.74);
    parent.add(pond);
    const rimMat = ctx.mat('#a39882', { roughness: 0.95 });
    const rim = ctx.mesh(new THREE.RingGeometry(2.96, 3.24, 40), rimMat, -8.0, 0.02, -9.5, -Math.PI / 2, 0, 0, false, true);
    rim.scale.set(1.15, 1, 0.74);
    parent.add(rim);
    for (const [lx, lz] of [[-9.2, -9.2], [-7.0, -10.1], [-8.6, -10.4]]) {
      const pad = ctx.cyl(0.3, 0.3, 0.04, '#5fae58', lx, 0.045, lz, 7, { roughness: 0.8 });
      pad.castShadow = false;
      parent.add(pad);
    }
    for (const [rx, rz, rs] of [[-11.4, -8.2, 0.75], [-4.6, -9.6, 0.62], [-4.9, -8.0, 0.5], [-10.4, -11.0, 0.55]]) {
      addRock(ctx, parent, rx, rz, rs, '#8e897f');
    }
    addTree(ctx, parent, -12.1, -5.6, 1.18, ['#4c9f57', '#68b865', '#3a8a4b'], '#7d5738');
    addTree(ctx, parent, 12.0, -6.6, 1.12, ['#58aa5d', '#72c16c', '#438f4e'], '#7d5738');
    addTree(ctx, parent, 11.1, -8.7, 0.9, ['#4c9f57', '#68b865', '#3a8a4b'], '#7d5738');
    addTree(ctx, parent, -2.2, -10.0, 0.75, ['#58aa5d', '#72c16c', '#438f4e'], '#7d5738');
    addBench(ctx, parent, 2.9, -8.05, 0.06);
    addLampPost(ctx, parent, 5.6, -7.85, 4.2);
    addPicnicTable(ctx, parent, 9.4, -8.15, -0.12);
    addTrashCan(ctx, parent, -1.0, -7.95, { rot: 0.3, accent: '#ff7b54' });
    addTrashCan(ctx, parent, 7.9, -7.3, { rot: 2.0, tipped: true, accent: '#ff7b54' });
    addTrashBag(ctx, parent, 6.9, -7.1, 0.9);
    addTrashBag(ctx, parent, 8.55, -7.0, 0.7, '#3b4350');
    addBush(ctx, parent, -4.0, -8.3, 0.95, ['#4c9f57', '#68b865', '#3a8a4b']);
    addBush(ctx, parent, 0.4, -8.4, 0.85, ['#4c9f57', '#68b865', '#3a8a4b']);
    addBush(ctx, parent, 6.8, -8.35, 0.9, ['#4c9f57', '#68b865', '#3a8a4b']);
    addBush(ctx, parent, -11.6, 7.2, 0.8, ['#4c9f57', '#68b865', '#3a8a4b']);
    addBush(ctx, parent, 11.6, 7.15, 0.85, ['#58aa5d', '#72c16c', '#438f4e']);
  },

  plant(ctx, parent) {
    const signTex = makeSignTexture(ctx, 'RECYCLING', { bg: '#ffe9a8', fg: '#3a2a20', border: '#3a2a20' });
    addShed(ctx, parent, 4.2, -9.9, 0, signTex);
    addConveyor(ctx, parent, -7.2, -8.25, 0.06);
    addCrate(ctx, parent, -11.3, 0, -7.4, 0.9, 0.2, '#c9a273');
    addCrate(ctx, parent, -10.5, 0, -8.25, 0.7, -0.2, '#b98a57');
    addCrate(ctx, parent, -2.9, 0, -7.65, 0.82, 0.3, '#c69c6d');
    addCrate(ctx, parent, -2.85, 0.84, -7.65, 0.62, -0.15, '#b98a57');
    addBarrel(ctx, parent, -1.75, -8.3, '#f0b429', { rot: 0.3 });
    addBarrel(ctx, parent, -0.95, -8.05, '#3b6ea8', { rot: -0.2 });
    addBarrel(ctx, parent, 10.35, -7.55, '#3b6ea8', { rot: 0.5 });
    addBarrel(ctx, parent, 11.05, -7.95, '#f0b429', { rot: 0.1, scale: 0.9 });
    addTrashCan(ctx, parent, 0.55, -7.95, { rot: 0.1, accent: '#ffd23f', metal: '#9aa5b1' });
    addTrashCan(ctx, parent, 1.55, -7.5, { rot: 2.2, tipped: true, accent: '#ffd23f' });
    addTrashBag(ctx, parent, 2.35, -7.45, 0.85);
    addTrashBag(ctx, parent, 9.35, -7.3, 0.8, '#2b313b');
    addTree(ctx, parent, -12.25, -5.9, 1.0, ['#4b6e62', '#5a7d6a', '#3c5d55'], '#5a4636');
  },

  market(ctx, parent) {
    addStars(ctx, parent, 180);
    addMoon(ctx, parent);
    addTree(ctx, parent, -12.5, -5.4, 1.15, ['#2f5a55', '#3a6a60', '#274c4a'], '#4a3a3a');
    addTree(ctx, parent, 12.5, -5.7, 1.05, ['#2f5a55', '#3a6a60', '#274c4a'], '#4a3a3a');
    addStall(ctx, parent, -8.1, -8.55, 0.1, '#e63946', '#fff1d0');
    addStall(ctx, parent, 7.6, -8.55, -0.1, '#2a9d8f', '#fff1d0');
    // poles for the lantern strings
    for (const sx of [-11.65, 11.65]) {
      parent.add(ctx.cyl(0.11, 0.15, 5.2, '#3a3038', sx, 2.6, -7.15, 7, { metalness: 0.2, roughness: 0.7 }));
    }
    addLanternString(ctx, parent, -11.6, 5.05, -7.15, 11.6, 5.05, -7.15, 1.05, 13, true);
    addLanternString(ctx, parent, -11.2, 4.2, -8.55, 11.2, 4.2, -8.55, 0.8, 9, false);
    // center stalls in the gap
    addCrate(ctx, parent, 0.0, 0, -8.3, 0.9, 0.2, '#c69c6d');
    addCrate(ctx, parent, 1.0, 0, -8.0, 0.75, -0.25, '#b98a57');
    addCrate(ctx, parent, 0.05, 0.92, -8.3, 0.66, -0.1, '#c9a273');
    addBarrel(ctx, parent, -1.15, -8.35, '#3b6ea8', { rot: 0.2 });
    addTrashCan(ctx, parent, 2.2, -7.85, { rot: 0.2, accent: '#ffb347' });
    addTrashBag(ctx, parent, 3.1, -7.55, 0.85);
    addTrashCan(ctx, parent, -2.15, -7.8, { rot: 1.9, tipped: true, accent: '#ffb347' });
    addTrashBag(ctx, parent, -3.0, -7.55, 0.72, '#3b4350');
    addBush(ctx, parent, -11.7, 7.15, 0.78, ['#2f5a55', '#3a6a60', '#274c4a']);
    addBush(ctx, parent, 11.6, 7.1, 0.82, ['#2f5a55', '#3a6a60', '#274c4a']);
    addLanternString(ctx, parent, -11.0, 3.0, 8.6, 11.0, 3.0, 8.6, 0.9, 11, false);
  },

  junkyard(ctx, parent) {
    addStars(ctx, parent, 90);
    const signTex = makeSignTexture(ctx, 'KING OF THE DUMP', { bg: '#ffd166', fg: '#3a2a20', border: '#3a2a20' });
    addJunkMound(ctx, parent, signTex);
    // left junk pile
    const pile = ctx.group(-8.4, 0, -8.4, 0.08);
    pile.add(ctx.box(3.2, 1.0, 2.2, '#756a60', 0, 0.5, 0));
    pile.add(ctx.box(2.2, 0.9, 1.8, '#857868', -0.2, 1.44, -0.1, {}, 0, 0.1, 0));
    addTire(ctx, pile, -0.7, 1.9, 0.15, 0.4, 0.95);
    addCrate(ctx, pile, 0.75, 0, 0.55, 0.8, 0.3, '#b98a57');
    addBarrel(ctx, pile, -1.0, 0.4, '#3b6ea8', { scale: 0.8, rot: 0.2 }).position.y = 1.86;
    addTrashCan(ctx, pile, 2.05, 0.6, { rot: 0.4, accent: '#ff8c42', scale: 0.82 }).position.y = 0;
    addFridge(ctx, parent, -10.9, 0, -7.8, 0.55, '#c7b6d8');
    addBarrel(ctx, parent, -5.3, -8.1, '#4a4f57', { fire: true, rot: 0.2 });
    addTire(ctx, parent, -4.75, 0, -7.55, 0.3, 0.95);
    addTire(ctx, parent, -4.78, 0.34, -7.55, 1.2, 0.9);
    addCrate(ctx, parent, -3.55, 0, -7.7, 0.8, 0.25, '#c69c6d');
    addTrashCan(ctx, parent, 0.95, -7.95, { rot: 0.3, accent: '#ffd166' });
    addTrashCan(ctx, parent, 1.95, -7.6, { rot: 2.1, tipped: true, accent: '#ffd166' });
    addTrashBag(ctx, parent, 2.9, -7.4, 0.85);
    addTire(ctx, parent, 10.55, 0, -7.5, 0.2);
    addBarrel(ctx, parent, 11.0, -7.9, '#a33a3a', { rot: 0.4, scale: 0.9 });
    addTree(ctx, parent, -12.7, -5.3, 1.05, ['#5a6b4a', '#687a52', '#4a5b40'], '#4f3d34');
    addTree(ctx, parent, 12.4, -5.8, 0.95, ['#5a6b4a', '#687a52', '#4a5b40'], '#4f3d34');
  },
};

function addScatter(ctx, parent, themeId, palette) {
  const rng = ctx.rng;
  const day = !palette.night && themeId !== 'alley' && themeId !== 'plant' && themeId !== 'junkyard';
  const flowerCols = ['#ff8fa3', '#ffd166', '#fff1f0', '#c8b6ff', '#ffb703'];
  const trashCols = ['#e9e2d0', '#d7b26d', '#9fb4c7', '#ffd166', '#c76b5c'];
  const grassCols = palette.leaf;
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2;
    const r = 11.6 + rng() * 3.3;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.abs(x) < 11.6 && Math.abs(z) < 7.1) continue;
    if (themeId === 'park' && x < -4.3 && x > -12 && z < -7.0) continue; // keep pond clear
    if (day) {
      if (rng() < 0.55) {
        const col = flowerCols[Math.floor(rng() * flowerCols.length)];
        const h = 0.22 + rng() * 0.2;
        const g = ctx.group(x, 0, z, 0);
        g.add(ctx.cyl(0.025, 0.03, h, '#4d8a45', 0, h / 2, 0, 4, {}, 0, 0, 0)).castShadow = false;
        const bl = ctx.ico(0.11 + rng() * 0.05, col, 0, h + 0.06, 0, 0);
        bl.castShadow = false;
        g.add(bl);
        if (rng() < 0.5) {
          const bl2 = ctx.ico(0.08, col, 0.14, h, 0.05, 0);
          bl2.castShadow = false;
          g.add(bl2);
        }
      } else {
        const g = ctx.group(x, 0, z, rng() * 6.28);
        const col = grassCols[Math.floor(rng() * grassCols.length)];
        for (let k = 0; k < 3; k++) {
          const c = ctx.cone(0.06, 0.35 + rng() * 0.18, col, (k - 1) * 0.1, 0.2, (k % 2) * 0.07, 4, {}, (k - 1) * 0.15, 0, (k - 1) * 0.25);
          c.castShadow = false;
          g.add(c);
        }
      }
    } else {
      if (rng() < 0.6) {
        const col = trashCols[Math.floor(rng() * trashCols.length)];
        const g = ctx.group(x, 0.02, z, rng() * 6.28);
        const m = ctx.box(0.22 + rng() * 0.16, 0.03, 0.16 + rng() * 0.1, col, 0, 0.02, 0, { roughness: 0.9 });
        m.castShadow = false;
        g.add(m);
      } else {
        const g = ctx.group(x, 0, z, rng() * 6.28);
        const col = grassCols[Math.floor(rng() * grassCols.length)];
        for (let k = 0; k < 3; k++) {
          const c = ctx.cone(0.055, 0.3 + rng() * 0.14, col, (k - 1) * 0.09, 0.17, 0, 4, {}, (k - 1) * 0.15, 0, (k - 1) * 0.22);
          c.castShadow = false;
          g.add(c);
        }
      }
    }
  }
}

// ============================================================
// World
// ============================================================
export class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#3f9be8');
    this.scene.fog = new THREE.Fog(0xd7e9f0, 34, 82);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    this.cameraRig = new CameraRig(this.camera);

    // Sky dome
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        topColor: { value: new THREE.Color('#3f9be8') },
        bottomColor: { value: new THREE.Color('#ffe9c7') },
        offset: { value: 10.0 },
        exponent: { value: 0.68 },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPosition = wp.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform float offset;
        uniform float exponent;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
          vec3 col = mix(bottomColor, topColor, pow(clamp(h, 0.0, 1.0), exponent));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 16), this.skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    // Lights
    this.hemi = new THREE.HemisphereLight(0xeaf6ff, 0x6f8f52, 1.05);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2d2, 2.8);
    this.sun.position.set(9, 16, 7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -16;
    this.sun.shadow.camera.right = 16;
    this.sun.shadow.camera.top = 15;
    this.sun.shadow.camera.bottom = -14;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 60;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    this.sun.target.position.set(0, 0, -1);
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.fill = new THREE.DirectionalLight(0xbcd8ff, 0.45);
    this.fill.position.set(-8, 7, 10);
    this.scene.add(this.fill);

    // Island base
    this.topMat = new THREE.MeshStandardMaterial({ color: 0x7cc850, roughness: 0.96, metalness: 0 });
    this.patchMat = new THREE.MeshStandardMaterial({ color: 0x86d158, roughness: 0.95, metalness: 0 });
    this.sideMat = new THREE.MeshStandardMaterial({ color: 0x9a6b43, roughness: 1, flatShading: true });
    this.rockMat = new THREE.MeshStandardMaterial({ color: 0x766b63, roughness: 1, flatShading: true });
    this.rockDarkMat = new THREE.MeshStandardMaterial({ color: 0x5b524c, roughness: 1, flatShading: true });
    this.buildIsland();

    this.propGroup = new THREE.Group();
    this.scene.add(this.propGroup);
    this.propCtx = null;
    this.themeId = null;

    this.particles = new Particles(this.scene, 120);
    this.shocks = [];

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._v = new THREE.Vector3();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  buildIsland() {
    const g = new THREE.Group();
    this.scene.add(g);
    // top surface
    const top = new THREE.Mesh(new THREE.CircleGeometry(15.5, 72), this.topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0;
    top.receiveShadow = true;
    g.add(top);

    // playfield patch (rounded rectangle 22 x 12.4)
    const w = 22, h = 12.4, r = 1.8;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 + r, -h / 2);
    shape.lineTo(w / 2 - r, -h / 2);
    shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    shape.lineTo(w / 2, h / 2 - r);
    shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    shape.lineTo(-w / 2 + r, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    shape.lineTo(-w / 2, -h / 2 + r);
    shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const patch = new THREE.Mesh(new THREE.ShapeGeometry(shape, 10), this.patchMat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.y = 0.012;
    patch.receiveShadow = true;
    g.add(patch);

    // subtle mowing stripes on the pitch
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0x1c2a12, transparent: true, opacity: 0.05, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 10.4), stripeMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(-7.5 + i * 3.0, 0.016, 0);
      stripe.renderOrder = 0;
      g.add(stripe);
    }

    // dirt rim around island
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 14.9, 0.9, 72, 1, true), this.sideMat);
    rim.position.y = -0.45;
    rim.castShadow = false;
    rim.receiveShadow = true;
    g.add(rim);

    // rocky underside
    const chunks = [
      [14.9, 10.4, 2.4, -2.1, 28, 3],
      [10.4, 5.0, 3.6, -5.1, 22, 2],
      [5.0, 0.7, 3.6, -8.7, 14, 2],
    ];
    const jitter = (geo, seed, amp) => {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const a = Math.atan2(z, x);
        const f = 1 + amp * Math.sin(a * 5 + y * 0.8 + seed) + amp * 0.6 * Math.sin(a * 11 + seed * 2.3) + amp * 0.3 * Math.sin(y * 4.1 + seed);
        pos.setX(i, x * f);
        pos.setZ(i, z * f);
        pos.setY(i, y + amp * 0.9 * Math.sin(a * 4 + seed));
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    };
    chunks.forEach((c, i) => {
      const geo = new THREE.CylinderGeometry(c[0], c[1], c[2], c[4], c[5]);
      jitter(geo, i * 1.7 + 0.6, 0.045);
      const m = new THREE.Mesh(geo, i === 2 ? this.rockDarkMat : this.rockMat);
      m.position.y = c[3];
      m.receiveShadow = true;
      g.add(m);
    });
    this.islandGroup = g;
  }

  setTheme(themeId) {
    const theme = THEMES[themeId] || THEMES.backyard;
    this.themeId = themeId;
    // Dispose previous props
    if (this.propCtx) {
      this.propCtx.dispose();
      this.propCtx = null;
    }
    this.scene.remove(this.propGroup);
    this.propGroup = new THREE.Group();
    this.scene.add(this.propGroup);
    this.propGroup.traverse((o) => { if (o.isMesh) { o.geometry?.dispose?.(); } });

    // Sky / fog / lighting / ground colors
    this.skyMat.uniforms.topColor.value.set(theme.skyTop);
    this.skyMat.uniforms.bottomColor.value.set(theme.skyBottom);
    this.scene.background.set(theme.skyTop);
    this.scene.fog.color.set(theme.fog);
    this.scene.fog.near = theme.night ? 30 : 34;
    this.scene.fog.far = theme.night ? 80 : 82;
    this.topMat.color.set(theme.ground);
    this.patchMat.color.set(theme.patch);
    this.sideMat.color.set(theme.dirt);
    this.rockMat.color.set(theme.rock);
    this.rockDarkMat.color.set(theme.rockDark);
    this.hemi.color.set(theme.hemiSky);
    this.hemi.groundColor.set(theme.hemiGround);
    this.hemi.intensity = theme.hemiIntensity;
    this.sun.color.set(theme.sun);
    this.sun.intensity = theme.sunIntensity;
    this.sun.position.set(theme.sunPos[0], theme.sunPos[1], theme.sunPos[2]);
    this.fill.intensity = theme.night ? 0.22 : 0.45;
    this.fill.color.set(theme.night ? 0x8ea2ff : 0xbcd8ff);
    this.renderer.toneMappingExposure = theme.exposure;

    // Build props
    const ctx = new PropCtx(this.propGroup, themeId.length * 131 + 17);
    this.propCtx = ctx;
    const builder = THEME_BUILDERS[themeId] || THEME_BUILDERS.backyard;
    builder(ctx, this.propGroup);
    addScatter(ctx, this.propGroup, themeId, theme);
    if (theme.clouds) addClouds(ctx, this.propGroup, theme.night ? 4 : 7);
  }

  // Extra foreground props arranged around the menu tableau.
  addMenuProps() {
    const ctx = this.propCtx;
    if (!ctx) return;
    const p = this.propGroup;
    addTrashCan(ctx, p, 6.35, 1.25, { rot: 0.5, accent: '#3d8361', scale: 0.95 });
    addTrashCan(ctx, p, 6.05, -0.35, { rot: 2.0, tipped: true, accent: '#3b82f6', scale: 0.92 });
    addTrashBag(ctx, p, 4.95, 2.05, 0.95);
    addTrashBag(ctx, p, 4.15, 2.25, 0.76, '#3b4350');
    addTrashBag(ctx, p, 5.8, 1.9, 0.7, '#2b313b');
    addCrate(ctx, p, 0.15, 0, -0.9, 0.82, 0.3, '#c69c6d');
    addCrate(ctx, p, 0.02, 0.84, -0.95, 0.58, -0.2, '#b98a57');
    const pizza = ctx.group(1.65, 0.03, 1.95, 0.4);
    pizza.add(ctx.box(0.92, 0.08, 0.92, '#f3e0ba', 0, 0.05, 0));
    pizza.add(ctx.box(0.86, 0.045, 0.86, '#d9b887', 0, 0.105, 0));
    addTree(ctx, p, 7.1, -4.7, 1.0, ['#4f9d4f', '#69b35c', '#3f8b46'], '#7a5236');
    addBush(ctx, p, 6.1, -2.4, 0.85, ['#4c9a4f', '#5fae58', '#3e8644']);
    addBush(ctx, p, 0.2, -2.9, 0.8, ['#4c9a4f', '#5fae58', '#3e8644']);
  }

  // ---------- raycasting / projection ----------
  pointerToNDC(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
  }

  groundPoint(clientX, clientY) {
    const ndc = this.pointerToNDC(clientX, clientY);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.groundPlane, hit);
    return ok ? hit : null;
  }

  project(worldPoint) {
    const rect = this.canvas.getBoundingClientRect();
    const v = this._v.copy(worldPoint).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
      visible: v.z > -1 && v.z < 1 && v.x > -1.15 && v.x < 1.15 && v.y > -1.15 && v.y < 1.15,
      width: rect.width, height: rect.height,
    };
  }

  // ---------- effects ----------
  dust(x, z, n = 4, color = 0xf0e2c8, spread = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random() * 1.8) * spread;
      this.particles.spawn({
        kind: 'puff', color, pos: new THREE.Vector3(x + Math.cos(a) * 0.2, 0.16 + Math.random() * 0.15, z + Math.sin(a) * 0.2),
        vx: Math.cos(a) * sp, vy: 0.9 + Math.random() * 1.6, vz: Math.sin(a) * sp,
        grav: 1.5, life: 0.38 + Math.random() * 0.25, size: (0.55 + Math.random() * 0.45) * spread, spin: 2, drag: 2.5, fade: true,
      });
    }
  }

  stars(x, y, z, n = 6, color = 0xffd447, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (2 + Math.random() * 3.5) * power;
      this.particles.spawn({
        kind: 'star', color, pos: new THREE.Vector3(x, y, z),
        vx: Math.cos(a) * sp, vy: 2.4 + Math.random() * 3.4, vz: Math.sin(a) * sp,
        grav: 15, life: 0.5 + Math.random() * 0.35, size: (0.8 + Math.random() * 0.55) * power, spin: 9 + Math.random() * 8, fade: true, ground: true,
      });
    }
  }

  fur(x, y, z, n = 4) {
    const cols = [0x7a5236, 0x5e3d28, 0x9a6f4d, 0x3e2c22];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.particles.spawn({
        kind: 'fur', color: cols[Math.floor(Math.random() * cols.length)], pos: new THREE.Vector3(x, y, z),
        vx: Math.cos(a) * (1.5 + Math.random() * 2.5), vy: 1.5 + Math.random() * 2.5, vz: Math.sin(a) * (1.5 + Math.random() * 2.5),
        grav: 13, life: 0.65 + Math.random() * 0.35, size: 1.0 + Math.random() * 0.4, spin: 10, fade: true, ground: true,
      });
    }
  }

  confetti(colors = [0xffb703, 0x3b82f6, 0xef4444, 0x34d399, 0xf472b6, 0xfde68a], count = 80) {
    for (let i = 0; i < count; i++) {
      this.particles.spawn({
        kind: 'confetti', color: colors[i % colors.length],
        pos: new THREE.Vector3((Math.random() - 0.5) * 22, 9 + Math.random() * 6, (Math.random() - 0.5) * 12),
        vx: (Math.random() - 0.5) * 2.2, vy: -0.4 - Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.6,
        grav: 2.6, life: 4.4 + Math.random() * 1.8, size: 1.5 + Math.random() * 0.9, spin: 5 + Math.random() * 6, drag: 0.35, fade: true,
      });
    }
  }

  shockwave(x, z, color = 0xffe066, maxR = 2.2, duration = 0.42) {
    const geo = new THREE.RingGeometry(0.78, 1.0, 36);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.06, z);
    mesh.scale.setScalar(0.3);
    this.scene.add(mesh);
    this.shocks.push({ mesh, mat, geo, life: duration, maxLife: duration, maxR });
  }

  update(dt, realTime) {
    this.particles.update(dt);
    for (let i = this.shocks.length - 1; i >= 0; i--) {
      const s = this.shocks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.geo.dispose(); s.mat.dispose();
        this.shocks.splice(i, 1);
        continue;
      }
      const t = 1 - s.life / s.maxLife;
      const ease = 1 - Math.pow(1 - t, 3);
      s.mesh.scale.setScalar(0.3 + (s.maxR - 0.3) * ease);
      s.mat.opacity = 0.85 * (1 - t) * (1 - t);
    }
    if (this.propCtx) {
      const ctx = this.propCtx;
      for (const c of ctx.clouds) {
        c.group.position.x += c.speed * dt;
        if (c.group.position.x > 55) c.group.position.x = -55;
      }
      for (let i = 0; i < ctx.lights.length; i++) {
        const l = ctx.lights[i];
        if (l.flicker) {
          const f = 1 + Math.sin(realTime * 11 + i * 2.3) * l.flicker * 0.5 + Math.sin(realTime * 23.7 + i) * l.flicker * 0.35;
          l.light.intensity = l.base * f;
        }
      }
      for (const b of ctx.bulbs) {
        const f = 0.86 + 0.14 * Math.sin(realTime * 2.6 + b.phase) + 0.05 * Math.sin(realTime * 13 + b.phase * 2);
        b.mat.color.copy(b.base).multiplyScalar(f);
      }
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
