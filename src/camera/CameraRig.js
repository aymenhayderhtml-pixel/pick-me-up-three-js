import * as THREE from 'three';
import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { CameraModes } from './CameraModes.js';
import { logger } from '@/utils/logger.js';

export class CameraRig {
  constructor(eventBus) {
    this.eventBus = eventBus;

    // Single Camera Instance
    const { FOV, NEAR, FAR, POSITION, LOOK_AT } = AppConfig.CAMERA;
    this.camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, NEAR, FAR);

    // Modes & Effective State
    this.mode = CameraModes.STATIC;
    this.effectiveMode = CameraModes.STATIC;

    // Preallocated Vectors for Zero-Allocation Frame Loops
    this.startPosition = new THREE.Vector3(...POSITION);
    this.targetPosition = new THREE.Vector3(...POSITION);
    this.currentPosition = new THREE.Vector3(...POSITION);

    this.startLookAt = new THREE.Vector3(...LOOK_AT);
    this.targetLookAt = new THREE.Vector3(...LOOK_AT);
    this.currentLookAt = new THREE.Vector3(...LOOK_AT);

    this.startFov = FOV;
    this.targetFov = FOV;
    this.currentFov = FOV;

    // Transition & Blending State
    this.isBlending = false;
    this.blendProgress = 1.0;
    this.blendDuration = AppConfig.CAMERA.blendSeconds;

    // Orbital State
    this.orbitRadius = 10;
    this.orbitAngle = 0;
    this.orbitHeight = 3;

    // Reduced Motion Detection
    this.isReducedMotion = false;
    this.onMediaChange = this.onMediaChange.bind(this);
    this.initReducedMotionListener();

    // Initial Camera Transform Sync
    this.camera.position.copy(this.currentPosition);
    this.camera.lookAt(this.currentLookAt);

    logger.info('CameraRig initialized and ready for framing provider seam.');
  }

  initReducedMotionListener() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.isReducedMotion = mediaQuery.matches;
      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', this.onMediaChange);
      }
    }
  }

  onMediaChange(e) {
    this.isReducedMotion = e.matches;
    this.updateEffectiveMode();
  }

  updateEffectiveMode() {
    const previousEffective = this.effectiveMode;
    if (this.isReducedMotion) {
      this.effectiveMode = CameraModes.STATIC;
    } else {
      this.effectiveMode = this.mode;
    }

    if (previousEffective !== this.effectiveMode) {
      this.eventBus.emit(EventNames.CAMERA_MODE_CHANGED, {
        mode: this.mode,
        effectiveMode: this.effectiveMode,
        reason: this.isReducedMotion ? 'accessibility_reduced_motion' : 'mode_adopted'
      });
    }
  }

  getCamera() {
    return this.camera;
  }

  adoptFraming(framing, options = {}) {
    if (!framing) return;

    const firstActivation = options.firstActivation || false;
    const requestedMode = framing.mode || CameraModes.STATIC;
    this.mode = requestedMode;
    this.updateEffectiveMode();

    // Interrupt existing blend seamlessly: start lerp from current position/lookAt/fov
    this.startPosition.copy(this.currentPosition);
    this.startLookAt.copy(this.currentLookAt);
    this.startFov = this.currentFov;

    // Extract target pose
    if (framing.position) this.targetPosition.set(...framing.position);
    if (framing.lookAt) this.targetLookAt.set(...framing.lookAt);
    this.targetFov = framing.fov || AppConfig.CAMERA.FOV;

    // Calculate Orbit Parameters
    if (framing.position && framing.lookAt) {
      const dx = framing.position[0] - framing.lookAt[0];
      const dz = framing.position[2] - framing.lookAt[2];
      this.orbitRadius = Math.sqrt(dx * dx + dz * dz);
      this.orbitAngle = Math.atan2(dz, dx);
      this.orbitHeight = framing.position[1];
    }

    // Determine Blend Duration
    if (firstActivation || this.isReducedMotion) {
      this.blendDuration = 0;
    } else {
      this.blendDuration = typeof framing.blendSeconds === 'number'
        ? framing.blendSeconds
        : AppConfig.CAMERA.blendSeconds;
    }

    if (this.blendDuration <= 0) {
      // Instant Cut
      this.currentPosition.copy(this.targetPosition);
      this.currentLookAt.copy(this.targetLookAt);
      this.currentFov = this.targetFov;
      this.camera.position.copy(this.currentPosition);
      this.camera.lookAt(this.currentLookAt);
      if (this.camera.fov !== this.currentFov) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      this.isBlending = false;
      this.blendProgress = 1.0;
    } else {
      // Start Smooth Glide Transition
      this.isBlending = true;
      this.blendProgress = 0.0;
    }

    this.eventBus.emit(EventNames.CAMERA_FOCUS_CHANGED, {
      lookAt: [this.targetLookAt.x, this.targetLookAt.y, this.targetLookAt.z]
    });
  }

  onFrame(deltaSeconds) {
    let fovChanged = false;

    // 1. Advance Blending Interpolation
    if (this.isBlending) {
      this.blendProgress += deltaSeconds / this.blendDuration;
      if (this.blendProgress >= 1.0) {
        this.blendProgress = 1.0;
        this.isBlending = false;
      }

      // Smoothstep easing formula: t * t * (3 - 2 * t)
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

    // 2. Mode Behavior Update (ORBIT_SLOW)
    if (!this.isBlending && this.effectiveMode === CameraModes.ORBIT_SLOW) {
      this.orbitAngle += AppConfig.CAMERA.orbitSpeedRadPerSec * deltaSeconds;
      this.currentPosition.x = this.targetLookAt.x + Math.cos(this.orbitAngle) * this.orbitRadius;
      this.currentPosition.z = this.targetLookAt.z + Math.sin(this.orbitAngle) * this.orbitRadius;
      this.currentPosition.y = this.orbitHeight;
      this.currentLookAt.copy(this.targetLookAt);
    }

    // 3. Apply Camera Matrix Updates
    this.camera.position.copy(this.currentPosition);
    this.camera.lookAt(this.currentLookAt);

    if (fovChanged) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  resize(viewport) {
    if (this.camera) {
      this.camera.aspect = viewport.aspectRatio;
      this.camera.updateProjectionMatrix();
    }
  }

  getRigState() {
    return {
      mode: this.mode,
      effectiveMode: this.effectiveMode,
      isBlending: this.isBlending,
      blendProgress: this.blendProgress,
      fov: this.currentFov,
      position: [this.currentPosition.x, this.currentPosition.y, this.currentPosition.z],
      lookAt: [this.currentLookAt.x, this.currentLookAt.y, this.currentLookAt.z]
    };
  }

  dispose() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (mediaQuery.removeEventListener) {
        mediaQuery.removeEventListener('change', this.onMediaChange);
      }
    }
    logger.debug('CameraRig disposed.');
  }
}
