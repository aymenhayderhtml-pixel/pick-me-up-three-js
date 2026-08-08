import { PortraitResolver } from '@/ui/components/PortraitResolver.js';

export class MissionDetailModal {
  constructor() {
    this.id = 'MissionDetailModal';
    this.element = null;
  }

  mount(payload, onClose) {
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop';

    const mission = payload.mission;
    const isCleared = payload.isCleared || false;
    const stars = payload.stars || 0;

    const rewardList = isCleared ? mission.repeatRewards : mission.firstClearRewards;
    let rewardHtml = '';
    rewardList.forEach(r => {
      rewardHtml += `<div class="reward-chip">${r.type === 'currency' ? '⚡ ' : '⚔️ '}${r.id} x${r.amount}</div>`;
    });

    this.element.innerHTML = `
      <div class="modal-dialog mission-detail-dialog">
        <div class="modal-header">
          <span class="modal-tag">${isCleared ? `CLEARED (${'★'.repeat(stars)})` : 'NEW MISSION'}</span>
          <h2>${mission.name}</h2>
        </div>
        <div class="modal-body">
          <div class="mission-region-splash"></div>
          <p class="mission-lore">${mission.loreText}</p>
          <div class="mission-info-grid">
            <div class="info-row"><span>Enemy Tier:</span><strong class="text-gold">Tier ${mission.enemyTier}</strong></div>
            <div class="info-row"><span>Rec. Power:</span><strong class="text-cyan">${mission.recommendedPower}</strong></div>
          </div>
          <div class="mission-rewards-box">
            <span class="box-title">${isCleared ? 'Repeat Clearance Rewards:' : 'First Clear Rewards:'}</span>
            <div class="rewards-chip-list">${rewardHtml}</div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" id="mission-close-btn">Cancel</button>
          <button class="btn btn-primary btn-large" id="mission-deploy-btn">Deploy Team</button>
        </div>
      </div>
    `;

    const splashHost = this.element.querySelector('.mission-region-splash');
    if (splashHost && payload.mission?.regionId) {
      PortraitResolver.resolveRegionSplash(payload.mission.regionId).then(url => {
        if (url && splashHost.isConnected) splashHost.style.backgroundImage = `url('${url}')`;
      });
    }

    this.element.querySelector('#mission-close-btn').addEventListener('click', () => onClose());

    const deployBtn = this.element.querySelector('#mission-deploy-btn');
    deployBtn.addEventListener('click', () => {
      if (typeof payload.onDeploy === 'function') {
        payload.onDeploy();
      }
      onClose();
    });

    return this.element;
  }

  unmount() {
    if (this.element && this.element.parentNode) {
      this.element.parentNode.removeChild(this.element);
    }
  }
}
