import havenLayout from '@/data/haven/havenLayout.json';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_COLORS = Object.freeze({
  vanguard: '#38bdf8',
  striker: '#f59e0b',
  weaver: '#ec4899',
  warden: '#10b981',
  shadow: '#a855f7',
  default: '#e2e8f0'
});

const MAX_AGENTS = 20;
const MAX_PARTICLES = 120;
const FLOW_DOT_COUNT = 50;
const BIRD_COUNT = 4;
const TARGET_FPS = 30;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;

// ─── HavenLife ────────────────────────────────────────────────────────────────

/**
 * HavenLife — 2D Canvas Agent Layer for the Living Haven
 *
 * Renders procedural hooded figures, inward-flowing light motes,
 * birds, cart, skiff, and event-driven particle bursts on a
 * DPR-aware 2D canvas overlay.
 *
 * Fixes applied:
 *   - BUG-009: All event names now use EventNames constants
 *   - setInterval replaced with requestAnimationFrame
 *   - Proper cleanup on dispose
 */
export class HavenLife {
  constructor(canvasEl, eventBus, systems) {
    this.canvas = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
    this.eventBus = eventBus;
    this.systems = systems;

    // ── Canvas Dimensions ──
    this.width = 0;
    this.height = 0;
    this.dpr = 1;

    // ── Animation State ──
    this.isRunning = false;
    this.animFrameId = null;
    this.lastFrameTime = 0;

    // ── Entity Pools ──
    this.agents = [];
    this.particles = [];
    this.flowDots = [];
    this.birds = [];
    this.cart = { x: 38, y: 30, progress: 0, speed: 0.05 };
    this.skiff = { x: 50, y: 25, active: false, t: 0 };
    this.beaconFlash = 0;
    this.beaconFlashColor = '#e5b849';

    this.onForgeCrafted = this.onForgeCrafted.bind(this);
    this.onHeroUnmade = this.onHeroUnmade.bind(this);
    this.onTowerFloor = this.onTowerFloor.bind(this);

    // ── Layout Data ──
    this.layout = havenLayout;
    this.waypoints = havenLayout.waypoints;
    this.inwardPaths = havenLayout.inwardPaths;
    this.prosperity = havenLayout.prosperity;

    // ── Anticipation State Flags ──
    this.anticipation = {
      loomSwirlHigh: false,
      loomAmberPity: false,
      starforgePulse: false,
      gardensHasYields: false,
      prosperityTier: 0
    };

    // ── Bound Event Handlers ──
    this.onHeroAcquired = this.onHeroAcquired.bind(this);
    this.onHeroLeveledUp = this.onHeroLeveledUp.bind(this);
    this.onHeroAscended = this.onHeroAscended.bind(this);
    this.onEquipmentEnhanced = this.onEquipmentEnhanced.bind(this);
    this.onExpeditionStarted = this.onExpeditionStarted.bind(this);
    this.onExpeditionCompleted = this.onExpeditionCompleted.bind(this);
    this.onIdleClaimed = this.onIdleClaimed.bind(this);

    // ── Bound Animation Loop ──
    this._animationLoop = this._animationLoop.bind(this);

    this.bindEvents();
  }

  // ─── Layout ─────────────────────────────────────────────────────────────────

  setLayout(layout) {
    if (!layout) return;
    this.layout = layout;
    this.waypoints = layout.waypoints || havenLayout.waypoints;
    this.inwardPaths = layout.inwardPaths || havenLayout.inwardPaths;
  }

  // ─── Event Binding (fixes BUG-009) ─────────────────────────────────────────

