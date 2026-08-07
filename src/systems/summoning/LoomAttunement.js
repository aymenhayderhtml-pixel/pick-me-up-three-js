import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class LoomAttunement {
  constructor(eventBus, stateStore) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;

    // Register summoning slice in StateStore
    this.sliceHandle = this.stateStore.registerSlice('summoning', {
      pityStates: {},
      history: []
    });

    logger.info('LoomAttunement initialized.');
  }

  getPityState(bannerId) {
    const pityStates = this.sliceHandle.get().pityStates;
    return pityStates[bannerId] || {
      pullsSinceLastHighRarity: 0,
      pullsSinceLastFeatured: 0,
      guaranteedFeatured: false
    };
  }

  getPullsSinceLastHighRarity(bannerId = 'standard_loom') {
    const pity = this.getPityState(bannerId);
    return pity ? pity.pullsSinceLastHighRarity : 0;
  }

  calculateRarityRoll(bannerDef, randomFn = Math.random) {
    const pity = this.getPityState(bannerDef.id);
    const rules = bannerDef.pityRules || { softPityStart: 60, hardPityGuarantee: 80 };
    const pulls = pity.pullsSinceLastHighRarity;

    // Hard Pity Guarantee at pull 80 (pullsSinceLastHighRarity === 79)
    if (pulls >= rules.hardPityGuarantee - 1) {
      // 80% Astral, 20% Mythic
      return randomFn() < 0.8 ? 'astral' : 'mythic';
    }

    // Copy base weights
    const weights = {};
    bannerDef.rates.forEach(r => { weights[r.rarity] = r.weight; });

    // Soft Pity Probability Boost starting at pull 60
    if (pulls >= rules.softPityStart - 1) {
      const softPityPulls = pulls - (rules.softPityStart - 1) + 1;
      const boostFactor = 1 + softPityPulls * 0.5; // Scale high-rarity weight
      if (weights['astral']) weights['astral'] = Math.round(weights['astral'] * boostFactor);
      if (weights['mythic']) weights['mythic'] = Math.round(weights['mythic'] * boostFactor);
    }

    // Weighted random selection
    let totalWeight = 0;
    Object.values(weights).forEach(w => { totalWeight += w; });

    let roll = randomFn() * totalWeight;
    for (const [rarity, weight] of Object.entries(weights)) {
      if (roll < weight) {
        return rarity;
      }
      roll -= weight;
    }

    return 'faint';
  }


  updatePityState(bannerId, rolledRarity, isFeatured = false) {
    const isHighRarity = (rolledRarity === 'astral' || rolledRarity === 'mythic');
    let updatedPity = null;

    this.sliceHandle.update((draft) => {
      const current = draft.pityStates[bannerId] || {
        pullsSinceLastHighRarity: 0,
        pullsSinceLastFeatured: 0,
        guaranteedFeatured: false
      };

      let newHighRarityPulls = current.pullsSinceLastHighRarity + 1;
      let newFeaturedPulls = current.pullsSinceLastFeatured + 1;
      let newGuaranteed = current.guaranteedFeatured;

      if (isHighRarity) {
        newHighRarityPulls = 0;
        if (isFeatured) {
          newFeaturedPulls = 0;
          newGuaranteed = false;
        } else if (current.guaranteedFeatured) {
          newGuaranteed = false;
        } else {
          newGuaranteed = true; // Lost 50/50, next high-rarity is guaranteed featured
        }
      }

      updatedPity = Object.freeze({
        pullsSinceLastHighRarity: newHighRarityPulls,
        pullsSinceLastFeatured: newFeaturedPulls,
        guaranteedFeatured: newGuaranteed
      });

      draft.pityStates = {
        ...draft.pityStates,
        [bannerId]: updatedPity
      };
    }, 'update_pity');

    this.eventBus.emit(EventNames.SUMMON_PITY_UPDATED, {
      bannerId,
      pityState: updatedPity
    });

    return updatedPity;
  }
}
