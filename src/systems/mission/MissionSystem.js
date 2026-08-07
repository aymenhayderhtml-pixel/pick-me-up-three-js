import chaptersData from '@/data/missions/chapters.json';
import missionsData from '@/data/missions/missions.json';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class MissionSystem {
  constructor(eventBus, stateStore, economySystem, inventorySystem, equipmentSystem) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.economySystem = economySystem;
    this.inventorySystem = inventorySystem;
    this.equipmentSystem = equipmentSystem;

    this.chaptersMap = new Map();
    chaptersData.forEach(c => this.chaptersMap.set(c.id, Object.freeze(c)));

    this.missionsMap = new Map();
    missionsData.forEach(m => this.missionsMap.set(m.id, Object.freeze(m)));

    // Initialize progression slice in StateStore
    const initialMissionsState = {};
    missionsData.forEach(m => {
      initialMissionsState[m.id] = {
        cleared: false,
        clearCount: 0,
        stars: 0
      };
    });

    this.sliceHandle = this.stateStore.registerSlice('progression', {
      missions: initialMissionsState,
      activeMissionId: null,
      highestUnlockedMissionId: 'mission.1_1'
    });

    this.onCombatVictory = this.onCombatVictory.bind(this);
    this.onCombatDefeat = this.onCombatDefeat.bind(this);

    this.eventBus.on(EventNames.COMBAT_VICTORY, this.onCombatVictory);
    this.eventBus.on(EventNames.COMBAT_DEFEAT, this.onCombatDefeat);

    logger.info('MissionSystem initialized Chapter 1 progression.');
  }

  collectSaveState() {
    return this.sliceHandle.get();
  }

  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => {
        Object.assign(draft, state);
      }, 'hydrate_progression');
    }
  }


  listMissions() {
    return Array.from(this.missionsMap.values());
  }

  getMission(missionId) {
    return this.missionsMap.get(missionId) || null;
  }

  getActiveMission() {
    const activeId = this.sliceHandle.get().activeMissionId;
    return activeId ? this.getMission(activeId) : null;
  }

  isUnlocked(missionId) {
    const mission = this.getMission(missionId);
    if (!mission) return false;
    if (!mission.prerequisiteMissionId) return true;

    const prog = this.sliceHandle.get().missions;
    const prereqState = prog[mission.prerequisiteMissionId];
    return prereqState && prereqState.cleared;
  }

  startMission(missionId) {
    const mission = this.getMission(missionId);
    if (!mission) return { success: false, reason: 'Invalid mission ID.' };

    if (!this.isUnlocked(missionId)) {
      return { success: false, reason: 'Prerequisite mission not yet cleared.' };
    }

    this.sliceHandle.update((draft) => {
      draft.activeMissionId = missionId;
    }, 'start_mission');

    logger.info(`Mission Started: [${missionId}] (${mission.name}) Tier:${mission.enemyTier}`);
    this.eventBus.emit(EventNames.MISSION_STARTED, { missionId, enemyTier: mission.enemyTier });
    return { success: true, tier: mission.enemyTier };
  }

  onCombatVictory(payload) {
    const activeId = this.sliceHandle.get().activeMissionId;
    if (!activeId) return; // Combat launched outside mission context

    const mission = this.getMission(activeId);
    if (!mission) return;

    const deaths = payload.heroesDefeated || 0;
    let earnedStars = 1;
    if (deaths === 0) earnedStars = 3;
    else if (deaths <= 2) earnedStars = 2;

    const progState = this.sliceHandle.get().missions[activeId] || { cleared: false, clearCount: 0, stars: 0 };
    const isFirstClear = !progState.cleared;

    const rewardsToGrant = isFirstClear ? mission.firstClearRewards : mission.repeatRewards;

    // Grant Rewards
    rewardsToGrant.forEach(r => {
      if (r.type === 'currency') {
        this.economySystem.grant(r.id, r.amount, 'mission_reward');
      } else if (r.type === 'equipment') {
        if (this.equipmentSystem) {
          this.equipmentSystem.grantEquipment(r.id, 'mission_reward');
        }
      }
    });

    // Find next mission to unlock
    const allMissions = this.listMissions();
    const nextMission = allMissions.find(m => m.prerequisiteMissionId === activeId);

    this.sliceHandle.update((draft) => {
      const mProg = draft.missions[activeId] || { cleared: false, clearCount: 0, stars: 0 };
      mProg.cleared = true;
      mProg.clearCount += 1;
      mProg.stars = Math.max(mProg.stars, earnedStars);
      draft.missions[activeId] = mProg;

      if (nextMission) {
        draft.highestUnlockedMissionId = nextMission.id;
      }
      draft.activeMissionId = null;
    }, 'complete_mission');

    logger.info(`Mission Cleared: [${activeId}] ${earnedStars} Stars (First Clear: ${isFirstClear})`);

    this.eventBus.emit(EventNames.MISSION_COMPLETED, {
      missionId: activeId,
      stars: earnedStars,
      isFirstClear,
      rewards: rewardsToGrant
    });
  }

  onCombatDefeat() {
    const activeId = this.sliceHandle.get().activeMissionId;
    if (!activeId) return;

    this.sliceHandle.update((draft) => {
      draft.activeMissionId = null;
    }, 'fail_mission');

    logger.info(`Mission Failed: [${activeId}]`);
    this.eventBus.emit(EventNames.MISSION_FAILED, { missionId: activeId });
  }

  unlockAll() {
    this.sliceHandle.update((draft) => {
      missionsData.forEach(m => {
        if (!draft.missions[m.id]) {
          draft.missions[m.id] = { cleared: true, clearCount: 1, stars: 1 };
        } else {
          draft.missions[m.id].cleared = true;
        }
      });
      draft.highestUnlockedMissionId = 'mission.1_10';
    }, 'debug_unlock_all');
  }

  starAll() {
    this.sliceHandle.update((draft) => {
      missionsData.forEach(m => {
        draft.missions[m.id] = { cleared: true, clearCount: 5, stars: 3 };
      });
      draft.highestUnlockedMissionId = 'mission.1_10';
    }, 'debug_star_all');
  }
}
