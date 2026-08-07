import { UIScreen } from '@/ui/UIScreen.js';
import { CurrencyBar } from '@/ui/components/CurrencyBar.js';
import { GameStateId } from '@/state/GameStateManager.js';
import { MissionDetailModal } from '@/ui/modals/MissionDetailModal.js';
import { EventNames } from '@/config/EventNames.js';

export class CampaignScreen extends UIScreen {
  constructor(eventBus, systems) {
    super(GameStateId.CAMPAIGN, eventBus, systems);
    this.currencyBar = null;

    this.onProgressionChanged = this.onProgressionChanged.bind(this);
  }

  render() {
    const el = document.createElement('div');
    el.className = 'campaign-screen-layout';

    this.currencyBar = new CurrencyBar(this.eventBus, this.systems.economySystem, this.systems.audioManager, this.systems.settingsSystem);
    const cbarEl = this.currencyBar.render();

    el.innerHTML = `
      <div class="screen-header">
        <div class="screen-header-left">
          <button class="btn btn-back interactive" id="campaign-back-btn">← Hub</button>
          <h1 tabindex="-1">FRACTURED REALMS CAMPAIGN</h1>
        </div>
        <div class="screen-header-right" id="campaign-cbar-host"></div>
      </div>
      <div class="campaign-main-content">
        <div class="chapter-banner">
          <div class="chapter-banner-left">
            <span class="chapter-tag">CHAPTER 1 • STITCHED JOURNEY</span>
            <h2>The Fractured Frontier</h2>
            <p>Stitch the world back together node by node to cleanse the Hollow taint.</p>
          </div>
          <div class="chapter-healing-stat">
            <span class="healing-label">World Healing</span>
            <div class="healing-bar-track">
              <div class="healing-bar-fill" id="world-healing-fill" style="width: 0%"></div>
            </div>
            <span class="healing-pct" id="world-healing-pct">0% Healed</span>
          </div>
        </div>
        <div class="stitched-map-viewport" id="stitched-map-viewport">
          <div class="campaign-realms-backdrop" id="campaign-realms-backdrop" style="background-image: url('/art/realms-backdrop.jpg');"></div>
          <div class="healing-world-backdrop" id="healing-world-backdrop"></div>
          <div class="map-thread-svg-host" id="map-thread-svg-host"></div>
          <div class="map-nodes-layer" id="map-nodes-layer"></div>
        </div>
      </div>
    `;

    el.querySelector('#campaign-cbar-host').appendChild(cbarEl);

    el.querySelector('#campaign-back-btn').addEventListener('click', () => {
      if (this.systems.gameStateManager) {
        this.systems.gameStateManager.requestTransition(GameStateId.HUB, 'back_button');
      }
    });

    return el;
  }

  onShow() {
    this.eventBus.on(EventNames.MISSION_COMPLETED, this.onProgressionChanged);
    this.renderStitchedMap();
  }

  onHide() {
    this.eventBus.off(EventNames.MISSION_COMPLETED, this.onProgressionChanged);
  }

  onProgressionChanged() {
    this.renderStitchedMap();
  }

