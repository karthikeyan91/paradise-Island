import * as THREE from 'three';
import { resolveDogObstacles, type ObstacleCircle } from './gameLogic';
import type { HandlebarGripWorldTransforms } from './solarScooter';
import { groundHeightAt } from './terrainMath';
import type { TextureBundle } from './textures';
import type { VehicleSaveTransform, WeatherType } from './types';

export type ElectricBikeId = 'rainforest' | 'grassland';

export interface ElectricBikeConfig {
  id: ElectricBikeId;
  label: string;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  frameHex: number;
  accentHex: number;
  tireWidth: number;
}

export interface ElectricBikeState {
  id: ElectricBikeId;
  label: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number; // m/s
  steerAngle: number; // radians
  leanAngle: number; // radians
  battery: number; // 0..100%
  isCharging: boolean;
}

export interface ElectricBikeRig {
  group: THREE.Group;
  state: ElectricBikeState;
  getInteractPos: (out: THREE.Vector3) => THREE.Vector3;
  getRiderEyePos: (out: THREE.Vector3) => THREE.Vector3;
  getDismountPos: (out: THREE.Vector3) => THREE.Vector3;
  getHandlebarGripWorldTransforms: (out: HandlebarGripWorldTransforms) => HandlebarGripWorldTransforms;
  getSaveState: () => VehicleSaveTransform;
  restoreSaveState: (saved: VehicleSaveTransform | undefined) => void;
  update: (params: {
    dt: number;
    time: number;
    isRiding: boolean;
    throttleInput: number; // -1..1
    steerInput: number; // -1..1 (+right, -left)
    timeOfDay: number;
    weather: WeatherType;
    isNight: boolean;
    obstacles: readonly ObstacleCircle[];
  }) => void;
  dispose: () => void;
}

export function stepElectricBikePhysics(
  state: ElectricBikeState,
  input: { isRiding: boolean; throttleInput: number; steerInput: number },
  dt: number,
  timeOfDay: number,
  weather: WeatherType,
  obstacles: readonly ObstacleCircle[],
  sampleGroundHeight: (x: number, z: number) => number = groundHeightAt,
): void {
  const safeDt = Math.min(0.05, dt);

  // Passive solar/hub trickle recharge when parked in daylight
  const isDay = timeOfDay >= 6.0 && timeOfDay <= 18.2;
  const sunMul = weather === 'sunny' ? 1.0 : weather === 'cloudy' ? 0.55 : 0.25;
  const trickle = !input.isRiding && isDay ? 0.48 * sunMul : 0;
  state.isCharging = trickle > 0.02 && state.battery < 99.9;
  if (trickle > 0) {
    state.battery = Math.min(100, state.battery + trickle * safeDt);
  }

  const rawThrottle = input.isRiding ? THREE.MathUtils.clamp(input.throttleInput, -1, 1) : 0;
  const rawSteer = input.isRiding ? THREE.MathUtils.clamp(input.steerInput, -1, 1) : 0;

  const targetSteer = -rawSteer * 0.48;
  state.steerAngle = THREE.MathUtils.lerp(state.steerAngle, targetSteer, Math.min(1, safeDt * 8.5));

  const hasPower = state.battery > 0.3;
  const maxFwd = hasPower ? 12.6 : 4.5;
  const maxRev = -2.8;

  if (Math.abs(rawThrottle) > 0.05) {
    const drain = (0.1 + Math.abs(rawThrottle) * 0.32) * safeDt;
    state.battery = Math.max(0, state.battery - drain);
    const accel = rawThrottle > 0 ? 11.2 : 8.5;
    state.speed += rawThrottle * accel * safeDt;
  } else {
    state.speed *= Math.exp(-3.4 * safeDt);
    if (Math.abs(state.speed) < 0.05) state.speed = 0;
  }
  state.speed = THREE.MathUtils.clamp(state.speed, maxRev, maxFwd);

  // Agile bicycle steering & natural lean-into-turns
  const turnSign = state.speed >= -0.05 ? 1 : -1;
  const speedTurnFactor = Math.min(1, Math.abs(state.speed) / 3.2);
  state.yaw += state.steerAngle * 2.55 * speedTurnFactor * turnSign * safeDt;

  const targetLean = input.isRiding
    ? THREE.MathUtils.clamp(-state.steerAngle * (Math.abs(state.speed) / 11.5) * 0.52, -0.26, 0.26)
    : 0.14; // subtle parked kickstand tilt!
  state.leanAngle = THREE.MathUtils.lerp(state.leanAngle, targetLean, Math.min(1, safeDt * 7.5));

  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
  const nextX = state.x + sinY * state.speed * safeDt;
  const nextZ = state.z + cosY * state.speed * safeDt;
  const nextH = sampleGroundHeight(nextX, nextZ);

  // Keep e-bike safely on dry ground / shallow trail margins (prevent driving into ocean or deep lagoons)
  if (nextH >= 0.42 && nextH <= 21) {
    const resolved = resolveDogObstacles(nextX, nextZ, 0.72, obstacles, [], false);
    if (sampleGroundHeight(resolved.x, resolved.z) >= 0.38) {
      state.x = resolved.x;
      state.z = resolved.z;
    } else {
      state.speed *= 0.25;
    }
  } else {
    state.speed *= -0.15;
  }
  state.y = sampleGroundHeight(state.x, state.z);
}

