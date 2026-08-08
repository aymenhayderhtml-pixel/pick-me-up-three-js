import { UIScreen } from '@/ui/UIScreen.js';
import { CurrencyBar } from '@/ui/components/CurrencyBar.js';
import { HeroCard } from '@/ui/components/HeroCard.js';
import { RarityBadge } from '@/ui/components/RarityBadge.js';
import { StatCalculator } from '@/systems/hero/StatCalculator.js';
import { StatsComposer } from '@/systems/hero/StatsComposer.js';
import { EchoEffigy } from '@/ui/components/EchoEffigy.js';
import { ConfirmModal } from '@/ui/modals/ConfirmModal.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { EventNames } from '@/config/EventNames.js';
import { PortraitResolver } from '@/ui/components/PortraitResolver.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const RARITY_RANK = Object.freeze({
  faint: 2,
  gleaming: 3,
  radiant: 4,
  astral: 5,
  mythic: 6,
  transcendent: 7
});

const EQUIPMENT_SLOTS = Object.freeze(['weapon', 'armor', 'charm', 'sigil', 'core']);

/** Aether Flux cost per level-up: level × 20. */
const LEVEL_UP_FLUX_COST_PER_LEVEL = 20;

// ─── RosterScreen ─────────────────────────────────────────────────────────────

/**
 * RosterScreen — Echo Halls
 *
 * Displays the player's hero roster in a filterable/sortable grid with
 * a detail panel showing composed stats, equipment loadout, skills,
 * and a 3D EchoEffigy mannequin.
 *
 * Fixes applied:
 *   - BUG-006: Detail panel uses separate containers (no innerHTML +=)
 *   - BUG-011: HeroCard click handlers properly attached
 *   - EchoEffigy lifecycle managed with forceContextLoss
 */
