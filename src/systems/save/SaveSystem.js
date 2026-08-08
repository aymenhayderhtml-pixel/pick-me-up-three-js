import { StorageAdapter } from './StorageAdapter.js';
import { migrateSaveFile, LATEST_SCHEMA } from './migrations.js';
import { calculateChecksum } from '@/utils/checksum.js';
import { EventNames } from '@/config/EventNames.js';
import { AppConfig } from '@/config/AppConfig.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const AUTOSAVE_DEBOUNCE_MS = 2000;
const PERIODIC_SAVE_INTERVAL_MS = 60000;
const MANUAL_SLOT_IDS = Object.freeze(['manual_1', 'manual_2', 'manual_3']);
const BACKUP_KEYS = Object.freeze(['backup_1', 'backup_2', 'backup_3']);

/** Mission node display names for save summary. */
const NODE_NAMES = Object.freeze({
  1: 'Glasssteppe Outpost',
  2: 'Ruined Watchtower',
  3: 'Shadowveil Pass',
  4: 'Drowned Choir Entrance',
  5: 'Sunken Cathedral',
  6: 'Corrupted Sanctum',
  7: 'Ironstar Breach',
  8: 'Abyssal Gate',
  9: 'Void Core Crucible',
  10: 'Tide Colossus Citadel'
});

// ─── SaveSystem ───────────────────────────────────────────────────────────────

/**
 * SaveSystem — Persistence orchestrator with checksum validation,
 * backup rotation, and debounced autosave.
 *
 * Responsibilities:
 *   - Collects and hydrates state from 10 registered persistable systems
 *   - Validates save files with FNV-1a checksum
 *   - Maintains a 3-slot backup rotation chain
 *   - Supports 3 manual save slots
 *   - Provides save summary for Title Screen display
 *   - Debounced autosave (2s) + periodic dirty check (60s)
 *
 * FIX BUG-013: getActiveSummary() now reads correct slice keys
 * (`rosterSlice.heroes` and `slices.progression` instead of
 * `rosterSlice.unlockedHeroes` and `slices.campaign`).
 */
export class SaveSystem {
  /**
   * @param {import('@/core/EventBus.js').EventBus} eventBus
   * @param {import('@/state/StateStore.js').StateStore} stateStore
   */
  constructor(eventBus, stateStore) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.adapter = new StorageAdapter();

    /** @type {Map<string, Object>} sliceId -> system instance */
    this.persistables = new Map();

    this.isHydrating = false;
    this.isDirty = false;
    this.debounceTimer = null;
    this.dirtyIntervalTimer = null;

    // ── Bound Handlers ──
    this.onStateChanged = this.onStateChanged.bind(this);
    this.eventBus.on(EventNames.STATE_CHANGED, this.onStateChanged);

    // Periodic dirty check (60s interval)
    this.dirtyIntervalTimer = setInterval(() => {
      if (this.isDirty && !this.isHydrating) {
        this.saveActive();
      }
    }, PERIODIC_SAVE_INTERVAL_MS);

