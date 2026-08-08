import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

/** +2% team stats per fallen Echo (Memory Echo blessing). */
const BLESSING_PCT_PER_FALLEN = 2;

/**
 * MemorialSystem — Hollow Death (permadeath) orchestrator.
 * Listens to COMBAT_UNIT_DIED; when the configured doctrine is active,
 * records the fallen hero on the Quiet Wall and unmakes them from the roster.
 */
export class MemorialSystem {
  constructor(eventBus, stateStore, settingsSystem, missionSystem, rosterSystem, heroSystem, formationSystem) {
    this.eventBus = eventBus;
    this.settingsSystem = settingsSystem;
    this.missionSystem = missionSystem;
    this.rosterSystem = rosterSystem;
    this.heroSystem = heroSystem;
    this.formationSystem = formationSystem;

    this.sliceHandle = stateStore.registerSlice('memorial', { fallen: [] });

    this.onUnitDied = this.onUnitDied.bind(this);
    this.eventBus.on(EventNames.COMBAT_UNIT_DIED, this.onUnitDied);
    logger.info('MemorialSystem initialized (Quiet Wall).');
  }

  collectSaveState() { return this.sliceHandle.get(); }
  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => Object.assign(draft, state), 'hydrate_memorial');
    }
  }

  isEnabledForCurrentContext() {
    const mode = this.settingsSystem ? (this.settingsSystem.getSettings().hollowDeathMode || 'off') : 'off';
    if (mode === 'always') return true;
    if (mode === 'campaign') return !!this.missionSystem?.getActiveMission();
    return false;
  }

  onUnitDied({ unitId, side }) {
    if (side !== 'hero') return;
    if (!this.isEnabledForCurrentContext()) return;
    const instance = this.rosterSystem.getHeroInstance(unitId);
    if (!instance) return; // already unmade or stale id

    const def = this.heroSystem.getDefinition(instance.definitionId);
    const mission = this.missionSystem ? this.missionSystem.getActiveMission() : null;
    const record = Object.freeze({
      instanceId: unitId,
      definitionId: instance.definitionId,
      name: def ? def.name : unitId,
      title: def ? def.title : '',
      rarity: def ? def.rarity : 'faint',
      role: def ? def.role : 'vanguard',
      level: instance.level,
      starRank: (instance.ascensionTier || 0) + 1,
      cause: mission ? mission.name : 'Proving Grounds',
      at: Date.now()
    });

    this.sliceHandle.update((draft) => { draft.fallen = [record, ...draft.fallen]; }, 'memorial_record');

    // Clear any formation slot holding the unmade hero
    const idx = this.formationSystem.getSlots().indexOf(unitId);
    if (idx >= 0) this.formationSystem.clearSlot(idx);

    // Permanently remove from roster
    this.rosterSystem.unmakeHero(unitId, record.cause);

    logger.warn(`HOLLOW DEATH: ${record.name} (L${record.level}) has been UNMADE at [${record.cause}].`);
    this.eventBus.emit(EventNames.MEMORIAL_UPDATED, { record });
  }

  getFallen() { return this.sliceHandle.get().fallen; }
  getBlessingPercent() { return this.getFallen().length * BLESSING_PCT_PER_FALLEN; }

  dispose() {
    this.eventBus.off(EventNames.COMBAT_UNIT_DIED, this.onUnitDied);
  }
}
