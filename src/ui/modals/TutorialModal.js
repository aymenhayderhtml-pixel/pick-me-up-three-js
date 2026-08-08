export class TutorialModal {
  constructor() { this.id = 'TutorialModal'; this.element = null; }
  mount(payload, onClose) {
    const qs = payload.questSystem;
    const path = qs.getPath();
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop';
    let rows = '';
    path.steps.forEach((s, i) => {
      const state = path.done || i < path.step ? 'done' : i === path.step ? 'current' : '';
      const icon = path.done || i < path.step ? '✅' : i === path.step ? '👉' : '🔒';
      rows += `<div class="quest-row ${state}"><span>${icon} <strong>${s.name}</strong> — ${s.desc}</span></div>`;
    });
    const dialog = document.createElement('div');
    dialog.className = 'modal-dialog';
    dialog.innerHTML = `
      <div class="modal-header"><h2>📖 THE ASCENDANT'S PATH</h2></div>
      <div class="modal-body">
        <p class="danger-desc">Complete each step in order. The Loom rewards finished paths with 800 Astral Threads.</p>
        ${rows}
      </div>
      <div class="modal-footer"><button class="btn btn-primary" id="t-close">Begin</button></div>`;
    this.element.appendChild(dialog);
    dialog.querySelector('#t-close').addEventListener('click', () => onClose());
    return this.element;
  }
  unmount() { this.element = null; }
}
