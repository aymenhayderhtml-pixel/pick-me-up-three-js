import { App } from '@/app/App.js';
import { logger } from '@/utils/logger.js';


let appInstance = null;

// Global Uncaught Exception Handling
window.addEventListener('error', (event) => {
  logger.error('Uncaught Exception:', event.error || event.message);
});

window.addEventListener('unhandledrejection', (event) => {
  logger.error('Unhandled Promise Rejection:', event.reason);
});

// Bootstrapping App when DOM is ready
window.addEventListener('DOMContentLoaded', () => {
  try {
    appInstance = new App();
    appInstance.boot();
  } catch (err) {
    logger.error('Critical failure during application bootstrap:', err);
  }
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
