import * as THREE from 'three';
import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { SceneLifecycle } from './SceneLifecycle.js';
import { logger } from '@/utils/logger.js';

/**
 * SceneManager — Persistent render scene owner and scene lifecycle orchestrator.
 *
 * Responsibilities:
 *   - Owns the single persistent THREE.Scene (renderScene)
 *   - Manages scene registry, transitions, and lifecycle states
 *   - Injects context (camera, viewport, events, systems) into scenes
 *   - Delegates camera framing to CameraRig via provider seam
 *   - Handles resize propagation to active scene and camera
 *
 * Design Decisions:
 *   - Scenes are NOT disposed on transition. They are deactivated (removed
 *     from renderScene) and kept in memory for instant re-activation.
 *   - Only disposeAll() (called on app shutdown) destroys scene resources.
 *   - The systems registry is injected via setSystemsRegistry() and included
 *     in every scene context, enabling scenes to query game state.
 */
export class SceneManager {
  /**
   * @param {import('@/core/EventBus.js').EventBus} eventBus
   * @param {import('@/core/ResizeManager.js').ResizeManager} resizeManager
   */
  constructor(eventBus, resizeManager) {
    this.eventBus = eventBus;
    this.resizeManager = resizeManager;

    // ── Scene Registry ──
    this.registry = new Map(); // sceneId -> BaseScene instance

    // ── Active Scene Tracking ──
    this.activeScene = null;
    this.isTransitioning = false;

    // ── Persistent Render Scene ──
    this.renderScene = new THREE.Scene();
    this.defaultBackground = new THREE.Color(0x07090e);
    this.renderScene.background = this.defaultBackground;
    this.renderScene.fog = null;

    // ── Camera Provider Seam ──
    this.cameraProvider = null;
    this.provisionalCamera = null;
    this._initProvisionalCamera();

    // ── Systems Registry (injected by App.js) ──
    this.systemsRegistry = null;

    logger.info('SceneManager initialized with persistent render scene and camera seam.');
  }

  // ─── Provisional Camera (Fallback before CameraRig is set) ────────────────

  _initProvisionalCamera() {
    const { FOV, NEAR, FAR, POSITION, LOOK_AT } = AppConfig.CAMERA;
    const viewport = this.resizeManager.getViewportState();

    this.provisionalCamera = new THREE.PerspectiveCamera(
      FOV,
      viewport.aspectRatio,
      NEAR,
      FAR
    );
    this.provisionalCamera.position.set(...POSITION);
    this.provisionalCamera.lookAt(new THREE.Vector3(...LOOK_AT));
  }

  // ─── Public Configuration ─────────────────────────────────────────────────

  /**
   * Sets the camera provider (CameraRig instance).
   * @param {{ getCamera: Function, adoptFraming: Function, onFrame: Function, resize: Function }} provider
   */
  setCameraProvider(provider) {
    if (provider && typeof provider.getCamera === 'function') {
      this.cameraProvider = provider;
      logger.info('SceneManager: Camera provider (CameraRig) attached.');
    } else {
      logger.warn('SceneManager.setCameraProvider: Invalid provider. Using provisional camera.');
    }
  }

  /**
   * Injects the game systems registry into scene context.
   * Called by App.js after all systems are initialized.
   *
   * @param {Object} systems - Object containing all game system references.
   *   Expected keys: combatSystem, missionSystem, rosterSystem, heroSystem,
   *   equipmentSystem, economySystem, formationSystem, etc.
   */
  setSystemsRegistry(systems) {
    if (systems && typeof systems === 'object') {
      this.systemsRegistry = systems;
      logger.info('SceneManager: Systems registry injected for scene context.');
    } else {
      logger.warn('SceneManager.setSystemsRegistry: Invalid systems object.');
    }
  }

  // ─── Public Getters ───────────────────────────────────────────────────────

  /** @returns {THREE.PerspectiveCamera} */
  getActiveCamera() {
    if (this.cameraProvider) {
      return this.cameraProvider.getCamera();
    }
    return this.provisionalCamera;
  }

  /** @returns {THREE.Scene} */
  getRenderScene() {
    return this.renderScene;
  }

  /** @returns {import('./BaseScene.js').BaseScene|null} */
  getActiveScene() {
    return this.activeScene;
  }

