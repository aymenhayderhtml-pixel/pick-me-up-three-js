import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { EventBus } from '@/core/EventBus.js';
import { Clock } from '@/core/Clock.js';
import { ResizeManager } from '@/core/ResizeManager.js';
import { RenderSurface } from '@/core/RenderSurface.js';
import { CameraRig } from '@/camera/CameraRig.js';
import { SceneManager } from '@/scene/SceneManager.js';
import { InputManager } from '@/input/InputManager.js';
import { StateStore } from '@/state/StateStore.js';
import { GameStateManager, GameStateId } from '@/state/GameStateManager.js';
import { EconomySystem } from '@/systems/economy/EconomySystem.js';
import { InventorySystem } from '@/systems/inventory/InventorySystem.js';
import { HeroSystem } from '@/systems/hero/HeroSystem.js';
import { RosterSystem } from '@/systems/roster/RosterSystem.js';
import { EquipmentSystem } from '@/systems/equipment/EquipmentSystem.js';
import { SummoningSystem } from '@/systems/summoning/SummoningSystem.js';
import { EnemySystem } from '@/systems/enemy/EnemySystem.js';
import { FormationSystem } from '@/systems/formation/FormationSystem.js';
import { CombatSystem } from '@/systems/combat/CombatSystem.js';
import { IdleSystem } from '@/systems/idle/IdleSystem.js';
import { ExpeditionSystem } from '@/systems/expedition/ExpeditionSystem.js';
import { MissionSystem } from '@/systems/mission/MissionSystem.js';
import { SettingsSystem } from '@/systems/settings/SettingsSystem.js';
import { SaveSystem } from '@/systems/save/SaveSystem.js';
import { AudioManager } from '@/systems/audio/AudioManager.js';
import { NotificationSystem } from '@/systems/notification/NotificationSystem.js';
import { MemorialSystem } from '@/systems/memorial/MemorialSystem.js';
import { BondSystem } from '@/systems/bond/BondSystem.js';
import { TowerSystem } from '@/systems/tower/TowerSystem.js';
import { QuestSystem } from '@/systems/quest/QuestSystem.js';
import { StorySystem } from '@/systems/story/StorySystem.js';
import { ForgeSystem } from '@/systems/forge/ForgeSystem.js';
import { CombatPresenter } from '@/scene/combat/CombatPresenter.js';
import { PresentationTimings, assertTimingParity } from '@/config/PresentationTimings.js';
import { StatsComposer } from '@/systems/hero/StatsComposer.js';
import { DiagnosticScene } from '@/scene/scenes/DiagnosticScene.js';
import { SpireVistaScene } from '@/scene/scenes/SpireVistaScene.js';
import { BattleScene } from '@/scene/scenes/BattleScene.js';
import { UIManager } from '@/ui/UIManager.js';
import { OfflineReportModal } from '@/ui/modals/OfflineReportModal.js';
import { DebugOverlay } from '@/debug/DebugOverlay.js';
import { Engine } from '@/core/Engine.js';
import { checkWebGLSupport } from '@/utils/webglSupport.js';
import { logger } from '@/utils/logger.js';

/**
 * App — Application Bootstrap Orchestrator
 *
 * Responsible for:
 *   1. Creating and wiring all core infrastructure (EventBus, Clock, Renderer)
 *   2. Initializing all game systems in dependency order
 *   3. Registering scenes, screens, and overlays
 *   4. Hydrating save state before any system reads data
 *   5. Starting the engine loop and entering the initial game state
 *   6. Handling visibility changes, disposal, and restart
 *
 * Boot order is critical. Systems are initialized in strict dependency order:
 *   EventBus → Clock → UI → Resize → Render → Camera → Scenes → Input →
 *   StateStore → Save → Settings → Audio → GameState → Economy → Inventory →
 *   Hero → Roster → Equipment → Summoning → Enemy → Formation → Idle →
 *   Expedition → Mission → [Hydrate] → Engine → Combat → CombatPresenter →
 *   Screens → Debug → [Boot Scene] → [Enter State]
 */
