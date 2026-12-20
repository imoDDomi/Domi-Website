import * as THREE from './vendor/three.module.min.js';
import { beds } from './motion.js';

/** Self-contained chamfered/beveled industrial box geometry */
export function createRoundedBox(width = 1, height = 1, depth = 1, segments = 2, radius = 0.04) {
  const segs = Math.max(1, segments);
  const r = Math.min(width / 2.2, height / 2.2, depth / 2.2, radius);
  const grid = segs * 2 + 1;
  const geo = new THREE.BoxGeometry(1, 1, 1, grid, grid, grid);

  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const half = new THREE.Vector3(width, height, depth).multiplyScalar(0.5).subScalar(r);
  const step = 0.5 / grid;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.copy(v);
    n.x -= Math.sign(n.x) * step;
    n.y -= Math.sign(n.y) * step;
    n.z -= Math.sign(n.z) * step;
    n.normalize();

    pos.setXYZ(
      i,
      half.x * Math.sign(v.x) + n.x * r,
      half.y * Math.sign(v.y) + n.y * r,
      half.z * Math.sign(v.z) + n.z * r,
    );
    norm.setXYZ(i, n.x, n.y, n.z);
  }
  pos.needsUpdate = true;
  norm.needsUpdate = true;
  return geo;
}

/** Shared geometry cache to minimize GPU memory & draw overhead */
export function createGeometryCache(isMobile = false, economy = false) {
  const map = new Map();
  const boxSegs = 1;
  // A bevel narrower than one projected pixel costs 96 extra triangles.
  // Keep the bevels on structural shapes, including the main beam and CNC.
  const bevelThreshold = economy ? 0.025 : 0.014;

  return {
    box(w, h, d, r = 0.035) {
      const key = `b:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${r.toFixed(3)}`;
      if (!map.has(key))
        map.set(
          key,
          r < bevelThreshold ? new THREE.BoxGeometry(w, h, d) : createRoundedBox(w, h, d, boxSegs, r),
        );
      return map.get(key);
    },
    cyl(rt, rb, h, segs = 16) {
      const s = economy && Math.max(rt, rb) <= 0.07 ? 10 : isMobile ? Math.min(segs, 12) : segs;
      const key = `c:${rt.toFixed(3)}:${rb.toFixed(3)}:${h.toFixed(3)}:${s}`;
      if (!map.has(key)) map.set(key, new THREE.CylinderGeometry(rt, rb, h, s));
      return map.get(key);
    },
    plane(w, h) {
      const key = `p:${w.toFixed(3)}:${h.toFixed(3)}`;
      if (!map.has(key)) map.set(key, new THREE.PlaneGeometry(w, h));
      return map.get(key);
    },
    rawBox(w, h, d) {
      const key = `rb:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}`;
      if (!map.has(key)) map.set(key, new THREE.BoxGeometry(w, h, d));
      return map.get(key);
    },
    dispose() {
      for (const g of map.values()) g.dispose();
      map.clear();
    },
  };
}

/**
 * Bake Industrial High-Bay Factory Studio IBL Environment via PMREMGenerator.
 * Long overhead LED strips create crisp elongated metallic reflections across brushed aluminum & glass.
 */
export function createFactoryEnvironment(renderer, isLight = false) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(isLight ? 0xe0e9f1 : 0x090d0b);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const wallMat = new THREE.MeshBasicMaterial({
    color: isLight ? 0xd3dce6 : 0x101613,
    side: THREE.BackSide,
  });
  const hall = new THREE.Mesh(boxGeo, wallMat);
  hall.scale.set(56, 24, 36);
  hall.position.set(0, 8, 0);
  envScene.add(hall);

  function addLightPanel(w, h, d, x, y, z, colorHex, intensity) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
    });
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    envScene.add(mesh);
  }

  const keyInt = isLight ? 5.2 : 8.4;
  addLightPanel(42, 0.25, 2.2, 2, 15.0, 4.5, 0xf6fbf8, keyInt);
  addLightPanel(42, 0.25, 1.8, 2, 15.0, -3.5, 0xdceee4, keyInt * 0.9);
  addLightPanel(34, 0.25, 1.4, 2, 12.2, 10.8, 0xffffff, keyInt * 0.85);

  addLightPanel(0.4, 6.8, 22, -25, 7.8, 1, 0xb6ddf2, isLight ? 3.5 : 3.6);
  addLightPanel(0.4, 5.2, 18, 25, 6.2, 2, isLight ? 0xf0f6ff : 0xffe4c4, 2.8);
  addLightPanel(28, 0.4, 0.5, 2, 5.0, -12, isLight ? 0x56b9a2 : 0x00ed0c, isLight ? 0.6 : 2.2);
  addLightPanel(36, 5.4, 0.3, 2, 3.8, 16.0, isLight ? 0xf6faff : 0x56695e, isLight ? 2.6 : 2.9);

  const pmrem = new THREE.PMREMGenerator(renderer);

  const rt = pmrem.fromScene(envScene, 0.035);

  envScene.traverse((obj) => {
    if (obj.isMesh && obj.material) obj.material.dispose();
  });
  boxGeo.dispose();
  pmrem.dispose();
  return rt;
}