  /** @returns {string|null} */
  getActiveSceneId() {
    return this.activeScene ? this.activeScene.id : null;
  }

  // ─── Scene Registration ───────────────────────────────────────────────────

  /**
   * Registers a scene instance in the registry.
   * @param {import('./BaseScene.js').BaseScene} sceneInstance
   * @returns {boolean}
   */
  registerScene(sceneInstance) {
    if (!sceneInstance || !sceneInstance.id) {
      logger.error('SceneManager.registerScene: Invalid scene instance (missing id).');
      return false;
    }

    if (this.registry.has(sceneInstance.id)) {
      logger.error(`SceneManager.registerScene: Scene ID "${sceneInstance.id}" is already registered.`);
      return false;
    }

    this.registry.set(sceneInstance.id, sceneInstance);
    sceneInstance._setState(SceneLifecycle.REGISTERED);
    logger.debug(`SceneManager: Scene registered [${sceneInstance.id}].`);
    return true;
  }

  // ─── Scene Transition ─────────────────────────────────────────────────────

  /**
   * Requests a scene transition. Handles load, deactivate, activate lifecycle.
   * Scenes are persisted in memory — not disposed on transition.
   *
   * @param {string} sceneId - Target scene identifier.
   * @returns {Promise<boolean>} True if transition succeeded.
   */
  async requestScene(sceneId) {
    // ── Validation ──
    if (!this.registry.has(sceneId)) {
      const reason = `Scene ID "${sceneId}" is not registered.`;
      logger.warn(`SceneManager.requestScene failed: ${reason}`);
      this.eventBus.emit(EventNames.SCENE_FAILED, { sceneId, reason });
      return false;
    }

    const targetScene = this.registry.get(sceneId);

    // No-op if already active
    if (this.activeScene && this.activeScene.id === sceneId) {
      logger.debug(`SceneManager.requestScene: Scene "${sceneId}" is already active. No-op.`);
      return true;
    }

    // Prevent concurrent transitions
    if (this.isTransitioning) {
      const reason = `Transition in progress. Cannot request scene "${sceneId}".`;
      logger.warn(`SceneManager.requestScene: ${reason}`);
      this.eventBus.emit(EventNames.SCENE_FAILED, { sceneId, reason });
      return false;
    }

    this.isTransitioning = true;
    const fromId = this.activeScene ? this.activeScene.id : null;

    this.eventBus.emit(EventNames.SCENE_REQUESTED, { fromId, toId: sceneId });

    // ── Build Scene Context ──
    const context = this._buildSceneContext();

    // ── Load Target Scene (if not already loaded) ──
    if (targetScene.state === SceneLifecycle.REGISTERED ||
      targetScene.state === SceneLifecycle.DISPOSED) {
      targetScene._setState(SceneLifecycle.LOADING);
      this.eventBus.emit(EventNames.SCENE_LOADING, { sceneId });

      try {
        await targetScene.onLoad(context);
        targetScene._setState(SceneLifecycle.READY);
        this.eventBus.emit(EventNames.SCENE_READY, { sceneId });
      } catch (err) {
        const reason = `Error loading scene "${sceneId}": ${err.message}`;
        logger.error(`SceneManager: ${reason}`, err);
        targetScene._setState(SceneLifecycle.REGISTERED);
        this.isTransitioning = false;
        this.eventBus.emit(EventNames.SCENE_FAILED, { sceneId, reason });
        return false;
      }
    }

    // ── Deactivate Previous Scene ──
    const previousScene = this.activeScene;
    if (previousScene) {
      // Pass context to onDeactivate so scenes can unsubscribe events
      previousScene.onDeactivate(context);
      this.renderScene.remove(previousScene.root);
      previousScene._setState(SceneLifecycle.BACKGROUND);
      this.eventBus.emit(EventNames.SCENE_DEACTIVATED, { sceneId: previousScene.id });
    }

    // ── Reset Render Scene Atmosphere ──
    if (AppConfig.scenes.resetEnvironmentOnActivate) {
      this.renderScene.background = this.defaultBackground;
      this.renderScene.fog = null;
    }

    // ── Activate Target Scene ──
    const isFirstActivation = !previousScene;
    this.activeScene = targetScene;
    this.renderScene.add(targetScene.root);

    // Apply camera framing from scene
    const framing = targetScene.getCameraFraming();
    this._applyCameraFraming(framing, isFirstActivation);

    targetScene.onActivate(context);
    targetScene._setState(SceneLifecycle.ACTIVE);

    this.eventBus.emit(EventNames.SCENE_ACTIVATED, { sceneId });
    this.eventBus.emit(EventNames.SCENE_CHANGED, { fromId, toId: sceneId });

    this.isTransitioning = false;
    logger.info(`SceneManager: Transition complete [${fromId || 'NONE'} → ${sceneId}].`);
    return true;
  }