  bindEvents() {
    if (!this.eventBus) return;

    // FIX: Use EventNames constants instead of wrong uppercase string literals
    this.eventBus.on(EventNames.HERO_ACQUIRED, this.onHeroAcquired);
    this.eventBus.on(EventNames.SUMMON_COMPLETED, this.onHeroAcquired);
    this.eventBus.on(EventNames.HERO_LEVELED_UP, this.onHeroLeveledUp);
    this.eventBus.on(EventNames.HERO_ASCENDED, this.onHeroAscended);
    this.eventBus.on(EventNames.EQUIPMENT_ENHANCED, this.onEquipmentEnhanced);
    this.eventBus.on(EventNames.FORGE_CRAFTED, this.onForgeCrafted);
    this.eventBus.on(EventNames.HERO_UNMADE, this.onHeroUnmade);
    this.eventBus.on(EventNames.TOWER_FLOOR_CLEARED, this.onTowerFloor);
    this.eventBus.on(EventNames.EXPEDITION_STARTED, this.onExpeditionStarted);
    this.eventBus.on(EventNames.EXPEDITION_COMPLETED, this.onExpeditionCompleted);
    this.eventBus.on(EventNames.IDLE_CLAIMED, this.onIdleClaimed);
  }

  unbindEvents() {
    if (!this.eventBus) return;

    this.eventBus.off(EventNames.HERO_ACQUIRED, this.onHeroAcquired);
    this.eventBus.off(EventNames.SUMMON_COMPLETED, this.onHeroAcquired);
    this.eventBus.off(EventNames.HERO_LEVELED_UP, this.onHeroLeveledUp);
    this.eventBus.off(EventNames.HERO_ASCENDED, this.onHeroAscended);
    this.eventBus.off(EventNames.EQUIPMENT_ENHANCED, this.onEquipmentEnhanced);
    this.eventBus.off(EventNames.FORGE_CRAFTED, this.onForgeCrafted);
    this.eventBus.off(EventNames.HERO_UNMADE, this.onHeroUnmade);
    this.eventBus.off(EventNames.TOWER_FLOOR_CLEARED, this.onTowerFloor);
    this.eventBus.off(EventNames.EXPEDITION_STARTED, this.onExpeditionStarted);
    this.eventBus.off(EventNames.EXPEDITION_COMPLETED, this.onExpeditionCompleted);
    this.eventBus.off(EventNames.IDLE_CLAIMED, this.onIdleClaimed);
  }

  onForgeCrafted({ qualityTier }) { if ((qualityTier || 1) >= 4) this.pulseBeacon('#e5b849', 40); }
  onHeroUnmade() { this.pulseBeacon('#a855f7', 30); }
  onTowerFloor({ floor }) { if (floor % 10 === 0) this.pulseBeacon('#38bdf8', 40); }
  pulseBeacon(color = '#e5b849', count = 40) {
    const sp = (this.layout && this.layout.spire && this.layout.spire.anchor) || this.waypoints.spire || [50, 50];
    this.spawnBurst(sp[0], sp[1], color, count);
    this.beaconFlash = 1.0;
    this.beaconFlashColor = color;
  }

  // ─── Initialization ─────────────────────────────────────────────────────────

  init() {
    this.resize();
    this.evaluateAnticipationAndProsperity();
    this.populateAmbientLife();
    this.initInwardFlowDots();
  }

  evaluateAnticipationAndProsperity() {
    let rosterCount = 0;
    let clearedCount = 0;

    if (this.systems) {
      if (this.systems.rosterSystem) {
        const roster = this.systems.rosterSystem.getRoster() || [];
        rosterCount = roster.length;
      }
      if (this.systems.missionSystem) {
        const slice = this.systems.missionSystem.sliceHandle?.get() || {};
        const progMap = slice.missions || {};
        clearedCount = Object.values(progMap).filter(m => m.cleared).length;
      }
      if (this.systems.summoningSystem) {
        const slice = this.systems.summoningSystem.sliceHandle?.get() || {};
        const pityStates = slice.pityStates || {};
        const firstPity = Object.values(pityStates)[0];
        const pity = firstPity ? firstPity.pullsSinceLastHighRarity : 0;
        this.anticipation.loomAmberPity = pity >= 60;
      }
      if (this.systems.economySystem) {
        const threads = this.systems.economySystem.getBalance('astral_threads');
        this.anticipation.loomSwirlHigh = threads >= 100;
      }
      if (this.systems.idleSystem) {
        const slice = this.systems.idleSystem.sliceHandle?.get() || {};
        const yields = slice.unclaimedYields || {};
        this.anticipation.gardensHasYields = (yields.aether_flux || 0) > 0;
      }
    }

    // Determine Prosperity Tier (0-3)
    if (clearedCount >= 7 || rosterCount >= 9) {
      this.anticipation.prosperityTier = 3;
    } else if (clearedCount >= 4 || rosterCount >= 5) {
      this.anticipation.prosperityTier = 2;
    } else if (clearedCount >= 1 || rosterCount >= 2) {
      this.anticipation.prosperityTier = 1;
    } else {
      this.anticipation.prosperityTier = 0;
    }
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = this.width * this.dpr;
    this.canvas.height = this.height * this.dpr;
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
  }