export class App {
  constructor() {
    // ── Core Infrastructure ──
    this.eventBus = null;
    this.clock = null;
    this.resizeManager = null;
    this.renderSurface = null;
    this.cameraRig = null;
    this.sceneManager = null;
    this.inputManager = null;
    this.stateStore = null;
    this.engine = null;

    // ── Navigation ──
    this.gameStateManager = null;

    // ── Game Systems ──
    this.economySystem = null;
    this.inventorySystem = null;
    this.heroSystem = null;
    this.rosterSystem = null;
    this.equipmentSystem = null;
    this.summoningSystem = null;
    this.enemySystem = null;
    this.formationSystem = null;
    this.combatSystem = null;
    this.idleSystem = null;
    this.expeditionSystem = null;
    this.missionSystem = null;
    this.settingsSystem = null;
    this.saveSystem = null;
    this.notificationSystem = null;
    this.audioManager = null;
    this.memorialSystem = null;
    this.bondSystem = null;

    // ── Presentation ──
    this.combatPresenter = null;

    // ── UI & Debug ──
    this.uiManager = null;
    this.debugOverlay = null;

    // ── Scene References ──
    this.vistaScene = null;
    this.battleScene = null;

    // ── Homecoming Ceremony State ──
    this.returningFromTitle = false;

    // ── Bound Handlers ──
    this.onVisibilityChange = this.onVisibilityChange.bind(this);
  }

  // ─── Boot Sequence ────────────────────────────────────────────────────────

