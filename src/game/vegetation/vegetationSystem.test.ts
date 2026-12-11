import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildBeachPlantGeometry,
  buildBroadleafGroundPlantGeometry,
  buildBroadleafTreeGeometries,
  buildCoconutClusterGeometry,
  buildDetailedPalmFrondGeometry,
  buildFernGeometry,
  buildGrassTuftGeometry,
  buildPalmCrownGeometry,
  buildRingedPalmTrunkGeometry,
  buildSingle3DLeafGeometry,
  buildTropicalFlowerClusterGeometry,
  buildTropicalShrubGeometry,
} from './botanicalGeometry';
import { computeWindShaderParams } from './foliageMaterials';
import { computeGrassDensityAt, computeLodTier } from './vegetationSystem';

function getBounds(geo: THREE.BufferGeometry) {
  geo.computeBoundingBox();
  const size = new THREE.Vector3();
  geo.boundingBox!.getSize(size);
  return size;
}

test('individual 3D broadleaf geometry has true 3D depth, curvature, vein UVs, and leaf shader data', () => {
  const leaf = buildSingle3DLeafGeometry(0.55, 0.26);
  const size = getBounds(leaf);
  // Must have real 3D thickness/curvature across all three axes (never a flat 2D polygon)
  assert.ok(size.x > 0.18, 'leaf has real width');
  assert.ok(size.y > 0.04, 'leaf has real 3D curvature & V-fold depth');
  assert.ok(size.z > 0.4, 'leaf has real length');
  assert.ok(leaf.attributes.uv, 'leaf carries vein UVs');
  assert.ok(leaf.attributes.color, 'leaf carries AO/tint vertex colors');
  assert.ok(leaf.attributes.aLeafData, 'leaf carries wind flex & translucency attribute');
  leaf.dispose();
});

test('coconut palm frond & crown feature individual pinnate 3D leaflets, ringed trunk, and coconuts', () => {
  const frondNear = buildDetailedPalmFrondGeometry('near');
  const frondFar = buildDetailedPalmFrondGeometry('far');
  const crownNear = buildPalmCrownGeometry('near');
  const crownFar = buildPalmCrownGeometry('far');
  const { trunkGeo, crownOffset } = buildRingedPalmTrunkGeometry(8.0, 1.55, 'near');
  const coconuts = buildCoconutClusterGeometry();

  // Near frond has 24 paired 3D leaflets (48 leaflets + rachis -> hundreds of triangles, far more than flat strips)
  const nearTris = frondNear.index!.count / 3;
  const farTris = frondFar.index!.count / 3;
  assert.ok(nearTris > 450, `near palm frond should have rich individual leaflets (got ${nearTris} tris)`);
  assert.ok(farTris > 150 && farTris < nearTris, 'far palm frond LOD reduces geometry cleanly');

  // Full crown has 15 multi-whorl arched fronds with 3D spread & droop
  const crownSize = getBounds(crownNear);
  assert.ok(crownSize.x > 4.0 && crownSize.y > 1.8 && crownSize.z > 4.0, 'palm crown has full 3D arching volume');
  assert.ok(crownFar.index!.count < crownNear.index!.count, 'palm crown LOD reduces distant triangle count');

  // Curved ringed trunk reaches crown offset cleanly
  const trunkSize = getBounds(trunkGeo);
  assert.ok(trunkSize.y > 7.5 && crownOffset.x > 1.0, 'palm trunk curves naturally toward crownshaft');
  assert.ok(coconuts.index!.count > 100, 'coconut cluster contains sculpted 3D drupes');

  frondNear.dispose();
  frondFar.dispose();
  crownNear.dispose();
  crownFar.dispose();
  trunkGeo.dispose();
  coconuts.dispose();
});

