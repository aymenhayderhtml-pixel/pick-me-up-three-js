import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const DEFAULT_PORTRAIT_SIZE = 128;
const LRU_CACHE_CAPACITY = 64;

const ROLE_COLORS = Object.freeze({
  vanguard: '#ef4444',
  strikeguard: '#f97316',
  artificer: '#f97316',
  arcanist: '#38bdf8',
  shadowstep: '#a855f7',
  shadow: '#a855f7',
  oracle: '#fbbf24',
  tidechanter: '#10b981',
  warden: '#10b981',
  striker: '#f97316',
  mystic: '#38bdf8'
});

const RARITY_COLORS = Object.freeze({
  faint: '#94a3b8',
  gleaming: '#10b981',
  radiant: '#38bdf8',
  astral: '#8b5cf6',
  mythic: '#e5b849',
  transcendent: '#f43f5e'
});

const ROLE_GLYPHS = Object.freeze({
  vanguard: '🛡️',
  strikeguard: '⚔️',
  artificer: '⚙️',
  arcanist: '🔮',
  shadowstep: '🗡️',
  shadow: '🗡️',
  oracle: '✨',
  tidechanter: '🌊',
  warden: '🌿',
  striker: '⚔️',
  mystic: '🔮'
});

// ─── LRU Portrait Cache ───────────────────────────────────────────────────────

class LRUPortraitCache {
  constructor(capacity = LRU_CACHE_CAPACITY) {
    this.capacity = capacity;
    this.cache = new Map();
  }

  get(key) {
    if (!this.cache.has(key)) return null;
    const val = this.cache.get(key);
    // Move to end (most recently used)
    this.cache.delete(key);
    this.cache.set(key, val);
    return val;
  }

  set(key, val) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.capacity) {
      // Evict least recently used (first entry)
      const oldestKey = this.cache.keys().next().value;
      this.cache.delete(oldestKey);
    }
    this.cache.set(key, val);
  }

  clear() {
    this.cache.clear();
  }
}

const portraitCache = new LRUPortraitCache(LRU_CACHE_CAPACITY);

// ─── PortraitForge ────────────────────────────────────────────────────────────

/**
 * PortraitForge — Procedural Canvas2D Portrait Generator
 *
 * Generates procedural tarot/stained-glass style portraits using HTML5 Canvas2D
 * based on hero definition parameters (faction geometric motifs, role glyphs,
 * and rarity border frames).
 *
 * Capped at 64 entries in an LRU Map cache (PortraitCache).
 *
 * Provides two APIs:
 *   - getPortraitDataUrl(heroDef) → string (data URL for <img> src)
 *   - renderPortraitCanvas(heroDef, w, h) → HTMLCanvasElement (for direct DOM)
 *
 * Both static and instance-callable for maximum compatibility.
 */
export class PortraitForge {
  /**
   * Generates a portrait canvas element for the given hero definition.
   * FIX BUG-007: This method was missing, causing TypeError in SummonCard/SummonScreen.
   *
   * @param {Object} heroDef - Hero definition object with id, role, rarity, faction.
   * @param {number} [width=128] - Canvas width in pixels.
   * @param {number} [height=128] - Canvas height in pixels.
   * @returns {HTMLCanvasElement} The rendered portrait canvas.
   */
  static renderPortraitCanvas(heroDef, width = DEFAULT_PORTRAIT_SIZE, height = DEFAULT_PORTRAIT_SIZE) {
    if (!heroDef || !heroDef.id) {
      logger.warn('PortraitForge.renderPortraitCanvas: Invalid heroDef. Returning empty canvas.');
      const emptyCanvas = document.createElement('canvas');
      emptyCanvas.width = width;
      emptyCanvas.height = height;
      return emptyCanvas;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      logger.error('PortraitForge: Failed to get 2D context.');
      return canvas;
    }

    PortraitForge._drawPortrait(ctx, heroDef, width, height);
    return canvas;
  }

