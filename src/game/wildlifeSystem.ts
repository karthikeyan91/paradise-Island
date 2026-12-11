import * as THREE from 'three';
import { groundHeightAt, WATER_LEVEL } from './terrainMath';
import type { TextureBundle } from './textures';
import type { WildlifeEntity } from './wildlifeDetection';

export interface WildlifeSystemRig {
  group: THREE.Group;
  getEntities: () => readonly WildlifeEntity[];
  update: (params: {
    dt: number;
    time: number;
    playerPos: THREE.Vector3;
    dogPos: THREE.Vector3;
    onDolphinSplash?: (x: number, z: number) => void;
  }) => void;
  dispose: () => void;
}

interface CrabActor {
  entity: WildlifeEntity;
  root: THREE.Group;
  legsL: THREE.Mesh[];
  legsR: THREE.Mesh[];
  clawL: THREE.Group;
  clawR: THREE.Group;
  homeX: number;
  homeZ: number;
  moveDir: number;
  moveTimer: number;
  pauseTimer: number;
  phase: number;
}

interface CrocodileActor {
  entity: WildlifeEntity;
  root: THREE.Group;
  tailSegs: THREE.Group[];
  headGroup: THREE.Group;
  legs: THREE.Mesh[];
  patrolPhase: number;
  yaw: number;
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
  active: boolean;
}

