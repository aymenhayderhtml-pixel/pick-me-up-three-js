/**
 * SkillExecutor — Pure data-driven skill resolution (M2).
 * Converts a skill definition + battle context into a list of ops
 * that CombatSystem applies transactionally. No state mutation here.
 */
export class SkillExecutor {
  /**
   * @param {Object} skill - Skill def from skills.json (with mechanics).
   * @param {Object} actor - Acting unit snapshot.
   * @param {Array} allies - Alive ally units.
   * @param {Array} enemies - Alive enemy units.
   * @param {Object} primaryTarget - AI/focus-chosen single target.
   * @returns {Array} ops list.
   */
  static resolve(skill, actor, allies, enemies, primaryTarget) {
    const ops = [];
    const kind = skill.kind || 'damage';

    const targetsFor = (spec) => {
      switch (spec) {
        case 'all_enemies': return enemies;
        case 'all_allies': return allies;
        case 'self': return [actor];
        case 'lowest_hp_ally':
          return [allies.slice().sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0]].filter(Boolean);
        case 'highest_atk_ally':
          return [allies.slice().sort((a, b) => b.stats.atk - a.stats.atk)[0]].filter(Boolean);
        default: return [primaryTarget].filter(Boolean);
      }
    };

    // ── Primary effect ──
    if (kind === 'damage') {
      ops.push({
        op: 'damage',
        targets: targetsFor(skill.target),
        mult: skill.power || 1.0,
        hits: skill.hits || 1,
        guaranteedCrit: (skill.effects || []).some(e => e.kind === 'guaranteed_crit')
      });
    } else if (kind === 'heal') {
      ops.push({ op: 'heal', targets: targetsFor(skill.target), pct: skill.power || 0.2 });
    }

    // ── Secondary effects ──
    (skill.effects || []).forEach(e => {
      const targets = targetsFor(e.target || skill.target);
      if (e.kind === 'stun') {
        ops.push({ op: 'status', targets, chance: e.chance || 1, status: { kind: 'stun', durationMs: e.durationMs || 3000 } });
      } else if (e.kind === 'shield') {
        ops.push({ op: 'status', targets, status: { kind: 'shield', valuePct: e.valuePct || 20, durationMs: e.durationMs || 6000 } });
      } else if (e.kind === 'dot') {
        ops.push({ op: 'status', targets, status: { kind: 'dot', valuePct: e.valuePct || 10, tickMs: e.tickMs || 2000, durationMs: e.durationMs || 6000 } });
      } else if (e.kind === 'speed_up') {
        ops.push({ op: 'status', targets, status: { kind: 'speed_up', valuePct: e.valuePct || 15, durationMs: e.durationMs || 6000 } });
      } else if (e.kind === 'gauge_boost') {
        ops.push({ op: 'gauge', targets, value: e.value || 34 });
      } else if (e.kind === 'cleanse') {
        ops.push({ op: 'cleanse', targets });
      }
      // 'guaranteed_crit' consumed by damage op above
    });

    return ops;
  }
}