  populateAmbientLife() {
    this.agents = [];
    this.birds = [];

    // 1. Caretakers (Always present)
    const careTakers = [
      { name: 'Spire Caretaker A', role: 'warden', startKey: 'loom', targetKey: 'spire' },
      { name: 'Spire Caretaker B', role: 'vanguard', startKey: 'yard', targetKey: 'gardens' },
      { name: 'Spire Caretaker C', role: 'weaver', startKey: 'halls', targetKey: 'starforge' }
    ];

    careTakers.forEach((ct, i) => {
      const startPos = this.waypoints[ct.startKey] || [50, 50];
      this.agents.push({
        id: `caretaker_${i}`,
        name: ct.name,
        role: ct.role,
        color: ROLE_COLORS[ct.role] || ROLE_COLORS.default,
        x: startPos[0],
        y: startPos[1],
        targetWpKey: ct.targetKey,
        progress: Math.random(),
        speed: 0.05 + Math.random() * 0.03,
        bobPhase: Math.random() * Math.PI * 2,
        kind: 'resident'
      });
    });

    // 2. Sparring Pair at Training Yard
    const yardPos = this.waypoints.yard || [22, 72];
    this.agents.push({
      id: 'spar_1', role: 'vanguard', color: ROLE_COLORS.vanguard,
      x: yardPos[0] - 2, y: yardPos[1], kind: 'spar', direction: 1, phase: 0
    });
    this.agents.push({
      id: 'spar_2', role: 'striker', color: ROLE_COLORS.striker,
      x: yardPos[0] + 2, y: yardPos[1], kind: 'spar', direction: -1, phase: Math.PI
    });

    // 3. Birds crossing the sky
    for (let b = 0; b < BIRD_COUNT; b++) {
      this.birds.push({
        x: Math.random() * 100,
        y: 10 + Math.random() * 30,
        speed: 1.5 + Math.random() * 1.5,
        wingPhase: Math.random() * Math.PI * 2
      });
    }

    // 4. Populate Hero Residents from Roster
    let roster = [];
    if (this.systems?.rosterSystem && this.systems?.heroSystem) {
      const heroes = this.systems.rosterSystem.getRoster() || [];
      roster = heroes.map(inst => {
        const def = this.systems.heroSystem.getDefinition(inst.definitionId) || {};
        return { name: def.name || 'Echo', role: (def.role || 'default').toLowerCase() };
      });
    }

    const rosterCount = Math.min(MAX_AGENTS - this.agents.length, roster.length);
    const pathKeys = Object.keys(this.waypoints);

    for (let r = 0; r < rosterCount; r++) {
      const hero = roster[r];
      const startWpKey = pathKeys[r % pathKeys.length];
      const startWp = this.waypoints[startWpKey] || [50, 50];
      this.agents.push({
        id: `hero_resident_${r}`,
        name: hero.name,
        role: hero.role,
        color: ROLE_COLORS[hero.role] || ROLE_COLORS.default,
        x: startWp[0],
        y: startWp[1],
        targetWpKey: pathKeys[(r + 2) % pathKeys.length],
        progress: Math.random(),
        speed: 0.07 + Math.random() * 0.04,
        bobPhase: Math.random() * Math.PI * 2,
        kind: 'resident'
      });
    }
  }

