import banners from '@/data/banners/banners.json';
import { EventNames } from '@/config/EventNames.js';
import { LoomAttunement } from './LoomAttunement.js';
import { mulberry32 } from '@/utils/prng.js';
import { logger } from '@/utils/logger.js';

const SHARD_CONVERSION_RATES = Object.freeze({
  faint: 5,
  gleaming: 15,
  radiant: 50,
  astral: 150,
  mythic: 500,
  transcendent: 1000
});

const RARITY_ORDER = Object.freeze({
  faint: 1,
  gleaming: 2,
  radiant: 3,
  astral: 4,
  mythic: 5,
  transcendent: 6
});

export class SummoningSystem {
  constructor(eventBus, stateStore, economySystem, heroSystem, rosterSystem) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.economySystem = economySystem;
    this.heroSystem = heroSystem;
    this.rosterSystem = rosterSystem;

    this.bannersMap = new Map();
    banners.forEach(b => this.bannersMap.set(b.id, Object.freeze(b)));

    this.loomAttunement = new LoomAttunement(this.eventBus, this.stateStore);
    this.randomFn = Math.random;

    logger.info('SummoningSystem initialized with Summoning Loom banners.');
  }

  collectSaveState() {
    return this.loomAttunement.sliceHandle.get();
  }

  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.loomAttunement.sliceHandle.update((draft) => {
        Object.assign(draft, state);
      }, 'hydrate_summoning');
    }
  }

  setSeed(seed) {
    if (typeof seed === 'number') {
      this.randomFn = mulberry32(seed);
      logger.info(`SummoningSystem PRNG seed set to: ${seed}`);
    } else {
      this.randomFn = Math.random;
    }
  }

  getBanner(bannerId) {
    return this.bannersMap.get(bannerId) || null;
  }

  listBanners() {
    return Array.from(this.bannersMap.values());
  }

  getPityState(bannerId) {
    return this.loomAttunement.getPityState(bannerId);
  }

  getHistory(bannerId = null) {
    const slice = this.loomAttunement.sliceHandle.get();
    const history = slice.history || [];
    if (bannerId) {
      return history.filter(h => h.bannerId === bannerId);
    }
    return history;
  }

  performSummon(bannerId, count = 1) {
    const banner = this.getBanner(bannerId);
    if (!banner) {
      logger.warn(`SummoningSystem.performSummon failed: Unknown banner "${bannerId}".`);
      return { success: false, reason: 'unknown_banner', results: [], guaranteeApplied: false };
    }

    const totalCost = banner.costAmount * count;
    const canAfford = this.economySystem.spend(banner.costCurrencyId, totalCost, `summon_${bannerId}_x${count}`);

    if (!canAfford) {
      logger.warn(`Summoning failed: Insufficient ${banner.costCurrencyId} for ${count} pull(s).`);
      return { success: false, reason: 'insufficient_funds', results: [], guaranteeApplied: false };
    }

    this.eventBus.emit(EventNames.SUMMON_REQUESTED, { bannerId, count });

    const allHeroes = this.heroSystem.listDefinitions();
    const tempRolls = [];

    // Roll Phase
    for (let i = 0; i < count; i++) {
      const rolledRarity = this.loomAttunement.calculateRarityRoll(banner, this.randomFn);
      const candidates = allHeroes.filter(h => h.rarity === rolledRarity && h.enabled !== false);

      let targetHero = null;
      let isFeaturedHit = false;

      // Handle Featured Banner 50/50 logic
      if (banner.featuredHeroIds && banner.featuredHeroIds.length > 0 && (rolledRarity === 'astral' || rolledRarity === 'mythic')) {
        const pityState = this.getPityState(bannerId);
        const featuredChance = banner.pityRules ? banner.pityRules.featuredGuaranteeChance : 0.5;

        if (pityState.guaranteedFeatured || this.randomFn() < featuredChance) {
          const featuredDef = this.heroSystem.getDefinition(banner.featuredHeroIds[0]);
          if (featuredDef) {
            targetHero = featuredDef;
            isFeaturedHit = true;
          }
        }
      }

      // Fallback to random pick from rarity candidates pool
      if (!targetHero) {
        if (candidates.length > 0) {
          targetHero = candidates[Math.floor(this.randomFn() * candidates.length)];
        } else {
          targetHero = allHeroes[0];
        }
      }

      tempRolls.push({
        rolledRarity,
        targetHero,
        isFeaturedHit
      });
    }

    // 10-Pull Guarantee Check: if none >= guarantee threshold, upgrade the 10th pull
    let guaranteeApplied = false;
    const guaranteeRarity = banner.tenPullGuarantee || 'radiant';
    const guaranteeLevel = RARITY_ORDER[guaranteeRarity] || 3;

    if (count === 10) {
      const hasGuaranteeMet = tempRolls.some(r => (RARITY_ORDER[r.rolledRarity] || 1) >= guaranteeLevel);

      if (!hasGuaranteeMet) {
        guaranteeApplied = true;
        const lastIndex = count - 1;
        const upgradedRarity = guaranteeRarity;
        const candidates = allHeroes.filter(h => h.rarity === upgradedRarity && h.enabled !== false);

        let upgradedHero = null;
        if (candidates.length > 0) {
          upgradedHero = candidates[Math.floor(this.randomFn() * candidates.length)];
        } else {
          upgradedHero = allHeroes[0];
        }

        tempRolls[lastIndex] = {
          rolledRarity: upgradedRarity,
          targetHero: upgradedHero,
          isFeaturedHit: false
        };
      }
    }

    // Fulfillment Phase
    const results = [];
    const newHistoryEntries = [];

    for (let i = 0; i < count; i++) {
      const roll = tempRolls[i];
      const finalRarity = roll.rolledRarity;
      const targetHero = roll.targetHero;

      // Update Pity State with final rarity
      this.loomAttunement.updatePityState(bannerId, finalRarity, roll.isFeaturedHit);

      // Fulfill Pull (New Hero vs Duplicate Conversion)
      const defId = targetHero.id;
      const isNew = !this.rosterSystem.hasHero(defId);
      let duplicateShards = 0;

      if (isNew) {
        this.rosterSystem.grantHero(defId, `summon:${bannerId}`);
      } else {
        this.rosterSystem.registerDuplicate(defId);
        duplicateShards = SHARD_CONVERSION_RATES[finalRarity] || 10;
        this.economySystem.grant('loom_shards', duplicateShards, `duplicate_${defId}`);
      }

      results.push({
        definitionId: defId,
        heroName: targetHero.name,
        title: targetHero.title,
        rarity: finalRarity,
        isNew,
        duplicateShardsGranted: duplicateShards
      });

      newHistoryEntries.push({
        id: `pull_${Date.now()}_${i}_${Math.floor(Math.random()*1000)}`,
        bannerId,
        bannerName: banner.name,
        definitionId: defId,
        heroName: targetHero.name,
        rarity: finalRarity,
        isNew,
        at: Date.now()
      });
    }

    // Transactional History Logging (cap 100 entries)
    this.loomAttunement.sliceHandle.update((draft) => {
      const existing = draft.history || [];
      const updated = [...newHistoryEntries.reverse(), ...existing].slice(0, 100);
      draft.history = updated;
    }, 'add_summon_history');

    logger.info(`Summon Completed: Banner [${bannerId}] x${count} pulls resolved. (Guarantee applied: ${guaranteeApplied})`);

    this.eventBus.emit(EventNames.SUMMON_COMPLETED, {
      bannerId,
      count,
      results,
      guaranteeApplied
    });

    return { success: true, reason: null, results, guaranteeApplied };
  }
}
