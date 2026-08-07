import { StatKeys } from '@/config/StatKeys.js';

class BoundedCache {
  constructor(maxSize = 512) {
    this.maxSize = maxSize;
    this.map = new Map();
  }

  get(key) {
    return this.map.get(key);
  }

  set(key, value) {
    if (this.map.size >= this.maxSize && !this.map.has(key)) {
      const firstKey = this.map.keys().next().value;
      this.map.delete(firstKey);
    }
    this.map.set(key, value);
  }
}

const statCache = new BoundedCache(512);

export class StatCalculator {
  static statAtLevel(base, growth, level) {
    return Math.floor(base + growth * (level - 1));
  }

  static statWithAscension(stat, tier) {
    return Math.floor(stat * (1 + 0.1 * tier));
  }

  static xpToNext(level) {
    return Math.round(50 * Math.pow(level, 1.35));
  }

  static calculateStats(defId, baseStats, growthStats, level, ascensionTier = 0) {
    if (!baseStats || !growthStats) return {};

    const cacheKey = `${defId}:${level}:${ascensionTier}`;
    const cached = statCache.get(cacheKey);
    if (cached) return cached;

    const stats = {};
    const keys = [StatKeys.HP, StatKeys.ATK, StatKeys.DEF, StatKeys.SPD, StatKeys.CRIT, StatKeys.RES];

    keys.forEach(key => {
      const base = baseStats[key] || 0;
      const growth = growthStats[key] || 0;
      const levelStat = this.statAtLevel(base, growth, level);
      stats[key] = this.statWithAscension(levelStat, ascensionTier);
    });

    const frozenStats = Object.freeze(stats);
    statCache.set(cacheKey, frozenStats);
    return frozenStats;
  }
}