  renderStitchedMap() {
    if (!this.element || !this.systems.missionSystem) return;

    const missions = this.systems.missionSystem.listMissions();
    const slice = this.systems.missionSystem.sliceHandle.get();
    const progMap = slice.missions;

    const svgHost = this.element.querySelector('#map-thread-svg-host');
    const nodesLayer = this.element.querySelector('#map-nodes-layer');
    const healingFill = this.element.querySelector('#world-healing-fill');
    const healingPctText = this.element.querySelector('#world-healing-pct');
    const worldBackdrop = this.element.querySelector('#healing-world-backdrop');

    if (!svgHost || !nodesLayer) return;

    let clearedCount = 0;
    missions.forEach(m => {
      if (progMap[m.id]?.cleared) clearedCount++;
    });

    const healingPercent = Math.round((clearedCount / missions.length) * 100);
    if (healingFill) healingFill.style.width = `${healingPercent}%`;
    if (healingPctText) healingPctText.textContent = `${healingPercent}% Healed`;

    // Dynamic World Healing Backdrop Gradient
    if (worldBackdrop) {
      worldBackdrop.style.background = `radial-gradient(ellipse at 50% 50%, rgba(229, 184, 73, ${0.05 + (healingPercent / 100) * 0.25}) 0%, rgba(56, 189, 248, ${0.05 + (healingPercent / 100) * 0.15}) 40%, rgba(7, 9, 14, 0.95) 100%)`;
    }

    // Node Positions along a winding S-curve map layout (10 nodes)
    const nodeCoords = [
      { x: 10, y: 75 },
      { x: 22, y: 35 },
      { x: 34, y: 70 },
      { x: 44, y: 25 },
      { x: 54, y: 65 },
      { x: 64, y: 30 },
      { x: 74, y: 72 },
      { x: 84, y: 35 },
      { x: 92, y: 65 },
      { x: 96, y: 25 }
    ];

    // Build SVG Path string
    let pathD = '';
    nodeCoords.forEach((pt, i) => {
      if (i === 0) {
        pathD += `M ${pt.x} ${pt.y}`;
      } else {
        const prev = nodeCoords[i - 1];
        const cx1 = prev.x + (pt.x - prev.x) * 0.5;
        const cy1 = prev.y;
        const cx2 = prev.x + (pt.x - prev.x) * 0.5;
        const cy2 = pt.y;
        pathD += ` C ${cx1} ${cy1}, ${cx2} ${cy2}, ${pt.x} ${pt.y}`;
      }
    });

    // Calculate length of cleared path for SVG stroke-dashoffset animation
    let lastClearedIdx = -1;
    missions.forEach((m, idx) => {
      if (progMap[m.id]?.cleared) lastClearedIdx = idx;
    });

    const pathProgressPct = Math.min(100, Math.max(0, ((lastClearedIdx + 1) / missions.length) * 100));

    svgHost.innerHTML = `
      <svg class="stitched-path-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        <!-- Frayed Uncleared Thread Path -->
        <path class="thread-path-bg" d="${pathD}" />
        <!-- Glowing Gold Cleared Stitched Path -->
        <path class="thread-path-fg" d="${pathD}" style="stroke-dasharray: 200; stroke-dashoffset: ${200 - (200 * pathProgressPct / 100)};" />
      </svg>
    `;

    // Render Node Elements over SVG Map
    nodesLayer.innerHTML = '';
    missions.forEach((mission, idx) => {
      const isUnlocked = this.systems.missionSystem.isUnlocked(mission.id);
      const mState = progMap[mission.id] || { cleared: false, stars: 0 };
      const coord = nodeCoords[idx] || { x: 10 + idx * 9, y: 50 };

      const nodeEl = document.createElement('div');
      nodeEl.className = `stitched-map-node ${isUnlocked ? 'unlocked' : 'locked'} ${mState.cleared ? 'cleared' : ''}`;
      nodeEl.style.left = `${coord.x}%`;
      nodeEl.style.top = `${coord.y}%`;

      let starHtml = '';
      if (mState.cleared) {
        starHtml = `<div class="node-star-row">${'★'.repeat(mState.stars)}${'☆'.repeat(3 - mState.stars)}</div>`;
      }

      const regionName = (mission.regionId || 'region.glasssteppe').replace('region.', '').replace('_', ' ').toUpperCase();

      nodeEl.innerHTML = `
        <div class="node-pin-core interactive">
          <span class="node-number">${idx + 1}</span>
        </div>
        <div class="node-tooltip">
          <div class="node-tooltip-region">${regionName}</div>
          <div class="node-tooltip-title">${mission.name}</div>
          <div class="node-tooltip-info">Tier ${mission.enemyTier} • Rec Pwr ${mission.recommendedPower}</div>
          ${starHtml}
        </div>
      `;

      if (isUnlocked) {
        nodeEl.addEventListener('click', () => {
          if (this.systems.modalManager) {
            this.systems.modalManager.openModal(new MissionDetailModal(), {
              mission,
              isCleared: mState.cleared,
              stars: mState.stars,
              onDeploy: () => {
                const res = this.systems.missionSystem.startMission(mission.id);
                if (res.success && this.systems.gameStateManager) {
                  this.systems.gameStateManager.requestTransition(GameStateId.FORMATION, 'deploy_mission');
                }
              }
            });
          }
        });
      }

      nodesLayer.appendChild(nodeEl);
    });
  }
}