  async boot() {
    logger.info(`Bootstrapping ${AppConfig.TITLE} (v${AppConfig.VERSION})...`);

    // ── Step 0: Timing Token Parity Check ──
    assertTimingParity();

    // ── Step 0.1: DOM Validation ──
    const canvasContainer = document.getElementById(AppConfig.CANVAS_CONTAINER_ID);
    if (!canvasContainer) {
      logger.error(`App Boot Error: Canvas container #${AppConfig.CANVAS_CONTAINER_ID} not found.`);
      return;
    }

    try {
      // ── Step 1: Core Event Bus ──
      this.eventBus = new EventBus();

      // ── Step 2: High-Resolution Clock ──
      this.clock = new Clock();

      // ── Step 3: UI Manager (DOM Overlay Stack & Screen Host) ──
      this.uiManager = new UIManager(this.eventBus, () => this.restart());

      // ── Step 4: Viewport Resize Manager ──
      this.resizeManager = new ResizeManager(this.eventBus, canvasContainer);

      // ── Step 5: WebGL Render Surface ──
      this.renderSurface = new RenderSurface(this.eventBus, canvasContainer);

      // ── Step 6: Camera Rig Owner ──
      this.cameraRig = new CameraRig(this.eventBus);

      // ── Step 7: Scene Manager & Concrete Scene Registration ──
      this.sceneManager = new SceneManager(this.eventBus, this.resizeManager);
      this.sceneManager.setCameraProvider(this.cameraRig);

      this._registerScenes();

      // ── Step 8: Input Manager & Selection System ──
      this.inputManager = new InputManager(this.eventBus, this.sceneManager);

      // ── Step 9: State Store Registry ──
      this.stateStore = new StateStore(this.eventBus);

      // ── Step 10: Persistence, Settings, Notifications, Audio ──
      this.saveSystem = new SaveSystem(this.eventBus, this.stateStore);
      this.settingsSystem = new SettingsSystem(this.eventBus, this.stateStore, this.renderSurface);
      this.notificationSystem = new NotificationSystem(this.eventBus);
      this.audioManager = new AudioManager(this.eventBus, this.settingsSystem);

      // ── Step 11: Navigation Game State Manager ──
      this.gameStateManager = new GameStateManager(this.eventBus, this.stateStore);

      // ── Step 12: Economy System (Currency Slice) ──
      this.economySystem = new EconomySystem(this.eventBus, this.stateStore);

      // ── Step 13: Inventory System (Material Stacks & Equipment Container) ──
      this.inventorySystem = new InventorySystem(this.eventBus, this.stateStore);

      // ── Step 14: Hero System & Data Validation ──
      this.heroSystem = new HeroSystem();
      const validationResult = this.heroSystem.initialize();
      if (!validationResult.success) {
        const errorTitle = 'ERR_HERO_DATA_INVALID';
        const errorDetails =
          `Fatal Content Error: Found ${validationResult.violations.length} data violations.\n` +
          validationResult.violations.slice(0, 3).join('\n');
        logger.error(errorTitle, errorDetails);
        this.uiManager.showError(errorTitle, errorDetails);
        return;
      }

      // ── Step 15: Roster System Lifecycle Owner ──
      this.rosterSystem = new RosterSystem(this.eventBus, this.stateStore, this.heroSystem, this.economySystem);

      // ── Step 16: Equipment System Domain Logic Owner ──
      this.equipmentSystem = new EquipmentSystem(
        this.eventBus,
        this.stateStore,
        this.inventorySystem,
        this.economySystem
      );

      // ── Step 16.5: Forge System (M6 Crafting & Reforge) ──
      this.forgeSystem = new ForgeSystem(
        this.eventBus,
        this.stateStore,
        this.economySystem,
        this.inventorySystem,
        this.equipmentSystem
      );

      // ── Step 17: Summoning System (Gacha Loom & Pity) ──
      this.summoningSystem = new SummoningSystem(
        this.eventBus,
        this.stateStore,
        this.economySystem,
        this.heroSystem,
        this.rosterSystem
      );

      // ── Step 18: Enemy & Formation Systems ──
      this.enemySystem = new EnemySystem();
      this.formationSystem = new FormationSystem(this.eventBus, this.stateStore, this.rosterSystem);

      // ── Step 19: Idle System & Expedition System ──
      this.idleSystem = new IdleSystem(
        this.eventBus,
        this.stateStore,
        this.economySystem,
        this.inventorySystem
      );
      this.expeditionSystem = new ExpeditionSystem(
        this.eventBus,
        this.stateStore,
        this.formationSystem,
        this.economySystem,
        this.inventorySystem,
        this.heroSystem,
        this.rosterSystem,
        this.equipmentSystem
      );

      // ── Step 20: Mission System & Campaign Progression ──
      this.missionSystem = new MissionSystem(
        this.eventBus,
        this.stateStore,
        this.economySystem,
        this.inventorySystem,
        this.equipmentSystem
      );

      // ── Step 20.4: Memorial (Hollow Death) & Bond (Resonance) Systems ──
      this.memorialSystem = new MemorialSystem(
        this.eventBus, this.stateStore, this.settingsSystem, this.missionSystem,
        this.rosterSystem, this.heroSystem, this.formationSystem
      );
      this.bondSystem = new BondSystem(
        this.eventBus, this.stateStore, this.inventorySystem,
        this.formationSystem, this.rosterSystem, this.heroSystem
      );
      StatsComposer.setBondProvider((defId) => this.bondSystem.getMultiplier(defId));

      // ── Step 20.5: Tower, Quest, and Story Systems (M5) ──
      this.towerSystem = new TowerSystem(this.eventBus, this.stateStore, this.economySystem, this.inventorySystem);
      this.questSystem = new QuestSystem(this.eventBus, this.stateStore, this.economySystem, this.inventorySystem);
      this.storySystem = new StorySystem(this.eventBus, this.stateStore, this.heroSystem);

      // ── Step 20.1: Register Persistable Systems with SaveSystem ──
      this._registerPersistables();

      // ── Step 20.2: HYDRATE SAVE STATE BEFORE OFFLINE CALCULATION ──
      await this.saveSystem.loadActive();

      // ── Step 20.3: Inject Systems Registry into SceneManager (fixes BUG-003) ──
      this.sceneManager.setSystemsRegistry({
        combatSystem: () => this.combatSystem,
        missionSystem: () => this.missionSystem,
        rosterSystem: () => this.rosterSystem,
        heroSystem: () => this.heroSystem,
        equipmentSystem: () => this.equipmentSystem,
        economySystem: () => this.economySystem,
        formationSystem: () => this.formationSystem,
        idleSystem: () => this.idleSystem,
        expeditionSystem: () => this.expeditionSystem,
        inventorySystem: () => this.inventorySystem,
        summoningSystem: () => this.summoningSystem,
        enemySystem: () => this.enemySystem,
        gameStateManager: () => this.gameStateManager,
        towerSystem: () => this.towerSystem,
        questSystem: () => this.questSystem,
        storySystem: () => this.storySystem,
        forgeSystem: () => this.forgeSystem
      });

      // ── Step 21: Engine Loop Controller ──
      this.engine = new Engine(
        this.eventBus,
        this.clock,
        this.resizeManager,
        this.renderSurface,
        this.sceneManager
      );

      // ── Step 22: Combat System & Combat Presenter ──
      this.combatSystem = new CombatSystem(
        this.eventBus,
        this.stateStore,
        this.engine,
        this.heroSystem,
        this.rosterSystem,
        this.equipmentSystem,
        this.enemySystem,
        this.formationSystem,
        this.economySystem,
        this.inventorySystem,
        this.memorialSystem
      );

      // FIX BUG-020: Pass BattleScene's VFXManager/MoodDirector (not SpireVista's)
      this.combatPresenter = new CombatPresenter(
        this.eventBus,
        this.engine,
        this.cameraRig,
        this.audioManager,
        this.battleScene.vfxManager || null,
        this.battleScene.moodDirector,
        this.sceneManager
      );

      // ── Step 22.1: Wire Combat Outcome → State Transitions (fixes BUG-004) ──
      this._wireCombatOutcomeTransitions();

      // ── Step 23: Register Player UI Screens & HUD ──
      this.uiManager.registerScreens({
        gameStateManager: this.gameStateManager,
        economySystem: this.economySystem,
        inventorySystem: this.inventorySystem,
        heroSystem: this.heroSystem,
        rosterSystem: this.rosterSystem,
        equipmentSystem: this.equipmentSystem,
        summoningSystem: this.summoningSystem,
        enemySystem: this.enemySystem,
        formationSystem: this.formationSystem,
        combatSystem: this.combatSystem,
        idleSystem: this.idleSystem,
        expeditionSystem: this.expeditionSystem,
        missionSystem: this.missionSystem,
        settingsSystem: this.settingsSystem,
        saveSystem: this.saveSystem,
        audioManager: this.audioManager,
        notificationSystem: this.notificationSystem,
        bondSystem: this.bondSystem,
        memorialSystem: this.memorialSystem,
        towerSystem: this.towerSystem,
        questSystem: this.questSystem,
        storySystem: this.storySystem,
        forgeSystem: this.forgeSystem,
        modalManager: this.uiManager.getModalManager()
      });

      // ── Step 24: Debug Overlay Construction ──
      this._mountDebugOverlay();

      // ── Step 25: Wire State Transitions (Scene Routing, Render Pause, Homecoming) ──
      this._wireStateTransitions();

      // ── Step 26: Document Visibility Listener ──
      document.addEventListener('visibilitychange', this.onVisibilityChange);

      // ── Step 27: Initialize Engine ──
      const engineSuccess = this.engine.init();
      if (!engineSuccess) {
        logger.error('App Boot Error: Engine initialization failed.');
        this.uiManager.showError('Engine Error', 'Failed to initialize the rendering engine.');
        return;
      }

      // ── Step 28: Load Initial Boot Scene ──
      const defaultSceneId = AppConfig.scenes.defaultSceneId;
      const sceneLoaded = await this.sceneManager.requestScene(defaultSceneId);
      if (!sceneLoaded) {
        const bootError = `ERR_SCENE_BOOT_FAILED: Failed to activate initial scene "${defaultSceneId}".`;
        logger.error(bootError);
        this.uiManager.showError('Boot Scene Error', bootError);
        return;
      }

      // ── Step 29: Check enterAfterBoot flag for New Game straight-through ──
      const bootData = this._checkEnterAfterBootFlag();

      // ── Step 30: Start Engine Loop ──
      this.engine.start();

      // ── Step 31: Enter Initial Game State ──
      if (bootData) {
        this.gameStateManager.requestTransition(GameStateId.HUB, 'new_game_straight_through');
        setTimeout(() => {
          if (this.notificationSystem) {
            if (bootData.archived) {
              this.notificationSystem.show(
                `✨ A new weave begins. Your previous journey rests in ${bootData.slotLabel || 'Settings'}.`,
                'medium'
              );
            } else {
              this.notificationSystem.show('✨ A new weave begins in the Haven.', 'medium');
            }
          }
        }, 300);
      } else {
        this.gameStateManager.requestTransition(GameStateId.MAIN_MENU, 'app_ready');
      }

      logger.info('App boot sequence completed successfully.');

    } catch (err) {
      logger.error('Critical failure during application bootstrap:', err);
      if (this.uiManager) {
        this.uiManager.showError(
          'Bootstrap Error',
          `An unexpected error occurred during startup: ${err.message}`
        );
      }
    }
  }

