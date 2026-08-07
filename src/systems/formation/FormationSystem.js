import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class FormationSystem {
  constructor(eventBus, stateStore, rosterSystem) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.rosterSystem = rosterSystem;

    // Register formation slice in StateStore
    this.sliceHandle = this.stateStore.registerSlice('formation', {
      slots: [null, null, null, null] // [FrontL, FrontR, BackL, BackR]
    });

    logger.info('FormationSystem initialized 4-slot formation slice.');
  }

  collectSaveState() {
    return this.sliceHandle.get();
  }

  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => {
        Object.assign(draft, state);
      }, 'hydrate_formation');
    }
  }


  getSlots() {
    return this.sliceHandle.get().slots;
  }

  setSlot(slotIndex, heroInstanceId) {
    if (slotIndex < 0 || slotIndex >= 4) return false;

    // Filter out duplicates in other slots
    this.sliceHandle.update((draft) => {
      const newSlots = draft.slots.map((s, idx) => {
        if (s === heroInstanceId) return null;
        if (idx === slotIndex) return heroInstanceId;
        return s;
      });
      draft.slots = newSlots;
    }, 'set_formation_slot');

    logger.info(`Formation slot [${slotIndex}] set to hero instance [${heroInstanceId}]`);
    this.eventBus.emit(EventNames.FORMATION_UPDATED, { slots: this.getSlots() });
    return true;
  }

  clearSlot(slotIndex) {
    if (slotIndex < 0 || slotIndex >= 4) return false;

    this.sliceHandle.update((draft) => {
      draft.slots[slotIndex] = null;
    }, 'clear_formation_slot');

    logger.info(`Formation slot [${slotIndex}] cleared.`);
    this.eventBus.emit(EventNames.FORMATION_UPDATED, { slots: this.getSlots() });
    return true;
  }

  validateFormation() {
    const slots = this.getSlots();
    const activeUnits = slots.filter(s => s !== null);
    return {
      isValid: activeUnits.length > 0,
      count: activeUnits.length,
      reason: activeUnits.length === 0 ? 'Formation must contain at least 1 hero.' : null
    };
  }
}
