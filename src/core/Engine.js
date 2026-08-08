import { EventNames } from '@/config/EventNames.js';
import { checkWebGLSupport } from '@/utils/webglSupport.js';
import { logger } from '@/utils/logger.js';

// ─── Engine State Enum ────────────────────────────────────────────────────────

export const EngineState = Object.freeze({
  UNINITIALIZED: 'UNINITIALIZED',
  INITIALIZING: 'INITIALIZING',
  READY: 'READY',
  RUNNING: 'RUNNING',
  PAUSED: 'PAUSED',
  ERROR: 'ERROR',
  DISPOSED: 'DISPOSED'
});

// ─── Constants ────────────────────────────────────────────────────────────────

const FIXED_STEP_SEC = 1 / 30; // 30 Hz fixed update
const MAX_FIXED_STEP_BUDGET = 10;
const MIN_FIXED_STEP_BUDGET = 1;
const ACCUMULATOR_CLAMP_MULTIPLIER = 3;

// ─── Engine ───────────────────────────────────────────────────────────────────

/**
 * Engine — Core game loop controller.
 *
 * Responsibilities:
 *   - Drives the requestAnimationFrame render loop
 *   - Manages fixed-step accumulator for deterministic simulation (30 Hz)
 *   - Handles hitstop (sim pause) for combat feedback
 *   - Calculates and emits FPS/frame stats
 *   - Manages render pause for non-3D screens
 *   - Handles visibility change (tab hide/show)
 *
 * FIX BUG-025: Hitstop now uses performance.now() consistently
 * instead of mixing Date.now() with monotonic timers.
 */
export class Engine {
  /**
   * @param {import('@/core/EventBus.js').EventBus} eventBus
   * @param {import('@/core/Clock.js').Clock} clock
   * @param {import('@/core/ResizeManager.js').ResizeManager} resizeManager
   * @param {import('@/core/RenderSurface.js').RenderSurface} renderSurface
   * @param {import('@/scene/SceneManager.js').SceneManager} sceneManager
   */
  constructor(eventBus, clock, resizeManager, renderSurface, sceneManager) {
    this.eventBus = eventBus;
    this.clock = clock;
    this.resizeManager = resizeManager;
    this.renderSurface = renderSurface;
    this.sceneManager = sceneManager;

    // ── State ──
    this.state = EngineState.UNINITIALIZED;
    this.animationFrameId = null;

    // ── Fixed Update Loop ──
    this.fixedAccumulator = 0;
    this.fixedHandlers = new Set();
    this.fixedStepBudget = 3;

    // ── Stats ──
    this.frameCount = 0;
    this.fpsTimer = 0;
    this.currentFps = 0;

    // ── Hitstop (FIX BUG-025: uses performance.now() consistently) ──
    this.hitstopPauseUntil = 0;

    // ── Bound Handlers ──
    this.frameLoop = this.frameLoop.bind(this);
    this.onVisibilityChange = this.onVisibilityChange.bind(this);
    this.onResize = this.onResize.bind(this);
  }

  // ─── Hitstop (FIX BUG-025) ────────────────────────────────────────────────

  /**
   * Pauses the fixed simulation for a duration (hitstop effect).
   * Uses performance.now() for monotonic timing consistency.
   *
   * @param {number} [durationMs=70] - Pause duration in milliseconds.
   */
  pauseSim(durationMs = 70) {
    // FIX BUG-025: Use performance.now() instead of Date.now()
    this.hitstopPauseUntil = performance.now() + durationMs;
  }

  // ─── Render Control ───────────────────────────────────────────────────────

  /**
   * Enables or disables 3D rendering (for non-3D screens like Title/Hub).
   * @param {boolean} enabled
   */
  setRenderEnabled(enabled) {
    if (this.renderSurface) {
      this.renderSurface.setRenderEnabled(enabled);
    }
  }

  // ─── Initialization ───────────────────────────────────────────────────────

  /**
   * Initializes the engine: validates WebGL, wires resize, sets up visibility.
   * @returns {boolean} True if initialization succeeded.
   */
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

  // ─── Loop Control ─────────────────────────────────────────────────────────

  /**
   * Starts the engine loop. Guards against duplicate starts.
   */
  start() {
    if (this.state !== EngineState.READY && this.state !== EngineState.PAUSED) {
      logger.warn(`Engine.start called from invalid state: ${this.state}`);
      return;
    }

    this.clock.start();
    this.setState(EngineState.RUNNING);
    this.eventBus.emit(EventNames.ENGINE_STARTED);

    // Guard against duplicate rAF loops
    if (!this.animationFrameId) {
      this.animationFrameId = requestAnimationFrame(this.frameLoop);
    }
  }

  /**
   * Pauses the engine loop (clock stops, rAF continues for UI).
   */
  pause() {
    if (this.state !== EngineState.RUNNING) return;
    this.clock.pause();
    this.setState(EngineState.PAUSED);
    this.eventBus.emit(EventNames.ENGINE_PAUSED);
    logger.info('Engine loop paused.');
  }

  /**
   * Resumes the engine loop from paused state.
   */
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

