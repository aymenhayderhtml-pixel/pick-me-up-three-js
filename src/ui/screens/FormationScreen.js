import { UIScreen } from '@/ui/UIScreen.js';
import { CurrencyBar } from '@/ui/components/CurrencyBar.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { EventNames } from '@/config/EventNames.js';
import { StatsComposer } from '@/systems/hero/StatsComposer.js';

export class FormationScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.FORMATION, eventBus, systems);
    this.selectedTier = 1;
    this.towerMode = false;
    this.currencyBar = null;

    this.draggedHeroId = null;
    this.dragSourceSlot = null;

    this.onFormationUpdated = this.onFormationUpdated.bind(this);
    this.onDragStart = this.onDragStart.bind(this);
    this.onDragMove = this.onDragMove.bind(this);
    this.onDragEnd = this.onDragEnd.bind(this);
    this.updateTowerBtn = this.updateTowerBtn.bind(this);
  }

  render() {
    const el = document.createElement('div');
    el.className = 'formation-screen-layout';

    this.currencyBar = new CurrencyBar(this.eventBus, this.systems.economySystem, this.systems.audioManager, this.systems.settingsSystem);
    const cbarEl = this.currencyBar.render();

    el.innerHTML = `
      <div class="screen-header">
        <div class="screen-header-left">
          <button class="btn btn-back interactive" id="formation-back-btn">← Hub</button>
          <h1 tabindex="-1">TACTICAL FORMATION</h1>
        </div>
        <div class="screen-header-right" id="formation-cbar-host"></div>
      </div>
      <div class="formation-main-content">
        <div class="formation-left-col">
          <div class="formation-slots-header">
            <h3>Active Battle Vanguards (4 Slots)</h3>
            <span class="drag-hint-text">💡 Drag heroes into slots to assign or swap positions</span>
          </div>
          <div class="formation-grid-4slots" id="formation-slots-container"></div>
          <div class="formation-summary-bar">
            <div class="power-readout-box">
              <span>Team Power: <strong class="text-gold" id="formation-power-text">0</strong></span>
              <span class="power-delta-badge" id="formation-power-delta"></span>
            </div>
            <div class="tier-select-group">
              <label for="tier-select">Difficulty Tier:</label>
              <select id="tier-select" class="ui-select">
                <option value="1">Tier 1 (Proving Grounds)</option>
                <option value="2">Tier 2 (Unmade Incursion)</option>
                <option value="3">Tier 3 (Abyssal Tide Boss)</option>
              </select>
            </div>
            <button class="btn btn-secondary" id="tower-toggle-btn">🗼 Tower</button>
            <span class="tier-rec-hint text-muted" id="tier-rec-hint"></span>
            <button class="btn btn-primary btn-large interactive" id="enter-battle-btn">Enter Battle</button>
          </div>
        </div>
        <div class="formation-right-col">
          <h3>Echo Roster Bench</h3>
          <div class="formation-bench-grid" id="formation-bench-container"></div>
        </div>
      </div>
    `;

    el.querySelector('#formation-cbar-host').appendChild(cbarEl);

    // Back button
    el.querySelector('#formation-back-btn').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.HUB, 'back_button');
      }
    });

    // Tier Selector
    const tierSelect = el.querySelector('#tier-select');
    tierSelect.addEventListener('change', (e) => {
      this.selectedTier = parseInt(e.target.value, 10);
      this.updateTierHint();
    });

    // Tower toggle button
    const towerBtn = el.querySelector('#tower-toggle-btn');
    if (towerBtn) {
      towerBtn.addEventListener('click', () => {
        this.towerMode = !this.towerMode;
        this.updateTowerBtn();
      });
    }

    // Enter Battle button
    const enterBtn = el.querySelector('#enter-battle-btn');
    enterBtn.addEventListener('click', () => {
      if (!this.systems.combatSystem || !this.systems.gameStateManager) return;
      let started = false;
      if (this.towerMode && this.systems.towerSystem) {
        const tower = this.systems.towerSystem;
        if (!tower.isRunActive()) tower.startRun();
        const cfg = tower.getFloorConfig(tower.getCurrentFloor());
        started = this.systems.combatSystem.startBattle(cfg.tier, null, { tower: cfg });
      } else {
        started = this.systems.combatSystem.startBattle(this.selectedTier);
      }
      if (started) this.systems.gameStateManager.requestTransition(GameStateId.BATTLE, this.towerMode ? 'tower_battle' : 'enter_battle');
    });

    return el;
  }

  onShow() {
    this.eventBus.on(EventNames.FORMATION_UPDATED, this.onFormationUpdated);
    this.eventBus.on(EventNames.INPUT_DRAG_START, this.onDragStart);
    this.eventBus.on(EventNames.INPUT_DRAG_MOVE, this.onDragMove);
    this.eventBus.on(EventNames.INPUT_DRAG_END, this.onDragEnd);
    this.eventBus.on(EventNames.TOWER_RUN_STARTED, this.updateTowerBtn);
    this.eventBus.on(EventNames.TOWER_FLOOR_CLEARED, this.updateTowerBtn);
    this.eventBus.on(EventNames.TOWER_RUN_ENDED, this.updateTowerBtn);

    this.renderFormationView();
  }

  onHide() {
    this.eventBus.off(EventNames.FORMATION_UPDATED, this.onFormationUpdated);
    this.eventBus.off(EventNames.INPUT_DRAG_START, this.onDragStart);
    this.eventBus.off(EventNames.INPUT_DRAG_MOVE, this.onDragMove);
    this.eventBus.off(EventNames.INPUT_DRAG_END, this.onDragEnd);
    this.eventBus.off(EventNames.TOWER_RUN_STARTED, this.updateTowerBtn);
    this.eventBus.off(EventNames.TOWER_FLOOR_CLEARED, this.updateTowerBtn);
    this.eventBus.off(EventNames.TOWER_RUN_ENDED, this.updateTowerBtn);
  }

  onFormationUpdated() {
    this.renderFormationView();
  }

  onDragStart({ heroInstanceId, sourceSlotIndex }) {
    this.draggedHeroId = heroInstanceId;
    this.dragSourceSlot = sourceSlotIndex;
  }

  onDragMove({ heroInstanceId, targetSlotIndex }) {
    if (!this.element) return;

    // Highlight target slot container
    const slotCards = this.element.querySelectorAll('.formation-slot-card');
    slotCards.forEach((card, idx) => {
      if (idx === targetSlotIndex) {
        card.classList.add('is-drop-target');
      } else {
        card.classList.remove('is-drop-target');
      }
    });

    // Live Power Delta Calculation Preview
    const deltaEl = this.element.querySelector('#formation-power-delta');
    if (!deltaEl) return;

    if (targetSlotIndex === null || targetSlotIndex === undefined) {
      deltaEl.textContent = '';
      deltaEl.className = 'power-delta-badge';
      return;
    }

    const currentPower = this.calculateTeamPower(this.systems.formationSystem.getSlots());
    const hypotheticalSlots = [...this.systems.formationSystem.getSlots()];

    // Handle swap or assign logic in preview
    const occupantId = hypotheticalSlots[targetSlotIndex];
    if (this.dragSourceSlot !== null && this.dragSourceSlot !== undefined) {
      hypotheticalSlots[this.dragSourceSlot] = occupantId || null;
    }
    hypotheticalSlots[targetSlotIndex] = heroInstanceId;

    const hypotheticalPower = this.calculateTeamPower(hypotheticalSlots);
    const delta = hypotheticalPower - currentPower;

    if (delta > 0) {
      deltaEl.textContent = `+${delta}`;
      deltaEl.className = 'power-delta-badge positive';
    } else if (delta < 0) {
      deltaEl.textContent = `${delta}`;
      deltaEl.className = 'power-delta-badge negative';
    } else {
      deltaEl.textContent = '±0';
      deltaEl.className = 'power-delta-badge neutral';
    }
  }

  onDragEnd({ heroInstanceId, sourceSlotIndex, targetSlotIndex }) {
    if (!this.element) return;

    // Clear drop target highlights & delta badge
    const slotCards = this.element.querySelectorAll('.formation-slot-card');
    slotCards.forEach(card => card.classList.remove('is-drop-target'));

    const deltaEl = this.element.querySelector('#formation-power-delta');
    if (deltaEl) {
      deltaEl.textContent = '';
      deltaEl.className = 'power-delta-badge';
    }

    if (targetSlotIndex !== null && targetSlotIndex !== undefined && this.systems.formationSystem) {
      const currentSlots = [...this.systems.formationSystem.getSlots()];
      const occupantId = currentSlots[targetSlotIndex];

      if (sourceSlotIndex !== null && sourceSlotIndex !== undefined) {
        // Swap slots
        this.systems.formationSystem.setSlot(sourceSlotIndex, occupantId || null);
        this.systems.formationSystem.setSlot(targetSlotIndex, heroInstanceId);
      } else {
        // Assign from bench to slot
        this.systems.formationSystem.setSlot(targetSlotIndex, heroInstanceId);
      }
    }

    this.draggedHeroId = null;
    this.dragSourceSlot = null;
  }

  calculateHeroPower(instanceId) {
    if (!instanceId || !this.systems.rosterSystem || !this.systems.heroSystem) return 0;
    const inst = this.systems.rosterSystem.getHeroInstance(instanceId);
    if (!inst) return 0;

    const def = this.systems.heroSystem.getDefinition(inst.definitionId);
    const eqBonuses = this.systems.equipmentSystem ? this.systems.equipmentSystem.getEquippedBonuses(inst.instanceId) : {};
    const composed = StatsComposer.compose(def.id, def.baseStats, def.growthStats, inst.level, inst.ascensionTier, eqBonuses);
    return Math.round(composed.total.hp / 10 + composed.total.atk + composed.total.def);
  }

  calculateTeamPower(slotsArray) {
    let total = 0;
    slotsArray.forEach(instId => {
      total += this.calculateHeroPower(instId);
    });
    return total;
  }

  updateTierHint() {
    if (!this.element || !this.systems.formationSystem) return;
    const TIER_REC_POWER = { 1: 400, 2: 800, 3: 1500 };
    const hint = this.element.querySelector('#tier-rec-hint');
    if (!hint) return;
    const rec = TIER_REC_POWER[this.selectedTier] || 400;
    const power = this.calculateTeamPower(this.systems.formationSystem.getSlots());
    hint.textContent = `Rec. Power ~${rec}`;
    hint.className = `tier-rec-hint ${power < rec ? 'text-danger' : 'text-emerald'}`;
  }

  updateTowerBtn() {
    const btn = this.element ? this.element.querySelector('#tower-toggle-btn') : null;
    if (!btn || !this.systems.towerSystem) return;
    const t = this.systems.towerSystem;
    btn.textContent = this.towerMode
      ? `🗼 ASCENDING: Floor ${t.isRunActive() ? t.getCurrentFloor() : 1} (Best ${t.getBestFloor()})`
      : `🗼 Tower of Eryndor (Best ${t.getBestFloor()})`;
    btn.className = `btn ${this.towerMode ? 'btn-primary' : 'btn-secondary'}`;
  }

  renderFormationView() {
    if (!this.element || !this.systems.formationSystem || !this.systems.rosterSystem) return;

    const slots = this.systems.formationSystem.getSlots();
    const roster = this.systems.rosterSystem.getRoster();
    const container = this.element.querySelector('#formation-slots-container');
    const benchContainer = this.element.querySelector('#formation-bench-container');
    const powerText = this.element.querySelector('#formation-power-text');
    const enterBtn = this.element.querySelector('#enter-battle-btn');

    container.innerHTML = '';
    benchContainer.innerHTML = '';

    const slotNames = [
      'Front Left (Vanguard/Tank)',
      'Front Right (Vanguard/Striker)',
      'Back Left (Support/Oracle)',
      'Back Right (DPS/Arcanist)'
    ];

    const assignedIdsSet = new Set(slots.filter(Boolean));
    const totalPower = this.calculateTeamPower(slots);

    // Render 4 Formation Slot Drop Zones
    slots.forEach((assignedInstId, idx) => {
      const card = document.createElement('div');
      card.className = 'formation-slot-card interactive';
      card.setAttribute('data-droppable', 'slot');
      card.setAttribute('data-slot-index', idx);

      let slotContentHtml = '<div class="slot-empty-msg"><span>+ Drag Hero Here</span></div>';

      if (assignedInstId) {
        const inst = this.systems.rosterSystem.getHeroInstance(assignedInstId);
        if (inst) {
          const def = this.systems.heroSystem.getDefinition(inst.definitionId);
          const pwr = this.calculateHeroPower(assignedInstId);
          const rarity = (def.rarity || 'faint').toLowerCase();

          slotContentHtml = `
            <div class="assigned-hero-card rarity-${rarity}" data-draggable="hero" data-hero-instance-id="${assignedInstId}" data-source-slot="${idx}">
              <div class="assigned-hero-header">
                <span class="assigned-hero-name">${def.name}</span>
                <span class="assigned-hero-lvl">Lv.${inst.level}</span>
              </div>
              <div class="assigned-hero-role">${def.role.toUpperCase()} • ${def.title || ''}</div>
              <div class="assigned-hero-power">Power: <strong class="text-gold">${pwr}</strong></div>
              <button class="btn-xs btn-remove-slot" data-clear-slot="${idx}">✕</button>
            </div>
          `;
        }
      }

      card.innerHTML = `
        <div class="slot-header">
          <span class="slot-number">#${idx + 1}</span>
          <span class="slot-name">${slotNames[idx]}</span>
        </div>
        <div class="slot-body">${slotContentHtml}</div>
      `;

      // Clear slot button click handler
      const removeBtn = card.querySelector('[data-clear-slot]');
      if (removeBtn) {
        removeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.systems.formationSystem.clearSlot(idx);
        });
      }

      container.appendChild(card);
    });

    // Render Bench Hero Grid (Draggable Cards)
    roster.forEach(h => {
      const def = this.systems.heroSystem.getDefinition(h.definitionId);
      const isAssigned = assignedIdsSet.has(h.instanceId);
      const pwr = this.calculateHeroPower(h.instanceId);
      const rarity = (def.rarity || 'faint').toLowerCase();

      const benchCard = document.createElement('div');
      benchCard.className = `bench-hero-card rarity-${rarity} ${isAssigned ? 'is-assigned' : 'interactive'}`;
      if (!isAssigned) {
        benchCard.setAttribute('data-draggable', 'hero');
        benchCard.setAttribute('data-hero-instance-id', h.instanceId);
        benchCard.setAttribute('tabindex', '0');
        benchCard.setAttribute('role', 'button');
        benchCard.setAttribute('aria-label', `Assign ${def.name} to first empty slot`);
        benchCard.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const currentSlots = this.systems.formationSystem.getSlots();
            const empty = currentSlots.indexOf(null);
            if (empty >= 0) this.systems.formationSystem.setSlot(empty, h.instanceId);
          }
        });
      }

      benchCard.innerHTML = `
        <div class="bench-hero-header">
          <span class="bench-hero-name">${def.name}</span>
          ${isAssigned ? '<span class="assigned-badge">IN FIELD</span>' : ''}
        </div>
        <div class="bench-hero-meta">${def.role.toUpperCase()} • Lv.${h.level}</div>
        <div class="bench-hero-power">Power: <strong class="text-gold">${pwr}</strong></div>
      `;

      benchContainer.appendChild(benchCard);
    });

    if (powerText) powerText.textContent = totalPower.toLocaleString();

    const validation = this.systems.formationSystem.validateFormation();
    if (enterBtn) {
      enterBtn.disabled = !validation.isValid;
      enterBtn.title = validation.isValid ? 'Enter Battle' : validation.reason;
    }

    this.updateTierHint();
    this.updateTowerBtn();
  }
}
