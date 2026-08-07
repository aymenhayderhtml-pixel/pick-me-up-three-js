import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { SceneIds } from '@/config/SceneIds.js';
import { InputContexts } from '@/input/InputContexts.js';

export class DebugOverlay {
  constructor(eventBus, onRequestScene, cameraRig, inputManager, heroSystem, rosterSystem, economySystem, summoningSystem) {
    this.eventBus = eventBus;
    this.onRequestScene = onRequestScene;
    this.cameraRig = cameraRig;
    this.inputManager = inputManager;
    this.heroSystem = heroSystem;
    this.rosterSystem = rosterSystem;
    this.economySystem = economySystem;
    this.summoningSystem = summoningSystem;

    this.element = null;
    this.isCollapsed = false;
    this.lastUpdate = 0;
    this.nextHeroGrantIdx = 0;
    this.selectedBannerId = 'standard_loom';

    // DOM field references
    this.fpsValueEl = null;
    this.frameTimeEl = null;
    this.stateBadgeEl = null;
    this.drawCallsEl = null;
    this.trianglesEl = null;
    this.linesPointsEl = null;
    this.resEl = null;
    this.webglVerEl = null;
    this.sceneNameEl = null;
    this.camModeEl = null;
    this.camBlendBadgeEl = null;

    // Input fields
    this.inputContextBadgeEl = null;
    this.inputHoverEl = null;
    this.inputNdcEl = null;
    this.inputContextToggleBtn = null;

    // Roster fields
    this.rosterCountEl = null;
    this.rosterSummaryEl = null;
    this.grantHeroBtn = null;
    this.addXpBtn = null;
    this.toggleFavoriteBtn = null;

    // Summoning Loom fields
    this.currencyThreadsEl = null;
    this.currencyShardsEl = null;
    this.pityCountEl = null;
    this.summonResultEl = null;
    this.addThreadsBtn = null;
    this.summon1Btn = null;
    this.summon10Btn = null;
    this.bannerButtons = [];

    this.sceneButtons = [];

    this.onKeyDown = this.onKeyDown.bind(this);
    this.init();
  }

