// Game data: units, stages, themes, persistence.

export const TEAMS = {
  blue: {
    id: 'blue', name: 'Blue Bandits', short: 'Bandits',
    color: 0x3b82f6, css: '#3b82f6', light: '#bfdbfe', dark: '#1d4ed8',
    scarf: '#2f7df6', bib: '#1d4ed8',
  },
  red: {
    id: 'red', name: 'Red Rivals', short: 'Rivals',
    color: 0xef4444, css: '#ef4444', light: '#fecaca', dark: '#b91c1c',
    scarf: '#f04848', bib: '#b91c1c',
  },
};

export const UNIT_ORDER = ['scrapper', 'bruiser', 'slinger', 'tumbler', 'tank', 'king'];
export const CAMPAIGN_UNITS = ['scrapper', 'bruiser', 'slinger', 'tumbler', 'tank'];

export const UNITS = {
  scrapper: {
    id: 'scrapper', name: 'Scrapper', tag: 'Featherweight', cost: 50,
    hp: 85, damage: 13, cooldown: 0.78, windup: 0.20, recover: 0.22,
    knockback: 3.4, speed: 3.6, range: 1.3, arc: 1.15, maxTargets: 1,
    mass: 1.0, knockResist: 1.0, radius: 0.60, scale: 0.70,
    unlockStage: 0,
    blurb: 'Fast, fearless, and made mostly of elbows. Strength in numbers.',
    trait: 'Quick jabs',
  },
  bruiser: {
    id: 'bruiser', name: 'Bruiser', tag: 'Heavy Hitter', cost: 100,
    hp: 185, damage: 25, cooldown: 1.35, windup: 0.34, recover: 0.34,
    knockback: 8.5, speed: 2.5, range: 1.5, arc: 1.05, maxTargets: 2,
    mass: 1.9, knockResist: 0.72, radius: 0.72, scale: 0.86,
    unlockStage: 0,
    blurb: 'Slow, grumpy, and swings a plank like it owes him money.',
    trait: 'Huge knockback',
  },
  slinger: {
    id: 'slinger', name: 'Slinger', tag: 'Ranged', cost: 110,
    hp: 75, damage: 19, cooldown: 1.55, windup: 0.36, recover: 0.28,
    knockback: 3.6, speed: 2.75, range: 9.0, minRange: 2.3,
    mass: 1.0, knockResist: 1.0, radius: 0.60, scale: 0.70,
    ranged: true, projectile: { splash: 1.7, gravity: 20, flightSpeed: 11 },
    unlockStage: 1,
    blurb: 'Lobs dented cans from the back row. Splash damage, soggy aim.',
    trait: 'Splash damage',
  },
  tumbler: {
    id: 'tumbler', name: 'Tumbler', tag: 'Whirlwind', cost: 120,
    hp: 125, damage: 11, cooldown: 0.36, windup: 0.08, recover: 0.10,
    knockback: 2.2, speed: 4.0, range: 1.35, arc: Math.PI, maxTargets: 4,
    mass: 1.1, knockResist: 0.95, radius: 0.60, scale: 0.74,
    unlockStage: 2,
    blurb: 'A hard-hatted tiny tornado. Spins through crowds faster than they can blink.',
    trait: 'Rapid 360° spins',
  },
  tank: {
    id: 'tank', name: 'Trash Tank', tag: 'Juggernaut', cost: 180,
    hp: 400, damage: 29, cooldown: 1.85, windup: 0.44, recover: 0.45,
    knockback: 9.5, speed: 1.65, range: 1.7, arc: 1.2, maxTargets: 3,
    mass: 3.2, knockResist: 0.45, radius: 0.86, scale: 1.0,
    unlockStage: 3,
    blurb: 'A walking dumpster with a saucepan helmet. Barely notices being hit.',
    trait: 'Armoured bruiser',
  },
  king: {
    id: 'king', name: 'Trash King', tag: 'Boss', cost: 300,
    hp: 780, damage: 38, cooldown: 1.55, windup: 0.38, recover: 0.42,
    knockback: 11, speed: 1.95, range: 2.2, arc: Math.PI, maxTargets: 6,
    mass: 4.2, knockResist: 0.35, radius: 0.95, scale: 1.12,
    unlockStage: null, boss: true,
    blurb: 'Ruler of the dump. Ground-slams everything nearby. Sandbox only.',
    trait: 'Ground-slam AoE',
  },
};

