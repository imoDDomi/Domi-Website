import * as THREE from './vendor/three.module.min.js';
import { bay } from './motion.js';

// All three enclosures use the same display scale. Dimensions below are
// millimetres. Each tower faces local +X with its window towards +Z.
const mm = 0.004;
const deck = 0.955;
export const enclosures = {
  unraid: { width: 600, height: 635, depth: 600, x: bay.armX + 60 * mm, z: -0.44, angle: 0 },
  truenas: { width: 230, height: 381, depth: 386, x: 27.27, z: 0.08, angle: -0.86 },
  desktop: { width: 232, height: 463, depth: 450, x: 29.25, z: 0.08, angle: -0.82 },
};

// A small repeating perforation pattern keeps the filter readable at close
// range without a mesh per hole. Mipmaps filter it in the wider line shots.
function grille(pattern, disposables) {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = Math.floor(y / 8);
      const dx = (x + (row % 2) * 4) % 8 - 3.5;
      const dy = y % 8 - 3.5;
      const band = (row + Math.floor(x / 8)) % 16;
      const stripe = pattern && (band < 2 || (band === 4 && (row >> 2) % 2));
      const tone = dx * dx + dy * dy < 10 ? 13 : stripe ? 121 : pattern ? 59 : 52;
      const offset = (y * size + x) * 4;
      pixels[offset] = tone;
      pixels[offset + 1] = tone + 3;
      pixels[offset + 2] = tone + 6;
      pixels[offset + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(pattern ? 2 : 1, 4);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  map.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  disposables.push(map, material);
  return material;
}

export function createHardware(parent, M, group, box, cyl, disposables) {
  const metal = grille(false, disposables);
  const filter = grille(true, disposables);
  const glass = new THREE.MeshBasicMaterial({
    color: 0x8dabca, opacity: 0.13, transparent: true, depthWrite: false,
  });
  disposables.push(glass);

  const part = (p, x, y, z) => group(p, x * mm, y * mm, z * mm);
  const block = (p, w, h, d, material, x, y, z, bevel = 0) =>
    box(p, w * mm, h * mm, d * mm, material, x * mm, y * mm, z * mm, bevel * mm, material !== glass);
  const disc = (p, r, h, material, x, y, z, axis = 'z', segments = 16) =>
    cyl(p, r * mm, r * mm, h * mm, material, x * mm, y * mm, z * mm, axis, segments, false);
  function mount(key) {
    const { x, z, angle } = enclosures[key];
    const unit = group(parent, x, deck, z);
    unit.name = key;
    unit.rotation.y = angle;
    return unit;
  }

  // The door rotates about its right edge, leaving the full rack aperture
  // free. Rails follow the 12U hole pattern on 465 mm centres.
  const rack = mount('unraid');
  const { width, height, depth } = enclosures.unraid;
  const half = width / 2, mid = height / 2;
  const unit = 44.45;
  block(rack, width, height, 12, M.charcoal, 0, mid, -294);
  for (const sign of [-1, 1]) {
    block(rack, width, 31, depth, M.charcoal, 0, mid + sign * (mid - 15.5), 0, 4);
    block(rack, 14, height - 62, depth - 17, M.charcoal, sign * (half - 7), mid, -8.5);
    block(rack, 35, height - 62, 18, M.charcoal, sign * 282, mid, 272);
    block(rack, 18, 12 * unit, 12, M.gunmetal, sign * 232.5, mid, 204);
    for (let i = 0; i < 12; i++) {
      if (i >= 4 && i < 8) continue;
      for (const offset of [-15.875, 0, 15.875])
        block(rack, 8, 8, 1, M.polymer, sign * 232.5, mid + (i - 5.5) * unit + offset, 210.5);
    }
    for (let k = -1; k <= 1; k++) {
      block(rack, 380, 3, 1, M.polymer, 0, mid + sign * 304 + k * 6, 300.5);
      block(rack, 1, 4, 244, M.polymer, sign * 300, height - 74 + k * 9, -32);
    }
    block(rack, 440, 4 * unit, 4, metal, 0, mid + sign * 4 * unit, 154);
  }

  // Four occupied positions in an eight-bay 4U chassis. The fourth sled
  // belongs to the robot and moves into the open position in this mesh.
  const chassis = part(rack, 0, mid, (bay.armZ - enclosures.unraid.z) / mm + 82.5);
  chassis.name = '4U chassis';
  block(chassis, 438, 175, 270, M.gunmetal, 0, 0, -297);
  for (const sign of [-1, 1]) {
    block(chassis, 483, 9, 168, M.charcoal, 0, sign * 84, -84);
    block(chassis, 26, 176, 12, M.charcoal, sign * 228, 0, -6);
    block(chassis, 92, 163, 165, M.charcoal, sign * 167, 0, -83);
    block(chassis, 76, 134, 2, metal, sign * 168, 0, 0);
    block(chassis, 7, 127, 12, M.gunmetal, sign * 223, 0, 20, 3);
    for (const y of [-61, 61]) {
      block(chassis, 8, 8, 24, M.gunmetal, sign * 223, y, 9);
      disc(chassis, 3, 3, M.aluminum, sign * 234, y, 0);
    }
    for (let i = 0; i < 4; i++) {
      const x = sign * 60, y = (i - 1.5) * 37.5;
      if (sign === -1 && i === 1) continue;
      block(chassis, 110, 30, 157, M.charcoal, x, y, -78.5);
      block(chassis, 60, 20, 20, i < 2 ? M.gunmetal : metal, x, y, 10, 2);
      block(chassis, 6, 4, 2, i < 2 ? M.ledGreen : M.ledOff, x + 45, y, 1);
    }
  }
  for (let i = -2; i <= 2; i++) block(chassis, 235, 4, 160, M.gunmetal, 0, i * 37.5, -81);
  const door = part(rack, 279, mid, 291);
  door.name = 'Rack door';
  block(door, 510, 523, 4, glass, -279, 0, 0);
  for (const sign of [-1, 1]) {
    block(door, 556, 25, 16, M.charcoal, -279, sign * 271, 0, 3);
    block(door, 26, 518, 16, M.charcoal, -279 + sign * 265, 0, 0, 3);
    // Both pinstripes sit on the moving frame, just inside the glazing bead.
    block(door, 5, 514, 1, M.actuator, -279 + sign * 255, 0, 8.5);
    disc(door, 6, 40, M.gunmetal, 0, sign * 224, 0, 'y');
  }
  block(door, 31, 85, 12, M.charcoal, -524, 0, 5, 5);
  disc(door, 9, 5, M.aluminum, -524, 15, 13);
  block(door, 3, 10, 1, M.polymer, -524, 15, 16);

  // The two smart-home radios are shown as unbranded accessories.
  disc(rack, 37, 12, M.enamel, -190, height + 6, 36, 'y', 32);
  disc(rack, 16, 117, M.enamel, -190, height + 70, 36, 'y', 28);
  disc(rack, 16.3, 3, M.gunmetal, -190, height + 19, 36, 'y', 28);
  block(rack, 72, 72, 42, M.enamel, -81, height + 36, 36, 8);
  for (const x of [-9, 0, 9]) disc(rack, 1.8, 1, M.ledGreen, -81 + x, height + 49, 57);

  function fan(p, x, y, z, diameter, axis) {
    const hub = part(p, x, y, z);
    if (axis === 'x') hub.rotation.y = diameter !== 135 && x > 0 ? -Math.PI / 2 : Math.PI / 2;
    if (axis === 'y') hub.rotation.x = Math.PI / 2;
    const r = diameter / 2;
    // Square frames and corner fixings on the case fans.
    if (diameter !== 135) {
      block(hub, diameter, diameter, 18, M.charcoal, 0, 0, -4, 6);
      for (const i of [-1, 1]) {
        for (const j of [-1, 1]) disc(hub, 3, 3, M.gunmetal, i * (r - 7), j * (r - 7), 6);
      }
    }
    disc(hub, r, 18, M.charcoal, 0, 0, 0, 'z', 32);
    disc(hub, r * 0.91, 20, M.polymer, 0, 0, 0, 'z', 32);
    for (let i = 0; i < 9; i++) {
      const a = i * Math.PI * 2 / 9;
      const blade = block(hub, r * 0.31, r * 0.64, 3, M.gunmetal, Math.sin(a) * r * 0.54, Math.cos(a) * r * 0.54, 11);
      blade.rotation.z = 0.37 - a;
    }
    disc(hub, r * 0.28, 8, M.charcoal, 0, 0, 13);
  }

  function tower(key, color) {
    const unit = mount(key);
    const { width, height, depth } = enclosures[key];
    const w = width / 2, d = depth / 2, feet = key === 'desktop' ? 20 : 10;
    const h = height - feet, mid = h / 2 + feet;
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        block(unit, 46, feet, 27, M.charcoal, side * (d - 41), feet / 2, end * (w - 29), 4);
        disc(unit, 4, 3, M.gunmetal, side * (d - 24), mid + end * (h / 2 - 24), w - 1);
      }
      block(unit, depth - 8, 10, width, color, 0, mid + side * (h / 2 - 5), 0, 4);
      block(unit, 10, h - 18, width - 8, color, side * (d - 9), mid, 0);
      block(unit, 9, h - 21, 3, M.charcoal, side * (d - 17), mid, w - 4);
      block(unit, depth - 29, 9, 3, M.charcoal, 0, mid + side * (h / 2 - 14), w - 4);
    }
    block(unit, depth - 24, h - 20, 9, color, 0, mid, -w + 5);
    block(unit, depth - 28, h - 20, 3, glass, 0, mid, w - 3);
    return unit;
  }

  // Short Q500L with patterned magnetic dust filters and side I/O.
  const nas = tower('truenas', M.charcoal);
  block(nas, 4, 361, 220, filter, 191, 196, 0, 3);
  block(nas, 376, 2, 220, filter, 0, 382, 0);
  block(nas, 23, 164, 8, M.charcoal, 166, 196, 111, 4);
  disc(nas, 6, 2, M.gunmetal, 166, 245, 115);
  disc(nas, 3, 3, M.ledGreen, 166, 245, 115);
  for (const y of [168, 191]) {
    block(nas, 6, 14, 2, M.polymer, 166, y, 115);
    block(nas, 2, 11, 2, M.gunmetal, 165, y, 116);
  }
  block(nas, 352, 338, 5, M.charcoal, 0, 193, -80);
  block(nas, 170, 170, 12, M.polymer, -87, 205, -71);
  block(nas, 134, 8, 18, M.gunmetal, -94, 139, -56);
  for (const x of [-149, -136, -123, -110]) disc(nas, 4, 14, M.aluminum, x, 156, -58);
  for (let i = 0; i < 10; i++) block(nas, 5, 74, 34, M.gunmetal, -138 + i * 8, 208, -46);
  for (const x of [-48, -36]) block(nas, 6, 72, 19, M.charcoal, x, 193, -51);
  fan(nas, -166, 290, 1, 120, 'x');
  // Front power supply bracket and a two-drive cage on the lower tray.
  block(nas, 86, 145, 150, M.charcoal, 133, 285, 0, 5);
  block(nas, 71, 107, 2, metal, 133, 285, 76);
  for (const x of [105, 121, 137]) {
    block(nas, 7, 90, 8, M.polymer, x, 170, -31);
    block(nas, 7, 8, 56, M.polymer, x, 125, -54);
  }
  for (const x of [10, 124]) block(nas, 12, 86, 110, M.charcoal, x, 63, 23, 3);
  for (const y of [49, 86]) {
    block(nas, 147, 26, 102, M.gunmetal, 68, y, 23, 3);
    block(nas, 136, 15, 104, M.charcoal, 68, y, 24);
    for (const x of [10, 124]) disc(nas, 3, 2, M.aluminum, x, y, 79);
    block(nas, 48, 7, 11, M.polymer, -29, y, 19);
    block(nas, 7, 7, 105, M.polymer, -53, y, -28);
  }

  // White 500DX with a split mesh intake, twin light strips and a window.
  const pc = tower('desktop', M.enamel);
  block(pc, 7, 438, 228, M.enamel, 221, 241, 0, 4);
  block(pc, 319, 2, 161, metal, -17, 464, 0);
  for (const sign of [-1, 1]) {
    block(pc, 3, 406, 86, metal, 224, 241, sign * 57);
    block(pc, 3, 405, 4, M.fanLight, 224.5, 241, sign * 8);
    block(pc, 404, 5, 6, M.enamel, 0, 41, sign * 109);
  }
  disc(pc, 7, 2, M.gunmetal, 181, 463, 0, 'y');
  for (const z of [-32, -19, 20, 37]) block(pc, 7, 2, 10, M.charcoal, 181, 463, z);
  block(pc, 402, 89, 209, M.enamel, -4, 75, 4, 4);
  block(pc, 344, 2, 126, metal, -10, 120, -9);
  block(pc, 381, 3, 3, M.fanLight, 0, 439, 89);
  block(pc, 398, 330, 4, M.enamel, 0, 284, -91);
  block(pc, 244, 305, 10, M.charcoal, -81, 278, -84);
  for (const x of [-172, -66]) block(pc, 37, 22, 38, M.gunmetal, x, 412, -58);
  const memory = part(pc, 4, 323, -58);
  memory.name = 'Desktop memory';
  for (const x of [0, 10, 20, 30]) {
    const dimm = part(memory, x, 0, 0);
    block(dimm, 7, 134, 39, M.polymer, 0, 0, 0);
    block(dimm, 5, 126, 4, M.fanLight, 0, 0, 21);
  }
  // Keep the entire dual-tower assembly, including the front fan hub,
  // behind the first DIMM. All distances are local to the CPU socket.
  const cooler = part(pc, -98, 323, 5);
  cooler.name = 'Desktop CPU cooler';
  for (const x of [-34, 34]) {
    block(cooler, 38, 141, 168, M.charcoal, x, 0, 0, 4);
    for (let y = -56; y < 65; y += 11) block(cooler, 35, 2, 3, M.gunmetal, x, y, 85);
    fan(cooler, x + 31, 0, 2, 135, 'x');
  }
  block(cooler, 139, 142, 10, M.polymer, 0, 0, 89, 6);
  for (const side of [-1, 1]) {
    block(cooler, 120, 3, 2, M.fanLight, 0, side * 60, 95);
    block(cooler, 3, 119, 2, M.fanLight, side * 60, 0, 95);
  }
  block(pc, 314, 54, 131, M.gunmetal, -42, 197, -7, 4);
  block(pc, 301, 38, 6, M.charcoal, -42, 197, 60);
  for (let x = 17; x < 97; x += 6) block(pc, 3, 22, 6, M.gunmetal, x, 197, 63);
  block(pc, 108, 4, 5, M.fanLight, -102, 202, 63);
  for (const x of [37, 45, 53, 65, 73, 81]) block(pc, 6, 51, 4, M.polymer, x, 145, 53);
  fan(pc, -198, 350, 8, 140, 'x');
  fan(pc, 111, 440, 7, 140, 'y');
  fan(pc, 198, 257, 13, 140, 'x');

  return {
    door,
    views: {
      unraid: { pos: [23.84, 3.6, 5.9], look: [24.84, 2.45, 0.05], fov: 40 },
      truenas: { pos: [27.17, 3.01, 4.65], look: [27.27, 1.8, 0.1], fov: 35 },
      desktop: { pos: [28.62, 2.97, 5.1], look: [29.22, 1.93, 0.1], fov: 35 },
    },
  };
}
