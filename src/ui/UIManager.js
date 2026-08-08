import { EventNames } from '@/config/EventNames.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { ModalManager } from './ModalManager.js';
import { HubScreen } from './screens/HubScreen.js';
import { RosterScreen } from './screens/RosterScreen.js';
import { SummonScreen } from './screens/SummonScreen.js';
import { InventoryScreen } from './screens/InventoryScreen.js';
import { FormationScreen } from './screens/FormationScreen.js';
import { VictoryScreen } from './screens/VictoryScreen.js';
import { DefeatScreen } from './screens/DefeatScreen.js';
import { BattleHud } from './components/BattleHud.js';
import { logger } from '@/utils/logger.js';


import { CampaignScreen } from './screens/CampaignScreen.js';
import { HavenScreen } from './screens/HavenScreen.js';
import { SettingsScreen } from './screens/SettingsScreen.js';
import { TitleScreen } from './screens/TitleScreen.js';

export class UIManager {



  constructor(eventBus, onRestartRequested) {
    this.eventBus = eventBus;
    this.onRestartRequested = onRestartRequested;

    this.uiRoot = document.getElementById('ui-root');
    if (!this.uiRoot) {
      console.error('UIManager Error: #ui-root element not found in DOM.');
      return;
    }

    this.screensContainer = document.createElement('div');
    this.screensContainer.className = 'screens-container';
    this.uiRoot.appendChild(this.screensContainer);

    this.modalManager = new ModalManager(this.eventBus, this.uiRoot);

    this.screens = new Map();
    this.activeScreen = null;
    this.battleHud = null;

    this.errorOverlay = null;
    this.loadingOverlay = null;

    this.onStateEntered = this.onStateEntered.bind(this);
    this.eventBus.on(EventNames.STATE_ENTERED, this.onStateEntered);

    logger.info('UIManager initialized DOM view framework.');
  }

  getModalManager() {
    return this.modalManager;
  }

  registerScreens(systems) {
    const hubScreen = new HavenScreen(this.eventBus, systems);
    const rosterScreen = new RosterScreen(this.eventBus, systems);
    const summonScreen = new SummonScreen(this.eventBus, systems);
    const inventoryScreen = new InventoryScreen(this.eventBus, systems);
    const formationScreen = new FormationScreen(this.eventBus, systems);
    const victoryScreen = new VictoryScreen(this.eventBus, systems);
    const defeatScreen = new DefeatScreen(this.eventBus, systems);
    const campaignScreen = new CampaignScreen(this.eventBus, systems);
    const settingsScreen = new SettingsScreen(this.eventBus, systems);
    const titleScreen = new TitleScreen(this.eventBus, systems);

    this.screens.set(GameStateId.MAIN_MENU, titleScreen);
    this.screens.set(GameStateId.HUB, hubScreen);
    this.screens.set(GameStateId.ROSTER, rosterScreen);
    this.screens.set(GameStateId.SUMMONING, summonScreen);
    this.screens.set(GameStateId.INVENTORY, inventoryScreen);
    this.screens.set(GameStateId.FORMATION, formationScreen);
    this.screens.set(GameStateId.VICTORY, victoryScreen);
    this.screens.set(GameStateId.DEFEAT, defeatScreen);
    this.screens.set(GameStateId.CAMPAIGN, campaignScreen);
    this.screens.set(GameStateId.SETTINGS, settingsScreen);




    for (const screen of this.screens.values()) {
      screen.mount(this.screensContainer);
    }

    // Initialize Battle HUD
    this.battleHud = new BattleHud(this.eventBus, systems.combatSystem, this.modalManager, systems.gameStateManager, systems.heroSystem);
    const hudEl = this.battleHud.render();
    hudEl.style.display = 'none';
    this.uiRoot.appendChild(hudEl);

    logger.info(`UIManager registered ${this.screens.size} player screens and Battle HUD.`);
  }

  onStateEntered({ stateId }) {
    if (stateId === GameStateId.BOOT) return;

    // Manage Battle HUD visibility
    if (this.battleHud && this.battleHud.element) {
      this.battleHud.element.style.display = stateId === GameStateId.BATTLE ? 'flex' : 'none';
    }

    const targetScreen = this.screens.get(stateId);
    if (!targetScreen) {
      if (stateId !== GameStateId.BATTLE) {
        logger.warn(`UIManager: No screen registered for GameState "${stateId}".`);
      }
      if (this.activeScreen) this.activeScreen.hide();
      this.activeScreen = null;
      return;
    }

    if (this.activeScreen && this.activeScreen !== targetScreen) {
      this.activeScreen.hide();
    }

    this.activeScreen = targetScreen;
    this.activeScreen.show();
  }


  mountOverlay(domElement) {
    if (this.uiRoot && domElement) {
      this.uiRoot.appendChild(domElement);
    }
  }

  showLoading(message = 'Initializing Engine...') {
    if (!this.loadingOverlay) {
      this.loadingOverlay = document.createElement('div');
      this.loadingOverlay.className = 'ui-view-overlay loading-overlay';
      this.loadingOverlay.innerHTML = `
        <div class="loading-spinner"></div>
        <div class="loading-text" id="loading-text-msg">${message}</div>
      `;
      this.uiRoot.appendChild(this.loadingOverlay);
    } else {
      const msgEl = this.loadingOverlay.querySelector('#loading-text-msg');
      if (msgEl) msgEl.textContent = message;
      this.loadingOverlay.style.display = 'flex';
    }
  }

  hideLoading() {
    if (this.loadingOverlay) {
      this.loadingOverlay.style.display = 'none';
    }
  }

  showError(title, message) {
    this.hideLoading();
    if (!this.errorOverlay) {
      this.errorOverlay = document.createElement('div');
      this.errorOverlay.className = 'ui-view-overlay error-overlay';
      this.errorOverlay.innerHTML = `
        <div class="error-card">
          <div class="error-icon">⚠️</div>
          <h2 id="error-title-text">${title}</h2>
          <p id="error-msg-text">${message}</p>
          <button class="btn btn-primary" id="error-restart-btn">Restart Application</button>
        </div>
      `;
      this.uiRoot.appendChild(this.errorOverlay);

      const btn = this.errorOverlay.querySelector('#error-restart-btn');
      btn.addEventListener('click', () => {
        if (typeof this.onRestartRequested === 'function') {
          this.onRestartRequested();
        }
      });
    } else {
      const tEl = this.errorOverlay.querySelector('#error-title-text');
      const mEl = this.errorOverlay.querySelector('#error-msg-text');
      if (tEl) tEl.textContent = title;
      if (mEl) mEl.textContent = message;
      this.errorOverlay.style.display = 'flex';
    }
  }

  dispose() {
    if (this.eventBus) {
      this.eventBus.off(EventNames.STATE_ENTERED, this.onStateEntered);
    }
    if (this.modalManager) {
      this.modalManager.dispose();
      this.modalManager = null;
    }
    for (const screen of this.screens.values()) {
      screen.unmount();
    }
    this.screens.clear();
    this.activeScreen = null;

    if (this.screensContainer && this.screensContainer.parentNode) {
      this.screensContainer.parentNode.removeChild(this.screensContainer);
    }
    this.screensContainer = null;
    this.uiRoot = null;

    logger.info('UIManager disposed.');
  }
}
