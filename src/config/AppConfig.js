import { SceneIds } from '@/config/SceneIds.js';

export const AppConfig = Object.freeze({
  TITLE: 'Aetherfall: Endless Summons',
  VERSION: '2.0.0',







  TARGET_FPS: 60,
  MAX_DELTA_TIME: 0.1, // Max delta clamp 100ms
  CANVAS_CONTAINER_ID: 'canvas-container',
  UI_ROOT_ID: 'ui-root',
  DEBUG_UPDATE_INTERVAL: 0.25, // Update debug overlay stats every 250ms
  PIXEL_RATIO_LIMIT: 2.0, // Clamp max pixel ratio for performance
  CAMERA: {
    FOV: 60,
    NEAR: 0.1,
    FAR: 1000,
    POSITION: [0, 4, 8],
    LOOK_AT: [0, 0, 0],
    blendSeconds: 0.6,
    orbitSpeedRadPerSec: 0.05,
    reducedMotionCut: true
  },
  scenes: {
    defaultSceneId: SceneIds.SPIRE_VISTA,
    resetEnvironmentOnActivate: true
  },
  input: {
    raycastThrottleHz: 60
  },
  ui: {
    transitionMs: 200,
    revealSkippableAfterFirst: true
  },
  idle: {
    maxOfflineCapSeconds: 43200, // 12 hours
    minOfflineReportSeconds: 300 // 5 minutes
  },
  debug: {
    sceneSwitcherEnabled: true,
    summonSeed: null,
    battleSeed: null
  }
});

