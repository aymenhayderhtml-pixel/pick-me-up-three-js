export class AttunementDial {
  /**
   * @param {Object} pityState { pullsSinceLastHighRarity, pullsSinceLastFeatured, guaranteedFeatured }
   */
  constructor(pityState = {}) {
    this.pityState = pityState;
    this.element = null;
  }

  render() {
    const el = document.createElement('div');
    el.className = 'attunement-dial-wrapper';

    const pulls = this.pityState.pullsSinceLastHighRarity || 0;
    const isGuaranteed = !!this.pityState.guaranteedFeatured;

    // Dial math (0..80 pulls mapped to 0..270 degrees arc)
    const pct = Math.min(pulls / 80, 1.0);
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference * (1 - pct * 0.75); // 270 deg arc

    // Marker positions on 270 deg arc (-225 deg to +45 deg)
    const softPct = 60 / 80;
    const softAngle = (-225 + softPct * 270) * (Math.PI / 180);
    const softX = 70 + 54 * Math.cos(softAngle);
    const softY = 70 + 54 * Math.sin(softAngle);

    const hardPct = 80 / 80;
    const hardAngle = (-225 + hardPct * 270) * (Math.PI / 180);
    const hardX = 70 + 54 * Math.cos(hardAngle);
    const hardY = 70 + 54 * Math.sin(hardAngle);

    el.innerHTML = `
      <div class="dial-container">
        <svg class="dial-svg" viewBox="0 0 140 140">
          <defs>
            <linearGradient id="dialGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#38bdf8" />
              <stop offset="70%" stop-color="#e5b849" />
              <stop offset="100%" stop-color="#f59e0b" />
            </linearGradient>
            <filter id="dialGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          <!-- Dial Track -->
          <circle cx="70" cy="70" r="54" fill="none" stroke="rgba(255, 255, 255, 0.1)" stroke-width="8" stroke-dasharray="${circumference * 0.75} ${circumference * 0.25}" transform="rotate(135 70 70)" stroke-linecap="round" />

          <!-- Dial Fill -->
          <circle cx="70" cy="70" r="54" fill="none" stroke="url(#dialGrad)" stroke-width="8" stroke-dasharray="${circumference}" stroke-dashoffset="${dashOffset}" transform="rotate(135 70 70)" stroke-linecap="round" filter="url(#dialGlow)" />

          <!-- Soft Pity Marker (60) -->
          <circle cx="${softX}" cy="${softY}" r="4" fill="#f59e0b" stroke="#0f172a" stroke-width="1.5" title="Soft Pity (60)" />

          <!-- Hard Pity Marker (80) -->
          <circle cx="${hardX}" cy="${hardY}" r="4" fill="#ef4444" stroke="#0f172a" stroke-width="1.5" title="Hard Pity (80)" />

          <!-- Center Content -->
          <g class="dial-center-text" text-anchor="middle">
            <text x="70" y="62" class="dial-count-num ${pulls >= 60 ? 'amber-active' : ''}">${pulls}</text>
            <text x="70" y="76" class="dial-count-denom">/ 80 PULLS</text>
            ${isGuaranteed ? '<text x="70" y="94" class="dial-star-icon">★ FEATURED</text>' : '<text x="70" y="94" class="dial-sub-text">ATTUNEMENT</text>'}
          </g>
        </svg>

        <div class="dial-legend">
          <span class="legend-item"><span class="dot dot-soft"></span> Soft 60</span>
          <span class="legend-item"><span class="dot dot-hard"></span> Hard 80</span>
          ${isGuaranteed ? '<span class="legend-item text-gold">★ 100% Featured</span>' : ''}
        </div>
      </div>
    `;

    this.element = el;
    return el;
  }

  update(pityState) {
    this.pityState = pityState;
    if (this.element && this.element.parentNode) {
      const parent = this.element.parentNode;
      const newEl = this.render();
      parent.replaceChild(newEl, this.element);
    }
  }
}
