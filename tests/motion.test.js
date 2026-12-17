import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../assets/vendor/three.module.min.js';
import { createHomelab } from '../assets/homelab-3d.js';
import {
  armAngles, beds, createMotion, drivePosition, limits, pitch, robot, slotX, smooth, travel,
} from '../assets/motion.js';

const close = (x, y) => Math.abs(x - y) < 1e-8;
const request = (station, i = 0, level = 5) => ({ station, project: i, milestone: i, skill: i, level });
function loads(state) {
  return [state.intro, ...state.pallets, ...state.records, state.gauge, state.tray];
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
  const route = ['home', 'projects', 'about', 'skills', 'homelab', 'contact', 'about', 'projects'];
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
    assert.ok(s.x >= beds.infeed - 1e-8 && s.x <= beds.handoff + 1e-8);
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

test('all six joints move smoothly and the rendered gripper stays aligned through both transfers', () => {
  // Exercise the real Three.js hierarchy without a WebGL context or decorative meshes.
  const scene = new THREE.Scene();
  const lab = createHomelab(scene, {}, () => new THREE.Object3D(), () => {}, []);
  const tool = scene.getObjectByName('Drive gripper');
  const axes = ['y', 'x', 'x', 'z', 'x', 'z'].map((axis, i) => ({
    joint: scene.getObjectByName('Homelab A' + (i + 1)), axis,
  }));
  const m = createMotion(1, 1, 4);
  const dt = 1 / 120;
  for (const loadDrive of [true, false]) {
    m.select({ ...request('homelab'), loadDrive });
    const ranges = axes.map(() => ({ min: Infinity, max: -Infinity, velocity: 0 }));
    for (let frame = 0; frame < 21 / dt; frame++) {
      const state = m.advance(dt);
      lab.update(state);
      for (const [i, { joint, axis }] of axes.entries()) {
        const q = joint.rotation[axis];
        const r = ranges[i];
        const velocity = (q - (r.previous ?? q)) / dt;
        assert.ok(Math.abs(velocity) < Math.PI, joint.name + ' speed');
        assert.ok(Math.abs(velocity - r.velocity) / dt < 4 * Math.PI, joint.name + ' acceleration');
        r.min = Math.min(r.min, q);
        r.max = Math.max(r.max, q);
        r.previous = q;
        r.velocity = velocity;
      }
      if (state.armClock !== 0) {
        assert.equal(state.fingers, 0);
        assert.ok(state.armZ >= 1.25);
        continue;
      }
      const tip = tool.localToWorld(new THREE.Vector3(0, -robot.rise, -robot.reach));
      const orientation = tool.getWorldQuaternion(new THREE.Quaternion());
      assert.ok(close(Math.abs(orientation.w), 1), 'gripper stays level and faces the rack');
      assert.ok(close(tip.x, state.armX) && close(tip.y, state.armY) && close(tip.z, state.armZ));
    }
    ranges.forEach(({ min, max }, i) => assert.ok(max - min > 0.1, 'A' + (i + 1) + ' must rotate'));
    assert.ok(close(m.state.armClock, -Math.PI / 4));
  }
});

test('the arm reaches both seats, keeps the drive level and never shares the gantry grip', () => {
  const m = createMotion(1, 1, 4);
  const { x, y, z, upper, lower, rise, reach } = robot;
  const dt = 1 / 120;
  let prev = drivePosition(m.state);
  const velocities = { armX: 0, armY: 0, armZ: 0, armClock: 0 };
  for (const loadDrive of [true, false]) {
    m.select({ ...request('homelab'), loadDrive });
    const phases = new Set();
    for (let i = 0; i < 30 / dt; i++) {
      const before = { ...m.state };
      const s = m.advance(dt);
      const { base, shoulder, elbow } = armAngles(s);
      // Check the wrist centre from forward kinematics.
      const r = upper * Math.cos(shoulder) + lower * Math.cos(shoulder + elbow);
      assert.ok(close(x + Math.sin(base) * r, s.armX));
      assert.ok(close(y + upper * Math.sin(shoulder) + lower * Math.sin(shoulder + elbow) - rise, s.armY));
      assert.ok(close(z + Math.cos(base) * r - reach, s.armZ));
      if (s.fingers > 0) {
        assert.equal(s.armClock, 0);
        assert.equal(s.held, null);
        assert.equal(s.y, travel);
        assert.equal(s.tray.x, beds.handoff);
      }
      const drive = drivePosition(s);
      assert.ok(Math.hypot(...drive.map((p, i) => p - prev[i])) < 5.1 * dt);
      // One time step can straddle the end of the swing and the next linear stroke.
      if (s.fingers === 1 && !close(drive[0], prev[0])) assert.ok(close(Math.max(drive[2], prev[2]), 1.65));
      if (s.phase === 'Inserting') {
        assert.equal(drive[0], beds.rack);
        assert.equal(drive[1], 2.08);
      }
      for (const axis of Object.keys(velocities)) {
        const v = (s[axis] - before[axis]) / dt;
        const [speed, acceleration] = limits[axis];
        assert.ok(Math.abs(v) <= speed + 0.001);
        assert.ok(Math.abs(v - velocities[axis]) / dt <= acceleration + 0.001);
        velocities[axis] = v;
      }
      prev = drive;
      phases.add(s.phase);
    }
    assert.equal(m.state.phase, loadDrive ? 'Installed' : 'Unloaded');
    assert.equal(m.state.installed, loadDrive);
    assert.equal(m.state.tray.x, loadDrive ? beds.handoff : beds.tray);
    assert.equal(m.state.fingers, 0);
    for (const phase of ['Turning', 'Gripping drive', 'Extracting', 'Releasing drive']) assert.ok(phases.has(phase));
  }
});

test('leaving during the handoff preserves the drive for a later visit', () => {
  for (const t of [6.9, 8, 10.1, 12.5, 15, 17]) {
    const m = createMotion(1, 1, 4);
    m.select(request('homelab'));
    m.advance(t);
    m.select(request('contact'));
    m.advance(24);
    assert.equal(m.state.phase, 'Online');
    assert.equal(m.state.held, null);
    assert.equal(m.state.fingers, 0);
    m.select(request('homelab'));
    m.advance(25);
    assert.deepEqual(drivePosition(m.state), [beds.rack, 2.08, 0.12]);
  }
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
