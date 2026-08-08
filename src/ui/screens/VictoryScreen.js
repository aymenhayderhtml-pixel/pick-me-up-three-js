import { UIScreen } from '@/ui/UIScreen.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { EventNames } from '@/config/EventNames.js';

export class VictoryScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.VICTORY, eventBus, systems);
    this.lastVictoryPayload = null;

    this.onCombatVictory = this.onCombatVictory.bind(this);
  }

  render() {
    const el = document.createElement('div');
    el.className = 'victory-screen-layout';

    el.innerHTML = `
      <div class="outcome-card victory-card">
        <div class="outcome-header">
          <span class="outcome-badge">VICTORY</span>
          <h1 tabindex="-1">PROVING GROUNDS CLEARED!</h1>
        </div>
        <div class="outcome-body">
          <p>The Hollow wave has been unmade. Provisional rewards earned:</p>
          <div class="rewards-summary-box" id="victory-rewards-host"></div>
        </div>
        <div class="outcome-footer">
          <button class="btn btn-primary" id="victory-tower-btn" style="display:none;">⬆ Next Floor</button>
          <button class="btn btn-primary" id="victory-formation-btn">Adjust Formation</button>
          <button class="btn btn-secondary" id="victory-hub-btn">Return to Hub</button>
        </div>
      </div>
    `;

    el.querySelector('#victory-formation-btn').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.FORMATION, 'victory_button');
      }
    });

    el.querySelector('#victory-hub-btn').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.HUB, 'victory_button');
      }
    });

    return el;
  }

  onShow() {
    this.eventBus.on(EventNames.COMBAT_VICTORY, this.onCombatVictory);
    this.renderVictoryView();
  }

  onHide() {
    this.eventBus.off(EventNames.COMBAT_VICTORY, this.onCombatVictory);
  }

  onCombatVictory(payload) {
    this.lastVictoryPayload = payload;
    this.renderVictoryView();
  }

  renderVictoryView() {
    if (!this.element) return;
    const rewardsHost = this.element.querySelector('#victory-rewards-host');
    if (!rewardsHost) return;

    const tower = this.systems.towerSystem;
    const titleEl = this.element.querySelector('h1');
    if (titleEl && tower && tower.isRunActive()) {
      titleEl.textContent = `TOWER FLOOR ${tower.getCurrentFloor() - 1} CLEARED!`;
    }

    const r = this.lastVictoryPayload ? this.lastVictoryPayload.rewards : { aether_flux: 50, hollow_remnant: 2 };
    rewardsHost.innerHTML = `
      <div class="reward-row"><span class="text-gold">⚡ Aether Flux</span><span>+${r.aether_flux || 50}</span></div>
      <div class="reward-row"><span class="text-cyan">⚙️ Hollow Remnants</span><span>+${r.hollow_remnant || 2}</span></div>
    `;

    const towerBtn = this.element.querySelector('#victory-tower-btn');
    if (towerBtn && this.systems.towerSystem && this.systems.towerSystem.isRunActive()) {
      const t = this.systems.towerSystem;
      const cfg = t.getFloorConfig(t.getCurrentFloor());
      towerBtn.style.display = 'inline-flex';
      towerBtn.textContent = `⬆ Floor ${cfg.floor} — ${cfg.modifier.name}${cfg.isBoss ? ' (BOSS)' : ''}`;
      towerBtn.onclick = () => {
        const started = this.systems.combatSystem.startBattle(cfg.tier, null, { tower: cfg });
        if (started) this.systems.gameStateManager.requestTransition(GameStateId.BATTLE, 'tower_next_floor');
      };
    } else if (towerBtn) towerBtn.style.display = 'none';
  }
}