  // ─── Frame Loop ───────────────────────────────────────────────────────────

  /**
   * Main requestAnimationFrame callback.
   * @param {DOMHighResTimeStamp} timestamp
   */
  frameLoop(timestamp) {
    if (this.state !== EngineState.RUNNING) {
      this.animationFrameId = null;
      return;
    }

    const frameStartTime = performance.now();

    // 1. Clock Update
    const deltaTime = this.clock.update(timestamp);
    const elapsedTime = this.clock.getElapsedTime();

    // 2. Fixed Update Accumulator Loop (30 Hz)
    this.fixedAccumulator += deltaTime;

    // Spiral of death guard: Clamp accumulator
    if (this.fixedAccumulator > FIXED_STEP_SEC * ACCUMULATOR_CLAMP_MULTIPLIER) {
      this.fixedAccumulator = FIXED_STEP_SEC * ACCUMULATOR_CLAMP_MULTIPLIER;
    }

    let stepCount = 0;
    // FIX BUG-025: Use performance.now() for hitstop check
    const isHitstop = performance.now() < this.hitstopPauseUntil;

    while (!isHitstop &&
      this.fixedAccumulator >= FIXED_STEP_SEC &&
      stepCount < this.fixedStepBudget) {
      for (const handler of this.fixedHandlers) {
        handler(FIXED_STEP_SEC);
      }
      this.fixedAccumulator -= FIXED_STEP_SEC;
      stepCount++;
    }

    // 3. Update Scene Manager & Active Scene
    this.sceneManager.update(deltaTime, elapsedTime);

    // 4. Render Scene
    this.renderSurface.render(
      this.sceneManager.getRenderScene(),
      this.sceneManager.getActiveCamera()
    );

    // 5. Calculate Statistics
    const frameDuration = performance.now() - frameStartTime;
    this.calculateFps(deltaTime);
    this.emitStats(frameDuration);
    this.eventBus.emit(EventNames.FRAME_TICK, { deltaTime, timestamp });

    // 6. Schedule Next Frame
    this.animationFrameId = requestAnimationFrame(this.frameLoop);
  }

  // ─── Fixed Handler Registration ───────────────────────────────────────────

  /**
   * Registers a function to be called on each fixed update step.
   * @param {Function} fn - Handler receiving (stepSec).
   */
  registerFixedHandler(fn) {
    if (typeof fn === 'function') {
      this.fixedHandlers.add(fn);
    }
  }

  /**
   * Unregisters a fixed update handler.
   * @param {Function} fn
   */
  unregisterFixedHandler(fn) {
    this.fixedHandlers.delete(fn);
  }

  /**
   * Sets the maximum number of fixed steps per frame.
   * @param {number} budget - Step budget (1-10).
   */
  setFixedStepBudget(budget) {
    this.fixedStepBudget = Math.max(MIN_FIXED_STEP_BUDGET, Math.min(MAX_FIXED_STEP_BUDGET, budget));
  }

  // ─── Stats ────────────────────────────────────────────────────────────────

  /**
   * Accumulates frame count for FPS calculation.
   * @param {number} deltaTime
   */
  calculateFps(deltaTime) {
    this.frameCount++;
    this.fpsTimer += deltaTime;
    if (this.fpsTimer >= 1.0) {
      this.currentFps = Math.round(this.frameCount / this.fpsTimer);
      this.frameCount = 0;
      this.fpsTimer = 0;
    }
  }

  /**
   * Emits render stats to EventBus for DebugOverlay consumption.
   * @param {number} frameTimeMs - Frame duration in milliseconds.
   */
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

  /**
   * Forces a single render pass while rendering is paused.
   * Used to refresh the frozen canvas after scene switches in hub states.
   */
  renderOnce() {
    if (this.renderSurface && this.sceneManager) {
      this.renderSurface.render(
        this.sceneManager.getRenderScene(),
        this.sceneManager.getActiveCamera()
      );
    }
  }

  // ─── Event Handlers ───────────────────────────────────────────────────────

  /**
   * Handles viewport resize events.
   * @param {Object} viewport
   */
  onResize(viewport) {
    this.renderSurface.setSize(viewport.width, viewport.height);
    this.renderSurface.setPixelRatio(viewport.pixelRatio);
    this.sceneManager.resize(viewport);
  }

  /**
   * Handles document visibility changes (tab hide/show).
   */
  onVisibilityChange() {
    if (document.hidden) {
      this.pause();
    } else if (this.state === EngineState.PAUSED) {
      this.resume();
    }
  }

  // ─── State Management ─────────────────────────────────────────────────────

  /**
   * @param {string} newState
   */
  setState(newState) {
    this.state = newState;
  }

  /**
   * @returns {string} Current engine state.
   */
  getState() {
    return this.state;
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  dispose() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.eventBus.off(EventNames.WINDOW_RESIZE, this.onResize);

    this.clock.dispose();
    this.fixedHandlers.clear();

    this.setState(EngineState.DISPOSED);
    this.eventBus.emit(EventNames.ENGINE_DISPOSED);
    logger.debug('Engine disposed.');
  }
}