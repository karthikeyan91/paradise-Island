import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUSE_CENTER, MOUNTAIN_CENTER } from './terrainMath';
import { getIslandZoneName, mapNormToWorld, worldToMapNorm } from './mapMath';

test('worldToMapNorm maps North (-Z) to top and East (+X) to right and round-trips accurately', () => {
  const house = worldToMapNorm(HOUSE_CENTER.x, HOUSE_CENTER.z);
  const mountain = worldToMapNorm(MOUNTAIN_CENTER.x, MOUNTAIN_CENTER.z);
  const east = worldToMapNorm(45, HOUSE_CENTER.z);
  const west = worldToMapNorm(-45, HOUSE_CENTER.z);

  assert.equal(house.inBounds, true);
  assert.equal(mountain.inBounds, true);
  assert.ok(mountain.v < house.v, 'mountain (-Z) sits north/above the house on the minimap');
  assert.ok(east.u > house.u && west.u < house.u, 'east (+X) sits right and west (-X) sits left');

  const rt = mapNormToWorld(house.u, house.v);
  assert.ok(Math.abs(rt.x - HOUSE_CENTER.x) < 1e-6);
  assert.ok(Math.abs(rt.z - HOUSE_CENTER.z) < 1e-6);
});

test('worldToMapNorm clamps far ocean coordinates gracefully within visible rim', () => {
  const farOut = worldToMapNorm(500, -500);
  assert.equal(farOut.inBounds, false);
  assert.ok(farOut.u <= 0.97 && farOut.v >= 0.03);
});

test('getIslandZoneName identifies cabin, beach, freshwater pools, meadow, mountain, and ocean', () => {
  assert.equal(getIslandZoneName(HOUSE_CENTER.x, HOUSE_CENTER.z), 'Wooden Cabin');
  assert.equal(getIslandZoneName(0, 36), 'South Beach Cove');
  assert.equal(getIslandZoneName(-16, -2), 'Mountain Spring');
  assert.equal(getIslandZoneName(0, -14), 'Open Meadow');
  assert.equal(getIslandZoneName(MOUNTAIN_CENTER.x, MOUNTAIN_CENTER.z), 'Mountain Peak');
  assert.equal(getIslandZoneName(0, 82), 'Tropical Ocean');
});
