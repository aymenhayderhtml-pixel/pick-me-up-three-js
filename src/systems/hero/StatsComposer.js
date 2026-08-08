import { StatCalculator } from './StatCalculator.js';
import { StatKeys } from '@/config/StatKeys.js';

const FLAT_KEYS = new Set(['hp', 'atk', 'def', 'spd']);

export class StatsComposer {
  /** Optional global provider: (defId) => multiplier (set once by App via BondSystem). */
  static bondProvider = null;
  static setBondProvider(fn) { StatsComposer.bondProvider = fn; }

  static compose(defId, baseStats, growthStats, level, ascensionTier = 0, equipmentBonuses = {}) {
    const raw = StatCalculator.calculateStats(defId, baseStats, growthStats, level, ascensionTier);
    const mult = StatsComposer.bondProvider ? StatsComposer.bondProvider(defId) : 1;
    const base = {};
    Object.keys(raw).forEach(key => {
      const v = raw[key] * (mult || 1);
      base[key] = FLAT_KEYS.has(key) ? Math.floor(v) : Math.round(v * 10000) / 10000;
    });
    const total = { ...base };
    const bonuses = {};
    const keys = [StatKeys.HP, StatKeys.ATK, StatKeys.DEF, StatKeys.SPD, StatKeys.CRIT, StatKeys.RES];
    keys.forEach(key => {
      const bonus = equipmentBonuses[key] || 0;
      bonuses[key] = bonus;
      total[key] = (total[key] || 0) + bonus;
    });
    return Object.freeze({
      base: Object.freeze(base),
      bonuses: Object.freeze(bonuses),
      total: Object.freeze(total)
    });
  }
}
