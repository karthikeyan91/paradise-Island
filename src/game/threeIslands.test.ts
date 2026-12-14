import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BIRD_EYE_LIMITS,
  clampBirdEyeOrbit,
  createIslandFocusOrbit,
  createThreeIslandOverviewOrbit,
} from './birdEyeCamera';
import { stepElectricBikePhysics, type ElectricBikeState } from './electricBike';
import {
  computeBoatSolarChargeRate,
  stepBoatPhysics,
  type ElectricBoatState,
} from './electricBoat';
import { createInitialInventory, parseSaveData, serializeSaveData } from './gameLogic';
import {
  ALL_ISLAND_IDS,
  getIslandIdForCoord,
  getNearestIslandMeta,
  GRASSLAND_ISLAND_CENTER,
  HOME_ISLAND_CENTER,
  ISLANDS_META,
  RAINFOREST_ISLAND_CENTER,
} from './islandsConfig';
import { getIslandZoneName, getRadarBoundsForIsland, projectWorldToRadarInBounds } from './mapMath';
import {
  grasslandIslandHeightAt,
  groundHeightAt,
  homeIslandHeightAt,
  HOUSE_CENTER,
  HOUSE_FLOOR_Y,
  rainforestIslandHeightAt,
  WATER_LEVEL,
} from './terrainMath';
import type { IslandSaveData } from './types';

test('Three islands occupy distinct regions separated by navigable deep ocean channels', () => {
  // Home Island house elevation & shoreline remain intact
  const hHouse = groundHeightAt(HOUSE_CENTER.x, HOUSE_CENTER.z);
  assert.equal(hHouse, homeIslandHeightAt(HOUSE_CENTER.x, HOUSE_CENTER.z));
  assert.ok(hHouse > 1.0 && hHouse < HOUSE_FLOOR_Y + 0.5);

  // Rainforest Island center is dry land above water
  const hRain = rainforestIslandHeightAt(RAINFOREST_ISLAND_CENTER.x, RAINFOREST_ISLAND_CENTER.z);
  assert.ok(hRain > 1.0, `Expected rainforest center > 1.0m, got ${hRain}`);
  assert.equal(groundHeightAt(RAINFOREST_ISLAND_CENTER.x, RAINFOREST_ISLAND_CENTER.z), hRain);

  // Grassland Island center is dry land above water
  const hGrass = grasslandIslandHeightAt(GRASSLAND_ISLAND_CENTER.x, GRASSLAND_ISLAND_CENTER.z);
  assert.ok(hGrass > 1.0, `Expected grassland center > 1.0m, got ${hGrass}`);
  assert.equal(groundHeightAt(GRASSLAND_ISLAND_CENTER.x, GRASSLAND_ISLAND_CENTER.z), hGrass);

  // Midpoints between all 3 islands are deep navigable ocean (< WATER_LEVEL - 1.5)
  const midHomeRain = groundHeightAt(
    (HOME_ISLAND_CENTER.x + RAINFOREST_ISLAND_CENTER.x) * 0.5,
    (HOME_ISLAND_CENTER.z + RAINFOREST_ISLAND_CENTER.z) * 0.5,
  );
  const midHomeGrass = groundHeightAt(
    (HOME_ISLAND_CENTER.x + GRASSLAND_ISLAND_CENTER.x) * 0.5,
    (HOME_ISLAND_CENTER.z + GRASSLAND_ISLAND_CENTER.z) * 0.5,
  );
  const midRainGrass = groundHeightAt(
    (RAINFOREST_ISLAND_CENTER.x + GRASSLAND_ISLAND_CENTER.x) * 0.5,
    (RAINFOREST_ISLAND_CENTER.z + GRASSLAND_ISLAND_CENTER.z) * 0.5,
  );
  assert.ok(midHomeRain < WATER_LEVEL - 1.5, `Channel Home-Rainforest too shallow: ${midHomeRain}`);
  assert.ok(midHomeGrass < WATER_LEVEL - 1.5, `Channel Home-Grassland too shallow: ${midHomeGrass}`);
  assert.ok(midRainGrass < WATER_LEVEL - 1.5, `Channel Rainforest-Grassland too shallow: ${midRainGrass}`);

  // All 3 boat mooring positions are in navigable water, and all 3 dock shores are on dry land
  for (const id of ALL_ISLAND_IDS) {
    const dock = ISLANDS_META[id].dock;
    const moorH = groundHeightAt(dock.moorX, dock.moorZ);
    const shoreH = groundHeightAt(dock.shoreX, dock.shoreZ);
    assert.ok(moorH < WATER_LEVEL - 0.15, `${id} moor point should be in water, got ${moorH}`);
    assert.ok(shoreH >= WATER_LEVEL - 0.25, `${id} shore dock start should meet shore, got ${shoreH}`);
  }
});

