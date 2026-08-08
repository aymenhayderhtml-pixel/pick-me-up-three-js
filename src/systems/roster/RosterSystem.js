import { EventNames } from '@/config/EventNames.js';
import { StatCalculator } from '@/systems/hero/StatCalculator.js';
import { logger } from '@/utils/logger.js';

// ── Star Ascension (Synthesis) — Pick-Me-Up core loop ──
const MAX_ASCENSION_TIER = 4;                       // Star Ranks 1..5
const ASCENSION_DUPE_COST  = Object.freeze([2, 3, 4, 5]);        // by target tier index
const ASCENSION_SHARD_COST = Object.freeze([300, 800, 2000, 5000]);
const ASCENSION_LEVELCAP_BONUS = 10;                // +10 level cap per star

export class RosterSystem {
  constructor(eventBus, stateStore, heroSystem, economySystem = null) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.heroSystem = heroSystem;
    this.economySystem = economySystem;

    // Register roster slice in StateStore
    this.sliceHandle = this.stateStore.registerSlice('roster', {
      heroes: [],
      nextSeed: 1
    });

    logger.info('RosterSystem initialized.');
  }

  collectSaveState() {
    return this.sliceHandle.get();
  }

  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => {
        Object.assign(draft, state);
      }, 'hydrate_roster');
    }
  }

  getRoster() {
    return this.sliceHandle.get().heroes;
  }

  getHeroInstance(instanceId) {
    return this.getRoster().find(h => h.instanceId === instanceId) || null;
  }

  hasHero(definitionId) {
    return this.getRoster().some(h => h.definitionId === definitionId);
  }

  registerDuplicate(definitionId) {
    const existing = this.getRoster().find(h => h.definitionId === definitionId);
    if (!existing) {
      logger.warn(`RosterSystem.registerDuplicate failed: No existing instance for definition "${definitionId}".`);
      return null;
    }

    let updatedInstance = null;

    this.sliceHandle.update((draft) => {
      draft.heroes = draft.heroes.map(h => {
        if (h.instanceId === existing.instanceId) {
          updatedInstance = Object.freeze({
            ...h,
            duplicateCount: (h.duplicateCount || 0) + 1
          });
          return updatedInstance;
        }
        return h;
      });
    }, 'register_duplicate');

    logger.info(`Hero duplicate registered: [${existing.instanceId}] (${definitionId}) -> count: ${updatedInstance.duplicateCount}`);

    this.eventBus.emit(EventNames.ROSTER_UPDATED, {
      roster: this.getRoster()
    });

    return updatedInstance;
  }

  grantHero(definitionId, source = 'system') {
    const def = this.heroSystem.getDefinition(definitionId);
    if (!def) {
      logger.warn(`RosterSystem.grantHero failed: Unknown hero definition "${definitionId}".`);
      return null;
    }

    let newInstance = null;

    this.sliceHandle.update((draft) => {
      const seed = draft.nextSeed;
      draft.nextSeed = seed + 1;

      newInstance = Object.freeze({
        instanceId: `inst_${seed}`,
        definitionId,
        level: 1,
        experience: 0,
        ascensionTier: 0,
        skillLevels: def.skillIds.map(() => 1),
        favorite: false,
        obtainedAt: Date.now(),
        source
      });

      draft.heroes = [...draft.heroes, newInstance];
    }, 'grant_hero');

    logger.info(`Hero granted: ${def.name} (${def.title}) [${newInstance.instanceId}]`);

    this.eventBus.emit(EventNames.HERO_ACQUIRED, {
      instance: newInstance,
      definition: def,
      source
    });

    this.eventBus.emit(EventNames.ROSTER_UPDATED, {
      roster: this.getRoster()
    });

    return newInstance;
  }

  grantExperience(instanceId, amount) {
    const instance = this.getHeroInstance(instanceId);
    if (!instance) {
      logger.warn(`RosterSystem.grantExperience failed: Instance "${instanceId}" not found.`);
      return null;
    }

    const def = this.heroSystem.getDefinition(instance.definitionId);
    const rarity = this.heroSystem.getRarity(def.rarity);
    const levelCap = (rarity ? rarity.levelCap : 40) + (instance.ascensionTier || 0) * ASCENSION_LEVELCAP_BONUS;

    if (instance.level >= levelCap) {
      logger.debug(`Hero [${instanceId}] is already at level cap (${levelCap}).`);
      return instance;
    }

    const oldLevel = instance.level;
    let newLevel = instance.level;
    let currentXp = instance.experience + amount;

    // Loop experience level-up calculations up to levelCap
    while (newLevel < levelCap) {
      const requiredXp = StatCalculator.xpToNext(newLevel);
      if (currentXp >= requiredXp) {
        currentXp -= requiredXp;
        newLevel++;
      } else {
        break;
      }
    }

    // Clamp XP if level cap reached
    if (newLevel >= levelCap) {
      currentXp = 0;
    }

    let updatedInstance = null;

    this.sliceHandle.update((draft) => {
      draft.heroes = draft.heroes.map(h => {
        if (h.instanceId === instanceId) {
          updatedInstance = Object.freeze({
            ...h,
            level: newLevel,
            experience: currentXp
          });
          return updatedInstance;
        }
        return h;
      });
    }, 'grant_experience');

    if (newLevel > oldLevel) {
      logger.info(`Hero Leveled Up: [${instanceId}] (${def.name}) L${oldLevel} -> L${newLevel}`);
      this.eventBus.emit(EventNames.HERO_LEVELED_UP, {
        instanceId,
        oldLevel,
        newLevel,
        definition: def
      });
    }

    this.eventBus.emit(EventNames.ROSTER_UPDATED, {
      roster: this.getRoster()
    });

    return updatedInstance;
  }

  toggleFavorite(instanceId) {
    const instance = this.getHeroInstance(instanceId);
    if (!instance) {
      logger.warn(`RosterSystem.toggleFavorite failed: Instance "${instanceId}" not found.`);
      return false;
    }

    let newFavoriteState = false;

    this.sliceHandle.update((draft) => {
      draft.heroes = draft.heroes.map(h => {
        if (h.instanceId === instanceId) {
          newFavoriteState = !h.favorite;
          return Object.freeze({
            ...h,
            favorite: newFavoriteState
          });
        }
        return h;
      });
    }, 'toggle_favorite');

    this.eventBus.emit(EventNames.HERO_FAVORITE_TOGGLED, {
      instanceId,
      favorite: newFavoriteState
    });

    this.eventBus.emit(EventNames.ROSTER_UPDATED, {
      roster: this.getRoster()
    });

    return newFavoriteState;
  }

  // ─── Star Ascension (Synthesis) ───────────────────────────────────────────
  /**
   * Returns cost/affordability info for the next star rank (UI quote).
   * @param {string} instanceId
   * @returns {Object|null}
   */
  getAscensionQuote(instanceId) {
    const instance = this.getHeroInstance(instanceId);
    if (!instance) return null;
    const tier = instance.ascensionTier || 0;
    if (tier >= MAX_ASCENSION_TIER) return { maxed: true, currentStar: tier + 1 };
    return {
      maxed: false,
      currentStar: tier + 1,
      nextStar: tier + 2,
      dupeCost: ASCENSION_DUPE_COST[tier],
      shardCost: ASCENSION_SHARD_COST[tier],
      dupesOwned: instance.duplicateCount || 0,
      shardsOwned: this.economySystem ? this.economySystem.getBalance('loom_shards') : 0
    };
  }

  /**
   * Ascends a hero one Star Rank (PMU synthesis).
   * Payment priority: duplicates first, otherwise Loom Shards.
   * Effects: +10% base stats (statWithAscension), +10 level cap.
   * @param {string} instanceId
   * @returns {{ success: boolean, reason?: string, newStarRank?: number, payMode?: string }}
   */
  ascendStar(instanceId) {
    const instance = this.getHeroInstance(instanceId);
    if (!instance) return { success: false, reason: 'invalid_instance' };

    const currentTier = instance.ascensionTier || 0;
    if (currentTier >= MAX_ASCENSION_TIER) return { success: false, reason: 'max_star' };

    const dupeCost = ASCENSION_DUPE_COST[currentTier];
    const shardCost = ASCENSION_SHARD_COST[currentTier];
    const dups = instance.duplicateCount || 0;

    let payMode = null;
    if (dups >= dupeCost) payMode = 'dupes';
    else if (this.economySystem && this.economySystem.getBalance('loom_shards') >= shardCost) payMode = 'shards';
    else return { success: false, reason: 'insufficient_cost', dupeCost, shardCost };

    if (payMode === 'shards') {
      const ok = this.economySystem.spend('loom_shards', shardCost, `ascend_${instanceId}`);
      if (!ok) return { success: false, reason: 'insufficient_shards' };
    }

    let updated = null;
    this.sliceHandle.update((draft) => {
      draft.heroes = draft.heroes.map(h => {
        if (h.instanceId !== instanceId) return h;
        updated = Object.freeze({
          ...h,
          ascensionTier: currentTier + 1,
          duplicateCount: payMode === 'dupes' ? (dups - dupeCost) : dups
        });
        return updated;
      });
    }, 'ascend_star');

    const def = this.heroSystem.getDefinition(instance.definitionId);
    logger.info(`Hero ASCENDED: [${instanceId}] (${def ? def.name : instanceId}) → Star ${currentTier + 2} (${payMode}).`);
    this.eventBus.emit(EventNames.HERO_ASCENDED, {
      instanceId,
      definition: def,
      newStarRank: currentTier + 2,
      payMode
    });
    this.eventBus.emit(EventNames.ROSTER_UPDATED, { roster: this.getRoster() });
    return { success: true, newStarRank: currentTier + 2, payMode };
  }

  unmakeHero(instanceId, cause = 'hollow_death') {
    const instance = this.getHeroInstance(instanceId);
    if (!instance) return null;
    this.sliceHandle.update((draft) => {
      draft.heroes = draft.heroes.filter(h => h.instanceId !== instanceId);
    }, 'unmake_hero');
    const def = this.heroSystem.getDefinition(instance.definitionId);
    logger.warn(`Hero UNMADE from roster: [${instanceId}] (${def ? def.name : instanceId}) — ${cause}.`);
    this.eventBus.emit(EventNames.HERO_UNMADE, { instance, definition: def, cause, record: { name: def ? def.name : instanceId, level: instance.level, starRank: (instance.ascensionTier || 0) + 1, cause } });
    this.eventBus.emit(EventNames.ROSTER_UPDATED, { roster: this.getRoster() });
    return instance;
  }
}