/** Directional brushed anodized aluminum canvas textures */
function createBrushedAluminumTextures() {
  const w = 512;
  const h = 256;
  const aCan = document.createElement('canvas');
  aCan.width = w;
  aCan.height = h;
  const aCtx = aCan.getContext('2d');

  const rCan = document.createElement('canvas');
  rCan.width = w;
  rCan.height = h;
  const rCtx = rCan.getContext('2d');

  aCtx.fillStyle = '#98a49c';
  aCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#4c4c4c';
  rCtx.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y++) {
    const tone = Math.sin(y * 1.7) * 7 + (Math.random() - 0.5) * 15;
    const baseA = 152 + tone;
    aCtx.fillStyle = `rgb(${baseA | 0}, ${(baseA + 3) | 0}, ${(baseA + 1) | 0})`;
    aCtx.fillRect(0, y, w, 1);

    const baseR = 62 + (Math.random() - 0.5) * 32;
    rCtx.fillStyle = `rgb(${baseR | 0}, ${baseR | 0}, ${baseR | 0})`;
    rCtx.fillRect(0, y, w, 1);
  }

  aCtx.fillStyle = 'rgba(0,0,0,0.09)';
  aCtx.fillRect(0, h * 0.24, w, 3);
  aCtx.fillRect(0, h * 0.76, w, 3);

  const map = new THREE.CanvasTexture(aCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughMap = new THREE.CanvasTexture(rCan);
  roughMap.wrapS = roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.anisotropy = 4;
  return { map, roughMap };
}

/** Fine stippled industrial powder-coat texture */
function createPowderCoatTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 112 + ((Math.random() * 32) | 0);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

