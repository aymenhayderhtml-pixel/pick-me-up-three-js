/**
 * EquipmentSigils — Procedural slot icon renderer for equipment pips.
 *
 * Renders small slot icons (weapon, armor, charm, sigil, core) tinted
 * by rarity color with enhancement tier notches (+1 to +5).
 *
 * FIX BUG-012: All rarity colors now match rarities.json and CSS tokens:
 *   faint:        #94a3b8 (slate)
 *   gleaming:     #10b981 (emerald)
 *   radiant:      #38bdf8 (cyan)
 *   astral:       #8b5cf6 (purple)
 *   mythic:       #e5b849 (gold)
 *   transcendent: #f43f5e (red)
 */

// ─── Constants ────────────────────────────────────────────────────────────────

/** Slot icon glyphs. */
const SLOT_ICONS = Object.freeze({
  weapon: '⚔️',
  armor: '🛡️',
  charm: '📿',
  sigil: '📜',
  core: '💎'
});

/**
 * Rarity colors matching rarities.json and CSS --color-rarity-* tokens.
 * FIX BUG-012: Previous values were shifted by one or more tiers.
 */
const RARITY_COLORS = Object.freeze({
  faint: '#94a3b8',        // Slate gray
  gleaming: '#10b981',     // Emerald green (was incorrectly #38bdf8)
  radiant: '#38bdf8',      // Cyan blue (was incorrectly #a855f7)
  astral: '#8b5cf6',       // Purple (was incorrectly #e5b849)
  mythic: '#e5b849',       // Gold (was incorrectly #f43f5e)
  transcendent: '#f43f5e'  // Red (was missing entirely)
});

/** Default fallback color for unknown rarities. */
const DEFAULT_COLOR = '#94a3b8';

/** Default fallback icon for unknown slots. */
const DEFAULT_ICON = '🎒';

// ─── EquipmentSigils Class ────────────────────────────────────────────────────

export class EquipmentSigils {
  /**
   * Generates HTML for an equipment slot pip icon.
   *
   * @param {string} slotId - Equipment slot identifier ('weapon', 'armor', 'charm', 'sigil', 'core').
   * @param {string} [rarity='faint'] - Rarity tier for color tinting.
   * @param {number} [enhanceLevel=0] - Enhancement tier (0-5) for notch display.
   * @returns {string} HTML string for the sigil pip element.
   */
  static getSigilHtml(slotId, rarity = 'faint', enhanceLevel = 0) {
    const icon = SLOT_ICONS[slotId] || DEFAULT_ICON;
    const color = RARITY_COLORS[rarity] || DEFAULT_COLOR;

    const enhanceBadge = enhanceLevel > 0
      ? `<span class="sigil-enhance">+${enhanceLevel}</span>`
      : '';

    return `
      <div class="equip-sigil-pip rarity-${rarity}" style="border-color: ${color}" title="${slotId} (${rarity})${enhanceLevel > 0 ? ` +${enhanceLevel}` : ''}">
        <span class="sigil-icon">${icon}</span>
        ${enhanceBadge}
      </div>
    `;
  }

  /**
   * Returns the CSS color for a given rarity.
   * Useful for external components that need rarity colors.
   *
   * @param {string} rarity - Rarity identifier.
   * @returns {string} Hex color string.
   */
  static getRarityColor(rarity) {
    return RARITY_COLORS[rarity] || DEFAULT_COLOR;
  }
}