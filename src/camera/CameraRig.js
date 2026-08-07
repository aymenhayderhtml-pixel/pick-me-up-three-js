import * as THREE from 'three';
import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { CameraModes } from './CameraModes.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const TITLE_DRIFT_SPEED = 0.1;
const TITLE_DRIFT_AMPLITUDE = 1.5;
const TITLE_DRIFT_CENTER_X = -1.5;
const TITLE_POSITION_Y = 3.2;
const TITLE_POSITION_Z = 11.0;
const TITLE_LOOK_AT = Object.freeze([0, 2.5, 0]);

const SHAKE_MIN_DURATION_MS = 50;
const SHAKE_MAX_DURATION_MS = 600;

// ─── CameraRig ────────────────────────────────────────────────────────────────

/**
 * CameraRig — Sole owner of the THREE.PerspectiveCamera.
 *
 * Responsibilities:
 *   - Smooth framing adoption with interruptible blending
 *   - Mode-based behavior (STATIC, TITLE drift, ORBIT_SLOW)
 *   - Screen-space camera shake channel (combat feedback)
 *   - Reduced-motion accessibility (forced cuts, no drift)
 *
 * Zero per-frame allocations: all vectors are preallocated.
 */
export class CameraRig {
  /**
   * @param {import('@/core/EventBus.js').EventBus} eventBus
   */
  constructor(eventBus) {
    this.eventBus = eventBus;

    // ── Camera Instance ──
    const { FOV, NEAR, FAR, POSITION, LOOK_AT } = AppConfig.CAMERA;
    const aspect = typeof window !== 'undefined'
      ? window.innerWidth / Math.max(1, window.innerHeight)
      : 16 / 9;

    this.camera = new THREE.PerspectiveCamera(FOV, aspect, NEAR, FAR);

    // ── Mode State ──
    this.mode = CameraModes.STATIC;
    this.effectiveMode = CameraModes.STATIC;

    // ── Elapsed Time Accumulator (fixes BUG-001) ──
    this.elapsedTime = 0;

    // ── Blend Interpolation State ──
    this.isBlending = false;
    this.blendProgress = 1.0;
    this.blendDuration = AppConfig.CAMERA.blendSeconds;

    // Preallocated pose vectors (zero-GC frame loop)
    this.startPosition = new THREE.Vector3(...POSITION);
    this.targetPosition = new THREE.Vector3(...POSITION);
    this.currentPosition = new THREE.Vector3(...POSITION);

    this.startLookAt = new THREE.Vector3(...LOOK_AT);
    this.targetLookAt = new THREE.Vector3(...LOOK_AT);
    this.currentLookAt = new THREE.Vector3(...LOOK_AT);

    this.startFov = FOV;
    this.targetFov = FOV;
    this.currentFov = FOV;

    // ── Orbital State ──
    this.orbitRadius = 10;
    this.orbitAngle = 0;
    this.orbitHeight = 3;

    // ── Camera Shake Channel ──
    this.shakeAmplitude = 0;
    this.shakeDuration = 0;
    this.shakeTimer = 0;
    this._shakeOffsetX = 0;
    this._shakeOffsetY = 0;

    // ── Accessibility ──
    this.isReducedMotion = false;
    this._mediaQuery = null;
    this._onMediaChange = this._onMediaChange.bind(this);
    this._initReducedMotionListener();

    // ── Initial Camera Sync ──
    this.camera.position.copy(this.currentPosition);
    this.camera.lookAt(this.currentLookAt);

    logger.info('CameraRig initialized with blend, orbit, shake, and reduced-motion support.');
  }

  // ─── Reduced Motion ───────────────────────────────────────────────────────

  _initReducedMotionListener() {
    if (typeof window === 'undefined' || !window.matchMedia) return;

    this._mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.isReducedMotion = this._mediaQuery.matches;

    if (this._mediaQuery.addEventListener) {
      this._mediaQuery.addEventListener('change', this._onMediaChange);
    } else if (this._mediaQuery.addListener) {
      // Safari < 14 fallback
      this._mediaQuery.addListener(this._onMediaChange);
    }
  }

  _onMediaChange(e) {
    this.isReducedMotion = e.matches;
    this._updateEffectiveMode();
    logger.info(`CameraRig: Reduced motion preference changed to ${e.matches}.`);
  }

  // ─── Mode Management ──────────────────────────────────────────────────────

  _updateEffectiveMode() {
    const previousEffective = this.effectiveMode;

    this.effectiveMode = this.isReducedMotion
      ? CameraModes.STATIC
      : this.mode;

    if (previousEffective !== this.effectiveMode) {
      this.eventBus.emit(EventNames.CAMERA_MODE_CHANGED, {
        mode: this.mode,
        effectiveMode: this.effectiveMode,
        reason: this.isReducedMotion
          ? 'accessibility_reduced_motion'
          : 'mode_adopted'
      });
    }
  }