export function createElectricBike(
  scene: THREE.Scene,
  textures: TextureBundle,
  config: ElectricBikeConfig,
): ElectricBikeRig {
  const initY = groundHeightAt(config.spawnX, config.spawnZ);
  const state: ElectricBikeState = {
    id: config.id,
    label: config.label,
    x: config.spawnX,
    y: initY,
    z: config.spawnZ,
    yaw: config.spawnYaw,
    speed: 0,
    steerAngle: 0,
    leanAngle: 0.14,
    battery: 92,
    isCharging: false,
  };

  const group = new THREE.Group();
  group.name = `ElectricBike_${config.id}`;
  group.position.set(state.x, state.y, state.z);
  group.rotation.y = state.yaw;
  scene.add(group);

  const tiltPivot = new THREE.Group();
  group.add(tiltPivot);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // Contact shadow disc
  const shadowGeo = track(new THREE.CircleGeometry(0.95, 16));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    track(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    ),
  );
  shadow.position.y = 0.025;
  group.add(shadow);

  // Realistic E-Bike PBR Materials
  const frameMat = track(
    new THREE.MeshStandardMaterial({
      color: config.frameHex,
      roughness: 0.32,
      metalness: 0.42,
    }),
  );
  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: config.accentHex,
      roughness: 0.36,
      metalness: 0.25,
    }),
  );
  const matteDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e2226,
      roughness: 0.82,
      metalness: 0.15,
    }),
  );
  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x181a1c,
      roughness: 0.94,
    }),
  );
  const alloyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd2da,
      roughness: 0.22,
      metalness: 0.85,
    }),
  );
  const saddleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2c2520,
      roughness: 0.78,
    }),
  );
  const batteryBarMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4df092,
      emissive: new THREE.Color(0x32de78),
      emissiveIntensity: 0.95,
      roughness: 0.2,
    }),
  );
  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: new THREE.Color(0xffe19c),
      emissiveIntensity: 0.4,
      roughness: 0.12,
    }),
  );
  const tailLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd92b2b,
      emissive: new THREE.Color(0xff2c2c),
      emissiveIntensity: 0.7,
    }),
  );

  // Wheel helper (+Z is forward)
  const wheelRadius = 0.36;
  const buildWheel = () => {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(
      track(new THREE.TorusGeometry(wheelRadius - config.tireWidth * 0.45, config.tireWidth, 10, 24)),
      rubberMat,
    );
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    w.add(tire);

    const rim = new THREE.Mesh(
      track(new THREE.TorusGeometry(wheelRadius - config.tireWidth * 1.15, 0.018, 6, 22)),
      alloyMat,
    );
    rim.rotation.y = Math.PI / 2;
    w.add(rim);

    // Disc brake rotor + hub
    const rotor = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 0.014, 14)), alloyMat);
    rotor.rotation.z = Math.PI / 2;
    rotor.position.x = 0.045;
    w.add(rotor);

    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.042, 0.042, 0.12, 10)), matteDarkMat);
    hub.rotation.z = Math.PI / 2;
    w.add(hub);

    // Crossed spokes so wheel rotation is crisp and unmistakable
    for (let s = 0; s < 6; s++) {
      const spoke = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.004, 0.004, (wheelRadius - 0.06) * 2, 4)),
        alloyMat,
      );
      spoke.rotation.x = (s / 6) * Math.PI;
      w.add(spoke);
    }
    return w;
  };

  const rearWheel = buildWheel();
  rearWheel.position.set(0, wheelRadius, -0.62);
  tiltPivot.add(rearWheel);

  // Tube segment helper between 2 local points
  const addTube = (
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    radius: number,
    mat: THREE.Material,
    parent: THREE.Object3D = tiltPivot,
  ) => {
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();
    const mesh = new THREE.Mesh(track(new THREE.CylinderGeometry(radius, radius, len, 8)), mat);
    mesh.position.copy(p1).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Sculpted Diamond Mountain / Trail E-Bike Frame
  const pHeadTop = new THREE.Vector3(0, 0.96, 0.44);
  const pHeadBot = new THREE.Vector3(0, 0.78, 0.5);
  const pSeatTop = new THREE.Vector3(0, 0.88, -0.18);
  const pBottomBracket = new THREE.Vector3(0, 0.34, -0.05);
  const pRearAxleL = new THREE.Vector3(0.075, wheelRadius, -0.62);
  const pRearAxleR = new THREE.Vector3(-0.075, wheelRadius, -0.62);

  addTube(pHeadBot, pHeadTop, 0.03, frameMat); // head tube
  addTube(pHeadTop, pSeatTop, 0.025, frameMat); // top tube
  addTube(pSeatTop, pBottomBracket, 0.026, frameMat); // seat tube
  // Thick hydroformed downtube housing the integrated lithium battery pack!
  addTube(pHeadBot, pBottomBracket, 0.052, matteDarkMat);
  // Twin rear chainstays & seatstays
  addTube(pBottomBracket, pRearAxleL, 0.018, frameMat);
  addTube(pBottomBracket, pRearAxleR, 0.018, frameMat);
  addTube(pSeatTop, pRearAxleL, 0.016, accentMat);
  addTube(pSeatTop, pRearAxleR, 0.016, accentMat);

  // Mid-drive electric motor casing + rotating pedal crankset
  const motorHousing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.095, 0.095, 0.14, 12)), matteDarkMat);
  motorHousing.rotation.z = Math.PI / 2;
  motorHousing.position.copy(pBottomBracket);
  motorHousing.castShadow = true;
  tiltPivot.add(motorHousing);

  const crankPivot = new THREE.Group();
  crankPivot.position.copy(pBottomBracket);
  tiltPivot.add(crankPivot);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.18, 0.032)), alloyMat);
    arm.position.set(side * 0.095, side * 0.08, 0);
    crankPivot.add(arm);
    const pedal = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.022, 0.075)), matteDarkMat);
    pedal.position.set(side * 0.145, side * 0.165, 0);
    crankPivot.add(pedal);
  }

  // Seatpost + Ergonomic Saddle + Rear Taillight + Trail Rack
  addTube(pSeatTop, new THREE.Vector3(0, 1.04, -0.22), 0.018, alloyMat);
  const saddle = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.065, 0.3)), saddleMat);
  saddle.position.set(0, 1.07, -0.22);
  saddle.castShadow = true;
  tiltPivot.add(saddle);

  const tailLight = new THREE.Mesh(track(new THREE.BoxGeometry(0.075, 0.035, 0.03)), tailLightMat);
  tailLight.position.set(0, 1.01, -0.37);
  tiltPivot.add(tailLight);

  if (config.id === 'rainforest') {
    // Utility rear trail rack on Rainforest E-Bike
    const rackTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.02, 0.42)), matteDarkMat);
    rackTop.position.set(0, 0.8, -0.62);
    tiltPivot.add(rackTop);
  }

  // Fold-down side kickstand (folds up neatly while riding!)
  const kickstand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.01, 0.36, 6)), matteDarkMat);
  kickstand.position.set(0.09, 0.2, -0.34);
  kickstand.rotation.z = -0.32;
  tiltPivot.add(kickstand);

  // =========================================================================
  // STEERING ASSEMBLY: Telescoping Fork, Front Wheel, Handlebars & Hand IK Grips
  // =========================================================================
  const steerPivot = new THREE.Group();
  steerPivot.position.set(0, 0.87, 0.47);
  steerPivot.rotation.x = -0.32; // authentic mountain bike head-tube rake!
  tiltPivot.add(steerPivot);

  const forkSuspension = new THREE.Group();
  steerPivot.add(forkSuspension);

  // Twin telescoping front fork stanchions
  for (const fx of [-0.075, 0.075]) {
    const upperFork = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.02, 0.34, 8)), alloyMat);
    upperFork.position.set(fx, -0.16, 0);
    steerPivot.add(upperFork);

    const lowerFork = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.022, 0.34, 8)), frameMat);
    lowerFork.position.set(fx, -0.38, 0);
    forkSuspension.add(lowerFork);
  }
  const frontWheel = buildWheel();
  frontWheel.position.set(0, -0.54, 0);
  forkSuspension.add(frontWheel);

  // Stem + Wide Mountain Handlebars + Grips + Brake Levers + LCD Display
  const handleGroup = new THREE.Group();
  handleGroup.position.set(0, 0.16, 0.02);
  handleGroup.rotation.x = 0.32; // level handlebars horizontally
  steerPivot.add(handleGroup);

  const stemMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.022, 0.12, 8)), matteDarkMat);
  stemMesh.position.set(0, -0.05, 0);
  handleGroup.add(stemMesh);

  const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.016, 0.72, 10)), matteDarkMat);
  bar.rotation.z = Math.PI / 2;
  handleGroup.add(bar);

  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.023, 0.023, 0.15, 10)), rubberMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side * 0.29, 0, 0);
    handleGroup.add(grip);

    const lever = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.012, 0.02)), alloyMat);
    lever.position.set(side * 0.23, -0.015, 0.042);
    handleGroup.add(lever);
  }

  // Exact world-space handlebar grip anchors for rigged GLB First-Person Hands!
  const leftGripAnchor = new THREE.Object3D();
  leftGripAnchor.position.set(0.28, 0.005, -0.005);
  leftGripAnchor.rotation.order = 'YXZ';
  leftGripAnchor.rotation.set(-0.2, Math.PI - 0.1, 0.09);
  handleGroup.add(leftGripAnchor);

  const rightGripAnchor = new THREE.Object3D();
  rightGripAnchor.position.set(-0.28, 0.005, -0.005);
  rightGripAnchor.rotation.order = 'YXZ';
  rightGripAnchor.rotation.set(-0.2, Math.PI + 0.1, -0.09);
  handleGroup.add(rightGripAnchor);

  // Center e-bike LCD computer & live battery strip
  const lcdPod = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.036, 0.07)), matteDarkMat);
  lcdPod.position.set(0, 0.036, -0.01);
  lcdPod.rotation.x = -0.35;
  handleGroup.add(lcdPod);

  const dashBatteryBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.085, 0.014, 0.012)), batteryBarMat);
  dashBatteryBar.position.set(0, 0.048, -0.044);
  dashBatteryBar.rotation.x = -0.35;
  handleGroup.add(dashBatteryBar);

  // LED Headlight & Night Beam
  const lampHousing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.042, 0.08, 12)), matteDarkMat);
  lampHousing.rotation.x = Math.PI / 2;
  lampHousing.position.set(0, -0.02, 0.07);
  handleGroup.add(lampHousing);

  const lampLens = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 0.015, 12)), headlightMat);
  lampLens.rotation.x = Math.PI / 2;
  lampLens.position.set(0, -0.02, 0.11);
  handleGroup.add(lampLens);

  const headlightBeam = new THREE.PointLight(0xffe8b5, 0, 16, 1.7);
  headlightBeam.position.set(0, 0.02, 0.65);
  handleGroup.add(headlightBeam);

  const tmpLocal = new THREE.Vector3();

  const getInteractPos = (out: THREE.Vector3) => out.set(state.x, state.y + 0.9, state.z);

  const getRiderEyePos = (out: THREE.Vector3) => {
    tmpLocal.set(0, 1.66, -0.18);
    tiltPivot.updateWorldMatrix(true, false);
    return out.copy(tmpLocal).applyMatrix4(tiltPivot.matrixWorld);
  };

  const getDismountPos = (out: THREE.Vector3) => {
    const sideX = state.x + Math.cos(state.yaw) * 1.15;
    const sideZ = state.z - Math.sin(state.yaw) * 1.15;
    const gy = groundHeightAt(sideX, sideZ);
    if (gy >= 0.4) return out.set(sideX, gy, sideZ);
    return out.set(state.x, state.y, state.z);
  };

  const getHandlebarGripWorldTransforms = (
    out: HandlebarGripWorldTransforms,
  ): HandlebarGripWorldTransforms => {
    group.updateMatrixWorld(true);
    leftGripAnchor.getWorldPosition(out.leftPos);
    leftGripAnchor.getWorldQuaternion(out.leftQuat);
    rightGripAnchor.getWorldPosition(out.rightPos);
    rightGripAnchor.getWorldQuaternion(out.rightQuat);
    return out;
  };

  const getSaveState = (): VehicleSaveTransform => ({
    x: Number(state.x.toFixed(2)),
    z: Number(state.z.toFixed(2)),
    yaw: Number(state.yaw.toFixed(3)),
    battery: Number(state.battery.toFixed(1)),
  });

  const restoreSaveState = (saved: VehicleSaveTransform | undefined) => {
    if (!saved) return;
    if (Number.isFinite(saved.x) && Number.isFinite(saved.z) && groundHeightAt(saved.x, saved.z) >= 0.4) {
      state.x = saved.x;
      state.z = saved.z;
    }
    if (Number.isFinite(saved.yaw)) state.yaw = saved.yaw;
    if (Number.isFinite(saved.battery)) state.battery = THREE.MathUtils.clamp(saved.battery, 0, 100);
    state.y = groundHeightAt(state.x, state.z);
    state.speed = 0;
    group.position.set(state.x, state.y, state.z);
    group.rotation.y = state.yaw;
  };

  const update: ElectricBikeRig['update'] = ({
    dt,
    time,
    isRiding,
    throttleInput,
    steerInput,
    timeOfDay,
    weather,
    isNight,
    obstacles,
  }) => {
    const safeDt = Math.min(0.05, dt);

    stepElectricBikePhysics(
      state,
      { isRiding, throttleInput, steerInput },
      safeDt,
      timeOfDay,
      weather,
      obstacles,
      groundHeightAt,
    );

    // Compute terrain pitch along bike wheel-base so both tires stay glued to hills!
    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    const hFront = groundHeightAt(state.x + sinY * 0.62, state.z + cosY * 0.62);
    const hRear = groundHeightAt(state.x - sinY * 0.62, state.z - cosY * 0.62);
    const pitch = THREE.MathUtils.clamp(Math.atan2(hRear - hFront, 1.24), -0.42, 0.42);

    group.position.set(state.x, state.y, state.z);
    group.rotation.y = state.yaw;
    tiltPivot.rotation.set(pitch, 0, state.leanAngle);

    // Steering, wheel rotation, pedal spin, suspension bump & kickstand fold
    steerPivot.rotation.y = state.steerAngle;
    const wheelDelta = (state.speed * safeDt) / wheelRadius;
    frontWheel.rotation.x += wheelDelta;
    rearWheel.rotation.x += wheelDelta;
    if (isRiding && Math.abs(state.speed) > 0.3) {
      crankPivot.rotation.x += wheelDelta * 0.65;
    }
    const bump = Math.abs(state.speed) > 0.5 ? Math.sin(time * 18) * Math.min(0.022, Math.abs(state.speed) * 0.002) : 0;
    forkSuspension.position.y = bump;
    kickstand.rotation.x = THREE.MathUtils.lerp(kickstand.rotation.x, isRiding ? 1.25 : 0, safeDt * 10);

    // Live battery gauge & night LED headlight
    dashBatteryBar.scale.x = Math.max(0.05, state.battery / 100);
    batteryBarMat.color.setHex(state.battery < 20 ? 0xf25c4b : 0x4df092);
    headlightMat.emissiveIntensity = isNight && isRiding ? 2.4 : 0.35;
    headlightBeam.intensity = isNight && isRiding ? 2.8 : 0;
  };

  return {
    group,
    state,
    getInteractPos,
    getRiderEyePos,
    getDismountPos,
    getHandlebarGripWorldTransforms,
    getSaveState,
    restoreSaveState,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(group);
    },
  };
}
