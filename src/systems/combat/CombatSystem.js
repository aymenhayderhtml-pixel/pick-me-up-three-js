import { EventNames } from '@/config/EventNames.js';
import { StatsComposer } from '@/systems/hero/StatsComposer.js';
import { SkillExecutor } from './SkillExecutor.js';
import { mulberry32 } from '@/utils/prng.js';
import { AppConfig } from '@/config/AppConfig.js';
import { logger } from '@/utils/logger.js';

const COMMAND_CHARGES_PER_BATTLE = 3;

/**
 * CombatSystem — Deterministic real-time battle engine (M2: Real Combat).
 * Now features: data-driven skills, statuses (stun/shield/dot/buffs),
 * enemy AI profiles, boss enrage, and the Master Command Wheel.
 */
export class CombatSystem {
  constructor(eventBus, stateStore, engine, heroSystem, rosterSystem, equipmentSystem,
              enemySystem, formationSystem, economySystem, inventorySystem, memorialSystem = null) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.engine = engine;
    this.heroSystem = heroSystem;
    this.rosterSystem = rosterSystem;
    this.equipmentSystem = equipmentSystem;
    this.enemySystem = enemySystem;
    this.formationSystem = formationSystem;
    this.economySystem = economySystem;
    this.inventorySystem = inventorySystem;
    this.memorialSystem = memorialSystem;
    this.activeBattle = null;
    this.randomFn = Math.random;
    this.focusTargetId = null;
    this.commandCharges = 0;
    this.onFixedUpdate = this.onFixedUpdate.bind(this);
    logger.info('CombatSystem initialized battle simulation engine (M2 skills/statuses/commands).');
  }

  // ─── Battle Lifecycle ────────────────────────────────────────────────────
  startBattle(tier = 1, battleSeed = null, options = {}) {
    if (this.activeBattle) this.abortBattle('new_battle_requested');
    const validation = this.formationSystem.validateFormation();
    if (!validation.isValid) {
      logger.warn(`CombatSystem.startBattle failed: ${validation.reason}`);
      return false;
    }
    const seed = battleSeed !== null ? battleSeed : (AppConfig.debug?.battleSeed || Math.floor(Math.random() * 1000000));
    this.randomFn = mulberry32(seed);
    this.focusTargetId = null;
    this.commandCharges = COMMAND_CHARGES_PER_BATTLE;

    const towerCfg = options.tower || null;
    const heroMult = towerCfg && towerCfg.modifier ? (towerCfg.modifier.heroMult || 1) : 1;
    const blessMult = (1 + (this.memorialSystem ? this.memorialSystem.getBlessingPercent() : 0) / 100) * heroMult;

    // 1. Snapshot Hero Units
    const slots = this.formationSystem.getSlots();
    const heroUnits = [];
    slots.forEach((instId, slotIdx) => {
      if (!instId) return;
      const inst = this.rosterSystem.getHeroInstance(instId);
      if (!inst) return;
      const def = this.heroSystem.getDefinition(inst.definitionId);
      if (!def) return;
      const eqBonuses = this.equipmentSystem.getEquippedBonuses(inst.instanceId);
      const composed = StatsComposer.compose(def.id, def.baseStats, def.growthStats, inst.level, inst.ascensionTier, eqBonuses);
      heroUnits.push({
        unitId: inst.instanceId, side: 'hero', name: def.name, definitionId: def.id,
        rarity: def.rarity, role: def.role, slot: slotIdx,
        hp: Math.round(composed.total.hp * blessMult),
        maxHp: Math.round(composed.total.hp * blessMult),
        stats: blessMult === 1 ? composed.total : Object.freeze({
          ...composed.total,
          hp: Math.round(composed.total.hp * blessMult),
          atk: Math.round(composed.total.atk * blessMult),
          def: Math.round(composed.total.def * blessMult)
        }),
        timerMs: 0, gauge: 0, alive: true, statuses: [], cooldowns: {}
      });
    });

    // 2. Snapshot Enemy Units
    const wave = towerCfg ? this.enemySystem.composeTowerWave(towerCfg.floor) : this.enemySystem.composeWave(tier);
    const tierMults = { 1: 1.0, 2: 1.6, 3: 2.4 };
    let mult = tierMults[tier] || 1.0;
    if (towerCfg) mult *= (towerCfg.statMult || 1) * ((towerCfg.modifier && towerCfg.modifier.enemyMult) || 1);
    const enemyUnits = wave.map((enemy, idx) => {
      const def = enemy.definition;
      const scaledHp = Math.round(def.baseStats.hp * mult);
      return {
        unitId: enemy.unitId, side: 'enemy', name: def.name, definitionId: def.id,
        family: def.family, behaviorProfile: def.behaviorProfile, slot: idx,
        hp: scaledHp, maxHp: scaledHp,
        stats: {
          hp: scaledHp, atk: Math.round(def.baseStats.atk * mult),
          def: Math.round(def.baseStats.def * mult), spd: Math.round(def.baseStats.spd * mult),
          crit: def.baseStats.crit, res: def.baseStats.res
        },
        timerMs: 0, gauge: 0, alive: true, statuses: [], cooldowns: {}, enraged: false
      };
    });

    this.activeBattle = {
      battleId: `battle_${Date.now()}`, seed, tier,
      simTimeMs: 0, speed: 1,
      heroUnits, enemyUnits, units: [...heroUnits, ...enemyUnits],
      actionLog: [], heroesDefeated: 0
    };
    this.engine.registerFixedHandler(this.onFixedUpdate);
    this.engine.setFixedStepBudget(3);
    logger.info(`Combat Started: Battle [${this.activeBattle.battleId}] Seed:${seed} Tier:${tier} (${heroUnits.length} vs ${enemyUnits.length})`);
    this.eventBus.emit(EventNames.COMBAT_STARTED, {
      battleId: this.activeBattle.battleId, seed, tier, heroUnits, enemyUnits,
      commandCharges: this.commandCharges
    });
    return true;
  }

  setSpeed(speedMultiplier) {
    if (!this.activeBattle) return;
    this.activeBattle.speed = speedMultiplier;
    this.engine.setFixedStepBudget(speedMultiplier === 2 ? 6 : 3);
    logger.info(`Combat Speed set to: ${speedMultiplier}x`);
  }

  // ─── Fixed Update ────────────────────────────────────────────────────────
  onFixedUpdate(stepSec) {
    if (!this.activeBattle) return;
    const b = this.activeBattle;
    const stepMs = stepSec * 1000 * b.speed;
    if (stepMs <= 0) return; // Tactical pause (Command Wheel)
    b.simTimeMs += stepMs;
    if (b.simTimeMs >= 90000) { this.resolveDefeat('timeout'); return; }

    // 1. Status ticks & expiry
    for (const unit of b.units) {
      if (!unit.alive) continue;
      this.processStatuses(unit, stepMs);
      if (!this.activeBattle) return;
    }
    // 2. Boss enrage at 50% HP
    for (const unit of b.enemyUnits) {
      if (unit.alive && unit.behaviorProfile === 'boss' && !unit.enraged && unit.hp <= unit.maxHp * 0.5) {
        unit.enraged = true;
        this.applyStatus(unit, { kind: 'buff_atk', valuePct: 20, durationMs: -1 }, unit);
      }
    }
    // 3. Action timers
    for (const unit of b.units) {
      if (!unit.alive) continue;
      const eff = this.getEffStats(unit);
      const actionInterval = Math.max(800, Math.min(2000, 2000 - eff.spd * 10));
      unit.timerMs += stepMs;
      if (unit.timerMs >= actionInterval) {
        unit.timerMs -= actionInterval;
        this.executeUnitTurn(unit);
        if (!this.activeBattle) return;
      }
    }
  }

  // ─── Statuses ────────────────────────────────────────────────────────────
  processStatuses(unit, stepMs) {
    for (let i = unit.statuses.length - 1; i >= 0; i--) {
      const st = unit.statuses[i];
      if (st.tickMs > 0 && unit.alive) {
        st.nextTickIn = (st.nextTickIn ?? st.tickMs) - stepMs;
        while (st.nextTickIn <= 0 && unit.alive && this.activeBattle) {
          st.nextTickIn += st.tickMs;
          if (st.kind === 'dot') {
            const dmg = Math.max(1, Math.round(unit.maxHp * ((st.valuePct || 0) / 100)));
            this.applyDamage(unit, dmg, {
              actorId: unit.unitId, actorName: 'Turret Fire', actorSide: unit.side === 'hero' ? 'enemy' : 'hero',
              kind: 'dot', crit: false, skillName: 'Burn'
            });
          } else if (st.kind === 'hot') {
            const heal = Math.max(1, Math.round(unit.maxHp * ((st.valuePct || 0) / 100)));
            this.applyHeal(unit, heal, { actorName: 'Regeneration', actorSide: unit.side, skillName: 'Regen' });
          }
        }
        if (!this.activeBattle) return;
      }
      if (st.durationMs > 0) {
        st.remainingMs = (st.remainingMs ?? st.durationMs) - stepMs;
        if (st.remainingMs <= 0) unit.statuses.splice(i, 1);
      }
    }
  }

  applyStatus(target, stDef, source) {
    if (!target.alive) return;
    target.statuses.push({
      kind: stDef.kind, valuePct: stDef.valuePct || 0, value: stDef.flatValue || 0,
      tickMs: stDef.tickMs || 0, nextTickIn: stDef.tickMs || 0,
      durationMs: stDef.durationMs ?? -1, remainingMs: stDef.durationMs ?? -1,
      sourceId: source ? source.unitId : null
    });
    this.eventBus.emit(EventNames.COMBAT_STATUS_APPLIED, {
      targetId: target.unitId, targetName: target.name, kind: stDef.kind,
      valuePct: stDef.valuePct || 0, durationMs: stDef.durationMs || 0
    });
  }

  getEffStats(unit) {
    const s = { ...unit.stats };
    let atkM = 1, defM = 1, spdM = 1;
    for (const st of unit.statuses) {
      if (st.kind === 'buff_atk') atkM += (st.valuePct || 0) / 100;
      if (st.kind === 'buff_def') defM += (st.valuePct || 0) / 100;
      if (st.kind === 'debuff_def') defM -= (st.valuePct || 0) / 100;
      if (st.kind === 'speed_up') spdM += (st.valuePct || 0) / 100;
    }
    s.atk = Math.max(1, Math.round(s.atk * atkM));
    s.def = Math.max(1, Math.round(s.def * defM));
    s.spd = Math.max(10, Math.round(s.spd * spdM));
    return s;
  }

  // ─── Turn Order Preview (M2.5 Timeline) ──────────────────────────────────
  getActionInterval(unit) {
    const eff = this.getEffStats(unit);
    return Math.max(800, Math.min(2000, 2000 - eff.spd * 10));
  }

  /**
   * Returns the next `count` predicted actions sorted by ETA.
   * @param {number} [count=6]
   */
  getTurnOrderPreview(count = 6) {
    if (!this.activeBattle) return [];
    const preview = [];
    for (const unit of this.activeBattle.units) {
      if (!unit.alive) continue;
      preview.push({
        unitId: unit.unitId,
        name: unit.name,
        side: unit.side,
        definitionId: unit.definitionId || null,
        etaMs: Math.max(0, this.getActionInterval(unit) - unit.timerMs),
        stunned: unit.statuses.some(s => s.kind === 'stun')
      });
    }
    preview.sort((a, b) => a.etaMs - b.etaMs);
    return preview.slice(0, count);
  }

  // ─── Damage / Heal ───────────────────────────────────────────────────────
  getUnitPos(unit) {
    const isHero = unit.side === 'hero';
    const slot = unit.slot || 0;
    const x = isHero ? -2.5 + (slot % 2) * 1.5 : 2.5 + (slot % 2) * 1.5;
    const z = -1.0 + Math.floor(slot / 2) * 2.0;
    return { x, y: 0.5, z };
  }

  applyDamage(target, amount, meta) {
    if (!this.activeBattle || !target.alive) return 0;
    let remaining = amount;
    // Shield absorption
    for (const sh of target.statuses.filter(s => s.kind === 'shield')) {
      if (remaining <= 0) break;
      const absorbed = Math.min(sh.value, remaining);
      sh.value -= absorbed;
      remaining -= absorbed;
      if (sh.value <= 0) target.statuses.splice(target.statuses.indexOf(sh), 1);
    }
    target.hp = Math.max(0, target.hp - remaining);
    const targetPos = this.getUnitPos(target);
    const actorPos = meta.actorPos || targetPos;
    this.activeBattle.actionLog.push({ actorId: meta.actorId, targetId: target.unitId, damage: amount });
    this.eventBus.emit(EventNames.COMBAT_TURN_RESOLVED, {
      actorId: meta.actorId || target.unitId,
      actorName: meta.actorName || '???',
      actorSide: meta.actorSide || 'enemy',
      targetId: target.unitId, targetName: target.name,
      damage: amount, kind: meta.kind || 'basic', crit: !!meta.crit,
      isHeal: false, skillName: meta.skillName || null,
      actorPos, targetPos, targetHpLeft: target.hp
    });
    if (target.hp <= 0) {
      target.alive = false;
      if (target.side === 'hero' && this.activeBattle) this.activeBattle.heroesDefeated++;
      logger.info(`Combat Unit Died: [${target.unitId}] (${target.name})`);
      this.eventBus.emit(EventNames.COMBAT_UNIT_DIED, {
        unitId: target.unitId, side: target.side, pos: targetPos, family: target.family || 'hollow'
      });
    }
    this.checkBattleEnd();
    return remaining;
  }

  applyHeal(target, amount, meta) {
    if (!target.alive) return;
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + amount);
    const healed = target.hp - before;
    if (healed <= 0) return;
    const targetPos = this.getUnitPos(target);
    this.eventBus.emit(EventNames.COMBAT_TURN_RESOLVED, {
      actorId: meta.actorId || target.unitId, actorName: meta.actorName || target.name,
      actorSide: meta.actorSide || target.side, targetId: target.unitId, targetName: target.name,
      damage: healed, kind: meta.kind || 'basic', crit: false, isHeal: true,
      skillName: meta.skillName || null, actorPos: targetPos, targetPos, targetHpLeft: target.hp
    });
  }

  // ─── Targeting & AI ──────────────────────────────────────────────────────
  chooseTarget(actor, aliveEnemies) {
    if (actor.side === 'hero' && this.focusTargetId) {
      const focus = aliveEnemies.find(u => u.unitId === this.focusTargetId);
      if (focus) return focus;
    }
    const profile = actor.side === 'enemy' ? (actor.behaviorProfile || 'melee') : 'melee';
    const front = aliveEnemies.filter(u => u.slot < 2);
    const back = aliveEnemies.filter(u => u.slot >= 2);
    const lowestHp = (list) => list.slice().sort((a, b) => a.hp - b.hp)[0];
    if (profile === 'ranged') return lowestHp(back.length ? back : aliveEnemies);
    if (profile === 'tank') {
      const pool = front.length ? front : aliveEnemies;
      return pool.slice().sort((a, b) => b.stats.atk - a.stats.atk)[0];
    }
    return lowestHp(front.length ? front : aliveEnemies);
  }

  getUnitSkillDefs(unit) {
    const def = unit.side === 'hero'
      ? this.heroSystem.getDefinition(unit.definitionId)
      : this.enemySystem.getDefinition(unit.definitionId);
    if (!def || !Array.isArray(def.skillIds)) return [];
    return def.skillIds
      .map(id => this.heroSystem.getSkill(id))
      .filter(s => s && typeof s.power !== 'undefined' || s && s.kind);
  }

  // ─── Turn Execution (M2 skill pipeline) ─────────────────────────────────
  executeUnitTurn(actor) {
    if (!actor.alive || !this.activeBattle) return;
    const b = this.activeBattle;
    const enemySide = actor.side === 'hero' ? b.enemyUnits : b.heroUnits;
    const allySide = actor.side === 'hero' ? b.heroUnits : b.enemyUnits;
    const aliveEnemies = enemySide.filter(u => u.alive);
    if (aliveEnemies.length === 0) { this.checkBattleEnd(); return; }

    // Stun: skip action
    if (actor.statuses.some(s => s.kind === 'stun')) {
      this.eventBus.emit(EventNames.COMBAT_STATUS_APPLIED, {
        targetId: actor.unitId, targetName: actor.name, kind: 'stunned_skip', valuePct: 0, durationMs: 0
      });
      return;
    }

    const eff = this.getEffStats(actor);
    const skillDefs = this.getUnitSkillDefs(actor);
    const ultimate = skillDefs.find(s => s.type === 'ultimate');
    const active = skillDefs.find(s => s.type === 'active');

    let chosen = null;
    let isUlt = false;
    if (ultimate && actor.gauge >= 100) { chosen = ultimate; isUlt = true; }
    else if (active && (actor.cooldowns[active.id] || 0) <= b.simTimeMs) {
      chosen = active;
      actor.cooldowns[active.id] = b.simTimeMs + (active.cooldownMs || 6000);
    }
    if (isUlt) actor.gauge = 0; else actor.gauge = Math.min(100, actor.gauge + 34);

    const target = this.chooseTarget(actor, aliveEnemies);
    const ops = chosen
      ? SkillExecutor.resolve(chosen, actor, allySide.filter(u => u.alive), aliveEnemies, target)
      : [{ op: 'damage', targets: [target], mult: 1.0, hits: 1 }];

    const actorPos = this.getUnitPos(actor);
    for (const op of ops) {
      if (!this.activeBattle) return;
      if (op.op === 'damage') {
        for (const t of op.targets) {
          for (let h = 0; h < (op.hits || 1); h++) {
            if (!t.alive) break;
            const tEff = this.getEffStats(t);
            const mitigation = tEff.def / (tEff.def + 100);
            const variance = 0.95 + this.randomFn() * 0.1;
            const crit = op.guaranteedCrit || this.randomFn() < (eff.crit || 0.05);
            const dmg = Math.max(1, Math.round(eff.atk * (op.mult || 1) * (1 - mitigation) * (crit ? 1.5 : 1.0) * variance));
            this.applyDamage(t, dmg, {
              actorId: actor.unitId, actorName: actor.name, actorSide: actor.side, actorRole: actor.role || null,
              kind: isUlt ? 'ultimate' : (chosen ? 'skill' : 'basic'), crit,
              skillName: chosen ? chosen.name : null, actorPos
            });
          }
        }
      } else if (op.op === 'heal') {
        for (const t of op.targets) {
          if (t.alive) this.applyHeal(t, Math.round(t.maxHp * op.pct), {
            actorId: actor.unitId, actorName: actor.name, actorSide: actor.side, actorRole: actor.role || null,
            kind: isUlt ? 'ultimate' : 'skill', skillName: chosen ? chosen.name : null, actorPos
          });
        }
      } else if (op.op === 'status') {
        for (const t of op.targets) {
          if (!t.alive) continue;
          if (op.chance && this.randomFn() > op.chance) continue;
          const stDef = { ...op.status };
          if (stDef.kind === 'shield') stDef.flatValue = Math.round(actor.maxHp * ((stDef.valuePct || 0) / 100));
          this.applyStatus(t, stDef, actor);
        }
      } else if (op.op === 'gauge') {
        for (const t of op.targets) t.gauge = Math.min(100, t.gauge + op.value);
      } else if (op.op === 'cleanse') {
        for (const t of op.targets) {
          t.statuses = t.statuses.filter(s => !['stun', 'dot', 'debuff_def', 'debuff_atk'].includes(s.kind));
        }
      }
    }
    this.checkBattleEnd();
  }

  // ─── Master Command Wheel (M2) ──────────────────────────────────────────
  issueCommand(type, targetId = null) {
    if (!this.activeBattle) return { success: false, reason: 'no_battle' };
    if (this.commandCharges <= 0) return { success: false, reason: 'no_charges' };
    const b = this.activeBattle;
    if (type === 'focus') {
      const t = b.enemyUnits.find(u => u.unitId === targetId && u.alive);
      if (!t) return { success: false, reason: 'invalid_target' };
      this.focusTargetId = targetId;
    } else if (type === 'defend') {
      b.heroUnits.filter(u => u.alive).forEach(u =>
        this.applyStatus(u, { kind: 'buff_def', valuePct: 30, durationMs: 5000 }, null));
    } else if (type === 'ult') {
      const hero = targetId
        ? b.heroUnits.find(u => u.unitId === targetId && u.alive)
        : b.heroUnits.filter(u => u.alive && u.gauge >= 80).sort((a, c) => c.gauge - a.gauge)[0];
      if (!hero || hero.gauge < 80) return { success: false, reason: 'gauge_low' };
      hero.gauge = 100;
    } else {
      return { success: false, reason: 'unknown_command' };
    }
    this.commandCharges--;
    this.eventBus.emit(EventNames.COMBAT_COMMAND_ISSUED, {
      type, chargesLeft: this.commandCharges, focusTargetId: this.focusTargetId
    });
    logger.info(`Master Command issued: [${type}] (charges left: ${this.commandCharges}).`);
    return { success: true, chargesLeft: this.commandCharges };
  }

  // ─── End Conditions & Rewards (unchanged) ───────────────────────────────
  checkBattleEnd() {
    if (!this.activeBattle) return;
    const heroesAlive = this.activeBattle.heroUnits.some(u => u.alive);
    const enemiesAlive = this.activeBattle.enemyUnits.some(u => u.alive);
    if (!enemiesAlive) this.resolveVictory();
    else if (!heroesAlive) this.resolveDefeat('all_heroes_defeated');
  }

  resolveVictory() {
    if (!this.activeBattle) return;
    const b = this.activeBattle;
    this.engine.unregisterFixedHandler(this.onFixedUpdate);
    const fluxAmount = b.tier * 50;
    const remnantCount = b.tier * 2;
    this.economySystem.grant('aether_flux', fluxAmount, 'battle_victory');
    this.inventorySystem.addItem('item.hollow_remnant', remnantCount, 'battle_victory');
    logger.info(`Combat VICTORY: Battle [${b.battleId}] resolved in ${(b.simTimeMs / 1000).toFixed(1)}s sim time. (Hero Deaths: ${b.heroesDefeated})`);
    this.eventBus.emit(EventNames.COMBAT_VICTORY, {
      battleId: b.battleId, durationMs: b.simTimeMs, tier: b.tier,
      rewards: { aether_flux: fluxAmount, hollow_remnant: remnantCount },
      heroesDefeated: b.heroesDefeated || 0
    });
    this.activeBattle = null;
  }

  resolveDefeat(reason = 'defeat') {
    if (!this.activeBattle) return;
    const b = this.activeBattle;
    this.engine.unregisterFixedHandler(this.onFixedUpdate);
    logger.info(`Combat DEFEAT: Battle [${b.battleId}] (${reason})`);
    this.eventBus.emit(EventNames.COMBAT_DEFEAT, { battleId: b.battleId, reason });
    this.activeBattle = null;
  }

  abortBattle(reason = 'user_retreat') {
    if (!this.activeBattle) return;
    const b = this.activeBattle;
    this.engine.unregisterFixedHandler(this.onFixedUpdate);
    logger.info(`Combat ABORTED: Battle [${b.battleId}] (${reason})`);
    this.eventBus.emit(EventNames.COMBAT_ABORTED, { battleId: b.battleId, reason });
    this.activeBattle = null;
  }
}
