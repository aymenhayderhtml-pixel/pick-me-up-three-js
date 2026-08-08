const RARITY_LABELS = Object.freeze({
  faint: 'Faint', gleaming: 'Gleaming', radiant: 'Radiant',
  astral: 'Astral', mythic: 'Mythic', transcendent: 'Transcendent'
});
/** M7: Colorblind-friendly shape glyphs paired with rarity colors. */
const RARITY_GLYPHS = Object.freeze({
  faint: '○', gleaming: '●', radiant: '▲',
  astral: '★', mythic: '✦', transcendent: '♦'
});
export class RarityBadge {
  static create(rarityId) {
    const span = document.createElement('span');
    const label = RARITY_LABELS[rarityId] || rarityId || 'Faint';
    const glyph = RARITY_GLYPHS[rarityId] || '○';
    span.className = `rarity-badge rarity-${rarityId || 'faint'}`;
    span.title = `Rarity: ${label}`;
    span.innerHTML = `<span class="cb-glyph" aria-hidden="true">${glyph}</span>${label}`;
    return span;
  }
  static glyphFor(rarityId) {
    return RARITY_GLYPHS[rarityId] || '○';
  }
}
