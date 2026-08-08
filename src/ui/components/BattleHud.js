import { EventNames } from '@/config/EventNames.js';
import { ConfirmModal } from '@/ui/modals/ConfirmModal.js';
import { PortraitResolver } from '@/ui/components/PortraitResolver.js';
import { PortraitForge } from '@/ui/components/PortraitForge.js';

/**
 * BattleHud — Combat overlay with HP bars, battle log, speed toggle,
 * M2.5 Turn-Order Timeline, and the M2 Master Command Wheel.
 */
export class BattleHud {
  constructor(eventBus, combatSystem, modalManager, gameStateManager, heroSystem = null) {
    this.eventBus = eventBus;
    this.combatSystem = combatSystem;
    this.modalManager = modalManager;
    this.gameStateManager = gameStateManager;
    this.heroSystem = heroSystem;
    this.element = null;
    this.heroHpContainer = null;
    this.enemyHpContainer = null;
    this.logContainer = null;
    this.speedBtn = null;
    this.commandPanel = null;
    this.pipsHost = null;
    this.timelineEl = null;
    this.timelineTimer = null;
    this.lastHpUpdate = 0;
    this.prePauseSpeed = 1;
    this.onTurnResolved = this.onTurnResolved.bind(this);
    this.onCombatStarted = this.onCombatStarted.bind(this);
    this.onStatusApplied = this.onStatusApplied.bind(this);
    this.onCommandIssued = this.onCommandIssued.bind(this);
    this.updateTimeline = this.updateTimeline.bind(this);
  }

  render() {
    this.element = document.createElement('div');
    this.element.className = 'battle-hud-overlay';
    this.element.innerHTML = `
      <div class="hud-top-bar">
        <div class="hud-hero-team-hp" id="hud-hero-hp-list"></div>
        <div class="hud-enemy-team-hp" id="hud-enemy-hp-list"></div>
      </div>
      <div class="hud-timeline" id="hud-timeline"></div>
      <div class="hud-bottom-bar">
        <div class="hud-log-box" id="hud-log-box">
          <div class="log-title">Battle Log</div>
          <div class="log-lines" id="hud-log-lines"></div>
        </div>
        <div class="hud-controls">
          <button class="btn btn-secondary" id="hud-speed-btn">1x Speed</button>
          <div class="hud-command-wrap">
            <div class="command-pips" id="hud-command-pips"></div>
            <button class="btn btn-primary" id="hud-command-btn">⏸ Command</button>
            <div class="command-panel" id="hud-command-panel" style="display:none;">
              <h4>Master Commands</h4>
              <button class="btn btn-secondary btn-sm" id="cmd-defend-btn">🛡️ Hold & Defend (+30% DEF 5s)</button>
              <button class="btn btn-secondary btn-sm" id="cmd-ult-btn">⚡ Force Ultimate (gauge ≥ 80)</button>
              <h4>Focus Target</h4>
              <div class="command-enemy-list" id="cmd-enemy-list"></div>
              <button class="btn btn-ghost btn-sm" id="cmd-close-btn">Resume Battle ▶</button>
            </div>
          </div>
          <button class="btn btn-secondary btn-danger" id="hud-retreat-btn">Retreat</button>
        </div>
      </div>
    `;
    this.heroHpContainer = this.element.querySelector('#hud-hero-hp-list');
    this.enemyHpContainer = this.element.querySelector('#hud-enemy-hp-list');
    this.logContainer = this.element.querySelector('#hud-log-lines');
    this.speedBtn = this.element.querySelector('#hud-speed-btn');
    this.commandPanel = this.element.querySelector('#hud-command-panel');
    this.pipsHost = this.element.querySelector('#hud-command-pips');
    this.timelineEl = this.element.querySelector('#hud-timeline');

    this.speedBtn.addEventListener('click', () => {
      if (!this.combatSystem || !this.combatSystem.activeBattle) return;
      const curr = this.combatSystem.activeBattle.speed;
      const next = curr === 2 ? 1 : 2;
      this.combatSystem.setSpeed(next);
      this.speedBtn.textContent = `${next}x Speed`;
    });

    // ── Command Wheel open/close (tactical pause) ──
    this.element.querySelector('#hud-command-btn').addEventListener('click', () => this.toggleCommandPanel(true));
    this.element.querySelector('#cmd-close-btn').addEventListener('click', () => this.toggleCommandPanel(false));
    this.element.querySelector('#cmd-defend-btn').addEventListener('click', () => {
      this.combatSystem.issueCommand('defend');
      this.toggleCommandPanel(false);
    });
    this.element.querySelector('#cmd-ult-btn').addEventListener('click', () => {
      const res = this.combatSystem.issueCommand('ult');
      if (!res.success) this.addLogLine(`⚠️ Command failed: no hero at gauge ≥ 80.`, 'command-log');
      this.toggleCommandPanel(false);
    });

    const retreatBtn = this.element.querySelector('#hud-retreat-btn');
    retreatBtn.addEventListener('click', () => {
      if (this.modalManager) {
        this.modalManager.openModal(new ConfirmModal(), {
          title: 'Retreat from Battle?',
          message: 'Are you sure you want to abandon the battle? All provisional rewards will be forfeited.',
          confirmLabel: 'Retreat', cancelLabel: 'Stay & Fight',
          onConfirm: () => {
            if (this.combatSystem) this.combatSystem.abortBattle('user_retreat');
            if (this.gameStateManager) this.gameStateManager.requestTransition('HUB', 'user_retreat');
          }
        });
      }
    });

    this.eventBus.on(EventNames.COMBAT_STARTED, this.onCombatStarted);
    this.eventBus.on(EventNames.COMBAT_TURN_RESOLVED, this.onTurnResolved);
    this.eventBus.on(EventNames.COMBAT_STATUS_APPLIED, this.onStatusApplied);
    this.eventBus.on(EventNames.COMBAT_COMMAND_ISSUED, this.onCommandIssued);
    return this.element;
  }

