import itemsData from '@/data/items/items.json';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class InventorySystem {
  constructor(eventBus, stateStore) {
    this.eventBus = eventBus;
    this.stateStore = stateStore;

    this.itemsMap = new Map();
    itemsData.forEach(i => this.itemsMap.set(i.id, Object.freeze(i)));

    // Register inventory slice in StateStore
    this.sliceHandle = this.stateStore.registerSlice('inventory', {
      itemStacks: {},
      equipmentInstances: [],
      nextEquipmentSeed: 1
    });

    logger.info('InventorySystem initialized container slice.');
  }

  collectSaveState() {
    return this.sliceHandle.get();
  }

  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((draft) => {
        Object.assign(draft, state);
      }, 'hydrate_inventory');
    }
  }


  getItemDef(itemId) {
    return this.itemsMap.get(itemId) || null;
  }

  getItemCount(itemId) {
    const itemStacks = this.sliceHandle.get().itemStacks;
    return itemStacks[itemId] || 0;
  }

  addItem(itemId, amount, reason = 'system_grant') {
    if (amount <= 0) return this.getItemCount(itemId);

    let newCount = 0;

    this.sliceHandle.update((draft) => {
      const current = draft.itemStacks[itemId] || 0;
      newCount = current + amount;
      draft.itemStacks = {
        ...draft.itemStacks,
        [itemId]: newCount
      };
    }, `add_${reason}`);

    logger.info(`Item Acquired: +${amount} [${itemId}] (${reason}) -> Stack: ${newCount}`);

    this.eventBus.emit(EventNames.ITEM_ACQUIRED, {
      itemId,
      amount,
      newCount,
      reason
    });

    this.eventBus.emit(EventNames.INVENTORY_UPDATED, {
      inventory: this.sliceHandle.get()
    });

    return newCount;
  }

  consumeItem(itemId, amount, reason = 'system_consume') {
    if (amount <= 0) return true;

    const currentCount = this.getItemCount(itemId);
    if (currentCount < amount) {
      logger.warn(`Inventory.consumeItem failed: Insufficient [${itemId}]. Needed: ${amount}, Owned: ${currentCount}`);
      return false;
    }

    let newCount = 0;

    this.sliceHandle.update((draft) => {
      newCount = draft.itemStacks[itemId] - amount;
      draft.itemStacks = {
        ...draft.itemStacks,
        [itemId]: newCount
      };
    }, `consume_${reason}`);

    logger.info(`Item Consumed: -${amount} [${itemId}] (${reason}) -> Stack: ${newCount}`);

    this.eventBus.emit(EventNames.ITEM_CONSUMED, {
      itemId,
      amount,
      newCount,
      reason
    });

    this.eventBus.emit(EventNames.INVENTORY_UPDATED, {
      inventory: this.sliceHandle.get()
    });

    return true;
  }

  addEquipmentInstance(instance) {
    this.sliceHandle.update((draft) => {
      draft.equipmentInstances = [...draft.equipmentInstances, Object.freeze(instance)];
    }, 'add_equipment_instance');

    this.eventBus.emit(EventNames.INVENTORY_UPDATED, {
      inventory: this.sliceHandle.get()
    });
  }

  removeEquipmentInstance(instanceId) {
    this.sliceHandle.update((draft) => {
      draft.equipmentInstances = draft.equipmentInstances.filter(eq => eq.instanceId !== instanceId);
    }, 'remove_equipment_instance');

    this.eventBus.emit(EventNames.INVENTORY_UPDATED, {
      inventory: this.sliceHandle.get()
    });
  }

  updateEquipmentInstance(instance) {
    this.sliceHandle.update((draft) => {
      draft.equipmentInstances = draft.equipmentInstances.map(eq =>
        eq.instanceId === instance.instanceId ? Object.freeze(instance) : eq
      );
    }, 'update_equipment_instance');

    this.eventBus.emit(EventNames.INVENTORY_UPDATED, {
      inventory: this.sliceHandle.get()
    });
  }

  getEquipmentInstance(instanceId) {
    return this.sliceHandle.get().equipmentInstances.find(eq => eq.instanceId === instanceId) || null;
  }

  listEquipment() {
    return this.sliceHandle.get().equipmentInstances;
  }

  listItems() {
    const itemStacks = this.sliceHandle.get().itemStacks;
    const result = [];
    for (const [id, count] of Object.entries(itemStacks)) {
      if (count > 0) {
        result.push({ definition: this.getItemDef(id), count });
      }
    }
    return result;
  }
}