// Each stage lists exact enemy deployment spots on the right half.
export const STAGES = [
  {
    id: 'backyard', number: 1, name: 'Backyard Bust-up', theme: 'backyard', budget: 150,
    enemyMul: 1.0, unlock: 'slinger',
    blurb: 'Three bin-raiders are on your turf. Put a Bruiser up front to soak the scrappy rush, then clean up.',
    enemy: [
      { type: 'scrapper', x: 3.0, z: -2.0 },
      { type: 'scrapper', x: 3.2, z: 0.2 },
      { type: 'scrapper', x: 3.0, z: 2.2 },
    ],
  },
  {
    id: 'alley', number: 2, name: 'Dumpster Dash', theme: 'alley', budget: 310,
    enemyMul: 1.0, unlock: 'tumbler',
    blurb: 'Their Slinger hides in the back while a Bruiser holds the alley. Match their muscle and make your own range count.',
    enemy: [
      { type: 'bruiser', x: 3.3, z: 0.3 },
      { type: 'scrapper', x: 2.9, z: -2.0 },
      { type: 'scrapper', x: 2.9, z: 2.5 },
      { type: 'slinger', x: 7.3, z: 0.2 },
    ],
  },
  {
    id: 'park', number: 3, name: 'Park Pandemonium', theme: 'park', budget: 340,
    enemyMul: 0.95, unlock: 'tank',
    blurb: 'Six rowdy rivals, including a whirling Tumbler and a Slinger in back. Spread your line so the Tumbler can’t shred a clump.',
    enemy: [
      { type: 'tumbler', x: 3.0, z: -1.7 },
      { type: 'scrapper', x: 2.8, z: 0.2 },
      { type: 'scrapper', x: 3.0, z: 2.2 },
      { type: 'scrapper', x: 4.8, z: -2.2 },
      { type: 'scrapper', x: 4.8, z: 2.2 },
      { type: 'slinger', x: 7.3, z: 0.6 },
    ],
  },
  {
    id: 'plant', number: 4, name: 'Recycling Rumble', theme: 'plant', budget: 420,
    enemyMul: 0.96, unlock: null,
    blurb: 'Their Tank is a walking wall and hammers bounce right off it. Anchor with a Tank of your own and add Slinger fire to crack the line.',
    enemy: [
      { type: 'tank', x: 2.7, z: -0.6 },
      { type: 'scrapper', x: 2.9, z: 1.7 },
      { type: 'scrapper', x: 2.7, z: 3.5 },
      { type: 'bruiser', x: 4.6, z: 1.4 },
      { type: 'slinger', x: 7.3, z: -1.6 },
    ],
  },
  {
    id: 'market', number: 5, name: 'Moonlight Market', theme: 'market', budget: 520,
    enemyMul: 1.0, unlock: null,
    blurb: 'The Rivals are armored and packed tight. Hold the middle with Tanks, then rain Slinger splash on the crowd.',
    enemy: [
      { type: 'tank', x: 2.7, z: 0.0 },
      { type: 'bruiser', x: 4.2, z: -2.1 },
      { type: 'bruiser', x: 4.2, z: 2.2 },
      { type: 'tumbler', x: 3.0, z: 3.2 },
      { type: 'slinger', x: 7.4, z: 0.2 },
    ],
  },
  {
    id: 'junkyard', number: 6, name: 'King of the Dump', theme: 'junkyard', budget: 720,
    enemyMul: 0.92, unlock: null,
    blurb: 'The Trash King’s ground slam launches lightweights sky-high. Brace with Tanks and Bruisers, and let Slingers chip him down — Auto-Fill won’t cut it.',
    enemy: [
      { type: 'king', x: 3.0, z: 0.0, mul: 0.60 },
      { type: 'tank', x: 5.2, z: -2.4 },
      { type: 'scrapper', x: 2.6, z: 2.3 },
      { type: 'scrapper', x: 2.8, z: -2.5 },
      { type: 'tumbler', x: 5.0, z: 2.5 },
      { type: 'slinger', x: 7.7, z: 0.2 },
    ],
  },
];