  // ─── Scene Registration ───────────────────────────────────────────────────

  /**
   * Creates and registers all concrete scenes.
   * SpireVista gets a pedestal hero resolver closure.
   */
  _registerScenes() {
    // SpireVista Scene (default hub background)
    this.vistaScene = new SpireVistaScene();
    this.vistaScene.getPedestalHeroes = () => this._getTopPedestalHeroes();

    // Battle Scene (combat arena)
    this.battleScene = new BattleScene();

    // Register all scenes
    this.sceneManager.registerScene(new DiagnosticScene());
    this.sceneManager.registerScene(this.vistaScene);
    this.sceneManager.registerScene(this.battleScene);
  }

  /**
   * Returns top-3 roster heroes by power for Echo Pedestals.
   * @returns {Array} Top 3 hero summary objects.
   */
  _getTopPedestalHeroes() {
    if (!this.rosterSystem || !this.heroSystem || !this.equipmentSystem) return [];

    const heroes = this.rosterSystem.getRoster();
    const composedList = heroes.map(inst => {
      const def = this.heroSystem.getDefinition(inst.definitionId);
      if (!def) return null;

      const eq = this.equipmentSystem.getEquippedBonuses(inst.instanceId);
      const composed = StatsComposer.compose(
        def.id,
        def.baseStats,
        def.growthStats,
        inst.level,
        inst.ascensionTier,
        eq
      );
      const power = (composed.total.atk * 2) + composed.total.hp + (composed.total.def * 1.5);
      return {
        definitionId: def.id,
        name: def.name,
        role: def.role,
        rarity: def.rarity,
        power
      };
    }).filter(Boolean);

    composedList.sort((a, b) => b.power - a.power);
    return composedList.slice(0, 3);
  }

