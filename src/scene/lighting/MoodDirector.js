import * as THREE from 'three';
import moodCatData from '@/data/presentation/moodProfiles.json';
import missionsData from '@/data/missions/missions.json';
import { PresentationTimings } from '@/config/PresentationTimings.js';
import { AppConfig } from '@/config/AppConfig.js';
import { logger } from '@/utils/logger.js';

// ─── Safety Floor Constants ───────────────────────────────────────────────────

const MIN_HEMI_INTENSITY = 0.15;
const MIN_KEY_INTENSITY = 0.25;
const MIN_FOG_DENSITY = 0.005;
const MAX_FOG_DENSITY = 0.08;

// ─── Boot-Time Data Validation ────────────────────────────────────────────────

/**
 * Validates that all mission regionIds have corresponding mood profiles.
 * Called at module load time.
 */
export function validateMissionRegionProfiles() {
  const profileKeys = new Set(Object.keys(moodCatData));
  const missing = [];

  missionsData.forEach(m => {
    if (!m.regionId) {
      missing.push(`Mission [${m.id}] missing regionId`);
      return;
    }
    const normalizedKey = m.regionId.replace('.', '_');
    if (!profileKeys.has(normalizedKey) && !profileKeys.has(m.regionId)) {
      missing.push(`Mission [${m.id}] has unmapped regionId [${m.regionId}]`);
    }
  });

  if (missing.length > 0) {
    const errorMsg = `[ERR_PRESENTATION_DATA_INVALID] Boot Validation Error: ${missing.join('; ')}`;
    if (AppConfig.debug?.sceneSwitcherEnabled) {
      logger.error(errorMsg);
    } else {
      logger.warn(
        `PROD WARN: Mission region data mismatch detected: ` +
        `${missing.join('; ')}. Fallbacks will be applied.`
      );
    }
  } else {
    logger.info('Presentation Data Integrity: All mission region profiles cross-validated successfully.');
  }
}

// ─── MoodDirector ─────────────────────────────────────────────────────────────

/**
 * MoodDirector — Catalogue-driven lighting & fog crossfader.
 *
 * Responsibilities:
 *   - Crossfade between mood profiles over T_MOOD_XFADE (600ms)
 *   - Veil Tide oscillator (3.5-minute hub_dusk ↔ hub_night cycle)
 *   - Safety floors to prevent uninitialized light collapse
 *   - Region-tinted battle lighting via mission regionId mapping
 *
 * Performance:
 *   - Zero per-frame allocations (all Color temporaries preallocated)
 *   - Single update() call per frame from scene onUpdate()
 */
export class MoodDirector {
  constructor() {
    // ── Profile Catalogue ──
    this.profiles = new Map();
    Object.values(moodCatData).forEach(p => this.profiles.set(p.id, Object.freeze(p)));

    // Guarantee battle_neutral exists
    if (!this.profiles.has('battle_neutral')) {
      this.profiles.set('battle_neutral', Object.freeze({
        id: 'battle_neutral',
        hemi: { color: '#dbeafe', intensity: 0.6 },
        key: { color: '#e5b849', intensity: 1.4, angle: [5, 12, 8] },
        accent: { color: '#8b5cf6', intensity: 0.8 },
        fog: { color: '#07090e', density: 0.012 },
        exposureOffset: 0.0
      }));
    }

    // ── Crossfade State ──
    this.currentProfile = this.profiles.get('battle_neutral');
    this.targetProfile = null;
    this.crossfadeTimer = 0;
    this.crossfadeDuration = PresentationTimings.T_MOOD_XFADE || 600;
    this.isCrossfading = false;

    // ── Veil Tide Oscillator (3.5-minute dusk ↔ night lerp) ──
    this.tideEnabled = false;
    this.tideTime = 0;
    this.tideCycleMs = PresentationTimings.T_TIDE || 210000;

    // ── Three.js Light References ──
    this.hemiLight = null;
    this.keyLight = null;
    this.accentLight = null;
    this.fog = null;

    // ── Preallocated Temporaries (fixes BUG-016: zero per-frame allocation) ──
    this._colorA = new THREE.Color();
    this._colorB = new THREE.Color();
    this._colorTemp = new THREE.Color();

    // ── Boot Data Validation ──
    validateMissionRegionProfiles();

    logger.info('MoodDirector initialized with catalogue mood profiles & safety floors.');
  }

  // ─── Light Wiring ─────────────────────────────────────────────────────────

  /**
   * Assigns scene lights and fog to the director.
   * @param {THREE.HemisphereLight} hemi
   * @param {THREE.DirectionalLight} key
   * @param {THREE.PointLight} accent
   * @param {THREE.FogExp2|THREE.Fog} fog
   */
  setLights(hemi, key, accent, fog) {
    this.hemiLight = hemi;
    this.keyLight = key;
    this.accentLight = accent;
    this.fog = fog;
    this.enforceSafetyFloors();
  }