test('broadleaf tropical trees build exposed multi-branch skeletons and layered LOD leaf canopies', () => {
  const nearV0 = buildBroadleafTreeGeometries(0, 'near');
  const medV0 = buildBroadleafTreeGeometries(0, 'medium');
  const farV0 = buildBroadleafTreeGeometries(0, 'far');
  const nearV1 = buildBroadleafTreeGeometries(1, 'near');

  // Woody skeleton must spread horizontally across primary & secondary branches (not a thin cylinder)
  const branchBounds = getBounds(nearV0.branchGeo);
  assert.ok(branchBounds.x > 3.5 && branchBounds.z > 3.5, 'tree has wide spreading visible branches');
  assert.ok(branchBounds.y > 5.0, 'tree trunk & crown leader rise naturally');

  // Foliage LOD strictly decreases triangle complexity from near -> medium -> far
  const nTris = nearV0.foliageGeo.index!.count / 3;
  const mTris = medV0.foliageGeo.index!.count / 3;
  const fTris = farV0.foliageGeo.index!.count / 3;
  assert.ok(nTris > mTris && mTris > fTris && fTris > 150, `broadleaf LOD cascade: ${nTris} > ${mTris} > ${fTris}`);
  assert.ok(nearV1.foliageGeo.index!.count > 500, 'variant 1 broadleaf tree has rich individual 3D leaves');

  [
    nearV0.branchGeo,
    nearV0.foliageGeo,
    medV0.branchGeo,
    medV0.foliageGeo,
    farV0.branchGeo,
    farV0.foliageGeo,
    nearV1.branchGeo,
    nearV1.foliageGeo,
  ].forEach((g) => g.dispose());
});

test('undergrowth plants (ferns, shrubs, Alocasia, beach plants, 3D flowers) and 3D grass tufts are properly structured', () => {
  const fern = buildFernGeometry('near');
  const shrub = buildTropicalShrubGeometry('near');
  const alocasia = buildBroadleafGroundPlantGeometry();
  const beach = buildBeachPlantGeometry();
  const flowers = buildTropicalFlowerClusterGeometry();
  const grassNear = buildGrassTuftGeometry('near');
  const grassFar = buildGrassTuftGeometry('far');

  assert.ok(fern.index!.count / 3 > 400, 'sword fern has detailed individual pinnate leaflets');
  assert.ok(shrub.branchGeo.index!.count > 60 && shrub.foliageGeo.index!.count > 300, 'shrub has woody twigs + 3D leaves');
  assert.ok(alocasia.stemGeo.index!.count > 60 && alocasia.leafGeo.index!.count > 120, 'broadleaf plant has stalks + ribbed 3D leaves');
  assert.ok(beach.index!.count > 150, 'beach plant has curved coastal strap blades');
  assert.ok(flowers.index!.count > 100, 'tropical flowers have sculpted 3D cupped petals + stamen');
  assert.ok(grassNear.index!.count > grassFar.index!.count && grassFar.index!.count > 30, 'grass tufts have 3D multi-blade LODs');

  [
    fern,
    shrub.branchGeo,
    shrub.foliageGeo,
    alocasia.stemGeo,
    alocasia.leafGeo,
    beach,
    flowers,
    grassNear,
    grassFar,
  ].forEach((g) => g.dispose());
});

test('grass biome density is dense near mountain/meadow, sparse on beach, and zero inside house or ocean', () => {
  // Inside house footprint -> 0
  assert.equal(computeGrassDensityAt(0, 14), 0);
  // Deep ocean -> 0
  assert.equal(computeGrassDensityAt(0, 85), 0);

  // Average density in lush mountain foothills vs sandy beach zone
  let mtnSum = 0;
  let beachSum = 0;
  for (let i = -20; i <= 20; i += 4) {
    mtnSum += computeGrassDensityAt(i, -42);
    beachSum += computeGrassDensityAt(i, 33);
  }
  assert.ok(mtnSum > beachSum * 1.8, `grass should be denser near mountain (${mtnSum.toFixed(2)}) than beach (${beachSum.toFixed(2)})`);
});

test('LOD tier selector and storm wind kinematics behave monotonically', () => {
  assert.equal(computeLodTier(12, 34, 70), 'near');
  assert.equal(computeLodTier(50, 34, 70), 'medium');
  assert.equal(computeLodTier(95, 34, 70), 'far');

  const calm = computeWindShaderParams(0.35, 2.0);
  const storm = computeWindShaderParams(1.35, 2.0);
  assert.ok(storm.amplitude > calm.amplitude * 2.5, 'storm wind produces significantly stronger foliage sway');
  assert.ok(Math.abs(Math.hypot(storm.windDirX, storm.windDirZ) - 1) < 1e-4, 'wind direction stays normalized');
});