  // ─── Persistable Registration ─────────────────────────────────────────────

  /**
   * Registers all 10 persistable systems with SaveSystem.
   */
  _registerPersistables() {
    this.saveSystem.registerPersistable('economy', this.economySystem);
    this.saveSystem.registerPersistable('roster', this.rosterSystem);
    this.saveSystem.registerPersistable('inventory', this.inventorySystem);
    this.saveSystem.registerPersistable('equipment', this.equipmentSystem);
    this.saveSystem.registerPersistable('formation', this.formationSystem);
    this.saveSystem.registerPersistable('progression', this.missionSystem);
    this.saveSystem.registerPersistable('summoning', this.summoningSystem);
    this.saveSystem.registerPersistable('idle', this.idleSystem);
    this.saveSystem.registerPersistable('expedition', this.expeditionSystem);
    this.saveSystem.registerPersistable('settings', this.settingsSystem);
    this.saveSystem.registerPersistable('memorial', this.memorialSystem);
    this.saveSystem.registerPersistable('bonds', this.bondSystem);
  }

  // ─── Combat Outcome Wiring (fixes BUG-004) ────────────────────────────────

  /**
   * Wires COMBAT_VICTORY and COMBAT_DEFEAT events to game state transitions.
   * This is the critical missing link that makes Victory/Defeat screens reachable.
   */
  _wireCombatOutcomeTransitions() {
    this.eventBus.on(EventNames.COMBAT_VICTORY, () => {
      // Small delay to let CombatPresenter finish victory VFX
      setTimeout(() => {
        if (this.gameStateManager) {
          this.gameStateManager.requestTransition(GameStateId.VICTORY, 'combat_victory');
        }
      }, 800);
    });

    this.eventBus.on(EventNames.COMBAT_DEFEAT, () => {
      // Small delay to let defeat animation play
      setTimeout(() => {
        if (this.gameStateManager) {
          this.gameStateManager.requestTransition(GameStateId.DEFEAT, 'combat_defeat');
        }
      }, 600);
    });

    logger.info('App: Combat outcome → state transition wiring established.');
  }

  _registerPersistables() {
    if (!this.saveSystem) return;
    this.saveSystem.registerPersistable('tower', this.towerSystem);
    this.saveSystem.registerPersistable('quests', this.questSystem);
    this.saveSystem.registerPersistable('story', this.storySystem);
    this.saveSystem.registerPersistable('forge', this.forgeSystem);
  }

  // ─── Debug Overlay ────────────────────────────────────────────────────────

