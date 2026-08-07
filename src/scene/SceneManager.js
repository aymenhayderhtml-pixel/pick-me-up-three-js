import * as THREE from 'three';
import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { SceneLifecycle } from './SceneLifecycle.js';
import { logger } from '@/utils/logger.js';

export class SceneManager {
  constructor(eventBus, resizeManager) {
    this.eventBus = eventBus;
    this.resizeManager = resizeManager;

    // Registry of scenes: sceneId -> BaseScene instance
    this.registry = new Map();

    // Active scene tracking
    this.activeScene = null;
    this.isTransitioning = false;

    // Single persistent render scene
    this.renderScene = new THREE.Scene();
    this.defaultBackground = new THREE.Color(0x07090e);
    this.renderScene.background = this.defaultBackground;
    this.renderScene.fog = null;

    // Provisional camera provider setup (Camera Provider Seam)
    this.cameraProvider = null;
    this.provisionalCamera = null;
    this.initProvisionalCamera();

    logger.info('SceneManager initialized persistent render scene and camera seam.');
  }

  initProvisionalCamera() {
    const { FOV, NEAR, FAR, POSITION, LOOK_AT } = AppConfig.CAMERA;
    const viewport = this.resizeManager.getViewportState();
    
    this.provisionalCamera = new THREE.PerspectiveCamera(FOV, viewport.aspectRatio, NEAR, FAR);
    this.provisionalCamera.position.set(...POSITION);
    this.provisionalCamera.lookAt(new THREE.Vector3(...LOOK_AT));
  }

  setCameraProvider(provider) {
    if (provider && typeof provider.getCamera === 'function') {
      this.cameraProvider = provider;
      logger.info('Camera provider set on SceneManager seam.');
    }
  }

  getActiveCamera() {
    if (this.cameraProvider) {
      return this.cameraProvider.getCamera();
    }
    return this.provisionalCamera;
  }

  getRenderScene() {
    return this.renderScene;
  }

  getActiveScene() {
    return this.activeScene;
  }

  registerScene(sceneInstance) {
    if (!sceneInstance || !sceneInstance.id) {
      logger.error('SceneManager.registerScene: Invalid scene instance.');
      return false;
    }

    if (this.registry.has(sceneInstance.id)) {
      logger.error(`SceneManager.registerScene: Scene ID "${sceneInstance.id}" is already registered.`);
      return false;
    }

    this.registry.set(sceneInstance.id, sceneInstance);
    sceneInstance._setState(SceneLifecycle.REGISTERED);
    logger.debug(`Scene registered: [${sceneInstance.id}]`);
    return true;
  }

