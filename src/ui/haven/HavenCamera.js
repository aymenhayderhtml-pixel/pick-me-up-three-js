import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const IDLE_BREATH_AMPLITUDE = 0.018; // Scale oscillation amplitude (1.0 ± 0.018)
const IDLE_BREATH_PERIOD_SEC = 30;   // Full breath cycle duration
const IDLE_DRIFT_X_AMPLITUDE = 8;    // Max horizontal drift in pixels
const IDLE_DRIFT_Y_AMPLITUDE = 5;    // Max vertical drift in pixels
const IDLE_DRIFT_SPEED = 0.2;        // Drift oscillation speed multiplier

const FLY_TO_EASE_EXPONENT = 3;      // Cubic ease-out exponent
const VISIT_BEAT_MS = 250;           // Pause at destination before callback

const MOBILE_BREAKPOINT_PX = 768;    // Disable camera animation on mobile

// ─── HavenCamera ──────────────────────────────────────────────────────────────

/**
 * HavenCamera — 2D Virtual Camera for the Spire Haven Diorama
 *
 * Controls the `transform: translate(px, py) scale(s)` of the camera stage
 * container, providing:
 *   - Idle breathing motion (scale 1.0 → 1.04 over 30s) + subtle pan drift
 *   - Cinematic fly-to (scale 1.6 at district anchor over 700ms E_CAM)
 *   - 250ms visit beat before state transition callback
 *   - Return ease-out from last visited district over 900ms
 *   - Counter-scaled CSS variable `--cam-scale` for plaque legibility
 *
 * Fixes applied:
 *   - setInterval replaced with requestAnimationFrame for idle drift
 *   - Bounds clamping to prevent stage from leaving viewport
 *   - Reduced-motion media query listener for reactivity
 */
export class HavenCamera {
  /**
   * @param {HTMLElement} stageEl - The camera stage container to transform.
   * @param {HTMLElement} viewportEl - The parent viewport for bounds calculation.
   */
  constructor(stageEl, viewportEl) {
    this.stage = stageEl;
    this.viewport = viewportEl;

    // ── Current Transform State ──
    this.scale = 1.0;
    this.x = 0;
    this.y = 0;

    // ── Target Transform State (for fly-to) ──
    this.targetScale = 1.0;
    this.targetX = 0;
    this.targetY = 0;

    // ── Animation State ──
    this.isAnimating = false;
    this.idleTime = 0;
    this.idleAnimFrameId = null;

    // ── Last Visited District (for return ease) ──
    this.lastDistrictAnchor = null;

    // ── Accessibility ──
    this.isReducedMotion = false;
    this._mediaQuery = null;
    this._onMediaChange = this._onMediaChange.bind(this);
    this._initReducedMotionListener();

    // ── Bound Animation Loop ──
    this._idleLoop = this._idleLoop.bind(this);
  }

  // ─── Reduced Motion ─────────────────────────────────────────────────────────

  _initReducedMotionListener() {
    if (typeof window === 'undefined' || !window.matchMedia) return;

    this._mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.isReducedMotion = this._mediaQuery.matches || window.innerWidth <= MOBILE_BREAKPOINT_PX;

    if (this._mediaQuery.addEventListener) {
      this._mediaQuery.addEventListener('change', this._onMediaChange);
    } else if (this._mediaQuery.addListener) {
      this._mediaQuery.addListener(this._onMediaChange);
    }
  }

  _onMediaChange(e) {
    this.isReducedMotion = e.matches || window.innerWidth <= MOBILE_BREAKPOINT_PX;
    if (this.isReducedMotion) {
      this._stopIdleDrift();
      this.reset();
    } else {
      this._startIdleDrift();
    }
  }

  // ─── Public API ─────────────────────────────────────────────────────────────

  init() {
    this.reset();
    this._startIdleDrift();
  }

  reset() {
    this.scale = 1.0;
    this.targetScale = 1.0;
    this.x = 0;
    this.y = 0;
    this.targetX = 0;
    this.targetY = 0;
    this.idleTime = 0;
    this._applyTransform();
  }

  /**
   * Cinematic fly-to a district anchor point.
   *
   * @param {{ x: number, y: number }} anchorPct - Anchor position as percentage (0-100).
   * @param {number} zoomLevel - Target zoom scale.
   * @param {number} durationMs - Fly-to duration in milliseconds.
   * @param {Function|null} onVisitBeat - Callback after 250ms visit beat.
   */
  flyTo(anchorPct, zoomLevel = 1.6, durationMs = 700, onVisitBeat = null) {
    if (this.isReducedMotion) {
      if (typeof onVisitBeat === 'function') onVisitBeat();
      return;
    }

    this.isAnimating = true;
    this._stopIdleDrift();
    this.lastDistrictAnchor = anchorPct;

    const vpWidth = this.viewport.clientWidth;
    const vpHeight = this.viewport.clientHeight;

    // Calculate translation offset to center anchor
    const anchorX = (anchorPct.x / 100) * vpWidth;
    const anchorY = (anchorPct.y / 100) * vpHeight;
    const centerX = vpWidth / 2;
    const centerY = vpHeight / 2;

    this.targetScale = zoomLevel;
    this.targetX = (centerX - anchorX) * 0.8;
    this.targetY = (centerY - anchorY) * 0.8;

    const startScale = this.scale;
    const startX = this.x;
    const startY = this.y;
    const startTime = performance.now();

    const animate = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1.0, elapsed / durationMs);

