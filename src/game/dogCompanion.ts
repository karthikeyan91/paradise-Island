import * as THREE from 'three';
import { chooseNextDogBehavior, getNearestFreshwaterTarget } from './gameLogic';
import { groundHeightAt, HOUSE_CENTER, HOUSE_FLOOR_Y, isInsideHouseFootprint } from './terrainMath';
import type { TextureBundle } from './textures';
import type { DogBehaviorState, DogStateData } from './types';

export interface ThrownStickState {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  landed: boolean;
}

export interface DogCompanionRig {
  group: THREE.Group;
  state: DogStateData;
  thrownStickMesh: THREE.Mesh;
  callDog: (playerPos: THREE.Vector3) => void;
  petDog: () => void;
  feedDog: () => void;
  throwFetchStick: (origin: THREE.Vector3, dir: THREE.Vector3) => void;
  update: (params: {
    dt: number;
    time: number;
    playerPos: THREE.Vector3;
    litCampfirePos: THREE.Vector3 | null;
    porchSleepPos: THREE.Vector3;
    timeOfDay: number;
    onBark: (dist: number) => void;
    onFootstep: (dist: number) => void;
    onFetchReturned: () => void;
  }) => void;
  dispose: () => void;
}

export function createDogCompanion(
  scene: THREE.Scene,
  textures: TextureBundle,
  initialPos = { x: 0.55, z: 18.6 },
): DogCompanionRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  const startY = groundHeightAt(initialPos.x, initialPos.z);
  group.position.set(initialPos.x, startY, initialPos.z);
  scene.add(group);

  // Sculpted plush base geometry helper
  const buildFluffGeo = (radius: number, detail: number, ruffAmp: number, seed: number) => {
    const geo = new THREE.SphereGeometry(radius, detail * 8, detail * 6);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n =
        Math.sin(x * 24 + seed) * Math.cos(y * 22 - seed * 0.7) * Math.sin(z * 20 + seed * 1.3);
      const factor = 1 + n * ruffAmp;
      pos.setXYZ(i, x * factor, y * factor, z * factor);
    }
    geo.computeVertexNormals();
    return track(geo);
  };

  // Sculpted curved shaggy hair lock geometry (tapered organic tuft of hair curving gently downward)
  const buildHairLockGeo = (radius: number, length: number, curveAmt: number) => {
    const geo = new THREE.ConeGeometry(radius, length, 5, 4);
    geo.translate(0, -length * 0.5, 0);
    // Flip so base is at y=0 and pointed hair tip hangs down along -Y, curving gently backward (-Z)
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i); // 0 .. -length
      const z = pos.getZ(i);
      const t = Math.min(1, Math.max(0, -y / length)); // 0 at root, 1 at tip
      const bendZ = -curveAmt * t * t;
      const taper = 1 - Math.pow(t, 1.3) * 0.92;
      pos.setXYZ(i, x * taper * 1.15, y, z * taper * 0.65 + bendZ);
    }
    geo.computeVertexNormals();
    return track(geo);
  };

  // Base undercoat materials with fine combed hair-strand albedo & bump
  const coatMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdca458,
      map: textures.furAlbedo,
      bumpMap: textures.furBump,
      bumpScale: 0.022,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.2,
    }),
  );
  const creamFurMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4dfb8,
      map: textures.furAlbedo,
      bumpMap: textures.furBump,
      bumpScale: 0.02,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.18,
    }),
  );
  const warmEarMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xaf7238,
      map: textures.furAlbedo,
      bumpMap: textures.furBump,
      bumpScale: 0.022,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.18,
    }),
  );

  // Pre-build 6 volumetric shell-fur materials (inner rich amber undercoat -> outer fuzzy golden-cream hair tips!)
  const makeShellMaterials = (innerHex: number, outerHex: number, count: number) => {
    const mats: THREE.MeshStandardMaterial[] = [];
    const cIn = new THREE.Color(innerHex);
    const cOut = new THREE.Color(outerHex);
    for (let s = 1; s <= count; s++) {
      const frac = s / count;
      const col = cIn.clone().lerp(cOut, frac);
      mats.push(
        track(
          new THREE.MeshStandardMaterial({
            color: col,
            map: textures.furAlbedo,
            alphaMap: textures.furShellAlpha,
            alphaTest: 0.14 + frac * 0.62,
            roughness: 0.97,
            metalness: 0.0,
            envMapIntensity: 0.18,
            side: THREE.DoubleSide,
          }),
        ),
      );
    }
    return mats;
  };

  const goldenShellMats = makeShellMaterials(0xc88b42, 0xf7e4bd, 6);
  const creamShellMats = makeShellMaterials(0xe2c391, 0xfaf0d8, 5);
  const earShellMats = makeShellMaterials(0x9d622d, 0xdca05a, 5);

  // Helper: creates a base mesh wrapped in concentric volumetric alpha-tested fur shells!
  const createShellFurredPart = (
    baseGeo: THREE.BufferGeometry,
    baseMat: THREE.Material,
    shellMats: THREE.MeshStandardMaterial[],
    maxHairHeight: number,
    gravityDroop = 0.012,
    backComb = 0.012,
    castShadow = true,
  ) => {
    const part = new THREE.Group();
    const core = new THREE.Mesh(baseGeo, baseMat);
    core.castShadow = castShadow;
    part.add(core);

    const n = shellMats.length;
    for (let i = 0; i < n; i++) {
      const frac = (i + 1) / n;
      const shell = new THREE.Mesh(baseGeo, shellMats[i]);
      const inflate = 1 + maxHairHeight * frac;
      shell.scale.set(inflate, inflate, inflate);
      // Gently comb outer hair shells downward (gravity) & backward (coat flow)
      shell.position.set(0, -gravityDroop * frac * frac, -backComb * frac * frac);
      part.add(shell);
    }
    return part;
  };

  // Helper: scatters shaggy sculpted curved hair locks densely across an ellipsoid surface!
  const hairLockGeo = buildHairLockGeo(0.032, 0.115, 0.038);
  const addShaggyLocks = (
    parent: THREE.Object3D,
    count: number,
    rx: number,
    ry: number,
    rz: number,
    ox: number,
    oy: number,
    oz: number,
    mat: THREE.Material,
    lockScale = 1.0,
    seed = 1,
  ) => {
    const inst = new THREE.InstancedMesh(hairLockGeo, mat, count);
    const dummy = new THREE.Object3D();
    let s = seed * 9137;
    const rng = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      const u = rng() * Math.PI * 2;
      const v = Math.acos(2 * rng() - 1);
      const nx = Math.sin(v) * Math.cos(u);
      const ny = Math.cos(v);
      const nz = Math.sin(v) * Math.sin(u);
      dummy.position.set(ox + nx * rx, oy + ny * ry, oz + nz * rz);
      // Point each shaggy lock outward & combed naturally backward/downward!
      const dir = new THREE.Vector3(nx * 0.55, ny * 0.35 - 0.85, nz * 0.35 - 0.65).normalize();
      dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      const sc = lockScale * (0.72 + rng() * 0.62);
      dummy.scale.set(sc, sc * (0.85 + rng() * 0.45), sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    parent.add(inst);
    return inst;
  };

  const noseMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1c1816,
      roughness: 0.2,
      metalness: 0.06,
      envMapIntensity: 0.4,
    }),
  );
  const eyeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e130b,
      roughness: 0.06,
      metalness: 0.12,
      envMapIntensity: 0.72,
    }),
  );
  const eyeSparkleMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const tongueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd97480,
      roughness: 0.48,
      metalness: 0.0,
      envMapIntensity: 0.25,
    }),
  );
  const collarMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b3628,
      roughness: 0.65,
      metalness: 0.04,
      envMapIntensity: 0.25,
    }),
  );
  const tagMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdfb24c,
      roughness: 0.24,
      metalness: 0.85,
    }),
  );
  const stickMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f6640,
      roughness: 0.86,
      envMapIntensity: 0.2,
    }),
  );

  // Grounded radial contact shadow beneath paws
  const shadowGeo = track(new THREE.CircleGeometry(0.76, 18));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.02;
  group.add(contactShadow);

  // Articulated Body Rig (+Z is forward for the dog)
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = 0.56;
  group.add(bodyRoot);

  // --- Ultra-Furry Shell-Textured & Shaggy Torso ---
  const chestGeo = buildFluffGeo(0.245, 2, 0.07, 0.4);
  const chest = createShellFurredPart(chestGeo, coatMat, goldenShellMats, 0.22, 0.022, 0.02);
  chest.scale.set(0.98, 1.08, 1.38);
  chest.position.set(0, 0.03, 0.21);
  bodyRoot.add(chest);

  const midGeo = buildFluffGeo(0.225, 2, 0.08, 2.2);
  const midTorso = createShellFurredPart(midGeo, coatMat, goldenShellMats, 0.24, 0.024, 0.022);
  midTorso.scale.set(0.95, 1.0, 1.5);
  midTorso.position.set(0, 0.02, -0.06);
  bodyRoot.add(midTorso);

  const rumpGeo = buildFluffGeo(0.23, 2, 0.08, 4.9);
  const rump = createShellFurredPart(rumpGeo, coatMat, goldenShellMats, 0.23, 0.022, 0.024);
  rump.scale.set(0.96, 1.02, 1.24);
  rump.position.set(0, 0.02, -0.32);
  bodyRoot.add(rump);

  const bellyGeo = buildFluffGeo(0.195, 2, 0.09, 5.5);
  const belly = createShellFurredPart(bellyGeo, creamFurMat, creamShellMats, 0.24, 0.028, 0.015, false);
  belly.scale.set(0.84, 0.72, 1.52);
  belly.position.set(0, -0.1, 0.08);
  bodyRoot.add(belly);

  // Dense shaggy golden & cream hair locks carpeting Bodie's whole torso, shoulders, belly & haunches!
  addShaggyLocks(bodyRoot, 86, 0.22, 0.21, 0.46, 0, 0.03, -0.04, coatMat, 1.15, 11);
  addShaggyLocks(bodyRoot, 44, 0.18, 0.13, 0.32, 0, -0.1, 0.16, creamFurMat, 1.25, 23);

  // --- Thick Hairy Neck Mane, Collar & Brass Tag ---
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.14, 0.4);
  bodyRoot.add(neckPivot);

  const neckGeo = buildFluffGeo(0.155, 2, 0.08, 7.1);
  const neckCore = createShellFurredPart(neckGeo, coatMat, goldenShellMats, 0.28, 0.026, 0.015);
  neckCore.scale.set(0.98, 1.28, 1.02);
  neckCore.rotation.x = 0.42;
  neckCore.position.set(0, 0.09, 0.07);
  neckPivot.add(neckCore);

  // Lush shaggy lion-like Golden Retriever chest mane & neck ruff (42 sweeping cream-gold hair locks!)
  addShaggyLocks(neckPivot, 42, 0.16, 0.14, 0.16, 0, 0.05, 0.08, creamFurMat, 1.28, 37);

  const collar = new THREE.Mesh(track(new THREE.TorusGeometry(0.162, 0.023, 8, 18)), collarMat);
  collar.rotation.x = Math.PI / 2 + 0.42;
  collar.position.set(0, 0.075, 0.078);
  neckPivot.add(collar);

  const tag = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.009, 12)), tagMat);
  tag.rotation.x = Math.PI / 2;
  tag.position.set(0, -0.02, 0.228);
  neckPivot.add(tag);

  // --- Super Furry Rounded Head with Fuzzy Cheeks & Shaggy Ears ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.23, 0.16);
  neckPivot.add(headPivot);

  const cranGeo = buildFluffGeo(0.155, 2, 0.06, 8.8);
  const cranium = createShellFurredPart(cranGeo, coatMat, goldenShellMats, 0.22, 0.016, 0.016);
  cranium.scale.set(1.04, 0.98, 1.12);
  headPivot.add(cranium);

  // Shaggy crown fluff & furry cheek tufts framing his face!
  addShaggyLocks(headPivot, 28, 0.145, 0.125, 0.14, 0, 0.02, -0.01, coatMat, 0.78, 51);
  addShaggyLocks(headPivot, 18, 0.135, 0.085, 0.09, 0, -0.04, 0.05, creamFurMat, 0.82, 67);

  // Smooth fuzzy sculpted snout & rounded jowls
  const snoutGeo = buildFluffGeo(0.076, 2, 0.04, 9.4);
  const snoutBridge = createShellFurredPart(snoutGeo, creamFurMat, creamShellMats, 0.13, 0.006, 0.004, false);
  snoutBridge.scale.set(0.96, 0.78, 1.48);
  snoutBridge.position.set(0, -0.024, 0.155);
  headPivot.add(snoutBridge);

  const jowlL = new THREE.Mesh(track(new THREE.SphereGeometry(0.044, 10, 8)), creamFurMat);
  jowlL.scale.set(0.95, 0.85, 1.15);
  jowlL.position.set(-0.038, -0.055, 0.185);
  const jowlR = jowlL.clone();
  jowlR.position.x = 0.038;
  headPivot.add(jowlL, jowlR);

  // Friendly panting pink tongue
  const tongue = new THREE.Mesh(track(new THREE.SphereGeometry(0.026, 8, 8)), tongueMat);
  tongue.scale.set(0.9, 0.35, 1.55);
  tongue.position.set(0, -0.076, 0.215);
  tongue.rotation.x = 0.45;
  headPivot.add(tongue);

  // Glossy black nose
  const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.037, 12, 10)), noseMat);
  nose.scale.set(1.18, 0.86, 0.88);
  nose.position.set(0, -0.008, 0.258);
  headPivot.add(nose);

  // Expressive warm eyes with catchlight sparkles
  const eyeGeo = track(new THREE.SphereGeometry(0.024, 10, 10));
  const sparkGeo = track(new THREE.SphereGeometry(0.007, 6, 6));
  const buildEye = (side: -1 | 1) => {
    const eg = new THREE.Group();
    eg.position.set(side * 0.068, 0.038, 0.125);
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    const spark = new THREE.Mesh(sparkGeo, eyeSparkleMat);
    spark.position.set(side * 0.006, 0.008, 0.02);
    eg.add(eye, spark);
    headPivot.add(eg);
  };
  buildEye(-1);
  buildEye(1);

  // Shaggy Feathered Floppy Ears with Shell Fur + Cascading Ear Locks
  const earBaseGeo = buildFluffGeo(0.082, 2, 0.09, 5.1);
  const buildEar = (side: -1 | 1) => {
    const ep = new THREE.Group();
    ep.position.set(side * 0.135, 0.075, -0.005);
    const earFur = createShellFurredPart(earBaseGeo, warmEarMat, earShellMats, 0.28, 0.022, 0.008);
    earFur.scale.set(0.46, 1.24, 0.92);
    earFur.position.set(side * 0.022, -0.082, 0.008);
    earFur.rotation.z = side * 0.22;
    ep.add(earFur);
    addShaggyLocks(ep, 14, 0.032, 0.09, 0.06, side * 0.028, -0.095, 0.01, warmEarMat, 0.78, side * 19 + 40);
    headPivot.add(ep);
    return ep;
  };
  const earL = buildEar(-1);
  const earR = buildEar(1);

  // Fetch stick carried in mouth
  const mouthStick = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.02, 0.46, 6)), stickMat);
  mouthStick.rotation.z = Math.PI / 2;
  mouthStick.position.set(0, -0.06, 0.215);
  mouthStick.visible = false;
  headPivot.add(mouthStick);

  // --- 4 Articulated Furry Feathered Legs + Fuzzy Paws ---
  const upperLegGeo = track(new THREE.CylinderGeometry(0.064, 0.05, 0.26, 10));
  const lowerLegGeo = track(new THREE.CylinderGeometry(0.047, 0.04, 0.25, 10));
  const pawGeo = buildFluffGeo(0.056, 2, 0.08, 3.3);

  const buildLeg = (x: number, z: number, seed: number) => {
    const hip = new THREE.Group();
    hip.position.set(x, -0.06, z);

    const upper = createShellFurredPart(upperLegGeo, coatMat, goldenShellMats, 0.26, 0.014, 0.016);
    upper.position.y = -0.13;
    hip.add(upper);

    // Classic long Golden Retriever leg feathering locks down the rear of each leg!
    addShaggyLocks(hip, 12, 0.045, 0.1, 0.045, 0, -0.12, -0.032, creamFurMat, 0.82, seed);

    const knee = new THREE.Group();
    knee.position.y = -0.25;
    hip.add(knee);

    const lower = createShellFurredPart(lowerLegGeo, creamFurMat, creamShellMats, 0.24, 0.012, 0.014);
    lower.position.y = -0.125;
    knee.add(lower);

    addShaggyLocks(knee, 8, 0.035, 0.09, 0.035, 0, -0.11, -0.028, creamFurMat, 0.72, seed + 7);

    const paw = createShellFurredPart(pawGeo, creamFurMat, creamShellMats, 0.18, 0.005, 0.005, false);
    paw.scale.set(0.95, 0.56, 1.32);
    paw.position.set(0, -0.24, 0.022);
    knee.add(paw);

    bodyRoot.add(hip);
    return { hip, knee };
  };
  const legFL = buildLeg(-0.15, 0.3, 101);
  const legFR = buildLeg(0.15, 0.3, 113);
  const legBL = buildLeg(-0.145, -0.34, 127);
  const legBR = buildLeg(0.145, -0.34, 139);

  // --- Super Shaggy Plumed Golden Retriever Tail ---
  const tailBase = new THREE.Group();
  tailBase.position.set(0, 0.09, -0.49);
  bodyRoot.add(tailBase);

  const t1Geo = track(new THREE.CylinderGeometry(0.046, 0.06, 0.25, 8));
  const t1 = createShellFurredPart(t1Geo, coatMat, goldenShellMats, 0.34, 0.024, 0.012, false);
  t1.rotation.x = -0.9;
  t1.position.set(0, 0.07, -0.09);
  tailBase.add(t1);
  addShaggyLocks(tailBase, 14, 0.055, 0.08, 0.08, 0, 0.05, -0.09, creamFurMat, 1.05, 163);

  const tailMid = new THREE.Group();
  tailMid.position.set(0, 0.14, -0.17);
  tailBase.add(tailMid);

  const t2Geo = track(new THREE.CylinderGeometry(0.03, 0.048, 0.3, 8));
  const t2 = createShellFurredPart(t2Geo, creamFurMat, creamShellMats, 0.38, 0.03, 0.014, false);
  t2.rotation.x = -0.48;
  t2.position.set(0, 0.11, -0.08);
  tailMid.add(t2);
  // Long dramatic Golden-Retriever tail flag locks swaying as Bodie wags!
  addShaggyLocks(tailMid, 20, 0.05, 0.13, 0.07, 0, 0.09, -0.08, creamFurMat, 1.18, 179);

  // World thrown stick mesh for Fetch game
  const thrownStickMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.026, 0.54, 7)), stickMat);
  thrownStickMesh.visible = false;
  thrownStickMesh.castShadow = true;
  scene.add(thrownStickMesh);

  const thrownStick: ThrownStickState = {
    active: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    landed: false,
  };

  const state: DogStateData = {
    x: initialPos.x,
    y: startY,
    z: initialPos.z,
    yaw: Math.PI, // Facing toward the wooden house porch warmly on morning arrival!
    behavior: 'FOLLOW',
    happiness: 80,
    thirst: 22,
    hunger: 20,
    stateTimer: 4,
    hasBallInMouth: false,
  };

  let roamTarget = new THREE.Vector3(initialPos.x + 4, startY, initialPos.z + 2);
  let calledTimer = 0;
  let happyWagBoost = 0;
  let barkTimer = 9;
  let gaitPhase = 0;
  let lastStepHalf = 0;

  const callDog = (playerPos: THREE.Vector3) => {
    calledTimer = 6.5;
    state.behavior = 'GREET_PET';
    state.happiness = Math.min(100, state.happiness + 8);
    happyWagBoost = 3.5;
    roamTarget.set(playerPos.x + 1.5, playerPos.y, playerPos.z + 1.5);
  };

  const petDog = () => {
    state.happiness = Math.min(100, state.happiness + 18);
    happyWagBoost = 5.0;
    state.behavior = 'GREET_PET';
    state.stateTimer = 4.0;
  };

  const feedDog = () => {
    state.hunger = Math.max(0, state.hunger - 45);
    state.happiness = Math.min(100, state.happiness + 24);
    happyWagBoost = 6.0;
    state.behavior = 'GREET_PET';
    state.stateTimer = 4.5;
  };

  const throwFetchStick = (origin: THREE.Vector3, dir: THREE.Vector3) => {
    thrownStick.active = true;
    thrownStick.landed = false;
    thrownStick.pos.copy(origin).addScaledVector(dir, 0.7);
    thrownStick.vel.copy(dir).multiplyScalar(14.5);
    thrownStick.vel.y = Math.max(3.5, thrownStick.vel.y + 4.2);
    thrownStickMesh.position.copy(thrownStick.pos);
    thrownStickMesh.visible = true;
    state.hasBallInMouth = false;
    state.behavior = 'FETCH';
    happyWagBoost = 4.0;
  };

  const update: DogCompanionRig['update'] = ({
    dt,
    time,
    playerPos,
    litCampfirePos,
    porchSleepPos,
    timeOfDay,
    onBark,
    onFootstep,
    onFetchReturned,
  }) => {
    if (thrownStick.active && !thrownStick.landed) {
      thrownStick.vel.y -= 14.0 * dt;
      thrownStick.pos.addScaledVector(thrownStick.vel, dt);
      thrownStickMesh.rotation.x += dt * 7.5;
      thrownStickMesh.rotation.z += dt * 4.2;
      const gh = groundHeightAt(thrownStick.pos.x, thrownStick.pos.z);
      if (thrownStick.pos.y <= Math.max(0.12, gh + 0.08)) {
        thrownStick.pos.y = Math.max(0.12, gh + 0.08);
        thrownStick.landed = true;
        thrownStickMesh.rotation.set(0, Math.random() * Math.PI, Math.PI / 2);
      }
      thrownStickMesh.position.copy(thrownStick.pos);
    }

    state.thirst = Math.min(100, state.thirst + dt * 0.45);
    state.hunger = Math.min(100, state.hunger + dt * 0.25);
    happyWagBoost = Math.max(0, happyWagBoost - dt);
    calledTimer = Math.max(0, calledTimer - dt);
    state.stateTimer -= dt;

    if (state.stateTimer <= 0 && state.behavior !== 'FETCH') {
      const next: DogBehaviorState = chooseNextDogBehavior({
        dog: state,
        playerPos: { x: playerPos.x, z: playerPos.z },
        litCampfire: litCampfirePos ? { x: litCampfirePos.x, z: litCampfirePos.z } : null,
        timeOfDay,
        hasActiveFetchTarget: thrownStick.active || state.hasBallInMouth,
        playerCalled: calledTimer > 0,
        randVal: Math.random(),
      });
      state.behavior = next;
      state.stateTimer = next === 'PLAY_ROAM' ? 5.5 : 4.5 + Math.random() * 4;
      if (next === 'PLAY_ROAM') {
        const ang = Math.random() * Math.PI * 2;
        const r = 4.5 + Math.random() * 6.5;
        roamTarget.set(playerPos.x + Math.cos(ang) * r, 0, playerPos.z + Math.sin(ang) * r);
      }
    }

    let targetX = playerPos.x;
    let targetZ = playerPos.z;
    let stopRadius = 2.6;
    let moveSpeed = 3.6;

    if (state.behavior === 'FETCH') {
      if (!state.hasBallInMouth && thrownStick.active) {
        targetX = thrownStick.pos.x;
        targetZ = thrownStick.pos.z;
        stopRadius = 0.85;
        moveSpeed = 7.4;
      } else {
        targetX = playerPos.x;
        targetZ = playerPos.z;
        stopRadius = 2.0;
        moveSpeed = 5.6;
      }
    } else if (state.behavior === 'GREET_PET') {
      targetX = playerPos.x;
      targetZ = playerPos.z;
      stopRadius = 2.0;
      moveSpeed = 5.0;
    } else if (state.behavior === 'SIT_CAMPFIRE' && litCampfirePos) {
      const ang = Math.atan2(state.z - litCampfirePos.z, state.x - litCampfirePos.x);
      targetX = litCampfirePos.x + Math.cos(ang) * 2.15;
      targetZ = litCampfirePos.z + Math.sin(ang) * 2.15;
      stopRadius = 0.55;
      moveSpeed = 3.2;
    } else if (state.behavior === 'SLEEP_HOUSE') {
      targetX = porchSleepPos.x;
      targetZ = porchSleepPos.z;
      stopRadius = 0.55;
      moveSpeed = 2.6;
    } else if (state.behavior === 'DRINK_WATER') {
      const fw = getNearestFreshwaterTarget(state.x, state.z);
      targetX = fw.x;
      targetZ = fw.z;
      stopRadius = 0.6;
      moveSpeed = 3.4;
    } else if (state.behavior === 'PLAY_ROAM') {
      targetX = roamTarget.x;
      targetZ = roamTarget.z;
      stopRadius = 0.8;
      moveSpeed = 6.0;
    } else {
      const pDist = Math.hypot(playerPos.x - state.x, playerPos.z - state.z);
      moveSpeed = pDist > 9 ? 6.4 : 3.7;
      stopRadius = 2.7;
    }

    const dx = targetX - state.x;
    const dz = targetZ - state.z;
    const dist = Math.hypot(dx, dz);
    let actualSpeed = 0;

    if (dist > stopRadius) {
      const step = Math.min(dist - stopRadius * 0.5, moveSpeed * dt);
      const nx = state.x + (dx / dist) * step;
      const nz = state.z + (dz / dist) * step;
      if (groundHeightAt(nx, nz) > 0.15 || isInsideHouseFootprint(nx, nz)) {
        state.x = nx;
        state.z = nz;
        actualSpeed = step / Math.max(dt, 0.001);
      }
      const desiredYaw = Math.atan2(dx, dz);
      let diff = desiredYaw - state.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      state.yaw += diff * Math.min(1, dt * 8.5);
    } else {
      if (state.behavior === 'FETCH') {
        if (!state.hasBallInMouth && thrownStick.active) {
          state.hasBallInMouth = true;
          thrownStick.active = false;
          thrownStickMesh.visible = false;
          mouthStick.visible = true;
          onBark(Math.hypot(state.x - playerPos.x, state.z - playerPos.z));
        } else if (state.hasBallInMouth) {
          state.hasBallInMouth = false;
          mouthStick.visible = false;
          state.happiness = Math.min(100, state.happiness + 15);
          happyWagBoost = 4.5;
          state.behavior = 'GREET_PET';
          state.stateTimer = 3.0;
          onFetchReturned();
        }
      } else if (state.behavior === 'DRINK_WATER') {
        state.thirst = Math.max(0, state.thirst - dt * 26);
        if (state.thirst <= 5) {
          state.behavior = 'FOLLOW';
          state.stateTimer = 5;
        }
      } else if (state.behavior === 'SIT_CAMPFIRE' && litCampfirePos) {
        const desiredYaw = Math.atan2(litCampfirePos.x - state.x, litCampfirePos.z - state.z);
        state.yaw += (desiredYaw - state.yaw) * Math.min(1, dt * 4);
      } else {
        const desiredYaw = Math.atan2(playerPos.x - state.x, playerPos.z - state.z);
        let diff = desiredYaw - state.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        state.yaw += diff * Math.min(1, dt * 4);
      }
    }

    const onPorch =
      Math.abs(state.x - HOUSE_CENTER.x) < 4.1 &&
      state.z >= HOUSE_CENTER.z - 3.3 &&
      state.z <= HOUSE_CENTER.z + 5.9;
    const targetY = onPorch ? HOUSE_FLOOR_Y : Math.max(0.15, groundHeightAt(state.x, state.z));
    state.y = THREE.MathUtils.damp(state.y, targetY, 12, dt);

    group.position.set(state.x, state.y, state.z);
    group.rotation.y = state.yaw;
    mouthStick.visible = state.hasBallInMouth;

    const isMoving = actualSpeed > 0.35;
    const isSitting =
      !isMoving && (state.behavior === 'SIT_CAMPFIRE' || state.behavior === 'GREET_PET');
    const isSleeping = !isMoving && state.behavior === 'SLEEP_HOUSE';
    const isDrinking = !isMoving && state.behavior === 'DRINK_WATER';

    tongue.visible = !state.hasBallInMouth && !isSleeping;
    tongue.position.y = -0.076 + Math.sin(time * 9.5) * 0.005;

    const targetBodyY = isSleeping ? 0.27 : isSitting ? 0.45 : 0.56;
    const targetBodyPitch = isSitting ? -0.34 : isDrinking ? 0.22 : 0;
    bodyRoot.position.y = THREE.MathUtils.damp(bodyRoot.position.y, targetBodyY, 9, dt);
    bodyRoot.rotation.x = THREE.MathUtils.damp(bodyRoot.rotation.x, targetBodyPitch, 9, dt);

    if (isMoving) {
      gaitPhase += dt * (4.2 + actualSpeed * 1.45);
      const half = Math.floor(gaitPhase / Math.PI);
      if (half !== lastStepHalf) {
        lastStepHalf = half;
        onFootstep(Math.hypot(state.x - playerPos.x, state.z - playerPos.z));
      }
      const stride = Math.min(0.68, 0.25 + actualSpeed * 0.08);
      legFL.hip.rotation.x = Math.sin(gaitPhase) * stride;
      legBR.hip.rotation.x = Math.sin(gaitPhase + 0.3) * stride;
      legFR.hip.rotation.x = -Math.sin(gaitPhase) * stride;
      legBL.hip.rotation.x = -Math.sin(gaitPhase + 0.3) * stride;
      legFL.knee.rotation.x = Math.max(0, -Math.cos(gaitPhase)) * 0.55;
      legFR.knee.rotation.x = Math.max(0, Math.cos(gaitPhase)) * 0.55;
      legBL.knee.rotation.x = -Math.max(0, Math.cos(gaitPhase)) * 0.45;
      legBR.knee.rotation.x = -Math.max(0, -Math.cos(gaitPhase)) * 0.45;
      bodyRoot.position.y += Math.abs(Math.sin(gaitPhase)) * 0.04;
      earL.rotation.x = Math.sin(gaitPhase * 2) * 0.16;
      earR.rotation.x = Math.sin(gaitPhase * 2 + 0.4) * 0.16;
    } else if (isSitting) {
      legFL.hip.rotation.x = THREE.MathUtils.damp(legFL.hip.rotation.x, 0.3, 8, dt);
      legFR.hip.rotation.x = THREE.MathUtils.damp(legFR.hip.rotation.x, 0.3, 8, dt);
      legBL.hip.rotation.x = THREE.MathUtils.damp(legBL.hip.rotation.x, -1.05, 8, dt);
      legBR.hip.rotation.x = THREE.MathUtils.damp(legBR.hip.rotation.x, -1.05, 8, dt);
      legBL.knee.rotation.x = THREE.MathUtils.damp(legBL.knee.rotation.x, 1.35, 8, dt);
      legBR.knee.rotation.x = THREE.MathUtils.damp(legBR.knee.rotation.x, 1.35, 8, dt);
      legFL.knee.rotation.x = THREE.MathUtils.damp(legFL.knee.rotation.x, 0, 8, dt);
      legFR.knee.rotation.x = THREE.MathUtils.damp(legFR.knee.rotation.x, 0, 8, dt);
    } else if (isSleeping) {
      legFL.hip.rotation.x = THREE.MathUtils.damp(legFL.hip.rotation.x, -1.25, 6, dt);
      legFR.hip.rotation.x = THREE.MathUtils.damp(legFR.hip.rotation.x, -1.25, 6, dt);
      legBL.hip.rotation.x = THREE.MathUtils.damp(legBL.hip.rotation.x, -1.3, 6, dt);
      legBR.hip.rotation.x = THREE.MathUtils.damp(legBR.hip.rotation.x, -1.3, 6, dt);
      chest.scale.y = 1.08 + Math.sin(time * 1.8) * 0.04;
    } else {
      legFL.hip.rotation.x = THREE.MathUtils.damp(legFL.hip.rotation.x, 0, 8, dt);
      legFR.hip.rotation.x = THREE.MathUtils.damp(legFR.hip.rotation.x, 0, 8, dt);
      legBL.hip.rotation.x = THREE.MathUtils.damp(legBL.hip.rotation.x, 0, 8, dt);
      legBR.hip.rotation.x = THREE.MathUtils.damp(legBR.hip.rotation.x, 0, 8, dt);
      legFL.knee.rotation.x = THREE.MathUtils.damp(legFL.knee.rotation.x, 0, 8, dt);
      legFR.knee.rotation.x = THREE.MathUtils.damp(legFR.knee.rotation.x, 0, 8, dt);
      legBL.knee.rotation.x = THREE.MathUtils.damp(legBL.knee.rotation.x, 0, 8, dt);
      legBR.knee.rotation.x = THREE.MathUtils.damp(legBR.knee.rotation.x, 0, 8, dt);
    }

    const targetNeckPitch = isDrinking
      ? 0.92 + Math.sin(time * 9) * 0.12
      : isSleeping
        ? 0.65
        : isSitting
          ? 0.25
          : 0.0;
    neckPivot.rotation.x = THREE.MathUtils.damp(neckPivot.rotation.x, targetNeckPitch, 7, dt);
    headPivot.rotation.z = THREE.MathUtils.damp(
      headPivot.rotation.z,
      happyWagBoost > 0.2 ? Math.sin(time * 3.5) * 0.14 : 0,
      6,
      dt,
    );

    const wagSpeed = isSleeping ? 0.5 : happyWagBoost > 0 ? 15 : 6.5 + (state.happiness / 100) * 4;
    const wagAmp = isSleeping ? 0.04 : happyWagBoost > 0 ? 0.62 : 0.28;
    tailBase.rotation.y = Math.sin(time * wagSpeed) * wagAmp;
    tailMid.rotation.y = Math.sin(time * wagSpeed - 0.6) * wagAmp * 0.85;

    barkTimer -= dt;
    if (barkTimer <= 0 && !isSleeping) {
      barkTimer = 14 + Math.random() * 18;
      const dToPlayer = Math.hypot(state.x - playerPos.x, state.z - playerPos.z);
      if (dToPlayer < 22) {
        onBark(dToPlayer);
        happyWagBoost = Math.max(happyWagBoost, 1.5);
      }
    }
  };

  return {
    group,
    state,
    thrownStickMesh,
    callDog,
    petDog,
    feedDog,
    throwFetchStick,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
