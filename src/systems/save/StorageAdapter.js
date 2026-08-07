import { logger } from '@/utils/logger.js';

export class StorageAdapter {
  constructor() {
    this.dbName = 'aetherfall';
    this.storeName = 'saves';
    this.db = null;
    this.isDegraded = false;
    this.initPromise = this.init();
  }

  async init() {
    if (!window.indexedDB) {
      this.isDegraded = true;
      logger.warn('StorageAdapter: IndexedDB unavailable. Falling back to localStorage degraded mode.');
      return;
    }

    try {
      this.db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName);
          }
        };
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = (e) => reject(e.target.error);
      });
      logger.info('StorageAdapter: IndexedDB storage initialized.');
    } catch (err) {
      this.isDegraded = true;
      logger.warn('StorageAdapter: IndexedDB opening failed. Falling back to localStorage degraded mode.', err);
    }
  }

  async get(key) {
    await this.initPromise;
    if (this.isDegraded) {
      try {
        const val = localStorage.getItem(`aetherfall_save_${key}`);
        return val ? JSON.parse(val) : null;
      } catch (err) {
        return null;
      }
    }

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction([this.storeName], 'readonly');
        const store = tx.objectStore(this.storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  }

  async set(key, value) {
    await this.initPromise;
    if (this.isDegraded) {
      try {
        localStorage.setItem(`aetherfall_save_${key}`, JSON.stringify(value));
        return true;
      } catch (err) {
        logger.error(`StorageAdapter degraded write failed for key "${key}"`, err);
        return false;
      }
    }

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction([this.storeName], 'readwrite');
        const store = tx.objectStore(this.storeName);
        const req = store.put(value, key);
        req.onsuccess = () => resolve(true);
        req.onerror = (e) => {
          logger.error(`StorageAdapter IndexedDB write failed for key "${key}"`, e.target.error);
          resolve(false);
        };
      } catch (err) {
        resolve(false);
      }
    });
  }

  async delete(key) {
    await this.initPromise;
    if (this.isDegraded) {
      try {
        localStorage.removeItem(`aetherfall_save_${key}`);
        return true;
      } catch (err) {
        return false;
      }
    }

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction([this.storeName], 'readwrite');
        const store = tx.objectStore(this.storeName);
        const req = store.delete(key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  }

  async list() {
    await this.initPromise;
    if (this.isDegraded) {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('aetherfall_save_')) {
          keys.push(k.replace('aetherfall_save_', ''));
        }
      }
      return keys;
    }

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction([this.storeName], 'readonly');
        const store = tx.objectStore(this.storeName);
        const req = store.getAllKeys();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch (err) {
        resolve([]);
      }
    });
  }
}