export class RosterScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.ROSTER, eventBus, systems);

    // ── Selection & Filter State ──
    this.selectedInstanceId = null;
    this.rarityFilter = 'all';
    this.roleFilter = 'all';
    this.sortBy = 'rarity';

    // ── DOM References ──
    this.gridContainerEl = null;
    this.detailPanelEl = null;
    this.currencyBar = null;

    // ── EchoEffigy Instance ──
    this.effigyInstance = null;

    // ── Bound Handlers ──
    this.onRosterUpdated = this.onRosterUpdated.bind(this);
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  render() {
    const el = document.createElement('div');
    el.className = 'roster-screen-layout';

    this.currencyBar = new CurrencyBar(
      this.eventBus,
      this.systems.economySystem,
      this.systems.audioManager,
      this.systems.settingsSystem
    );
    const cbarEl = this.currencyBar.render();

    el.innerHTML = `
      <div class="screen-header">
        <div class="screen-header-left">
          <button class="btn btn-back" id="roster-back-btn">← Hub</button>
          <h1 tabindex="-1">ECHO HALLS</h1>
        </div>
        <div class="screen-header-right" id="roster-cbar-host"></div>
      </div>
      <div class="roster-toolbar">
        <div class="filter-group">
          <label for="rarity-select">Rarity:</label>
          <select id="rarity-select" class="ui-select">
            <option value="all">All Rarities</option>
            <option value="faint">Faint</option>
            <option value="gleaming">Gleaming</option>
            <option value="radiant">Radiant</option>
            <option value="astral">Astral</option>
            <option value="mythic">Mythic</option>
          </select>
          <label for="role-select">Role:</label>
          <select id="role-select" class="ui-select">
            <option value="all">All Roles</option>
            <option value="vanguard">Vanguard</option>
            <option value="artificer">Artificer</option>
            <option value="shadow">Shadow</option>
            <option value="warden">Warden</option>
            <option value="striker">Striker</option>
            <option value="mystic">Mystic</option>
            <option value="oracle">Oracle</option>
          </select>
          <label for="sort-select">Sort:</label>
          <select id="sort-select" class="ui-select">
            <option value="rarity">Rarity (High-Low)</option>
            <option value="level">Level (High-Low)</option>
            <option value="name">Name (A-Z)</option>
          </select>
        </div>
      </div>
      <div class="roster-main-content">
        <div class="roster-grid" id="roster-grid-container"></div>
        <div class="roster-detail-panel" id="roster-detail-panel"></div>
      </div>
    `;

    el.querySelector('#roster-cbar-host').appendChild(cbarEl);

    this.gridContainerEl = el.querySelector('#roster-grid-container');
    this.detailPanelEl = el.querySelector('#roster-detail-panel');

    // ── Back Button ──
    el.querySelector('#roster-back-btn').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.HUB, 'back_button');
      }
    });

    // ── Filter Handlers ──
    el.querySelector('#rarity-select').addEventListener('change', (e) => {
      this.rarityFilter = e.target.value;
      this.renderRosterGrid();
    });

    el.querySelector('#role-select').addEventListener('change', (e) => {
      this.roleFilter = e.target.value;
      this.renderRosterGrid();
    });

    el.querySelector('#sort-select').addEventListener('change', (e) => {
      this.sortBy = e.target.value;
      this.renderRosterGrid();
    });

    return el;
  }

  // ─── Lifecycle ──────────────────────────────────────────────────────────────

  onShow() {
    this.eventBus.on(EventNames.ROSTER_UPDATED, this.onRosterUpdated);
    this.eventBus.on(EventNames.CURRENCY_CHANGED, this.onRosterUpdated); // NEW: refresh cost affordance
    this.renderRosterGrid();
  }

  onHide() {
    this.eventBus.off(EventNames.ROSTER_UPDATED, this.onRosterUpdated);
    this.eventBus.off(EventNames.CURRENCY_CHANGED, this.onRosterUpdated); // NEW
    this._disposeEffigy();
  }

  onRosterUpdated() {
    this.renderRosterGrid();
  }

  // ─── Roster Grid ────────────────────────────────────────────────────────────

  renderRosterGrid() {
    if (!this.gridContainerEl || !this.systems.rosterSystem || !this.systems.heroSystem) return;

    const rawRoster = this.systems.rosterSystem.getRoster();

    let items = rawRoster
      .map(inst => ({
        instance: inst,
        definition: this.systems.heroSystem.getDefinition(inst.definitionId)
      }))
      .filter(item => item.definition !== null);

    // ── Apply Filters ──
    if (this.rarityFilter !== 'all') {
      items = items.filter(i => i.definition.rarity === this.rarityFilter);
    }
    if (this.roleFilter !== 'all') {
      items = items.filter(i => i.definition.role === this.roleFilter);
    }

    // ── Apply Sorting ──
    items.sort((a, b) => {
      if (this.sortBy === 'rarity') {
        const diff = (RARITY_RANK[b.definition.rarity] || 0) - (RARITY_RANK[a.definition.rarity] || 0);
        if (diff !== 0) return diff;
        return b.instance.level - a.instance.level;
      } else if (this.sortBy === 'level') {
        return b.instance.level - a.instance.level;
      } else {
        return a.definition.name.localeCompare(b.definition.name);
      }
    });

    this.gridContainerEl.innerHTML = '';

    // ── Empty State ──
    if (items.length === 0) {
      this.gridContainerEl.innerHTML = `
        <div class="empty-roster-state">
          <p>The Echo halls are quiet. Attune the Loom to call your first Echoes.</p>
          <button class="btn btn-primary" id="empty-roster-cta">Go to Summoning Loom</button>
        </div>
      `;
      const cta = this.gridContainerEl.querySelector('#empty-roster-cta');
      if (cta) {
        cta.addEventListener('click', () => {
          if (this.systems.gameStateManager) {
            this.systems.gameStateManager.requestTransition(GameStateId.SUMMONING, 'empty_roster_cta');
          }
        });
      }
      this.renderDetailPanel(null, null);
      return;
    }

    // ── Default Selection ──
    let activeItem = items.find(i => i.instance.instanceId === this.selectedInstanceId);
    if (!activeItem && items.length > 0) {
      activeItem = items[0];
      this.selectedInstanceId = activeItem.instance.instanceId;
    }

    // ── Render Cards with Click Handlers (fixes BUG-011) ──
    items.forEach(item => {
      const isSelected = item.instance.instanceId === this.selectedInstanceId;

      // Compute power score for display
      const eqBonuses = this.systems.equipmentSystem
        ? this.systems.equipmentSystem.getEquippedBonuses(item.instance.instanceId)
        : {};
      const composed = StatsComposer.compose(
        item.definition.id,
        item.definition.baseStats,
        item.definition.growthStats,
        item.instance.level,
        item.instance.ascensionTier,
        eqBonuses
      );
      const powerScore = Math.round(
        (composed.total.atk * 2) + composed.total.hp + (composed.total.def * 1.5)
      );

      // Get equipped items for pip display
      const loadout = this.systems.equipmentSystem
        ? this.systems.equipmentSystem.getLoadout(item.instance.instanceId)
        : {};
      const equippedItems = {};
      for (const slot of EQUIPMENT_SLOTS) {
        if (loadout[slot]) {
          const eqInst = this.systems.inventorySystem?.getEquipmentInstance(loadout[slot]);
          if (eqInst) {
            const eqDef = this.systems.equipmentSystem.getEquipmentDef(eqInst.definitionId);
            equippedItems[slot] = {
              rarity: eqDef?.rarity || 'faint',
              enhanceLevel: eqInst.enhancementTier || 0
            };
          }
        }
      }

      // Create card with proper options object (fixes BUG-011)
      const card = HeroCard.create(item.instance, item.definition, {
        isSelected,
        powerScore,
        equippedItems
      });

      // Attach click handler (fixes BUG-011: no click listener was ever added)
      card.addEventListener('click', () => {
        this.selectedInstanceId = item.instance.instanceId;
        this.renderRosterGrid();
      });

      // Keyboard accessibility
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.selectedInstanceId = item.instance.instanceId;
          this.renderRosterGrid();
        }
      });

      this.gridContainerEl.appendChild(card);
    });

    // ── Render Detail Panel ──
    if (activeItem) {
      this.renderDetailPanel(activeItem.instance, activeItem.definition);
    } else {
      this.renderDetailPanel(null, null);
    }
  }

  // ─── Detail Panel (fixes BUG-006) ──────────────────────────────────────────

  /**
   * Renders the hero detail panel using separate DOM containers.
   * FIX: No longer uses innerHTML += which destroyed the EchoEffigy canvas.
   */
  renderDetailPanel(instance, definition) {
    if (!this.detailPanelEl) return;

    // Dispose previous effigy
    this._disposeEffigy();

    if (!instance || !definition) {
      this.detailPanelEl.innerHTML = `<div class="detail-empty">Select an Echo to inspect details</div>`;
      return;
    }

    const rarityDef = this.systems.heroSystem.getRarity(definition.rarity);
    const levelCap = (rarityDef ? rarityDef.levelCap : 40) + (instance.ascensionTier || 0) * 10;

    const eqBonuses = this.systems.equipmentSystem
      ? this.systems.equipmentSystem.getEquippedBonuses(instance.instanceId)
      : {};

    const composedCurr = StatsComposer.compose(
      definition.id,
      definition.baseStats,
      definition.growthStats,
      instance.level,
      instance.ascensionTier,
      eqBonuses
    );

    // ── Build HTML in a single assignment (no +=) ──
    const isFav = instance.favorite;
    const isAtCap = instance.level >= levelCap;

    // Equipment slots HTML
    const loadout = this.systems.equipmentSystem
      ? this.systems.equipmentSystem.getLoadout(instance.instanceId)
      : {};
    let equipmentSlotsHtml = '';
    for (const slot of EQUIPMENT_SLOTS) {
      const eqId = loadout[slot];
      if (eqId) {
        const eqInst = this.systems.inventorySystem?.getEquipmentInstance(eqId);
        const eqDef = eqInst ? this.systems.equipmentSystem.getEquipmentDef(eqInst.definitionId) : null;
        const name = eqDef ? eqDef.name : eqId;
        const tier = eqInst && eqInst.enhancementTier > 0 ? ` +${eqInst.enhancementTier}` : '';
        equipmentSlotsHtml += `
          <div class="eq-slot-row">
            <span class="slot-name">${slot.toUpperCase()}</span>
            <span class="slot-item text-gold">${name}${tier}</span>
            <button class="btn-xs" data-unequip-slot="${slot}">x</button>
          </div>
        `;
      } else {
        equipmentSlotsHtml += `
          <div class="eq-slot-row empty">
            <span class="slot-name">${slot.toUpperCase()}</span>
            <span class="slot-item text-muted">Empty</span>
          </div>
        `;
      }
    }

    // Skills HTML
    let skillsHtml = '';
    definition.skillIds.forEach(sId => {
      const skill = this.systems.heroSystem.getSkill(sId);
      if (skill) {
        skillsHtml += `
          <div class="skill-item">
            <span class="skill-name">${skill.name}</span>
            <span class="skill-type">${skill.type}</span>
            <p class="skill-desc">${skill.description}</p>
          </div>
        `;
      }
    });

    // Stat bonus display helper
    const statBonus = (key) => {
      const bonus = composedCurr.bonuses[key] || 0;
      return bonus > 0 ? `<span class="stat-next">(+${bonus})</span>` : '';
    };

    // ── Single innerHTML assignment with all content ──
    this.detailPanelEl.innerHTML = `
      <div class="detail-splash-host" id="detail-splash-host"></div>
      <div class="detail-header">
        <div class="effigy-3d-host" id="effigy-3d-host"></div>
        <div class="detail-header-info">
          <h2>${definition.name}</h2>
          <p class="detail-title">${definition.title}</p>
        </div>
        <button class="btn-icon ${isFav ? 'active' : ''}" id="detail-fav-btn" title="Toggle Favorite">
          ${isFav ? '★' : '☆'}
        </button>
      </div>
      <div class="detail-badge-row">
        <div id="detail-rarity-badge-host"></div>
        <span class="detail-tag">${definition.role}</span>
        <span class="detail-tag">${definition.faction.replace('_', ' ')}</span>
      </div>
      <div class="detail-stats-section">
        <h3>Composed Stats (Level ${instance.level} / ${levelCap})</h3>
        <div class="stats-grid">
          <div class="stat-row"><span>HP</span><span>${composedCurr.total.hp} ${statBonus('hp')}</span></div>
          <div class="stat-row"><span>ATK</span><span>${composedCurr.total.atk} ${statBonus('atk')}</span></div>
          <div class="stat-row"><span>DEF</span><span>${composedCurr.total.def} ${statBonus('def')}</span></div>
          <div class="stat-row"><span>SPD</span><span>${composedCurr.total.spd} ${statBonus('spd')}</span></div>
        </div>
      </div>
      <div class="detail-equipment-section">
        <h3>Relic Loadout</h3>
        <div class="equipment-slots-list">${equipmentSlotsHtml}</div>
      </div>
      <div class="detail-skills-section">
        <h3>Skills</h3>
        <div class="skills-list">${skillsHtml}</div>
      </div>
      <div class="detail-ascension-section">
        <h3>Star Rank (Synthesis)</h3>
        <div class="star-rank-row" id="detail-star-row"></div>
        <div class="ascension-quote" id="detail-ascension-quote"></div>
      </div>
      <div class="detail-ascension-section">
        <h3>Resonance Bond</h3>
        <div class="star-rank-row" id="detail-bond-level"></div>
        <div class="ascension-quote" id="detail-bond-quote"></div>
      </div>
      <div class="detail-actions">
        <button class="btn btn-primary btn-block" id="detail-levelup-btn" ${isAtCap ? 'disabled' : ''}>
          ${isAtCap ? 'Level Cap Reached' : `Level Up (${instance.level * LEVEL_UP_FLUX_COST_PER_LEVEL} Flux)`}
        </button>
      </div>
    `;

    // ── Create EchoEffigy AFTER innerHTML is set (fixes BUG-006) ──
    const effigyHost = this.detailPanelEl.querySelector('#effigy-3d-host');
    if (effigyHost) {
      try {
        this.effigyInstance = new EchoEffigy(effigyHost);
        this.effigyInstance.loadRoleSilhouette(definition.role, 0x38bdf8);
      } catch (err) {
        logger.warn('RosterScreen: Failed to create EchoEffigy.', err);
      }
    }

    const splashHost = this.detailPanelEl.querySelector('#detail-splash-host');
    if (splashHost) PortraitResolver.upgradeBackground(splashHost, definition, 'splash');

    // ── Rarity Badge ──
    const badgeHost = this.detailPanelEl.querySelector('#detail-rarity-badge-host');
    if (badgeHost) {
      badgeHost.appendChild(RarityBadge.create(definition.rarity));
    }

    // ── Unequip Buttons ──
    const unequipBtns = this.detailPanelEl.querySelectorAll('[data-unequip-slot]');
    unequipBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const slot = e.target.getAttribute('data-unequip-slot');
        if (slot && this.systems.equipmentSystem) {
          this.systems.equipmentSystem.unequip(instance.instanceId, slot);
        }
      });
    });

    // ── Favorite Button ──
    const favBtn = this.detailPanelEl.querySelector('#detail-fav-btn');
    if (favBtn) {
      favBtn.addEventListener('click', () => {
        if (this.systems.rosterSystem) {
          this.systems.rosterSystem.toggleFavorite(instance.instanceId);
        }
      });
    }

    // ── Star Ascension (M1 Synthesis) ──
    const starRow = this.detailPanelEl.querySelector('#detail-star-row');
    const quoteEl = this.detailPanelEl.querySelector('#detail-ascension-quote');
    const ascendBtnHost = this.detailPanelEl.querySelector('.detail-ascension-section');
    if (starRow) {
      const tier = instance.ascensionTier || 0;
      starRow.textContent = '★'.repeat(tier + 1) + '☆'.repeat(Math.max(0, 4 - tier));
    }
    if (quoteEl && ascendBtnHost) {
      const quote = this.systems.rosterSystem.getAscensionQuote(instance.instanceId);
      const btn = document.createElement('button');
      btn.className = 'btn btn-primary btn-block';
      btn.id = 'detail-ascend-btn';

      if (!quote || quote.maxed) {
        quoteEl.innerHTML = `<span class="text-gold">Maximum Star Rank reached.</span>`;
        btn.disabled = true;
        btn.textContent = '★ Max Star Rank';
      } else {
        const canDupes = quote.dupesOwned >= quote.dupeCost;
        const canShards = quote.shardsOwned >= quote.shardCost;
        quoteEl.innerHTML = `
          <span>${quote.currentStar}★ → <strong class="text-gold">${quote.nextStar}★</strong> : +10% stats, +10 level cap</span>
          <span class="text-muted">Cost: ${quote.dupeCost} duplicates (own ${quote.dupesOwned})</span>
          <span class="text-muted">or ${quote.shardCost} Loom Shards (own ${quote.shardsOwned})</span>
        `;
        btn.disabled = !(canDupes || canShards);
        btn.textContent = `Ascend to ${quote.nextStar}★`;
        btn.title = btn.disabled ? 'Need more duplicates or Loom Shards' : 'Ascend Star Rank';
        btn.addEventListener('click', () => {
          if (!this.systems.modalManager) return;
          this.systems.modalManager.openModal(new ConfirmModal(), {
            title: `Ascend ${definition.name} to ${quote.nextStar}★?`,
            message: `Star ${quote.nextStar} grants +10% base stats and +10 level cap. ` +
              `Duplicates are consumed first (${quote.dupeCost}), otherwise ${quote.shardCost} Loom Shards.`,
            confirmLabel: 'Ascend',
            cancelLabel: 'Cancel',
            onConfirm: () => {
              const res = this.systems.rosterSystem.ascendStar(instance.instanceId);
              if (this.systems.notificationSystem) {
                this.systems.notificationSystem.show(
                  res.success
                    ? `🌟 ${definition.name} ascended to ${res.newStarRank}★!`
                    : '⚠️ Ascension failed: insufficient materials.',
                  res.success ? 'medium' : 'high'
                );
              }
            }
          });
        });
      }
      ascendBtnHost.appendChild(btn);
    }

    // ── Resonance Bond (M1.3) ──
    const bondLevelEl = this.detailPanelEl.querySelector('#detail-bond-level');
    const bondQuoteEl = this.detailPanelEl.querySelector('#detail-bond-quote');
    if (bondLevelEl && bondQuoteEl && this.systems.bondSystem) {
      const bond = this.systems.bondSystem.getBond(definition.id);
      bondLevelEl.textContent = `Lv ${bond.level} / 10`;
      const xpNeed = bond.level * 50;
      const gifts = this.systems.inventorySystem
        ? this.systems.inventorySystem.listItems().filter(i => i.definition && i.definition.category === 'gift')
        : [];
      bondQuoteEl.innerHTML = `
        <span class="bond-dialogue">“${this.systems.bondSystem.getDialogue(definition.id)}”</span>
        <span class="text-muted">${bond.level >= 10 ? 'Bond at maximum resonance.' : `Bond XP: ${bond.xp}/${xpNeed} (+10 per battle, +25 per gift)`}</span>
      `;
      if (gifts.length > 0 && bond.level < 10) {
        const giftBtn = document.createElement('button');
        giftBtn.className = 'btn btn-secondary btn-block';
        giftBtn.textContent = `${gifts[0].definition.iconGlyph} Give ${gifts[0].definition.name} (${gifts[0].count})`;
        giftBtn.addEventListener('click', () => {
          const ok = this.systems.bondSystem.giveGift(definition.id, gifts[0].definition.id);
          if (!ok && this.systems.notificationSystem) {
            this.systems.notificationSystem.show('⚠️ No gift available. Gifts return from Rift Expeditions.', 'high');
          }
        });
        bondQuoteEl.appendChild(giftBtn);
      }
    }

    // ── Level Up Button (costs Aether Flux) ──
    const levelBtn = this.detailPanelEl.querySelector('#detail-levelup-btn');
    if (levelBtn) {
      const fluxCost = instance.level * LEVEL_UP_FLUX_COST_PER_LEVEL;
      const fluxBalance = this.systems.economySystem
        ? this.systems.economySystem.getBalance('aether_flux')
        : 0;
      const canAfford = fluxBalance >= fluxCost;

      if (isAtCap) {
        levelBtn.disabled = true;
        levelBtn.textContent = 'Level Cap Reached';
      } else {
        levelBtn.textContent = `Level Up (${fluxCost} Flux)`;
        levelBtn.disabled = !canAfford;
        if (!canAfford) {
          levelBtn.title = `Requires ${fluxCost} Aether Flux (you have ${fluxBalance}).`;
        }

        levelBtn.addEventListener('click', () => {
          if (!this.systems.economySystem || !this.systems.rosterSystem) return;

          // Transactional spend — fails safely if balance changed
          const spent = this.systems.economySystem.spend(
            'aether_flux',
            fluxCost,
            `hero_levelup_${instance.instanceId}`
          );
          if (!spent) {
            if (this.systems.notificationSystem) {
              this.systems.notificationSystem.show(
                `⚠️ Not enough Aether Flux. Level up costs ${fluxCost}.`,
                'high'
              );
            }
            return;
          }

          const reqXp = StatCalculator.xpToNext(instance.level);
          this.systems.rosterSystem.grantExperience(instance.instanceId, reqXp);
        });
      }
    }
  }

  // ─── Effigy Disposal ────────────────────────────────────────────────────────

  _disposeEffigy() {
    if (this.effigyInstance) {
      try {
        this.effigyInstance.stopAndDispose();
      } catch (err) {
        logger.warn('RosterScreen: Error disposing EchoEffigy.', err);
      }
      this.effigyInstance = null;
    }
  }
}