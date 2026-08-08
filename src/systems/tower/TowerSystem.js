import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

const MODIFIERS = Object.freeze([
  { id: 'calm', name: 'Calm Veil', desc: 'No modifier this week.', enemyMult: 1, heroMult: 1 },
  { id: 'hollow_fury', name: 'Hollow Fury', desc: 'Enemies +12% ATK.', enemyMult: 1.12, heroMult: 1 },
  { id: 'lumen_blessing', name: 'Lumen Blessing', desc: 'Your Echoes +12% HP.', enemyMult: 1, heroMult: 1.12 },
  { id: 'swift_winds', name: 'Swift Winds', desc: 'Enemies +6% ATK, your Echoes +6% HP.', enemyMult: 1.06, heroMult: 1.06 }
]);

/**
 * TowerSystem — Tower of Eryndor (endless ascent, PMU tower fantasy).
 * Weekly modifier, scaling floors, boss every 10th floor, persistent best floor.
 */
export class TowerSystem {
  constructor(eventBus, stateStore, economySystem, inventorySystem) {
    this.eventBus = eventBus;
    this.economySystem = economySystem;
    this.inventorySystem = inventorySystem;
    this.sliceHandle = stateStore.registerSlice('tower', { bestFloor: 0, activeFloor: 0, runs: 0 });
    this.onCombatVictory = this.onCombatVictory.bind(this);
    this.onCombatDefeat = this.onCombatDefeat.bind(this);
    this.onCombatAborted = this.onCombatDefeat.bind(this);
    this.eventBus.on(EventNames.COMBAT_VICTORY, this.onCombatVictory);
    this.eventBus.on(EventNames.COMBAT_DEFEAT, this.onCombatDefeat);
    this.eventBus.on(EventNames.COMBAT_ABORTED, this.onCombatAborted);
    logger.info('TowerSystem initialized (Tower of Eryndor).');
  }

  collectSaveState() { return this.sliceHandle.get(); }
  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((d) => Object.assign(d, state), 'hydrate_tower');
    }
  }

  getModifier() {
    const week = Math.floor(Date.now() / (7 * 86400000));
    return MODIFIERS[week % MODIFIERS.length];
  }
  isRunActive() { return this.sliceHandle.get().activeFloor > 0; }
  getCurrentFloor() { return this.sliceHandle.get().activeFloor; }
  getBestFloor() { return this.sliceHandle.get().bestFloor; }

  getFloorConfig(floor) {
    return {
      floor,
      tier: floor >= 20 ? 3 : floor >= 10 ? 2 : 1,
      statMult: 1 + (floor - 1) * 0.06,
      isBoss: floor % 10 === 0,
      modifier: this.getModifier()
    };
  }

  startRun() {
    this.sliceHandle.update((d) => { d.activeFloor = 1; d.runs = (d.runs || 0) + 1; }, 'tower_start');
    this.eventBus.emit(EventNames.TOWER_RUN_STARTED, { modifier: this.getModifier() });
    logger.info('Tower run started (Floor 1).');
    return this.getFloorConfig(1);
  }

  onCombatVictory() {
    const s = this.sliceHandle.get();
    if (!s.activeFloor) return; // not a tower battle
    const floor = s.activeFloor;
    const shards = 20 + floor * 5;
    this.economySystem.grant('loom_shards', shards, `tower_floor_${floor}`);
    if (floor % 10 === 0) {
      this.economySystem.grant('starforge_alloys', 25, 'tower_boss');
      this.inventorySystem.addItem('item.veiled_essence', 2, 'tower_boss');
    }
    this.sliceHandle.update((d) => {
      d.activeFloor = floor + 1;
      d.bestFloor = Math.max(d.bestFloor, floor);
    }, 'tower_floor_clear');
    logger.info(`Tower Floor ${floor} cleared. Next: ${floor + 1}.`);
    this.eventBus.emit(EventNames.TOWER_FLOOR_CLEARED, { floor, shards, next: this.getFloorConfig(floor + 1) });
  }

  onCombatDefeat() {
    const s = this.sliceHandle.get();
    if (!s.activeFloor) return;
    const reached = Math.max(0, s.activeFloor - 1);
    this.sliceHandle.update((d) => {
      d.activeFloor = 0;
      d.bestFloor = Math.max(d.bestFloor, reached);
    }, 'tower_run_end');
    logger.info(`Tower run ended (cleared ${reached}).`);
    this.eventBus.emit(EventNames.TOWER_RUN_ENDED, { reachedFloor: reached, best: this.sliceHandle.get().bestFloor });
  }

  dispose() {
    this.eventBus.off(EventNames.COMBAT_VICTORY, this.onCombatVictory);
    this.eventBus.off(EventNames.COMBAT_DEFEAT, this.onCombatDefeat);
    this.eventBus.off(EventNames.COMBAT_ABORTED, this.onCombatAborted);
  }
}
