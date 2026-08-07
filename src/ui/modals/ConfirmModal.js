export class ConfirmModal {
  constructor() {
    this.id = 'ConfirmModal';
    this.element = null;
    this.onCloseCb = null;
  }

  mount(payload, onClose) {
    this.onCloseCb = onClose;
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop';

    const title = payload.title || 'Confirm Action';
    const message = payload.message || 'Are you sure you want to proceed?';
    const confirmLabel = payload.confirmLabel || 'Confirm';
    const cancelLabel = payload.cancelLabel || 'Cancel';
    const onConfirm = payload.onConfirm;

    const modalDialog = document.createElement('div');
    modalDialog.className = 'modal-dialog confirm-dialog';
    modalDialog.setAttribute('role', 'dialog');
    modalDialog.setAttribute('aria-modal', 'true');
    modalDialog.setAttribute('aria-labelledby', 'confirm-modal-title');

    modalDialog.innerHTML = `
      <div class="modal-header">
        <h2 id="confirm-modal-title">${title}</h2>
      </div>
      <div class="modal-body">
        <p>${message}</p>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" id="confirm-cancel-btn">${cancelLabel}</button>
        <button class="btn btn-primary btn-danger" id="confirm-action-btn">${confirmLabel}</button>
      </div>
    `;

    this.element.appendChild(modalDialog);

    const cancelBtn = modalDialog.querySelector('#confirm-cancel-btn');
    cancelBtn.addEventListener('click', () => {
      if (typeof this.onCloseCb === 'function') this.onCloseCb();
    });

    const confirmBtn = modalDialog.querySelector('#confirm-action-btn');
    confirmBtn.addEventListener('click', () => {
      if (typeof onConfirm === 'function') onConfirm();
      if (typeof this.onCloseCb === 'function') this.onCloseCb();
    });

    return this.element;
  }

  unmount() {
    this.element = null;
    this.onCloseCb = null;
  }
}
