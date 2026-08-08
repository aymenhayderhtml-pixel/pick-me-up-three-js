import { UIScreen } from '@/ui/UIScreen.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { EventNames } from '@/config/EventNames.js';

export class DefeatScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.DEFEAT, eventBus, systems);
    this.lastDefeatReason = 'all_heroes_defeated';

    this.onCombatDefeat = this.onCombatDefeat.bind(this);
  }

  render() {
    const el = document.createElement('div');
    el.className = 'defeat-screen-layout';

    el.innerHTML = `
      <div class="outcome-card defeat-card">
        <div class="outcome-header">
          <span class="outcome-badge defeat">DEFEAT</span>
          <h1 tabindex="-1">ECHOES UNMADE</h1>
        </div>
        <div class="outcome-body">
          <p id="defeat-reason-text">All Echoes were unmade by the Hollow wave.</p>
          <p class="defeat-tip">Tip: Enhance equipment relics in the Vault or level up Echoes to increase team power.</p>
        </div>
        <div class="outcome-footer">
          <button class="btn btn-primary" id="defeat-retry-btn">Retry Battle</button>
          <button class="btn btn-secondary" id="defeat-formation-btn">Adjust Formation</button>
          <button class="btn btn-secondary" id="defeat-hub-btn">Return to Hub</button>
        </div>
      </div>
    `;

    el.querySelector('#defeat-retry-btn').addEventListener('click', () => {
      if (this.systems.combatSystem && this.systems.gameStateManager) {
        const started = this.systems.combatSystem.startBattle(1);
        if (started) {
          this.systems.gameStateManager.requestTransition(GameStateId.BATTLE, 'retry_battle');
        }
      }
    });

    el.querySelector('#defeat-formation-btn').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.FORMATION, 'defeat_button');
      }
    });

    el.querySelector('#defeat-hub-btn').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.HUB, 'defeat_button');
      }
    });

    return el;
  }

  onShow() {
    this.eventBus.on(EventNames.COMBAT_DEFEAT, this.onCombatDefeat);
    const tower = this.systems.towerSystem;
    const titleEl = this.element ? this.element.querySelector('h1') : null;
    if (titleEl && tower && tower.getBestFloor() > 0) {
      titleEl.textContent = 'THE STAIR CLAIMS YOU';
    }
  }

  onHide() {
    this.eventBus.off(EventNames.COMBAT_DEFEAT, this.onCombatDefeat);
  }

  onCombatDefeat({ reason }) {
    this.lastDefeatReason = reason;
    const msgEl = this.element ? this.element.querySelector('#defeat-reason-text') : null;
    if (msgEl) {
      if (reason === 'timeout') {
        msgEl.textContent = 'Battle timed out after 90 seconds of simulation.';
      } else {
        msgEl.textContent = 'All Echoes were unmade by the Hollow wave.';
      }
    }
  }
}
