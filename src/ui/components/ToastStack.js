export class ToastStack {
  constructor() {
    this.container = null;
    this.queue = [];
    this.activeToasts = new Map(); // id -> element
    this.maxVisible = 3;
    this.nextId = 1;
    this.init();
  }

  init() {
    this.container = document.createElement('div');
    this.container.className = 'toast-stack-container';
    this.container.setAttribute('aria-live', 'polite');
    this.container.setAttribute('role', 'status');
    document.body.appendChild(this.container);
  }

  notify(message, priority = 'MEDIUM', ttlMs = 3500) {
    const id = `toast_${this.nextId++}`;
    const item = { id, message, priority, ttlMs };

    if (this.activeToasts.size >= this.maxVisible) {
      this.queue.push(item);
    } else {
      this.showToast(item);
    }
  }

  showToast(item) {
    const el = document.createElement('div');
    el.className = `toast-item toast-${item.priority.toLowerCase()}`;
    el.setAttribute('role', 'status');

    el.innerHTML = `
      <span class="toast-message">${item.message}</span>
      ${item.priority === 'HIGH' ? '<button class="toast-close-btn">×</button>' : ''}
    `;

    if (item.priority === 'HIGH') {
      el.querySelector('.toast-close-btn').addEventListener('click', () => {
        this.dismiss(item.id);
      });
    } else {
      setTimeout(() => {
        this.dismiss(item.id);
      }, item.ttlMs);
    }

    this.container.appendChild(el);
    this.activeToasts.set(item.id, el);
  }

  dismiss(id) {
    const el = this.activeToasts.get(id);
    if (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
      this.activeToasts.delete(id);
    }

    if (this.queue.length > 0) {
      const next = this.queue.shift();
      this.showToast(next);
    }
  }

  dispose() {
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
  }
}