  // ─── Context Builder ──────────────────────────────────────────────────────

  /**
   * Builds the context object injected into scene lifecycle hooks.
   * Includes systems registry for scenes that need game state access.
   * @returns {Object}
   */
  _buildSceneContext() {
    return {
      renderScene: this.renderScene,
      camera: this.getActiveCamera(),
      viewport: this.resizeManager.getViewportState(),
      config: AppConfig,
      events: this.eventBus,
      logger,
      // FIX BUG-003: Include systems registry in context
      systems: this.systemsRegistry,
      sceneManager: this
    };
  }

  // ─── Camera Framing ───────────────────────────────────────────────────────

  /**
   * Applies camera framing via CameraRig or provisional fallback.
   * @param {Object} framing - Scene framing request.
   * @param {boolean} isFirstActivation - Skip blend on first boot.
   */
  _applyCameraFraming(framing, isFirstActivation = false) {
    if (!framing) return;

    if (this.cameraProvider && typeof this.cameraProvider.adoptFraming === 'function') {
      this.cameraProvider.adoptFraming(framing, { firstActivation: isFirstActivation });
      return;
    }

    // Defensive fallback for provisional camera
    const camera = this.getActiveCamera();
    if (!camera) return;

    if (framing.position) camera.position.set(...framing.position);
    if (framing.lookAt) camera.lookAt(new THREE.Vector3(...framing.lookAt));
    if (framing.fov && camera.isPerspectiveCamera) {
      camera.fov = framing.fov;
      camera.updateProjectionMatrix();
    }
  }

  // ─── Frame Update ─────────────────────────────────────────────────────────

  /**
   * Per-frame update. Called by Engine.frameLoop().
   * @param {number} delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  update(delta, elapsed) {
    // 1. Update active scene
    if (this.activeScene && this.activeScene.state === SceneLifecycle.ACTIVE) {
      this.activeScene.onUpdate(delta, elapsed);
    }

    // 2. Update camera provider (blend, orbit, shake)
    if (this.cameraProvider && typeof this.cameraProvider.onFrame === 'function') {
      this.cameraProvider.onFrame(delta);
    }
  }

  // ─── Resize ───────────────────────────────────────────────────────────────

  /**
   * Handles viewport resize. Propagates to camera and active scene.
   * @param {{ width: number, height: number, aspectRatio: number, pixelRatio: number }} viewport
   */
  resize(viewport) {
    if (this.cameraProvider && typeof this.cameraProvider.resize === 'function') {
      this.cameraProvider.resize(viewport);
    } else {
      const camera = this.getActiveCamera();
      if (camera && camera.isPerspectiveCamera) {
        camera.aspect = viewport.aspectRatio;
        camera.updateProjectionMatrix();
      }
    }

    if (this.activeScene && this.activeScene.state === SceneLifecycle.ACTIVE) {
      this.activeScene.onResize(viewport);
    }
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  /**
   * Disposes all registered scenes and clears the render scene.
   * Called only on application shutdown.
   */
  disposeAll() {
    // Deactivate current scene
    if (this.activeScene) {
      this.renderScene.remove(this.activeScene.root);
      this.activeScene = null;
    }

    // Dispose all registered scenes
    for (const [id, scene] of this.registry.entries()) {
      try {
        scene.dispose();
        logger.debug(`SceneManager: Disposed scene [${id}].`);
      } catch (err) {
        logger.error(`SceneManager: Error disposing scene [${id}]:`, err);
      }
    }

    this.registry.clear();
    this.renderScene.clear();
    this.systemsRegistry = null;
    this.cameraProvider = null;

    logger.info('SceneManager: All scenes disposed.');
  }
}