import { logger } from '@/utils/logger.js';

export const PresentationTimings = Object.freeze({
  T_PUSH_IN: 1200,
  T_MOOD_XFADE: 600,
  T_TIDE: 210000,
  T_FLARE_MIN: 45000,
  T_FLARE_MAX: 90000,
  T_CAM_PAN_SLOW: 15000,
  T_REVEAL_FAINT: 700,
  T_REVEAL_GLEAMING: 800,
  T_REVEAL_RADIANT: 1000,
  T_REVEAL_ASTRAL: 1200,
  T_REVEAL_MYTHIC: 1500,
  T_ANTICIPATION: 1200,
  T_FADE_OUT: 150,
  T_COUNTUP: 600,
  T_STAGGER_ROW: 120,
  T_HOVER: 140,
  T_PRESS: 100
});

export function assertTimingParity() {
  if (typeof document === 'undefined') return;

  const style = getComputedStyle(document.documentElement);
  const cssMoodXfade = parseFloat(style.getPropertyValue('--dur-mood-xfade') || '600');
  const cssPushIn = parseFloat(style.getPropertyValue('--dur-push-in') || '1200');
  const cssAnticipation = parseFloat(style.getPropertyValue('--dur-anticipation') || '1200');

  if (cssMoodXfade !== PresentationTimings.T_MOOD_XFADE || cssPushIn !== PresentationTimings.T_PUSH_IN || cssAnticipation !== PresentationTimings.T_ANTICIPATION) {
    logger.warn(`PresentationTimings Drift Warning: CSS/JS timing mismatch! (CSS mood: ${cssMoodXfade}ms, JS: ${PresentationTimings.T_MOOD_XFADE}ms)`);
  } else {
    logger.info('PresentationTimings: CSS/JS timing parity verified successfully.');
  }
}
