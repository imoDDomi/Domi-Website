import test from 'node:test';
import assert from 'node:assert/strict';
import { pixelRatios, createFrameBudget } from '../assets/render-quality.js';

test('keep native density up to UHD and supersample at rest within the buffer limit', () => {
  assert.equal(pixelRatios(390, 267, 3, true).native, 3);
  assert.equal(pixelRatios(1920, 1080, 2, true).native, 2);
  assert.equal(pixelRatios(3840, 2160, 1, true).still, 1);
  assert.equal(pixelRatios(1366, 768, 1, false).still, 2);
  for (const [w, h] of [
    [3840, 2160],
    [7680, 4320],
    [1400, 900],
    [9000, 400],
    [390, 270],
  ]) {
    for (const density of [1, 1.25, 2, 3]) {
      const { native, minimum, still } = pixelRatios(w, h, density, true, 4096);
      assert.ok(minimum <= native && native <= still);
      assert.ok(still * w <= 4096 && still * h <= 4096);
      assert.ok(still * still * w * h <= 8294401);
    }
  }
});

test('one slow frame does not lower quality and sustained headroom recovers it', () => {
  const b = createFrameBudget(),
    ratios = pixelRatios(1366, 768, 1, false);
  const tick = (n, dt) => {
    for (let i = 0; i < n; i++) b.sample(dt, ratios);
  };
  tick(1, 0.15);
  tick(30, 1 / 60);
  assert.equal(b.ratio(ratios), ratios.native);
  tick(30, 1 / 30);
  assert.equal(b.ratio(ratios), ratios.minimum);
  tick(5, 1 / 120);
  assert.equal(b.ratio(ratios), ratios.minimum);
  tick(180, 1 / 60);
  assert.equal(b.ratio(ratios), ratios.native);
});

test('the full line and isolated foreground have independent frame budgets', () => {
  const full = createFrameBudget(),
    foreground = createFrameBudget();
  const ratios = pixelRatios(1920, 1080, 2, true);
  for (let i = 0; i < 60; i++) {
    full.sample(1 / 24, ratios);
    foreground.sample(1 / 90, ratios);
  }
  assert.equal(foreground.ratio(ratios), 2);
  assert.equal(full.ratio(ratios), ratios.minimum);
  assert.equal(ratios.still, 2);
  full.reset();
  assert.equal(full.ratio(ratios), 2);
  full.sample(0.31, ratios);
  assert.equal(full.ratio(ratios), 2);
  full.sample(0.32, ratios);
  assert.ok(full.ratio(ratios) < 2);
});
