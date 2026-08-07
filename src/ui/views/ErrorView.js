export class ErrorView {
  constructor(onRetry) {
    this.onRetry = onRetry;
    this.element = null;
    this.titleEl = null;
    this.messageEl = null;
    this.init();
  }

  init() {
    this.element = document.createElement('div');
    this.element.className = 'error-view hidden';

    this.element.innerHTML = `
      <div class="error-card">
        <div class="error-icon">⚠️</div>
        <h2 class="error-title" id="error-title-text">Engine Fault</h2>
        <div class="error-message" id="error-message-text">An unhandled engine exception has occurred.</div>
        <button class="btn-retry" id="error-retry-btn">Re-initialize Engine</button>
      </div>
    `;

    this.titleEl = this.element.querySelector('#error-title-text');
    this.messageEl = this.element.querySelector('#error-message-text');
    const retryBtn = this.element.querySelector('#error-retry-btn');

    retryBtn.addEventListener('click', () => {
      if (typeof this.onRetry === 'function') {
        this.onRetry();
      }
    });
  }

  setError(title, message) {
    if (this.titleEl) this.titleEl.textContent = title;
    if (this.messageEl) this.messageEl.textContent = message;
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
    this.titleEl = null;
    this.messageEl = null;
  }
}
