import * as THREE from 'three';
import { groundHeightAt } from './terrainMath';
import type { TextureBundle } from './textures';
import type { ItemId } from './types';
import {
  ANIMAL_FARM_SPEC,
  VEGGIE_FARM_SPEC,
  clampAnimalToPasture,
  createInitialCropPlots,
  getAnimalFarmBounds,
  getVeggieFarmBounds,
  harvestCropPlot,
  stepCropGrowth,
  type CropPlotState,
} from './farmLayout';

export interface FarmInteractable {
  id: string;
  pos: THREE.Vector3;
  maxDist: number;
  label: string;
  sublabel?: string;
  kind: 'gate' | 'crop' | 'egg' | 'chicken' | 'goat_milk' | 'goat_feed' | 'goat_pet';
  onInteract: (equippedItemId: ItemId | null) => {
    toast: string;
    sound: 'door' | 'harvest' | 'pickup' | 'chicken' | 'goat';
    awardItem?: { itemId: ItemId; amount: number };
    consumeEquipped?: boolean;
    comfortBoost?: number;
  } | null;
}

export interface IslandFarmsController {
  group: THREE.Group;
  resolveCollision: (x: number, z: number, radius: number) => { x: number; z: number };
  getInteractables: (equippedItemId: ItemId | null) => FarmInteractable[];
  update: (params: {
    dt: number;
    time: number;
    isRaining: boolean;
    playerPos: THREE.Vector3;
    onChickenSound?: (dist: number, isRooster: boolean) => void;
    onGoatSound?: (dist: number) => void;
  }) => void;
  setGatesOpen: (veggieOpen: boolean, animalOpen: boolean) => void;
  dispose: () => void;
}

interface FarmColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  gateId?: 'veggie' | 'animal';
}

const FEEDABLE_FARM_ITEMS = new Set<ItemId>([
  'carrot',
  'sweet_corn',
  'tomato',
  'pineapple',
  'mango',
  'coconut',
]);

// ============================================================================
// Procedural Farm PBR Canvas Textures (Soil, Pasture Turf, Hay, Coat, Signs)
// ============================================================================

function createSoilTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const bc = document.createElement('canvas');
  bc.width = 512;
  bc.height = 512;
  const bctx = bc.getContext('2d')!;

  ctx.fillStyle = '#3b2617';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, 512, 512);

  // Tilled garden furrows running along X
  for (let y = 0; y < 512; y += 2) {
    const ridge = Math.sin((y / 512) * Math.PI * 10) * 0.5 + 0.5;
    const shade = Math.round(38 + ridge * 32);
    ctx.fillStyle = `rgb(${Math.round(shade * 1.12)}, ${Math.round(shade * 0.74)}, ${Math.round(shade * 0.45)})`;
    ctx.fillRect(0, y, 512, 2);
    const bVal = Math.round(68 + ridge * 140);
    bctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bctx.fillRect(0, y, 512, 2);
  }

  let seed = 4099;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 2400; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 1 + rng() * 3.2;
    const pick = rng();
    ctx.fillStyle =
      pick < 0.45
        ? 'rgba(34, 20, 11, 0.55)'
        : pick < 0.85
          ? 'rgba(84, 56, 34, 0.45)'
          : 'rgba(138, 108, 78, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bv = pick < 0.5 ? 50 : 205;
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.8, 1.4);
  map.colorSpace = THREE.SRGBColorSpace;

  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1.8, 1.4);

  return { map, bump };
}

function createPastureTurfTexture(
  variant: 'pasture' | 'garden',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, 512, 512);
  // Soft rounded meadow pad so edges blend seamlessly into surrounding island ground
  const pad = 26;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, 512 - pad * 2, 512 - pad * 2, 56);
  ctx.clip();

  ctx.fillStyle = variant === 'pasture' ? '#627c3d' : '#577336';
  ctx.fillRect(0, 0, 512, 512);

  let seed = variant === 'pasture' ? 9127 : 6451;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Organic grassy mottling & worn earthen foot/scratch patches
  for (let i = 0; i < 180; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const rad = 18 + rng() * 54;
    const pick = rng();
    const color =
      variant === 'pasture'
        ? pick < 0.34
          ? 'rgba(138, 114, 76, 0.36)' // worn scratch earth
          : pick < 0.72
            ? 'rgba(74, 114, 46, 0.34)' // rich clover grass
            : 'rgba(116, 144, 62, 0.28)' // sun-warmed meadow
        : pick < 0.42
          ? 'rgba(116, 94, 62, 0.34)' // garden path earth
          : 'rgba(68, 108, 44, 0.36)'; // lush garden turf
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine grass blade & straw flecks
  for (let i = 0; i < 1400; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(54, 88, 32, 0.42)'
        : i % 3 === 1
          ? 'rgba(154, 136, 86, 0.34)'
          : 'rgba(104, 142, 54, 0.38)';
    ctx.fillRect(x, y, 2.4, 5.2);
  }
  ctx.restore();

  // Feather perimeter softly
  const mask = ctx.createRadialGradient(256, 256, 170, 256, 256, 256);
  mask.addColorStop(0, 'rgba(0,0,0,0)');
  mask.addColorStop(0.75, 'rgba(0,0,0,0)');
  mask.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, 512, 512);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTerrainConformingPatch(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  segX: number,
  segZ: number,
  yOffset: number,
  material: THREE.Material,
): THREE.Mesh {
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const geo = new THREE.PlaneGeometry(w, d, segX, segZ);
  geo.rotateX(-Math.PI * 0.5);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const wx = cx + pos.getX(i);
    const wz = cz + pos.getZ(i);
    pos.setY(i, groundHeightAt(wx, wz) + yOffset);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(cx, 0, cz);
  mesh.receiveShadow = true;
  return mesh;
}

function createHayTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c89e4c';
  ctx.fillRect(0, 0, 256, 256);

  let seed = 8219;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 620; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const len = 18 + rng() * 38;
    const ang = (rng() - 0.5) * 0.55;
    ctx.strokeStyle =
      i % 3 === 0 ? '#e3c06c' : i % 3 === 1 ? '#9d742c' : '#d5ae56';
    ctx.lineWidth = 1.1 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGoatCoatTexture(baseHex: string, spotHex: string, seedStart: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  let seed = seedStart;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  // Natural irregular dairy/island goat pinto patches
  ctx.fillStyle = spotHex;
  for (let i = 0; i < 7; i++) {
    const x = 24 + rng() * 208;
    const y = 24 + rng() * 208;
    const rx = 20 + rng() * 38;
    const ry = 16 + rng() * 30;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Subtle fur hair grain
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(24,18,12,0.09)';
    ctx.fillRect(rng() * 256, rng() * 256, 1.5, 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodenSignTexture(
  title: string,
  subtitle: string,
  accentHex: string,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#6c492b');
  g.addColorStop(0.5, '#5b3c22');
  g.addColorStop(1, '#4c311b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(34,20,10,0.18)' : 'rgba(170,126,82,0.12)';
    ctx.fillRect(0, i * 6.2, 512, 2.2);
  }

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 476, 220);

  ctx.fillStyle = '#f8ecd4';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 108);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(subtitle, 256, 174);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// Helper: Build Realistic Spike-Wire Fence & Barbs Along Perimeter
// ============================================================================

interface WireSegment {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
}

function addFenceSpan(
  parent: THREE.Group,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  fenceHeight: number,
  postSpacing: number,
  woodMat: THREE.Material,
  metalBracketMat: THREE.Material,
  wireSegments: WireSegment[],
  skipFirstPost = false,
  skipLastPost = false,
) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.25) return;
  const count = Math.max(1, Math.round(len / postSpacing));
  const midX = (ax + bx) * 0.5;
  const midZ = (az + bz) * 0.5;
  const nxRaw = -dz / len;
  const nzRaw = dx / len;
  const toCenterDot =
    nxRaw * (VEGGIE_FARM_SPEC.centerX - midX) + nzRaw * (VEGGIE_FARM_SPEC.centerZ - midZ);
  const outNx = toCenterDot > 0 ? -nxRaw : nxRaw;
  const outNz = toCenterDot > 0 ? -nzRaw : nzRaw;

  const postPositions: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const px = ax + dx * t;
    const pz = az + dz * t;
    const py = groundHeightAt(px, pz);
    postPositions.push({ x: px, y: py, z: pz });

    if ((i === 0 && skipFirstPost) || (i === count && skipLastPost)) continue;

    const postH = fenceHeight + 0.34;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, postH, 0.13), woodMat);
    post.position.set(px, py + fenceHeight * 0.5 - 0.17, pz);
    post.castShadow = true;
    post.receiveShadow = true;
    parent.add(post);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.16), woodMat);
    cap.position.set(px, py + fenceHeight + 0.02, pz);
    cap.castShadow = true;
    parent.add(cap);

    // Angled steel security outrigger arm projecting outward for top spike-wire overhang
    const armLen = 0.28;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.036, armLen, 0.036), metalBracketMat);
    const armBaseY = py + fenceHeight - 0.06;
    arm.position.set(px + outNx * 0.11, armBaseY + 0.1, pz + outNz * 0.11);
    const dir = new THREE.Vector3(outNx * 0.72, 0.69, outNz * 0.72).normalize();
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    arm.castShadow = true;
    parent.add(arm);
  }

  if (postPositions.length >= 2) {
    const p0 = postPositions[0];
    const p1 = postPositions[1];
    const braceStart = new THREE.Vector3(p0.x, p0.y + 0.26, p0.z);
    const braceEnd = new THREE.Vector3(p1.x, p1.y + fenceHeight * 0.78, p1.z);
    const bVec = braceEnd.clone().sub(braceStart);
    const bLen = bVec.length();
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.07, bLen, 0.07), woodMat);
    brace.position.copy(braceStart).addScaledVector(bVec, 0.5);
    brace.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), bVec.clone().normalize());
    brace.castShadow = true;
    parent.add(brace);
  }

  const wireHeights = [
    { yOff: 0.38, outOff: 0.0 },
    { yOff: 0.72, outOff: 0.0 },
    { yOff: 1.06, outOff: 0.0 },
    { yOff: 1.38, outOff: 0.0 },
    { yOff: 1.54, outOff: 0.16 },
  ];

  for (let i = 0; i < postPositions.length - 1; i++) {
    const p0 = postPositions[i];
    const p1 = postPositions[i + 1];
    for (const wh of wireHeights) {
      wireSegments.push({
        ax: p0.x + outNx * wh.outOff,
        ay: p0.y + wh.yOff,
        az: p0.z + outNz * wh.outOff,
        bx: p1.x + outNx * wh.outOff,
        by: p1.y + wh.yOff,
        bz: p1.z + outNz * wh.outOff,
      });
    }
  }
}

