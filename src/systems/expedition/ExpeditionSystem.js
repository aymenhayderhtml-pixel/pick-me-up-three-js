import zonesData from '@/data/idle/zones.json';
import { EventNames } from '@/config/EventNames.js';
import { StatsComposer } from '@/systems/hero/StatsComposer.js';
import { logger } from '@/utils/logger.js';

export class ExpeditionSystem {
  constructor(eventBus, stateStore, formationSystem, economySystem, inventorySystem,
              heroSystem = null, rosterSystem = null, equipmentSystem = null) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.formationSystem = formationSystem;
    this.economySystem = economySystem;
    this.inventorySystem = inventorySystem;
    this.heroSystem = heroSystem;
    this.rosterSystem = rosterSystem;
    this.equipmentSystem = equipmentSystem;

    this.zonesMap = new Map();
    zonesData.forEach(z => this.zonesMap.set(z.id, Object.freeze(z)));

    this.sliceHandle = this.stateStore.registerSlice('expedition', {
      activeExpeditions: {
        slot_1: null,
        slot_2: null,
        slot_3: null
      }
    });

    logger.info('ExpeditionSystem initialized with 3 Rift Zones.');
  }

  collectSaveState() {
    return this.sliceHandle.get();
  }

  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => {
        Object.assign(draft, state);
      }, 'hydrate_expedition');
    }
  }

  listZones() {
    return Array.from(this.zonesMap.values());
  }

  getZone(zoneId) {
    return this.zonesMap.get(zoneId) || null;
  }

  // ─── Team Power (M0 polish: power-gate warning) ───────────────────────────
  calculateTeamPower() {
    if (!this.formationSystem || !this.rosterSystem || !this.heroSystem) return 0;
    let total = 0;
    this.formationSystem.getSlots().forEach(instId => {
      if (!instId) return;
      const inst = this.rosterSystem.getHeroInstance(instId);
      if (!inst) return;
      const def = this.heroSystem.getDefinition(inst.definitionId);
      if (!def) return;
      const eq = this.equipmentSystem
        ? this.equipmentSystem.getEquippedBonuses(instId) : {};
      const composed = StatsComposer.compose(
        def.id, def.baseStats, def.growthStats,
        inst.level, inst.ascensionTier, eq
      );
      total += Math.round(composed.total.hp / 10 + composed.total.atk + composed.total.def);
    });
    return total;
  }

  startExpedition(slotId, zoneId) {
    const zone = this.getZone(zoneId);
    if (!zone) return { success: false, reason: 'Invalid Rift Zone.' };

    const validation = this.formationSystem.validateFormation();
    if (!validation.isValid) return { success: false, reason: 'Formation is empty. Assign heroes first.' };

    const active = this.sliceHandle.get().activeExpeditions;
    if (active[slotId]) return { success: false, reason: 'Slot is already occupied.' };

    const startTime = Date.now();
    this.sliceHandle.update((draft) => {
      draft.activeExpeditions[slotId] = {
        zoneId,
        startTime,
        durationMs: zone.durationMs,
        isReady: false
      };
    }, 'start_expedition');

    const teamPower = this.calculateTeamPower();
    const recommended = zone.recommendedPower || 0;
    const warning = (recommended > 0 && teamPower < recommended) ? 'underpowered' : null;
    if (warning) {
      logger.warn(`Expedition UNDERPOWERED: team ${teamPower} vs recommended ${recommended} (${zone.id}).`);
    }

    logger.info(`Expedition Started: Slot [${slotId}] Zone [${zone.name}]`);
    this.eventBus.emit(EventNames.EXPEDITION_STARTED, { slotId, zoneId, startTime });
    return { success: true, teamPower, recommended, warning };
  }

  checkCompletions() {
    const now = Date.now();
    const active = this.sliceHandle.get().activeExpeditions;
    let anyUpdated = false;

    this.sliceHandle.update((draft) => {
      Object.keys(draft.activeExpeditions).forEach(slotId => {
        const exp = draft.activeExpeditions[slotId];
        if (exp && !exp.isReady) {
          if (now >= exp.startTime + exp.durationMs) {
            exp.isReady = true;
            anyUpdated = true;
            logger.info(`Expedition Ready: Slot [${slotId}] Zone [${exp.zoneId}]`);
            this.eventBus.emit(EventNames.EXPEDITION_COMPLETED, { slotId, zoneId: exp.zoneId });
          }
        }
      });
    }, 'check_expedition_completions');

    return anyUpdated;
  }

  claimExpedition(slotId) {
    const active = this.sliceHandle.get().activeExpeditions;
    const exp = active[slotId];
    if (!exp) return false;

    const zone = this.getZone(exp.zoneId);
    if (!zone) return false;

    // Grant Rewards
    zone.rewards.forEach(r => {
      if (r.type === 'currency') {
        this.economySystem.grant(r.id, r.amount, 'expedition_reward');
      } else if (r.type === 'item') {
        this.inventorySystem.addItem(r.id, r.amount, 'expedition_reward');
      }
    });

    this.sliceHandle.update((draft) => {
      draft.activeExpeditions[slotId] = null;
    }, 'claim_expedition');

    logger.info(`Expedition Claimed: Slot [${slotId}] Zone [${zone.name}]`);
    this.eventBus.emit(EventNames.EXPEDITION_CLAIMED, { slotId, zoneId: zone.id, rewards: zone.rewards });
    return true;
  }

  forceCompleteAll() {
    this.sliceHandle.update((draft) => {
      Object.keys(draft.activeExpeditions).forEach(slotId => {
        const exp = draft.activeExpeditions[slotId];
        if (exp) {
          exp.startTime = Date.now() - exp.durationMs - 1000;
          exp.isReady = true;
        }
      });
    }, 'force_complete_expeditions');
  }
}
