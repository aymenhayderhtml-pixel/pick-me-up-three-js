export class LoadingView {
  constructor() {
    this.element = null;
    this.statusTextEl = null;
    this.init();
  }

  init() {
    this.element = document.createElement('div');
    this.element.className = 'loading-view';

    this.element.innerHTML = `
      <div class="loading-title">Aetherfall</div>
      <div class="loading-subtitle">Endless Summons — Bootstrap v0.1</div>
      <div class="loading-spinner-container">
        <div class="loading-spinner"></div>
        <div class="loading-spinner-inner"></div>
      </div>
      <div class="loading-status" id="loading-status-text">Bootstrapping Engine Subsystems...</div>
    `;

    this.statusTextEl = this.element.querySelector('#loading-status-text');
  }

  setStatus(message) {
    if (this.statusTextEl) {
      this.statusTextEl.textContent = message;
    }
  }

  getElement() {
    return this.element;
  }

  show() {
    this.element.classList.remove('hidden');
  }

  hide() {
    this.element.classList.add('hidden');
  }

  dispose() {
    if (this.element && this.element.parentNode) {
      this.element.parentNode.removeChild(this.element);
    }
    this.element = null;
    this.statusTextEl = null;
  }
}
