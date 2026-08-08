import { DamageNumberLayer } from '@/ui/components/DamageNumberLayer.js';
import { EventNames } from '@/config/EventNames.js';
import { SceneIds } from '@/config/SceneIds.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const HITSTOP_DURATION_MS = 70;
const SHAKE_NORMAL_PX = 2;
const SHAKE_CRIT_PX = 4;
const SHAKE_ULTIMATE_PX = 6;
const SHAKE_KILL_PX = 4;
const SHAKE_NORMAL_MS = 150;
const SHAKE_CRIT_MS = 300;
const SHAKE_KILL_MS = 250;
const DEFEAT_MOOD_PROFILE = 'hub_night';
const DEFEAT_XFADE_MS = 600;

// ─── CombatPresenter ──────────────────────────────────────────────────────────

/**
 * CombatPresenter — Event-driven combat visual/audio dispatcher.
 *
 * Listens to COMBAT_TURN_RESOLVED, COMBAT_UNIT_DIED, COMBAT_VICTORY,
 * and COMBAT_DEFEAT events. Spawns damage numbers, triggers camera shake,
 * calls Engine.pauseSim() for hitstop, and plays procedural audio.
 *
 * FIX BUG-020: Now queries the active scene's MoodDirector via SceneManager
 * instead of using a hardcoded reference to SpireVistaScene's MoodDirector.
 */
export class CombatPresenter {
  /**
   * @param {import('@/core/EventBus.js').EventBus} eventBus
   * @param {import('@/core/Engine.js').Engine} engine
   * @param {import('@/camera/CameraRig.js').CameraRig} cameraRig
   * @param {import('@/systems/audio/AudioManager.js').AudioManager} audioManager
   * @param {import('@/scene/vfx/VFXManager.js').VFXManager|null} vfxManager - Fallback VFXManager
   * @param {import('@/scene/lighting/MoodDirector.js').MoodDirector|null} moodDirector - Fallback MoodDirector
   * @param {import('@/scene/SceneManager.js').SceneManager|null} sceneManager - For active scene queries
   */
  constructor(eventBus, engine, cameraRig, audioManager, vfxManager = null, moodDirector = null, sceneManager = null) {
    this.eventBus = eventBus;
    this.engine = engine;
    this.cameraRig = cameraRig;
    this.audioManager = audioManager;
    this.sceneManager = sceneManager;

    // Fallback references (used if sceneManager is not available)
    this._fallbackVfxManager = vfxManager;
    this._fallbackMoodDirector = moodDirector;

    // Damage number layer
    this.dmgLayer = new DamageNumberLayer();

    // Bound handlers
    this._onTurnResolved = this._onTurnResolved.bind(this);
    this._onUnitDied = this._onUnitDied.bind(this);
    this._onVictory = this._onVictory.bind(this);
    this._onDefeat = this._onDefeat.bind(this);
    this._onFrameTick = this._onFrameTick.bind(this);

    // Subscribe to combat events
    this.eventBus.on(EventNames.COMBAT_TURN_RESOLVED, this._onTurnResolved);
    this.eventBus.on(EventNames.COMBAT_UNIT_DIED, this._onUnitDied);
    this.eventBus.on(EventNames.COMBAT_VICTORY, this._onVictory);
    this.eventBus.on(EventNames.COMBAT_DEFEAT, this._onDefeat);

    // NEW: drive damage-number lifecycle every frame
    this.eventBus.on(EventNames.FRAME_TICK, this._onFrameTick);

    logger.info('CombatPresenter initialized with dynamic scene MoodDirector resolution.');
  }

  // ─── Active Scene Queries (FIX BUG-020) ───────────────────────────────────

  /**
   * Gets the MoodDirector from the currently active scene.
   * Falls back to the injected MoodDirector if sceneManager is unavailable.
   * @returns {import('@/scene/lighting/MoodDirector.js').MoodDirector|null}
   */
  _getActiveMoodDirector() {
    if (this.sceneManager) {
      const activeScene = this.sceneManager.getActiveScene();
      if (activeScene && activeScene.moodDirector) {
        return activeScene.moodDirector;
      }
    }
    return this._fallbackMoodDirector;
  }

  /**
   * Gets the VFXManager from the currently active scene.
   * Falls back to the injected VFXManager if sceneManager is unavailable.
   * @returns {import('@/scene/vfx/VFXManager.js').VFXManager|null}
   */
  _getActiveVfxManager() {
    if (this.sceneManager) {
      const activeScene = this.sceneManager.getActiveScene();
      if (activeScene && activeScene.vfxManager) {
        return activeScene.vfxManager;
      }
    }
    return this._fallbackVfxManager;
  }

  // ─── Event Handlers ───────────────────────────────────────────────────────