  initInwardFlowDots() {
    this.flowDots = [];
    for (let i = 0; i < FLOW_DOT_COUNT; i++) {
      const polyline = this.inwardPaths[i % this.inwardPaths.length];
      this.flowDots.push({
        path: polyline,
        segmentIdx: 0,
        progress: Math.random(),
        speed: 0.2 + Math.random() * 0.15,
        size: 1.5 + Math.random() * 1.5,
        alpha: 0.4 + Math.random() * 0.5
      });
    }
  }

  // ─── Animation Loop (replaces setInterval with rAF) ────────────────────────

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastFrameTime = performance.now();
    this.animFrameId = requestAnimationFrame(this._animationLoop);
    logger.info('HavenLife v2 canvas loop started (rAF-synced @ 30 Hz target).');
  }

  stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    logger.info('HavenLife v2 canvas loop stopped.');
  }

  /**
   * rAF-driven animation loop with 30Hz frame pacing.
   * Replaces the previous setInterval approach.
   */
  _animationLoop(now) {
    if (!this.isRunning) return;

    const elapsed = now - this.lastFrameTime;

    // Frame pacing: only update/draw at ~30Hz
    if (elapsed >= FRAME_INTERVAL_MS) {
      this.lastFrameTime = now - (elapsed % FRAME_INTERVAL_MS);
      const dt = Math.min(elapsed / 1000, 0.1); // Clamp delta
      this.update(dt);
      this.draw();
    }

    this.animFrameId = requestAnimationFrame(this._animationLoop);
  }

  // ─── Update ─────────────────────────────────────────────────────────────────

  update(dt) {
    // 1. Update agents
    for (const agent of this.agents) {
      if (agent.kind === 'resident') {
        agent.bobPhase += dt * 6;
        agent.progress += agent.speed * dt;
        if (agent.progress >= 1.0) {
          agent.progress = 0;
          const pathKeys = Object.keys(this.waypoints);
          agent.x = this.waypoints[agent.targetWpKey]?.[0] ?? 50;
          agent.y = this.waypoints[agent.targetWpKey]?.[1] ?? 50;
          agent.targetWpKey = pathKeys[Math.floor(Math.random() * pathKeys.length)];
        } else {
          const currWp = this.waypoints[agent.targetWpKey] || [50, 50];
          agent.x += (currWp[0] - agent.x) * (dt * 0.6);
          agent.y += (currWp[1] - agent.y) * (dt * 0.6);
        }
      } else if (agent.kind === 'spar') {
        agent.phase += dt * 4;
        const offset = Math.sin(agent.phase) * 1.5;
        const baseYard = this.waypoints.yard || [22, 72];
        agent.x = baseYard[0] + (agent.direction * 1.8) + offset * agent.direction * 0.5;
      } else if (agent.kind === 'arrival') {
        agent.bobPhase += dt * 8;
        agent.progress += dt * 0.35;
        const start = this.waypoints.loom || [26, 38];
        const end = this.waypoints.halls || [74, 38];
        agent.x = start[0] + (end[0] - start[0]) * agent.progress;
        agent.y = start[1] + (end[1] - start[1]) * agent.progress;
        if (agent.progress >= 1.0) agent.kind = 'resident';
      }
    }

    // 2. Update Inward Flow Dots
    for (const dot of this.flowDots) {
      dot.progress += dot.speed * dt;
      if (dot.progress >= 1.0) {
        dot.progress = 0;
        dot.segmentIdx++;
        if (dot.segmentIdx >= dot.path.length - 1) {
          dot.segmentIdx = 0;
        }
      }
    }

    // 3. Update Cart
    this.cart.progress += this.cart.speed * dt;
    if (this.cart.progress >= 1.0) this.cart.progress = 0;

    // 4. Update Birds
    for (const bird of this.birds) {
      bird.x += bird.speed * dt * 2;
      bird.wingPhase += dt * 10;
      if (bird.x > 110) {
        bird.x = -10;
        bird.y = 10 + Math.random() * 30;
      }
    }

    // 5. Spawn ambient particles
    if (Math.random() < 0.3 && this.particles.length < MAX_PARTICLES) {
      const gardensPos = this.waypoints.gardens || [50, 82];
      this.particles.push({
        x: gardensPos[0] + (Math.random() - 0.5) * 3,
        y: gardensPos[1] + (Math.random() - 0.5) * 2,
        vx: (Math.random() - 0.5) * 0.5,
        vy: -1.2 - Math.random() * 0.8,
        life: 1.0,
        decay: 0.4 + Math.random() * 0.3,
        color: 'rgba(226, 232, 240, 0.4)',
        radius: 2 + Math.random() * 2
      });
    }

    // Starforge idle ember sparks
    if (Math.random() < 0.15 && this.particles.length < MAX_PARTICLES) {
      const forgePos = this.waypoints.starforge || [78, 72];
      this.particles.push({
        x: forgePos[0] + (Math.random() - 0.5) * 2,
        y: forgePos[1] + (Math.random() - 0.5) * 2,
        vx: (Math.random() - 0.5) * 1.5,
        vy: -1.5 - Math.random() * 1.5,
        life: 0.6,
        decay: 1.0,
        color: '#f59e0b',
        radius: 1.5 + Math.random() * 1.5
      });
    }

    // 5. Update Beacon Flash Decay
    this.beaconFlash = Math.max(0, this.beaconFlash - dt * 1.2);

    // 6. Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    // 7. Update Skiff
    if (this.skiff.active) {
      this.skiff.t += dt * 0.5;
      if (this.skiff.t >= 1.0) {
        this.skiff.active = false;
        this.skiff.t = 0;
      }
    }
  }

  // ─── Draw ───────────────────────────────────────────────────────────────────

  draw() {
    if (!this.ctx) return;
    this.ctx.clearRect(0, 0, this.width, this.height);

    // 1. Inward Light Flow Motes
    for (const dot of this.flowDots) {
      const ptA = dot.path[dot.segmentIdx];
      const ptB = dot.path[dot.segmentIdx + 1] || ptA;
      const dx = ptA[0] + (ptB[0] - ptA[0]) * dot.progress;
      const dy = ptA[1] + (ptB[1] - ptA[1]) * dot.progress;
      const px = (dx / 100) * this.width;
      const py = (dy / 100) * this.height;

      this.ctx.save();
      this.ctx.fillStyle = '#e5b849';
      this.ctx.globalAlpha = dot.alpha;
      this.ctx.beginPath();
      this.ctx.arc(px, py, dot.size, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    }

    // 2. Anticipation Glows
    const loomPos = this.waypoints.loom || [26, 38];
    const lx = (loomPos[0] / 100) * this.width;
    const ly = (loomPos[1] / 100) * this.height;

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'screen';
    const loomRadius = this.anticipation.loomSwirlHigh ? 24 : 16;
    const loomColor = this.anticipation.loomAmberPity
      ? 'rgba(245, 158, 11, 0.5)'
      : 'rgba(56, 189, 248, 0.4)';
    this.ctx.fillStyle = loomColor;
    this.ctx.beginPath();
    this.ctx.arc(lx, ly, loomRadius, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.restore();

    if (this.beaconFlash > 0) {
      const sp = (this.layout && this.layout.spire && this.layout.spire.anchor) || this.waypoints.spire || [50, 50];
      const sx = (sp[0] / 100) * this.width;
      const sy = (sp[1] / 100) * this.height;
      this.ctx.save();
      this.ctx.globalCompositeOperation = 'screen';
      this.ctx.globalAlpha = this.beaconFlash * 0.8;
      this.ctx.fillStyle = this.beaconFlashColor;
      this.ctx.beginPath();
      this.ctx.arc(sx, sy, 30 + (1 - this.beaconFlash) * 40, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    }

    // 3. Birds
    for (const b of this.birds) {
      const bx = (b.x / 100) * this.width;
      const by = (b.y / 100) * this.height;
      const flap = Math.sin(b.wingPhase) * 3;

      this.ctx.save();
      this.ctx.strokeStyle = 'rgba(226, 232, 240, 0.6)';
      this.ctx.lineWidth = 1.5;
      this.ctx.beginPath();
      this.ctx.moveTo(bx - 4, by + flap);
      this.ctx.lineTo(bx, by);
      this.ctx.lineTo(bx + 4, by + flap);
      this.ctx.stroke();
      this.ctx.restore();
    }

    // 4. Particles
    for (const p of this.particles) {
      const px = (p.x / 100) * this.width;
      const py = (p.y / 100) * this.height;

      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, p.life);
      this.ctx.fillStyle = p.color;
      this.ctx.beginPath();
      this.ctx.arc(px, py, p.radius, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    }

    // 5. Agents
    for (const agent of this.agents) {
      const ax = (agent.x / 100) * this.width;
      const ay = (agent.y / 100) * this.height;
      const bob = Math.sin(agent.bobPhase || 0) * 2;

      this.ctx.save();

      // Shadow
      this.ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      this.ctx.beginPath();
      this.ctx.ellipse(ax, ay + 4, 5, 2.5, 0, 0, Math.PI * 2);
      this.ctx.fill();

      // Cloak
      this.ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      this.ctx.beginPath();
      this.ctx.arc(ax, ay - 4 + bob, 4.5, Math.PI, 0, false);
      this.ctx.lineTo(ax + 4.5, ay + 3 + bob);
      this.ctx.lineTo(ax - 4.5, ay + 3 + bob);
      this.ctx.closePath();
      this.ctx.fill();

      // Hood
      this.ctx.fillStyle = agent.color || ROLE_COLORS.default;
      this.ctx.beginPath();
      this.ctx.arc(ax, ay - 6 + bob, 3, 0, Math.PI * 2);
      this.ctx.fill();

      this.ctx.restore();
    }

    // 6. Skiff
    if (this.skiff.active) {
      const landingPos = this.waypoints.landing || [50, 25];
      const sx = (landingPos[0] / 100) * this.width;
      const sy = ((landingPos[1] - (this.skiff.t * 15)) / 100) * this.height;

      this.ctx.save();
      this.ctx.fillStyle = '#e5b849';
      this.ctx.beginPath();
      this.ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    }
  }

  // ─── Event Handlers ─────────────────────────────────────────────────────────

  onHeroAcquired() {
    const loomPos = this.waypoints.loom || [26, 38];
    this.agents.push({
      id: `arrival_${Date.now()}`,
      name: 'New Echo Arrival',
      role: 'weaver',
      color: ROLE_COLORS.weaver,
      x: loomPos[0],
      y: loomPos[1],
      progress: 0,
      bobPhase: 0,
      kind: 'arrival'
    });
  }

  onHeroLeveledUp() {
    const hallsPos = this.waypoints.halls || [74, 38];
    this.spawnBurst(hallsPos[0], hallsPos[1], '#e5b849', 14);
  }

  onHeroAscended() {
    const hallsPos = this.waypoints.halls || [74, 38];
    this.spawnBurst(hallsPos[0], hallsPos[1], '#e5b849', 26);
  }

  onEquipmentEnhanced() {
    const forgePos = this.waypoints.starforge || [78, 72];
    this.spawnBurst(forgePos[0], forgePos[1], '#f59e0b', 18);
  }

  onExpeditionStarted() {
    this.skiff.active = true;
    this.skiff.t = 0;
  }

  onExpeditionCompleted() {
    const landingPos = this.waypoints.landing || [50, 25];
    this.spawnBurst(landingPos[0], landingPos[1], '#38bdf8', 22);
  }

  onIdleClaimed() {
    const gardensPos = this.waypoints.gardens || [50, 82];
    this.spawnBurst(gardensPos[0], gardensPos[1], '#10b981', 18);
  }

  // ─── Particle Burst ─────────────────────────────────────────────────────────

  spawnBurst(pctX, pctY, color, count) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 2.5;
      this.particles.push({
        x: pctX,
        y: pctY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.8 + Math.random() * 0.4,
        decay: 1.2,
        color,
        radius: 2 + Math.random() * 2
      });
    }
  }

  // ─── Disposal ───────────────────────────────────────────────────────────────

  dispose() {
    this.stop();
    this.unbindEvents();
    this.canvas = null;
    this.ctx = null;
    this.agents = [];
    this.particles = [];
    this.flowDots = [];
    this.birds = [];
  }
}