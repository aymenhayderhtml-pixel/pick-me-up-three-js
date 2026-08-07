export class OfflineReportModal {
  constructor() {
    this.id = 'OfflineReportModal';
    this.element = null;
  }

  mount(payload, onClose) {
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop';

    const deltaSec = payload.deltaSec || 0;
    const hours = Math.floor(deltaSec / 3600);
    const mins = Math.floor((deltaSec % 3600) / 60);
    const secs = deltaSec % 60;
    const timeStr = `${hours > 0 ? hours + 'h ' : ''}${mins}m ${secs}s`;

    const yields = payload.newlyEarned || { aether_flux: 0, 'item.hollow_remnant': 0 };

    this.element.innerHTML = `
      <div class="modal-dialog offline-report-dialog">
        <div class="modal-header">
          <span class="modal-tag">SPIRE PASSIVE YIELDS</span>
          <h2>WELCOME BACK, ARCHITECT</h2>
        </div>
        <div class="modal-body">
          <p>The Lumen Spire generated resources while you were away (${timeStr}):</p>
          <div class="rewards-summary-box">
            <div class="reward-row"><span class="text-gold">⚡ Aether Flux</span><span>+${yields.aether_flux || 0}</span></div>
            <div class="reward-row"><span class="text-cyan">⚙️ Hollow Remnants</span><span>+${yields['item.hollow_remnant'] || 0}</span></div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary btn-large" id="claim-offline-btn">Claim Rewards</button>
        </div>
      </div>
    `;

    const claimBtn = this.element.querySelector('#claim-offline-btn');
    claimBtn.addEventListener('click', () => {
      if (typeof payload.onClaim === 'function') {
        payload.onClaim();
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
