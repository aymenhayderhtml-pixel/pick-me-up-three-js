import { EventNames } from '@/config/EventNames.js';
import { PresentationTimings } from '@/config/PresentationTimings.js';

export class CurrencyBar {
  constructor(eventBus, economySystem, audioManager = null, settingsSystem = null) {
    this.eventBus = eventBus;
    this.economySystem = economySystem;
    this.audioManager = audioManager;
    this.settingsSystem = settingsSystem;

    this.element = null;
    this.threadsEl = null;
    this.shardsEl = null;
    this.fluxEl = null;

    this.currentValues = {
      astral_threads: 0,
      loom_shards: 0,
      aether_flux: 0
    };

    this.targetValues = {
      astral_threads: 0,
      loom_shards: 0,
      aether_flux: 0
    };

    this.animating = false;
    this.lastTickTime = 0;
    this.onCurrencyChanged = this.onCurrencyChanged.bind(this);
  }

  render() {
    this.element = document.createElement('div');
    this.element.className = 'currency-bar';

    this.element.innerHTML = `
      <div class="currency-item interactive" title="Astral Threads (Summoning)">
        <span class="currency-icon icon-threads">✨</span>
        <span class="currency-value" id="cbar-threads">0</span>
      </div>
      <div class="currency-item interactive" title="Loom Shards (Exchange)">
        <span class="currency-icon icon-shards">💎</span>
        <span class="currency-value" id="cbar-shards">0</span>
      </div>
      <div class="currency-item interactive" title="Aether Flux (Leveling)">
        <span class="currency-icon icon-flux">⚡</span>
        <span class="currency-value" id="cbar-flux">0</span>
      </div>
    `;

    this.threadsEl = this.element.querySelector('#cbar-threads');
    this.shardsEl = this.element.querySelector('#cbar-shards');
    this.fluxEl = this.element.querySelector('#cbar-flux');

    this.eventBus.on(EventNames.CURRENCY_CHANGED, this.onCurrencyChanged);
    this.updateBalances(true);

    return this.element;
  }

  updateBalances(instant = false) {
    if (!this.economySystem) return;

    this.targetValues.astral_threads = this.economySystem.getBalance('astral_threads');
    this.targetValues.loom_shards = this.economySystem.getBalance('loom_shards');
    this.targetValues.aether_flux = this.economySystem.getBalance('aether_flux');

    const prefersReduced = typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const s = this.settingsSystem ? this.settingsSystem.getSettings() : null;
    const settingsReduced = s ? (s.reducedMotionOverride === true) : false;

    if (instant || prefersReduced || settingsReduced) {
      this.currentValues.astral_threads = this.targetValues.astral_threads;
      this.currentValues.loom_shards = this.targetValues.loom_shards;
      this.currentValues.aether_flux = this.targetValues.aether_flux;
      this.applyDomValues();
    } else {
      this.startCountupAnimation();
    }
  }

  startCountupAnimation() {
    if (this.animating) return;
    this.animating = true;

    const startTime = performance.now();
    const duration = PresentationTimings.T_COUNTUP || 600;
    const startVals = { ...this.currentValues };

    const step = (now) => {
      const elapsed = now - startTime;
      const linearProgress = Math.min(1.0, elapsed / duration);
      // Logarithmic / easeOutCubic curve for smooth countup of large deltas
      const progress = 1 - Math.pow(1 - linearProgress, 3);

      let valueChanged = false;

      ['astral_threads', 'loom_shards', 'aether_flux'].forEach(key => {
        const nextVal = Math.round(startVals[key] + (this.targetValues[key] - startVals[key]) * progress);
        if (nextVal !== this.currentValues[key]) {
          this.currentValues[key] = nextVal;
          valueChanged = true;
        }
      });

      this.applyDomValues();

      // Audio Tick Throttle (max 15 ticks/sec = 66.6ms minimum interval)
      if (valueChanged && this.audioManager && (now - this.lastTickTime >= 66)) {
        this.lastTickTime = now;
        this.audioManager.playCurrencyTick();
      }

      if (linearProgress < 1.0) {
        requestAnimationFrame(step);
      } else {
        this.currentValues.astral_threads = this.targetValues.astral_threads;
        this.currentValues.loom_shards = this.targetValues.loom_shards;
        this.currentValues.aether_flux = this.targetValues.aether_flux;
        this.applyDomValues();
        this.animating = false;
      }
    };

    requestAnimationFrame(step);
  }

  applyDomValues() {
    if (this.threadsEl) this.threadsEl.textContent = this.currentValues.astral_threads.toLocaleString();
    if (this.shardsEl) this.shardsEl.textContent = this.currentValues.loom_shards.toLocaleString();
    if (this.fluxEl) this.fluxEl.textContent = this.currentValues.aether_flux.toLocaleString();
  }

  onCurrencyChanged() {
    this.updateBalances(false);
  }

  dispose() {
    if (this.eventBus) {
      this.eventBus.off(EventNames.CURRENCY_CHANGED, this.onCurrencyChanged);
    }
  }
}
