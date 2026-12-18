import * as THREE from './vendor/three.module.min.js';
import { createHardware } from './homelab-hardware.js';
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
  const bench = group(cell, 24.7, 0, -0.115);
  box(bench, 11.42, 0.16, 3.08, M.polymer, 0, 0.08, 0);
  box(bench, 11.56, 0.67, 3.24, M.machineTrim, 0, 0.49, 0);
  box(bench, 11.64, 0.13, 3.31, M.granite, 0, 0.89, 0);
  box(bench, 11.58, 0.026, 0.04, M.ledGreen, 0, 0.81, 1.63, 0, false);
  for (let i = 0; i < 6; i++) {
    box(bench, 1.89, 0.55, 0.035, M.steelDark, (i - 2.5) * 1.92, 0.47, 1.625, 0.012);
    box(bench, 0.28, 0.035, 0.045, M.polymer, (i - 2.5) * 1.92, 0.68, 1.645, 0);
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
  box(cradle, 0.49, 0.07, 0.7, M.steelDark, 0, -0.445, 0, 0);
  for (const side of [-1, 1]) {
    box(cradle, 0.105, 0.88, 0.24, M.steelDark, side * 0.49, -0.04, 0, 0.016);
    box(cradle, 0.025, 0.47, 0.02, M.ledGreenSoft, side * 0.49, -0.04, 0.12, 0);
  }
  box(cradle, 1.09, 0.1, 0.27, M.steelDark, 0, 0.45, 0, 0.012);
  box(cradle, 0.84, 0.12, 0.14, M.steelDark, 0, 0.56, 0);
  box(cradle, 1.16, 0.12, 0.16, M.aluminum, 0, 0.68, 0, 0.014);

  const drive = group(scene);
  box(drive, 0.406, 0.09, 0.59, M.polymer, 0, -0.015, 0, 0.012);
  box(drive, 0.4, 0.021, 0.58, M.chrome, 0, 0.04, 0, 0.008);
  cyl(drive, 0.15, 0.15, 0.008, M.aluminum, 0, 0.053, -0.085, 'y', 24);
  cyl(drive, 0.049, 0.049, 0.009, M.chrome, 0, 0.059, -0.085);
  box(drive, 0.44, 0.12, 0.04, M.charcoal, 0, 0, 0.31, 0.008);
  box(drive, 0.24, 0.08, 0.081, M.gunmetal, 0, 0, 0.37, 0.01);
  const led = box(drive, 0.025, 0.017, 0.012, M.ledOff, 0.18, 0, 0.334, 0, false);

  // The six rotary axes form one chain. Jaw travel is a separate actuator.
  const base = group(cell, robot.x, 0, robot.z);
  box(base, 1.08, 0.11, 0.98, M.steelDark, 0, 1.01, 0);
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
  // Keep the elbow past the cabinet rim while the jaw tips close on the
  // sled handle, 0.37 units forward of the centre of the drive.
  box(tool, 0.21, 0.14, 0.19, M.steelDark, 0, -robot.rise, -0.23, 0.02);
  box(tool, 0.44, 0.15, 0.18, M.machineTrim, 0, -robot.rise, 0.605 - robot.reach, 0.025);
  const fingers = [-1, 1].map(() => {
    const part = group(tool, 0, -robot.rise, 0);
    box(part, 0.057, 0.094, 0.18, M.chrome, 0, 0, 0.449 - robot.reach, 0.01);
    return part;
  });

  const { door, views } = createHardware(cell, M, group, box, cyl, disposables);
  const joints = [cradle, drive, ...axes, door];
  return {
    views,
    moving: [...joints, ...fingers, led],
    batches: [cell, ...joints],
    update(s) {
      door.rotation.y = s.rackDoor;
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
