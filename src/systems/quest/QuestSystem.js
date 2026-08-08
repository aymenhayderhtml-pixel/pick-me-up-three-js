import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

const DAILIES = Object.freeze([
  { id: 'd_summons', key: 'summons', target: 3, name: 'Loom Attunement', desc: 'Perform 3 summons.', reward: { threads: 300 } },
  { id: 'd_missions', key: 'missions', target: 2, name: 'Stitch the World', desc: 'Clear 2 campaign missions.', reward: { flux: 400 } },
  { id: 'd_enhance', key: 'enhances', target: 1, name: 'Forgehand', desc: 'Enhance 1 relic.', reward: { alloys: 30 } },
  { id: 'd_exped', key: 'expeditions', target: 1, name: 'Rift Farer', desc: 'Claim 1 expedition.', reward: { shards: 50 } },
  { id: 'd_tower', key: 'towerFloors', target: 2, name: 'Stair Walker', desc: 'Clear 2 Tower floors.', reward: { shards: 80 } }
]);
const ACHIEVEMENTS = Object.freeze([
  { id: 'a_first_summon', key: 'summons', target: 1, name: 'First Thread', desc: 'Perform your first summon.', reward: { shards: 100 } },
  { id: 'a_summon_30', key: 'summons', target: 30, name: 'Loom Devotee', desc: 'Perform 30 summons.', reward: { shards: 300 } },
  { id: 'a_first_mission', key: 'missions', target: 1, name: 'First Stitch', desc: 'Clear 1 campaign mission.', reward: { threads: 500 } },
  { id: 'a_chapter1', key: 'missions', target: 10, name: 'Realm Mender', desc: 'Clear all 10 Chapter 1 missions.', reward: { threads: 2000 } },
  { id: 'a_tower10', key: 'towerBest', target: 10, name: 'Stair Climber', desc: 'Clear Tower Floor 10.', reward: { shards: 500 } },
  { id: 'a_ascend', key: 'ascensions', target: 1, name: 'Star Synthesis', desc: 'Ascend an Echo’s star rank.', reward: { shards: 200 } },
  { id: 'a_bond5', key: 'bondMax', target: 5, name: 'Kindred Threads', desc: 'Reach Bond Lv 5 with any Echo.', reward: { threads: 800 } },
  { id: 'a_fallen', key: 'fallen', target: 1, name: 'The Quiet Wall', desc: 'Lose an Echo to the Hollow.', reward: { shards: 150 } }
]);
export const PATH_STEPS = Object.freeze([
  { event: EventNames.SUMMON_COMPLETED, name: 'Answer the Loom', desc: 'Perform 1 summon at the Summoning Loom.' },
  { event: EventNames.COMBAT_STARTED, name: 'Form the Vanguard', desc: 'Deploy a formation and fight 1 battle.' },
  { event: EventNames.MISSION_COMPLETED, name: 'First Stitch', desc: 'Clear Mission 1-1: Glasssteppe Outpost.' },
  { event: EventNames.HERO_LEVELED_UP, name: 'Kindle Growth', desc: 'Level up any Echo once.' },
  { event: EventNames.EXPEDITION_STARTED, name: 'Send the Skiff', desc: 'Deploy a Rift Expedition.' }
]);

export class QuestSystem {
  constructor(eventBus, stateStore, economySystem, inventorySystem) {
    this.eventBus = eventBus;
    this.economySystem = economySystem;
    this.inventorySystem = inventorySystem;
    this.sliceHandle = stateStore.registerSlice('quests', {
      counters: { summons: 0, missions: 0, towerFloors: 0, towerBest: 0, enhances: 0, expeditions: 0, levels: 0, ascensions: 0, bondMax: 0, fallen: 0 },
      daily: { dateKey: null, baseline: null, claimed: [] },
      achievements: [],
      pathStep: 0, pathDone: false
    });
    this._subs = [
      [EventNames.SUMMON_COMPLETED, (p) => { this._bump('summons', p?.count || 1); this.checkPath(EventNames.SUMMON_COMPLETED); }],
      [EventNames.MISSION_COMPLETED, () => { this._bump('missions', 1); this.checkPath(EventNames.MISSION_COMPLETED); }],
      [EventNames.TOWER_FLOOR_CLEARED, (p) => { this._bump('towerFloors', 1); this._setMax('towerBest', p.floor); }],
      [EventNames.EQUIPMENT_ENHANCED, () => this._bump('enhances', 1)],
      [EventNames.EXPEDITION_CLAIMED, () => this._bump('expeditions', 1)],
      [EventNames.EXPEDITION_STARTED, () => { this._bump('expeditions', 0); this.checkPath(EventNames.EXPEDITION_STARTED); }],
      [EventNames.HERO_LEVELED_UP, () => { this._bump('levels', 1); this.checkPath(EventNames.HERO_LEVELED_UP); }],
      [EventNames.HERO_ASCENDED, () => this._bump('ascensions', 1)],
      [EventNames.BOND_LEVELED_UP, (p) => this._setMax('bondMax', p.level)],
      [EventNames.HERO_UNMADE, () => this._bump('fallen', 1)],
      [EventNames.COMBAT_STARTED, () => { this._bump('summons', 0); this.checkPath(EventNames.COMBAT_STARTED); }]
    ];
    this._subs.forEach(([ev, fn]) => this.eventBus.on(ev, fn));
    this.ensureDaily();
    logger.info('QuestSystem initialized (dailies, achievements, Ascendant’s Path).');
  }

