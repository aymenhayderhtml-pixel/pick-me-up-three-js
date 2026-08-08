import { PortraitForge } from '@/ui/components/PortraitForge.js';
import { PortraitResolver } from '@/ui/components/PortraitResolver.js';

const ROLE_ICONS = {
  vanguard: '🛡️',
  striker: '⚔️',
  weaver: '🔮',
  warden: '🌿',
  shadow: '🗡️',
  default: '⭐'
};

export class SummonCard {
  /**
   * @param {Object} result { definitionId, heroName, title, rarity, isNew, duplicateShardsGranted }
   * @param {Object} heroDef Optional hero definition object
   */
  constructor(result, heroDef = null) {
    this.result = result;
    this.heroDef = heroDef || { name: result.heroName, title: result.title, rarity: result.rarity, role: 'vanguard', avatar: null };
    this.element = null;
    this.isFlipped = false;
  }

  render() {
    const el = document.createElement('div');
    el.className = `summon-card-wrapper rarity-${this.result.rarity}`;

    const roleIcon = ROLE_ICONS[(this.heroDef.role || '').toLowerCase()] || ROLE_ICONS.default;
    const isNew = this.result.isNew;
    const shards = this.result.duplicateShardsGranted || 0;

    // PortraitForge avatar if available
    let avatarMarkup = `<div class="card-hero-icon">${roleIcon}</div>`;
    if (this.heroDef && this.heroDef.id) {
      try {
        const pforge = new PortraitForge();
        const portraitCanvas = pforge.renderPortraitCanvas(this.heroDef, 110, 140);
        avatarMarkup = `<div class="card-portrait-host"></div>`;
        setTimeout(() => {
          const host = el.querySelector('.card-portrait-host');
          if (host && portraitCanvas) host.appendChild(portraitCanvas);
          PortraitResolver.swapHostWithArt(host, this.heroDef, 'card-portrait-img-real');
        }, 0);
      } catch (e) {
        // Fallback icon
      }
    }

    el.innerHTML = `
      <div class="summon-card-inner">
        <!-- Face Down -->
        <div class="card-face card-back">
          <div class="card-back-pattern"></div>
          <div class="card-back-rune"></div>
          <div class="card-golden-seam"></div>
        </div>

        <!-- Face Up -->
        <div class="card-face card-front rarity-${this.result.rarity}">
          <div class="card-rarity-header">
            <span class="card-rarity-badge">${this.result.rarity.toUpperCase()}</span>
            <span class="card-role-icon" title="${this.heroDef.role || 'Hero'}">${roleIcon}</span>
          </div>
          <div class="card-portrait-container">
            ${avatarMarkup}
          </div>
          <div class="card-info">
            <span class="card-hero-name">${this.result.heroName}</span>
            <span class="card-hero-title">${this.result.title || ''}</span>
          </div>
          <div class="card-footer-badge">
            ${isNew ? '<span class="badge badge-new">✨ NEW HERO</span>' : `<span class="badge badge-shard">💎 +${shards} Shards</span>`}
          </div>
        </div>
      </div>
    `;

    this.element = el;
    return el;
  }

  setFaceDown(faceDown = true) {
    if (!this.element) return;
    if (faceDown) {
      this.element.classList.remove('is-flipped');
      this.isFlipped = false;
    } else {
      this.element.classList.add('is-flipped');
      this.isFlipped = true;
    }
  }

  setSpotlightGlow(hasInnerGlow = false, hasGoldenSeam = false) {
    if (!this.element) return;
    if (hasInnerGlow) this.element.classList.add('spotlight-inner-glow');
    if (hasGoldenSeam) this.element.classList.add('spotlight-golden-seam');
  }

  flip() {
    if (!this.element) return;
    this.element.classList.add('is-flipped');
    this.isFlipped = true;
  }

  dissolveDuplicate() {
    return new Promise((resolve) => {
      if (!this.element || this.result.isNew) {
        resolve();
        return;
      }
      this.element.classList.add('alchemy-dissolving');
      setTimeout(() => {
        resolve();
      }, 500);
    });
  }
}
