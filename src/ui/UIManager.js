import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { LoadingView } from './views/LoadingView.js';
import { ErrorView } from './views/ErrorView.js';
import { logger } from '@/utils/logger.js';


export class UIManager {
  constructor(eventBus, onRetryEngine) {
    this.eventBus = eventBus;
    this.container = document.getElementById(AppConfig.UI_ROOT_ID) || document.body;
    this.loadingView = new LoadingView();
    this.errorView = new ErrorView(onRetryEngine);

    this.init();
  }

  init() {
    this.container.appendChild(this.loadingView.getElement());
    this.container.appendChild(this.errorView.getElement());

    // Event bus bindings
    this.eventBus.on(EventNames.ENGINE_INITIALIZING, () => {
      this.showLoading('Initializing Engine Core...');
    });

    this.eventBus.on(EventNames.ENGINE_READY, () => {
      this.showLoading('Starting Render Loop...');
    });

    this.eventBus.on(EventNames.ENGINE_STARTED, () => {
      // Hide loading overlay once engine is running
      setTimeout(() => this.hideLoading(), 300);
    });

    this.eventBus.on(EventNames.ENGINE_ERROR, (err) => {
      const msg = typeof err === 'string' ? err : (err?.message || 'Critical system failure');
      this.showError('Engine Core Failure', msg);
    });

    this.eventBus.on(EventNames.CONTEXT_LOST, () => {
      this.showError('WebGL Context Lost', 'The GPU context was lost. Please wait or reload.');
    });

    this.eventBus.on(EventNames.CONTEXT_RESTORED, () => {
      this.hideError();
    });

    logger.info('UIManager initialized DOM views.');
  }

  showLoading(statusText) {
    if (statusText) this.loadingView.setStatus(statusText);
    this.errorView.hide();
    this.loadingView.show();
  }

  hideLoading() {
    this.loadingView.hide();
  }

  showError(title, message) {
    this.loadingView.hide();
    this.errorView.setError(title, message);
    this.errorView.show();
  }

  hideError() {
    this.errorView.hide();
  }

  mountOverlay(overlayElement) {
    if (overlayElement) {
      this.container.appendChild(overlayElement);
    }
  }

  dispose() {
    this.loadingView.dispose();
    this.errorView.dispose();
    logger.debug('UIManager disposed.');
  }
}
