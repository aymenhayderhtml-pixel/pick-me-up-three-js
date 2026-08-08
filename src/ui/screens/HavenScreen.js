import { UIScreen } from '@/ui/UIScreen.js';
import { CurrencyBar } from '@/ui/components/CurrencyBar.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { HavenLife } from '@/ui/haven/HavenLife.js';
import { HavenCamera } from '@/ui/haven/HavenCamera.js';
import { EventNames } from '@/config/EventNames.js';
import havenLayout from '@/data/haven/havenLayout.json';
import { resolveHavenArt } from '@/ui/haven/HavenArtResolver.js';
import { MemorialModal } from '@/ui/modals/MemorialModal.js';
import { QuestModal } from '@/ui/modals/QuestModal.js';
import { TutorialModal } from '@/ui/modals/TutorialModal.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const EXPEDITION_CHECK_INTERVAL_MS = 1000;

// ─── Layout Resolver ──────────────────────────────────────────────────────────

/**
 * Returns the appropriate haven layout based on art generation version.
 * @param {string|null} artGen - 'v9', 'v8', or null (degraded).
 * @returns {Object} Layout data.
 */
export function getHavenLayout(artGen) {
  if (artGen === 'v8') return havenLayout.v2 || havenLayout;
  return havenLayout.v3 || havenLayout;
}

// ─── HavenScreen ──────────────────────────────────────────────────────────────

/**
 * HavenScreen — The Living Lobby (Top-Down Diorama)
 *
 * Renders the Spire Haven as an interactive top-down diorama with:
 *   - Key art background with graceful degradation
 *   - Data-driven district plaques (havenLayout.json)
 *   - HavenLife 2D canvas agent layer (30Hz rAF)
 *   - HavenCamera fly-to transitions
 *   - Conduit Gardens side drawer (idle generators + expeditions)
 *
 * FIX BUG-021: Replaced alert() with NotificationSystem toasts.
 * FIX BUG-031: CurrencyBar now receives audioManager and settingsSystem.
 */
