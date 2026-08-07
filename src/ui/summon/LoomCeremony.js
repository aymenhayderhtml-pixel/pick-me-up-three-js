import { SummonCard } from './SummonCard.js';
import { logger } from '@/utils/logger.js';

let hasSeenFullRevealThisSession = false;

export class LoomCeremony {
  /**
   * @param {Object} audioManager
   * @param {Object} settingsSystem
   * @param {Object} heroSystem
   * @param {Object} economySystem
   */
  constructor(audioManager, settingsSystem, heroSystem, economySystem) {
    this.audioManager = audioManager;
    this.settingsSystem = settingsSystem;
    this.heroSystem = heroSystem;
    this.economySystem = economySystem;

    this.container = null;
    this.canvas = null;
    this.ctx = null;
    this.particles = [];
    this.animFrameId = null;
    this.currentPhase = 0;
    this.isSkipped = false;
    this.cards = [];
  }

  /**
   * Executes the full ceremony flow for a set of summon results.
   * @param {Object} payload { results, banner, pityState, isPityActive, onRepeatSummon, onClose }
   * @returns {Promise<void>}
   */
  play(payload) {
    return new Promise((resolve) => {
      this.payload = payload;
      this.onCloseResolve = resolve;

      // Determine ceremony mode: full vs short vs auto
      const settings = this.settingsSystem ? this.settingsSystem.getSettings() : {};
      const mode = settings.ceremonyMode || 'auto';
      const isReducedMotion = settings.reducedMotionOverride === true || 
        (settings.reducedMotionOverride === null && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

      const hasAstralOrMythic = payload.results.some(r => r.rarity === 'astral' || r.rarity === 'mythic');

      let useFullCeremony = true;
      if (isReducedMotion || mode === 'short') {
        useFullCeremony = false;
      } else if (mode === 'auto') {
        if (!hasSeenFullRevealThisSession || hasAstralOrMythic) {
          useFullCeremony = true;
        } else {
          useFullCeremony = false;
        }
      }

      hasSeenFullRevealThisSession = true;

      this.renderCeremonyDOM();

      if (!useFullCeremony) {
        this.jumpToPhase7(true);
      } else {
        this.runPhases();
      }
    });
  }

  renderCeremonyDOM() {
    const el = document.createElement('div');
    el.className = 'loom-ceremony-overlay';

    el.innerHTML = `
      <div class="ceremony-chamber-backdrop" id="ceremony-chamber">
        <div class="chamber-vignette"></div>
        <canvas class="ceremony-canvas" id="ceremony-canvas"></canvas>

        <!-- Top Header & Skip Button -->
        <div class="ceremony-header-bar">
          <div class="ceremony-title-tag">✨ THE LOOM CONVERGES</div>
          <button class="btn btn-secondary btn-sm ceremony-skip-btn" id="ceremony-skip-btn">Skip ⏭</button>
        </div>

        <!-- Center Stage for Cards -->
        <div class="ceremony-cards-stage" id="ceremony-cards-stage"></div>

        <!-- Shard Alchemy Counter Banner -->
        <div class="ceremony-shard-banner" id="ceremony-shard-banner" style="display: none;">
          <span class="shard-icon">💎</span>
          <span class="shard-text" id="shard-count-text">Loom Shards: 0</span>
        </div>

        <!-- Footer Actions (Phase 7) -->
        <div class="ceremony-footer-bar" id="ceremony-footer" style="display: none;">
          <button class="btn btn-ghost" id="ceremony-records-btn">📜 Records</button>
          <div class="ceremony-footer-center">
            <button class="btn btn-secondary btn-large interactive" id="ceremony-repeat-1-btn">Summon x1</button>
            <button class="btn btn-primary btn-large interactive" id="ceremony-repeat-10-btn">Summon x10</button>
          </div>
          <button class="btn btn-primary" id="ceremony-close-btn">Close</button>
        </div>
      </div>
    `;

    document.body.appendChild(el);
    this.container = el;

    const skipBtn = el.querySelector('#ceremony-skip-btn');
    if (skipBtn) {
      skipBtn.addEventListener('click', () => {
        this.isSkipped = true;
        this.jumpToPhase7(false);
      });
    }

    const closeBtn = el.querySelector('#ceremony-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.finish());
    }

    const recBtn = el.querySelector('#ceremony-records-btn');
    if (recBtn) {
      recBtn.addEventListener('click', () => {
        if (this.payload.onOpenRecords) this.payload.onOpenRecords();
      });
    }

    const rep1Btn = el.querySelector('#ceremony-repeat-1-btn');
    if (rep1Btn) {
      rep1Btn.addEventListener('click', () => {
        const cb = this.payload.onRepeatSummon;
        this.finish();
        if (cb) cb(1);
      });
    }

    const rep10Btn = el.querySelector('#ceremony-repeat-10-btn');
    if (rep10Btn) {
      rep10Btn.addEventListener('click', () => {
        const cb = this.payload.onRepeatSummon;
        this.finish();
        if (cb) cb(10);
      });
    }

    // Init canvas
    const canvasEl = el.querySelector('#ceremony-canvas');
    if (canvasEl) {
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext('2d');
      this.resizeCanvas();
      this.initParticles();
      this.startParticleLoop();
    }
  }

  resizeCanvas() {
    if (!this.canvas) return;
    const rect = this.container.getBoundingClientRect();
    this.canvas.width = rect.width;
    this.canvas.height = rect.height;
  }

  initParticles() {
    this.particles = [];
    for (let i = 0; i < 35; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: Math.random() * this.canvas.height,
        vx: (Math.random() - 0.5) * 0.8,
        vy: -0.5 - Math.random() * 0.8,
        radius: 1.5 + Math.random() * 2,
        alpha: 0.3 + Math.random() * 0.5,
        hue: Math.random() < 0.6 ? '#38bdf8' : '#e5b849'
      });
    }
  }

  startParticleLoop() {
    if (!this.ctx) return;
    const renderLoop = () => {
      if (!this.ctx || !this.canvas) return;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

      for (const p of this.particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < 0) {
          p.y = this.canvas.height;
          p.x = Math.random() * this.canvas.width;
        }

        this.ctx.save();
        this.ctx.fillStyle = p.hue;
        this.ctx.globalAlpha = p.alpha;
        this.ctx.beginPath();
        this.ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
      }

      this.animFrameId = requestAnimationFrame(renderLoop);
    };

    renderLoop();
  }

  async runPhases() {
    const stageHost = this.container.querySelector('#ceremony-cards-stage');
    const results = this.payload.results;

    // Phase 0: Lock (150ms)
    this.currentPhase = 0;
    await this.sleep(150);
    if (this.isSkipped) return;

    // Phase 1: Stage (400ms)
    this.currentPhase = 1;
    await this.sleep(400);
    if (this.isSkipped) return;

    // Phase 2: Converge (1200ms)
    this.currentPhase = 2;
    if (this.audioManager) {
      this.audioManager.playSummonHum(1200);
      if (this.payload.isPityActive) {
        this.audioManager.playPityTick();
      }
    }
    await this.sleep(1200);
    if (this.isSkipped) return;

    // Phase 3: Flash & Fan (250ms)
    this.currentPhase = 3;
    stageHost.innerHTML = '';
    this.cards = [];

    results.forEach((res) => {
      const heroDef = this.heroSystem ? this.heroSystem.getDefinition(res.definitionId) : null;
      const card = new SummonCard(res, heroDef);
      const cardEl = card.render();
      card.setFaceDown(true);
      stageHost.appendChild(cardEl);
      this.cards.push({ result: res, card, element: cardEl });
    });

    await this.sleep(250);
    if (this.isSkipped) return;

    // Phase 4: Spotlight Tease (700ms)
    this.currentPhase = 4;
    if (this.audioManager) {
      this.audioManager.playSpotlightSweep();
    }

    // Determine highest rarity card for golden seam
    const RARITY_VALS = { faint: 1, gleaming: 2, radiant: 3, astral: 4, mythic: 5, transcendent: 6 };
    let maxVal = 0;
    this.cards.forEach(c => {
      const val = RARITY_VALS[c.result.rarity] || 1;
      if (val > maxVal) maxVal = val;
    });

    let highestMarked = false;
    this.cards.forEach(c => {
      const val = RARITY_VALS[c.result.rarity] || 1;
      const hasInnerGlow = val >= 3; // Radiant+
      const isHighest = val === maxVal && !highestMarked;
      if (isHighest) highestMarked = true;
      c.card.setSpotlightGlow(hasInnerGlow, isHighest);
    });

    await this.sleep(700);
    if (this.isSkipped) return;

    // Phase 5: Flips (ascending rarity order, 120ms stagger)
    this.currentPhase = 5;
    // Sort cards by rarity ascending for flip sequence
    const flipOrder = [...this.cards].sort((a, b) => (RARITY_VALS[a.result.rarity] || 1) - (RARITY_VALS[b.result.rarity] || 1));

    for (let idx = 0; idx < flipOrder.length; idx++) {
      if (this.isSkipped) return;
      const c = flipOrder[idx];
      c.card.flip();

      if (this.audioManager) {
        this.audioManager.playCardFlip(idx);
        if (c.result.rarity === 'mythic' || c.result.rarity === 'transcendent') {
          this.audioManager.playMythicCascade();
        } else if (c.result.rarity === 'astral' || c.result.rarity === 'radiant') {
          this.audioManager.playRarityReveal(c.result.rarity.toUpperCase());
        }
      }

      await this.sleep(120);
    }

    await this.sleep(400);
    if (this.isSkipped) return;

    // Phase 6: Alchemy (Duplicate Moting, 500ms)
    this.currentPhase = 6;
    const duplicates = this.cards.filter(c => !c.result.isNew && (c.result.duplicateShardsGranted || 0) > 0);

    if (duplicates.length > 0) {
      if (this.audioManager) this.audioManager.playShardAlchemy();

      const shardBanner = this.container.querySelector('#ceremony-shard-banner');
      const shardText = this.container.querySelector('#shard-count-text');
      if (shardBanner) shardBanner.style.display = 'flex';

      let totalShards = 0;
      duplicates.forEach(d => totalShards += d.result.duplicateShardsGranted);

      if (shardText) shardText.textContent = `Loom Shards: +${totalShards}`;

      await Promise.all(duplicates.map(d => d.card.dissolveDuplicate()));
    }

    await this.sleep(300);
    if (this.isSkipped) return;

    // Phase 7: Footer
    this.jumpToPhase7(false);
  }

  jumpToPhase7(immediate = false) {
    this.currentPhase = 7;
    const stageHost = this.container.querySelector('#ceremony-cards-stage');
    const skipBtn = this.container.querySelector('#ceremony-skip-btn');
    const footer = this.container.querySelector('#ceremony-footer');

    if (skipBtn) skipBtn.style.display = 'none';
    if (footer) footer.style.display = 'flex';

    if (stageHost) {
      stageHost.innerHTML = '';
      this.cards = [];

      this.payload.results.forEach(res => {
        const heroDef = this.heroSystem ? this.heroSystem.getDefinition(res.definitionId) : null;
        const card = new SummonCard(res, heroDef);
        const cardEl = card.render();
        card.setFaceDown(false); // Face up directly
        stageHost.appendChild(cardEl);
        this.cards.push({ result: res, card, element: cardEl });
      });
    }
  }

  finish() {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
      this.container = null;
    }
    if (this.onCloseResolve) {
      this.onCloseResolve();
      this.onCloseResolve = null;
    }
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