  toggleCommandPanel(open) {
    if (!this.combatSystem || !this.combatSystem.activeBattle) return;
    if (open) {
      this.prePauseSpeed = this.combatSystem.activeBattle.speed;
      this.combatSystem.setSpeed(0); // tactical pause
      this.commandPanel.style.display = 'flex';
      this.renderCommandPanel();
    } else {
      this.commandPanel.style.display = 'none';
      this.combatSystem.setSpeed(this.prePauseSpeed || 1);
    }
  }

  renderCommandPanel() {
    const list = this.commandPanel.querySelector('#cmd-enemy-list');
    if (!list || !this.combatSystem.activeBattle) return;
    list.innerHTML = '';
    this.combatSystem.activeBattle.enemyUnits.filter(u => u.alive).forEach(u => {
      const btn = document.createElement('button');
      btn.className = 'btn btn-ghost btn-sm';
      btn.textContent = `🎯 ${u.name} (${Math.round((u.hp / u.maxHp) * 100)}%)`;
      btn.addEventListener('click', () => {
        this.combatSystem.issueCommand('focus', u.unitId);
        this.toggleCommandPanel(false);
      });
      list.appendChild(btn);
    });
  }

  renderPips() {
    if (!this.pipsHost || !this.combatSystem) return;
    const left = this.combatSystem.commandCharges || 0;
    let html = '';
    for (let i = 0; i < 3; i++) html += `<span class="command-pip ${i < left ? '' : 'spent'}"></span>`;
    this.pipsHost.innerHTML = html;
  }

  onCombatStarted(payload) {
    if (this.logContainer) this.logContainer.innerHTML = '';
    this.renderPips();
    this.updateHpBars();
    if (!this.timelineTimer) {
      this.timelineTimer = setInterval(this.updateTimeline, 250);
    }
    this.updateTimeline();
  }

  onCommandIssued({ type, chargesLeft }) {
    this.renderPips();
    this.addLogLine(` MASTER COMMAND: ${type.toUpperCase()} (${chargesLeft} left)`, 'command-log');
  }

  onStatusApplied({ targetName, kind }) {
    const labels = {
      stun: `💫 ${targetName} is STUNNED!`,
      stunned_skip: `💫 ${targetName} is stunned and cannot act!`,
      shield: `🛡️ ${targetName} gains a Lumen shield!`,
      dot: `🔥 ${targetName} is burning!`,
      speed_up: ` ${targetName} speeds up!`,
      buff_atk: `️ ${targetName}'s attack rises!`,
      buff_def: `🛡️ ${targetName} braces (+DEF)!`
    };
    if (labels[kind]) this.addLogLine(labels[kind], 'status-log');
  }

