import equipmentData from '@/data/equipment/equipment.json';
import affixesData from '@/data/equipment/affixes.json';
import { EventNames } from '@/config/EventNames.js';
import { mulberry32 } from '@/utils/prng.js';
import { logger } from '@/utils/logger.js';

const AFFIX_COUNT_BY_RARITY = Object.freeze({
  faint: 0,
  gleaming: 1,
  radiant: 1,
  astral: 2,
  mythic: 2,
  transcendent: 3
});

const RARITY_MULTIPLIERS = Object.freeze({
  faint: 1,
  gleaming: 2,
  radiant: 3,
  astral: 4,
  mythic: 5,
  transcendent: 6
});

/** M6 Quality Tiers: stat multipliers applied on top of enhancement. */
export const QUALITY_MULTS = Object.freeze([1.0, 1.15, 1.3, 1.5, 1.75]);
export const QUALITY_NAMES = Object.freeze(['Common', 'Fine', 'Rare', 'Epic', 'Legendary']);
export const QUALITY_COLORS = Object.freeze(['#94a3b8', '#10b981', '#38bdf8', '#8b5cf6', '#e5b849']);

export class EquipmentSystem {
  constructor(eventBus, stateStore, inventorySystem, economySystem) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.inventorySystem = inventorySystem;
    this.economySystem = economySystem;

    this.equipmentMap = new Map();
    this.affixesMap = new Map();

    equipmentData.forEach(e => this.equipmentMap.set(e.id, Object.freeze(e)));
    affixesData.forEach(a => this.affixesMap.set(a.id, Object.freeze(a)));

    this.randomFn = Math.random;
    this.instanceSeed = 1;

    // Register equipment slice in StateStore
    this.sliceHandle = this.stateStore.registerSlice('equipment', {
      loadouts: {} // { [heroInstanceId]: { weapon: eqId, armor: eqId, ... } }
    });

