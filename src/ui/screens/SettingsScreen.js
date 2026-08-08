import { UIScreen } from '@/ui/UIScreen.js';
import { CurrencyBar } from '@/ui/components/CurrencyBar.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { ConfirmModal } from '@/ui/modals/ConfirmModal.js';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const QUALITY_OPTIONS = Object.freeze([
  { value: 'auto', label: 'Auto (Device Default)' },
  { value: 'high', label: 'High (2.0x DPR)' },
  { value: 'balanced', label: 'Balanced (1.5x DPR)' },
  { value: 'performance', label: 'Performance (1.0x DPR)' }
]);

const MOTION_OPTIONS = Object.freeze([
  { value: 'system', label: 'Follow System Preferences' },
  { value: 'true', label: 'Force Reduced Motion (On)' },
  { value: 'false', label: 'Full Motion (Off)' }
]);

const CEREMONY_OPTIONS = Object.freeze([
  { value: 'auto', label: 'Auto (Full on session 1st & Astral+)' },
  { value: 'full', label: 'Always Full (Chamber + Spotlight)' },
  { value: 'short', label: 'Always Short (Immediate reveal)' }
]);

// ─── SettingsScreen ───────────────────────────────────────────────────────────

/**
 * SettingsScreen — Graphics, Audio, Accessibility & Save Management
 *
 * FIX BUG-030: Back button now returns to the correct previous state
 * (MAIN_MENU when entered from Title, HUB otherwise).
 * FIX BUG-021: Replaced alert() with NotificationSystem toasts.
 * FIX BUG-031: CurrencyBar receives audioManager and settingsSystem.
 */
