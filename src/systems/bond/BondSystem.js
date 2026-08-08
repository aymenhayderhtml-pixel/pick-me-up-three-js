import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

const MAX_BOND_LEVEL = 10;
const BOND_XP_PER_LEVEL = 50;      // xpToNext = level * 50
const BOND_STAT_PCT_PER_LEVEL = 0.005; // +0.5% all stats per level
const BOND_XP_BATTLE = 10;
const BOND_XP_GIFT = 25;

const DIALOGUE_LINES = Object.freeze([
  '...The Hollow took my name. You gave it back.',
  'I stand where you place me, Master.',
  'The other Echoes speak of you with hope now.',
  'My thread is tied to yours. Pull, and I follow.',
  'I dreamed of the Spire before I ever saw it. You made it real.',
  'Train me harder. I will not break.',
  'When you command, my doubt goes quiet.',
  'I would hold the line for you even after death.',
  'The Loom sings when you enter the chamber. I hear it.',
  'Whatever comes beyond the Veil — we face it together, Master.'
]);

/**
 * BondSystem — Resonance Bond v1 (Master ↔ hero relationship).
 * Bond levels grant +0.5% all stats per level, applied globally via
 * StatsComposer.setBondProvider(). XP sources: battles fought, gifts.
 */
export class BondSystem {
  constructor(eventBus, stateStore, inventorySystem, formationSystem, rosterSystem, heroSystem) {
    this.eventBus = eventBus;
    this.inventorySystem = inventorySystem;
    this.formationSystem = formationSystem;
    this.rosterSystem = rosterSystem;
    this.heroSystem = heroSystem;

    this.sliceHandle = stateStore.registerSlice('bonds', { bonds: {} });

    this.onCombatVictory = this.onCombatVictory.bind(this);
    this.eventBus.on(EventNames.COMBAT_VICTORY, this.onCombatVictory);
    logger.info('BondSystem initialized (Resonance Bond v1).');
  }

  collectSaveState() { return this.sliceHandle.get(); }
  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => Object.assign(draft, state), 'hydrate_bonds');
    }
  }

  getBond(definitionId) {
    const b = this.sliceHandle.get().bonds[definitionId];
    return b || { level: 1, xp: 0, giftsGiven: 0 };
  }

  /** Stat multiplier consumed by StatsComposer's bond provider. */
  getMultiplier(definitionId) {
    return 1 + (this.getBond(definitionId).level - 1) * BOND_STAT_PCT_PER_LEVEL;
  }

  getDialogue(definitionId) {
    const level = this.getBond(definitionId).level;
    return DIALOGUE_LINES[Math.min(level, MAX_BOND_LEVEL) - 1];
  }

  grantBondXp(definitionId, amount, reason = 'system') {
    const bond = this.getBond(definitionId);
    if (bond.level >= MAX_BOND_LEVEL) return bond;
    let level = bond.level;
    let xp = bond.xp + amount;
    let leveled = false;
    while (level < MAX_BOND_LEVEL && xp >= level * BOND_XP_PER_LEVEL) {
      xp -= level * BOND_XP_PER_LEVEL;
      level++;
      leveled = true;
    }
    if (level >= MAX_BOND_LEVEL) xp = 0;

    this.sliceHandle.update((draft) => {
      draft.bonds = { ...draft.bonds, [definitionId]: { level, xp, giftsGiven: bond.giftsGiven } };
    }, `bond_xp_${reason}`);

    this.eventBus.emit(EventNames.BOND_UPDATED, { definitionId, level, xp });
    if (leveled) {
      const def = this.heroSystem.getDefinition(definitionId);
      logger.info(`Resonance Bond LEVELED: ${def ? def.name : definitionId} → Lv ${level}.`);
      this.eventBus.emit(EventNames.BOND_LEVELED_UP, { definitionId, name: def ? def.name : definitionId, level });
    }
    return this.getBond(definitionId);
  }

  giveGift(definitionId, itemId) {
    if (!this.inventorySystem.consumeItem(itemId, 1, 'bond_gift')) return false;
    this.sliceHandle.update((draft) => {
      const b = draft.bonds[definitionId] || { level: 1, xp: 0, giftsGiven: 0 };
      draft.bonds = { ...draft.bonds, [definitionId]: { ...b, giftsGiven: b.giftsGiven + 1 } };
    }, 'bond_gift_count');
    this.grantBondXp(definitionId, BOND_XP_GIFT, 'gift');
    return true;
  }

  onCombatVictory() {
    if (!this.formationSystem || !this.rosterSystem) return;
    this.formationSystem.getSlots().forEach((instId) => {
      if (!instId) return;
      const inst = this.rosterSystem.getHeroInstance(instId);
      if (inst) this.grantBondXp(inst.definitionId, BOND_XP_BATTLE, 'battle');
    });
  }

  dispose() {
    this.eventBus.off(EventNames.COMBAT_VICTORY, this.onCombatVictory);
  }
}