  _mountDebugOverlay() {
    this.debugOverlay = new DebugOverlay(
      this.eventBus,
      (sceneId) => this.sceneManager.requestScene(sceneId),
      this.cameraRig,
      this.inputManager,
      this.heroSystem,
      this.rosterSystem,
      this.economySystem,
      this.summoningSystem,
      this.equipmentSystem,
      this.combatSystem,
      this.idleSystem,
      this.expeditionSystem,
      this.missionSystem,
      this.saveSystem
    );
    this.debugOverlay.isCollapsed = true;
    this.debugOverlay.getElement().classList.add('collapsed');
    this.uiManager.mountOverlay(this.debugOverlay.getElement());

    // Report WebGL Renderer Info
    const webglInfo = checkWebGLSupport();
    this.debugOverlay.setRendererInfo(webglInfo);
  }

  // ─── State Transition Wiring ──────────────────────────────────────────────

  /**
   * Wires STATE_ENTERED listener for scene routing, render pause,
   * and homecoming ceremony queue.
   */
  _wireStateTransitions() {
    // Title Continue trigger
    this.eventBus.on('TITLE_CONTINUE_TRIGGERED', () => {
      this.returningFromTitle = true;
    });

    // Main state transition handler
    this.eventBus.on(EventNames.STATE_ENTERED, ({ stateId }) => {
      this._handleStateEntered(stateId);
    });
  }

  /**
   * Handles all state entry logic: render pause, scene routing, homecoming.
   * @param {string} stateId - The entered GameStateId.
   */
  _handleStateEntered(stateId) {
    // ── Render Pause: Only render 3D during BATTLE ──
    if (this.engine) {
      const shouldRender = stateId === GameStateId.BATTLE;
      this.engine.setRenderEnabled(shouldRender);
    }

    if (this.audioManager) {
      let bed = 'haven';
      if (stateId === GameStateId.MAIN_MENU) bed = 'title';
      else if (stateId === GameStateId.BATTLE) bed = (this.towerSystem && this.towerSystem.isRunActive()) ? 'tower' : 'battle';
      else if (stateId === GameStateId.DEFEAT) bed = 'dark';
      this.audioManager.setMusicBed(bed);
    }

    // ── Scene Routing ──
    if (stateId === GameStateId.BATTLE) {
      this.sceneManager.requestScene('battle');
    } else if (this._isHubLikeState(stateId)) {
      if (this.sceneManager.getActiveSceneId() === 'battle') {
        this.sceneManager.requestScene(AppConfig.scenes.defaultSceneId).then(() => {
          if (this.engine) this.engine.renderOnce(); // FIX: repaint frozen battle frame
        });
      } else if (this.engine) {
        this.engine.renderOnce(); // FIX: ensure paused canvas shows current scene
      }
    }

    // ── Homecoming Ceremony Queue (staggered on Continue → HUB) ──
    if (stateId === GameStateId.HUB && this.returningFromTitle) {
      this.returningFromTitle = false;
      this._queueHomecomingCeremony();
    }
  }

  /**
   * Returns true if the state is a hub-like state that uses the default scene.
   * @param {string} stateId
   * @returns {boolean}
   */
  _isHubLikeState(stateId) {
    return [
      GameStateId.HUB,
      GameStateId.ROSTER,
      GameStateId.SUMMONING,
      GameStateId.INVENTORY,
      GameStateId.FORMATION,
      GameStateId.CAMPAIGN,
      GameStateId.SETTINGS,
      GameStateId.VICTORY,
      GameStateId.DEFEAT
    ].includes(stateId);
  }

  /**
   * Queues the staggered homecoming ceremony after Continue → HUB.
   *   t=200ms: Welcome back toast
   *   t=600ms: Offline yields modal (if applicable) + expedition completions
   */
  _queueHomecomingCeremony() {
    // t = 200ms: Welcome Back Toast
    setTimeout(() => {
      if (this.notificationSystem) {
        this.notificationSystem.show(
          '✨ Welcome back, Ascendant! The Spire remembers your journey.',
          'medium'
        );
      }
    }, 200);

    // t = 600ms: Offline Yields Modal + Expedition Completions
    setTimeout(() => {
      if (!this.idleSystem || !this.uiManager) return;

      const offlineResult = this.idleSystem.calculateOffline();
      const minReportSec = AppConfig.idle?.minOfflineReportSeconds || 300;

      const hasYields =
        offlineResult.newlyEarned.aether_flux > 0 ||
        offlineResult.newlyEarned['item.hollow_remnant'] > 0;

      if (offlineResult.deltaSec >= minReportSec || hasYields) {
        this.uiManager.getModalManager().openModal(new OfflineReportModal(), {
          deltaSec: offlineResult.deltaSec,
          newlyEarned: offlineResult.newlyEarned,
          onClaim: () => {
            this.idleSystem.claimYields();
            if (this.expeditionSystem) this.expeditionSystem.checkCompletions();
          }
        });
      } else {
        if (this.expeditionSystem) this.expeditionSystem.checkCompletions();
      }
    }, 600);
  }

