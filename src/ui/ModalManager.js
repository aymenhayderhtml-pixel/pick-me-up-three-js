import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

export class ModalManager {
  constructor(eventBus, uiRoot) {
    this.eventBus = eventBus;
    this.uiRoot = uiRoot;
    this.activeModal = null;
    this.previousFocusElement = null;

    this.container = document.createElement('div');
    this.container.className = 'modal-host';
    this.container.style.display = 'none';
    this.uiRoot.appendChild(this.container);

    this.onKeyDown = this.onKeyDown.bind(this);
    window.addEventListener('keydown', this.onKeyDown);

    logger.info('ModalManager initialized.');
  }

  isOpen() {
    return this.activeModal !== null;
  }

  openModal(modalComponent, payload = {}) {
    if (this.activeModal) {
      logger.warn('ModalManager: Another modal is already open. Request rejected.');
      return false;
    }

    this.previousFocusElement = document.activeElement;
    this.activeModal = modalComponent;

    this.container.innerHTML = '';
    this.container.style.display = 'flex';

    // Render & mount modal
    const modalEl = modalComponent.mount(payload, () => this.closeModal());
    this.container.appendChild(modalEl);

    // Blur active element first so focus isn't trapped in aria-hidden container
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }

    // Make screens inert for accessibility
    const screensContainer = this.uiRoot.querySelector('.screens-container');
    if (screensContainer) {
      screensContainer.setAttribute('aria-hidden', 'true');
      screensContainer.inert = true;
      screensContainer.style.pointerEvents = 'none';
    }

    // Focus first focusable element inside modal
    setTimeout(() => {
      const focusable = modalEl.querySelector('button, [href], input, select, textarea, [tabindex="0"]');
      if (focusable) focusable.focus();
    }, 50);

    logger.info(`Modal opened: [${modalComponent.id}]`);
    this.eventBus.emit(EventNames.UI_MODAL_OPENED, { modalId: modalComponent.id });
    return true;
  }

  closeModal() {
    if (!this.activeModal) return;

    const modalId = this.activeModal.id;
    if (typeof this.activeModal.unmount === 'function') {
      this.activeModal.unmount();
    }
    this.activeModal = null;

    this.container.innerHTML = '';
    this.container.style.display = 'none';

    // Restore screen accessibility
    const screensContainer = this.uiRoot.querySelector('.screens-container');
    if (screensContainer) {
      screensContainer.removeAttribute('aria-hidden');
      screensContainer.inert = false;
      screensContainer.style.pointerEvents = 'auto';
    }


    // Restore focus
    if (this.previousFocusElement && typeof this.previousFocusElement.focus === 'function') {
      this.previousFocusElement.focus();
    }
    this.previousFocusElement = null;

    logger.info(`Modal closed: [${modalId}]`);
    this.eventBus.emit(EventNames.UI_MODAL_CLOSED, { modalId });
  }

  onKeyDown(e) {
    if (e.code === 'Escape' && this.activeModal) {
      e.stopPropagation();
      this.closeModal();
    }
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.activeModal = null;
  }
}
