import * as THREE from 'three';

// ─── Constants ────────────────────────────────────────────────────────────────

const DESKTOP_POOL_SIZE = 24;
const MOBILE_POOL_SIZE = 12;
const MOBILE_BREAKPOINT_PX = 768;
const DAMAGE_NUMBER_LIFETIME_MS = 800;

// ─── DamageNumberLayer ────────────────────────────────────────────────────────

/**
 * DamageNumberLayer — Pooled 3D-to-2D projected DOM damage number renderer.
 *
 * Maps 3D combat coordinates to 2D screen positions via camera.project().
 * Renders normal damage (white), critical hits (gold + ✦ prefix), and
 * heals (green + + prefix) with 800ms float and fade-out animation.
 *
 * FIX BUG-033: Replaced setTimeout-based lifecycle with frame-based
 * elapsed time tracking. Damage numbers are now updated via update(dtMs)
 * and properly cleaned up on dispose without orphaned timers.
 */
export class DamageNumberLayer {
  constructor() {
    this.container = null;
    this.isMobile = typeof window !== 'undefined' && window.innerWidth <= MOBILE_BREAKPOINT_PX;
    this.maxPool = this.isMobile ? MOBILE_POOL_SIZE : DESKTOP_POOL_SIZE;
    this.pool = [];
    this.vec3 = new THREE.Vector3();
    this.isDisposed = false;

    this.init();
  }

  // ─── Initialization ───────────────────────────────────────────────────────

  init() {
    this.container = document.createElement('div');
    this.container.className = 'damage-number-container';
    document.body.appendChild(this.container);

    for (let i = 0; i < this.maxPool; i++) {
      const el = document.createElement('div');
      el.className = 'damage-num-item';
      el.style.display = 'none';
      this.container.appendChild(el);
      this.pool.push({
        el,
        active: false,
        elapsedMs: 0, // FIX BUG-033: Track elapsed time instead of using setTimeout
        lifetimeMs: DAMAGE_NUMBER_LIFETIME_MS
      });
    }
  }

  // ─── Spawn ────────────────────────────────────────────────────────────────

  /**
   * Spawns a damage number at a 3D world position.
   *
   * @param {THREE.PerspectiveCamera} camera - Active camera for projection.
   * @param {{ x: number, y: number, z: number }} pos3D - World position.
   * @param {string} text - Display text (e.g., "123", "✦456", "+78").
   * @param {string} [type='normal'] - 'normal', 'crit', or 'heal'.
   */
  spawn(camera, pos3D, text, type = 'normal') {
    if (!camera || !pos3D || this.isDisposed) return;

    // Find inactive pool item or steal first active
    let item = this.pool.find(i => !i.active);
    if (!item) {
      item = this.pool[0]; // Steal oldest
    }

    // Project 3D position to 2D screen coordinates
    this.vec3.set(pos3D.x, pos3D.y, pos3D.z);
    this.vec3.project(camera);

    // Check if behind camera
    if (this.vec3.z > 1) return;

    const x = (this.vec3.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-this.vec3.y * 0.5 + 0.5) * window.innerHeight;

    const el = item.el;
    el.textContent = text;
    el.className = `damage-num-item dmg-${type}`;
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    el.style.display = 'block';
    el.style.opacity = '1';

    item.active = true;
    item.elapsedMs = 0; // FIX BUG-033: Reset elapsed time
  }

  // ─── Frame Update (FIX BUG-033) ───────────────────────────────────────────

  /**
   * Updates all active damage numbers. Call this per frame from the render loop.
   * Replaces the previous setTimeout-based lifecycle.
   *
   * @param {number} dtMs - Delta time in milliseconds.
   */
  update(dtMs) {
    if (this.isDisposed) return;

    for (const item of this.pool) {
      if (!item.active) continue;

      item.elapsedMs += dtMs;

      if (item.elapsedMs >= item.lifetimeMs) {
        // Lifetime expired — hide and deactivate
        item.el.style.display = 'none';
        item.active = false;
      } else {
        // Apply fade-out based on elapsed time
        const progress = item.elapsedMs / item.lifetimeMs;
        const opacity = 1 - progress;
        item.el.style.opacity = opacity.toFixed(2);
      }
    }
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  /**
   * Disposes the layer and removes all DOM elements.
   * FIX BUG-033: No orphaned setTimeout callbacks since we use frame-based lifecycle.
   */
  dispose() {
    this.isDisposed = true;

    // Deactivate all pool items
    for (const item of this.pool) {
      item.active = false;
      item.elapsedMs = 0;
    }

    // Remove container from DOM
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }

    this.container = null;
    this.pool = [];
  }
}