  onTurnResolved(log) {
    const now = performance.now();
    if (now - this.lastHpUpdate > 100) { this.lastHpUpdate = now; this.updateHpBars(); }
    const skillTag = log.skillName ? ` [${log.skillName}]` : '';
    const critTag = log.crit ? ' (CRIT!)' : '';
    const kindTag = log.kind === 'ultimate' ? ' ULTIMATE' : '';
    const prefix = log.isHeal ? '+' : '';
    this.addLogLine(
      `${log.actorName}${skillTag}${kindTag} ➔ ${log.targetName}: ${prefix}${log.damage}${log.isHeal ? ' HEAL' : ' DMG'}${critTag}`,
      log.actorSide === 'hero' ? 'hero-log' : 'enemy-log'
    );
  }

  addLogLine(text, className) {
    if (!this.logContainer) return;
    const line = document.createElement('div');
    line.className = `log-line ${className}`;
    line.textContent = text;
    this.logContainer.appendChild(line);
    if (this.logContainer.children.length > 6) this.logContainer.removeChild(this.logContainer.children[0]);
    this.logContainer.scrollTop = this.logContainer.scrollHeight;
  }

  // ─── Turn Order Timeline (M2.5) ──────────────────────────────────────────
  updateTimeline() {
    if (!this.timelineEl) return;
    if (!this.combatSystem || !this.combatSystem.activeBattle) {
      if (this.timelineEl.innerHTML !== '') this.timelineEl.innerHTML = '';
      return;
    }
    const order = this.combatSystem.getTurnOrderPreview(6);
    this.timelineEl.innerHTML = order.map((o, i) => `
      <div class="timeline-chip ${o.side} ${i === 0 ? 'next-up' : ''}"
           title="${o.name} acts in ${(o.etaMs / 1000).toFixed(1)}s">
        <span class="timeline-idx">${i + 1}</span>
        <span class="timeline-name">${o.stunned ? '💫 ' : ''}${o.name}</span>
        <span class="timeline-eta">${(o.etaMs / 1000).toFixed(1)}s</span>
      </div>`).join('');
  }

  _upgradeBarPortraits(container) {
    if (!container || !this.heroSystem) return;
    container.querySelectorAll('img[data-def]').forEach(img => {
      const def = this.heroSystem.getDefinition(img.getAttribute('data-def'));
      if (def) PortraitResolver.upgrade(img, def);
    });
  }

  updateHpBars() {
    if (!this.combatSystem || !this.combatSystem.activeBattle) return;
    const b = this.combatSystem.activeBattle;
    const heroHtml = b.heroUnits.map(u => {
      const pct = Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
      const stunTag = u.statuses && u.statuses.some(s => s.kind === 'stun') ? ' 💫' : '';
      const shieldTag = u.statuses && u.statuses.some(s => s.kind === 'shield') ? ' 🛡️' : '';
      const def = this.heroSystem ? this.heroSystem.getDefinition(u.definitionId) : null;
      const portraitImg = def ? `<img class="unit-bar-portrait" data-def="${u.definitionId}" src="${PortraitForge.getPortraitDataUrl(def)}" alt="">` : '';
      return `
        <div class="hud-unit-bar">
          <span class="unit-bar-name">${portraitImg}${u.name}${stunTag}${shieldTag}</span>
          <div class="hp-bar-track"><div class="hp-bar-fill hero" style="width: ${pct}%"></div></div>
        </div>`;
    }).join('');
    if (this.heroHpContainer) {
      this.heroHpContainer.innerHTML = heroHtml;
      this._upgradeBarPortraits(this.heroHpContainer);
    }

    const enemyHtml = b.enemyUnits.map(u => {
      const pct = Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
      const stunTag = u.statuses && u.statuses.some(s => s.kind === 'stun') ? ' 💫' : '';
      const shieldTag = u.statuses && u.statuses.some(s => s.kind === 'shield') ? ' 🛡️' : '';
      return `
        <div class="hud-unit-bar">
          <span class="unit-bar-name">${u.name}${stunTag}${shieldTag}</span>
          <div class="hp-bar-track"><div class="hp-bar-fill enemy" style="width: ${pct}%"></div></div>
        </div>`;
    }).join('');
    if (this.enemyHpContainer) this.enemyHpContainer.innerHTML = enemyHtml;
  }

  dispose() {
    if (this.timelineTimer) { clearInterval(this.timelineTimer); this.timelineTimer = null; }
    if (this.eventBus) {
      this.eventBus.off(EventNames.COMBAT_STARTED, this.onCombatStarted);
      this.eventBus.off(EventNames.COMBAT_TURN_RESOLVED, this.onTurnResolved);
      this.eventBus.off(EventNames.COMBAT_STATUS_APPLIED, this.onStatusApplied);
      this.eventBus.off(EventNames.COMBAT_COMMAND_ISSUED, this.onCommandIssued);
    }
  }
}
