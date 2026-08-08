import { RarityBadge } from './RarityBadge.js';
import { PortraitForge } from './PortraitForge.js';
import { EquipmentSigils } from './EquipmentSigils.js';
import { PortraitResolver } from './PortraitResolver.js';

export class HeroCard {
  static create(heroInstance, heroDef, options = {}) {
    const card = document.createElement('div');
    const rarity = heroDef.rarity.toLowerCase();
    const isSelected = options.isSelected || false;

    card.className = `hero-card rarity-border-${rarity} ${isSelected ? 'selected' : ''}`;
    card.dataset.instanceId = heroInstance.instanceId;
    card.setAttribute('tabindex', '0');

    const portraitUrl = PortraitForge.getPortraitDataUrl(heroDef);
    const powerScore = options.powerScore || (heroInstance.level * 25 + heroInstance.ascensionTier * 100);

    // 5 Equipment Pips
    const equipped = options.equippedItems || {};
    const slots = ['weapon', 'armor', 'charm', 'sigil', 'core'];
    let pipsHtml = '';
    slots.forEach(s => {
      const eq = equipped[s];
      const sigilRarity = eq ? eq.rarity : 'faint';
      const enhance = eq ? eq.enhanceLevel || 0 : 0;
      pipsHtml += EquipmentSigils.getSigilHtml(s, sigilRarity, enhance);
    });

    card.innerHTML = `
      <div class="card-portrait-wrapper">
        <img class="card-portrait-img" src="${portraitUrl}" alt="${heroDef.name}" />
        <svg class="xp-ring-svg" viewBox="0 0 100 100">
          <circle class="xp-ring-bg" cx="50" cy="50" r="45" />
          <circle class="xp-ring-fill" cx="50" cy="50" r="45" style="stroke-dashoffset: ${100 - (heroInstance.level % 10) * 10}" />
        </svg>
        <span class="card-level-badge">Lvl ${heroInstance.level}</span>
      </div>
      <div class="card-body-info">
        <div class="card-title-row">
          <span class="hero-card-name">${heroDef.name}</span>
          <span class="power-score">⚡${powerScore}</span>
        </div>
        <div class="card-subtitle-row">
          <span class="role-tag">${heroDef.role.toUpperCase()}</span>
          <span class="ascension-notches">${'★'.repeat(heroInstance.ascensionTier || 1)}</span>
        </div>
      </div>
      <div class="card-equip-pips-row">
        ${pipsHtml}
      </div>
    `;

    const portraitImg = card.querySelector('.card-portrait-img');
    if (portraitImg) PortraitResolver.upgrade(portraitImg, heroDef);

    return card;
  }
}
