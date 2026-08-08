import { UIScreen } from '@/ui/UIScreen.js';
import { CurrencyBar } from '@/ui/components/CurrencyBar.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { EventNames } from '@/config/EventNames.js';

export class HubScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.HUB, eventBus, systems);
    this.currencyBar = null;
    this.timerInterval = null;

    this.onIdleUpdated = this.onIdleUpdated.bind(this);
    this.onExpeditionUpdated = this.onExpeditionUpdated.bind(this);
  }

  render() {
    const el = document.createElement('div');
    el.className = 'hub-screen-layout';

    this.currencyBar = new CurrencyBar(this.eventBus, this.systems.economySystem);
    const cbarEl = this.currencyBar.render();

    el.innerHTML = `
      <div class="screen-header">
        <div class="screen-header-left">
          <span class="hub-subtitle">ERYNDOR SPIRE HAVEN</span>
          <h1 tabindex="-1">AETHERFALL HAVEN</h1>
        </div>
        <div class="screen-header-right" id="cbar-host"></div>
      </div>
      <div class="hub-main-content">
        <div class="hub-left-column">
          <!-- Hub Navigation Grid -->
          <div class="hub-nav-grid">
            <button class="hub-nav-card nav-campaign" id="nav-btn-campaign">
              <span class="nav-icon">📜</span>
              <div class="nav-text">
                <span class="nav-title">FRACTURED REALMS</span>
                <span class="nav-desc">Chapter 1 Campaign Missions</span>
              </div>
            </button>
            <button class="hub-nav-card nav-roster" id="nav-btn-roster">
              <span class="nav-icon">👥</span>
              <div class="nav-text">
                <span class="nav-title">HERO ROSTER</span>
                <span class="nav-desc">Manage & Ascend Echoes</span>
              </div>
            </button>
            <button class="hub-nav-card nav-summon" id="nav-btn-summon">
              <span class="nav-icon">✨</span>
              <div class="nav-text">
                <span class="nav-title">SUMMONING LOOM</span>
                <span class="nav-desc">Attune Threads to Call Echoes</span>
              </div>
            </button>
            <button class="hub-nav-card nav-proving" id="nav-btn-proving">
              <span class="nav-icon">⚔️</span>
              <div class="nav-text">
                <span class="nav-title">PROVING GROUNDS</span>
                <span class="nav-desc">Hollow Wave Real-Time Battles</span>
              </div>
            </button>
            <button class="hub-nav-card nav-inventory" id="nav-btn-inventory">
              <span class="nav-icon">🎒</span>
              <div class="nav-text">
                <span class="nav-title">INVENTORY</span>
                <span class="nav-desc">Relics, Sigils & Starforge Materials</span>
              </div>
            </button>
            <button class="hub-nav-card nav-settings" id="nav-btn-settings">
              <span class="nav-icon">⚙️</span>
              <div class="nav-text">
                <span class="nav-title">SETTINGS</span>
                <span class="nav-desc">Graphics & Save Management</span>
              </div>
            </button>

          </div>

          <!-- Spire Idle Generators Panel -->
          <div class="spire-panel idle-generators-panel">
            <div class="panel-header">
              <span class="panel-title">⚡ SPIRE CONDUIT GENERATORS</span>
              <button class="btn btn-secondary btn-sm" id="idle-claim-btn">Claim Passive Yields</button>
            </div>
            <div class="generators-row">
              <div class="generator-card">
                <span class="gen-name">Aether Conduit</span>
                <span class="gen-rate text-gold">+0.50 Flux / sec</span>
                <span class="gen-unclaimed" id="unclaimed-flux-text">Unclaimed: 0</span>
              </div>
              <div class="generator-card">
                <span class="gen-name">Remnant Harvester</span>
                <span class="gen-rate text-cyan">+18 Remnants / hour</span>
                <span class="gen-unclaimed" id="unclaimed-remnant-text">Unclaimed: 0</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Expeditions Side Panel -->
        <div class="hub-right-column">
          <div class="spire-panel expeditions-panel">
            <div class="panel-header">
              <span class="panel-title">🗺️ RIFT EXPEDITIONS</span>
            </div>
            <div class="expeditions-list" id="expeditions-list-host"></div>
          </div>
        </div>
      </div>
    `;

    el.querySelector('#cbar-host').appendChild(cbarEl);

    // Navigation Button Click Listeners
    const btnCampaign = el.querySelector('#nav-btn-campaign');
    if (btnCampaign) {
      btnCampaign.addEventListener('click', () => {
        if (this.systems.gameStateManager) {
          this.systems.gameStateManager.requestTransition(GameStateId.CAMPAIGN, 'hub_button');
        }
      });
    }

    el.querySelector('#nav-btn-roster').addEventListener('click', () => {

      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.ROSTER, 'hub_button');
      }
    });

    el.querySelector('#nav-btn-summon').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.SUMMONING, 'hub_button');
      }
    });

    el.querySelector('#nav-btn-proving').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.FORMATION, 'hub_button');
      }
    });

    el.querySelector('#nav-btn-inventory').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.INVENTORY, 'hub_button');
      }
    });

    const btnSettings = el.querySelector('#nav-btn-settings');
    if (btnSettings) {
      btnSettings.addEventListener('click', () => {
        if (this.systems.gameStateManager) {
          this.systems.gameStateManager.requestTransition(GameStateId.SETTINGS, 'hub_button');
        }
      });
    }

    // Idle claim button

    el.querySelector('#idle-claim-btn').addEventListener('click', () => {
      if (this.systems.idleSystem) {
        this.systems.idleSystem.claimYields();
      }
    });

    return el;
  }

  onShow() {
    this.eventBus.on(EventNames.IDLE_CALCULATED, this.onIdleUpdated);
    this.eventBus.on(EventNames.IDLE_CLAIMED, this.onIdleUpdated);
    this.eventBus.on(EventNames.EXPEDITION_STARTED, this.onExpeditionUpdated);
    this.eventBus.on(EventNames.EXPEDITION_CLAIMED, this.onExpeditionUpdated);

    // Timer tick for expedition progress bar updates
    this.timerInterval = setInterval(() => {
      if (this.systems.expeditionSystem) {
        this.systems.expeditionSystem.checkCompletions();
        this.renderExpeditions();
      }
    }, 1000);

    this.renderIdleView();
    this.renderExpeditions();
  }

  onHide() {
    this.eventBus.off(EventNames.IDLE_CALCULATED, this.onIdleUpdated);
    this.eventBus.off(EventNames.IDLE_CLAIMED, this.onIdleUpdated);
    this.eventBus.off(EventNames.EXPEDITION_STARTED, this.onExpeditionUpdated);
    this.eventBus.off(EventNames.EXPEDITION_CLAIMED, this.onExpeditionUpdated);

    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  onIdleUpdated() {
    this.renderIdleView();
  }

  onExpeditionUpdated() {
    this.renderExpeditions();
  }

  renderIdleView() {
    if (!this.element || !this.systems.idleSystem) return;

    const slice = this.systems.idleSystem.sliceHandle.get();
    const yields = slice.unclaimedYields;

    const fluxText = this.element.querySelector('#unclaimed-flux-text');
    const remnantText = this.element.querySelector('#unclaimed-remnant-text');
    const claimBtn = this.element.querySelector('#idle-claim-btn');

    if (fluxText) fluxText.textContent = `Unclaimed: ${yields.aether_flux || 0}`;
    if (remnantText) remnantText.textContent = `Unclaimed: ${yields['item.hollow_remnant'] || 0}`;

    const totalYield = (yields.aether_flux || 0) + (yields['item.hollow_remnant'] || 0);
    if (claimBtn) claimBtn.disabled = totalYield === 0;
  }

  renderExpeditions() {
    if (!this.element || !this.systems.expeditionSystem) return;

    const host = this.element.querySelector('#expeditions-list-host');
    if (!host) return;

    const slice = this.systems.expeditionSystem.sliceHandle.get();
    const activeMap = slice.activeExpeditions;
    const zones = this.systems.expeditionSystem.listZones();

    host.innerHTML = '';
    const slots = ['slot_1', 'slot_2', 'slot_3'];

    slots.forEach((slotId, idx) => {
      const exp = activeMap[slotId];
      const card = document.createElement('div');
      card.className = 'expedition-slot-card';

      if (!exp) {
        // Empty slot deployment view
        let zoneOptions = '';
        zones.forEach(z => {
          const durationMins = Math.round(z.durationMs / 60000);
          zoneOptions += `<option value="${z.id}">${z.name} (${durationMins >= 60 ? (durationMins/60)+'h' : durationMins+'m'})</option>`;
        });

        card.innerHTML = `
          <div class="exp-slot-header">
            <span>Expedition Slot #${idx + 1}</span>
            <span class="badge badge-idle">AVAILABLE</span>
          </div>
          <div class="exp-slot-body">
            <select class="ui-select exp-zone-select">${zoneOptions}</select>
            <button class="btn btn-primary btn-sm deploy-btn">Deploy Team</button>
          </div>
        `;

        const select = card.querySelector('.exp-zone-select');
        const deployBtn = card.querySelector('.deploy-btn');
        deployBtn.addEventListener('click', () => {
          const res = this.systems.expeditionSystem.startExpedition(slotId, select.value);
          if (!res.success && this.systems.notificationSystem) {
            this.systems.notificationSystem.show(`⚠️ Deploy Failed: ${res.reason}`, 'high');
          } else if (res.warning && this.systems.notificationSystem) {
            this.systems.notificationSystem.show(
              `⚠️ Risky rift: team power ${res.teamPower} vs recommended ${res.recommended}.`,
              'medium'
            );
          }
        });
      } else {
        // Active or finished expedition view
        const zone = this.systems.expeditionSystem.getZone(exp.zoneId);
        const now = Date.now();
        const elapsed = now - exp.startTime;
        const remainingMs = Math.max(0, exp.durationMs - elapsed);
        const pct = Math.min(100, Math.floor((elapsed / exp.durationMs) * 100));

        const isReady = exp.isReady || remainingMs === 0;

        card.innerHTML = `
          <div class="exp-slot-header">
            <span>${zone ? zone.name : exp.zoneId}</span>
            <span class="badge ${isReady ? 'badge-ready' : 'badge-active'}">${isReady ? 'READY' : 'EN ROUTE'}</span>
          </div>
          <div class="exp-slot-body">
            <div class="exp-progress-bar"><div class="exp-progress-fill" style="width: ${pct}%"></div></div>
            <div class="exp-status-row">
              <span>${isReady ? 'Completed!' : `Time left: ${Math.ceil(remainingMs / 1000)}s`}</span>
              <button class="btn btn-primary btn-sm claim-exp-btn" ${!isReady ? 'disabled' : ''}>Claim</button>
            </div>
          </div>
        `;

        const claimBtn = card.querySelector('.claim-exp-btn');
        if (claimBtn) {
          claimBtn.addEventListener('click', () => {
            this.systems.expeditionSystem.claimExpedition(slotId);
          });
        }
      }

      host.appendChild(card);
    });
  }
}
