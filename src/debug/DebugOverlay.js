import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { SceneIds } from '@/config/SceneIds.js';
import { CameraModes } from '@/camera/CameraModes.js'; // FIX BUG-010: Import was missing
import { InputContexts } from '@/input/InputContexts.js';
import { logger } from '@/utils/logger.js';

/**
 * DebugOverlay — Collapsible developer diagnostic panel
 *
 * Provides real-time engine stats, scene switching, camera controls,
 * roster/summoning manipulation, and save system testing tools.
 *
 * FIX BUG-010: CameraModes now properly imported and setMode() calls
 * use the correct API added to CameraRig.
 */
export class DebugOverlay {
  constructor(
    eventBus, onRequestScene, cameraRig, inputManager,
    heroSystem, rosterSystem, economySystem, summoningSystem,
    equipmentSystem, combatSystem, idleSystem, expeditionSystem,
    missionSystem, saveSystem
  ) {
    this.eventBus = eventBus;
    this.onRequestScene = onRequestScene;
    this.cameraRig = cameraRig;
    this.inputManager = inputManager;
    this.heroSystem = heroSystem;
    this.rosterSystem = rosterSystem;
    this.economySystem = economySystem;
    this.summoningSystem = summoningSystem;
    this.equipmentSystem = equipmentSystem;
    this.combatSystem = combatSystem;
    this.idleSystem = idleSystem;
    this.expeditionSystem = expeditionSystem;
    this.missionSystem = missionSystem;
    this.saveSystem = saveSystem;

    this.element = null;
    this.isCollapsed = false;
    this.lastUpdate = 0;
    this.nextHeroGrantIdx = 0;
    this.nextEquipGrantIdx = 0;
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
    this.inputContextBadgeEl = null;
    this.inputHoverEl = null;
    this.inputNdcEl = null;
    this.rosterCountEl = null;
    this.rosterSummaryEl = null;
    this.currencyThreadsEl = null;
    this.currencyShardsEl = null;
    this.pityCountEl = null;
    this.summonResultEl = null;
    this.vfxActiveEl = null;
    this.vfxHighWaterEl = null;

    this.sceneButtons = [];
    this.bannerButtons = [];

    this.onKeyDown = this.onKeyDown.bind(this);
    this.init();
  }