export class HavenScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.HUB, eventBus, systems);

    // ── Sub-components ──
    this.currencyBar = null;
    this.havenLife = null;
    this.havenCamera = null;

    // ── Art State ──
    this.artLoaded = false;
    this.resolvedArt = null;
    this.activeLayout = havenLayout.v3 || havenLayout;

    // ── Timers ──
    this.timerInterval = null;

    // ── Bound Handlers ──
    this.onIdleUpdated = this.onIdleUpdated.bind(this);
    this.onExpeditionUpdated = this.onExpeditionUpdated.bind(this);
    this.onProsperityChanged = this.onProsperityChanged.bind(this);
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  render() {
    const el = document.createElement('div');
    el.className = 'haven-screen-layout';

    // FIX BUG-031: Pass audioManager and settingsSystem to CurrencyBar
    this.currencyBar = new CurrencyBar(
      this.eventBus,
      this.systems.economySystem,
      this.systems.audioManager,
      this.systems.settingsSystem
    );
    const cbarEl = this.currencyBar.render();

    el.innerHTML = `
      <h1 class="visually-hidden">Aetherfall Haven</h1>

      <!-- Top Navigation Bar & Gear Button -->
      <div class="screen-header haven-top-bar">
        <div class="screen-header-left"></div>
        <div class="screen-header-right">
          <div id="cbar-host"></div>
          <button class="btn btn-ghost btn-sm interactive" id="haven-quests-btn" title="Quests & Achievements" aria-label="Quests">📜</button>
          <button class="btn btn-ghost btn-sm interactive" id="haven-path-btn" title="Ascendant's Path" aria-label="Tutorial">📖</button>
          <button class="btn btn-ghost btn-sm interactive" id="haven-memorial-btn" title="The Quiet Wall" aria-label="Memorial">🕯️</button>
          <button class="btn btn-ghost btn-sm interactive gear-settings-btn" id="haven-gear-btn"
                  title="Settings" aria-label="Settings">
            ⚙️
          </button>
        </div>
      </div>

      <!-- Main Haven Viewport & Camera Stage -->
      <div class="haven-viewport" id="haven-viewport">
        <!-- Spire Spotlight Vignette -->
        <div class="spire-spotlight-vignette"></div>

        <!-- Camera Stage Container (Transformed by HavenCamera) -->
        <div class="haven-camera-stage" id="haven-camera-stage">
          <div class="haven-map-art" id="haven-map-art"
               style="background-image: url('/art/haven-map.jpg');"></div>
          <canvas class="haven-life-canvas" id="haven-life-canvas"></canvas>
          <div class="haven-plaques-layer" id="haven-plaques-layer"></div>
        </div>
      </div>

      <!-- Conduit Gardens Side Drawer -->
      <div class="gardens-drawer-overlay" id="gardens-drawer-overlay" style="display: none;">
        <div class="gardens-drawer" id="gardens-drawer">
          <div class="drawer-header">
            <h3>🌱 CONDUIT GARDENS & EXPEDITIONS</h3>
            <button class="btn btn-ghost btn-sm drawer-close-btn" id="drawer-close-btn">✕</button>
          </div>
          <div class="drawer-body">
            <!-- Spire Idle Generators Panel -->
            <div class="spire-panel idle-generators-panel">
              <div class="panel-header">
                <span class="panel-title">⚡ SPIRE CONDUIT GENERATORS</span>
                <button class="btn btn-primary btn-sm" id="idle-claim-btn">Claim Yields</button>
              </div>
              <div class="generators-row">
                <div class="generator-card">
                  <span class="gen-name">Aether Conduit</span>
                  <span class="gen-rate text-gold">+0.50 Flux / sec</span>
                  <span class="gen-unclaimed" id="unclaimed-flux-text">Unclaimed: 0</span>
                </div>
                <div class="generator-card">
                  <span class="gen-name">Remnant Harvester</span>
                  <span class="gen-rate text-cyan">+18 Remnants / hr</span>
                  <span class="gen-unclaimed" id="unclaimed-remnant-text">Unclaimed: 0</span>
                </div>
              </div>
            </div>

            <!-- Expeditions Panel -->
            <div class="spire-panel expeditions-panel">
              <div class="panel-header">
                <span class="panel-title">🗺️ RIFT EXPEDITIONS</span>
              </div>
              <div class="expeditions-list" id="expeditions-list-host"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    el.querySelector('#cbar-host').appendChild(cbarEl);

    // ── Gear Settings Button ──
    const gearBtn = el.querySelector('#haven-gear-btn');
    if (gearBtn) {
      gearBtn.addEventListener('click', () => {
        if (this.systems.gameStateManager) {
          this.systems.gameStateManager.requestTransition(GameStateId.SETTINGS, 'haven_gear_button');
        }
      });
    }

    // Memorial button listener
    const memBtn = el.querySelector('#haven-memorial-btn');
    if (memBtn) {
      memBtn.addEventListener('click', () => {
        if (this.systems.modalManager) {
          this.systems.modalManager.openModal(new MemorialModal(), {
            rosterSystem: this.systems.rosterSystem,
            heroSystem: this.systems.heroSystem
          });
        }
      });
    }

    const questBtn = el.querySelector('#haven-quests-btn');
    if (questBtn) {
      questBtn.addEventListener('click', () => {
        if (this.systems.modalManager && this.systems.questSystem) {
          this.systems.modalManager.openModal(new QuestModal(), { questSystem: this.systems.questSystem });
        }
      });
    }

    const pathBtn = el.querySelector('#haven-path-btn');
    if (pathBtn) {
      pathBtn.addEventListener('click', () => {
        if (this.systems.modalManager && this.systems.questSystem) {
          this.systems.modalManager.openModal(new TutorialModal(), { questSystem: this.systems.questSystem });
        }
      });
    }

    // ── Drawer Close Button ──
    const closeBtn = el.querySelector('#drawer-close-btn');
    closeBtn.addEventListener('click', () => this.toggleDrawer(false));

    const overlay = el.querySelector('#gardens-drawer-overlay');
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.toggleDrawer(false);
    });

    // ── Idle Claim Button ──
    const claimBtn = el.querySelector('#idle-claim-btn');
    claimBtn.addEventListener('click', () => {
      if (this.systems.idleSystem) {
        this.systems.idleSystem.claimYields();
      }
    });

    return el;
  }

  // ─── Plaque Rendering ─────────────────────────────────────────────────────

  renderPlaques() {
    if (!this.element) return;
    const layer = this.element.querySelector('#haven-plaques-layer');
    if (!layer) return;

    layer.innerHTML = '';
    const layout = this.activeLayout || havenLayout;

    // ── 1. Spire Center Delight Hotspot (Tier 0 - Heart) ──
    const spireBtn = document.createElement('button');
    spireBtn.className = 'spire-center-hotspot interactive';
    spireBtn.style.left = `${layout.spire.anchor.x}%`;
    spireBtn.style.top = `${layout.spire.anchor.y}%`;
    spireBtn.setAttribute('aria-label', 'The Lumen Spire Beacon');
    spireBtn.innerHTML = `<div class="beacon-core-flare"></div>`;

    spireBtn.addEventListener('click', () => {
      if (this.havenCamera) {
        this.havenCamera.pulseRecenterSpire(layout.spire.anchor);
      }
      if (this.systems.audioManager) {
        this.systems.audioManager.unlock();
      }
      if (this.havenLife) {
        this.havenLife.spawnBurst(layout.spire.anchor.x, layout.spire.anchor.y, '#38bdf8', 25);
      }
    });

    layer.appendChild(spireBtn);

    // ── 2. World-Integrated District Plaques ──
    layout.districts.forEach((dist) => {
      const btn = document.createElement('button');
      btn.className = `haven-plaque interactive tier-${dist.plaqueTier}`;
      btn.style.left = `${dist.anchor.x}%`;
      btn.style.top = `${dist.anchor.y}%`;
      btn.setAttribute('aria-label', `${dist.label} — ${dist.subtitle}`);

      btn.innerHTML = `
        <div class="plaque-frame">
          <span class="plaque-icon">${dist.icon}</span>
          <div class="plaque-text">
            <span class="plaque-title">${dist.label}</span>
            <span class="plaque-sub">${dist.subtitle}</span>
          </div>
        </div>
      `;

      btn.addEventListener('click', () => {
        if (this.havenCamera) {
          this.havenCamera.flyTo(dist.anchor, dist.zoom, 700, () => {
            this._navigateToDistrict(dist);
          });
        } else {
          this._navigateToDistrict(dist);
        }
      });

      layer.appendChild(btn);
    });
  }

  /**
   * Navigates to a district's target state or opens a drawer.
   * @param {Object} dist - District definition.
   */
  _navigateToDistrict(dist) {
    if (dist.action === 'drawer') {
      this.toggleDrawer(true);
    } else if (dist.targetState && this.systems.gameStateManager) {
      const stateEnum = GameStateId[dist.targetState] || dist.targetState;
      this.systems.gameStateManager.requestTransition(stateEnum, 'haven_plaque');
    }
  }

  // ─── Drawer Toggle ────────────────────────────────────────────────────────

  toggleDrawer(show) {
    if (!this.element) return;
    const overlay = this.element.querySelector('#gardens-drawer-overlay');
    if (overlay) {
      overlay.style.display = show ? 'flex' : 'none';
      if (show) {
        this.renderIdleView();
        this.renderExpeditions();
      }
    }
  }

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  async onShow() {
    // Initialize HavenCamera
    const stageEl = this.element.querySelector('#haven-camera-stage');
    const viewportEl = this.element.querySelector('#haven-viewport');
    if (stageEl && viewportEl && !this.havenCamera) {
      this.havenCamera = new HavenCamera(stageEl, viewportEl);
      this.havenCamera.init();
    }

    // Initialize HavenLife
    const canvasEl = this.element.querySelector('#haven-life-canvas');
    if (canvasEl && !this.havenLife) {
      this.havenLife = new HavenLife(canvasEl, this.eventBus, this.systems);
      this.havenLife.init();
    }

    // Preload art with graceful degradation
    await this.preloadArt();

    if (this.systems.questSystem && !sessionStorage.getItem('pathAutoShown')) {
      const q = this.systems.questSystem.sliceHandle.get();
      if (!q.pathDone && q.pathStep === 0) {
        sessionStorage.setItem('pathAutoShown', '1');
        if (this.systems.modalManager) {
          this.systems.modalManager.openModal(new TutorialModal(), { questSystem: this.systems.questSystem });
        }
      }
    }

    // Start HavenLife animation
    if (this.havenLife) {
      this.havenLife.start();
    }

    // Return camera from last visited district
    if (this.havenCamera) {
      this.havenCamera.easeReturnFromDistrict(900);
    }

    // Subscribe to idle/expedition/prosperity events
    this.eventBus.on(EventNames.IDLE_CALCULATED, this.onIdleUpdated);
    this.eventBus.on(EventNames.IDLE_CLAIMED, this.onIdleUpdated);
    this.eventBus.on(EventNames.EXPEDITION_STARTED, this.onExpeditionUpdated);
    this.eventBus.on(EventNames.EXPEDITION_CLAIMED, this.onExpeditionUpdated);
    this.eventBus.on(EventNames.MISSION_COMPLETED, this.onProsperityChanged);
    this.eventBus.on(EventNames.ROSTER_UPDATED, this.onProsperityChanged);

    // Expedition completion check interval
    this.timerInterval = setInterval(() => {
      if (this.systems.expeditionSystem) {
        this.systems.expeditionSystem.checkCompletions();
        this.renderExpeditions();
      }
    }, EXPEDITION_CHECK_INTERVAL_MS);
  }

  async preloadArt() {
    const currentTier = this.havenLife?.anticipation?.prosperityTier || 0;
    const res = await resolveHavenArt(currentTier);
    this.resolvedArt = res;
    this.activeLayout = getHavenLayout(res.artGen);

    if (this.havenLife) {
      this.havenLife.setLayout(this.activeLayout);
    }

    const mapArt = this.element?.querySelector('#haven-map-art');
    if (res.degraded) {
      this.engageDegradedArtMode();
    } else if (mapArt) {
      mapArt.innerHTML = '';
      mapArt.style.backgroundImage = `url('${res.src}')`;
      mapArt.style.backgroundSize = 'cover';
      mapArt.style.backgroundPosition = 'center';
    }

    this.artLoaded = !res.degraded;
    this.renderPlaques();
  }

  engageDegradedArtMode() {
    if (!this.element) return;
    const mapArt = this.element.querySelector('#haven-map-art');
    if (mapArt) {
      mapArt.style.backgroundImage = 'none';
      mapArt.style.background = `radial-gradient(ellipse at 50% 50%,
        rgba(30, 27, 75, 0.95) 0%,
        rgba(15, 23, 42, 0.98) 50%,
        rgba(2, 6, 23, 1) 100%)`;

      mapArt.innerHTML = `
        <svg class="degraded-island-silhouette" viewBox="0 0 800 600"
             preserveAspectRatio="xMidYMid slice"
             style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;">
          <ellipse cx="400" cy="310" rx="260" ry="170"
                   fill="rgba(15, 23, 42, 0.4)"
                   stroke="rgba(56, 189, 248, 0.35)"
                   stroke-width="2" stroke-dasharray="6,4"
                   filter="drop-shadow(0 0 10px rgba(56, 189, 248, 0.3))"/>
          <circle cx="400" cy="310" r="100" fill="none"
                  stroke="rgba(168, 85, 247, 0.25)" stroke-width="1.5" />
          <path d="M 240 230 L 400 150 L 560 230 L 620 370 L 400 450 L 180 370 Z"
                fill="none" stroke="rgba(56, 189, 248, 0.2)" stroke-width="1.5"/>
          <circle cx="400" cy="310" r="12" fill="rgba(56, 189, 248, 0.6)"
                  filter="drop-shadow(0 0 8px #38bdf8)"/>
        </svg>
      `;
    }
  }

  onHide() {
    this.eventBus.off(EventNames.IDLE_CALCULATED, this.onIdleUpdated);
    this.eventBus.off(EventNames.IDLE_CLAIMED, this.onIdleUpdated);
    this.eventBus.off(EventNames.EXPEDITION_STARTED, this.onExpeditionUpdated);
    this.eventBus.off(EventNames.EXPEDITION_CLAIMED, this.onExpeditionUpdated);
    this.eventBus.off(EventNames.MISSION_COMPLETED, this.onProsperityChanged);
    this.eventBus.off(EventNames.ROSTER_UPDATED, this.onProsperityChanged);

    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }

    if (this.havenLife) {
      this.havenLife.stop();
    }
  }

  // ─── Event Handlers ───────────────────────────────────────────────────────

  onIdleUpdated() {
    this.renderIdleView();
  }

  onExpeditionUpdated() {
    this.renderExpeditions();
  }

  // ─── Prosperity Live-Refresh (M0 polish) ──────────────────────────────────
  async onProsperityChanged() {
    if (!this.havenLife || !this.isVisible) return;
    const prevTier = this.havenLife.anticipation.prosperityTier;
    this.havenLife.evaluateAnticipationAndProsperity();
    const newTier = this.havenLife.anticipation.prosperityTier;
    if (newTier === prevTier) return;

    // Re-resolve tier art + plaques for the new prosperity level
    await this.preloadArt();

    const tierName = (havenLayout.prosperity?.[newTier]?.name) || `Tier ${newTier}`;
    if (this.systems.notificationSystem) {
      this.systems.notificationSystem.show(
        newTier > prevTier
          ? `🏙️ The Haven flourishes: ${tierName}!`
          : `🌫️ The Haven dims: ${tierName}.`,
        'medium'
      );
    }
    if (this.havenLife) {
      this.havenLife.spawnBurst(50, 50, newTier > prevTier ? '#e5b849' : '#38bdf8', 30);
    }
  }

  // ─── Idle View ────────────────────────────────────────────────────────────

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

  // ─── Expeditions View (FIX BUG-021: no alert()) ──────────────────────────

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
        // ── Empty Slot: Zone Selector + Deploy Button ──
        let zoneOptions = '';
        zones.forEach(z => {
          const durationMins = Math.round(z.durationMs / 60000);
          const durationLabel = durationMins >= 60
            ? `${(durationMins / 60).toFixed(0)}h`
            : `${durationMins}m`;
          zoneOptions += `<option value="${z.id}">${z.name} (${durationLabel})</option>`;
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
          if (!res.success) {
            if (this.systems.notificationSystem) {
              this.systems.notificationSystem.show(
                `⚠️ Deploy Failed: ${res.reason}`,
                'high'
              );
            } else {
              logger.warn(`Expedition deploy failed: ${res.reason}`);
            }
          } else if (res.warning && this.systems.notificationSystem) {
            this.systems.notificationSystem.show(
              `⚠️ Risky rift: team power ${res.teamPower} vs recommended ${res.recommended}.`,
              'medium'
            );
          }
        });

      } else {
        // ── Active/Completed Expedition ──
        const zone = this.systems.expeditionSystem.getZone(exp.zoneId);
        const now = Date.now();
        const elapsed = now - exp.startTime;
        const remainingMs = Math.max(0, exp.durationMs - elapsed);
        const pct = Math.min(100, Math.floor((elapsed / exp.durationMs) * 100));
        const isReady = exp.isReady || remainingMs === 0;

        card.innerHTML = `
          <div class="exp-slot-header">
            <span>${zone ? zone.name : exp.zoneId}</span>
            <span class="badge ${isReady ? 'badge-ready' : 'badge-active'}">
              ${isReady ? 'READY' : 'EN ROUTE'}
            </span>
          </div>
          <div class="exp-slot-body">
            <div class="exp-progress-bar">
              <div class="exp-progress-fill" style="width: ${pct}%"></div>
            </div>
            <div class="exp-status-row">
              <span>${isReady ? 'Completed!' : `Time left: ${Math.ceil(remainingMs / 1000)}s`}</span>
              <button class="btn btn-primary btn-sm claim-exp-btn"
                      ${!isReady ? 'disabled' : ''}>Claim</button>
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

  // ─── Disposal ─────────────────────────────────────────────────────────────

  dispose() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }

    if (this.havenCamera) {
      this.havenCamera.dispose();
      this.havenCamera = null;
    }

    if (this.havenLife) {
      this.havenLife.dispose();
      this.havenLife = null;
    }

    if (this.currencyBar) {
      this.currencyBar.dispose();
      this.currencyBar = null;
    }

    super.dispose();
  }
}