// ============================================================================
// Helper: Articulated 3D Chicken & Goat Rig Builders
// ============================================================================

interface ChickenRig {
  root: THREE.Group;
  body: THREE.Group;
  neckPivot: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  legL: THREE.Group;
  legR: THREE.Group;
  isRooster: boolean;
  name: string;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  mode: 'walk' | 'peck' | 'rest';
  modeTimer: number;
  walkPhase: number;
  flutterTimer: number;
  cluckTimer: number;
}

function buildChickenRig(
  isRooster: boolean,
  featherHex: number,
  accentHex: number,
  name: string,
  startX: number,
  startZ: number,
): ChickenRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const scale = isRooster ? 1.18 : 0.96;
  root.scale.setScalar(scale);

  const featherMat = new THREE.MeshStandardMaterial({
    color: featherHex,
    roughness: 0.84,
    metalness: 0.02,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.72,
    metalness: isRooster ? 0.18 : 0.04,
  });
  const combMat = new THREE.MeshStandardMaterial({ color: 0xc92522, roughness: 0.52 });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xe3a837, roughness: 0.48 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0xd99a2e, roughness: 0.62 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x11100e, roughness: 0.15 });

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), featherMat);
  torso.scale.set(0.86, 0.92, 1.32);
  torso.position.set(0, 0.31, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  body.add(torso);

  const breast = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), featherMat);
  breast.position.set(0, 0.33, 0.12);
  breast.castShadow = true;
  body.add(breast);

  const wingGeo = new THREE.SphereGeometry(0.12, 10, 8);
  wingGeo.scale(0.32, 0.76, 1.25);
  const wingL = new THREE.Mesh(wingGeo, accentMat);
  wingL.position.set(0.135, 0.31, -0.02);
  wingL.rotation.z = -0.14;
  wingL.castShadow = true;
  body.add(wingL);

  const wingR = new THREE.Mesh(wingGeo, accentMat);
  wingR.position.set(-0.135, 0.31, -0.02);
  wingR.rotation.z = 0.14;
  wingR.castShadow = true;
  body.add(wingR);

  const tailCount = isRooster ? 5 : 3;
  for (let i = 0; i < tailCount; i++) {
    const spread = (i - (tailCount - 1) * 0.5) * 0.16;
    const plume = new THREE.Mesh(
      new THREE.ConeGeometry(0.036, isRooster ? 0.28 : 0.16, 6),
      isRooster ? accentMat : featherMat,
    );
    plume.position.set(spread * 0.38, 0.4 + (isRooster ? 0.05 : 0), -0.2 - Math.abs(spread) * 0.14);
    plume.rotation.x = isRooster ? -0.62 : -0.45;
    plume.rotation.z = -spread * 1.1;
    plume.castShadow = true;
    body.add(plume);
  }

  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.36, 0.145);
  body.add(neckPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.072, 0.14, 10), accentMat);
  neck.position.set(0, 0.05, 0.02);
  neck.rotation.x = 0.24;
  neck.castShadow = true;
  neckPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), featherMat);
  head.position.set(0, 0.13, 0.055);
  head.castShadow = true;
  neckPivot.add(head);

  const combPips = isRooster ? 4 : 3;
  for (let i = 0; i < combPips; i++) {
    const pip = new THREE.Mesh(
      new THREE.SphereGeometry(isRooster ? 0.022 : 0.014, 8, 6),
      combMat,
    );
    pip.scale.set(0.55, 1.35, 0.9);
    pip.position.set(0, 0.195 + (i === 1 ? 0.01 : 0), 0.03 + i * 0.02);
    neckPivot.add(pip);
  }

  const wattle = new THREE.Mesh(
    new THREE.SphereGeometry(isRooster ? 0.02 : 0.013, 8, 6),
    combMat,
  );
  wattle.scale.set(0.65, 1.3, 0.75);
  wattle.position.set(0, 0.092, 0.11);
  neckPivot.add(wattle);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.072, 6), beakMat);
  beak.rotation.x = Math.PI * 0.5;
  beak.position.set(0, 0.125, 0.142);
  neckPivot.add(beak);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), eyeMat);
    eye.position.set(side * 0.052, 0.142, 0.088);
    neckPivot.add(eye);
  }

  const makeLeg = (xOff: number) => {
    const legG = new THREE.Group();
    legG.position.set(xOff, 0.21, 0.01);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.01, 0.2, 7), legMat);
    shin.position.set(0, -0.1, 0);
    legG.add(shin);
    for (const toeYaw of [-0.45, 0, 0.45]) {
      const toe = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, 0.068), legMat);
      toe.position.set(Math.sin(toeYaw) * 0.024, -0.2, 0.022);
      toe.rotation.y = toeYaw;
      legG.add(toe);
    }
    root.add(legG);
    return legG;
  };

  const legL = makeLeg(0.058);
  const legR = makeLeg(-0.058);

  const gy = groundHeightAt(startX, startZ);
  root.position.set(startX, gy, startZ);

  return {
    root,
    body,
    neckPivot,
    wingL,
    wingR,
    legL,
    legR,
    isRooster,
    name,
    x: startX,
    z: startZ,
    yaw: Math.random() * Math.PI * 2,
    targetX: startX,
    targetZ: startZ,
    mode: 'walk',
    modeTimer: 2 + Math.random() * 4,
    walkPhase: Math.random() * Math.PI * 2,
    flutterTimer: 0,
    cluckTimer: 4 + Math.random() * 8,
  };
}

interface GoatRig {
  root: THREE.Group;
  body: THREE.Group;
  neckPivot: THREE.Group;
  tail: THREE.Mesh;
  legs: THREE.Group[];
  name: string;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  mode: 'walk' | 'graze' | 'rest';
  modeTimer: number;
  walkPhase: number;
  bleatTimer: number;
  happyTimer: number;
  milkReady: number;
}

function buildGoatRig(
  coatTex: THREE.CanvasTexture,
  accentHex: number,
  hornHex: number,
  name: string,
  startX: number,
  startZ: number,
  scale = 1.0,
): GoatRig {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const body = new THREE.Group();
  root.add(body);

  const coatMat = new THREE.MeshStandardMaterial({
    map: coatTex,
    roughness: 0.9,
    metalness: 0.01,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.88,
    metalness: 0.01,
  });
  const hornMat = new THREE.MeshStandardMaterial({
    color: hornHex,
    roughness: 0.54,
    metalness: 0.06,
  });
  const hoofMat = new THREE.MeshStandardMaterial({ color: 0x26211d, roughness: 0.48 });
  const snoutMat = new THREE.MeshStandardMaterial({ color: 0x4b3a34, roughness: 0.65 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xdda73a, roughness: 0.22 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x100e0c, roughness: 0.15 });

  // Smooth sculpted dairy/island goat torso (zero protruding spheres!)
  const barrel = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.54, 8, 16), coatMat);
  barrel.rotation.x = Math.PI * 0.5;
  barrel.scale.set(0.88, 1.0, 1.04);
  barrel.position.set(0, 0.69, 0);
  barrel.castShadow = true;
  barrel.receiveShadow = true;
  body.add(barrel);

  // Subtle anatomical chest & hindquarter volume
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.195, 12, 10), coatMat);
  chest.scale.set(0.86, 0.95, 0.92);
  chest.position.set(0, 0.71, 0.24);
  body.add(chest);

  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), coatMat);
  rump.scale.set(0.88, 0.94, 0.96);
  rump.position.set(0, 0.7, -0.24);
  body.add(rump);

  // Refined subtle udder tucked naturally under hind belly
  const udder = new THREE.Mesh(
    new THREE.SphereGeometry(0.064, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xdeb6a7, roughness: 0.74 }),
  );
  udder.scale.set(1.0, 0.85, 1.0);
  udder.position.set(0, 0.51, -0.18);
  body.add(udder);

  // Short upturned expressive goat tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 7), accentMat);
  tail.position.set(0, 0.83, -0.43);
  tail.rotation.x = -0.68;
  tail.castShadow = true;
  body.add(tail);

  // Articulated neck + sculpted goat head + curved ridged horns + floppy ears + beard
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.76, 0.34);
  body.add(neckPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.132, 0.36, 10), coatMat);
  neck.position.set(0, 0.14, 0.08);
  neck.rotation.x = 0.42;
  neck.castShadow = true;
  neckPivot.add(neck);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.112, 12, 10), coatMat);
  cranium.scale.set(0.86, 0.94, 1.12);
  cranium.position.set(0, 0.31, 0.19);
  cranium.castShadow = true;
  neckPivot.add(cranium);

  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 0.19, 10), coatMat);
  muzzle.rotation.x = Math.PI * 0.56;
  muzzle.position.set(0, 0.255, 0.33);
  muzzle.castShadow = true;
  neckPivot.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 6), snoutMat);
  nose.scale.set(1.05, 0.76, 0.75);
  nose.position.set(0, 0.24, 0.425);
  neckPivot.add(nose);

  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.125, 6), accentMat);
  beard.rotation.x = Math.PI + 0.2;
  beard.position.set(0, 0.145, 0.33);
  neckPivot.add(beard);

  for (const side of [-1, 1]) {
    const hornBase = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.027, 0.14, 7), hornMat);
    hornBase.position.set(side * 0.05, 0.43, 0.14);
    hornBase.rotation.set(-0.55, 0, -side * 0.22);
    hornBase.castShadow = true;
    neckPivot.add(hornBase);

    const hornTip = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.13, 7), hornMat);
    hornTip.position.set(side * 0.082, 0.495, 0.045);
    hornTip.rotation.set(-1.12, 0, -side * 0.35);
    hornTip.castShadow = true;
    neckPivot.add(hornTip);

    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 6), accentMat);
    ear.scale.set(0.45, 0.32, 1.55);
    ear.position.set(side * 0.118, 0.33, 0.14);
    ear.rotation.set(0.32, side * 0.65, -side * 0.55);
    neckPivot.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), eyeMat);
    eye.position.set(side * 0.084, 0.325, 0.245);
    neckPivot.add(eye);
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.022), pupilMat);
    pupil.position.set(side * 0.1, 0.325, 0.252);
    neckPivot.add(pupil);
  }

  const legCoords: Array<[number, number]> = [
    [0.138, 0.27],
    [-0.138, 0.27],
    [0.142, -0.27],
    [-0.142, -0.27],
  ];
  const legs = legCoords.map(([lx, lz]) => {
    const legG = new THREE.Group();
    legG.position.set(lx, 0.53, lz);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.034, 0.28, 8), coatMat);
    upper.position.set(0, -0.13, 0);
    upper.castShadow = true;
    legG.add(upper);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.24, 8), accentMat);
    shin.position.set(0, -0.36, 0);
    shin.castShadow = true;
    legG.add(shin);

    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.033, 0.06, 8), hoofMat);
    hoof.position.set(0, -0.495, 0.008);
    legG.add(hoof);

    root.add(legG);
    return legG;
  });

  const gy = groundHeightAt(startX, startZ);
  root.position.set(startX, gy, startZ);

  return {
    root,
    body,
    neckPivot,
    tail,
    legs,
    name,
    x: startX,
    z: startZ,
    yaw: Math.random() * Math.PI * 2,
    targetX: startX,
    targetZ: startZ,
    mode: 'graze',
    modeTimer: 3 + Math.random() * 4,
    walkPhase: Math.random() * Math.PI * 2,
    bleatTimer: 7 + Math.random() * 10,
    happyTimer: 0,
    milkReady: 1.0,
  };
}

