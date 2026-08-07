import { AppConfig } from '@/config/AppConfig.js';
import { EventBus } from '@/core/EventBus.js';
import { Clock } from '@/core/Clock.js';
import { ResizeManager } from '@/core/ResizeManager.js';
import { RenderSurface } from '@/core/RenderSurface.js';
import { CameraRig } from '@/camera/CameraRig.js';
import { SceneManager } from '@/scene/SceneManager.js';
import { InputManager } from '@/input/InputManager.js';
import { StateStore } from '@/state/StateStore.js';
import { EconomySystem } from '@/systems/economy/EconomySystem.js';
import { HeroSystem } from '@/systems/hero/HeroSystem.js';
import { RosterSystem } from '@/systems/roster/RosterSystem.js';
import { SummoningSystem } from '@/systems/summoning/SummoningSystem.js';
import { DiagnosticScene } from '@/scene/scenes/DiagnosticScene.js';
import { SpireVistaScene } from '@/scene/scenes/SpireVistaScene.js';
import { UIManager } from '@/ui/UIManager.js';
import { DebugOverlay } from '@/debug/DebugOverlay.js';
import { Engine } from '@/core/Engine.js';
import { checkWebGLSupport } from '@/utils/webglSupport.js';
import { logger } from '@/utils/logger.js';

export class App {
  constructor() {
    this.eventBus = null;
    this.clock = null;
    this.resizeManager = null;
    this.renderSurface = null;
    this.cameraRig = null;
    this.sceneManager = null;
    this.inputManager = null;
    this.stateStore = null;
    this.economySystem = null;
    this.heroSystem = null;
    this.rosterSystem = null;
    this.summoningSystem = null;
    this.uiManager = null;
    this.debugOverlay = null;
    this.engine = null;
  }

  async boot() {
    logger.info(`Bootstrapping ${AppConfig.TITLE} (v${AppConfig.VERSION})...`);

    const canvasContainer = document.getElementById(AppConfig.CANVAS_CONTAINER_ID);
    if (!canvasContainer) {
      console.error(`App Boot Error: Canvas container #${AppConfig.CANVAS_CONTAINER_ID} not found in DOM.`);
      return;
    }

    // 1. Core Event Bus
    this.eventBus = new EventBus();

    // 2. High-res Clock
    this.clock = new Clock();

    // 3. UI Manager (DOM Overlay Stack)
    this.uiManager = new UIManager(this.eventBus, () => this.restart());

    // 4. Viewport Resize Manager
    this.resizeManager = new ResizeManager(this.eventBus, canvasContainer);

    // 5. WebGL Render Surface
    this.renderSurface = new RenderSurface(this.eventBus, canvasContainer);

    // 6. Camera Rig Owner
    this.cameraRig = new CameraRig(this.eventBus);

    // 7. Scene Manager & Concrete Scene Registrations
    this.sceneManager = new SceneManager(this.eventBus, this.resizeManager);
    this.sceneManager.setCameraProvider(this.cameraRig);

    this.sceneManager.registerScene(new DiagnosticScene());
    this.sceneManager.registerScene(new SpireVistaScene());

    // 8. Input Manager & Selection System
    this.inputManager = new InputManager(this.eventBus, this.sceneManager);

    // 9. State Store Registry
    this.stateStore = new StateStore(this.eventBus);

    // 10. Economy System (Currency Slice)
    this.economySystem = new EconomySystem(this.eventBus, this.stateStore);

    // 11. Hero System & Data Validation
    this.heroSystem = new HeroSystem();
    const validationResult = this.heroSystem.initialize();

    if (!validationResult.success) {
      const errorTitle = 'ERR_HERO_DATA_INVALID';
      const errorDetails = `Fatal Content Error: Found ${validationResult.violations.length} data violations.\n` +
        validationResult.violations.slice(0, 3).join('\n');

      logger.error(errorTitle, errorDetails);
      this.uiManager.showError(errorTitle, errorDetails);
      return;
    }

    // 12. Roster System Lifecycle Owner
    this.rosterSystem = new RosterSystem(this.eventBus, this.stateStore, this.heroSystem);

    // 13. Summoning System (Gacha Loom & Pity)
    this.summoningSystem = new SummoningSystem(
      this.eventBus,
      this.stateStore,
      this.economySystem,
      this.heroSystem,
      this.rosterSystem
    );

    // 14. Debug Overlay Construction
    this.debugOverlay = new DebugOverlay(
      this.eventBus,
      (sceneId) => this.sceneManager.requestScene(sceneId),
      this.cameraRig,
      this.inputManager,
      this.heroSystem,
      this.rosterSystem,
      this.economySystem,
      this.summoningSystem
    );
    this.uiManager.mountOverlay(this.debugOverlay.getElement());

    // Report WebGL Renderer Info to Debug Overlay
    const webglInfo = checkWebGLSupport();
    this.debugOverlay.setRendererInfo(webglInfo);

    // 15. Engine Loop & Lifecycle Controller
    this.engine = new Engine(
      this.eventBus,
      this.clock,
      this.resizeManager,
      this.renderSurface,
      this.sceneManager
    );

    // 16. Initialize Engine
    const success = this.engine.init();
    if (!success) return;

    // 17. Load Initial Boot Scene (Fatal ERR_SCENE_BOOT_FAILED if failed)
    const defaultSceneId = AppConfig.scenes.defaultSceneId;
    const sceneLoaded = await this.sceneManager.requestScene(defaultSceneId);

    if (!sceneLoaded) {
      const bootError = `ERR_SCENE_BOOT_FAILED: Failed to activate initial scene "${defaultSceneId}".`;
      logger.error(bootError);
      this.uiManager.showError('Boot Scene Error', bootError);
      return;
    }

    // Start Engine frame loop once scene is ready
    this.engine.start();
  }

  restart() {
    logger.info('Restarting Application Shell...');
    this.dispose();
    this.boot();
  }

  dispose() {
    if (this.engine) this.engine.dispose();
    if (this.summoningSystem) this.summoningSystem = null;
    if (this.rosterSystem) this.rosterSystem = null;
    if (this.heroSystem) this.heroSystem = null;
    if (this.economySystem) this.economySystem = null;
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

    logger.info('Application shell disposed.');
  }
}
