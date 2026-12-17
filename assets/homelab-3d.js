import * as THREE from './vendor/three.module.min.js';
import { armAngles, beds, drivePosition, robot } from './motion.js';

// Same units, materials, shadows and geometry cache as the rest of the line.
export function createHomelab(scene, M, box, cyl, disposables) {
  function group(parent, x = 0, y = 0, z = 0) {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  }
  const cell = group(scene);
  const bench = group(cell, 23.93, 0, 0.18);
  box(bench, 9.84, 0.16, 2.48, M.polymer, 0, 0.08, 0);
  box(bench, 10.02, 0.67, 2.65, M.machineTrim, 0, 0.49, 0);
  box(bench, 10.1, 0.13, 2.72, M.granite, 0, 0.89, 0);
  box(bench, 10.04, 0.026, 0.04, M.ledGreen, 0, 0.81, 1.335, 0, false);
  for (let i = -2; i <= 2; i++) {
    box(bench, 1.96, 0.55, 0.035, M.steelDark, i * 1.99, 0.47, 1.33, 0.012);
    box(bench, 0.28, 0.035, 0.045, M.polymer, i * 1.99, 0.68, 1.35, 0);
  }

  // Two locating beds for the same carrier. Its flange matches the main jaws.
  for (const x of [beds.tray, beds.handoff]) {
    box(cell, 1.49, 0.085, 1.24, M.aluminum, x, 0.9975, 0.45, 0.016);
    for (const sign of [-1, 1]) {
      box(cell, 0.07, 0.15, 0.84, M.machineTrim, x + sign * 0.65, 1.11, 0.45, 0.01);
      box(cell, 0.045, 0.025, 0.15, M.ledGreen, x + sign * 0.65, 1.19, 0.75, 0);
    }
  }
  const cradle = group(scene);
  box(cradle, 1.18, 0.08, 1.03, M.aluminum, 0, -0.52, 0, 0.016);
  box(cradle, 0.65, 0.02, 0.86, M.steelDark, 0, -0.47, 0, 0);
  for (const side of [-1, 1]) {
    box(cradle, 0.105, 0.88, 0.24, M.steelDark, side * 0.49, -0.04, 0, 0.016);
    box(cradle, 0.025, 0.47, 0.02, M.ledGreenSoft, side * 0.49, -0.04, 0.12, 0);
  }
  box(cradle, 1.09, 0.1, 0.27, M.steelDark, 0, 0.45, 0, 0.012);
  box(cradle, 0.84, 0.12, 0.14, M.steelDark, 0, 0.56, 0);
  box(cradle, 1.16, 0.12, 0.16, M.aluminum, 0, 0.68, 0, 0.014);

  const drive = group(scene);
  box(drive, 0.64, 0.2, 0.82, M.polymer, 0, -0.01, 0);
  box(drive, 0.6, 0.043, 0.77, M.chrome, 0, 0.092, 0, 0.015);
  cyl(drive, 0.21, 0.21, 0.012, M.aluminum, 0, 0.117, -0.1, 'y', 28);
  cyl(drive, 0.08, 0.08, 0.012, M.chrome, 0, 0.123, -0.1);
  box(drive, 0.66, 0.23, 0.06, M.machineBody, 0, 0, 0.408, 0.02);
  box(drive, 0.24, 0.1, 0.081, M.aluminum, 0, 0, 0.477, 0.01);
  const led = box(drive, 0.065, 0.036, 0.018, M.ledOff, 0.25, 0, 0.443, 0, false);

  // The six rotary axes form one chain. Jaw travel is a separate actuator.
  const base = group(cell, robot.x, 0, robot.z);
  box(base, 1.08, 0.11, 1.06, M.steelDark, 0, 1.01, 0);
  cyl(base, 0.385, 0.46, 0.56, M.machineTrim, 0, 1.34, 0, 'y', 24);
  cyl(base, 0.43, 0.43, 0.07, M.aluminum, 0, 1.61, 0, 'y', 24);
  const turret = group(base, 0, robot.y);
  cyl(turret, 0.33, 0.41, 0.19, M.actuator, 0, -0.5, 0, 'y', 24);
  box(turret, 0.5, 0.48, 0.39, M.actuator, 0, -0.22, 0, 0.07);
  function pivot(node, radius, length) {
    cyl(node, radius, radius, length, M.actuator, 0, 0, 0, 'x', 24);
    for (const sign of [-1, 1]) {
      cyl(node, radius * 0.81, radius * 0.81, 0.052, M.machineTrim, sign * length / 2, 0, 0, 'x', 24);
      cyl(node, radius * 0.38, radius * 0.38, 0.018, M.aluminum, sign * (length / 2 + 0.029), 0, 0, 'x');
    }
  }
  function link(parent, offset, length, width) {
    const node = group(parent, 0, 0, offset);
    box(node, width, width, length, M.actuator, 0, 0, length / 2, 0.065);
    box(node, width + 0.012, width * 0.46, length * 0.62, M.actuator, 0, 0, length / 2, 0.03);
    cyl(node, 0.034, 0.034, length, M.polymer, 0, width * 0.54, length / 2, 'z', 10);
    for (const k of [0.26, 0.75]) {
      box(node, 0.11, 0.092, 0.055, M.steelDark, 0, width / 2, k * length, 0.01);
    }
    pivot(node, width * 0.78, width * 1.52);
    return node;
  }
  const shoulder = link(turret, 0, robot.upper, 0.36);
  const split = robot.lower * 0.52;
  const elbow = link(shoulder, robot.upper, split, 0.31);
  const forearm = group(elbow, 0, 0, split);
  const length = robot.lower - split;
  cyl(elbow, 0.21, 0.21, 0.095, M.machineTrim, 0, 0, split - 0.035, 'z', 24);
  cyl(forearm, 0.19, 0.19, 0.044, M.aluminum, 0, 0, 0.034, 'z', 24);
  cyl(forearm, 0.15, 0.186, length - 0.1, M.actuator, 0, 0, length / 2, 'z', 24);
  // The raised cover makes the forearm rotation visible from the aisle.
  box(forearm, 0.12, 0.065, length * 0.63, M.machineTrim, 0, 0.155, length / 2, 0.02);
  const wrist = group(forearm, 0, 0, length);
  pivot(wrist, 0.178, 0.36);
  cyl(wrist, 0.138, 0.153, 0.14, M.machineTrim, 0, 0, 0.157, 'z', 24);
  const flange = group(wrist);
  cyl(flange, 0.151, 0.151, 0.065, M.aluminum, 0, 0, 0.259, 'z', 24);
  cyl(flange, 0.114, 0.13, 0.12, M.steelDark, 0, 0, 0.35, 'z', 24);
  box(flange, 0.05, 0.024, 0.063, M.actuator, 0, 0.15, 0.259, 0.005);
  const tool = group(flange);
  tool.rotation.x = -robot.flangeAngle;
  tool.name = 'Drive gripper';
  const axes = [turret, shoulder, elbow, forearm, wrist, flange];
  axes.forEach((joint, i) => { joint.name = 'Homelab A' + (i + 1); });
  box(tool, 0.44, 0.15, 0.18, M.machineTrim, 0, -robot.rise, -0.2, 0.025);
  const fingers = [-1, 1].map(() => {
    const part = group(tool, 0, -robot.rise, 0);
    box(part, 0.057, 0.094, 0.18, M.chrome, 0, 0, -0.356, 0.01);
    return part;
  });

  // Rack rails flank open bays. Keep the centre bay hollow for the real sled.
  const rack = group(cell, beds.rack, 0.955, -0.26);
  box(rack, 1.64, 3.52, 0.12, M.polymer, 0, 1.76, -0.77);
  for (const s of [-1, 1]) {
    box(rack, 0.09, 3.52, 1.64, M.steelDark, s * 0.78, 1.76, 0);
    box(rack, 0.065, 3.43, 0.08, M.aluminum, s * 0.722, 1.76, 0.778, 0.01);
    for (let i = 0; i < 21; i++)
      box(rack, 0.028, 0.045, 0.01, M.polymer, s * 0.722, 0.16 + i * 0.16, 0.818, 0, false);
  }
  for (const y of [0.07, 3.45]) box(rack, 1.64, 0.14, 1.68, M.machineTrim, 0, y, 0);
  for (const y of [0.27, 0.55, 0.83, 1.42, 1.7]) {
    box(rack, 1.36, 0.255, 1.37, M.machineBody, 0, y, 0, 0.012);
    for (const s of [-1, 1]) {
      box(rack, 0.632, 0.176, 0.06, M.machineTrim, s * 0.335, y, 0.7, 0.016);
      box(rack, 0.34, 0.046, 0.07, M.steelDark, s * 0.335, y, 0.736, 0);
      box(rack, 0.041, 0.034, 0.016, M.ledGreen, s * 0.335 + 0.245, y, 0.74, 0);
    }
  }
  for (const s of [-1, 1])
    box(rack, 0.316, 0.293, 1.37, M.steelDark, s * 0.522, 1.125, 0, 0.01);
  box(rack, 1.34, 0.05, 1.37, M.aluminum, 0, 0.99, 0, 0.01);
  box(rack, 1.35, 1.5, 1.32, M.polymer, 0, 2.61, 0);
  for (const y of [2.28, 2.79, 3.09]) {
    box(rack, 1.36, 0.24, 0.08, M.robotBody, 0, y, 0.68, 0.01);
    for (let i = 0; i < 12; i++) {
      const x = (i - 5.5) * 0.106;
      box(rack, 0.08, 0.084, 0.03, M.polymer, x, y, 0.725, 0, false);
      if (i % 3 !== 2) box(rack, 0.032, 0.019, 0.018, M.ledGreen, x + 0.018, y + 0.068, 0.724, 0, false);
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.106;
    const cable = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 2.79, 0.74),
      new THREE.Vector3(x, 2.74, 0.96),
      new THREE.Vector3(x + 0.12, 2.38, 0.99),
      new THREE.Vector3(x + 0.212, 2.28, 0.74),
    ]);
    const tube = new THREE.TubeGeometry(cable, 10, 0.021, 5);
    disposables.push(tube);
    rack.add(new THREE.Mesh(tube, i % 2 ? M.ledGreenSoft : M.aluminum));
  }

  // An understated mesh front on the mid-tower and a glass-sided desktop.
  const mid = group(cell, 26.04, 0.965, 0.14);
  mid.rotation.y = -0.24;
  box(mid, 0.94, 1.76, 1.42, M.steelDark, 0, 0.88, 0, 0.046);
  box(mid, 0.84, 1.63, 0.05, M.polymer, 0, 0.88, 0.71);
  for (const y of [1.32, 1.46, 1.6]) {
    box(mid, 0.75, 0.104, 0.043, M.machineBody, 0, y, 0.744, 0.01);
    box(mid, 0.04, 0.027, 0.021, M.ledGreen, 0.305, y, 0.766, 0);
  }
  for (const y of [0.39, 0.925]) {
    cyl(mid, 0.25, 0.25, 0.028, M.robotBody, 0, y, 0.74, 'z', 28);
    cyl(mid, 0.213, 0.213, 0.03, M.steelDark, 0, y, 0.745, 'z', 28);
  }
  for (let i = -7; i <= 7; i++)
    box(mid, 0.024, 1.09, 0.02, M.machineTrim, i * 0.047, 0.66, 0.772, 0, false);

  const pc = group(cell, 27.86, 0.965, 0.08);
  pc.rotation.y = -1.02;
  box(pc, 1.85, 2.35, 0.09, M.steelDark, 0, 1.175, -0.49);
  box(pc, 0.08, 2.34, 1.04, M.steelDark, -0.88, 1.175, 0);
  box(pc, 0.09, 2.35, 1.04, M.polymer, 0.88, 1.175, 0);
  box(pc, 1.86, 0.11, 1.06, M.machineTrim, 0, 2.32, 0);
  box(pc, 1.86, 0.41, 1.06, M.machineTrim, 0, 0.205, 0);
  box(pc, 1.82, 0.028, 0.035, M.fanLight, 0, 0.4, 0.517, 0, false);
  box(pc, 1.78, 1.85, 0.02, M.glass, 0, 1.34, 0.51, 0, false);
  box(pc, 1.47, 0.27, 0.74, M.robotBody, -0.08, 0.91, -0.04);
  box(pc, 1.31, 0.12, 0.03, M.steelDark, -0.08, 0.91, 0.34, 0);
  box(pc, 0.73, 0.021, 0.02, M.fanLight, -0.29, 0.91, 0.362, 0, false);
  for (let i = 0; i < 7; i++)
    box(pc, 0.024, 0.072, 0.024, M.aluminum, 0.17 + i * 0.053, 0.91, 0.363, 0, false);
  for (const x of [-0.62, -0.29, 0.04, 0.37]) {
    cyl(pc, 0.016, 0.016, 0.26, M.aluminum, x, 0.61, 0.12, 'y', 8, false);
  }
  for (const x of [0.16, 0.27, 0.38, 0.49]) {
    box(pc, 0.072, 0.84, 0.23, M.aluminum, x, 1.61, -0.305, 0.008);
    box(pc, 0.037, 0.78, 0.023, M.ledGreen, x, 1.61, -0.183, 0, false);
  }
  function fan(parent, x, y, z, axis) {
    const hub = group(parent, x, y, z);
    if (axis === 'x') hub.rotation.y = Math.PI / 2;
    cyl(hub, 0.327, 0.327, 0.055, M.fanLight, 0, 0, 0, 'z', 36, false);
    cyl(hub, 0.291, 0.291, 0.058, M.steelDark, 0, 0, 0.01, 'z', 36);
    for (let i = 0; i < 7; i++) {
      const a = i * Math.PI * 2 / 7;
      const blade = box(hub, 0.086, 0.18, 0.02, M.robotBody, Math.sin(a) * 0.16, Math.cos(a) * 0.16, 0.05, 0.01, false);
      blade.rotation.z = 0.38 - a;
    }
    cyl(hub, 0.088, 0.088, 0.04, M.fanLight, 0, 0, 0.071, 'z', 20, false);
  }
  for (const y of [0.44, 1.17, 1.9]) fan(pc, 0.94, y, 0, 'x');
  fan(pc, -0.37, 1.65, -0.12, 'z');

  const joints = [cradle, drive, ...axes];
  return {
    moving: [...joints, ...fingers, led],
    batches: [cell, ...joints],
    update(s) {
      cradle.position.set(s.tray.x, s.tray.y, 0.45);
      drive.position.set(...drivePosition(s));
      led.material = s.installed && s.fingers < 1 ? M.ledGreen : M.ledOff;
      const angles = armAngles(s);
      turret.rotation.y = angles.base;
      shoulder.rotation.x = -angles.shoulder;
      elbow.rotation.x = -angles.elbow;
      forearm.rotation.z = angles.forearmRoll;
      wrist.rotation.x = angles.wristBend;
      flange.rotation.z = angles.toolRoll;
      fingers[1].position.x = 0.1485 + (1 - s.fingers) * 0.034;
      fingers[0].position.x = -fingers[1].position.x;
    },
  };
}
