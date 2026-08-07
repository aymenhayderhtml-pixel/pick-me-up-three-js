import { AppConfig } from '@/config/AppConfig.js';


export class Clock {
  constructor() {
    this.startTime = 0;
    this.previousTime = 0;
    this.elapsedTime = 0;
    this.deltaTime = 0;
    this.paused = false;
    this.running = false;
  }

  start() {
    const now = performance.now();
    this.startTime = now;
    this.previousTime = now;
    this.elapsedTime = 0;
    this.deltaTime = 0;
    this.paused = false;
    this.running = true;
  }

  pause() {
    this.paused = true;
  }

  resume() {
    if (this.paused) {
      this.previousTime = performance.now();
      this.paused = false;
    }
  }

  update(currentTime = performance.now()) {
    if (!this.running || this.paused) {
      this.deltaTime = 0;
      return 0;
    }

    const rawDelta = (currentTime - this.previousTime) / 1000;
    // Clamp delta to prevent massive jumps after tab focus recovery
    this.deltaTime = Math.min(rawDelta, AppConfig.MAX_DELTA_TIME);
    this.previousTime = currentTime;
    this.elapsedTime += this.deltaTime;

    return this.deltaTime;
  }

  getDelta() {
    return this.deltaTime;
  }

  getElapsedTime() {
    return this.elapsedTime;
  }

  isPaused() {
    return this.paused;
  }

  dispose() {
    this.running = false;
    this.paused = false;
  }
}
