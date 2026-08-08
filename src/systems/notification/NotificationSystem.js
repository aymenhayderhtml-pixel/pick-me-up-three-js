import { ToastStack } from '@/ui/components/ToastStack.js';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class NotificationSystem {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.toastStack = new ToastStack();

    this.onSaveRecovered = this.onSaveRecovered.bind(this);
    this.onExpeditionCompleted = this.onExpeditionCompleted.bind(this);
    this.onSaveCompleted = this.onSaveCompleted.bind(this);
    this.onHeroUnmade = this.onHeroUnmade.bind(this);
    this.onBondLeveled = this.onBondLeveled.bind(this);
    this.onAchievement = this.onAchievement.bind(this);
    this.onPathAdvanced = this.onPathAdvanced.bind(this);
    this.onTowerEnded = this.onTowerEnded.bind(this);
    this.onForgeCrafted = this.onForgeCrafted.bind(this);
    this.onForgeLeveled = this.onForgeLeveled.bind(this);

    this.eventBus.on(EventNames.SAVE_RECOVERED, this.onSaveRecovered);
    this.eventBus.on(EventNames.EXPEDITION_COMPLETED, this.onExpeditionCompleted);
    this.eventBus.on(EventNames.SAVE_COMPLETED, this.onSaveCompleted);
    this.eventBus.on(EventNames.HERO_UNMADE, this.onHeroUnmade);
    this.eventBus.on(EventNames.BOND_LEVELED_UP, this.onBondLeveled);
    this.eventBus.on(EventNames.ACHIEVEMENT_UNLOCKED, this.onAchievement);
    this.eventBus.on(EventNames.QUEST_PATH_ADVANCED, this.onPathAdvanced);
    this.eventBus.on(EventNames.TOWER_RUN_ENDED, this.onTowerEnded);
    this.eventBus.on(EventNames.FORGE_CRAFTED, this.onForgeCrafted);
    this.eventBus.on(EventNames.FORGE_LEVELED, this.onForgeLeveled);

    logger.info('NotificationSystem initialized.');
  }

  show(message, priority = 'medium') {
    const priorityMap = {
      'low': 'LOW',
      'medium': 'MEDIUM',
      'high': 'HIGH'
    };
    const mappedPriority = priorityMap[priority?.toLowerCase()] || 'MEDIUM';
    this.notify(message, mappedPriority);
  }

  notify(message, priority = 'MEDIUM', ttlMs = 3500) {
    this.toastStack.notify(message, priority, ttlMs);
  }

  onSaveRecovered(payload) {
    this.notify(`⚠️ Save Corruption Recovered! Restored from ${payload.backupKey || 'backup'}.`, 'HIGH');
  }

  onExpeditionCompleted(payload) {
    this.notify(`📜 Expedition Completed! Rift zone mission returned.`, 'MEDIUM');
  }

  onSaveCompleted() {
    this.notify(`💾 Game Progress Saved.`, 'LOW', 2000);
  }

  onHeroUnmade({ record }) {
    this.notify(`🕯️ ${record.name} has been unmade. Their echo joins the Quiet Wall.`, 'HIGH', 5000);
  }

  onBondLeveled({ name, level }) {
    this.notify(`💞 Resonance Bond with ${name} deepened to Lv ${level}!`, 'MEDIUM');
  }

  onAchievement({ name }) {
    this.notify(`🏆 Achievement Unlocked: ${name}!`, 'HIGH');
  }

  onPathAdvanced({ stepName, complete }) {
    this.notify(complete ? `📖 Ascendant's Path complete! +800 Threads` : `📖 Path advanced: ${stepName}`, 'MEDIUM');
  }

  onTowerEnded({ reachedFloor }) {
    this.notify(`🗼 Tower run ended at Floor ${reachedFloor}. The Stair remembers.`, 'MEDIUM');
  }

  onForgeCrafted({ itemName, qualityName, qualityTier }) {
    this.notify(`⚒️ Forged ${itemName} — ${qualityName.toUpperCase()}!`, qualityTier >= 4 ? 'HIGH' : 'MEDIUM');
  }

  onForgeLeveled({ level }) {
    this.notify(`🔥 The Forge reaches Level ${level}! New recipes unlocked.`, 'MEDIUM');
  }

  dispose() {
    this.eventBus.off(EventNames.SAVE_RECOVERED, this.onSaveRecovered);
    this.eventBus.off(EventNames.EXPEDITION_COMPLETED, this.onExpeditionCompleted);
    this.eventBus.off(EventNames.SAVE_COMPLETED, this.onSaveCompleted);
    this.eventBus.off(EventNames.HERO_UNMADE, this.onHeroUnmade);
    this.eventBus.off(EventNames.BOND_LEVELED_UP, this.onBondLeveled);
    this.eventBus.off(EventNames.ACHIEVEMENT_UNLOCKED, this.onAchievement);
    this.eventBus.off(EventNames.QUEST_PATH_ADVANCED, this.onPathAdvanced);
    this.eventBus.off(EventNames.TOWER_RUN_ENDED, this.onTowerEnded);
    this.eventBus.off(EventNames.FORGE_CRAFTED, this.onForgeCrafted);
    this.eventBus.off(EventNames.FORGE_LEVELED, this.onForgeLeveled);
    this.toastStack.dispose();
  }
}