  _onTurnResolved(payload) {
    const activeCam = this.cameraRig ? this.cameraRig.camera : null;
    if (!activeCam) return;

    const damage = payload.damage;
    const isCrit = payload.crit;
    const isHeal = payload.isHeal;
    const isUltimate = payload.kind === 'ultimate';

    // 1. Spawn Damage Number
    const text = isCrit ? `✦${damage}` : isHeal ? `+${damage}` : `${damage}`;
    const type = isCrit ? 'crit' : isHeal ? 'heal' : 'normal';
    this.dmgLayer.spawn(activeCam, payload.targetPos, text, type);

    // 2. Play Audio Impact
    if (this.audioManager) {
      this.audioManager.playHitSting();
    }

    // 3. Camera Shake
    if (this.cameraRig) {
      const shakePx = isUltimate ? SHAKE_ULTIMATE_PX : isCrit ? SHAKE_CRIT_PX : SHAKE_NORMAL_PX;
      const shakeMs = isCrit ? SHAKE_CRIT_MS : SHAKE_NORMAL_MS;
      this.cameraRig.triggerShake(shakePx, shakeMs);
    }

    // 4. Hitstop (70ms sim pause on Crit)
    if (isCrit && this.engine && typeof this.engine.pauseSim === 'function') {
      this.engine.pauseSim(HITSTOP_DURATION_MS);
    }

    // 5. Ultimate Moment (FeelTime dip + vignette)
    if (isUltimate) {
      if (payload.actorSide === 'hero' && this.audioManager) {
        this.audioManager.duckMusic(-6, 800);
        if (typeof this.audioManager.playRoleMotif === 'function') this.audioManager.playRoleMotif(payload.actorRole);
      }
      this._triggerUltimateMoment();
    }
  }

  _onUnitDied(payload) {
    // Hitstop on kill
    if (this.engine && typeof this.engine.pauseSim === 'function') {
      this.engine.pauseSim(HITSTOP_DURATION_MS);
    }

    // Camera shake on kill
    if (this.cameraRig) {
      this.cameraRig.triggerShake(SHAKE_KILL_PX, SHAKE_KILL_MS);
    }
  }

  _onVictory() {
    if (this.audioManager) {
      this.audioManager.playVictoryMotif();
    }

    if (this.cameraRig) {
      this.cameraRig.triggerShake(3, 200);
    }
  }

  _onDefeat() {
    // FIX BUG-020: Use active scene's MoodDirector, not hardcoded SpireVista's
    const moodDirector = this._getActiveMoodDirector();
    if (moodDirector) {
      moodDirector.applyProfile(DEFEAT_MOOD_PROFILE, DEFEAT_XFADE_MS);
    }
  }

  // ─── Frame Update (drives DamageNumberLayer lifecycle) ─────────────────────
  /**
   * Per-frame update from Engine's FRAME_TICK event.
   * Advances damage number fade/lifetime.
   * @param {{ deltaTime: number, timestamp: number }} payload
   */
  _onFrameTick({ deltaTime }) {
    if (this.dmgLayer) {
      this.dmgLayer.update(deltaTime * 1000); // FRAME_TICK deltaTime is in seconds
    }
  }

  // ─── Ultimate Moment ──────────────────────────────────────────────────────

  /**
   * Triggers the Ultimate Moment visual effect:
   * - 400ms FeelTime 0.3 dip (slow-mo)
   * - Vignette overlay flash
   * - Audio ducking
   */
  _triggerUltimateMoment() {
    logger.info('CombatPresenter: Ultimate Moment triggered.');

    // Vignette flash
    if (typeof document !== 'undefined') {
      const vignette = document.createElement('div');
      vignette.style.cssText = `
        position: fixed;
        inset: 0;
        background: radial-gradient(circle at 50% 50%, transparent 30%, rgba(139, 92, 246, 0.4) 100%);
        pointer-events: none;
        z-index: 9998;
        animation: ultimateVignette 400ms ease-out forwards;
      `;

      // Add keyframe animation if not already present
      if (!document.getElementById('ultimate-vignette-style')) {
        const style = document.createElement('style');
        style.id = 'ultimate-vignette-style';
        style.textContent = `
          @keyframes ultimateVignette {
            0% { opacity: 0; }
            30% { opacity: 1; }
            100% { opacity: 0; }
          }
        `;
        document.head.appendChild(style);
      }

      document.body.appendChild(vignette);
      setTimeout(() => {
        if (vignette.parentNode) {
          vignette.parentNode.removeChild(vignette);
        }
      }, 450);
    }
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  dispose() {
    this.eventBus.off(EventNames.COMBAT_TURN_RESOLVED, this._onTurnResolved);
    this.eventBus.off(EventNames.COMBAT_UNIT_DIED, this._onUnitDied);
    this.eventBus.off(EventNames.COMBAT_VICTORY, this._onVictory);
    this.eventBus.off(EventNames.COMBAT_DEFEAT, this._onDefeat);
    this.eventBus.off(EventNames.FRAME_TICK, this._onFrameTick); // NEW

    if (this.dmgLayer) {
      this.dmgLayer.dispose();
      this.dmgLayer = null;
    }

    this.sceneManager = null;
    this._fallbackVfxManager = null;
    this._fallbackMoodDirector = null;

    logger.debug('CombatPresenter disposed.');
  }
}