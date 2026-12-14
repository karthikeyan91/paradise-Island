import * as THREE from 'three';
import { ALL_ISLAND_IDS, ISLANDS_META } from './islandsConfig';
import { evaluateGerstnerWave } from './oceanMath';
import type { HandlebarGripWorldTransforms } from './solarScooter';
import { groundHeightAt, WATER_LEVEL } from './terrainMath';
import type { TextureBundle } from './textures';
import type { VehicleSaveTransform, WeatherType } from './types';

export interface ElectricBoatState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number; // m/s (+ forward, - reverse)
  steerAngle: number; // -1..1
  throttle: number; // -1..1 smoothed
  battery: number; // 0..100%
  isCharging: boolean;
  chargeRatePerSec: number;
  pitch: number;
  roll: number;
}

export interface ElectricBoatRig {
  group: THREE.Group;
  state: ElectricBoatState;
  getInteractPos: (out: THREE.Vector3) => THREE.Vector3;
  getDriverEyePos: (out: THREE.Vector3) => THREE.Vector3;
  getDismountPos: (out: THREE.Vector3) => THREE.Vector3;
  getHandlebarGripWorldTransforms: (out: HandlebarGripWorldTransforms) => HandlebarGripWorldTransforms;
  getSaveState: () => VehicleSaveTransform;
  restoreSaveState: (saved: VehicleSaveTransform | undefined) => void;
  update: (params: {
    dt: number;
    time: number;
    isDriving: boolean;
    throttleInput: number; // -1..1
    steerInput: number; // -1..1 (+right, -left)
    timeOfDay: number;
    weather: WeatherType;
    windStrength: number;
    isNight: boolean;
  }) => void;
  dispose: () => void;
}

export function computeBoatSolarChargeRate(timeOfDay: number, weather: WeatherType): number {
  if (timeOfDay < 5.8 || timeOfDay > 18.6) return 0;
  const sunT = Math.sin(((timeOfDay - 5.8) / 12.8) * Math.PI);
  const weatherMul =
    weather === 'sunny' ? 1.0 : weather === 'cloudy' ? 0.58 : weather === 'rain' ? 0.28 : 0.16;
  return Math.max(0, sunT * weatherMul * 0.85);
}

