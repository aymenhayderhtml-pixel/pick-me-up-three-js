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

    this.eventBus.on(EventNames.SAVE_RECOVERED, this.onSaveRecovered);
    this.eventBus.on(EventNames.EXPEDITION_COMPLETED, this.onExpeditionCompleted);
    this.eventBus.on(EventNames.SAVE_COMPLETED, this.onSaveCompleted);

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

  dispose() {
    this.eventBus.off(EventNames.SAVE_RECOVERED, this.onSaveRecovered);
    this.eventBus.off(EventNames.EXPEDITION_COMPLETED, this.onExpeditionCompleted);
    this.eventBus.off(EventNames.SAVE_COMPLETED, this.onSaveCompleted);
    this.toastStack.dispose();
  }
}
