import { EventNames } from '@/config/EventNames.js';
import { ConfirmModal } from '@/ui/modals/ConfirmModal.js';

export class BattleHud {
  constructor(eventBus, combatSystem, modalManager, gameStateManager) {
    this.eventBus = eventBus;
    this.combatSystem = combatSystem;
    this.modalManager = modalManager;
    this.gameStateManager = gameStateManager;

    this.element = null;
    this.heroHpContainer = null;
    this.enemyHpContainer = null;
    this.logContainer = null;
    this.speedBtn = null;

    this.lastHpUpdate = 0;
    this.onTurnResolved = this.onTurnResolved.bind(this);
    this.onCombatStarted = this.onCombatStarted.bind(this);
  }

  render() {
    this.element = document.createElement('div');
    this.element.className = 'battle-hud-overlay';

    this.element.innerHTML = `
      <div class="hud-top-bar">
        <div class="hud-hero-team-hp" id="hud-hero-hp-list"></div>
        <div class="hud-enemy-team-hp" id="hud-enemy-hp-list"></div>
      </div>
      <div class="hud-bottom-bar">
        <div class="hud-log-box" id="hud-log-box">
          <div class="log-title">Battle Log</div>
          <div class="log-lines" id="hud-log-lines"></div>
        </div>
        <div class="hud-controls">
          <button class="btn btn-secondary" id="hud-speed-btn">1x Speed</button>
          <button class="btn btn-secondary btn-danger" id="hud-retreat-btn">Retreat</button>
        </div>
      </div>
    `;

    this.heroHpContainer = this.element.querySelector('#hud-hero-hp-list');
    this.enemyHpContainer = this.element.querySelector('#hud-enemy-hp-list');
    this.logContainer = this.element.querySelector('#hud-log-lines');
    this.speedBtn = this.element.querySelector('#hud-speed-btn');

    // Speed toggle
    this.speedBtn.addEventListener('click', () => {
      if (!this.combatSystem || !this.combatSystem.activeBattle) return;
      const curr = this.combatSystem.activeBattle.speed;
      const next = curr === 1 ? 2 : 1;
      this.combatSystem.setSpeed(next);
      this.speedBtn.textContent = `${next}x Speed`;
    });

    // Retreat button (Triggers ConfirmModal)
    const retreatBtn = this.element.querySelector('#hud-retreat-btn');
    retreatBtn.addEventListener('click', () => {
      if (this.modalManager) {
        this.modalManager.openModal(new ConfirmModal(), {
          title: 'Retreat from Battle?',
          message: 'Are you sure you want to abandon the battle? All provisional rewards will be forfeited.',
          confirmLabel: 'Retreat',
          cancelLabel: 'Stay & Fight',
          onConfirm: () => {
            if (this.combatSystem) this.combatSystem.abortBattle('user_retreat');
            if (this.gameStateManager) this.gameStateManager.requestTransition('HUB', 'user_retreat');
          }
        });
      }
    });

    this.eventBus.on(EventNames.COMBAT_STARTED, this.onCombatStarted);
    this.eventBus.on(EventNames.COMBAT_TURN_RESOLVED, this.onTurnResolved);

    return this.element;
  }

  onCombatStarted() {
    if (this.logContainer) this.logContainer.innerHTML = '';
    this.updateHpBars();
  }

  onTurnResolved(log) {
    const now = performance.now();
    if (now - this.lastHpUpdate > 100) { // 10 Hz throttle
      this.lastHpUpdate = now;
      this.updateHpBars();
    }

    if (this.logContainer) {
      const line = document.createElement('div');
      line.className = `log-line ${log.actorSide === 'hero' ? 'hero-log' : 'enemy-log'}`;
      const critTag = log.crit ? ' (CRIT!)' : '';
      const kindTag = log.kind === 'ultimate' ? ' ULTIMATE' : '';
      line.textContent = `${log.actorName}${kindTag} ➔ ${log.targetName}: ${log.damage} DMG${critTag}`;

      this.logContainer.appendChild(line);
      if (this.logContainer.children.length > 5) {
        this.logContainer.removeChild(this.logContainer.children[0]);
      }
      this.logContainer.scrollTop = this.logContainer.scrollHeight;
    }
  }

  updateHpBars() {
    if (!this.combatSystem || !this.combatSystem.activeBattle) return;

    const b = this.combatSystem.activeBattle;

    let heroHtml = '';
    b.heroUnits.forEach(u => {
      const pct = Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
      heroHtml += `
        <div class="hud-unit-bar">
          <span class="unit-bar-name">${u.name}</span>
          <div class="hp-bar-track"><div class="hp-bar-fill hero" style="width: ${pct}%"></div></div>
        </div>
      `;
    });
    if (this.heroHpContainer) this.heroHpContainer.innerHTML = heroHtml;

    let enemyHtml = '';
    b.enemyUnits.forEach(u => {
      const pct = Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
      enemyHtml += `
        <div class="hud-unit-bar">
          <span class="unit-bar-name">${u.name}</span>
          <div class="hp-bar-track"><div class="hp-bar-fill enemy" style="width: ${pct}%"></div></div>
        </div>
      `;
    });
    if (this.enemyHpContainer) this.enemyHpContainer.innerHTML = enemyHtml;
  }

  dispose() {
    if (this.eventBus) {
      this.eventBus.off(EventNames.COMBAT_STARTED, this.onCombatStarted);
      this.eventBus.off(EventNames.COMBAT_TURN_RESOLVED, this.onTurnResolved);
    }
  }
}
