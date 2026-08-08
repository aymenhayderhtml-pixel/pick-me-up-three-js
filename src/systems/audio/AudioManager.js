import audioCatData from '@/data/presentation/audioCatalogue.json';
import { ProceduralAudioKit } from './ProceduralAudioKit.js';
import { MusicEngine } from './MusicEngine.js';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class AudioManager {
  constructor(eventBus, settingsSystem) {
    this.eventBus = eventBus;
    this.settingsSystem = settingsSystem;
    this.ctx = null;
    this.audioCat = new Map();
    Object.values(audioCatData).forEach(entry => this.audioCat.set(entry.classId, entry));


    this.buses = {
      master: null,
      music: null,
      ambience: null,
      combat: null,
      ui: null
    };

    this.kit = new ProceduralAudioKit();
    this.isUnlocked = false;

    this.onSettingsUpdated = this.onSettingsUpdated.bind(this);
    this.onVisibilityChange = this.onVisibilityChange.bind(this);

    this.eventBus.on(EventNames.SETTINGS_UPDATED, this.onSettingsUpdated);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    logger.info('AudioManager initialized.');
  }

  initContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      logger.warn('AudioManager: WebAudio API not supported in this browser.');
      return;
    }

    this.ctx = new AudioCtx();

    // Create gain bus nodes
    this.buses.master = this.ctx.createGain();
    this.buses.music = this.ctx.createGain();
    this.buses.ambience = this.ctx.createGain();
    this.buses.combat = this.ctx.createGain();
    this.buses.ui = this.ctx.createGain();

    // Connect buses: sub-buses -> master -> destination
    this.buses.music.connect(this.buses.master);
    this.buses.ambience.connect(this.buses.master);
    this.buses.combat.connect(this.buses.master);
    this.buses.ui.connect(this.buses.master);
    this.buses.master.connect(this.ctx.destination);

    this.musicEngine = new MusicEngine(this.ctx, this.buses.music);
    this._pendingBed = null;

    this.updateVolumes();
  }

  unlock() {
    this.initContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => {
        this.isUnlocked = true;
        if (this._pendingBed && this.musicEngine) {
          this.musicEngine.startBed(this._pendingBed);
          this._pendingBed = null;
        }
        logger.info('AudioManager: WebAudio context unlocked via user interaction.');
      });
    } else if (this.ctx) {
      this.isUnlocked = true;
      if (this._pendingBed && this.musicEngine) {
        this.musicEngine.startBed(this._pendingBed);
        this._pendingBed = null;
      }
    }
  }

  onSettingsUpdated() {
    this.updateVolumes();
  }

  updateVolumes() {
    if (!this.buses.master || !this.settingsSystem) return;

    const settings = this.settingsSystem.getSettings();
    const audioConf = settings.audio || { master: 0.8, music: 0.6, sfx: 0.8, muted: false };

    const isMuted = audioConf.muted;
    const masterVol = isMuted ? 0 : audioConf.master;

    this.buses.master.gain.setValueAtTime(masterVol, this.ctx.currentTime);
    this.buses.music.gain.setValueAtTime(audioConf.music, this.ctx.currentTime);
    this.buses.ambience.gain.setValueAtTime(audioConf.music * 0.7, this.ctx.currentTime);
    this.buses.combat.gain.setValueAtTime(audioConf.sfx, this.ctx.currentTime);
    this.buses.ui.gain.setValueAtTime(audioConf.sfx, this.ctx.currentTime);
  }

  playUiClick() {
    if (!this.isUnlocked) return;
    this.kit.playUiClick(this.ctx, this.buses.ui);
  }

  playWhoosh() {
    if (!this.isUnlocked) return;
    this.kit.playWhoosh(this.ctx, this.buses.ui);
  }

  playHitSting() {
    if (!this.isUnlocked) return;
    this.kit.playHitSting(this.ctx, this.buses.combat);
  }

  playRarityReveal(rarity) {
    if (!this.isUnlocked) return;
    this.kit.playRarityReveal(this.ctx, this.buses.ui, rarity);
  }

  setMusicBed(bedId) {
    if (!this.isUnlocked || !this.musicEngine) { this._pendingBed = bedId; return; }
    this._pendingBed = null;
    bedId ? this.musicEngine.startBed(bedId) : this.musicEngine.stopBed();
  }
  duckMusic(db = -6, ms = 1500) { if (this.musicEngine) this.musicEngine.duck(db, ms); }
  playRoleMotif(role) { if (this.isUnlocked) this.kit.playRoleMotif(this.ctx, this.buses.ui, role); }

  playVictoryMotif() {
    if (!this.isUnlocked) return;
    this.duckMusic(-6, 2000);
    this.kit.playVictoryMotif(this.ctx, this.buses.ui);
  }

  playForgeHammer() {
    if (!this.isUnlocked) return;
    this.kit.playForgeHammer(this.ctx, this.buses.combat);
  }

  playSummonHum(durationMs = 1200) {
    if (!this.isUnlocked) return;
    this.kit.playSummonHum(this.ctx, this.buses.ui, durationMs);
  }

  playPityTick() {
    if (!this.isUnlocked) return;
    this.kit.playPityTick(this.ctx, this.buses.ui);
  }

  playCurrencyTick() {
    if (!this.isUnlocked) return;
    this.kit.playCurrencyTick(this.ctx, this.buses.ui);
  }

  playSpotlightSweep() {
    if (!this.isUnlocked) return;
    this.kit.playSpotlightSweep(this.ctx, this.buses.ui);
  }

  playCardFlip(index = 0) {
    if (!this.isUnlocked) return;
    this.kit.playCardFlip(this.ctx, this.buses.ui, index);
  }

  playShardAlchemy() {
    if (!this.isUnlocked) return;
    this.kit.playShardAlchemy(this.ctx, this.buses.ui);
  }

  playMythicCascade() {
    if (!this.isUnlocked) return;
    this.duckMusic(-6, 2000);
    this.kit.playMythicCascade(this.ctx, this.buses.ui);
  }

  onVisibilityChange() {
    if (!this.ctx) return;
    if (document.hidden) {
      this.ctx.suspend();
    } else if (this.isUnlocked) {
      this.ctx.resume();
    }
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.eventBus.off(EventNames.SETTINGS_UPDATED, this.onSettingsUpdated);
    if (this.musicEngine) {
      this.musicEngine.dispose();
      this.musicEngine = null;
    }
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
  }
}
