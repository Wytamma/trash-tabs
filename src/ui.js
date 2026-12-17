// DOM UI controller: screens, campaign map, HUD, shop cards, modals, overlays.

import {
  UNITS, UNIT_ORDER, CAMPAIGN_UNITS, STAGES, THEMES, isStageUnlocked,
} from './data.js';
import { audio } from './audio.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const $ = (id) => document.getElementById(id);

const SVG = (inner, extra = '') => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;
const ICONS = {
  soundOn: SVG('<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>'),
  soundOff: SVG('<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M16.5 9l5 6"/><path d="M21.5 9l-5 6"/>'),
  pause: SVG('<rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>'),
  play: SVG('<path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none"/>'),
  lock: SVG('<rect x="5" y="11" width="14" height="10" rx="2.2" fill="currentColor" stroke="none"/><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke-width="2.6"/>', 'width="18" height="18"'),
  lockSmall: SVG('<rect x="5" y="11" width="14" height="10" rx="2.2" fill="currentColor" stroke="none"/><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke-width="2.6"/>', 'width="13" height="13"'),
  crown: SVG('<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="3" cy="7" r="1.6" fill="currentColor" stroke="none"/><circle cx="21" cy="7" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="4.2" r="1.8" fill="currentColor" stroke="none"/>', 'width="34" height="34"'),
};

const NO_CLICK_SOUND = new Set([
  'menu-sound', 'sound', 'card-select', 'start-battle', 'autofill', 'clear', 'sell-selected',
  'cancel-selected', 'pause', 'speed', 'campaign-select', 'resume', 'leave', 'retry', 'edit-army',
  'next-stage', 'result-campaign', 'quit-campaign', 'quit-menu',
]);

export class UI {
  constructor({ portraits, progress }) {
    this.portraits = portraits;
    this.progress = progress;
    this.handlers = new Map();
    this.teamState = { blue: '', red: '' };
    this.mode = 'campaign';
    this.stage = null;
    this.selectedCard = null;
    this.modalDismissible = false;
    this.bannerTimer = null;
    this.toastTimer = null;

    this.el = {
      loading: $('screen-loading'), loadingBar: $('loading-bar'), loadingLabel: $('loading-label'),
      menu: $('screen-menu'), menuSound: $('menu-sound'),
      campaign: $('screen-campaign'), stageGrid: $('stage-grid'),
      campaignProgressText: $('campaign-progress-text'), campaignProgressBar: $('campaign-progress-bar'),
      hud: $('hud'), unitLayer: $('unit-layer'),
      teamBlue: $('team-blue'), teamRed: $('team-red'),
      teamBlueImg: $('team-blue-img'), teamRedImg: $('team-red-img'),
      blueAlive: $('blue-alive'), redAlive: $('red-alive'),
      blueBar: $('blue-bar'), redBar: $('red-bar'),
      phaseBadge: $('phase-badge'), stageTitle: $('stage-title'),
      btnPause: $('btn-pause'), btnSpeed: $('btn-speed'), btnSoundHud: $('btn-sound-hud'), btnLeave: $('btn-leave'),
      banner: $('banner'), hint: $('hint'),
      selectionBar: $('selection-bar'), selDot: $('sel-dot'), selText: $('sel-text'), btnSell: $('btn-sell'),
      unitTip: $('unit-tip'),
      shop: $('shop'), cards: $('cards'), budgetBox: $('budget-box'), budgetAmount: $('budget-amount'),
      budgetLabel: $('budget-label'), budgetSub: $('budget-sub'),
      btnAutofill: $('btn-autofill'), btnClear: $('btn-clear'), btnStart: $('btn-start'), startSub: $('start-sub'),
      modalRoot: $('modal-root'), toast: $('toast'), app: $('app'),
    };

    this.el.teamBlueImg.src = this.img('scrapper', 'blue');
    this.el.teamRedImg.src = this.img('scrapper', 'red');
    this.el.btnSoundHud.innerHTML = ICONS.soundOn;
    this.el.btnPause.innerHTML = ICONS.pause;

    this.bind();
    this.setMuted(audio.muted);
  }

