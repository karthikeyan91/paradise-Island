import * as THREE from 'three';
import {
  FRESHWATER_SPOTS,
  HOUSE_CENTER,
  MOUNTAIN_CENTER,
  fbm2D,
  groundHeightAt,
  isInsideHouseFootprint,
  terrainSlopeAt,
  trailFactorAt,
} from '../terrainMath';
import { isInsideAnyFarmFootprint } from '../farmLayout';
import type { TreeObstacle } from '../worldBuilder';
import {
  type VegetationLod,
  buildBeachPlantGeometry,
  buildBroadleafGroundPlantGeometry,
  buildBroadleafTreeGeometries,
  buildCoconutClusterGeometry,
  buildFernGeometry,
  buildGrassTuftGeometry,
  buildPalmCrownGeometry,
  buildRingedPalmTrunkGeometry,
  buildTropicalFlowerClusterGeometry,
  buildTropicalShrubGeometry,
} from './botanicalGeometry';
import { createFoliageMaterials } from './foliageMaterials';
import { createVegetationTextures } from './foliageTextures';

export interface VegetationSystem {
  obstacles: TreeObstacle[];
  counts: {
    palms: number;
    broadleafTrees: number;
    ferns: number;
    shrubs: number;
    broadleafPlants: number;
    beachPlants: number;
    flowers: number;
    grassTufts: number;
  };
  update: (params: {
    time: number;
    windStrength: number;
    cameraPos?: THREE.Vector3;
    sunPos?: THREE.Vector3;
    sunColor?: THREE.Color;
  }) => void;
  dispose: () => void;
}

function makeRng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Pure LOD tier selector (monotonic distance bands: near -> medium -> far).
 */
export function computeLodTier(
  distance: number,
  nearMax: number,
  medMax: number,
): VegetationLod {
  if (distance <= nearMax) return 'near';
  if (distance <= medMax) return 'medium';
  return 'far';
}

/**
 * Pure biome density calculator for 3D grass placement:
 * - 0 inside house footprint, ocean, freshwater basins, trails, or sheer rock cliffs
 * - Sparse & patchy near sandy beaches (y ~ 1.3..2.3m)
 * - Lush & dense across the open grassy meadow and mountain foothills!
 */
export function computeGrassDensityAt(x: number, z: number): number {
  const y = groundHeightAt(x, z);
  if (y < 1.25 || y > 26.5) return 0;
  if (isInsideHouseFootprint(x, z, 2.1)) return 0;
  // Keep wooden scooter parking shed deck & drive-in apron completely clear of grass tufts
  if (Math.abs(x - (HOUSE_CENTER.x + 7.45)) <= 2.25 && Math.abs(z - (HOUSE_CENTER.z + 2.15)) <= 2.45) {
    return 0;
  }
  if (isInsideAnyFarmFootprint(x, z, 0.9)) return 0;
  if (trailFactorAt(x, z) > 0.36) return 0;
  if (FRESHWATER_SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + 0.6)) return 0;

  const slope = terrainSlopeAt(x, z);
  if (slope > 0.95) return 0;

  // Natural non-uniform organic clustering via fbm noise
  const clumping = fbm2D(x * 0.085 + 3.2, z * 0.085 - 1.7, 3);
  if (clumping < 0.24) return 0;

  // Elevation & mountain proximity drive lushness (dense near mountain, sparse near sandy beach)
  const beachFactor = THREE.MathUtils.smoothstep(y, 1.25, 2.55);
  const distToMtn = Math.hypot(x - MOUNTAIN_CENTER.x, z - MOUNTAIN_CENTER.z);
  const mtnBoost = THREE.MathUtils.smoothstep(76, 18, distToMtn) * 0.42;

  // Subtle sparse grass tufts allowed on upper dry sand dunes (1.25..2.2m)
  const baseDensity = y < 2.25 ? 0.14 + beachFactor * 0.22 : 0.52 + beachFactor * 0.24 + mtnBoost;
  const slopeFade = 1 - THREE.MathUtils.smoothstep(slope, 0.55, 0.95) * 0.65;
  return THREE.MathUtils.clamp(baseDensity * (0.65 + clumping * 0.55) * slopeFade, 0, 1);
}

