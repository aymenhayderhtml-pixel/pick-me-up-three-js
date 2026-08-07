import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';


export class ResizeManager {
  constructor(eventBus, container) {
    this.eventBus = eventBus;
    this.container = container || document.body;
    this.width = 0;
    this.height = 0;
    this.aspectRatio = 1;
    this.pixelRatio = 1;

    this.onWindowResize = this.onWindowResize.bind(this);
    this.init();
  }

  init() {
    this.updateDimensions();
    window.addEventListener('resize', this.onWindowResize, { passive: true });
    logger.debug('ResizeManager initialized.');
  }

  updateDimensions() {
    this.width = this.container.clientWidth || window.innerWidth;
    this.height = this.container.clientHeight || window.innerHeight;
    this.aspectRatio = this.height > 0 ? this.width / this.height : 1;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, AppConfig.PIXEL_RATIO_LIMIT);
  }

  onWindowResize() {
    this.updateDimensions();
    this.eventBus.emit(EventNames.WINDOW_RESIZE, {
      width: this.width,
      height: this.height,
      aspectRatio: this.aspectRatio,
      pixelRatio: this.pixelRatio
    });
  }

  getViewportState() {
    return {
      width: this.width,
      height: this.height,
      aspectRatio: this.aspectRatio,
      pixelRatio: this.pixelRatio
    };
  }

  dispose() {
    window.removeEventListener('resize', this.onWindowResize);
    logger.debug('ResizeManager disposed.');
  }
}
