import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export const GameStateId = Object.freeze({
  BOOT: 'BOOT',
  MAIN_MENU: 'MAIN_MENU',
  HUB: 'HUB',
  ROSTER: 'ROSTER',
  SUMMONING: 'SUMMONING',
  INVENTORY: 'INVENTORY',
  FORMATION: 'FORMATION',
  BATTLE: 'BATTLE',
  VICTORY: 'VICTORY',
  DEFEAT: 'DEFEAT',
  CAMPAIGN: 'CAMPAIGN',
  SETTINGS: 'SETTINGS'
});

const ALLOWED_TRANSITIONS = Object.freeze({
  [GameStateId.BOOT]: [GameStateId.MAIN_MENU, GameStateId.HUB],
  [GameStateId.MAIN_MENU]: [GameStateId.HUB, GameStateId.SETTINGS],
  [GameStateId.HUB]: [GameStateId.ROSTER, GameStateId.SUMMONING, GameStateId.INVENTORY, GameStateId.FORMATION, GameStateId.CAMPAIGN, GameStateId.SETTINGS, GameStateId.MAIN_MENU],
  [GameStateId.ROSTER]: [GameStateId.HUB],
  [GameStateId.SUMMONING]: [GameStateId.HUB],
  [GameStateId.INVENTORY]: [GameStateId.HUB],
  [GameStateId.FORMATION]: [GameStateId.HUB, GameStateId.BATTLE],
  [GameStateId.BATTLE]: [GameStateId.VICTORY, GameStateId.DEFEAT, GameStateId.HUB],
  [GameStateId.VICTORY]: [GameStateId.HUB, GameStateId.FORMATION, GameStateId.CAMPAIGN, GameStateId.BATTLE],
  [GameStateId.DEFEAT]: [GameStateId.HUB, GameStateId.FORMATION, GameStateId.BATTLE, GameStateId.CAMPAIGN],
  [GameStateId.CAMPAIGN]: [GameStateId.HUB, GameStateId.FORMATION],
  [GameStateId.SETTINGS]: [GameStateId.HUB, GameStateId.MAIN_MENU]
});






export class GameStateManager {
  constructor(eventBus, stateStore) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;

    // Register navigation slice in StateStore
    this.sliceHandle = this.stateStore.registerSlice('navigation', {
      currentState: GameStateId.BOOT,
      previousState: null,
      lastDeniedAttempt: null
    });

    logger.info('GameStateManager initialized in BOOT state.');
  }

  getCurrentState() {
    return this.sliceHandle.get().currentState;
  }

  getPreviousState() {
    return this.sliceHandle.get().previousState;
  }

  requestTransition(targetStateId, reason = 'user_navigation') {
    const currentState = this.getCurrentState();

    if (currentState === targetStateId) {
      logger.debug(`GameStateManager: Already in state "${targetStateId}". No-op.`);
      return true;
    }

    const allowedTargets = ALLOWED_TRANSITIONS[currentState] || [];
    const isAllowed = allowedTargets.includes(targetStateId);

    if (!isAllowed) {
      logger.warn(`GameStateTransition DENIED: Cannot transition from "${currentState}" to "${targetStateId}" (${reason}).`);

      this.sliceHandle.update((draft) => {
        draft.lastDeniedAttempt = Object.freeze({
          from: currentState,
          to: targetStateId,
          reason,
          timestamp: Date.now()
        });
      }, 'transition_denied');

      this.eventBus.emit(EventNames.STATE_TRANSITION_DENIED, {
        from: currentState,
        to: targetStateId,
        reason
      });

      return false;
    }

    // Execute transition
    this.sliceHandle.update((draft) => {
      draft.previousState = currentState;
      draft.currentState = targetStateId;
    }, `transition_${reason}`);

    logger.info(`GameStateTransition SUCCESS: ${currentState} -> ${targetStateId} (${reason})`);

    this.eventBus.emit(EventNames.STATE_EXITED, {
      stateId: currentState,
      nextStateId: targetStateId
    });

    this.eventBus.emit(EventNames.STATE_ENTERED, {
      stateId: targetStateId,
      previousStateId: currentState,
      reason
    });

    return true;
  }
}
