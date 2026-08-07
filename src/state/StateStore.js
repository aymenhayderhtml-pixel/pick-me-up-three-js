import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class StateStore {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.slices = new Map();
  }

  registerSlice(sliceName, initialState) {
    if (this.slices.has(sliceName)) {
      throw new Error(`StateStore: Slice "${sliceName}" is already registered.`);
    }

    const frozenInitial = Object.freeze({ ...initialState });
    this.slices.set(sliceName, frozenInitial);

    const handle = {
      get: () => this.slices.get(sliceName),
      update: (mutatorFn, reason = 'state_update') => {
        const currentSlice = this.slices.get(sliceName);
        const draft = Array.isArray(currentSlice) ? [...currentSlice] : { ...currentSlice };

        mutatorFn(draft);

        const newSlice = Object.freeze(draft);
        this.slices.set(sliceName, newSlice);

        this.eventBus.emit(EventNames.STATE_CHANGED, {
          sliceName,
          state: newSlice,
          reason
        });

        return newSlice;
      }
    };

    logger.debug(`StateStore registered slice: [${sliceName}]`);
    return handle;
  }

  getState() {
    const snapshot = {};
    for (const [name, slice] of this.slices.entries()) {
      snapshot[name] = slice;
    }
    return Object.freeze(snapshot);
  }

  dispose() {
    this.slices.clear();
    logger.debug('StateStore disposed.');
  }
}
