// Core game: placement, auto-battler simulation, ragdoll physics, projectiles, campaign flow.

import * as THREE from 'three';
import {
  UNITS, UNIT_ORDER, CAMPAIGN_UNITS, STAGES, TEAMS, getNextStage, isStageUnlocked, completeStage,
} from './data.js';
import { buildUnitVisual } from './raccoons.js';
import { audio } from './audio.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOutBack = (t) => {
  const c1 = 1.70158, c3 = c1 + 1, x = t - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
};
const angleDelta = (from, to) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const ZONE_X = 1.8;
const ZONE_MAX = 9.7;
const ZONE_Z = 5.25;
const ARENA = { xMin: -10.35, xMax: 10.35, zMin: -5.55, zMax: 5.55 };
const HL = 0.625; // Headbutt clip duration

const BLUE_SLOTS = [];
{
  const zs = [0, -2.6, 2.6];
  const xs = [-3.2, -5.6, -8.0];
  for (const z of zs) for (const x of xs) BLUE_SLOTS.push({ x, z });
}

const COMIC_WORDS = ['BONK!', 'THWACK!', 'WHUMP!', 'POW!', 'BOP!', 'BOOF!'];
const ZONE_COLORS = { blue: 0x4d9bff, red: 0xff5d5d };

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function roundedRectHole(w, h, r) {
  const p = new THREE.Path();
  const x = -w / 2, y = -h / 2;
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r);
  p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h);
  p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r);
  p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

// Projectile asset (shared)
const PROJ_GEO = {
  body: new THREE.CylinderGeometry(0.16, 0.16, 0.34, 10),
  band: new THREE.CylinderGeometry(0.172, 0.172, 0.14, 10),
  rim: new THREE.TorusGeometry(0.16, 0.028, 5, 12),
};
const PROJ_MAT = {
  metal: new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.55, roughness: 0.35 }),
  label: new THREE.MeshStandardMaterial({ color: 0xff8c42, roughness: 0.55, metalness: 0.1 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x6f7885, metalness: 0.5, roughness: 0.4 }),
};
function makeCanMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(PROJ_GEO.body, PROJ_MAT.metal);
  const band = new THREE.Mesh(PROJ_GEO.band, PROJ_MAT.label);
  const rimTop = new THREE.Mesh(PROJ_GEO.rim, PROJ_MAT.dark);
  rimTop.rotation.x = Math.PI / 2;
  rimTop.position.y = 0.165;
  const rimBot = rimTop.clone();
  rimBot.position.y = -0.165;
  for (const m of [body, band, rimTop, rimBot]) { m.castShadow = true; g.add(m); }
  return g;
}

export class Game {
  constructor({ world, ui, progress, portraits }) {
    this.world = world;
    this.ui = ui;
    this.progress = progress;
    this.portraits = portraits;
    this.cameraRig = world.cameraRig;
    this.scene = world.scene;

    this.phase = 'boot';
    this.mode = 'menu';
    this.stage = null;
    this.stageIndex = -1;
    this.units = [];
    this.projectiles = [];
    this.uidCounter = 0;
    this.ghost = null;
    this.selectedCard = null;
    this.movingUnit = null;
    this.hoveredUnit = null;
    this.hoveredEditable = null;
    this.hover = { active: false, point: new THREE.Vector3() };
    this.hoverValid = false;
    this.totals = null;
    this.stats = { deployed: 0, kills: 0, lost: 0, damage: 0, thrown: 0 };
    this.battleElapsed = 0;
    this.battleSpeed = 1;
    this.paused = false;
    this.slowmo = 1;
    this.slowmoT = 0;
    this.pendingResult = null;
    this.result = null;
    this.nextStageId = null;
    this.resultTime = 0;
    this.realTime = 0;
    this.hudTick = 0;
    this.zoneOverlay = null;
    this.zoneMats = [];
    this.zoneDashMat = null;

    this.pointer = { x: 0, y: 0, inside: false, down: false, button: 0, lastX: 0, lastY: 0, startX: 0, startY: 0, dragged: false };
    this.bindInput();
  }