  // ─── Boot Flag Check ──────────────────────────────────────────────────────

  /**
   * Checks sessionStorage for 'enterAfterBoot' flag (New Game straight-through).
   * @returns {Object|null} Boot data or null.
   */
  _checkEnterAfterBootFlag() {
    try {
      const raw = sessionStorage.getItem('enterAfterBoot');
      if (raw) {
        const data = JSON.parse(raw);
        sessionStorage.removeItem('enterAfterBoot');
        return data;
      }
    } catch (e) {
      logger.warn('App: Failed to parse enterAfterBoot flag.', e);
    }
    return null;
  }

  // ─── Visibility Change ────────────────────────────────────────────────────

  /**
   * Handles document visibility changes for timestamp flushing and autosave.
   */
  onVisibilityChange() {
    if (document.hidden) {
      if (this.idleSystem) this.idleSystem.flushTimestamp();
      if (this.saveSystem) this.saveSystem.saveActive();
    }
  }

  // ─── Restart & Disposal ───────────────────────────────────────────────────

  /**
   * Full application restart. Disposes everything and re-boots.
   */
  restart() {
    logger.info('Restarting Application Shell...');
    this.dispose();
    this.boot();
  }

  /**
   * Disposes all systems in reverse initialization order.
   */
  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    // Save before disposal
    if (this.saveSystem) this.saveSystem.saveActive();

    // Dispose in reverse order
    if (this.engine) this.engine.dispose();
    if (this.combatPresenter) {
      this.combatPresenter.dispose();
      this.combatPresenter = null;
    }
    if (this.combatSystem) this.combatSystem = null;
    if (this.saveSystem) {
      this.saveSystem.dispose();
      this.saveSystem = null;
    }
    if (this.audioManager) {
      this.audioManager.dispose();
      this.audioManager = null;
    }
    if (this.notificationSystem) {
      this.notificationSystem.dispose();
      this.notificationSystem = null;
    }
    if (this.memorialSystem) {
      this.memorialSystem.dispose();
      this.memorialSystem = null;
    }
    if (this.bondSystem) {
      this.bondSystem.dispose();
      this.bondSystem = null;
    }
    if (this.towerSystem) {
      this.towerSystem.dispose();
      this.towerSystem = null;
    }
    if (this.questSystem) {
      this.questSystem.dispose();
      this.questSystem = null;
    }
    if (this.storySystem) {
      this.storySystem.dispose();
      this.storySystem = null;
    }
    if (this.forgeSystem) {
      this.forgeSystem = null;
    }

    // Null out systems
    this.settingsSystem = null;
    this.missionSystem = null;
    this.expeditionSystem = null;
    this.idleSystem = null;
    this.formationSystem = null;
    this.enemySystem = null;
    this.summoningSystem = null;
    this.equipmentSystem = null;
    this.rosterSystem = null;
    this.heroSystem = null;
    this.inventorySystem = null;
    this.economySystem = null;
    this.gameStateManager = null;

    // Dispose infrastructure
    if (this.stateStore) this.stateStore.dispose();
    if (this.inputManager) this.inputManager.dispose();
    if (this.cameraRig) this.cameraRig.dispose();
    if (this.sceneManager) this.sceneManager.disposeAll();
    if (this.renderSurface) this.renderSurface.dispose();
    if (this.resizeManager) this.resizeManager.dispose();
    if (this.debugOverlay) this.debugOverlay.dispose();
    if (this.uiManager) this.uiManager.dispose();
    if (this.clock) this.clock.dispose();
    if (this.eventBus) this.eventBus.dispose();

    // Null scene references
    this.vistaScene = null;
    this.battleScene = null;

    logger.info('Application shell disposed.');
  }
}