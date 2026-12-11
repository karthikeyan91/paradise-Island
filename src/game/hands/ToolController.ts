import * as THREE from 'three';
import { ITEM_CATALOG, isRawFish } from '../gameLogic';
import type { TextureBundle } from '../textures';
import type { FishingPhase, ItemId } from '../types';
import type { HandBoneRig, ToolGripProfile } from './handTypes';

export interface ToolSpringState {
  swayPosX: number;
  swayPosY: number;
  swayVelX: number;
  swayVelY: number;
  rotLagX: number;
  rotLagY: number;
  rotVelX: number;
  rotVelY: number;
  equipDrop: number;
  equipDropVel: number;
}

export function createInitialToolSpringState(): ToolSpringState {
  return {
    swayPosX: 0,
    swayPosY: 0,
    swayVelX: 0,
    swayVelY: 0,
    rotLagX: 0,
    rotLagY: 0,
    rotVelX: 0,
    rotVelY: 0,
    equipDrop: 0,
    equipDropVel: 0,
  };
}

/**
 * Pure second-order mass-spring-damper inertia solver for realistic tool weight & momentum.
 * Heavier tools (`massKg`) respond with slower angular acceleration, deeper sway lag, and weighty settle.
 */
export function stepToolSpringPhysics(
  state: ToolSpringState,
  params: {
    dt: number;
    massKg: number;
    lookDeltaX: number;
    lookDeltaY: number;
    moveSpeed: number;
    isRunning: boolean;
    isGrounded: boolean;
  },
): ToolSpringState {
  const dt = THREE.MathUtils.clamp(params.dt, 0.001, 0.05);
  const effMass = Math.max(0.35, 0.55 + params.massKg * 0.55);

  // Spring stiffness & damping scaled by physical mass (heavy axe lags & carries inertia; light knife is crisp)
  const posK = 95 / effMass;
  const posC = 15.5 / Math.sqrt(effMass);
  const rotK = 82 / effMass;
  const rotC = 14.2 / Math.sqrt(effMass);

  const weightScale = 0.72 + Math.min(2.2, params.massKg) * 0.28;
  const targetPosX = THREE.MathUtils.clamp(-params.lookDeltaX * 0.00048 * weightScale, -0.042, 0.042);
  const targetPosY = THREE.MathUtils.clamp(
    params.lookDeltaY * 0.00038 * weightScale + (params.isGrounded ? 0 : -0.025),
    -0.036,
    0.036,
  );
  const targetRotY = THREE.MathUtils.clamp(-params.lookDeltaX * 0.0022 * weightScale, -0.22, 0.22);
  const targetRotX = THREE.MathUtils.clamp(-params.lookDeltaY * 0.0018 * weightScale, -0.18, 0.18);

  const stepAxis = (pos: number, vel: number, target: number, k: number, c: number) => {
    const acc = (target - pos) * k - vel * c;
    const nextVel = vel + acc * dt;
    const nextPos = pos + nextVel * dt;
    return [nextPos, nextVel] as const;
  };

  const [swayPosX, swayVelX] = stepAxis(state.swayPosX, state.swayVelX, targetPosX, posK, posC);
  const [swayPosY, swayVelY] = stepAxis(state.swayPosY, state.swayVelY, targetPosY, posK, posC);
  const [rotLagX, rotVelX] = stepAxis(state.rotLagX, state.rotVelX, targetRotX, rotK, rotC);
  const [rotLagY, rotVelY] = stepAxis(state.rotLagY, state.rotVelY, targetRotY, rotK, rotC);
  const [equipDrop, equipDropVel] = stepAxis(state.equipDrop, state.equipDropVel, 0, 72 / effMass, 13.5 / Math.sqrt(effMass));

  return {
    swayPosX,
    swayPosY,
    swayVelX,
    swayVelY,
    rotLagX,
    rotLagY,
    rotVelX,
    rotVelY,
    equipDrop,
    equipDropVel,
  };
}

