import { logger } from '@/utils/logger.js';


export class EventBus {
  constructor() {
    this.listeners = new Map();
  }

  on(event, callback) {
    if (typeof callback !== 'function') {
      logger.error(`EventBus.on: Listener for event "${event}" must be a function.`);
      return () => {};
    }

    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }

    const callbacks = this.listeners.get(event);
    callbacks.add(callback);

    // Return unsubscribe function for clean disposal
    return () => this.off(event, callback);
  }

  once(event, callback) {
    const wrapper = (...args) => {
      this.off(event, wrapper);
      callback(...args);
    };
    return this.on(event, wrapper);
  }

  off(event, callback) {
    if (!this.listeners.has(event)) return;

    const callbacks = this.listeners.get(event);
    callbacks.delete(callback);

    if (callbacks.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit(event, payload) {
    if (!this.listeners.has(event)) return;

    const callbacks = Array.from(this.listeners.get(event));
    for (const callback of callbacks) {
      try {
        callback(payload);
      } catch (err) {
        logger.error(`EventBus handler error for event "${event}":`, err);
      }
    }
  }

  clear(event) {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }

  dispose() {
    this.clear();
    logger.debug('EventBus disposed.');
  }
}
