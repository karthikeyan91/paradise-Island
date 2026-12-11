import * as THREE from 'three';
import {
  HOUSE_CENTER,
  HOUSE_FLOOR_Y,
  HOUSE_HALF_D,
  HOUSE_HALF_W,
  groundHeightAt,
} from './terrainMath';
import type { TextureBundle } from './textures';
import type { HouseStateData } from './types';
import {
  HOUSE_ARCH,
  computeFoundationPiers,
  generateThatchRoofBundles,
  generateWallClapboardSpans,
  getHouseWallOpenings,
  type PlankSpan,
} from './house/houseArchitecture';
import {
  addTrackedBox,
  buildFrontDoor,
  buildHouseInteriorAndPatioProps,
  buildShutteredWindow,
  createThatchBundleGeometry,
  type HouseMaterialPalette,
} from './house/houseDetails';
import { createHouseTextureLibrary } from './house/houseTextures';

export interface WallCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isDoor?: boolean;
}

export interface HouseInteractable {
  id: string;
  type: 'door' | 'lamp' | 'bed' | 'storage' | 'chair' | 'radio';
  label: string;
  mesh: THREE.Object3D;
  worldPos: THREE.Vector3;
}

export interface HouseRig {
  group: THREE.Group;
  colliders: WallCollider[];
  interactables: HouseInteractable[];
  chairSeatPos: THREE.Vector3;
  chairLookDir: THREE.Vector3;
  patioChairSeatPos: THREE.Vector3;
  patioChairStandPos: THREE.Vector3;
  patioChairYaw: number;
  porchSleepPos: THREE.Vector3;
  radioWorldPos: THREE.Vector3;
  updateState: (
    state: HouseStateData,
    dt: number,
    isNight: boolean,
    radioPlaying?: boolean,
    isRaining?: boolean,
    daylightFactor?: number,
    timeOfDay?: number,
    solarPowerAvailable?: boolean,
  ) => void;
  dispose: () => void;
}

/**
 * Builds the upgraded handcrafted tropical wooden island home at HOUSE_CENTER:
 * - Terrain-grounded coral-stone masonry piers, heavy teak pilings, under-deck bracing, and contact shadow
 * - Individual 3D instanced interior acacia floor planks & weathered exterior porch deck planks
 * - True 0.24m thick framed timber walls with exterior lapped cedar clapboard planks, interior tongue-and-groove boards, corner posts, studs, and diagonal knee braces
 * - Multi-course overlapping sculpted 3D palm-leaf thatch roof over exposed cathedral rafters, king-post trusses, purlins, bamboo battens, and lashed bamboo ridge cap
 * - Handcrafted multi-panel hinged door (iron strap hinges, brass levers, mullioned upper glass) & 5 deeply recessed shuttered windows
 * - Cozy, believable tropical interior & front patio Tamil radio
 */
