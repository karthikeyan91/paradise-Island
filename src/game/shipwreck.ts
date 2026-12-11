import * as THREE from 'three';
import { groundHeightAt } from './terrainMath';
import type { TextureBundle } from './textures';
import type { ItemId } from './types';

/**
 * Verified Southwest Beach Cove coordinates for the abandoned tropical shipwreck:
 * - Stern (-Z_local) rests tilted in dry beach sand (h ~ 0.9..1.25m)
 * - Midship rests along the wet shoreline tide line (h ~ 0.45m)
 * - Shattered bow (+Z_local) extends naturally into shallow turquoise surf (h ~ -0.15..-0.45m)
 */
export const SHIPWRECK_POS = {
  x: -27.5,
  z: 47.8,
  yaw: 0.58,
} as const;

export interface ShipwreckCollectible {
  id: string;
  itemId: ItemId;
  amount: number;
  label: string;
  worldPos: THREE.Vector3;
  mesh: THREE.Object3D;
  collected: boolean;
}

export interface ShipwreckRig {
  group: THREE.Group;
  worldPos: THREE.Vector3;
  collectibles: ShipwreckCollectible[];
  getWalkableFloorY: (worldX: number, worldZ: number) => number | null;
  resolveCollision: (worldX: number, worldZ: number, radius: number) => { x: number; z: number };
  isPlayerInsideWreck: (worldX: number, worldZ: number) => boolean;
  update: (dt: number, time: number, windStrength: number) => void;
  dispose: () => void;
}

/**
 * Transforms a world (x, z) point into the shipwreck's local horizontal coordinate frame.
 */
export function worldToShipLocal(worldX: number, worldZ: number): { lx: number; lz: number } {
  const dx = worldX - SHIPWRECK_POS.x;
  const dz = worldZ - SHIPWRECK_POS.z;
  const c = Math.cos(-SHIPWRECK_POS.yaw);
  const s = Math.sin(-SHIPWRECK_POS.yaw);
  return {
    lx: dx * c + dz * s,
    lz: -dx * s + dz * c,
  };
}

function shipLocalToWorld(lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(SHIPWRECK_POS.yaw);
  const s = Math.sin(SHIPWRECK_POS.yaw);
  return {
    x: SHIPWRECK_POS.x + lx * c + lz * s,
    z: SHIPWRECK_POS.z - lx * s + lz * c,
  };
}

/**
 * Pure deterministic floor-elevation solver for the explorable shipwreck:
 * - Beach-side plank boarding ramp leading onto the tilted main deck & stern captain's cabin
 * - Tilted main deck & damaged stern captain's cabin
 * - Accessible breached lower cargo hold entered directly through the splintered port hull opening
 * Returns world Y if (worldX, worldZ) stands on a walkable ship surface, else null.
 */
export function computeShipwreckFloorY(
  worldX: number,
  worldZ: number,
  baseY: number = groundHeightAt(SHIPWRECK_POS.x, SHIPWRECK_POS.z),
): number | null {
  const { lx, lz } = worldToShipLocal(worldX, worldZ);

  // Quick bounding reject
  if (lx < -4.2 || lx > 2.4 || lz < -6.6 || lz > 5.8) return null;

  const deckLocalY = (x: number, z: number) => 1.06 - z * 0.068 + x * 0.075;
  const holdLocalY = (x: number, z: number) => -0.02 - z * 0.055 + x * 0.065;

  // 1. Weathered wooden boarding ramp on landward port side (-X) climbing smoothly from beach sand onto main deck
  if (lx >= -3.95 && lx <= -1.68 && lz >= -3.55 && lz <= -1.65) {
    const t = Math.max(0, Math.min(1, (lx - -3.95) / (-1.68 - -3.95)));
    const entryWorld = shipLocalToWorld(-3.95, lz);
    const groundEntryY = groundHeightAt(entryWorld.x, entryWorld.z);
    const deckEdgeY = baseY + deckLocalY(-1.68, lz);
    return groundEntryY + (deckEdgeY - groundEntryY) * t;
  }

  // 2. Main Deck & Stern Captain's Cabin (aft & midship: lz from -6.2 to +0.25)
  if (lz >= -6.15 && lz <= 0.25 && Math.abs(lx) <= 1.88) {
    return baseY + deckLocalY(lx, lz);
  }

  // 3. Interior timber stair/plank ramp descending from midship main deck down into the breached cargo hold
  if (lz > 0.25 && lz <= 2.35 && lx >= -0.85 && lx <= 0.95) {
    const t = (lz - 0.25) / (2.35 - 0.25);
    const topY = baseY + deckLocalY(lx, 0.25);
    const botY = baseY + holdLocalY(lx, 2.35);
    return topY + (botY - topY) * t;
  }

  // 4. Breached Lower Cargo Hold (accessible via port hull breach OR interior deck ramp)
  if (lz > 0.25 && lz <= 4.75 && lx >= -2.15 && lx <= 1.65) {
    // Taper forward bow width smoothly
    const halfBeam = lz > 3.0 ? Math.max(0.75, 1.65 - (lz - 3.0) * 0.48) : 1.75;
    if (lx <= halfBeam && lx >= -Math.max(halfBeam, lz <= 3.1 ? 2.15 : halfBeam)) {
      return Math.max(groundHeightAt(worldX, worldZ) + 0.06, baseY + holdLocalY(lx, lz));
    }
  }

  return null;
}

