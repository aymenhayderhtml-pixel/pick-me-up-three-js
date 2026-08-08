import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class SettingsSystem {
  constructor(eventBus, stateStore, renderSurface) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.renderSurface = renderSurface;

    this.sliceHandle = this.stateStore.registerSlice('settings', {
      quality: 'auto', // 'auto' | 'high' | 'balanced' | 'performance'
      reducedMotionOverride: null, // null | true | false
      ceremonyMode: 'auto', // 'auto' | 'full' | 'short'
      hollowDeathMode: 'off', // 'off' | 'campaign' | 'always'
      audio: {
        master: 0.8,
        music: 0.6,
        sfx: 0.8,
        muted: false
      }
    });

    this.fpsHistory = [];
    this.lastQualityStepTime = 0;

    this.onFrameTick = this.onFrameTick.bind(this);
    this.eventBus.on(EventNames.FRAME_TICK, this.onFrameTick);

    logger.info('SettingsSystem initialized with audio & adaptive quality monitor.');
  }

  onFrameTick({ fps }) {
    if (typeof fps !== 'number' || fps <= 0) return;
    this.fpsHistory.push(fps);
    if (this.fpsHistory.length > 300) this.fpsHistory.shift();

    const now = Date.now();
    if (now - this.lastQualityStepTime < 10000) return; // Min 10s between quality step downs

    const settings = this.getSettings();
    if (settings.quality !== 'auto') return;

    if (this.fpsHistory.length >= 180) { // ~3 seconds of frames
      const avgFps = this.fpsHistory.reduce((a, b) => a + b, 0) / this.fpsHistory.length;
      if (avgFps < 45) {
        this.stepQualityDown();
        this.lastQualityStepTime = now;
      }
    }
  }

  stepQualityDown() {
    this.setQuality('balanced');
    logger.info('SettingsSystem: Adaptive Quality stepped down to [balanced] due to sustained <45 FPS.');
  }

  setAudio(audioConf) {
    this.sliceHandle.update((draft) => {
      draft.audio = Object.assign(draft.audio || {}, audioConf);
    }, 'set_audio');

    this.eventBus.emit(EventNames.SETTINGS_UPDATED, { settings: this.getSettings() });
  }


  collectSaveState() {
    return this.sliceHandle.get();
  }

  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => {
        Object.assign(draft, state);
      }, 'hydrate_settings');
      this.applyGraphicsQuality(state.quality || 'auto');
    }
  }

  getSettings() {
    return this.sliceHandle.get();
  }

  setQuality(qualityMode) {
    if (!['auto', 'high', 'balanced', 'performance'].includes(qualityMode)) return false;

    this.sliceHandle.update((draft) => {
      draft.quality = qualityMode;
    }, 'set_quality');

    this.applyGraphicsQuality(qualityMode);
    logger.info(`Settings: Graphics Quality set to [${qualityMode}].`);
    this.eventBus.emit(EventNames.SETTINGS_UPDATED, { settings: this.getSettings() });
    return true;
  }

  setReducedMotionOverride(override) {
    this.sliceHandle.update((draft) => {
      draft.reducedMotionOverride = override;
    }, 'set_reduced_motion');

    logger.info(`Settings: Reduced Motion set to [${override}].`);
    this.eventBus.emit(EventNames.SETTINGS_UPDATED, { settings: this.getSettings() });
    return true;
  }

  setCeremonyMode(mode) {
    if (!['auto', 'full', 'short'].includes(mode)) return false;

    this.sliceHandle.update((draft) => {
      draft.ceremonyMode = mode;
    }, 'set_ceremony_mode');

    logger.info(`Settings: Summon Ceremony Mode set to [${mode}].`);
    this.eventBus.emit(EventNames.SETTINGS_UPDATED, { settings: this.getSettings() });
    return true;
  }

  setHollowDeathMode(mode) {
    if (!['off', 'campaign', 'always'].includes(mode)) return false;
    this.sliceHandle.update((draft) => { draft.hollowDeathMode = mode; }, 'set_hollow_death');
    logger.info(`Settings: Hollow Death mode set to [${mode}].`);
    this.eventBus.emit(EventNames.SETTINGS_UPDATED, { settings: this.getSettings() });
    return true;
  }

  applyGraphicsQuality(qualityMode) {
    if (!this.renderSurface) return;

    let prLimit = 2.0;
    if (qualityMode === 'performance') prLimit = 1.0;
    else if (qualityMode === 'balanced') prLimit = 1.5;
    else if (qualityMode === 'high') prLimit = 2.0;
    else prLimit = Math.min(2.0, window.devicePixelRatio || 1);

    this.renderSurface.setPixelRatio(prLimit);
  }
}