export const THEMES = {
  backyard: {
    name: 'Backyard', skyTop: '#2f8fe6', skyBottom: '#bfe4fb',
    fog: '#d7e9f0', ground: '#70b94d', patch: '#7ac255', dirt: '#946640',
    rock: '#766b63', rockDark: '#5b524c',
    hemiSky: '#eaf6ff', hemiGround: '#6a8a50', hemiIntensity: 1.0,
    sun: '#fff2d2', sunIntensity: 2.6, sunPos: [9, 16, 7], exposure: 0.98,
    clouds: true, stars: false, night: false,
    leaf: ['#4f9d4f', '#69b35c', '#3f8b46'], trunk: '#7a5236',
    accent: '#ffb703', signBg: '#fff1d0', signFg: '#3a2a20',
  },
  alley: {
    name: 'Dumpster Alley', skyTop: '#5e57ad', skyBottom: '#ffb07a',
    fog: '#e7a98c', ground: '#73777e', patch: '#7b7f86', dirt: '#5a4c46',
    rock: '#5b5560', rockDark: '#45404c',
    hemiSky: '#ffd9c0', hemiGround: '#4a4658', hemiIntensity: 0.92,
    sun: '#ffc78a', sunIntensity: 2.6, sunPos: [-9, 12, 8], exposure: 1.02,
    clouds: true, stars: false, night: false,
    leaf: ['#4f7a5b', '#5f8a62', '#3f6a55'], trunk: '#5f4334',
    accent: '#ff8c42', signBg: '#ffe3c2', signFg: '#4a2a1f',
  },
  park: {
    name: 'Riverside Park', skyTop: '#3f9ee6', skyBottom: '#c9ecff',
    fog: '#d6edf6', ground: '#6db856', patch: '#77c25e', dirt: '#a17249',
    rock: '#8b857d', rockDark: '#67625c',
    hemiSky: '#e2f4ff', hemiGround: '#618a4e', hemiIntensity: 0.98,
    sun: '#fff6de', sunIntensity: 2.5, sunPos: [-8, 15, 9], exposure: 0.98,
    clouds: true, stars: false, night: false,
    leaf: ['#4c9f57', '#68b865', '#3a8a4b'], trunk: '#7d5738',
    accent: '#ff7b54', signBg: '#f4ffe6', signFg: '#2e4a2a',
  },
  plant: {
    name: 'Recycling Plant', skyTop: '#2c497c', skyBottom: '#ffb56b',
    fog: '#d99b7f', ground: '#7c837f', patch: '#868d89', dirt: '#5f5148',
    rock: '#5a5e66', rockDark: '#43464d',
    hemiSky: '#ffd7b0', hemiGround: '#3f4652', hemiIntensity: 0.95,
    sun: '#ffb673', sunIntensity: 2.5, sunPos: [10, 11, 6], exposure: 1.0,
    clouds: true, stars: false, night: false,
    leaf: ['#4b6e62', '#5a7d6a', '#3c5d55'], trunk: '#5a4636',
    accent: '#ffd23f', signBg: '#fff3d0', signFg: '#3a2a20',
  },
  market: {
    name: 'Moonlight Market', skyTop: '#101b44', skyBottom: '#6d4a86',
    fog: '#3a3567', ground: '#415f55', patch: '#48695d', dirt: '#4c4250',
    rock: '#48445c', rockDark: '#2f2c44',
    hemiSky: '#7f8fe0', hemiGround: '#2c2540', hemiIntensity: 0.78,
    sun: '#c7d2ff', sunIntensity: 1.5, sunPos: [-8, 16, -4], exposure: 1.06,
    clouds: false, stars: true, night: true,
    leaf: ['#2f5a55', '#3a6a60', '#274c4a'], trunk: '#4a3a3a',
    accent: '#ffb347', signBg: '#ffe9c2', signFg: '#3a2a20',
  },
  junkyard: {
    name: 'Junkyard Peak', skyTop: '#38285f', skyBottom: '#ff9b6a',
    fog: '#cc8a8a', ground: '#8a7a63', patch: '#93836b', dirt: '#6a5443',
    rock: '#675c5c', rockDark: '#4b4145',
    hemiSky: '#d9a7c9', hemiGround: '#463b4a', hemiIntensity: 0.86,
    sun: '#ffb07a', sunIntensity: 2.7, sunPos: [-10, 10, 7], exposure: 1.03,
    clouds: true, stars: true, night: false,
    leaf: ['#5a6b4a', '#687a52', '#4a5b40'], trunk: '#4f3d34',
    accent: '#ffd166', signBg: '#ffe9c2', signFg: '#3a2a20',
  },
};

export const THEME_IDS = Object.keys(THEMES);
export const SAVE_KEY = 'trash-tabs-save-v2';

export function loadProgress() {
  const fallback = { completed: [], units: ['scrapper', 'bruiser'], muted: false };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw);
    return {
      completed: Array.isArray(p.completed) ? p.completed.filter(id => STAGES.some(s => s.id === id)) : [],
      units: Array.isArray(p.units)
        ? [...new Set(['scrapper', 'bruiser', ...p.units.filter(u => UNITS[u])])]
        : fallback.units,
      muted: !!p.muted,
    };
  } catch {
    return fallback;
  }
}

export function saveProgress(progress) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  } catch {
    /* storage unavailable: progress stays in memory */
  }
}

export function isStageUnlocked(progress, index) {
  if (index === 0) return true;
  return progress.completed.includes(STAGES[index - 1].id);
}

export function completeStage(progress, stage) {
  let newlyUnlocked = null;
  if (!progress.completed.includes(stage.id)) progress.completed.push(stage.id);
  if (stage.unlock && !progress.units.includes(stage.unlock)) {
    progress.units.push(stage.unlock);
    newlyUnlocked = stage.unlock;
  }
  saveProgress(progress);
  return { newlyUnlocked };
}

export function getNextStage(stageId) {
  const i = STAGES.findIndex(s => s.id === stageId);
  return i >= 0 && i + 1 < STAGES.length ? STAGES[i + 1] : null;
}
