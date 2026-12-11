import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groundHeightAt,
  HOUSE_CENTER,
  MOUNTAIN_CENTER,
  isSuitableForCampfire,
  isNearOceanShore,
  surfaceTypeAt,
  FRESHWATER_SPOTS,
} from './terrainMath';
import {
  addItem,
  consumeItem,
  createInitialInventory,
  getItemCount,
  CRAFT_RECIPES,
  applyCraftRecipe,
  advanceCampfireConstruction,
  pickRandomFish,
  startCookingOnCampfire,
  stepCookingProgress,
  chooseNextDogBehavior,
  resolveDogObstacles,
  getTimePeriod,
  formatTimeOfDay,
  getWeatherProfile,
  serializeSaveData,
  parseSaveData,
} from './gameLogic';
import { applyStickDeadzone, formatControllerLabel, isDualSenseId } from './dualSenseController';
import { computeSolarChargeRate } from './solarScooter';
import type { CampfireData, DogStateData, IslandSaveData } from './types';

test('terrain heightfield places mountain behind house, beach in front, and ocean beyond island', () => {
  const houseGround = groundHeightAt(HOUSE_CENTER.x, HOUSE_CENTER.z);
  const mountainPeak = groundHeightAt(MOUNTAIN_CENTER.x, MOUNTAIN_CENTER.z);
  const deepOcean = groundHeightAt(140, 140);

  assert.ok(houseGround > 1.5 && houseGround < 2.6, `Expected flat house terrace, got ${houseGround}`);
  assert.ok(mountainPeak > 20, `Expected tall mountain peak > 20m, got ${mountainPeak}`);
  assert.ok(deepOcean < -1.0, `Expected deep ocean outside island, got ${deepOcean}`);
  assert.equal(surfaceTypeAt(HOUSE_CENTER.x, HOUSE_CENTER.z), 'wood');
  assert.equal(surfaceTypeAt(FRESHWATER_SPOTS[0].x, FRESHWATER_SPOTS[0].z), 'freshwater');
  assert.equal(surfaceTypeAt(120, 0), 'ocean');
});

test('campfire suitability rejects inside house, ocean, and freshwater, but allows dry beach', () => {
  assert.equal(isSuitableForCampfire(HOUSE_CENTER.x, HOUSE_CENTER.z).ok, false);
  assert.equal(isSuitableForCampfire(FRESHWATER_SPOTS[0].x, FRESHWATER_SPOTS[0].z).ok, false);
  assert.equal(isSuitableForCampfire(110, 0).ok, false);
  assert.equal(isSuitableForCampfire(6, 29).ok, true);
  assert.equal(isNearOceanShore(0, 44), true);
});

test('inventory add/consume and crafting recipes work accurately', () => {
  let inv = createInitialInventory();
  const initialStones = getItemCount(inv, 'stone');
  inv = addItem(inv, 'stone', 3);
  assert.equal(getItemCount(inv, 'stone'), initialStones + 3);

  const consumed = consumeItem(inv, 'stone', 2);
  assert.equal(consumed.ok, true);
  assert.equal(getItemCount(consumed.inventory, 'stone'), initialStones + 1);

  const grillRecipe = CRAFT_RECIPES.find((r) => r.id === 'craft_grill')!;
  const crafted = applyCraftRecipe(consumed.inventory, grillRecipe);
  assert.equal(crafted.ok, true);
  assert.equal(getItemCount(crafted.inventory, 'cooking_grill'), 1);
});

test('campfire progresses through stones -> kindling -> lit and cooks raw fish', () => {
  let inv = createInitialInventory();
  let fire: CampfireData = {
    id: 'cf_1',
    x: 6,
    y: 1.5,
    z: 29,
    stage: 'stones',
    fuel: 0,
    hasGrill: false,
    cooking: null,
  };

  const step1 = advanceCampfireConstruction(fire, inv, 'branch');
  assert.equal(step1.changed, true);
  assert.equal(step1.campfire.stage, 'kindling');
  fire = step1.campfire;
  inv = step1.inventory;

  const step2 = advanceCampfireConstruction(fire, inv, 'fire_starter');
  assert.equal(step2.changed, true);
  assert.equal(step2.campfire.stage, 'lit');
  assert.ok(step2.campfire.fuel > 50);
  fire = step2.campfire;

  const cookStart = startCookingOnCampfire(fire, 'raw_snapper', 'direct');
  assert.equal(cookStart.ok, true);
  fire = cookStart.campfire;

  let finished = false;
  for (let i = 0; i < 20; i++) {
    const res = stepCookingProgress(fire, 0.5);
    fire = res.campfire;
    if (res.justFinished) finished = true;
  }
  assert.equal(finished, true);
  assert.equal(fire.cooking?.done, true);
});

test('fishing picks valid fish varieties across random range', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    seen.add(pickRandomFish(i / 20));
  }
  assert.ok(seen.size >= 4, 'Should sample multiple fish varieties');
});

