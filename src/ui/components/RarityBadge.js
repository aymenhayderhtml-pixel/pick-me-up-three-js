const RARITY_LABELS = Object.freeze({
  faint: 'Faint',
  gleaming: 'Gleaming',
  radiant: 'Radiant',
  astral: 'Astral',
  mythic: 'Mythic',
  transcendent: 'Transcendent'
});

export class RarityBadge {
  static create(rarityId) {
    const span = document.createElement('span');
    const label = RARITY_LABELS[rarityId] || rarityId || 'Faint';
    span.className = `rarity-badge rarity-${rarityId || 'faint'}`;
    span.textContent = label;
    return span;
  }
}