export function buildCosyWoodenHouse(
  scene: THREE.Scene,
  textures: TextureBundle,
  isSoftwareGl: boolean,
): HouseRig {
  const group = new THREE.Group();
  group.position.set(HOUSE_CENTER.x, HOUSE_FLOOR_Y, HOUSE_CENTER.z);
  scene.add(group);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Dedicated high-resolution procedural PBR wood, thatch, stone & woven textures
  const houseTex = createHouseTextureLibrary(isSoftwareGl ? 2 : 6);
  disposables.push(houseTex);

  // Calibrated PBR Material Palette (matte natural wood/thatch/stone; zero plastic sheen)
  const mats: HouseMaterialPalette = {
    cedarWall: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: houseTex.cedarSiding.albedo,
        normalMap: houseTex.cedarSiding.normal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: houseTex.cedarSiding.roughness,
        roughness: 0.92,
        metalness: 0.02,
        envMapIntensity: 0.22,
      }),
    ),
    cedarInterior: track(
      new THREE.MeshStandardMaterial({
        color: 0xe8d0b3,
        map: houseTex.cedarSiding.albedo,
        normalMap: houseTex.cedarSiding.normal,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: houseTex.cedarSiding.roughness,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.24,
      }),
    ),
    teakTimber: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: houseTex.teakTimber.albedo,
        normalMap: houseTex.teakTimber.normal,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: houseTex.teakTimber.roughness,
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: 0.22,
      }),
    ),
    shutterWood: track(
      new THREE.MeshStandardMaterial({
        color: 0xb88b5e,
        map: houseTex.teakTimber.albedo,
        normalMap: houseTex.teakTimber.normal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.25,
      }),
    ),
    floorWood: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: houseTex.floorPlanks.albedo,
        normalMap: houseTex.floorPlanks.normal,
        normalScale: new THREE.Vector2(0.72, 0.72),
        roughnessMap: houseTex.floorPlanks.roughness,
        roughness: 0.78,
        metalness: 0.03,
        envMapIntensity: 0.28,
      }),
    ),
    porchDeckWood: track(
      new THREE.MeshStandardMaterial({
        color: 0xdcc4a8,
        map: houseTex.cedarSiding.albedo,
        normalMap: houseTex.cedarSiding.normal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: houseTex.cedarSiding.roughness,
        roughness: 0.93,
        metalness: 0.02,
        envMapIntensity: 0.2,
      }),
    ),
    thatch: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: houseTex.palmThatch.albedo,
        normalMap: houseTex.palmThatch.normal,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: houseTex.palmThatch.roughness,
        roughness: 0.97,
        metalness: 0.0,
        envMapIntensity: 0.16,
      }),
    ),
    thatchUnder: track(
      new THREE.MeshStandardMaterial({
        color: 0x6e5534,
        map: houseTex.palmThatch.albedo,
        normalMap: houseTex.palmThatch.normal,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.14,
      }),
    ),
    bamboo: track(
      new THREE.MeshStandardMaterial({
        color: 0xc2a062,
        normalMap: houseTex.teakTimber.normal,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.72,
        metalness: 0.02,
        envMapIntensity: 0.28,
      }),
    ),
    rattanTie: track(
      new THREE.MeshStandardMaterial({
        color: 0x3b2a19,
        roughness: 0.94,
        metalness: 0.0,
      }),
    ),
    coralStone: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: houseTex.coralStone.albedo,
        normalMap: houseTex.coralStone.normal,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: houseTex.coralStone.roughness,
        roughness: 0.94,
        metalness: 0.02,
        envMapIntensity: 0.18,
      }),
    ),
    glass: track(
      new THREE.MeshPhysicalMaterial({
        color: 0xdaf0f7,
        roughness: 0.07,
        metalness: 0.04,
        transparent: true,
        opacity: isSoftwareGl ? 0.28 : 0.22,
        depthWrite: false,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        side: THREE.DoubleSide,
      }),
    ),
    iron: track(
      new THREE.MeshStandardMaterial({
        color: 0x2b2f33,
        roughness: 0.48,
        metalness: 0.82,
        envMapIntensity: 0.65,
      }),
    ),
    brass: track(
      new THREE.MeshStandardMaterial({
        color: 0xc79a44,
        roughness: 0.32,
        metalness: 0.84,
        envMapIntensity: 0.8,
      }),
    ),
    quilt: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.quiltAlbedo,
        roughness: 0.9,
        metalness: 0.0,
      }),
    ),
    linen: track(
      new THREE.MeshStandardMaterial({
        color: 0xf1e8d9,
        roughness: 0.88,
        metalness: 0.0,
      }),
    ),
    wovenMat: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: houseTex.wovenMat,
        roughness: 0.92,
        metalness: 0.0,
      }),
    ),
    clay: track(
      new THREE.MeshStandardMaterial({
        color: 0xa45d3f,
        roughness: 0.78,
        metalness: 0.04,
      }),
    ),
    interiorLampGlass: track(
      new THREE.MeshStandardMaterial({
        color: 0xffe4aa,
        emissive: 0xffa73d,
        emissiveIntensity: 1.4,
        roughness: 0.24,
      }),
    ),
    porchLampGlass: track(
      new THREE.MeshStandardMaterial({
        color: 0xffe5ae,
        emissive: 0xffa438,
        emissiveIntensity: 1.35,
        roughness: 0.24,
      }),
    ),
    radioCabinet: track(
      new THREE.MeshStandardMaterial({
        color: 0x62391f,
        map: houseTex.teakTimber.albedo,
        normalMap: houseTex.teakTimber.normal,
        roughness: 0.56,
        metalness: 0.04,
        envMapIntensity: 0.32,
      }),
    ),
    radioGrille: track(
      new THREE.MeshStandardMaterial({
        color: 0xdccaa6,
        roughness: 0.92,
        envMapIntensity: 0.2,
      }),
    ),
    radioDialGlow: track(
      new THREE.MeshStandardMaterial({
        color: 0xf4d28b,
        emissive: new THREE.Color(0xffaa38),
        emissiveIntensity: 0.12,
        roughness: 0.3,
      }),
    ),
    radioChrome: track(
      new THREE.MeshStandardMaterial({
        color: 0xc2cbd1,
        roughness: 0.24,
        metalness: 0.88,
      }),
    ),
  };

  const W = HOUSE_ARCH.width; // 8.4m
  const D = HOUSE_ARCH.depth; // 6.8m
  const wallH = HOUSE_ARCH.wallH; // 3.28m
  const wallT = HOUSE_ARCH.wallThickness; // 0.24m
  const porchDepth = HOUSE_ARCH.porchDepth; // 2.4m

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    parent: THREE.Object3D = group,
    castShadow = true,
  ) => addTrackedBox(track, w, h, d, x, y, z, mat, parent, castShadow, true);

  // Reusable helpers for InstancedMesh matrix construction
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // ============================================================================
  // 1. GROUND CONTACT, CORAL-STONE PIERS, STILTS, RIM JOISTS & UNDER-DECK BRACING
  // ============================================================================
  // Soft ground contact shadow hugging terrain beneath the cabin footprint
  const baseTerrainY = groundHeightAt(HOUSE_CENTER.x, HOUSE_CENTER.z + 1.0) - HOUSE_FLOOR_Y;
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: houseTex.foundationShadow,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const contactShadowPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(W + 3.4, D + porchDepth + 3.6)),
    shadowMat,
  );
  contactShadowPlane.rotation.x = -Math.PI / 2;
  contactShadowPlane.position.set(0, baseTerrainY + 0.04, porchDepth * 0.5);
  contactShadowPlane.renderOrder = 1;
  group.add(contactShadowPlane);

  // Terrain-grounded coral-stone masonry footings + heavy teak stilts
  const piers = computeFoundationPiers();
  for (const pier of piers) {
    const stoneH = Math.max(0.45, pier.pierTopY - pier.pierBottomY);
    const stoneY = pier.pierBottomY + stoneH * 0.5;
    // Slightly tapered stone base pier
    addBox(pier.pierWidth, stoneH, pier.pierWidth, pier.localX, stoneY, pier.localZ, mats.coralStone);
    // Stone cap collar slab
    addBox(
      pier.pierWidth + 0.06,
      0.08,
      pier.pierWidth + 0.06,
      pier.localX,
      pier.pierTopY + 0.02,
      pier.localZ,
      mats.coralStone,
    );

    // Timber piling rising from stone pier top up to the under-floor bearer beam (y = -0.18)
    const postTop = -0.16;
    const postH = Math.max(0.18, postTop - pier.pierTopY);
    addBox(0.24, postH, 0.24, pier.localX, pier.pierTopY + postH * 0.5, pier.localZ, mats.teakTimber);
  }

  // Heavy perimeter bearer & floor rim joists (forming a solid visual deck edge with zero hollow gaps)
  const deckMinZ = -HOUSE_HALF_D - 0.1;
  const deckMaxZ = HOUSE_HALF_D + porchDepth + 0.06;
  const fullDeckD = deckMaxZ - deckMinZ;
  const fullDeckMidZ = (deckMinZ + deckMaxZ) * 0.5;
  // Sub-floor dark under-sheathing so plank gaps read as rich crisp shadow lines rather than sky
  addBox(W + 0.08, 0.14, fullDeckD - 0.08, 0, -0.135, fullDeckMidZ, mats.teakTimber);
  // Heavy outer rim joists on all 4 sides
  addBox(W + 0.34, 0.24, 0.14, 0, -0.15, deckMinZ, mats.teakTimber);
  addBox(W + 0.34, 0.24, 0.14, 0, -0.15, deckMaxZ, mats.teakTimber);
  addBox(0.14, 0.24, fullDeckD + 0.1, -HOUSE_HALF_W - 0.12, -0.15, fullDeckMidZ, mats.teakTimber);
  addBox(0.14, 0.24, fullDeckD + 0.1, HOUSE_HALF_W + 0.12, -0.15, fullDeckMidZ, mats.teakTimber);
  // Exposed cross-joist beam ends under porch overhang
  for (let jx = -3.6; jx <= 3.65; jx += 1.2) {
    addBox(0.14, 0.18, fullDeckD + 0.24, jx, -0.22, fullDeckMidZ, mats.teakTimber, group, false);
  }

  // Properly anchored under-deck horizontal skirt beam & short knee braces connecting porch stilts cleanly to rim joist
  const porchZ = HOUSE_HALF_D + porchDepth - 0.22;
  for (const [xLeft, xRight] of [
    [-HOUSE_HALF_W + 0.22, -1.25],
    [1.25, HOUSE_HALF_W - 0.22],
  ]) {
    const span = xRight - xLeft;
    const midX = (xLeft + xRight) * 0.5;
    // Recessed horizontal tie girder running squarely between the two vertical pilings
    addBox(span, 0.11, 0.11, midX, -0.34, porchZ, mats.teakTimber, group, false);
    // Two tight 45-deg timber knee braces anchored firmly into both post and rim joist
    for (const [px, dir] of [
      [xLeft, 1],
      [xRight, -1],
    ] as [number, number][]) {
      const kb = addBox(0.42, 0.085, 0.085, px + dir * 0.18, -0.32, porchZ, mats.teakTimber, group, false);
      kb.rotation.z = dir * Math.PI * 0.25;
    }
  }

  // ============================================================================
  // 2. INDIVIDUAL 3D INTERIOR FLOOR PLANKS & FRONT PORCH DECK PLANKS (Instanced)
  // ============================================================================
  // A. Interior wide acacia tongue-and-groove floor planks (running East-West along X)
  const floorRows = 24;
  const floorPlankD = (D + 0.04) / floorRows;
  const floorGeo = track(new THREE.BoxGeometry(1, 0.055, floorPlankD - 0.008));
  const interiorFloorMesh = new THREE.InstancedMesh(floorGeo, mats.floorWood, floorRows * 2);
  interiorFloorMesh.receiveShadow = true;
  interiorFloorMesh.castShadow = false;
  let fIdx = 0;
  for (let r = 0; r < floorRows; r++) {
    const pz = -HOUSE_HALF_D + (r + 0.5) * floorPlankD;
    const splitFrac = 0.28 + ((r * 37) % 100) / 100 * 0.44;
    const splitX = -HOUSE_HALF_W + splitFrac * W;
    const segs: [number, number][] = [
      [-HOUSE_HALF_W, splitX - 0.004],
      [splitX + 0.004, HOUSE_HALF_W],
    ];
    for (let s = 0; s < 2; s++) {
      const [x0, x1] = segs[s];
      const len = x1 - x0;
      const jitterY = (((r * 13 + s * 7) % 11) - 5) * 0.0007;
      dummy.position.set((x0 + x1) * 0.5, -0.0275 + jitterY, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(len, 1, 1);
      dummy.updateMatrix();
      interiorFloorMesh.setMatrixAt(fIdx, dummy.matrix);
      const shade = 0.88 + (((r * 29 + s * 17) % 19) / 19) * 0.22;
      tmpColor.setRGB(shade, shade * 0.985, shade * 0.96);
      interiorFloorMesh.setColorAt(fIdx, tmpColor);
      fIdx++;
    }
  }
  interiorFloorMesh.instanceMatrix.needsUpdate = true;
  if (interiorFloorMesh.instanceColor) interiorFloorMesh.instanceColor.needsUpdate = true;
  interiorFloorMesh.computeBoundingSphere();
  group.add(interiorFloorMesh);

  // B. Weathered front porch deck planks (running East-West along X with crisp drainage gaps)
  const porchRows = 12;
  const porchPlankD = porchDepth / porchRows;
  const porchPlankGeo = track(new THREE.BoxGeometry(1, 0.055, porchPlankD - 0.014));
  const porchDeckMesh = new THREE.InstancedMesh(porchPlankGeo, mats.porchDeckWood, porchRows * 2);
  porchDeckMesh.receiveShadow = true;
  porchDeckMesh.castShadow = true;
  let pIdx = 0;
  for (let r = 0; r < porchRows; r++) {
    const pz = HOUSE_HALF_D + 0.04 + (r + 0.5) * porchPlankD;
    const splitFrac = 0.24 + ((r * 53 + 11) % 100) / 100 * 0.52;
    const splitX = -HOUSE_HALF_W + splitFrac * W;
    const segs: [number, number][] = [
      [-HOUSE_HALF_W - 0.06, splitX - 0.005],
      [splitX + 0.005, HOUSE_HALF_W + 0.06],
    ];
    for (let s = 0; s < 2; s++) {
      const [x0, x1] = segs[s];
      const len = x1 - x0;
      const jitterY = (((r * 17 + s * 9) % 9) - 4) * 0.0012;
      dummy.position.set((x0 + x1) * 0.5, -0.032 + jitterY, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(len, 1, 1);
      dummy.updateMatrix();
      porchDeckMesh.setMatrixAt(pIdx, dummy.matrix);
      const shade = 0.84 + (((r * 23 + s * 31) % 21) / 21) * 0.26;
      tmpColor.setRGB(shade, shade * 0.99, shade * 0.97);
      porchDeckMesh.setColorAt(pIdx, tmpColor);
      pIdx++;
    }
  }
  porchDeckMesh.instanceMatrix.needsUpdate = true;
  if (porchDeckMesh.instanceColor) porchDeckMesh.instanceColor.needsUpdate = true;
  porchDeckMesh.computeBoundingSphere();
  group.add(porchDeckMesh);

  // ============================================================================
  // 3. HANDCRAFTED ENTRANCE STEPS, PORCH POSTS, KNEE BRACES & RAILINGS
  // ============================================================================
  // Solid open-stringer wooden entrance steps resting on coral-stone base blocks
  const stepZ0 = HOUSE_HALF_D + porchDepth + 0.24;
  for (let i = 0; i < 3; i++) {
    const sy = -0.22 - i * 0.2;
    const sz = stepZ0 + i * 0.43;
    // Double-board wooden step tread
    addBox(2.44, 0.075, 0.19, 0, sy, sz - 0.105, mats.porchDeckWood);
    addBox(2.44, 0.075, 0.19, 0, sy, sz + 0.105, mats.porchDeckWood);
    // Recessed riser kickboard
    addBox(2.26, 0.16, 0.05, 0, sy - 0.1, sz - 0.17, mats.teakTimber, group, false);
  }
  // Angled side stringer beams & stone landing blocks beneath bottom step
  for (const sx of [-1.14, 1.14]) {
    const stringer = addBox(0.11, 0.22, 1.68, sx, -0.44, stepZ0 + 0.42, mats.teakTimber);
    stringer.rotation.x = 0.43;
    // Ground-anchored stone step footing
    const stY = groundHeightAt(HOUSE_CENTER.x + sx, HOUSE_CENTER.z + stepZ0 + 0.92) - HOUSE_FLOOR_Y;
    addBox(0.32, 0.45, 0.42, sx, stY - 0.08, stepZ0 + 0.92, mats.coralStone);
  }
  // Low stone stepping slab at base of stairs
  const footGroundY = groundHeightAt(HOUSE_CENTER.x, HOUSE_CENTER.z + stepZ0 + 1.32) - HOUSE_FLOOR_Y;
  addBox(2.3, 0.16, 0.56, 0, footGroundY - 0.02, stepZ0 + 1.32, mats.coralStone);

  // Porch structural columns with chamfered base collars, top beam & diagonal knee braces!
  const postXs = [-HOUSE_HALF_W + 0.2, -1.25, 1.25, HOUSE_HALF_W - 0.2];
  for (const px of postXs) {
    addBox(0.20, wallH + 0.06, 0.20, px, wallH * 0.5, porchZ, mats.teakTimber);
    // Base collar plinth & top capital collar
    addBox(0.25, 0.12, 0.25, px, 0.06, porchZ, mats.teakTimber, group, false);
    addBox(0.25, 0.11, 0.25, px, wallH - 0.08, porchZ, mats.teakTimber, group, false);
    // Forged iron post base strap
    addBox(0.26, 0.06, 0.26, px, 0.02, porchZ, mats.iron, group, false);
  }
  // Heavy front porch eaves header beam running across all 4 posts
  addBox(W + 0.65, 0.24, 0.24, 0, wallH + 0.06, porchZ, mats.teakTimber);

  // Diagonal timber knee braces at tops of porch columns (signature tropical architecture detail!)
  const bracePairs: [number, number][] = [
    [-HOUSE_HALF_W + 0.2, 1],
    [-1.25, -1],
    [-1.25, 1],
    [1.25, -1],
    [1.25, 1],
    [HOUSE_HALF_W - 0.2, -1],
  ];
  for (const [px, dir] of bracePairs) {
    const kb = addBox(0.72, 0.11, 0.11, px + dir * 0.28, wallH - 0.24, porchZ, mats.teakTimber, group, false);
    kb.rotation.z = dir * Math.PI * 0.25;
  }
  // Side knee braces connecting outer porch columns back to cabin front corners
  for (const sx of [-HOUSE_HALF_W + 0.2, HOUSE_HALF_W - 0.2]) {
    addBox(0.18, 0.20, porchDepth, sx, wallH + 0.04, HOUSE_HALF_D + porchDepth * 0.5, mats.teakTimber);
    const skb = addBox(0.11, 0.11, 0.72, sx, wallH - 0.24, porchZ - 0.28, mats.teakTimber, group, false);
    skb.rotation.x = Math.PI * 0.25;
  }

  // Porch mortised top & bottom rails + chamfered balusters
  addBox(2.82, 0.095, 0.14, -2.65, 0.96, porchZ, mats.teakTimber);
  addBox(2.82, 0.095, 0.14, 2.65, 0.96, porchZ, mats.teakTimber);
  addBox(2.74, 0.075, 0.09, -2.65, 0.14, porchZ, mats.teakTimber, group, false);
  addBox(2.74, 0.075, 0.09, 2.65, 0.14, porchZ, mats.teakTimber, group, false);
  // Side rails
  for (const sx of [-HOUSE_HALF_W + 0.2, HOUSE_HALF_W - 0.2]) {
    addBox(0.14, 0.095, porchDepth - 0.24, sx, 0.96, HOUSE_HALF_D + porchDepth * 0.5, mats.teakTimber);
    addBox(0.09, 0.075, porchDepth - 0.28, sx, 0.14, HOUSE_HALF_D + porchDepth * 0.5, mats.teakTimber, group, false);
    for (let bz = HOUSE_HALF_D + 0.35; bz <= porchZ - 0.32; bz += 0.36) {
      addBox(0.055, 0.78, 0.055, sx, 0.55, bz, mats.shutterWood, group, false);
    }
  }
  for (let bx = -3.72; bx <= -1.56; bx += 0.36) {
    const b1 = addBox(0.055, 0.78, 0.055, bx, 0.55, porchZ, mats.shutterWood, group, false);
    b1.rotation.z = Math.sin(bx * 7.3) * 0.014;
    const b2 = addBox(0.055, 0.78, 0.055, -bx, 0.55, porchZ, mats.shutterWood, group, false);
    b2.rotation.z = Math.cos(bx * 6.1) * 0.014;
  }

  // ============================================================================
  // 4. TRUE THICK FRAMED TIMBER WALLS + INSTANCED EXTERIOR CLAPBOARDS & INTERIOR BOARDS
  // ============================================================================
  const openings = getHouseWallOpenings();

  // Heavy corner structural columns (0.28m) with forged iron corner tie plates
  for (const cx of [-HOUSE_HALF_W, HOUSE_HALF_W]) {
    for (const cz of [-HOUSE_HALF_D, HOUSE_HALF_D]) {
      addBox(0.28, wallH + 0.18, 0.28, cx, wallH * 0.5 + 0.04, cz, mats.teakTimber);
      addBox(0.30, 0.10, 0.30, cx, 0.12, cz, mats.iron, group, false);
      addBox(0.30, 0.10, 0.30, cx, wallH - 0.06, cz, mats.iron, group, false);
    }
  }
  // Base sill plates & heavy top wall plates along all 4 walls (structural frame!)
  for (const plateY of [0.06, wallH - 0.04]) {
    addBox(W + 0.18, 0.14, wallT + 0.04, 0, plateY, -HOUSE_HALF_D, mats.teakTimber);
    addBox(0.14 + wallT * 0.4, 0.14, D + 0.18, -HOUSE_HALF_W, plateY, 0, mats.teakTimber);
    addBox(0.14 + wallT * 0.4, 0.14, D + 0.18, HOUSE_HALF_W, plateY, 0, mats.teakTimber);
  }
  // Front top plate continuous; front base sill split cleanly around the center doorway
  addBox(W + 0.18, 0.14, wallT + 0.04, 0, wallH - 0.04, HOUSE_HALF_D, mats.teakTimber);
  addBox(3.45, 0.14, wallT + 0.04, -2.52, 0.06, HOUSE_HALF_D, mats.teakTimber);
  addBox(3.45, 0.14, wallT + 0.04, 2.52, 0.06, HOUSE_HALF_D, mats.teakTimber);

  // Visible interior structural timber studs & corner diagonal braces
  const interiorStudCoords: [number, number, number][] = [
    [-2.5, -HOUSE_HALF_D + 0.08, 0],
    [2.5, -HOUSE_HALF_D + 0.08, 0],
    [-1.4, -HOUSE_HALF_D + 0.08, 0],
    [1.4, -HOUSE_HALF_D + 0.08, 0],
    [-HOUSE_HALF_W + 0.08, -1.65, Math.PI / 2],
    [-HOUSE_HALF_W + 0.08, 1.65, Math.PI / 2],
    [HOUSE_HALF_W - 0.08, -1.65, Math.PI / 2],
    [HOUSE_HALF_W - 0.08, 1.65, Math.PI / 2],
  ];
  for (const [sx, sz, rot] of interiorStudCoords) {
    const stud = addBox(0.12, wallH - 0.14, 0.12, sx, wallH * 0.5, sz, mats.teakTimber, group, false);
    stud.rotation.y = rot;
  }

  // Generate all individual clapboard spans across all 4 walls
  interface WallPlankInstance {
    pos: THREE.Vector3;
    rot: THREE.Euler;
    scale: THREE.Vector3;
    tone: number;
  }
  const exteriorPlanks: WallPlankInstance[] = [];
  const interiorPlanks: WallPlankInstance[] = [];

  const pushWallPlanks = (
    spans: PlankSpan[],
    wallFaceFn: (u: number, y: number, offsetOut: number) => THREE.Vector3,
    baseRotY: number,
    outSign: 1 | -1,
  ) => {
    for (const sp of spans) {
      // Exterior beveled horizontal clapboard plank (YXZ order: face wall via Y first, then pitch around local X!)
      exteriorPlanks.push({
        pos: wallFaceFn(sp.u, sp.y, wallT * 0.5 - 0.01),
        rot: new THREE.Euler(outSign * sp.tilt, baseRotY, 0, 'YXZ'),
        scale: new THREE.Vector3(sp.length, sp.height, sp.thickness),
        tone: sp.tone,
      });
      // Interior warm flat horizontal shiplap plank
      interiorPlanks.push({
        pos: wallFaceFn(sp.u, sp.y, -(wallT * 0.5 - 0.035)),
        rot: new THREE.Euler(0, baseRotY, 0, 'YXZ'),
        scale: new THREE.Vector3(sp.length, sp.height * 0.95, 0.042),
        tone: 0.92 + (sp.tone - 0.86) * 0.55,
      });
    }
  };

  // Front wall (+Z = HOUSE_HALF_D, outward = +Z)
  pushWallPlanks(
    generateWallClapboardSpans(W - 0.18, wallH - 0.12, openings.front, 101),
    (u, y, out) => new THREE.Vector3(u, y + 0.06, HOUSE_HALF_D + out),
    0,
    1,
  );
  // Back wall (-Z = -HOUSE_HALF_D, outward = -Z)
  pushWallPlanks(
    generateWallClapboardSpans(W - 0.18, wallH - 0.12, openings.back, 211),
    (u, y, out) => new THREE.Vector3(u, y + 0.06, -HOUSE_HALF_D - out),
    Math.PI,
    1,
  );
  // Left wall (-X = -HOUSE_HALF_W, outward = -X)
  pushWallPlanks(
    generateWallClapboardSpans(D - 0.18, wallH - 0.12, openings.left, 317),
    (u, y, out) => new THREE.Vector3(-HOUSE_HALF_W - out, y + 0.06, u),
    -Math.PI / 2,
    1,
  );
  // Right wall (+X = HOUSE_HALF_W, outward = +X)
  pushWallPlanks(
    generateWallClapboardSpans(D - 0.18, wallH - 0.12, openings.right, 431),
    (u, y, out) => new THREE.Vector3(HOUSE_HALF_W + out, y + 0.06, u),
    Math.PI / 2,
    1,
  );

  // Also add dark structural wall-core backing strips between exterior & interior planks
  // (ensuring zero daylight slivers leak between clapboard shadow seams while keeping real depth!)
  const addWallCore = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    addBox(w, h, d, x, y, z, mats.teakTimber, group, false);
  // Front wall core around door & 2 windows
  addWallCore(3.38, 0.98, 0.12, -2.5, 0.50, HOUSE_HALF_D);
  addWallCore(3.38, 0.92, 0.12, -2.5, 2.80, HOUSE_HALF_D);
  addWallCore(0.74, 1.38, 0.12, -3.82, 1.66, HOUSE_HALF_D);
  addWallCore(0.74, 1.38, 0.12, -1.16, 1.66, HOUSE_HALF_D);
  addWallCore(3.38, 0.98, 0.12, 2.5, 0.50, HOUSE_HALF_D);
  addWallCore(3.38, 0.92, 0.12, 2.5, 2.80, HOUSE_HALF_D);
  addWallCore(0.74, 1.38, 0.12, 3.82, 1.66, HOUSE_HALF_D);
  addWallCore(0.74, 1.38, 0.12, 1.16, 1.66, HOUSE_HALF_D);
  addWallCore(1.66, wallH - HOUSE_ARCH.doorHeight, 0.12, 0, HOUSE_ARCH.doorHeight + (wallH - HOUSE_ARCH.doorHeight) * 0.5, HOUSE_HALF_D);
  // Back wall core
  addWallCore(W - 0.14, 1.04, 0.12, 0, 0.52, -HOUSE_HALF_D);
  addWallCore(W - 0.14, 0.92, 0.12, 0, 2.82, -HOUSE_HALF_D);
  addWallCore(3.04, 1.36, 0.12, -2.65, 1.70, -HOUSE_HALF_D);
  addWallCore(3.04, 1.36, 0.12, 2.65, 1.70, -HOUSE_HALF_D);
  // Left & Right wall cores
  for (const sx of [-HOUSE_HALF_W, HOUSE_HALF_W]) {
    addWallCore(0.12, 0.99, D - 0.14, sx, 0.495, 0);
    addWallCore(0.12, 0.94, D - 0.14, sx, 2.81, 0);
    addWallCore(0.12, 1.38, 2.42, sx, 1.66, -2.18);
    addWallCore(0.12, 1.38, 2.42, sx, 1.66, 2.18);
  }

  // Interior timber floor baseboard trim connecting plank floor neatly to walls
  addBox(W - 0.16, 0.11, 0.045, 0, 0.055, -HOUSE_HALF_D + wallT * 0.5, mats.teakTimber, group, false);
  addBox(0.045, 0.11, D - 0.16, -HOUSE_HALF_W + wallT * 0.5, 0.055, 0, mats.teakTimber, group, false);
  addBox(0.045, 0.11, D - 0.16, HOUSE_HALF_W - wallT * 0.5, 0.055, 0, mats.teakTimber, group, false);

  // Flush Mitered Front & Rear Triangular Cedar Gables + Framed Tropical Louvered Attic Vents (zero stair-stepping!)
  const roofRise = HOUSE_ARCH.roofRise;
  const gableHalfW = HOUSE_HALF_W + 0.04;
  const gablePeakH = roofRise - 0.04;
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-gableHalfW, 0);
  gableShape.lineTo(gableHalfW, 0);
  gableShape.lineTo(0, gablePeakH);
  gableShape.closePath();

  const gableExtrudeGeo = track(
    new THREE.ExtrudeGeometry(gableShape, { depth: 0.18, bevelEnabled: false }),
  );
  // Normalize UVs on extruded gable faces so horizontal cedar plank lines align with lower wall siding
  const gUv = gableExtrudeGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < gUv.count; i++) {
    gUv.setXY(i, gUv.getX(i) * 0.34, gUv.getY(i) * 0.62);
  }
  gUv.needsUpdate = true;

  for (const gz of [HOUSE_HALF_D, -HOUSE_HALF_D]) {
    const outDir = gz > 0 ? 1 : -1;
    const gableMesh = new THREE.Mesh(gableExtrudeGeo, mats.cedarWall);
    gableMesh.position.set(0, wallH - 0.02, gz - 0.09);
    gableMesh.castShadow = true;
    gableMesh.receiveShadow = true;
    group.add(gableMesh);

    // Mitered diagonal teak gable rafters framing the triangle cleanly on both exterior & interior
    const diagLen = Math.hypot(gableHalfW, gablePeakH);
    const diagAngle = Math.atan2(gablePeakH, gableHalfW);
    for (const side of [-1, 1] as const) {
      const midX = side * gableHalfW * 0.5;
      const midY = wallH - 0.02 + gablePeakH * 0.5;
      const beam = addBox(diagLen + 0.12, 0.15, 0.24, midX, midY, gz, mats.teakTimber, group, false);
      beam.rotation.z = -side * diagAngle;
    }

    // Framed triangular tropical louvered attic vent near gable peak
    const ventBaseY = wallH + 1.05;
    const ventW = 1.24;
    const ventH = 0.64;
    const vSideLen = Math.hypot(ventW * 0.5, ventH);
    const vAngle = Math.atan2(ventH, ventW * 0.5);
    // Dark recessed vent cavity backing + 4 angled louvers + crisp triangular teak frame
    const ventBackShape = new THREE.Shape();
    ventBackShape.moveTo(-ventW * 0.48, 0);
    ventBackShape.lineTo(ventW * 0.48, 0);
    ventBackShape.lineTo(0, ventH * 0.94);
    ventBackShape.closePath();
    const ventBack = new THREE.Mesh(track(new THREE.ShapeGeometry(ventBackShape)), mats.rattanTie);
    ventBack.position.set(0, ventBaseY, gz + outDir * 0.105);
    if (outDir < 0) ventBack.rotation.y = Math.PI;
    group.add(ventBack);

    addBox(ventW + 0.12, 0.075, 0.12, 0, ventBaseY, gz + outDir * 0.09, mats.teakTimber, group, false);
    for (const s of [-1, 1] as const) {
      const vt = addBox(vSideLen + 0.08, 0.075, 0.12, s * ventW * 0.25, ventBaseY + ventH * 0.5, gz + outDir * 0.09, mats.teakTimber, group, false);
      vt.rotation.z = -s * vAngle;
    }
    for (let li = 0; li < 4; li++) {
      const t = (li + 0.7) / 4.4;
      const ly = ventBaseY + t * ventH * 0.85;
      const lw = ventW * (1 - t) * 0.92;
      const slat = addBox(lw, 0.032, 0.07, 0, ly, gz + outDir * 0.12, mats.shutterWood, group, false);
      slat.rotation.x = outDir * 0.48;
    }
  }

  // Instantiate all exterior clapboard planks & interior wall planks in 2 ultra-fast InstancedMeshes!
  const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
  const extPlankMesh = new THREE.InstancedMesh(unitBox, mats.cedarWall, exteriorPlanks.length);
  extPlankMesh.castShadow = true;
  extPlankMesh.receiveShadow = true;
  exteriorPlanks.forEach((p, i) => {
    dummy.position.copy(p.pos);
    dummy.rotation.copy(p.rot);
    dummy.scale.copy(p.scale);
    dummy.updateMatrix();
    extPlankMesh.setMatrixAt(i, dummy.matrix);
    tmpColor.setRGB(p.tone, p.tone * 0.99, p.tone * 0.975);
    extPlankMesh.setColorAt(i, tmpColor);
  });
  extPlankMesh.instanceMatrix.needsUpdate = true;
  if (extPlankMesh.instanceColor) extPlankMesh.instanceColor.needsUpdate = true;
  extPlankMesh.computeBoundingSphere();
  group.add(extPlankMesh);

  const intPlankMesh = new THREE.InstancedMesh(unitBox, mats.cedarInterior, interiorPlanks.length);
  intPlankMesh.castShadow = false;
  intPlankMesh.receiveShadow = true;
  interiorPlanks.forEach((p, i) => {
    dummy.position.copy(p.pos);
    dummy.rotation.copy(p.rot);
    dummy.scale.copy(p.scale);
    dummy.updateMatrix();
    intPlankMesh.setMatrixAt(i, dummy.matrix);
    tmpColor.setRGB(p.tone, p.tone * 0.985, p.tone * 0.96);
    intPlankMesh.setColorAt(i, tmpColor);
  });
  intPlankMesh.instanceMatrix.needsUpdate = true;
  if (intPlankMesh.instanceColor) intPlankMesh.instanceColor.needsUpdate = true;
  intPlankMesh.computeBoundingSphere();
  group.add(intPlankMesh);

  // ============================================================================
  // 5. FIVE DEEPLY RECESSED SHUTTERED WINDOWS & MULTI-PANEL HINGED FRONT DOOR
  // ============================================================================
  // Front panoramic ocean windows (left & right of doorway)
  buildShutteredWindow(track, mats, group, {
    x: -2.5,
    y: 1.66,
    z: HOUSE_HALF_D,
    width: 1.84,
    height: 1.34,
    rotY: 0,
    outwardSign: 1,
    shutterSpread: 0.4,
  });
  buildShutteredWindow(track, mats, group, {
    x: 2.5,
    y: 1.66,
    z: HOUSE_HALF_D,
    width: 1.84,
    height: 1.34,
    rotY: 0,
    outwardSign: 1,
    shutterSpread: -0.35,
  });
  // Back mountain-view window (-Z outward)
  buildShutteredWindow(track, mats, group, {
    x: 0,
    y: 1.70,
    z: -HOUSE_HALF_D,
    width: 2.2,
    height: 1.3,
    rotY: Math.PI,
    outwardSign: 1,
    shutterSpread: 0.25,
  });
  // Left sunset-beach window (-X outward)
  buildShutteredWindow(track, mats, group, {
    x: -HOUSE_HALF_W,
    y: 1.66,
    z: 0,
    width: 1.9,
    height: 1.34,
    rotY: -Math.PI / 2,
    outwardSign: 1,
    shutterSpread: -0.2,
  });
  // Right lagoon-view window (+X outward)
  buildShutteredWindow(track, mats, group, {
    x: HOUSE_HALF_W,
    y: 1.66,
    z: 0,
    width: 1.9,
    height: 1.34,
    rotY: Math.PI / 2,
    outwardSign: 1,
    shutterSpread: 0.3,
  });

  // Handcrafted Multi-Panel Hinged Front Door
  const { doorPivot, doorInteractMesh } = buildFrontDoor(track, mats, group, HOUSE_HALF_D);

  // ============================================================================
  // 6. EXPOSED CATHEDRAL ROOF STRUCTURE & MULTI-COURSE OVERLAPPING PALM-THATCH ROOF
  // ============================================================================
  const roofData = generateThatchRoofBundles();
  const { bundles, slopeLen, roofAngle, roofLenZ, roofCenterZ } = roofData;
  const ridgeY = wallH + roofRise;
  const roofMinZ = roofCenterZ - roofLenZ * 0.5;
  const roofMaxZ = roofCenterZ + roofLenZ * 0.5;

  // Heavy structural ridge beam running entire roof length (with carved overhanging tail ends)
  addBox(0.22, 0.28, roofLenZ + 0.28, 0, ridgeY - 0.14, roofCenterZ, mats.teakTimber);

  // Exposed interior king-post trusses (tie beam + king post + angled struts) across cabin & porch!
  const trussZs = [-2.2, 0.0, 2.2, HOUSE_HALF_D + porchDepth - 0.22];
  for (const tz of trussZs) {
    // Horizontal tie beam spanning between walls/porch headers
    addBox(W + 0.1, 0.17, 0.16, 0, wallH - 0.02, tz, mats.teakTimber);
    // Vertical king post connecting tie beam to ridge beam
    addBox(0.15, roofRise - 0.18, 0.14, 0, wallH + (roofRise - 0.18) * 0.5, tz, mats.teakTimber);
    // Two diagonal timber struts fanning out from king post base to mid-rafters
    for (const s of [-1, 1]) {
      const strut = addBox(1.85, 0.12, 0.11, s * 0.85, wallH + 0.58, tz, mats.teakTimber, group, false);
      strut.rotation.z = s * 0.54;
    }
  }

  // Exposed sloping rafters (11 pairs running from ridge beam out past eaves!)
  const rafterCount = 11;
  const rafterLen = slopeLen + 0.18;
  for (let i = 0; i < rafterCount; i++) {
    const rz = roofMinZ + 0.24 + (i / (rafterCount - 1)) * (roofLenZ - 0.48);
    for (const side of [-1, 1] as const) {
      const midDist = rafterLen * 0.48;
      const rx = side * Math.cos(roofAngle) * midDist;
      const ry = ridgeY - 0.14 - Math.sin(roofAngle) * midDist;
      const rafter = addBox(rafterLen, 0.14, 0.11, rx, ry, rz, mats.teakTimber, group, i % 2 === 0);
      rafter.rotation.z = -side * roofAngle;
    }
  }

  // Horizontal bamboo purlins / ceiling battens resting directly atop the rafters (visible from below!)
  const purlinCount = 7;
  for (const side of [-1, 1] as const) {
    for (let p = 0; p < purlinCount; p++) {
      const d = 0.45 + (p / (purlinCount - 1)) * (slopeLen - 0.52);
      const px = side * Math.cos(roofAngle) * d;
      const py = ridgeY - 0.02 - Math.sin(roofAngle) * d;
      const purlin = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.036, 0.038, roofLenZ + 0.14, 8)),
        mats.bamboo,
      );
      purlin.rotation.x = Math.PI / 2;
      purlin.position.set(px, py, roofCenterZ);
      group.add(purlin);
    }

    // Solid woven-reed sub-roof backing deck sandwiched between rafters and outer thatch courses
    // (guarantees waterproof interior ceiling with zero gaps while rafters & bamboo battens show underneath!)
    const subMid = slopeLen * 0.49;
    const sx = side * Math.cos(roofAngle) * subMid;
    const sy = ridgeY + 0.05 - Math.sin(roofAngle) * subMid;
    const subRoof = addBox(slopeLen + 0.06, 0.06, roofLenZ + 0.04, sx, sy, roofCenterZ, mats.thatchUnder, group, true);
    subRoof.rotation.z = -side * roofAngle;
  }

  // Carved wooden gable fascia / bargeboards framing front & rear roof edges cleanly
  for (const fz of [roofMinZ + 0.05, roofMaxZ - 0.05]) {
    for (const side of [-1, 1] as const) {
      const mid = slopeLen * 0.49;
      const fx = side * Math.cos(roofAngle) * mid;
      const fy = ridgeY - 0.06 - Math.sin(roofAngle) * mid;
      const fascia = addBox(slopeLen + 0.22, 0.22, 0.075, fx, fy, fz, mats.teakTimber, group, false);
      fascia.rotation.z = -side * roofAngle;
    }
  }

  // MULTI-COURSE OVERLAPPING SCULPTED 3D PALM-LEAF THATCH BUNDLES (InstancedMesh!)
  const thatchBundleGeo = track(createThatchBundleGeometry());
  const thatchMesh = new THREE.InstancedMesh(thatchBundleGeo, mats.thatch, bundles.length);
  thatchMesh.castShadow = true;
  thatchMesh.receiveShadow = true;

  for (let i = 0; i < bundles.length; i++) {
    const b = bundles[i];
    // Step thickness progressively upward slightly for authentic stacked shingle/bundle overlap!
    const normalLift = 0.14 + b.course * 0.011;
    const nx = b.side * Math.sin(roofAngle);
    const ny = Math.cos(roofAngle);

    const bx = b.side * Math.cos(roofAngle) * b.slopeDist + nx * normalLift;
    const by = ridgeY + 0.05 - Math.sin(roofAngle) * b.slopeDist + ny * normalLift;

    dummy.position.set(bx, by, b.z);
    // Align +X of bundle geometry pointing down the roof slope (side=+1 -> rotZ=-roofAngle; side=-1 -> rotY=PI, rotZ=-roofAngle)
    if (b.side === 1) {
      dummy.rotation.set(0, b.jitterYaw, -roofAngle - 0.045 + b.jitterPitch);
    } else {
      dummy.rotation.set(0, Math.PI + b.jitterYaw, -roofAngle - 0.045 + b.jitterPitch);
    }
    dummy.scale.set(b.lenSlope, b.thickness, b.widthZ);
    dummy.updateMatrix();
    thatchMesh.setMatrixAt(i, dummy.matrix);

    // Rich organic straw / sun-cured tan / weathered umber variation across bundles
    tmpColor.setRGB(b.tone, b.tone * 0.96, b.tone * 0.88);
    thatchMesh.setColorAt(i, tmpColor);
  }
  thatchMesh.instanceMatrix.needsUpdate = true;
  if (thatchMesh.instanceColor) thatchMesh.instanceColor.needsUpdate = true;
  thatchMesh.computeBoundingSphere();
  group.add(thatchMesh);

  // Thick bundled palm-thatch & bamboo ridge cap lashed with dark rattan bindings!
  const ridgeCap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.27, roofLenZ + 0.24, 12)),
    mats.thatch,
  );
  ridgeCap.rotation.x = Math.PI / 2;
  ridgeCap.scale.set(1.35, 0.78, 1);
  ridgeCap.position.set(0, ridgeY + 0.26, roofCenterZ);
  ridgeCap.castShadow = true;
  ridgeCap.receiveShadow = true;
  group.add(ridgeCap);

  // Twin longitudinal bamboo ridge poles & decorative crossed rattan lashing ties
  for (const rx of [-0.24, 0.24]) {
    const pole = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.042, 0.045, roofLenZ + 0.42, 8)),
      mats.bamboo,
    );
    pole.rotation.x = Math.PI / 2;
    pole.position.set(rx, ridgeY + 0.28, roofCenterZ);
    group.add(pole);
  }
  for (let lz = roofMinZ + 0.4; lz <= roofMaxZ - 0.35; lz += 0.95) {
    const tie = new THREE.Mesh(track(new THREE.TorusGeometry(0.26, 0.022, 6, 14)), mats.rattanTie);
    tie.scale.set(1.28, 0.78, 1);
    tie.position.set(0, ridgeY + 0.26, lz);
    group.add(tie);
  }

  // ============================================================================
  // 7. COZY HANDCRAFTED INTERIOR, INTERIOR BASEBOARDS & FRONT PATIO TAMIL RADIO
  // ============================================================================
  // Subtle perimeter hardwood interior baseboards & ceiling tie-beam iron straps
  addBox(W - 0.36, 0.11, 0.04, 0, 0.055, -HOUSE_HALF_D + 0.14, mats.teakTimber, group, false);
  addBox(0.04, 0.11, D - 0.36, -HOUSE_HALF_W + 0.14, 0.055, 0, mats.teakTimber, group, false);
  addBox(0.04, 0.11, D - 0.36, HOUSE_HALF_W - 0.14, 0.055, 0, mats.teakTimber, group, false);
  addBox(HOUSE_HALF_W - 0.92, 0.11, 0.04, -HOUSE_HALF_W * 0.5 - 0.36, 0.055, HOUSE_HALF_D - 0.14, mats.teakTimber, group, false);
  addBox(HOUSE_HALF_W - 0.92, 0.11, 0.04, HOUSE_HALF_W * 0.5 + 0.36, 0.055, HOUSE_HALF_D - 0.14, mats.teakTimber, group, false);
  for (const bz of [-2.2, 0.08, 2.2]) {
    addBox(0.22, 0.18, 0.16, 0, wallH + 0.02, bz, mats.iron, group, false);
  }

  const props = buildHouseInteriorAndPatioProps(track, mats, group, HOUSE_HALF_D);

  // ============================================================================
  // 8. WALL COLLIDERS (Exact same walkable doorway, cabin interior & porch bounds!)
  // ============================================================================
  const hx = HOUSE_CENTER.x;
  const hz = HOUSE_CENTER.z;
  const colliders: WallCollider[] = [
    // Back wall
    { minX: hx - HOUSE_HALF_W - 0.3, maxX: hx + HOUSE_HALF_W + 0.3, minZ: hz - HOUSE_HALF_D - 0.35, maxZ: hz - HOUSE_HALF_D + 0.35 },
    // Left wall
    { minX: hx - HOUSE_HALF_W - 0.35, maxX: hx - HOUSE_HALF_W + 0.35, minZ: hz - HOUSE_HALF_D - 0.3, maxZ: hz + HOUSE_HALF_D + 0.3 },
    // Right wall
    { minX: hx + HOUSE_HALF_W - 0.35, maxX: hx + HOUSE_HALF_W + 0.35, minZ: hz - HOUSE_HALF_D - 0.3, maxZ: hz + HOUSE_HALF_D + 0.3 },
    // Front wall left of doorway
    { minX: hx - HOUSE_HALF_W - 0.3, maxX: hx - 0.72, minZ: hz + HOUSE_HALF_D - 0.3, maxZ: hz + HOUSE_HALF_D + 0.3 },
    // Front wall right of doorway
    { minX: hx + 0.72, maxX: hx + HOUSE_HALF_W + 0.3, minZ: hz + HOUSE_HALF_D - 0.3, maxZ: hz + HOUSE_HALF_D + 0.3 },
    // Front door leaf collider (active only when closed)
    { minX: hx - 0.74, maxX: hx + 0.74, minZ: hz + HOUSE_HALF_D - 0.25, maxZ: hz + HOUSE_HALF_D + 0.25, isDoor: true },
    // Porch railings left & right
    { minX: hx - HOUSE_HALF_W - 0.2, maxX: hx - 1.2, minZ: hz + HOUSE_HALF_D + porchDepth - 0.35, maxZ: hz + HOUSE_HALF_D + porchDepth + 0.2 },
    { minX: hx + 1.2, maxX: hx + HOUSE_HALF_W + 0.2, minZ: hz + HOUSE_HALF_D + porchDepth - 0.35, maxZ: hz + HOUSE_HALF_D + porchDepth + 0.2 },
  ];

  // ============================================================================
  // 9. INTERACTABLE HANDLES (Preserving all 7 exact IDs & gameplay interactions)
  // ============================================================================
  const interactables: HouseInteractable[] = [
    {
      id: 'house_door',
      type: 'door',
      label: 'Front Door',
      mesh: doorInteractMesh,
      worldPos: new THREE.Vector3(hx, HOUSE_FLOOR_Y + 1.2, hz + HOUSE_HALF_D),
    },
    {
      id: 'house_lamp',
      type: 'lamp',
      label: 'Interior Oil Lamp',
      mesh: props.lampGroup,
      worldPos: new THREE.Vector3(hx - 1.25, HOUSE_FLOOR_Y + 0.9, hz - 2.55),
    },
    {
      id: 'porch_lamp',
      type: 'lamp',
      label: 'Porch Lantern',
      mesh: props.porchLanternGroup,
      worldPos: new THREE.Vector3(hx + 1.25, HOUSE_FLOOR_Y + 2.35, hz + HOUSE_HALF_D + 0.55),
    },
    {
      id: 'house_bed',
      type: 'bed',
      label: 'Wooden Bed (Rest Until Morning)',
      mesh: props.bedGroup,
      worldPos: new THREE.Vector3(hx - 2.65, HOUSE_FLOOR_Y + 0.7, hz - 1.9),
    },
    {
      id: 'house_storage',
      type: 'storage',
      label: 'Storage Chest',
      mesh: props.chestGroup,
      worldPos: new THREE.Vector3(hx - 2.55, HOUSE_FLOOR_Y + 0.5, hz + 2.55),
    },
    {
      id: 'house_chair',
      type: 'chair',
      label: 'Ocean-View Chair',
      mesh: props.oceanChair,
      worldPos: new THREE.Vector3(hx + props.tableX, HOUSE_FLOOR_Y + 0.65, hz + props.tableZ - 0.75),
    },
    {
      id: 'patio_radio',
      type: 'radio',
      label: 'Patio Tamil Radio',
      mesh: props.radioGroup,
      worldPos: new THREE.Vector3(hx + props.patioTableX, HOUSE_FLOOR_Y + 0.85, hz + props.patioTableZ),
    },
    {
      id: 'patio_chair',
      type: 'chair',
      label: 'Patio Lounge Chair',
      mesh: props.patioChair,
      worldPos: new THREE.Vector3(hx + props.patioChairX, HOUSE_FLOOR_Y + 0.62, hz + props.patioChairZ),
    },
  ];

  // ============================================================================
  // 10. REAL-TIME DOOR, LIGHTING, RAIN WETNESS & RADIO DIAL UPDATES
  // ============================================================================
  let currentDoorAngle = 0;
  let wetness = 0;
  const dryCedar = new THREE.Color(0xffffff);
  const wetCedar = new THREE.Color(0xb8aea3);
  const dryTeak = new THREE.Color(0xffffff);
  const wetTeak = new THREE.Color(0xb2a69c);
  const dryThatch = new THREE.Color(0xffffff);
  const wetThatch = new THREE.Color(0xb0a390);
  const dryDeck = new THREE.Color(0xdcc4a8);
  const wetDeck = new THREE.Color(0x988875);

  const updateState = (
    state: HouseStateData,
    dt: number,
    isNight: boolean,
    radioPlaying = false,
    isRaining = false,
    daylightFactor = isNight ? 0.0 : 1.0,
    timeOfDay = 8.0,
    solarPowerAvailable = true,
  ) => {
    const targetAngle = state.doorOpen ? -Math.PI * 0.58 : 0;
    currentDoorAngle = THREE.MathUtils.damp(currentDoorAngle, targetAngle, 7.5, dt);
    doorPivot.rotation.y = currentDoorAngle;

    // Smoothly damp surface rain wetness on exterior wood & thatch (realistic damp darkening, never plastic!)
    const targetWet = isRaining ? 1 : 0;
    wetness = THREE.MathUtils.damp(wetness, targetWet, 1.4, dt);
    mats.cedarWall.color.copy(dryCedar).lerp(wetCedar, wetness);
    mats.cedarWall.roughness = THREE.MathUtils.lerp(0.92, 0.80, wetness);
    mats.teakTimber.color.copy(dryTeak).lerp(wetTeak, wetness);
    mats.teakTimber.roughness = THREE.MathUtils.lerp(0.90, 0.78, wetness);
    mats.porchDeckWood.color.copy(dryDeck).lerp(wetDeck, wetness);
    mats.porchDeckWood.roughness = THREE.MathUtils.lerp(0.93, 0.72, wetness);
    mats.thatch.color.copy(dryThatch).lerp(wetThatch, wetness);
    mats.thatch.roughness = THREE.MathUtils.lerp(0.97, 0.86, wetness);

    // Working wooden wall clock hands synced continuously to game timeOfDay
    const hours12 = ((timeOfDay % 12) + 12) % 12;
    const mins = (timeOfDay - Math.floor(timeOfDay)) * 60;
    props.clockHourHand.rotation.z = -(hours12 / 12) * Math.PI * 2;
    props.clockMinuteHand.rotation.z = -(mins / 60) * Math.PI * 2;

    // Subtle organic flame flicker for interior oil lamp & hanging porch hurricane lantern
    const flicker = 0.95 + Math.sin(performance.now() * 0.009) * 0.05;
    const lampBoost = isNight ? 1.48 : isRaining ? 1.05 : 0.72;
    props.interiorLight.intensity = state.interiorLampOn ? 3.5 * lampBoost * flicker : 0;
    mats.interiorLampGlass.emissiveIntensity = state.interiorLampOn ? (isNight ? 1.85 : 1.25) : 0.05;

    // Central woven-rattan pendant lantern (powered by the shed solar battery bank when interior light is on)
    const pendantOn = state.interiorLampOn && solarPowerAvailable && (isNight || isRaining || daylightFactor < 0.65);
    props.pendantLight.intensity = pendantOn ? (isNight ? 3.1 : 1.85) : state.interiorLampOn ? 0.65 : 0;
    props.pendantBulbMat.emissiveIntensity = pendantOn ? (isNight ? 2.1 : 1.35) : state.interiorLampOn ? 0.55 : 0.04;

    props.porchLight.intensity = state.porchLampOn ? 2.8 * lampBoost * flicker : 0;
    mats.porchLampGlass.emissiveIntensity = state.porchLampOn ? (isNight ? 1.75 : 1.2) : 0.05;

    // Natural daylight fill streaming inside through the 5 glass windows & open doorway during daytime
    const doorBonus = state.doorOpen ? 0.35 : 0.0;
    const rainDim = isRaining ? 0.62 : 1.0;
    props.windowFillLight.intensity = Math.max(0, daylightFactor) * (1.15 + doorBonus) * rainDim;

    // Warm backlit tuning dial glow & gentle pulse when live Tamil songs are playing on the patio radio
    mats.radioDialGlow.emissiveIntensity = radioPlaying
      ? 1.35 + Math.sin(performance.now() * 0.008) * 0.22
      : 0.08;
    props.dialNeedle.position.x = radioPlaying
      ? 0.115 + Math.sin(performance.now() * 0.0012) * 0.025
      : 0.085;
  };

  return {
    group,
    colliders,
    interactables,
    chairSeatPos: new THREE.Vector3(hx + props.tableX, HOUSE_FLOOR_Y + 1.22, hz + props.tableZ - 0.72),
    chairLookDir: new THREE.Vector3(0, -0.05, 1).normalize(),
    patioChairSeatPos: new THREE.Vector3(
      hx + props.patioChairX,
      HOUSE_FLOOR_Y + 1.18,
      hz + props.patioChairZ + 0.06,
    ),
    patioChairStandPos: new THREE.Vector3(
      hx + props.patioChairX + 1.02,
      HOUSE_FLOOR_Y,
      hz + props.patioChairZ + 0.14,
    ),
    patioChairYaw: Math.PI - 0.14, // Faces South (+Z) over open turquoise ocean with gentle angle toward patio radio
    porchSleepPos: new THREE.Vector3(hx - 2.4, HOUSE_FLOOR_Y, hz + HOUSE_HALF_D + 1.2),
    radioWorldPos: new THREE.Vector3(hx + props.patioTableX, HOUSE_FLOOR_Y + 0.85, hz + props.patioTableZ),
    updateState,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
