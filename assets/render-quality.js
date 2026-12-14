// Allocate in physical pixels. A portrait phone can use its full display
// density without paying the cost of a desktop-sized drawing buffer.
export function pixelRatios(width, height, dpr, msaa, maxSize = 8192) {
  const area = width * height;
  const limit = Math.min(maxSize / Math.max(width, height), Math.sqrt(8294400 / area));
  const native = Math.min(dpr, limit);
  const minimum = Math.min(
    native,
    Math.sqrt(1700000 / area),
    Math.max(Math.min(0.7 * dpr, 1), Math.min(1.5, Math.sqrt(340000 / area))),
  );
  return {
    minimum,
    native,
    // At rest use the spare time to supersample fine edges and lettering.
    still: Math.min(limit, Math.max(dpr, msaa ? 1.5 : 2)),
  };
}

// Frame times are in seconds. Use different windows for lowering and raising
// the resolution to avoid cycling on displays close to the device's limit.
export function createFrameBudget() {
  let index = 0,
    slow = 0,
    fast = 0;
  const steps = [1, 0.85, 0.7, 0.59, 0.5, 0.42, 0.35, 0.29, 0.24];
  return {
    reset() {
      index = slow = fast = 0;
    },
    sample(seconds, ratios) {
      if (!(seconds > 0)) return;
      // At very high resolutions even a single frame can take hundreds
      // of milliseconds. Require at least two before reducing quality.
      slow = seconds > 0.125 ? slow + 3 : seconds > 1 / 47 ? slow + 1 : Math.max(0, slow - 1);
      fast = seconds < 1 / 54 ? fast + 1 : Math.max(0, fast - 4);
      if (slow >= 6) {
        if (index < steps.length - 1 && ratios.native * steps[index] > ratios.minimum) index++;
        slow = fast = 0;
      } else if (fast >= 60 && index > 0) {
        index--;
        slow = fast = 0;
      }
    },
    ratio({ minimum, native }) {
      return Math.max(minimum, native * steps[index]);
    },
  };
}
