import { EventNames } from '@/config/EventNames.js';
import { StatsComposer } from '@/systems/hero/StatsComposer.js';
import { mulberry32 } from '@/utils/prng.js';
import { AppConfig } from '@/config/AppConfig.js';
import { logger } from '@/utils/logger.js';

export class CombatSystem {
  constructor(eventBus, stateStore, engine, heroSystem, rosterSystem, equipmentSystem, enemySystem, formationSystem, economySystem, inventorySystem) {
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

    this.activeBattle = null;
    this.randomFn = Math.random;

    this.onFixedUpdate = this.onFixedUpdate.bind(this);
    logger.info('CombatSystem initialized battle simulation engine.');
  }

  startBattle(tier = 1, battleSeed = null) {
    if (this.activeBattle) {
      this.abortBattle('new_battle_requested');
    }

    const validation = this.formationSystem.validateFormation();
    if (!validation.isValid) {
      logger.warn(`CombatSystem.startBattle failed: ${validation.reason}`);
      return false;
    }

    const seed = battleSeed !== null ? battleSeed : (AppConfig.debug?.battleSeed || Math.floor(Math.random() * 1000000));
    this.randomFn = mulberry32(seed);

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
        unitId: inst.instanceId,
        side: 'hero',
        name: def.name,
        definitionId: def.id,
        rarity: def.rarity,
        role: def.role,
        slot: slotIdx,
        hp: composed.total.hp,
        maxHp: composed.total.hp,
        stats: composed.total,
        timerMs: 0,
        gauge: 0,
        alive: true
      });
    });

    // 2. Snapshot Enemy Units
    const wave = this.enemySystem.composeWave(tier);
    const tierMults = { 1: 1.0, 2: 1.6, 3: 2.4 };
    const mult = tierMults[tier] || 1.0;

    const enemyUnits = wave.map((enemy, idx) => {
      const def = enemy.definition;
      const scaledHp = Math.round(def.baseStats.hp * mult);
      const scaledAtk = Math.round(def.baseStats.atk * mult);
      const scaledDef = Math.round(def.baseStats.def * mult);
      const scaledSpd = Math.round(def.baseStats.spd * mult);

      return {
        unitId: enemy.unitId,
        side: 'enemy',
        name: def.name,
        definitionId: def.id,
        family: def.family,
        behaviorProfile: def.behaviorProfile,
        slot: idx,
        hp: scaledHp,
        maxHp: scaledHp,
        stats: { hp: scaledHp, atk: scaledAtk, def: scaledDef, spd: scaledSpd, crit: def.baseStats.crit, res: def.baseStats.res },
        timerMs: 0,
        gauge: 0,
        alive: true
      };
    });

    this.activeBattle = {
      battleId: `battle_${Date.now()}`,
      seed,
      tier,
      simTimeMs: 0,
      speed: 1,
      heroUnits,
      enemyUnits,
      units: [...heroUnits, ...enemyUnits],
      actionLog: [],
      heroesDefeated: 0
    };


    // Register fixed handler with Engine
    this.engine.registerFixedHandler(this.onFixedUpdate);
    this.engine.setFixedStepBudget(3);

    logger.info(`Combat Started: Battle [${this.activeBattle.battleId}] Seed:${seed} Tier:${tier} (${heroUnits.length} vs ${enemyUnits.length})`);

    this.eventBus.emit(EventNames.COMBAT_STARTED, {
      battleId: this.activeBattle.battleId,
      seed,
      tier,
      heroUnits,
      enemyUnits
    });

    return true;
  }

  setSpeed(speedMultiplier) {
    if (!this.activeBattle) return;
    this.activeBattle.speed = speedMultiplier;
    this.engine.setFixedStepBudget(speedMultiplier === 2 ? 6 : 3);
    logger.info(`Combat Speed set to: ${speedMultiplier}x`);
  }

  onFixedUpdate(stepSec) {
    if (!this.activeBattle) return;

    const b = this.activeBattle;
    const stepMs = stepSec * 1000 * b.speed;
    b.simTimeMs += stepMs;

    // Timeout Check (90s sim time)
    if (b.simTimeMs >= 90000) {
      this.resolveDefeat('timeout');
      return;
    }

    // Process Unit Action Timers
    for (const unit of b.units) {
      if (!unit.alive) continue;

      const actionInterval = Math.max(800, Math.min(2000, 2000 - unit.stats.spd * 10));
      unit.timerMs += stepMs;

      if (unit.timerMs >= actionInterval) {
        unit.timerMs -= actionInterval;
        this.executeUnitTurn(unit);

        // Check if combat ended after turn
        if (!this.activeBattle) return;
      }
    }
  }

  executeUnitTurn(actor) {
    if (!actor.alive) return;

    const targets = actor.side === 'hero' ? this.activeBattle.enemyUnits : this.activeBattle.heroUnits;
    const aliveTargets = targets.filter(t => t.alive);

    if (aliveTargets.length === 0) {
      this.checkBattleEnd();
      return;
    }

    // Front row targeting preference (slot 0/1 for heroes, first 2 for enemies)
    aliveTargets.sort((a, b) => a.slot - b.slot);
    const target = aliveTargets[0];

    const isUltimate = actor.gauge >= 100;
    const mult = isUltimate ? 2.0 : 1.0;
    const rawAtk = actor.stats.atk * mult;
    const mitigation = actor.stats.def / (actor.stats.def + 100);
    const variance = 0.95 + this.randomFn() * 0.1;
    const isCrit = this.randomFn() < (actor.stats.crit || 0.05);

    const damage = Math.max(1, Math.round(rawAtk * (1 - mitigation) * (isCrit ? 1.5 : 1.0) * variance));

    target.hp = Math.max(0, target.hp - damage);

    if (isUltimate) {
      actor.gauge = 0;
    } else {
      actor.gauge = Math.min(100, actor.gauge + 34);
    }

    // Calculate 3D world positions for presentation
    const getUnitPos = (unit) => {
      const isHero = unit.side === 'hero';
      const slot = unit.slot || 0;
      const x = isHero ? -2.5 + (slot % 2) * 1.5 : 2.5 + (slot % 2) * 1.5;
      const z = -1.0 + Math.floor(slot / 2) * 2.0;
      return { x, y: 0.5, z };
    };

    const actorPos = getUnitPos(actor);
    const targetPos = getUnitPos(target);
    const isRanged = actor.role === 'arcanist' || actor.role === 'oracle' || actor.role === 'shadowstep';

    const turnLog = {
      actorId: actor.unitId,
      actorName: actor.name,
      actorSide: actor.side,
      targetId: target.unitId,
      targetName: target.name,
      damage,
      kind: isUltimate ? 'ultimate' : 'basic',
      crit: isCrit,
      isHeal: false,
      isRanged,
      actorPos,
      targetPos,
      targetHpLeft: target.hp
    };

    this.activeBattle.actionLog.push(turnLog);
    this.eventBus.emit(EventNames.COMBAT_TURN_RESOLVED, turnLog);

    // Unit Death Check
    if (target.hp <= 0) {
      target.alive = false;
      if (target.side === 'hero' && this.activeBattle) {
        this.activeBattle.heroesDefeated++;
      }
      logger.info(`Combat Unit Died: [${target.unitId}] (${target.name})`);
      this.eventBus.emit(EventNames.COMBAT_UNIT_DIED, {
        unitId: target.unitId,
        side: target.side,
        pos: targetPos,
        family: target.family || 'hollow'
      });
    }



    this.checkBattleEnd();
  }

  checkBattleEnd() {
    if (!this.activeBattle) return;

    const heroesAlive = this.activeBattle.heroUnits.some(u => u.alive);
    const enemiesAlive = this.activeBattle.enemyUnits.some(u => u.alive);

    if (!enemiesAlive) {
      this.resolveVictory();
    } else if (!heroesAlive) {
      this.resolveDefeat('all_heroes_defeated');
    }
  }

  resolveVictory() {
    if (!this.activeBattle) return;
    const b = this.activeBattle;
    this.engine.unregisterFixedHandler(this.onFixedUpdate);

    // Provisional Victory Rewards (Tier x 50 Flux, Tier x 2 Remnants)
    const fluxAmount = b.tier * 50;
    const remnantCount = b.tier * 2;

    this.economySystem.grant('aether_flux', fluxAmount, 'battle_victory');
    this.inventorySystem.addItem('item.hollow_remnant', remnantCount, 'battle_victory');

    const rewards = {
      aether_flux: fluxAmount,
      hollow_remnant: remnantCount
    };

    logger.info(`Combat VICTORY: Battle [${b.battleId}] resolved in ${(b.simTimeMs / 1000).toFixed(1)}s sim time. (Hero Deaths: ${b.heroesDefeated})`);

    this.eventBus.emit(EventNames.COMBAT_VICTORY, {
      battleId: b.battleId,
      durationMs: b.simTimeMs,
      tier: b.tier,
      rewards,
      heroesDefeated: b.heroesDefeated || 0
    });


    this.activeBattle = null;
  }

  resolveDefeat(reason = 'defeat') {
    if (!this.activeBattle) return;
    const b = this.activeBattle;
    this.engine.unregisterFixedHandler(this.onFixedUpdate);

    logger.info(`Combat DEFEAT: Battle [${b.battleId}] (${reason})`);

    this.eventBus.emit(EventNames.COMBAT_DEFEAT, {
      battleId: b.battleId,
      reason
    });

    this.activeBattle = null;
  }

  abortBattle(reason = 'user_retreat') {
    if (!this.activeBattle) return;
    const b = this.activeBattle;
    this.engine.unregisterFixedHandler(this.onFixedUpdate);

    logger.info(`Combat ABORTED: Battle [${b.battleId}] (${reason})`);

    this.eventBus.emit(EventNames.COMBAT_ABORTED, {
      battleId: b.battleId,
      reason
    });

    this.activeBattle = null;
  }
}
