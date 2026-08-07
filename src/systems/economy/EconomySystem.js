import currencies from '@/data/economy/currencies.json';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class EconomySystem {
  constructor(eventBus, stateStore) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.currenciesMap = new Map();

    currencies.forEach(c => this.currenciesMap.set(c.id, Object.freeze(c)));

    // Register economy slice in StateStore
    const initialBalances = {};
    currencies.forEach(c => { initialBalances[c.id] = 0; });

    this.sliceHandle = this.stateStore.registerSlice('economy', {
      balances: initialBalances
    });

    logger.info('EconomySystem initialized.');
  }

  listCurrencies() {
    return Array.from(this.currenciesMap.values());
  }

  collectSaveState() {
    return this.sliceHandle.get();
  }

  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => {
        Object.assign(draft, state);
      }, 'hydrate_economy');
    }
  }

  getCurrencyDef(currencyId) {
    return this.currenciesMap.get(currencyId) || null;
  }

  getBalance(currencyId) {
    const balances = this.sliceHandle.get().balances;
    return balances[currencyId] || 0;
  }

  grant(currencyId, amount, reason = 'system_grant') {
    if (amount <= 0) return this.getBalance(currencyId);

    const currencyDef = this.getCurrencyDef(currencyId);
    const cap = currencyDef ? currencyDef.cap : 999999;
    let newBalance = 0;

    this.sliceHandle.update((draft) => {
      const current = draft.balances[currencyId] || 0;
      newBalance = Math.min(current + amount, cap);
      draft.balances = {
        ...draft.balances,
        [currencyId]: newBalance
      };
    }, `grant_${reason}`);

    logger.info(`Currency Granted: +${amount} ${currencyId} (${reason}) -> Balance: ${newBalance}`);

    this.eventBus.emit(EventNames.CURRENCY_CHANGED, {
      currencyId,
      balance: newBalance,
      delta: amount,
      reason
    });

    return newBalance;
  }

  spend(currencyId, amount, reason = 'system_spend') {
    if (amount <= 0) return true;

    const currentBalance = this.getBalance(currencyId);
    if (currentBalance < amount) {
      logger.warn(`Economy.spend failed: Insufficient ${currencyId}. Required: ${amount}, Available: ${currentBalance}`);
      return false;
    }

    let newBalance = 0;

    this.sliceHandle.update((draft) => {
      newBalance = draft.balances[currencyId] - amount;
      draft.balances = {
        ...draft.balances,
        [currencyId]: newBalance
      };
    }, `spend_${reason}`);

    logger.info(`Currency Spent: -${amount} ${currencyId} (${reason}) -> Balance: ${newBalance}`);

    this.eventBus.emit(EventNames.CURRENCY_CHANGED, {
      currencyId,
      balance: newBalance,
      delta: -amount,
      reason
    });

    return true;
  }
}