  init() {
    this.element = document.createElement('div');
    this.element.className = 'debug-overlay';

    this.element.innerHTML = `
      <div class="debug-header" id="debug-header-btn">
        <div class="debug-title">
          <span>⚡ Aetherfall Diagnostic Shell</span>
        </div>
        <div class="debug-toggle" id="debug-toggle-icon">[ — ]</div>
      </div>
      <div class="debug-body">
        <div class="debug-row">
          <span class="debug-label">Engine State</span>
          <span class="debug-badge badge-initializing" id="dbg-state">UNINITIALIZED</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Active Scene</span>
          <span class="debug-value text-gold" id="dbg-scene-name">diagnostic</span>
        </div>
        <div class="debug-row scene-switch-row">
          <button class="debug-btn active" data-scene="${SceneIds.DIAGNOSTIC}">Diagnostic</button>
          <button class="debug-btn" data-scene="${SceneIds.SPIRE_VISTA}">Spire Vista</button>
        </div>
        <div class="debug-row">
          <span class="debug-label">Camera Rig</span>
          <div style="display: flex; gap: 0.4rem; align-items: center;">
            <span class="debug-value text-cyan" id="dbg-cam-mode">STATIC</span>
            <span class="debug-badge badge-settled" id="dbg-cam-badge">SETTLED</span>
          </div>
        </div>
        <div class="debug-row">
          <span class="debug-label">Input Context</span>
          <div style="display: flex; gap: 0.4rem; align-items: center;">
            <span class="debug-badge badge-world" id="dbg-input-context">WORLD</span>
            <button class="debug-btn-sm" id="dbg-toggle-context-btn">Toggle Modal</button>
          </div>
        </div>
        <div class="debug-row">
          <span class="debug-label">Hover Object</span>
          <span class="debug-value text-gold" id="dbg-input-hover">None</span>
        </div>

        <div class="debug-divider"></div>

        <div class="debug-row">
          <span class="debug-label">Roster State</span>
          <span class="debug-value text-gold" id="dbg-roster-count">0 owned</span>
        </div>
        <div class="debug-row scene-switch-row">
          <button class="debug-btn-sm" id="dbg-grant-hero-btn">+ Grant Hero</button>
          <button class="debug-btn-sm" id="dbg-add-xp-btn">+ XP</button>
          <button class="debug-btn-sm" id="dbg-toggle-fav-btn">★ Fav</button>
        </div>
        <div class="debug-row">
          <span class="debug-label">Latest Hero</span>
          <span class="debug-value text-cyan" id="dbg-roster-summary">None</span>
        </div>

        <div class="debug-divider"></div>

        <div class="debug-row">
          <span class="debug-label">Summoning Loom</span>
          <span class="debug-value text-gold" id="dbg-threads-bal">0 Threads</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Loom Shards</span>
          <span class="debug-value text-purple" id="dbg-shards-bal">0 Shards</span>
        </div>
        <div class="debug-row scene-switch-row">
          <button class="debug-btn active" data-banner="standard_loom">Standard</button>
          <button class="debug-btn" data-banner="featured_dawn_loom">Featured</button>
        </div>
        <div class="debug-row">
          <span class="debug-label">Loom Pity State</span>
          <span class="debug-value" id="dbg-pity-count">Pulls: 0/80</span>
        </div>
        <div class="debug-row scene-switch-row">
          <button class="debug-btn-sm" id="dbg-add-threads-btn">+10k Threads</button>
          <button class="debug-btn-sm" id="dbg-summon-1-btn">Summon x1</button>
          <button class="debug-btn-sm" id="dbg-summon-10-btn">Summon x10</button>
        </div>
        <div class="debug-row">
          <span class="debug-label">Last Pull</span>
          <span class="debug-value text-gold" id="dbg-summon-result">None</span>
        </div>

        <div class="debug-divider"></div>

        <div class="debug-row">
          <span class="debug-label">Pointer NDC</span>
          <span class="debug-value" id="dbg-input-ndc">0.00, 0.00</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Framerate</span>
          <span class="debug-value" id="dbg-fps">0 FPS</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Frame Time</span>
          <span class="debug-value" id="dbg-frame-time">0.00 ms</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Draw Calls</span>
          <span class="debug-value" id="dbg-draw-calls">0</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Triangles</span>
          <span class="debug-value" id="dbg-triangles">0</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Lines / Points</span>
          <span class="debug-value" id="dbg-lines-points">0 / 0</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Resolution</span>
          <span class="debug-value" id="dbg-res">0x0 (1x)</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Renderer</span>
          <span class="debug-value" id="dbg-webgl">WebGL 2</span>
        </div>
      </div>
    `;

    // Cache DOM nodes
    this.stateBadgeEl = this.element.querySelector('#dbg-state');
    this.sceneNameEl = this.element.querySelector('#dbg-scene-name');
    this.camModeEl = this.element.querySelector('#dbg-cam-mode');
    this.camBlendBadgeEl = this.element.querySelector('#dbg-cam-badge');
    this.fpsValueEl = this.element.querySelector('#dbg-fps');
    this.frameTimeEl = this.element.querySelector('#dbg-frame-time');
    this.drawCallsEl = this.element.querySelector('#dbg-draw-calls');
    this.trianglesEl = this.element.querySelector('#dbg-triangles');
    this.linesPointsEl = this.element.querySelector('#dbg-lines-points');
    this.resEl = this.element.querySelector('#dbg-res');
    this.webglVerEl = this.element.querySelector('#dbg-webgl');

    this.inputContextBadgeEl = this.element.querySelector('#dbg-input-context');
    this.inputHoverEl = this.element.querySelector('#dbg-input-hover');
    this.inputNdcEl = this.element.querySelector('#dbg-input-ndc');
    this.inputContextToggleBtn = this.element.querySelector('#dbg-toggle-context-btn');

    this.rosterCountEl = this.element.querySelector('#dbg-roster-count');
    this.rosterSummaryEl = this.element.querySelector('#dbg-roster-summary');
    this.grantHeroBtn = this.element.querySelector('#dbg-grant-hero-btn');
    this.addXpBtn = this.element.querySelector('#dbg-add-xp-btn');
    this.toggleFavoriteBtn = this.element.querySelector('#dbg-toggle-fav-btn');

    this.currencyThreadsEl = this.element.querySelector('#dbg-threads-bal');
    this.currencyShardsEl = this.element.querySelector('#dbg-shards-bal');
    this.pityCountEl = this.element.querySelector('#dbg-pity-count');
    this.summonResultEl = this.element.querySelector('#dbg-summon-result');
    this.addThreadsBtn = this.element.querySelector('#dbg-add-threads-btn');
    this.summon1Btn = this.element.querySelector('#dbg-summon-1-btn');
    this.summon10Btn = this.element.querySelector('#dbg-summon-10-btn');

    // Context Toggle Button Handler
    this.inputContextToggleBtn.addEventListener('click', () => {
      if (this.inputManager) {
        const current = this.inputManager.getContext();
        const nextContext = current === InputContexts.WORLD ? InputContexts.UI_MODAL : InputContexts.WORLD;
        this.inputManager.setContext(nextContext, 'debug_overlay_toggle');
      }
    });

    // Banner Buttons
    this.bannerButtons = Array.from(this.element.querySelectorAll('[data-banner]'));
    this.bannerButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const bId = e.target.getAttribute('data-banner');
        if (bId) {
          this.selectedBannerId = bId;
          this.bannerButtons.forEach(b => b.classList.toggle('active', b.getAttribute('data-banner') === bId));
          this.updateSummonDisplay();
        }
      });
    });

    // Summoning Action Buttons
    this.addThreadsBtn.addEventListener('click', () => {
      if (this.economySystem) {
        this.economySystem.grant('astral_threads', 10000, 'debug_grant');
      }
    });

    this.summon1Btn.addEventListener('click', () => {
      if (this.summoningSystem) {
        const res = this.summoningSystem.performSummon(this.selectedBannerId, 1);
        this.updateSummonResultText(res);
      }
    });

    this.summon10Btn.addEventListener('click', () => {
      if (this.summoningSystem) {
        const res = this.summoningSystem.performSummon(this.selectedBannerId, 10);
        this.updateSummonResultText(res);
      }
    });

    // Roster Action Button Handlers
    this.grantHeroBtn.addEventListener('click', () => {
      if (this.heroSystem && this.rosterSystem) {
        const defs = this.heroSystem.listDefinitions();
        if (defs.length > 0) {
          const targetDef = defs[this.nextHeroGrantIdx % defs.length];
          this.nextHeroGrantIdx++;
          this.rosterSystem.grantHero(targetDef.id, 'debug_grant');
        }
      }
    });

    this.addXpBtn.addEventListener('click', () => {
      if (this.rosterSystem) {
        const roster = this.rosterSystem.getRoster();
        if (roster.length > 0) {
          const latest = roster[roster.length - 1];
          const reqXp = 100 * latest.level;
          this.rosterSystem.grantExperience(latest.instanceId, reqXp);
        }
      }
    });

    this.toggleFavoriteBtn.addEventListener('click', () => {
      if (this.rosterSystem) {
        const roster = this.rosterSystem.getRoster();
        if (roster.length > 0) {
          const latest = roster[roster.length - 1];
          this.rosterSystem.toggleFavorite(latest.instanceId);
        }
      }
    });

    // Scene Switcher Buttons
    this.sceneButtons = Array.from(this.element.querySelectorAll('.debug-btn[data-scene]'));
    this.sceneButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const sceneId = e.target.getAttribute('data-scene');
        if (sceneId && typeof this.onRequestScene === 'function') {
          this.onRequestScene(sceneId);
        }
      });
    });

    const header = this.element.querySelector('#debug-header-btn');
    header.addEventListener('click', () => this.toggleCollapse());

    window.addEventListener('keydown', this.onKeyDown);

    // Event bus subscriptions
    this.eventBus.on(EventNames.STATS_UPDATED, (stats) => this.updateStats(stats));
    this.eventBus.on(EventNames.ENGINE_INITIALIZING, () => this.setStateBadge('INITIALIZING', 'badge-initializing'));
    this.eventBus.on(EventNames.ENGINE_READY, () => this.setStateBadge('READY', 'badge-ready'));
    this.eventBus.on(EventNames.ENGINE_STARTED, () => this.setStateBadge('RUNNING', 'badge-running'));
    this.eventBus.on(EventNames.ENGINE_PAUSED, () => this.setStateBadge('PAUSED', 'badge-paused'));
    this.eventBus.on(EventNames.ENGINE_RESUMED, () => this.setStateBadge('RUNNING', 'badge-running'));
    this.eventBus.on(EventNames.ENGINE_ERROR, () => this.setStateBadge('ERROR', 'badge-error'));

    // Scene transition event handlers
    this.eventBus.on(EventNames.SCENE_REQUESTED, () => this.setButtonsDisabled(true));
    this.eventBus.on(EventNames.SCENE_CHANGED, ({ toId }) => {
      this.setButtonsDisabled(false);
      this.updateActiveSceneButton(toId);
    });
    this.eventBus.on(EventNames.SCENE_FAILED, ({ sceneId }) => {
      this.setButtonsDisabled(false);
      if (this.sceneNameEl) {
        this.sceneNameEl.textContent = `${sceneId} (FAILED)`;
      }
    });

    // Camera events
    this.eventBus.on(EventNames.CAMERA_MODE_CHANGED, ({ effectiveMode }) => {
      if (this.camModeEl) this.camModeEl.textContent = effectiveMode;
    });

    // Input events
    this.eventBus.on(EventNames.INPUT_CONTEXT_CHANGED, ({ currentContext }) => {
      this.updateContextBadge(currentContext);
    });

    this.eventBus.on(EventNames.INPUT_HOVER, ({ objectId }) => {
      if (this.inputHoverEl) this.inputHoverEl.textContent = objectId;
    });

    this.eventBus.on(EventNames.INPUT_UNHOVER, () => {
      if (this.inputHoverEl) this.inputHoverEl.textContent = 'None';
    });

    this.eventBus.on(EventNames.INPUT_POINTER_MOVE, ({ ndcX, ndcY }) => {
      if (this.inputNdcEl) {
        this.inputNdcEl.textContent = `${ndcX.toFixed(2)}, ${ndcY.toFixed(2)}`;
      }
    });

    // Roster & Economy & Summon events
    this.eventBus.on(EventNames.ROSTER_UPDATED, () => this.updateRosterDisplay());
    this.eventBus.on(EventNames.CURRENCY_CHANGED, () => this.updateSummonDisplay());
    this.eventBus.on(EventNames.SUMMON_PITY_UPDATED, () => this.updateSummonDisplay());
  }

  updateSummonResultText(summonResponse) {
    if (!this.summonResultEl) return;

    if (!summonResponse.success) {
      if (summonResponse.reason === 'insufficient_funds') {
        this.summonResultEl.textContent = 'Insufficient Astral Threads!';
      } else {
        this.summonResultEl.textContent = 'Summon Failed';
      }
      return;
    }

    const results = summonResponse.results;
    if (results.length === 1) {
      const res = results[0];
      const tag = res.isNew ? ' (NEW!)' : ` (+${res.duplicateShardsGranted} shards)`;
      this.summonResultEl.textContent = `${res.heroName} [${res.rarity.toUpperCase()}]${tag}`;
    } else {
      const newCount = results.filter(r => r.isNew).length;
      const highRarity = results.find(r => r.rarity === 'astral' || r.rarity === 'mythic' || r.rarity === 'radiant');
      const topHero = highRarity ? highRarity.heroName : results[0].heroName;
      this.summonResultEl.textContent = `x${results.length}: ${newCount} New (${topHero})`;
    }
  }

  updateSummonDisplay() {
    if (this.economySystem) {
      const threads = this.economySystem.getBalance('astral_threads');
      const shards = this.economySystem.getBalance('loom_shards');
      if (this.currencyThreadsEl) this.currencyThreadsEl.textContent = `${threads.toLocaleString()} Threads`;
      if (this.currencyShardsEl) this.currencyShardsEl.textContent = `${shards.toLocaleString()} Shards`;
    }

    if (this.summoningSystem) {
      const pity = this.summoningSystem.getPityState(this.selectedBannerId);
      if (this.pityCountEl) {
        const guaranteed = pity.guaranteedFeatured ? ' (50/50 GUARANTEED)' : '';
        this.pityCountEl.textContent = `Pulls: ${pity.pullsSinceLastHighRarity}/80${guaranteed}`;
      }
    }
  }

  updateRosterDisplay() {
    if (!this.rosterSystem || !this.heroSystem) return;

    const roster = this.rosterSystem.getRoster();
    if (this.rosterCountEl) {
      this.rosterCountEl.textContent = `${roster.length} owned`;
    }

    if (this.rosterSummaryEl) {
      if (roster.length === 0) {
        this.rosterSummaryEl.textContent = 'None';
      } else {
        const latest = roster[roster.length - 1];
        const def = this.heroSystem.getDefinition(latest.definitionId);
        const favStar = latest.favorite ? ' ★' : '';
        const dups = latest.duplicateCount ? ` (d${latest.duplicateCount})` : '';
        const shortName = def ? def.name : latest.definitionId;
        this.rosterSummaryEl.textContent = `${shortName} L${latest.level}${dups}${favStar}`;
      }
    }
  }

  setButtonsDisabled(disabled) {
    this.sceneButtons.forEach(btn => {
      btn.disabled = disabled;
    });
  }

  updateActiveSceneButton(activeId) {
    if (this.sceneNameEl) {
      this.sceneNameEl.textContent = activeId;
    }
    this.sceneButtons.forEach(btn => {
      const btnId = btn.getAttribute('data-scene');
      btn.classList.toggle('active', btnId === activeId);
    });
  }

  updateContextBadge(context) {
    if (!this.inputContextBadgeEl) return;
    this.inputContextBadgeEl.textContent = context;

    if (context === InputContexts.WORLD) {
      this.inputContextBadgeEl.className = 'debug-badge badge-world';
    } else if (context === InputContexts.UI_MODAL) {
      this.inputContextBadgeEl.className = 'debug-badge badge-modal';
    } else {
      this.inputContextBadgeEl.className = 'debug-badge badge-disabled';
    }
  }

  setRendererInfo(webglInfo) {
    if (this.webglVerEl) {
      this.webglVerEl.textContent = `WebGL ${webglInfo.version} (${webglInfo.renderer.substring(0, 16)}...)`;
    }
  }

  setStateBadge(stateText, className) {
    if (this.stateBadgeEl) {
      this.stateBadgeEl.textContent = stateText;
      this.stateBadgeEl.className = `debug-badge ${className}`;
    }
  }

  updateStats(stats) {
    const now = performance.now();
    if (now - this.lastUpdate < AppConfig.DEBUG_UPDATE_INTERVAL * 1000) {
      return;
    }
    this.lastUpdate = now;

    if (this.isCollapsed) return;

    if (this.fpsValueEl) this.fpsValueEl.textContent = `${stats.fps} FPS`;
    if (this.frameTimeEl) this.frameTimeEl.textContent = `${stats.frameTime.toFixed(2)} ms`;
    if (this.drawCallsEl) this.drawCallsEl.textContent = `${stats.calls}`;
    if (this.trianglesEl) this.trianglesEl.textContent = `${stats.triangles.toLocaleString()}`;
    if (this.linesPointsEl) this.linesPointsEl.textContent = `${stats.lines} / ${stats.points}`;
    if (this.resEl) this.resEl.textContent = `${stats.width}x${stats.height} (${stats.pixelRatio}x)`;
    if (stats.activeSceneId && this.sceneNameEl && !this.sceneNameEl.textContent.includes('FAILED')) {
      this.sceneNameEl.textContent = stats.activeSceneId;
    }

    // Camera Rig Status Pull
    if (this.cameraRig) {
      const rigState = this.cameraRig.getRigState();
      if (this.camModeEl) this.camModeEl.textContent = rigState.effectiveMode;
      if (this.camBlendBadgeEl) {
        if (rigState.isBlending) {
          this.camBlendBadgeEl.textContent = 'BLENDING';
          this.camBlendBadgeEl.className = 'debug-badge badge-blending';
        } else {
          this.camBlendBadgeEl.textContent = 'SETTLED';
          this.camBlendBadgeEl.className = 'debug-badge badge-settled';
        }
      }
    }

    // Input Status Pull
    if (this.inputManager) {
      this.updateContextBadge(this.inputManager.getContext());
      const hover = this.inputManager.getHoveredObject();
      if (this.inputHoverEl) {
        this.inputHoverEl.textContent = hover ? (hover.userData.id || hover.uuid) : 'None';
      }
    }

    // Roster & Summon Status Pull
    this.updateRosterDisplay();
    this.updateSummonDisplay();
  }

  toggleCollapse() {
    this.isCollapsed = !this.isCollapsed;
    this.element.classList.toggle('collapsed', this.isCollapsed);
    const icon = this.element.querySelector('#debug-toggle-icon');
    if (icon) {
      icon.textContent = this.isCollapsed ? '[ + ]' : '[ — ]';
    }
  }

  onKeyDown(e) {
    if (e.code === 'Backquote') {
      this.toggleCollapse();
    }
  }

  getElement() {
    return this.element;
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    if (this.element && this.element.parentNode) {
      this.element.parentNode.removeChild(this.element);
    }
    this.element = null;
  }
}
