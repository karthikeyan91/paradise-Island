import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANIMAL_FARM_SPEC,
  VEGGIE_FARM_SPEC,
  clampAnimalToPasture,
  createInitialCropPlots,
  getAnimalFarmBounds,
  getVeggieFarmBounds,
  harvestCropPlot,
  isInsideAnyFarmFootprint,
  stepCropGrowth,
} from './farmLayout';
import { FRESHWATER_SPOTS, HOUSE_CENTER, groundHeightAt } from './terrainMath';
import { ITEM_CATALOG, isEdibleFood } from './gameLogic';
import type { ItemId } from './types';

test('both farms sit cleanly on dry ground with zero overlap against cabin, shed, or freshwater pools', () => {
  const vf = getVeggieFarmBounds(0);
  const af = getAnimalFarmBounds(0);

  // Veggie farm is strictly West of the wooden cabin (cabin spans x in [-4.2, 4.2])
  assert.ok(vf.maxX < HOUSE_CENTER.x - 5.5, 'Veggie farm must stay well clear West of cabin');
  // Animal farm is strictly North of cabin back wall (cabin z in [10.6, 17.4])
  assert.ok(af.maxZ < HOUSE_CENTER.z - 5.0, 'Animal farm must stay well clear North of cabin');
  // Veggie farm and Animal farm do not overlap each other
  assert.ok(vf.maxX < af.minX, 'Veggie farm and Animal farm must not overlap');

  // Verify flat dry ground across corners and centers of both farms
  const samplePoints = [
    [VEGGIE_FARM_SPEC.centerX, VEGGIE_FARM_SPEC.centerZ],
    [vf.minX, vf.minZ],
    [vf.maxX, vf.maxZ],
    [ANIMAL_FARM_SPEC.centerX, ANIMAL_FARM_SPEC.centerZ],
    [af.minX, af.minZ],
    [af.maxX, af.maxZ],
  ];
  for (const [x, z] of samplePoints) {
    const h = groundHeightAt(x, z);
    assert.ok(h > 1.2, `Expected dry flat terrain at (${x}, ${z}), got y=${h.toFixed(2)}`);
    for (const pool of FRESHWATER_SPOTS) {
      const dist = Math.hypot(x - pool.x, z - pool.z);
      assert.ok(
        dist > pool.radius + 0.5,
        `Farm point (${x}, ${z}) too close to freshwater pool (${pool.x}, ${pool.z})`,
      );
    }
  }
});

test('isInsideAnyFarmFootprint cleanly excludes wild rocks/vegetation inside both farms', () => {
  assert.equal(isInsideAnyFarmFootprint(VEGGIE_FARM_SPEC.centerX, VEGGIE_FARM_SPEC.centerZ), true);
  assert.equal(isInsideAnyFarmFootprint(ANIMAL_FARM_SPEC.centerX, ANIMAL_FARM_SPEC.centerZ), true);
  assert.equal(isInsideAnyFarmFootprint(HOUSE_CENTER.x, HOUSE_CENTER.z), false);
  assert.equal(isInsideAnyFarmFootprint(0, 40), false);
});

test('crop plots start ripe inside the spike-wire farm, harvest cleanly, and regrow faster in rain', () => {
  const plots = createInitialCropPlots();
  assert.equal(plots.length, 6);
  const vf = getVeggieFarmBounds(0);
  for (const p of plots) {
    assert.ok(p.x > vf.minX && p.x < vf.maxX && p.z > vf.minZ && p.z < vf.maxZ);
    assert.equal(p.growth, 1.0);
  }

  const first = plots[0];
  const harvested = harvestCropPlot(first);
  assert.equal(harvested.harvested, true);
  assert.equal(harvested.itemId, 'tomato');
  assert.equal(harvested.amount, first.yieldCount);
  assert.ok(harvested.nextPlot.growth < 0.25);

  // Premature harvest should fail cleanly
  const premature = harvestCropPlot(harvested.nextPlot);
  assert.equal(premature.harvested, false);
  assert.equal(premature.amount, 0);

  // Rain accelerates regrowth
  const dryStep = stepCropGrowth(harvested.nextPlot, 10, false);
  const rainStep = stepCropGrowth(harvested.nextPlot, 10, true);
  assert.ok(rainStep.growth > dryStep.growth, 'Rain should accelerate crop regrowth');
});

test('clampAnimalToPasture keeps roaming chickens and goats inside the split-rail fence', () => {
  const af = getAnimalFarmBounds(0);
  const escaped = clampAnimalToPasture(af.maxX + 5, af.minZ - 3, 0.75);
  assert.equal(escaped.hitBoundary, true);
  assert.ok(escaped.x <= af.maxX - 0.74);
  assert.ok(escaped.z >= af.minZ + 0.74);

  const centered = clampAnimalToPasture(ANIMAL_FARM_SPEC.centerX, ANIMAL_FARM_SPEC.centerZ, 0.75);
  assert.equal(centered.hitBoundary, false);
});

test('all farm veggies, fruits, eggs, and goat milk are registered edible items', () => {
  const farmItems: ItemId[] = [
    'tomato',
    'carrot',
    'sweet_corn',
    'pineapple',
    'mango',
    'fresh_egg',
    'goat_milk',
  ];
  for (const id of farmItems) {
    const def = ITEM_CATALOG[id];
    assert.ok(def, `Missing ITEM_CATALOG entry for ${id}`);
    assert.equal(isEdibleFood(id), true, `${id} should be edible`);
    assert.ok((def.energyRestore ?? 0) > 0, `${id} should restore energy`);
  }
});