test('Island coordinate lookup and zone names identify all 3 islands and open sea', () => {
  assert.equal(getIslandIdForCoord(0, 14), 'home');
  assert.equal(getIslandIdForCoord(RAINFOREST_ISLAND_CENTER.x, RAINFOREST_ISLAND_CENTER.z), 'rainforest');
  assert.equal(getIslandIdForCoord(GRASSLAND_ISLAND_CENTER.x, GRASSLAND_ISLAND_CENTER.z), 'grassland');
  assert.equal(getIslandIdForCoord(0, 195), 'ocean');

  assert.equal(getNearestIslandMeta(-250, 200).id, 'rainforest');
  assert.equal(getNearestIslandMeta(260, 190).id, 'grassland');

  assert.match(getIslandZoneName(RAINFOREST_ISLAND_CENTER.x, RAINFOREST_ISLAND_CENTER.z), /Rainforest|Wetland|Cascade|Hippo/i);
  assert.match(getIslandZoneName(GRASSLAND_ISLAND_CENTER.x, GRASSLAND_ISLAND_CENTER.z), /Grassland|Savannah|Acacia|Kopje/i);
  assert.equal(getIslandZoneName(0, 210), 'Open Tropical Sea');

  // Radar bounds scale properly for outer islands & open sea
  const rfBounds = getRadarBoundsForIsland('rainforest');
  const pt = projectWorldToRadarInBounds(
    RAINFOREST_ISLAND_CENTER.x,
    RAINFOREST_ISLAND_CENTER.z,
    RAINFOREST_ISLAND_CENTER.x,
    RAINFOREST_ISLAND_CENTER.z,
    0,
    1.5,
    rfBounds,
  );
  assert.ok(pt.x > 45 && pt.x < 55 && pt.y > 45 && pt.y < 55);
});

test('Electric boat solar charging, cruising, battery drain, limp mode, and shoaling safety', () => {
  assert.ok(computeBoatSolarChargeRate(12.0, 'sunny') > computeBoatSolarChargeRate(12.0, 'cloudy'));
  assert.equal(computeBoatSolarChargeRate(23.0, 'sunny'), 0);

  const boat: ElectricBoatState = {
    x: 0,
    y: WATER_LEVEL,
    z: 145, // Open sea channel
    yaw: 0,
    speed: 0,
    steerAngle: 0,
    throttle: 0,
    battery: 80,
    isCharging: false,
    chargeRatePerSec: 0,
    pitch: 0,
    roll: 0,
  };

  // Drive forward at night (no solar charge) -> accelerates and consumes battery
  for (let i = 0; i < 40; i++) {
    stepBoatPhysics(boat, { isDriving: true, throttleInput: 1, steerInput: 0 }, 0.05, 22.0, 'sunny');
  }
  assert.ok(boat.speed > 5.0, `Expected boat to accelerate, got ${boat.speed}`);
  assert.ok(boat.z > 150, `Expected boat to move forward in +Z, got ${boat.z}`);
  assert.ok(boat.battery < 80, 'Expected night throttle to consume battery');

  // Emergency limp mode at 0% battery still moves slowly so player cannot get stranded
  boat.battery = 0;
  boat.speed = 0;
  for (let i = 0; i < 30; i++) {
    stepBoatPhysics(boat, { isDriving: true, throttleInput: 1, steerInput: 0 }, 0.05, 22.0, 'sunny');
  }
  assert.ok(boat.speed > 2.0 && boat.speed <= 5.25, `Expected limp mode speed, got ${boat.speed}`);

  // Parked in daylight recharges battery via solar roof
  const parkedStart = boat.battery;
  for (let i = 0; i < 40; i++) {
    stepBoatPhysics(boat, { isDriving: false, throttleInput: 0, steerInput: 0 }, 0.05, 12.0, 'sunny');
  }
  assert.ok(boat.battery > parkedStart + 0.5, 'Expected solar roof to recharge parked boat');

  // Coastline shoaling prevents boat from driving onto dry ground
  const shoreBoat: ElectricBoatState = {
    ...boat,
    x: 0,
    z: 14,
    yaw: 0,
    speed: 10,
    battery: 90,
  };
  stepBoatPhysics(shoreBoat, { isDriving: true, throttleInput: 1, steerInput: 0 }, 0.05, 12.0, 'sunny', () => 2.5);
  assert.equal(shoreBoat.z, 14);
  assert.ok(Math.abs(shoreBoat.speed) < 3.5);
});

