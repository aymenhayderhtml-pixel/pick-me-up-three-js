export function mulberry32(seed) {
  let s = seed >>> 0;
  return function() {
    let t = (s += 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 8), t | 14);
    return ((t ^ (t >>> 10)) >>> 0) / 4294967296;
  };
}