  img(type, team = 'blue') {
    return this.portraits[team === 'red' ? `red:${type}` : type] || this.portraits[type] || '';
  }

  on(action, fn) {
    if (!this.handlers.has(action)) this.handlers.set(action, []);
    this.handlers.get(action).push(fn);
  }

  emit(action, value) {
    const list = this.handlers.get(action);
    if (!list) return;
    for (const fn of list) fn(value);
  }

  bind() {
    this.el.app.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || el.disabled) return;
      const action = el.dataset.action;
      if (!NO_CLICK_SOUND.has(action) && el.dataset.sound !== 'none') audio.play('click');
      this.emit(action, el.dataset.value);
    });

    this.el.cards.addEventListener('pointerover', (e) => {
      const card = e.target.closest('.shop-card');
      if (card) this.showTip(card.dataset.value, card);
    });
    this.el.cards.addEventListener('pointerout', (e) => {
      const card = e.target.closest('.shop-card');
      if (card && (!e.relatedTarget || !card.contains(e.relatedTarget))) this.hideTip();
    });
    this.el.cards.addEventListener('focusin', (e) => {
      const card = e.target.closest('.shop-card');
      if (card) this.showTip(card.dataset.value, card);
    });
    this.el.cards.addEventListener('focusout', () => this.hideTip());

    this.el.modalRoot.addEventListener('pointerdown', (e) => {
      const backdrop = this.el.modalRoot.querySelector('.modal-backdrop');
      if (e.target === backdrop && this.modalDismissible) this.emit('resume');
    });
    window.addEventListener('resize', () => this.hideTip());
  }

  // ---------------- Loading / screens ----------------
  setLoadProgress(fraction, label) {
    const pct = Math.round(clamp(fraction, 0, 1) * 100);
    this.el.loadingBar.style.width = `${pct}%`;
    if (label) this.el.loadingLabel.textContent = label;
  }

  finishLoading() {
    this.el.loadingBar.style.width = '100%';
    this.el.loadingLabel.textContent = 'Ready to rumble!';
  }

  showMenu() {
    this.el.loading.classList.add('leaving');
    setTimeout(() => this.el.loading.classList.add('hidden'), 560);
    this.el.menu.classList.remove('hidden');
    this.el.menu.classList.remove('leaving');
    this.el.campaign.classList.add('hidden');
    this.el.hud.classList.add('hidden');
    this.closeModal();
    this.hideTip();
    this.setMuted(audio.muted);
  }

  showCampaign() {
    this.el.loading.classList.add('hidden');
    this.el.menu.classList.add('hidden');
    this.el.hud.classList.add('hidden');
    this.closeModal();
    this.hideTip();
    this.renderCampaign();
    this.el.campaign.classList.remove('hidden');
  }

  renderCampaign() {
    const completed = new Set(this.progress.completed);
    const total = STAGES.length;
    const done = STAGES.filter(s => completed.has(s.id)).length;
    this.el.campaignProgressText.textContent = `${done} / ${total} cleared`;
    this.el.campaignProgressBar.style.width = `${(done / total) * 100}%`;
    const nextIdx = STAGES.findIndex((s, i) => isStageUnlocked(this.progress, i) && !completed.has(s.id));

    const cards = STAGES.map((stage, i) => {
      const unlocked = isStageUnlocked(this.progress, i);
      const cleared = completed.has(stage.id);
      const theme = THEMES[stage.theme];
      const counts = {};
      for (const e of stage.enemy) counts[e.type] = (counts[e.type] || 0) + 1;
      const entries = Object.entries(counts);
      const chips = entries.slice(0, 4).map(([type, n]) =>
        `<span class="enemy-chip" title="${UNITS[type].name} ×${n}"><img src="${this.img(type, 'red')}" alt="${UNITS[type].name}" draggable="false"><b>×${n}</b></span>`).join('');
      const extra = entries.length > 4 ? `<span class="enemy-more">+${entries.length - 4}</span>` : '';
      const unlock = stage.unlock
        ? `<span class="chip chip-unlock"><img src="${this.img(stage.unlock, 'blue')}" alt="" draggable="false">Unlocks ${UNITS[stage.unlock].name}</span>`
        : '<span class="chip chip-muted">No new unlock</span>';
      const cls = [cleared ? 'cleared' : '', !unlocked ? 'locked' : '', i === nextIdx ? 'next' : ''].join(' ');
      return `<button class="stage-card ${cls}" data-action="campaign-select" data-value="${stage.id}" ${unlocked ? '' : 'disabled'} aria-label="Stage ${stage.number}: ${stage.name}${unlocked ? '' : ' — locked'}" style="--art-a:${theme.skyTop};--art-b:${theme.skyBottom};--art-c:${theme.ground};--art-d:${theme.accent}">
        <div class="stage-art">
          <span class="stage-num">STAGE ${String(stage.number).padStart(2, '0')}</span>
          <span class="stage-theme">${theme.name}</span>
          <div class="stage-hill hill-a"></div><div class="stage-hill hill-b"></div>
          <div class="stage-enemies">${chips}${extra}</div>
          ${cleared ? '<span class="stage-stamp">CLEARED</span>' : ''}
          ${!unlocked ? `<div class="stage-lock">${ICONS.lock}<span>Clear Stage ${stage.number - 1} first</span></div>` : ''}
          ${i === nextIdx ? '<span class="stage-ribbon">NEXT UP</span>' : ''}
        </div>
        <div class="stage-body">
          <div class="stage-name-row"><h3>${stage.name}</h3><span class="stage-budget">$${stage.budget}</span></div>
          <p>${stage.blurb}</p>
          <div class="stage-meta">${unlock}</div>
        </div>
      </button>`;
    }).join('');
    this.el.stageGrid.innerHTML = cards;
  }

  showGameplay() {
    this.el.loading.classList.add('hidden');
    this.el.menu.classList.add('hidden');
    this.el.campaign.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
    this.closeModal();
    this.hideTip();
  }

  hideHUD() {
    this.el.hud.classList.add('hidden');
    this.el.shop.classList.add('hidden');
    this.el.unitLayer.innerHTML = '';
    this.setSelectionBar(null);
    this.hideTip();
    this.showBanner(null);
    this.setHint('', 'hidden');
    this.teamState = { blue: '', red: '' };
  }

  // ---------------- Stage / HUD ----------------
  setupStage({ mode, stage, progress }) {
    this.mode = mode;
    this.stage = stage;
    this.selectedCard = null;
    this.el.hud.dataset.mode = mode;
    this.el.stageTitle.textContent = stage.name;
    this.el.unitLayer.innerHTML = '';
    this.el.hud.classList.remove('hidden');
    this.el.menu.classList.add('hidden');
    this.el.campaign.classList.add('hidden');
    this.teamState = { blue: '', red: '' };
    this.el.teamBlue.classList.remove('empty');
    this.el.teamRed.classList.remove('empty');
    this.hideTip();
  }

  setPhase(phase, info = {}) {
    this.el.hud.dataset.phase = phase;
    const badge = phase === 'battle' ? 'BATTLE' : phase === 'result' ? 'RESULT'
      : (info.mode === 'sandbox' || this.mode === 'sandbox') ? 'SANDBOX' : 'DEPLOY';
    this.el.phaseBadge.textContent = badge;
    if (info.stage) this.el.stageTitle.textContent = info.stage.name;
  }

  setControls({ phase, speed, muted, paused }) {
    const battle = phase === 'battle';
    this.el.btnPause.classList.toggle('hidden', !battle);
    this.el.btnSpeed.classList.toggle('hidden', !battle);
    this.el.btnPause.innerHTML = paused ? ICONS.play : ICONS.pause;
    this.el.btnPause.setAttribute('aria-label', paused ? 'Resume battle' : 'Pause battle');
    this.el.btnSpeed.textContent = `${speed}×`;
    this.el.btnSpeed.classList.toggle('active', speed === 2);
    this.el.btnSpeed.setAttribute('aria-label', `Battle speed ${speed}x`);
    this.el.btnLeave.classList.toggle('hidden', !(phase === 'placement' || phase === 'battle'));
    this.setMuted(muted);
  }

  setMuted(muted) {
    if (this.el.btnSoundHud) {
      this.el.btnSoundHud.innerHTML = muted ? ICONS.soundOff : ICONS.soundOn;
      this.el.btnSoundHud.title = muted ? 'Unmute sound' : 'Mute sound';
      this.el.btnSoundHud.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    }
    if (this.el.menuSound) {
      this.el.menuSound.innerHTML = `${muted ? ICONS.soundOff : ICONS.soundOn}<span>${muted ? 'Sound Off' : 'Sound On'}</span>`;
      this.el.menuSound.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    }
  }

  setShopVisible(visible) {
    this.el.shop.classList.toggle('hidden', !visible);
    if (!visible) this.hideTip();
  }

  renderShop({ mode, stage, progress, budget, selectedCard, counts, canStart, canClear }) {
    this.mode = mode;
    this.stage = stage;
    this.selectedCard = selectedCard;
    const units = mode === 'sandbox' ? UNIT_ORDER : CAMPAIGN_UNITS;
    const cards = units.map((type) => {
      const def = UNITS[type];
      const locked = mode === 'campaign' && !progress.units.includes(type);
      const poor = mode === 'campaign' && !locked && def.cost > budget + 0.001;
      const selected = selectedCard === type;
      const cls = ['shop-card', locked ? 'locked' : '', poor ? 'poor' : '', selected ? 'selected' : ''].join(' ');
      return `<button class="${cls}" data-action="card-select" data-value="${type}" data-sound="none" role="option" aria-selected="${selected}" aria-label="${def.name}, cost $${def.cost}${locked ? ', locked' : ''}">
        <span class="card-portrait"><img src="${this.img(type, 'blue')}" alt="" draggable="false"></span>
        <span class="card-cost">$${def.cost}</span>
        <span class="card-name">${def.name}</span>
        <span class="card-tag">${def.tag}</span>
        ${locked ? `<span class="card-lock">${ICONS.lockSmall}<span>Clear Stage ${def.unlockStage}</span></span>` : ''}
      </button>`;
    }).join('');
    this.el.cards.innerHTML = cards;

    if (mode === 'sandbox') {
      this.el.budgetAmount.textContent = '∞';
      this.el.budgetLabel.textContent = 'SANDBOX CHEST';
      this.el.budgetSub.textContent = 'unlimited budget';
      this.el.budgetBox.classList.add('infinite');
    } else {
      this.el.budgetAmount.textContent = `$${Math.max(0, Math.round(budget))}`;
      this.el.budgetLabel.textContent = 'WAR CHEST';
      this.el.budgetSub.textContent = `spent $${stage.budget - Math.round(budget)} of $${stage.budget}`;
      this.el.budgetBox.classList.remove('infinite');
    }
    this.el.budgetBox.classList.toggle('low', mode === 'campaign' && budget < 50);

    this.el.btnAutofill.textContent = mode === 'sandbox' ? 'Randomize' : 'Auto-fill';
    this.el.btnAutofill.disabled = false;
    this.el.btnClear.disabled = !canClear;

    this.el.btnStart.disabled = !canStart;
    let sub;
    if (mode === 'campaign') {
      sub = counts.blue === 0 ? 'Deploy someone first' : `${counts.blue} vs ${counts.red} raccoons`;
    } else if (counts.blue === 0 && counts.red === 0) sub = 'Add blue & red teams';
    else if (counts.blue === 0) sub = 'Add a blue raccoon';
    else if (counts.red === 0) sub = 'Add a red raccoon';
    else sub = `${counts.blue} vs ${counts.red} raccoons`;
    this.el.startSub.textContent = sub;
    this.el.btnStart.dataset.canStart = canStart ? '1' : '0';
  }

  setSelectionBar(data) {
    if (!data) {
      this.el.selectionBar.classList.add('hidden');
      return;
    }
    this.el.selectionBar.classList.remove('hidden');
    this.el.selectionBar.dataset.team = data.team;
    this.el.selDot.className = `dot ${data.team}`;
    this.el.selText.innerHTML = `<b>${data.name}</b> selected — click a spot to move it`;
    this.el.btnSell.textContent = data.sandbox ? 'Remove' : `Sell $${data.refund}`;
    this.el.btnSell.setAttribute('aria-label', data.sandbox ? `Remove ${data.name}` : `Sell ${data.name} for $${data.refund}`);
  }

  setHint(html, mode = '') {
    const el = this.el.hint;
    if (!html) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.innerHTML = html;
    el.dataset.mode = mode;
    el.classList.remove('hidden');
  }

  shakeCard(type) {
    const el = this.el.cards.querySelector(`[data-value="${type}"]`);
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    setTimeout(() => el.classList.remove('shake'), 420);
  }

  shakeStart() {
    const el = this.el.btnStart;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    setTimeout(() => el.classList.remove('shake'), 420);
  }

  // ---------------- Unit tip ----------------
  showTip(type, anchor) {
    const def = UNITS[type];
    if (!def || !anchor) return;
    const locked = this.mode === 'campaign' && !this.progress.units.includes(type);
    const row = (label, value, pct) =>
      `<div class="tip-stat"><span class="tip-stat-label">${label}</span><span class="tip-stat-bar"><i style="width:${pct.toFixed(0)}%"></i></span><b>${value}</b></div>`;
    const tip = this.el.unitTip;
    tip.innerHTML = `<div class="tip-head">
        <span class="tip-portrait"><img src="${this.img(type, 'blue')}" alt="" draggable="false"></span>
        <div class="tip-name"><strong>${def.name}</strong><span>${def.tag} · $${def.cost}</span></div>
        <span class="tip-trait">${def.trait}</span>
      </div>
      <p class="tip-blurb">${def.blurb}</p>
      <div class="tip-stats">
        ${row('HP', def.hp, clamp(def.hp / 400, 0, 1) * 100)}
        ${row('DMG', def.damage, clamp(def.damage / 36, 0, 1) * 100)}
        ${row('SPD', def.speed.toFixed(1), clamp(def.speed / 4, 0, 1) * 100)}
      </div>
      ${locked ? `<div class="tip-locked">${ICONS.lockSmall} Unlocks after clearing Stage ${def.unlockStage}</div>` : ''}`;
    tip.classList.remove('hidden');
    const r = anchor.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = r.left + r.width / 2 - tw / 2;
    left = clamp(left, 12, window.innerWidth - tw - 12);
    let top = r.top - th - 14;
    if (top < 10) top = r.bottom + 14;
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  hideTip() {
    this.el.unitTip.classList.add('hidden');
  }

  // ---------------- Overlay: float text, HP bars, team HUD, banner ----------------
  createHpBar(team) {
    const root = document.createElement('div');
    root.className = `uhp ${team}`;
    root.style.display = 'none';
    const fill = document.createElement('i');
    root.appendChild(fill);
    this.el.unitLayer.appendChild(root);
    return { root, fill };
  }

  removeHpBar(root) {
    if (root && root.parentNode) root.parentNode.removeChild(root);
  }

  floatText(x, y, text, cls = 'dmg') {
    const el = document.createElement('span');
    el.className = `float-text ${cls}`;
    el.textContent = text;
    el.style.left = `${x.toFixed(1)}px`;
    el.style.top = `${y.toFixed(1)}px`;
    const remove = () => { if (el.parentNode) el.parentNode.removeChild(el); };
    el.addEventListener('animationend', remove, { once: true });
    setTimeout(remove, 1700);
    this.el.unitLayer.appendChild(el);
  }

  updateTeam(team, state, force = false) {
    const key = `${state.alive}/${state.total}/${state.hpFrac.toFixed(3)}/${state.active ? 1 : 0}`;
    if (!force && this.teamState[team] === key) return;
    this.teamState[team] = key;
    const aliveEl = team === 'blue' ? this.el.blueAlive : this.el.redAlive;
    const barEl = team === 'blue' ? this.el.blueBar : this.el.redBar;
    const panel = team === 'blue' ? this.el.teamBlue : this.el.teamRed;
    aliveEl.textContent = state.alive;
    barEl.style.width = `${Math.round(clamp(state.hpFrac, 0, 1) * 100)}%`;
    panel.classList.toggle('empty', !state.active);
    panel.title = `${state.alive} of ${state.total} left`;
  }

  showBanner(text, tone = 'fight') {
    clearTimeout(this.bannerTimer);
    const b = this.el.banner;
    if (!text) {
      b.classList.add('hidden');
      b.classList.remove('show');
      return;
    }
    b.className = `banner ${tone}`;
    b.textContent = text;
    void b.offsetWidth;
    b.classList.add('show');
    this.bannerTimer = setTimeout(() => {
      b.classList.remove('show');
      b.classList.add('hidden');
    }, 1200);
  }

  toast(text, tone = 'info') {
    clearTimeout(this.toastTimer);
    const t = this.el.toast;
    t.textContent = text;
    t.className = `toast ${tone} show`;
    void t.offsetWidth;
    this.toastTimer = setTimeout(() => {
      t.classList.remove('show');
      t.classList.add('hidden');
    }, 2900);
  }

  hideToast() {
    clearTimeout(this.toastTimer);
    this.el.toast.className = 'toast hidden';
  }

  // ---------------- Modals ----------------
  showModal(html, { dismissible = false, className = '' } = {}) {
    this.modalDismissible = dismissible;
    this.el.modalRoot.innerHTML = `<div class="modal-backdrop"><div class="modal ${className}" role="dialog" aria-modal="true">${html}</div></div>`;
    this.el.modalRoot.classList.remove('hidden');
    this.hideTip();
    setTimeout(() => {
      const target = this.el.modalRoot.querySelector('[data-autofocus]') || this.el.modalRoot.querySelector('button');
      if (target) { try { target.focus({ preventScroll: true }); } catch { /* ignore */ } }
    }, 40);
  }

  closeModal() {
    this.el.modalRoot.classList.add('hidden');
    this.el.modalRoot.innerHTML = '';
    this.modalDismissible = false;
  }

  showPause({ mode, stage, canPause }) {
    if (mode === 'battle') {
      const links = [];
      if (mode === 'battle' && this.mode === 'campaign') {
        links.push('<button class="link-btn" data-action="quit-campaign" data-sound="none">Quit to Campaign Map</button>');
      }
      links.push('<button class="link-btn" data-action="quit-menu" data-sound="none">Quit to Main Menu</button>');
      this.showModal(`<div class="modal-kicker">TAKE A BREATHER</div>
        <h2 class="modal-title">PAUSED</h2>
        <p class="modal-text">The raccoons will wait. They're a patient bunch when nobody's throwing cans.</p>
        <div class="modal-actions">
          <button class="btn btn-primary btn-wide" data-action="resume" data-sound="none" data-autofocus>RESUME</button>
          <button class="btn btn-cream btn-wide" data-action="retry" data-sound="none">RESTART BATTLE</button>
        </div>
        <div class="modal-links">${links.join('<span class="link-sep">·</span>')}</div>`, { dismissible: true, className: 'pause-modal' });
    } else {
      const backAction = this.mode === 'campaign' ? 'quit-campaign' : 'quit-menu';
      const backLabel = this.mode === 'campaign' ? 'Quit to Campaign Map' : 'Quit to Main Menu';
      const links = `<button class="link-btn" data-action="${backAction}" data-sound="none">${backLabel}</button>`;
      this.showModal(`<div class="modal-kicker">LEAVING SO SOON?</div>
        <h2 class="modal-title">LEAVE BATTLE?</h2>
        <p class="modal-text">Your deployment hasn't been fought yet. Leaving now clears it.</p>
        <div class="modal-actions">
          <button class="btn btn-primary btn-wide" data-action="resume" data-sound="none" data-autofocus>KEEP PLACING</button>
        </div>
        <div class="modal-links">${links}</div>`, { dismissible: true, className: 'pause-modal' });
    }
  }

  showHelp() {
    const roster = UNIT_ORDER.map((type) => {
      const d = UNITS[type];
      return `<div class="help-unit"><img src="${this.img(type, 'blue')}" alt="" draggable="false"><div><strong>${d.name} <span>$${d.cost}</span></strong><small>${d.tag} · ${d.trait}</small></div></div>`;
    }).join('');
    this.showModal(`<div class="modal-kicker">FIELD GUIDE</div>
      <h2 class="modal-title">HOW TO PLAY</h2>
      <div class="help-body">
        <div class="help-steps">
          <div class="help-step"><b>1</b><div><strong>Build your crew</strong><p>Pick a card below the battlefield, then click your glowing zone to deploy. Click a deployed raccoon to move it; right-click (or use Sell) to get your budget back.</p></div></div>
          <div class="help-step"><b>2</b><div><strong>Start the battle</strong><p>The raccoons fight on their own. Pause or switch to 2× speed at the top. In Sandbox, place blue on the left and red on the right with unlimited budget.</p></div></div>
          <div class="help-step"><b>3</b><div><strong>Watch the physics</strong><p>Bruisers, Tanks and the Trash King launch lightweights into orbit. Spread your melee across the front line and park Slingers behind them — Auto-Fill is only a starting point, and later stages need the right counter-picks.</p></div></div>
        </div>
        <div class="help-section-title">THE CREW</div>
        <div class="help-roster">${roster}</div>
        <div class="help-keys"><span><kbd>Drag</kbd> orbit camera</span><span><kbd>Scroll</kbd> zoom</span><span><kbd>Right-click</kbd> sell / cancel</span><span><kbd>Esc</kbd> cancel / pause</span></div>
      </div>
      <div class="modal-actions single"><button class="btn btn-primary btn-wide" data-action="close-modal" data-autofocus>GOT IT</button></div>
      <div class="modal-links small">Raccoon model by Quaternius (CC0) via Poly Pizza · Everything else built with Three.js</div>`, { dismissible: true, className: 'help-modal' });
  }

  showResult(data) {
    const { outcome, mode, stage, stats, newlyUnlocked, nextStage, isLast } = data;
    const win = outcome === 'win';
    const draw = outcome === 'draw';
    const isCampaign = mode === 'campaign';
    const title = draw ? 'DOUBLE KO!' : win ? 'VICTORY!' : 'DEFEATED';
    let kicker, sub;
    if (isCampaign) {
      kicker = `STAGE ${stage.number} · ${win ? 'CLEARED' : draw ? 'STALEMATE' : 'SO CLOSE'}`;
      if (draw) sub = 'Everyone is napping. Nobody wins a nap fight.';
      else if (win) sub = isLast ? 'The Trash King is dethroned. The dump is yours!' : 'The Blue Bandits own this corner of the dump.';
      else sub = 'The Red Rivals are doing a victory dance. Rude.';
    } else {
      kicker = 'SANDBOX SCRAP';
      sub = draw ? 'Everyone is napping. Nobody wins a nap fight.' : win ? 'The Blue Bandits take the sandbox.' : 'The Red Rivals own the sandbox now.';
    }
    const mm = Math.floor(stats.time / 60);
    const ss = Math.floor(stats.time % 60);
    const statsHtml = `<div class="result-stats">
      <div class="stat-tile"><span>Time</span><b>${mm}:${String(ss).padStart(2, '0')}</b></div>
      <div class="stat-tile"><span>Enemies bonked</span><b>${stats.kills}</b></div>
      <div class="stat-tile"><span>Damage dealt</span><b>${stats.damage}</b></div>
      <div class="stat-tile"><span>Survivors</span><b>${stats.survivors} / ${stats.deployed}</b></div>
    </div>`;
    let special = '';
    if (newlyUnlocked) {
      const d = UNITS[newlyUnlocked];
      special = `<div class="unlock-banner"><img src="${this.img(newlyUnlocked, 'blue')}" alt="" draggable="false"><div><span class="unlock-kicker">NEW RACCOON UNLOCKED</span><strong>${d.name}</strong><p>${d.trait} · $${d.cost} — ${d.blurb}</p></div></div>`;
    } else if (win && isCampaign && isLast) {
      special = `<div class="unlock-banner champion"><span class="champion-icon">${ICONS.crown}</span><div><span class="unlock-kicker">TRASH TRAIL CONQUERED</span><strong>KING OF THE DUMP</strong><p>All six stages cleared. The crown — and the raccoons — are yours.</p></div></div>`;
    }
    let actions = '';
    let links = '';
    if (isCampaign) {
      if (win) {
        actions += nextStage
          ? `<button class="btn btn-primary btn-wide" data-action="next-stage" data-sound="none" data-autofocus>NEXT BATTLE →</button>`
          : '';
        actions += `<button class="btn btn-cream btn-wide" data-action="result-campaign" ${nextStage ? '' : 'data-autofocus'}>${isLast ? 'BACK TO CAMPAIGN' : 'CAMPAIGN MAP'}</button>`;
        if (isLast) actions += `<button class="btn btn-cream btn-wide" data-action="retry" data-sound="none">REMATCH</button>`;
        links = '<button class="link-btn" data-action="quit-menu" data-sound="none">Main Menu</button>';
      } else {
        actions = `<button class="btn btn-primary btn-wide" data-action="retry" data-sound="none" data-autofocus>REMATCH</button>
          <button class="btn btn-cream btn-wide" data-action="edit-army" data-sound="none">EDIT ARMY</button>`;
        links = '<button class="link-btn" data-action="result-campaign">Campaign Map</button><span class="link-sep">·</span><button class="link-btn" data-action="quit-menu">Main Menu</button>';
      }
    } else {
      actions = `<button class="btn btn-primary btn-wide" data-action="retry" data-sound="none" data-autofocus>REMATCH</button>
        <button class="btn btn-cream btn-wide" data-action="edit-army" data-sound="none">EDIT ARMIES</button>`;
      links = '<button class="link-btn" data-action="result-campaign">Campaign</button><span class="link-sep">·</span><button class="link-btn" data-action="quit-menu">Main Menu</button>';
    }
    this.showModal(`<div class="result-head">
        <div class="modal-kicker">${kicker}</div>
        <h2 class="modal-title result-title">${title}</h2>
        <p class="modal-text">${sub}</p>
      </div>
      ${statsHtml}
      ${special}
      <div class="modal-actions">${actions}</div>
      <div class="modal-links">${links}</div>`, { dismissible: false, className: `result-modal ${outcome}` });
  }
}