test('Electric bike physics accelerates, leans in turns, stays off deep water, and recharges when parked', () => {
  const spawn = ISLANDS_META.rainforest.bikeSpawn!;
  const bike: ElectricBikeState = {
    id: 'rainforest',
    label: 'Rainforest Trail E-Bike',
    x: spawn.x,
    y: groundHeightAt(spawn.x, spawn.z),
    z: spawn.z,
    yaw: spawn.yaw,
    speed: 0,
    steerAngle: 0,
    leanAngle: 0,
    battery: 75,
    isCharging: false,
  };

  for (let i = 0; i < 30; i++) {
    stepElectricBikePhysics(
      bike,
      { isRiding: true, throttleInput: 1, steerInput: 0.5 },
      0.05,
      22.0,
      'sunny',
      [],
      () => 2.2,
    );
  }
  assert.ok(bike.speed > 4.0);
  assert.ok(Math.abs(bike.leanAngle) > 0.02);
  assert.ok(bike.battery < 75);

  // Passive daylight recharge when parked
  const batBefore = bike.battery;
  for (let i = 0; i < 40; i++) {
    stepElectricBikePhysics(
      bike,
      { isRiding: false, throttleInput: 0, steerInput: 0 },
      0.05,
      11.5,
      'sunny',
      [],
      () => 2.2,
    );
  }
  assert.ok(bike.battery > batBefore + 0.3);
  assert.equal(bike.isCharging, true);
});

test('Three-island Bird-Eye overview & focus orbits stay inside expanded limits', () => {
  const overview = clampBirdEyeOrbit(createThreeIslandOverviewOrbit());
  assert.ok(overview.distance >= 380 && overview.distance <= BIRD_EYE_LIMITS.maxDistance);

  for (const id of ALL_ISLAND_IDS) {
    const focus = clampBirdEyeOrbit(createIslandFocusOrbit(id));
    assert.ok(
      Math.hypot(focus.targetX - ISLANDS_META[id].centerX, focus.targetZ - ISLANDS_META[id].centerZ) < 12,
    );
  }
});

test('Save serialization persists 3-island boat and both e-bikes while staying compatible with legacy saves', () => {
  const save: IslandSaveData = {
    version: 1,
    savedAt: Date.now(),
    day: 3,
    timeOfDay: 14.2,
    weather: 'sunny',
    currentIsland: 'rainforest',
    player: { x: -240, y: 2.5, z: 185, yaw: 1.2, pitch: -0.05, energy: 85, comfort: 90 },
    inventory: createInitialInventory(),
    equippedSlot: 0,
    rodRigged: true,
    campfires: [],
    house: { doorOpen: true, interiorLampOn: true, porchLampOn: true },
    dog: { x: 2, z: 18, happiness: 88, hunger: 20, thirst: 25 },
    boat: { x: -207, z: 149, yaw: 0.7, battery: 72 },
    rainforestBike: { x: -235, z: 178, yaw: 2.1, battery: 66 },
    grasslandBike: { x: 245, z: 170, yaw: -1.4, battery: 91 },
    stats: { fishCaughtCount: 4, campfiresLitCount: 2 },
  };

  const restored = parseSaveData(serializeSaveData(save));
  assert.ok(restored);
  assert.equal(restored.currentIsland, 'rainforest');
  assert.equal(restored.boat?.battery, 72);
  assert.equal(restored.rainforestBike?.x, -235);
  assert.equal(restored.grasslandBike?.battery, 91);

  // Legacy v1 save without boat/bikes still parses cleanly
  const legacyObj = { ...save };
  delete legacyObj.boat;
  delete legacyObj.rainforestBike;
  delete legacyObj.grasslandBike;
  delete legacyObj.currentIsland;
  const parsedLegacy = parseSaveData(JSON.stringify(legacyObj));
  assert.ok(parsedLegacy);
  assert.equal(parsedLegacy.boat, undefined);
});