  collectSaveState() { return this.sliceHandle.get(); }
  applySaveState(s) { if (s && typeof s === 'object') this.sliceHandle.update((d) => Object.assign(d, s), 'hydrate_quests'); }

  // ── Counters ──
  _bump(key, amt) {
    this.ensureDaily();
    this.sliceHandle.update((d) => { d.counters[key] = (d.counters[key] || 0) + amt; }, 'quest_counter');
    this._checkAchievements();
    this.eventBus.emit(EventNames.QUEST_UPDATED, {});
  }
  _setMax(key, val) {
    this.sliceHandle.update((d) => { d.counters[key] = Math.max(d.counters[key] || 0, val); }, 'quest_max');
    this._checkAchievements();
    this.eventBus.emit(EventNames.QUEST_UPDATED, {});
  }

  // ── Dailies ──
  ensureDaily() {
    const today = new Date().toISOString().slice(0, 10);
    if (this.sliceHandle.get().daily.dateKey !== today) {
      const baseline = { ...this.sliceHandle.get().counters };
      this.sliceHandle.update((d) => { d.daily = { dateKey: today, baseline, claimed: [] }; }, 'daily_reset');
    }
  }
  getDailies() {
    const dayNum = Math.floor(Date.now() / 86400000);
    const start = dayNum % DAILIES.length;
    return [0, 1, 2].map(i => DAILIES[(start + i) % DAILIES.length]);
  }
  dailyProgress(d) {
    this.ensureDaily();
    const s = this.sliceHandle.get();
    return Math.max(0, (s.counters[d.key] || 0) - ((s.daily.baseline || {})[d.key] || 0));
  }
  claimDaily(id) {
    const d = this.getDailies().find(x => x.id === id);
    const s = this.sliceHandle.get();
    if (!d || s.daily.claimed.includes(id) || this.dailyProgress(d) < d.target) return false;
    this._grant(d.reward);
    this.sliceHandle.update((dr) => { dr.daily.claimed = [...dr.daily.claimed, id]; }, 'daily_claim');
    this.eventBus.emit(EventNames.QUEST_CLAIMED, { id });
    return true;
  }

  // ── Achievements ──
  _checkAchievements() {
    const s = this.sliceHandle.get();
    ACHIEVEMENTS.forEach(a => {
      if (!s.achievements.includes(a.id) && (s.counters[a.key] || 0) >= a.target) {
        this.sliceHandle.update((d) => { d.achievements = [...d.achievements, a.id]; }, 'achievement');
        this._grant(a.reward);
        this.eventBus.emit(EventNames.ACHIEVEMENT_UNLOCKED, { id: a.id, name: a.name });
      }
    });
  }
  getAchievements() { return { defs: ACHIEVEMENTS, unlocked: this.sliceHandle.get().achievements }; }

  // ── Ascendant's Path (tutorial) ──
  checkPath(eventName) {
    const s = this.sliceHandle.get();
    if (s.pathDone) return;
    const step = PATH_STEPS[s.pathStep];
    if (!step || step.event !== eventName) return;
    const nextStep = s.pathStep + 1;
    const done = nextStep >= PATH_STEPS.length;
    this.sliceHandle.update((d) => { d.pathStep = nextStep; d.pathDone = done; }, 'path_advance');
    if (done) { this._grant({ threads: 800 }); this.inventorySystem.addItem('item.gift_lumen_petals', 1, 'path_reward'); }
    this.eventBus.emit(EventNames.QUEST_PATH_ADVANCED, { stepName: done ? null : PATH_STEPS[nextStep]?.name, complete: done });
  }
  getPath() { const s = this.sliceHandle.get(); return { steps: PATH_STEPS, step: s.pathStep, done: s.pathDone }; }

  _grant(reward = {}) {
    if (reward.threads) this.economySystem.grant('astral_threads', reward.threads, 'quest_reward');
    if (reward.shards) this.economySystem.grant('loom_shards', reward.shards, 'quest_reward');
    if (reward.flux) this.economySystem.grant('aether_flux', reward.flux, 'quest_reward');
    if (reward.alloys) this.economySystem.grant('starforge_alloys', reward.alloys, 'quest_reward');
  }

  dispose() { this._subs.forEach(([ev, fn]) => this.eventBus.off(ev, fn)); }
}
