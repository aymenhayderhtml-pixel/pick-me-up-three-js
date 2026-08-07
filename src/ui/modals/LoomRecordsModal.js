// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_ICONS = Object.freeze({
  vanguard: '🛡️',
  striker: '⚔️',
  artificer: '⚙️',
  weaver: '🔮',
  warden: '🌿',
  shadow: '🗡️',
  mystic: '🔮',
  oracle: '✨',
  default: '⭐'
});

const RARITY_ORDER = Object.freeze({
  faint: 1,
  gleaming: 2,
  radiant: 3,
  astral: 4,
  mythic: 5,
  transcendent: 6
});

// ─── LoomRecordsModal ─────────────────────────────────────────────────────────

/**
 * LoomRecordsModal — Timestamped pull history viewer.
 *
 * Displays the last 100 summon pulls with hero name, rarity, banner,
 * and relative timestamp. Follows the ModalManager contract:
 *   - `id` property
 *   - `mount(payload, onClose)` → returns DOM element
 *   - `unmount()` → cleanup
 *
 * FIX BUG-035: Previously had `render(props)` instead of `mount()`,
 * causing TypeError when opened via ModalManager.
 */
export class LoomRecordsModal {
  constructor() {
    this.id = 'LoomRecordsModal';
    this.element = null;
    this.onCloseCb = null;
  }

  // ─── ModalManager Contract ────────────────────────────────────────────────

  /**
   * Mounts the modal and returns the root DOM element.
   * Called by ModalManager.openModal().
   *
   * @param {Object} payload - { summoningSystem, heroSystem }
   * @param {Function} onClose - Callback to close the modal via ModalManager.
   * @returns {HTMLElement} The modal root element.
   */
  mount(payload, onClose) {
    this.onCloseCb = onClose;
    this.element = this._buildContent(payload);
    return this.element;
  }

  /**
   * Cleans up the modal DOM.
   * Called by ModalManager.closeModal().
   */
  unmount() {
    this.element = null;
    this.onCloseCb = null;
  }

  // ─── Content Builder ──────────────────────────────────────────────────────

  /**
   * Builds the modal content DOM.
   * @param {Object} props - { summoningSystem, heroSystem }
   * @returns {HTMLElement}
   */
  _buildContent(props = {}) {
    const { summoningSystem, heroSystem } = props;
    const history = summoningSystem ? summoningSystem.getHistory() : [];

    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop';

    const modalDialog = document.createElement('div');
    modalDialog.className = 'modal-dialog loom-records-dialog';
    modalDialog.setAttribute('role', 'dialog');
    modalDialog.setAttribute('aria-modal', 'true');
    modalDialog.setAttribute('aria-labelledby', 'loom-records-title');

    // ── Build history rows ──
    let historyRows = '';
    if (history.length === 0) {
      historyRows = `
        <div class="records-empty-msg">
          No summon attunements recorded yet. Perform pulls at the Loom!
        </div>
      `;
    } else {
      history.forEach(item => {
        const timeAgo = this._formatTimeAgo(item.at);
        const heroDef = heroSystem ? heroSystem.getDefinition(item.definitionId) : null;
        const icon = ROLE_ICONS[(heroDef?.role || '').toLowerCase()] || ROLE_ICONS.default;
        const rarityLabel = (item.rarity || 'faint').toUpperCase();
        const newBadge = item.isNew
          ? '<span class="badge-new-sm" style="color:#e5b849;font-size:10px;font-weight:800;">NEW</span>'
          : '';

        historyRows += `
          <div class="record-row rarity-${item.rarity || 'faint'}">
            <div class="record-col-hero">
              <span class="record-hero-icon">${icon}</span>
              <div class="record-hero-names">
                <span class="record-hero-name">${item.heroName || 'Unknown'}</span>
                <span class="record-hero-title">${heroDef?.title || ''}</span>
              </div>
            </div>
            <div class="record-col-banner">
              <span class="record-banner-chip">${item.bannerName || item.bannerId || ''}</span>
            </div>
            <div class="record-col-rarity">
              <span class="rarity-chip rarity-${item.rarity || 'faint'}">${rarityLabel}</span>
              ${newBadge}
            </div>
            <div class="record-col-time">${timeAgo}</div>
          </div>
        `;
      });
    }

    modalDialog.innerHTML = `
      <div class="modal-header">
        <h2 id="loom-records-title">📜 LOOM RECORDS & ATTUNEMENT HISTORY</h2>
      </div>
      <div class="modal-body">
        <div class="records-summary-bar">
          <span>Logged Attunements: <strong>${history.length} / 100</strong></span>
          <span class="records-sub">Persisted locally per Eryndor Accord</span>
        </div>
        <div class="records-list-container">
          ${historyRows}
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-primary" id="records-done-btn">Close Records</button>
      </div>
    `;

    overlay.appendChild(modalDialog);

    // ── Wire close handlers ──
    const close = () => {
      if (typeof this.onCloseCb === 'function') {
        this.onCloseCb();
      }
    };

    const doneBtn = modalDialog.querySelector('#records-done-btn');
    if (doneBtn) {
      doneBtn.addEventListener('click', close);
    }

    // Close on backdrop click
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        close();
      }
    });

    return overlay;
  }

  // ─── Backward Compatibility ───────────────────────────────────────────────

  /**
   * Legacy render method for backward compatibility.
   * @deprecated Use mount(payload, onClose) instead.
   * @param {Object} props
   * @returns {HTMLElement}
   */
  render(props = {}) {
    return this._buildContent(props);
  }

  // ─── Time Formatting ──────────────────────────────────────────────────────

  /**
   * Formats a timestamp as a relative "time ago" string.
   * @param {number} timestamp - Unix timestamp in milliseconds.
   * @returns {string}
   */
  _formatTimeAgo(timestamp) {
    if (!timestamp) return 'Just now';

    const diff = Math.max(0, Date.now() - timestamp);
    const secs = Math.floor(diff / 1000);

    if (secs < 60) return `${secs}s ago`;

    const mins = Math.floor(secs / 60);
    if (mins < 60) return `${mins}m ago`;

    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;

    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  }
}