test('dog AI reacts to fetch, call, campfire, night sleep, and thirst', () => {
  const baseDog: DogStateData = {
    x: 2,
    y: 2,
    z: 22,
    yaw: 0,
    behavior: 'FOLLOW',
    happiness: 75,
    thirst: 20,
    hunger: 20,
    stateTimer: 5,
    hasBallInMouth: false,
  };

  assert.equal(
    chooseNextDogBehavior({
      dog: baseDog,
      playerPos: { x: 0, z: 22 },
      litCampfire: null,
      timeOfDay: 10,
      hasActiveFetchTarget: true,
      playerCalled: false,
      randVal: 0.2,
    }),
    'FETCH',
  );

  assert.equal(
    chooseNextDogBehavior({
      dog: baseDog,
      playerPos: { x: 6, z: 28 },
      litCampfire: { x: 8, z: 29 },
      timeOfDay: 18,
      hasActiveFetchTarget: false,
      playerCalled: false,
      randVal: 0.2,
    }),
    'SIT_CAMPFIRE',
  );

  assert.equal(
    chooseNextDogBehavior({
      dog: baseDog,
      playerPos: { x: 1, z: 16 },
      litCampfire: null,
      timeOfDay: 22.5,
      hasActiveFetchTarget: false,
      playerCalled: false,
      randVal: 0.2,
    }),
    'SLEEP_HOUSE',
  );

  assert.equal(
    chooseNextDogBehavior({
      dog: { ...baseDog, thirst: 85 },
      playerPos: { x: 0, z: 22 },
      litCampfire: null,
      timeOfDay: 14,
      hasActiveFetchTarget: false,
      playerCalled: false,
      randVal: 0.2,
    }),
    'DRINK_WATER',
  );

  assert.equal(
    chooseNextDogBehavior({
      dog: baseDog,
      playerPos: { x: 0, z: 22 },
      litCampfire: null,
      timeOfDay: 14,
      hasActiveFetchTarget: false,
      playerCalled: false,
      randVal: 0.2,
      playerIsSeated: true,
    }),
    'LIE_DOWN',
  );

  assert.equal(
    chooseNextDogBehavior({
      dog: baseDog,
      playerPos: { x: 0, z: 22 },
      litCampfire: null,
      timeOfDay: 14,
      hasActiveFetchTarget: false,
      playerCalled: false,
      randVal: 0.15,
      playerIdleTime: 6.0,
    }),
    'SNIFF',
  );

  // Obstacle avoidance pushes dog smoothly outside tree trunks and closed walls
  const pushed = resolveDogObstacles(
    5.1,
    10.0,
    0.42,
    [{ x: 5.0, z: 10.0, radius: 0.5 }],
    [{ minX: 0, maxX: 2, minZ: 0, maxZ: 2 }],
    false,
  );
  assert.ok(Math.hypot(pushed.x - 5.0, pushed.z - 10.0) >= 0.91);
});

test('day/night periods, clock formatting, weather profiles, and save round-trip work', () => {
  assert.equal(getTimePeriod(7.5), 'Morning');
  assert.equal(getTimePeriod(13.0), 'Afternoon');
  assert.equal(getTimePeriod(18.0), 'Evening');
  assert.equal(getTimePeriod(23.0), 'Night');
  assert.equal(formatTimeOfDay(7.5), '7:30 AM');
  assert.equal(formatTimeOfDay(18.25), '6:15 PM');

  const storm = getWeatherProfile('thunderstorm');
  const sunny = getWeatherProfile('sunny');
  assert.ok(storm.windStrength > sunny.windStrength);
  assert.ok(storm.rainIntensity > 0.8);

  const sampleSave: IslandSaveData = {
    version: 1,
    savedAt: 1700000000,
    day: 3,
    timeOfDay: 17.5,
    weather: 'cloudy',
    player: { x: 0, y: 2.75, z: 14, yaw: 0, pitch: 0, energy: 88, comfort: 92 },
    inventory: createInitialInventory(),
    equippedSlot: 3,
    rodRigged: true,
    campfires: [],
    house: { doorOpen: true, interiorLampOn: true, porchLampOn: true },
    dog: { x: 2, z: 20, happiness: 85, hunger: 15, thirst: 25 },
    stats: { fishCaughtCount: 4, campfiresLitCount: 2 },
  };
  const restored = parseSaveData(serializeSaveData(sampleSave));
  assert.deepEqual(restored, sampleSave);
  assert.equal(parseSaveData('invalid-json'), null);
});

test('far mountain leaves a wide flat meadow gap behind the house', () => {
  const gapDist = HOUSE_CENTER.z - MOUNTAIN_CENTER.z;
  assert.ok(gapDist >= 80, `Expected mountain >= 80m behind house, got ${gapDist}`);
  const midBackyardH = groundHeightAt(0, -18);
  assert.ok(midBackyardH < 4.5, `Expected gentle meadow behind house at z=-18, got ${midBackyardH}`);
});

test('DualSense deadzone, controller identification, and solar scooter charging math behave accurately', () => {
  assert.deepEqual(applyStickDeadzone(0.05, -0.05), { x: 0, y: 0 });
  const fullRight = applyStickDeadzone(1, 0);
  assert.ok(Math.abs(fullRight.x - 1) < 0.001 && Math.abs(fullRight.y) < 0.001);
  assert.equal(isDualSenseId('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), true);
  assert.equal(formatControllerLabel('DualSense Wireless Controller (054c:0ce6)'), 'PS5 DualSense');

  const dockNoon = computeSolarChargeRate(12.25, 'sunny', true);
  const sunNoon = computeSolarChargeRate(12.25, 'sunny', false);
  const rainNoon = computeSolarChargeRate(12.25, 'rain', true);
  const midnight = computeSolarChargeRate(23.0, 'sunny', true);
  assert.ok(dockNoon > sunNoon * 2.5, 'Solar dock should charge significantly faster than onboard mini panel');
  assert.ok(sunNoon > rainNoon && rainNoon > 0);
  assert.equal(midnight, 0, 'No solar charging at midnight');
});