      // Cubic ease-out E_CAM
      const ease = 1 - Math.pow(1 - progress, FLY_TO_EASE_EXPONENT);

      this.scale = startScale + (this.targetScale - startScale) * ease;
      this.x = startX + (this.targetX - startX) * ease;
      this.y = startY + (this.targetY - startY) * ease;
      this._applyTransform();

      if (progress < 1.0) {
        requestAnimationFrame(animate);
      } else {
        // 250ms Visit Beat before triggering transition
        setTimeout(() => {
          this.isAnimating = false;
          if (typeof onVisitBeat === 'function') {
            onVisitBeat();
          }
        }, VISIT_BEAT_MS);
      }
    };

    requestAnimationFrame(animate);
  }

  /**
   * Ease back from the last visited district to the default framing.
   * @param {number} durationMs - Return duration in milliseconds.
   */
  easeReturnFromDistrict(durationMs = 900) {
    if (this.isReducedMotion || !this.lastDistrictAnchor) {
      this.reset();
      this._startIdleDrift();
      return;
    }

    this.isAnimating = true;
    this._stopIdleDrift();

    const startScale = this.scale;
    const startX = this.x;
    const startY = this.y;
    const startTime = performance.now();

    const animate = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1.0, elapsed / durationMs);

      // Ease-out back to 1.0, (0, 0)
      const ease = 1 - Math.pow(1 - progress, FLY_TO_EASE_EXPONENT);

      this.scale = startScale + (1.0 - startScale) * ease;
      this.x = startX + (0 - startX) * ease;
      this.y = startY + (0 - startY) * ease;
      this._applyTransform();

      if (progress < 1.0) {
        requestAnimationFrame(animate);
      } else {
        this.isAnimating = false;
        this.lastDistrictAnchor = null;
        this._startIdleDrift();
      }
    };

    requestAnimationFrame(animate);
  }

  /**
   * Pulse recenter on the Spire beacon (click delight).
   * @param {{ x: number, y: number }} spireAnchorPct
   */
  pulseRecenterSpire(spireAnchorPct) {
    this.flyTo(spireAnchorPct, 1.2, 500, () => {
      this.easeReturnFromDistrict(600);
    });
  }

  // ─── Idle Drift (rAF-driven, replaces setInterval) ──────────────────────────

  _startIdleDrift() {
    if (this.isReducedMotion || this.idleAnimFrameId) return;

    let lastTime = performance.now();

    const loop = (now) => {
      if (this.isAnimating || this.isReducedMotion) {
        this.idleAnimFrameId = null;
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.1); // Clamp delta
      lastTime = now;
      this.idleTime += dt;

      // Breathing scale: 1.0 → 1.0 + amplitude over 30s cycle
      const breathPhase = (this.idleTime / IDLE_BREATH_PERIOD_SEC) * Math.PI * 2;
      this.scale = 1.0 + Math.sin(breathPhase) * IDLE_BREATH_AMPLITUDE;

      // Subtle pan drift
      this.x = Math.cos(this.idleTime * IDLE_DRIFT_SPEED) * IDLE_DRIFT_X_AMPLITUDE;
      this.y = Math.sin(this.idleTime * IDLE_DRIFT_SPEED) * IDLE_DRIFT_Y_AMPLITUDE;

      // Clamp to prevent stage from leaving viewport
      this._clampBounds();

      this._applyTransform();
      this.idleAnimFrameId = requestAnimationFrame(loop);
    };

    this.idleAnimFrameId = requestAnimationFrame(loop);
  }

  _stopIdleDrift() {
    if (this.idleAnimFrameId) {
      cancelAnimationFrame(this.idleAnimFrameId);
      this.idleAnimFrameId = null;
    }
  }

  // ─── Bounds Clamping ────────────────────────────────────────────────────────

  _clampBounds() {
    if (!this.viewport) return;

    const vpWidth = this.viewport.clientWidth;
    const vpHeight = this.viewport.clientHeight;

    // Max translation before stage edge becomes visible
    const maxDriftX = vpWidth * 0.05; // 5% of viewport width
    const maxDriftY = vpHeight * 0.05; // 5% of viewport height

    this.x = Math.max(-maxDriftX, Math.min(maxDriftX, this.x));
    this.y = Math.max(-maxDriftY, Math.min(maxDriftY, this.y));
  }

  // ─── Transform Application ──────────────────────────────────────────────────

  _applyTransform() {
    if (!this.stage) return;

    this.stage.style.transform =
      `translate(${this.x.toFixed(2)}px, ${this.y.toFixed(2)}px) scale(${this.scale.toFixed(4)})`;

    // Counter-scaled CSS variable for plaque legibility
    this.stage.style.setProperty('--cam-scale', this.scale.toFixed(4));
  }

  // ─── Disposal ───────────────────────────────────────────────────────────────

  dispose() {
    this._stopIdleDrift();

    if (this._mediaQuery) {
      if (this._mediaQuery.removeEventListener) {
        this._mediaQuery.removeEventListener('change', this._onMediaChange);
      } else if (this._mediaQuery.removeListener) {
        this._mediaQuery.removeListener(this._onMediaChange);
      }
      this._mediaQuery = null;
    }

    this.stage = null;
    this.viewport = null;
    this.lastDistrictAnchor = null;

    logger.debug('HavenCamera disposed.');
  }
}