  /**
   * Sets the camera mode directly.
   * Used by DebugOverlay camera buttons.
   *
   * @param {string} mode - One of CameraModes values.
   * @param {Object} [options]
   * @param {number} [options.blendSeconds] - Override blend duration.
   */
  setMode(mode, options = {}) {
    if (!mode || !Object.values(CameraModes).includes(mode)) {
      logger.warn(`CameraRig.setMode: Unknown mode "${mode}". Ignoring.`);
      return;
    }

    this.mode = mode;
    this._updateEffectiveMode();

    // For ORBIT_SLOW, ensure orbit parameters are derived from current target
    if (mode === CameraModes.ORBIT_SLOW) {
      const dx = this.currentPosition.x - this.targetLookAt.x;
      const dz = this.currentPosition.z - this.targetLookAt.z;
      this.orbitRadius = Math.sqrt(dx * dx + dz * dz) || 10;
      this.orbitAngle = Math.atan2(dz, dx);
      this.orbitHeight = this.currentPosition.y;
    }

    if (typeof options.blendSeconds === 'number') {
      this.blendDuration = this.isReducedMotion ? 0 : options.blendSeconds;
      this.isBlending = this.blendDuration > 0;
      this.blendProgress = 0;
    }

    logger.debug(`CameraRig: Mode set to ${mode} (effective: ${this.effectiveMode}).`);
  }

  // ─── Public API ───────────────────────────────────────────────────────────

  /** @returns {THREE.PerspectiveCamera} */
  getCamera() {
    return this.camera;
  }

  /**
   * Adopts a new camera framing from a scene's getCameraFraming().
   * Interruptible: retargets from current interpolated pose without pops.
   *
   * @param {Object} framing - Scene framing request.
   * @param {Object} [options]
   * @param {boolean} [options.firstActivation] - Skip blend on first boot.
   */
  adoptFraming(framing, options = {}) {
    if (!framing) return;

    const firstActivation = options.firstActivation || false;
    const requestedMode = framing.mode || CameraModes.STATIC;

    this.mode = requestedMode;
    this._updateEffectiveMode();

    // Interrupt existing blend: start from current interpolated pose
    this.startPosition.copy(this.currentPosition);
    this.startLookAt.copy(this.currentLookAt);
    this.startFov = this.currentFov;

    // Extract target pose from framing
    if (framing.position) this.targetPosition.set(...framing.position);
    if (framing.lookAt) this.targetLookAt.set(...framing.lookAt);
    this.targetFov = typeof framing.fov === 'number' ? framing.fov : AppConfig.CAMERA.FOV;

    // Derive orbit parameters from target pose
    if (framing.position && framing.lookAt) {
      const dx = framing.position[0] - framing.lookAt[0];
      const dz = framing.position[2] - framing.lookAt[2];
      this.orbitRadius = Math.sqrt(dx * dx + dz * dz) || 10;
      this.orbitAngle = Math.atan2(dz, dx);
      this.orbitHeight = framing.position[1];
    }

    // Determine blend duration
    if (firstActivation || this.isReducedMotion) {
      this.blendDuration = 0;
    } else {
      this.blendDuration = typeof framing.blendSeconds === 'number'
        ? framing.blendSeconds
        : AppConfig.CAMERA.blendSeconds;
    }

    if (this.blendDuration <= 0) {
      // Instant cut
      this.currentPosition.copy(this.targetPosition);
      this.currentLookAt.copy(this.targetLookAt);
      this.currentFov = this.targetFov;
      this.camera.position.copy(this.currentPosition);
      this.camera.lookAt(this.currentLookAt);

      if (Math.abs(this.camera.fov - this.currentFov) > 0.001) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }

      this.isBlending = false;
      this.blendProgress = 1.0;
    } else {
      this.isBlending = true;
      this.blendProgress = 0.0;
    }