// ============================================================================
// Main Factory: Builds Both Interactive Farms
// ============================================================================

export function createIslandFarms(
  scene: THREE.Scene,
  textures: TextureBundle,
): IslandFarmsController {
  const group = new THREE.Group();
  group.name = 'IslandFarms';
  scene.add(group);

  const disposableTextures: THREE.Texture[] = [];
  const colliders: FarmColliderBox[] = [];

  const soilTex = createSoilTextures();
  const hayTex = createHayTexture();
  const pastureTurfTex = createPastureTurfTexture('pasture');
  const gardenTurfTex = createPastureTurfTexture('garden');
  const goatCoatCream = createGoatCoatTexture('#f2ebdc', '#d8cab2', 1103);
  const goatCoatTan = createGoatCoatTexture('#caa072', '#7a522f', 2207);
  const goatCoatPinto = createGoatCoatTexture('#ece5d6', '#3d3935', 3313);
  const gardenSignTex = createWoodenSignTexture(
    'ISLAND GARDEN',
    'FRESH VEGGIES & FRUITS',
    '#8fd175',
  );
  const animalSignTex = createWoodenSignTexture(
    'ANIMAL FARM',
    'CHICKENS & GOATS',
    '#f2c572',
  );
  disposableTextures.push(
    soilTex.map,
    soilTex.bump,
    hayTex,
    pastureTurfTex,
    gardenTurfTex,
    goatCoatCream,
    goatCoatTan,
    goatCoatPinto,
    gardenSignTex,
    animalSignTex,
  );

  // Shared Farm PBR Materials
  const cedarPostMat = new THREE.MeshStandardMaterial({
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.04,
    color: 0x9b744f,
    roughness: 0.86,
  });
  const cedarBedMat = new THREE.MeshStandardMaterial({
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.035,
    color: 0xb7885a,
    roughness: 0.82,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.04,
    color: 0x6f4d31,
    roughness: 0.88,
  });
  const roofThatchMat = new THREE.MeshStandardMaterial({
    map: textures.roofAlbedo,
    bumpMap: textures.roofBump,
    bumpScale: 0.05,
    color: 0xc5a265,
    roughness: 0.9,
  });
  const soilMat = new THREE.MeshStandardMaterial({
    map: soilTex.map,
    bumpMap: soilTex.bump,
    bumpScale: 0.075,
    roughness: 0.96,
    metalness: 0.01,
  });
  const hayMat = new THREE.MeshStandardMaterial({
    map: hayTex,
    roughness: 0.94,
    metalness: 0.01,
  });
  const wireSteelMat = new THREE.MeshStandardMaterial({
    color: 0xb8c2ca,
    metalness: 0.82,
    roughness: 0.28,
  });
  const wireBarbMat = new THREE.MeshStandardMaterial({
    color: 0x76808a,
    metalness: 0.86,
    roughness: 0.34,
  });
  const ironHardwareMat = new THREE.MeshStandardMaterial({
    color: 0x3b4046,
    metalness: 0.72,
    roughness: 0.45,
  });
  const foliageDeepMat = new THREE.MeshStandardMaterial({
    color: 0x265e22,
    roughness: 0.74,
    side: THREE.DoubleSide,
  });
  const foliageMidMat = new THREE.MeshStandardMaterial({
    color: 0x3b7d2b,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const foliageBrightMat = new THREE.MeshStandardMaterial({
    color: 0x529b38,
    roughness: 0.68,
    side: THREE.DoubleSide,
  });

  // ==========================================================================
  // FARM 1: VEGGIE & FRUIT FARM GUARDED BY SPIKE WIRES
  // ==========================================================================
  const veggieGroup = new THREE.Group();
  veggieGroup.name = 'VeggieFruitFarm';
  group.add(veggieGroup);

  const vf = getVeggieFarmBounds(0);
  const vCz = VEGGIE_FARM_SPEC.centerZ;
  const vGateHalf = VEGGIE_FARM_SPEC.gateWidth * 0.5;
  const vGateMinZ = vCz - vGateHalf;
  const vGateMaxZ = vCz + vGateHalf;

  // Fertile contoured garden turf & earth floor hugging sculpted terrain cleanly
  const gardenGroundMat = new THREE.MeshStandardMaterial({
    map: gardenTurfTex,
    transparent: true,
    roughness: 0.95,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    depthWrite: false,
  });
  veggieGroup.add(
    createTerrainConformingPatch(
      vf.minX - 0.35,
      vf.maxX + 0.35,
      vf.minZ - 0.35,
      vf.maxZ + 0.35,
      16,
      16,
      0.03,
      gardenGroundMat,
    ),
  );

  // Perimeter Spike-Wire Fence + Outriggers
  const wireSegments: WireSegment[] = [];
  addFenceSpan(veggieGroup, vf.minX, vf.minZ, vf.maxX, vf.minZ, VEGGIE_FARM_SPEC.fenceHeight, 1.85, cedarPostMat, ironHardwareMat, wireSegments);
  addFenceSpan(veggieGroup, vf.minX, vf.maxZ, vf.maxX, vf.maxZ, VEGGIE_FARM_SPEC.fenceHeight, 1.85, cedarPostMat, ironHardwareMat, wireSegments);
  addFenceSpan(veggieGroup, vf.minX, vf.minZ, vf.minX, vf.maxZ, VEGGIE_FARM_SPEC.fenceHeight, 1.85, cedarPostMat, ironHardwareMat, wireSegments, true, true);
  addFenceSpan(veggieGroup, vf.maxX, vf.minZ, vf.maxX, vGateMinZ, VEGGIE_FARM_SPEC.fenceHeight, 1.8, cedarPostMat, ironHardwareMat, wireSegments, true, false);
  addFenceSpan(veggieGroup, vf.maxX, vGateMaxZ, vf.maxX, vf.maxZ, VEGGIE_FARM_SPEC.fenceHeight, 1.8, cedarPostMat, ironHardwareMat, wireSegments, false, true);

  // Render taut galvanized steel wire strands & sharp instanced 4-point barbed spikes
  const barbTransforms: THREE.Matrix4[] = [];
  const upAxis = new THREE.Vector3(0, 1, 0);
  const tmpStart = new THREE.Vector3();
  const tmpEnd = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3(1, 1, 1);

  for (const seg of wireSegments) {
    tmpStart.set(seg.ax, seg.ay, seg.az);
    tmpEnd.set(seg.bx, seg.by, seg.bz);
    tmpDir.subVectors(tmpEnd, tmpStart);
    const segLen = tmpDir.length();
    if (segLen < 0.05) continue;

    const wireMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0085, 0.0085, segLen, 5),
      wireSteelMat,
    );
    wireMesh.position.copy(tmpStart).addScaledVector(tmpDir, 0.5);
    wireMesh.quaternion.setFromUnitVectors(upAxis, tmpDir.clone().normalize());
    veggieGroup.add(wireMesh);

    const barbSpacing = 0.42;
    const barbCount = Math.max(1, Math.floor(segLen / barbSpacing));
    const unitDir = tmpDir.clone().normalize();
    for (let b = 1; b <= barbCount; b++) {
      const frac = b / (barbCount + 1);
      tmpMid.copy(tmpStart).addScaledVector(tmpDir, frac);
      for (const crossAngle of [0.68, -0.68]) {
        const m = new THREE.Matrix4();
        const ortho = new THREE.Vector3(-unitDir.z, 0.35, unitDir.x).normalize();
        const spikeDir = unitDir
          .clone()
          .multiplyScalar(Math.cos(crossAngle))
          .addScaledVector(ortho, Math.sin(crossAngle))
          .normalize();
        tmpQuat.setFromUnitVectors(upAxis, spikeDir);
        m.compose(tmpMid, tmpQuat, tmpScale);
        barbTransforms.push(m);
      }
    }
  }

  const barbGeo = new THREE.CylinderGeometry(0.001, 0.011, 0.11, 4);
  const barbInstanced = new THREE.InstancedMesh(barbGeo, wireBarbMat, barbTransforms.length);
  barbTransforms.forEach((mat4, idx) => barbInstanced.setMatrixAt(idx, mat4));
  barbInstanced.instanceMatrix.needsUpdate = true;
  veggieGroup.add(barbInstanced);

  // Interactive East Wooden Swing Gate
  const veggieGatePivot = new THREE.Group();
  const vgHingeY = groundHeightAt(vf.maxX, vGateMaxZ);
  veggieGatePivot.position.set(vf.maxX, vgHingeY, vGateMaxZ);
  veggieGroup.add(veggieGatePivot);

  const vgW = VEGGIE_FARM_SPEC.gateWidth - 0.12;
  const vgH = 1.24;
  const vgStile1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, vgH, 0.08), cedarBedMat);
  vgStile1.position.set(0, vgH * 0.5 + 0.08, -0.05);
  vgStile1.castShadow = true;
  veggieGatePivot.add(vgStile1);

  const vgStile2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, vgH, 0.08), cedarBedMat);
  vgStile2.position.set(0, vgH * 0.5 + 0.08, -vgW);
  vgStile2.castShadow = true;
  veggieGatePivot.add(vgStile2);

  for (const ry of [0.26, 0.7, 1.18]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.085, vgW), cedarBedMat);
    rail.position.set(0, ry, -vgW * 0.5 - 0.02);
    rail.castShadow = true;
    veggieGatePivot.add(rail);
  }
  const vgDiag = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.075, Math.hypot(vgW - 0.1, 0.9)),
    cedarBedMat,
  );
  vgDiag.position.set(0, 0.72, -vgW * 0.5 - 0.02);
  vgDiag.rotation.x = Math.atan2(0.9, vgW - 0.1);
  vgDiag.castShadow = true;
  veggieGatePivot.add(vgDiag);

  for (const wy of [1.34, 1.48]) {
    const gw = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, vgW, 5), wireSteelMat);
    gw.rotation.x = Math.PI * 0.5;
    gw.position.set(0, wy, -vgW * 0.5 - 0.02);
    veggieGatePivot.add(gw);
  }

  const vgLatch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.14), ironHardwareMat);
  vgLatch.position.set(0.03, 0.92, -vgW + 0.05);
  veggieGatePivot.add(vgLatch);

  // Veggie Farm Wall Colliders
  const wallT = 0.28;
  colliders.push(
    { minX: vf.minX - wallT, maxX: vf.maxX + wallT, minZ: vf.minZ - wallT, maxZ: vf.minZ + wallT },
    { minX: vf.minX - wallT, maxX: vf.maxX + wallT, minZ: vf.maxZ - wallT, maxZ: vf.maxZ + wallT },
    { minX: vf.minX - wallT, maxX: vf.minX + wallT, minZ: vf.minZ, maxZ: vf.maxZ },
    { minX: vf.maxX - wallT, maxX: vf.maxX + wallT, minZ: vf.minZ, maxZ: vGateMinZ },
    { minX: vf.maxX - wallT, maxX: vf.maxX + wallT, minZ: vGateMaxZ, maxZ: vf.maxZ },
    { minX: vf.maxX - 0.18, maxX: vf.maxX + 0.18, minZ: vGateMinZ, maxZ: vGateMaxZ, gateId: 'veggie' },
  );

  // Wooden "ISLAND GARDEN" Signboard outside East Gate
  const vSignX = vf.maxX + 0.58;
  const vSignZ = vGateMinZ - 0.65;
  const vSignY = groundHeightAt(vSignX, vSignZ);
  const vSignGroup = new THREE.Group();
  vSignGroup.position.set(vSignX, vSignY, vSignZ);
  vSignGroup.rotation.y = Math.PI * 0.48;
  for (const sx of [-0.46, 0.46]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.5, 0.09), darkTimberMat);
    sp.position.set(sx, 0.65, 0);
    sp.castShadow = true;
    vSignGroup.add(sp);
  }
  const vSignBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.58, 0.065),
    [
      darkTimberMat,
      darkTimberMat,
      darkTimberMat,
      darkTimberMat,
      new THREE.MeshStandardMaterial({ map: gardenSignTex, roughness: 0.78 }),
      darkTimberMat,
    ],
  );
  vSignBoard.position.set(0, 1.15, 0);
  vSignBoard.castShadow = true;
  vSignGroup.add(vSignBoard);
  veggieGroup.add(vSignGroup);

  // Stepping Stones inside Garden Gateway
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.rockAlbedo,
    bumpMap: textures.rockBump,
    bumpScale: 0.04,
    color: 0xa49b8d,
    roughness: 0.9,
  });
  for (let i = 0; i < 6; i++) {
    const stX = vf.maxX + 0.4 - i * 0.92;
    const stZ = vCz + (i % 2 === 0 ? 0.12 : -0.14);
    const stY = groundHeightAt(stX, stZ);
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.09, 8), stoneMat);
    stone.scale.set(1.15, 1, 0.85);
    stone.position.set(stX, stY + 0.03, stZ);
    stone.receiveShadow = true;
    veggieGroup.add(stone);
  }

  // Helper: Individual Deep-Skirted Raised Timber Bed Centered Exactly Under Each Crop Plot!
  const buildIndividualRaisedBed = (bx: number, bz: number, w: number, d: number): number => {
    // Sample max terrain height across the 4 corners so the soil top is always cleanly above any slope
    const corners = [
      groundHeightAt(bx - w * 0.5, bz - d * 0.5),
      groundHeightAt(bx + w * 0.5, bz - d * 0.5),
      groundHeightAt(bx - w * 0.5, bz + d * 0.5),
      groundHeightAt(bx + w * 0.5, bz + d * 0.5),
      groundHeightAt(bx, bz),
    ];
    const maxGround = Math.max(...corners);
    const minGround = Math.min(...corners);
    const soilTopY = maxGround + 0.28;
    const wallBottomY = minGround - 0.18;
    const wallH = soilTopY - wallBottomY + 0.05;
    const wallMidY = (soilTopY + 0.05 + wallBottomY) * 0.5;
    const t = 0.085;

    const bedG = new THREE.Group();
    bedG.position.set(bx, 0, bz);

    const northPlank = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, t), cedarBedMat);
    northPlank.position.set(0, wallMidY, -d * 0.5);
    northPlank.castShadow = true;
    northPlank.receiveShadow = true;
    bedG.add(northPlank);

    const southPlank = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, t), cedarBedMat);
    southPlank.position.set(0, wallMidY, d * 0.5);
    southPlank.castShadow = true;
    southPlank.receiveShadow = true;
    bedG.add(southPlank);

    const westPlank = new THREE.Mesh(new THREE.BoxGeometry(t, wallH, d + t), cedarBedMat);
    westPlank.position.set(-w * 0.5, wallMidY, 0);
    westPlank.castShadow = true;
    westPlank.receiveShadow = true;
    bedG.add(westPlank);

    const eastPlank = new THREE.Mesh(new THREE.BoxGeometry(t, wallH, d + t), cedarBedMat);
    eastPlank.position.set(w * 0.5, wallMidY, 0);
    eastPlank.castShadow = true;
    eastPlank.receiveShadow = true;
    bedG.add(eastPlank);

    for (const cx of [-w * 0.5, w * 0.5]) {
      for (const cz of [-d * 0.5, d * 0.5]) {
        const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.115, wallH + 0.06, 0.115), darkTimberMat);
        cleat.position.set(cx, wallMidY + 0.02, cz);
        cleat.castShadow = true;
        bedG.add(cleat);
      }
    }

    const soilH = soilTopY - wallBottomY;
    const soilBlock = new THREE.Mesh(
      new THREE.BoxGeometry(w - t * 1.2, soilH, d - t * 1.2),
      soilMat,
    );
    soilBlock.position.set(0, wallBottomY + soilH * 0.5, 0);
    soilBlock.receiveShadow = true;
    bedG.add(soilBlock);

    veggieGroup.add(bedG);
    return soilTopY;
  };

  // Build Interactive 3D Crops & Multi-Leaf Dwarf Mango Fruit Trees
  const cropPlots: CropPlotState[] = createInitialCropPlots();
  const cropHarvestMeshes = new Map<string, THREE.Group>();

  const tomatoRedMat = new THREE.MeshStandardMaterial({ color: 0xde271c, roughness: 0.25, metalness: 0.04 });
  const carrotOrangeMat = new THREE.MeshStandardMaterial({ color: 0xef6c1a, roughness: 0.52 });
  const cornGoldMat = new THREE.MeshStandardMaterial({ color: 0xf4c736, roughness: 0.45 });
  const cornHuskMat = new THREE.MeshStandardMaterial({ color: 0x679932, roughness: 0.74 });
  const pineappleBodyMat = new THREE.MeshStandardMaterial({ color: 0xde9e24, roughness: 0.58 });
  const pineappleLeafMat = new THREE.MeshStandardMaterial({ color: 0x2c7844, roughness: 0.64 });
  const mangoFruitMat = new THREE.MeshStandardMaterial({ color: 0xf4861f, roughness: 0.32 });
  const mangoBarkMat = new THREE.MeshStandardMaterial({
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.04,
    color: 0x6d5039,
    roughness: 0.9,
  });

  // Tapered individual tropical mango leaf geometry (pointed elliptical leaf blade, NOT a sphere!)
  const mangoLeafGeo = new THREE.BufferGeometry();
  const leafVerts = new Float32Array([
    0, 0, 0, // base
    -0.065, 0.015, 0.14, // left mid
    0.065, 0.015, 0.14, // right mid
    -0.045, 0.006, 0.27, // left upper
    0.045, 0.006, 0.27, // right upper
    0, -0.02, 0.36, // drooping tip
  ]);
  mangoLeafGeo.setAttribute('position', new THREE.BufferAttribute(leafVerts, 3));
  mangoLeafGeo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]);
  mangoLeafGeo.computeVertexNormals();

  for (const plot of cropPlots) {
    const plotBase = new THREE.Group();
    const surfaceY =
      plot.species === 'mango'
        ? plot.y
        : buildIndividualRaisedBed(plot.x, plot.z, 2.18, 1.56);
    plotBase.position.set(plot.x, surfaceY, plot.z);
    veggieGroup.add(plotBase);

    const harvestGroup = new THREE.Group();
    plotBase.add(harvestGroup);
    cropHarvestMeshes.set(plot.id, harvestGroup);

    if (plot.species === 'tomato') {
      // Wooden trellis stakes + horizontal crossbar + lush leafy tomato vines + 18 glossy red tomatoes!
      for (const sx of [-0.66, 0.0, 0.66]) {
        const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.18, 6), darkTimberMat);
        stake.position.set(sx, 0.56, 0);
        stake.castShadow = true;
        plotBase.add(stake);

        for (let k = 0; k < 7; k++) {
          const ang = k * 1.15 + sx * 2;
          const spr = new THREE.Mesh(
            mangoLeafGeo,
            k % 2 === 0 ? foliageDeepMat : foliageBrightMat,
          );
          spr.scale.set(1.25, 1.0, 0.92);
          spr.position.set(sx + Math.cos(ang) * 0.06, 0.22 + k * 0.12, Math.sin(ang) * 0.06);
          spr.rotation.set(0.28, ang, 0);
          spr.castShadow = true;
          plotBase.add(spr);
        }

        for (let t = 0; t < 6; t++) {
          const ang = t * 1.12 + sx * 3;
          const tom = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), tomatoRedMat);
          tom.scale.set(1.06, 0.9, 1.06);
          tom.position.set(
            sx + Math.cos(ang) * 0.2,
            0.24 + t * 0.13,
            Math.sin(ang) * 0.2,
          );
          tom.castShadow = true;
          harvestGroup.add(tom);
        }
      }
      for (const cy of [0.52, 0.92]) {
        const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.48, 6), cedarBedMat);
        cross.rotation.z = Math.PI * 0.5;
        cross.position.set(0, cy, 0);
        plotBase.add(cross);
      }
    } else if (plot.species === 'carrot') {
      // 3 neat rows x 5 crisp carrots = 15 bright orange peeking crowns + lush arching green frond tops!
      for (let row = -1; row <= 1; row++) {
        for (let col = -2; col <= 2; col++) {
          const cx = col * 0.38;
          const cz = row * 0.42;
          const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.16, 8), carrotOrangeMat);
          carrot.rotation.x = Math.PI;
          carrot.position.set(cx, 0.055, cz);
          carrot.castShadow = true;
          harvestGroup.add(carrot);

          for (let f = 0; f < 6; f++) {
            const ang = (f / 6) * Math.PI * 2 + col * 0.45;
            const frond = new THREE.Mesh(
              new THREE.ConeGeometry(0.028, 0.36, 5),
              f % 2 === 0 ? foliageBrightMat : foliageMidMat,
            );
            frond.position.set(cx + Math.cos(ang) * 0.075, 0.22, cz + Math.sin(ang) * 0.075);
            frond.rotation.set(Math.sin(ang) * 0.56, 0, -Math.cos(ang) * 0.56);
            frond.castShadow = true;
            harvestGroup.add(frond);
          }
        }
      }
    } else if (plot.species === 'sweet_corn') {
      // 10 sturdy sweet-corn stalks neatly planted inside their raised soil bed
      for (let i = 0; i < 10; i++) {
        const col = i % 5;
        const row = Math.floor(i / 5);
        const cx = (col - 2) * 0.38;
        const cz = (row - 0.5) * 0.56;
        const stalkH = 1.32 + (i % 3) * 0.14;

        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.034, stalkH, 7), cornHuskMat);
        stalk.position.set(cx, stalkH * 0.5, cz);
        stalk.castShadow = true;
        plotBase.add(stalk);

        for (let l = 0; l < 4; l++) {
          const ang = l * 1.57 + i * 0.6;
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.012, 0.48), foliageBrightMat);
          blade.position.set(
            cx + Math.cos(ang) * 0.18,
            0.38 + l * 0.24,
            cz + Math.sin(ang) * 0.18,
          );
          blade.rotation.set(0.32, -ang + Math.PI * 0.5, 0);
          plotBase.add(blade);
        }

        const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.16, 6), cornGoldMat);
        tassel.position.set(cx, stalkH + 0.06, cz);
        plotBase.add(tassel);

        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.16, 5, 8), cornGoldMat);
        ear.position.set(cx + 0.065, 0.72 + (i % 2) * 0.1, cz + 0.04);
        ear.rotation.z = -0.35;
        ear.castShadow = true;
        harvestGroup.add(ear);
      }
    } else if (plot.species === 'pineapple') {
      // 4 plump golden tropical pineapple rosettes inside their raised soil bed
      const positions: Array<[number, number]> = [
        [-0.52, -0.32],
        [0.52, -0.32],
        [-0.52, 0.32],
        [0.52, 0.32],
      ];
      for (const [px, pz] of positions) {
        for (let b = 0; b < 12; b++) {
          const ang = (b / 12) * Math.PI * 2;
          const blade = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.62, 4), pineappleLeafMat);
          blade.scale.set(1, 1, 0.26);
          blade.position.set(px + Math.cos(ang) * 0.21, 0.18, pz + Math.sin(ang) * 0.21);
          blade.rotation.set(Math.sin(ang) * 0.94, 0, -Math.cos(ang) * 0.94);
          blade.castShadow = true;
          plotBase.add(blade);
        }
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), pineappleBodyMat);
        fruit.scale.set(0.92, 1.32, 0.92);
        fruit.position.set(px, 0.26, pz);
        fruit.castShadow = true;
        harvestGroup.add(fruit);

        for (let c = 0; c < 6; c++) {
          const ang = (c / 6) * Math.PI * 2;
          const crown = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.2, 4), foliageBrightMat);
          crown.position.set(px + Math.cos(ang) * 0.032, 0.47, pz + Math.sin(ang) * 0.032);
          crown.rotation.set(Math.sin(ang) * 0.36, 0, -Math.cos(ang) * 0.36);
          harvestGroup.add(crown);
        }
      }
    } else if (plot.species === 'mango') {
      // Mulched soil ring around orchard tree base
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.14, 12), soilMat);
      ring.position.set(0, 0.02, 0);
      ring.receiveShadow = true;
      plotBase.add(ring);

      // Sturdy gnarled dwarf mango trunk + 4 forked woody branches
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 1.44, 9), mangoBarkMat);
      trunk.position.set(0, 0.68, 0);
      trunk.castShadow = true;
      plotBase.add(trunk);

      const leafMats = [foliageDeepMat, foliageMidMat, foliageBrightMat];
      const branchAngles = [0.25, 1.85, 3.45, 5.05];
      branchAngles.forEach((ang, idx) => {
        const brLen = 1.02 + (idx % 2) * 0.14;
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, brLen, 7), mangoBarkMat);
        br.position.set(Math.cos(ang) * 0.36, 1.54, Math.sin(ang) * 0.36);
        br.rotation.set(Math.sin(ang) * 0.66, 0, -Math.cos(ang) * 0.66);
        br.castShadow = true;
        plotBase.add(br);

        // Realistic layered multi-leaf tropical mango sprays (individual pointed leaves, zero smooth spheres!)
        const sprayCenters: Array<[number, number, number]> = [
          [Math.cos(ang) * 0.7, 1.98, Math.sin(ang) * 0.7],
          [Math.cos(ang + 0.38) * 0.55, 2.24, Math.sin(ang + 0.38) * 0.55],
          [Math.cos(ang - 0.32) * 0.42, 2.38, Math.sin(ang - 0.32) * 0.42],
        ];
        sprayCenters.forEach(([sx, sy, sz], scIdx) => {
          for (let lf = 0; lf < 7; lf++) {
            const lfAng = (lf / 7) * Math.PI * 2 + scIdx * 0.7 + idx;
            const leaf = new THREE.Mesh(mangoLeafGeo, leafMats[(lf + scIdx) % leafMats.length]);
            leaf.scale.set(1.35, 1.15, 1.38);
            leaf.position.set(sx, sy + (lf % 3) * 0.07, sz);
            leaf.rotation.set(0.22 + (lf % 2) * 0.25, lfAng, 0);
            leaf.castShadow = true;
            plotBase.add(leaf);
          }
        });

        // Hanging sun-sweet golden-orange mangoes clearly visible beneath the leafy crown!
        for (let m = 0; m < 2; m++) {
          const mAng = ang + (m === 0 ? -0.28 : 0.36);
          const mango = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), mangoFruitMat);
          mango.scale.set(0.84, 1.24, 0.84);
          mango.position.set(
            Math.cos(mAng) * (0.64 + m * 0.16),
            1.66 + (idx % 2) * 0.14,
            Math.sin(mAng) * (0.64 + m * 0.16),
          );
          mango.castShadow = true;
          harvestGroup.add(mango);
        }
      });

      // Top crown leaf sprays for natural full fruit-tree silhouette
      for (let lf = 0; lf < 10; lf++) {
        const lfAng = (lf / 10) * Math.PI * 2;
        const leaf = new THREE.Mesh(mangoLeafGeo, leafMats[lf % leafMats.length]);
        leaf.scale.set(1.4, 1.2, 1.45);
        leaf.position.set(Math.cos(lfAng) * 0.12, 2.52 + (lf % 2) * 0.08, Math.sin(lfAng) * 0.12);
        leaf.rotation.set(0.18, lfAng, 0);
        leaf.castShadow = true;
        plotBase.add(leaf);
      }
    }
  }

  // Garden Props: Wooden Rainwater Barrel (NW corner) & Cedar Potting Bench (SW corner)
  const barrelX = vf.minX + 0.82;
  const barrelZ = vf.minZ + 0.82;
  const barrelY = groundHeightAt(barrelX, barrelZ);
  const barrel = new THREE.Group();
  barrel.position.set(barrelX, barrelY, barrelZ);
  const barrelBody = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.88, 14), darkTimberMat);
  barrelBody.position.set(0, 0.42, 0);
  barrelBody.castShadow = true;
  barrel.add(barrelBody);
  for (const hy of [0.22, 0.64]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.016, 6, 18), ironHardwareMat);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.set(0, hy, 0);
    barrel.add(hoop);
  }
  const barrelWater = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 14),
    new THREE.MeshStandardMaterial({ color: 0x357a8a, roughness: 0.12, metalness: 0.25 }),
  );
  barrelWater.rotation.x = -Math.PI * 0.5;
  barrelWater.position.set(0, 0.82, 0);
  barrel.add(barrelWater);
  veggieGroup.add(barrel);

  const benchX = vf.minX + 0.78;
  const benchZ = vf.maxZ - 0.92;
  const benchY = groundHeightAt(benchX, benchZ);
  const bench = new THREE.Group();
  bench.position.set(benchX, benchY, benchZ);
  bench.rotation.y = Math.PI * 0.5;
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.07, 0.56), cedarBedMat);
  benchTop.position.set(0, 0.82, 0);
  benchTop.castShadow = true;
  bench.add(benchTop);
  const benchShelf = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.05, 0.46), darkTimberMat);
  benchShelf.position.set(0, 0.3, 0);
  bench.add(benchShelf);
  for (const lx of [-0.54, 0.54]) {
    for (const lz of [-0.22, 0.22]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.84, 0.07), darkTimberMat);
      leg.position.set(lx, 0.4, lz);
      leg.castShadow = true;
      bench.add(leg);
    }
  }
  const potMat = new THREE.MeshStandardMaterial({ color: 0xb85c38, roughness: 0.82 });
  for (let p = 0; p < 3; p++) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.06, 0.14, 10), potMat);
    pot.position.set(-0.36 + p * 0.22, 0.92, -0.05);
    pot.castShadow = true;
    bench.add(pot);
  }
  const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.22, 10), wireSteelMat);
  canBody.position.set(0.36, 0.96, 0.02);
  canBody.castShadow = true;
  bench.add(canBody);
  const canSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.24, 6), wireSteelMat);
  canSpout.position.set(0.49, 1.0, 0.02);
  canSpout.rotation.z = -0.78;
  bench.add(canSpout);
  veggieGroup.add(bench);

  // ==========================================================================
  // FARM 2: CHICKEN & GOAT LIVESTOCK FARM
  // ==========================================================================
  const animalGroup = new THREE.Group();
  animalGroup.name = 'ChickenGoatFarm';
  group.add(animalGroup);

  const af = getAnimalFarmBounds(0);
  const aCx = ANIMAL_FARM_SPEC.centerX;
  const aGateHalf = ANIMAL_FARM_SPEC.gateWidth * 0.5;
  const aGateMinX = aCx - aGateHalf;
  const aGateMaxX = aCx + aGateHalf;

  // Lush contoured grassy meadow & scratch-earth pasture floor conforming cleanly to terrain!
  const pastureGroundMat = new THREE.MeshStandardMaterial({
    map: pastureTurfTex,
    transparent: true,
    roughness: 0.95,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    depthWrite: false,
  });
  animalGroup.add(
    createTerrainConformingPatch(
      af.minX - 0.55,
      af.maxX + 0.55,
      af.minZ - 0.55,
      af.maxZ + 0.55,
      18,
      16,
      0.03,
      pastureGroundMat,
    ),
  );

  // Split-Rail Rustic Timber Fence around the Livestock Pasture
  const addSplitRailSpan = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    skipFirst = false,
    skipLast = false,
  ) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.3) return;
    const count = Math.max(1, Math.round(len / 1.9));
    const pts: Array<{ x: number; y: number; z: number }> = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const px = ax + dx * t;
      const pz = az + dz * t;
      const py = groundHeightAt(px, pz);
      pts.push({ x: px, y: py, z: pz });
      if ((i === 0 && skipFirst) || (i === count && skipLast)) continue;
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, ANIMAL_FARM_SPEC.fenceHeight + 0.28, 0.14),
        cedarPostMat,
      );
      post.position.set(px, py + ANIMAL_FARM_SPEC.fenceHeight * 0.5 - 0.14, pz);
      post.castShadow = true;
      post.receiveShadow = true;
      animalGroup.add(post);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      for (const ry of [0.34, 0.68, 1.02]) {
        const s = new THREE.Vector3(p0.x, p0.y + ry, p0.z);
        const e = new THREE.Vector3(p1.x, p1.y + ry, p1.z);
        const v = e.clone().sub(s);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.09, v.length()), cedarBedMat);
        rail.position.copy(s).addScaledVector(v, 0.5);
        rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.clone().normalize());
        rail.castShadow = true;
        rail.receiveShadow = true;
        animalGroup.add(rail);
      }
    }
  };

  addSplitRailSpan(af.minX, af.minZ, af.maxX, af.minZ);
  addSplitRailSpan(af.minX, af.minZ, af.minX, af.maxZ, true, false);
  addSplitRailSpan(af.maxX, af.minZ, af.maxX, af.maxZ, true, false);
  addSplitRailSpan(af.minX, af.maxZ, aGateMinX, af.maxZ, true, false);
  addSplitRailSpan(aGateMaxX, af.maxZ, af.maxX, af.maxZ, false, true);

  // Interactive South Pasture Swing Gate
  const animalGatePivot = new THREE.Group();
  const agHingeY = groundHeightAt(aGateMinX, af.maxZ);
  animalGatePivot.position.set(aGateMinX, agHingeY, af.maxZ);
  animalGroup.add(animalGatePivot);

  const agW = ANIMAL_FARM_SPEC.gateWidth - 0.12;
  for (const gx of [0.05, agW]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.06, 0.08), cedarBedMat);
    st.position.set(gx, 0.58, 0);
    st.castShadow = true;
    animalGatePivot.add(st);
  }
  for (const ry of [0.3, 0.66, 1.0]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(agW, 0.085, 0.06), cedarBedMat);
    r.position.set(agW * 0.5 + 0.02, ry, 0);
    r.castShadow = true;
    animalGatePivot.add(r);
  }
  const agDiag = new THREE.Mesh(
    new THREE.BoxGeometry(Math.hypot(agW - 0.1, 0.7), 0.075, 0.05),
    cedarBedMat,
  );
  agDiag.position.set(agW * 0.5 + 0.02, 0.65, 0);
  agDiag.rotation.z = Math.atan2(0.7, agW - 0.1);
  animalGatePivot.add(agDiag);
  const agLatch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.14), ironHardwareMat);
  agLatch.position.set(agW - 0.05, 0.84, 0.04);
  animalGatePivot.add(agLatch);

  colliders.push(
    { minX: af.minX - wallT, maxX: af.maxX + wallT, minZ: af.minZ - wallT, maxZ: af.minZ + wallT },
    { minX: af.minX - wallT, maxX: af.minX + wallT, minZ: af.minZ, maxZ: af.maxZ },
    { minX: af.maxX - wallT, maxX: af.maxX + wallT, minZ: af.minZ, maxZ: af.maxZ },
    { minX: af.minX - wallT, maxX: aGateMinX, minZ: af.maxZ - wallT, maxZ: af.maxZ + wallT },
    { minX: aGateMaxX, maxX: af.maxX + wallT, minZ: af.maxZ - wallT, maxZ: af.maxZ + wallT },
    { minX: aGateMinX, maxX: aGateMaxX, minZ: af.maxZ - 0.18, maxZ: af.maxZ + 0.18, gateId: 'animal' },
  );

  // "ANIMAL FARM" Signboard beside South Pasture Gate
  const aSignX = aGateMaxX + 0.82;
  const aSignZ = af.maxZ + 0.56;
  const aSignY = groundHeightAt(aSignX, aSignZ);
  const aSignGroup = new THREE.Group();
  aSignGroup.position.set(aSignX, aSignY, aSignZ);
  for (const sx of [-0.46, 0.46]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.48, 0.09), darkTimberMat);
    sp.position.set(sx, 0.64, 0);
    sp.castShadow = true;
    aSignGroup.add(sp);
  }
  const aSignBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.58, 0.065),
    [
      darkTimberMat,
      darkTimberMat,
      darkTimberMat,
      darkTimberMat,
      new THREE.MeshStandardMaterial({ map: animalSignTex, roughness: 0.78 }),
      darkTimberMat,
    ],
  );
  aSignBoard.position.set(0, 1.14, 0);
  aSignBoard.castShadow = true;
  aSignGroup.add(aSignBoard);
  animalGroup.add(aSignGroup);

  // ---- Elevated Wooden Chicken Coop + Nesting Box + Collectible Farm Eggs ----
  const coopX = af.minX + 1.85;
  const coopZ = af.minZ + 1.95;
  const coopY = groundHeightAt(coopX, coopZ);
  const coop = new THREE.Group();
  coop.position.set(coopX, coopY, coopZ);
  animalGroup.add(coop);

  for (const lx of [-0.78, 0.78]) {
    for (const lz of [-0.62, 0.62]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.72, 0.11), darkTimberMat);
      leg.position.set(lx, 0.28, lz);
      leg.castShadow = true;
      coop.add(leg);
    }
  }
  const coopBody = new THREE.Mesh(new THREE.BoxGeometry(1.68, 1.05, 1.36), cedarBedMat);
  coopBody.position.set(0, 1.06, 0);
  coopBody.castShadow = true;
  coopBody.receiveShadow = true;
  coop.add(coopBody);

  const coopDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.42, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x261a11, roughness: 0.95 }),
  );
  coopDoor.position.set(0, 0.78, 0.67);
  coop.add(coopDoor);

  const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 1.24), cedarPostMat);
  ramp.position.set(0, 0.3, 1.22);
  ramp.rotation.x = 0.45;
  ramp.castShadow = true;
  ramp.receiveShadow = true;
  coop.add(ramp);
  for (let c = 0; c < 6; c++) {
    const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.04), darkTimberMat);
    cleat.position.set(0, 0.52 - c * 0.085, 0.74 + c * 0.18);
    coop.add(cleat);
  }

  const roofL = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.09, 1.72), roofThatchMat);
  roofL.position.set(-0.5, 1.82, 0);
  roofL.rotation.z = 0.46;
  roofL.castShadow = true;
  coop.add(roofL);

  const roofR = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.09, 1.72), roofThatchMat);
  roofR.position.set(0.5, 1.82, 0);
  roofR.rotation.z = -0.46;
  roofR.castShadow = true;
  coop.add(roofR);

  const nestBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.82), cedarPostMat);
  nestBox.position.set(1.04, 0.84, 0);
  nestBox.castShadow = true;
  coop.add(nestBox);
  const nestStraw = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.74), hayMat);
  nestStraw.position.set(1.04, 0.99, 0);
  coop.add(nestStraw);

  const eggMat = new THREE.MeshStandardMaterial({ color: 0xf7ebd4, roughness: 0.38 });
  const eggMeshes: THREE.Mesh[] = [];
  const eggOffsets: Array<[number, number]> = [
    [1.04, -0.2],
    [1.08, 0.02],
    [1.0, 0.21],
  ];
  for (const [ex, ez] of eggOffsets) {
    const egg = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), eggMat);
    egg.scale.set(0.84, 1.18, 0.84);
    egg.position.set(ex, 1.07, ez);
    egg.castShadow = true;
    coop.add(egg);
    eggMeshes.push(egg);
  }
  const nestWorldPos = new THREE.Vector3(coopX + 1.04, coopY + 1.08, coopZ);
  let eggsAvailable = 3;
  let eggRegrowTimer = 0;

  colliders.push({
    minX: coopX - 1.0,
    maxX: coopX + 1.28,
    minZ: coopZ - 0.82,
    maxZ: coopZ + 0.82,
  });

  // ---- Open-Sided Goat Shelter + Golden Hay Bales + Water & Feed Troughs ----
  const shelterX = af.maxX - 2.35;
  const shelterZ = af.minZ + 1.85;
  const shelterY = groundHeightAt(shelterX, shelterZ);
  const shelter = new THREE.Group();
  shelter.position.set(shelterX, shelterY, shelterZ);
  animalGroup.add(shelter);

  const postCoords: Array<[number, number, number]> = [
    [-1.55, -1.05, 1.86],
    [1.55, -1.05, 1.86],
    [-1.55, 1.05, 2.22],
    [1.55, 1.05, 2.22],
  ];
  for (const [px, pz, ph] of postCoords) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.15, ph + 0.24, 0.15), darkTimberMat);
    p.position.set(px, ph * 0.5 - 0.12, pz);
    p.castShadow = true;
    p.receiveShadow = true;
    shelter.add(p);
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.22, 1.82, 0.1), cedarBedMat);
  backWall.position.set(0, 0.9, -1.05);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  shelter.add(backWall);

  const shelterRoof = new THREE.Mesh(new THREE.BoxGeometry(3.68, 0.12, 2.75), roofThatchMat);
  shelterRoof.position.set(0, 2.08, 0);
  shelterRoof.rotation.x = -0.17;
  shelterRoof.castShadow = true;
  shelterRoof.receiveShadow = true;
  shelter.add(shelterRoof);

  const strawBed = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.08, 1.95), hayMat);
  strawBed.position.set(0, 0.04, 0);
  strawBed.receiveShadow = true;
  shelter.add(strawBed);

  const baleCoords: Array<[number, number, number, number]> = [
    [1.0, 0.25, -0.42, 0.08],
    [1.0, 0.25, 0.26, -0.05],
    [1.02, 0.65, -0.08, 0.12],
  ];
  for (const [bx, by, bz, ry] of baleCoords) {
    const bale = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.42, 0.52), hayMat);
    bale.position.set(bx, by, bz);
    bale.rotation.y = ry;
    bale.castShadow = true;
    bale.receiveShadow = true;
    shelter.add(bale);
  }

  const feedTrough = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.34, 0.42), cedarPostMat);
  feedTrough.position.set(-0.72, 0.2, 0.72);
  feedTrough.castShadow = true;
  shelter.add(feedTrough);
  const feedHay = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.16, 0.32), hayMat);
  feedHay.position.set(-0.72, 0.34, 0.72);
  shelter.add(feedHay);

  const waterTroughX = af.maxX - 1.45;
  const waterTroughZ = af.maxZ - 2.3;
  const wtY = groundHeightAt(waterTroughX, waterTroughZ);
  const waterTrough = new THREE.Group();
  waterTrough.position.set(waterTroughX, wtY, waterTroughZ);
  const wtTub = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.4, 0.56), wireSteelMat);
  wtTub.position.set(0, 0.2, 0);
  wtTub.castShadow = true;
  waterTrough.add(wtTub);
  const wtWater = new THREE.Mesh(
    new THREE.PlaneGeometry(1.14, 0.46),
    new THREE.MeshStandardMaterial({ color: 0x3b96a8, roughness: 0.12, metalness: 0.2 }),
  );
  wtWater.rotation.x = -Math.PI * 0.5;
  wtWater.position.set(0, 0.38, 0);
  waterTrough.add(wtWater);
  animalGroup.add(waterTrough);

  colliders.push({
    minX: shelterX - 1.7,
    maxX: shelterX + 1.7,
    minZ: shelterZ - 1.25,
    maxZ: shelterZ - 0.85,
  });

  // ---- 4 Articulated Animated 3D Chickens ----
  const chickens: ChickenRig[] = [
    buildChickenRig(true, 0xa8381d, 0x1d4d3e, 'Rooster', af.minX + 3.2, af.minZ + 4.3),
    buildChickenRig(false, 0xf2e9d8, 0xd8c8ae, 'Snowy Hen', af.minX + 2.4, af.minZ + 5.6),
    buildChickenRig(false, 0xc97b38, 0x8f4e1d, 'Ginger Hen', af.minX + 4.2, af.minZ + 6.4),
    buildChickenRig(false, 0xd8a852, 0xa4742a, 'Sunny Hen', af.minX + 3.6, af.minZ + 3.2),
  ];
  for (const ch of chickens) animalGroup.add(ch.root);

  // ---- 3 Articulated Animated 3D Goats ----
  const goats: GoatRig[] = [
    buildGoatRig(goatCoatCream, 0xcab89d, 0x7b6b58, 'Daisy the Goat', af.minX + 7.2, af.minZ + 4.6, 1.02),
    buildGoatRig(goatCoatTan, 0x6f4a2a, 0x5c4e41, 'Bramble the Goat', af.minX + 8.8, af.minZ + 5.8, 1.06),
    buildGoatRig(goatCoatPinto, 0x45403b, 0x685d52, 'Pepper the Goat', af.minX + 6.4, af.minZ + 6.6, 0.95),
  ];
  for (const gt of goats) animalGroup.add(gt.root);

  let veggieGateOpen = false;
  let animalGateOpen = false;
  let veggieGateAngle = 0;
  let animalGateAngle = 0;

  const veggieGatePos = new THREE.Vector3(vf.maxX, groundHeightAt(vf.maxX, vCz) + 0.95, vCz);
  const animalGatePos = new THREE.Vector3(aCx, groundHeightAt(aCx, af.maxZ) + 0.85, af.maxZ);

  const pickPasturePoint = (minRelX: number, maxRelX: number, minRelZ: number, maxRelZ: number) => ({
    x: af.minX + minRelX + Math.random() * (maxRelX - minRelX),
    z: af.minZ + minRelZ + Math.random() * (maxRelZ - minRelZ),
  });

  const avoidFarmStructures = (x: number, z: number) => {
    let rx = x;
    let rz = z;
    if (rx < coopX + 1.55 && rz < coopZ + 1.35) {
      rz = Math.max(rz, coopZ + 1.45);
    }
    if (rx > shelterX - 1.75 && rz < shelterZ - 0.55) {
      rz = Math.max(rz, shelterZ - 0.45);
    }
    const clamped = clampAnimalToPasture(rx, rz, 0.78);
    return { x: clamped.x, z: clamped.z, hit: clamped.hitBoundary };
  };

  return {
    group,

    setGatesOpen: (vOpen: boolean, aOpen: boolean) => {
      veggieGateOpen = vOpen;
      animalGateOpen = aOpen;
      veggieGateAngle = vOpen ? Math.PI * 0.54 : 0;
      animalGateAngle = aOpen ? -Math.PI * 0.54 : 0;
      veggieGatePivot.rotation.y = veggieGateAngle;
      animalGatePivot.rotation.y = animalGateAngle;
    },

    resolveCollision: (x: number, z: number, radius: number) => {
      let nx = x;
      let nz = z;
      for (const box of colliders) {
        if (box.gateId === 'veggie' && veggieGateOpen) continue;
        if (box.gateId === 'animal' && animalGateOpen) continue;
        const closestX = Math.max(box.minX, Math.min(nx, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(nz, box.maxZ));
        const dx = nx - closestX;
        const dz = nz - closestZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius) {
          const d = Math.sqrt(dSq) || 0.001;
          nx = closestX + (dx / d) * radius;
          nz = closestZ + (dz / d) * radius;
        }
      }
      return { x: nx, z: nz };
    },

    getInteractables: (equippedItemId: ItemId | null): FarmInteractable[] => {
      const list: FarmInteractable[] = [];

      list.push({
        id: 'veggie_gate',
        pos: veggieGatePos,
        maxDist: 2.85,
        label: veggieGateOpen ? 'Close Garden Gate' : 'Open Garden Gate',
        sublabel: 'Spike-wire veggie & fruit farm',
        kind: 'gate',
        onInteract: () => {
          veggieGateOpen = !veggieGateOpen;
          return {
            toast: veggieGateOpen
              ? 'Opened the spike-wire garden gate.'
              : 'Latched the garden gate securely.',
            sound: 'door',
          };
        },
      });

      list.push({
        id: 'animal_gate',
        pos: animalGatePos,
        maxDist: 2.95,
        label: animalGateOpen ? 'Close Pasture Gate' : 'Open Pasture Gate',
        sublabel: 'Chicken & goat farm',
        kind: 'gate',
        onInteract: () => {
          animalGateOpen = !animalGateOpen;
          return {
            toast: animalGateOpen
              ? 'Opened the livestock pasture gate.'
              : 'Closed the pasture gate behind you.',
            sound: 'door',
          };
        },
      });

      for (let i = 0; i < cropPlots.length; i++) {
        const plot = cropPlots[i];
        const ripe = plot.growth >= 0.99;
        list.push({
          id: plot.id,
          pos: new THREE.Vector3(
            plot.x,
            plot.y + (plot.species === 'mango' ? 1.45 : 0.62),
            plot.z,
          ),
          maxDist: plot.species === 'mango' ? 3.1 : 2.65,
          label: ripe ? `Harvest ${plot.label}` : `${plot.label} (Growing ${Math.round(plot.growth * 100)}%)`,
          sublabel: ripe ? `Fresh island produce (+${plot.yieldCount})` : 'Regrows faster in tropical rain',
          kind: 'crop',
          onInteract: () => {
            const res = harvestCropPlot(cropPlots[i]);
            if (!res.harvested) {
              return {
                toast: `${plot.label} are still ripening (${Math.round(cropPlots[i].growth * 100)}%).`,
                sound: 'pickup',
              };
            }
            cropPlots[i] = res.nextPlot;
            return {
              toast: `Harvested ${res.amount}x ${plot.label} from your garden!`,
              sound: 'harvest',
              awardItem: { itemId: res.itemId, amount: res.amount },
            };
          },
        });
      }

      list.push({
        id: 'coop_eggs',
        pos: nestWorldPos,
        maxDist: 2.85,
        label:
          eggsAvailable > 0
            ? `Collect Fresh Egg (${eggsAvailable} in nest)`
            : 'Chicken Nest (Laying soon)',
        sublabel: 'Wooden chicken coop',
        kind: 'egg',
        onInteract: () => {
          if (eggsAvailable <= 0) {
            return {
              toast: 'The hens are resting — fresh eggs will appear in the nest soon.',
              sound: 'chicken',
            };
          }
          eggsAvailable -= 1;
          eggMeshes.forEach((m, idx) => {
            m.visible = idx < eggsAvailable;
          });
          return {
            toast: 'Collected a warm Farm Fresh Egg from the coop!',
            sound: 'pickup',
            awardItem: { itemId: 'fresh_egg', amount: 1 },
          };
        },
      });

      for (const ch of chickens) {
        list.push({
          id: `chicken_${ch.name}`,
          pos: new THREE.Vector3(ch.x, ch.root.position.y + 0.42, ch.z),
          maxDist: 2.4,
          label: `Pet ${ch.name}`,
          sublabel: ch.isRooster ? 'Island rooster' : 'Free-range hen',
          kind: 'chicken',
          onInteract: () => {
            ch.flutterTimer = 0.75;
            ch.mode = 'peck';
            ch.modeTimer = 2.5;
            return {
              toast: ch.isRooster
                ? `${ch.name} puffs his feathers and crows proudly!`
                : `${ch.name} clucks happily around your boots.`,
              sound: 'chicken',
              comfortBoost: 4,
            };
          },
        });
      }

      const holdingFeed = equippedItemId !== null && FEEDABLE_FARM_ITEMS.has(equippedItemId);
      for (const gt of goats) {
        const goatPos = new THREE.Vector3(gt.x, gt.root.position.y + 0.85, gt.z);
        if (holdingFeed) {
          list.push({
            id: `goat_feed_${gt.name}`,
            pos: goatPos,
            maxDist: 2.75,
            label: `Feed ${gt.name}`,
            sublabel: 'Share fresh garden produce',
            kind: 'goat_feed',
            onInteract: () => {
              gt.happyTimer = 3.0;
              gt.milkReady = 1.0;
              gt.mode = 'graze';
              gt.modeTimer = 3.2;
              return {
                toast: `${gt.name} munches your fresh garden treat happily!`,
                sound: 'goat',
                consumeEquipped: true,
                comfortBoost: 8,
              };
            },
          });
        } else if (gt.milkReady >= 0.99) {
          list.push({
            id: `goat_milk_${gt.name}`,
            pos: goatPos,
            maxDist: 2.75,
            label: `Collect Fresh Goat Milk (${gt.name})`,
            sublabel: 'Tip: Hold garden veggies to feed',
            kind: 'goat_milk',
            onInteract: () => {
              gt.milkReady = 0;
              gt.happyTimer = 2.0;
              return {
                toast: `Collected Fresh Goat Milk from ${gt.name}!`,
                sound: 'goat',
                awardItem: { itemId: 'goat_milk', amount: 1 },
                comfortBoost: 5,
              };
            },
          });
        } else {
          list.push({
            id: `goat_pet_${gt.name}`,
            pos: goatPos,
            maxDist: 2.75,
            label: `Pet ${gt.name}`,
            sublabel: `Milk ready in ${Math.ceil((1 - gt.milkReady) * 65)}s`,
            kind: 'goat_pet',
            onInteract: () => {
              gt.happyTimer = 2.4;
              return {
                toast: `${gt.name} leans into your hand with a gentle bleat.`,
                sound: 'goat',
                comfortBoost: 5,
              };
            },
          });
        }
      }

      return list;
    },

    update: ({ dt, time, isRaining, playerPos, onChickenSound, onGoatSound }) => {
      const targetVAngle = veggieGateOpen ? Math.PI * 0.54 : 0;
      veggieGateAngle += (targetVAngle - veggieGateAngle) * Math.min(1, dt * 7);
      veggieGatePivot.rotation.y = veggieGateAngle;

      const targetAAngle = animalGateOpen ? -Math.PI * 0.54 : 0;
      animalGateAngle += (targetAAngle - animalGateAngle) * Math.min(1, dt * 7);
      animalGatePivot.rotation.y = animalGateAngle;

      for (let i = 0; i < cropPlots.length; i++) {
        cropPlots[i] = stepCropGrowth(cropPlots[i], dt, isRaining);
        const hg = cropHarvestMeshes.get(cropPlots[i].id);
        if (hg) {
          const s = Math.max(0.08, cropPlots[i].growth);
          hg.scale.setScalar(s);
        }
      }

      if (eggsAvailable < 3) {
        eggRegrowTimer += dt;
        if (eggRegrowTimer >= 38) {
          eggRegrowTimer = 0;
          eggsAvailable = Math.min(3, eggsAvailable + 1);
          eggMeshes.forEach((m, idx) => {
            m.visible = idx < eggsAvailable;
          });
        }
      }

      for (const ch of chickens) {
        ch.modeTimer -= dt;
        ch.flutterTimer = Math.max(0, ch.flutterTimer - dt);
        ch.cluckTimer -= dt;
        if (ch.cluckTimer <= 0) {
          ch.cluckTimer = ch.isRooster ? 12 + Math.random() * 14 : 7 + Math.random() * 10;
          const dist = Math.hypot(playerPos.x - ch.x, playerPos.z - ch.z);
          if (dist < 24 && onChickenSound) {
            onChickenSound(dist, ch.isRooster);
          }
        }

        if (ch.modeTimer <= 0) {
          const r = Math.random();
          if (r < 0.52) {
            ch.mode = 'walk';
            ch.modeTimer = 3.2 + Math.random() * 4.5;
            const pt = pickPasturePoint(1.1, 6.2, 2.2, 8.6);
            ch.targetX = pt.x;
            ch.targetZ = pt.z;
          } else if (r < 0.85) {
            ch.mode = 'peck';
            ch.modeTimer = 2.0 + Math.random() * 3.0;
          } else {
            ch.mode = 'rest';
            ch.modeTimer = 3.0 + Math.random() * 3.5;
          }
        }

        if (ch.mode === 'walk') {
          const dx = ch.targetX - ch.x;
          const dz = ch.targetZ - ch.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.25) {
            ch.mode = 'peck';
            ch.modeTimer = 2.0;
          } else {
            const desiredYaw = Math.atan2(dx, dz);
            let diff = desiredYaw - ch.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            ch.yaw += diff * Math.min(1, dt * 6);
            const speed = 0.68;
            const safe = avoidFarmStructures(
              ch.x + Math.sin(ch.yaw) * speed * dt,
              ch.z + Math.cos(ch.yaw) * speed * dt,
            );
            ch.x = safe.x;
            ch.z = safe.z;
            if (safe.hit) ch.modeTimer = 0;

            ch.walkPhase += dt * 11.5;
            ch.legL.rotation.x = Math.sin(ch.walkPhase) * 0.55;
            ch.legR.rotation.x = -Math.sin(ch.walkPhase) * 0.55;
            ch.neckPivot.rotation.x = 0.12 + Math.sin(ch.walkPhase * 2) * 0.16;
            ch.body.position.y = Math.abs(Math.sin(ch.walkPhase)) * 0.018;
          }
        } else if (ch.mode === 'peck') {
          ch.legL.rotation.x *= 0.86;
          ch.legR.rotation.x *= 0.86;
          const peckPulse = Math.max(0, Math.sin(time * 7.5 + ch.walkPhase));
          ch.neckPivot.rotation.x = 0.28 + Math.pow(peckPulse, 3) * 0.92;
          ch.body.position.y = 0;
        } else {
          ch.legL.rotation.x *= 0.85;
          ch.legR.rotation.x *= 0.85;
          ch.neckPivot.rotation.x = Math.sin(time * 1.4 + ch.walkPhase) * 0.08;
          ch.body.position.y = -0.09;
        }

        const flap = ch.flutterTimer > 0 ? Math.sin(time * 34) * 0.65 : 0;
        ch.wingL.rotation.z = -0.14 - Math.abs(flap);
        ch.wingR.rotation.z = 0.14 + Math.abs(flap);

        ch.root.position.set(ch.x, groundHeightAt(ch.x, ch.z), ch.z);
        ch.root.rotation.y = ch.yaw;
      }

      for (const gt of goats) {
        gt.modeTimer -= dt;
        gt.happyTimer = Math.max(0, gt.happyTimer - dt);
        gt.milkReady = Math.min(1, gt.milkReady + dt / 65);
        gt.bleatTimer -= dt;
        if (gt.bleatTimer <= 0) {
          gt.bleatTimer = 11 + Math.random() * 14;
          const dist = Math.hypot(playerPos.x - gt.x, playerPos.z - gt.z);
          if (dist < 26 && onGoatSound) {
            onGoatSound(dist);
          }
        }

        if (gt.modeTimer <= 0) {
          const r = Math.random();
          if (r < 0.45) {
            gt.mode = 'walk';
            gt.modeTimer = 3.5 + Math.random() * 4.5;
            const pt = pickPasturePoint(4.6, 10.4, 2.3, 8.5);
            gt.targetX = pt.x;
            gt.targetZ = pt.z;
          } else if (r < 0.82) {
            gt.mode = 'graze';
            gt.modeTimer = 3.5 + Math.random() * 4.5;
          } else {
            gt.mode = 'rest';
            gt.modeTimer = 4.0 + Math.random() * 4.5;
          }
        }

        if (gt.mode === 'walk') {
          const dx = gt.targetX - gt.x;
          const dz = gt.targetZ - gt.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.35) {
            gt.mode = 'graze';
            gt.modeTimer = 3.5;
          } else {
            const desiredYaw = Math.atan2(dx, dz);
            let diff = desiredYaw - gt.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            gt.yaw += diff * Math.min(1, dt * 3.8);

            const speed = 0.78;
            const safe = avoidFarmStructures(
              gt.x + Math.sin(gt.yaw) * speed * dt,
              gt.z + Math.cos(gt.yaw) * speed * dt,
            );
            gt.x = safe.x;
            gt.z = safe.z;
            if (safe.hit) gt.modeTimer = 0;

            gt.walkPhase += dt * 6.8;
            const swing = Math.sin(gt.walkPhase) * 0.42;
            gt.legs[0].rotation.x = swing;
            gt.legs[1].rotation.x = -swing;
            gt.legs[2].rotation.x = -swing * 0.92;
            gt.legs[3].rotation.x = swing * 0.92;
            gt.neckPivot.rotation.x += (0.08 - gt.neckPivot.rotation.x) * Math.min(1, dt * 5);
            gt.body.position.y = Math.abs(Math.sin(gt.walkPhase)) * 0.025;
          }
        } else if (gt.mode === 'graze') {
          for (const leg of gt.legs) leg.rotation.x *= 0.88;
          const chew = Math.sin(time * 5.2 + gt.walkPhase) * 0.08;
          const targetNeckX = gt.happyTimer > 0 ? -0.05 + chew : 0.95 + chew;
          gt.neckPivot.rotation.x += (targetNeckX - gt.neckPivot.rotation.x) * Math.min(1, dt * 3.5);
          gt.body.position.y += (0 - gt.body.position.y) * Math.min(1, dt * 5);
        } else {
          for (const leg of gt.legs) leg.rotation.x *= 0.88;
          gt.neckPivot.rotation.x += (0.04 - gt.neckPivot.rotation.x) * Math.min(1, dt * 4);
          gt.neckPivot.rotation.y = Math.sin(time * 0.75 + gt.walkPhase) * 0.34;
          gt.body.position.y += (0 - gt.body.position.y) * Math.min(1, dt * 4);
        }

        if (gt.mode !== 'rest') {
          const pDist = Math.hypot(playerPos.x - gt.x, playerPos.z - gt.z);
          if (pDist < 5.5) {
            const pAng = Math.atan2(playerPos.x - gt.x, playerPos.z - gt.z) - gt.yaw;
            let rel = pAng;
            while (rel > Math.PI) rel -= Math.PI * 2;
            while (rel < -Math.PI) rel += Math.PI * 2;
            const clampedRel = Math.max(-0.65, Math.min(0.65, rel));
            gt.neckPivot.rotation.y += (clampedRel - gt.neckPivot.rotation.y) * Math.min(1, dt * 4);
          } else {
            gt.neckPivot.rotation.y *= 0.94;
          }
        }

        const wagFreq = gt.happyTimer > 0 ? 18 : 2.6;
        const wagAmp = gt.happyTimer > 0 ? 0.45 : 0.1;
        gt.tail.rotation.z = Math.sin(time * wagFreq + gt.walkPhase) * wagAmp;

        gt.root.position.set(gt.x, groundHeightAt(gt.x, gt.z), gt.z);
        gt.root.rotation.y = gt.yaw;
      }
    },

    dispose: () => {
      scene.remove(group);
      disposableTextures.forEach((t) => t.dispose());
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material.dispose();
          }
        }
      });
    },
  };
}
