import * as THREE from 'three';
import { groundHeightAt, WATER_LEVEL } from './terrainMath';
import type { TextureBundle } from './textures';
import type { WildlifeEntity } from './wildlifeDetection';
import { createWildlifeTextureLibrary } from './wildlifeTextures';

export interface CollectibleCrabInfo {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
}

export interface WildlifeSystemRig {
  group: THREE.Group;
  getEntities: () => readonly WildlifeEntity[];
  getCollectibleCrabs: () => CollectibleCrabInfo[];
  collectCrab: (crabId: string) => boolean;
  update: (params: {
    dt: number;
    time: number;
    playerPos: THREE.Vector3;
    dogPos: THREE.Vector3;
    onDolphinSplash?: (x: number, z: number) => void;
    onCrabTrack?: (x: number, y: number, z: number, yaw: number) => void;
    onCrocRipple?: (x: number, y: number, z: number, heavy?: boolean) => void;
  }) => void;
  dispose: () => void;
}

interface CrabLegJointRig {
  coxa: THREE.Group;
  merus: THREE.Group;
  tibia: THREE.Group;
  side: -1 | 1;
  index: number; // 0..3 front-to-back (4 pairs = 8 walking legs!)
  baseYaw: number;
}

interface CrabClawRig {
  shoulder: THREE.Group;
  dactyl: THREE.Group;
  side: -1 | 1;
}

interface CrabActor {
  entity: WildlifeEntity;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  legs: CrabLegJointRig[];
  clawL: CrabClawRig;
  clawR: CrabClawRig;
  eyeStalkL: THREE.Group;
  eyeStalkR: THREE.Group;
  shadow: THREE.Mesh;
  homeX: number;
  homeZ: number;
  burrowX: number;
  burrowZ: number;
  moveDir: number;
  moveTimer: number;
  pauseTimer: number;
  buryDepth: number;
  targetBuryDepth: number;
  phase: number;
  trackAccum: number;
  collected: boolean;
  respawnTimer: number;
}

interface CrocLegRig {
  hip: THREE.Group;
  knee: THREE.Group;
  foot: THREE.Group;
  side: -1 | 1;
  isFront: boolean;
}

interface CrocodileActor {
  entity: WildlifeEntity;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  lowerJaw: THREE.Group;
  tailSegs: THREE.Group[];
  legs: CrocLegRig[];
  shadow: THREE.Mesh;
  patrolPhase: number;
  yaw: number;
  jawOpen: number;
  rippleAccum: number;
  stateMode: 'basking' | 'patrolling' | 'swimming' | 'alert';
  stateTimer: number;
  submergeFactor: number;
}

interface DolphinActor {
  entity: WildlifeEntity;
  root: THREE.Group;
  tailFluke: THREE.Group;
  orbitAngle: number;
  orbitRadiusX: number;
  orbitRadiusZ: number;
  centerX: number;
  centerZ: number;
  angularSpeed: number;
  jumpCycle: number;
  jumpPeriod: number;
  wasAboveWater: boolean;
}

interface SplashRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  maxScale: number;
  active: boolean;
}

/**
 * Builds a custom sculpted trapezoidal-oval crab carapace BufferGeometry
 * with realistic anterolateral marginal teeth, dorsal curvature, and tapered posterior edge.
 */
function createSculptedCrabCarapaceGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.115, 22, 14);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / 0.115;
    const ny = y / 0.115;
    const nz = z / 0.115;

    // Wider anteriorly (front z > 0) and gracefully tapered posteriorly (z < 0)
    const widthProfile = 1.28 + nz * 0.22 - nz * nz * 0.14;
    x *= widthProfile;

    // Slightly flattened dome on top, recessed flatter ventral sternum underneath
    if (ny >= 0) {
      y = Math.pow(ny, 0.85) * 0.056 * (1 - 0.14 * nx * nx);
      // Subtle branchial lobes & central cardiac sulcus indentation
      const sulcus = Math.exp(-Math.pow(nz * 2.4, 2)) * Math.exp(-Math.pow(nx * 2.6, 2)) * 0.008;
      y -= sulcus;
    } else {
      y *= 0.26;
    }

    // Sub-orbital indentations at front edge (+Z) and slight anterolateral serration
    if (nz > 0.55) {
      const orbitNotch = Math.exp(-Math.pow((Math.abs(nx) - 0.38) * 6.5, 2)) * 0.012;
      z -= orbitNotch;
    }
    const edgeTooth = Math.sin(nz * 14) * 0.003 * Math.max(0, Math.abs(nx) - 0.72);
    x += Math.sign(x) * edgeTooth;
    z *= 0.88;

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic sculpted muscular crocodile torso lofted along Z
 * (broad ribbed mid-body tapering smoothly to muscular neck & pelvic base).
 */
function createSculptedCrocTorsoGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.32, 0.28, 1.56, 20, 14, false);
  geo.rotateX(Math.PI / 2); // Align along Z (-0.78 tail to +0.78 neck)
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const t = z / 0.78; // -1 (pelvis) .. +1 (neck)

    // Muscular barrel mid-torso, slight waist at hips, sturdy thick neck
    const girth = 1.0 - 0.28 * t * t + 0.07 * Math.sin(t * Math.PI);
    const widthScale = 1.24 * girth;
    const heightScale = 0.66 * girth;

    x *= widthScale;
    // Slightly flatter ventral belly (y < 0) and subtly ridged dorsal back (y > 0)
    if (y < 0) {
      y *= heightScale * 0.78;
    } else {
      const spineArch = Math.exp(-Math.pow(x / 0.16, 2)) * 0.022 * (1 - 0.3 * t * t);
      y = y * heightScale + spineArch;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic broad, tapering saltwater crocodile cranium + elongated snout
 * with nasal ridges, orbital brow bosses, and distinct jaw line (zero cartoon rounding).
 */
function createSculptedCrocSkullGeo(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.42, 0.20, 0.92, 12, 6, 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i); // -0.46 (occiput) .. +0.46 (snout tip)
    const t = (z + 0.46) / 0.92; // 0 = back of skull, 1 = snout tip

    // Broad muscular jaw rear (0..0.32), tapering into elongated snout (0.35..0.92), slight bulbous nostril tip
    let widthFactor = 1.0;
    if (t < 0.32) {
      widthFactor = 0.88 + 0.16 * Math.sin((t / 0.32) * Math.PI * 0.5);
    } else {
      const st = (t - 0.32) / 0.68;
      // Subtle characteristic saltwater croc maxillary constriction then slight tip swell
      const swell = Math.exp(-Math.pow((st - 0.9) * 7.5, 2)) * 0.09;
      widthFactor = 1.04 - st * 0.62 + swell;
    }
    x *= widthFactor;

    // Sloped cranial profile: raised eye-socket brow ridge around t=0.22..0.34, lower flat snout
    let topProfile = 1.0;
    if (t < 0.36) {
      const brow = Math.exp(-Math.pow((t - 0.26) * 11, 2)) * 0.42;
      topProfile = 0.92 + brow;
    } else {
      const st = (t - 0.36) / 0.64;
      const nostrilBoss = Math.exp(-Math.pow((st - 0.92) * 12, 2)) * 0.18;
      topProfile = 0.68 - st * 0.3 + nostrilBoss;
    }

    if (y > 0) {
      // Rounded organic dorsal cross-section instead of flat box top
      const xNorm = Math.min(1, Math.abs(x) / Math.max(0.05, 0.21 * widthFactor));
      const bevel = Math.sqrt(Math.max(0.15, 1 - xNorm * xNorm * 0.55));
      y = y * topProfile * bevel;
    } else {
      // Subtle sinusoidal crocodilian upper jaw festooning along the tooth line
      const festoon = Math.sin(t * Math.PI * 3.0) * 0.014 * (t > 0.25 ? 1 : 0);
      y = y * (0.48 - t * 0.18) + festoon;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the living Tropical Island Wildlife System:
 * - Anatomically sculpted, multi-segment tropical beach crabs with 8 jointed walking legs,
 *   asymmetric pincers, eye stalks, sand burrows, sand tracks, and catch/respawn mechanics
 * - Anatomically sculpted ~3.7m saltwater crocodile with procedural osteoderm PBR scales,
 *   articulated jaw & teeth, multi-segment legs, muscular tapering tail, swimming/basking & water ripples
 * - Graceful pod of 3 offshore leaping dolphins with splash rings
 */
export function createWildlifeSystem(
  scene: THREE.Scene,
  textures: TextureBundle,
): WildlifeSystemRig {
  const group = new THREE.Group();
  group.name = 'TropicalWildlife';
  scene.add(group);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const wildlifeTex = createWildlifeTextureLibrary(4);
  disposables.push(wildlifeTex);

  // ============================================================================
  // PHYSICALLY BASED WILDLIFE MATERIALS (Calibrated natural biological roughness)
  // ============================================================================
  const crabCarapaceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wildlifeTex.crabShell.albedo,
      normalMap: wildlifeTex.crabShell.normal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: wildlifeTex.crabShell.roughness,
      roughness: 0.72,
      metalness: 0.03,
      envMapIntensity: 0.34,
    }),
  );
  const crabLegMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb96844,
      normalMap: wildlifeTex.crabShell.normal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.68,
      metalness: 0.02,
      envMapIntensity: 0.28,
    }),
  );
  const crabClawTipMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd6b593,
      roughness: 0.48,
      metalness: 0.03,
      envMapIntensity: 0.35,
    }),
  );
  const crabEyeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0f1215,
      roughness: 0.12,
      metalness: 0.15,
      envMapIntensity: 0.65,
    }),
  );
  const burrowDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4a3d2b,
      roughness: 0.96,
      metalness: 0.0,
    }),
  );
  const burrowRimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xbba47d,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );

  // Saltwater Crocodile PBR Materials (dynamic waterline wetness updated smoothly!)
  const crocDorsalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wildlifeTex.crocDorsal.albedo,
      normalMap: wildlifeTex.crocDorsal.normal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: wildlifeTex.crocDorsal.roughness,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.38,
    }),
  );
  const crocScuteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2b3324,
      normalMap: wildlifeTex.crocDorsal.normal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.35,
    }),
  );
  const crocBellyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wildlifeTex.crocBelly.albedo,
      normalMap: wildlifeTex.crocBelly.normal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: wildlifeTex.crocBelly.roughness,
      roughness: 0.68,
      metalness: 0.03,
      envMapIntensity: 0.3,
    }),
  );
  const crocMouthInnerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b6e5c,
      roughness: 0.42,
      metalness: 0.02,
    }),
  );
  const crocToothMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6dec8,
      roughness: 0.28,
      metalness: 0.04,
    }),
  );
  const crocEyeIrisMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa49246,
      roughness: 0.14,
      metalness: 0.08,
      envMapIntensity: 0.7,
    }),
  );
  const crocPupilMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0a0b09,
      roughness: 0.1,
    }),
  );
  const crocClawMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d1c19,
      roughness: 0.44,
      metalness: 0.06,
    }),
  );

  const dolphinBackMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4d6c82,
      roughness: 0.22,
      metalness: 0.12,
      envMapIntensity: 0.85,
    }),
  );
  const dolphinBellyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc9d7df,
      roughness: 0.26,
      metalness: 0.06,
      envMapIntensity: 0.65,
    }),
  );

  const contactShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const entities: WildlifeEntity[] = [];

  // ============================================================================
  // 1. REALISTIC TROPICAL BEACH CRABS (6 articulated crabs + coastal sand burrows)
  // ============================================================================
  const carapaceGeo = track(createSculptedCrabCarapaceGeo());
  const sternumGeo = track(new THREE.CylinderGeometry(0.085, 0.072, 0.024, 12));
  const merusGeo = track(new THREE.CylinderGeometry(0.011, 0.014, 0.088, 6));
  merusGeo.rotateZ(Math.PI / 2);
  const tibiaGeo = track(new THREE.CylinderGeometry(0.0055, 0.0105, 0.095, 6));
  tibiaGeo.rotateZ(Math.PI / 2);
  const clawArmGeo = track(new THREE.CylinderGeometry(0.015, 0.019, 0.072, 7));
  const clawPalmGeo = track(new THREE.SphereGeometry(0.032, 10, 8));
  const clawFingerGeo = track(new THREE.ConeGeometry(0.013, 0.062, 7));
  const eyeStalkGeo = track(new THREE.CylinderGeometry(0.0045, 0.006, 0.036, 6));
  const eyeCorneaGeo = track(new THREE.SphereGeometry(0.008, 8, 8));
  const mouthPartGeo = track(new THREE.BoxGeometry(0.022, 0.014, 0.016));
  const crabShadowGeo = track(new THREE.CircleGeometry(0.21, 14));
  crabShadowGeo.rotateX(-Math.PI / 2);
  const burrowHoleGeo = track(new THREE.CircleGeometry(0.11, 12));
  burrowHoleGeo.rotateX(-Math.PI / 2);
  const burrowRimGeo = track(new THREE.TorusGeometry(0.115, 0.026, 6, 14));
  burrowRimGeo.rotateX(Math.PI / 2);

  const crabHomes: { x: number; z: number; bx: number; bz: number; scale: number }[] = [
    { x: -6.5, z: 36.8, bx: -7.9, bz: 35.6, scale: 1.02 },
    { x: 4.2, z: 37.6, bx: 5.8, bz: 36.4, scale: 0.94 },
    { x: 12.8, z: 36.2, bx: 14.1, bz: 34.8, scale: 1.08 },
    { x: -14.5, z: 39.2, bx: -15.6, bz: 37.8, scale: 0.96 },
    { x: 18.5, z: 39.0, bx: 19.8, bz: 37.5, scale: 1.05 },
    { x: -2.4, z: 39.8, bx: -3.6, bz: 38.4, scale: 0.9 },
  ];

  const crabs: CrabActor[] = crabHomes.map((home, idx) => {
    // Small natural beach crab burrow near home territory
    const bGy = Math.max(0.16, groundHeightAt(home.bx, home.bz));
    const burrowGroup = new THREE.Group();
    burrowGroup.position.set(home.bx, bGy + 0.008, home.bz);
    const hole = new THREE.Mesh(burrowHoleGeo, burrowDarkMat);
    hole.position.y = 0.006;
    const rim = new THREE.Mesh(burrowRimGeo, burrowRimMat);
    rim.scale.set(1.15, 1.0, 0.55);
    rim.position.y = 0.008;
    burrowGroup.add(hole, rim);
    group.add(burrowGroup);

    const root = new THREE.Group();
    const gy = Math.max(0.08, groundHeightAt(home.x, home.z));
    root.position.set(home.x, gy, home.z);
    root.scale.setScalar(home.scale);
    group.add(root);

    const shadow = new THREE.Mesh(crabShadowGeo, contactShadowMat);
    shadow.position.y = 0.014;
    root.add(shadow);

    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = 0.068; // Natural clearance above sand so bent legs touch sand cleanly
    root.add(bodyGroup);

    // Anatomically sculpted dorsal carapace + ventral sternum
    const carapace = new THREE.Mesh(carapaceGeo, crabCarapaceMat);
    carapace.castShadow = true;
    carapace.receiveShadow = true;
    bodyGroup.add(carapace);

    const sternum = new THREE.Mesh(sternumGeo, crabClawTipMat);
    sternum.position.y = -0.018;
    sternum.scale.set(1.12, 1.0, 0.84);
    bodyGroup.add(sternum);

    // Subtle anterior mouthparts (maxillipeds)
    for (const sx of [-0.018, 0.018]) {
      const mp = new THREE.Mesh(mouthPartGeo, crabLegMat);
      mp.position.set(sx, -0.012, 0.095);
      mp.rotation.y = sx > 0 ? -0.18 : 0.18;
      bodyGroup.add(mp);
    }

    // Slender articulated eye stalks recessed in orbital notches
    const buildEyeStalk = (side: -1 | 1) => {
      const stalkGroup = new THREE.Group();
      stalkGroup.position.set(side * 0.044, 0.022, 0.088);
      const stalk = new THREE.Mesh(eyeStalkGeo, crabLegMat);
      stalk.position.y = 0.016;
      stalk.rotation.z = -side * 0.24;
      const cornea = new THREE.Mesh(eyeCorneaGeo, crabEyeMat);
      cornea.position.set(side * 0.006, 0.034, 0.004);
      stalkGroup.add(stalk, cornea);
      bodyGroup.add(stalkGroup);
      return stalkGroup;
    };
    const eyeStalkL = buildEyeStalk(-1);
    const eyeStalkR = buildEyeStalk(1);

    // Two distinct asymmetric articulated pincer claws (crusher & cutter chelipeds)
    const buildCheliped = (side: -1 | 1, scaleBoost: number): CrabClawRig => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.098, -0.006, 0.064);

      const arm = new THREE.Mesh(clawArmGeo, crabLegMat);
      arm.rotation.z = side * 0.95;
      arm.rotation.y = -side * 0.55;
      arm.position.set(side * 0.028, -0.006, 0.026);
      arm.castShadow = true;
      shoulder.add(arm);

      const chelaGroup = new THREE.Group();
      chelaGroup.position.set(side * 0.056, -0.006, 0.064);
      chelaGroup.rotation.y = -side * 0.42;
      chelaGroup.scale.setScalar(scaleBoost);
      shoulder.add(chelaGroup);

      const palm = new THREE.Mesh(clawPalmGeo, crabCarapaceMat);
      palm.scale.set(0.82, 0.68, 1.38);
      palm.castShadow = true;
      chelaGroup.add(palm);

      // Fixed lower pollex finger
      const pollex = new THREE.Mesh(clawFingerGeo, crabClawTipMat);
      pollex.rotation.x = Math.PI * 0.5;
      pollex.rotation.z = side * 0.22;
      pollex.position.set(-side * 0.006, -0.008, 0.056);
      chelaGroup.add(pollex);

      // Movable upper dactyl pincer finger
      const dactyl = new THREE.Group();
      dactyl.position.set(0, 0.008, 0.028);
      const dactylMesh = new THREE.Mesh(clawFingerGeo, crabClawTipMat);
      dactylMesh.rotation.x = Math.PI * 0.48;
      dactylMesh.rotation.z = side * 0.16;
      dactylMesh.position.set(-side * 0.004, 0.004, 0.028);
      dactyl.add(dactylMesh);
      chelaGroup.add(dactyl);

      bodyGroup.add(shoulder);
      return { shoulder, dactyl, side };
    };
    const clawL = buildCheliped(-1, idx % 2 === 0 ? 1.06 : 0.92);
    const clawR = buildCheliped(1, idx % 2 === 0 ? 0.92 : 1.06);

    // EIGHT anatomically segmented walking legs (4 pairs: coxa -> merus -> arched tibia/dactylus!)
    const legs: CrabLegJointRig[] = [];
    const legSpecs = [
      { zOff: 0.036, yaw: 0.36, scale: 0.96 },
      { zOff: 0.004, yaw: 0.10, scale: 1.06 },
      { zOff: -0.028, yaw: -0.18, scale: 1.02 },
      { zOff: -0.058, yaw: -0.46, scale: 0.84 },
    ];
    for (const side of [-1, 1] as const) {
      for (let li = 0; li < 4; li++) {
        const spec = legSpecs[li];
        const coxa = new THREE.Group();
        coxa.position.set(side * 0.112, -0.012, spec.zOff);
        coxa.rotation.y = side * spec.yaw;
        bodyGroup.add(coxa);

        // Merus (upper femur segment angling slightly upward and outward)
        const merus = new THREE.Group();
        merus.rotation.z = side * 0.36;
        const merusMesh = new THREE.Mesh(merusGeo, crabLegMat);
        merusMesh.scale.setScalar(spec.scale);
        merusMesh.position.x = side * 0.044 * spec.scale;
        merusMesh.castShadow = true;
        merus.add(merusMesh);
        coxa.add(merus);

        // Tibia / Dactylus (distal jointed leg angling cleanly down to touch sand!)
        const tibia = new THREE.Group();
        tibia.position.x = side * 0.084 * spec.scale;
        tibia.rotation.z = -side * 1.18;
        const tibiaMesh = new THREE.Mesh(tibiaGeo, crabClawTipMat);
        tibiaMesh.scale.setScalar(spec.scale);
        tibiaMesh.position.x = side * 0.046 * spec.scale;
        tibiaMesh.castShadow = true;
        tibia.add(tibiaMesh);
        merus.add(tibia);

        legs.push({
          coxa,
          merus,
          tibia,
          side,
          index: li,
          baseYaw: side * spec.yaw,
        });
      }
    }

    const entity: WildlifeEntity = {
      id: `crab_${idx}`,
      species: 'crab',
      threatLevel: 'curious',
      label: 'Beach Crab',
      x: home.x,
      y: gy + 0.08,
      z: home.z,
      vx: 0,
      vz: 0,
      active: true,
      visible: true,
    };
    entities.push(entity);

    return {
      entity,
      root,
      bodyGroup,
      legs,
      clawL,
      clawR,
      eyeStalkL,
      eyeStalkR,
      shadow,
      homeX: home.x,
      homeZ: home.z,
      burrowX: home.bx,
      burrowZ: home.bz,
      moveDir: idx % 2 === 0 ? 1 : -1,
      moveTimer: 1.5 + idx * 0.45,
      pauseTimer: 0,
      buryDepth: 0,
      targetBuryDepth: 0,
      phase: idx * 1.7,
      trackAccum: 0,
      collected: false,
      respawnTimer: 0,
    };
  });

  // ============================================================================
  // 2. REALISTIC SALTWATER CROCODILE (~3.7m sculpted coastal predator)
  // ============================================================================
  const crocRoot = new THREE.Group();
  const crocStartX = 27.8;
  const crocStartZ = 44.6;
  const crocStartY = Math.max(WATER_LEVEL - 0.12, groundHeightAt(crocStartX, crocStartZ));
  crocRoot.position.set(crocStartX, crocStartY, crocStartZ);
  group.add(crocRoot);

  const crocShadow = new THREE.Mesh(
    track(new THREE.CircleGeometry(1.45, 20)),
    contactShadowMat,
  );
  crocShadow.rotation.x = -Math.PI / 2;
  crocShadow.scale.set(0.46, 1.0, 1.55);
  crocShadow.position.set(0, 0.02, -0.25);
  crocRoot.add(crocShadow);

  const crocBodyGroup = new THREE.Group();
  crocBodyGroup.position.y = 0.24;
  crocRoot.add(crocBodyGroup);

  // Sculpted muscular dorsal torso + ventral pale belly plate
  const crocTorso = new THREE.Mesh(track(createSculptedCrocTorsoGeo()), crocDorsalMat);
  crocTorso.castShadow = true;
  crocTorso.receiveShadow = true;
  crocBodyGroup.add(crocTorso);

  const crocBelly = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.21, 1.42, 14)),
    crocBellyMat,
  );
  crocBelly.rotation.x = Math.PI / 2;
  crocBelly.scale.set(1.16, 0.42, 1.0);
  crocBelly.position.set(0, -0.105, 0.0);
  crocBodyGroup.add(crocBelly);

  // Double-row dorsal osteoderm armor ridges running along the back
  const osteodermGeo = track(new THREE.ConeGeometry(0.036, 0.058, 5));
  for (let row = 0; row < 10; row++) {
    const rz = 0.64 - row * 0.145;
    const spread = 0.085 + Math.sin((row / 9) * Math.PI) * 0.055;
    for (const sx of [-spread, 0, spread]) {
      if (sx === 0 && row % 2 === 1) continue;
      const scute = new THREE.Mesh(osteodermGeo, crocScuteMat);
      scute.position.set(sx, 0.195 - Math.abs(sx) * 0.22, rz);
      scute.scale.set(0.85, sx === 0 ? 0.72 : 1.0, 1.55);
      scute.rotation.x = -0.22;
      scute.castShadow = true;
      crocBodyGroup.add(scute);
    }
  }

  // Sculpted Broad Cranium, Elongated Snout, Nostrils, Slit Eyes, Articulated Lower Jaw & Teeth
  const crocHeadGroup = new THREE.Group();
  crocHeadGroup.position.set(0, 0.03, 0.76);
  crocBodyGroup.add(crocHeadGroup);

  // Muscular neck transition collar
  const neckMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.21, 0.26, 0.34, 14)),
    crocDorsalMat,
  );
  neckMesh.rotation.x = Math.PI / 2;
  neckMesh.scale.set(1.16, 0.72, 1.0);
  neckMesh.position.set(0, 0.01, 0.08);
  neckMesh.castShadow = true;
  crocHeadGroup.add(neckMesh);

  // Upper skull + elongated ridged snout
  const skullMesh = new THREE.Mesh(track(createSculptedCrocSkullGeo()), crocDorsalMat);
  skullMesh.position.set(0, 0.075, 0.56);
  skullMesh.castShadow = true;
  skullMesh.receiveShadow = true;
  crocHeadGroup.add(skullMesh);

  // Upper palate interior
  const upperPalate = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.24, 0.02, 0.64)),
    crocMouthInnerMat,
  );
  upperPalate.position.set(0, 0.01, 0.62);
  crocHeadGroup.add(upperPalate);

  // Raised nostril bosses at tip of snout
  const nostrilGeo = track(new THREE.SphereGeometry(0.017, 7, 7));
  for (const sx of [-0.032, 0.032]) {
    const nostril = new THREE.Mesh(nostrilGeo, crocPupilMat);
    nostril.scale.set(0.9, 0.55, 1.35);
    nostril.position.set(sx, 0.115, 0.955);
    crocHeadGroup.add(nostril);
  }

  // Naturally positioned lateral-dorsal crocodilian eyes with vertical slit pupils (never cartoon googly!)
  const eyeSocketGeo = track(new THREE.SphereGeometry(0.036, 10, 8));
  const pupilSlitGeo = track(new THREE.BoxGeometry(0.008, 0.036, 0.016));
  for (const sx of [-0.118, 0.118]) {
    const brow = new THREE.Mesh(eyeSocketGeo, crocScuteMat);
    brow.scale.set(1.05, 0.85, 1.45);
    brow.position.set(sx, 0.17, 0.34);
    crocHeadGroup.add(brow);

    const iris = new THREE.Mesh(track(new THREE.SphereGeometry(0.023, 8, 8)), crocEyeIrisMat);
    iris.position.set(sx + Math.sign(sx) * 0.018, 0.168, 0.352);
    crocHeadGroup.add(iris);

    const slit = new THREE.Mesh(pupilSlitGeo, crocPupilMat);
    slit.position.set(sx + Math.sign(sx) * 0.037, 0.168, 0.355);
    crocHeadGroup.add(slit);
  }

  // Realistic interlocking conical upper teeth along maxillary margin
  const toothGeo = track(new THREE.ConeGeometry(0.0085, 0.034, 5));
  for (const side of [-1, 1]) {
    for (let ti = 0; ti < 7; ti++) {
      const tz = 0.42 + ti * 0.082;
      const tx = side * (0.145 - ti * 0.012);
      const tMesh = new THREE.Mesh(toothGeo, crocToothMat);
      tMesh.rotation.x = Math.PI;
      tMesh.rotation.z = side * 0.12;
      const scaleH = ti === 2 || ti === 5 ? 1.28 : 0.88;
      tMesh.scale.set(1, scaleH, 1);
      tMesh.position.set(tx, 0.008, tz);
      crocHeadGroup.add(tMesh);
    }
  }

  // Articulated Lower Jaw (hinged realistically at rear quadrate joint!)
  const lowerJaw = new THREE.Group();
  lowerJaw.position.set(0, 0.01, 0.24);
  crocHeadGroup.add(lowerJaw);

  const jawMain = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.30, 0.072, 0.72)),
    crocBellyMat,
  );
  jawMain.position.set(0, -0.038, 0.36);
  jawMain.castShadow = true;
  lowerJaw.add(jawMain);

  const jawChin = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.18, 0.062, 0.26)),
    crocDorsalMat,
  );
  jawChin.position.set(0, -0.035, 0.65);
  lowerJaw.add(jawChin);

  const tongue = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.21, 0.025, 0.52)),
    crocMouthInnerMat,
  );
  tongue.position.set(0, -0.002, 0.38);
  lowerJaw.add(tongue);

  for (const side of [-1, 1]) {
    for (let ti = 0; ti < 6; ti++) {
      const tz = 0.20 + ti * 0.085;
      const tx = side * (0.128 - ti * 0.011);
      const tMesh = new THREE.Mesh(toothGeo, crocToothMat);
      const scaleH = ti === 1 || ti === 4 ? 1.22 : 0.82;
      tMesh.scale.set(0.95, scaleH, 0.95);
      tMesh.position.set(tx, 0.006, tz);
      lowerJaw.add(tMesh);
    }
  }

  // 6-Segment Muscular Tapering Tail (~1.85m long) with Double-to-Single Caudal Scute Crests
  const tailSegs: THREE.Group[] = [];
  let prevTailParent: THREE.Object3D = crocBodyGroup;
  let prevOffsetZ = -0.74;
  const tailSpec = [
    { len: 0.42, r1: 0.24, r2: 0.19, doubleCrest: true },
    { len: 0.38, r1: 0.19, r2: 0.15, doubleCrest: true },
    { len: 0.35, r1: 0.15, r2: 0.115, doubleCrest: true },
    { len: 0.32, r1: 0.115, r2: 0.082, doubleCrest: false },
    { len: 0.28, r1: 0.082, r2: 0.048, doubleCrest: false },
    { len: 0.24, r1: 0.048, r2: 0.014, doubleCrest: false },
  ];
  for (let s = 0; s < tailSpec.length; s++) {
    const ts = tailSpec[s];
    const seg = new THREE.Group();
    seg.position.set(0, s === 0 ? -0.02 : 0, prevOffsetZ);
    const segGeo = track(new THREE.CylinderGeometry(ts.r2, ts.r1, ts.len, 12));
    segGeo.rotateX(Math.PI / 2);
    const segMesh = new THREE.Mesh(segGeo, crocDorsalMat);
    // Laterally compressed muscular swimming tail profile (taller than wide toward tip!)
    const latCompress = 1.02 - s * 0.095;
    const vertBoost = 0.78 + s * 0.055;
    segMesh.scale.set(latCompress, vertBoost, 1.0);
    segMesh.position.z = -ts.len * 0.48;
    segMesh.castShadow = true;
    segMesh.receiveShadow = true;
    seg.add(segMesh);

    // Caudal dorsal scutes (twin serrated rows near base merging into single tall vertical keel fin!)
    if (ts.doubleCrest) {
      for (const sx of [-ts.r1 * 0.34, ts.r1 * 0.34]) {
        const fin = new THREE.Mesh(osteodermGeo, crocScuteMat);
        fin.scale.set(0.55, 1.05, 1.8);
        fin.position.set(sx, ts.r1 * vertBoost * 0.92, -ts.len * 0.48);
        fin.rotation.x = -0.35;
        seg.add(fin);
      }
    } else {
      const keelFin = new THREE.Mesh(osteodermGeo, crocScuteMat);
      keelFin.scale.set(0.42, 1.35 - s * 0.12, 2.2);
      keelFin.position.set(0, ts.r1 * vertBoost * 0.96, -ts.len * 0.48);
      keelFin.rotation.x = -0.4;
      seg.add(keelFin);
    }

    prevTailParent.add(seg);
    tailSegs.push(seg);
    prevTailParent = seg;
    prevOffsetZ = -ts.len * 0.88;
  }

  // Four Anatomically Articulated Reptilian Legs (Hip -> Upper Limb -> Lower Limb -> Clawed 4-Toe Foot)
  const upperLegGeo = track(new THREE.CylinderGeometry(0.068, 0.088, 0.28, 9));
  const lowerLegGeo = track(new THREE.CylinderGeometry(0.052, 0.064, 0.24, 9));
  const footPalmGeo = track(new THREE.BoxGeometry(0.14, 0.036, 0.17));
  const crocToeGeo = track(new THREE.ConeGeometry(0.014, 0.068, 5));
  const crocLegs: CrocLegRig[] = [];

  const crocLegConfigs: { side: -1 | 1; z: number; isFront: boolean }[] = [
    { side: -1, z: 0.46, isFront: true },
    { side: 1, z: 0.46, isFront: true },
    { side: -1, z: -0.44, isFront: false },
    { side: 1, z: -0.44, isFront: false },
  ];

  for (const cfg of crocLegConfigs) {
    const hip = new THREE.Group();
    hip.position.set(cfg.side * 0.30, -0.04, cfg.z);
    crocBodyGroup.add(hip);

    const upper = new THREE.Mesh(upperLegGeo, crocDorsalMat);
    upper.rotation.z = cfg.side * 1.05;
    upper.position.set(cfg.side * 0.11, -0.05, 0);
    upper.castShadow = true;
    hip.add(upper);

    const knee = new THREE.Group();
    knee.position.set(cfg.side * 0.21, -0.09, cfg.isFront ? 0.02 : -0.03);
    hip.add(knee);

    const lower = new THREE.Mesh(lowerLegGeo, crocDorsalMat);
    lower.rotation.z = -cfg.side * 0.18;
    lower.position.set(cfg.side * 0.02, -0.095, 0.02);
    lower.castShadow = true;
    knee.add(lower);

    const foot = new THREE.Group();
    foot.position.set(cfg.side * 0.03, -0.195, 0.05);
    knee.add(foot);

    const palm = new THREE.Mesh(footPalmGeo, crocDorsalMat);
    palm.castShadow = true;
    foot.add(palm);

    // 4 splayed clawed reptilian toes
    for (let ti = 0; ti < 4; ti++) {
      const ang = (ti - 1.5) * 0.26;
      const toe = new THREE.Mesh(crocToeGeo, crocClawMat);
      toe.rotation.x = Math.PI * 0.5;
      toe.rotation.z = -ang;
      toe.position.set(Math.sin(ang) * 0.068, -0.005, 0.095);
      foot.add(toe);
    }

    crocLegs.push({ hip, knee, foot, side: cfg.side, isFront: cfg.isFront });
  }

  const crocEntity: WildlifeEntity = {
    id: 'croc_east_cove',
    species: 'crocodile',
    threatLevel: 'danger',
    label: 'Saltwater Crocodile',
    x: crocStartX,
    y: crocStartY + 0.22,
    z: crocStartZ,
    vx: 0,
    vz: 0,
    active: true,
    visible: true,
  };
  entities.push(crocEntity);

  const crocodile: CrocodileActor = {
    entity: crocEntity,
    root: crocRoot,
    bodyGroup: crocBodyGroup,
    headGroup: crocHeadGroup,
    lowerJaw,
    tailSegs,
    legs: crocLegs,
    shadow: crocShadow,
    patrolPhase: 0.35,
    yaw: Math.PI * 0.72,
    jawOpen: 0.04,
    rippleAccum: 0,
    stateMode: 'basking',
    stateTimer: 4.5,
    submergeFactor: 0.35,
  };

  // ============================================================================
  // 3. OFFSHORE LEAPING DOLPHIN POD (3 dolphins cruising & breaching south cove)
  // ============================================================================
  const dolphinBodyGeo = track(new THREE.SphereGeometry(0.32, 16, 12));
  const dolphinSnoutGeo = track(new THREE.ConeGeometry(0.11, 0.42, 10));
  const dolphinFinGeo = track(new THREE.ConeGeometry(0.16, 0.42, 5));
  const dolphinFlukeGeo = track(new THREE.BoxGeometry(0.68, 0.045, 0.28));

  const dolphinConfigs = [
    { cx: 1.5, cz: 58.0, rx: 14.5, rz: 6.2, speed: 0.28, angle: 0.2, phase: 0.0, period: 6.8 },
    { cx: 4.0, cz: 60.5, rx: 15.5, rz: 6.8, speed: 0.27, angle: 0.46, phase: 2.3, period: 7.4 },
    { cx: -2.0, cz: 63.0, rx: 16.5, rz: 7.4, speed: 0.25, angle: 0.85, phase: 4.6, period: 8.2 },
  ];

  const dolphins: DolphinActor[] = dolphinConfigs.map((cfg, idx) => {
    const root = new THREE.Group();
    group.add(root);

    const torso = new THREE.Mesh(dolphinBodyGeo, dolphinBackMat);
    torso.scale.set(0.86, 0.92, 3.25);
    torso.castShadow = true;
    root.add(torso);

    const belly = new THREE.Mesh(dolphinBodyGeo, dolphinBellyMat);
    belly.scale.set(0.76, 0.65, 2.75);
    belly.position.set(0, -0.09, 0.06);
    root.add(belly);

    const rostrum = new THREE.Mesh(dolphinSnoutGeo, dolphinBackMat);
    rostrum.rotation.x = Math.PI / 2;
    rostrum.position.set(0, -0.03, 1.15);
    root.add(rostrum);

    const dorsal = new THREE.Mesh(dolphinFinGeo, dolphinBackMat);
    dorsal.scale.set(0.35, 1.0, 1.15);
    dorsal.rotation.x = -0.45;
    dorsal.position.set(0, 0.34, -0.08);
    root.add(dorsal);

    for (const side of [-1, 1]) {
      const pec = new THREE.Mesh(dolphinFinGeo, dolphinBackMat);
      pec.scale.set(0.3, 0.85, 0.8);
      pec.rotation.z = side * 1.15;
      pec.rotation.x = -0.35;
      pec.position.set(side * 0.28, -0.1, 0.25);
      root.add(pec);
    }

    const tailFluke = new THREE.Group();
    tailFluke.position.set(0, 0, -1.05);
    const flukeMesh = new THREE.Mesh(dolphinFlukeGeo, dolphinBackMat);
    flukeMesh.position.z = -0.1;
    tailFluke.add(flukeMesh);
    root.add(tailFluke);

    const entity: WildlifeEntity = {
      id: `dolphin_${idx}`,
      species: 'dolphin',
      threatLevel: 'exciting',
      label: 'Spinner Dolphin',
      x: cfg.cx + Math.cos(cfg.angle) * cfg.rx,
      y: WATER_LEVEL - 0.5,
      z: cfg.cz + Math.sin(cfg.angle) * cfg.rz,
      vx: 0,
      vz: 0,
      active: true,
      visible: false,
    };
    entities.push(entity);

    return {
      entity,
      root,
      tailFluke,
      orbitAngle: cfg.angle,
      orbitRadiusX: cfg.rx,
      orbitRadiusZ: cfg.rz,
      centerX: cfg.cx,
      centerZ: cfg.cz,
      angularSpeed: cfg.speed,
      jumpCycle: cfg.phase,
      jumpPeriod: cfg.period,
      wasAboveWater: false,
    };
  });

  // Expanding Ocean Splash & Crocodile Wake Ripple Rings
  const splashGeo = track(new THREE.RingGeometry(0.32, 0.54, 18));
  splashGeo.rotateX(-Math.PI / 2);
  const splashRings: SplashRing[] = [];
  for (let i = 0; i < 12; i++) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: 0xeaf6fa,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(splashGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    group.add(mesh);
    splashRings.push({ mesh, mat, age: 0, maxAge: 1.5, maxScale: 3.8, active: false });
  }
  let nextSplashIdx = 0;
  const spawnSplashRing = (x: number, z: number, maxScale = 3.8, opacity = 0.68, maxAge = 1.5) => {
    const ring = splashRings[nextSplashIdx];
    nextSplashIdx = (nextSplashIdx + 1) % splashRings.length;
    ring.active = true;
    ring.age = 0;
    ring.maxAge = maxAge;
    ring.maxScale = maxScale;
    ring.mesh.position.set(x, WATER_LEVEL + 0.06, z);
    ring.mesh.scale.setScalar(0.55);
    ring.mesh.visible = true;
    ring.mat.opacity = opacity;
  };

  // ============================================================================
  // UPDATE LOOP
  // ============================================================================
  const update: WildlifeSystemRig['update'] = ({
    dt,
    time,
    playerPos,
    dogPos,
    onDolphinSplash,
    onCrabTrack,
    onCrocRipple,
  }) => {
    // 1. Update Realistic Beach Crabs (8-leg sideways gait, rock/burrow shelter, partial sand burying & tracks)
    for (let i = 0; i < crabs.length; i++) {
      const c = crabs[i];
      if (c.collected) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          c.collected = false;
          c.respawnTimer = 0;
          const gy = Math.max(0.08, groundHeightAt(c.homeX, c.homeZ));
          c.entity.x = c.homeX;
          c.entity.y = gy + 0.08;
          c.entity.z = c.homeZ;
          c.entity.vx = 0;
          c.entity.vz = 0;
          c.entity.active = true;
          c.entity.visible = true;
          c.buryDepth = 0;
          c.targetBuryDepth = 0;
          c.root.position.set(c.homeX, gy, c.homeZ);
          c.root.visible = true;
        }
        continue;
      }

      const dPlayer = Math.hypot(playerPos.x - c.entity.x, playerPos.z - c.entity.z);
      const dDog = Math.hypot(dogPos.x - c.entity.x, dogPos.z - c.entity.z);
      const closestThreat = dDog < dPlayer ? dogPos : playerPos;
      const closestDist = Math.min(dPlayer, dDog);
      const dBurrow = Math.hypot(c.burrowX - c.entity.x, c.burrowZ - c.entity.z);

      let speed = 0;
      let moveX = 0;
      let moveZ = 0;

      if (closestDist < 2.2) {
        // Alert retreat sideways toward burrow or water while remaining catchable on foot
        c.targetBuryDepth = dBurrow < 0.45 ? 0.036 : 0;
        const awayX = c.entity.x - closestThreat.x;
        const awayZ = c.entity.z - closestThreat.z;
        const bx = c.burrowX - c.entity.x;
        const bz = c.burrowZ - c.entity.z;
        const useBurrow = dBurrow < 2.6 && dBurrow > 0.35;
        const dirX = useBurrow ? bx : awayX;
        const dirZ = useBurrow ? bz : awayZ;
        const len = Math.hypot(dirX, dirZ) || 1;
        speed = useBurrow && dBurrow < 0.45 ? 0.05 : 1.08;
        moveX = (dirX / len) * speed;
        moveZ = (dirZ / len) * speed;
        // Sideways crab body orientation (carapace broadside to direction of travel!)
        const travelYaw = Math.atan2(moveX, moveZ);
        c.root.rotation.y = travelYaw - Math.PI * 0.5;
        c.pauseTimer = 0;
      } else if (c.pauseTimer > 0) {
        c.pauseTimer -= dt;
        // Occasionally dig / partially settle into warm sand while resting near burrow
        c.targetBuryDepth = dBurrow < 0.7 ? 0.028 : 0.008;
      } else {
        c.targetBuryDepth = 0;
        c.moveTimer -= dt;
        if (c.moveTimer <= 0) {
          c.pauseTimer = 1.4 + ((i * 37) % 10) * 0.22;
          c.moveTimer = 1.8 + ((i * 23) % 10) * 0.24;
          c.moveDir = -c.moveDir;
        }
        const homeDx = c.homeX - c.entity.x;
        const homeDz = c.homeZ - c.entity.z;
        const homeDist = Math.hypot(homeDx, homeDz);
        speed = 0.56;
        if (homeDist > 4.0) {
          moveX = (homeDx / homeDist) * speed;
          moveZ = (homeDz / homeDist) * speed;
        } else {
          moveX = c.moveDir * speed;
          moveZ = Math.sin(time * 0.6 + i * 1.4) * 0.2;
        }
        const travelYaw = Math.atan2(moveX, moveZ);
        c.root.rotation.y = travelYaw - Math.PI * 0.5;
      }

      const candX = c.entity.x + moveX * dt;
      const candZ = c.entity.z + moveZ * dt;
      const candH = groundHeightAt(candX, candZ);
      if (candH > 0.14 && candH < 1.95) {
        c.entity.x = candX;
        c.entity.z = candZ;
        c.entity.y = candH + 0.07;
        c.entity.vx = moveX;
        c.entity.vz = moveZ;
      } else {
        c.moveDir = -c.moveDir;
        c.entity.vx = 0;
        c.entity.vz = 0;
        speed = 0;
      }

      // Smoothly settle into sand when partially burying/digging
      c.buryDepth = THREE.MathUtils.damp(c.buryDepth, c.targetBuryDepth, 3.8, dt);
      const sandY = groundHeightAt(c.entity.x, c.entity.z);
      c.root.position.set(c.entity.x, sandY - c.buryDepth, c.entity.z);

      // Subtle beach tracks in sand while walking
      if (speed > 0.25 && c.buryDepth < 0.015) {
        c.trackAccum += speed * dt;
        if (c.trackAccum > 0.42) {
          c.trackAccum = 0;
          onCrabTrack?.(c.entity.x, sandY, c.entity.z, c.root.rotation.y);
        }
      }

      // Coordinated 8-leg alternating tetrapod sideways gait (grounded, zero sliding!)
      const moving = speed > 0.12;
      c.phase += dt * (moving ? 14.5 * (speed / 0.7) : 1.6);
      c.bodyGroup.position.y = 0.068 + (moving ? Math.abs(Math.sin(c.phase)) * 0.006 : 0);
      c.bodyGroup.rotation.z = moving ? Math.sin(c.phase) * 0.045 : 0;

      for (let li = 0; li < c.legs.length; li++) {
        const leg = c.legs[li];
        // Alternating phase across adjacent legs & opposite sides
        const gaitPhase = c.phase + leg.index * 1.55 + (leg.side === 1 ? Math.PI : 0);
        const stepLift = moving ? Math.max(0, Math.sin(gaitPhase)) * 0.28 : 0;
        const stepReach = moving ? Math.cos(gaitPhase) * 0.16 : Math.sin(time * 1.4 + li) * 0.02;
        leg.coxa.rotation.y = leg.baseYaw + stepReach * leg.side;
        leg.merus.rotation.z = leg.side * (0.36 + stepLift);
        leg.tibia.rotation.z = -leg.side * (1.18 + stepLift * 0.52);
      }

      // Subtle eye-stalk scanning & defensive / foraging pincer articulation
      const eyeScan = Math.sin(time * 1.9 + i * 2.1) * 0.12;
      c.eyeStalkL.rotation.x = c.buryDepth > 0.02 ? -0.35 : 0.08 + eyeScan;
      c.eyeStalkR.rotation.x = c.buryDepth > 0.02 ? -0.35 : 0.08 - eyeScan * 0.8;

      const defensive = closestDist < 3.2 ? 1 : 0;
      const targetRaise = defensive ? 0.42 : 0.08 + Math.sin(time * 2.1 + i) * 0.06;
      c.clawL.shoulder.rotation.x = THREE.MathUtils.damp(c.clawL.shoulder.rotation.x, -targetRaise, 6, dt);
      c.clawR.shoulder.rotation.x = THREE.MathUtils.damp(c.clawR.shoulder.rotation.x, -targetRaise * 0.92, 6, dt);
      const pinch = defensive ? 0.34 + Math.sin(time * 6.5 + i) * 0.14 : 0.08 + Math.sin(time * 1.8 + i) * 0.05;
      c.clawL.dactyl.rotation.x = -pinch;
      c.clawR.dactyl.rotation.x = -pinch * 0.88;
    }

    // 2. Update Realistic Saltwater Crocodile (basking, slow crawling, partial-submersion swimming & alert response)
    const distToDog = Math.hypot(dogPos.x - crocodile.entity.x, dogPos.z - crocodile.entity.z);
    const distToPlayer = Math.hypot(playerPos.x - crocodile.entity.x, playerPos.z - crocodile.entity.z);
    const closestIntruder = distToDog < distToPlayer ? dogPos : playerPos;
    const closestIntruderDist = Math.min(distToDog, distToPlayer);

    crocodile.stateTimer -= dt;
    if (closestIntruderDist < 9.5) {
      crocodile.stateMode = 'alert';
    } else if (crocodile.stateTimer <= 0) {
      // Alternate calmly between shoreline sandbank basking and slow coastal cove patrol/swimming
      if (crocodile.stateMode === 'basking') {
        crocodile.stateMode = 'patrolling';
        crocodile.stateTimer = 14 + Math.sin(time * 0.3) * 4;
      } else {
        crocodile.stateMode = 'basking';
        crocodile.stateTimer = 8 + Math.cos(time * 0.25) * 3;
      }
    }

    const prevCrocX = crocodile.entity.x;
    const prevCrocZ = crocodile.entity.z;
    let moveRate = 0.0;
    if (crocodile.stateMode === 'patrolling') {
      crocodile.patrolPhase += dt * 0.11;
      moveRate = 1.0;
    } else if (crocodile.stateMode === 'alert' && closestIntruderDist < 5.5) {
      // Wild territorial caution: slowly glide slightly deeper into cove shallows if crowded
      crocodile.patrolPhase += dt * 0.08;
      moveRate = 0.65;
    }

    // Natural shallow cove & shoreline sandbank trajectory (x: 24.5..33.8, z: 42.8..47.4 — enters & leaves water!)
    const targetX = 29.1 + Math.sin(crocodile.patrolPhase) * 4.6;
    const targetZ = 45.1 + Math.sin(crocodile.patrolPhase * 2.0) * 2.15;

    if (moveRate > 0.01) {
      crocodile.entity.x = THREE.MathUtils.damp(prevCrocX, targetX, 1.35 * moveRate, dt);
      crocodile.entity.z = THREE.MathUtils.damp(prevCrocZ, targetZ, 1.35 * moveRate, dt);
    }

    const dxC = crocodile.entity.x - prevCrocX;
    const dzC = crocodile.entity.z - prevCrocZ;
    const crocSpeed = Math.hypot(dxC, dzC) / Math.max(dt, 0.001);

    const crocGround = groundHeightAt(crocodile.entity.x, crocodile.entity.z);
    const inWater = crocGround < WATER_LEVEL - 0.02;
    const waterDepth = Math.max(0, WATER_LEVEL - crocGround);

    // Smooth partial submersion when swimming vs resting low on wet shoreline sandbank
    const targetSubmerge = inWater ? Math.min(1, waterDepth / 0.45) : 0;
    crocodile.submergeFactor = THREE.MathUtils.damp(crocodile.submergeFactor, targetSubmerge, 2.2, dt);

    // Dynamic waterline wetness sheen on dorsal hide (damp glossy scales in water, drier earthy matte on sand!)
    crocDorsalMat.roughness = THREE.MathUtils.lerp(0.8, 0.42, crocodile.submergeFactor * 0.85 + 0.15);
    crocDorsalMat.envMapIntensity = THREE.MathUtils.lerp(0.32, 0.72, crocodile.submergeFactor);

    // Float body near waterline when swimming (eyes & dorsal ridge breaking surface); grounded solidly on sand otherwise
    const floatY = WATER_LEVEL - 0.16;
    const crocY = THREE.MathUtils.lerp(crocGround, Math.max(crocGround, floatY), crocodile.submergeFactor);
    crocodile.entity.y = crocY + 0.24;
    crocodile.entity.vx = dxC / Math.max(dt, 0.001);
    crocodile.entity.vz = dzC / Math.max(dt, 0.001);

    if (crocSpeed > 0.04) {
      const desiredYaw = Math.atan2(dxC, dzC);
      const diff = Math.atan2(Math.sin(desiredYaw - crocodile.yaw), Math.cos(desiredYaw - crocodile.yaw));
      crocodile.yaw += diff * Math.min(1, dt * 1.65);
    }

    crocodile.root.position.set(crocodile.entity.x, crocY, crocodile.entity.z);
    crocodile.root.rotation.y = crocodile.yaw;
    // Gentle subtle water buoyancy roll when swimming
    crocodile.bodyGroup.rotation.z =
      crocodile.submergeFactor * Math.sin(time * 1.4) * 0.025 +
      (1 - crocodile.submergeFactor) * Math.sin(time * 2.2) * (crocSpeed > 0.08 ? 0.028 : 0.003);
    crocodile.shadow.visible = crocodile.submergeFactor < 0.75;

    // Water displacement ripples following swimming/entering crocodile
    if (inWater && (crocSpeed > 0.06 || Math.sin(time * 1.5) > 0.85)) {
      crocodile.rippleAccum += dt * (0.65 + crocSpeed * 2.4);
      if (crocodile.rippleAccum > 0.85) {
        crocodile.rippleAccum = 0;
        const tailX = crocodile.entity.x - Math.sin(crocodile.yaw) * 1.1;
        const tailZ = crocodile.entity.z - Math.cos(crocodile.yaw) * 1.1;
        spawnSplashRing(tailX, tailZ, 2.35, 0.38, 1.9);
        onCrocRipple?.(tailX, WATER_LEVEL, tailZ, false);
      }
    }

    // Sinuous propulsive swimming tail undulation vs slow heavy land crawl sway
    const tailFreq = crocodile.submergeFactor > 0.35 ? 2.6 : 1.55;
    const tailAmp =
      crocodile.submergeFactor > 0.35
        ? 0.16 + Math.min(0.18, crocSpeed * 0.24)
        : 0.05 + Math.min(0.1, crocSpeed * 0.16);
    for (let s = 0; s < crocodile.tailSegs.length; s++) {
      crocodile.tailSegs[s].rotation.y =
        Math.sin(time * tailFreq - s * 0.72) * tailAmp * (0.45 + s * 0.22);
    }

    // Coordinated slow diagonal reptilian crawling gait on sand, tucked swept posture while swimming!
    for (let li = 0; li < crocodile.legs.length; li++) {
      const leg = crocodile.legs[li];
      const diagPhase = (leg.isFront ? 0 : Math.PI) + (leg.side === 1 ? Math.PI : 0);
      const stride = crocSpeed > 0.05 ? Math.sin(time * 2.8 + diagPhase) * Math.min(1, crocSpeed * 1.8) : 0;
      const swimTuck = crocodile.submergeFactor * 0.65;
      // Tuck limbs gently back alongside torso when swimming in water
      leg.hip.rotation.y = THREE.MathUtils.lerp(
        stride * 0.34,
        -leg.side * 0.72,
        swimTuck,
      );
      leg.hip.rotation.x = THREE.MathUtils.lerp(Math.max(0, stride) * 0.16, 0.12, swimTuck);
      leg.knee.rotation.x = THREE.MathUtils.lerp(-Math.max(0, stride) * 0.22, -0.35, swimTuck);
    }

    // Natural cautious head tracking & territorial thermoregulation / alert jaw gape
    let headTurn = Math.sin(time * 0.45) * 0.06;
    if (closestIntruderDist < 15) {
      const toTargetYaw = Math.atan2(
        closestIntruder.x - crocodile.entity.x,
        closestIntruder.z - crocodile.entity.z,
      );
      const rel = Math.atan2(
        Math.sin(toTargetYaw - crocodile.yaw),
        Math.cos(toTargetYaw - crocodile.yaw),
      );
      headTurn = THREE.MathUtils.clamp(rel, -0.38, 0.38);
    }
    crocodile.headGroup.rotation.y = THREE.MathUtils.damp(crocodile.headGroup.rotation.y, headTurn, 2.2, dt);

    // Jaw opens slightly when basking in sun (thermoregulation) or widens as a territorial warning when approached closely!
    const targetJaw =
      closestIntruderDist < 6.5
        ? 0.26 + Math.sin(time * 2.2) * 0.05
        : crocodile.stateMode === 'basking' && crocodile.submergeFactor < 0.2
          ? 0.12 + Math.max(0, Math.sin(time * 0.35)) * 0.08
          : 0.025;
    crocodile.jawOpen = THREE.MathUtils.damp(crocodile.jawOpen, targetJaw, 2.4, dt);
    crocodile.lowerJaw.rotation.x = crocodile.jawOpen;

    // 3. Update Offshore Leaping Dolphin Pod
    for (let i = 0; i < dolphins.length; i++) {
      const d = dolphins[i];
      d.orbitAngle += d.angularSpeed * dt;
      d.jumpCycle = (d.jumpCycle + dt) % d.jumpPeriod;

      const x = d.centerX + Math.cos(d.orbitAngle) * d.orbitRadiusX;
      const z = d.centerZ + Math.sin(d.orbitAngle) * d.orbitRadiusZ;
      const vx = -Math.sin(d.orbitAngle) * d.orbitRadiusX * d.angularSpeed;
      const vz = Math.cos(d.orbitAngle) * d.orbitRadiusZ * d.angularSpeed;
      const horizSpeed = Math.hypot(vx, vz) || 1;

      let y = WATER_LEVEL - 0.52;
      let vy = 0;
      const leapDuration = 2.05;
      if (d.jumpCycle < leapDuration) {
        const u = d.jumpCycle / leapDuration;
        const arc = Math.sin(u * Math.PI);
        y = WATER_LEVEL - 0.55 + arc * 2.35;
        vy = (Math.cos(u * Math.PI) * Math.PI * 2.35) / leapDuration;
      } else {
        const swimU = (d.jumpCycle - leapDuration) / (d.jumpPeriod - leapDuration);
        y = WATER_LEVEL - 0.34 + Math.sin(swimU * Math.PI * 2) * 0.28;
        vy = Math.cos(swimU * Math.PI * 2) * 0.35;
      }

      const aboveWater = y > WATER_LEVEL - 0.05;
      if (aboveWater !== d.wasAboveWater) {
        spawnSplashRing(x, z, 3.8, 0.72, 1.5);
        if (aboveWater) {
          onDolphinSplash?.(x, z);
        }
        d.wasAboveWater = aboveWater;
      }

      d.entity.x = x;
      d.entity.y = y;
      d.entity.z = z;
      d.entity.vx = vx;
      d.entity.vz = vz;
      d.entity.visible = y > WATER_LEVEL - 0.22;

      d.root.position.set(x, y, z);
      d.root.rotation.order = 'YXZ';
      d.root.rotation.y = Math.atan2(vx, vz);
      d.root.rotation.x = THREE.MathUtils.clamp(-Math.atan2(vy, horizSpeed * 0.9), -0.95, 0.95);
      d.root.rotation.z = Math.sin(time * 2.5 + i) * 0.08;
      d.tailFluke.rotation.x = Math.sin(time * 9.5 + i * 1.4) * 0.26;
    }

    // 4. Animate Expanding Water Splash & Crocodile Ripple Rings
    for (let i = 0; i < splashRings.length; i++) {
      const r = splashRings[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.maxAge;
      r.mesh.scale.setScalar(0.55 + t * r.maxScale);
      r.mat.opacity = (1 - t) * (1 - t) * 0.62;
    }
  };

  const getCollectibleCrabs: WildlifeSystemRig['getCollectibleCrabs'] = () =>
    crabs
      .filter((c) => !c.collected)
      .map((c) => ({
        id: c.entity.id,
        label: c.entity.label,
        x: c.entity.x,
        y: c.entity.y,
        z: c.entity.z,
      }));

  const collectCrab: WildlifeSystemRig['collectCrab'] = (crabId) => {
    const c = crabs.find((item) => item.entity.id === crabId && !item.collected);
    if (!c) return false;
    c.collected = true;
    c.respawnTimer = 90;
    c.entity.active = false;
    c.entity.visible = false;
    c.root.visible = false;
    return true;
  };

  return {
    group,
    getEntities: () => entities,
    getCollectibleCrabs,
    collectCrab,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(group);
    },
  };
}
