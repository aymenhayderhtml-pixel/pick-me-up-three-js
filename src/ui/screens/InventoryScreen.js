import { UIScreen } from '@/ui/UIScreen.js';
import { CurrencyBar } from '@/ui/components/CurrencyBar.js';
import { RarityBadge } from '@/ui/components/RarityBadge.js';
import { ConfirmModal } from '@/ui/modals/ConfirmModal.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { EventNames } from '@/config/EventNames.js';

export class InventoryScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.INVENTORY, eventBus, systems);
    this.activeTab = 'equipment';
    this.selectedEquipmentId = null;
    this.currencyBar = null;

    this.onInventoryUpdated = this.onInventoryUpdated.bind(this);
    this.onEquipmentUpdated = this.onEquipmentUpdated.bind(this);
  }

  render() {
    const el = document.createElement('div');
    el.className = 'inventory-screen-layout';

    this.currencyBar = new CurrencyBar(this.eventBus, this.systems.economySystem);
    const cbarEl = this.currencyBar.render();

    el.innerHTML = `
      <div class="screen-header">
        <div class="screen-header-left">
          <button class="btn btn-back" id="inventory-back-btn">← Hub</button>
          <h1 tabindex="-1">STARFORGE VAULT</h1>
        </div>
        <div class="screen-header-right" id="inventory-cbar-host"></div>
      </div>
      <div class="inventory-tabs-row">
        <button class="tab-btn active" id="tab-equipment-btn">Equipment Relics</button>
        <button class="tab-btn" id="tab-materials-btn">Materials</button>
      </div>

      <div class="inventory-main-content">
        <div class="inventory-grid" id="inventory-grid-container"></div>
        <div class="inventory-detail-panel" id="inventory-detail-panel"></div>
      </div>
    `;

    el.querySelector('#inventory-cbar-host').appendChild(cbarEl);

    // Back button
    el.querySelector('#inventory-back-btn').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.HUB, 'back_button');
      }
    });

    // Tab buttons
    const tabEq = el.querySelector('#tab-equipment-btn');
    const tabMat = el.querySelector('#tab-materials-btn');

    tabEq.addEventListener('click', () => {
      this.activeTab = 'equipment';
      tabEq.classList.add('active');
      tabMat.classList.remove('active');
      this.renderInventoryGrid();
    });

    tabMat.addEventListener('click', () => {
      this.activeTab = 'materials';
      tabMat.classList.add('active');
      tabEq.classList.remove('active');
      this.renderInventoryGrid();
    });

    return el;
  }

  onShow() {
    this.eventBus.on(EventNames.INVENTORY_UPDATED, this.onInventoryUpdated);
    this.eventBus.on(EventNames.EQUIPMENT_EQUIPPED, this.onEquipmentUpdated);
    this.eventBus.on(EventNames.EQUIPMENT_UNEQUIPPED, this.onEquipmentUpdated);
    this.eventBus.on(EventNames.EQUIPMENT_ENHANCED, this.onEquipmentUpdated);
    this.renderInventoryGrid();
  }

  onHide() {
    this.eventBus.off(EventNames.INVENTORY_UPDATED, this.onInventoryUpdated);
    this.eventBus.off(EventNames.EQUIPMENT_EQUIPPED, this.onEquipmentUpdated);
    this.eventBus.off(EventNames.EQUIPMENT_UNEQUIPPED, this.onEquipmentUpdated);
    this.eventBus.off(EventNames.EQUIPMENT_ENHANCED, this.onEquipmentUpdated);
  }

  onInventoryUpdated() {
    this.renderInventoryGrid();
  }

  onEquipmentUpdated() {
    this.renderInventoryGrid();
  }

  renderInventoryGrid() {
    const gridEl = this.element.querySelector('#inventory-grid-container');
    const detailEl = this.element.querySelector('#inventory-detail-panel');
    if (!gridEl || !detailEl) return;

    gridEl.innerHTML = '';

    if (this.activeTab === 'materials') {
      const materials = this.systems.inventorySystem.listItems();
      if (materials.length === 0) {
        gridEl.innerHTML = `<div class="empty-roster-state"><p>No materials owned. Salvage gear to obtain scrap.</p></div>`;
      } else {
        materials.forEach(mat => {
          const card = document.createElement('div');
          card.className = 'item-stack-card';
          card.innerHTML = `
            <div class="item-icon">${mat.definition.iconGlyph || '📦'}</div>
            <div class="item-info">
              <span class="item-name">${mat.definition.name}</span>
              <span class="item-desc">${mat.definition.description}</span>
            </div>
            <div class="item-count">x${mat.count}</div>
          `;
          gridEl.appendChild(card);
        });
      }
      detailEl.innerHTML = `<div class="detail-empty">Materials are consumed during crafting and enhancement</div>`;
      return;
    }

    // Equipment Tab
    const equipmentList = this.systems.inventorySystem.listEquipment();

    if (equipmentList.length === 0) {
      gridEl.innerHTML = `<div class="empty-roster-state"><p>No equipment owned. Use debug [ +Gear ] to grant relics.</p></div>`;
      this.renderEquipmentDetail(null);
      return;
    }

    let activeInstance = equipmentList.find(e => e.instanceId === this.selectedEquipmentId);
    if (!activeInstance && equipmentList.length > 0) {
      activeInstance = equipmentList[0];
      this.selectedEquipmentId = activeInstance.instanceId;
    }

    equipmentList.forEach(instance => {
      const def = this.systems.equipmentSystem.getEquipmentDef(instance.definitionId);
      if (!def) return;

      const card = document.createElement('div');
      card.className = `hero-card equipment-card ${instance.instanceId === this.selectedEquipmentId ? 'is-selected' : ''}`;
      card.setAttribute('tabindex', '0');

      const boundTag = instance.boundHeroInstanceId ? '<span class="bound-tag">EQUIPPED</span>' : '';
      const tierTag = instance.enhancementTier > 0 ? `<span class="tier-tag">+${instance.enhancementTier}</span>` : '';

      card.innerHTML = `
        <div class="hero-card-header">
          <span class="hero-role-tag">${def.slot.toUpperCase()}</span>
          ${tierTag}
        </div>
        <div class="hero-card-body">
          <div class="hero-card-title">${def.name}</div>
          ${boundTag}
        </div>
      `;

      card.addEventListener('click', () => {
        this.selectedEquipmentId = instance.instanceId;
        this.renderInventoryGrid();
      });

      gridEl.appendChild(card);
    });

    if (activeInstance) {
      this.renderEquipmentDetail(activeInstance);
    } else {
      this.renderEquipmentDetail(null);
    }
  }

  renderEquipmentDetail(instance) {
    const detailEl = this.element.querySelector('#inventory-detail-panel');
    if (!detailEl) return;

    if (!instance) {
      detailEl.innerHTML = `<div class="detail-empty">Select a relic to inspect stats and affixes</div>`;
      return;
    }

    const def = this.systems.equipmentSystem.getEquipmentDef(instance.definitionId);
    const tierMult = 1 + 0.05 * instance.enhancementTier;

    let baseStatsHtml = '';
    for (const [k, v] of Object.entries(def.baseStats)) {
      const scaled = Math.round(v * tierMult);
      baseStatsHtml += `<div class="stat-row"><span>${k.toUpperCase()}</span><span>+${scaled}</span></div>`;
    }

    let affixesHtml = '';
    if (instance.affixes.length === 0) {
      affixesHtml = '<span class="text-muted">No random affixes</span>';
    } else {
      instance.affixes.forEach(aff => {
        const valStr = aff.mode === 'flat' ? `+${aff.value}` : `+${aff.value}%`;
        affixesHtml += `<div class="affix-chip"><span>${aff.statKey.toUpperCase()}</span><span>${valStr}</span></div>`;
      });
    }

    const isMaxTier = instance.enhancementTier >= 5;
    const enhanceCost = 20 + 10 * instance.enhancementTier;
    const alloys = this.systems.economySystem.getBalance('starforge_alloys');
    const canEnhance = !isMaxTier && alloys >= enhanceCost;

    // Roster Heroes Dropdown
    const roster = this.systems.rosterSystem ? this.systems.rosterSystem.getRoster() : [];
    let heroOptionsHtml = '<option value="">-- Assign Hero --</option>';
    roster.forEach(h => {
      const hDef = this.systems.heroSystem.getDefinition(h.definitionId);
      const name = hDef ? hDef.name : h.definitionId;
      const selected = instance.boundHeroInstanceId === h.instanceId ? 'selected' : '';
      heroOptionsHtml += `<option value="${h.instanceId}" ${selected}>${name} (L${h.level})</option>`;
    });

    detailEl.innerHTML = `
      <div class="detail-header">
        <div class="detail-title-group">
          <h2>${def.name} ${instance.enhancementTier > 0 ? `+${instance.enhancementTier}` : ''}</h2>
          <span class="detail-subtitle">${def.slot.toUpperCase()} • ${def.loreReference}</span>
        </div>
      </div>

      <div class="detail-badge-row">
        <div id="eq-detail-rarity-badge-host"></div>
        <span class="detail-tag">${def.slot}</span>
      </div>

      <div class="detail-stats-section">
        <h3>Base Stats (+5% per Tier)</h3>
        <div class="stats-grid">${baseStatsHtml}</div>
      </div>

      <div class="detail-skills-section">
        <h3>Random Affixes</h3>
        <div class="affix-list-row">${affixesHtml}</div>
      </div>

      <div class="equip-assign-box">
        <label for="eq-hero-select">Equip to Hero:</label>
        <div class="equip-assign-controls">
          <select id="eq-hero-select" class="ui-select">${heroOptionsHtml}</select>
          <button class="btn btn-secondary" id="eq-assign-btn">Assign</button>
        </div>
      </div>

      <div class="detail-actions">
        <button class="btn btn-primary btn-block" id="eq-enhance-btn" ${!canEnhance ? 'disabled' : ''}>
          ${isMaxTier ? 'Max Attunement (+5)' : `Enhance (+1) — ${enhanceCost} Alloys`}
        </button>
        <button class="btn btn-secondary btn-block btn-danger" id="eq-salvage-btn">Salvage Relic</button>
      </div>
    `;

    const badgeHost = detailEl.querySelector('#eq-detail-rarity-badge-host');
    if (badgeHost) badgeHost.appendChild(RarityBadge.create(def.rarity));

    // Assign Hero Handler
    const assignBtn = detailEl.querySelector('#eq-assign-btn');
    const heroSelect = detailEl.querySelector('#eq-hero-select');

    assignBtn.addEventListener('click', () => {
      const heroInstId = heroSelect.value;
      if (heroInstId) {
        this.systems.equipmentSystem.equip(instance.instanceId, heroInstId);
      } else if (instance.boundHeroInstanceId) {
        this.systems.equipmentSystem.unequip(instance.boundHeroInstanceId, def.slot);
      }
    });

    // Enhance Handler
    const enhanceBtn = detailEl.querySelector('#eq-enhance-btn');
    enhanceBtn.addEventListener('click', () => {
      if (this.systems.equipmentSystem) {
        this.systems.equipmentSystem.enhance(instance.instanceId);
      }
    });

    // Salvage Handler (Triggers ConfirmModal)
    const salvageBtn = detailEl.querySelector('#eq-salvage-btn');
    salvageBtn.addEventListener('click', () => {
      if (this.systems.modalManager) {
        this.systems.modalManager.openModal(new ConfirmModal(), {
          title: 'Salvage Relic?',
          message: `Are you sure you want to unmake "${def.name}"? It will be destroyed and converted into materials.`,
          confirmLabel: 'Salvage',
          cancelLabel: 'Cancel',
          onConfirm: () => {
            this.systems.equipmentSystem.salvage(instance.instanceId);
          }
        });
      }
    });
  }
}