export interface ToolController {
  attachToHandRigs: (leftHand: HandBoneRig, rightHand: HandBoneRig) => void;
  setEquippedItem: (
    itemId: ItemId | null,
    profile: ToolGripProfile,
    roastingFishId?: ItemId | null,
    roastProgress?: number,
  ) => void;
  setSparkIntensity: (intensity: number) => void;
  getRodTipWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getLeftSupportPointWorld: (profile: ToolGripProfile, out: THREE.Vector3) => boolean;
  updateTools: (params: {
    dt: number;
    time: number;
    profile: ToolGripProfile;
    fishingPhase: FishingPhase;
    roastingOverFire: boolean;
    roastProgress: number;
    lookDeltaX: number;
    lookDeltaY: number;
    moveSpeed: number;
    isRunning: boolean;
    isGrounded: boolean;
  }) => { spring: ToolSpringState; reelPhase: number };
  dispose: () => void;
}

/**
 * Modular ToolController:
 * - Constructs detailed composite 3D tools anchored at exact ergonomic grip origins inside `rightHand.gripSocket`
 * - Supports seamless re-parenting onto async-loaded GLB hand bone sockets (`attachToHandRigs`)
 * - Provides left-hand secondary support anchor points (lower axe handle, fishing reel crank, fish body, skewer)
 * - Simulates weight-based spring inertia & physical momentum
 */