  async requestScene(sceneId) {
    if (!this.registry.has(sceneId)) {
      const reason = `Scene ID "${sceneId}" is not registered.`;
      logger.warn(`requestScene failed: ${reason}`);
      this.eventBus.emit(EventNames.SCENE_FAILED, { sceneId, reason });
      return false;
    }

    const targetScene = this.registry.get(sceneId);

    if (this.activeScene && this.activeScene.id === sceneId) {
      logger.warn(`requestScene no-op: Scene "${sceneId}" is already active.`);
      return true;
    }

    if (this.isTransitioning) {
      const reason = `Cannot request scene "${sceneId}" while another transition is in progress.`;
      logger.warn(reason);
      this.eventBus.emit(EventNames.SCENE_FAILED, { sceneId, reason });
      return false;
    }

    this.isTransitioning = true;
    const fromId = this.activeScene ? this.activeScene.id : null;
    this.eventBus.emit(EventNames.SCENE_REQUESTED, { fromId, toId: sceneId });

    // Scene Context Injection
    const context = {
      renderScene: this.renderScene,
      camera: this.getActiveCamera(),
      viewport: this.resizeManager.getViewportState(),
      config: AppConfig,
      events: this.eventBus,
      logger
    };

    // Load Target Scene if not ready
    if (targetScene.state !== SceneLifecycle.READY && targetScene.state !== SceneLifecycle.ACTIVE) {
      targetScene._setState(SceneLifecycle.LOADING);
      this.eventBus.emit(EventNames.SCENE_LOADING, { sceneId });

      try {
        await targetScene.onLoad(context);
        targetScene._setState(SceneLifecycle.READY);
        this.eventBus.emit(EventNames.SCENE_READY, { sceneId });
      } catch (err) {
        const reason = `Error loading scene "${sceneId}": ${err.message}`;
        logger.error(reason, err);
        targetScene._setState(SceneLifecycle.REGISTERED);
        targetScene.dispose();
        this.isTransitioning = false;
        this.eventBus.emit(EventNames.SCENE_FAILED, { sceneId, reason });
        return false;
      }
    }

    // Deactivate Current Active Scene
    const previousScene = this.activeScene;
    if (previousScene) {
      previousScene.onDeactivate();
      this.renderScene.remove(previousScene.root);
      previousScene._setState(SceneLifecycle.BACKGROUND);
      this.eventBus.emit(EventNames.SCENE_DEACTIVATED, { sceneId: previousScene.id });
    }

    // Reset Render Scene Atmosphere Defaults before activation
    if (AppConfig.scenes.resetEnvironmentOnActivate) {
      this.renderScene.background = this.defaultBackground;
      this.renderScene.fog = null;
    }

    // Activate Target Scene
    const isFirstActivation = !previousScene;
    this.activeScene = targetScene;
    this.renderScene.add(targetScene.root);

    // Apply Camera Framing Request
    this.applyCameraFraming(targetScene.getCameraFraming(), isFirstActivation);

    targetScene.onActivate(context);
    targetScene._setState(SceneLifecycle.ACTIVE);
    this.eventBus.emit(EventNames.SCENE_ACTIVATED, { sceneId });
    this.eventBus.emit(EventNames.SCENE_CHANGED, { fromId, toId: sceneId });

    // Unload Previous Scene (v0.2 Unload-on-Deactivate Policy)
    if (previousScene) {
      previousScene._setState(SceneLifecycle.UNLOADING);
      previousScene.onUnload();
      previousScene.dispose();
      this.eventBus.emit(EventNames.SCENE_UNLOADED, { sceneId: previousScene.id });
      this.eventBus.emit(EventNames.SCENE_DISPOSED, { sceneId: previousScene.id });
    }

    this.isTransitioning = false;
    logger.info(`Scene transition complete: ${fromId || 'NONE'} -> ${sceneId}`);
    return true;
  }

  applyCameraFraming(framing, isFirstActivation = false) {
    if (!framing) return;

    if (this.cameraProvider && typeof this.cameraProvider.adoptFraming === 'function') {
      this.cameraProvider.adoptFraming(framing, { firstActivation: isFirstActivation });
      return;
    }

    // Defensive Fallback for provisional camera
    const camera = this.getActiveCamera();
    if (!camera) return;

    if (framing.position) camera.position.set(...framing.position);
    if (framing.lookAt) camera.lookAt(new THREE.Vector3(...framing.lookAt));
    if (framing.fov && camera.isPerspectiveCamera) {
      camera.fov = framing.fov;
      camera.updateProjectionMatrix();
    }
  }

  update(delta, elapsed) {
    // 1. Update Active Scene
    if (this.activeScene && this.activeScene.state === SceneLifecycle.ACTIVE) {
      this.activeScene.onUpdate(delta, elapsed);
    }

    // 2. Update Camera Provider (Rig advances blending and orbital drift)
    if (this.cameraProvider && typeof this.cameraProvider.onFrame === 'function') {
      this.cameraProvider.onFrame(delta);
    }
  }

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


  disposeAll() {
    if (this.activeScene) {
      this.renderScene.remove(this.activeScene.root);
      this.activeScene = null;
    }

    for (const [id, scene] of this.registry.entries()) {
      scene.dispose();
      logger.debug(`Disposed registered scene [${id}]`);
    }
    this.registry.clear();
    this.renderScene.clear();
    logger.debug('SceneManager disposed all scenes.');
  }
}