  /**
   * Defensive light creation if references are missing.
   * @param {THREE.Group} [targetSceneGroup]
   */
  ensureLightsExist(targetSceneGroup = null) {
    if (!this.hemiLight) {
      logger.warn('MoodDirector: Hemi light missing. Defensive creation of fallback HemisphereLight.');
      this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.6);
      if (targetSceneGroup) targetSceneGroup.add(this.hemiLight);
    }
    if (!this.keyLight) {
      logger.warn('MoodDirector: Key light missing. Defensive creation of fallback DirectionalLight.');
      this.keyLight = new THREE.DirectionalLight(0xe5b849, 1.4);
      this.keyLight.position.set(5, 12, 8);
      if (targetSceneGroup) targetSceneGroup.add(this.keyLight);
    }
  }

  // ─── Profile Resolution ───────────────────────────────────────────────────

  /**
   * Resolves a profile by ID with dot-to-underscore normalization and fallback.
   * @param {string|null} profileId
   * @returns {Object} Frozen profile object.
   */
  resolveProfile(profileId) {
    if (!profileId) return this.profiles.get('battle_neutral');

    // 1. Direct lookup
    if (this.profiles.has(profileId)) {
      return this.profiles.get(profileId);
    }

    // 2. Dot-to-underscore normalization (e.g. "region.watchtower" -> "region_watchtower")
    const normalized = profileId.replace('.', '_');
    if (this.profiles.has(normalized)) {
      return this.profiles.get(normalized);
    }

    // 3. Fallback to battle_neutral
    logger.warn(`MoodDirector WARN: Unknown region profileId "${profileId}". Fallback to [battle_neutral].`);
    return this.profiles.get('battle_neutral');
  }

  // ─── Profile Application ──────────────────────────────────────────────────

  /**
   * Applies a mood profile instantly or with crossfade.
   * @param {string} rawProfileId
   * @param {number} [durationMs=0] - Crossfade duration. 0 = instant.
   * @param {THREE.Group} [targetSceneGroup] - For defensive light creation.
   */
  applyProfile(rawProfileId, durationMs = 0, targetSceneGroup = null) {
    this.ensureLightsExist(targetSceneGroup);
    const profile = this.resolveProfile(rawProfileId);

    // If currentProfile is null, initialize it
    if (!this.currentProfile) {
      this.currentProfile = this.profiles.get('battle_neutral') || profile;
    }

    if (durationMs <= 0) {
      this.currentProfile = profile;
      this.targetProfile = null;
      this.isCrossfading = false;
      this.applyInstant(profile);
      logger.info(`MoodDirector: Applied profile [${profile.id}] instantly.`);
    } else {
      this.targetProfile = profile;
      this.crossfadeDuration = durationMs;
      this.crossfadeTimer = 0;
      this.isCrossfading = true;
      logger.info(
        `MoodDirector: Crossfading from [${this.currentProfile.id}] ` +
        `to [${profile.id}] over ${durationMs}ms.`
      );
    }

    this.logDiagnostics(profile);
  }

  /**
   * Applies a profile instantly with zero allocation.
   * @param {Object} p - Frozen profile object.
   */
  applyInstant(p) {
    if (this.hemiLight) {
      this._colorTemp.setStyle(p.hemi.color);
      this.hemiLight.color.copy(this._colorTemp);
      this.hemiLight.intensity = p.hemi.intensity;
    }

    if (this.keyLight) {
      this._colorTemp.setStyle(p.key.color);
      this.keyLight.color.copy(this._colorTemp);
      this.keyLight.intensity = p.key.intensity;
      if (p.key.angle) {
        this.keyLight.position.set(p.key.angle[0], p.key.angle[1], p.key.angle[2]);
      }
    }

    if (this.accentLight) {
      this._colorTemp.setStyle(p.accent.color);
      this.accentLight.color.copy(this._colorTemp);
      this.accentLight.intensity = p.accent.intensity;
    }

    if (this.fog) {
      this._colorTemp.setStyle(p.fog.color);
      if (this.fog.color) this.fog.color.copy(this._colorTemp);
      if (this.fog.density !== undefined && p.fog.density !== undefined) {
        this.fog.density = p.fog.density;
      }
    }

    this.enforceSafetyFloors();
  }

  // ─── Veil Tide ────────────────────────────────────────────────────────────

  startVeilTide() {
    this.tideEnabled = true;
    this.tideTime = 0;
  }

  stopVeilTide() {
    this.tideEnabled = false;
  }

  // ─── Frame Update ─────────────────────────────────────────────────────────

  /**
   * Per-frame update. Called by scene onUpdate().
   * Zero allocations.
   * @param {number} dtMs - Delta time in milliseconds.
   */
  update(dtMs) {
    // ── Crossfade Progress ──
    if (this.isCrossfading && this.targetProfile) {
      if (!this.currentProfile) {
        this.currentProfile = this.profiles.get('battle_neutral');
      }

      this.crossfadeTimer += dtMs;
      const progress = Math.min(1.0, this.crossfadeTimer / this.crossfadeDuration);
      this.lerpProfiles(this.currentProfile, this.targetProfile, progress);

      if (progress >= 1.0) {
        this.currentProfile = this.targetProfile;
        this.targetProfile = null;
        this.isCrossfading = false;
      }
      return;
    }

    // ── Veil Tide Oscillator ──
    if (this.tideEnabled) {
      this.tideTime += dtMs;
      const phase = (Math.sin((this.tideTime / this.tideCycleMs) * Math.PI * 2) + 1) / 2;
      const dusk = this.profiles.get('hub_dusk');
      const night = this.profiles.get('hub_night');
      if (dusk && night) {
        this.lerpProfiles(dusk, night, phase);
      }
    }

    this.enforceSafetyFloors();
  }

  /**
   * Linearly interpolates between two profiles.
   * Zero allocation: uses preallocated Color temporaries.
   * @param {Object} pA - Source profile.
   * @param {Object} pB - Target profile.
   * @param {number} factor - Interpolation factor [0..1].
   */
  lerpProfiles(pA, pB, factor) {
    if (this.hemiLight) {
      this._colorA.setStyle(pA.hemi.color);
      this._colorB.setStyle(pB.hemi.color);
      this.hemiLight.color.copy(this._colorA).lerp(this._colorB, factor);
      this.hemiLight.intensity = THREE.MathUtils.lerp(pA.hemi.intensity, pB.hemi.intensity, factor);
    }

    if (this.keyLight) {
      this._colorA.setStyle(pA.key.color);
      this._colorB.setStyle(pB.key.color);
      this.keyLight.color.copy(this._colorA).lerp(this._colorB, factor);
      this.keyLight.intensity = THREE.MathUtils.lerp(pA.key.intensity, pB.key.intensity, factor);
    }

    if (this.accentLight) {
      this._colorA.setStyle(pA.accent.color);
      this._colorB.setStyle(pB.accent.color);
      this.accentLight.color.copy(this._colorA).lerp(this._colorB, factor);
      this.accentLight.intensity = THREE.MathUtils.lerp(pA.accent.intensity, pB.accent.intensity, factor);
    }

    if (this.fog) {
      this._colorA.setStyle(pA.fog.color);
      this._colorB.setStyle(pB.fog.color);
      if (this.fog.color) this.fog.color.copy(this._colorA).lerp(this._colorB, factor);
      if (this.fog.density !== undefined &&
        pA.fog?.density !== undefined &&
        pB.fog?.density !== undefined) {
        this.fog.density = THREE.MathUtils.lerp(pA.fog.density, pB.fog.density, factor);
      }
    }

    this.enforceSafetyFloors();
  }

  // ─── Safety Floors ────────────────────────────────────────────────────────

  /**
   * Enforces mandatory minimum intensity/density floors.
   * Prevents uninitialized light collapse (INC-001 Phase 2 fix).
   */
  enforceSafetyFloors() {
    if (this.hemiLight) {
      this.hemiLight.intensity = Math.max(MIN_HEMI_INTENSITY, this.hemiLight.intensity);
    }
    if (this.keyLight) {
      this.keyLight.intensity = Math.max(MIN_KEY_INTENSITY, this.keyLight.intensity);
    }
    if (this.fog && this.fog.density !== undefined) {
      this.fog.density = Math.min(MAX_FOG_DENSITY, Math.max(MIN_FOG_DENSITY, this.fog.density));
    }
  }

  // ─── Diagnostics ──────────────────────────────────────────────────────────

  /**
   * Logs diagnostic info for the current profile application.
   * @param {Object} profile
   */
  logDiagnostics(profile) {
    const hemiInt = this.hemiLight ? this.hemiLight.intensity.toFixed(2) : 'N/A';
    const keyInt = this.keyLight ? this.keyLight.intensity.toFixed(2) : 'N/A';
    const fogInfo = this.fog
      ? (this.fog.density !== undefined
        ? `density:${this.fog.density.toFixed(3)}`
        : `near/far:${this.fog.near}/${this.fog.far}`)
      : 'NONE';

    logger.debug(
      `MoodDirector Diagnostics: Profile [${profile.id}] | ` +
      `Hemi: ${hemiInt} | Key: ${keyInt} | Fog: ${fogInfo}`
    );
  }
}