    logger.info('SaveSystem initialized with checksum validation and backup rotation.');
  }

  // ─── Persistable Registration ───────────────────────────────────────────────

  /**
   * Registers a system as persistable.
   * @param {string} sliceId - State slice identifier.
   * @param {Object} system - System with collectSaveState/applySaveState methods.
   */
  registerPersistable(sliceId, system) {
    if (system &&
      typeof system.collectSaveState === 'function' &&
      typeof system.applySaveState === 'function') {
      this.persistables.set(sliceId, system);
      logger.info(`SaveSystem: Registered persistable system [${sliceId}].`);
    } else {
      logger.error(`SaveSystem.registerPersistable: System for slice "${sliceId}" missing contract methods.`);
    }
  }

  // ─── State Change Listener ──────────────────────────────────────────────────

  onStateChanged() {
    if (this.isHydrating) return;
    this.isDirty = true;

    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      if (this.isDirty && !this.isHydrating) {
        this.saveActive();
      }
    }, AUTOSAVE_DEBOUNCE_MS);
  }

  // ─── Save File Creation ─────────────────────────────────────────────────────

  /**
   * Collects all registered slice states.
   * @returns {Object} Map of sliceId -> serialized state.
   */
  collectAllSlices() {
    const slices = {};
    for (const [sliceId, system] of this.persistables.entries()) {
      try {
        slices[sliceId] = system.collectSaveState();
      } catch (err) {
        logger.error(`SaveSystem: Error collecting state for slice "${sliceId}"`, err);
      }
    }
    return slices;
  }

  /**
   * Creates a complete save file object with checksum.
   * @returns {Object} SaveFile structure.
   */
  createSaveFile() {
    const slices = this.collectAllSlices();
    const checksum = calculateChecksum(slices);
    return {
      schemaVersion: LATEST_SCHEMA,
      contentVersion: 1,
      appVersion: AppConfig.VERSION || '3.0.0',
      savedAt: Date.now(),
      checksum,
      slices
    };
  }

  // ─── Active Save Operations ─────────────────────────────────────────────────

  /**
   * Saves the current state to the 'active' slot with backup rotation.
   * @returns {Promise<boolean>} True if save succeeded.
   */
  async saveActive() {
    if (this.isHydrating) return false;

    this.eventBus.emit(EventNames.SAVE_STARTED);
    const saveFile = this.createSaveFile();
    const success = await this.adapter.set('active', saveFile);

    if (success) {
      this.isDirty = false;
      await this.rotateBackups(saveFile);
      logger.info(`SaveSystem: Active save written (Checksum: ${saveFile.checksum}).`);
      this.eventBus.emit(EventNames.SAVE_COMPLETED, {
        savedAt: saveFile.savedAt,
        checksum: saveFile.checksum
      });
      return true;
    } else {
      logger.error('SaveSystem: Active save write failed.');
      this.eventBus.emit(EventNames.SAVE_FAILED, { reason: 'write_failed' });
      return false;
    }
  }

  /**
   * Rotates backup chain: backup_2 → backup_3, backup_1 → backup_2, active → backup_1.
   * @param {Object} saveFile - The save file to store as backup_1.
   */
  async rotateBackups(saveFile) {
    try {
      const b2 = await this.adapter.get('backup_2');
      if (b2) await this.adapter.set('backup_3', b2);

      const b1 = await this.adapter.get('backup_1');
      if (b1) await this.adapter.set('backup_2', b1);

      await this.adapter.set('backup_1', saveFile);
    } catch (err) {
      logger.warn('SaveSystem: Backup rotation encountered an error.', err);
    }
  }

  // ─── Validation ─────────────────────────────────────────────────────────────

  /**
   * Validates a save file structure and checksum.
   * @param {Object|null} saveFile
   * @returns {{ valid: boolean, reason?: string }}
   */
  validateSaveFile(saveFile) {
    if (!saveFile || typeof saveFile !== 'object') {
      return { valid: false, reason: 'Empty or invalid JSON.' };
    }
    if (!saveFile.schemaVersion || !saveFile.slices || !saveFile.checksum) {
      return { valid: false, reason: 'Missing required SaveFile headers.' };
    }
    const calculated = calculateChecksum(saveFile.slices);
    if (calculated !== saveFile.checksum) {
      return {
        valid: false,
        reason: `Checksum mismatch (Expected: ${saveFile.checksum}, Calculated: ${calculated}).`
      };
    }
    return { valid: true };
  }

  // ─── Load & Hydrate ─────────────────────────────────────────────────────────

  /**
   * Loads the active save or falls back through the backup chain.
   * @returns {Promise<{ success: boolean, recovered?: boolean, backupKey?: string, newGame?: boolean }>}
   */
  async loadActive() {
    this.isHydrating = true;

    try {
      let activeSave = await this.adapter.get('active');
      activeSave = migrateSaveFile(activeSave);
      let val = this.validateSaveFile(activeSave);

      if (val.valid) {
        this.hydrateSlices(activeSave.slices);
        logger.info('SaveSystem: Active save loaded and hydrated.');
        return { success: true, recovered: false };
      }

      // Try Backup Chain
      logger.warn(`SaveSystem: Active save validation failed (${val.reason}). Checking backup chain...`);

      for (const backupKey of BACKUP_KEYS) {
        let backupSave = await this.adapter.get(backupKey);
        backupSave = migrateSaveFile(backupSave);
        const bVal = this.validateSaveFile(backupSave);

        if (bVal.valid) {
          logger.info(`SaveSystem: Recovered successfully from [${backupKey}].`);
          this.hydrateSlices(backupSave.slices);
          await this.adapter.set('active', backupSave);
          this.eventBus.emit(EventNames.SAVE_RECOVERED, { backupKey });
          return { success: true, recovered: true, backupKey };
        }
      }

      logger.warn('SaveSystem: No active save or valid backups found. Starting fresh session.');
      return { success: false, newGame: true };

    } finally {
      // Small delay to ensure all hydration events settle before re-enabling dirty tracking
      setTimeout(() => {
        this.isHydrating = false;
        this.isDirty = false;
      }, 100);
    }
  }

  /**
   * Hydrates all registered systems from saved slice data.
   * @param {Object} slices - Map of sliceId -> saved state.
   */
  hydrateSlices(slices) {
    for (const [sliceId, system] of this.persistables.entries()) {
      if (slices[sliceId]) {
        try {
          system.applySaveState(slices[sliceId]);
          logger.info(`SaveSystem: Hydrated system [${sliceId}].`);
        } catch (err) {
          logger.error(`SaveSystem: Error applying state to slice "${sliceId}"`, err);
        }
      }
    }
  }

  // ─── Manual Slot Operations ─────────────────────────────────────────────────

  /**
   * Saves current state to a manual slot.
   * @param {string} slotId - One of 'manual_1', 'manual_2', 'manual_3'.
   * @returns {Promise<boolean>}
   */
  async saveManualSlot(slotId) {
    if (!MANUAL_SLOT_IDS.includes(slotId)) return false;
    const saveFile = this.createSaveFile();
    const success = await this.adapter.set(slotId, saveFile);
    if (success) {
      logger.info(`SaveSystem: Saved manual slot [${slotId}].`);
    }
    return success;
  }

  /**
   * Loads a manual slot into active state.
   * @param {string} slotId
   * @returns {Promise<boolean>}
   */
  async loadManualSlot(slotId) {
    let saveFile = await this.adapter.get(slotId);
    saveFile = migrateSaveFile(saveFile);
    const val = this.validateSaveFile(saveFile);

    if (!val.valid) {
      logger.error(`SaveSystem: Failed to load manual slot [${slotId}]: ${val.reason}`);
      return false;
    }

    this.isHydrating = true;
    try {
      this.hydrateSlices(saveFile.slices);
      await this.saveActive();
      logger.info(`SaveSystem: Loaded manual slot [${slotId}].`);
      return true;
    } finally {
      setTimeout(() => {
        this.isHydrating = false;
        this.isDirty = false;
      }, 100);
    }
  }

  async exportActive() {
    const f = await this.adapter.get('active');
    return f ? JSON.stringify(f, null, 2) : null;
  }

  async importSave(jsonString) {
    let file = null;
    try { file = JSON.parse(jsonString); } catch (e) { return { success: false, reason: 'invalid_json' }; }
    file = migrateSaveFile(file);
    const val = this.validateSaveFile(file);
    if (!val.valid) return { success: false, reason: val.reason };
    const ok = await this.adapter.set('active', file);
    if (ok) await this.rotateBackups(file);
    return { success: ok };
  }

  /**
   * Deletes a manual slot.
   * @param {string} slotId
   * @returns {Promise<boolean>}
   */
  async deleteManualSlot(slotId) {
    return await this.adapter.delete(slotId);
  }

  // ─── Archive (New Game Straight-Through) ────────────────────────────────────

  /**
   * Archives the active save to the first available manual slot,
   * then wipes active + all backups. Used by New Game flow.
   * @returns {Promise<{ archived: boolean, slotLabel: string }>}
   */
  async archiveActive() {
    this.isHydrating = true;

    try {
      const activeSave = await this.adapter.get('active');
      const val = this.validateSaveFile(activeSave);
      let archived = false;
      let slotLabel = 'Slot 1';

      if (val.valid && activeSave) {
        let targetSlot = 'manual_1';

        for (const slotId of MANUAL_SLOT_IDS) {
          const existing = await this.adapter.get(slotId);
          if (!existing) {
            targetSlot = slotId;
            break;
          }
        }

        activeSave.archivedFrom = 'new-game';
        activeSave.archivedAt = Date.now();
        await this.adapter.set(targetSlot, activeSave);

        const slotIndex = MANUAL_SLOT_IDS.indexOf(targetSlot) + 1;
        slotLabel = `Slot ${slotIndex}`;
        archived = true;
        logger.info(`SaveSystem: Active save archived to [${targetSlot}] (${slotLabel}).`);
      }

      // Wipe active + backups
      await this.adapter.delete('active');
      for (const key of BACKUP_KEYS) {
        await this.adapter.delete(key);
      }

      return { archived, slotLabel };

    } finally {
      this.isHydrating = false;
    }
  }

  // ─── Wipe All ───────────────────────────────────────────────────────────────

  /**
   * Deletes all save data (active, backups, manual slots).
   */
  async wipeAllSaves() {
    this.isHydrating = true;
    try {
      const keys = await this.adapter.list();
      for (const k of keys) {
        try {
          await this.adapter.delete(k);
        } catch (err) {
          logger.warn(`SaveSystem: Failed to delete key "${k}"`, err);
        }
      }
      logger.info('SaveSystem: All save files wiped.');
    } finally {
      this.isHydrating = false;
    }
  }

  // ─── Save Summary (FIX BUG-013) ─────────────────────────────────────────────

  /**
   * Returns a summary of the active save for Title Screen display.
   *
   * FIX BUG-013: Now reads `rosterSlice.heroes` (correct key) instead of
   * `rosterSlice.unlockedHeroes` (nonexistent), and reads `slices.progression`
   * (correct slice name) instead of `slices.campaign` (nonexistent).
   *
   * @returns {Promise<{
   *   exists: boolean,
   *   rosterCount: number,
   *   highestMissionName: string,
   *   savedAtLabel: string
   * }>}
   */
  async getActiveSummary() {
    try {
      let activeSave = await this.adapter.get('active');
      let val = this.validateSaveFile(activeSave);

      // Fallback to backup_1 if active is corrupt
      if (!val.valid) {
        const b1 = await this.adapter.get('backup_1');
        if (this.validateSaveFile(b1).valid) {
          activeSave = b1;
          val = { valid: true };
        }
      }

      if (!val.valid || !activeSave) {
        return {
          exists: false,
          rosterCount: 0,
          highestMissionName: 'Node 1 — Glasssteppe Outpost',
          savedAtLabel: ''
        };
      }

      // FIX: Read correct roster slice structure
      // RosterSystem registers: { heroes: [], nextSeed: 1 }
      const rosterSlice = activeSave.slices?.roster || {};
      const rosterCount = Array.isArray(rosterSlice.heroes)
        ? rosterSlice.heroes.length
        : 1;

      // FIX: Read correct progression slice (not 'campaign')
      // MissionSystem registers: { missions: {}, activeMissionId, highestUnlockedMissionId }
      const progressionSlice = activeSave.slices?.progression || {};
      const missions = progressionSlice.missions || {};
      const clearedCount = Object.values(missions).filter(m => m && m.cleared).length;
      const highestNodeNum = Math.min(10, clearedCount + 1);
      const nodeName = NODE_NAMES[highestNodeNum] || `Node ${highestNodeNum}`;
      const highestMissionName = `Node ${highestNodeNum} — ${nodeName}`;

      // Format saved-at label
      const savedAt = activeSave.savedAt || Date.now();
      const diffMs = Math.max(0, Date.now() - savedAt);
      let savedAtLabel = 'just now';

      if (diffMs > 86400000) { // > 24 hours
        const days = Math.floor(diffMs / 86400000);
        savedAtLabel = `${days}d ago`;
      } else if (diffMs > 3600000) { // > 1 hour
        const hours = Math.floor(diffMs / 3600000);
        savedAtLabel = `${hours}h ago`;
      } else if (diffMs > 60000) { // > 1 minute
        const mins = Math.floor(diffMs / 60000);
        savedAtLabel = `${mins}m ago`;
      }

      return {
        exists: true,
        rosterCount,
        highestMissionName,
        savedAtLabel
      };

    } catch (err) {
      logger.error('SaveSystem.getActiveSummary: Unexpected error.', err);
      return {
        exists: false,
        rosterCount: 0,
        highestMissionName: 'Node 1 — Glasssteppe Outpost',
        savedAtLabel: ''
      };
    }
  }

  // ─── Testing Utilities ──────────────────────────────────────────────────────

  /**
   * Corrupts the active save checksum for testing backup recovery.
   */
  async corruptActiveSaveForTesting() {
    const activeSave = await this.adapter.get('active');
    if (activeSave) {
      activeSave.checksum = 'deadbeef';
      await this.adapter.set('active', activeSave);
      logger.info('SaveSystem Test: Active save corrupted with bad checksum (deadbeef).');
    } else {
      logger.warn('SaveSystem Test: No active save to corrupt.');
    }
  }

  // ─── Disposal ───────────────────────────────────────────────────────────────

  dispose() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.dirtyIntervalTimer) {
      clearInterval(this.dirtyIntervalTimer);
      this.dirtyIntervalTimer = null;
    }
    this.eventBus.off(EventNames.STATE_CHANGED, this.onStateChanged);
    this.persistables.clear();
    logger.debug('SaveSystem disposed.');
  }
}