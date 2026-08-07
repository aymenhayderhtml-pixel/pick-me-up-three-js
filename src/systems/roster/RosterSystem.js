import { EventNames } from '@/config/EventNames.js';
import { StatCalculator } from '@/systems/hero/StatCalculator.js';
import { logger } from '@/utils/logger.js';

export class RosterSystem {
  constructor(eventBus, stateStore, heroSystem) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.heroSystem = heroSystem;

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
    const levelCap = rarity ? rarity.levelCap : 40;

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
}
