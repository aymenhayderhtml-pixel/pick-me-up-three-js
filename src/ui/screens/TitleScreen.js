import { UIScreen } from '@/ui/UIScreen.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { ConfirmModal } from '@/ui/modals/ConfirmModal.js';
import { formatCount } from '@/utils/format.js';
import { logger } from '@/utils/logger.js';

export class TitleScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.MAIN_MENU, eventBus, systems);
    this.saveSummary = { exists: false, rosterCount: 0, highestMissionName: '', savedAtLabel: '' };
    this.artLoaded = false;
  }

  render() {
    const el = document.createElement('div');
    el.className = 'title-screen-rebirth';

    el.innerHTML = `
      <!-- Title Art Background Container -->
      <div class="title-art-container" id="title-art-container" style="display: none;">
        <div class="title-art-img ken-burns-anim" id="title-art-img" style="background-image: url('/art/title-spire.jpg');"></div>
        <div class="title-beacon-pulse"></div>
        <div class="scrim-overlay-left"></div>
        <div class="scrim-overlay-bottom"></div>
      </div>

      <!-- Main Content Block -->
      <div class="title-content-box">
        <div class="title-header-group">
          <span class="title-badge">v3.0.0 • INFINITE GACHA</span>
          <h1 class="title-wordmark">AETHERFALL</h1>
          <p class="title-tagline">Endless Summons beneath the Hollow sky.</p>
        </div>

        <div class="title-actions" id="title-actions">
          <button class="btn btn-primary title-continue-btn" id="title-continue-btn" style="display: none;">
            ⚡ CONTINUE
          </button>
          <div class="save-summary-chip" id="save-summary-chip" style="display: none;"></div>

          <button class="btn btn-secondary title-newgame-btn" id="title-newgame-btn">
            ✨ NEW GAME
          </button>

          <button class="btn btn-ghost title-settings-btn" id="title-settings-btn">
            ⚙️ Settings
          </button>
        </div>
      </div>

      <!-- Fixed Viewport Footer (anchored clear of menu grid) -->
      <div class="title-viewport-footer">
        v3.0.0 • Aetherfall — an original world; no borrowed legends. • Headphones recommended.
      </div>
    `;

    // 1. Continue Button Click
    const continueBtn = el.querySelector('#title-continue-btn');
    continueBtn.addEventListener('click', () => {
      this.handleContinue();
    });

    // 2. New Game Button Click
    const newGameBtn = el.querySelector('#title-newgame-btn');
    newGameBtn.addEventListener('click', () => {
      this.handleNewGame();
    });

    // 3. Settings Button Click
    const settingsBtn = el.querySelector('#title-settings-btn');
    settingsBtn.addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.SETTINGS, 'title_settings');
      }
    });

    return el;
  }

  async onShow() {
    this.preloadArt();
    await this.updateSaveSummary();
  }

  preloadArt() {
    if (this.artLoaded) return;

    const img = new Image();
    let timeoutId = setTimeout(() => {
      logger.warn('TitleScreen: Art image preload timed out (3s). Fallback to live 3D vista.');
    }, 3000);

    img.onload = () => {
      clearTimeout(timeoutId);
      this.artLoaded = true;
      const artContainer = this.element.querySelector('#title-art-container');
      if (artContainer) {
        artContainer.style.display = 'block';
      }
      logger.info('TitleScreen: Key art loaded successfully.');
    };

    img.onerror = () => {
      clearTimeout(timeoutId);
      logger.warn('TitleScreen: Key art failed to load (/art/title-spire.jpg). Fallback to live 3D vista.');
    };

    img.src = '/art/title-spire.jpg';
  }

  async updateSaveSummary() {
    if (!this.element || !this.systems.saveSystem) return;

    if (typeof this.systems.saveSystem.getActiveSummary === 'function') {
      this.saveSummary = await this.systems.saveSystem.getActiveSummary();
    }

    const continueBtn = this.element.querySelector('#title-continue-btn');
    const summaryChip = this.element.querySelector('#save-summary-chip');
    const newGameBtn = this.element.querySelector('#title-newgame-btn');

    if (this.saveSummary && this.saveSummary.exists) {
      if (continueBtn) continueBtn.style.display = 'inline-flex';
      if (summaryChip) {
        summaryChip.style.display = 'flex';
        const echoLabel = formatCount(this.saveSummary.rosterCount, 'Echo', 'Echoes');
        summaryChip.innerHTML = `
          <span class="chip-metric">💎 ${echoLabel}</span>
          <span class="chip-sep">•</span>
          <span class="chip-metric">📍 ${this.saveSummary.highestMissionName}</span>
          <span class="chip-sep">•</span>
          <span class="chip-time">saved ${this.saveSummary.savedAtLabel}</span>
        `;
      }
      if (newGameBtn) {
        newGameBtn.classList.remove('btn-primary');
        newGameBtn.classList.add('btn-secondary');
      }
    } else {
      if (continueBtn) continueBtn.style.display = 'none';
      if (summaryChip) summaryChip.style.display = 'none';
      if (newGameBtn) {
        newGameBtn.classList.remove('btn-secondary');
        newGameBtn.classList.add('btn-primary');
      }
    }
  }

  handleContinue() {
    if (this.systems.audioManager) {
      this.systems.audioManager.unlock();
    }

    // Signal App that we are returning from Title Continue for homecoming queue
    if (this.eventBus) {
      this.eventBus.emit('TITLE_CONTINUE_TRIGGERED');
    }

    if (this.systems.gameStateManager) {
      this.systems.gameStateManager.requestTransition(GameStateId.HUB, 'title_continue');
    }
  }

  async handleNewGame() {
    if (this.systems.audioManager) {
      this.systems.audioManager.unlock();
    }

    let archiveResult = { archived: false, slotLabel: '' };
    if (this.systems.saveSystem && typeof this.systems.saveSystem.archiveActive === 'function') {
      archiveResult = await this.systems.saveSystem.archiveActive();
    }

    try {
      sessionStorage.setItem('enterAfterBoot', JSON.stringify({
        archived: archiveResult.archived,
        slotLabel: archiveResult.slotLabel
      }));
    } catch (e) {}

    window.location.reload();
  }
}
