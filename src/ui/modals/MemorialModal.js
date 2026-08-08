/**
 * MemorialModal — The Quiet Wall.
 * Lists permanently unmade Echoes and the team blessing their memory grants.
 */
export class MemorialModal {
  constructor() {
    this.id = 'MemorialModal';
    this.element = null;
    this.onCloseCb = null;
  }

  mount(payload, onClose) {
    this.onCloseCb = onClose;
    const memorialSystem = payload.memorialSystem;
    const fallen = memorialSystem ? memorialSystem.getFallen() : [];
    const blessing = memorialSystem ? memorialSystem.getBlessingPercent() : 0;

    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop';
    const dialog = document.createElement('div');
    dialog.className = 'modal-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');

    let rows = '';
    if (fallen.length === 0) {
      rows = `<p class="detail-empty">The Quiet Wall awaits no one. May it stay empty.</p>`;
    } else {
      fallen.forEach(f => {
        const date = new Date(f.at).toLocaleDateString();
        rows += `
          <div class="stat-row" style="margin-bottom:4px;">
            <span>🕯️ <strong class="text-gold">${f.name}</strong> ${f.title || ''} • ${f.starRank}★ • L${f.level}</span>
            <span class="text-muted">fell at ${f.cause} • ${date}</span>
          </div>`;
      });
    }

    dialog.innerHTML = `
      <div class="modal-header"><h2>🕯️ THE QUIET WALL</h2></div>
      <div class="modal-body">
        <p class="danger-desc">Memory Echo Blessing: <strong class="text-emerald">+${blessing}%</strong> team HP/ATK/DEF (${fallen.length} fallen).</p>
        ${rows}
      </div>
      <div class="modal-footer"><button class="btn btn-primary" id="memorial-close-btn">Remember Them</button></div>
    `;
    this.element.appendChild(dialog);
    dialog.querySelector('#memorial-close-btn').addEventListener('click', () => this.onCloseCb && this.onCloseCb());
    this.element.addEventListener('click', (e) => { if (e.target === this.element) this.onCloseCb && this.onCloseCb(); });
    return this.element;
  }

  unmount() {
    this.element = null;
    this.onCloseCb = null;
  }
}