export function stepBoatPhysics(
  state: ElectricBoatState,
  input: { isDriving: boolean; throttleInput: number; steerInput: number },
  dt: number,
  timeOfDay: number,
  weather: WeatherType,
  sampleGroundHeight: (x: number, z: number) => number = groundHeightAt,
): void {
  const safeDt = Math.min(0.05, dt);

  // Solar canopy charging whenever sunlight hits the roof
  const solarRate = computeBoatSolarChargeRate(timeOfDay, weather);
  state.chargeRatePerSec = solarRate;
  state.isCharging = solarRate > 0.02 && state.battery < 99.9;
  if (solarRate > 0) {
    state.battery = Math.min(100, state.battery + solarRate * safeDt);
  }

  const rawThrottle = input.isDriving ? THREE.MathUtils.clamp(input.throttleInput, -1, 1) : 0;
  const rawSteer = input.isDriving ? THREE.MathUtils.clamp(input.steerInput, -1, 1) : 0;

  state.throttle = THREE.MathUtils.lerp(state.throttle, rawThrottle, Math.min(1, safeDt * 4.2));
  state.steerAngle = THREE.MathUtils.lerp(state.steerAngle, rawSteer, Math.min(1, safeDt * 5.2));

  // Battery consumption proportional to electric motor load (emergency limp mode at 0% prevents stranding)
  const hasPower = state.battery > 0.3;
  const maxFwdSpeed = hasPower ? 17.5 : 5.2; // ~34 knots cruise, ~10 knots limp-home
  const maxRevSpeed = hasPower ? -5.5 : -2.6;

  if (Math.abs(state.throttle) > 0.05) {
    const drain = (0.14 + Math.abs(state.throttle) * 0.42) * safeDt;
    state.battery = Math.max(0, state.battery - drain);
    const accel = state.throttle > 0 ? 7.8 : 5.4;
    state.speed += state.throttle * accel * safeDt;
  } else {
    // Hydrodynamic water drag smoothly glides boat to rest
    state.speed *= Math.exp(-1.15 * safeDt);
    if (Math.abs(state.speed) < 0.04) state.speed = 0;
  }
  state.speed = THREE.MathUtils.clamp(state.speed, maxRevSpeed, maxFwdSpeed);

  // Responsive rudder + twin-prop vector steering (even at low docking speeds!)
  const steerAuthority = Math.min(1, 0.36 + Math.abs(state.speed) / 7.5);
  const reverseFlip = state.speed < -0.35 ? -0.75 : 1;
  if (Math.abs(state.steerAngle) > 0.01 && (Math.abs(state.speed) > 0.12 || Math.abs(rawThrottle) > 0.05)) {
    state.yaw -= state.steerAngle * 1.18 * steerAuthority * reverseFlip * safeDt;
  }

  // Advance hull & check coastline shoaling (keep hull safely in navigable water)
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
  const nextX = state.x + sinY * state.speed * safeDt;
  const nextZ = state.z + cosY * state.speed * safeDt;

  // Check bow & stern keel clearance against terrain floor
  const bowX = nextX + sinY * 2.35;
  const bowZ = nextZ + cosY * 2.35;
  const sternX = nextX - sinY * 2.0;
  const sternZ = nextZ - cosY * 2.0;
  const hCenter = sampleGroundHeight(nextX, nextZ);
  const hBow = sampleGroundHeight(bowX, bowZ);
  const hStern = sampleGroundHeight(sternX, sternZ);

  // Keep boat inside navigable archipelago bounds (±490m)
  const worldBoundsOk = Math.abs(nextX) < 485 && nextZ > -380 && nextZ < 570;

  if (worldBoundsOk && hCenter < -0.25 && hBow < -0.18 && hStern < -0.18) {
    state.x = nextX;
    state.z = nextZ;
  } else {
    // Gentle glance-off from shore / shoal without getting stuck
    const slideX = state.x + sinY * state.speed * safeDt;
    const slideZ = state.z + cosY * state.speed * safeDt;
    if (Math.abs(slideX) < 485 && sampleGroundHeight(slideX, state.z) < -0.28) {
      state.x = slideX;
      state.speed *= 0.65;
    } else if (slideZ > -380 && slideZ < 570 && sampleGroundHeight(state.x, slideZ) < -0.28) {
      state.z = slideZ;
      state.speed *= 0.65;
    } else {
      state.speed *= -0.18;
    }
  }
}

function createSolarCanopyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0d1b33';
  ctx.fillRect(0, 0, 512, 512);

  // Monocrystalline silicon cells with crisp silver busbars
  const cols = 6;
  const rows = 10;
  const cw = 512 / cols;
  const ch = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 3;
      const y = r * ch + 3;
      const w = cw - 6;
      const h = ch - 6;
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, '#132a4f');
      g.addColorStop(0.5, '#193764');
      g.addColorStop(1, '#0e2241');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);

      // Fine silver horizontal collector lines
      ctx.strokeStyle = 'rgba(185,215,245,0.22)';
      ctx.lineWidth = 1;
      for (let k = 1; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(x, y + (h * k) / 4);
        ctx.lineTo(x + w, y + (h * k) / 4);
        ctx.stroke();
      }
      // Twin vertical busbars
      ctx.fillStyle = 'rgba(210,228,245,0.48)';
      ctx.fillRect(x + w * 0.28, y, 2, h);
      ctx.fillRect(x + w * 0.72, y, 2, h);
    }
  }
  // Outer aluminum frame border
  ctx.strokeStyle = '#cfd8e3';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 500, 500);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createElectricBoat(
  scene: THREE.Scene,
  textures: TextureBundle,
): ElectricBoatRig {
  const homeDock = ISLANDS_META.home.dock;
  const initState: ElectricBoatState = {
    x: homeDock.moorX,
    y: WATER_LEVEL,
    z: homeDock.moorZ,
    yaw: Math.PI * 0.25,
    speed: 0,
    steerAngle: 0,
    throttle: 0,
    battery: 94,
    isCharging: false,
    chargeRatePerSec: 0,
    pitch: 0,
    roll: 0,
  };

  const group = new THREE.Group();
  group.name = 'SolarElectricMotorboat';
  group.position.set(initState.x, initState.y, initState.z);
  group.rotation.y = initState.yaw;
  scene.add(group);

  const hullPivot = new THREE.Group();
  group.add(hullPivot);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // Marine PBR Materials
  const hullWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf0f2f0,
      roughness: 0.24,
      metalness: 0.08,
    }),
  );
  const hullNavyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x193855,
      roughness: 0.28,
      metalness: 0.14,
    }),
  );
  const teakMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xba8f5e,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.05,
      roughness: 0.72,
    }),
  );
  const cushionMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6dcc8,
      roughness: 0.82,
    }),
  );
  const stainlessMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8e0e8,
      roughness: 0.18,
      metalness: 0.88,
    }),
  );
  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x20252a,
      roughness: 0.9,
    }),
  );
  const glassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8ed2e6,
      roughness: 0.22,
      metalness: 0.06,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const solarTex = track(createSolarCanopyTexture());
  const solarMat = track(
    new THREE.MeshStandardMaterial({
      map: solarTex,
      roughness: 0.16,
      metalness: 0.45,
    }),
  );
  const dashBarMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4df092,
      emissive: new THREE.Color(0x36de7b),
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  );
  const portLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b3b,
      emissive: new THREE.Color(0xff2b2b),
      emissiveIntensity: 0.9,
    }),
  );
  const stbdLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x35e06b,
      emissive: new THREE.Color(0x28d65e),
      emissiveIntensity: 0.9,
    }),
  );
  const sternLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff5d6,
      emissive: new THREE.Color(0xffe7a8),
      emissiveIntensity: 0.9,
    }),
  );

  // =========================================================================
  // 1. SCULPTED DEEP-V FIBERGLASS HULL (+Z is forward bow!)
  // =========================================================================
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.96, -2.25);
  hullShape.lineTo(0.96, -2.25);
  hullShape.quadraticCurveTo(1.06, 0.3, 0.78, 1.55);
  hullShape.quadraticCurveTo(0.38, 2.38, 0, 2.75);
  hullShape.quadraticCurveTo(-0.38, 2.38, -0.78, 1.55);
  hullShape.quadraticCurveTo(-1.06, 0.3, -0.96, -2.25);

  // Lower navy waterline hull
  const lowerHullGeo = track(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.12,
      bevelSegments: 3,
    }),
  );
  lowerHullGeo.rotateX(-Math.PI / 2);
  lowerHullGeo.scale(0.94, 1, 0.97);
  const lowerHull = new THREE.Mesh(lowerHullGeo, hullNavyMat);
  lowerHull.position.y = -0.34;
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  hullPivot.add(lowerHull);

  // Upper white freeboard hull
  const upperHullGeo = track(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.56,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    }),
  );
  upperHullGeo.rotateX(-Math.PI / 2);
  const upperHull = new THREE.Mesh(upperHullGeo, hullWhiteMat);
  upperHull.position.y = 0.06;
  upperHull.castShadow = true;
  upperHull.receiveShadow = true;
  hullPivot.add(upperHull);

  // Teak Wood Cockpit Deck Floor
  const deckMesh = new THREE.Mesh(track(new THREE.BoxGeometry(1.64, 0.06, 3.65)), teakMat);
  deckMesh.position.set(0, 0.65, -0.22);
  deckMesh.receiveShadow = true;
  hullPivot.add(deckMesh);

  // Raised Bow Casting Deck & Cushioned Seating
  const bowBench = new THREE.Mesh(track(new THREE.BoxGeometry(1.26, 0.22, 0.78)), cushionMat);
  bowBench.position.set(0, 0.82, 1.55);
  bowBench.castShadow = true;
  hullPivot.add(bowBench);

  // Side Gunwale Rails & Black Rub-Rail Trim
  for (const s of [-1, 1]) {
    const gunwale = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.22, 3.85)), hullWhiteMat);
    gunwale.position.set(s * 0.92, 0.76, -0.25);
    gunwale.castShadow = true;
    hullPivot.add(gunwale);

    const rubRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.08, 3.9)), rubberMat);
    rubRail.position.set(s * 1.0, 0.72, -0.25);
    hullPivot.add(rubRail);

    // Stainless bow cleats
    const cleat = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.05, 0.2)), stainlessMat);
    cleat.position.set(s * 0.72, 0.9, 1.55);
    hullPivot.add(cleat);
  }

  // Captain's Bench Seat behind steering console
  const helmSeatBase = new THREE.Mesh(track(new THREE.BoxGeometry(1.16, 0.42, 0.52)), hullWhiteMat);
  helmSeatBase.position.set(0, 0.86, -1.12);
  helmSeatBase.castShadow = true;
  hullPivot.add(helmSeatBase);

  const helmCushion = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 0.12, 0.56)), cushionMat);
  helmCushion.position.set(0, 1.1, -1.12);
  hullPivot.add(helmCushion);

  const helmBackrest = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.34, 0.1)), cushionMat);
  helmBackrest.position.set(0, 1.32, -1.36);
  hullPivot.add(helmBackrest);

  // =========================================================================
  // 2. CENTER STEERING CONSOLE, WHEEL, HAND GRIPS, THROTTLE & INSTRUMENT POD
  // =========================================================================
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(0, 0.68, -0.18);
  hullPivot.add(consoleGroup);

  const consoleBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.84, 0.92, 0.56)), hullWhiteMat);
  consoleBody.position.set(0, 0.46, 0);
  consoleBody.castShadow = true;
  consoleGroup.add(consoleBody);

  // Enclosed LiFePO4 Marine Battery Pack & Charge Controller visible on lower console side
  const battBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.34, 0.38)), rubberMat);
  battBox.position.set(0.32, 0.24, -0.04);
  consoleGroup.add(battBox);

  // Crystal-clear Tinted Marine Windshield with slim anodized aluminum frame (unobstructed ocean view!)
  const windshieldGroup = new THREE.Group();
  windshieldGroup.position.set(0, 1.04, 0.22);
  windshieldGroup.rotation.x = -0.36;
  consoleGroup.add(windshieldGroup);

  const windshield = new THREE.Mesh(track(new THREE.PlaneGeometry(0.82, 0.28)), glassMat);
  windshield.renderOrder = 4;
  windshieldGroup.add(windshield);

  const wsTopRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 0.024, 0.024)), stainlessMat);
  wsTopRail.position.set(0, 0.145, 0);
  windshieldGroup.add(wsTopRail);
  for (const s of [-1, 1]) {
    const wsSideRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.29, 0.024)), stainlessMat);
    wsSideRail.position.set(s * 0.418, 0, 0);
    windshieldGroup.add(wsSideRail);
  }

  // Dash Instrument Panel + Live Glowing Solar Battery Bar
  const dashFace = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.22, 0.08)), rubberMat);
  dashFace.position.set(0, 0.88, -0.24);
  dashFace.rotation.x = -0.38;
  consoleGroup.add(dashFace);

  const dashBatteryBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.04, 0.02)), dashBarMat);
  dashBatteryBar.position.set(0.14, 0.92, -0.29);
  dashBatteryBar.rotation.x = -0.38;
  consoleGroup.add(dashBatteryBar);

  // Rotating Marine Steering Wheel with Exact Hand IK Grip Anchors!
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(-0.08, 0.84, -0.34);
  wheelPivot.rotation.x = -0.36;
  consoleGroup.add(wheelPivot);

  const wheelRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.21, 0.022, 10, 24)), rubberMat);
  wheelPivot.add(wheelRim);
  const wheelHub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 10)), stainlessMat);
  wheelHub.rotation.x = Math.PI / 2;
  wheelPivot.add(wheelHub);
  for (let sp = 0; sp < 3; sp++) {
    const spoke = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6)), stainlessMat);
    const a = (sp / 3) * Math.PI * 2;
    spoke.position.set(Math.sin(a) * 0.1, Math.cos(a) * 0.1, 0);
    spoke.rotation.z = -a;
    wheelPivot.add(spoke);
  }

  // Exact grip anchors at 10-and-2 on steering wheel (+X is driver's left, -X is driver's right)
  const leftGripAnchor = new THREE.Object3D();
  leftGripAnchor.position.set(0.2, 0.04, -0.02);
  leftGripAnchor.rotation.order = 'YXZ';
  leftGripAnchor.rotation.set(-0.22, Math.PI - 0.12, 0.25);
  wheelPivot.add(leftGripAnchor);

  const rightGripAnchor = new THREE.Object3D();
  rightGripAnchor.position.set(-0.2, 0.04, -0.02);
  rightGripAnchor.rotation.order = 'YXZ';
  rightGripAnchor.rotation.set(-0.22, Math.PI + 0.12, -0.25);
  wheelPivot.add(rightGripAnchor);

  // Chrome Electric Throttle Lever on starboard side of console
  const throttlePivot = new THREE.Group();
  throttlePivot.position.set(-0.44, 0.84, -0.14);
  consoleGroup.add(throttlePivot);
  const throttleArm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 8)), stainlessMat);
  throttleArm.position.y = 0.11;
  throttlePivot.add(throttleArm);
  const throttleKnob = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 8, 8)), rubberMat);
  throttleKnob.position.y = 0.24;
  throttlePivot.add(throttleKnob);

  // =========================================================================
  // 3. SOLAR CANOPY ROOF (4 Stainless Stanchions + 2 Photovoltaic Panels + Cable)
  // =========================================================================
  const canopyY = 2.48;
  const stanchionGeo = track(new THREE.CylinderGeometry(0.026, 0.028, 1.72, 8));
  const stanchionCoords = [
    [-0.86, 0.55],
    [0.86, 0.55],
    [-0.86, -1.35],
    [0.86, -1.35],
  ];
  for (const [sx, sz] of stanchionCoords) {
    const post = new THREE.Mesh(stanchionGeo, stainlessMat);
    post.position.set(sx, 1.62, sz);
    post.castShadow = true;
    hullPivot.add(post);
  }
  // Roof perimeter stainless frame rails
  const sideRailGeo = track(new THREE.CylinderGeometry(0.022, 0.022, 2.02, 8));
  sideRailGeo.rotateX(Math.PI / 2);
  for (const sx of [-0.86, 0.86]) {
    const rail = new THREE.Mesh(sideRailGeo, stainlessMat);
    rail.position.set(sx, canopyY, -0.4);
    hullPivot.add(rail);
  }
  const crossRailGeo = track(new THREE.CylinderGeometry(0.022, 0.022, 1.78, 8));
  crossRailGeo.rotateZ(Math.PI / 2);
  for (const sz of [0.55, -0.4, -1.35]) {
    const rail = new THREE.Mesh(crossRailGeo, stainlessMat);
    rail.position.set(0, canopyY, sz);
    hullPivot.add(rail);
  }

  // Twin Photovoltaic Solar Panels mounted cleanly atop the canopy!
  const panelGeo = track(new THREE.BoxGeometry(1.74, 0.055, 0.94));
  for (const pz of [0.09, -0.9]) {
    const panel = new THREE.Mesh(panelGeo, solarMat);
    panel.position.set(0, canopyY + 0.05, pz);
    panel.castShadow = true;
    panel.receiveShadow = true;
    hullPivot.add(panel);
  }

  // Insulated solar DC wiring conduit running down port aft stanchion to battery
  const conduit = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, 1.62, 6)), rubberMat);
  conduit.position.set(0.82, 1.6, -1.32);
  hullPivot.add(conduit);

  // =========================================================================
  // 4. TWIN STERN ELECTRIC OUTBOARD MOTORS & SPINNING PROPELLERS
  // =========================================================================
  const props: THREE.Group[] = [];
  const motorPivots: THREE.Group[] = [];
  for (const mx of [-0.36, 0.36]) {
    const mPivot = new THREE.Group();
    mPivot.position.set(mx, 0.52, -2.35);
    hullPivot.add(mPivot);
    motorPivots.push(mPivot);

    const cowling = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.32, 0.44)), hullNavyMat);
    cowling.position.set(0, 0.24, -0.1);
    cowling.castShadow = true;
    mPivot.add(cowling);

    const shaft = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.74, 0.18)), rubberMat);
    shaft.position.set(0, -0.25, -0.12);
    mPivot.add(shaft);

    const propGroup = new THREE.Group();
    propGroup.position.set(0, -0.58, -0.24);
    mPivot.add(propGroup);
    props.push(propGroup);

    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.03, 0.14, 8)), stainlessMat);
    hub.rotation.x = Math.PI / 2;
    propGroup.add(hub);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.16, 0.014)), stainlessMat);
      const a = (b / 3) * Math.PI * 2;
      blade.position.set(Math.sin(a) * 0.09, Math.cos(a) * 0.09, 0);
      blade.rotation.z = -a;
      blade.rotation.y = 0.45;
      propGroup.add(blade);
    }
  }

  // Navigation Lights (Red Port +X, Green Starboard -X, White Stern Mast)
  const portNav = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 8, 8)), portLightMat);
  portNav.position.set(0.55, 0.92, 2.08);
  hullPivot.add(portNav);

  const stbdNav = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 8, 8)), stbdLightMat);
  stbdNav.position.set(-0.55, 0.92, 2.08);
  hullPivot.add(stbdNav);

  const sternMast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.016, 0.45, 6)), stainlessMat);
  sternMast.position.set(0, canopyY + 0.25, -1.35);
  hullPivot.add(sternMast);

  const sternLamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.065, 8, 8)), sternLightMat);
  sternLamp.position.set(0, canopyY + 0.5, -1.35);
  hullPivot.add(sternLamp);

  const bowHeadlight = new THREE.PointLight(0xffe9b5, 0, 26, 1.5);
  bowHeadlight.position.set(0, 1.35, 3.1);
  hullPivot.add(bowHeadlight);

  // =========================================================================
  // 5. ANIMATED STERN WAKE FOAM RIBBONS & WATER SPRAY
  // =========================================================================
  const wakeMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.waterRipple,
      color: 0xeef9fb,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  const wakeGroup = new THREE.Group();
  hullPivot.add(wakeGroup);
  const wakeStrips: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const wGeo = track(new THREE.PlaneGeometry(1.9 + i * 0.85, 2.6 + i * 0.9));
    wGeo.rotateX(-Math.PI / 2);
    const wMesh = new THREE.Mesh(wGeo, wakeMat);
    wMesh.position.set(0, 0.04, -3.4 - i * 2.15);
    wakeGroup.add(wMesh);
    wakeStrips.push(wMesh);
  }

  // Reusable vectors for eye/dismount/grip calculations
  const tmpLocal = new THREE.Vector3();

  const getInteractPos = (out: THREE.Vector3) => out.set(initState.x, initState.y + 1.0, initState.z);

  const getDriverEyePos = (out: THREE.Vector3) => {
    // Seated comfortably at the helm with unobstructed view through windshield & beneath solar canopy!
    tmpLocal.set(-0.08, 1.98, -1.04);
    hullPivot.updateWorldMatrix(true, false);
    return out.copy(tmpLocal).applyMatrix4(hullPivot.matrixWorld);
  };

  const getDismountPos = (out: THREE.Vector3) => {
    // 1. If moored near any of the 3 wooden island jetties, snap player cleanly onto the jetty deck!
    for (const id of ALL_ISLAND_IDS) {
      const dock = ISLANDS_META[id].dock;
      const distTip = Math.hypot(initState.x - dock.tipX, initState.z - dock.tipZ);
      const distMid = Math.hypot(
        initState.x - (dock.shoreX + dock.tipX) * 0.5,
        initState.z - (dock.shoreZ + dock.tipZ) * 0.5,
      );
      if (distTip < 15.5 || distMid < 15.5) {
        // Place safely on the wooden jetty near the water end
        const lx = THREE.MathUtils.lerp(dock.shoreX, dock.tipX, 0.76);
        const lz = THREE.MathUtils.lerp(dock.shoreZ, dock.tipZ, 0.76);
        return out.set(lx, 1.12, lz);
      }
    }

    // 2. Otherwise search in expanding ring for nearest dry sand beach or shallow shore
    for (let rad = 3.5; rad <= 14; rad += 2.5) {
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const cx = initState.x + Math.cos(ang) * rad;
        const cz = initState.z + Math.sin(ang) * rad;
        const gy = groundHeightAt(cx, cz);
        if (gy >= 0.35 && gy < 6.0) {
          return out.set(cx, gy, cz);
        }
      }
    }

    // 3. Open water fallback: step onto the boat's stern swim deck or shallow side
    const sideX = initState.x + Math.cos(initState.yaw) * 2.4;
    const sideZ = initState.z - Math.sin(initState.yaw) * 2.4;
    return out.set(sideX, Math.max(WATER_LEVEL + 0.15, groundHeightAt(sideX, sideZ)), sideZ);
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
    x: Number(initState.x.toFixed(2)),
    z: Number(initState.z.toFixed(2)),
    yaw: Number(initState.yaw.toFixed(3)),
    battery: Number(initState.battery.toFixed(1)),
  });

  const restoreSaveState = (saved: VehicleSaveTransform | undefined) => {
    if (!saved) return;
    if (Number.isFinite(saved.x) && Number.isFinite(saved.z) && groundHeightAt(saved.x, saved.z) < -0.15) {
      initState.x = saved.x;
      initState.z = saved.z;
    }
    if (Number.isFinite(saved.yaw)) initState.yaw = saved.yaw;
    if (Number.isFinite(saved.battery)) initState.battery = THREE.MathUtils.clamp(saved.battery, 0, 100);
    initState.speed = 0;
    initState.throttle = 0;
    group.position.set(initState.x, WATER_LEVEL, initState.z);
    group.rotation.y = initState.yaw;
  };

  const update: ElectricBoatRig['update'] = ({
    dt,
    time,
    isDriving,
    throttleInput,
    steerInput,
    timeOfDay,
    weather,
    windStrength,
    isNight,
  }) => {
    const safeDt = Math.min(0.05, dt);

    stepBoatPhysics(
      initState,
      { isDriving, throttleInput, steerInput },
      safeDt,
      timeOfDay,
      weather,
      groundHeightAt,
    );

    // Multi-point Gerstner wave buoyancy for authentic sea heave, pitch, and roll!
    const sinY = Math.sin(initState.yaw);
    const cosY = Math.cos(initState.yaw);
    const depth = Math.max(0.6, WATER_LEVEL - groundHeightAt(initState.x, initState.z));
    const bowW = evaluateGerstnerWave(initState.x + sinY * 2.1, initState.z + cosY * 2.1, time, windStrength, depth);
    const sternW = evaluateGerstnerWave(initState.x - sinY * 2.1, initState.z - cosY * 2.1, time, windStrength, depth);
    const portW = evaluateGerstnerWave(initState.x + cosY * 0.9, initState.z - sinY * 0.9, time, windStrength, depth);
    const stbdW = evaluateGerstnerWave(initState.x - cosY * 0.9, initState.z + sinY * 0.9, time, windStrength, depth);

    const avgWaveY = (bowW.dy + sternW.dy + portW.dy + stbdW.dy) * 0.25;
    initState.y = WATER_LEVEL + avgWaveY - 0.04;

    // Combine wave slope with throttle bow-rise and smooth turn banking!
    const speedRatio = Math.min(1, Math.abs(initState.speed) / 16);
    const wavePitch = Math.atan2(sternW.dy - bowW.dy, 4.2) * 0.72;
    const bowLift = -Math.max(0, initState.speed / 16) * 0.085;
    const waveRoll = Math.atan2(stbdW.dy - portW.dy, 1.8) * 0.55;
    const turnBank = initState.steerAngle * speedRatio * 0.11;

    initState.pitch = THREE.MathUtils.lerp(initState.pitch, wavePitch + bowLift, safeDt * 5);
    initState.roll = THREE.MathUtils.lerp(initState.roll, waveRoll + turnBank, safeDt * 5);

    group.position.set(initState.x, initState.y, initState.z);
    group.rotation.y = initState.yaw;
    hullPivot.rotation.set(initState.pitch, 0, initState.roll);

    // Steering wheel rotation, throttle lever tilt, outboard rudder swivel & spinning props
    wheelPivot.rotation.z = initState.steerAngle * 1.15;
    throttlePivot.rotation.x = initState.throttle * 0.58;
    for (const mp of motorPivots) {
      mp.rotation.y = -initState.steerAngle * 0.42;
    }
    const propSpin = (1.5 + Math.abs(initState.speed) * 3.8) * safeDt * (initState.speed >= 0 ? 1 : -1);
    for (const p of props) {
      p.rotation.z += propSpin;
    }

    // Wake foam animation proportional to speed
    const wakeIntensity = THREE.MathUtils.clamp((Math.abs(initState.speed) - 0.8) / 11, 0, 1);
    wakeMat.opacity = wakeIntensity * 0.52;
    wakeGroup.visible = wakeIntensity > 0.02;
    for (let i = 0; i < wakeStrips.length; i++) {
      const pulse = 1 + Math.sin(time * 7 - i * 1.4) * 0.08;
      wakeStrips[i].scale.set(pulse * (0.75 + wakeIntensity * 0.45), 1, pulse);
    }

    // Dashboard solar battery bar & night navigation lights
    const pct = Math.max(0.05, initState.battery / 100);
    dashBatteryBar.scale.x = pct;
    dashBarMat.color.setHex(initState.battery < 20 ? 0xf25c4b : initState.isCharging ? 0x5ff5a6 : 0x45d988);
    dashBarMat.emissive.setHex(initState.battery < 20 ? 0xc93524 : 0x2ec770);

    const navGlow = isNight ? 2.4 : 0.75;
    portLightMat.emissiveIntensity = navGlow;
    stbdLightMat.emissiveIntensity = navGlow;
    sternLightMat.emissiveIntensity = navGlow;
    bowHeadlight.intensity = isNight && isDriving ? 2.6 : 0;
  };

  return {
    group,
    state: initState,
    getInteractPos,
    getDriverEyePos,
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
