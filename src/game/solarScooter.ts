import * as THREE from 'three';
import { resolveDogObstacles, type ObstacleBox, type ObstacleCircle } from './gameLogic';
import type { RainShelterVolume } from './rainShelter';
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
  /** Shed battery storage bank charge (0..100%) storing roof solar energy for scooter & cabin night lighting */
  shedBatteryBank: number;
}

export interface HandlebarGripWorldTransforms {
  leftPos: THREE.Vector3;
  leftQuat: THREE.Quaternion;
  rightPos: THREE.Vector3;
  rightQuat: THREE.Quaternion;
}

export const SCOOTER_SHED_SPEC = {
  centerX: HOUSE_CENTER.x + 7.45,
  centerZ: HOUSE_CENTER.z + 2.15,
  width: 3.3,
  depth: 3.5,
  frontH: 2.38,
  backH: 2.86,
  roofOverhang: 0.34,
  scooterInitX: HOUSE_CENTER.x + 7.45,
  scooterInitZ: HOUSE_CENTER.z + 2.25,
} as const;

export interface SolarScooterRig {
  group: THREE.Group;
  dockGroup: THREE.Group;
  state: SolarScooterState;
  dockPos: THREE.Vector3;
  shedColliders: ObstacleBox[];
  shedRainShelter: RainShelterVolume;
  getInteractPos: (out: THREE.Vector3) => THREE.Vector3;
  getRiderEyePos: (out: THREE.Vector3) => THREE.Vector3;
  getDismountPos: (out: THREE.Vector3) => THREE.Vector3;
  getHandlebarGripWorldTransforms: (out: HandlebarGripWorldTransforms) => HandlebarGripWorldTransforms;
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
 * Computes thin corner-post and rear windbreak colliders for the open-sided scooter shed,
 * guaranteeing a wide unobstructed >2.7m drive-through parking bay with zero collision snagging.
 */
export function computeScooterShedColliders(): ObstacleBox[] {
  const cx = SCOOTER_SHED_SPEC.centerX;
  const cz = SCOOTER_SHED_SPEC.centerZ;
  const hw = SCOOTER_SHED_SPEC.width * 0.5;
  const hd = SCOOTER_SHED_SPEC.depth * 0.5;
  const pr = 0.14; // thin post collider half-size

  return [
    // 4 corner structural posts only (sides & front are completely open for riding in/out!)
    { minX: cx - hw - pr, maxX: cx - hw + pr, minZ: cz - hd - pr, maxZ: cz - hd + pr },
    { minX: cx + hw - pr, maxX: cx + hw + pr, minZ: cz - hd - pr, maxZ: cz - hd + pr },
    { minX: cx - hw - pr, maxX: cx - hw + pr, minZ: cz + hd - pr, maxZ: cz + hd + pr },
    { minX: cx + hw - pr, maxX: cx + hw + pr, minZ: cz + hd - pr, maxZ: cz + hd + pr },
    // Rear slatted utility wall & battery storage unit
    { minX: cx - hw - 0.1, maxX: cx + hw + 0.1, minZ: cz - hd - 0.22, maxZ: cz - hd + 0.24 },
  ];
}

/**
 * Computes the exact roof shelter volume for the tropical scooter parking shed.
 */
export function computeScooterShedRainShelter(): RainShelterVolume {
  const cx = SCOOTER_SHED_SPEC.centerX;
  const cz = SCOOTER_SHED_SPEC.centerZ;
  const baseY = groundHeightAt(cx, cz);
  const hw = SCOOTER_SHED_SPEC.width * 0.5 + SCOOTER_SHED_SPEC.roofOverhang;
  const hd = SCOOTER_SHED_SPEC.depth * 0.5 + SCOOTER_SHED_SPEC.roofOverhang;
  return {
    id: 'scooter_shed',
    minX: cx - hw,
    maxX: cx + hw,
    minZ: cz - hd,
    maxZ: cz + hd,
    roofY: baseY + (SCOOTER_SHED_SPEC.frontH + SCOOTER_SHED_SPEC.backH) * 0.5 + 0.14,
    floorY: baseY + 0.08,
    eaveY: baseY + SCOOTER_SHED_SPEC.frontH,
  };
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
  const baseRate = nearSolarDock ? 7.2 : 2.2; // Shed roof dual solar array charges ~3.3x faster
  return Math.max(0, baseRate * (0.3 + 0.7 * noonFactor) * weatherMult);
}

function createSolarCellTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  // Crisp white/silver backsheet showing through diamond wafer corners
  ctx.fillStyle = '#c8d4de';
  ctx.fillRect(0, 0, 512, 512);