export function createToolController(
  initialLeftAnchor: THREE.Object3D,
  initialRightAnchor: THREE.Object3D,
  textures: TextureBundle,
): ToolController {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  let currentLeftParent: THREE.Object3D = initialLeftAnchor;
  let currentRightParent: THREE.Object3D = initialRightAnchor;

  // Dedicated tool socket root inside Right Hand's GripSocket bone (exact palm wrap center!)
  const rightToolRoot = new THREE.Group();
  rightToolRoot.name = 'RightToolRoot';
  currentRightParent.add(rightToolRoot);

  const leftToolRoot = new THREE.Group();
  leftToolRoot.name = 'LeftToolRoot';
  currentLeftParent.add(leftToolRoot);

  const attachToHandRigs: ToolController['attachToHandRigs'] = (leftHand, rightHand) => {
    currentRightParent.remove(rightToolRoot);
    currentLeftParent.remove(leftToolRoot);
    currentRightParent = rightHand.gripSocket;
    currentLeftParent = leftHand.gripSocket;
    currentRightParent.add(rightToolRoot);
    currentLeftParent.add(leftToolRoot);
  };

  // Materials with realistic roughness/metalness contrast
  const woodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7c5332,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.015,
      roughness: 0.78,
      envMapIntensity: 0.24,
    }),
  );
  const leatherWrapMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4b2f1d,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.18,
    }),
  );
  const bambooMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc0954f,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.28,
    }),
  );
  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4f565c,
      bumpMap: textures.rockBump,
      bumpScale: 0.028,
      roughness: 0.84,
      metalness: 0.08,
      envMapIntensity: 0.3,
    }),
  );
  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xbac3ca,
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 0.9,
    }),
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc89e4e,
      roughness: 0.28,
      metalness: 0.86,
      envMapIntensity: 0.85,
    }),
  );
  const ropeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa78a5b,
      roughness: 0.94,
      envMapIntensity: 0.18,
    }),
  );
  const corkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b7042,
      roughness: 0.88,
      envMapIntensity: 0.18,
    }),
  );
  const sparkMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffd56e,
      transparent: true,
      opacity: 0,
    }),
  );

  // --- 1. STONE AXE (Origin 0,0,0 = Upper right-hand leather grip; lower wrap at -0.125 for Left Hand support!) ---
  const axeGroup = new THREE.Group();
  // Ergonomic sculpted hickory shaft (radius 0.013..0.0155 matching axe handleRadius = 0.0145)
  const axeShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0132, 0.0152, 0.48, 12)), woodMat);
  axeShaft.position.set(0, 0.04, 0);
  axeGroup.add(axeShaft);
  // Leather grip wraps at upper right-hand grip & lower left-hand support grip
  const axeUpperWrap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0144, 0.0148, 0.09, 12)), leatherWrapMat);
  axeUpperWrap.position.set(0, 0.0, 0);
  axeGroup.add(axeUpperWrap);
  const axeLowerWrap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0152, 0.0158, 0.088, 12)), leatherWrapMat);
  axeLowerWrap.position.set(0, -0.125, 0);
  axeGroup.add(axeLowerWrap);
  // Knapped stone blade head + poll
  const axeBlade = new THREE.Mesh(track(new THREE.ConeGeometry(0.048, 0.132, 6)), stoneMat);
  axeBlade.position.set(0, 0.25, -0.044);
  axeBlade.rotation.x = -Math.PI / 2;
  axeBlade.scale.set(0.36, 1.0, 0.86);
  axeGroup.add(axeBlade);
  const axePoll = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.042, 0.036)), stoneMat);
  axePoll.position.set(0, 0.25, 0.018);
  axeGroup.add(axePoll);
  // Crossed rawhide lashings
  const axeLash1 = new THREE.Mesh(track(new THREE.TorusGeometry(0.024, 0.0055, 6, 14)), ropeMat);
  axeLash1.position.set(0, 0.246, -0.004);
  axeLash1.rotation.set(0.42, 0.35, 0);
  const axeLash2 = new THREE.Mesh(track(new THREE.TorusGeometry(0.024, 0.0055, 6, 14)), ropeMat);
  axeLash2.position.set(0, 0.246, -0.004);
  axeLash2.rotation.set(-0.42, -0.35, 0);
  axeGroup.add(axeLash1, axeLash2);
  axeGroup.visible = false;
  rightToolRoot.add(axeGroup);

  // --- 2. CARVING KNIFE (Origin 0,0,0 = Center of contoured wooden handle; radius 0.013) ---
  const knifeGroup = new THREE.Group();
  const knifeHandle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0125, 0.0138, 0.118, 12)), woodMat);
  knifeHandle.scale.set(0.86, 1, 1.12);
  knifeGroup.add(knifeHandle);
  const knifePommel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0132, 0.012, 0.014, 12)), brassMat);
  knifePommel.position.y = -0.062;
  knifeGroup.add(knifePommel);
  const knifeBolster = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.012, 0.018)), brassMat);
  knifeBolster.position.y = 0.062;
  knifeGroup.add(knifeBolster);
  // Beveled drop-point steel blade
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.002, 0);
  bladeShape.lineTo(0.013, 0);
  bladeShape.quadraticCurveTo(0.015, 0.095, 0.002, 0.148);
  bladeShape.lineTo(-0.005, 0.115);
  bladeShape.lineTo(-0.006, 0);
  bladeShape.closePath();
  const bladeGeo = track(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.0032,
      bevelEnabled: true,
      bevelThickness: 0.001,
      bevelSize: 0.0012,
      bevelSegments: 2,
    }),
  );
  bladeGeo.translate(-0.004, 0.066, -0.0016);
  bladeGeo.rotateY(Math.PI / 2);
  const knifeBlade = new THREE.Mesh(bladeGeo, steelMat);
  knifeGroup.add(knifeBlade);
  knifeGroup.visible = false;
  rightToolRoot.add(knifeGroup);

  // --- 3. FIRE STARTER (Flint in Left Hand + Forged C-Steel Striker + Spark Burst in Right Hand) ---
  const flintMesh = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.036, 0)), stoneMat);
  flintMesh.scale.set(1.18, 0.72, 0.96);
  flintMesh.visible = false;
  leftToolRoot.add(flintMesh);

  const strikerGroup = new THREE.Group();
  const strikerBar = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.03, 0.0072, 8, 16, Math.PI * 1.38)),
    steelMat,
  );
  strikerGroup.add(strikerBar);
  const sparkSphere = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.03, 0)), sparkMat);
  sparkSphere.position.set(-0.038, 0, -0.038);
  strikerGroup.add(sparkSphere);
  strikerGroup.visible = false;
  rightToolRoot.add(strikerGroup);

  // --- 4. BAMBOO FISHING ROD (Origin 0,0,0 = Cork grip; animated spinning reel crank at [-0.048, -0.024, -0.155]) ---
  const rodGroup = new THREE.Group();
  const rodCork = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0155, 0.0175, 0.24, 12)), corkMat);
  rodCork.rotation.x = Math.PI / 2;
  rodCork.position.z = -0.015;
  rodGroup.add(rodCork);
  const reelSeat = new THREE.Mesh(track(new THREE.CylinderGeometry(0.017, 0.017, 0.055, 12)), brassMat);
  reelSeat.rotation.x = Math.PI / 2;
  reelSeat.position.z = -0.145;
  rodGroup.add(reelSeat);
  const rodShaft1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0095, 0.0145, 0.94, 10)), bambooMat);
  rodShaft1.rotation.x = Math.PI / 2;
  rodShaft1.position.z = -0.6;
  rodGroup.add(rodShaft1);
  // Line guide rings along bamboo blank
  for (const gz of [-0.38, -0.72, -1.0]) {
    const guide = new THREE.Mesh(track(new THREE.TorusGeometry(0.011, 0.0018, 6, 12)), brassMat);
    guide.position.set(0, -0.016, gz);
    rodGroup.add(guide);
  }
  const rodTipPivot = new THREE.Group();
  rodTipPivot.position.z = -1.06;
  rodGroup.add(rodTipPivot);
  const rodShaft2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0042, 0.0095, 0.94, 8)), bambooMat);
  rodShaft2.rotation.x = Math.PI / 2;
  rodShaft2.position.z = -0.47;
  rodTipPivot.add(rodShaft2);
  const rodTipMarker = new THREE.Object3D();
  rodTipMarker.position.set(0, 0, -0.94);
  rodTipPivot.add(rodTipMarker);

  // Detailed Reel Drum + Rotating Crank Arm + Knob (where left hand's pinched fingers physically crank!)
  const reelPivot = new THREE.Group();
  reelPivot.position.set(-0.026, -0.024, -0.155);
  rodGroup.add(reelPivot);
  const reelDrum = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.028, 0.028, 14)), woodMat);
  reelDrum.rotation.z = Math.PI / 2;
  reelPivot.add(reelDrum);
  const reelRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.029, 0.003, 6, 14)), brassMat);
  reelRim.rotation.y = Math.PI / 2;
  reelRim.position.x = -0.014;
  reelPivot.add(reelRim);
  const crankArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.005, 0.036, 0.007)), brassMat);
  crankArm.position.set(-0.021, 0.015, 0);
  reelPivot.add(crankArm);
  const crankKnob = new THREE.Mesh(track(new THREE.CylinderGeometry(0.006, 0.006, 0.016, 8)), woodMat);
  crankKnob.rotation.z = Math.PI / 2;
  crankKnob.position.set(-0.028, 0.031, 0);
  reelPivot.add(crankKnob);
  const reelCrankHandleMarker = new THREE.Object3D();
  reelCrankHandleMarker.position.set(-0.03, 0.031, 0);
  reelPivot.add(reelCrankHandleMarker);

  rodGroup.visible = false;
  rightToolRoot.add(rodGroup);

  // --- 5. WOODEN STICK / FETCH STICK / BRANCH / FIREWOOD ---
  const fetchStickGroup = new THREE.Group();
  const mainStick = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.0195, 0.44, 9)), woodMat);
  mainStick.position.set(0, 0.08, 0);
  fetchStickGroup.add(mainStick);
  const twigStub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.006, 0.009, 0.09, 6)), woodMat);
  twigStub.position.set(0.024, 0.2, 0);
  twigStub.rotation.z = -0.58;
  fetchStickGroup.add(twigStub);
  fetchStickGroup.visible = false;
  rightToolRoot.add(fetchStickGroup);

  // --- 6. SCULPTED REALISTIC FISH (Natural supporting hold + cooking color/roughness shift) ---
  const createFishVisual = () => {
    const fg = new THREE.Group();
    const fMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd95d4a,
        roughness: 0.3,
        metalness: 0.16,
        envMapIntensity: 0.45,
      }),
    );
    const bellyMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe6dcd2,
        roughness: 0.28,
        metalness: 0.12,
      }),
    );
    const body = new THREE.Mesh(track(new THREE.SphereGeometry(0.048, 14, 12)), fMat);
    body.scale.set(0.46, 0.92, 2.35);
    fg.add(body);
    const belly = new THREE.Mesh(track(new THREE.SphereGeometry(0.041, 10, 8)), bellyMat);
    belly.scale.set(0.42, 0.65, 1.95);
    belly.position.set(0, -0.012, -0.005);
    fg.add(belly);
    const tail = new THREE.Mesh(track(new THREE.ConeGeometry(0.044, 0.082, 4)), fMat);
    tail.rotation.x = -Math.PI / 2;
    tail.scale.set(0.24, 1, 1);
    tail.position.z = 0.132;
    fg.add(tail);
    const dorsal = new THREE.Mesh(track(new THREE.BoxGeometry(0.007, 0.03, 0.102)), fMat);
    dorsal.position.set(0, 0.046, 0.01);
    fg.add(dorsal);
    const pecL = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.004, 0.036)), fMat);
    pecL.position.set(-0.022, -0.012, -0.035);
    pecL.rotation.set(0.15, 0.35, -0.35);
    const pecR = pecL.clone();
    pecR.position.x = 0.022;
    pecR.rotation.set(0.15, -0.35, 0.35);
    fg.add(pecL, pecR);
    const eyeMat = track(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.08 }));
    const eyeL = new THREE.Mesh(track(new THREE.SphereGeometry(0.0072, 8, 8)), eyeMat);
    eyeL.position.set(-0.018, 0.012, -0.078);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.018;
    fg.add(eyeL, eyeR);
    return { group: fg, mat: fMat };
  };

  const heldFish = createFishVisual();
  heldFish.group.visible = false;
  rightToolRoot.add(heldFish.group);

  // --- 6B. HELD / SKEWERED BEACH CRAB VISUAL ---
  const createCrabVisual = () => {
    const cg = new THREE.Group();
    const cMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xc84b2c,
        roughness: 0.42,
        metalness: 0.06,
      }),
    );
    const shell = new THREE.Mesh(track(new THREE.SphereGeometry(0.062, 12, 8)), cMat);
    shell.scale.set(1.24, 0.44, 0.92);
    cg.add(shell);
    const legGeo = track(new THREE.BoxGeometry(0.072, 0.011, 0.012));
    for (let li = 0; li < 3; li++) {
      const lz = 0.02 - li * 0.028;
      const legL = new THREE.Mesh(legGeo, cMat);
      legL.position.set(-0.082, -0.012, lz);
      legL.rotation.z = 0.34;
      const legR = new THREE.Mesh(legGeo, cMat);
      legR.position.set(0.082, -0.012, lz);
      legR.rotation.z = -0.34;
      cg.add(legL, legR);
    }
    const clawGeo = track(new THREE.ConeGeometry(0.017, 0.048, 6));
    for (const side of [-1, 1]) {
      const claw = new THREE.Mesh(clawGeo, cMat);
      claw.rotation.x = -Math.PI * 0.5;
      claw.rotation.z = -side * 0.35;
      claw.position.set(side * 0.068, 0.006, -0.064);
      cg.add(claw);
    }
    const eyeMat = track(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1 }));
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.0085, 6, 6)), eyeMat);
      eye.position.set(side * 0.025, 0.022, -0.048);
      cg.add(eye);
    }
    return { group: cg, mat: cMat };
  };

  const heldCrab = createCrabVisual();
  heldCrab.group.scale.setScalar(0.76);
  heldCrab.group.position.set(-0.014, 0.024, -0.022);
  heldCrab.group.rotation.set(0.18, 0.12, 0.76);
  heldCrab.group.visible = false;
  rightToolRoot.add(heldCrab.group);

  // --- 7. ROASTING STICK WITH SKEWERED FISH OR CRAB ---
  const roastStickGroup = new THREE.Group();
  const skewerRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0075, 0.0115, 0.86, 8)), woodMat);
  skewerRod.rotation.x = Math.PI / 2;
  skewerRod.position.z = -0.36;
  roastStickGroup.add(skewerRod);
  const roastFish = createFishVisual();
  roastFish.group.position.set(0, 0, -0.68);
  roastFish.group.rotation.y = Math.PI / 2;
  roastFish.group.visible = false;
  roastStickGroup.add(roastFish.group);
  const roastCrab = createCrabVisual();
  roastCrab.group.position.set(0, 0, -0.68);
  roastCrab.group.scale.setScalar(1.12);
  roastCrab.group.visible = false;
  roastStickGroup.add(roastCrab.group);
  roastStickGroup.visible = false;
  rightToolRoot.add(roastStickGroup);

  // --- 8. HELD COCONUT, SMOOTH STONE, & IRON GRILL RACK ---
  const heldCoconut = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.062, 14, 12)),
    track(new THREE.MeshStandardMaterial({ color: 0x6b4728, roughness: 0.9, envMapIntensity: 0.2 })),
  );
  heldCoconut.scale.set(0.95, 1.08, 0.95);
  heldCoconut.visible = false;
  rightToolRoot.add(heldCoconut);

  const heldStone = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.048, 1)), stoneMat);
  heldStone.scale.set(1.15, 0.72, 1.0);
  heldStone.visible = false;
  rightToolRoot.add(heldStone);

  const heldGrill = new THREE.Group();
  const grillRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.11, 0.008, 6, 18)), steelMat);
  grillRing.rotation.x = Math.PI / 2;
  heldGrill.add(grillRing);
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.004, 0.21, 5)), steelMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.z = i * 0.028;
    heldGrill.add(bar);
  }
  heldGrill.visible = false;
  rightToolRoot.add(heldGrill);

  let activeToolObj: THREE.Object3D | null = null;
  let lastEquippedId: ItemId | null = null;
  let spring = createInitialToolSpringState();
  let reelPhase = 0;

  const _rawColor = new THREE.Color();
  const _cookedColor = new THREE.Color(0xb86d32);
  const _cookedCrabColor = new THREE.Color(0xe0481e);
  const _localSupport = new THREE.Vector3();

  const hideAll = () => {
    axeGroup.visible = false;
    knifeGroup.visible = false;
    flintMesh.visible = false;
    strikerGroup.visible = false;
    rodGroup.visible = false;
    fetchStickGroup.visible = false;
    heldFish.group.visible = false;
    heldCrab.group.visible = false;
    roastStickGroup.visible = false;
    heldCoconut.visible = false;
    heldStone.visible = false;
    heldGrill.visible = false;
    activeToolObj = null;
  };

  const setEquippedItem: ToolController['setEquippedItem'] = (
    itemId,
    profile,
    roastingFishId = null,
    roastProgress = 0,
  ) => {
    if (itemId !== lastEquippedId) {
      // Smooth physical equip draw dip when switching tools
      spring.equipDrop = -0.14;
      spring.equipDropVel = 0.2;
      lastEquippedId = itemId;
    }

    hideAll();
    rightToolRoot.position.set(...profile.toolSocketOffset);
    rightToolRoot.rotation.set(...profile.toolSocketRotation);
    leftToolRoot.position.set(0, -0.018, -0.044);
    leftToolRoot.rotation.set(0, 0, 0);

    if (!itemId) return;

    if (itemId === 'stone_axe') {
      axeGroup.visible = true;
      activeToolObj = axeGroup;
    } else if (itemId === 'small_knife') {
      knifeGroup.visible = true;
      activeToolObj = knifeGroup;
    } else if (itemId === 'fire_starter') {
      flintMesh.visible = true;
      strikerGroup.visible = true;
      activeToolObj = strikerGroup;
    } else if (itemId === 'fishing_rod') {
      rodGroup.visible = true;
      activeToolObj = rodGroup;
    } else if (itemId === 'fetch_stick' || itemId === 'branch' || itemId === 'firewood') {
      fetchStickGroup.visible = true;
      // Scale thickness naturally for thick firewood vs slender stick
      const thickScale = itemId === 'firewood' ? 1.32 : itemId === 'branch' ? 0.85 : 1.0;
      fetchStickGroup.scale.set(thickScale, 1.0, thickScale);
      activeToolObj = fetchStickGroup;
    } else if (itemId === 'roasting_stick') {
      roastStickGroup.visible = true;
      const isCrab = roastingFishId === 'raw_crab';
      roastFish.group.visible = Boolean(roastingFishId) && !isCrab;
      roastCrab.group.visible = isCrab;
      if (roastingFishId) {
        const def = ITEM_CATALOG[roastingFishId];
        _rawColor.setHex(def.fishColor ?? 0xd95d4a);
        if (isCrab) {
          roastCrab.mat.color.copy(_rawColor).lerp(_cookedCrabColor, roastProgress);
          roastCrab.mat.roughness = 0.4 + roastProgress * 0.42;
        } else {
          roastFish.mat.color.copy(_rawColor).lerp(_cookedColor, roastProgress);
          roastFish.mat.roughness = 0.3 + roastProgress * 0.5;
        }
      }
      activeToolObj = roastStickGroup;
    } else if (itemId === 'raw_crab' || itemId === 'cooked_crab') {
      heldCrab.group.visible = true;
      heldCrab.mat.color.setHex(itemId === 'cooked_crab' ? 0xe0481e : 0xc84b2c);
      heldCrab.mat.roughness = itemId === 'cooked_crab' ? 0.72 : 0.4;
      activeToolObj = heldCrab.group;
    } else if (itemId === 'coconut') {
      heldCoconut.visible = true;
      activeToolObj = heldCoconut;
    } else if (itemId === 'stone') {
      heldStone.visible = true;
      activeToolObj = heldStone;
    } else if (itemId === 'cooking_grill') {
      heldGrill.visible = true;
      activeToolObj = heldGrill;
    } else if (ITEM_CATALOG[itemId]?.fishColor !== undefined) {
      heldFish.group.visible = true;
      heldFish.mat.color.setHex(ITEM_CATALOG[itemId].fishColor!);
      heldFish.mat.roughness = isRawFish(itemId) ? 0.3 : 0.78;
      activeToolObj = heldFish.group;
    }
  };

  const setSparkIntensity = (intensity: number) => {
    sparkMat.opacity = intensity;
    if (intensity > 0.05) {
      sparkSphere.scale.setScalar(0.85 + Math.random() * 0.7);
    }
  };

  const getRodTipWorldPos = (out: THREE.Vector3) => {
    rodTipMarker.getWorldPosition(out);
    return out;
  };

  const getLeftSupportPointWorld: ToolController['getLeftSupportPointWorld'] = (profile, out) => {
    if (!activeToolObj || !profile.leftSupportPointOnTool) return false;
    if (profile.category === 'fishing_rod') {
      // Track the actual rotating crank handle knob!
      reelCrankHandleMarker.getWorldPosition(out);
      return true;
    }
    _localSupport.set(...profile.leftSupportPointOnTool);
    out.copy(_localSupport);
    activeToolObj.localToWorld(out);
    return true;
  };

  const updateTools: ToolController['updateTools'] = ({
    dt,
    time,
    profile,
    fishingPhase,
    roastingOverFire,
    roastProgress,
    lookDeltaX,
    lookDeltaY,
    moveSpeed,
    isRunning,
    isGrounded,
  }) => {
    spring = stepToolSpringPhysics(spring, {
      dt,
      massKg: profile.massKg,
      lookDeltaX,
      lookDeltaY,
      moveSpeed,
      isRunning,
      isGrounded,
    });

    // Fishing rod flex & spinning reel crank animation
    if (profile.category === 'fishing_rod') {
      let targetFlex = 0.06;
      if (fishingPhase === 'waiting') {
        targetFlex = 0.09 + Math.sin(time * 2.1) * 0.025;
      } else if (fishingPhase === 'biting') {
        targetFlex = 0.38 + Math.sin(time * 28) * 0.09;
      } else if (fishingPhase === 'reeling') {
        targetFlex = 0.48 + Math.sin(time * 13) * 0.055;
        reelPhase += dt * 11.5;
        reelPivot.rotation.x = reelPhase;
      }
      rodTipPivot.rotation.x = THREE.MathUtils.damp(rodTipPivot.rotation.x, -targetFlex, 11, dt);
    }

    // Roasting stick gentle basting turn over campfire flames
    if (profile.category === 'roasting_stick') {
      const targetTurn = roastingOverFire ? Math.sin(time * 1.45) * 0.65 : 0;
      roastStickGroup.rotation.z = THREE.MathUtils.damp(roastStickGroup.rotation.z, targetTurn, 6, dt);
      if (roastingOverFire && roastFish.group.visible) {
        roastFish.mat.roughness = 0.3 + roastProgress * 0.5;
      }
    }

    return { spring, reelPhase };
  };

  return {
    attachToHandRigs,
    setEquippedItem,
    setSparkIntensity,
    getRodTipWorldPos,
    getLeftSupportPointWorld,
    updateTools,
    dispose: () => {
      currentRightParent.remove(rightToolRoot);
      currentLeftParent.remove(leftToolRoot);
      disposables.forEach((d) => d.dispose());
    },
  };
}
