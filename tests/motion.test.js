import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotion, smooth, slotX, travel, limits, beds, pitch } from '../assets/motion.js';

const close = (x, y) => Math.abs(x - y) < 1e-8;
const request = (station, i = 0, level = 5) => ({ station, project: i, milestone: i, skill: i, level });
function loads(state) {
  return [state.intro, ...state.pallets, ...state.records, state.gauge];
}

test('quintic interpolation starts and ends at rest', () => {
  assert.equal(smooth(0), 0);
  assert.equal(smooth(1), 1);
  assert.ok(close(smooth(0.0001), 0));
  assert.ok(close(smooth(0.9999), 1));
});

test('pick and place uses both buffers and opens the CNC hatch before entry', () => {
  const m = createMotion(5, 5, 5);
  for (const index of [1, 3, 2, 4, 0]) {
    const phases = new Set();
    m.select(request('projects', index));
    for (let i = 0; i < 2200; i++) {
      const s = m.advance(0.01);
      if (s.x === beds.cnc && s.y < travel) assert.equal(s.hatch, 1);
      if (s.hatch > 0 && s.hatch < 1) assert.equal(s.y, travel);
      if (s.held && s.x === beds.inspection) assert.equal(s.clamp, 0);
      if (s.station === 'projects') phases.add(s.phase);
    }
    const p = m.state.pallets.find((c) => c.x === beds.inspection);
    assert.equal(p.index, index);
    assert.equal(m.state.phase, 'Clamped');
    assert.equal(m.state.hatch, 0);
    for (const action of [
      'Unclamping',
      'Gripping',
      'Lifting',
      'Transfer',
      'Placing',
      'Releasing',
      'Inspecting',
    ])
      assert.ok(phases.has(action), action);
  }
});

test('career carriers roll without scaling, stop before capture and remain on the deck', () => {
  const m = createMotion(1, 7, 5);
  for (const index of [0, 6, 2, 1, 5, 4, 0]) {
    m.select(request('about', index));
    let last = m.state.belt;
    for (let i = 0; i < 1300; i++) {
      const s = m.advance(0.01);
      if (last !== s.belt && s.phase === 'Indexing') {
        assert.equal(s.stops, 0);
        assert.equal(s.held, null);
        assert.equal(s.y, travel);
      }
      last = s.belt;
      for (const [j, c] of s.records.entries()) {
        assert.ok(close(c.x, beds.career + (j - 1) * pitch + s.belt));
        assert.ok(Math.abs(c.x - beds.career) + 0.62 <= 3.6);
      }
    }
    assert.equal(m.state.phase, 'Presenting');
    assert.equal(m.state.held.index, index);
    assert.equal(m.state.held.x, beds.career);
  }
});

test('all stations keep a rigid grip, bounded speeds and clearance during abrupt navigation', () => {
  const m = createMotion(5, 5, 5);
  const dt = 1 / 240,
    phases = new Set(),
    velocities = { x: 0, y: 0, belt: 0 };
  let previous = { ...m.state },
    prevLoads = loads(m.state).map((c) => ({ ...c }));
  const route = ['home', 'projects', 'about', 'skills', 'contact', 'skills', 'about', 'projects'];
  let seed = 1234;
  const next = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  for (let step = 0; step < 72000; step++) {
    if (step % 4200 === 0 && step < 33600) m.select(request(route[step / 4200], next(5), 1 + next(5)));
    if (step >= 33600 && step % 141 === 0) m.select(request(route[next(route.length)], next(5), 1 + next(5)));
    const s = m.advance(dt);
    phases.add(s.phase);
    assert.ok(s.x >= beds.infeed - 1e-8 && s.x <= slotX(5) + 1e-8);
    assert.ok(s.y <= travel + 1e-8 && s.y >= 2.19 - 1e-8);
    assert.ok(s.open >= 0 && s.open <= 1);
    if (s.held) {
      assert.equal(s.open, 0);
      assert.equal(s.x, s.held.x);
      assert.ok(close(s.y, s.held.y + s.held.offset));
    }
    for (const axis of ['x', 'y', 'belt']) {
      const v = (s[axis] - previous[axis]) / dt;
      const [maxV, maxA] = limits[axis];
      assert.ok(Math.abs(v) <= maxV + 0.001, axis + ' velocity');
      assert.ok(Math.abs(v - velocities[axis]) / dt <= maxA + 0.001, axis + ' acceleration');
      if (axis === 'x' && Math.abs(v) > 0.0001) {
        assert.ok(close(previous.y, travel) || close(s.y, travel));
        if (s.held) assert.ok(s.held.y - 0.56 > 3.025);
      }
      velocities[axis] = v;
    }
    const parts = loads(s);
    for (const [i, p] of parts.entries()) {
      if (p !== s.held) assert.equal(p.y, p.seat);
      assert.ok(Math.abs(prevLoads[i].x - p.x) < limits.x[0] * dt + 0.001);
      assert.ok(Math.abs(prevLoads[i].y - p.y) < limits.y[0] * dt + 0.001);
      for (const other of parts.slice(i + 1)) {
        if (Math.abs(p.y - other.y) < 1.22) assert.ok(Math.abs(p.x - other.x) > 1.24);
      }
    }
    prevLoads = parts.map((p) => ({ ...p }));
    previous = { ...s };
  }
  for (const phase of ['Indexing', 'Presenting', 'Transfer', 'Clamped', 'Measured', 'Online'])
    assert.ok(phases.has(phase), phase);
});

test('irregular rendering and rapid retargeting converge at the final selected level', () => {
  const m = createMotion(5, 5, 5);
  for (const level of [1, 5, 2, 3, 4, 1]) {
    for (let i = 0; i < 420; i++) {
      if (i === 0) m.select(request('skills', 2, 1));
      if (i === 23) m.select(request('skills', 3, 5));
      if (i === 46) m.select(request('skills', 4, level));
      m.advance([0.016, 0.031, 0.061, 0.052][i % 4]);
    }
    assert.equal(m.state.gauge.x, slotX(level));
    assert.equal(m.state.gauge.index, 4);
    assert.equal(m.state.phase, 'Measured');
    assert.equal(m.state.held, null);
  }
});