interface InstanceEntry {
  x: number;
  z: number;
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

/**
 * Multi-tier InstancedMesh LOD container.
 * Re-buckets instances across Near / Medium / Far geometry meshes only when the camera
 * shifts significantly, keeping draw calls minimal while preserving close-up leaf detail.
 */
class LodInstancedLayer {
  private entries: InstanceEntry[] = [];
  private nearMesh: THREE.InstancedMesh;
  private medMesh: THREE.InstancedMesh | null;
  private farMesh: THREE.InstancedMesh | null;
  private nearDist: number;
  private medDist: number;
  private maxRenderDist: number;

  constructor(
    scene: THREE.Scene,
    entries: InstanceEntry[],
    material: THREE.Material,
    geometries: { near: THREE.BufferGeometry; medium?: THREE.BufferGeometry; far?: THREE.BufferGeometry },
    distances: { near: number; medium: number; cull?: number },
    shadowOpts: { castShadow: boolean; receiveShadow: boolean },
  ) {
    this.entries = entries;
    this.nearDist = distances.near;
    this.medDist = distances.medium;
    this.maxRenderDist = distances.cull ?? 260;

    const maxCount = Math.max(1, entries.length);
    const makeMesh = (geo: THREE.BufferGeometry, cast: boolean) => {
      const m = new THREE.InstancedMesh(geo, material, maxCount);
      m.count = 0;
      m.castShadow = cast;
      m.receiveShadow = shadowOpts.receiveShadow;
      m.frustumCulled = false; // Dynamic LOD re-bucketing; bounding sphere covers island
      scene.add(m);
      return m;
    };

    this.nearMesh = makeMesh(geometries.near, shadowOpts.castShadow);
    this.medMesh = geometries.medium ? makeMesh(geometries.medium, shadowOpts.castShadow) : null;
    this.farMesh = geometries.far ? makeMesh(geometries.far, false) : null;
  }

  updateLod(camX: number, camZ: number) {
    let nCount = 0;
    let mCount = 0;
    let fCount = 0;

    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      const d = Math.hypot(e.x - camX, e.z - camZ);
      if (d > this.maxRenderDist) continue;

      const tier = computeLodTier(d, this.nearDist, this.medDist);
      if (tier === 'near' || (!this.medMesh && !this.farMesh)) {
        this.nearMesh.setMatrixAt(nCount, e.matrix);
        this.nearMesh.setColorAt(nCount, e.color);
        nCount++;
      } else if (tier === 'medium' && this.medMesh) {
        this.medMesh.setMatrixAt(mCount, e.matrix);
        this.medMesh.setColorAt(mCount, e.color);
        mCount++;
      } else if (this.farMesh) {
        this.farMesh.setMatrixAt(fCount, e.matrix);
        this.farMesh.setColorAt(fCount, e.color);
        fCount++;
      } else if (this.medMesh) {
        this.medMesh.setMatrixAt(mCount, e.matrix);
        this.medMesh.setColorAt(mCount, e.color);
        mCount++;
      }
    }

    const flush = (mesh: THREE.InstancedMesh | null, count: number) => {
      if (!mesh) return;
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    };

    flush(this.nearMesh, nCount);
    flush(this.medMesh, mCount);
    flush(this.farMesh, fCount);
  }

  dispose() {
    this.nearMesh.parent?.remove(this.nearMesh);
    this.medMesh?.parent?.remove(this.medMesh);
    this.farMesh?.parent?.remove(this.farMesh);
    this.nearMesh.dispose();
    this.medMesh?.dispose();
    this.farMesh?.dispose();
  }
}

/**
 * Builds the entire realistic 3D tropical vegetation system across the existing island layout:
 * - Curved ringed coconut palms with individual pinnate 3D leaflets & coconut clusters
 * - Multi-branch broadleaf tropical trees with exposed limbs & layered individual 3D veined leaves
 * - Sword ferns, woody multi-branch shrubs, Alocasia broadleaf ground plants, coastal beach plants, 3D hibiscus flowers
 * - Clustered 3D wind-responsive grass blades (dense near mountain/meadow, sparse on beach dunes)
 * - Instanced rendering with Near / Medium / Far LOD switching & GPU wind + subsurface translucency
 */
