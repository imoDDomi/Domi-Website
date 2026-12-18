import * as THREE from './vendor/three.module.min.js';
import {
  createGeometryCache,
  createFloorMarkings,
  createFactoryEnvironment,
  createMaterialLibrary,
  createWorkpieceSlabTexture,
  createHmiScreenTexture,
  createCareerCarrierTexture,
  createGaugeTexture,
  lightweightMaterials,
} from './pbr-3d.js';
import { beds, slotX, createMotion, smooth } from './motion.js';
import { createFrameBudget, pixelRatios } from './render-quality.js';
import { createHomelab } from './homelab-3d.js';

// Stations share a continuous camera path and a single 46 m rail. Horizontal
// framing leaves the active machine clear of the glass panels on desktop.
const shots = [
  { pos: [-15.8, 4.7, 10.6], look: [-3.2, 2.55, -0.35], fov: 37, shift: 0 },
  { pos: [5.3, 4.15, 11.6], look: [1.0, 1.86, 0.1], fov: 45, shift: 0.165 },
  { pos: [8.6, 3.95, 11.15], look: [10.2, 1.79, 0.22], fov: 46, shift: -0.212 },
  { pos: [15.15, 3.92, 11.65], look: [16.25, 1.8, 0.3], fov: 44, shift: -0.215 },
  { pos: [23.7, 4.83, 13.35], look: [24.7, 2.11, 0.25], fov: 44, shift: -0.18 },
  { pos: [37.6, 8.5, 12], look: [20.4, 2, -0.3], fov: 43, shift: -0.16 },
];
const compactShots = [
  { pos: [-18.2, 5.25, 13.2], look: [-7.9, 2.05, -0.2], fov: 39, shift: 0 },
  { pos: [5.6, 4.3, 11.1], look: [1.1, 2.15, 0], fov: 45, shift: 0 },
  { pos: [7.6, 3.8, 10.1], look: [10.2, 2, 0.3], fov: 48, shift: 0 },
  { pos: [14.68, 3.68, 10.1], look: [16.25, 2.02, 0.35], fov: 48, shift: 0 },
  { pos: [23.7, 4.74, 11.6], look: [24.7, 2.24, 0.23], fov: 49, shift: 0 },
  { pos: [36, 8.5, 13], look: [19, 2, -0.3], fov: 43, shift: 0 },
];
export function createFactory3DScene(
  canvasEl,
  {
    projects,
    milestones,
    skills,
    onTelemetry,
    onFailure,
    mobileMq = matchMedia(
      '(max-width: 900px), (max-width: 1024px) and (max-height: 550px) and (pointer: coarse)',
    ),
    poster = false,
  },
) {
  const controller = createMotion(projects.length, milestones.length, skills[0].level);
  const gantry = controller.state;
  const isLightInit = document.documentElement.dataset.theme === 'light';
  const isMobileInit = mobileMq.matches;

  // CPU core count says little about a phone's WebGL memory budget. Avoid
  // allocating the shadow map, reflection probe and MSAA buffer on touch screens,
  // including iOS devices requesting the desktop viewport.
  const touchOnly = matchMedia('(pointer: coarse) and (hover: none)').matches;
  const phone = !poster && (touchOnly || (isMobileInit && matchMedia('(pointer: coarse)').matches));
  const lowPower = !poster && (navigator.hardwareConcurrency <= 4 || phone);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: !lowPower,
      alpha: !phone,
      powerPreference: phone ? 'default' : 'high-performance',
    });
  } catch {
    return null;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = isLightInit ? 1.06 : 1.18;
  renderer.shadowMap.enabled = !lowPower;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(isLightInit ? 0xebf1f5 : 0x090d0b);
  scene.fog = new THREE.FogExp2(isLightInit ? 0xebf1f5 : 0x090d0b, isLightInit ? 0.015 : 0.019);

  const camera = new THREE.PerspectiveCamera(37, 16 / 9, 0.25, 105);
  camera.position.set(-15.8, 4.7, 10.6);

  let envRT = lowPower ? null : createFactoryEnvironment(renderer, isLightInit);
  scene.environment = envRT?.texture ?? null;
  const matLib = createMaterialLibrary(isLightInit, lowPower);
  const M = { ...matLib.mats };
  const geoCache = createGeometryCache(isMobileInit, lowPower);
  const extraDisposables = [];

  // 1. STUDIO-FACTORY LIGHTING RIG
  const hemiLight = new THREE.HemisphereLight(
    isLightInit ? 0xf7fbff : 0xdcece2,
    isLightInit ? 0x97a6b7 : 0x1a241e,
    isLightInit ? 1.15 : 1.02,
  );
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xf6fbf7, isLightInit ? 2.4 : 3.4);
  // Keep the light fixed in world space. A camera move alone should not
  // shift the shadow texels or force an extra geometry pass.
  keyLight.position.set(-3.2, 16, 10);
  keyLight.target.position.set(0.8, 0.8, 0);
  keyLight.castShadow = true;
  const shadowRes = isMobileInit ? 1024 : 2048;
  keyLight.shadow.mapSize.set(shadowRes, shadowRes);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 40;
  keyLight.shadow.camera.left = -18;
  keyLight.shadow.camera.right = 29;
  keyLight.shadow.camera.top = 11;
  keyLight.shadow.camera.bottom = -11;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const rimLight = new THREE.DirectionalLight(isLightInit ? 0xcee2ff : 0xa2f5ae, isLightInit ? 0.55 : 1.45);
  rimLight.position.set(10, 8.5, -12);
  scene.add(rimLight);

  const gripperLight = new THREE.PointLight(0x88ff96, isLightInit ? 1.4 : 3.4, 8.8, 1.7);
  scene.add(gripperLight);

  const cncInnerLight = new THREE.PointLight(0xfff1dc, isLightInit ? 1.4 : 3.8, 6.8, 1.6);
  cncInnerLight.position.set(-5.6, 2.35, 0.35);
  scene.add(cncInnerLight);

  const op30Light = new THREE.PointLight(0x78ff88, isLightInit ? 0.8 : 2.6, 7.2, 1.7);
  op30Light.position.set(1.8, 2.8, 0.9);
  scene.add(op30Light);

  const op40RobotLight = new THREE.PointLight(0xdaf0e5, isLightInit ? 0.9 : 3.4, 9.0, 1.6);
  op40RobotLight.position.set(10.2, 3.8, 0.7);
  scene.add(op40RobotLight);

  const op50Light = new THREE.PointLight(0x78ff88, isLightInit ? 0.9 : 2.9, 7.2, 1.7);
  op50Light.position.set(16.4, 3.0, 0.9);
  scene.add(op50Light);
  const labLight = new THREE.PointLight(0xfff6e8, isLightInit ? 1.8 : 5, 9.5, 1.6);
  labLight.position.set(beds.homelab, 4.6, 3.65);
  scene.add(labLight);

  // 2. HELPERS & INDUSTRIAL HALL ARCHITECTURE
  const obstacleMeshes = [];
  function addBox(parent, w, h, d, mat, x, y, z, r = 0.035, cast = true, isObstacle = false) {
    const mesh = new THREE.Mesh(geoCache.box(w, h, d, r), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    if (isObstacle) obstacleMeshes.push(mesh);
    return mesh;
  }

  function addCyl(parent, rt, rb, h, mat, x, y, z, axis = 'y', segs = 16, cast = true) {
    const mesh = new THREE.Mesh(geoCache.cyl(rt, rb, h, segs), mat);
    mesh.position.set(x, y, z);
    if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // Expansive Epoxy Factory Floor (72m x 36m)
  const floorMesh = new THREE.Mesh(geoCache.plane(72, 36), M.floor);
  floorMesh.rotation.x = -Math.PI / 2;
  // Shade the floor after opaque machinery so it can use early depth rejection.
  floorMesh.renderOrder = 2;
  floorMesh.receiveShadow = true;
  const markings = createFloorMarkings(isLightInit);
  scene.add(floorMesh, markings.mesh);
  extraDisposables.push(markings.mesh.material.map, markings.mesh.material, markings.mesh.geometry);

  // Instanced Rear Safety Perimeter Fence (Z = -4.8) + Overhead High-Bay LED Strips
  const hallGroup = new THREE.Group();
  scene.add(hallGroup);
  const dummy = new THREE.Object3D();

  const fencePostsCount = 16;
  const fenceInst = new THREE.InstancedMesh(geoCache.rawBox(0.09, 2.35, 0.09), M.steelDark, fencePostsCount);
  for (let i = 0; i < fencePostsCount; i++) {
    dummy.position.set(-20 + i * 3.4, 1.175, -4.8);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fenceInst.setMatrixAt(i, dummy.matrix);
  }
  fenceInst.instanceMatrix.needsUpdate = true;
  hallGroup.add(fenceInst);

  for (const y of [2.28, 1.18, 0.25])
    addBox(hallGroup, 52, 0.055, 0.055, M.steelDark, 5.5, y, -4.8, 0.01, false);

  const ceilingLightMat = new THREE.MeshBasicMaterial({ color: 0xeaf4ec });
  extraDisposables.push(ceilingLightMat);
  for (let lx = -16; lx <= 30; lx += 7.6) {
    addBox(hallGroup, 4.4, 0.08, 0.28, M.steelDark, lx, 8.6, -0.8, 0.02, false);
    const strip = new THREE.Mesh(geoCache.rawBox(4.1, 0.04, 0.16), ceilingLightMat);
    strip.position.set(lx, 8.55, -0.8);
    hallGroup.add(strip);
  }

  // 3. FULL-LENGTH OVERHEAD LINEAR LOADING GANTRY (HIGH CLEARANCE Y=5.55m)
  const gantryGroup = new THREE.Group();
  scene.add(gantryGroup);

  const WORK_Z = 0.45;
  const BEAM_Y = 5.55;
  const BEAM_Z = -0.35;
  const BEAM_MIN_X = -17.2;
  const BEAM_MAX_X = 28.8;
  const BEAM_LEN = BEAM_MAX_X - BEAM_MIN_X;
  const BEAM_MID_X = (BEAM_MIN_X + BEAM_MAX_X) / 2;

  const stanchionXs = [-16.8, -8.4, 0.0, 8.4, 17.8, 28.2];
  for (const sx of stanchionXs) {
    addBox(gantryGroup, 0.88, 0.1, 1.28, M.steelDark, sx, 0.05, -2.15, 0.02);
    addBox(gantryGroup, 0.96, 0.04, 1.36, M.chrome, sx, 0.02, -2.15, 0.01, false);
    addBox(gantryGroup, 0.46, 5.9, 0.54, M.steelDark, sx, 3.0, -2.15, 0.03);
    addBox(gantryGroup, 0.09, 5.1, 0.05, M.aluminum, sx + 0.12, 2.95, -1.87, 0.01, false);
    addBox(gantryGroup, 0.04, 0.9, 0.04, M.ledGreen, sx - 0.12, 4.95, -1.87, 0.01, false);

    addBox(gantryGroup, 0.42, 0.44, 2.25, M.steelDark, sx, BEAM_Y + 0.52, -1.1, 0.03);
    const brace = addBox(gantryGroup, 0.24, 1.4, 0.24, M.steelDark, sx, 5.12, -1.42, 0.02);
    brace.rotation.x = Math.PI / 4;
  }

  // Main extruded overhead girder
  addBox(gantryGroup, BEAM_LEN, 0.56, 0.5, M.aluminum, BEAM_MID_X, BEAM_Y, BEAM_Z, 0.045);
  addBox(
    gantryGroup,
    BEAM_LEN - 0.4,
    0.08,
    0.08,
    M.chrome,
    BEAM_MID_X,
    BEAM_Y + 0.2,
    BEAM_Z + 0.27,
    0.01,
    false,
  );
  addBox(
    gantryGroup,
    BEAM_LEN - 0.4,
    0.08,
    0.08,
    M.chrome,
    BEAM_MID_X,
    BEAM_Y - 0.2,
    BEAM_Z + 0.27,
    0.01,
    false,
  );
  addBox(
    gantryGroup,
    BEAM_LEN - 0.8,
    0.026,
    0.03,
    M.ledGreen,
    BEAM_MID_X,
    BEAM_Y + 0.3,
    BEAM_Z + 0.22,
    0.005,
    false,
  );

  // Heavy End-Stop Bumpers
  addBox(gantryGroup, 0.28, 0.72, 0.64, M.steelDark, BEAM_MIN_X - 0.12, BEAM_Y, BEAM_Z, 0.03);
  addBox(gantryGroup, 0.28, 0.72, 0.64, M.steelDark, BEAM_MAX_X + 0.12, BEAM_Y, BEAM_Z, 0.03);
  addBox(gantryGroup, 0.04, 0.36, 0.05, M.ledGreen, BEAM_MIN_X - 0.12, BEAM_Y, BEAM_Z + 0.33, 0.01, false);
  addBox(gantryGroup, 0.04, 0.36, 0.05, M.ledGreen, BEAM_MAX_X + 0.12, BEAM_Y, BEAM_Z + 0.33, 0.01, false);

  // Preserve the rack pitch across the extended beam.
  const toothCount = Math.round((BEAM_LEN - 1) / 0.237);
  const rackInst = new THREE.InstancedMesh(geoCache.rawBox(0.08, 0.075, 0.045), M.steelDark, toothCount);
  rackInst.frustumCulled = false;
  rackInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  gantryGroup.add(rackInst);

  // Keep the chain above the rear support arms along the whole travel.
  const CHAIN_LINKS = 205;
  const chainInst = new THREE.InstancedMesh(geoCache.rawBox(0.189, 0.115, 0.2), M.polymer, CHAIN_LINKS);
  // The illuminated insert is flush with the front of each link. Its other
  // five faces are inside the chain or face the back wall.
  const linkInsert = new THREE.PlaneGeometry(0.05, 0.024).translate(0, 0, 0.105);
  extraDisposables.push(linkInsert);
  const chainLedInst = new THREE.InstancedMesh(linkInsert, M.ledGreenSoft, CHAIN_LINKS);
  chainInst.frustumCulled = chainLedInst.frustumCulled = false;
  gantryGroup.add(chainInst, chainLedInst);

  // The rack and chain span the hall. Culling only the complete assembly
  // would submit every link even when only a few cross the top of the frame.
  const railFrustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  const previousView = new THREE.Matrix4();
  const partBounds = new THREE.Sphere();
  let chainX;
  chainInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chainLedInst.instanceMatrix = chainInst.instanceMatrix;
  function updateRail(carriageX) {
    camera.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (chainX === carriageX && previousView.equals(viewProjection)) return;
    chainX = carriageX;
    previousView.copy(viewProjection);
    railFrustum.setFromProjectionMatrix(viewProjection);
    dummy.rotation.set(0, 0, 0);
    partBounds.radius = 0.062;
    rackInst.count = 0;
    for (let i = 0; i < toothCount; i++) {
      partBounds.center.set(BEAM_MIN_X + 0.5 + i * ((BEAM_LEN - 1) / toothCount), BEAM_Y, BEAM_Z + 0.27);
      if (!railFrustum.intersectsSphere(partBounds)) continue;
      dummy.position.copy(partBounds.center);
      dummy.updateMatrix();
      rackInst.setMatrixAt(rackInst.count++, dummy.matrix);
    }
    rackInst.instanceMatrix.needsUpdate = true;
    partBounds.radius = 0.155;
    chainInst.count = 0;
    const anchorX = BEAM_MIN_X + 1.0;
    const baseY = BEAM_Y + 0.83;
    const R = 0.24;
    const topY = baseY + R * 2;
    const attachX = carriageX + 0.45;
    // Keep 350 mm of return run even at the handoff. The bend moves
    // half as fast as the carriage, so the length never changes.
    const lastAttach = beds.handoff + 0.45;
    const totalStraight = lastAttach - anchorX + 0.7;
    const turnX = (anchorX + attachX + totalStraight) * 0.5;

    const botLen = turnX - anchorX;
    const arcLen = Math.PI * R;
    const topLen = turnX - attachX;
    const totalLen = botLen + arcLen + topLen;

    for (let i = 0; i < CHAIN_LINKS; i++) {
      const s = (i / (CHAIN_LINKS - 1)) * totalLen;
      let px, py, rotZ;
      if (s <= botLen) {
        px = anchorX + s;
        py = baseY;
        rotZ = 0;
      } else if (s <= botLen + arcLen) {
        const a = -Math.PI / 2 + ((s - botLen) / arcLen) * Math.PI;
        px = turnX + Math.cos(a) * R;
        py = baseY + R + Math.sin(a) * R;
        rotZ = a + Math.PI / 2;
      } else {
        const s3 = s - botLen - arcLen;
        px = turnX - s3;
        py = topY;
        rotZ = Math.PI;
      }
      partBounds.center.set(px, py, -0.78);
      if (!railFrustum.intersectsSphere(partBounds)) continue;
      dummy.position.copy(partBounds.center);
      dummy.rotation.set(0, 0, rotZ);
      dummy.updateMatrix();
      chainInst.setMatrixAt(chainInst.count++, dummy.matrix);
    }
    chainInst.instanceMatrix.needsUpdate = true;
    chainLedInst.count = chainInst.count;
  }

  // 4. MOVING 3D X-CARRIAGE, TELESCOPIC Z-AXIS MAST & PARALLEL GRIPPER HEAD
  const xCarriage = new THREE.Group();
  xCarriage.position.set(-5.6, BEAM_Y, 0.04);
  gantryGroup.add(xCarriage);

  // Carriage main saddle housing + rear tow arm reaching to drag chain at Z = -0.78
  addBox(xCarriage, 1.18, 0.84, 0.38, M.steelDark, 0, 0, 0.06, 0.04);
  addBox(xCarriage, 0.74, 0.64, 0.14, M.aluminum, 0, 0, 0.26, 0.03);
  addBox(xCarriage, 0.44, 0.055, 0.03, M.ledGreen, 0, 0, 0.34, 0.01, false);
  // Tow arm coupling carriage to rear drag chain
  addBox(xCarriage, 0.16, 0.12, 1.04, M.steelDark, 0.45, 1.31, -0.32, 0.02, false);
  addBox(xCarriage, 0.14, 1.06, 0.14, M.steelDark, 0.45, 0.79, 0.15, 0.02, false);

  for (const gx of [-0.42, 0.42]) {
    for (const gy of [-0.27, 0.27]) {
      addBox(xCarriage, 0.22, 0.14, 0.18, M.chrome, gx, gy, -0.07, 0.02);
    }
  }
  // X-Axis Servo Drive + spinning encoder coupling
  addCyl(xCarriage, 0.17, 0.17, 0.46, M.steelDark, -0.78, 0.02, 0.08, 'x', 16);
  const xEncoderDisc = new THREE.Group();
  xEncoderDisc.position.set(-1.02, 0.02, 0.08);
  xCarriage.add(xEncoderDisc);
  addCyl(xEncoderDisc, 0.14, 0.14, 0.05, M.chrome, 0, 0, 0, 'x', 16, false);
  addBox(xEncoderDisc, 0.06, 0.13, 0.035, M.ledGreen, -0.02, 0.06, 0, 0.008, false);

  const zMastGroup = new THREE.Group();
  xCarriage.add(zMastGroup);

  const MAST_LEN = 3.6;
  const MAST_LOCAL_Z = WORK_Z - xCarriage.position.z; // 0.41
  addBox(zMastGroup, 0.34, MAST_LEN, 0.28, M.aluminum, 0, MAST_LEN / 2 + 0.18, MAST_LOCAL_Z, 0.03);
  addCyl(
    zMastGroup,
    0.035,
    0.035,
    MAST_LEN - 0.1,
    M.chrome,
    -0.14,
    MAST_LEN / 2 + 0.18,
    MAST_LOCAL_Z + 0.14,
    'y',
    12,
    false,
  );
  addCyl(
    zMastGroup,
    0.035,
    0.035,
    MAST_LEN - 0.1,
    M.chrome,
    0.14,
    MAST_LEN / 2 + 0.18,
    MAST_LOCAL_Z + 0.14,
    'y',
    12,
    false,
  );
  addCyl(
    zMastGroup,
    0.048,
    0.048,
    MAST_LEN - 0.15,
    M.ballScrew,
    0,
    MAST_LEN / 2 + 0.18,
    MAST_LOCAL_Z + 0.15,
    'y',
    12,
    false,
  );
  addCyl(zMastGroup, 0.13, 0.13, 0.38, M.steelDark, 0, MAST_LEN + 0.35, MAST_LOCAL_Z, 'y', 14);
  addBox(
    zMastGroup,
    0.035,
    0.55,
    0.035,
    M.ledGreen,
    -0.19,
    MAST_LEN - 0.18,
    MAST_LOCAL_Z + 0.06,
    0.008,
    false,
  );
  addBox(
    zMastGroup,
    0.035,
    0.55,
    0.035,
    M.ledGreen,
    0.19,
    MAST_LEN - 0.18,
    MAST_LOCAL_Z + 0.06,
    0.008,
    false,
  );

  const gripperHead = new THREE.Group();
  gripperHead.position.set(0, 0, MAST_LOCAL_Z);
  zMastGroup.add(gripperHead);

  addCyl(gripperHead, 0.18, 0.2, 0.16, M.steelDark, 0, 0.12, 0, 'y', 16);
  addBox(gripperHead, 1.54, 0.18, 0.24, M.aluminum, 0, -0.02, 0, 0.03);
  addBox(gripperHead, 1.36, 0.05, 0.26, M.steelDark, 0, -0.02, 0, 0.01, false);
  const gripLedL = addBox(gripperHead, 0.04, 0.12, 0.15, M.ledAmber, -0.77, -0.02, 0, 0.01, false);
  const gripLedR = addBox(gripperHead, 0.04, 0.12, 0.15, M.ledAmber, 0.77, -0.02, 0, 0.01, false);

  const jawLeft = new THREE.Group();
  const jawRight = new THREE.Group();
  gripperHead.add(jawLeft, jawRight);

  function buildJaw(parent, dir) {
    addBox(parent, 0.13, 0.29, 0.2, M.steelDark, 0, -0.2, 0, 0.022);
    addBox(parent, 0.136, 0.07, 0.17, M.chrome, -dir * 0.075, -0.325, 0, 0.015);
    return addBox(parent, 0.028, 0.11, 0.13, M.ledGreen, -dir * 0.068, -0.22, 0, 0.006, false);
  }
  const jawPadL = buildJaw(jawLeft, -1);
  const jawPadR = buildJaw(jawRight, 1);

  // Friction rollers, gear motors, side guides and pneumatic end stops.
  function buildFrictionConveyor(
    parent,
    { length, rollerCount, legXs, stopperXs = [], bidirectional = false },
  ) {
    const halfL = length / 2;

    for (const sz of [-0.56, 0.56]) {
      addBox(parent, length, 0.19, 0.09, M.steelDark, 0, 0.94, sz, 0.015);
      // Machined top & bottom C-channel flange lips
      addBox(parent, length, 0.03, 0.13, M.aluminum, 0, 1.03, sz, 0.008, false);
      addBox(parent, length, 0.03, 0.12, M.steelDark, 0, 0.84, sz, 0.008, false);
    }

    addBox(parent, length - 0.1, 0.15, 0.09, M.machineBody, 0, 0.94, -0.66, 0.018);

    addBox(parent, 0.42, 0.09, 0.03, M.machineTrim, 0, 0.94, 0.612, 0.008, false);
    const dirFwdLed = addBox(
      parent,
      0.14,
      0.036,
      0.02,
      M.ledGreen,
      bidirectional ? 0.09 : 0,
      0.94,
      0.625,
      0.005,
      false,
    );
    const dirRevLed = bidirectional
      ? addBox(parent, 0.14, 0.036, 0.02, M.ledOff, -0.09, 0.94, 0.625, 0.005, false)
      : null;

    for (const gz of [-0.46, 0.46]) {
      addBox(parent, length - 0.06, 0.055, 0.028, M.chrome, 0, 1.11, gz, 0.006, false);
      // Guide rail support clamp brackets
      for (const lx of legXs) {
        addBox(parent, 0.05, 0.1, 0.09, M.steelDark, lx, 1.07, gz + Math.sign(gz) * 0.05, 0.008, false);
      }
    }

    for (const lx of legXs) {
      for (const lz of [-0.52, 0.52]) {
        addBox(parent, 0.095, 0.82, 0.095, M.steelDark, lx, 0.44, lz, 0.012);
        addCyl(parent, 0.055, 0.07, 0.04, M.chrome, lx, 0.02, lz, 'y', 10, false);
      }
      // Horizontal H-frame cross tie between front & rear leg
      addBox(parent, 0.07, 0.07, 1.04, M.steelDark, lx, 0.32, 0, 0.01, false);
    }
    // Lower longitudinal tie bar stabilizing conveyor frame
    addBox(
      parent,
      Math.max(0.4, legXs[legXs.length - 1] - legXs[0]),
      0.06,
      0.06,
      M.steelDark,
      0,
      0.32,
      -0.52,
      0.01,
      false,
    );

    // Under-deck geared motor, gearbox flange and junction box
    const motorX = legXs[0] + 0.52;
    addBox(parent, 0.24, 0.22, 0.22, M.machineTrim, motorX, 0.72, -0.44, 0.025);
    addCyl(parent, 0.125, 0.125, 0.38, M.steelDark, motorX + 0.28, 0.72, -0.44, 'x', 14);
    addBox(parent, 0.11, 0.08, 0.11, M.aluminum, motorX + 0.26, 0.86, -0.44, 0.012, false);
    addBox(parent, 0.04, 0.03, 0.03, M.ledGreen, motorX, 0.74, -0.32, 0.006, false);

    // Friction rollers with polyurethane sleeves and directional knurling

    const rollers = new THREE.InstancedMesh(
      geoCache.cyl(0.05, 0.05, 1.02, 14),
      M.frictionRoller,
      rollerCount,
    );
    rollers.castShadow = rollers.receiveShadow = true;
    if (bidirectional) rollers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(rollers);
    const pad = 0.18;
    const span = length - pad * 2;
    const step = span / Math.max(1, rollerCount - 1);

    // Every roller on this belt turns together. Only upload new transforms
    // while the belt is actually moving, in either direction.
    function roll(distance) {
      dummy.rotation.set(Math.PI / 2, -distance / 0.05, 0);
      for (let i = 0; i < rollerCount; i++) {
        dummy.position.set(-halfL + pad + i * step, 0.99, 0);
        dummy.updateMatrix();
        rollers.setMatrixAt(i, dummy.matrix);
      }
      rollers.instanceMatrix.needsUpdate = true;
    }
    roll(0);
    const bearingInst = new THREE.InstancedMesh(
      geoCache.box(0.065, 0.065, 0.04, 0.01),
      M.aluminum,
      rollerCount * 2,
    );
    let bIdx = 0;

    for (let i = 0; i < rollerCount; i++) {
      const rx = -halfL + pad + i * step;

      for (const bz of [-0.615, 0.615]) {
        dummy.position.set(rx, 0.99, bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bearingInst.setMatrixAt(bIdx++, dummy.matrix);
      }
    }
    bearingInst.instanceMatrix.needsUpdate = true;
    parent.add(bearingInst);

    const stoppers = [];
    for (const sx of stopperXs) {
      const blade = addBox(parent, 0.055, 0.12, 0.44, M.chrome, sx, 1.02, 0, 0.01, false);
      // Under-deck pneumatic cylinder housing
      addCyl(parent, 0.045, 0.045, 0.18, M.aluminum, sx, 0.82, 0, 'y', 10, false);
      // Side optical sensor bracket & status LED on front frame
      addBox(parent, 0.07, 0.07, 0.06, M.steelDark, sx, 1.07, 0.59, 0.01, false);
      const led = addBox(parent, 0.035, 0.035, 0.025, M.ledGreen, sx, 1.07, 0.625, 0.005, false);
      stoppers.push({ blade, led, x: sx });
    }

    return { roll, stoppers, dirFwdLed, dirRevLed };
  }

  const OP10_X = beds.infeed;
  const op10 = new THREE.Group();
  op10.position.set(OP10_X, 0, WORK_Z);
  scene.add(op10);

  buildFrictionConveyor(op10, {
    length: 2.1,
    rollerCount: 9,
    legXs: [-0.95, 0.95],
    stopperXs: [0.76],
  });

  for (const sx of [-1.48, 1.48]) {
    addBox(op10, 0.09, 2.45, 0.09, M.steelDark, sx, 1.225, 0.72, 0.015, true, true);
    addBox(op10, 0.03, 1.8, 0.03, M.ledGreen, sx, 1.3, 0.77, 0.008, false);
  }
  // Bias the mip selection only on the recessed display faces. Keep
  // trilinear filtering so small glyphs stay stable during camera travel.
  function screenMaterial(map = null) {
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false, map });
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        'diffuseColor *= texture2D(map, vMapUv, -0.5);',
      );
    };
    return mat;
  }
  // Brand-free Operator HMI Control Pedestal safely outside gantry drop zone
  const hmiPed = new THREE.Group();
  hmiPed.position.set(-2.55, 0, 0.95);
  hmiPed.rotation.y = 0.42;
  op10.add(hmiPed);
  addBox(hmiPed, 0.55, 0.06, 0.55, M.steelDark, 0, 0.03, 0, 0.015);
  addCyl(hmiPed, 0.065, 0.075, 1.25, M.aluminum, 0, 0.65, 0, 'y', 14);
  const hmiHead = new THREE.Group();
  hmiHead.position.set(0, 1.38, 0.06);
  hmiHead.rotation.x = -0.35;
  hmiPed.add(hmiHead);
  addBox(hmiHead, 0.88, 0.58, 0.1, M.steelDark, 0, 0, 0, 0.03);
  const hmiTex1 = createHmiScreenTexture('LINE CONTROL // AUTO', [
    'PORTFOLIO : DOMINIK POLO',
    'STATUS    : RUNNING SMOOTHLY',
    'STATIONS  : 01 -> 06 ONLINE',
    'MODE      : AUTOMATIC',
  ]);
  extraDisposables.push(hmiTex1);
  const hmiScreenMat1 = screenMaterial(hmiTex1);
  extraDisposables.push(hmiScreenMat1);
  const hmiPanel1 = new THREE.Mesh(geoCache.plane(0.76, 0.46), hmiScreenMat1);
  hmiPanel1.position.set(0, 0.02, 0.056);
  hmiHead.add(hmiPanel1);
  addCyl(hmiHead, 0.032, 0.036, 0.04, M.ledAmber, 0.34, -0.23, 0.05, 'z', 12, false);
  addCyl(hmiHead, 0.028, 0.022, 0.03, M.ledRed, 0.34, -0.23, 0.08, 'z', 12, false);

  const OP20_X = beds.cnc;
  const op20 = new THREE.Group();
  op20.position.set(OP20_X, 0, WORK_Z);
  scene.add(op20);

  addBox(op20, 4.1, 0.76, 2.55, M.machineTrim, 0, 0.38, 0, 0.04);
  addBox(op20, 0.45, 2.18, 2.5, M.machineBody, -1.825, 1.85, 0, 0.04, true, true);
  addBox(op20, 0.45, 2.18, 2.5, M.machineBody, 1.825, 1.85, 0, 0.04, true, true);
  addBox(op20, 4.1, 2.18, 0.36, M.machineBody, 0, 1.85, -1.07, 0.04, true, true);

  addBox(op20, 4.1, 0.38, 0.28, M.machineBody, 0, 2.75, 1.12, 0.035, true, true);
  addBox(op20, 2.6, 0.035, 0.04, M.ledGreen, 0, 2.65, 1.27, 0.008, false);
  addBox(op20, 0.07, 2.15, 0.06, M.aluminum, -1.58, 1.82, 1.25, 0.01, false);
  addBox(op20, 0.07, 2.15, 0.06, M.aluminum, 1.58, 1.82, 1.25, 0.01, false);

  // Sloped Front Tinted Safety Glass Window
  const frontGlass = new THREE.Mesh(geoCache.plane(3.1, 1.78), M.glass);
  frontGlass.position.set(0, 1.66, 1.24);
  op20.add(frontGlass);

  // Dual-Leaf Automated Sliding Top Loading Hatch (Roof Y = 2.94m)
  // Closed centers: ±0.81m (width 1.62m -> meets cleanly at X=0).

  const op20HatchL = addBox(op20, 1.62, 0.08, 2.02, M.aluminum, -0.81, 2.985, 0.04, 0.02, true, true);
  const op20HatchR = addBox(op20, 1.62, 0.08, 2.02, M.aluminum, 0.81, 2.985, 0.04, 0.02, true, true);

  addBox(op20, 2.4, 0.16, 1.5, M.granite, 0, 0.84, 0, 0.02);
  addBox(op20, 1.75, 0.12, 0.72, M.aluminum, 0, 0.98, 0, 0.02);
  const op20Spindle = new THREE.Group();
  op20Spindle.position.set(-1.12, 2.2, -0.58);
  op20.add(op20Spindle);
  addCyl(op20Spindle, 0.16, 0.16, 0.56, M.steelDark, 0, 0, 0, 'y', 14);
  addCyl(op20Spindle, 0.07, 0.035, 0.28, M.chrome, 0, -0.4, 0, 'y', 12);
  addBox(op20, 2.4, 0.04, 0.08, M.ledGreenSoft, 0, 2.5, -0.85, 0.01, false);

  // Brand-free CNC Side Panel Screen
  const hmiTex2 = createHmiScreenTexture('CELL 02 // MAGAZINE', [
    'MODE   : AUTO LOADING',
    'HATCH  : INTERLOCK SAFE',
    'AXIS   : ROOF ACCESS',
    'STATUS : READY FOR PICK',
  ]);
  extraDisposables.push(hmiTex2);
  const hmiScreenMat2 = screenMaterial(hmiTex2);
  extraDisposables.push(hmiScreenMat2);
  addBox(op20, 0.4, 0.34, 0.05, M.steelDark, 1.825, 1.72, 1.25, 0.015);
  const hmiPanel2 = new THREE.Mesh(geoCache.plane(0.34, 0.26), hmiScreenMat2);
  hmiPanel2.position.set(1.825, 1.72, 1.282);
  op20.add(hmiPanel2);

  addCyl(op20, 0.025, 0.03, 0.42, M.chrome, 1.9, 3.12, 1.12, 'y', 10, false);
  const op20AndonGreen = addCyl(op20, 0.065, 0.065, 0.12, M.ledGreen, 1.9, 3.38, 1.12, 'y', 14, false);
  const op20AndonAmber = addCyl(op20, 0.065, 0.065, 0.12, M.ledOff, 1.9, 3.51, 1.12, 'y', 14, false);
  addCyl(op20, 0.065, 0.065, 0.09, M.steelDark, 1.9, 3.62, 1.12, 'y', 14, false);

  const OP30_X = beds.inspection;
  const op30 = new THREE.Group();
  op30.position.set(OP30_X, 0, WORK_Z);
  scene.add(op30);

  addBox(op30, 3.1, 0.72, 1.75, M.machineTrim, 0, 0.36, 0, 0.04);
  addBox(op30, 3.2, 0.2, 1.85, M.granite, 0, 0.82, 0, 0.025);
  addBox(op30, 2.05, 0.12, 0.88, M.aluminum, 0, 0.98, 0, 0.025); // Top surface at Y = 1.04m!

  const op30ClampPins = [];
  for (const cx of [-0.82, 0.82]) {
    for (const cz of [-0.24, 0.24]) {
      const pin = new THREE.Group();
      pin.position.set(cx, 1.0, cz);
      addBox(pin, 0.13, 0.14, 0.12, M.steelDark, 0, 0.05, 0, 0.02);
      const led = addBox(pin, 0.08, 0.03, 0.05, M.ledGreen, 0, 0.11, 0.045, 0.008, false);
      op30.add(pin);
      op30ClampPins.push({ pin, led });
    }
  }

  for (const lx of [-1.48, 1.48]) {
    addBox(op30, 0.1, 1.7, 0.12, M.steelDark, lx, 1.77, 0, 0.02, true, true);
    addBox(op30, 0.03, 1.4, 0.03, M.ledGreen, lx - Math.sign(lx) * 0.052, 1.78, 0, 0.008, false);
  }
  const op30LaserPlane = new THREE.Mesh(geoCache.plane(2.75, 0.26), M.laserPlane);
  op30LaserPlane.position.set(0, 1.6, 0.16);
  op30LaserPlane.visible = false;
  op30.add(op30LaserPlane);

  const OP35_X = beds.buffer;
  const op35 = new THREE.Group();
  op35.position.set(OP35_X, 0, WORK_Z);
  scene.add(op35);

  buildFrictionConveyor(op35, {
    length: 2.05,
    rollerCount: 8,
    legXs: [-0.82, 0.82],
    stopperXs: [0.76],
    bidirectional: false,
  });

  const OP40_X = beds.career;
  const op40 = new THREE.Group();
  op40.position.set(OP40_X, 0, WORK_Z);
  scene.add(op40);

  const op40Conv = buildFrictionConveyor(op40, {
    length: 7.2,
    rollerCount: 29,
    legXs: [-3.23, -1.32, 1.32, 3.23],
    stopperXs: [-0.65, 0.65],
    bidirectional: true,
  });

  addBox(op40, 0.14, 1.38, 0.14, M.steelDark, 2.1, 1.72, 0.66, 0.02, true, true);
  addBox(op40, 0.14, 1.38, 0.14, M.steelDark, 2.1, 1.72, -0.66, 0.02, true, true);
  addBox(op40, 0.22, 0.16, 1.48, M.steelDark, 2.1, 2.4, 0, 0.025, true, true);
  addBox(op40, 0.05, 0.04, 1.24, M.ledGreen, 2.1, 2.3, 0, 0.008, false);

  const robotBase = new THREE.Group();
  robotBase.position.set(OP40_X + 1.2, 0, -1.42);
  scene.add(robotBase);
  addCyl(robotBase, 0.42, 0.48, 0.52, M.steelDark, 0, 0.26, 0, 'y', 18);
  const robotTurret = new THREE.Group();
  robotTurret.position.set(0, 0.54, 0);
  robotBase.add(robotTurret);
  addCyl(robotTurret, 0.32, 0.36, 0.34, M.robotBody, 0, 0.17, 0, 'y', 16);
  addCyl(robotTurret, 0.35, 0.35, 0.04, M.ledGreen, 0, 0.34, 0, 'y', 18, false);

  const robotLowerArm = new THREE.Group();
  robotLowerArm.position.set(0, 0.38, 0.12);
  robotTurret.add(robotLowerArm);
  addBox(robotLowerArm, 0.22, 0.96, 0.22, M.robotBody, 0, 0.44, 0, 0.04);
  addCyl(robotLowerArm, 0.16, 0.16, 0.3, M.steelDark, 0, 0, 0, 'x', 14);

  const robotUpperArm = new THREE.Group();
  robotUpperArm.position.set(0, 0.9, 0);
  robotLowerArm.add(robotUpperArm);
  addCyl(robotUpperArm, 0.14, 0.14, 0.26, M.steelDark, 0, 0, 0, 'x', 14);
  addCyl(robotUpperArm, 0.15, 0.15, 0.04, M.ledGreen, 0, 0, 0, 'x', 14, false);
  addBox(robotUpperArm, 0.17, 0.17, 0.88, M.aluminum, 0, 0.04, 0.4, 0.03);

  const robotWrist = new THREE.Group();
  robotWrist.position.set(0, 0.04, 0.84);
  robotUpperArm.add(robotWrist);
  addCyl(robotWrist, 0.085, 0.1, 0.2, M.steelDark, 0, -0.07, 0.04, 'y', 12);
  addBox(robotWrist, 0.26, 0.075, 0.13, M.chrome, 0, -0.18, 0.04, 0.015);
  addBox(robotWrist, 0.04, 0.04, 0.08, M.ledGreen, 0, -0.2, 0.08, 0.008, false);

  // OP-50. The display has a narrow foot and can land on any calibration pad.
  // Light bars on the front repeat the selected rating even while in transit.
  const op50 = new THREE.Group();
  scene.add(op50);
  op50.position.set(beds.skills, 0, WORK_Z);
  addBox(op50, 4.52, 0.74, 1.77, M.machineTrim, 0, 0.37, 0);
  addBox(op50, 4.68, 0.22, 1.86, M.granite, 0, 0.85, 0);
  for (const z of [-0.7, 0.7]) addCyl(op50, 0.035, 0.035, 4.5, M.chrome, 0, 0.995, z, 'x');
  const indicators = [];
  for (let n = 1; n <= 5; n++) {
    const dx = slotX(n) - beds.skills;
    addBox(op50, 0.725, 0.08, 0.92, M.aluminum, dx, 1, 0, 0.014);
    addBox(op50, 0.72, 0.44, 0.03, M.steelDark, dx, 0.46, 0.9, 0.025);
    const tex = createGaugeTexture({ slot: n });
    const numberMat = screenMaterial(tex);
    extraDisposables.push(tex, numberMat);
    const number = new THREE.Mesh(geoCache.plane(0.33, 0.33), numberMat);
    number.position.set(dx, 0.46, 0.921);
    op50.add(number);
    const light = addBox(op50, 0.67, 0.06, 0.04, M.ledGreen, dx, 0.83, 0.94, 0.01, false);
    const rim = addBox(op50, 0.72, 0.025, 0.02, M.ledGreen, dx, 1, 0.46, 0.005, false);
    indicators.push({ number, numberMat, light, rim });
  }
  for (const s of [-1, 1]) {
    const x = s * 2.15;
    addBox(op50, 0.12, 0.87, 0.15, M.aluminum, x, 1.4, -0.55, 0.02, true, true);
    addBox(op50, 0.15, 0.25, 0.18, M.steelDark, x, 1.88, -0.55);
    addBox(op50, 0.06, 0.08, 0.035, M.ledGreen, x, 1.88, -0.45, 0.01, false);
  }

  // Every carrier has a standard flange. Its underside is exactly 290 mm
  // below the gripper datum. The 120 mm neck leaves space for the jaw lips.
  function makeCarrier(load) {
    const record = load.kind === 'career',
      skill = load.kind === 'skill';
    const width = record ? 1.22 : skill ? 1.84 : 1.52;
    const top = record ? 0.34 : 0.5;
    const baseWidth = record ? 1.24 : skill ? 0.66 : 1.44;
    const g = new THREE.Group();
    scene.add(g);
    addBox(g, baseWidth, 0.08, 0.7, M.aluminum, 0, -top - 0.02, 0, 0.015);
    addBox(g, width, top * 2, 0.15, M.steelDark, 0, 0, 0, 0.023);
    addBox(g, 0.84, 0.12, 0.14, M.steelDark, 0, top + 0.06, 0, 0.014);
    addBox(g, 1.16, 0.12, 0.16, M.aluminum, 0, top + 0.18, 0, 0.014);
    for (const dir of [-1, 1])
      addBox(g, 0.13, 0.025, 0.015, M.ledGreen, dir * 0.44, top + 0.18, 0.08, 0.004, false);
    const face = screenMaterial();
    const screen = new THREE.Mesh(geoCache.plane(width - 0.105, top * 2 - 0.092), face);
    screen.position.z = 0.078;
    g.add(screen);
    extraDisposables.push(face);
    return { load, g, face, index: -1 };
  }
  const carriers = [gantry.intro, ...gantry.pallets, ...gantry.records, gantry.gauge].map(makeCarrier);
  // The infeed and inspection bed can show the same project. Share the
  // texture instead of uploading identical canvases to the graphics card.
  const images = new Map();
  const projectScreens = new Map();
  let disposed = false;
  function paint(carrier) {
    const { index, kind } = carrier.load;
    let tex;
    if (kind === 'project') {
      const project = projects[index];
      if (!images.has(index)) {
        const image = new Image();
        images.set(index, image);
        image.onload = () => {
          if (disposed) return;
          projectScreens.delete(index);
          for (const c of carriers) if (c.load.kind === 'project' && c.load.index === index) paint(c);
          invalidate();
          if (paused) render();
        };
        image.src = project.img;
      }
      if (!projectScreens.has(index))
        projectScreens.set(index, createWorkpieceSlabTexture({ ...project, imageEl: images.get(index) }));
      tex = projectScreens.get(index);
    } else if (kind === 'career') tex = createCareerCarrierTexture(milestones[index]);
    else tex = createGaugeTexture(skills[index]);
    const oldIndex = carrier.index,
      old = carrier.face.map;
    carrier.index = index;
    carrier.face.map = tex;
    if (old && !carriers.some((c) => c.face.map === old)) {
      old.dispose();
      if (kind === 'project' && oldIndex !== index) {
        projectScreens.delete(oldIndex);
        const image = images.get(oldIndex);
        if (image) image.onload = null;
        images.delete(oldIndex);
      }
    }
  }

  const lab = createHomelab(scene, M, addBox, addCyl, extraDisposables);

  // Group stationary parts of each station by material, preserving moving
  // assemblies and display screens as separate objects.
  const moving = new Set([
    ...lab.moving,
    xCarriage,
    chainInst,
    chainLedInst,
    op20HatchL,
    op20HatchR,
    op20AndonGreen,
    op20AndonAmber,
    op20Spindle,
    op30LaserPlane,
    robotTurret,
    ...op30ClampPins.map((c) => c.pin),
    zMastGroup,
    xEncoderDisc,
    gripperHead,
    jawLeft,
    jawRight,
    gripLedL,
    gripLedR,
    jawPadL,
    jawPadR,
    op40Conv.dirFwdLed,
    op40Conv.dirRevLed,
    ...op40Conv.stoppers.flatMap((s) => [s.blade, s.led]),
    ...indicators.flatMap((s) => [s.rim, s.light]),
    ...carriers.map((c) => c.g),
  ]);
  scene.updateMatrixWorld(true);
  const obstacles = obstacleMeshes.map((mesh) => ({ mesh, bounds: new THREE.Box3().setFromObject(mesh) }));
  const merged = [];
  for (const cell of [
    hallGroup,
    gantryGroup,
    op10,
    op20,
    op30,
    op35,
    op40,
    robotBase,
    op50,
    ...lab.batches,
    ...carriers.map((c) => c.g),
    xCarriage,
    zMastGroup,
    gripperHead,
  ]) {
    batchStatic(cell, moving, merged);
  }

  let lightweight;
  function simplify(light) {
    lightweight = lightweightMaterials(matLib, light);
    // Concentrate the floor's lighting samples near the machines.
    const rows = [-18, -9, -5, -3, -1.5, -0.9, -0.3, 0.5, 1.2, 1.8, 2.35, 3.8, 5.5, 7.5, 10, 14, 18];
    const ground = new THREE.PlaneGeometry(72, 36, 32, rows.length - 1);
    const points = ground.attributes.position;
    for (let i = 0; i < points.count; i++) points.setY(i, -rows[Math.floor(i / 33)]);
    floorMesh.geometry = ground;
    extraDisposables.push(ground);
    renderer.shadowMap.enabled = false;
    scene.environment = null;
    envRT?.dispose();
    envRT = null;
    scene.traverse((o) => {
      if (lightweight.lit.has(o.material)) o.material = lightweight.lit.get(o.material);
    });
    for (const [key, material] of Object.entries(M)) {
      if (lightweight.lit.has(material)) M[key] = lightweight.lit.get(material);
    }
    canvasEl.parentElement.classList.add('economy');
  }
  if (lowPower) simplify(isLightInit);
  let previousBelt = 0;
  function applyMotion(clock) {
    lab.update(gantry);
    const { x, y, open, held, hatch, clamp, scan, belt, stops } = gantry;
    xCarriage.position.x = x;
    zMastGroup.position.y = y - BEAM_Y;
    xEncoderDisc.rotation.x = x * 2.4;
    matLib.screwTex.offset.y = -y * 1.1;
    const span = 0.662 + open * 0.12;
    jawLeft.position.x = -span;
    jawRight.position.x = span;
    gripLedL.material = gripLedR.material = held ? M.ledGreen : M.ledAmber;
    jawPadL.material = jawPadR.material = held ? M.ledGreen : M.chrome;
    gripperLight.position.set(x, y - 0.35, 1.05);
    op20HatchL.position.x = -0.81 - hatch * 1.32;
    op20HatchR.position.x = 0.81 + hatch * 1.32;
    op20Spindle.rotation.y = clock * 11;
    op20AndonGreen.material = hatch ? M.ledOff : M.ledGreen;
    op20AndonAmber.material = hatch ? M.ledAmber : M.ledOff;
    for (const { pin, led } of op30ClampPins) {
      pin.position.y = 0.91 + clamp * 0.12;
      led.material = clamp === 1 ? M.ledGreen : M.ledAmber;
    }
    op30LaserPlane.visible = scan > 0;
    op30LaserPlane.position.y = 1.13 + scan * 1.01;

    // Rotation about each roller's local axis follows signed belt displacement.
    if (previousBelt !== belt) op40Conv.roll(belt);
    for (const s of op40Conv.stoppers) {
      s.blade.position.y = 0.91 + stops * 0.12;
      s.led.material = stops === 1 ? M.ledGreen : M.ledAmber;
    }
    op40Conv.dirFwdLed.material = belt > previousBelt ? M.ledGreen : M.ledOff;
    op40Conv.dirRevLed.material = belt < previousBelt ? M.ledGreen : M.ledOff;
    previousBelt = belt;
    robotTurret.rotation.y = Math.sin(clock * 0.55) * 0.44;
    robotLowerArm.rotation.x = 0.12 + Math.sin(clock * 0.85) * 0.12;
    robotUpperArm.rotation.x = -0.32 + Math.cos(clock * 0.85) * 0.16;
    robotWrist.rotation.x = 0.18 - Math.cos(clock * 0.85) * 0.14;
    const level = skills[gantry.gauge.index].level;
    indicators.forEach(({ light, rim, numberMat }, i) => {
      light.material = i < level ? M.ledGreen : M.ledOff;
      rim.material = i + 1 === level ? M.ledGreen : M.ledOff;
      numberMat.color.setHex(i + 1 === level ? 0x72ff7c : 0xb6c1ba);
    });
    for (const carrier of carriers) {
      const { load, g, index } = carrier;
      if (index !== load.index) paint(carrier);
      g.position.set(load.x, load.y, WORK_Z);
    }
  }

  let width = 1,
    height = 1,
    ratios;
  const budget = createFrameBudget();
  const foregroundBudget = createFrameBudget();
  const msaa = renderer.getContext().getContextAttributes()?.antialias;
  const maxSize = Math.min(renderer.capabilities.maxTextureSize, 8192);
  let progress = 0,
    targetProgress = 0,
    pointerX = 0,
    pointerY = 0;
  let shift = 0, topInset = 0, verticalShift = 0;
  let system = 'overview';
  let followDriveUntil = null;
  const look = new THREE.Vector3(),
    targetLook = new THREE.Vector3(),
    targetEye = new THREE.Vector3();
  const temp = new THREE.Vector3();
  function frameShot(dt, snap = false) {
    const compact = mobileMq.matches;
    const path = compact ? compactShots : shots;
    // Filter the path parameter before interpolation. Skipping two stations
    // therefore follows the same track as normal scrolling, in either direction.
    const delta = targetProgress - progress;
    progress += snap ? delta : THREE.MathUtils.clamp(delta * (1 - Math.exp(-9 * dt)), -dt * 2.75, dt * 2.75);
    const i = Math.min(path.length - 2, Math.floor(progress));
    const a = path[i],
      b = path[i + 1],
      t = smooth(progress - i);
    targetEye.fromArray(a.pos).lerp(temp.fromArray(b.pos), t);
    targetLook.fromArray(a.look).lerp(temp.fromArray(b.look), t);
    const weight = smooth(Math.max(0, 1 - Math.abs(1 - progress)));
    // Track the actual carriage through the CNC hatch and across the fixture.
    const dx =
      THREE.MathUtils.clamp(
        gantry.x - beds.inspection,
        beds.cnc - beds.inspection,
        beds.buffer - beds.inspection,
      ) * weight;
    targetEye.x += dx * 0.69;
    targetLook.x += dx * 0.88;
    // Follow the loaded arm in a shallow arc without losing the floor label.
    const labWeight = smooth(Math.max(0, 1 - Math.abs(4 - progress)));
    const swing = labWeight * (gantry.armX - 21.98) / (beds.rack - 21.98);
    targetEye.x += 1.24 * swing;
    targetEye.z -= 0.25 * swing;
    targetLook.x += 0.22 * swing;
    let desiredFov = a.fov + (b.fov - a.fov) * t;
    // Keep the rack tab selected while the camera follows the full transfer.
    if (gantry.phase === followDriveUntil) followDriveUntil = null;
    const detail = followDriveUntil ? null : lab.views[system];
    const inset = detail && compact ? topInset * labWeight : 0;
    if (detail && labWeight > 0) {
      targetEye.lerp(temp.fromArray(detail.pos), labWeight);
      targetLook.lerp(temp.fromArray(detail.look), labWeight);
      desiredFov += (detail.fov - desiredFov) * labWeight;
    }
    const introWeight = 1 - smooth(Math.min(progress, 1));
    const introOffset = compact ? 0 : THREE.MathUtils.clamp((1.98 - camera.aspect) * 0.24, 0, 0.052);
    const desiredShift = a.shift + (b.shift - a.shift) * t - introOffset * introWeight;
    let scale = compact
      ? Math.max(1, (1.22 + 0.31 * introWeight + 0.12 * labWeight) / camera.aspect)
      : Math.max(1, (1.58 + 0.25 * introWeight + 0.11 * labWeight) / camera.aspect);
    // On portrait phones the sticky header covers the top of the canvas.
    // Centre close-ups in its visible area, including the two rack radios.
    if (inset) scale *= height / (height - inset * 0.8);
    targetEye.sub(targetLook).multiplyScalar(scale).add(targetLook);
    if (!compact) {
      targetEye.x += pointerX * (detail ? 0.15 : 0.32);
      targetEye.y += pointerY * 0.15;
      targetLook.x += pointerX * 0.1;
    }
    const ease = snap ? 1 : 1 - Math.exp(-8 * dt);
    camera.position.lerp(targetEye, ease);
    look.lerp(targetLook, ease);
    camera.lookAt(look);
    camera.fov += (desiredFov - camera.fov) * ease;
    shift += (desiredShift - shift) * ease;
    verticalShift += (-inset / 2 - verticalShift) * ease;
    camera.setViewOffset(width, height, width * shift, verticalShift, width, height);

    return (
      Math.abs(targetProgress - progress) < 1e-5 &&
      camera.position.distanceToSquared(targetEye) < 1e-6 &&
      look.distanceToSquared(targetLook) < 1e-6 &&
      Math.abs(shift - desiredShift) < 0.00005
    );
  }
  let idle = false,
    backdrop = null;
  const background = scene.background;
  // At these two camera stops the moving assemblies are entirely in
  // front of the hall. Preserve the full depth buffer everywhere else.
  const railLayer = 1,
    skillLayer = 2;
  for (const part of [xCarriage, chainInst, chainLedInst, carriers[0].g])
    part.traverse((o) => o.layers.set(railLayer));
  for (const part of [
    carriers.at(-1).g,
    ...indicators.flatMap(({ number, light, rim }) => [number, light, rim]),
  ])
    part.traverse((o) => o.layers.set(skillLayer));
  for (const layer of [railLayer, skillLayer]) {
    camera.layers.enable(layer);
    keyLight.shadow.camera.layers.enable(layer);
  }
  const allLayers = camera.layers.mask;
  function invalidate() {
    idle = false;
    if (!raf) resume();
    if (!backdrop) return;
    backdrop.remove();
    backdrop = null;
    scene.background = background;
    camera.layers.mask = allLayers;
  }
  function resolution(sharp, foregroundOnly = false) {
    const dpr = poster
      ? 1
      : sharp
        ? ratios.still
        : foregroundOnly
          ? foregroundBudget.ratio(ratios)
          : budget.ratio(ratios);
    // setDrawingBufferSize changes both dimensions and the pixel ratio in a
    // single allocation, avoiding a second intermediate full-size buffer.
    if (
      renderer.getPixelRatio() !== dpr ||
      canvasEl.width !== Math.floor(width * dpr) ||
      canvasEl.height !== Math.floor(height * dpr)
    )
      renderer.setDrawingBufferSize(width, height, dpr);
  }
  function resize() {
    const w = canvasEl.clientWidth || 1,
      h = canvasEl.clientHeight || 1;
    const density = devicePixelRatio || 1;
    if (w === width && h === height && density === lastDensity) return;
    width = w;
    height = h;
    const line = canvasEl.closest('.line-view');
    topInset = line ? Math.max(0, -parseFloat(getComputedStyle(line).top) || 0) : 0;
    lastDensity = density;
    ratios = pixelRatios(width, height, density, msaa, maxSize);
    invalidate();
    budget.reset();
    foregroundBudget.reset();
    resolution(paused);
    camera.aspect = width / height;
    if (paused) {
      frameShot(0, true);
      render();
    }
  }
  function pointer(e) {
    if (e.pointerType !== 'mouse' || paused || mobileMq.matches) return;
    if (!raf) resume();
    pointerX = (e.clientX / innerWidth) * 2 - 1;
    pointerY = 1 - (e.clientY / innerHeight) * 2;
  }
  let raf,
    last,
    clock = 0,
    paused = false,
    lastDensity,
    overload = 0,
    sampled = false,
    wasResting = false,
    lastPhase = '',
    lastStation = '';
  function render() {
    updateRail(gantry.x);
    renderer.render(scene, camera);
  }
  function cacheHall() {
    const still = document.createElement('canvas');
    const ctx = still.getContext('2d', { alpha: false });
    if (!ctx) return;
    resolution(true);
    camera.layers.disable(railLayer);
    if (gantry.station === 'skills') camera.layers.disable(skillLayer);
    render();
    // Resolve the supersampled hall once. Rescaling four times as many
    // pixels in the compositor on every frame would waste fill rate.
    still.width = Math.floor(width * ratios.native);
    still.height = Math.floor(height * ratios.native);
    still.className = 'hall-backdrop';
    still.style.width = width + 'px';
    still.style.height = height + 'px';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvasEl, 0, 0, still.width, still.height);
    canvasEl.before(still);
    backdrop = still;
    scene.background = null;
    camera.layers.set(railLayer);
    if (gantry.station === 'skills') camera.layers.enable(skillLayer);
  }
  const resting = new Set(['Measured', 'Clamped', 'Presenting', 'Installed', 'Unloaded', 'Online']);
  let startCheck;
  function animate(ts) {
    try {
      drawFrame(ts);
    } catch (error) {
      if (!onFailure) throw error;
      onFailure(error);
    }
  }
  function drawFrame(ts) {
    if (paused || disposed || document.hidden) return;
    const elapsed = last == null ? 0 : Math.max(0, (ts - last) / 1000);
    last = ts;
    if (elapsed > 0 && startCheck) {
      clearTimeout(startCheck);
      startCheck = undefined;
    }
    if (sampled) {
      (backdrop ? foregroundBudget : budget).sample(elapsed, ratios);
      // Avoid dropping physical lighting for an isolated shader compile or
      // image decode. Switch only after sustained overload.
      if (!lightweight) {
        overload = elapsed > 1 / 28 ? overload + (elapsed > 0.095 ? 3 : 1) : Math.max(0, overload - 1);
        if (overload >= 12) {
          simplify(document.documentElement.dataset.theme === 'light');
          budget.reset();
        }
      }
    }
    const dt = Math.min(0.13, elapsed);
    controller.advance(dt);
    const settled = frameShot(dt);
    const parked = resting.has(gantry.phase);
    const atRest = settled && parked;
    const fixedView =
      (targetProgress === 0 && gantry.station === 'home') ||
      (targetProgress === 3 && gantry.station === 'skills');
    // Keep a single opaque surface on phones. A WebGL-to-2D copy can
    // stall or be unavailable in mobile browsers, even with working WebGL.
    const cache =
      !phone &&
      lightweight &&
      settled &&
      fixedView &&
      (backdrop || (!parked && [...images.values()].every((image) => image.complete)));
    sampled = !atRest && !(cache && !backdrop);
    if (!cache && backdrop) invalidate();
    if (!idle || !atRest) {
      if (!parked && !backdrop) clock += dt;
      applyMotion(clock);
      if (!parked || !wasResting) renderer.shadowMap.needsUpdate = true;
      wasResting = parked;
      if (cache && !backdrop) cacheHall();
      resolution(atRest, !!backdrop);
      render();
    }
    idle = atRest;
    if (gantry.phase !== lastPhase || gantry.station !== lastStation) {
      lastPhase = gantry.phase;
      lastStation = gantry.station;
      onTelemetry?.(lastPhase, lastStation);
    }
    // Stop requesting frames when a carrier has settled. The first frame
    // after a wake-up has no delta, so give the controller one more tick.
    raf = atRest && elapsed > 0 ? 0 : requestAnimationFrame(animate);
  }
  function resume() {
    cancelAnimationFrame(raf);
    clearTimeout(startCheck);
    raf = 0;
    last = undefined;
    sampled = false;
    if (poster || document.hidden || paused || disposed) return;
    raf = requestAnimationFrame(animate);
    // The initial synchronous render alone does not mean playback works.
    // Check once per wake, never poll a resting or backgrounded scene.
    if (phone && onFailure) {
      startCheck = setTimeout(() => {
        if (!document.hidden && !paused && !disposed) onFailure(new Error('No animation frames received.'));
      }, 8000);
    }
  }
  function restorePage(event) {
    if (!event.persisted || disposed) return;
    // A cached page can return with an old animation handle and a cleared
    // drawing buffer. Redraw even when the carrier was already at rest.
    idle = false;
    if (paused) render();
    else resume();
  }
  function theme(light) {
    invalidate();
    const bg = light ? 0xebf1f5 : 0x090d0b;
    scene.background.setHex(bg);
    scene.fog.color.setHex(bg);
    scene.fog.density = light ? 0.015 : 0.019;
    renderer.toneMappingExposure = light ? 1.06 : 1.18;
    hemiLight.color.setHex(light ? 0xf7fbff : 0xdcece2);
    hemiLight.groundColor.setHex(light ? 0x97a6b7 : 0x1a241e);
    hemiLight.intensity = light ? 1.15 : 1.02;
    keyLight.intensity = light ? 2.4 : 3.4;
    rimLight.color.setHex(light ? 0xcee2ff : 0xa2f5ae);
    rimLight.intensity = light ? 0.55 : 1.45;
    gripperLight.intensity = light ? 1.4 : 3.4;
    cncInnerLight.intensity = light ? 1.4 : 3.8;
    op30Light.intensity = light ? 0.8 : 2.6;
    op40RobotLight.intensity = light ? 0.9 : 3.4;
    op50Light.intensity = light ? 0.9 : 2.9;
    labLight.intensity = light ? 1.8 : 5;
    matLib.setTheme(light);
    markings.setTheme(light);
    if (lightweight) lightweight.setTheme(light);
    else {
      envRT.dispose();
      envRT = createFactoryEnvironment(renderer, light);
      scene.environment = envRT.texture;
    }
    render();
  }

  const observer = new ResizeObserver(resize);
  resize();
  frameShot(0, true);
  applyMotion(0);
  if (!poster) {
    render();
    observer.observe(canvasEl);
    window.addEventListener('resize', resize);
    window.addEventListener('pageshow', restorePage);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pointermove', pointer, { passive: true });
    resume();
  }

  return {
    previewFrame(seconds) {
      if (renderer.getPixelRatio() !== 0.5) renderer.setDrawingBufferSize(width, height, 0.5);
      controller.advance(seconds);
      frameShot(0, true);
      applyMotion(0);
      renderer.shadowMap.needsUpdate = true;
      render();
      return canvasEl.toDataURL('image/png').split(',')[1];
    },
    async posterImage(density = 1, stop = 0) {
      await Promise.all([...images.values()].map((image) => image.decode()));
      projectScreens.clear();
      for (const carrier of carriers) paint(carrier);
      if (stop) {
        const station = ['home', 'projects', 'about', 'skills', 'homelab', 'contact'][stop];
        controller.select({ station, project: 0, milestone: 0, skill: 0, level: skills[0].level });
        controller.advance(30);
        targetProgress = stop;
        frameShot(0, true);
        applyMotion(0);
        // A still cannot reflect a visitor's selection. Show the empty
        // measurement bed instead of implying a rating for every skill.
        if (station === 'skills') {
          carriers.at(-1).g.visible = false;
          for (const { light, rim, numberMat } of indicators) {
            light.material = rim.material = M.ledOff;
            numberMat.color.setHex(0xb6c1ba);
          }
        }
        renderer.shadowMap.needsUpdate = true;
      }
      renderer.setDrawingBufferSize(width, height, density);
      render();
      return canvasEl.toDataURL('image/webp', stop ? 0.85 : 0.94).split(',')[1];
    },
    select(request) {
      if (backdrop && request.station === gantry.station) {
        idle = false;
        if (!raf) resume();
      } else if (idle || backdrop) invalidate();
      system = request.station === 'homelab' ? request.system ?? 'overview' : 'overview';
      if (system !== 'unraid') followDriveUntil = null;
      else if (request.followDrive) followDriveUntil = request.loadDrive ? 'Installed' : 'Unloaded';
      controller.select(request);
    },
    setProgress(value) {
      const next = THREE.MathUtils.clamp(value, 0, shots.length - 1);
      if (next !== targetProgress && !raf) resume();
      targetProgress = next;
    },
    theme,
    pause(value) {
      paused = value;
      if (paused) {
        invalidate();
        resolution(true);
        render();
      }
      resume();
    },
    // Read-only geometry checks for the browser tests. Do no AABB work during playback.
    inspect() {
      scene.updateMatrixWorld(true);
      const collisions = [];
      const parts = [gripperHead, ...carriers.map((c) => c.g)].map((part) => ({
        id: part.id,
        box: new THREE.Box3().setFromObject(part).expandByScalar(-0.002),
      }));
      for (let i = 1; i < parts.length; i++) {
        for (const other of parts.slice(i + 1)) {
          if (parts[i].box.intersectsBox(other.box))
            collisions.push({ carrier: parts[i].id, other: other.id });
        }
      }
      for (const { mesh, bounds } of obstacles) {
        if (moving.has(mesh)) bounds.setFromObject(mesh);
        for (const part of parts) {
          if (bounds.intersectsBox(part.box))
            collisions.push({ mesh: mesh.id, at: bounds.min.toArray(), part: part.id });
        }
      }
      return {
        collisions,
        position: camera.position.toArray(),
        phase: gantry.phase,
        gauge: gantry.gauge.x,
        skill: gantry.gauge.index,
        selected: gantry.held?.index,
        station: gantry.station,
        system,
        progress,
        x: gantry.x,
        y: gantry.y,
        held: gantry.held?.kind,
        draws: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        resolution: [canvasEl.width, canvasEl.height],
        idle,
        lightweight: !!lightweight,
      };
    },
    dispose() {
      disposed = true;
      invalidate();
      cancelAnimationFrame(raf);
      clearTimeout(startCheck);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pageshow', restorePage);
      window.removeEventListener('pointermove', pointer);
      document.removeEventListener('visibilitychange', resume);
      for (const tex of new Set(carriers.map((c) => c.face.map))) tex?.dispose();
      projectScreens.clear();
      for (const image of images.values()) image.onload = null;
      images.clear();
      for (const d of [...extraDisposables, ...merged]) d.dispose();
      scene.traverse((m) => {
        if (m.isInstancedMesh) m.dispose();
      });
      geoCache.dispose();
      matLib.dispose();
      envRT?.dispose();
      lightweight?.dispose();
      canvasEl.parentElement.classList.remove('economy');
      keyLight.shadow.dispose();
      renderer.dispose();
    },
  };
}

function batchStatic(root, moving, disposables) {
  const groups = new Map();
  function visit(o) {
    if (o !== root && moving.has(o)) return;
    if (o.isMesh && !o.isInstancedMesh && !o.material.transparent) {
      if (!groups.has(o.material)) groups.set(o.material, []);
      groups.get(o.material).push(o);
    }
    o.children.forEach(visit);
  }
  root.updateWorldMatrix(true, true);
  visit(root);
  const inverse = root.matrixWorld.clone().invert();
  for (const [material, parts] of groups) {
    if (parts.length < 2) continue;
    const positions = [],
      normals = [],
      uv = [],
      indices = [];
    let cast = false;
    for (const mesh of parts) {
      const g = mesh.geometry
        .clone()
        .applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
      const offset = positions.length / 3;
      positions.push(...g.attributes.position.array);
      normals.push(...g.attributes.normal.array);
      uv.push(...g.attributes.uv.array);
      for (const id of g.index.array) indices.push(id + offset);
      cast ||= mesh.castShadow;
      mesh.removeFromParent();
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    const merged = new THREE.Mesh(geo, material);
    merged.castShadow = cast;
    merged.receiveShadow = true;
    root.add(merged);
    disposables.push(geo);
  }
}