  /**
   * Generates a portrait as a data URL string.
   * Cached in LRU to avoid redundant canvas rendering.
   *
   * @param {Object} heroDef - Hero definition object.
   * @returns {string} Data URL string for use in <img> src.
   */
  static getPortraitDataUrl(heroDef) {
    if (!heroDef || !heroDef.id) return '';

    const cached = portraitCache.get(heroDef.id);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = DEFAULT_PORTRAIT_SIZE;
    canvas.height = DEFAULT_PORTRAIT_SIZE;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      logger.error('PortraitForge: Failed to get 2D context for data URL.');
      return '';
    }

    PortraitForge._drawPortrait(ctx, heroDef, DEFAULT_PORTRAIT_SIZE, DEFAULT_PORTRAIT_SIZE);

    const dataUrl = canvas.toDataURL('image/png');
    portraitCache.set(heroDef.id, dataUrl);
    logger.debug(`PortraitForge: Generated & cached portrait for [${heroDef.id}].`);
    return dataUrl;
  }

  /**
   * Internal drawing routine shared by both APIs.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} heroDef
   * @param {number} w - Width.
   * @param {number} h - Height.
   */
  static _drawPortrait(ctx, heroDef, w, h) {
    const role = (heroDef.role || 'vanguard').toLowerCase();
    const rarity = (heroDef.rarity || 'faint').toLowerCase();
    const mainColor = ROLE_COLORS[role] || '#38bdf8';
    const rarityColor = RARITY_COLORS[rarity] || '#94a3b8';
    const cx = w / 2;
    const cy = h / 2;

    // ── 1. Background Radial Gradient ──
    const grad = ctx.createRadialGradient(cx, cy, w * 0.05, cx, cy, w * 0.5);
    grad.addColorStop(0, mainColor);
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // ── 2. Faction Geometric Motif (concentric rings) ──
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = Math.max(1, w * 0.015);

    // Outer ring
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.38, 0, Math.PI * 2);
    ctx.stroke();

    // Inner ring
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.26, 0, Math.PI * 2);
    ctx.stroke();

    // Decorative cross lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.35, cy);
    ctx.lineTo(cx + w * 0.35, cy);
    ctx.moveTo(cx, cy - h * 0.35);
    ctx.lineTo(cx, cy + h * 0.35);
    ctx.stroke();

    // ── 3. Central Role Silhouette Glyph ──
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(w * 0.28)}px sans-serif`;
    const glyph = ROLE_GLYPHS[role] || '👤';
    ctx.fillText(glyph, cx, cy);

    // ── 4. Rarity Frame Border ──
    ctx.strokeStyle = rarityColor;
    ctx.lineWidth = Math.max(3, w * 0.045);
    ctx.strokeRect(
      ctx.lineWidth / 2,
      ctx.lineWidth / 2,
      w - ctx.lineWidth,
      h - ctx.lineWidth
    );

    // ── 5. Corner Accents (stained-glass style) ──
    ctx.fillStyle = rarityColor;
    const cornerSize = w * 0.06;
    // Top-left
    ctx.fillRect(0, 0, cornerSize, cornerSize);
    // Top-right
    ctx.fillRect(w - cornerSize, 0, cornerSize, cornerSize);
    // Bottom-left
    ctx.fillRect(0, h - cornerSize, cornerSize, cornerSize);
    // Bottom-right
    ctx.fillRect(w - cornerSize, h - cornerSize, cornerSize, cornerSize);
  }

  // ─── Instance method proxies (for `new PortraitForge()` callers) ──────────

  renderPortraitCanvas(heroDef, width = DEFAULT_PORTRAIT_SIZE, height = DEFAULT_PORTRAIT_SIZE) {
    return PortraitForge.renderPortraitCanvas(heroDef, width, height);
  }

  getPortraitDataUrl(heroDef) {
    return PortraitForge.getPortraitDataUrl(heroDef);
  }
}