export function buildVegetationSystem(scene: THREE.Scene): VegetationSystem {
  const rand = makeRng(4207);
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const vegTextures = track(createVegetationTextures(4));
  const mats = track(createFoliageMaterials(vegTextures));
  const lodLayers: LodInstancedLayer[] = [];
  const obstacles: TreeObstacle[] = [];

  const distFromHome = (x: number, z: number) =>
    Math.hypot(x - HOUSE_CENTER.x, z - HOUSE_CENTER.z);

  const dummy = new THREE.Object3D();
  const crownDummy = new THREE.Object3D();
  const baseVec = new THREE.Vector3();

  // =========================================================================
  // 1. TROPICAL COCONUT PALMS (Curved Ringed Trunks + Individual Pinnate Fronds + Coconuts)
  // =========================================================================
  const palmTrunkNear = buildRingedPalmTrunkGeometry(8.0, 1.55, 'near');
  const palmTrunkFar = buildRingedPalmTrunkGeometry(8.0, 1.55, 'far');
  track(palmTrunkNear.trunkGeo);
  track(palmTrunkFar.trunkGeo);

  const palmCrownNear = track(buildPalmCrownGeometry('near'));
  const palmCrownMed = track(buildPalmCrownGeometry('medium'));
  const palmCrownFar = track(buildPalmCrownGeometry('far'));
  const coconutClusterGeo = track(buildCoconutClusterGeometry());

  const palmTrunkEntries: InstanceEntry[] = [];
  const palmCrownEntries: InstanceEntry[] = [];
  const palmCocoEntries: InstanceEntry[] = [];

  const addPalm = (x: number, z: number, height: number, lean: number, yaw: number) => {
    const y = groundHeightAt(x, z);
    const scaleY = height / 8.0;
    const scaleXZ = (0.85 + (lean / 1.55) * 0.25) * (0.9 + (scaleY - 1) * 0.45);
    const leanRatio = lean / 1.55;

    // Trunk transform
    dummy.position.set(x, y - 0.18, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(leanRatio, scaleY, scaleXZ);
    dummy.updateMatrix();

    const barkTint = new THREE.Color().setHSL(0.08 + (rand() - 0.5) * 0.025, 0.14, 0.88 + rand() * 0.14, THREE.SRGBColorSpace);
    palmTrunkEntries.push({ x, z, matrix: dummy.matrix.clone(), color: barkTint });

    // Exact world-space crownshaft tip matching scaled curved trunk!
    baseVec.set(1.55 * leanRatio, 8.0 * scaleY, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const crownScale = 0.86 + rand() * 0.28;
    crownDummy.position.set(x + baseVec.x, y - 0.18 + baseVec.y, z + baseVec.z);
    crownDummy.rotation.set((rand() - 0.5) * 0.08, yaw + rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
    crownDummy.scale.setScalar(crownScale);
    crownDummy.updateMatrix();

    const frondTint = new THREE.Color().setHSL(
      0.265 + (rand() - 0.5) * 0.04,
      0.24 + rand() * 0.12,
      0.86 + rand() * 0.2,
      THREE.SRGBColorSpace,
    );
    palmCrownEntries.push({ x, z, matrix: crownDummy.matrix.clone(), color: frondTint });

    // Coconut cluster nestled right under the crownshaft
    crownDummy.scale.setScalar(crownScale * 0.96);
    crownDummy.updateMatrix();
    palmCocoEntries.push({
      x,
      z,
      matrix: crownDummy.matrix.clone(),
      color: new THREE.Color().setHSL(0.08, 0.45, 0.78 + rand() * 0.2, THREE.SRGBColorSpace),
    });

    obstacles.push({ x, z, radius: 0.42 });
  };

  // Curated hero palms along the sunlit beach flanks (exact island layout preserved!)
  const heroPalms: [number, number, number, number, number][] = [
    [-20.5, 25.0, 8.6, 1.8, 0.9],
    [21.0, 24.5, 8.2, 1.7, 3.6],
    [-26.0, 14.5, 9.2, 1.6, 0.4],
    [27.5, 13.0, 8.4, 1.5, 2.7],
    [-17.5, 33.0, 7.6, 1.9, 1.3],
    [18.5, 32.0, 7.9, 1.7, 4.4],
    [-31.0, 22.0, 8.8, 1.6, 1.1],
    [31.5, 19.5, 8.5, 1.5, 5.0],
  ];
  for (const [px, pz, ph, pl, py] of heroPalms) {
    addPalm(px, pz, ph, pl, py);
  }

  let placedPalms = 0;
  for (let attempt = 0; attempt < 460 && placedPalms < 68; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + rand() * 44;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = groundHeightAt(x, z);
    if (y < 1.2 || y > 18.0) continue;
    if (distFromHome(x, z) < 19.5) continue;
    if (isInsideHouseFootprint(x, z, 8.0)) continue;
    if (isInsideAnyFarmFootprint(x, z, 2.2)) continue;
    if (trailFactorAt(x, z) > 0.35) continue;
    if (Math.abs(x) < 12 && z > 14 && z < 38) continue;
    if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < 3.6)) continue;
    addPalm(x, z, 6.4 + rand() * 4.2, 0.8 + rand() * 1.5, rand() * Math.PI * 2);
    placedPalms++;
  }

  lodLayers.push(
    new LodInstancedLayer(
      scene,
      palmTrunkEntries,
      mats.palmBarkMat,
      { near: palmTrunkNear.trunkGeo, far: palmTrunkFar.trunkGeo },
      { near: 46, medium: 90, cull: 240 },
      { castShadow: true, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      palmCrownEntries,
      mats.palmFrondMat,
      { near: palmCrownNear, medium: palmCrownMed, far: palmCrownFar },
      { near: 36, medium: 76, cull: 240 },
      { castShadow: true, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      palmCocoEntries,
      mats.coconutMat,
      { near: coconutClusterGeo },
      { near: 68, medium: 68, cull: 92 },
      { castShadow: false, receiveShadow: true },
    ),
  );

  // =========================================================================
  // 2. BRANCHING BROADLEAF TROPICAL TREES (2 Distinct Species Variants x 3 LODs)
  // =========================================================================
  const treeV0Near = buildBroadleafTreeGeometries(0, 'near');
  const treeV0Med = buildBroadleafTreeGeometries(0, 'medium');
  const treeV0Far = buildBroadleafTreeGeometries(0, 'far');
  const treeV1Near = buildBroadleafTreeGeometries(1, 'near');
  const treeV1Med = buildBroadleafTreeGeometries(1, 'medium');
  const treeV1Far = buildBroadleafTreeGeometries(1, 'far');
  [
    treeV0Near.branchGeo,
    treeV0Near.foliageGeo,
    treeV0Med.branchGeo,
    treeV0Med.foliageGeo,
    treeV0Far.branchGeo,
    treeV0Far.foliageGeo,
    treeV1Near.branchGeo,
    treeV1Near.foliageGeo,
    treeV1Med.branchGeo,
    treeV1Med.foliageGeo,
    treeV1Far.branchGeo,
    treeV1Far.foliageGeo,
  ].forEach((g) => track(g));

  const treePositions: { x: number; y: number; z: number; scale: number; rot: number; variant: 0 | 1 }[] = [];
  for (let attempt = 0; attempt < 6800 && treePositions.length < 540; attempt++) {
    const x = (rand() - 0.5) * 124;
    const z = -114 + rand() * 122;
    const y = groundHeightAt(x, z);
    const slope = terrainSlopeAt(x, z);
    if (y < 2.6 || y > 33.0 || slope > 2.4) continue;
    // Keep dense forest far from the wooden house and wide open meadow gap behind house
    if (distFromHome(x, z) < 28.0) continue;
    if (z > -28.0 && Math.abs(x) < 26.0) continue;
    if (trailFactorAt(x, z) > 0.34) continue;
    if (FRESHWATER_SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + 1.8)) continue;
    if (treePositions.some((t) => Math.hypot(t.x - x, t.z - z) < 1.9)) continue;
    treePositions.push({
      x,
      y,
      z,
      scale: 0.92 + rand() * 0.88,
      rot: rand() * Math.PI * 2,
      variant: rand() < 0.55 ? 0 : 1,
    });
    if (y < 14) obstacles.push({ x, z, radius: 0.48 });
  }

  const branchEntriesV0: InstanceEntry[] = [];
  const foliageEntriesV0: InstanceEntry[] = [];
  const branchEntriesV1: InstanceEntry[] = [];
  const foliageEntriesV1: InstanceEntry[] = [];

  for (const t of treePositions) {
    const tiltX = (rand() - 0.5) * 0.08;
    const tiltZ = (rand() - 0.5) * 0.08;
    dummy.position.set(t.x, t.y - 0.35, t.z);
    dummy.rotation.set(tiltX, t.rot, tiltZ);
    dummy.scale.set(t.scale * (0.9 + rand() * 0.2), t.scale, t.scale * (0.9 + rand() * 0.2));
    dummy.updateMatrix();
    const mat = dummy.matrix.clone();

    const barkCol = new THREE.Color().setHSL(0.075 + (rand() - 0.5) * 0.02, 0.2, 0.84 + rand() * 0.2, THREE.SRGBColorSpace);
    // Rich natural tropical canopy shades (olive-emerald, deep forest jade, sunlit rainforest green)
    const leafCol = new THREE.Color().setHSL(
      0.27 + (rand() - 0.5) * 0.06,
      0.34 + rand() * 0.16,
      0.78 + rand() * 0.26,
      THREE.SRGBColorSpace,
    );

    if (t.variant === 0) {
      branchEntriesV0.push({ x: t.x, z: t.z, matrix: mat, color: barkCol });
      foliageEntriesV0.push({ x: t.x, z: t.z, matrix: mat, color: leafCol });
    } else {
      branchEntriesV1.push({ x: t.x, z: t.z, matrix: mat, color: barkCol });
      foliageEntriesV1.push({ x: t.x, z: t.z, matrix: mat, color: leafCol });
    }
  }

  lodLayers.push(
    new LodInstancedLayer(
      scene,
      branchEntriesV0,
      mats.hardwoodBarkMat,
      { near: treeV0Near.branchGeo, medium: treeV0Med.branchGeo, far: treeV0Far.branchGeo },
      { near: 36, medium: 76, cull: 240 },
      { castShadow: true, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      foliageEntriesV0,
      mats.broadleafMat,
      { near: treeV0Near.foliageGeo, medium: treeV0Med.foliageGeo, far: treeV0Far.foliageGeo },
      { near: 34, medium: 70, cull: 240 },
      { castShadow: true, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      branchEntriesV1,
      mats.hardwoodBarkMat,
      { near: treeV1Near.branchGeo, medium: treeV1Med.branchGeo, far: treeV1Far.branchGeo },
      { near: 36, medium: 76, cull: 240 },
      { castShadow: true, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      foliageEntriesV1,
      mats.broadleafMat,
      { near: treeV1Near.foliageGeo, medium: treeV1Med.foliageGeo, far: treeV1Far.foliageGeo },
      { near: 34, medium: 70, cull: 240 },
      { castShadow: true, receiveShadow: true },
    ),
  );

  // =========================================================================
  // 3. DETAILED FERNS, WOODY SHRUBS, BROADLEAF GROUND PLANTS, BEACH PLANTS & 3D FLOWERS
  // =========================================================================
  const fernNearGeo = track(buildFernGeometry('near'));
  const fernFarGeo = track(buildFernGeometry('far'));
  const shrubNear = buildTropicalShrubGeometry('near');
  const shrubFar = buildTropicalShrubGeometry('far');
  track(shrubNear.branchGeo);
  track(shrubNear.foliageGeo);
  track(shrubFar.branchGeo);
  track(shrubFar.foliageGeo);
  const broadleafPlant = buildBroadleafGroundPlantGeometry();
  track(broadleafPlant.stemGeo);
  track(broadleafPlant.leafGeo);
  const beachPlantGeo = track(buildBeachPlantGeometry());
  const flowerGeo = track(buildTropicalFlowerClusterGeometry());

  const fernEntries: InstanceEntry[] = [];
  const shrubBranchEntries: InstanceEntry[] = [];
  const shrubLeafEntries: InstanceEntry[] = [];
  const alocasiaStemEntries: InstanceEntry[] = [];
  const alocasiaLeafEntries: InstanceEntry[] = [];
  const beachPlantEntries: InstanceEntry[] = [];
  const flowerEntries: InstanceEntry[] = [];

  // A) Tropical Sword Ferns (forest margins, palm bases, freshwater spring banks, meadow edges)
  for (let attempt = 0; attempt < 2200 && fernEntries.length < 340; attempt++) {
    const x = (rand() - 0.5) * 116;
    const z = -102 + rand() * 134;
    const y = groundHeightAt(x, z);
    if (y < 2.1 || y > 28.0) continue;
    if (distFromHome(x, z) < 13.5) continue;
    if (isInsideHouseFootprint(x, z, 4.5)) continue;
    if (isInsideAnyFarmFootprint(x, z, 1.5)) continue;
    if (trailFactorAt(x, z) > 0.34) continue;
    if (FRESHWATER_SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius - 0.1)) continue;
    const s = 0.72 + rand() * 0.78;
    dummy.position.set(x, y - 0.04, z);
    dummy.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
    dummy.scale.set(s, s * (0.85 + rand() * 0.3), s);
    dummy.updateMatrix();
    fernEntries.push({
      x,
      z,
      matrix: dummy.matrix.clone(),
      color: new THREE.Color().setHSL(0.28 + (rand() - 0.5) * 0.04, 0.34, 0.8 + rand() * 0.2, THREE.SRGBColorSpace),
    });
  }

  // B) Multi-Branch Tropical Shrubs (woody branches + individual veined leaves) + 3D Hibiscus Flowers!
  const flowerPalette = [0xd94352, 0xe8a430, 0xf6ebd4, 0xd4528b, 0xe86b3a];
  for (let attempt = 0; attempt < 2400 && shrubLeafEntries.length < 260; attempt++) {
    const x = (rand() - 0.5) * 118;
    const z = -104 + rand() * 134;
    const y = groundHeightAt(x, z);
    if (y < 2.25 || y > 29.0) continue;
    if (distFromHome(x, z) < 16.5) continue;
    if (z > -20.0 && Math.abs(x) < 18.0) continue;
    if (trailFactorAt(x, z) > 0.35) continue;
    if (FRESHWATER_SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + 0.3)) continue;
    const s = 0.78 + rand() * 0.82;
    dummy.position.set(x, y - 0.05, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    const m = dummy.matrix.clone();
    shrubBranchEntries.push({
      x,
      z,
      matrix: m,
      color: new THREE.Color().setHSL(0.08, 0.22, 0.82 + rand() * 0.16, THREE.SRGBColorSpace),
    });
    shrubLeafEntries.push({
      x,
      z,
      matrix: m,
      color: new THREE.Color().setHSL(0.275 + (rand() - 0.5) * 0.05, 0.35, 0.78 + rand() * 0.22, THREE.SRGBColorSpace),
    });

    // Nest 3D sculpted tropical blossoms directly on ~55% of shrubs!
    if (rand() < 0.55) {
      dummy.position.set(x, y + 0.22 * s, z);
      dummy.rotation.set((rand() - 0.5) * 0.16, rand() * Math.PI * 2, (rand() - 0.5) * 0.16);
      dummy.scale.setScalar(0.85 + rand() * 0.45);
      dummy.updateMatrix();
      flowerEntries.push({
        x,
        z,
        matrix: dummy.matrix.clone(),
        color: new THREE.Color(flowerPalette[flowerEntries.length % flowerPalette.length]),
      });
    }
  }

  // C) Broadleaf Tropical Ground Plants (Alocasia / Elephant-Ear near springs, forest edges & boulders)
  for (const spot of FRESHWATER_SPOTS) {
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + rand() * 0.4;
      const rad = spot.radius + 0.85 + rand() * 2.4;
      const x = spot.x + Math.cos(a) * rad;
      const z = spot.z + Math.sin(a) * rad;
      const y = groundHeightAt(x, z);
      if (y < spot.waterY) continue;
      const s = 0.8 + rand() * 0.65;
      dummy.position.set(x, y - 0.04, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      const m = dummy.matrix.clone();
      alocasiaStemEntries.push({ x, z, matrix: m, color: new THREE.Color(0x708b4c) });
      alocasiaLeafEntries.push({
        x,
        z,
        matrix: m,
        color: new THREE.Color().setHSL(0.285 + (rand() - 0.5) * 0.03, 0.38, 0.8 + rand() * 0.18, THREE.SRGBColorSpace),
      });
    }
  }
  for (let attempt = 0; attempt < 1200 && alocasiaLeafEntries.length < 135; attempt++) {
    const x = (rand() - 0.5) * 106;
    const z = -92 + rand() * 124;
    const y = groundHeightAt(x, z);
    if (y < 2.2 || y > 24.0) continue;
    if (distFromHome(x, z) < 14.5) continue;
    if (trailFactorAt(x, z) > 0.35) continue;
    if (FRESHWATER_SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + 0.2)) continue;
    const s = 0.72 + rand() * 0.68;
    dummy.position.set(x, y - 0.04, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    const m = dummy.matrix.clone();
    alocasiaStemEntries.push({ x, z, matrix: m, color: new THREE.Color(0x6d8749) });
    alocasiaLeafEntries.push({
      x,
      z,
      matrix: m,
      color: new THREE.Color().setHSL(0.285 + (rand() - 0.5) * 0.04, 0.36, 0.78 + rand() * 0.22, THREE.SRGBColorSpace),
    });
  }

  // D) Coastal Beach Vegetation (Dune grass/spider-lily clumps thriving on warm sandy beach flanks!)
  for (let attempt = 0; attempt < 1600 && beachPlantEntries.length < 155; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 15 + rand() * 52;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = groundHeightAt(x, z);
    // Coastal sandy zone (upper beach & grassy dune transition)
    if (y < 1.05 || y > 2.85) continue;
    if (isInsideHouseFootprint(x, z, 5.5)) continue;
    if (trailFactorAt(x, z) > 0.32) continue;
    if (Math.abs(x) < 7.5 && z > 18 && z < 38) continue; // Keep front beach path open!
    const s = 0.68 + rand() * 0.64;
    dummy.position.set(x, y - 0.04, z);
    dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
    dummy.scale.set(s, s * (0.85 + rand() * 0.3), s);
    dummy.updateMatrix();
    beachPlantEntries.push({
      x,
      z,
      matrix: dummy.matrix.clone(),
      color: new THREE.Color().setHSL(0.235 + (rand() - 0.5) * 0.045, 0.28, 0.8 + rand() * 0.2, THREE.SRGBColorSpace),
    });
  }

  // Additional wildflower blooms tucked along the sunlit meadow edge
  for (let attempt = 0; attempt < 600 && flowerEntries.length < 220; attempt++) {
    const x = (rand() - 0.5) * 74;
    const z = -52 + rand() * 76;
    const y = groundHeightAt(x, z);
    if (y < 2.2 || y > 18.0) continue;
    if (distFromHome(x, z) < 11.5) continue;
    if (trailFactorAt(x, z) > 0.34) continue;
    if (FRESHWATER_SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + 0.4)) continue;
    dummy.position.set(x, y - 0.12, z);
    dummy.rotation.set((rand() - 0.5) * 0.2, rand() * Math.PI * 2, (rand() - 0.5) * 0.2);
    dummy.scale.setScalar(0.75 + rand() * 0.48);
    dummy.updateMatrix();
    flowerEntries.push({
      x,
      z,
      matrix: dummy.matrix.clone(),
      color: new THREE.Color(flowerPalette[flowerEntries.length % flowerPalette.length]),
    });
  }

  lodLayers.push(
    new LodInstancedLayer(
      scene,
      fernEntries,
      mats.fernMat,
      { near: fernNearGeo, far: fernFarGeo },
      { near: 26, medium: 56, cull: 96 },
      { castShadow: false, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      shrubBranchEntries,
      mats.hardwoodBarkMat,
      { near: shrubNear.branchGeo, far: shrubFar.branchGeo },
      { near: 28, medium: 58, cull: 98 },
      { castShadow: false, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      shrubLeafEntries,
      mats.broadleafMat,
      { near: shrubNear.foliageGeo, far: shrubFar.foliageGeo },
      { near: 28, medium: 62, cull: 115 },
      { castShadow: true, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      alocasiaStemEntries,
      mats.fernMat,
      { near: broadleafPlant.stemGeo },
      { near: 42, medium: 42, cull: 78 },
      { castShadow: false, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      alocasiaLeafEntries,
      mats.broadleafMat,
      { near: broadleafPlant.leafGeo },
      { near: 42, medium: 42, cull: 84 },
      { castShadow: true, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      beachPlantEntries,
      mats.fernMat,
      { near: beachPlantGeo },
      { near: 46, medium: 46, cull: 92 },
      { castShadow: false, receiveShadow: true },
    ),
    new LodInstancedLayer(
      scene,
      flowerEntries,
      mats.flowerMat,
      { near: flowerGeo },
      { near: 36, medium: 36, cull: 72 },
      { castShadow: false, receiveShadow: true },
    ),
  );

  // =========================================================================
  // 4. TRUE 3D GRASS BLADES (Dense Near Mountain/Meadow, Sparse Near Sandy Beach)
  // =========================================================================
  const grassNearGeo = track(buildGrassTuftGeometry('near'));
  const grassFarGeo = track(buildGrassTuftGeometry('far'));
  const grassEntries: InstanceEntry[] = [];

  // Clustered natural placement (non-uniform organic patches across meadow, hills, and upper dunes)
  const targetGrassTufts = 4200;
  for (let attempt = 0; attempt < 16800 && grassEntries.length < targetGrassTufts; attempt++) {
    // Biased distribution: lush continuous coverage across the grassy meadow & mountain foothills, sparse on dunes
    const x = (rand() - 0.5) * 116;
    const z = rand() < 0.74 ? -86 + rand() * 108 : -40 + rand() * 82;
    const density = computeGrassDensityAt(x, z);
    if (density <= 0 || rand() > density) continue;

    const y = groundHeightAt(x, z);
    const isSandy = y < 2.25;
    const sXZ = (isSandy ? 0.72 : 0.95) + rand() * 0.68;
    const sY = (isSandy ? 0.65 : 0.88) + rand() * 0.85;

    dummy.position.set(x, y - 0.04, z);
    dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
    dummy.scale.set(sXZ, sY, sXZ);
    dummy.updateMatrix();

    // Natural chlorophyll gradient: sun-warmed coastal olive on dunes, deep lush emerald near mountain
    const hue = isSandy ? 0.21 + (rand() - 0.5) * 0.04 : 0.265 + (rand() - 0.5) * 0.055;
    const sat = isSandy ? 0.26 + rand() * 0.1 : 0.34 + rand() * 0.16;
    const light = isSandy ? 0.84 + rand() * 0.16 : 0.74 + rand() * 0.26;
    grassEntries.push({
      x,
      z,
      matrix: dummy.matrix.clone(),
      color: new THREE.Color().setHSL(hue, sat, light, THREE.SRGBColorSpace),
    });
  }

  lodLayers.push(
    new LodInstancedLayer(
      scene,
      grassEntries,
      mats.grassMat,
      { near: grassNearGeo, far: grassFarGeo },
      { near: 28, medium: 58, cull: 84 },
      { castShadow: false, receiveShadow: true },
    ),
  );

  // Initial LOD bucket pass centered near player/house coastal spawn
  let lastLodCamX = Number.NaN;
  let lastLodCamZ = Number.NaN;
  const refreshAllLods = (cx: number, cz: number) => {
    lastLodCamX = cx;
    lastLodCamZ = cz;
    for (const layer of lodLayers) {
      layer.updateLod(cx, cz);
    }
  };
  refreshAllLods(0, 20);

  const update: VegetationSystem['update'] = ({
    time,
    windStrength,
    cameraPos,
    sunPos,
    sunColor,
  }) => {
    mats.updateUniforms({ time, windStrength, sunPos, sunColor });

    if (cameraPos) {
      const moved = Math.hypot(cameraPos.x - lastLodCamX, cameraPos.z - lastLodCamZ);
      if (!Number.isFinite(moved) || moved >= 4.5) {
        refreshAllLods(cameraPos.x, cameraPos.z);
      }
    }
  };

  return {
    obstacles,
    counts: {
      palms: palmTrunkEntries.length,
      broadleafTrees: treePositions.length,
      ferns: fernEntries.length,
      shrubs: shrubLeafEntries.length,
      broadleafPlants: alocasiaLeafEntries.length,
      beachPlants: beachPlantEntries.length,
      flowers: flowerEntries.length,
      grassTufts: grassEntries.length,
    },
    update,
    dispose: () => {
      lodLayers.forEach((l) => l.dispose());
      disposables.forEach((d) => d.dispose());
    },
  };
}