  init() {
    this.element = document.createElement('div');
    this.element.className = 'debug-overlay';
    this.element.innerHTML = `
      <div class="debug-header" id="debug-header-btn">
        <div class="debug-title"><span>⚡ Aetherfall Diagnostic Shell</span></div>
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
          <button class="debug-btn" data-scene="${SceneIds.BATTLE}">Battle</button>
        </div>
        <div class="debug-row">
          <span class="debug-label">Camera Rig</span>
          <div style="display:flex;gap:0.4rem;align-items:center;">
            <span class="debug-value text-cyan" id="dbg-cam-mode">STATIC</span>
            <span class="debug-badge badge-settled" id="dbg-cam-badge">SETTLED</span>
          </div>
        </div>
        <div class="debug-row">
          <span class="debug-label">Input Context</span>
          <div style="display:flex;gap:0.4rem;align-items:center;">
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
          <button class="debug-btn-sm" id="dbg-grant-gear-btn">+ Gear</button>
          <button class="debug-btn-sm" id="dbg-grant-alloys-btn">+ Alloys</button>
          <button class="debug-btn-sm" id="dbg-add-xp-btn">+ XP</button>
        </div>
        <div class="debug-section">
          <div class="debug-section-header">Presentation Controls (v1.1)</div>
          <div class="debug-row">
            <span class="debug-label">VFX Active:</span>
            <span class="debug-value" id="dbg-vfx-active">0</span>
            <span class="debug-label">Hi-Water:</span>
            <span class="debug-value" id="dbg-vfx-highwater">0</span>
          </div>
          <div class="debug-row scene-switch-row">
            <button class="debug-btn-sm" id="dbg-cam-title-btn">Title Cam</button>
            <button class="debug-btn-sm" id="dbg-cam-pushin-btn">Push-in Cam</button>
            <button class="debug-btn-sm" id="dbg-cam-orbit-btn">Orbit Cam</button>
          </div>
          <div class="debug-row scene-switch-row">
            <span class="debug-label">FeelTime:</span>
            <button class="debug-btn-sm" id="dbg-feel-025-btn">0.25x</button>
            <button class="debug-btn-sm" id="dbg-feel-05-btn">0.5x</button>
            <button class="debug-btn-sm" id="dbg-feel-10-btn">1.0x</button>
          </div>
        </div>
        <div class="debug-row scene-switch-row">
          <button class="debug-btn-sm" id="dbg-add-12h-btn">+12h Time</button>
          <button class="debug-btn-sm" id="dbg-finish-exp-btn">Finish Expeditions</button>
          <button class="debug-btn-sm" id="dbg-unlock-missions-btn">Unlock All</button>
          <button class="debug-btn-sm" id="dbg-star-missions-btn">★ 3-Star All</button>
        </div>
        <div class="debug-row scene-switch-row">
          <button class="debug-btn-sm" id="dbg-force-save-btn">Force Save</button>
          <button class="debug-btn-sm" id="dbg-corrupt-save-btn">Corrupt Save</button>
          <button class="debug-btn-sm" id="dbg-wipe-save-btn">Wipe Save</button>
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

    this._cacheDomRefs();
    this._wireEventHandlers();
    this._wireEventBusSubscriptions();

    const header = this.element.querySelector('#debug-header-btn');
    header.addEventListener('click', () => this.toggleCollapse());
    window.addEventListener('keydown', this.onKeyDown);
  }

  _cacheDomRefs() {
    const q = (sel) => this.element.querySelector(sel);
    this.stateBadgeEl = q('#dbg-state');
    this.sceneNameEl = q('#dbg-scene-name');
    this.camModeEl = q('#dbg-cam-mode');
    this.camBlendBadgeEl = q('#dbg-cam-badge');
    this.fpsValueEl = q('#dbg-fps');
    this.frameTimeEl = q('#dbg-frame-time');
    this.drawCallsEl = q('#dbg-draw-calls');
    this.trianglesEl = q('#dbg-triangles');
    this.linesPointsEl = q('#dbg-lines-points');
    this.resEl = q('#dbg-res');
    this.webglVerEl = q('#dbg-webgl');
    this.inputContextBadgeEl = q('#dbg-input-context');
    this.inputHoverEl = q('#dbg-input-hover');
    this.inputNdcEl = q('#dbg-input-ndc');
    this.rosterCountEl = q('#dbg-roster-count');
    this.rosterSummaryEl = q('#dbg-roster-summary');
    this.currencyThreadsEl = q('#dbg-threads-bal');
    this.currencyShardsEl = q('#dbg-shards-bal');
    this.pityCountEl = q('#dbg-pity-count');
    this.summonResultEl = q('#dbg-summon-result');
    this.vfxActiveEl = q('#dbg-vfx-active');
    this.vfxHighWaterEl = q('#dbg-vfx-highwater');
  }

  _wireEventHandlers() {
    const q = (sel) => this.element.querySelector(sel);

    // ── Input Context Toggle ──
    const ctxToggleBtn = q('#dbg-toggle-context-btn');
    if (ctxToggleBtn) {
      ctxToggleBtn.addEventListener('click', () => {
        if (this.inputManager) {
          const current = this.inputManager.getContext();
          const next = current === InputContexts.WORLD ? InputContexts.UI_MODAL : InputContexts.WORLD;
          this.inputManager.setContext(next, 'debug_overlay_toggle');
        }
      });
    }

    // ── Scene Switcher Buttons ──
    this.sceneButtons = Array.from(this.element.querySelectorAll('.debug-btn[data-scene]'));
    this.sceneButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const sceneId = e.target.getAttribute('data-scene');
        if (sceneId && typeof this.onRequestScene === 'function') {
          this.onRequestScene(sceneId);
        }
      });
    });

    // ── Banner Buttons ──
    this.bannerButtons = Array.from(this.element.querySelectorAll('[data-banner]'));
    this.bannerButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const bId = e.target.getAttribute('data-banner');
        if (bId) {
          this.selectedBannerId = bId;
          this.bannerButtons.forEach(b =>
            b.classList.toggle('active', b.getAttribute('data-banner') === bId)
          );
          this.updateSummonDisplay();
        }
      });
    });

    // ── Roster Actions ──
    const grantHeroBtn = q('#dbg-grant-hero-btn');
    if (grantHeroBtn) {
      grantHeroBtn.addEventListener('click', () => {
        if (this.heroSystem && this.rosterSystem) {
          const defs = this.heroSystem.listDefinitions();
          if (defs.length > 0) {
            const target = defs[this.nextHeroGrantIdx % defs.length];
            this.nextHeroGrantIdx++;
            this.rosterSystem.grantHero(target.id, 'debug_grant');
          }
        }
      });
    }

    const grantGearBtn = q('#dbg-grant-gear-btn');
    if (grantGearBtn) {
      grantGearBtn.addEventListener('click', () => {
        if (this.equipmentSystem) {
          const eqDefs = [
            'equip.dawnforge_blade', 'equip.syndicate_bolt_caster',
            'equip.choir_shadow_blade', 'equip.rootbound_cuirass',
            'equip.dawnforge_aegis', 'equip.lumen_talisman',
            'equip.dawn_knot_sigil', 'equip.astral_core_shard'
          ];
          const defId = eqDefs[this.nextEquipGrantIdx % eqDefs.length];
          this.nextEquipGrantIdx++;
          this.equipmentSystem.grantEquipment(defId, 'debug_grant');
        }
      });
    }

    // FIX: Wire missing +Alloys button
    const grantAlloysBtn = q('#dbg-grant-alloys-btn');
    if (grantAlloysBtn) {
      grantAlloysBtn.addEventListener('click', () => {
        if (this.economySystem) {
          this.economySystem.grant('starforge_alloys', 500, 'debug_grant');
        }
      });
    }

    const addXpBtn = q('#dbg-add-xp-btn');
    if (addXpBtn) {
      addXpBtn.addEventListener('click', () => {
        if (this.rosterSystem) {
          const roster = this.rosterSystem.getRoster();
          if (roster.length > 0) {
            const latest = roster[roster.length - 1];
            const reqXp = 100 * latest.level;
            this.rosterSystem.grantExperience(latest.instanceId, reqXp);
          }
        }
      });
    }

    // ── Camera Buttons (FIX BUG-010: CameraModes now imported, setMode exists) ──
    const camTitleBtn = q('#dbg-cam-title-btn');
    if (camTitleBtn) {
      camTitleBtn.addEventListener('click', () => {
        if (this.cameraRig && typeof this.cameraRig.setMode === 'function') {
          this.cameraRig.setMode(CameraModes.TITLE);
        }
      });
    }

    const camPushinBtn = q('#dbg-cam-pushin-btn');
    if (camPushinBtn) {
      camPushinBtn.addEventListener('click', () => {
        if (this.cameraRig && typeof this.cameraRig.setMode === 'function') {
          this.cameraRig.setMode(CameraModes.ORBIT_SLOW, { blendSeconds: 1.2 });
        }
      });
    }

    const camOrbitBtn = q('#dbg-cam-orbit-btn');
    if (camOrbitBtn) {
      camOrbitBtn.addEventListener('click', () => {
        if (this.cameraRig && typeof this.cameraRig.setMode === 'function') {
          this.cameraRig.setMode(CameraModes.ORBIT_SLOW);
        }
      });
    }

    // ── Idle / Expedition / Mission Buttons ──
    const add12hBtn = q('#dbg-add-12h-btn');
    if (add12hBtn) {
      add12hBtn.addEventListener('click', () => {
        if (this.idleSystem) {
          this.idleSystem.sliceHandle.update((draft) => {
            draft.lastSeenTimestamp = Date.now() - 43200000;
          }, 'debug_add_12h');
          this.idleSystem.calculateOffline();
        }
      });
    }

    // FIX: Wire missing Finish Expeditions button
    const finishExpBtn = q('#dbg-finish-exp-btn');
    if (finishExpBtn) {
      finishExpBtn.addEventListener('click', () => {
        if (this.expeditionSystem && typeof this.expeditionSystem.forceCompleteAll === 'function') {
          this.expeditionSystem.forceCompleteAll();
          this.expeditionSystem.checkCompletions();
        }
      });
    }

    const unlockMissionsBtn = q('#dbg-unlock-missions-btn');
    if (unlockMissionsBtn) {
      unlockMissionsBtn.addEventListener('click', () => {
        if (this.missionSystem && typeof this.missionSystem.unlockAll === 'function') {
          this.missionSystem.unlockAll();
        }
      });
    }

    // FIX: Wire missing 3-Star All button
    const starMissionsBtn = q('#dbg-star-missions-btn');
    if (starMissionsBtn) {
      starMissionsBtn.addEventListener('click', () => {
        if (this.missionSystem && typeof this.missionSystem.starAll === 'function') {
          this.missionSystem.starAll();
        }
      });
    }

    // ── Save System Buttons ──
    const forceSaveBtn = q('#dbg-force-save-btn');
    if (forceSaveBtn) {
      forceSaveBtn.addEventListener('click', async () => {
        if (this.saveSystem) await this.saveSystem.saveActive();
      });
    }

    const corruptSaveBtn = q('#dbg-corrupt-save-btn');
    if (corruptSaveBtn) {
      corruptSaveBtn.addEventListener('click', async () => {
        if (this.saveSystem && typeof this.saveSystem.corruptActiveSaveForTesting === 'function') {
          await this.saveSystem.corruptActiveSaveForTesting();
        }
      });
    }

    // FIX: Wire missing Wipe Save button
    const wipeSaveBtn = q('#dbg-wipe-save-btn');
    if (wipeSaveBtn) {
      wipeSaveBtn.addEventListener('click', async () => {
        if (this.saveSystem && typeof this.saveSystem.wipeAllSaves === 'function') {
          await this.saveSystem.wipeAllSaves();
          logger.info('DebugOverlay: All saves wiped.');
        }
      });
    }

    // ── Summoning Buttons ──
    const addThreadsBtn = q('#dbg-add-threads-btn');
    if (addThreadsBtn) {
      addThreadsBtn.addEventListener('click', () => {
        if (this.economySystem) {
          this.economySystem.grant('astral_threads', 10000, 'debug_grant');
        }
      });
    }

    const summon1Btn = q('#dbg-summon-1-btn');
    if (summon1Btn) {
      summon1Btn.addEventListener('click', () => {
        if (this.summoningSystem) {
          const res = this.summoningSystem.performSummon(this.selectedBannerId, 1);
          this.updateSummonResultText(res);
        }
      });
    }

    const summon10Btn = q('#dbg-summon-10-btn');
    if (summon10Btn) {
      summon10Btn.addEventListener('click', () => {
        if (this.summoningSystem) {
          const res = this.summoningSystem.performSummon(this.selectedBannerId, 10);
          this.updateSummonResultText(res);
        }
      });
    }
  }

  _wireEventBusSubscriptions() {
    this.eventBus.on(EventNames.STATS_UPDATED, (stats) => this.updateStats(stats));
    this.eventBus.on(EventNames.ENGINE_INITIALIZING, () => this.setStateBadge('INITIALIZING', 'badge-initializing'));
    this.eventBus.on(EventNames.ENGINE_READY, () => this.setStateBadge('READY', 'badge-ready'));
    this.eventBus.on(EventNames.ENGINE_STARTED, () => this.setStateBadge('RUNNING', 'badge-running'));
    this.eventBus.on(EventNames.ENGINE_PAUSED, () => this.setStateBadge('PAUSED', 'badge-paused'));
    this.eventBus.on(EventNames.ENGINE_RESUMED, () => this.setStateBadge('RUNNING', 'badge-running'));
    this.eventBus.on(EventNames.ENGINE_ERROR, () => this.setStateBadge('ERROR', 'badge-error'));

    this.eventBus.on(EventNames.SCENE_REQUESTED, () => this.setButtonsDisabled(true));
    this.eventBus.on(EventNames.SCENE_CHANGED, ({ toId }) => {
      this.setButtonsDisabled(false);
      this.updateActiveSceneButton(toId);
    });
    this.eventBus.on(EventNames.SCENE_FAILED, ({ sceneId }) => {
      this.setButtonsDisabled(false);
      if (this.sceneNameEl) this.sceneNameEl.textContent = `${sceneId} (FAILED)`;
    });

    this.eventBus.on(EventNames.CAMERA_MODE_CHANGED, ({ effectiveMode }) => {
      if (this.camModeEl) this.camModeEl.textContent = effectiveMode;
    });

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

    this.eventBus.on(EventNames.ROSTER_UPDATED, () => this.updateRosterDisplay());
    this.eventBus.on(EventNames.CURRENCY_CHANGED, () => this.updateSummonDisplay());
    this.eventBus.on(EventNames.SUMMON_PITY_UPDATED, () => this.updateSummonDisplay());
  }

  // ─── Display Update Methods ───────────────────────────────────────────────

  updateSummonResultText(summonResponse) {
    if (!this.summonResultEl) return;
    if (!summonResponse.success) {
      this.summonResultEl.textContent = summonResponse.reason === 'insufficient_funds'
        ? 'Insufficient Astral Threads!'
        : 'Summon Failed';
      return;
    }
    const results = summonResponse.results;
    if (results.length === 1) {
      const r = results[0];
      const tag = r.isNew ? ' (NEW!)' : ` (+${r.duplicateShardsGranted} shards)`;
      this.summonResultEl.textContent = `${r.heroName} [${r.rarity.toUpperCase()}]${tag}`;
    } else {
      const newCount = results.filter(r => r.isNew).length;
      const highRarity = results.find(r => ['astral', 'mythic', 'radiant'].includes(r.rarity));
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
      if (this.pityCountEl && pity) {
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
    this.sceneButtons.forEach(btn => { btn.disabled = disabled; });
  }

  updateActiveSceneButton(activeId) {
    if (this.sceneNameEl) this.sceneNameEl.textContent = activeId;
    this.sceneButtons.forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-scene') === activeId);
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
      this.webglVerEl.textContent = `WebGL ${webglInfo.version} (${(webglInfo.renderer || '').substring(0, 16)}...)`;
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
    if (now - this.lastUpdate < AppConfig.DEBUG_UPDATE_INTERVAL * 1000) return;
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

    if (this.inputManager) {
      this.updateContextBadge(this.inputManager.getContext());
      const hover = this.inputManager.getHoveredObject();
      if (this.inputHoverEl) {
        this.inputHoverEl.textContent = hover ? (hover.userData.id || hover.uuid) : 'None';
      }
    }

    this.updateRosterDisplay();
    this.updateSummonDisplay();
  }

  toggleCollapse() {
    this.isCollapsed = !this.isCollapsed;
    this.element.classList.toggle('collapsed', this.isCollapsed);
    const icon = this.element.querySelector('#debug-toggle-icon');
    if (icon) icon.textContent = this.isCollapsed ? '[ + ]' : '[ — ]';
  }

  onKeyDown(e) {
    if (e.code === 'Backquote') this.toggleCollapse();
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