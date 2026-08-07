import banners from '@/data/banners/banners.json';
import { EventNames } from '@/config/EventNames.js';
import { LoomAttunement } from './LoomAttunement.js';
import { logger } from '@/utils/logger.js';

const SHARD_CONVERSION_RATES = Object.freeze({
  faint: 5,
  gleaming: 15,
  radiant: 50,
  astral: 150,
  mythic: 500,
  transcendent: 1000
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

    logger.info('SummoningSystem initialized with Summoning Loom banners.');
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

  performSummon(bannerId, count = 1) {
    const banner = this.getBanner(bannerId);
    if (!banner) {
      logger.warn(`SummoningSystem.performSummon failed: Unknown banner "${bannerId}".`);
      return { success: false, reason: 'unknown_banner', results: [] };
    }

    const totalCost = banner.costAmount * count;
    const canAfford = this.economySystem.spend(banner.costCurrencyId, totalCost, `summon_${bannerId}_x${count}`);

    if (!canAfford) {
      logger.warn(`Summoning failed: Insufficient ${banner.costCurrencyId} for ${count} pull(s).`);
      return { success: false, reason: 'insufficient_funds', results: [] };
    }

    this.eventBus.emit(EventNames.SUMMON_REQUESTED, { bannerId, count });

    const results = [];
    const allHeroes = this.heroSystem.listDefinitions();

    for (let i = 0; i < count; i++) {
      const rolledRarity = this.loomAttunement.calculateRarityRoll(banner);
      const candidates = allHeroes.filter(h => h.rarity === rolledRarity && h.enabled !== false);

      let targetHero = null;
      let isFeaturedHit = false;

      // Handle Featured Banner 50/50 logic
      if (banner.featuredHeroIds && banner.featuredHeroIds.length > 0 && (rolledRarity === 'astral' || rolledRarity === 'mythic')) {
        const pityState = this.getPityState(bannerId);
        const featuredChance = banner.pityRules ? banner.pityRules.featuredGuaranteeChance : 0.5;

        if (pityState.guaranteedFeatured || Math.random() < featuredChance) {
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
          targetHero = candidates[Math.floor(Math.random() * candidates.length)];
        } else {
          // Fallback to first hero if pool empty
          targetHero = allHeroes[0];
        }
      }

      // Update Pity State
      this.loomAttunement.updatePityState(bannerId, rolledRarity, isFeaturedHit);

      // Fulfill Pull (New Hero vs Duplicate Conversion)
      const defId = targetHero.id;
      const isNew = !this.rosterSystem.hasHero(defId);
      let duplicateShards = 0;

      if (isNew) {
        this.rosterSystem.grantHero(defId, `summon:${bannerId}`);
      } else {
        this.rosterSystem.registerDuplicate(defId);
        duplicateShards = SHARD_CONVERSION_RATES[rolledRarity] || 10;
        this.economySystem.grant('loom_shards', duplicateShards, `duplicate_${defId}`);
      }

      results.push({
        definitionId: defId,
        heroName: targetHero.name,
        title: targetHero.title,
        rarity: rolledRarity,
        isNew,
        duplicateShardsGranted: duplicateShards
      });
    }

    logger.info(`Summon Completed: Banner [${bannerId}] x${count} pulls resolved.`);

    this.eventBus.emit(EventNames.SUMMON_COMPLETED, {
      bannerId,
      count,
      results
    });

    return { success: true, reason: null, results };
  }
}
