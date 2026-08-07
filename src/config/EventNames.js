export const EventNames = Object.freeze({
  // Engine Lifecycle Events
  ENGINE_INITIALIZING: 'engine:initializing',
  ENGINE_READY: 'engine:ready',
  ENGINE_STARTED: 'engine:started',
  ENGINE_PAUSED: 'engine:paused',
  ENGINE_RESUMED: 'engine:resumed',
  ENGINE_ERROR: 'engine:error',
  ENGINE_DISPOSED: 'engine:disposed',

  // Render & Frame Events
  FRAME_TICK: 'render:frame_tick',
  STATS_UPDATED: 'render:stats_updated',
  WINDOW_RESIZE: 'viewport:resize',
  CONTEXT_LOST: 'webgl:context_lost',
  CONTEXT_RESTORED: 'webgl:context_restored',

  // Scene Lifecycle Events
  SCENE_REQUESTED: 'scene:requested',
  SCENE_LOADING: 'scene:loading',
  SCENE_READY: 'scene:ready',
  SCENE_ACTIVATED: 'scene:activated',
  SCENE_DEACTIVATED: 'scene:deactivated',
  SCENE_CHANGED: 'scene:changed',
  SCENE_UNLOADED: 'scene:unloaded',
  SCENE_DISPOSED: 'scene:disposed',
  SCENE_FAILED: 'scene:failed'
});