/** Polished epoxy factory floor with clear category bay markings (1 station = 1 category) */
function createEpoxyFloorTextures(isLight, economy) {
  const w = 2048;
  const h = 1024;
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = w;
  mapCanvas.height = h;
  const ctx = mapCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = economy ? 1 : w;
  roughCanvas.height = economy ? 1 : h;
  const rCtx = roughCanvas.getContext('2d');

  ctx.fillStyle = isLight ? '#b4c1cc' : '#151a18';
  ctx.fillRect(0, 0, w, h);
  rCtx.fillStyle = isLight ? '#5e5e5e' : '#444444';
  rCtx.fillRect(0, 0, w, h);

  for (let i = 0; i < (economy ? 48 : 380); i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const rad = 32 + Math.random() * 135;
    const g = ctx.createRadialGradient(x, y, 4, x, y, rad);
    const bright = Math.random() > 0.5;
    g.addColorStop(
      0,
      isLight
        ? bright
          ? 'rgba(255,255,255,0.06)'
          : 'rgba(23,43,65,0.04)'
        : bright
          ? 'rgba(180,210,190,0.032)'
          : 'rgba(0,0,0,0.09)',
    );
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();

    if (economy) continue;
    const rg = rCtx.createRadialGradient(x, y, 4, x, y, rad);
    const glossVal = bright ? 42 : 98;
    rg.addColorStop(0, `rgba(${glossVal},${glossVal},${glossVal},0.34)`);
    rg.addColorStop(1, 'transparent');
    rCtx.fillStyle = rg;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Concrete expansion joints
  ctx.strokeStyle = isLight ? 'rgba(41,63,82,0.19)' : 'rgba(0,0,0,0.46)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= w; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Floor covers X in [-36, +36] (72m), Z in [-18, +18] (36m)
  const toU = (x) => ((x + 36) / 72) * w;
  const toV = (z) => ((z + 18) / 36) * h;

  const zoneX1 = toU(-18.2);
  const zoneX2 = toU(31.1);
  const zoneZ1 = toV(-3.4);
  const zoneZ2 = toV(2.85);

  ctx.fillStyle = isLight ? 'rgba(29,52,68,0.08)' : 'rgba(6,10,8,0.34)';
  ctx.fillRect(zoneX1, zoneZ1, zoneX2 - zoneX1, zoneZ2 - zoneZ1);

  // Bake contact shadows into the floor for daylight and the vertex-lit
  // path. This adds no per-frame texture reads.
  if (economy || isLight) {
    function pool(x, z, radius, depth, color) {
      ctx.save();
      ctx.translate(toU(x), toV(z));
      ctx.scale((radius * w) / 72, (depth * h) / 36);
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      gradient.addColorStop(0, color);
      gradient.addColorStop(0.55, color);
      gradient.addColorStop(1, 'transparent');
      ctx.fillStyle = gradient;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    if (!isLight) {
      pool(beds.inspection, 0.45, 4.8, 3.2, 'rgba(0,115,31,.46)');
      pool(beds.skills, 0.45, 5.2, 3.6, 'rgba(0,155,37,.62)');
      pool(beds.homelab, 0.45, 7.1, 3.7, 'rgba(0,140,37,.50)');
    }
    for (const [x, rx, depth] of [
      [beds.cnc, 3.8, 2.4],
      [beds.inspection, 2.9, 1.8],
      [beds.career, 5.2, 1.1],
      [beds.skills, 4.2, 1.8],
      [beds.homelab, 6.8, 2.35],
    ]) {
      pool(x, 0.38, rx, depth, isLight ? 'rgba(12,31,46,.48)' : 'rgba(0,0,0,.73)');
    }
  }

  ctx.strokeStyle = isLight ? 'rgba(0, 121, 78, 0.85)' : 'rgba(0, 237, 12, 0.42)';
  ctx.lineWidth = 4;
  ctx.strokeRect(zoneX1, zoneZ1, zoneX2 - zoneX1, zoneZ2 - zoneZ1);

  ctx.strokeStyle = isLight ? 'rgba(31, 59, 81, 0.24)' : 'rgba(154, 174, 158, 0.14)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(zoneX1, toV(4.25));
  ctx.lineTo(zoneX2, toV(4.25));
  ctx.stroke();
  ctx.setLineDash([]);

  const map = new THREE.CanvasTexture(mapCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughMap = new THREE.CanvasTexture(roughCanvas);
  roughMap.anisotropy = 4;
  return { map, roughMap };
}

// Keep lettering independent of the 72 m floor texture and its reflections.
// One 256-pixel row per station, drawn in a single pass in both render modes.
export function createFloorMarkings(isLight) {
  const stations = [
    [beds.infeed, 'INTRO', 4.1],
    [1.2, 'PROJECTS', 5.2],
    [beds.career, 'CAREER', 4.5],
    [beds.skills, 'SKILLS', 4.1],
    [beds.homelab, 'HOMELAB', 5],
  ];
  const atlas = document.createElement('canvas');
  atlas.width = 1024;
  atlas.height = stations.length * 256;
  const row = atlas.height / stations.length;
  const map = new THREE.CanvasTexture(atlas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;

  function setTheme(light) {
    const ctx = atlas.getContext('2d');
    ctx.font = '900 202px sans-serif';
    ctx.textBaseline = 'middle';
    stations.forEach(([, label], i) => {
      const y = i * row;
      ctx.fillStyle = light ? '#f8fcff' : '#091710';
      ctx.fillRect(6, y + 6, 1012, row - 12);
      ctx.fillStyle = light ? '#00794e' : '#68ff77';
      ctx.fillText('0' + (i + 1), 30, y + row / 2 + 9, 185);
      ctx.fillRect(245, y + 43, 12, 170);
      ctx.fillStyle = light ? '#122835' : '#f3fff6';
      ctx.fillText(label, 290, y + row / 2 + 9, 700);
    });
    map.needsUpdate = true;
  }
  setTheme(isLight);

  const position = [];
  const uv = [];
  const indices = [];
  stations.forEach(([x, , width], i) => {
    // Stretch the paint along the viewing direction to offset foreshortening.
    const left = x - width / 2;
    const right = x + width / 2;
    position.push(left, 0, 2.92, left, 0, 4.18, right, 0, 4.18, right, 0, 2.92);
    const top = 1 - (i * row) / atlas.height;
    const bottom = top - row / atlas.height;
    uv.push(0, top, 0, bottom, 1, bottom, 1, top);
    const j = 4 * i;
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({
    map,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = 0.008;
  return { mesh, setTheme };
}

/** Helical ball-screw striped texture */
function createBallScrewTexture() {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#b8c2bb';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#363f39';
  ctx.lineWidth = 6;
  for (let y = -h; y < h * 2; y += 18) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + 18);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Friction roller barrel textures: machined steel + 3 matte-black polyurethane friction sleeves with axial grip ribs */
function createFrictionRollerTexture() {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const rc = document.createElement('canvas');
  rc.width = w;
  rc.height = h;
  const rCtx = rc.getContext('2d');

  // Turned stainless steel core along cylinder height (Y = cylinder axis, X = circumference)
  ctx.fillStyle = '#c4cdc6';
  ctx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#3a3a3a'; // Low roughness shiny machined steel core
  rCtx.fillRect(0, 0, w, h);

  // Axial index stripes on steel shaft so forward/reverse rotation is crisp
  for (let x = 0; x < w; x += 16) {
    ctx.fillStyle = x % 32 === 0 ? 'rgba(255,255,255,0.26)' : 'rgba(18,24,20,0.26)';
    ctx.fillRect(x, 0, 4, h);
  }

  // Three matte-black polyurethane contact sleeves
  const bands = [
    [22, 46],
    [104, 48],
    [188, 46],
  ];
  for (const [by, bh] of bands) {
    ctx.fillStyle = '#171c19';
    ctx.fillRect(0, by, w, bh);
    rCtx.fillStyle = '#dcdcdc'; // High roughness matte elastomer friction band!
    rCtx.fillRect(0, by, w, bh);

    // Molded axial friction grip ribs around circumference -> unmistakable forward/backward spin!
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = '#36413b';
      ctx.fillRect(x, by + 3, 5, bh - 6);
      rCtx.fillStyle = '#b0b0b0';
      rCtx.fillRect(x, by + 3, 5, bh - 6);
    }
    // Bright zinc/steel slip-clutch retaining collars flanking each polyurethane band
    ctx.fillStyle = '#8a968e';
    ctx.fillRect(0, by - 4, w, 4);
    ctx.fillRect(0, by + bh, w, 4);
    rCtx.fillStyle = '#484848';
    rCtx.fillRect(0, by - 4, w, 4);
    rCtx.fillRect(0, by + bh, w, 4);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughMap = new THREE.CanvasTexture(rc);
  roughMap.wrapS = roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.anisotropy = 4;
  return { map, roughMap };
}

export function createMaterialLibrary(isLight = false, economy = false) {
  const aluTex = createBrushedAluminumTextures();
  const powderTex = createPowderCoatTexture();
  const floorTex = createEpoxyFloorTextures(isLight, economy);
  const screwTex = createBallScrewTexture();
  const rollerTex = createFrictionRollerTexture();

  const mats = {
    floor: new THREE.MeshStandardMaterial({
      map: floorTex.map,
      roughnessMap: floorTex.roughMap,
      metalness: isLight ? 0.08 : 0.18,
      roughness: isLight ? 0.78 : 0.46,
    }),
    aluminum: new THREE.MeshStandardMaterial({
      map: aluTex.map,
      roughnessMap: aluTex.roughMap,
      bumpMap: aluTex.roughMap,
      bumpScale: 0.008,
      metalness: 0.88,
      roughness: 0.27,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xe8f0ea,
      metalness: 0.96,
      roughness: 0.13,
    }),
    ballScrew: new THREE.MeshStandardMaterial({
      map: screwTex,
      bumpMap: screwTex,
      bumpScale: 0.015,
      metalness: 0.9,
      roughness: 0.22,
    }),
    steelDark: new THREE.MeshPhysicalMaterial({
      color: isLight ? 0x263645 : 0x2b342f,
      bumpMap: powderTex,
      bumpScale: 0.005,
      metalness: 0.58,
      roughness: 0.38,
      clearcoat: 0.28,
      clearcoatRoughness: 0.32,
    }),
    machineBody: new THREE.MeshPhysicalMaterial({
      color: isLight ? 0xd2dde5 : 0x39453e,
      bumpMap: powderTex,
      bumpScale: 0.004,
      metalness: 0.44,
      roughness: 0.32,
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
    }),
    machineTrim: new THREE.MeshPhysicalMaterial({
      color: isLight ? 0x20303a : 0x1d2420,
      metalness: 0.62,
      roughness: 0.34,
      clearcoat: 0.24,
    }),
    polymer: new THREE.MeshStandardMaterial({
      color: 0x161b18,
      metalness: 0.16,
      roughness: 0.7,
    }),
    granite: new THREE.MeshPhysicalMaterial({
      color: 0x171c19,
      bumpMap: powderTex,
      bumpScale: 0.003,
      metalness: 0.14,
      roughness: 0.18,
      clearcoat: 0.75,
      clearcoatRoughness: 0.14,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: isLight ? 0xb6d5e0 : 0x8ea99a,
      transparent: true,
      opacity: isLight ? 0.3 : 0.25,
      metalness: 0.1,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.95,
      side: THREE.DoubleSide,
    }),
    ledGreen: new THREE.MeshStandardMaterial({
      color: 0x00ed0c,
      emissive: 0x00ed0c,
      emissiveIntensity: isLight ? 1.8 : 2.8,
      roughness: 0.2,
      metalness: 0.1,
    }),
    ledGreenSoft: new THREE.MeshStandardMaterial({
      color: 0x6df578,
      emissive: 0x30d842,
      emissiveIntensity: isLight ? 0.9 : 1.4,
      roughness: 0.25,
    }),
    ledAmber: new THREE.MeshStandardMaterial({
      color: 0xf5b942,
      emissive: 0xf5a623,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    }),
    ledRed: new THREE.MeshStandardMaterial({
      color: 0xd93838,
      emissive: 0x8c1818,
      emissiveIntensity: 0.7,
      roughness: 0.35,
    }),
    ledOff: new THREE.MeshStandardMaterial({
      color: 0x262e29,
      roughness: 0.45,
      metalness: 0.2,
    }),
    laserPlane: new THREE.MeshBasicMaterial({
      color: 0x00ed0c,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    actuator: new THREE.MeshStandardMaterial({
      color: 0xff620c,
      metalness: 0.29,
      roughness: 0.34,
    }),
    fanLight: new THREE.MeshBasicMaterial({ color: 0x7dffbd, toneMapped: false }),
    enamel: new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.39, metalness: 0.16 }),
    charcoal: new THREE.MeshStandardMaterial({ color: 0x24272e, roughness: 0.56, metalness: 0.26 }),
    gunmetal: new THREE.MeshStandardMaterial({ color: 0x5c636e, roughness: 0.4, metalness: 0.52 }),
    robotBody: new THREE.MeshPhysicalMaterial({
      color: isLight ? 0xc0cfdc : 0x4c5951,
      metalness: 0.62,
      roughness: 0.28,
      clearcoat: 0.48,
      clearcoatRoughness: 0.2,
    }),
    frictionRoller: new THREE.MeshStandardMaterial({
      map: rollerTex.map,
      roughnessMap: rollerTex.roughMap,
      bumpMap: rollerTex.map,
      bumpScale: 0.014,
      metalness: 0.62,
      roughness: 0.9,
    }),
    frictionRing: new THREE.MeshStandardMaterial({
      color: 0x161b18,
      metalness: 0.1,
      roughness: 0.82,
    }),
  };

  function dispose() {
    aluTex.map.dispose();
    aluTex.roughMap.dispose();
    powderTex.dispose();
    floorTex.map.dispose();
    floorTex.roughMap.dispose();
    screwTex.dispose();
    rollerTex.map.dispose();
    rollerTex.roughMap.dispose();
    Object.values(mats).forEach((m) => m.dispose());
  }

  function setTheme(light) {
    const next = createEpoxyFloorTextures(light, economy);
    floorTex.map.dispose();
    floorTex.roughMap.dispose();
    Object.assign(floorTex, next);
    Object.assign(mats.floor, {
      map: next.map,
      roughnessMap: next.roughMap,
      metalness: light ? 0.08 : 0.18,
      roughness: light ? 0.78 : 0.46,
    });
    mats.machineBody.color.setHex(light ? 0xd2dde5 : 0x39453e);
    mats.steelDark.color.setHex(light ? 0x263645 : 0x2b342f);
    mats.machineTrim.color.setHex(light ? 0x20303a : 0x1d2420);
    mats.robotBody.color.setHex(light ? 0xc0cfdc : 0x4c5951);
    mats.glass.color.setHex(light ? 0xb6d5e0 : 0x8ea99a);
    mats.glass.opacity = light ? 0.3 : 0.25;
    mats.ledGreen.emissiveIntensity = light ? 1.8 : 2.8;
    mats.ledGreenSoft.emissiveIntensity = light ? 0.9 : 1.4;
  }
  return { mats, screwTex, setTheme, dispose };
}

/** High-res 3D Workpiece Slab Texture displaying the actual project preview */
export function createWorkpieceSlabTexture({ indexLabel, category, title, imageEl = null, isLight = false }) {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 480;
  const ctx = c.getContext('2d');

  ctx.fillStyle = isLight ? '#f4f7f2' : '#121815';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.fillStyle = isLight ? '#d4ddd1' : '#1e2622';
  ctx.fillRect(0, 0, c.width, 46);
  ctx.fillStyle = '#00ed0c';
  ctx.fillRect(24, 16, 12, 12);

  ctx.fillStyle = isLight ? '#146b23' : '#6df578';
  ctx.font = `700 20px "JetBrains Mono", monospace`;
  ctx.fillText(`${indexLabel}  ·  ${category}`, 48, 30, 690);

  const imgX = 24;
  const imgY = 64;
  const imgW = 720;
  const imgH = 290;
  ctx.fillStyle = '#0d1210';
  ctx.fillRect(imgX, imgY, imgW, imgH);

  if (imageEl && imageEl.complete && imageEl.naturalWidth > 0) {
    const scale = Math.min(imgW / imageEl.naturalWidth, imgH / imageEl.naturalHeight);
    const dw = imageEl.naturalWidth * scale;
    const dh = imageEl.naturalHeight * scale;
    ctx.drawImage(imageEl, imgX + (imgW - dw) / 2, imgY + (imgH - dh) / 2, dw, dh);
  } else {
    ctx.strokeStyle = '#2b3830';
    ctx.lineWidth = 2;
    ctx.strokeRect(imgX + 1, imgY + 1, imgW - 2, imgH - 2);
  }

  ctx.fillStyle = isLight ? '#141d17' : '#f1f4ef';
  ctx.font = `700 40px "Manrope Variable", sans-serif`;
  ctx.fillText(title, 24, 415, 720);

  ctx.fillStyle = '#00ed0c';
  ctx.fillRect(24, 444, 720, 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Brand-free generic industrial operator HMI screen texture (zero third-party trademarks!) */
export function createHmiScreenTexture(title, lines) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0b110e';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.fillStyle = '#17241c';
  ctx.fillRect(0, 0, c.width, 48);
  ctx.fillStyle = '#00ed0c';
  ctx.fillRect(0, 0, 8, 48);

  ctx.fillStyle = '#6df578';
  ctx.font = `700 20px "JetBrains Mono", monospace`;
  ctx.fillText(title, 22, 31);

  ctx.fillStyle = '#00ed0c';
  ctx.beginPath();
  ctx.arc(482, 24, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = `400 18px "JetBrains Mono", monospace`;
  lines.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? '#f1f4ef' : i % 2 === 1 ? '#6df578' : '#98a89d';
    ctx.fillText(line, 24, 92 + i * 38);
  });

  ctx.fillStyle = '#1d2a22';
  ctx.fillRect(24, 272, 464, 18);
  ctx.fillStyle = '#00ed0c';
  ctx.fillRect(24, 272, 384, 18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crisp 3D Workpiece Carrier Label Plate for Career & Education Milestones (OP-40 <-> Linear Gantry) */
export function createCareerCarrierTexture({ badge, year, title, subtitle }) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 360;
  const ctx = c.getContext('2d');

  // Dark anodized RFID carrier plaque — razor-sharp high contrast in BOTH dark hall & bright showroom!
  ctx.fillStyle = '#111814';
  ctx.fillRect(0, 0, c.width, c.height);

  // Machined top header strip
  ctx.fillStyle = '#1d2721';
  ctx.fillRect(0, 0, c.width, 62);
  ctx.fillStyle = '#00ed0c';
  ctx.fillRect(26, 24, 14, 14);

  ctx.fillStyle = '#6df578';
  ctx.font = `700 22px "JetBrains Mono", monospace`;
  ctx.fillText(`${badge}  ·  ${year}`, 54, 39, 564);

  // Milestone title (auto-wrap to 2 lines cleanly)
  ctx.fillStyle = '#f4f8f2';
  ctx.font = `700 36px "Manrope Variable", sans-serif`;
  const words = title.split(' ');
  let line = '';
  let ty = 122;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 580 && line && ty < 204) {
      ctx.fillText(line, 28, ty, 584);
      ty += 46;
      line = w;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 28, ty, 584);

  // Subtitle / domain tag
  ctx.fillStyle = '#6df578';
  ctx.font = `600 22px "JetBrains Mono", monospace`;
  ctx.fillText(subtitle, 28, 287, 584);

  // Luminous bottom registration bar
  ctx.fillStyle = '#00ed0c';
  ctx.fillRect(28, 318, 584, 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// The movable skill gauge and the five engraved positions use the same scale.
export function createGaugeTexture({ title, level, slot }) {
  const c = document.createElement('canvas');
  c.width = slot ? 128 : 960;
  c.height = slot ? 128 : 480;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c1411';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#ecf7ef';
  if (slot) {
    ctx.font = '700 96px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(slot, 64, 100);
  } else {
    ctx.fillStyle = '#1c3325';
    ctx.fillRect(0, 0, 960, 90);
    ctx.fillStyle = '#73f67f';
    ctx.font = '400 40px "JetBrains Mono", monospace';
    ctx.fillText('04  /  SKILLS', 42, 60);
    ctx.font = '700 85px "Manrope Variable", sans-serif';
    ctx.fillStyle = '#f3fff5';
    ctx.fillText(title, 40, 215, 880);
    ctx.fillStyle = '#73f67f';
    ctx.font = '700 114px "JetBrains Mono", monospace';
    ctx.fillText(level + '/5', 40, 396);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i < level ? '#6df578' : '#2d4336';
      ctx.fillRect(310 + i * 125, 321, 103, 63);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Vertex-lit version of the same hall for software rendering and slow GPUs.
// Keep the camera, physical meshes, labels, and animated axes intact. The
// distant window, floor sheen and ground contact are evaluated separately.
export function lightweightMaterials(library, light) {
  const mats = library.mats;
  const lit = new Map();
  const colors = {
    aluminum: [0x929e97, 0.45],
    chrome: [0xbbc5c0, 0.72],
    ballScrew: [0x8e9690, 0.65],
    machineBody: [0x38483f, 0.11],
    machineTrim: [0x1d2722, 0.08],
    robotBody: [0x697b71, 0.26],
    actuator: [0xff7319, 0.28],
    fanLight: [0x7dffbd, -1],
    enamel: [0xfafcff, 0.35],
    charcoal: [0x272932, 0.15],
    gunmetal: [0x626b79, 0.25],
    steelDark: [0x2a3730, 0.14],
    polymer: [0x151b18, 0.04],
    granite: [0x212d27, 0.13],
    frictionRoller: [0x88948b, 0.36],
    ledGreen: [0x75ed79, -1],
    ledGreenSoft: [0x64ab70, -1],
    ledAmber: [0xffc765, -1],
    ledRed: [0xf57563, -1],
    ledOff: [0x25312a, 0],
  };
  // A single, prefiltered sample is sufficient on the moving, low-cost path.
  mats.frictionRoller.map.anisotropy = 1;
  const shade = { value: light ? 1 : 0 };
  const vertexShader = `
    uniform vec3 tint;
    uniform float finish, day;
    varying vec3 colorV;
    varying vec2 uvV;
    void main() {
      vec4 p = vec4(position,1.);
      vec3 n = normal;
      #ifdef USE_INSTANCING
        p = instanceMatrix*p;
        n = mat3(instanceMatrix)*n;
      #endif
      vec4 world = modelMatrix*p;
      n = mat3(modelMatrix)*n;
      vec3 eye = normalize(cameraPosition-world.xyz);
      vec3 r = reflect(-eye,n);
      float key = max(dot(n,vec3(-.25,.84,.48)),0.);
      float rim = max(dot(n,vec3(.62,.42,-.66)),0.);
      float strip = smoothstep(.91,1.,r.y)+.4*smoothstep(.86,1.,abs(r.x));
      float fresnel = 1.-max(0.,dot(eye,n));
      vec3 c = tint*(.24+.77*key+.4*rim+.37*day);
      c += mix(vec3(.86,1.,.9),vec3(.88,.96,1.),day)*finish*(.52*strip+.38*fresnel*fresnel);
      c += mix(vec3(.04,.13,.06),vec3(.04,.075,.09),day)*max(0.,1.-abs(world.y-1.6)*.8)*max(0.,1.-abs(world.x+5.6)*.5);
      c *= .72 + .28*smoothstep(.04,.94,world.y);
      c += vec3(.02,.07,.025)*max(0.,1.-abs(world.x-16.25)*.37)*max(n.y,0.)*(1.-day);
      if(finish<0.) c=tint;
      float fog = clamp(length(cameraPosition-world.xyz)*.009-.065,0.,.42);
      colorV = mix(c,mix(vec3(.035,.05,.043),vec3(.92,.95,.97),day),fog);
      uvV = uv;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`;
  for (const [key, [color, finish]] of Object.entries(colors)) {
    const roller = key === 'frictionRoller';
    const material = new THREE.ShaderMaterial({
      uniforms: {
        day: shade,
        tint: { value: new THREE.Color(color).convertLinearToSRGB() },
        finish: { value: finish },
        map: { value: roller ? mats.frictionRoller.map : null },
      },
      vertexShader,
      fragmentShader: `
        varying vec3 colorV;
        varying vec2 uvV;
        uniform sampler2D map;
        void main() {
          vec3 c=colorV;
          ${roller ? 'c*=.21+1.55*texture2D(map,uvV).rgb;' : ''}
          gl_FragColor=vec4(c,1.);
        }`,
    });
    lit.set(mats[key], material);
  }
  // The floor covers almost half the frame. Compute the broad reflections
  // on a coarse grid rather than repeating the lighting per pixel.
  const floor = new THREE.ShaderMaterial({
    uniforms: { day: shade, map: { value: mats.floor.map } },
    vertexShader: `
      varying vec2 uvV;
      varying vec4 lightV;
      uniform float day;
      void main(){
        vec3 world=(modelMatrix*vec4(position,1.)).xyz;
        uvV=vec2(world.x/72.+.5,.5-world.z/36.);
        vec3 r=normalize(world-cameraPosition);
        float window = smoothstep(.75,1.,r.x)*smoothstep(-2.,7.,world.z);
        vec2 d=world.xz-vec2(-7.,.3);
        float glow = 1./(1.+.085*dot(d,d));
        vec3 c=mix(vec3(.72,.67,.59),vec3(.23,.24,.25),day)*window;
        c+=mix(vec3(.0,.19,.035),vec3(.035,.075,.08),day)*glow;
        float contact=(1.-smoothstep(.75,1.9,abs(world.z-.45)))*(1.-smoothstep(17.,19.,abs(world.x)));
        float shadow=1.-mix(.47,.22,day)*contact;
        lightV=vec4(c*shadow,.87*shadow);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      varying vec2 uvV;
      varying vec4 lightV;
      uniform sampler2D map;
      void main(){
        gl_FragColor=vec4(texture2D(map,uvV).rgb*lightV.a+lightV.rgb,1.);
      }`,
  });
  lit.set(mats.floor, floor);
  lit.set(mats.glass, new THREE.MeshBasicMaterial({ color: 0xbadfcd, transparent: true, opacity: 0.11 }));
  function setTheme(daylight) {
    shade.value = daylight ? 1 : 0;
    const map = mats.floor.map;
    map.anisotropy = 1;
    map.minFilter = THREE.LinearMipmapNearestFilter;
    map.colorSpace = THREE.NoColorSpace;
    map.needsUpdate = true;
    floor.uniforms.map.value = map;
    const daylightTints = {
      machineBody: 0xc1ced9,
      robotBody: 0xa2b4c3,
      machineTrim: 0x1d2b37,
      steelDark: 0x223342,
      aluminum: 0x9caab6,
      granite: 0x1f2c37,
      ledGreen: 0x37de99,
      ledGreenSoft: 0x38b991,
    };
    for (const [key, tint] of Object.entries(daylightTints)) {
      const { value } = lit.get(mats[key]).uniforms.tint;
      value.setHex(daylight ? tint : colors[key][0]).convertLinearToSRGB();
    }
  }
  setTheme(light);
  return {
    lit,
    setTheme,
    dispose() {
      for (const m of lit.values()) m.dispose();
    },
  };
}
