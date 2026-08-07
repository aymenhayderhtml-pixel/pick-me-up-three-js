import generatorsData from '@/data/idle/generators.json';
import { EventNames } from '@/config/EventNames.js';
import { AppConfig } from '@/config/AppConfig.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Currency ID for Aether Flux passive generation. */
const CURRENCY_AETHER_FLUX = 'aether_flux';

/** Item ID for Hollow Remnant passive generation. */
const ITEM_HOLLOW_REMNANT = 'item.hollow_remnant';

/** Default maximum offline cap in seconds (12 hours). */
const DEFAULT_MAX_OFFLINE_SECONDS = 43200;

// ─── IdleSystem ───────────────────────────────────────────────────────────────

/**
 * IdleSystem — Passive resource generator calculation & safe integer time tracking.
 *
 * Responsibilities:
 *   - Calculates offline yields based on wall-clock elapsed time
 *   - Applies clock-tampering protection (future timestamps clamped to 0)
 *   - Caps maximum offline accumulation at configurable limit (default 12h)
 *   - Manages unclaimed yield accumulation in the `idle` state slice
 *   - Provides claim functionality to convert yields to economy/inventory
 *   - Flushes timestamp on visibility change for accurate offline tracking
 *
 * Design Rules (from v0.10 design record):
 *   - Wall-clock progression uses Date.now(), decoupled from frame clock
 *   - Math.floor prevents fractional yield drift
 *   - Future timestamps clamped to 0 seconds delta with log warnings
 *   - Maximum offline time capped at 12 hours (43,200 seconds)
 *   - Generators: gen.aether_conduit (+0.50 Flux/sec), gen.remnant_harvester (+0.005 Remnants/sec)
 */
export class IdleSystem {
  /**
   * @param {import('@/core/EventBus.js').EventBus} eventBus
   * @param {import('@/state/StateStore.js').StateStore} stateStore
   * @param {import('@/systems/economy/EconomySystem.js').EconomySystem} economySystem
   * @param {import('@/systems/inventory/InventorySystem.js').InventorySystem} inventorySystem
   */
  constructor(eventBus, stateStore, economySystem, inventorySystem) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.economySystem = economySystem;
    this.inventorySystem = inventorySystem;

    // ── Generator Definitions (frozen, read-only) ──
    this.generators = generatorsData.map(g => Object.freeze({ ...g }));

    // ── Precompute rates from generator data ──
    this._ratesPerSecond = this._computeRatesPerSecond();

    // ── Register idle slice in StateStore ──
    this.sliceHandle = this.stateStore.registerSlice('idle', {
      lastSeenTimestamp: Date.now(),
      unclaimedYields: {
        [CURRENCY_AETHER_FLUX]: 0,
        [ITEM_HOLLOW_REMNANT]: 0
      }
    });

