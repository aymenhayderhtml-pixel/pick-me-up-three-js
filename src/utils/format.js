/**
 * Utility function to format counts with correct singular/plural strings.
 * e.g., formatCount(1, 'Echo', 'Echoes') -> "1 Echo"
 * e.g., formatCount(12, 'Echo', 'Echoes') -> "12 Echoes"
 */
export function formatCount(count, singular, plural = null) {
  const n = typeof count === 'number' ? count : 0;
  const p = plural || `${singular}s`;
  return `${n} ${n === 1 ? singular : p}`;
}