/**
 * Resolves horizontal collisions against solid remaining ship hull ribs and captain's cabin walls
 * while leaving the boarding ramp, port hull breach, stern doorway, and interior hold wide open.
 */
export function resolveShipwreckHorizontalCollision(
  worldX: number,
  worldZ: number,
  radius: number,
): { x: number; z: number } {
  const { lx, lz } = worldToShipLocal(worldX, worldZ);
  if (lx < -4.5 || lx > 3.2 || lz < -7.4 || lz > 7.5) {
    return { x: worldX, z: worldZ };
  }

  let nlx = lx;
  let nlz = lz;

  // Local-space solid wall segments (leaving boarding ramp at lx=-1.9, lz=-3.5..-1.6
  // and cargo hold hull breach at lx=-1.9, lz=+0.5..+3.1 completely unobstructed!)
  const wallBoxes: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [
    // Stern transom wall
    { minX: -2.05, maxX: 2.05, minZ: -6.45, maxZ: -6.05 },
    // Starboard (+X) intact outer hull rail along entire ship
    { minX: 1.82, maxX: 2.24, minZ: -6.2, maxZ: 4.9 },
    // Port (-X) stern cabin wall (aft of boarding ramp)
    { minX: -2.24, maxX: -1.82, minZ: -6.2, maxZ: -3.62 },
    // Port (-X) short midship bulwark between boarding ramp and cargo hold breach
    { minX: -2.24, maxX: -1.82, minZ: -1.55, maxZ: 0.42 },
    // Captain's cabin front bulkhead left & right of wide doorway (doorway open at lx = -0.68..+0.68)
    { minX: -1.95, maxX: -0.72, minZ: -2.95, maxZ: -2.65 },
    { minX: 0.72, maxX: 1.95, minZ: -2.95, maxZ: -2.65 },
    // Snapped mainmast stub column
    { minX: -0.26, maxX: 0.26, minZ: -0.92, maxZ: -0.4 },
    // Forward shattered bow prow timber block
    { minX: -1.35, maxX: 1.35, minZ: 4.85, maxZ: 6.4 },
  ];

  for (const box of wallBoxes) {
    const cx = Math.max(box.minX, Math.min(nlx, box.maxX));
    const cz = Math.max(box.minZ, Math.min(nlz, box.maxZ));
    const dx = nlx - cx;
    const dz = nlz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      const dist = Math.sqrt(d2);
      if (dist > 0.0001) {
        const push = radius - dist;
        nlx += (dx / dist) * push;
        nlz += (dz / dist) * push;
      } else {
        const penL = Math.abs(nlx - box.minX);
        const penR = Math.abs(box.maxX - nlx);
        const penB = Math.abs(nlz - box.minZ);
        const penT = Math.abs(box.maxZ - nlz);
        const minPen = Math.min(penL, penR, penB, penT);
        if (minPen === penL) nlx = box.minX - radius;
        else if (minPen === penR) nlx = box.maxX + radius;
        else if (minPen === penB) nlz = box.minZ - radius;
        else nlz = box.maxZ + radius;
      }
    }
  }

  return shipLocalToWorld(nlx, nlz);
}

function createWeatheredHullTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Sun-bleached, salt-weathered dark oak hull planks
  ctx.fillStyle = '#4c3b2e';
  ctx.fillRect(0, 0, 512, 512);

  const plankRows = 12;
  const rowH = 512 / plankRows;
  for (let r = 0; r < plankRows; r++) {
    const y = r * rowH;
    const shade = 0.8 + ((r * 37) % 19) * 0.02;
    const R = Math.round(78 * shade);
    const G = Math.round(62 * shade);
    const B = Math.round(49 * shade);
    ctx.fillStyle = `rgb(${R},${G},${B})`;
    ctx.fillRect(0, y + 2, 512, rowH - 3);

    // Dark tarred caulking seam
    ctx.fillStyle = '#1f1712';
    ctx.fillRect(0, y, 512, 3);

    // Organic wood grain & weathered splits
    for (let g = 0; g < 16; g++) {
      ctx.fillStyle = g % 3 === 0 ? 'rgba(28,20,14,0.22)' : 'rgba(154,136,115,0.12)';
      ctx.fillRect((g * 47 + r * 31) % 512, y + 4 + ((g * 7) % Math.max(4, rowH - 8)), 64 + (g % 4) * 24, 2);
    }

    // Salt-bleached & damp green marine moss patches along lower planks
    if (r >= 7) {
      ctx.fillStyle = `rgba(54, 78, 52, ${0.14 + (r - 7) * 0.06})`;
      ctx.fillRect(0, y, 512, rowH);
    }
    // Rusted iron trunnel bolt stains
    const bx = ((r * 139 + 64) % 440) + 32;
    ctx.fillStyle = 'rgba(72, 34, 18, 0.55)';
    ctx.beginPath();
    ctx.arc(bx, y + rowH * 0.5, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1.4);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createTatteredSailTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Torn sun-stained canvas sail silhouette with jagged bottom tatters
  ctx.beginPath();
  ctx.moveTo(14, 10);
  ctx.lineTo(242, 14);
  ctx.lineTo(226, 178);
  ctx.lineTo(192, 136);
  ctx.lineTo(164, 224);
  ctx.lineTo(128, 168);
  ctx.lineTo(94, 238);
  ctx.lineTo(58, 174);
  ctx.lineTo(26, 212);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 0, 0, 240);
  grad.addColorStop(0, '#cfc2a6');
  grad.addColorStop(0.6, '#b8a685');
  grad.addColorStop(1, '#8c7a5c');
  ctx.fillStyle = grad;
  ctx.fill();

  // Sailcloth stitched seams & salt stains
  ctx.strokeStyle = 'rgba(74, 58, 40, 0.35)';
  ctx.lineWidth = 2;
  for (let x = 48; x <= 208; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 200);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createShipwreck(
  scene: THREE.Scene,
  textures: TextureBundle,
): ShipwreckRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const baseY = groundHeightAt(SHIPWRECK_POS.x, SHIPWRECK_POS.z);
  const worldPos = new THREE.Vector3(SHIPWRECK_POS.x, baseY, SHIPWRECK_POS.z);

  const group = new THREE.Group();
  group.name = 'AbandonedShipwreck';
  group.position.set(SHIPWRECK_POS.x, baseY, SHIPWRECK_POS.z);
  group.rotation.y = SHIPWRECK_POS.yaw;
  scene.add(group);

  const hullTex = track(createWeatheredHullTexture());
  const sailTex = track(createTatteredSailTexture());

  const hullDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xbbaea0,
      map: hullTex,
      bumpMap: textures.woodBump,
      bumpScale: 0.065,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.25,
    }),
  );
  const deckPlankMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x87725d,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.05,
      roughness: 0.90,
      metalness: 0.02,
      envMapIntensity: 0.24,
    }),
  );
  const ribTimberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4c3a2b,
      map: textures.barkAlbedo,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.18,
    }),
  );
  const barnacleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4e5e4d,
      roughness: 0.95,
      metalness: 0.02,
    }),
  );
  const rustIronMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4b2f22,
      roughness: 0.84,
      metalness: 0.52,
      envMapIntensity: 0.35,
    }),
  );
  const ropeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b835f,
      roughness: 0.95,
    }),
  );
  const sailMat = track(
    new THREE.MeshStandardMaterial({
      map: sailTex,
      transparent: true,
      alphaTest: 0.25,
      roughness: 0.92,
      side: THREE.DoubleSide,
    }),
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc29843,
      roughness: 0.34,
      metalness: 0.82,
      envMapIntensity: 0.8,
    }),
  );
  const leatherMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x61351d,
      roughness: 0.82,
    }),
  );
  const parchmentMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdcc599,
      roughness: 0.88,
      side: THREE.DoubleSide,
    }),
  );
  const puddleMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e5c69,
      roughness: 0.14,
      metalness: 0.05,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 1.0,
    }),
  );

  // Helper matching exact local deck & hold slope planes (deeply embedded into beach sand!)
  const deckY = (lx: number, lz: number) => 1.06 - lz * 0.068 + lx * 0.075;
  const holdY = (lx: number, lz: number) => -0.02 - lz * 0.055 + lx * 0.065;

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = true,
  ) => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // ============================================================================
  // 1. KEEL, SAND-BURIED LOWER HULL SKIRT, CURVED OAK RIBS & OUTER PLANKING
  // ============================================================================
  // Heavy spine keel timber running stern (-6.2) to shattered bow (+6.4)
  addBox(0.42, 0.55, 12.6, 0, holdY(0, 0) - 0.25, 0.1, ribTimberMat, 0.055, 0, 0);

  // Solid sand-buried lower hull underbody beneath the stern & midship so ZERO air gap ever appears on sloping sand!
  addBox(3.86, 1.35, 6.75, 0, holdY(0, -3.0) - 0.18, -3.0, hullDarkMat, 0.065, 0, 0.075);
  // Subtle sculpted warm beach sandbank mound banked up against the buried stern & port hull
  const sandBankMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd6c196,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );
  const sternSandMound = new THREE.Mesh(track(new THREE.CylinderGeometry(2.6, 4.4, 0.82, 16)), sandBankMat);
  sternSandMound.scale.set(1.1, 1.0, 1.45);
  sternSandMound.position.set(-0.6, holdY(-0.6, -4.6) - 0.15, -4.6);
  sternSandMound.receiveShadow = true;
  group.add(sternSandMound);

  // Curved structural oak hull ribs spaced every ~0.95m (exposed dramatically where hull planks are broken!)
  for (let rz = -5.9; rz <= 5.2; rz += 0.92) {
    const bowTaper = rz > 2.2 ? Math.max(0.28, 1 - (rz - 2.2) / 3.8) : 1.0;
    const sternTaper = rz < -4.5 ? Math.max(0.75, 1 - (-4.5 - rz) * 0.12) : 1.0;
    const halfW = 1.98 * bowTaper * sternTaper;
    const hy = holdY(0, rz);

    // Horizontal bilge floor rib beam
    addBox(halfW * 1.92, 0.16, 0.16, 0, hy - 0.06, rz, ribTimberMat, 0, 0, 0.065, false);

    // Port (-X) & Starboard (+X) curved vertical rib frames
    for (const side of [-1, 1] as const) {
      // Skip 2 broken port ribs right at the cargo hold walk-in breach (lz = 0.8..2.7)
      const isPortBreach = side === -1 && rz >= 0.7 && rz <= 2.75;
      // Lower curved bilge futtock
      const ribH = isPortBreach ? 0.55 : rz > 3.2 ? 1.25 : 2.18;
      const tiltZ = side * -0.14;
      addBox(
        0.16,
        ribH,
        0.16,
        side * halfW,
        hy + ribH * 0.48 + side * 0.06,
        rz,
        ribTimberMat,
        0,
        0,
        tiltZ,
      );
      // Exposed splintered upper rib stub on broken bow / breach
      if (isPortBreach) {
        addBox(0.14, 0.42, 0.14, side * halfW, hy + 1.85, rz, ribTimberMat, 0.12, 0, side * -0.2);
      }
    }
  }

  // Lower Cargo Hold Planked Bilge Walkway (lz = 0.2 .. 4.7)
  for (let i = 0; i < 8; i++) {
    const px = -1.55 + i * 0.44;
    const len = Math.abs(px) > 1.1 ? 3.2 : 4.4;
    const cz = 0.35 + len * 0.5;
    addBox(0.41, 0.08, len, px, holdY(px, cz) - 0.04, cz, deckPlankMat, 0.055, 0, 0.065, false);
  }
  // Shimmering trapped seawater bilge puddle in the forward hold
  const bilgePuddle = new THREE.Mesh(track(new THREE.CircleGeometry(1.18, 16)), puddleMat);
  bilgePuddle.rotation.x = -Math.PI / 2;
  bilgePuddle.position.set(0.15, holdY(0.15, 3.35) + 0.025, 3.35);
  group.add(bilgePuddle);

  // Starboard (+X) outer hull strakes (largely intact, weathered with salt & barnacles)
  for (let row = 0; row < 6; row++) {
    const yOff = 0.18 + row * 0.34;
    // Aft-to-midship intact hull
    addBox(0.12, 0.31, 9.8, 2.02, holdY(2.0, -1.2) + yOff, -1.2, row < 2 ? barnacleMat : hullDarkMat, 0.06, 0, -0.1);
    // Forward tapering bow strake (progressively more splintered higher up)
    if (row < 4) {
      addBox(
        0.12,
        0.29,
        3.2 - row * 0.35,
        1.48 - row * 0.04,
        holdY(1.4, 4.4) + yOff - 0.1,
        4.4 - row * 0.16,
        row < 1 ? barnacleMat : hullDarkMat,
        0.07,
        -0.36,
        -0.1,
      );
    }
  }

  // Port (-X) outer hull strakes — deliberately broken open at boarding ramp (-3.5..-1.6) & cargo breach (+0.5..+3.1)!
  for (let row = 0; row < 6; row++) {
    const yOff = 0.18 + row * 0.34;
    // Stern port hull (-6.2..-3.6)
    addBox(0.12, 0.31, 2.65, -2.02, holdY(-2.0, -4.9) + yOff, -4.9, row < 2 ? barnacleMat : hullDarkMat, 0.06, 0, 0.1);
    // Midship hull pillar between boarding ramp & breach (-1.6..+0.45)
    addBox(0.12, 0.31, 2.05, -2.02, holdY(-2.0, -0.58) + yOff, -0.58, row < 2 ? barnacleMat : hullDarkMat, 0.06, 0, 0.1);
    // Lower sill under boarding ramp so hull still looks grounded
    if (row < 3) {
      addBox(0.12, 0.30, 2.0, -2.02, holdY(-2.0, -2.6) + yOff, -2.6, hullDarkMat, 0.06, 0, 0.1);
    }
    // Forward splintered bow strakes (+3.1..+5.8)
    if (row < 4) {
      addBox(
        0.12,
        0.28,
        2.7 - row * 0.25,
        -1.35 + row * 0.05,
        holdY(-1.3, 4.3) + yOff - 0.1,
        4.3 - row * 0.1,
        row < 1 ? barnacleMat : hullDarkMat,
        0.07,
        0.38,
        0.1,
      );
    }
  }

  // Shattered Bow Stempost & Jutting Broken Bowsprit over the turquoise surf!
  addBox(0.28, 2.15, 0.34, 0, holdY(0, 5.8) + 0.72, 5.85, ribTimberMat, 0.42, 0, 0.08);
  const bowsprit = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.14, 3.8, 10)), ribTimberMat);
  bowsprit.position.set(0.05, holdY(0, 6.9) + 1.85, 6.95);
  bowsprit.rotation.set(Math.PI / 2 - 0.32, 0.04, 0);
  bowsprit.castShadow = true;
  group.add(bowsprit);

  // ============================================================================
  // 2. WALKABLE TILTED MAIN DECK, BOARDING RAMP & INTERIOR HOLD RAMP
  // ============================================================================
  // Main deck planks (lz = -6.2 .. +0.30) with individual weathered boards & authentic gaps
  for (let i = 0; i < 10; i++) {
    const px = -1.78 + i * 0.395;
    const plankLen = i % 3 === 0 ? 6.45 : 6.18;
    const cz = -6.2 + plankLen * 0.5;
    addBox(0.365, 0.09, plankLen, px, deckY(px, cz) - 0.045, cz, deckPlankMat, 0.068, 0, 0.075);
  }
  // Splintered broken deck edge planks overhanging the cargo hold opening
  for (const [px, len, tilt] of [
    [-1.4, 0.9, 0.14],
    [-0.95, 0.55, 0.22],
    [1.15, 1.1, 0.18],
    [1.55, 0.75, 0.12],
  ]) {
    addBox(0.34, 0.08, len, px, deckY(px, 0.3 + len * 0.4) - 0.06, 0.3 + len * 0.4, deckPlankMat, 0.068 + tilt, 0, 0.075);
  }

  // Sturdy Beach-Side Weathered Plank Boarding Ramp (lx = -3.95..-1.68, lz = -3.55..-1.65)
  const rampMidZ = -2.6;
  const rampEntryWorld = shipLocalToWorld(-4.05, rampMidZ);
  const rampEntryLocalY = groundHeightAt(rampEntryWorld.x, rampEntryWorld.z) - baseY - 0.06;
  const rampTopLocalY = deckY(-1.68, rampMidZ);
  const rampSpanX = 2.45;
  const rampRiseY = rampTopLocalY - rampEntryLocalY;
  const rampLen = Math.hypot(rampSpanX, rampRiseY);
  const rampSlopeZ = Math.atan2(rampRiseY, rampSpanX);
  for (let r = 0; r < 4; r++) {
    const rz = -3.3 + r * 0.47;
    addBox(
      rampLen + 0.18,
      0.085,
      0.42,
      -2.86,
      (rampEntryLocalY + rampTopLocalY) * 0.5 - 0.04,
      rz,
      deckPlankMat,
      0,
      0,
      rampSlopeZ,
    );
  }
  // Cross cleats nailed onto boarding ramp for realism
  for (let c = 0; c < 5; c++) {
    const t = 0.15 + c * 0.18;
    const cx = -4.05 + t * 2.37;
    const cy = rampEntryLocalY + t * rampRiseY + 0.01;
    addBox(0.06, 0.035, 1.75, cx, cy, rampMidZ, ribTimberMat, 0, 0, rampSlopeZ, false);
  }

  // Interior timber ramp descending from Main Deck (lz = 0.25) into Lower Cargo Hold (lz = 2.35)
  const inTopY = deckY(0.05, 0.25);
  const inBotY = holdY(0.05, 2.35);
  const inLen = Math.hypot(2.15, inTopY - inBotY);
  const inPitch = Math.atan2(inTopY - inBotY, 2.15);
  for (let p = 0; p < 4; p++) {
    const px = -0.62 + p * 0.44;
    addBox(0.40, 0.08, inLen + 0.1, px, (inTopY + inBotY) * 0.5 - 0.04, 1.3, deckPlankMat, inPitch, 0, 0.07);
  }

  // ============================================================================
  // 3. DAMAGED STERN CAPTAIN'S CABIN (lz = -6.2 .. -2.75)
  // ============================================================================
  const cabBackZ = -6.18;
  const cabFrontZ = -2.78;
  const cabH = 2.28;
  // Stern transom rear wall with open broken stern gallery window frame
  addBox(4.0, 0.92, 0.18, 0, deckY(0, cabBackZ) + 0.46, cabBackZ, hullDarkMat, 0, 0, 0.075);
  addBox(1.15, 1.35, 0.18, -1.42, deckY(-1.42, cabBackZ) + 1.56, cabBackZ, hullDarkMat, 0, 0, 0.075);
  addBox(1.15, 1.35, 0.18, 1.42, deckY(1.42, cabBackZ) + 1.56, cabBackZ, hullDarkMat, 0, 0, 0.075);
  addBox(4.1, 0.26, 0.20, 0, deckY(0, cabBackZ) + cabH, cabBackZ, ribTimberMat, 0, 0, 0.075);
  // Broken wooden stern window mullions
  addBox(0.07, 1.25, 0.08, -0.25, deckY(0, cabBackZ) + 1.5, cabBackZ, ribTimberMat, 0, 0, 0.08, false);
  addBox(0.07, 1.25, 0.08, 0.35, deckY(0, cabBackZ) + 1.52, cabBackZ, ribTimberMat, 0, 0, 0.06, false);

  // Cabin front bulkhead walls flanking wide open captain's doorway (doorway lx = -0.72..+0.72)
  addBox(1.26, cabH, 0.16, -1.35, deckY(-1.35, cabFrontZ) + cabH * 0.5, cabFrontZ, hullDarkMat, 0, 0, 0.075);
  addBox(1.26, cabH, 0.16, 1.35, deckY(1.35, cabFrontZ) + cabH * 0.5, cabFrontZ, hullDarkMat, 0, 0, 0.075);
  addBox(1.52, 0.32, 0.18, 0, deckY(0, cabFrontZ) + cabH - 0.14, cabFrontZ, ribTimberMat, 0, 0, 0.075);
  // Hanging crooked broken cabin door leaf ajar on rusted hinges
  addBox(0.84, 1.82, 0.07, -0.82, deckY(-0.82, cabFrontZ + 0.42) + 0.91, cabFrontZ + 0.44, deckPlankMat, 0.06, 1.15, 0.12);

  // Partially Collapsed Cabin Roof Rafters & Planks (dappled tropical sunbeams stream inside!)
  for (let rz = -6.05; rz <= -2.85; rz += 0.64) {
    addBox(4.18, 0.14, 0.14, 0, deckY(0, rz) + cabH + 0.06, rz, ribTimberMat, 0, 0, 0.075);
  }
  // Intact starboard half of roof + broken jagged planks on port half
  addBox(2.05, 0.09, 3.55, 1.02, deckY(1.02, -4.48) + cabH + 0.17, -4.48, hullDarkMat, 0.068, 0, 0.075);
  addBox(1.85, 0.09, 1.45, -1.0, deckY(-1.0, -5.45) + cabH + 0.17, -5.45, hullDarkMat, 0.068, 0, 0.075);

  // Captain's Tilted Wooden Chart Desk & Sea Chest inside the cabin
  const deskZ = -5.15;
  const deskX = 0.88;
  const deskFloorY = deckY(deskX, deskZ);
  addBox(1.38, 0.08, 0.76, deskX, deskFloorY + 0.84, deskZ, deckPlankMat, 0.06, -0.18, 0.075);
  for (const [lx, lz] of [
    [-0.58, -0.28],
    [0.58, -0.28],
    [-0.58, 0.28],
    [0.58, 0.28],
  ]) {
    addBox(0.08, 0.82, 0.08, deskX + lx, deskFloorY + 0.41, deskZ + lz, ribTimberMat);
  }
  // Weathered Sea Chest on port side of captain's cabin
  const chestY = deckY(-1.25, -4.65);
  addBox(0.92, 0.52, 0.56, -1.25, chestY + 0.26, -4.65, hullDarkMat, 0, 0.22, 0.075);
  addBox(0.94, 0.12, 0.58, -1.25, chestY + 0.56, -4.65, rustIronMat, 0, 0.22, 0.075);

  // ============================================================================
  // 4. SNAPPED MAINMAST, FALLEN YARDARM, SWAYING RIGGING & TATTERED SAIL
  // ============================================================================
  const mastBaseY = deckY(0, -0.66);
  // Snapped upright mainmast trunk (4.6m tall with splintered crown)
  const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.22, 4.7, 12)), ribTimberMat);
  mast.position.set(0, mastBaseY + 2.25, -0.66);
  mast.rotation.set(0.09, 0, 0.11);
  mast.castShadow = true;
  group.add(mast);

  // Cross yardarm pitched crookedly high on the snapped mast
  const yardarm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.08, 4.4, 10)), ribTimberMat);
  yardarm.position.set(0.18, mastBaseY + 3.85, -0.45);
  yardarm.rotation.set(0.12, 0.24, Math.PI / 2 - 0.22);
  yardarm.castShadow = true;
  group.add(yardarm);

  // Tattered fluttering canvas sail hanging from the tilted yardarm!
  const sailGeo = track(new THREE.PlaneGeometry(3.2, 2.35, 8, 6));
  const sailMesh = new THREE.Mesh(sailGeo, sailMat);
  sailMesh.position.set(0.18, mastBaseY + 2.68, -0.35);
  sailMesh.rotation.set(0.08, 0.24, -0.18);
  sailMesh.castShadow = true;
  group.add(sailMesh);
  const sailOrigPos = new Float32Array((sailGeo.attributes.position as THREE.BufferAttribute).array);

  // Fallen upper mast timber resting diagonally across the starboard bow & sand
  const fallenMast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.15, 5.2, 10)), ribTimberMat);
  fallenMast.position.set(1.55, holdY(1.55, 2.6) + 1.25, 2.65);
  fallenMast.rotation.set(1.24, 0.35, -0.42);
  fallenMast.castShadow = true;
  group.add(fallenMast);

  // Swaying hanging hemp rigging ropes draped from the mast to the hull rails
  const riggingRopes: THREE.Mesh[] = [];
  for (const [tx, ty, tz] of [
    [-1.85, deckY(-1.85, -1.8) + 0.85, -1.8],
    [1.88, deckY(1.88, -1.5) + 0.85, -1.5],
    [1.65, holdY(1.65, 2.5) + 1.5, 2.5],
  ] as [number, number, number][]) {
    const p0 = new THREE.Vector3(0.18, mastBaseY + 3.9, -0.45);
    const p1 = new THREE.Vector3(tx, ty, tz);
    const len = p0.distanceTo(p1);
    const rope = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, len, 6)), ropeMat);
    rope.position.copy(p0).add(p1).multiplyScalar(0.5);
    rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    group.add(rope);
    riggingRopes.push(rope);
  }

  // ============================================================================
  // 5. CARGO HOLD PROPS & SHORELINE WRECKAGE DEBRIS (Barrels, Crates, Anchor)
  // ============================================================================
  const buildBarrel = (bx: number, by: number, bz: number, tipped = false) => {
    const bg = new THREE.Group();
    bg.position.set(bx, by, bz);
    if (tipped) {
      bg.rotation.set(Math.PI / 2 - 0.12, 0.65, 0.18);
    }
    const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.25, 0.72, 12)), hullDarkMat);
    body.position.y = tipped ? 0 : 0.36;
    body.castShadow = true;
    bg.add(body);
    for (const ry of [-0.22, 0.22]) {
      const hoop = new THREE.Mesh(track(new THREE.TorusGeometry(0.275, 0.016, 6, 14)), rustIronMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = (tipped ? 0 : 0.36) + ry;
      bg.add(hoop);
    }
    group.add(bg);
  };
  buildBarrel(1.15, holdY(1.15, 2.55), 2.55, false);
  buildBarrel(0.72, holdY(0.72, 3.25) + 0.26, 3.25, true);
  buildBarrel(-3.2, groundHeightAt(shipLocalToWorld(-3.2, -0.2).x, shipLocalToWorld(-3.2, -0.2).z) - baseY + 0.24, -0.2, true);

  // Wooden cargo crates in the lower hold
  addBox(0.68, 0.56, 0.64, 1.05, holdY(1.05, 1.55) + 0.28, 1.55, deckPlankMat, 0.05, 0.32, 0.06);
  addBox(0.54, 0.44, 0.52, -1.18, holdY(-1.18, 3.35) + 0.22, 3.35, deckPlankMat, 0.06, -0.45, 0.06);

  // Heavy Rusted Iron Ship Anchor half-buried in the dry sand beside the port hull
  const anchorWorld = shipLocalToWorld(-3.45, 2.95);
  const anchorLocalY = groundHeightAt(anchorWorld.x, anchorWorld.z) - baseY;
  const anchorGroup = new THREE.Group();
  anchorGroup.position.set(-3.45, anchorLocalY + 0.14, 2.95);
  anchorGroup.rotation.set(0.35, 0.85, 0.72);
  const shank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.06, 1.55, 8)), rustIronMat);
  anchorGroup.add(shank);
  const stock = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 0.08, 0.09)), ribTimberMat);
  stock.position.y = 0.55;
  anchorGroup.add(stock);
  const fluke = new THREE.Mesh(track(new THREE.TorusGeometry(0.45, 0.045, 6, 12, Math.PI)), rustIronMat);
  fluke.position.y = -0.52;
  fluke.rotation.z = Math.PI;
  anchorGroup.add(fluke);
  group.add(anchorGroup);

  // ============================================================================
  // 6. EXPLORABLE COLLECTIBLE DISCOVERIES (Wired directly into [E] + Inventory!)
  // ============================================================================
  const collectibles: ShipwreckCollectible[] = [];

  const registerCollectible = (
    id: string,
    itemId: ItemId,
    amount: number,
    label: string,
    localPos: THREE.Vector3,
    mesh: THREE.Object3D,
  ) => {
    mesh.position.copy(localPos);
    group.add(mesh);
    // Compute exact world position using group's transform
    group.updateMatrixWorld(true);
    const wp = localPos.clone().applyMatrix4(group.matrixWorld);
    collectibles.push({
      id,
      itemId,
      amount,
      label,
      worldPos: wp,
      mesh,
      collected: false,
    });
  };

  // 1) Captain's Logbook (ship_journal) resting on the tilted chart desk in the stern cabin
  const journalMesh = new THREE.Group();
  const jCover = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.045, 0.32)), leatherMat);
  const jPages = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.036, 0.30)), parchmentMat);
  jPages.position.x = 0.012;
  const jClasp = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.048, 0.05)), brassMat);
  jClasp.position.set(0.115, 0, 0);
  journalMesh.add(jCover, jPages, jClasp);
  journalMesh.rotation.set(0.06, -0.35, 0.07);
  registerCollectible(
    'wreck_journal',
    'ship_journal',
    1,
    "Take Captain's Logbook",
    new THREE.Vector3(deskX - 0.22, deskFloorY + 0.905, deskZ + 0.04),
    journalMesh,
  );

  // 2) Tattered Sea Chart (old_map) spread beside the logbook on the chart desk
  const mapMesh = new THREE.Group();
  const mapSheet = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.012, 0.30)), parchmentMat);
  const mapRoll = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.31, 10)), parchmentMat);
  mapRoll.rotation.x = Math.PI / 2;
  mapRoll.position.set(0.20, 0.02, 0);
  mapMesh.add(mapSheet, mapRoll);
  mapMesh.rotation.set(0.06, 0.14, 0.075);
  registerCollectible(
    'wreck_map',
    'old_map',
    1,
    'Take Tattered Sea Chart',
    new THREE.Vector3(deskX + 0.28, deskFloorY + 0.895, deskZ - 0.05),
    mapMesh,
  );

  // 3) Weathered Brass Compass (old_compass) glinting atop a cargo crate inside the lower hold
  const compassMesh = new THREE.Group();
  const cBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.075, 0.078, 0.032, 16)), brassMat);
  const cFace = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.035, 16)), parchmentMat);
  const cRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.024, 0.006, 6, 12)), brassMat);
  cRing.position.set(0, 0.005, -0.09);
  compassMesh.add(cBody, cFace, cRing);
  registerCollectible(
    'wreck_compass',
    'old_compass',
    1,
    'Take Weathered Brass Compass',
    new THREE.Vector3(1.02, holdY(1.02, 1.55) + 0.59, 1.52),
    compassMesh,
  );

  // 4) Salvageable coiled marine rigging (fishing_line) inside the cargo hold
  const lineMesh = new THREE.Mesh(track(new THREE.TorusGeometry(0.16, 0.042, 8, 16)), ropeMat);
  lineMesh.rotation.x = Math.PI / 2;
  registerCollectible(
    'wreck_line',
    'fishing_line',
    2,
    'Salvage Braided Rigging Line (x2)',
    new THREE.Vector3(-1.14, holdY(-1.14, 3.35) + 0.48, 3.34),
    lineMesh,
  );

  // 5) Salvageable weathered dry cabin timber (firewood) stacked on the main deck
  const timberMesh = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.09, 0.68)), deckPlankMat);
    log.position.set((i - 1) * 0.12, i === 1 ? 0.09 : 0.045, 0);
    timberMesh.add(log);
  }
  registerCollectible(
    'wreck_wood',
    'firewood',
    3,
    'Salvage Seasoned Deck Timber (x3)',
    new THREE.Vector3(1.22, deckY(1.22, -1.65) + 0.03, -1.65),
    timberMesh,
  );

  const getWalkableFloorY = (worldX: number, worldZ: number) =>
    computeShipwreckFloorY(worldX, worldZ, baseY);

  const resolveCollision = (worldX: number, worldZ: number, radius: number) =>
    resolveShipwreckHorizontalCollision(worldX, worldZ, radius);

  const isPlayerInsideWreck = (worldX: number, worldZ: number): boolean => {
    const { lx, lz } = worldToShipLocal(worldX, worldZ);
    return lx >= -2.15 && lx <= 2.1 && lz >= -6.2 && lz <= 4.9;
  };

  const update = (_dt: number, time: number, windStrength: number) => {
    // Animate tattered canvas sail billowing realistically in the coastal trade winds
    const pos = sailGeo.attributes.position as THREE.BufferAttribute;
    const amp = 0.08 + windStrength * 0.14;
    for (let i = 0; i < pos.count; i++) {
      const ox = sailOrigPos[i * 3];
      const oy = sailOrigPos[i * 3 + 1];
      const oz = sailOrigPos[i * 3 + 2];
      // Top edge (oy ~ +1.17) pinned tight to the wooden yardarm; lower torn hem flutters freely
      const freeFactor = Math.max(0, (1.175 - oy) / 2.35);
      const wave =
        Math.sin(time * (2.6 + windStrength * 2.2) + ox * 2.1 + oy * 1.4) * amp * freeFactor * freeFactor;
      pos.setXYZ(i, ox, oy, oz + wave);
    }
    pos.needsUpdate = true;

    // Gentle breeze sway on hanging rigging ropes
    for (let i = 0; i < riggingRopes.length; i++) {
      riggingRopes[i].rotation.z += Math.sin(time * 1.7 + i * 2.1) * 0.00025 * (0.6 + windStrength);
    }
  };

  return {
    group,
    worldPos,
    collectibles,
    getWalkableFloorY,
    resolveCollision,
    isPlayerInsideWreck,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(group);
    },
  };
}