    logger.info(
      `IdleSystem initialized with ${this.generators.length} generators. ` +
      `Rates: ${CURRENCY_AETHER_FLUX}=${this._ratesPerSecond[CURRENCY_AETHER_FLUX]}/s, ` +
      `${ITEM_HOLLOW_REMNANT}=${this._ratesPerSecond[ITEM_HOLLOW_REMNANT]}/s`
    );
  }

  // ─── Rate Computation ─────────────────────────────────────────────────────

  /**
   * Computes per-second rates from generator data.
   * Data-driven: no hardcoded values.
   * @returns {Object<string, number>} Map of currencyId → rate per second.
   */
  _computeRatesPerSecond() {
    const rates = {};
    for (const gen of this.generators) {
      if (gen.currencyId && typeof gen.baseRatePerSecond === 'number') {
        rates[gen.currencyId] = gen.baseRatePerSecond;
      }
    }
    return Object.freeze(rates);
  }

  // ─── Persistence Contract ─────────────────────────────────────────────────

  /**
   * Collects current slice state for serialization.
   * @returns {Object} Frozen idle slice state.
   */
  collectSaveState() {
    return this.sliceHandle.get();
  }

  /**
   * Hydrates idle slice from a loaded save state.
   * @param {Object} state - Previously saved idle slice.
   */
  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => {
        // Merge saved state, preserving defaults for missing keys
        draft.lastSeenTimestamp = state.lastSeenTimestamp ?? Date.now();
        draft.unclaimedYields = {
          [CURRENCY_AETHER_FLUX]: state.unclaimedYields?.[CURRENCY_AETHER_FLUX] ?? 0,
          [ITEM_HOLLOW_REMNANT]: state.unclaimedYields?.[ITEM_HOLLOW_REMNANT] ?? 0
        };
      }, 'hydrate_idle');
      logger.info('IdleSystem: Hydrated idle slice from save data.');
    }
  }

  // ─── Offline Calculation ──────────────────────────────────────────────────

  /**
   * Calculates offline yields based on elapsed wall-clock time since last seen.
   *
   * Side effects:
   *   - Updates `lastSeenTimestamp` to current time
   *   - Adds newly earned yields to `unclaimedYields` accumulator
   *   - Emits `IDLE_CALCULATED` event
   *
   * Clock tampering protection:
   *   - Future timestamps (now < lastSeen) are clamped to 0 seconds
   *   - Maximum offline time is capped at configurable limit (default 12h)
   *
   * @returns {{
   *   deltaSec: number,
   *   yields: Object<string, number>,
   *   newlyEarned: Object<string, number>
   * }} Calculation result with actual numeric values.
   */
  calculateOffline() {
    const now = Date.now();
    const state = this.sliceHandle.get();
    const lastSeen = state.lastSeenTimestamp || now;

    // ── 1. Calculate elapsed seconds with tampering protection ──
    let deltaSec = 0;

    if (now < lastSeen) {
      logger.warn(
        `IdleSystem Clock Tampering Detected: ` +
        `Future timestamp (${lastSeen}) > current time (${now}). ` +
        `Resetting delta to 0 seconds.`
      );
      deltaSec = 0;
    } else {
      const maxCapSec = AppConfig.idle?.maxOfflineCapSeconds || DEFAULT_MAX_OFFLINE_SECONDS;
      deltaSec = Math.min(maxCapSec, Math.floor((now - lastSeen) / 1000));
    }

    // ── 2. Calculate yields from generator rates ──
    let fluxEarned = 0;
    let remnantEarned = 0;

    for (const gen of this.generators) {
      const earned = Math.floor(deltaSec * gen.baseRatePerSecond);

      if (gen.currencyId === CURRENCY_AETHER_FLUX) {
        fluxEarned += earned;
      } else if (gen.currencyId === ITEM_HOLLOW_REMNANT) {
        remnantEarned += earned;
      }
    }

    // ── 3. Update state slice (accumulate yields, advance timestamp) ──
    this.sliceHandle.update((draft) => {
      draft.lastSeenTimestamp = now;
      draft.unclaimedYields[CURRENCY_AETHER_FLUX] += fluxEarned;
      draft.unclaimedYields[ITEM_HOLLOW_REMNANT] += remnantEarned;
    }, 'calculate_offline_yields');

    // ── 4. Build result with ACTUAL VALUES (fixes BUG-005) ──
    const updatedState = this.sliceHandle.get();

    const result = {
      deltaSec,
      yields: {
        [CURRENCY_AETHER_FLUX]: updatedState.unclaimedYields[CURRENCY_AETHER_FLUX],
        [ITEM_HOLLOW_REMNANT]: updatedState.unclaimedYields[ITEM_HOLLOW_REMNANT]
      },
      newlyEarned: {
        [CURRENCY_AETHER_FLUX]: fluxEarned,
        [ITEM_HOLLOW_REMNANT]: remnantEarned
      }
    };

    if (deltaSec > 0 && (fluxEarned > 0 || remnantEarned > 0)) {
      logger.info(
        `IdleSystem Offline Calculated: ${deltaSec}s elapsed. ` +
        `Earned +${fluxEarned} Flux, +${remnantEarned} Remnants. ` +
        `Total unclaimed: ${result.yields[CURRENCY_AETHER_FLUX]} Flux, ` +
        `${result.yields[ITEM_HOLLOW_REMNANT]} Remnants.`
      );
    }

    this.eventBus.emit(EventNames.IDLE_CALCULATED, result);
    return result;
  }

  // ─── Yield Claiming ───────────────────────────────────────────────────────

  /**
   * Claims all accumulated unclaimed yields and grants them to the player.
   * Resets unclaimed yields to zero and advances the timestamp.
   *
   * @returns {Object<string, number>} Copy of the claimed yields.
   */
  claimYields() {
    const state = this.sliceHandle.get();
    const yields = state.unclaimedYields;

    // ── Grant Flux to EconomySystem ──
    if (yields[CURRENCY_AETHER_FLUX] > 0) {
      this.economySystem.grant(
        CURRENCY_AETHER_FLUX,
        yields[CURRENCY_AETHER_FLUX],
        'idle_yield_claim'
      );
    }

    // ── Grant Hollow Remnants to InventorySystem ──
    if (yields[ITEM_HOLLOW_REMNANT] > 0) {
      this.inventorySystem.addItem(
        ITEM_HOLLOW_REMNANT,
        yields[ITEM_HOLLOW_REMNANT],
        'idle_yield_claim'
      );
    }

    // ── Snapshot claimed amounts before reset ──
    const claimedCopy = { ...yields };

    // ── Reset unclaimed yields and advance timestamp ──
    this.sliceHandle.update((draft) => {
      draft.unclaimedYields[CURRENCY_AETHER_FLUX] = 0;
      draft.unclaimedYields[ITEM_HOLLOW_REMNANT] = 0;
      draft.lastSeenTimestamp = Date.now();
    }, 'claim_idle_yields');

    if (claimedCopy[CURRENCY_AETHER_FLUX] > 0 || claimedCopy[ITEM_HOLLOW_REMNANT] > 0) {
      logger.info(
        `IdleSystem Yields Claimed: ` +
        `+${claimedCopy[CURRENCY_AETHER_FLUX]} Flux, ` +
        `+${claimedCopy[ITEM_HOLLOW_REMNANT]} Remnants.`
      );
    }

    this.eventBus.emit(EventNames.IDLE_CLAIMED, { claimed: claimedCopy });
    return claimedCopy;
  }

  // ─── Timestamp Flush ──────────────────────────────────────────────────────

  /**
   * Flushes the current timestamp to state for accurate offline tracking.
   * Called on `visibilitychange` (tab hide) to prevent yield inflation
   * from background tab time accumulation.
   */
  flushTimestamp() {
    this.sliceHandle.update((draft) => {
      draft.lastSeenTimestamp = Date.now();
    }, 'flush_timestamp');
  }

  // ─── Rate Query ───────────────────────────────────────────────────────────

  /**
   * Returns the passive generation rates per second.
   * Data-driven from generators.json — no hardcoded values.
   *
   * @returns {Object<string, number>} Map of currencyId → rate per second.
   */
  getRatesPerSecond() {
    return this._ratesPerSecond;
  }
}