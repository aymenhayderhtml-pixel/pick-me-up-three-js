import { StatCalculator } from './StatCalculator.js';
import { StatKeys } from '@/config/StatKeys.js';

export class StatsComposer {
  static compose(defId, baseStats, growthStats, level, ascensionTier = 0, equipmentBonuses = {}) {
    const base = StatCalculator.calculateStats(defId, baseStats, growthStats, level, ascensionTier);
    const total = { ...base };
    const bonuses = {};

    const keys = [StatKeys.HP, StatKeys.ATK, StatKeys.DEF, StatKeys.SPD, StatKeys.CRIT, StatKeys.RES];

    keys.forEach(key => {
      const bonus = equipmentBonuses[key] || 0;
      bonuses[key] = bonus;
      total[key] = (total[key] || 0) + bonus;
    });

    return Object.freeze({
      base,
      bonuses: Object.freeze(bonuses),
      total: Object.freeze(total)
    });
  }
}