export class SettingsScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.SETTINGS, eventBus, systems);
    this.currencyBar = null;
    this.onSettingsUpdated = this._onSettingsUpdated.bind(this);
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  render() {
    const el = document.createElement('div');
    el.className = 'settings-screen-layout';

    // FIX BUG-031: Pass audioManager and settingsSystem to CurrencyBar
    this.currencyBar = new CurrencyBar(
      this.eventBus,
      this.systems.economySystem,
      this.systems.audioManager,
      this.systems.settingsSystem
    );
    const cbarEl = this.currencyBar.render();

    el.innerHTML = `
      <div class="screen-header">
        <div class="screen-header-left">
          <button class="btn btn-back interactive" id="settings-back-btn">← Back</button>
          <h1 tabindex="-1">SETTINGS & SAVE MANAGEMENT</h1>
        </div>
        <div class="screen-header-right" id="settings-cbar-host"></div>
      </div>
      <div class="settings-main-content">
        <!-- Audio Controls -->
        <div class="spire-panel">
          <div class="panel-header"><span class="panel-title">🔊 AUDIO & SOUND MATRIX</span></div>
          <div class="settings-grid">
            <div class="setting-row">
              <label for="master-volume">Master Volume:</label>
              <input type="range" id="master-volume" min="0" max="1" step="0.05" class="ui-slider">
            </div>
            <div class="setting-row">
              <label for="music-volume">Music & Ambience:</label>
              <input type="range" id="music-volume" min="0" max="1" step="0.05" class="ui-slider">
            </div>
            <div class="setting-row">
              <label for="sfx-volume">Combat & UI SFX:</label>
              <input type="range" id="sfx-volume" min="0" max="1" step="0.05" class="ui-slider">
            </div>
            <div class="setting-row">
              <label for="mute-checkbox">Mute All Sound:</label>
              <input type="checkbox" id="mute-checkbox" class="ui-checkbox">
            </div>
          </div>
        </div>

        <!-- Graphics & Accessibility -->
        <div class="spire-panel">
          <div class="panel-header"><span class="panel-title">🖥️ GRAPHICS & ACCESSIBILITY</span></div>
          <div class="settings-grid">
            <div class="setting-row">
              <label for="quality-select">Graphics Quality Preset:</label>
              <select id="quality-select" class="ui-select">
                ${QUALITY_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('')}
              </select>
            </div>
            <div class="setting-row">
              <label for="motion-select">Reduced Motion:</label>
              <select id="motion-select" class="ui-select">
                ${MOTION_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('')}
              </select>
            </div>
            <div class="setting-row">
              <label for="ceremony-select">Summon Ceremony Mode:</label>
              <select id="ceremony-select" class="ui-select">
                ${CEREMONY_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>

        <!-- Hollow Death Doctrine -->
        <div class="spire-panel">
          <div class="panel-header"><span class="panel-title">☠️ HOLLOW DEATH DOCTRINE</span></div>
          <p class="danger-desc">When active, Echoes that fall in battle are unmade forever and join the Quiet Wall. Each fallen Echo grants a permanent +2% team stat blessing.</p>
          <div class="setting-row">
            <label for="hollow-death-select">Permadeath Mode:</label>
            <select id="hollow-death-select" class="ui-select">
              <option value="off">Off (Merciful)</option>
              <option value="campaign">Campaign Only</option>
              <option value="always">Always (The Hollow Way)</option>
            </select>
          </div>
        </div>

        <!-- Save Slots Management -->
        <div class="spire-panel">
          <div class="panel-header">
            <span class="panel-title">💾 MANUAL SAVE SLOTS</span>
            <button class="btn btn-secondary btn-sm interactive" id="save-now-btn">Save Active Now</button>
          </div>
          <div class="save-slots-grid" id="save-slots-container"></div>
        </div>

        <!-- Save Transfer -->
        <div class="spire-panel">
          <div class="panel-header"><span class="panel-title">💾 SAVE TRANSFER</span></div>
          <div class="settings-grid">
            <button class="btn btn-secondary" id="export-save-btn">⬇ Export Save (JSON)</button>
            <button class="btn btn-secondary" id="import-save-btn">⬆ Import Save (JSON)</button>
            <input type="file" id="import-save-file" accept=".json,application/json" style="display:none;">
          </div>
        </div>

        <!-- Danger Zone -->
        <div class="spire-panel danger-panel">
          <div class="panel-header"><span class="panel-title text-danger">⚠️ DANGER ZONE</span></div>
          <p class="danger-desc">
            Resetting progress will permanently erase all local save files,
            roster heroes, and equipment relics.
          </p>
          <button class="btn btn-danger interactive" id="reset-progress-btn">Reset All Progress</button>
        </div>
      </div>
    `;

    el.querySelector('#settings-cbar-host').appendChild(cbarEl);

    // ── Back Button (FIX BUG-030) ──
    const backBtn = el.querySelector('#settings-back-btn');
    backBtn.addEventListener('click', () => {
      this._navigateBack();
    });

    // ── Audio Sliders ──
    const masterVol = el.querySelector('#master-volume');
    const musicVol = el.querySelector('#music-volume');
    const sfxVol = el.querySelector('#sfx-volume');
    const muteCb = el.querySelector('#mute-checkbox');

    const updateAudioSettings = () => {
      if (this.systems.settingsSystem) {
        this.systems.settingsSystem.setAudio({
          master: parseFloat(masterVol.value),
          music: parseFloat(musicVol.value),
          sfx: parseFloat(sfxVol.value),
          muted: muteCb.checked
        });
      }
    };

    masterVol.addEventListener('input', updateAudioSettings);
    musicVol.addEventListener('input', updateAudioSettings);
    sfxVol.addEventListener('input', updateAudioSettings);
    muteCb.addEventListener('change', updateAudioSettings);

    // ── Quality Selector ──
    const qSelect = el.querySelector('#quality-select');
    qSelect.addEventListener('change', (e) => {
      if (this.systems.settingsSystem) {
        this.systems.settingsSystem.setQuality(e.target.value);
      }
    });

    // ── Motion Selector ──
    const mSelect = el.querySelector('#motion-select');
    mSelect.addEventListener('change', (e) => {
      if (this.systems.settingsSystem) {
        const val = e.target.value === 'system' ? null : e.target.value === 'true';
        this.systems.settingsSystem.setReducedMotionOverride(val);
      }
    });

    // ── Ceremony Selector ──
    const cSelect = el.querySelector('#ceremony-select');
    cSelect.addEventListener('change', (e) => {
      if (this.systems.settingsSystem) {
        this.systems.settingsSystem.setCeremonyMode(e.target.value);
      }
    });

    // ── Hollow Death Selector ──
    const hdSelect = el.querySelector('#hollow-death-select');
    if (hdSelect) {
      hdSelect.addEventListener('change', (e) => {
        if (this.systems.settingsSystem) {
          this.systems.settingsSystem.setHollowDeathMode(e.target.value);
        }
      });
    }

    // ── Save Active Now Button (FIX BUG-021: no alert) ──
    const saveNowBtn = el.querySelector('#save-now-btn');
    saveNowBtn.addEventListener('click', async () => {
      if (this.systems.saveSystem) {
        try {
          const success = await this.systems.saveSystem.saveActive();
          this._showToast(
            success ? '💾 Active progress saved to storage!' : '⚠️ Save failed. Try again.',
            success ? 'medium' : 'high'
          );
        } catch (err) {
          logger.error('SettingsScreen: Save failed.', err);
          this._showToast('⚠️ Save failed unexpectedly.', 'high');
        }
      }
    });

    // ── Save Transfer Handlers ──
    const exportBtn = el.querySelector('#export-save-btn');
    if (exportBtn) {
      exportBtn.addEventListener('click', async () => {
        const json = await this.systems.saveSystem.exportActive();
        if (!json) return this._showToast('⚠️ No active save to export.', 'high');
        const blob = new Blob([json], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'aetherfall-save.json';
        a.click();
        URL.revokeObjectURL(a.href);
        this._showToast('💾 Save exported.', 'medium');
      });
    }

    const fileInput = el.querySelector('#import-save-file');
    const importBtn = el.querySelector('#import-save-btn');
    if (importBtn && fileInput) {
      importBtn.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const text = await file.text();
        const res = await this.systems.saveSystem.importSave(text);
        this._showToast(res.success ? '💾 Save imported! Reloading...' : `⚠️ Import failed: ${res.reason}`, res.success ? 'medium' : 'high');
        if (res.success) setTimeout(() => window.location.reload(), 900);
      });
    }

    // ── Reset Progress Button ──
    const resetBtn = el.querySelector('#reset-progress-btn');
    resetBtn.addEventListener('click', () => {
      this._handleResetProgress();
    });

    return el;
  }

  // ─── Navigation (FIX BUG-030) ─────────────────────────────────────────────

  /**
   * Navigates back to the correct previous state.
   * If entered from MAIN_MENU (Title Screen), returns to MAIN_MENU.
   * Otherwise returns to HUB.
   */
  _navigateBack() {
    if (!this.systems.gameStateManager) return;

    const previousState = this.systems.gameStateManager.getPreviousState();

    // If we came from MAIN_MENU (Title Screen), go back there
    if (previousState === GameStateId.MAIN_MENU) {
      this.systems.gameStateManager.requestTransition(GameStateId.MAIN_MENU, 'back_button');
    } else {
      // Default: return to HUB
      this.systems.gameStateManager.requestTransition(GameStateId.HUB, 'back_button');
    }
  }

  // ─── Toast Helper ─────────────────────────────────────────────────────────

  /**
   * Shows a toast notification via NotificationSystem.
   * Falls back to logger if NotificationSystem is unavailable.
   * @param {string} message
   * @param {string} priority - 'low', 'medium', or 'high'
   */
  _showToast(message, priority = 'medium') {
    if (this.systems.notificationSystem) {
      this.systems.notificationSystem.notify(message, priority.toUpperCase(), 3000);
    } else {
      logger.info(`SettingsScreen: ${message}`);
    }
  }

  // ─── Reset Progress Flow ──────────────────────────────────────────────────

  /**
   * Handles the reset progress flow with double confirmation.
   */
  _handleResetProgress() {
    if (!this.systems.modalManager) return;

    this.systems.modalManager.openModal(new ConfirmModal(), {
      title: 'RESET ALL PROGRESS?',
      message: 'WARNING: This will permanently delete your entire save file, roster heroes, relics, and campaign stars. Proceeding cannot be undone.',
      confirmLabel: 'Confirm Reset',
      cancelLabel: 'Cancel',
      onConfirm: () => {
        // Second confirmation
        this.systems.modalManager.openModal(new ConfirmModal(), {
          title: 'FINAL CONFIRMATION',
          message: 'Are you absolutely sure you want to wipe ALL local save data? This action is irreversible.',
          confirmLabel: 'Wipe & Reload',
          cancelLabel: 'Go Back',
          onConfirm: async () => {
            try {
              if (this.systems.saveSystem) {
                await this.systems.saveSystem.wipeAllSaves();
                window.location.reload();
              }
            } catch (err) {
              logger.error('SettingsScreen: Reset failed.', err);
              this._showToast('⚠️ Reset failed. Please try again.', 'high');
            }
          }
        });
      }
    });
  }

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  onShow() {
    this.eventBus.on(EventNames.SETTINGS_UPDATED, this.onSettingsUpdated);
    this._renderSettingsView();
    this._renderSaveSlots();
  }

  onHide() {
    this.eventBus.off(EventNames.SETTINGS_UPDATED, this.onSettingsUpdated);
  }

  _onSettingsUpdated() {
    this._renderSettingsView();
  }

  // ─── Settings View ────────────────────────────────────────────────────────

  _renderSettingsView() {
    if (!this.element || !this.systems.settingsSystem) return;

    const settings = this.systems.settingsSystem.getSettings();
    const audio = settings.audio || { master: 0.8, music: 0.6, sfx: 0.8, muted: false };

    const masterVol = this.element.querySelector('#master-volume');
    if (masterVol) masterVol.value = audio.master;

    const musicVol = this.element.querySelector('#music-volume');
    if (musicVol) musicVol.value = audio.music;

    const sfxVol = this.element.querySelector('#sfx-volume');
    if (sfxVol) sfxVol.value = audio.sfx;

    const muteCb = this.element.querySelector('#mute-checkbox');
    if (muteCb) muteCb.checked = audio.muted;

    const qSelect = this.element.querySelector('#quality-select');
    if (qSelect) qSelect.value = settings.quality || 'auto';

    const mSelect = this.element.querySelector('#motion-select');
    if (mSelect) {
      if (settings.reducedMotionOverride === null) {
        mSelect.value = 'system';
      } else {
        mSelect.value = settings.reducedMotionOverride ? 'true' : 'false';
      }
    }

    const cSelect = this.element.querySelector('#ceremony-select');
    if (cSelect) cSelect.value = settings.ceremonyMode || 'auto';

    const hdSelect = this.element.querySelector('#hollow-death-select');
    if (hdSelect) hdSelect.value = settings.hollowDeathMode || 'off';
  }

  // ─── Save Slots View ──────────────────────────────────────────────────────

  async _renderSaveSlots() {
    if (!this.element || !this.systems.saveSystem) return;

    const container = this.element.querySelector('#save-slots-container');
    if (!container) return;

    container.innerHTML = '';

    const slots = ['manual_1', 'manual_2', 'manual_3'];

    for (let i = 0; i < slots.length; i++) {
      const slotId = slots[i];
      let saveFile = null;

      try {
        saveFile = await this.systems.saveSystem.adapter.get(slotId);
      } catch (err) {
        logger.warn(`SettingsScreen: Failed to read slot ${slotId}.`, err);
      }

      const val = this.systems.saveSystem.validateSaveFile(saveFile);
      const card = document.createElement('div');
      card.className = 'save-slot-card';

      if (val.valid) {
        const timeStr = new Date(saveFile.savedAt).toLocaleString();
        const rosterSlice = saveFile.slices?.roster || {};
        const rosterCount = Array.isArray(rosterSlice.heroes) ? rosterSlice.heroes.length : 0;

        card.innerHTML = `
          <div class="slot-title">Manual Slot #${i + 1}</div>
          <div class="slot-info">Saved: ${timeStr}</div>
          <div class="slot-info">Echoes: ${rosterCount} • Ver: v${saveFile.appVersion}</div>
          <div class="slot-actions">
            <button class="btn btn-primary btn-sm load-btn">Load</button>
            <button class="btn btn-secondary btn-sm save-btn">Overwrite</button>
            <button class="btn btn-danger btn-sm del-btn">Delete</button>
          </div>
        `;

        card.querySelector('.load-btn').addEventListener('click', async () => {
          try {
            const loaded = await this.systems.saveSystem.loadManualSlot(slotId);
            this._showToast(
              loaded ? `💾 Loaded Manual Slot #${i + 1}!` : `⚠️ Failed to load Slot #${i + 1}.`,
              loaded ? 'medium' : 'high'
            );
          } catch (err) {
            logger.error('SettingsScreen: Load slot failed.', err);
            this._showToast('⚠️ Load failed unexpectedly.', 'high');
          }
        });

        card.querySelector('.save-btn').addEventListener('click', async () => {
          try {
            await this.systems.saveSystem.saveManualSlot(slotId);
            this._showToast(`💾 Saved to Manual Slot #${i + 1}.`, 'medium');
            this._renderSaveSlots();
          } catch (err) {
            logger.error('SettingsScreen: Save slot failed.', err);
            this._showToast('⚠️ Save failed unexpectedly.', 'high');
          }
        });

        card.querySelector('.del-btn').addEventListener('click', async () => {
          try {
            await this.systems.saveSystem.deleteManualSlot(slotId);
            this._showToast(`🗑️ Deleted Manual Slot #${i + 1}.`, 'medium');
            this._renderSaveSlots();
          } catch (err) {
            logger.error('SettingsScreen: Delete slot failed.', err);
            this._showToast('⚠️ Delete failed unexpectedly.', 'high');
          }
        });

      } else {
        card.innerHTML = `
          <div class="slot-title">Manual Slot #${i + 1}</div>
          <div class="slot-info text-muted">Empty Slot</div>
          <div class="slot-actions">
            <button class="btn btn-primary btn-sm save-btn">Save Here</button>
          </div>
        `;

        card.querySelector('.save-btn').addEventListener('click', async () => {
          try {
            await this.systems.saveSystem.saveManualSlot(slotId);
            this._showToast(`💾 Saved to Manual Slot #${i + 1}.`, 'medium');
            this._renderSaveSlots();
          } catch (err) {
            logger.error('SettingsScreen: Save slot failed.', err);
            this._showToast('⚠️ Save failed unexpectedly.', 'high');
          }
        });
      }

      container.appendChild(card);
    }
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  dispose() {
    if (this.currencyBar) {
      this.currencyBar.dispose();
      this.currencyBar = null;
    }
    super.dispose();
  }
}