  // ------------------------------------------------------------
  // Input
  // ------------------------------------------------------------
  bindInput() {
    const c = this.world.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.audioUnlock();
      this.pointer.x = e.clientX; this.pointer.y = e.clientY;
      this.pointer.inside = true;
      if (this.phase !== 'placement' && this.phase !== 'battle') return;
      if (e.button !== 0 && e.button !== 2) return;
      this.pointer.down = true;
      this.pointer.button = e.button;
      this.pointer.lastX = e.clientX; this.pointer.lastY = e.clientY;
      this.pointer.startX = e.clientX; this.pointer.startY = e.clientY;
      this.pointer.dragged = false;
      try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    c.addEventListener('pointermove', (e) => {
      this.pointer.x = e.clientX; this.pointer.y = e.clientY;
      this.pointer.inside = true;
      if (this.pointer.down) {
        const total = Math.hypot(e.clientX - this.pointer.startX, e.clientY - this.pointer.startY);
        if (total > 6) this.pointer.dragged = true;
        if (this.pointer.dragged && (this.phase === 'placement' || this.phase === 'battle')) {
          const dx = e.clientX - this.pointer.lastX;
          const dy = e.clientY - this.pointer.lastY;
          this.cameraRig.orbit(dx, dy);
        }
        this.pointer.lastX = e.clientX; this.pointer.lastY = e.clientY;
      }
    });
    const endPointer = (e) => {
      this.pointer.x = e.clientX; this.pointer.y = e.clientY;
      if (!this.pointer.down) return;
      const wasDown = this.pointer.down;
      const dragged = this.pointer.dragged;
      const button = this.pointer.button;
      this.pointer.down = false;
      this.pointer.dragged = false;
      try { c.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      if (wasDown && !dragged && button === 0 && e.type === 'pointerup' && this.phase === 'placement') {
        this.handleCanvasClick();
      }
    };
    c.addEventListener('pointerup', endPointer);
    c.addEventListener('pointercancel', endPointer);
    c.addEventListener('pointerleave', (e) => {
      if (!this.pointer.down) {
        this.pointer.inside = false;
        this.hover.active = false;
        this.hoveredUnit = null;
        this.hoveredEditable = null;
      }
    });
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.phase !== 'placement') return;
      this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.inside = true;
      this.refreshHover();
      if (this.hoveredUnit && this.canEditUnit(this.hoveredUnit)) {
        this.sellUnit(this.hoveredUnit);
      } else {
        this.cancelSelection();
      }
    });
    c.addEventListener('wheel', (e) => {
      if (this.phase !== 'placement' && this.phase !== 'battle') return;
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      this.cameraRig.zoom(clamp(dy, -240, 240));
    }, { passive: false });
  }

  audioUnlock() {
    audio.unlock();
  }

  canEditUnit(u) {
    if (!u || u.decor || u.dead || u.removed) return false;
    if (this.phase !== 'placement') return false;
    return this.mode === 'sandbox' || u.team === 'blue';
  }

  resetPointer() {
    this.pointer.down = false;
    this.pointer.dragged = false;
    this.pointer.inside = false;
    this.hover.active = false;
    this.hoveredUnit = null;
    this.hoveredEditable = null;
  }

  // ------------------------------------------------------------
  // Helpers: zones, budgets, counts
  // ------------------------------------------------------------
  zoneAt(x) {
    if (this.mode === 'sandbox') {
      if (x >= -ZONE_MAX && x <= -ZONE_X) return 'blue';
      if (x >= ZONE_X && x <= ZONE_MAX) return 'red';
      return null;
    }
    return x >= -ZONE_MAX && x <= -ZONE_X ? 'blue' : null;
  }

  canPlace(team, x, z, type, ignore = null) {
    const def = UNITS[type];
    if (!def) return false;
    if (this.zoneAt(x) !== team) return false;
    if (Math.abs(z) > ZONE_Z) return false;
    let count = 0;
    for (const u of this.units) {
      if (u === ignore || u.decor || u.removed) continue;
      count++;
      const dx = u.x - x, dz = u.z - z;
      const minD = (def.radius + u.radius) * 0.93 + 0.06;
      if (dx * dx + dz * dz < minD * minD) return false;
    }
    return count < 36;
  }

  blueUnits() {
    return this.units.filter(u => !u.decor && u.team === 'blue' && !u.removed);
  }

  redUnits() {
    return this.units.filter(u => !u.decor && u.team === 'red' && !u.removed);
  }

  spentBlue() {
    let s = 0;
    for (const u of this.units) {
      if (!u.decor && u.team === 'blue' && !u.removed) s += u.def.cost;
    }
    return s;
  }

  budgetRemaining() {
    if (this.mode === 'sandbox') return Infinity;
    if (!this.stage) return 0;
    return Math.max(0, this.stage.budget - this.spentBlue());
  }

  aliveUnits(team) {
    return this.units.filter(u => !u.decor && u.team === team && !u.dead && !u.removed);
  }

  isUnlocked(type) {
    if (this.mode === 'sandbox') return true;
    if (!this.progress) return false;
    return this.progress.units.includes(type);
  }

  // ------------------------------------------------------------
  // Unit creation / removal
  // ------------------------------------------------------------
  createUnit(type, team, x, z, opts = {}) {
    const def = UNITS[type];
    const decor = !!opts.decor;
    const hpMul = opts.hpMul ?? 1;
    const dmgMul = opts.dmgMul ?? 1;
    const yaw = opts.yaw ?? (team === 'blue' ? Math.PI / 2 : -Math.PI / 2);
    const visual = buildUnitVisual(def, team, { ghost: false, hideRing: decor });
    const u = {
      uid: ++this.uidCounter,
      type, team, def, visual, root: visual.root, decor,
      x, z, y: 0, yaw,
      homeX: x, homeZ: z, homeYaw: yaw,
      vx: 0, vz: 0, vy: 0,
      hpMul, dmgMul, hp: def.hp * hpMul, maxHp: def.hp * hpMul,
      radius: def.radius, mass: def.mass,
      dead: false, removed: false, alive: true,
      attack: null, cooldown: 0.15 + Math.random() * 0.35, target: null, acquireT: Math.random() * 0.25,
      ragdoll: 0, deadTime: 0, tiltX: 0, tiltZ: 0, tiltVX: 0, tiltVZ: 0, tumbleVX: 0, tumbleVZ: 0,
      flash: 0, moving: false, wobble: Math.random() * Math.PI * 2,
      spawnT: opts.spawnDelay ?? 0, spawnDur: decor ? 0 : 0.34,
      cheer: false, ui: null, tempScale: 1,
      kills: 0, damageDealt: 0,
    };
    if (opts.spawnDelay) u.spawnT = -Math.abs(opts.spawnDelay);
    visual.root.visible = false; // becomes visible on first sync once spawn timer starts
    this.scene.add(visual.root);
    this.units.push(u);
    if (!decor && this.ui) u.ui = this.ui.createHpBar(team);
    this.syncUnit(u, 0);
    visual.root.visible = true;
    return u;
  }

  destroyUnit(u) {
    if (u.ui) { this.ui.removeHpBar(u.ui.root); u.ui = null; }
    this.scene.remove(u.root);
    u.visual.dispose();
  }

  removeUnits(predicate) {
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (!predicate(u)) continue;
      this.destroyUnit(u);
      this.units.splice(i, 1);
      if (this.movingUnit === u) { this.movingUnit = null; this.ghost && this.destroyGhost(); }
      if (this.hoveredUnit === u) { this.hoveredUnit = null; this.hoveredEditable = null; }
    }
  }

  clearProjectiles() {
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
  }

  // Glowing rounded-rectangle placement zones drawn on the pitch.
  buildZoneOverlay() {
    this.disposeZoneOverlay();
    const group = new THREE.Group();
    group.renderOrder = 1;
    const makeZone = (team, xMin, xMax, zMin, zMax) => {
      const w = xMax - xMin, d = zMax - zMin;
      const cx = (xMin + xMax) / 2, cz = (zMin + zMax) / 2;
      const r = 0.85;
      const fillShape = roundedRectShape(w, d, r);
      const fillGeo = new THREE.ShapeGeometry(fillShape, 8);
      const fillMat = new THREE.MeshBasicMaterial({
        color: ZONE_COLORS[team], transparent: true, opacity: 0.14, depthWrite: false,
        toneMapped: false, side: THREE.DoubleSide,
      });
      const fill = new THREE.Mesh(fillGeo, fillMat);
      fill.rotation.x = -Math.PI / 2;
      fill.position.set(cx, 0.026, cz);
      fill.renderOrder = 1;
      group.add(fill);

      const bandShape = roundedRectShape(w, d, r);
      bandShape.holes.push(roundedRectHole(w - 0.28, d - 0.28, Math.max(0.08, r - 0.14)));
      const bandGeo = new THREE.ShapeGeometry(bandShape, 8);
      const bandMat = new THREE.MeshBasicMaterial({
        color: ZONE_COLORS[team], transparent: true, opacity: 0.82, depthWrite: false,
        toneMapped: false, side: THREE.DoubleSide,
      });
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.rotation.x = -Math.PI / 2;
      band.position.set(cx, 0.032, cz);
      band.renderOrder = 2;
      group.add(band);

      // corner dots for extra "drop zone" readability
      const dotMat = bandMat;
      const corners = [[xMin + 0.55, zMin + 0.55], [xMax - 0.55, zMin + 0.55], [xMin + 0.55, zMax - 0.55], [xMax - 0.55, zMax - 0.55]];
      for (const [dx, dz] of corners) {
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), dotMat);
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(dx, 0.034, dz);
        group.add(dot);
      }
      this.zoneMats.push({ fillMat, bandMat });
    };

    if (this.mode === 'sandbox') {
      makeZone('blue', -ZONE_MAX - 0.3, -ZONE_X + 0.3, -ZONE_Z - 0.3, ZONE_Z + 0.3);
      makeZone('red', ZONE_X - 0.3, ZONE_MAX + 0.3, -ZONE_Z - 0.3, ZONE_Z + 0.3);
    } else {
      makeZone('blue', -ZONE_MAX - 0.3, -ZONE_X + 0.3, -ZONE_Z - 0.3, ZONE_Z + 0.3);
    }

    // dashed halfway line
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false });
    this.zoneDashMat = dashMat;
    for (let z = -4.9; z <= 4.9; z += 0.98) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.48), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.03, z);
      dash.renderOrder = 2;
      group.add(dash);
    }
    this.scene.add(group);
    this.zoneOverlay = group;
  }

  disposeZoneOverlay() {
    if (this.zoneOverlay) {
      this.zoneOverlay.traverse((o) => {
        if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
      });
      this.scene.remove(this.zoneOverlay);
      this.zoneOverlay = null;
    }
    this.zoneMats = [];
    this.zoneDashMat = null;
  }

  clearBattleObjects() {
    this.clearProjectiles();
    this.disposeZoneOverlay();
    this.destroyGhost();
    this.selectedCard = null;
    this.movingUnit = null;
    this.hoveredUnit = null;
    this.hoveredEditable = null;
    for (const u of this.units) this.destroyUnit(u);
    this.units = [];
    this.totals = null;
    this.pendingResult = null;
    this.result = null;
    this.nextStageId = null;
    this.totals = null;
    this.resetPointer();
  }

  // ------------------------------------------------------------
  // Ghost preview
  // ------------------------------------------------------------
  setGhostType(type) {
    this.destroyGhost();
    if (!type) return;
    const def = UNITS[type];
    const vis = buildUnitVisual(def, 'blue', { ghost: true, hideRing: false });
    vis.root.visible = false;
    this.scene.add(vis.root);
    this.ghost = { type, def, vis };
  }

  destroyGhost() {
    if (this.ghost) {
      this.scene.remove(this.ghost.vis.root);
      this.ghost.vis.dispose();
      this.ghost = null;
    }
  }

  // ------------------------------------------------------------
  // Hover + placement visuals
  // ------------------------------------------------------------
  refreshHover() {
    if (this.phase !== 'placement' || !this.pointer.inside) {
      this.hover.active = false;
      this.hoveredUnit = null;
      this.hoveredEditable = null;
      return;
    }
    const pt = this.world.groundPoint(this.pointer.x, this.pointer.y);
    if (!pt) { this.hover.active = false; return; }
    this.hover.active = true;
    this.hover.point.set(clamp(pt.x, ARENA.xMin, ARENA.xMax), 0, clamp(pt.z, ARENA.zMin, ARENA.zMax));

    // nearest placed unit under cursor
    let best = null, bestD = Infinity;
    for (const u of this.units) {
      if (u.decor || u.removed || u.dead) continue;
      const d = Math.hypot(u.x - this.hover.point.x, u.z - this.hover.point.z);
      if (d < u.radius + 0.55 && d < bestD) { best = u; bestD = d; }
    }
    this.hoveredUnit = best;
    this.hoveredEditable = best && this.canEditUnit(best) ? best : null;
  }

  updateGhostState(dt) {
    if (!this.ghost) return;
    const g = this.ghost;
    if (!this.hover.active) { g.vis.root.visible = false; return; }
    const px = this.hover.point.x, pz = this.hover.point.z;
    let team;
    let valid = false;
    if (this.movingUnit) {
      team = this.movingUnit.team;
      valid = this.zoneAt(px) === team && this.canPlace(team, px, pz, g.type, this.movingUnit);
    } else {
      team = this.mode === 'sandbox' ? (this.zoneAt(px) || 'blue') : 'blue';
      valid = this.zoneAt(px) === team && this.canPlace(team, px, pz, g.type);
    }
    this.hoverValid = valid;
    g.vis.root.visible = !this.pointer.dragged;
    g.vis.root.position.set(px, 0, pz);
    g.vis.root.rotation.y = team === 'red' ? -Math.PI / 2 : Math.PI / 2;
    g.vis.setGhostValid(valid);
    g.vis.update(dt);
  }

  updatePlacement(dt) {
    this.refreshHover();
    if (!this.pointer.down) this.updateGhostState(dt);
    else if (this.ghost) this.ghost.vis.root.visible = false;

    if (this.zoneMats.length) {
      const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 2.4);
      for (const zm of this.zoneMats) {
        zm.fillMat.opacity = 0.105 + 0.055 * pulse;
        zm.bandMat.opacity = 0.68 + 0.24 * pulse;
      }
    }

    const t = this.realTime;
    for (const u of this.units) {
      if (u.decor) continue;
      u.spawnT = Math.min(u.spawnDur, u.spawnT + dt);
      u.visual.update(dt);
      u.visual.play('idle', { fade: 0.15 });
      this.syncUnit(u, dt);
      const ring = u.visual.ring;
      if (ring) {
        ring.position.y = 0.03;
        const base = u.visual.ringScale;
        let k = base;
        if (u === this.movingUnit) k = base * (1.13 + 0.07 * Math.sin(t * 7));
        else if (u === this.hoveredEditable) k = base * (1.08 + 0.03 * Math.sin(t * 6));
        ring.scale.setScalar(k);
      }
    }
    this.updateCursor();
    this.updateTeamHud();
  }

  updateCursor() {
    const c = this.world.canvas;
    let cursor = 'default';
    if (this.pointer.dragged && this.pointer.down) cursor = 'grabbing';
    else if (this.phase === 'placement') {
      if (this.selectedCard || this.movingUnit) cursor = 'crosshair';
      else if (this.hoveredEditable) cursor = 'grab';
    } else if (this.phase === 'battle') cursor = 'grab';
    if (c.style.cursor !== cursor) c.style.cursor = cursor;
  }

  // ------------------------------------------------------------
  // Placement actions
  // ------------------------------------------------------------
  refreshPlacementUI() {
    const blue = this.units.filter(u => !u.decor && u.team === 'blue' && !u.removed).length;
    const red = this.units.filter(u => !u.decor && u.team === 'red' && !u.removed).length;
    const remaining = this.budgetRemaining();
    const canStart = blue > 0 && (this.mode === 'campaign' ? red > 0 : red > 0);
    this.ui.renderShop({
      mode: this.mode,
      stage: this.stage,
      progress: this.progress,
      budget: remaining,
      selectedCard: this.selectedCard,
      counts: { blue, red },
      canStart,
      canClear: blue + red > 0,
    });
    // selection bar
    if (this.movingUnit) {
      const u = this.movingUnit;
      this.ui.setSelectionBar({
        type: u.type, name: u.def.name, team: u.team,
        refund: this.mode === 'sandbox' ? 0 : u.def.cost,
        sandbox: this.mode === 'sandbox',
      });
    } else {
      this.ui.setSelectionBar(null);
    }
    this.updateHint();
  }

  updateHint() {
    if (this.phase !== 'placement') return;
    let html = '';
    if (this.selectedCard) {
      const def = UNITS[this.selectedCard];
      if (this.mode === 'sandbox') html = `Placing <b>${def.name}</b> — click the <b class="hl-blue">blue zone</b> or <b class="hl-red">red zone</b>. Right-click to cancel.`;
      else html = `Placing <b>${def.name}</b> — click a spot in the glowing zone on your side. Right-click to cancel.`;
    } else if (this.movingUnit) {
      html = `Moving <b>${this.movingUnit.def.name}</b> — click a highlighted spot, or sell it below. Right-click cancels.`;
    } else if (this.mode === 'sandbox') {
      const blue = this.units.filter(u => !u.decor && u.team === 'blue').length;
      const red = this.units.filter(u => !u.decor && u.team === 'red').length;
      html = blue > 0 && red > 0
        ? 'Both armies ready — hit <b>Start Battle</b> when you are! Click any raccoon to move or sell it.'
        : 'Unlimited budget! Pick a card, then click the <b class="hl-blue">blue side</b> or <b class="hl-red">red side</b> to place it.';
    } else {
      const blue = this.units.filter(u => !u.decor && u.team === 'blue').length;
      html = blue > 0
        ? 'Your crew is ready. Click a raccoon to move it, or press <b>Start Battle</b>!'
        : 'Pick a raccoon below, then click inside the glowing blue zone to deploy it. Right-click a deployed raccoon to sell it.';
    }
    this.ui.setHint(html, 'placement');
  }

  selectCard(type) {
    if (this.phase !== 'placement') return;
    if (!type) return;
    if (this.selectedCard === type) { this.cancelSelection(); return; }
    const def = UNITS[type];
    if (!def) return;
    if (!this.isUnlocked(type)) {
      audio.play('error');
      this.ui.shakeCard(type);
      this.ui.toast(`${def.name} unlocks after you clear Stage ${def.unlockStage}!`, 'warn');
      return;
    }
    if (this.mode === 'campaign' && this.budgetRemaining() < def.cost) {
      audio.play('error');
      this.ui.shakeCard(type);
      this.ui.toast(this.budgetRemaining() < 50 ? 'Not enough budget left — sell a raccoon or start the battle!' : `Not enough budget for ${def.name}. Sell a raccoon or pick a cheaper one.`, 'warn');
      return;
    }
    this.movingUnit = null;
    this.selectedCard = type;
    this.setGhostType(type);
    audio.play('select');
    this.refreshPlacementUI();
  }

  cancelSelection(silent = false) {
    const hadSomething = !!(this.selectedCard || this.movingUnit || this.ghost);
    this.selectedCard = null;
    this.movingUnit = null;
    this.destroyGhost();
    this.hoverValid = false;
    if (this.phase === 'placement') {
      if (!silent && hadSomething) audio.play('click');
      this.refreshPlacementUI();
    }
  }

  handleCanvasClick() {
    if (this.phase !== 'placement') return;
    this.refreshHover();
    if (!this.hover.active) return;
    const px = this.hover.point.x, pz = this.hover.point.z;

    if (this.selectedCard) {
      this.tryPlaceAt(px, pz);
      return;
    }
    if (this.movingUnit) {
      const u = this.movingUnit;
      if (!this.canEditUnit(u)) { this.cancelSelection(); return; }
      if (this.hoveredUnit && this.hoveredUnit !== u && this.canEditUnit(this.hoveredUnit)) {
        this.selectExistingUnit(this.hoveredUnit);
        return;
      }
      if (this.canPlace(u.team, px, pz, u.type, u) && this.zoneAt(px) === u.team) {
        u.homeX = px; u.homeZ = pz; u.x = px; u.z = pz;
        u.homeYaw = u.team === 'blue' ? Math.PI / 2 : -Math.PI / 2;
        u.yaw = u.homeYaw;
        u.spawnT = 0;
        audio.play('place');
        this.world.dust(px, pz, 4, 0xeadbc2, 0.9);
        this.world.shockwave(px, pz, TEAMS[u.team].color, 1.1, 0.3);
        this.movingUnit = null;
        this.destroyGhost();
        this.selectedCard = null;
        this.refreshPlacementUI();
        return;
      }
      audio.play('error');
      this.ui.toast('Can’t move there — pick an open spot in that team’s zone.', 'warn');
      return;
    }
    if (this.hoveredUnit) {
      if (this.canEditUnit(this.hoveredUnit)) {
        this.selectExistingUnit(this.hoveredUnit);
      } else if (this.mode === 'campaign' && this.hoveredUnit.team === 'red') {
        this.ui.toast('Those are the Red Rivals! Pick a blue raccoon to move or sell.', 'info');
      }
    }
  }

  tryPlaceAt(px, pz) {
    const type = this.selectedCard;
    const def = UNITS[type];
    const team = this.mode === 'sandbox' ? (this.zoneAt(px) || 'blue') : 'blue';
    if (this.mode === 'campaign' && this.budgetRemaining() < def.cost) {
      audio.play('error');
      this.cancelSelection(true);
      return;
    }
    if (!this.canPlace(team, px, pz, type)) {
      audio.play('error');
      if (this.zoneAt(px) !== team) {
        this.ui.toast(this.mode === 'campaign' ? 'Deploy inside the glowing blue zone on your side!' : 'Plop them inside a zone — blue on the left, red on the right.', 'warn');
      } else {
        this.ui.toast('Too close to another raccoon — give them some elbow room!', 'warn');
      }
      return;
    }
    const u = this.createUnit(type, team, px, pz, { yaw: team === 'blue' ? Math.PI / 2 : -Math.PI / 2, spawnDelay: -0.04 });
    audio.play('place');
    this.world.dust(px, pz, 4, 0xeadbc2, 0.9);
    this.world.shockwave(px, pz, TEAMS[team].color, 1.1, 0.3);
    this.world.stars(px, 0.7, pz, 3, 0xffe066, 0.7);
    if (this.mode === 'campaign') {
      const nextCost = UNITS[this.selectedCard]?.cost ?? 50;
      if (this.budgetRemaining() < 50) {
        this.selectedCard = null;
        this.destroyGhost();
      } else if (this.budgetRemaining() < nextCost) {
        // keep selection only if another card is affordable; otherwise deselect to avoid confusing red ghost
        this.selectedCard = null;
        this.destroyGhost();
        this.ui.toast('Not enough budget left for that one — pick a cheaper raccoon or start the battle!', 'info');
      }
    }
    this.refreshPlacementUI();
  }

  selectExistingUnit(u) {
    if (!this.canEditUnit(u)) return;
    this.selectedCard = null;
    this.movingUnit = u;
    this.setGhostType(u.type);
    this.hoverValid = false;
    audio.play('select');
    this.refreshPlacementUI();
  }

  sellSelected() {
    if (this.movingUnit && this.canEditUnit(this.movingUnit)) this.sellUnit(this.movingUnit);
  }

  sellUnit(u) {
    if (!this.canEditUnit(u)) return;
    audio.play('remove');
    this.world.dust(u.x, u.z, 5, 0xeadbc2, 1);
    this.removeUnits(x => x === u);
    this.selectedCard = null;
    this.movingUnit = null;
    this.destroyGhost();
    this.refreshPlacementUI();
  }

  clearPlacements() {
    if (this.phase !== 'placement') return;
    const mode = this.mode;
    const removed = [];
    this.removeUnits((u) => {
      const ok = mode === 'sandbox' ? !u.decor : (!u.decor && u.team === 'blue');
      if (ok) removed.push(u);
      return ok;
    });
    for (const u of removed) this.world.dust(u.x, u.z, 3, 0xeadbc2, 0.8);
    this.cancelSelection(true);
    if (removed.length) audio.play('remove');
    this.refreshPlacementUI();
  }

  // Builds an army list for campaign auto-fill: one slinger when available, a sturdy
  // melee core (at most one tank), then the best affordable leftovers.
  planAutoArmy() {
    const avail = CAMPAIGN_UNITS.filter(t => this.isUnlocked(t));
    const melee = avail.filter(t => !UNITS[t].ranged);
    const budget = this.stage.budget;
    let rem = budget;
    const plan = [];
    let tanks = 0;

    // Reserve one ranged support unit once the Slinger is unlocked.
    if (avail.includes('slinger') && rem >= UNITS.slinger.cost + 100) {
      plan.push('slinger');
      rem -= UNITS.slinger.cost;
    }

    // Melee core: aim to spend about 55% of what's left, allowing at most one Tank.
    let meleeSpent = 0;
    const targetMelee = rem * 0.55;
    let guard = 0;
    while (guard++ < 10) {
      const pool = melee.filter(t => {
        if (UNITS[t].cost > rem) return false;
        if (t === 'tank' && tanks >= 1) return false;
        return meleeSpent < targetMelee;
      });
      if (!pool.length) break;
      pool.sort((a, b) => UNITS[b].cost - UNITS[a].cost);
      const pick = pool[0];
      plan.push(pick);
      rem -= UNITS[pick].cost;
      meleeSpent += UNITS[pick].cost;
      if (pick === 'tank') tanks++;
      if (meleeSpent >= targetMelee) break;
    }

    // Spend the rest on the strongest affordable additions (extra Tanks still capped).
    guard = 0;
    while (guard++ < 14) {
      const pool = avail.filter(t => UNITS[t].cost <= rem && !(t === 'tank' && tanks >= 1));
      if (!pool.length) break;
      pool.sort((a, b) => UNITS[b].cost - UNITS[a].cost);
      const pick = pool[0];
      plan.push(pick);
      rem -= UNITS[pick].cost;
      if (pick === 'tank') tanks++;
    }
    return plan;
  }

  findSlot(team, type, rng = Math.random) {
    const def = UNITS[type];
    for (const s of BLUE_SLOTS) {
      const x = team === 'blue' ? s.x : -s.x;
      if (this.canPlace(team, x, s.z, type)) return { x, z: s.z };
    }
    for (let i = 0; i < 160; i++) {
      const x = (team === 'blue' ? -1 : 1) * (ZONE_X + rng() * (ZONE_MAX - ZONE_X - 0.3) + 0.15);
      const z = (rng() * 2 - 1) * (ZONE_Z - 0.2);
      if (this.canPlace(team, x, z, type)) return { x, z };
    }
    return null;
  }

  // Spread formation: heavy melee anchors the front line, ranged units sit in the back.
  formationSlot(team, type) {
    const def = UNITS[type];
    const s = team === 'blue' ? -1 : 1;
    if (def.ranged) {
      for (const x of [6.6, 8.5]) {
        for (const z of [0, -2.5, 2.5, -4.8, 4.8]) {
          const px = s * x;
          if (this.canPlace(team, px, z, type)) return { x: px, z };
        }
      }
    } else {
      for (const x of [3.4, 4.7]) {
        for (const z of [0, -2.7, 2.7, -4.9, 4.9]) {
          const px = s * x;
          if (this.canPlace(team, px, z, type)) return { x: px, z };
        }
      }
    }
    return this.findSlot(team, type);
  }

  autoFill() {
    if (this.phase !== 'placement') return;
    this.cancelSelection(true);
    if (this.mode === 'campaign') {
      this.removeUnits(u => !u.decor && u.team === 'blue');
      const plan = this.planAutoArmy();
      const rank = { tank: 0, bruiser: 1, tumbler: 2, scrapper: 3, slinger: 4 };
      const ordered = [...plan].sort((a, b) => rank[a] - rank[b]);
      let made = 0;
      ordered.forEach((type, i) => {
        const pos = this.formationSlot('blue', type);
        if (!pos) return;
        const u = this.createUnit(type, 'blue', pos.x, pos.z, { yaw: Math.PI / 2, spawnDelay: -(0.04 + i * 0.035) });
        u.spawnT = -0.04 - i * 0.035;
        this.world.dust(pos.x, pos.z, 3, 0xeadbc2, 0.85);
        made++;
      });
      if (made) { audio.play('place'); setTimeout(() => audio.play('squeak'), 120); }
      this.ui.toast(`Auto-filled ${made} raccoon${made === 1 ? '' : 's'} — swap in your own picks if you like!`, 'info');
    } else {
      this.removeUnits(u => !u.decor);
      const rng = Math.random;
      for (const team of ['blue', 'red']) {
        const budget = 600 + Math.floor(rng() * 160);
        let spent = 0, placed = 0, kings = 0;
        for (let guard = 0; guard < 30 && placed < 8; guard++) {
          const options = UNIT_ORDER.filter(t => spent + UNITS[t].cost <= budget && (t !== 'king' || kings === 0));
          if (!options.length) break;
          const type = options[Math.floor(rng() * options.length)];
          const pos = this.findSlot(team, type, rng);
          if (!pos) continue;
          if (placed >= 5 && rng() < 0.35) break;
          this.createUnit(type, team, pos.x, pos.z, { yaw: team === 'blue' ? Math.PI / 2 : -Math.PI / 2, spawnDelay: -(0.04 + placed * 0.035) }).spawnT = -0.04 - placed * 0.035;
          this.world.dust(pos.x, pos.z, 3, 0xeadbc2, 0.85);
          spent += UNITS[type].cost;
          if (type === 'king') kings++;
          placed++;
        }
      }
      audio.play('place');
      this.ui.toast('Random armies deployed — tweak them or hit Start Battle!', 'info');
    }
    this.refreshPlacementUI();
  }

  // ------------------------------------------------------------
  // Starting stages / modes
  // ------------------------------------------------------------
  placementView() {
    if (this.mode === 'sandbox') {
      return { target: new THREE.Vector3(0, 0.35, 0), yaw: 0, pitch: 0.72, dist: 21.0, fov: 38, sway: 0 };
    }
    if (this.stage && (this.stage.theme === 'market' || this.stage.theme === 'junkyard')) {
      return { target: new THREE.Vector3(-0.7, 0.85, -0.8), yaw: 0, pitch: 0.58, dist: 21.5, fov: 38, sway: 0 };
    }
    return { target: new THREE.Vector3(-1.15, 0.35, 0), yaw: 0, pitch: 0.74, dist: 19.6, fov: 38, sway: 0 };
  }

  showMenuScene() {
    this.clearBattleObjects();
    this.ui.closeModal();
    this.ui.hideHUD();
    this.ui.hideToast();
    this.phase = 'menu';
    this.mode = 'menu';
    this.stage = null;
    this.paused = false;
    this.world.setTheme('backyard');
    if (this.world.addMenuProps) this.world.addMenuProps();
    this.cameraRig.setView({ target: new THREE.Vector3(0.7, 1.28, -1.1), yaw: 0.12, pitch: 0.12, dist: 11.2, fov: 36, immediate: true, sway: 0.06 });
    // Menu tableau: a standoff between a tank and a sneaky red scrapper, with the King lurking behind.
    const lineup = [
      { type: 'scrapper', team: 'red', x: 0.85, z: 1.15, yaw: 0.95, anim: 'eat' },
      { type: 'tumbler', team: 'red', x: 2.75, z: -1.65, yaw: 0.3 },
      { type: 'tank', team: 'blue', x: 1.9, z: 0.1, yaw: -0.32 },
      { type: 'slinger', team: 'blue', x: 3.15, z: 0.95, yaw: -0.45 },
      { type: 'king', team: 'red', x: 4.05, z: -0.5, yaw: 0.14 },
    ];
    this.cameraRig.swayAmp = 0.06;
    for (const item of lineup) {
      const u = this.createUnit(item.type, item.team, item.x, item.z, { decor: true, yaw: item.yaw });
      u.visual.play(item.anim || 'idle', { fade: 0 });
      u.root.position.set(item.x, 0, item.z);
      u.root.rotation.y = item.yaw;
    }
    this.world.canvas.style.cursor = 'default';
  }

  leave() {
    this.clearBattleObjects();
    this.ui.closeModal();
    this.ui.hideHUD();
    this.ui.showBanner(null);
    this.phase = 'idle';
    this.mode = 'idle';
    this.paused = false;
    this.slowmo = 1;
    this.slowmoT = 0;
    this.world.canvas.style.cursor = 'default';
  }

  startStage(stageId) {
    const idx = STAGES.findIndex(s => s.id === stageId);
    if (idx < 0) return false;
    const stage = STAGES[idx];
    if (!isStageUnlocked(this.progress, idx)) {
      this.ui.toast('Clear the previous battle to unlock this stage!', 'warn');
      audio.play('error');
      return false;
    }
    this.clearBattleObjects();
    this.ui.closeModal();
    this.mode = 'campaign';
    this.stage = stage;
    this.stageIndex = idx;
    this.phase = 'placement';
    this.paused = false;
    this.battleSpeed = 1;
    this.slowmo = 1;
    this.slowmoT = 0;
    this.world.setTheme(stage.theme);
    this.buildZoneOverlay();
    for (const e of stage.enemy) {
      const mul = e.mul ?? stage.enemyMul;
      this.createUnit(e.type, 'red', e.x, e.z, { yaw: -Math.PI / 2, hpMul: mul, dmgMul: mul });
    }
    this.cameraRig.setView({ ...this.placementView(), immediate: true });
    this.ui.showGameplay();
    this.ui.setupStage({ mode: 'campaign', stage, stageIndex: idx, progress: this.progress });
    this.ui.setPhase('placement', { stage, mode: 'campaign' });
    this.ui.setControls({ phase: 'placement', speed: 1, muted: audio.muted, paused: false });
    this.ui.setShopVisible(true);
    this.ui.showBanner(null);
    this.refreshPlacementUI();
    this.updateTeamHud();
    audio.play('click');
    return true;
  }

  startSandbox() {
    this.clearBattleObjects();
    this.ui.closeModal();
    this.mode = 'sandbox';
    this.stage = { id: 'sandbox', number: 0, name: 'Sandbox Scrap', theme: 'park', budget: Infinity, enemyMul: 1, enemy: [], blurb: 'Unlimited budget. Build both armies and watch them go.' };
    this.stageIndex = -1;
    this.phase = 'placement';
    this.paused = false;
    this.battleSpeed = 1;
    this.slowmo = 1;
    this.slowmoT = 0;
    this.world.setTheme('park');
    this.buildZoneOverlay();
    this.cameraRig.setView({ ...this.placementView(), immediate: true });
    this.ui.showGameplay();
    this.ui.setupStage({ mode: 'sandbox', stage: this.stage, stageIndex: -1, progress: this.progress });
    this.ui.setPhase('placement', { stage: this.stage, mode: 'sandbox' });
    this.ui.setControls({ phase: 'placement', speed: 1, muted: audio.muted, paused: false });
    this.ui.setShopVisible(true);
    this.ui.showBanner(null);
    this.refreshPlacementUI();
    this.updateTeamHud();
    audio.play('click');
  }

  // ------------------------------------------------------------
  // Battle setup / reset
  // ------------------------------------------------------------
  prepareUnitForBattle(u) {
    u.x = u.homeX; u.z = u.homeZ; u.y = 0;
    u.yaw = u.homeYaw;
    u.vx = 0; u.vz = 0; u.vy = 0;
    u.hp = u.maxHp;
    u.dead = false; u.removed = false; u.alive = true;
    u.attack = null; u.target = null; u.ragdoll = 0; u.deadTime = 0;
    u.tiltX = 0; u.tiltZ = 0; u.tiltVX = 0; u.tiltVZ = 0; u.tumbleVX = 0; u.tumbleVZ = 0;
    u.flash = 0; u.moving = false; u.cheer = false;
    u.cooldown = 0.15 + Math.random() * 0.4;
    u.acquireT = Math.random() * 0.25;
    u.wobble = Math.random() * Math.PI * 2;
    u.kills = 0; u.damageDealt = 0;
    u.spawnT = 0; u.spawnDur = 0;
    u.root.visible = true;
    u.visual.rig.scale.setScalar(u.def.scale);
    u.visual.setFlash(0);
    if (u.visual.ring) { u.visual.ring.visible = true; u.visual.ring.position.y = 0.03; u.visual.ring.scale.setScalar(u.visual.ringScale); }
    u.visual.play('idle', { fade: 0.05, reset: true });
    if (u.ui) { u.ui.root.style.display = 'none'; u.ui.fill.style.width = '100%'; }
  }

  prepareUnitForPlacement(u) {
    this.prepareUnitForBattle(u);
    u.x = u.homeX; u.z = u.homeZ;
    u.yaw = u.homeYaw;
    u.spawnT = u.spawnDur;
    u.visual.rig.scale.setScalar(u.def.scale);
  }

  startBattle() {
    if (this.phase !== 'placement') return;
    const blue = this.units.filter(u => !u.decor && u.team === 'blue' && !u.removed);
    const red = this.units.filter(u => !u.decor && u.team === 'red' && !u.removed);
    if (blue.length === 0) {
      audio.play('error');
      this.ui.toast('Deploy at least one raccoon before starting the battle!', 'warn');
      this.ui.shakeStart();
      return;
    }
    if (red.length === 0) {
      audio.play('error');
      this.ui.toast('Sandbox needs at least one Red Rival for your Bandits to fight!', 'warn');
      this.ui.shakeStart();
      return;
    }
    const prevMode = this.mode;
    this.cancelSelection(true);
    this.beginBattle(prevMode);
  }

  beginBattle(mode) {
    this.mode = mode;
    this.phase = 'battle';
    this.paused = false;
    this.battleSpeed = 1;
    this.slowmo = 1;
    this.slowmoT = 0;
    this.battleElapsed = 0;
    this.pendingResult = null;
    this.result = null;
    this.nextStageId = null;
    this.resultTime = 0;
    this.clearProjectiles();
    this.disposeZoneOverlay();
    this.destroyGhost();
    this.selectedCard = null;
    this.movingUnit = null;
    this.resetPointer();

    for (const u of this.units) {
      if (!u.decor) this.prepareUnitForBattle(u);
    }
    const blue = this.units.filter(u => !u.decor && u.team === 'blue');
    const red = this.units.filter(u => !u.decor && u.team === 'red');
    this.totals = {
      blueTotal: blue.length, redTotal: red.length,
      blueHp: blue.reduce((s, u) => s + u.maxHp, 0),
      redHp: red.reduce((s, u) => s + u.maxHp, 0),
    };
    this.stats = { deployed: blue.length, kills: 0, lost: 0, damage: 0, thrown: 0 };

    this.cameraRig.setView({ target: new THREE.Vector3(0, 0.42, 0), yaw: 0, pitch: 0.62, dist: 20.8, fov: 38, sway: 0 });
    this.ui.setShopVisible(false);
    this.ui.hideToast();
    this.ui.setSelectionBar(null);
    this.ui.setPhase('battle', { stage: this.stage, mode });
    this.ui.setControls({ phase: 'battle', speed: this.battleSpeed, muted: audio.muted, paused: false });
    this.ui.setHint('They fight on their own — sit back and watch. Drag to orbit · scroll to zoom.', 'battle');
    this.ui.showBanner('FIGHT!', 'fight');
    this.updateTeamHud(true);
    audio.play('start');
    this.world.canvas.style.cursor = 'grab';
  }

  retryBattle() {
    if (!this.stage || this.units.length === 0) return;
    this.ui.closeModal();
    this.ui.showBanner(null);
    this.beginBattle(this.mode);
  }

  editArmy() {
    if (!this.stage) return;
    this.ui.closeModal();
    this.clearProjectiles();
    this.pendingResult = null;
    this.result = null;
    this.nextStageId = null;
    this.paused = false;
    this.phase = 'placement';
    this.selectedCard = null;
    this.movingUnit = null;
    this.destroyGhost();
    this.resetPointer();
    for (const u of this.units) {
      if (!u.decor) this.prepareUnitForPlacement(u);
    }
    for (const u of this.units) {
      if (!u.decor && u.ui) { u.ui.root.style.display = 'none'; }
    }
    this.buildZoneOverlay();
    this.cameraRig.setView(this.placementView());
    this.ui.showGameplay();
    this.ui.setupStage({ mode: this.mode, stage: this.stage, stageIndex: this.stageIndex, progress: this.progress });
    this.ui.setPhase('placement', { stage: this.stage, mode: this.mode });
    this.ui.setControls({ phase: 'placement', speed: 1, muted: audio.muted, paused: false });
    this.ui.setShopVisible(true);
    this.ui.showBanner(null);
    this.refreshPlacementUI();
    this.updateTeamHud(true);
    audio.play('click');
  }

  nextStage() {
    if (!this.nextStageId) return;
    const id = this.nextStageId;
    this.ui.closeModal();
    this.startStage(id);
  }

  togglePause() {
    if (this.phase !== 'battle') return;
    this.paused = !this.paused;
    if (this.paused) {
      this.ui.showPause({ mode: 'battle', stage: this.stage, canPause: true });
    } else {
      this.ui.closeModal();
    }
    this.ui.setControls({ phase: 'battle', speed: this.battleSpeed, muted: audio.muted, paused: this.paused });
    audio.play('click');
  }

  openLeaveModal() {
    if (this.phase === 'battle') {
      if (!this.paused) { this.paused = true; this.ui.setControls({ phase: 'battle', speed: this.battleSpeed, muted: audio.muted, paused: true }); }
      this.ui.showPause({ mode: 'battle', stage: this.stage, canPause: true });
    } else if (this.phase === 'placement') {
      this.ui.showPause({ mode: 'placement', stage: this.stage, canPause: false });
    }
    audio.play('click');
  }

  resumeFromModal() {
    this.paused = false;
    this.ui.closeModal();
    this.ui.setControls({ phase: this.phase, speed: this.battleSpeed, muted: audio.muted, paused: false });
    audio.play('click');
  }

  toggleSpeed() {
    if (this.phase !== 'battle') return;
    this.battleSpeed = this.battleSpeed === 1 ? 2 : 1;
    this.ui.setControls({ phase: 'battle', speed: this.battleSpeed, muted: audio.muted, paused: this.paused });
    audio.play('click');
  }

  // ------------------------------------------------------------
  // Combat simulation
  // ------------------------------------------------------------
  updateBattle(dt) {
    if (!this.paused) {
      if (this.slowmoT > 0) {
        this.slowmoT = Math.max(0, this.slowmoT - dt);
        if (this.slowmoT <= 0) this.slowmo = 1;
      }
      const scale = this.battleSpeed * (this.slowmoT > 0 ? this.slowmo : 1);
      const sdt = dt * scale;
      this.battleElapsed += sdt;
      const steps = Math.max(1, Math.ceil(sdt / 0.034));
      const h = sdt / steps;
      for (let i = 0; i < steps; i++) this.stepBattle(h);
      for (const u of this.units) {
        if (!u.decor) u.visual.update(sdt);
      }
      if (this.pendingResult) {
        this.pendingResult.timer -= dt;
        if (this.pendingResult.timer <= 0) {
          const res = this.pendingResult;
          this.pendingResult = null;
          this.finishBattle(res.outcome);
        }
      }
    }
    for (const u of this.units) {
      if (u.decor) continue;
      this.syncUnit(u, dt);
    }
    this.updateCursor();
    this.updateOverlays(dt);
    this.updateTeamHud();
  }

  stepBattle(h) {
    const pending = this.pendingResult;

    for (const u of this.units) {
      if (u.decor) continue;

      if (u.dead) {
        u.deadTime += h;
        this.deadPhysics(u, h);
        if (u.deadTime > 3.15 && !u.removed) {
          u.removed = true;
          u.root.visible = false;
          if (u.ui) u.ui.root.style.display = 'none';
        }
        continue;
      }

      u.flash = Math.max(0, u.flash - h * 6.5);
      u.cooldown = Math.max(0, u.cooldown - h);

      if (pending) {
        if (pending.winner === u.team) {
          if (!u.cheer) {
            u.cheer = true;
            u.moving = false;
            u.attack = null;
            u.visual.play('jumpLoop', { loop: true, fade: 0.12, timeScale: 1.25 });
          }
        } else {
          u.visual.play('idle', { fade: 0.14 });
        }
        this.integrateKnockback(u, h);
        this.tiltSpring(u, h);
        continue;
      }

      if (u.ragdoll > 0) {
        u.ragdoll -= h;
        this.ragdollPhysics(u, h);
        if (u.ragdoll <= 0) {
          u.ragdoll = 0;
          u.tumbleVX = 0; u.tumbleVZ = 0;
          u.visual.play('idle', { fade: 0.14 });
        }
        continue;
      }

      if (u.attack) {
        this.advanceAttack(u, h);
        this.integrateKnockback(u, h);
        this.tiltSpring(u, h);
        continue;
      }

      // Acquire target
      u.acquireT -= h;
      if (!u.target || u.target.dead || u.target.removed || u.acquireT <= 0) {
        u.target = this.findTarget(u);
        u.acquireT = 0.3 + Math.random() * 0.2;
      }
      const t = u.target;
      if (t) {
        const dx = t.x - u.x, dz = t.z - u.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const def = u.def;
        let attacked = false;
        if (u.cooldown <= 0) {
          if (def.ranged) {
            if (dist <= def.range && dist >= 1.0) { this.startAttack(u, t); attacked = true; }
          } else if (dist <= def.range + t.radius + 0.08) {
            this.startAttack(u, t); attacked = true;
          }
        }
        if (!attacked) this.moveAI(u, t, dx, dz, dist, h);
      } else {
        u.moving = false;
      }
      this.integrateKnockback(u, h);
      this.tiltSpring(u, h);
    }

    // Soft separation so units don't stack on top of each other
    const alive = this.units.filter(u => !u.decor && !u.dead && !u.removed && u.ragdoll <= 0);
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j];
        let dx = b.x - a.x, dz = b.z - a.z;
        let d = Math.hypot(dx, dz);
        const minD = (a.radius + b.radius) * 0.95;
        if (d >= minD) continue;
        if (d < 0.0001) { dx = Math.random() - 0.5; dz = Math.random() - 0.5; d = Math.hypot(dx, dz) || 0.001; }
        const push = (minD - d) * 0.5;
        const nx = dx / d, nz = dz / d;
        const wa = b.mass / (a.mass + b.mass), wb = a.mass / (a.mass + b.mass);
        a.x -= nx * push * wa * 2; a.z -= nz * push * wa * 2;
        b.x += nx * push * wb * 2; b.z += nz * push * wb * 2;
        a.x = clamp(a.x, ARENA.xMin, ARENA.xMax); a.z = clamp(a.z, ARENA.zMin, ARENA.zMax);
        b.x = clamp(b.x, ARENA.xMin, ARENA.xMax); b.z = clamp(b.z, ARENA.zMin, ARENA.zMax);
      }
    }

    this.updateProjectiles(h);

    if (!this.pendingResult) {
      const blueAlive = this.units.filter(u => !u.decor && u.team === 'blue' && !u.dead && !u.removed).length;
      const redAlive = this.units.filter(u => !u.decor && u.team === 'red' && !u.dead && !u.removed).length;
      if (blueAlive === 0 || redAlive === 0) {
        let outcome, winner;
        if (blueAlive > 0 && redAlive === 0) { outcome = 'win'; winner = 'blue'; }
        else if (redAlive > 0 && blueAlive === 0) { outcome = 'lose'; winner = 'red'; }
        else { outcome = 'draw'; winner = null; }
        this.pendingResult = { outcome, winner, timer: 1.85 };
        this.slowmo = 0.35;
        this.slowmoT = 0.9;
        this.clearProjectiles();
      }
    }
  }

  findTarget(u) {
    let best = null, bestScore = Infinity;
    for (const v of this.units) {
      if (v.decor || v.team === u.team || v.dead || v.removed) continue;
      const dx = v.x - u.x, dz = v.z - u.z;
      const d = dx * dx + dz * dz;
      if (d < bestScore) { bestScore = d; best = v; }
    }
    return best;
  }

  startAttack(u, target) {
    const def = u.def;
    const dx = target.x - u.x, dz = target.z - u.z;
    u.yaw = Math.atan2(dx, dz);
    u.moving = false;
    const total = def.windup + def.recover + 0.06;
    const speed = clamp(HL / total, 0.65, 2.6);
    u.attack = { t: 0, windup: def.windup, recover: def.recover, hitDone: false, target, tx: target.x, tz: target.z, speed };
    u.cooldown = def.cooldown;
    u.visual.play('headbutt', { loop: false, clamp: true, reset: true, fade: 0.05, timeScale: speed });
  }

  advanceAttack(u, h) {
    const a = u.attack;
    a.t += h;
    if (a.target && !a.target.dead && !a.target.removed) {
      a.tx = a.target.x + a.target.vx * 0.18;
      a.tz = a.target.z + a.target.vz * 0.18;
    }
    if (!a.hitDone && a.t >= a.windup) {
      a.hitDone = true;
      if (u.def.ranged) this.throwProjectile(u);
      else this.meleeHit(u);
    }
    if (a.t >= a.windup + a.recover + 0.06) {
      u.attack = null;
      u.visual.play('idle', { fade: 0.14 });
    }
  }

  moveAI(u, target, dx, dz, dist, h) {
    const def = u.def;
    let mx = 0, mz = 0, speed = def.speed;
    let faceX = dx, faceZ = dz;
    if (u.y > 0.08) {
      // airborne: no steering
      u.moving = false;
      return;
    }
    if (def.ranged) {
      if (dist > def.range * 0.82) {
        mx = dx / dist; mz = dz / dist;
      } else if (dist < def.minRange) {
        mx = -dx / dist; mz = -dz / dist;
        speed *= 0.9;
        faceX = -dx; faceZ = -dz;
      } else {
        u.moving = false;
      }
    } else {
      const reach = def.range + target.radius;
      if (dist > reach * 0.9) {
        mx = dx / dist; mz = dz / dist;
      } else {
        u.moving = false;
      }
    }
    if (mx !== 0 || mz !== 0) {
      // Gentle wobble so runs curve a little instead of laser-locking.
      const wob = Math.sin(this.battleElapsed * 2.3 + u.wobble) * 0.22;
      const px = -mz, pz = mx;
      u.x += (mx + px * wob) * speed * h;
      u.z += (mz + pz * wob) * speed * h;
      u.x = clamp(u.x, ARENA.xMin, ARENA.xMax);
      u.z = clamp(u.z, ARENA.zMin, ARENA.zMax);
      u.moving = true;
      const desired = Math.atan2(mx, mz);
      u.yaw += angleDelta(u.yaw, desired) * (1 - Math.exp(-11 * h));
      const runSpeed = clamp(speed / 3.1, 0.8, 1.45);
      u.visual.play('run', { fade: 0.14, timeScale: runSpeed });
    } else {
      u.moving = false;
      const desired = Math.atan2(faceX, faceZ);
      u.yaw += angleDelta(u.yaw, desired) * (1 - Math.exp(-11 * h));
      u.visual.play('idle', { fade: 0.16 });
    }
  }

  integrateKnockback(u, h) {
    // horizontal knockback
    const grounded = u.y <= 0.001;
    const decay = Math.exp(-(grounded ? 5.2 : 1.9) * h);
    u.x += u.vx * h;
    u.z += u.vz * h;
    u.vx *= decay; u.vz *= decay;
    // vertical
    if (u.y > 0 || u.vy > 0) {
      u.y += u.vy * h;
      u.vy -= 27 * h;
      if (u.y <= 0) {
        u.y = 0;
        if (u.vy < -3.6) {
          u.vy = -u.vy * 0.33;
          if (Math.abs(u.vy) > 1.6) {
            audio.play('bounce');
            this.world.dust(u.x, u.z, 2, 0xeadbc2, 0.7);
            const kick = Math.min(3, Math.abs(u.vy));
            u.tiltVX += (Math.random() - 0.5) * kick;
            u.tiltVZ += (Math.random() - 0.5) * kick;
          } else { u.vy = 0; }
        } else { u.vy = 0; }
      }
    }
    u.x = clamp(u.x, ARENA.xMin, ARENA.xMax);
    u.z = clamp(u.z, ARENA.zMin, ARENA.zMax);
  }

  tiltSpring(u, h) {
    const k = 90, d = 11;
    u.tiltVX += (-k * u.tiltX - d * u.tiltVX) * h;
    u.tiltVZ += (-k * u.tiltZ - d * u.tiltVZ) * h;
    u.tiltX = clamp(u.tiltX + u.tiltVX * h, -0.62, 0.62);
    u.tiltZ = clamp(u.tiltZ + u.tiltVZ * h, -0.62, 0.62);
  }

  ragdollPhysics(u, h) {
    u.x += u.vx * h; u.z += u.vz * h;
    const grounded = u.y <= 0.001;
    const decay = Math.exp(-(grounded ? 4.2 : 1.6) * h);
    u.vx *= decay; u.vz *= decay;
    if (u.y > 0 || u.vy > 0) {
      u.y += u.vy * h; u.vy -= 27 * h;
      if (u.y <= 0) {
        u.y = 0;
        if (u.vy < -3.2) {
          u.vy = -u.vy * 0.34;
          audio.play('bounce');
          this.world.dust(u.x, u.z, 2, 0xeadbc2, 0.7);
          u.tumbleVX *= 0.6; u.tumbleVZ *= 0.6;
        } else { u.vy = 0; }
      }
    }
    const spinDamp = grounded ? Math.exp(-4.5 * h) : Math.exp(-0.7 * h);
    u.tumbleVX *= spinDamp; u.tumbleVZ *= spinDamp;
    u.tiltX = clamp(u.tiltX + u.tumbleVX * h, -6.6, 6.6);
    u.tiltZ = clamp(u.tiltZ + u.tumbleVZ * h, -6.6, 6.6);
    // hand off to spring-friendly range as the ragdoll timer runs out
    if (u.ragdoll <= 0.22) {
      u.tiltX = clamp(u.tiltX, -0.55, 0.55);
      u.tiltZ = clamp(u.tiltZ, -0.55, 0.55);
    }
    u.x = clamp(u.x, ARENA.xMin, ARENA.xMax);
    u.z = clamp(u.z, ARENA.zMin, ARENA.zMax);
  }

  deadPhysics(u, h) {
    u.x += u.vx * h; u.z += u.vz * h;
    const grounded = u.y <= 0.001;
    const decay = Math.exp(-(grounded ? 5.5 : 1.4) * h);
    u.vx *= decay; u.vz *= decay;
    if (u.y > 0 || u.vy > 0) {
      u.y += u.vy * h; u.vy -= 27 * h;
      if (u.y <= 0) {
        u.y = 0;
        if (u.vy < -3.2) {
          u.vy = -u.vy * 0.32;
          if (Math.abs(u.vy) > 1.6) {
            audio.play('bounce');
            this.world.dust(u.x, u.z, 2, 0xeadbc2, 0.8);
          } else u.vy = 0;
        } else u.vy = 0;
      }
    }
    const spinDamp = grounded ? Math.exp(-4.8 * h) : Math.exp(-0.5 * h);
    u.tumbleVX *= spinDamp; u.tumbleVZ *= spinDamp;
    u.tiltX += u.tumbleVX * h;
    u.tiltZ += u.tumbleVZ * h;
    u.x = clamp(u.x, ARENA.xMin, ARENA.xMax);
    u.z = clamp(u.z, ARENA.zMin, ARENA.zMax);
  }

  meleeHit(u) {
    const def = u.def;
    const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
    const fullCircle = def.arc >= Math.PI * 0.95;
    const cands = [];
    for (const v of this.units) {
      if (v.decor || v.team === u.team || v.dead || v.removed) continue;
      const dx = v.x - u.x, dz = v.z - u.z;
      const d = Math.hypot(dx, dz);
      if (d > def.range + v.radius + 0.32) continue;
      if (!fullCircle) {
        const dot = d > 0.001 ? (dx * fx + dz * fz) / d : 1;
        if (dot < Math.cos(def.arc)) continue;
      }
      cands.push({ v, d, nx: d > 0.001 ? dx / d : fx, nz: d > 0.001 ? dz / d : fz });
    }
    cands.sort((a, b) => a.d - b.d);
    const picked = cands.slice(0, def.maxTargets);
    if (!picked.length) {
      audio.play('whiff');
      return;
    }
    for (const c of picked) {
      const dmg = def.damage * u.dmgMul;
      this.applyHit(c.v, u, dmg, c.nx, c.nz, def.knockback, { lift: 1.0 + def.knockback * 0.34 });
    }
    const first = picked[0];
    const hx = fullCircle ? u.x : u.x + first.nx * Math.min(1.0, first.d * 0.55);
    const hz = fullCircle ? u.z : u.z + first.nz * Math.min(1.0, first.d * 0.55);
    const hy = 0.72 * u.def.scale + 0.25;
    const heavy = def.knockback >= 6;
    this.world.stars(hx, hy, hz, heavy ? 6 : 4, 0xffe066, heavy ? 1.1 : 0.8);
    if (heavy) {
      this.world.shockwave(hx, hz, 0xfff0a0, 1.5, 0.34);
      if (picked.length > 1) this.floatTextAt(u.x, hy + 0.9, u.z, 'SWEEP!', 'comic small');
    }
  }

  applyHit(v, attacker, dmg, nx, nz, kb, opts = {}) {
    if (!v || v.dead || v.removed) return;
    dmg *= opts.dmgMul ?? 1;
    v.hp -= dmg;
    v.flash = 1;
    if (attacker) {
      attacker.damageDealt += dmg;
      if (attacker.team === 'blue') this.stats.damage += dmg;
    }
    const resist = v.def.knockResist;
    const sqrtR = Math.sqrt(resist);
    const push = kb * (0.28 + 0.62 * resist);
    v.vx += nx * push;
    v.vz += nz * push;
    const lift = (opts.lift ?? (1.0 + kb * 0.32)) * sqrtR;
    v.vy = Math.max(v.vy, lift);

    const sinY = Math.sin(v.yaw), cosY = Math.cos(v.yaw);
    const localX = nx * cosY - nz * sinY;
    const localZ = nx * sinY + nz * cosY;
    const heavy = kb >= 6 && !opts.soft;
    v.tiltVX -= localZ * kb * (heavy ? 0.95 : 0.5) * sqrtR;
    v.tiltVZ += localX * kb * (heavy ? 0.95 : 0.5) * sqrtR;

    const hy = v.y + 0.74 * v.def.scale + 0.22;

    if (heavy) {
      audio.play('heavy');
      this.world.fur(v.x, hy, v.z, 3);
      this.world.stars(v.x, hy, v.z, 7, 0xffd447, 1.0);
      this.world.shockwave(v.x, v.z, 0xfff0a0, 1.6, 0.36);
      this.cameraRig.addShake(0.26);
      if (!opts.noComic) this.floatTextAt(v.x, hy + 0.65, v.z, COMIC_WORDS[Math.floor(Math.random() * COMIC_WORDS.length)], 'comic');
    } else {
      audio.play('hit');
      this.world.stars(v.x, hy, v.z, 3, 0xffe9a0, 0.7);
      this.cameraRig.addShake(0.07);
    }
    if (Math.random() < 0.22) audio.play('squeak');
    this.floatTextAt(v.x, hy + (heavy && !opts.noComic ? 0.28 : 0.5), v.z, `-${Math.round(dmg)}`, 'dmg');

    if (v.hp <= 0) {
      this.killUnit(v, attacker, nx, nz, kb, opts);
      return;
    }

    if (!opts.noRagdoll && kb * resist >= 4.5) {
      v.ragdoll = Math.max(v.ragdoll, 0.32 + kb * resist * 0.06);
      const spin = 3.2 + kb * 0.36;
      v.tumbleVX = -localZ * spin + (Math.random() - 0.5) * 3;
      v.tumbleVZ = localX * spin + (Math.random() - 0.5) * 3;
      v.attack = null;
      v.target = null;
      v.moving = false;
    }
  }

  killUnit(v, attacker, nx, nz, kb, opts = {}) {
    if (v.dead) return;
    v.hp = 0;
    v.dead = true;
    v.alive = false;
    v.deadTime = 0;
    v.attack = null;
    v.target = null;
    v.moving = false;
    v.ragdoll = 0;
    v.cheer = false;
    const resist = v.def.knockResist;
    const sqrtR = Math.sqrt(resist);
    v.vx += nx * kb * 0.45 * (0.35 + resist);
    v.vz += nz * kb * 0.45 * (0.35 + resist);
    v.vy = Math.max(v.vy, (3.6 + kb * 0.22) * sqrtR + 0.6);
    const sinY = Math.sin(v.yaw), cosY = Math.cos(v.yaw);
    const localX = nx * cosY - nz * sinY;
    const localZ = nx * sinY + nz * cosY;
    v.tumbleVX = -localZ * (5 + kb * 0.32) + (Math.random() - 0.5) * 4;
    v.tumbleVZ = localX * (5 + kb * 0.32) + (Math.random() - 0.5) * 4;
    v.visual.play('death', { loop: false, clamp: true, reset: true, fade: 0.06, timeScale: 1.0 });
    if (v.visual.ring) v.visual.ring.visible = false;
    if (v.ui) v.ui.root.style.display = 'none';

    if (attacker && attacker.team === 'blue' && v.team === 'red') this.stats.kills++;
    if (v.team === 'blue') this.stats.lost++;

    const hy = v.y + 0.72 * v.def.scale + 0.3;
    this.floatTextAt(v.x, hy + 0.55, v.z, 'KO!', 'ko');
    audio.play('ko');
    this.world.stars(v.x, hy, v.z, 9, 0xffd447, 1.2);
    this.world.fur(v.x, hy, v.z, 5);
    this.world.shockwave(v.x, v.z, 0xffe066, 2.3, 0.46);
    this.cameraRig.addShake(0.34);
  }

  throwProjectile(u) {
    const def = u.def;
    const pr = def.projectile;
    const a = u.attack;
    let tx = a ? a.tx : u.x + Math.sin(u.yaw) * 5;
    let tz = a ? a.tz : u.z + Math.cos(u.yaw) * 5;
    const tgt = a?.target;
    const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
    const sx = u.x + fx * 0.55 * def.scale;
    const sz = u.z + fz * 0.55 * def.scale;
    const sy = u.y + 0.98 * def.scale + 0.15;
    let dx = tx - sx, dz = tz - sz;
    let dist = Math.hypot(dx, dz);
    if (dist < 1.2) { dx = fx * 3; dz = fz * 3; dist = 3; }
    const T = clamp(dist / pr.flightSpeed, 0.42, 0.95);
    const g = pr.gravity;
    const endY = 0.55;
    const vx = dx / T;
    const vz = dz / T;
    const vy = (endY - sy + 0.5 * g * T * T) / T;
    const mesh = makeCanMesh();
    mesh.position.set(sx, sy, sz);
    this.scene.add(mesh);
    this.projectiles.push({
      x: sx, y: sy, z: sz, vx, vy, vz, g,
      team: u.team, owner: u, dmg: def.damage * u.dmgMul, knockback: def.knockback,
      splash: pr.splash, t: 0, life: T + 1.2, mesh,
      spinX: 7 + Math.random() * 4, spinZ: 5 + Math.random() * 3,
    });
    this.stats.thrown++;
    audio.play('throw');
  }

  updateProjectiles(h) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += h;
      p.vy -= p.g * h;
      p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.x += p.spinX * h;
      p.mesh.rotation.z += p.spinZ * h;

      let hit = null;
      if (p.t > 0.12) {
        for (const v of this.units) {
          if (v.decor || v.team === p.team || v.dead || v.removed) continue;
          const d = Math.hypot(v.x - p.x, v.z - p.z);
          const topY = v.def.scale * 1.45 + 0.3;
          if (d < v.radius + 0.42 && p.y <= topY && p.y > -0.2) { hit = v; break; }
        }
      }
      const groundHit = p.y <= 0.12;
      const expired = p.t > p.life;
      if (!hit && !groundHit && !expired) continue;

      // remove projectile
      this.scene.remove(p.mesh);
      this.projectiles.splice(i, 1);
      if (expired && !hit && !groundHit) continue;

      const ix = p.x, iz = p.z;
      let any = false;
      for (const v of this.units) {
        if (v.decor || v.team === p.team || v.dead || v.removed) continue;
        const dx = v.x - ix, dz = v.z - iz;
        const d = Math.hypot(dx, dz);
        const nx = d > 0.001 ? dx / d : 0.2, nz = d > 0.001 ? dz / d : 0.98;
        if (v === hit) {
          this.applyHit(v, p.owner, p.dmg, nx, nz, p.knockback, { lift: 1.3 + p.knockback * 0.3, soft: true });
          any = true;
        } else if (d <= p.splash + v.radius) {
          this.applyHit(v, p.owner, p.dmg * 0.55, nx, nz, p.knockback * 0.65, { lift: 1.0, soft: true, noRagdoll: true, noComic: true });
          any = true;
        }
      }
      audio.play('splat');
      this.world.dust(ix, iz, 5, 0xdad2c4, 1.1);
      this.world.stars(ix, Math.max(0.45, p.y), iz, 4, 0xffd447, 0.7);
      this.world.shockwave(ix, iz, 0xffb703, 1.5, 0.32);
      this.cameraRig.addShake(0.09);
      if (hit || any) this.floatTextAt(ix, Math.max(1.0, p.y + 0.3), iz, hit ? 'SPLAT!' : 'BONK!', 'comic small');
    }
  }

  finishBattle(outcome) {
    this.phase = 'result';
    this.paused = false;
    this.resultTime = 0;
    this.ui.showBanner(null);
    this.ui.setControls({ phase: 'result', speed: this.battleSpeed, muted: audio.muted, paused: false });
    this.ui.setHint('', 'hidden');
    let newlyUnlocked = null;
    let nextStage = null;
    if (outcome === 'win') {
      audio.play('victory');
      this.world.confetti();
      if (this.mode === 'campaign' && this.stage) {
        const res = completeStage(this.progress, this.stage);
        newlyUnlocked = res.newlyUnlocked;
        nextStage = getNextStage(this.stage.id);
        if (newlyUnlocked) setTimeout(() => audio.play('unlock'), 550);
      }
    } else if (outcome === 'lose') {
      audio.play('defeat');
    } else {
      audio.play('defeat');
    }
    this.nextStageId = nextStage ? nextStage.id : null;
    const blueAlive = this.aliveUnits('blue');
    const survivors = blueAlive.length;
    const stats = {
      time: this.battleElapsed,
      deployed: this.stats.deployed,
      kills: this.stats.kills,
      lost: this.stats.lost,
      damage: Math.round(this.stats.damage),
      survivors,
    };
    if (outcome === 'win') {
      this.cameraRig.setView({ target: new THREE.Vector3(0, 0.55, 0), yaw: 0.07, pitch: 0.58, dist: 19.4, fov: 38, sway: 0.04 });
    } else {
      this.cameraRig.setView({ target: new THREE.Vector3(0, 0.45, 0), yaw: -0.04, pitch: 0.6, dist: 20.2, fov: 38, sway: 0.02 });
    }
    this.ui.showResult({
      outcome, mode: this.mode, stage: this.stage, stats,
      newlyUnlocked, nextStage, isLast: !nextStage && this.mode === 'campaign',
      progress: this.progress,
    });
    this.updateOverlays(0);
  }

  updateResult(dt) {
    this.resultTime += dt;
    for (const u of this.units) {
      if (!u.decor) u.visual.update(dt);
    }
    for (const u of this.units) {
      if (!u.decor) this.syncUnit(u, dt);
    }
    this.updateOverlays(dt);
    this.updateTeamHud();
    this.world.canvas.style.cursor = 'default';
  }

  // ------------------------------------------------------------
  // Visual sync + HUD overlays
  // ------------------------------------------------------------
  syncUnit(u, dt) {
    const v = u.visual;
    u.root.position.set(u.x, u.y, u.z);
    u.root.rotation.y = u.yaw;
    v.rig.rotation.x = u.tiltX;
    v.rig.rotation.z = u.tiltZ;

    let k = 1;
    if (u.spawnDur > 0) {
      if (u.spawnT < 0) k = 0.001;
      else if (u.spawnT < u.spawnDur) {
        const t = clamp(u.spawnT / u.spawnDur, 0, 1);
        k = Math.max(0.001, easeOutBack(t));
      }
    }
    if (u.dead) {
      const sink = clamp((u.deadTime - 2.6) / 0.55, 0, 1);
      k *= Math.max(0, 1 - sink);
    }
    v.rig.scale.setScalar(Math.max(0.001, u.def.scale * k));
    v.setFlash(u.flash);
    if (v.ring) {
      if (!u.dead && !u.removed) {
        v.ring.visible = true;
        v.ring.position.y = 0.03 - u.y;
      } else {
        v.ring.visible = false;
      }
    }
  }

  updateOverlays(dt) {
    const layer = this.ui.unitLayer;
    const w = window.innerWidth;
    const inGame = this.phase === 'battle' || this.phase === 'result';
    if (!inGame) return;
    for (const u of this.units) {
      if (u.decor || !u.ui) continue;
      const bar = u.ui.root;
      const show = !u.dead && !u.removed && u.hp < u.maxHp - 0.5 && u.hp > 0;
      if (!show) {
        if (bar.style.display !== 'none') bar.style.display = 'none';
        continue;
      }
      const p = this.world.project({ x: u.x, y: u.y + u.def.scale * 1.62 + 0.18, z: u.z });
      if (!p.visible) {
        if (bar.style.display !== 'none') bar.style.display = 'none';
        continue;
      }
      bar.style.display = 'block';
      bar.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      const pct = clamp(u.hp / u.maxHp, 0, 1) * 100;
      u.ui.fill.style.width = `${pct.toFixed(1)}%`;
    }
    if (layer) {
      // keep layer sized implicitly via inset:0
    }
  }

  floatTextAt(wx, wy, wz, text, cls = 'dmg') {
    const p = this.world.project({ x: wx, y: wy, z: wz });
    if (!p.visible) return;
    this.ui.floatText(p.x + (Math.random() - 0.5) * 18, p.y, text, cls);
  }

  updateTeamHud(force = false) {
    if (this.phase !== 'placement' && this.phase !== 'battle' && this.phase !== 'result') return;
    const blueAll = this.units.filter(u => !u.decor && u.team === 'blue' && !u.removed);
    const redAll = this.units.filter(u => !u.decor && u.team === 'red' && !u.removed);
    const blueAlive = blueAll.filter(u => !u.dead).length;
    const redAlive = redAll.filter(u => !u.dead).length;
    let blueHp = 1, redHp = 1;
    if (this.totals && (this.phase === 'battle' || this.phase === 'result')) {
      const bSum = blueAll.reduce((s, u) => s + (u.dead ? 0 : Math.max(0, u.hp)), 0);
      const rSum = redAll.reduce((s, u) => s + (u.dead ? 0 : Math.max(0, u.hp)), 0);
      blueHp = this.totals.blueHp > 0 ? bSum / this.totals.blueHp : 0;
      redHp = this.totals.redHp > 0 ? rSum / this.totals.redHp : 0;
    } else {
      blueHp = blueAlive > 0 ? 1 : 0;
      redHp = redAlive > 0 ? 1 : 0;
    }
    this.ui.updateTeam('blue', {
      alive: blueAlive,
      total: this.totals?.blueTotal ?? blueAll.length,
      hpFrac: clamp(blueHp, 0, 1),
      active: blueAlive > 0,
    }, force);
    this.ui.updateTeam('red', {
      alive: redAlive,
      total: this.totals?.redTotal ?? redAll.length,
      hpFrac: clamp(redHp, 0, 1),
      active: redAlive > 0,
    }, force);
  }

  // ------------------------------------------------------------
  // Main per-frame update
  // ------------------------------------------------------------
  update(dtRaw, time) {
    this.realTime = time;
    const dt = Math.min(dtRaw, 0.05);
    if (this.phase === 'menu') {
      for (const u of this.units) {
        if (u.decor) {
          u.visual.update(dt);
          // subtle idle breathing sway
          u.visual.rig.rotation.z = Math.sin(time * 0.9 + u.uid) * 0.012;
        }
      }
    } else if (this.phase === 'placement') {
      this.updatePlacement(dt);
      this.updateOverlays(dt);
    } else if (this.phase === 'battle') {
      this.updateBattle(dt);
    } else if (this.phase === 'result') {
      this.updateResult(dt);
    }
  }
}
