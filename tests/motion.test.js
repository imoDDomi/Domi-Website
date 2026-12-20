import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../assets/vendor/three.module.min.js';
import { createHomelab } from '../assets/homelab-3d.js';
import { enclosures } from '../assets/homelab-hardware.js';
import {
  armAngles, bay, beds, createMotion, drivePosition, limits, pitch, robot, slotX, smooth, travel,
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

test('all three cabinets share a scale and the 4U opening matches the drive path', () => {
  const scene = new THREE.Scene();
  const box = (parent, w, h, d, material, x, y, z) => {
    const shape = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    shape.position.set(x, y, z);
    parent.add(shape);
    return shape;
  };
  const cyl = (parent, top, bottom, h, material, x, y, z, axis = 'y', segments = 16) => {
    const shape = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, h, segments));
    shape.position.set(x, y, z);
    if (axis === 'x') shape.rotation.z = Math.PI / 2;
    if (axis === 'z') shape.rotation.x = Math.PI / 2;
    parent.add(shape);
    return shape;
  };
  const lab = createHomelab(scene, {}, box, cyl, []);
  const m = createMotion(1, 1, 4);
  lab.update(m.state);
  scene.updateMatrixWorld();
  const bounds = Object.keys(enclosures).map((name) => {
    const unit = scene.getObjectByName(name);
    const size = new THREE.Box3().setFromObject(unit);
    assert.ok(Math.abs(size.min.y - 0.955) < 1e-6);
    const { width, height, depth } = enclosures[name];
    if (name !== 'unraid') {
      // Check the external case dimensions before rotation. Allow 5 mm for
      // feet, exposed screws, switches and the thickness of the front trim.
      const local = unit.clone();
      local.rotation.y = 0;
      const dims = new THREE.Box3().setFromObject(local).getSize(new THREE.Vector3()).divideScalar(0.004);
      assert.ok(Math.abs(dims.x - depth) <= 5 && Math.abs(dims.y - height) <= 5 && Math.abs(dims.z - width) <= 5);
      if (name === 'desktop') {
        const dimms = local.getObjectByName('Desktop memory');
        const cooler = new THREE.Box3().setFromObject(local.getObjectByName('Desktop CPU cooler'), true);
        const ram = new THREE.Box3().setFromObject(dimms, true);
        assert.equal(dimms.children.length, 4);
        assert.ok((ram.min.x - cooler.max.x) / 0.004 > 10, 'front CPU fan clears all four DIMMs by over 10 mm');
      }
    } else {
      assert.ok(Math.abs((size.max.x - size.min.x) / 0.004 - width) < 2);
    }
    return size;
  });
  assert.ok(bounds[0].max.x < bounds[1].min.x && bounds[1].max.x < bounds[2].min.x);
  assert.ok(bounds[2].max.x < 30.52);
  const chassis = scene.getObjectByName('4U chassis');
  const slot = chassis.localToWorld(new THREE.Vector3(-0.24, -0.075, -0.33));
  assert.ok(close(slot.x, bay.armX) && close(slot.y, bay.armY) && close(slot.z, bay.armZ));
  const door = scene.getObjectByName('Rack door');
  // The elbow passes close to the left upright and the cabinet roof.
  // Test actual rotating meshes as well as the gripper's centre line.
  const rim = scene.getObjectByName('unraid').children.filter((part) => part.isMesh)
    .map((part) => new THREE.Box3().setFromObject(part, true));
  const links = [];
  scene.getObjectByName('Homelab A2').traverse((part) => {
    if (part.isMesh) links.push(part);
  });
  const moving = new THREE.Box3();
  m.select(request('homelab'));
  for (let frame = 0; frame < 24 * 60; frame++) {
    const s = m.advance(1 / 60);
    lab.update(s);
    assert.equal(door.rotation.y, s.rackDoor);
    if (s.armX > robot.x) {
      scene.getObjectByName('Homelab A1').updateMatrixWorld(true);
      for (const part of links) {
        moving.setFromObject(part, true);
        assert.ok(!rim.some((edge) => edge.intersectsBox(moving)), 'arm clears the cabinet during ' + s.phase);
      }
    }
    if (s.fingers === 1) {
      const openDoor = new THREE.Box3().setFromObject(door);
      assert.ok(openDoor.min.x > bay.armX + 0.22);
      assert.ok(openDoor.max.x < bounds[1].min.x);
    }
  }
  assert.equal(door.rotation.y, 0);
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
    for (let frame = 0; frame < 24 / dt; frame++) {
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
  const velocities = { armX: 0, armY: 0, armZ: 0, armClock: 0, rackDoor: 0 };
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
        assert.equal(s.rackDoor, Math.PI / 2);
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
        assert.equal(drive[1], bay.armY);
      }
      if (s.rackDoor > 0 && s.rackDoor < Math.PI / 2) {
        assert.equal(s.armClock, -Math.PI / 4);
        assert.equal(s.fingers, 0);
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
    assert.equal(m.state.rackDoor, 0);
    for (const phase of ['Opening rack', 'Turning', 'Gripping drive', 'Extracting', 'Releasing drive', 'Closing rack'])
      assert.ok(phases.has(phase));
  }
});

test('leaving during the handoff preserves the drive for a later visit', () => {
  for (const t of [6.9, 8, 10.1, 11.4, 12.5, 15, 17, 20.1]) {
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
    assert.deepEqual(drivePosition(m.state), [bay.armX, bay.armY, bay.armZ]);
    assert.equal(m.state.rackDoor, 0);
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