/**
 * Builds the living Tropical Island Wildlife System:
 * - Animated coastal beach crabs scuttling sideways across sunny sand & fleeing gently when crowded
 * - Articulated shoreline saltwater crocodile patrolling/basking along the eastern coastal sandbank
 * - Graceful pod of 3 offshore dolphins swimming and leaping out of the turquoise ocean with splash rings
 * Exposes a clean extensible WildlifeEntity[] registry consumed by the dog companion's detection brain.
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

  // Shared PBR Materials
  const crabShellMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc84b2c,
      roughness: 0.42,
      metalness: 0.08,
      envMapIntensity: 0.55,
    }),
  );
  const crabLegMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd96e43,
      roughness: 0.58,
      metalness: 0.04,
      envMapIntensity: 0.35,
    }),
  );
  const eyeDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x111518,
      roughness: 0.16,
      metalness: 0.2,
    }),
  );

  const crocBackMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4834,
      roughness: 0.78,
      metalness: 0.05,
      envMapIntensity: 0.32,
    }),
  );
  const crocRidgeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x263122,
      roughness: 0.85,
      metalness: 0.04,
    }),
  );
  const crocBellyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8d8968,
      roughness: 0.72,
      metalness: 0.03,
    }),
  );
  const crocEyeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9b842,
      emissive: 0x4a3b08,
      emissiveIntensity: 0.35,
      roughness: 0.18,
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
      opacity: 0.35,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const entities: WildlifeEntity[] = [];

  // ============================================================================
  // 1. ANIMATED TROPICAL BEACH CRABS (6 crabs along sandy south beach cove)
  // ============================================================================
  const crabBodyGeo = track(new THREE.SphereGeometry(0.14, 12, 8));
  const crabLegGeo = track(new THREE.BoxGeometry(0.16, 0.022, 0.024));
  const crabArmGeo = track(new THREE.BoxGeometry(0.11, 0.034, 0.038));
  const crabPincerGeo = track(new THREE.ConeGeometry(0.036, 0.095, 6));
  const crabEyeGeo = track(new THREE.SphereGeometry(0.018, 6, 6));
  const crabShadowGeo = track(new THREE.CircleGeometry(0.24, 12));
  crabShadowGeo.rotateX(-Math.PI / 2);

  const crabHomes: [number, number][] = [
    [-6.5, 36.8],
    [4.2, 37.6],
    [12.8, 36.2],
    [-14.5, 39.2],
    [18.5, 39.0],
    [-2.4, 39.8],
  ];

  const crabs: CrabActor[] = crabHomes.map(([hx, hz], idx) => {
    const root = new THREE.Group();
    const gy = Math.max(0.08, groundHeightAt(hx, hz));
    root.position.set(hx, gy, hz);
    group.add(root);

    const shadow = new THREE.Mesh(crabShadowGeo, contactShadowMat);
    shadow.position.y = 0.015;
    root.add(shadow);

    // Flattened sculpted crab carapace
    const shell = new THREE.Mesh(crabBodyGeo, crabShellMat);
    shell.scale.set(1.22, 0.44, 0.92);
    shell.position.y = 0.075;
    shell.castShadow = true;
    root.add(shell);

    // Raised eye stalks
    for (const sx of [-0.055, 0.055]) {
      const eye = new THREE.Mesh(crabEyeGeo, eyeDarkMat);
      eye.position.set(sx, 0.125, 0.11);
      root.add(eye);
    }

    // Articulated front pincer claws
    const makeClaw = (side: -1 | 1) => {
      const cg = new THREE.Group();
      cg.position.set(side * 0.12, 0.075, 0.085);
      const arm = new THREE.Mesh(crabArmGeo, crabLegMat);
      arm.position.set(side * 0.04, 0, 0.035);
      arm.rotation.y = -side * 0.45;
      const pincer = new THREE.Mesh(crabPincerGeo, crabShellMat);
      pincer.rotation.x = Math.PI * 0.5;
      pincer.rotation.z = side * 0.35;
      pincer.position.set(side * 0.08, 0.01, 0.095);
      cg.add(arm, pincer);
      root.add(cg);
      return cg;
    };
    const clawL = makeClaw(-1);
    const clawR = makeClaw(1);

    // 6 articulated scuttling legs (3 per side)
    const legsL: THREE.Mesh[] = [];
    const legsR: THREE.Mesh[] = [];
    for (let li = 0; li < 3; li++) {
      const lz = 0.04 - li * 0.065;
      const lMesh = new THREE.Mesh(crabLegGeo, crabLegMat);
      lMesh.position.set(-0.18, 0.045, lz);
      lMesh.rotation.z = 0.34;
      root.add(lMesh);
      legsL.push(lMesh);

      const rMesh = new THREE.Mesh(crabLegGeo, crabLegMat);
      rMesh.position.set(0.18, 0.045, lz);
      rMesh.rotation.z = -0.34;
      root.add(rMesh);
      legsR.push(rMesh);
    }

    const entity: WildlifeEntity = {
      id: `crab_${idx}`,
      species: 'crab',
      threatLevel: 'curious',
      label: 'Beach Crab',
      x: hx,
      y: gy + 0.08,
      z: hz,
      vx: 0,
      vz: 0,
      active: true,
      visible: true,
    };
    entities.push(entity);

    return {
      entity,
      root,
      legsL,
      legsR,
      clawL,
      clawR,
      homeX: hx,
      homeZ: hz,
      moveDir: idx % 2 === 0 ? 1 : -1,
      moveTimer: 1.4 + idx * 0.45,
      pauseTimer: 0,
      phase: idx * 1.7,
    };
  });

  // ============================================================================
  // 2. SHORELINE SALTWATER CROCODILE (Eastern coastal cove sandbank)
  // ============================================================================
  const crocRoot = new THREE.Group();
  const crocStartX = 27.5;
  const crocStartZ = 44.5;
  crocRoot.position.set(crocStartX, Math.max(-0.1, groundHeightAt(crocStartX, crocStartZ)), crocStartZ);
  group.add(crocRoot);

  // Sculpted armored crocodile body (+Z forward)
  const crocTorso = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.32, 1.85)), crocBackMat);
  crocTorso.position.set(0, 0.24, 0);
  crocTorso.castShadow = true;
  crocRoot.add(crocTorso);

  const crocBelly = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.14, 1.78)), crocBellyMat);
  crocBelly.position.set(0, 0.11, 0);
  crocRoot.add(crocBelly);

  // Dorsal osteoderm armored back ridges
  const scuteGeo = track(new THREE.BoxGeometry(0.08, 0.075, 0.14));
  for (let s = 0; s < 8; s++) {
    const sz = -0.78 + s * 0.22;
    for (const sx of [-0.14, 0.14]) {
      const scute = new THREE.Mesh(scuteGeo, crocRidgeMat);
      scute.position.set(sx, 0.42, sz);
      crocRoot.add(scute);
    }
  }

  // Articulated Crocodile Head & Long Tapered Snout
  const crocHeadGroup = new THREE.Group();
  crocHeadGroup.position.set(0, 0.24, 0.92);
  crocRoot.add(crocHeadGroup);

  const skull = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.24, 0.46)), crocBackMat);
  skull.position.set(0, 0.02, 0.2);
  skull.castShadow = true;
  const snoutUpper = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.15, 0.72)), crocBackMat);
  snoutUpper.position.set(0, -0.01, 0.72);
  snoutUpper.castShadow = true;
  const snoutJaw = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.09, 0.68)), crocBellyMat);
  snoutJaw.position.set(0, -0.1, 0.68);
  crocHeadGroup.add(skull, snoutUpper, snoutJaw);

  // Raised reptile eye ridges + amber eyes
  for (const sx of [-0.18, 0.18]) {
    const brow = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.09, 0.14)), crocRidgeMat);
    brow.position.set(sx, 0.14, 0.26);
    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 8, 8)), crocEyeMat);
    eye.position.set(sx * 1.12, 0.145, 0.29);
    crocHeadGroup.add(brow, eye);
  }

  // 4 splayed reptilian legs
  const crocLegGeo = track(new THREE.BoxGeometry(0.24, 0.22, 0.24));
  const crocLegs: THREE.Mesh[] = [];
  for (const [lx, lz] of [
    [-0.42, 0.56],
    [0.42, 0.56],
    [-0.44, -0.58],
    [0.44, -0.58],
  ]) {
    const leg = new THREE.Mesh(crocLegGeo, crocBackMat);
    leg.position.set(lx, 0.11, lz);
    leg.castShadow = true;
    crocRoot.add(leg);
    crocLegs.push(leg);
  }

  // 3-segment sinuous armored swimming tail
  const crocTailSegs: THREE.Group[] = [];
  let prevParent: THREE.Object3D = crocRoot;
  const tailDims: [number, number, number, number][] = [
    [0.5, 0.26, 0.85, -0.92],
    [0.34, 0.21, 0.8, -0.8],
    [0.18, 0.15, 0.78, -0.74],
  ];
  for (let t = 0; t < tailDims.length; t++) {
    const [tw, th, tl, offsetZ] = tailDims[t];
    const segPivot = new THREE.Group();
    segPivot.position.set(0, t === 0 ? 0.21 : 0, offsetZ);
    const segMesh = new THREE.Mesh(track(new THREE.BoxGeometry(tw, th, tl)), crocBackMat);
    segMesh.position.set(0, 0, -tl * 0.48);
    segMesh.castShadow = true;
    const fin = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.11, tl * 0.82)), crocRidgeMat);
    fin.position.set(0, th * 0.52, -tl * 0.48);
    segPivot.add(segMesh, fin);
    prevParent.add(segPivot);
    crocTailSegs.push(segPivot);
    prevParent = segPivot;
  }

  const crocEntity: WildlifeEntity = {
    id: 'crocodile_east_cove',
    species: 'crocodile',
    threatLevel: 'danger',
    label: 'Saltwater Crocodile',
    x: crocStartX,
    y: 0.25,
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
    tailSegs: crocTailSegs,
    headGroup: crocHeadGroup,
    legs: crocLegs,
    patrolPhase: 0,
    yaw: -Math.PI * 0.5,
  };

  // ============================================================================
  // 3. OFFSHORE LEAPING DOLPHIN POD (3 dolphins arcing beyond south beach surf)
  // ============================================================================
  const dolphinBodyGeo = track(new THREE.SphereGeometry(0.32, 14, 10));
  const dolphinBeakGeo = track(new THREE.ConeGeometry(0.11, 0.46, 10));
  dolphinBeakGeo.rotateX(Math.PI / 2);
  const dolphinDorsalGeo = track(new THREE.ConeGeometry(0.14, 0.38, 6));
  const dolphinFinGeo = track(new THREE.BoxGeometry(0.42, 0.04, 0.18));
  const dolphinFlukeGeo = track(new THREE.BoxGeometry(0.68, 0.045, 0.26));

  const dolphinConfigs = [
    { cx: 1.5, cz: 57.5, rx: 14.5, rz: 4.8, angle: 0.2, speed: 0.28, period: 6.2, phase: 0.5 },
    { cx: 3.0, cz: 59.8, rx: 15.2, rz: 5.2, angle: 0.48, speed: 0.28, period: 6.2, phase: 1.4 },
    { cx: -1.5, cz: 62.2, rx: 16.5, rz: 5.5, angle: 2.8, speed: 0.25, period: 7.4, phase: 3.1 },
  ];

  const dolphins: DolphinActor[] = dolphinConfigs.map((cfg, idx) => {
    const root = new THREE.Group();
    group.add(root);

    // Streamlined fusiform dolphin body (+Z forward)
    const body = new THREE.Mesh(dolphinBodyGeo, dolphinBackMat);
    body.scale.set(0.85, 0.88, 2.75);
    body.castShadow = true;
    root.add(body);

    const belly = new THREE.Mesh(dolphinBodyGeo, dolphinBellyMat);
    belly.scale.set(0.76, 0.52, 2.25);
    belly.position.set(0, -0.12, 0.05);
    root.add(belly);

    // Bottle-nose rostrum
    const beak = new THREE.Mesh(dolphinBeakGeo, dolphinBackMat);
    beak.position.set(0, -0.04, 0.96);
    root.add(beak);

    // Swept dorsal fin
    const dorsal = new THREE.Mesh(dolphinDorsalGeo, dolphinBackMat);
    dorsal.position.set(0, 0.34, -0.08);
    dorsal.rotation.x = -0.35;
    dorsal.scale.set(0.32, 1, 1.3);
    root.add(dorsal);

    // Pectoral flippers
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(dolphinFinGeo, dolphinBackMat);
      fin.position.set(s * 0.28, -0.11, 0.22);
      fin.rotation.y = -s * 0.42;
      fin.rotation.z = -s * 0.35;
      root.add(fin);
    }

    // Articulated tail peduncle & horizontal fluke
    const tailFluke = new THREE.Group();
    tailFluke.position.set(0, 0, -0.78);
    const tailStock = new THREE.Mesh(dolphinBodyGeo, dolphinBackMat);
    tailStock.scale.set(0.35, 0.38, 1.15);
    tailStock.position.z = -0.25;
    const fluke = new THREE.Mesh(dolphinFlukeGeo, dolphinBackMat);
    fluke.position.z = -0.58;
    tailFluke.add(tailStock, fluke);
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

  // Expanding Ocean Splash Rings for Dolphin Breaches
  const splashGeo = track(new THREE.RingGeometry(0.32, 0.54, 18));
  splashGeo.rotateX(-Math.PI / 2);
  const splashRings: SplashRing[] = [];
  for (let i = 0; i < 6; i++) {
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
    splashRings.push({ mesh, mat, age: 0, maxAge: 1.5, active: false });
  }
  let nextSplashIdx = 0;
  const spawnSplashRing = (x: number, z: number) => {
    const ring = splashRings[nextSplashIdx];
    nextSplashIdx = (nextSplashIdx + 1) % splashRings.length;
    ring.active = true;
    ring.age = 0;
    ring.mesh.position.set(x, WATER_LEVEL + 0.08, z);
    ring.mesh.scale.setScalar(0.75);
    ring.mesh.visible = true;
    ring.mat.opacity = 0.72;
  };

  // ============================================================================
  // UPDATE LOOP
  // ============================================================================
  const update: WildlifeSystemRig['update'] = ({ dt, time, playerPos, dogPos, onDolphinSplash }) => {
    // 1. Update Beach Crabs (sideways scuttling + gentle flee response when approached)
    for (let i = 0; i < crabs.length; i++) {
      const c = crabs[i];
      const dPlayer = Math.hypot(playerPos.x - c.entity.x, playerPos.z - c.entity.z);
      const dDog = Math.hypot(dogPos.x - c.entity.x, dogPos.z - c.entity.z);
      const closestThreat = dDog < dPlayer ? dogPos : playerPos;
      const closestDist = Math.min(dPlayer, dDog);

      let speed = 0;
      let moveX = 0;
      let moveZ = 0;

      if (closestDist < 2.8) {
        // Scuttle quickly sideways away from approaching player/dog!
        const awayX = c.entity.x - closestThreat.x;
        const awayZ = c.entity.z - closestThreat.z;
        const len = Math.hypot(awayX, awayZ) || 1;
        speed = 1.65;
        moveX = (awayX / len) * speed;
        moveZ = (awayZ / len) * speed;
        c.root.rotation.y = Math.atan2(moveZ, moveX); // Sideways crab posture!
        c.pauseTimer = 0;
      } else if (c.pauseTimer > 0) {
        c.pauseTimer -= dt;
      } else {
        c.moveTimer -= dt;
        if (c.moveTimer <= 0) {
          c.pauseTimer = 1.1 + ((i * 37) % 10) * 0.18;
          c.moveTimer = 1.6 + ((i * 23) % 10) * 0.22;
          c.moveDir = -c.moveDir;
        }
        // Patrol sideways near home beach patch, gently pulling back if drifted far
        const homeDx = c.homeX - c.entity.x;
        const homeDz = c.homeZ - c.entity.z;
        const homeDist = Math.hypot(homeDx, homeDz);
        speed = 0.65;
        if (homeDist > 4.2) {
          moveX = (homeDx / homeDist) * speed;
          moveZ = (homeDz / homeDist) * speed;
        } else {
          moveX = c.moveDir * speed;
          moveZ = Math.sin(time * 0.7 + i) * 0.22;
        }
        c.root.rotation.y = Math.atan2(moveZ, moveX);
      }

      const candX = c.entity.x + moveX * dt;
      const candZ = c.entity.z + moveZ * dt;
      const candH = groundHeightAt(candX, candZ);
      if (candH > 0.14 && candH < 1.95) {
        c.entity.x = candX;
        c.entity.z = candZ;
        c.entity.y = candH + 0.08;
        c.entity.vx = moveX;
        c.entity.vz = moveZ;
      } else {
        c.moveDir = -c.moveDir;
        c.entity.vx = 0;
        c.entity.vz = 0;
      }

      c.root.position.set(c.entity.x, c.entity.y - 0.08, c.entity.z);

      // Animate legs & defensive/curious claws
      c.phase += dt * (speed > 0.1 ? 18 : 2.5);
      for (let li = 0; li < 3; li++) {
        const lift = speed > 0.1 ? Math.sin(c.phase + li * 2.1) * 0.28 : 0;
        c.legsL[li].rotation.z = 0.34 + lift;
        c.legsR[li].rotation.z = -0.34 - lift;
      }
      const clawRaise = closestDist < 3.6 ? 0.38 : Math.sin(time * 2.2 + i) * 0.1;
      c.clawL.rotation.x = -clawRaise;
      c.clawR.rotation.x = -clawRaise;
    }

    // 2. Update Shoreline Saltwater Crocodile (slow coastal cove patrol & sandbank basking)
    crocodile.patrolPhase += dt * 0.14;
    const prevCrocX = crocodile.entity.x;
    const prevCrocZ = crocodile.entity.z;
    // Slow figure-eight along eastern shallow cove sandbank (x: 24..34, z: 43.2..46.8)
    const targetX = 29.0 + Math.sin(crocodile.patrolPhase) * 4.8;
    const targetZ = 44.8 + Math.sin(crocodile.patrolPhase * 2.0) * 1.45;
    const dxC = targetX - prevCrocX;
    const dzC = targetZ - prevCrocZ;
    const moveC = Math.hypot(dxC, dzC);
    const crocSpeed = Math.min(0.68, moveC / Math.max(dt, 0.001));

    crocodile.entity.x = THREE.MathUtils.damp(prevCrocX, targetX, 1.8, dt);
    crocodile.entity.z = THREE.MathUtils.damp(prevCrocZ, targetZ, 1.8, dt);
    const crocGround = groundHeightAt(crocodile.entity.x, crocodile.entity.z);
    const crocY = Math.max(WATER_LEVEL - 0.14, crocGround);
    crocodile.entity.y = crocY + 0.22;
    crocodile.entity.vx = (crocodile.entity.x - prevCrocX) / Math.max(dt, 0.001);
    crocodile.entity.vz = (crocodile.entity.z - prevCrocZ) / Math.max(dt, 0.001);

    if (moveC > 0.002) {
      const desiredYaw = Math.atan2(dxC, dzC);
      const diff = Math.atan2(Math.sin(desiredYaw - crocodile.yaw), Math.cos(desiredYaw - crocodile.yaw));
      crocodile.yaw += diff * Math.min(1, dt * 2.4);
    }

    crocodile.root.position.set(crocodile.entity.x, crocY, crocodile.entity.z);
    crocodile.root.rotation.y = crocodile.yaw;

    // Sinuous swimming tail wave + subtle leg stride + alert head turn if dog/player nearby
    const swaySpeed = crocGround < WATER_LEVEL + 0.05 ? 3.2 : 1.9;
    const swayAmp = crocGround < WATER_LEVEL + 0.05 ? 0.24 : 0.11;
    for (let s = 0; s < crocodile.tailSegs.length; s++) {
      crocodile.tailSegs[s].rotation.y = Math.sin(time * swaySpeed - s * 0.85) * swayAmp * (0.7 + s * 0.28);
    }
    for (let li = 0; li < crocodile.legs.length; li++) {
      const sign = li % 2 === 0 ? 1 : -1;
      crocodile.legs[li].rotation.x = Math.sin(time * 2.5 + li * Math.PI * 0.5) * (crocSpeed > 0.12 ? 0.22 : 0.03) * sign;
    }
    const distToDog = Math.hypot(dogPos.x - crocodile.entity.x, dogPos.z - crocodile.entity.z);
    const lookTarget = distToDog < 14 ? dogPos : playerPos;
    const dLook = Math.hypot(lookTarget.x - crocodile.entity.x, lookTarget.z - crocodile.entity.z);
    let headTurn = Math.sin(time * 0.7) * 0.08;
    if (dLook < 16) {
      const rel = Math.atan2(
        Math.sin(Math.atan2(lookTarget.x - crocodile.entity.x, lookTarget.z - crocodile.entity.z) - crocodile.yaw),
        Math.cos(Math.atan2(lookTarget.x - crocodile.entity.x, lookTarget.z - crocodile.entity.z) - crocodile.yaw),
      );
      headTurn = THREE.MathUtils.clamp(rel, -0.42, 0.42);
    }
    crocodile.headGroup.rotation.y = THREE.MathUtils.damp(crocodile.headGroup.rotation.y, headTurn, 3.0, dt);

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

      // Graceful parabolic breach & leap during the first 2.0s of each cycle; shallow cruising dorsal crest otherwise
      let y = WATER_LEVEL - 0.52;
      let vy = 0;
      const leapDuration = 2.05;
      if (d.jumpCycle < leapDuration) {
        const u = d.jumpCycle / leapDuration; // 0..1
        // Smooth launch from -0.55m up to +1.85m crest and clean dive back to -0.55m!
        const arc = Math.sin(u * Math.PI);
        y = WATER_LEVEL - 0.55 + arc * 2.35;
        vy = (Math.cos(u * Math.PI) * Math.PI * 2.35) / leapDuration;
      } else {
        // Gentle undulating porpoise swim near surface
        const swimU = (d.jumpCycle - leapDuration) / (d.jumpPeriod - leapDuration);
        y = WATER_LEVEL - 0.34 + Math.sin(swimU * Math.PI * 2) * 0.28;
        vy = Math.cos(swimU * Math.PI * 2) * 0.35;
      }

      const aboveWater = y > WATER_LEVEL - 0.05;
      if (aboveWater !== d.wasAboveWater) {
        spawnSplashRing(x, z);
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
      // Pitch smoothly along tangent of leaping parabolic trajectory!
      d.root.rotation.x = THREE.MathUtils.clamp(-Math.atan2(vy, horizSpeed * 0.9), -0.95, 0.95);
      d.root.rotation.z = Math.sin(time * 2.5 + i) * 0.08;
      d.tailFluke.rotation.x = Math.sin(time * 9.5 + i * 1.4) * 0.26;
    }

    // 4. Animate Expanding Water Splash Rings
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
      r.mesh.scale.setScalar(0.75 + t * 3.8);
      r.mat.opacity = (1 - t) * (1 - t) * 0.65;
    }
  };

  return {
    group,
    getEntities: () => entities,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(group);
    },
  };
}
