import * as THREE from 'three';
import { resolveDogObstacles, type ObstacleBox, type ObstacleCircle } from './gameLogic';
import { groundHeightAt, HOUSE_CENTER, isInsideHouseFootprint, WATER_LEVEL } from './terrainMath';
import type { TextureBundle } from './textures';
import type { WeatherType } from './types';

export interface SolarScooterState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number; // m/s
  steerAngle: number; // radians
  battery: number; // 0..100%
  isCharging: boolean;
  chargingAtDock: boolean;
  chargeRatePerSec: number;
}

export interface SolarScooterRig {
  group: THREE.Group;
  dockGroup: THREE.Group;
  state: SolarScooterState;
  dockPos: THREE.Vector3;
  getInteractPos: (out: THREE.Vector3) => THREE.Vector3;
  getRiderEyePos: (out: THREE.Vector3) => THREE.Vector3;
  getDismountPos: (out: THREE.Vector3) => THREE.Vector3;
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
    wallColliders: readonly ObstacleBox[];
  }) => void;
  dispose: () => void;
}

/**
 * Pure calculation for solar charging rate (%/second) based on sun angle, weather, and dock proximity.
 */
export function computeSolarChargeRate(
  timeOfDay: number,
  weather: WeatherType,
  nearSolarDock: boolean,
): number {
  // Daylight sun window: 6:00 AM to 6:30 PM
  if (timeOfDay < 6.0 || timeOfDay > 18.5) return 0;
  const noonFactor = Math.sin(((timeOfDay - 6.0) / 12.5) * Math.PI);
  const weatherMult =
    weather === 'sunny' ? 1.0 : weather === 'cloudy' ? 0.45 : weather === 'rain' ? 0.15 : 0.05;
  const baseRate = nearSolarDock ? 6.5 : 2.2; // Dock solar array charges ~3x faster than onboard rear mini-panel
  return Math.max(0, baseRate * (0.3 + 0.7 * noonFactor) * weatherMult);
}

function createSolarCellTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f2342';
  ctx.fillRect(0, 0, 256, 256);

  // Monocrystalline photovoltaic blue-indigo cells with silver busbars
  const cols = 4;
  const rows = 6;
  const cw = 256 / cols;
  const ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 3;
      const y = r * ch + 3;
      const grad = ctx.createLinearGradient(x, y, x + cw - 6, y + ch - 6);
      grad.addColorStop(0, '#14305c');
      grad.addColorStop(0.5, '#1b4178');
      grad.addColorStop(1, '#10284c');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cw - 6, ch - 6);

      // Fine horizontal collector fingers
      ctx.strokeStyle = 'rgba(175, 208, 240, 0.24)';
      ctx.lineWidth = 1;
      for (let f = 1; f < 4; f++) {
        ctx.beginPath();
        ctx.moveTo(x, y + ((ch - 6) * f) / 4);
        ctx.lineTo(x + cw - 6, y + ((ch - 6) * f) / 4);
        ctx.stroke();
      }
      // Silver vertical busbar
      ctx.fillStyle = 'rgba(210, 228, 245, 0.52)';
      ctx.fillRect(x + (cw - 6) * 0.5 - 0.8, y, 1.6, ch - 6);
    }
  }
  // Outer silver aluminum border
  ctx.strokeStyle = '#b9c6d1';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 250);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSolarScooter(
  scene: THREE.Scene,
  textures: TextureBundle,
): SolarScooterRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const solarTex = track(createSolarCellTexture());

  // --- 1. House-Side Solar Charging Station (Parked neatly east of the wooden home!) ---
  const dockX = HOUSE_CENTER.x + 7.25;
  const dockZ = HOUSE_CENTER.z + 1.5;
  const dockY = groundHeightAt(dockX, dockZ);
  const dockPos = new THREE.Vector3(dockX, dockY, dockZ);

  const dockGroup = new THREE.Group();
  dockGroup.position.set(dockX, dockY, dockZ);
  dockGroup.rotation.y = -0.25;
  scene.add(dockGroup);

  const timberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7c5534,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.05,
      roughness: 0.88,
      envMapIntensity: 0.24,
    }),
  );
  const aluFrameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2ccd4,
      roughness: 0.34,
      metalness: 0.78,
    }),
  );
  const solarPanelMat = track(
    new THREE.MeshStandardMaterial({
      map: solarTex,
      roughness: 0.16,
      metalness: 0.25,
      envMapIntensity: 0.85,
    }),
  );
  const dockLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x62f295,
      emissive: 0x39e578,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    }),
  );

  // Wooden base pad + angled solar canopy rack
  const pad = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 0.12, 2.5)), timberMat);
  pad.position.set(-0.45, 0.05, 0.75);
  pad.receiveShadow = true;
  dockGroup.add(pad);

  for (const px of [-0.65, 0.65]) {
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.065, 1.55, 8)), timberMat);
    post.position.set(px, 0.76, -0.35);
    post.castShadow = true;
    dockGroup.add(post);
  }
  const crossBeam = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.07, 0.08)), timberMat);
  crossBeam.position.set(0, 1.48, -0.35);
  dockGroup.add(crossBeam);

  // Tilted photovoltaic solar panel facing southern tropical sun (+Z)
  const panelFrame = new THREE.Group();
  panelFrame.position.set(0, 1.56, -0.25);
  panelFrame.rotation.x = 0.46; // Tilted toward south sun!
  const panelBack = new THREE.Mesh(track(new THREE.BoxGeometry(1.62, 0.055, 1.12)), aluFrameMat);
  panelBack.castShadow = true;
  const panelCells = new THREE.Mesh(track(new THREE.PlaneGeometry(1.54, 1.04)), solarPanelMat);
  panelCells.rotation.x = -Math.PI / 2;
  panelCells.position.y = 0.03;
  panelFrame.add(panelBack, panelCells);
  dockGroup.add(panelFrame);

  // Solar charge controller box & glowing charge indicator on right post
  const ctrlBox = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.24, 0.34, 0.16)),
    track(new THREE.MeshStandardMaterial({ color: 0x26353e, roughness: 0.55, metalness: 0.22 })),
  );
  ctrlBox.position.set(0.65, 1.05, -0.24);
  dockGroup.add(ctrlBox);

  const dockLed = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.04, 0.02)), dockLedMat);
  dockLed.position.set(0.65, 1.12, -0.155);
  dockGroup.add(dockLed);

  // --- 2. Detailed Coastal Solar Mini Scooter (Parked right on the Solar Dock!) ---
  const initX = HOUSE_CENTER.x + 6.55;
  const initZ = HOUSE_CENTER.z + 2.35;
  const initY = groundHeightAt(initX, initZ);

  const group = new THREE.Group();
  group.position.set(initX, initY, initZ);
  scene.add(group);

  const tiltPivot = new THREE.Group();
  group.add(tiltPivot);

  // Subtle contact shadow under tires
  const shadowGeo = track(new THREE.CircleGeometry(0.88, 18));
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(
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
  contactShadow.position.y = 0.02;
  group.add(contactShadow);

  // Scooter PBR materials (distinct roughness & metalness contrast!)
  const bodyCreamMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9e6de, // Coastal seafoam cream
      roughness: 0.32,
      metalness: 0.18,
      envMapIntensity: 0.65,
    }),
  );
  const accentCoralMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc96c3e, // Warm terracotta stripe
      roughness: 0.38,
      metalness: 0.14,
      envMapIntensity: 0.5,
    }),
  );
  const seatLeatherMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6b3e22,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.25,
    }),
  );
  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d2022,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.18,
    }),
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8dfe6,
      roughness: 0.18,
      metalness: 0.9,
      envMapIntensity: 0.95,
    }),
  );
  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff6dc,
      emissive: 0xffd57a,
      emissiveIntensity: 0.35,
      roughness: 0.12,
    }),
  );
  const tailLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc82b2b,
      emissive: 0xff2f2f,
      emissiveIntensity: 0.55,
      roughness: 0.22,
    }),
  );
  const dashBatteryBarMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x52eb8a,
      emissive: 0x3be078,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    }),
  );

  // Wheel helper (+Z is forward for the scooter!)
  const buildWheel = (zPos: number) => {
    const wheel = new THREE.Group();
    wheel.position.set(0, 0.24, zPos);
    const tire = new THREE.Mesh(track(new THREE.TorusGeometry(0.185, 0.062, 10, 20)), rubberMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.13, 0.13, 0.075, 14)), chromeMat);
    rim.rotation.z = Math.PI / 2;
    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.045, 0.11, 10)), rubberMat);
    hub.rotation.z = Math.PI / 2;
    // Spokes so spin is clearly visible
    for (let s = 0; s < 4; s++) {
      const sp = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.24, 0.018)), chromeMat);
      sp.rotation.x = (s / 4) * Math.PI;
      wheel.add(sp);
    }
    wheel.add(tire, rim, hub);
    return wheel;
  };

  const rearWheel = buildWheel(-0.56);
  tiltPivot.add(rearWheel);

  // Floorboard & sculpted lower chassis deck
  const footboard = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.08, 0.72)), rubberMat);
  footboard.position.set(0, 0.25, 0.04);
  footboard.castShadow = true;
  tiltPivot.add(footboard);

  const lowerFairing = new THREE.Mesh(track(new THREE.BoxGeometry(0.49, 0.06, 0.78)), bodyCreamMat);
  lowerFairing.position.set(0, 0.21, 0.03);
  tiltPivot.add(lowerFairing);

  // Sculpted rear body housing & terracotta coastal racing stripe
  const rearBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.48, 0.42, 0.68)), bodyCreamMat);
  rearBody.position.set(0, 0.49, -0.44);
  rearBody.castShadow = true;
  tiltPivot.add(rearBody);

  const sideStripeL = new THREE.Mesh(track(new THREE.BoxGeometry(0.505, 0.085, 0.62)), accentCoralMat);
  sideStripeL.position.set(0, 0.5, -0.44);
  tiltPivot.add(sideStripeL);

  // Rounded rear fender & glowing tail light
  const rearFender = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 12, 1, false, 0, Math.PI)), bodyCreamMat);
  rearFender.rotation.z = Math.PI / 2;
  rearFender.position.set(0, 0.28, -0.58);
  tiltPivot.add(rearFender);

  const tailLight = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.07, 0.05)), tailLightMat);
  tailLight.position.set(0, 0.56, -0.79);
  tiltPivot.add(tailLight);

  // Cushioned brown leather saddle seat
  const saddle = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.13, 0.56)), seatLeatherMat);
  saddle.position.set(0, 0.74, -0.34);
  saddle.castShadow = true;
  tiltPivot.add(saddle);

  // Rear chrome rack with INTEGRATED MINI SOLAR PANEL (charges scooter outdoors!)
  const miniSolarFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.035, 0.34)), aluFrameMat);
  miniSolarFrame.position.set(0, 0.74, -0.78);
  miniSolarFrame.rotation.x = -0.14;
  const miniSolarFace = new THREE.Mesh(track(new THREE.PlaneGeometry(0.34, 0.3)), solarPanelMat);
  miniSolarFace.rotation.x = -Math.PI / 2 - 0.14;
  miniSolarFace.position.set(0, 0.762, -0.78);
  tiltPivot.add(miniSolarFrame, miniSolarFace);

  // Front shield apron
  const frontShield = new THREE.Mesh(track(new THREE.BoxGeometry(0.44, 0.68, 0.16)), bodyCreamMat);
  frontShield.position.set(0, 0.58, 0.42);
  frontShield.rotation.x = -0.22;
  frontShield.castShadow = true;
  tiltPivot.add(frontShield);

  const frontStripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.62, 0.175)), accentCoralMat);
  frontStripe.position.set(0, 0.59, 0.425);
  frontStripe.rotation.x = -0.22;
  tiltPivot.add(frontStripe);

  // --- Front Steering Column, Fork, Handlebars, Headlight & Analog Solar Dash ---
  const steerPivot = new THREE.Group();
  steerPivot.position.set(0, 0.24, 0.54);
  tiltPivot.add(steerPivot);

  const frontWheel = buildWheel(0);
  frontWheel.position.set(0, 0, 0);
  steerPivot.add(frontWheel);

  const frontFender = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 12, 1, false, 0, Math.PI)),
    accentCoralMat,
  );
  frontFender.rotation.z = Math.PI / 2;
  frontFender.position.set(0, 0.04, 0);
  steerPivot.add(frontFender);

  // Twin front forks + steering stem
  for (const fx of [-0.09, 0.09]) {
    const fork = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.024, 0.54, 8)), chromeMat);
    fork.position.set(fx, 0.26, -0.05);
    fork.rotation.x = -0.22;
    steerPivot.add(fork);
  }
  const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.036, 0.46, 10)), chromeMat);
  stem.position.set(0, 0.64, -0.14);
  stem.rotation.x = -0.22;
  steerPivot.add(stem);

  // Handlebar crossbar + rubber grips + brake levers + chrome mirrors
  const handleGroup = new THREE.Group();
  handleGroup.position.set(0, 0.84, -0.18);
  steerPivot.add(handleGroup);

  const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 0.64, 10)), chromeMat);
  bar.rotation.z = Math.PI / 2;
  handleGroup.add(bar);

  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.024, 0.16, 10)), rubberMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side * 0.26, 0, 0);
    handleGroup.add(grip);

    const lever = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.012, 0.02)), chromeMat);
    lever.position.set(side * 0.22, -0.012, 0.045);
    handleGroup.add(lever);

    // Chrome rearview mirror stalk + mirror head
    const stalk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6)), chromeMat);
    stalk.position.set(side * 0.21, 0.075, 0.01);
    stalk.rotation.z = -side * 0.25;
    handleGroup.add(stalk);

    const mirror = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.048, 0.016, 12)), chromeMat);
    mirror.rotation.x = Math.PI / 2;
    mirror.position.set(side * 0.24, 0.15, 0.01);
    handleGroup.add(mirror);
  }

  // Vintage circular headlight & small warm night beam
  const headlightHousing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.075, 0.11, 14)), bodyCreamMat);
  headlightHousing.rotation.x = Math.PI / 2;
  headlightHousing.position.set(0, 0.0, 0.07);
  handleGroup.add(headlightHousing);

  const headlightLens = new THREE.Mesh(track(new THREE.CylinderGeometry(0.074, 0.074, 0.02, 14)), headlightMat);
  headlightLens.rotation.x = Math.PI / 2;
  headlightLens.position.set(0, 0.0, 0.125);
  handleGroup.add(headlightLens);

  const headlightBeam = new THREE.PointLight(0xffe19c, 0, 14, 1.8);
  headlightBeam.position.set(0, 0.05, 0.6);
  handleGroup.add(headlightBeam);

  // Dash pod with live glowing Solar Battery bar visible right in First-Person View!
  const dashPod = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.06, 0.1)), rubberMat);
  dashPod.position.set(0, 0.055, -0.01);
  dashPod.rotation.x = -0.35;
  handleGroup.add(dashPod);

  const dashBatteryBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.13, 0.018, 0.015)), dashBatteryBarMat);
  dashBatteryBar.position.set(0, 0.07, -0.058);
  dashBatteryBar.rotation.x = -0.35;
  handleGroup.add(dashBatteryBar);

  // Scooter simulation state
  const state: SolarScooterState = {
    x: initX,
    y: initY,
    z: initZ,
    yaw: 0.35, // Facing welcomingly toward the front beach trail (+Z)
    speed: 0,
    steerAngle: 0,
    battery: 88, // Starts nearly full from morning tropical sunshine!
    isCharging: true,
    chargingAtDock: true,
    chargeRatePerSec: 0,
  };

  let groundPitch = 0;
  let bankRoll = 0;

  const MAX_FWD_SPEED = 11.8;
  const MAX_REV_SPEED = -3.4;
  const SCOOTER_RADIUS = 0.62;

  const getInteractPos = (out: THREE.Vector3) => out.set(state.x, state.y + 0.78, state.z);

  const getRiderEyePos = (out: THREE.Vector3) => {
    // Rider sits on the leather saddle (-0.18 back along scooter axis), eyes at 1.48m above ground
    const sx = Math.sin(state.yaw);
    const sz = Math.cos(state.yaw);
    return out.set(state.x - sx * 0.16, state.y + 1.48, state.z - sz * 0.16);
  };

  const getDismountPos = (out: THREE.Vector3) => {
    // Step off cleanly to the left side of the scooter
    const leftX = Math.cos(state.yaw);
    const leftZ = -Math.sin(state.yaw);
    const dx = state.x + leftX * 1.15;
    const dz = state.z + leftZ * 1.15;
    return out.set(dx, Math.max(0.2, groundHeightAt(dx, dz)), dz);
  };

  const update: SolarScooterRig['update'] = ({
    dt,
    time,
    isRiding,
    throttleInput,
    steerInput,
    timeOfDay,
    weather,
    isNight,
    obstacles,
    wallColliders,
  }) => {
    // 1. Solar Charging Physics (charges in daytime sun; 3x faster at the House Solar Dock!)
    const distToDock = Math.hypot(state.x - dockPos.x, state.z - dockPos.z);
    const nearDock = distToDock < 3.6;
    const solarRate = computeSolarChargeRate(timeOfDay, weather, nearDock);

    state.chargingAtDock = nearDock && !isRiding && solarRate > 0.05;
    state.chargeRatePerSec = !isRiding ? solarRate : solarRate * 0.25;
    state.isCharging = state.chargeRatePerSec > 0.05 && state.battery < 99.9;

    if (!isRiding && solarRate > 0) {
      state.battery = Math.min(100, state.battery + solarRate * dt);
    }

    // 2. Driving Physics when Riding (or natural coasting to a stop when dismounted)
    const targetSteer = isRiding ? THREE.MathUtils.clamp(-steerInput * 0.48, -0.48, 0.48) : 0;
    state.steerAngle = THREE.MathUtils.damp(state.steerAngle, targetSteer, 11, dt);

    if (isRiding) {
      const hasPower = state.battery > 0.5;
      const effThrottle = hasPower ? throttleInput : throttleInput * 0.18; // limp crawl if battery 0%

      if (Math.abs(effThrottle) > 0.05) {
        const accel = effThrottle > 0 ? 11.5 : 8.5;
        state.speed += effThrottle * accel * dt;
        // Drain battery gently under motor load (minus trickle sun!)
        if (hasPower) {
          const netDrain = Math.abs(effThrottle) * 1.35 - solarRate * 0.25;
          state.battery = THREE.MathUtils.clamp(state.battery - netDrain * dt, 0, 100);
        }
      } else {
        // Gentle regenerative rolling drag
        state.speed = THREE.MathUtils.damp(state.speed, 0, 3.8, dt);
      }

      state.speed = THREE.MathUtils.clamp(state.speed, MAX_REV_SPEED, MAX_FWD_SPEED);

      // Steering turns the scooter smoothly proportional to movement speed (plus slow low-speed pivot)
      if (Math.abs(state.speed) > 0.12) {
        const turnSign = state.speed >= 0 ? 1 : -1;
        const speedTurnFactor = Math.min(1, Math.abs(state.speed) / 2.2);
        state.yaw += state.steerAngle * 2.75 * speedTurnFactor * turnSign * dt;
      } else if (Math.abs(steerInput) > 0.1) {
        // Gentle foot-push turning at standstill
        state.yaw -= steerInput * 0.9 * dt;
      }
    } else {
      state.speed = THREE.MathUtils.damp(state.speed, 0, 6.5, dt);
    }

    // 3. Position Integration + Collision & Shoreline Safety
    if (Math.abs(state.speed) > 0.02) {
      const sx = Math.sin(state.yaw);
      const sz = Math.cos(state.yaw);
      const candX = state.x + sx * state.speed * dt;
      const candZ = state.z + sz * state.speed * dt;

      // Prevent driving inside the wooden house or into deep ocean water
      const inHouse = isInsideHouseFootprint(candX, candZ, 0.85);
      const candGround = groundHeightAt(candX, candZ);
      const tooDeep = candGround < WATER_LEVEL + 0.18;

      if (!inHouse && !tooDeep) {
        const resolved = resolveDogObstacles(
          candX,
          candZ,
          SCOOTER_RADIUS,
          obstacles,
          wallColliders,
          false,
        );
        const hitSomething = Math.hypot(resolved.x - candX, resolved.z - candZ) > 0.06;
        state.x = resolved.x;
        state.z = resolved.z;
        if (hitSomething) {
          state.speed *= 0.45;
        }
      } else {
        state.speed *= -0.15;
      }
    }

    // 4. Ground Placement, Slope Alignment, Turn Banking & Spinning Wheels
    const gY = Math.max(0.18, groundHeightAt(state.x, state.z));
    state.y = THREE.MathUtils.damp(state.y, gY, 14, dt);

    const fx = Math.sin(state.yaw) * 0.65;
    const fz = Math.cos(state.yaw) * 0.65;
    const hFront = groundHeightAt(state.x + fx, state.z + fz);
    const hBack = groundHeightAt(state.x - fx, state.z - fz);
    const targetPitch = THREE.MathUtils.clamp(-Math.atan2(hFront - hBack, 1.3), -0.4, 0.4);
    groundPitch = THREE.MathUtils.damp(groundPitch, targetPitch, 10, dt);

    const targetRoll = isRiding
      ? THREE.MathUtils.clamp(-state.steerAngle * Math.min(1, Math.abs(state.speed) / 6) * 0.55, -0.26, 0.26)
      : 0.06; // Subtle kickstand lean when parked!
    bankRoll = THREE.MathUtils.damp(bankRoll, targetRoll, 9, dt);

    group.position.set(state.x, state.y, state.z);
    group.rotation.y = state.yaw;
    tiltPivot.rotation.x = groundPitch;
    tiltPivot.rotation.z = bankRoll;

    // Steer handlebars & spin both pneumatic tires matched to exact distance traveled
    steerPivot.rotation.y = state.steerAngle;
    const wheelDelta = (state.speed * dt) / 0.24;
    frontWheel.rotation.x += wheelDelta;
    rearWheel.rotation.x += wheelDelta;

    // 5. Headlight, Dash Battery Gauge & Solar Dock Indicator Glow
    const headlightOn = isRiding || isNight;
    headlightMat.emissiveIntensity = headlightOn ? (isNight ? 2.4 : 0.9) : 0.15;
    headlightBeam.intensity = headlightOn && isNight ? 5.2 : 0;
    tailLightMat.emissiveIntensity = isRiding ? (throttleInput < -0.1 ? 2.4 : 1.1) : 0.25;

    const batFrac = Math.max(0.06, state.battery / 100);
    dashBatteryBar.scale.x = batFrac;
    dashBatteryBar.position.x = -0.065 * (1 - batFrac);
    dashBatteryBarMat.color.setHex(state.battery > 30 ? 0x52eb8a : state.battery > 12 ? 0xf2b94b : 0xe85a4a);
    dashBatteryBarMat.emissive.setHex(state.battery > 30 ? 0x3be078 : state.battery > 12 ? 0xe89b32 : 0xd64538);

    const pulse = state.chargingAtDock ? 0.9 + Math.sin(time * 3.5) * 0.45 : 0.25;
    dockLedMat.emissiveIntensity = solarRate > 0.05 ? pulse : 0.08;
  };

  return {
    group,
    dockGroup,
    state,
    dockPos,
    getInteractPos,
    getRiderEyePos,
    getDismountPos,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(group);
      scene.remove(dockGroup);
    },
  };
}
