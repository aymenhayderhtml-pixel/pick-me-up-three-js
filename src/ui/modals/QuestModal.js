export class QuestModal {
  constructor() { this.id = 'QuestModal'; this.element = null; this.onCloseCb = null; }
  mount(payload, onClose) {
    this.onCloseCb = onClose;
    const qs = payload.questSystem;
    this.element = document.createElement('div');
    this.element.className = 'modal-backdrop';
    const dailies = qs.getDailies();
    const ach = qs.getAchievements();
    const path = qs.getPath();
    let rows = '';
    dailies.forEach(d => {
      const prog = Math.min(d.target, qs.dailyProgress(d));
      const claimed = qs.sliceHandle.get().daily.claimed.includes(d.id);
      rows += `<div class="quest-row ${claimed ? 'done' : ''}">
        <span><strong>${d.name}</strong> — ${d.desc}</span>
        <span class="quest-progress">${prog}/${d.target}</span>
        <button class="btn btn-primary btn-sm" data-claim="${d.id}" ${claimed || prog < d.target ? 'disabled' : ''}>${claimed ? 'Claimed' : 'Claim'}</button>
      </div>`;
    });
    let achRows = '';
    ach.defs.forEach(a => {
      const un = ach.unlocked.includes(a.id);
      achRows += `<div class="quest-row ${un ? 'done' : ''}"><span>${un ? '🏆' : '🔒'} <strong>${a.name}</strong> — ${a.desc}</span></div>`;
    });
    const dialog = document.createElement('div');
    dialog.className = 'modal-dialog';
    dialog.innerHTML = `
      <div class="modal-header"><h2>📜 QUEST LEDGER</h2></div>
      <div class="modal-body">
        <div class="quest-section-title">Daily Commissions</div>${rows}
        <div class="quest-section-title">Achievements (${ach.unlocked.length}/${ach.defs.length})</div>${achRows}
        <div class="quest-section-title">Ascendant's Path: ${path.done ? 'Complete ✅' : `Step ${path.step + 1}/${path.steps.length}`}</div>
      </div>
      <div class="modal-footer"><button class="btn btn-primary" id="q-close">Close</button></div>`;
    this.element.appendChild(dialog);
    dialog.querySelectorAll('[data-claim]').forEach(btn => btn.addEventListener('click', () => { qs.claimDaily(btn.getAttribute('data-claim')); onClose(); }));
    dialog.querySelector('#q-close').addEventListener('click', () => onClose());
    return this.element;
  }
  unmount() { this.element = null; }
}
