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
  SCENE_FAILED: 'scene:failed',

  // Camera Events
  CAMERA_MODE_CHANGED: 'camera:mode-changed',
  CAMERA_FOCUS_CHANGED: 'camera:focus-changed',

  // Input & Selection Events
  INPUT_POINTER_MOVE: 'input:pointer-move',
  INPUT_POINTER_DOWN: 'input:pointer-down',
  INPUT_POINTER_UP: 'input:pointer-up',
  INPUT_SELECT: 'input:select',
  INPUT_CANCEL: 'input:cancel',
  INPUT_HOVER: 'input:hover',
  INPUT_UNHOVER: 'input:unhover',
  INPUT_CONTEXT_CHANGED: 'input:context-changed',
  INPUT_DRAG_START: 'input:drag-start',
  INPUT_DRAG_MOVE: 'input:drag-move',
  INPUT_DRAG_END: 'input:drag-end',

  // Hero & Roster Events
  HERO_ACQUIRED: 'hero:acquired',
  HERO_LEVELED_UP: 'hero:leveled-up',
  HERO_ASCENDED: 'hero:ascended',
  HERO_UNMADE: 'hero:unmade',
  HERO_FAVORITE_TOGGLED: 'hero:favorite-toggled',
  ROSTER_UPDATED: 'roster:updated',
  MEMORIAL_UPDATED: 'memorial:updated',
  BOND_UPDATED: 'bond:updated',
  BOND_LEVELED_UP: 'bond:leveled-up',
  STATE_CHANGED: 'state:changed',

  // Economy & Summoning Events
  CURRENCY_CHANGED: 'currency:changed',
  SUMMON_REQUESTED: 'summon:requested',
  SUMMON_COMPLETED: 'summon:completed',
  SUMMON_PITY_UPDATED: 'summon:pity-updated',

  // Inventory & Equipment Events
  ITEM_ACQUIRED: 'item:acquired',
  ITEM_CONSUMED: 'item:consumed',
  INVENTORY_UPDATED: 'inventory:updated',
  EQUIPMENT_GRANTED: 'equipment:granted',
  EQUIPMENT_EQUIPPED: 'equipment:equipped',
  EQUIPMENT_UNEQUIPPED: 'equipment:unequipped',
  EQUIPMENT_ENHANCED: 'equipment:enhanced',
  EQUIPMENT_SCRAPPED: 'equipment:scrapped',

  // Formation & Combat Events
  FORMATION_UPDATED: 'formation:updated',
  COMBAT_STARTED: 'combat:started',
  COMBAT_TURN_RESOLVED: 'combat:turn-resolved',
  COMBAT_UNIT_DIED: 'combat:unit-died',
  COMBAT_VICTORY: 'combat:victory',
  COMBAT_DEFEAT: 'combat:defeat',
  COMBAT_ABORTED: 'combat:aborted',
  COMBAT_COMMAND_ISSUED: 'combat:command-issued',
  COMBAT_STATUS_APPLIED: 'combat:status-applied',

  // Tower, Story & Quest Events (M5)
  TOWER_RUN_STARTED: 'tower:run-started',
  TOWER_FLOOR_CLEARED: 'tower:floor-cleared',
  TOWER_RUN_ENDED: 'tower:run-ended',
  STORY_SCENE_STARTED: 'story:scene-started',
  STORY_SCENE_ENDED: 'story:scene-ended',
  QUEST_UPDATED: 'quest:updated',
  QUEST_CLAIMED: 'quest:claimed',
  QUEST_PATH_ADVANCED: 'quest:path-advanced',
  ACHIEVEMENT_UNLOCKED: 'quest:achievement-unlocked',

  // Forge & Reforge Events (M6)
  FORGE_CRAFTED: 'forge:crafted',
  FORGE_LEVELED: 'forge:leveled',
  EQUIPMENT_REFORGED: 'equipment:reforged',

  // Idle & Expedition Events
  IDLE_CALCULATED: 'idle:calculated',
  IDLE_CLAIMED: 'idle:claimed',
  EXPEDITION_STARTED: 'expedition:started',
  EXPEDITION_COMPLETED: 'expedition:completed',
  EXPEDITION_CLAIMED: 'expedition:claimed',

  // Mission & Campaign Progression Events
  MISSION_UNLOCKED: 'mission:unlocked',
  MISSION_STARTED: 'mission:started',
  MISSION_COMPLETED: 'mission:completed',
  MISSION_FAILED: 'mission:failed',

  // Save System & Settings Events
  SAVE_STARTED: 'save:started',
  SAVE_COMPLETED: 'save:completed',
  SAVE_FAILED: 'save:failed',
  SAVE_RECOVERED: 'save:corruption-recovered',
  SETTINGS_UPDATED: 'settings:updated',


  // Game Navigation & UI Modal Events





  STATE_ENTERED: 'state:entered',
  STATE_EXITED: 'state:exited',
  STATE_TRANSITION_DENIED: 'state:transition-denied',
  UI_MODAL_OPENED: 'ui:modal-opened',
  UI_MODAL_CLOSED: 'ui:modal-closed'
});
