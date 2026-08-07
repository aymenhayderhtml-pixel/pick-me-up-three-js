import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { SceneIds } from '@/config/SceneIds.js';

export class DebugOverlay {
  constructor(eventBus, onRequestScene) {
    this.eventBus = eventBus;
    this.onRequestScene = onRequestScene;
    this.element = null;
    this.isCollapsed = false;
    this.lastUpdate = 0;

    // DOM field references
    this.fpsValueEl = null;
    this.frameTimeEl = null;
    this.stateBadgeEl = null;
    this.drawCallsEl = null;
    this.trianglesEl = null;
    this.linesPointsEl = null;
    this.resEl = null;
    this.webglVerEl = null;
    this.sceneNameEl = null;
    this.sceneButtons = [];

    this.onKeyDown = this.onKeyDown.bind(this);
    this.init();
  }

  init() {
    this.element = document.createElement('div');
    this.element.className = 'debug-overlay';

    this.element.innerHTML = `
      <div class="debug-header" id="debug-header-btn">
        <div class="debug-title">
          <span>⚡ Aetherfall Diagnostic Shell</span>
        </div>
        <div class="debug-toggle" id="debug-toggle-icon">[ — ]</div>
      </div>
      <div class="debug-body">
        <div class="debug-row">
          <span class="debug-label">Engine State</span>
          <span class="debug-badge badge-initializing" id="dbg-state">UNINITIALIZED</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Active Scene</span>
          <span class="debug-value text-gold" id="dbg-scene-name">diagnostic</span>
        </div>
        <div class="debug-row scene-switch-row">
          <button class="debug-btn active" data-scene="${SceneIds.DIAGNOSTIC}">Diagnostic</button>
          <button class="debug-btn" data-scene="${SceneIds.SPIRE_VISTA}">Spire Vista</button>
        </div>
        <div class="debug-row">
          <span class="debug-label">Framerate</span>
          <span class="debug-value" id="dbg-fps">0 FPS</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Frame Time</span>
          <span class="debug-value" id="dbg-frame-time">0.00 ms</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Draw Calls</span>
          <span class="debug-value" id="dbg-draw-calls">0</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Triangles</span>
          <span class="debug-value" id="dbg-triangles">0</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Lines / Points</span>
          <span class="debug-value" id="dbg-lines-points">0 / 0</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Resolution</span>
          <span class="debug-value" id="dbg-res">0x0 (1x)</span>
        </div>
        <div class="debug-row">
          <span class="debug-label">Renderer</span>
          <span class="debug-value" id="dbg-webgl">WebGL 2</span>
        </div>
      </div>
    `;

    // Cache DOM nodes
    this.stateBadgeEl = this.element.querySelector('#dbg-state');
    this.sceneNameEl = this.element.querySelector('#dbg-scene-name');
    this.fpsValueEl = this.element.querySelector('#dbg-fps');
    this.frameTimeEl = this.element.querySelector('#dbg-frame-time');
    this.drawCallsEl = this.element.querySelector('#dbg-draw-calls');
    this.trianglesEl = this.element.querySelector('#dbg-triangles');
    this.linesPointsEl = this.element.querySelector('#dbg-lines-points');
    this.resEl = this.element.querySelector('#dbg-res');
    this.webglVerEl = this.element.querySelector('#dbg-webgl');

    // Scene Switcher Buttons
    this.sceneButtons = Array.from(this.element.querySelectorAll('.debug-btn'));
    this.sceneButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const sceneId = e.target.getAttribute('data-scene');
        if (sceneId && typeof this.onRequestScene === 'function') {
          this.onRequestScene(sceneId);
        }
      });
    });

    const header = this.element.querySelector('#debug-header-btn');
    header.addEventListener('click', () => this.toggleCollapse());

    window.addEventListener('keydown', this.onKeyDown);

    // Event bus subscriptions
    this.eventBus.on(EventNames.STATS_UPDATED, (stats) => this.updateStats(stats));
    this.eventBus.on(EventNames.ENGINE_INITIALIZING, () => this.setStateBadge('INITIALIZING', 'badge-initializing'));
    this.eventBus.on(EventNames.ENGINE_READY, () => this.setStateBadge('READY', 'badge-ready'));
    this.eventBus.on(EventNames.ENGINE_STARTED, () => this.setStateBadge('RUNNING', 'badge-running'));
    this.eventBus.on(EventNames.ENGINE_PAUSED, () => this.setStateBadge('PAUSED', 'badge-paused'));
    this.eventBus.on(EventNames.ENGINE_RESUMED, () => this.setStateBadge('RUNNING', 'badge-running'));
    this.eventBus.on(EventNames.ENGINE_ERROR, () => this.setStateBadge('ERROR', 'badge-error'));

    // Scene transition event handlers
    this.eventBus.on(EventNames.SCENE_REQUESTED, () => this.setButtonsDisabled(true));
    this.eventBus.on(EventNames.SCENE_CHANGED, ({ toId }) => {
      this.setButtonsDisabled(false);
      this.updateActiveSceneButton(toId);
    });
    this.eventBus.on(EventNames.SCENE_FAILED, ({ sceneId, reason }) => {
      this.setButtonsDisabled(false);
      if (this.sceneNameEl) {
        this.sceneNameEl.textContent = `${sceneId} (FAILED)`;
      }
    });
  }

  setButtonsDisabled(disabled) {
    this.sceneButtons.forEach(btn => {
      btn.disabled = disabled;
    });
  }

  updateActiveSceneButton(activeId) {
    if (this.sceneNameEl) {
      this.sceneNameEl.textContent = activeId;
    }
    this.sceneButtons.forEach(btn => {
      const btnId = btn.getAttribute('data-scene');
      btn.classList.toggle('active', btnId === activeId);
    });
  }

  setRendererInfo(webglInfo) {
    if (this.webglVerEl) {
      this.webglVerEl.textContent = `WebGL ${webglInfo.version} (${webglInfo.renderer.substring(0, 16)}...)`;
    }
  }

  setStateBadge(stateText, className) {
    if (this.stateBadgeEl) {
      this.stateBadgeEl.textContent = stateText;
      this.stateBadgeEl.className = `debug-badge ${className}`;
    }
  }

  updateStats(stats) {
    const now = performance.now();
    if (now - this.lastUpdate < AppConfig.DEBUG_UPDATE_INTERVAL * 1000) {
      return;
    }
    this.lastUpdate = now;

    if (this.isCollapsed) return;

    if (this.fpsValueEl) this.fpsValueEl.textContent = `${stats.fps} FPS`;
    if (this.frameTimeEl) this.frameTimeEl.textContent = `${stats.frameTime.toFixed(2)} ms`;
    if (this.drawCallsEl) this.drawCallsEl.textContent = `${stats.calls}`;
    if (this.trianglesEl) this.trianglesEl.textContent = `${stats.triangles.toLocaleString()}`;
    if (this.linesPointsEl) this.linesPointsEl.textContent = `${stats.lines} / ${stats.points}`;
    if (this.resEl) this.resEl.textContent = `${stats.width}x${stats.height} (${stats.pixelRatio}x)`;
    if (stats.activeSceneId && this.sceneNameEl && !this.sceneNameEl.textContent.includes('FAILED')) {
      this.sceneNameEl.textContent = stats.activeSceneId;
    }
  }

  toggleCollapse() {
    this.isCollapsed = !this.isCollapsed;
    this.element.classList.toggle('collapsed', this.isCollapsed);
    const icon = this.element.querySelector('#debug-toggle-icon');
    if (icon) {
      icon.textContent = this.isCollapsed ? '[ + ]' : '[ — ]';
    }
  }

  onKeyDown(e) {
    if (e.code === 'Backquote') {
      this.toggleCollapse();
    }
  }

  getElement() {
    return this.element;
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    if (this.element && this.element.parentNode) {
      this.element.parentNode.removeChild(this.element);
    }
    this.element = null;
  }
}