    this.eventBus.emit(EventNames.CAMERA_FOCUS_CHANGED, {
      lookAt: [this.targetLookAt.x, this.targetLookAt.y, this.targetLookAt.z]
    });
  }

  /**
   * Triggers a decaying screen-space pixel shake.
   * Called by CombatPresenter on crits, kills, and ultimates.
   *
   * @param {number} amplitudePx - Peak shake amplitude in pixels.
   * @param {number} decayMs - Total shake duration in milliseconds.
   */
  triggerShake(amplitudePx = 4, decayMs = 200) {
    if (this.isReducedMotion) return;

    this.shakeAmplitude = amplitudePx;
    this.shakeDuration = Math.max(SHAKE_MIN_DURATION_MS, Math.min(SHAKE_MAX_DURATION_MS, decayMs));
    this.shakeTimer = this.shakeDuration;
  }

  // ─── Frame Update ─────────────────────────────────────────────────────────

  /**
   * Per-frame update. Called by SceneManager.update().
   * Zero allocations.
   *
   * @param {number} deltaSeconds - Frame delta in seconds.
   */
  onFrame(deltaSeconds) {
    // Accumulate elapsed time (fixes BUG-001: elapsedSeconds was undefined)
    this.elapsedTime += deltaSeconds;

    let fovChanged = false;

    // ── 1. Advance Blend Interpolation ──
    if (this.isBlending) {
      this.blendProgress += deltaSeconds / this.blendDuration;

      if (this.blendProgress >= 1.0) {
        this.blendProgress = 1.0;
        this.isBlending = false;
      }

      // Smoothstep easing: t² × (3 − 2t)
      const t = this.blendProgress;
      const smoothT = t * t * (3 - 2 * t);

      this.currentPosition.lerpVectors(this.startPosition, this.targetPosition, smoothT);
      this.currentLookAt.lerpVectors(this.startLookAt, this.targetLookAt, smoothT);

      const fovDiff = this.targetFov - this.startFov;
      if (Math.abs(fovDiff) > 0.01) {
        this.currentFov = this.startFov + fovDiff * smoothT;
        fovChanged = true;
      }
    }

    // ── 2. Mode Behavior Update ──
    if (this.effectiveMode === CameraModes.TITLE) {
      // Slow lateral drift for title screen (uses this.elapsedTime, not undefined var)
      const driftX = TITLE_DRIFT_CENTER_X +
        Math.sin(this.elapsedTime * TITLE_DRIFT_SPEED) * TITLE_DRIFT_AMPLITUDE;

      this.currentPosition.set(driftX, TITLE_POSITION_Y, TITLE_POSITION_Z);
      this.currentLookAt.set(...TITLE_LOOK_AT);

    } else if (!this.isBlending && this.effectiveMode === CameraModes.ORBIT_SLOW) {
      // Orbital drift around target focus point
      this.orbitAngle += AppConfig.CAMERA.orbitSpeedRadPerSec * deltaSeconds;
      this.currentPosition.x = this.targetLookAt.x + Math.cos(this.orbitAngle) * this.orbitRadius;
      this.currentPosition.z = this.targetLookAt.z + Math.sin(this.orbitAngle) * this.orbitRadius;
      this.currentPosition.y = this.orbitHeight;
      this.currentLookAt.copy(this.targetLookAt);
    }

    // ── 3. Camera Shake ──
    this._shakeOffsetX = 0;
    this._shakeOffsetY = 0;

    if (this.shakeTimer > 0) {
      this.shakeTimer -= deltaSeconds * 1000;

      if (this.shakeTimer <= 0) {
        this.shakeTimer = 0;
      } else {
        // Linear decay from full amplitude to zero
        const decayFactor = this.shakeTimer / this.shakeDuration;
        const amplitude = this.shakeAmplitude * decayFactor;

        // Pseudo-random oscillation using elapsed time
        this._shakeOffsetX = (Math.random() - 0.5) * 2 * amplitude;
        this._shakeOffsetY = (Math.random() - 0.5) * 2 * amplitude;
      }
    }

    // ── 4. Apply Camera Transform ──
    this.camera.position.copy(this.currentPosition);
    this.camera.lookAt(this.currentLookAt);

    // Apply shake as a post-lookAt offset in camera-local screen space
    if (this._shakeOffsetX !== 0 || this._shakeOffsetY !== 0) {
      // Convert pixel offset to world-space offset at camera distance
      const dist = this.currentPosition.distanceTo(this.currentLookAt);
      const fovRad = THREE.MathUtils.degToRad(this.currentFov);
      const worldPerPixel = (2 * dist * Math.tan(fovRad * 0.5)) /
        Math.max(1, this.camera.aspect * this.camera.getWorldHeight?.() || window.innerHeight);

      // Simplified: apply shake as small positional offset
      const shakeScale = dist * 0.001;
      this.camera.position.x += this._shakeOffsetX * shakeScale;
      this.camera.position.y += this._shakeOffsetY * shakeScale;
    }

    if (fovChanged) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  // ─── Resize ───────────────────────────────────────────────────────────────

  /**
   * Handles viewport resize. Called by SceneManager.resize().
   * @param {{ width: number, height: number, aspectRatio: number, pixelRatio: number }} viewport
   */
  resize(viewport) {
    if (!this.camera || !viewport) return;
    this.camera.aspect = viewport.aspectRatio;
    this.camera.updateProjectionMatrix();
  }

  // ─── State Query ──────────────────────────────────────────────────────────

  /**
   * Returns a snapshot of the rig state for debug overlay.
   * @returns {Object}
   */
  getRigState() {
    return {
      mode: this.mode,
      effectiveMode: this.effectiveMode,
      isBlending: this.isBlending,
      blendProgress: this.blendProgress,
      fov: this.currentFov,
      position: [
        this.currentPosition.x,
        this.currentPosition.y,
        this.currentPosition.z
      ],
      lookAt: [
        this.currentLookAt.x,
        this.currentLookAt.y,
        this.currentLookAt.z
      ]
    };
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  dispose() {
    if (this._mediaQuery) {
      if (this._mediaQuery.removeEventListener) {
        this._mediaQuery.removeEventListener('change', this._onMediaChange);
      } else if (this._mediaQuery.removeListener) {
        this._mediaQuery.removeListener(this._onMediaChange);
      }
      this._mediaQuery = null;
    }

    this.camera = null;
    this.eventBus = null;

    logger.debug('CameraRig disposed.');
  }
}