  // Monocrystalline photovoltaic silicon cells (6x8 high-density array)
  const cols = 6;
  const rows = 8;
  const cw = 512 / cols;
  const ch = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 3;
      const y = r * ch + 3;
      const w = cw - 6;
      const h = ch - 6;
      const chamfer = 6;

      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, '#0f274c');
      grad.addColorStop(0.45, '#193e73');
      grad.addColorStop(1, '#0d203f');
      ctx.fillStyle = grad;

      // Chamfered monocrystalline silicon wafer polygon
      ctx.beginPath();
      ctx.moveTo(x + chamfer, y);
      ctx.lineTo(x + w - chamfer, y);
      ctx.lineTo(x + w, y + chamfer);
      ctx.lineTo(x + w, y + h - chamfer);
      ctx.lineTo(x + w - chamfer, y + h);
      ctx.lineTo(x + chamfer, y + h);
      ctx.lineTo(x, y + h - chamfer);
      ctx.lineTo(x, y + chamfer);
      ctx.closePath();
      ctx.fill();

      // Fine horizontal metallic collector fingers
      ctx.strokeStyle = 'rgba(182, 214, 245, 0.24)';
      ctx.lineWidth = 1;
      for (let f = 1; f < 6; f++) {
        ctx.beginPath();
        ctx.moveTo(x + 2, y + (h * f) / 6);
        ctx.lineTo(x + w - 2, y + (h * f) / 6);
        ctx.stroke();
      }
      // Dual silver vertical busbars per wafer
      ctx.fillStyle = 'rgba(218, 232, 246, 0.58)';
      ctx.fillRect(x + w * 0.31, y + 1, 1.8, h - 2);
      ctx.fillRect(x + w * 0.69, y + 1, 1.8, h - 2);
    }
  }

  // Subtle tempered glass sheen gradient & anodized aluminum frame edge
  const sheen = ctx.createLinearGradient(0, 0, 512, 512);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(0.5, 'rgba(180, 220, 255, 0.02)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0.09)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = '#aebbc6';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 502);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createCorrugatedRoofTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4f5d63';
  ctx.fillRect(0, 0, 256, 256);

  // Weather-resistant corrugated galvanized coastal metal ribs with salt-air patina
  const ribCount = 16;
  const ribW = 256 / ribCount;
  for (let i = 0; i < ribCount; i++) {
    const x = i * ribW;
    const g = ctx.createLinearGradient(x, 0, x + ribW, 0);
    g.addColorStop(0, '#3e4a4f');
    g.addColorStop(0.35, '#68787f');
    g.addColorStop(0.55, '#59686f');
    g.addColorStop(1, '#364147');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, ribW, 256);
  }
  // Subtle coastal weathering streaks
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(116, 86, 62, 0.08)' : 'rgba(220, 232, 238, 0.06)';
    ctx.fillRect((i * 41) % 256, (i * 29) % 256, 6 + (i % 10), 22 + (i % 38));
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1.5);
  tex.anisotropy = 4;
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
  const roofMetalTex = track(createCorrugatedRoofTexture());

  // ============================================================================
  // 1. REALISTIC HANDCRAFTED TROPICAL SCOOTER PARKING SHED WITH ROOF SOLAR ARRAY
  // ============================================================================
  const dockX = SCOOTER_SHED_SPEC.centerX;
  const dockZ = SCOOTER_SHED_SPEC.centerZ;
  const dockY = groundHeightAt(dockX, dockZ);
  const dockPos = new THREE.Vector3(dockX, dockY, dockZ);
  const shedColliders = computeScooterShedColliders();
  const shedRainShelter = computeScooterShedRainShelter();

  const dockGroup = new THREE.Group();
  dockGroup.name = 'TropicalScooterShed';
  dockGroup.position.set(dockX, dockY, dockZ);
  scene.add(dockGroup);

  const timberDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6f4b2e,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.055,
      roughness: 0.89,
      metalness: 0.02,
      envMapIntensity: 0.24,
    }),
  );
  const deckWoodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa47c55,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.04,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.24,
    }),
  );
  const stonePlinthMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8e8b80,
      map: textures.rockAlbedo,
      bumpMap: textures.rockBump,
      bumpScale: 0.05,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );
  const roofMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roofMetalTex,
      roughness: 0.46,
      metalness: 0.54,
      envMapIntensity: 0.58,
    }),
  );
  const aluFrameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2ccd4,
      roughness: 0.3,
      metalness: 0.82,
      envMapIntensity: 0.78,
    }),
  );
  const solarPanelMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: solarTex,
      roughness: 0.12,
      metalness: 0.22,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      envMapIntensity: 0.9,
    }),
  );
  const conduitMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a3136,
      roughness: 0.62,
      metalness: 0.28,
    }),
  );
  const batteryCaseMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x35444d,
      roughness: 0.48,
      metalness: 0.36,
    }),
  );
  const redCableMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa83226,
      roughness: 0.55,
      metalness: 0.08,
    }),
  );
  const dockLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x62f295,
      emissive: 0x39e578,
      emissiveIntensity: 1.2,
      roughness: 0.22,
    }),
  );
  const ironBracketMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x262a2e,
      roughness: 0.5,
      metalness: 0.8,
    }),
  );

  const addShedBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    parent: THREE.Object3D = dockGroup,
    castShadow = true,
  ) => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const W = SCOOTER_SHED_SPEC.width;
  const D = SCOOTER_SHED_SPEC.depth;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const frontH = SCOOTER_SHED_SPEC.frontH;
  const backH = SCOOTER_SHED_SPEC.backH;
  const roofSlopeAngle = Math.atan2(backH - frontH, D); // Slopes downward toward South (+Z)
  const roofSlopeLen = Math.hypot(D + SCOOTER_SHED_SPEC.roofOverhang * 2, backH - frontH);
  const roofWidth = W + SCOOTER_SHED_SPEC.roofOverhang * 2;
  const roofMidY = (frontH + backH) * 0.5 + 0.08;

  // Soft ground contact shadow under the shed footprint
  const shedShadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(W + 1.4, D + 1.4)),
    track(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
  );
  shedShadow.rotation.x = -Math.PI / 2;
  shedShadow.position.y = 0.015;
  dockGroup.add(shedShadow);

  // A. Slightly Raised Prepared Slatted Timber Parking Deck + Smooth Entry Ramp (+Z)
  addShedBox(W - 0.1, 0.06, D - 0.1, 0, 0.02, 0, timberDarkMat, dockGroup, false);
  const deckPlankCount = 14;
  const plankStep = (D - 0.24) / deckPlankCount;
  for (let i = 0; i < deckPlankCount; i++) {
    const pz = -hd + 0.22 + i * plankStep;
    addShedBox(W - 0.22, 0.036, plankStep - 0.018, 0, 0.062, pz, deckWoodMat, dockGroup, false);
  }
  // Gentle timber drive-in ramp apron at front (+Z) so tires glide smoothly onto the deck
  const ramp = addShedBox(W - 0.45, 0.045, 0.46, 0, 0.035, hd + 0.15, deckWoodMat, dockGroup, false);
  ramp.rotation.x = 0.14;

  // B. Ground-Anchored Coral-Stone Plinths + 4 Structural Timber Posts + Iron Post Straps
  const postCorners: [number, number, number][] = [
    [-hw + 0.08, -hd + 0.08, backH],
    [hw - 0.08, -hd + 0.08, backH],
    [-hw + 0.08, hd - 0.08, frontH],
    [hw - 0.08, hd - 0.08, frontH],
  ];
  for (const [px, pz, ph] of postCorners) {
    const localGroundY = groundHeightAt(dockX + px, dockZ + pz) - dockY;
    const stoneH = Math.max(0.32, 0.18 - localGroundY + 0.25);
    addShedBox(0.3, stoneH, 0.3, px, localGroundY + stoneH * 0.5 - 0.18, pz, stonePlinthMat);
    addShedBox(0.15, ph, 0.15, px, ph * 0.5, pz, timberDarkMat);
    // Forged iron post base shoe
    addShedBox(0.175, 0.1, 0.175, px, 0.1, pz, ironBracketMat, dockGroup, false);
  }

  // C. Horizontal Top Header Beams, Sloping Side Beams & Diagonal Knee Braces (handcrafted joinery!)
  addShedBox(W + 0.22, 0.16, 0.15, 0, backH, -hd + 0.08, timberDarkMat);
  addShedBox(W + 0.22, 0.16, 0.15, 0, frontH, hd - 0.08, timberDarkMat);
  for (const sx of [-hw + 0.08, hw - 0.08]) {
    const sideLen = Math.hypot(D, backH - frontH) + 0.18;
    const sideBeam = addShedBox(0.14, 0.16, sideLen, sx, (frontH + backH) * 0.5, 0, timberDarkMat);
    sideBeam.rotation.x = roofSlopeAngle;
  }

  // Diagonal timber knee braces at all 4 posts
  for (const [px, pz, ph] of postCorners) {
    const dirX = px < 0 ? 1 : -1;
    const dirZ = pz < 0 ? 1 : -1;
    const kbX = addShedBox(0.62, 0.085, 0.085, px + dirX * 0.25, ph - 0.27, pz, timberDarkMat, dockGroup, false);
    kbX.rotation.z = dirX * Math.PI * 0.25;
    const kbZ = addShedBox(0.085, 0.085, 0.62, px, ph - 0.27, pz + dirZ * 0.25, timberDarkMat, dockGroup, false);
    kbZ.rotation.x = -dirZ * Math.PI * 0.25;
  }

  // D. Partial Slatted Cedar Windbreak Rear Wall (open sides & front for effortless scooter access!)
  for (let row = 0; row < 7; row++) {
    const wy = 0.28 + row * 0.22;
    addShedBox(W - 0.24, 0.15, 0.036, 0, wy, -hd + 0.04, deckWoodMat, dockGroup, false);
  }
  // Low protective wheel-stop bumper timber near rear deck
  addShedBox(1.85, 0.09, 0.11, 0, 0.11, -hd + 0.68, timberDarkMat, dockGroup, false);

  // E. Proper Sloped Roof Framework (6 rafters + 4 cross purlins + fascia + corrugated weather-resistant roof!)
  const roofPivot = new THREE.Group();
  roofPivot.position.set(0, roofMidY, 0);
  roofPivot.rotation.x = roofSlopeAngle;
  dockGroup.add(roofPivot);

  // 6 sloping timber rafters
  for (let r = 0; r < 6; r++) {
    const rx = -hw + 0.04 + (r / 5) * (W - 0.08);
    addShedBox(0.085, 0.12, roofSlopeLen - 0.06, rx, 0, 0, timberDarkMat, roofPivot, r === 0 || r === 5);
  }
  // 4 horizontal timber purlins resting atop rafters
  for (let p = 0; p < 4; p++) {
    const pz = -roofSlopeLen * 0.44 + (p / 3) * (roofSlopeLen * 0.88);
    addShedBox(roofWidth - 0.08, 0.055, 0.075, 0, 0.085, pz, deckWoodMat, roofPivot, false);
  }
  // Front & rear fascia bargeboards
  addShedBox(roofWidth + 0.04, 0.14, 0.045, 0, 0.04, roofSlopeLen * 0.5, timberDarkMat, roofPivot, false);
  addShedBox(roofWidth + 0.04, 0.14, 0.045, 0, 0.04, -roofSlopeLen * 0.5, timberDarkMat, roofPivot, false);

  // Corrugated weather-resistant metal roofing sheet + physical standing-seam ribs
  addShedBox(roofWidth, 0.032, roofSlopeLen, 0, 0.13, 0, roofMetalMat, roofPivot, true);
  for (let rib = -6; rib <= 6; rib++) {
    addShedBox(0.026, 0.028, roofSlopeLen + 0.02, rib * (roofWidth / 13.5), 0.152, 0, roofMetalMat, roofPivot, false);
  }
  // Simple front rainwater eave gutter along lower southern roof edge
  addShedBox(roofWidth + 0.06, 0.075, 0.08, 0, 0.07, roofSlopeLen * 0.5 + 0.05, conduitMat, roofPivot, false);

  // F. ROOF-MOUNTED PHOTOVOLTAIC SOLAR PANEL ARRAY (Twin high-efficiency panels on aluminum rails!)
  const solarArrayGroup = new THREE.Group();
  solarArrayGroup.position.set(0, 0.24, -0.05);
  solarArrayGroup.rotation.x = 0.16; // Extra south-facing sun tilt on top of roof pitch (~19° total!)
  roofPivot.add(solarArrayGroup);

  // Twin extruded aluminum mounting rails + 4 bolted L-brackets attaching cleanly to the roof purlins
  for (const rz of [-0.46, 0.46]) {
    addShedBox(2.96, 0.04, 0.045, 0, -0.055, rz, aluFrameMat, solarArrayGroup, false);
    for (const bx of [-1.2, 0, 1.2]) {
      addShedBox(0.05, 0.11, 0.06, bx, -0.105, rz, ironBracketMat, solarArrayGroup, false);
    }
  }
  // 2 side-by-side framed monocrystalline solar panels (visible individual cells & crisp glass reflections)
  for (const px of [-0.74, 0.74]) {
    const pFrame = addShedBox(1.42, 0.048, 1.28, px, 0, 0, aluFrameMat, solarArrayGroup, true);
    const pCells = new THREE.Mesh(track(new THREE.PlaneGeometry(1.34, 1.2)), solarPanelMat);
    pCells.rotation.x = -Math.PI / 2;
    pCells.position.set(px, 0.026, 0);
    solarArrayGroup.add(pCells);
    // Mid-clamp fasteners
    addShedBox(0.04, 0.058, 0.05, px - 0.72, 0.005, 0.46, ironBracketMat, solarArrayGroup, false);
    addShedBox(0.04, 0.058, 0.05, px + 0.72, 0.005, -0.46, ironBracketMat, solarArrayGroup, false);
    void pFrame;
  }

  // G. ELECTRICAL CONDUIT, MPPT CHARGE CONTROLLER & BATTERY STORAGE BANK (Rear-Right Post!)
  const rxPost = hw - 0.16;
  const rzPost = -hd + 0.18;
  // Weatherproof junction box under roof + vertical PVC/metal conduit descending post
  addShedBox(0.18, 0.12, 0.14, rxPost - 0.04, backH - 0.12, rzPost, conduitMat, dockGroup, false);
  const conduitPipe = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.02, 0.02, backH - 0.85, 8)),
    conduitMat,
  );
  conduitPipe.position.set(rxPost - 0.08, (backH + 0.85) * 0.5, rzPost);
  dockGroup.add(conduitPipe);

  // Wall-mounted MPPT Solar Charge Controller with backlit LCD screen & live charging LED
  const ctrlBox = addShedBox(0.28, 0.36, 0.14, rxPost - 0.24, 1.42, rzPost + 0.04, batteryCaseMat, dockGroup, true);
  void ctrlBox;
  const lcdScreen = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.16, 0.09, 0.015)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x1a3842,
        emissive: 0x2f7d8a,
        emissiveIntensity: 0.55,
        roughness: 0.2,
      }),
    ),
  );
  lcdScreen.position.set(rxPost - 0.24, 1.48, rzPost + 0.112);
  dockGroup.add(lcdScreen);

  const dockLed = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.032, 0.018)), dockLedMat);
  dockLed.position.set(rxPost - 0.24, 1.36, rzPost + 0.112);
  dockGroup.add(dockLed);

  // Red & black insulated DC power cables running down from charge controller into battery bank
  const cableRed = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 0.65, 6)), redCableMat);
  cableRed.position.set(rxPost - 0.28, 0.96, rzPost + 0.04);
  const cableBlk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 0.65, 6)), conduitMat);
  cableBlk.position.set(rxPost - 0.20, 0.96, rzPost + 0.04);
  dockGroup.add(cableRed, cableBlk);

  // Enclosed Tropical Battery Storage Bank (protected from rain inside rear corner on dry timber plinth!)
  addShedBox(0.68, 0.56, 0.44, rxPost - 0.38, 0.38, rzPost + 0.18, batteryCaseMat, dockGroup, true);
  addShedBox(0.72, 0.055, 0.48, rxPost - 0.38, 0.68, rzPost + 0.18, timberDarkMat, dockGroup, false);
  // Copper terminal busbars & charge-bar gauge on battery cabinet front
  addShedBox(0.26, 0.045, 0.02, rxPost - 0.38, 0.52, rzPost + 0.41, dockLedMat, dockGroup, false);

  // Coiled charging cable resting neatly on a hook on the inner right post
  const chargeCoil = new THREE.Mesh(track(new THREE.TorusGeometry(0.13, 0.016, 6, 14)), conduitMat);
  chargeCoil.rotation.y = Math.PI / 2;
  chargeCoil.position.set(rxPost - 0.09, 1.05, rzPost + 0.42);
  dockGroup.add(chargeCoil);

  // ============================================================================
  // 2. DETAILED COASTAL SOLAR MINI SCOOTER (Parked cleanly underneath the Shed!)
  // ============================================================================
  const initX = SCOOTER_SHED_SPEC.scooterInitX;
  const initZ = SCOOTER_SHED_SPEC.scooterInitZ;
  const initY = groundHeightAt(initX, initZ) + 0.08;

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
  const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.036, 0.52, 10)), chromeMat);
  stem.position.set(0, 0.66, -0.14);
  stem.rotation.x = -0.22;
  steerPivot.add(stem);

  // Handlebar crossbar + rubber grips + brake levers + chrome mirrors + exact hand grip anchors
  const handleGroup = new THREE.Group();
  handleGroup.position.set(0, 0.89, -0.18);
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

  // Exact world-tracked palm anchor sockets centered on each rubber handlebar grip.
  // Scooter +Z is forward, +Y is up, so Rider's LEFT is +X and Rider's RIGHT is -X!
  // Rotation Y=PI aligns Hand -Z (fingers) with Scooter +Z (forward) and Hand +Y (back of hand) with +Y (up).
  const leftGripAnchor = new THREE.Object3D();
  leftGripAnchor.name = 'ScooterLeftGripAnchor';
  leftGripAnchor.position.set(0.26, 0.004, -0.004);
  leftGripAnchor.rotation.order = 'YXZ';
  leftGripAnchor.rotation.set(-0.20, Math.PI - 0.09, 0.09);
  handleGroup.add(leftGripAnchor);

  const rightGripAnchor = new THREE.Object3D();
  rightGripAnchor.name = 'ScooterRightGripAnchor';
  rightGripAnchor.position.set(-0.26, 0.004, -0.004);
  rightGripAnchor.rotation.order = 'YXZ';
  rightGripAnchor.rotation.set(-0.20, Math.PI + 0.09, -0.09);
  handleGroup.add(rightGripAnchor);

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

  // Scooter simulation state (parked cleanly underneath the open-sided solar shed facing out!)
  const state: SolarScooterState = {
    x: initX,
    y: dockY + 0.08,
    z: initZ,
    yaw: 0.06, // Aligned cleanly straight out of the open South bay of the shed
    speed: 0,
    steerAngle: 0,
    battery: 88, // Starts nearly full from morning tropical sunshine!
    isCharging: true,
    chargingAtDock: true,
    chargeRatePerSec: 0,
    shedBatteryBank: 92,
  };

  let groundPitch = 0;
  let bankRoll = 0;

  const MAX_FWD_SPEED = 11.8;
  const MAX_REV_SPEED = -3.4;
  const SCOOTER_RADIUS = 0.62;

  const getInteractPos = (out: THREE.Vector3) => out.set(state.x, state.y + 0.78, state.z);

  const getRiderEyePos = (out: THREE.Vector3) => {
    // Seated adult rider eye height leaning comfortably over handlebars so grips & dash frame naturally in lower view
    const sx = Math.sin(state.yaw);
    const sz = Math.cos(state.yaw);
    return out.set(state.x - sx * 0.15, state.y + 1.38, state.z - sz * 0.15);
  };

  const getDismountPos = (out: THREE.Vector3) => {
    // Step off cleanly to the left side of the scooter
    const leftX = Math.cos(state.yaw);
    const leftZ = -Math.sin(state.yaw);
    const dx = state.x + leftX * 1.15;
    const dz = state.z + leftZ * 1.15;
    return out.set(dx, Math.max(0.2, groundHeightAt(dx, dz)), dz);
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
    // 1. Solar Charging Physics (charges in daytime sun; 3.3x faster under the Solar Parking Shed!)
    const inShedBay =
      Math.abs(state.x - dockX) <= SCOOTER_SHED_SPEC.width * 0.56 &&
      Math.abs(state.z - dockZ) <= SCOOTER_SHED_SPEC.depth * 0.58;
    const distToDock = Math.hypot(state.x - dockPos.x, state.z - dockPos.z);
    const nearDock = inShedBay || distToDock < 3.4;
    const solarRate = computeSolarChargeRate(timeOfDay, weather, nearDock);
    const roofSolarRate = computeSolarChargeRate(timeOfDay, weather, true);

    // Shed roof solar panels charge the enclosed battery bank during daytime; gentle night discharge powers cabin lights
    if (roofSolarRate > 0.05) {
      state.shedBatteryBank = Math.min(100, state.shedBatteryBank + roofSolarRate * 0.14 * dt);
    } else if (isNight) {
      state.shedBatteryBank = Math.max(15, state.shedBatteryBank - 0.08 * dt);
    }

    // Even at dusk/night, the shed's battery storage bank trickle-charges a parked scooter!
    const bankAssistRate = nearDock && !isRiding && state.shedBatteryBank > 20 ? 1.8 : 0;
    const effectiveDockCharge = solarRate + (solarRate < 0.5 ? bankAssistRate : 0);

    state.chargingAtDock = nearDock && !isRiding && effectiveDockCharge > 0.05;
    state.chargeRatePerSec = !isRiding ? effectiveDockCharge : solarRate * 0.25;
    state.isCharging = state.chargeRatePerSec > 0.05 && state.battery < 99.9;

    if (!isRiding && effectiveDockCharge > 0) {
      state.battery = Math.min(100, state.battery + effectiveDockCharge * dt);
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

    // 4. Ground Placement, Shed Deck Elevation, Slope Alignment, Turn Banking & Spinning Wheels
    const onShedDeck =
      Math.abs(state.x - dockX) <= SCOOTER_SHED_SPEC.width * 0.52 &&
      Math.abs(state.z - dockZ) <= SCOOTER_SHED_SPEC.depth * 0.54;
    const gY = onShedDeck ? dockY + 0.08 : Math.max(0.18, groundHeightAt(state.x, state.z));
    state.y = THREE.MathUtils.damp(state.y, gY, 14, dt);

    const fx = Math.sin(state.yaw) * 0.65;
    const fz = Math.cos(state.yaw) * 0.65;
    const hFront = onShedDeck ? gY : groundHeightAt(state.x + fx, state.z + fz);
    const hBack = onShedDeck ? gY : groundHeightAt(state.x - fx, state.z - fz);
    const targetPitch = THREE.MathUtils.clamp(-Math.atan2(hFront - hBack, 1.3), -0.4, 0.4);
    groundPitch = THREE.MathUtils.damp(groundPitch, targetPitch, 10, dt);

    const targetRoll = isRiding
      ? THREE.MathUtils.clamp(-state.steerAngle * Math.min(1, Math.abs(state.speed) / 6) * 0.55, -0.26, 0.26)
      : 0.05; // Subtle kickstand lean when parked!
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

    // 5. Headlight, Dash Battery Gauge & Solar Charge Controller Indicator Glow
    const headlightOn = isRiding || isNight;
    headlightMat.emissiveIntensity = headlightOn ? (isNight ? 2.4 : 0.9) : 0.15;
    headlightBeam.intensity = headlightOn && isNight ? 5.2 : 0;
    tailLightMat.emissiveIntensity = isRiding ? (throttleInput < -0.1 ? 2.4 : 1.1) : 0.25;

    const batFrac = Math.max(0.06, state.battery / 100);
    dashBatteryBar.scale.x = batFrac;
    dashBatteryBar.position.x = -0.065 * (1 - batFrac);
    dashBatteryBarMat.color.setHex(state.battery > 30 ? 0x52eb8a : state.battery > 12 ? 0xf2b94b : 0xe85a4a);
    dashBatteryBarMat.emissive.setHex(state.battery > 30 ? 0x3be078 : state.battery > 12 ? 0xe89b32 : 0xd64538);

    const pulse = state.chargingAtDock ? 0.95 + Math.sin(time * 3.5) * 0.45 : 0.35;
    dockLedMat.emissiveIntensity = effectiveDockCharge > 0.05 || roofSolarRate > 0.05 ? pulse : 0.12;

    // Ensure world matrices of steerPivot -> handleGroup -> grip anchors are exact for hand IK this frame
    group.updateMatrixWorld(true);
  };

  return {
    group,
    dockGroup,
    state,
    dockPos,
    shedColliders,
    shedRainShelter,
    getInteractPos,
    getRiderEyePos,
    getDismountPos,
    getHandlebarGripWorldTransforms,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(group);
      scene.remove(dockGroup);
    },
  };
}
