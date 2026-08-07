import { EventNames } from '@/config/EventNames.js';
import { checkWebGLSupport } from '@/utils/webglSupport.js';
import { logger } from '@/utils/logger.js';

export const EngineState = Object.freeze({
  UNINITIALIZED: 'UNINITIALIZED',
  INITIALIZING: 'INITIALIZING',
  READY: 'READY',
  RUNNING: 'RUNNING',
  PAUSED: 'PAUSED',
  ERROR: 'ERROR',
  DISPOSED: 'DISPOSED'
});

export class Engine {
  constructor(eventBus, clock, resizeManager, renderSurface, sceneManager) {
    this.eventBus = eventBus;
    this.clock = clock;
    this.resizeManager = resizeManager;
    this.renderSurface = renderSurface;
    this.sceneManager = sceneManager;

    this.state = EngineState.UNINITIALIZED;
    this.animationFrameId = null;

    // Stats calculations
    this.frameCount = 0;
    this.fpsTimer = 0;
    this.currentFps = 0;

    this.frameLoop = this.frameLoop.bind(this);
    this.onVisibilityChange = this.onVisibilityChange.bind(this);
    this.onResize = this.onResize.bind(this);
  }

  init() {
    this.setState(EngineState.INITIALIZING);
    this.eventBus.emit(EventNames.ENGINE_INITIALIZING);

    // 1. WebGL Support Validation
    const webglInfo = checkWebGLSupport();
    if (!webglInfo.supported) {
      const errorMsg = webglInfo.error || 'WebGL is not supported on this device/browser.';
      logger.error('Engine Init Failed:', errorMsg);
      this.setState(EngineState.ERROR);
      this.eventBus.emit(EventNames.ENGINE_ERROR, errorMsg);
      return false;
    }

    // 2. Wire viewport resizing
    const viewport = this.resizeManager.getViewportState();
    this.renderSurface.setSize(viewport.width, viewport.height);
    this.renderSurface.setPixelRatio(viewport.pixelRatio);
    this.sceneManager.resize(viewport);

    this.eventBus.on(EventNames.WINDOW_RESIZE, this.onResize);

    // 3. Document Visibility Listening (Pause when tab hidden)
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.setState(EngineState.READY);
    this.eventBus.emit(EventNames.ENGINE_READY);
    logger.info('Engine bootstrap successful. Status: READY.');
    return true;
  }

  start() {
    if (this.state !== EngineState.READY && this.state !== EngineState.PAUSED) {
      logger.warn(`Engine.start called from invalid state: ${this.state}`);
      return;
    }

    this.clock.start();
    this.setState(EngineState.RUNNING);
    this.eventBus.emit(EventNames.ENGINE_STARTED);

    if (!this.animationFrameId) {
      this.animationFrameId = requestAnimationFrame(this.frameLoop);
    }
  }

  pause() {
    if (this.state !== EngineState.RUNNING) return;

    this.clock.pause();
    this.setState(EngineState.PAUSED);
    this.eventBus.emit(EventNames.ENGINE_PAUSED);
    logger.info('Engine loop paused.');
  }

  resume() {
    if (this.state !== EngineState.PAUSED) return;

    this.clock.resume();
    this.setState(EngineState.RUNNING);
    this.eventBus.emit(EventNames.ENGINE_RESUMED);
    logger.info('Engine loop resumed.');

    if (!this.animationFrameId) {
      this.animationFrameId = requestAnimationFrame(this.frameLoop);
    }
  }

  frameLoop(timestamp) {
    if (this.state !== EngineState.RUNNING) {
      this.animationFrameId = null;
      return;
    }

    const frameStartTime = performance.now();

    // 1. Clock Update
    const deltaTime = this.clock.update(timestamp);
    const elapsedTime = this.clock.getElapsedTime();

    // 2. Update Scene Manager & Active Scene
    this.sceneManager.update(deltaTime, elapsedTime);

    // 3. Render Scene
    this.renderSurface.render(
      this.sceneManager.getRenderScene(),
      this.sceneManager.getActiveCamera()
    );

    // 4. Calculate Statistics
    const frameDuration = performance.now() - frameStartTime;
    this.calculateFps(deltaTime);
    this.emitStats(frameDuration);

    this.eventBus.emit(EventNames.FRAME_TICK, { deltaTime, timestamp });

    // 5. Schedule Next Frame
    this.animationFrameId = requestAnimationFrame(this.frameLoop);
  }

  calculateFps(deltaTime) {
    this.frameCount++;
    this.fpsTimer += deltaTime;

    if (this.fpsTimer >= 1.0) {
      this.currentFps = Math.round(this.frameCount / this.fpsTimer);
      this.frameCount = 0;
      this.fpsTimer = 0;
    }
  }

  emitStats(frameTimeMs) {
    const renderInfo = this.renderSurface.getRenderInfo();
    const viewport = this.resizeManager.getViewportState();
    const activeScene = this.sceneManager.getActiveScene();

    this.eventBus.emit(EventNames.STATS_UPDATED, {
      fps: this.currentFps,
      frameTime: frameTimeMs,
      calls: renderInfo.calls,
      triangles: renderInfo.triangles,
      lines: renderInfo.lines || 0,
      points: renderInfo.points || 0,
      width: viewport.width,
      height: viewport.height,
      pixelRatio: viewport.pixelRatio,
      activeSceneId: activeScene ? activeScene.id : 'NONE'
    });
  }

  onResize(viewport) {
    this.renderSurface.setSize(viewport.width, viewport.height);
    this.renderSurface.setPixelRatio(viewport.pixelRatio);
    this.sceneManager.resize(viewport);
  }

  onVisibilityChange() {
    if (document.hidden) {
      this.pause();
    } else if (this.state === EngineState.PAUSED) {
      this.resume();
    }
  }

  setState(newState) {
    this.state = newState;
  }

  getState() {
    return this.state;
  }

  dispose() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.clock.dispose();
    this.setState(EngineState.DISPOSED);
    this.eventBus.emit(EventNames.ENGINE_DISPOSED);
    logger.debug('Engine disposed.');
  }
}
