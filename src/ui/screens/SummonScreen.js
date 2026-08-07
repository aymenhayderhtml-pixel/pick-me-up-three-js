import { UIScreen } from '@/ui/UIScreen.js';
import { CurrencyBar } from '@/ui/components/CurrencyBar.js';
import { LoomCeremony } from '@/ui/summon/LoomCeremony.js';
import { AttunementDial } from '@/ui/summon/AttunementDial.js';
import { LoomRecordsModal } from '@/ui/modals/LoomRecordsModal.js';
import { PortraitForge } from '@/ui/components/PortraitForge.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { EventNames } from '@/config/EventNames.js';

export class SummonScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.SUMMONING, eventBus, systems);
    this.selectedBannerId = 'standard_loom';
    this.currencyBar = null;
    this.attunementDial = null;

    this.onCurrencyChanged = this.onCurrencyChanged.bind(this);
    this.onPityUpdated = this.onPityUpdated.bind(this);
  }

  render() {
    const el = document.createElement('div');
    el.className = 'summon-screen-layout';

    this.currencyBar = new CurrencyBar(this.eventBus, this.systems.economySystem, this.systems.audioManager, this.systems.settingsSystem);
    const cbarEl = this.currencyBar.render();

    el.innerHTML = `
      <div class="screen-header">
        <div class="screen-header-left">
          <button class="btn btn-back" id="summon-back-btn">← Hub</button>
          <h1 tabindex="-1">SUMMONING LOOM</h1>
        </div>
        <div class="screen-header-right" id="summon-cbar-host"></div>
      </div>
      <div class="summon-main-content">
        <!-- Left Column: Stage Preview & Actions -->
        <div class="summon-left-col">
          <div class="banner-cards-row" id="banner-cards-container"></div>
          
          <div class="loom-stage-preview" id="loom-stage-preview">
            <div class="stage-preview-backdrop" style="background-image: url('/art/loom-chamber.jpg');"></div>
            <div class="stage-preview-vignette"></div>
            <div class="stage-portal-glow"></div>
            <div class="stage-preview-title">
              <span class="stage-badge">LOOM CHAMBER</span>
              <h2 id="stage-banner-name">Standard Loom</h2>
            </div>
          </div>

          <div class="summon-actions-bar">
            <button class="btn btn-secondary btn-sm" id="grant-test-threads-btn">+10k Threads</button>
            <button class="btn btn-secondary btn-sm" id="debug-pity-65-btn">Pity 65</button>
            <button class="btn btn-secondary btn-sm" id="debug-seed-mythic-btn">Seed Mythic</button>
            <button class="btn btn-primary btn-large interactive" id="summon-1-btn">Summon x1 (100 Threads)</button>
            <button class="btn btn-primary btn-large interactive" id="summon-10-btn">Summon x10 (1,000 Threads)</button>
          </div>
        </div>

        <!-- Right Column: Parchment Rates, Attunement Dial & Records -->
        <div class="summon-right-col">
          <div class="spire-panel dial-panel">
            <div class="panel-header">
              <span class="panel-title">⚡ LOOM ATTUNEMENT</span>
              <button class="btn btn-ghost btn-sm records-trigger-btn" id="loom-records-btn">📜 Records</button>
            </div>
            <div id="attunement-dial-host"></div>
          </div>

          <div class="rates-panel parchment-style" id="rates-panel-container"></div>
        </div>
      </div>
    `;

    el.querySelector('#summon-cbar-host').appendChild(cbarEl);

    // Back button
    el.querySelector('#summon-back-btn').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.HUB, 'back_button');
      }
    });

    // Records button
    el.querySelector('#loom-records-btn').addEventListener('click', () => this.openRecordsModal());

    // Debug Grant Threads
    el.querySelector('#grant-test-threads-btn').addEventListener('click', () => {
      if (this.systems.economySystem) {
        this.systems.economySystem.grant('astral_threads', 10000, 'debug_grant');
      }
    });

    // Debug Set Pity 65
    el.querySelector('#debug-pity-65-btn').addEventListener('click', () => {
      if (this.systems.summoningSystem?.loomAttunement) {
        this.systems.summoningSystem.loomAttunement.sliceHandle.update((draft) => {
          draft.pityStates = {
            ...draft.pityStates,
            [this.selectedBannerId]: {
              pullsSinceLastHighRarity: 65,
              pullsSinceLastFeatured: 65,
              guaranteedFeatured: true
            }
          };
        }, 'debug_set_pity');
        this.updateSummonView();
      }
    });

    // Debug Seed Mythic
    el.querySelector('#debug-seed-mythic-btn').addEventListener('click', () => {
      if (this.systems.summoningSystem) {
        this.systems.summoningSystem.setSeed(99999);
        if (this.systems.summoningSystem.loomAttunement) {
          this.systems.summoningSystem.loomAttunement.sliceHandle.update((draft) => {
            draft.pityStates = {
              ...draft.pityStates,
              [this.selectedBannerId]: {
                pullsSinceLastHighRarity: 79,
                pullsSinceLastFeatured: 79,
                guaranteedFeatured: true
              }
            };
          }, 'debug_set_hard_pity');
        }
        this.updateSummonView();
      }
    });

    // Pull Buttons
    el.querySelector('#summon-1-btn').addEventListener('click', () => this.handleSummon(1));
    el.querySelector('#summon-10-btn').addEventListener('click', () => this.handleSummon(10));

    return el;
  }

  onShow() {
    this.eventBus.on(EventNames.CURRENCY_CHANGED, this.onCurrencyChanged);
    this.eventBus.on(EventNames.SUMMON_PITY_UPDATED, this.onPityUpdated);
    this.updateSummonView();
  }

  onHide() {
    this.eventBus.off(EventNames.CURRENCY_CHANGED, this.onCurrencyChanged);
    this.eventBus.off(EventNames.SUMMON_PITY_UPDATED, this.onPityUpdated);
  }

  onCurrencyChanged() {
    this.updateSummonView();
  }

  onPityUpdated() {
    this.updateSummonView();
  }

  updateSummonView() {
    if (!this.element || !this.systems.summoningSystem) return;

    const banners = this.systems.summoningSystem.listBanners();
    const activeBanner = this.systems.summoningSystem.getBanner(this.selectedBannerId) || banners[0];

    // Stage preview title
    const stageTitle = this.element.querySelector('#stage-banner-name');
    if (stageTitle) stageTitle.textContent = activeBanner.name;

    // Render Banner Selector Cards (Woven Tapestry Style)
    const bannerContainer = this.element.querySelector('#banner-cards-container');
    bannerContainer.innerHTML = '';
    banners.forEach(b => {
      const card = document.createElement('div');
      card.className = `banner-card tapestry-card interactive ${b.id === this.selectedBannerId ? 'is-active selected' : ''}`;
      
      let descText = 'Standard Echo Pool';
      let portraitMarkup = '';
      let featuredDef = null;

      if (b.featuredHeroIds && b.featuredHeroIds.length > 0 && this.systems.heroSystem) {
        featuredDef = this.systems.heroSystem.getDefinition(b.featuredHeroIds[0]);
        if (featuredDef) {
          descText = `Featured: ${featuredDef.name} (50/50 Guarantee)`;
          portraitMarkup = `<div class="banner-featured-portrait-vignette" id="vignette-${b.id}"></div>`;
        }
      }

      card.innerHTML = `
        <div class="tapestry-border"></div>
        <div class="banner-card-content">
          ${portraitMarkup}
          <div class="banner-card-text">
            <div class="banner-card-title">${b.name}</div>
            <div class="banner-card-desc">${descText}</div>
          </div>
        </div>
      `;

      if (featuredDef) {
        setTimeout(() => {
          try {
            const pforge = new PortraitForge();
            const canvas = pforge.renderPortraitCanvas(featuredDef, 44, 44);
            const host = card.querySelector(`#vignette-${b.id}`);
            if (host && canvas) host.appendChild(canvas);
          } catch (e) {}
        }, 0);
      }

      card.addEventListener('click', () => {
        this.selectedBannerId = b.id;
        this.updateSummonView();
      });
      bannerContainer.appendChild(card);
    });

    // Render Attunement Dial Component
    const pityState = this.systems.summoningSystem.getPityState(activeBanner.id);
    const dialHost = this.element.querySelector('#attunement-dial-host');
    if (dialHost) {
      this.attunementDial = new AttunementDial(pityState);
      dialHost.innerHTML = '';
      dialHost.appendChild(this.attunementDial.render());
    }

    // Render Rates Panel (Data-Driven percentage calculation from weight sum)
    const ratesContainer = this.element.querySelector('#rates-panel-container');
    let totalWeight = 0;
    activeBanner.rates.forEach(r => totalWeight += r.weight);

    let ratesRowsHtml = '';
    activeBanner.rates.forEach(r => {
      const pctVal = totalWeight > 0 ? ((r.weight / totalWeight) * 100).toFixed(1) : '0.0';
      ratesRowsHtml += `
        <div class="rate-row">
          <span class="rarity-badge rarity-${r.rarity}">${r.rarity.toUpperCase()}</span>
          <span class="rate-value">${pctVal}%</span>
        </div>
      `;
    });

    const guaranteeNote = activeBanner.tenPullGuarantee ? `<div class="rates-guarantee-note">✨ 10-Pull Guarantee: Minimum 1x ${activeBanner.tenPullGuarantee.toUpperCase()}</div>` : '';

    ratesContainer.innerHTML = `
      <h3>Attunement Probability</h3>
      <p class="rates-subtitle">Transparent probability rates mandated by Eryndor Law</p>
      <div class="rates-list">${ratesRowsHtml}</div>
      ${guaranteeNote}
    `;

    // Validate Funds for Action Buttons
    const threadsBalance = this.systems.economySystem.getBalance('astral_threads');
    const s1Btn = this.element.querySelector('#summon-1-btn');
    const s10Btn = this.element.querySelector('#summon-10-btn');

    if (s1Btn) s1Btn.disabled = threadsBalance < 100;
    if (s10Btn) s10Btn.disabled = threadsBalance < 1000;
  }

  async handleSummon(count) {
    if (!this.systems.summoningSystem) return;

    const s1Btn = this.element.querySelector('#summon-1-btn');
    const s10Btn = this.element.querySelector('#summon-10-btn');
    if (s1Btn) s1Btn.disabled = true;
    if (s10Btn) s10Btn.disabled = true;

    const pityState = this.systems.summoningSystem.getPityState(this.selectedBannerId);
    const pullsPity = pityState ? pityState.pullsSinceLastHighRarity : 0;
    const isPityActive = pullsPity >= 60;

    const res = this.systems.summoningSystem.performSummon(this.selectedBannerId, count);

    if (res.success) {
      const ceremony = new LoomCeremony(
        this.systems.audioManager,
        this.systems.settingsSystem,
        this.systems.heroSystem,
        this.systems.economySystem
      );

      await ceremony.play({
        results: res.results,
        banner: this.systems.summoningSystem.getBanner(this.selectedBannerId),
        pityState,
        isPityActive,
        guaranteeApplied: res.guaranteeApplied,
        onRepeatSummon: (repeatCount) => this.handleSummon(repeatCount),
        onOpenRecords: () => this.openRecordsModal()
      });
    }

    this.updateSummonView();
  }

  openRecordsModal() {
    if (this.systems.modalManager) {
      this.systems.modalManager.openModal(new LoomRecordsModal(), {
        summoningSystem: this.systems.summoningSystem,
        heroSystem: this.systems.heroSystem
      });
    }
  }
}