    logger.info('EquipmentSystem domain logic initialized.');
  }

  collectSaveState() {
    return this.sliceHandle.get();
  }

  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => {
        Object.assign(draft, state);
      }, 'hydrate_equipment');
    }
  }


  setSeed(seed) {
    if (typeof seed === 'number') {
      this.randomFn = mulberry32(seed);
      logger.info(`EquipmentSystem PRNG seed set to: ${seed}`);
    } else {
      this.randomFn = Math.random;
    }
  }

  getEquipmentDef(defId) {
    return this.equipmentMap.get(defId) || null;
  }

  getAffixDef(affixId) {
    return this.affixesMap.get(affixId) || null;
  }

  getLoadout(heroInstanceId) {
    const loadouts = this.sliceHandle.get().loadouts;
    return loadouts[heroInstanceId] || {};
  }

  grantEquipment(defId, source = 'system', opts = {}) {
    const def = this.getEquipmentDef(defId);
    if (!def) {
      logger.warn(`EquipmentSystem.grantEquipment failed: Unknown definition "${defId}".`);
      return null;
    }

    const instanceId = `eq_${this.instanceSeed++}`;
    const affixCount = AFFIX_COUNT_BY_RARITY[def.rarity] || 0;
    const rolledAffixes = [];
    const availableAffixes = [...affixesData];

    for (let i = 0; i < affixCount && availableAffixes.length > 0; i++) {
      const idx = Math.floor(this.randomFn() * availableAffixes.length);
      const affixDef = availableAffixes.splice(idx, 1)[0];

      let value = 0;
      if (affixDef.mode === 'flat') {
        value = Math.floor(affixDef.min + this.randomFn() * (affixDef.max - affixDef.min + 1));
      } else {
        value = Math.round((affixDef.min + this.randomFn() * (affixDef.max - affixDef.min)) * 10) / 10;
      }

      rolledAffixes.push({
        affixId: affixDef.id,
        statKey: affixDef.statKey,
        mode: affixDef.mode,
        value
      });
    }

    const newInstance = Object.freeze({
      instanceId,
      definitionId: defId,
      enhancementTier: 0,
      qualityTier: Math.max(1, Math.min(5, opts.qualityTier || 1)),
      affixes: rolledAffixes,
      boundHeroInstanceId: null,
      obtainedAt: Date.now(),
      source
    });

    this.inventorySystem.addEquipmentInstance(newInstance);

    logger.info(`Equipment Granted: ${def.name} [${instanceId}] (${source})`);
    this.eventBus.emit(EventNames.EQUIPMENT_GRANTED, { instance: newInstance, definition: def });
    return newInstance;
  }

  equip(equipmentInstanceId, heroInstanceId) {
    const instance = this.inventorySystem.getEquipmentInstance(equipmentInstanceId);
    if (!instance) {
      logger.warn(`EquipmentSystem.equip failed: Instance "${equipmentInstanceId}" not found.`);
      return false;
    }

    const def = this.getEquipmentDef(instance.definitionId);
    const slot = def.slot;

    // 1. If item is bound to another hero, unequip it from that hero first
    if (instance.boundHeroInstanceId && instance.boundHeroInstanceId !== heroInstanceId) {
      this.unequip(instance.boundHeroInstanceId, slot);
    }

    // 2. If target hero already has item in this slot, unequip current item
    const currentHeroLoadout = this.getLoadout(heroInstanceId);
    if (currentHeroLoadout[slot]) {
      this.unequip(heroInstanceId, slot);
    }

    // 3. Update loadout slice and bound hero property
    this.sliceHandle.update((draft) => {
      const heroLoadout = draft.loadouts[heroInstanceId] || {};
      draft.loadouts = {
        ...draft.loadouts,
        [heroInstanceId]: {
          ...heroLoadout,
          [slot]: equipmentInstanceId
        }
      };
    }, 'equip_item');

    const updatedInstance = { ...instance, boundHeroInstanceId: heroInstanceId };
    this.inventorySystem.updateEquipmentInstance(updatedInstance);

    logger.info(`Equipment Equipped: [${equipmentInstanceId}] -> Hero [${heroInstanceId}] (Slot: ${slot})`);
    this.eventBus.emit(EventNames.EQUIPMENT_EQUIPPED, {
      equipmentInstanceId,
      heroInstanceId,
      slot
    });

    return true;
  }

  unequip(heroInstanceId, slot) {
    const loadout = this.getLoadout(heroInstanceId);
    const equipmentInstanceId = loadout[slot];
    if (!equipmentInstanceId) return false;

    this.sliceHandle.update((draft) => {
      const heroLoadout = { ...draft.loadouts[heroInstanceId] };
      delete heroLoadout[slot];
      draft.loadouts = {
        ...draft.loadouts,
        [heroInstanceId]: heroLoadout
      };
    }, 'unequip_item');

    const instance = this.inventorySystem.getEquipmentInstance(equipmentInstanceId);
    if (instance) {
      const updatedInstance = { ...instance, boundHeroInstanceId: null };
      this.inventorySystem.updateEquipmentInstance(updatedInstance);
    }

    logger.info(`Equipment Unequipped: Slot [${slot}] from Hero [${heroInstanceId}]`);
    this.eventBus.emit(EventNames.EQUIPMENT_UNEQUIPPED, {
      equipmentInstanceId,
      heroInstanceId,
      slot
    });

    return true;
  }

  enhance(equipmentInstanceId) {
    const instance = this.inventorySystem.getEquipmentInstance(equipmentInstanceId);
    if (!instance) return false;

    if (instance.enhancementTier >= 5) {
      logger.warn(`Equipment.enhance failed: Instance [${equipmentInstanceId}] is already at max enhancement tier (+5).`);
      return false;
    }

    const cost = 20 + 10 * instance.enhancementTier;
    const canAfford = this.economySystem.spend('starforge_alloys', cost, `enhance_${equipmentInstanceId}`);
    if (!canAfford) {
      logger.warn(`Equipment.enhance failed: Insufficient Starforge Alloys. Required: ${cost}`);
      return false;
    }

    const newTier = instance.enhancementTier + 1;
    const updatedInstance = { ...instance, enhancementTier: newTier };
    this.inventorySystem.updateEquipmentInstance(updatedInstance);

    logger.info(`Equipment Enhanced: [${equipmentInstanceId}] -> +${newTier}`);
    this.eventBus.emit(EventNames.EQUIPMENT_ENHANCED, {
      instance: updatedInstance,
      newTier
    });

    return true;
  }

  salvage(equipmentInstanceId) {
    const instance = this.inventorySystem.getEquipmentInstance(equipmentInstanceId);
    if (!instance) return false;

    const def = this.getEquipmentDef(instance.definitionId);

    // Auto-unequip if equipped on hero
    if (instance.boundHeroInstanceId) {
      this.unequip(instance.boundHeroInstanceId, def.slot);
    }

    // Remove from inventory container
    this.inventorySystem.removeEquipmentInstance(equipmentInstanceId);

    // Grant materials yield
    const mult = RARITY_MULTIPLIERS[def.rarity] || 1;
    const remnantCount = mult;
    const alloyCount = 5 * mult;

    this.inventorySystem.addItem('item.hollow_remnant', remnantCount, 'salvage_gear');
    this.economySystem.grant('starforge_alloys', alloyCount, 'salvage_gear');

    logger.info(`Equipment Salvaged: [${equipmentInstanceId}] (${def.name}) -> Yield: +${remnantCount} Remnants, +${alloyCount} Alloys`);
    this.eventBus.emit(EventNames.EQUIPMENT_SCRAPPED, {
      equipmentInstanceId,
      definition: def,
      remnantYield: remnantCount,
      alloyYield: alloyCount
    });

    return true;
  }

  getEquippedBonuses(heroInstanceId) {
    const loadout = this.getLoadout(heroInstanceId);
    const totals = { hp: 0, atk: 0, def: 0, spd: 0, crit: 0, res: 0 };

    for (const [slot, eqId] of Object.entries(loadout)) {
      const instance = this.inventorySystem.getEquipmentInstance(eqId);
      if (!instance) continue;

      const def = this.getEquipmentDef(instance.definitionId);
      if (!def) continue;

      // Base stat scaling with enhancement tier (+5% per tier) & quality tier multiplier
      const qualityMult = QUALITY_MULTS[(instance.qualityTier || 1) - 1] || 1;
      const tierMult = (1 + 0.05 * instance.enhancementTier) * qualityMult;
      for (const [statKey, baseVal] of Object.entries(def.baseStats)) {
        totals[statKey] = (totals[statKey] || 0) + Math.round(baseVal * tierMult);
      }

      // Add affixes
      instance.affixes.forEach(aff => {
        if (aff.mode === 'flat') {
          totals[aff.statKey] = (totals[aff.statKey] || 0) + aff.value;
        } else {
          // Store percent affixes as flat approximation or percent adder
          totals[aff.statKey] = (totals[aff.statKey] || 0) + Math.round(aff.value);
        }
      });
    }

    return totals;
  }

  /**
   * M6 Reforge: rerolls affixes (optionally locking one index).
   * Cost: 30 Alloys + 50 Shards. Refunds alloys if shard check fails.
   */
  reforgeAffixes(instanceId, lockIndex = null) {
    const instance = this.inventorySystem.getEquipmentInstance(instanceId);
    if (!instance) return { success: false, reason: 'invalid_instance' };
    if (!instance.affixes || instance.affixes.length === 0) return { success: false, reason: 'no_affixes' };
    if (!this.economySystem.spend('starforge_alloys', 30, `reforge_${instanceId}`)) return { success: false, reason: 'insufficient_alloys' };
    if (!this.economySystem.spend('loom_shards', 50, `reforge_${instanceId}`)) {
      this.economySystem.grant('starforge_alloys', 30, 'reforge_refund');
      return { success: false, reason: 'insufficient_shards' };
    }
    const newAffixes = instance.affixes.map((aff, i) => {
      if (i === lockIndex) return aff;
      const pool = affixesData.filter(a => a.id !== aff.affixId);
      const pick = pool[Math.floor(this.randomFn() * pool.length)] || aff;
      const value = pick.mode === 'flat'
        ? Math.floor(pick.min + this.randomFn() * (pick.max - pick.min + 1))
        : Math.round((pick.min + this.randomFn() * (pick.max - pick.min)) * 10) / 10;
      return { affixId: pick.id, statKey: pick.statKey, mode: pick.mode, value };
    });
    const updated = { ...instance, affixes: newAffixes };
    this.inventorySystem.updateEquipmentInstance(updated);
    logger.info(`Equipment REFORGED: [${instanceId}] (lock: ${lockIndex}).`);
    this.eventBus.emit(EventNames.EQUIPMENT_REFORGED, { instanceId, affixes: newAffixes });
    return { success: true, affixes: newAffixes };
  }
}
