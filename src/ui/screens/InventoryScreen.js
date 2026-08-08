import { UIScreen } from '@/ui/UIScreen.js';
import { CurrencyBar } from '@/ui/components/CurrencyBar.js';
import { RarityBadge } from '@/ui/components/RarityBadge.js';
import { ConfirmModal } from '@/ui/modals/ConfirmModal.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { EventNames } from '@/config/EventNames.js';
import { QUALITY_MULTS, QUALITY_NAMES, QUALITY_COLORS } from '@/systems/equipment/EquipmentSystem.js';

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
          <h1 tabindex="-1">THE FORGE</h1>
        </div>
        <div class="screen-header-right" id="inventory-cbar-host"></div>
      </div>
      <div class="inventory-tabs-row">
        <button class="tab-btn active" id="tab-equipment-btn">Equipment Relics</button>
        <button class="tab-btn" id="tab-materials-btn">Materials</button>
        <button class="tab-btn" id="tab-forge-btn">⚒️ Forge</button>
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
    const tabForge = el.querySelector('#tab-forge-btn');

    tabEq.addEventListener('click', () => {
      this.activeTab = 'equipment';
      tabEq.classList.add('active');
      tabMat.classList.remove('active');
      tabForge.classList.remove('active');
      this.renderInventoryGrid();
    });

    tabMat.addEventListener('click', () => {
      this.activeTab = 'materials';
      tabMat.classList.add('active');
      tabEq.classList.remove('active');
      tabForge.classList.remove('active');
      this.renderInventoryGrid();
    });

    tabForge.addEventListener('click', () => {
      this.activeTab = 'forge';
      tabForge.classList.add('active');
      tabEq.classList.remove('active');
      tabMat.classList.remove('active');
      this.renderInventoryGrid();
    });

    return el;
  }

  onShow() {
    this.eventBus.on(EventNames.INVENTORY_UPDATED, this.onInventoryUpdated);
    this.eventBus.on(EventNames.EQUIPMENT_EQUIPPED, this.onEquipmentUpdated);
    this.eventBus.on(EventNames.EQUIPMENT_UNEQUIPPED, this.onEquipmentUpdated);
    this.eventBus.on(EventNames.EQUIPMENT_ENHANCED, this.onEquipmentUpdated);
    this.eventBus.on(EventNames.FORGE_CRAFTED, this.onEquipmentUpdated);
    this.eventBus.on(EventNames.FORGE_LEVELED, this.onEquipmentUpdated);
    this.eventBus.on(EventNames.EQUIPMENT_REFORGED, this.onEquipmentUpdated);
    this.renderInventoryGrid();
  }

  onHide() {
    this.eventBus.off(EventNames.INVENTORY_UPDATED, this.onInventoryUpdated);
    this.eventBus.off(EventNames.EQUIPMENT_EQUIPPED, this.onEquipmentUpdated);
    this.eventBus.off(EventNames.EQUIPMENT_UNEQUIPPED, this.onEquipmentUpdated);
    this.eventBus.off(EventNames.EQUIPMENT_ENHANCED, this.onEquipmentUpdated);
    this.eventBus.off(EventNames.FORGE_CRAFTED, this.onEquipmentUpdated);
    this.eventBus.off(EventNames.FORGE_LEVELED, this.onEquipmentUpdated);
    this.eventBus.off(EventNames.EQUIPMENT_REFORGED, this.onEquipmentUpdated);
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
    gridEl.classList.toggle('forge-grid', this.activeTab === 'forge');

    if (this.activeTab === 'forge') {
      this.renderForgeTab(gridEl, detailEl);
      return;
    }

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
      gridEl.innerHTML = `<div class="empty-roster-state"><p>No equipment owned. Use debug [ +Gear ] to grant relics or craft at the Forge.</p></div>`;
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
      const qt = instance.qualityTier || 1;
      const qColor = QUALITY_COLORS[qt - 1] || '#94a3b8';

      card.innerHTML = `
        <div class="hero-card-header">
          <span class="hero-role-tag">${def.slot.toUpperCase()}</span>
          ${tierTag}
        </div>
        <div class="hero-card-body">
          <div class="hero-card-title">${def.name}</div>
          <div style="font-size:10px;font-weight:800;color:${qColor};">${QUALITY_NAMES[qt - 1]}</div>
          ${boundTag}
        </div>
      `;

      card.addEventListener('click', () => {
        this.selectedEquipmentId = instance.instanceId;
        this.renderInventoryGrid();
      });

      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.selectedEquipmentId = instance.instanceId;
          this.renderInventoryGrid();
        }
      });

      gridEl.appendChild(card);
    });

    if (activeInstance) {
      this.renderEquipmentDetail(activeInstance);
    } else {
      this.renderEquipmentDetail(null);
    }
  }

  renderForgeTab(gridEl, detailEl) {
    if (!this.systems.forgeSystem) return;
    const forge = this.systems.forgeSystem.getForge();
    const xpNeed = forge.level * 100;
    gridEl.innerHTML = `
      <div class="forge-header-bar" style="grid-column: 1 / -1;">
        <div style="display:flex;justify-content:space-between;">
          <span class="text-gold" style="font-weight:800;">🔥 FORGE LEVEL ${forge.level}</span>
          <span class="text-muted" style="font-size:11px;">Crafts: ${forge.craftCount} • Epic pity: ${forge.critPity}/5</span>
        </div>
        <div class="forge-xp-track"><div class="forge-xp-fill" style="width:${Math.min(100, (forge.xp / xpNeed) * 100)}%"></div></div>
        <span class="text-muted" style="font-size:10px;">${forge.xp}/${xpNeed} XP — higher levels unlock recipes & boost Epic/Legendary odds</span>
      </div>
    `;
    this.systems.forgeSystem.listRecipes().forEach(recipe => {
      const def = this.systems.equipmentSystem.getEquipmentDef(recipe.outputEquipmentId);
      if (!def) return;
      const check = this.systems.forgeSystem.canCraft(recipe);
      const row = document.createElement('div');
      row.className = `recipe-row ${check.levelLocked ? 'locked' : ''}`;
      let matsHtml = '';
      recipe.materials.forEach(m => {
        const owned = this.systems.inventorySystem.getItemCount(m.itemId);
        const itemDef = this.systems.inventorySystem.getItemDef(m.itemId);
        const ok = owned >= m.amount;
        matsHtml += `<span class="mat-chip ${ok ? 'ok' : 'lack'}">${itemDef ? itemDef.iconGlyph : '•'} ${owned}/${m.amount}</span>`;
      });
      const alloys = this.systems.economySystem.getBalance('starforge_alloys');
      matsHtml += `<span class="mat-chip ${alloys >= recipe.alloyCost ? 'ok' : 'lack'}">⚙️ ${alloys}/${recipe.alloyCost}</span>`;
      row.innerHTML = `
        <span class="recipe-name">${def.name}</span>
        <div class="recipe-mats">${matsHtml}</div>
        <button class="btn btn-primary btn-sm" ${check.ok ? '' : 'disabled'}>
          ${check.levelLocked ? `🔒 Lv ${recipe.forgeLevelRequired}` : 'Forge'}
        </button>
      `;
      const btn = row.querySelector('button');
      btn.addEventListener('click', () => {
        btn.disabled = true;
        btn.textContent = '⚒️ Forging...';
        setTimeout(() => {
          const res = this.systems.forgeSystem.craft(recipe.id);
          if (res.success && this.systems.audioManager) this.systems.audioManager.playForgeHammer();
        }, 900);
      });
      gridEl.appendChild(row);
    });
    detailEl.innerHTML = `<div class="detail-empty">Forge relics from Hollow Remnants & Veiled Essence.<br>Epic pity guarantees a high-quality craft after 5 misses.</div>`;
  }

  renderEquipmentDetail(instance) {
    const detailEl = this.element.querySelector('#inventory-detail-panel');
    if (!detailEl) return;

    if (!instance) {
      detailEl.innerHTML = `<div class="detail-empty">Select a relic to inspect stats and affixes</div>`;
      return;
    }

    const def = this.systems.equipmentSystem.getEquipmentDef(instance.definitionId);
    const qt = instance.qualityTier || 1;
    const qualityMult = QUALITY_MULTS[qt - 1] || 1;
    const tierMult = (1 + 0.05 * instance.enhancementTier) * qualityMult;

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

    const reforgeHtml = instance.affixes.length > 0 ? `
      <div class="equip-assign-box">
        <label for="reforge-lock-select">Reforge Affixes (30 Alloys + 50 Shards):</label>
        <div class="equip-assign-controls">
          <select id="reforge-lock-select" class="ui-select">
            <option value="-1">No lock (free reroll all)</option>
            ${instance.affixes.map((a, i) => `<option value="${i}">Lock #${i + 1} (${a.statKey.toUpperCase()})</option>`).join('')}
          </select>
          <button class="btn btn-secondary" id="eq-reforge-btn">🎲 Reforge</button>
        </div>
      </div>
    ` : '';

    detailEl.innerHTML = `
      <div class="detail-header">
        <div class="detail-title-group">
          <h2>${def.name} ${instance.enhancementTier > 0 ? `+${instance.enhancementTier}` : ''}</h2>
          <span class="detail-subtitle">${def.slot.toUpperCase()} • ${def.loreReference}</span>
        </div>
      </div>

      <div class="detail-badge-row">
        <div id="eq-detail-rarity-badge-host"></div>
        <span class="quality-tag" id="eq-quality-tag"></span>
        <span class="detail-tag">${def.slot}</span>
      </div>

      <div class="detail-stats-section">
        <h3>Base Stats (+5%/tier × Quality)</h3>
        <div class="stats-grid">${baseStatsHtml}</div>
      </div>

      <div class="detail-skills-section">
        <h3>Random Affixes</h3>
        <div class="affix-list-row">${affixesHtml}</div>
      </div>

      ${reforgeHtml}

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

    const qTag = detailEl.querySelector('#eq-quality-tag');
    if (qTag) {
      const glyphs = ['○', '●', '▲', '★', '✦'];
      qTag.innerHTML = `<span class="cb-glyph" aria-hidden="true">${glyphs[qt - 1]}</span>${QUALITY_NAMES[qt - 1]}`;
      qTag.style.background = QUALITY_COLORS[qt - 1];
      qTag.style.color = '#0f172a';
      qTag.title = `Quality: ${QUALITY_NAMES[qt - 1]} (×${QUALITY_MULTS[qt - 1]} stats)`;
    }

    // Reforge Handler
    const reforgeBtn = detailEl.querySelector('#eq-reforge-btn');
    if (reforgeBtn) {
      reforgeBtn.addEventListener('click', () => {
        const lockSel = detailEl.querySelector('#reforge-lock-select');
        const lockIdx = parseInt(lockSel.value, 10);
        const res = this.systems.equipmentSystem.reforgeAffixes(instance.instanceId, lockIdx >= 0 ? lockIdx : null);
        if (!res.success && this.systems.notificationSystem) {
          this.systems.notificationSystem.show(`⚠️ Reforge failed: ${res.reason.replace('_', ' ')}.`, 'high');
        }
      });
    }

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
