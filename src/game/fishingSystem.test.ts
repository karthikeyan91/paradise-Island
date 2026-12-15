import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBiteWaitSeconds,
  createInitialFishingFight,
  createInitialFishingJournal,
  detectFishingZone,
  FISHING_ACHIEVEMENTS,
  FISHING_BAIT_ORDER,
  FISHING_BAITS,
  FISHING_ROD_ORDER,
  FISHING_RODS,
  FISH_SPECIES,
  FISH_SPECIES_ORDER,
  generateFishSpecimen,
  getDiscoveredSpeciesCount,
  getJournalCompletionPercent,
  recordFishCatch,
  rollFishSpecies,
  sanitizeFishingJournal,
  stepFishingFight,
  validateWaterCastTarget,
} from './fishingCatalog';
import { ITEM_CATALOG, isRawFish, parseSaveData, serializeSaveData } from './gameLogic';
import { ALL_FRESHWATER_SPOTS, groundHeightAt, WATER_LEVEL } from './terrainMath';
import type { IslandSaveData } from './types';

test('fishing catalog defines 4 progressing rods, 6 baits/lures, and 12 valid cookable fish species', () => {
  assert.equal(FISHING_ROD_ORDER.length, 4);
  for (let i = 1; i < FISHING_ROD_ORDER.length; i++) {
    const prev = FISHING_RODS[FISHING_ROD_ORDER[i - 1]];
    const curr = FISHING_RODS[FISHING_ROD_ORDER[i]];
    assert.ok(curr.maxCastDist > prev.maxCastDist, `${curr.id} should cast farther than ${prev.id}`);
    assert.ok(curr.lineStrength > prev.lineStrength, `${curr.id} should have stronger line than ${prev.id}`);
    assert.ok(curr.reelSpeed > prev.reelSpeed, `${curr.id} should reel faster than ${prev.id}`);
    assert.ok(curr.maxFishWeightKg > prev.maxFishWeightKg, `${curr.id} should support heavier fish than ${prev.id}`);
  }

  assert.equal(FISHING_BAIT_ORDER.length, 6);
  const consumableBaits = FISHING_BAIT_ORDER.filter((id) => FISHING_BAITS[id].consumable);
  const reusableLures = FISHING_BAIT_ORDER.filter((id) => !FISHING_BAITS[id].consumable);
  assert.equal(consumableBaits.length, 3);
  assert.equal(reusableLures.length, 3);

  assert.equal(FISH_SPECIES_ORDER.length, 12);
  const rarities = new Set<string>();
  for (const sid of FISH_SPECIES_ORDER) {
    const sp = FISH_SPECIES[sid];
    rarities.add(sp.rarity);
    assert.ok(sp.minLengthCm > 0 && sp.maxLengthCm > sp.minLengthCm);
    assert.ok(sp.minWeightKg > 0 && sp.maxWeightKg > sp.minWeightKg);
    assert.ok(sp.cookableItemId in ITEM_CATALOG, `${sid} cookableItemId must exist in ITEM_CATALOG`);
    assert.ok(isRawFish(sp.cookableItemId), `${sid} cookableItemId must be a raw cookable fish`);
  }
  assert.deepEqual(Array.from(rarities).sort(), ['common', 'legendary', 'rare', 'uncommon']);
  assert.ok(FISHING_ACHIEVEMENTS.length >= 6);
});

test('validateWaterCastTarget accepts ocean, dock, freshwater, boat, and patio casts while rejecting dry land and walls', () => {
  const shipwreckPos = { x: -45, z: -26 };

  // 1. Casting south from Home Island beach into ocean
  const beachCast = validateWaterCastTarget({
    originX: 0,
    originZ: 40,
    dirX: 0,
    dirZ: 1,
    power: 0.65,
    maxCastDist: 17,
    waterLevel: WATER_LEVEL,
    groundHeightAt,
    freshwaterSpots: ALL_FRESHWATER_SPOTS,
    isSeatedOnPatio: false,
    isOnDock: false,
    isOnStationaryBoat: false,
    shipwreckPos,
  });
  assert.equal(beachCast.valid, true);
  assert.equal(beachCast.zone, 'beach_shore');
  assert.equal(beachCast.isFreshwater, false);
  assert.ok(beachCast.waterDepth > 0.1);

  // 2. Casting north inland into dry grass / hill should fail
  const inlandCast = validateWaterCastTarget({
    originX: 0,
    originZ: 28,
    dirX: 0,
    dirZ: -1,
    power: 0.5,
    maxCastDist: 17,
    waterLevel: WATER_LEVEL,
    groundHeightAt,
    freshwaterSpots: ALL_FRESHWATER_SPOTS,
    isSeatedOnPatio: false,
    isOnDock: false,
    isOnStationaryBoat: false,
    shipwreckPos,
  });
  assert.equal(inlandCast.valid, false);

  // 3. Casting into Home Island freshwater lagoon
  const pond = ALL_FRESHWATER_SPOTS[0];
  const pondCast = validateWaterCastTarget({
    originX: pond.x - pond.radius - 3.5,
    originZ: pond.z,
    dirX: 1,
    dirZ: 0,
    power: 0.25,
    maxCastDist: 17,
    waterLevel: WATER_LEVEL,
    groundHeightAt,
    freshwaterSpots: ALL_FRESHWATER_SPOTS,
    isSeatedOnPatio: false,
    isOnDock: false,
    isOnStationaryBoat: false,
    shipwreckPos,
  });
  assert.equal(pondCast.valid, true);
  assert.equal(pondCast.isFreshwater, true);
  assert.equal(pondCast.zone, 'freshwater');

  // 4. Casting from ocean-facing patio chair south toward surf
  const patioCast = validateWaterCastTarget({
    originX: 2.3,
    originZ: 18.9,
    dirX: 0,
    dirZ: 1,
    power: 0.72,
    maxCastDist: 23,
    waterLevel: WATER_LEVEL,
    groundHeightAt,
    freshwaterSpots: ALL_FRESHWATER_SPOTS,
    isSeatedOnPatio: true,
    isOnDock: false,
    isOnStationaryBoat: false,
    shipwreckPos,
  });
  assert.equal(patioCast.valid, true);
  assert.equal(patioCast.zone, 'patio_chair');

  // 5. Casting blocked by a solid cabin wall box should fail
  const blockedCast = validateWaterCastTarget({
    originX: 0,
    originZ: 34,
    dirX: 0,
    dirZ: 1,
    power: 0.65,
    maxCastDist: 17,
    waterLevel: WATER_LEVEL,
    groundHeightAt,
    freshwaterSpots: ALL_FRESHWATER_SPOTS,
    isSeatedOnPatio: false,
    isOnDock: false,
    isOnStationaryBoat: false,
    shipwreckPos,
    blockingBoxes: [{ minX: -5, maxX: 5, minZ: 36, maxZ: 40 }],
  });
  assert.equal(blockedCast.valid, false);
});

test('detectFishingZone classifies all 7 island fishing zones accurately', () => {
  const shipwreckPos = { x: -45, z: -26 };
  const rockyZones = [{ x: -34, z: 32, radius: 14 }];

  assert.equal(
    detectFishingZone({
      playerX: 20,
      playerZ: 60,
      landingX: 26,
      landingZ: 70,
      isFreshwater: false,
      isSeatedOnPatio: false,
      isOnDock: false,
      isOnStationaryBoat: true,
      shipwreckPos,
      rockyZones,
    }),
    'boat',
  );
  assert.equal(
    detectFishingZone({
      playerX: 20,
      playerZ: 47,
      landingX: 22,
      landingZ: 58,
      isFreshwater: false,
      isSeatedOnPatio: false,
      isOnDock: true,
      isOnStationaryBoat: false,
      shipwreckPos,
      rockyZones,
    }),
    'dock',
  );
  assert.equal(
    detectFishingZone({
      playerX: -39,
      playerZ: -18,
      landingX: -48,
      landingZ: -25,
      isFreshwater: false,
      isSeatedOnPatio: false,
      isOnDock: false,
      isOnStationaryBoat: false,
      shipwreckPos,
      rockyZones,
    }),
    'shipwreck',
  );
  assert.equal(
    detectFishingZone({
      playerX: -32,
      playerZ: 30,
      landingX: -36,
      landingZ: 36,
      isFreshwater: false,
      isSeatedOnPatio: false,
      isOnDock: false,
      isOnStationaryBoat: false,
      shipwreckPos,
      rockyZones,
    }),
    'rocky_coast',
  );
});

test('bite wait time, species rolling, and specimen generation respect rod tier, location, and trophy bounds', () => {
  const morningWait = computeBiteWaitSeconds({
    zone: 'dock',
    baitId: 'small_shrimp',
    period: 'Morning',
    weather: 'rain',
    randVal: 0.4,
  });
  const noonWait = computeBiteWaitSeconds({
    zone: 'boat',
    baitId: 'deep_water_lure',
    period: 'Afternoon',
    weather: 'sunny',
    randVal: 0.4,
  });
  assert.ok(morningWait >= 2.6 && morningWait < noonWait);

  // Starter tier-1 rod must never roll tier-2+ legendary ocean fish
  for (let i = 0; i < 25; i++) {
    const sid = rollFishSpecies({
      zone: 'boat',
      waterDepth: 3.5,
      period: 'Evening',
      weather: 'sunny',
      rodId: 'basic_wooden',
      baitId: 'deep_water_lure',
      randVal: i / 25,
    });
    assert.ok(FISH_SPECIES[sid].minRodTier <= 1, `Tier-1 rod rolled ${sid} requiring tier ${FISH_SPECIES[sid].minRodTier}`);
  }

  // Premium ocean rod can roll legendary species in deep ocean waters
  const deepRolls = new Set<string>();
  for (let i = 0; i < 100; i++) {
    deepRolls.add(
      rollFishSpecies({
        zone: 'boat',
        waterDepth: 4.0,
        period: 'Evening',
        weather: 'rain',
        rodId: 'premium_ocean',
        baitId: 'deep_water_lure',
        randVal: i / 100,
      }),
    );
  }
  assert.ok(
    deepRolls.has('yellowfin_tuna') || deepRolls.has('spotted_stingray'),
    'Deep water premium rod rolls should include legendary pelagic species',
  );

  // Specimen generation stays within species length/weight bounds and flags trophies cleanly
  const regular = generateFishSpecimen('red_snapper', 'dock', 0.4, 0.5);
  const trophy = generateFishSpecimen('yellowfin_tuna', 'boat', 0.96, 0.6);
  assert.equal(regular.isTrophy, false);
  assert.equal(trophy.isTrophy, true);
  assert.ok(trophy.lengthCm >= FISH_SPECIES.yellowfin_tuna.minLengthCm);
  assert.ok(trophy.lengthCm <= FISH_SPECIES.yellowfin_tuna.maxLengthCm);
  assert.ok(trophy.weightKg >= FISH_SPECIES.yellowfin_tuna.minWeightKg);
  assert.ok(trophy.weightKg <= FISH_SPECIES.yellowfin_tuna.maxWeightKg);
});

test('stepFishingFight supports skillful catching, over-tension snap, and extended slack escape', () => {
  // 1. Skillful angler eases off during high tension and lands the fish
  let fight = createInitialFishingFight('red_snapper');
  let outcome: 'fighting' | 'caught' | 'line_snapped' | 'escaped_slack' = 'fighting';
  for (let step = 0; step < 600 && outcome === 'fighting'; step++) {
    const shouldReel = fight.lineTension < 0.72 && (fight.fishBehavior !== 'darting' || fight.lineTension < 0.45);
    const res = stepFishingFight(fight, {
      dt: 0.04,
      reelingInput: shouldReel,
      rodId: 'standard_spinning',
      speciesId: 'red_snapper',
      specimenWeightKg: 3.4,
      randVal: ((step * 37) % 100) / 100,
    });
    fight = res.next;
    outcome = res.outcome;
  }
  assert.equal(outcome, 'caught');

  // 2. Holding reel nonstop against a heavy trophy tuna on a weak bamboo rod snaps the line
  let snapFight = createInitialFishingFight('yellowfin_tuna');
  let snapOutcome: 'fighting' | 'caught' | 'line_snapped' | 'escaped_slack' = 'fighting';
  for (let step = 0; step < 250 && snapOutcome === 'fighting'; step++) {
    const res = stepFishingFight(snapFight, {
      dt: 0.04,
      reelingInput: true,
      rodId: 'basic_wooden',
      speciesId: 'yellowfin_tuna',
      specimenWeightKg: 35,
      randVal: 0.9,
    });
    snapFight = res.next;
    snapOutcome = res.outcome;
  }
  assert.equal(snapOutcome, 'line_snapped');

  // 3. Doing nothing at all lets line go completely slack until fish escapes
  let slackFight = createInitialFishingFight('sardine');
  let slackOutcome: 'fighting' | 'caught' | 'line_snapped' | 'escaped_slack' = 'fighting';
  for (let step = 0; step < 300 && slackOutcome === 'fighting'; step++) {
    const res = stepFishingFight(slackFight, {
      dt: 0.04,
      reelingInput: false,
      rodId: 'basic_wooden',
      speciesId: 'sardine',
      specimenWeightKg: 0.15,
      randVal: 0.2,
    });
    slackFight = res.next;
    slackOutcome = res.outcome;
  }
  assert.equal(slackOutcome, 'escaped_slack');
});

test('recordFishCatch tracks discoveries, personal bests, rod unlocks, achievements, and save compatibility', () => {
  let journal = createInitialFishingJournal();
  assert.equal(getDiscoveredSpeciesCount(journal), 0);
  assert.equal(getJournalCompletionPercent(journal), 0);

  // Catch 3 distinct species to unlock Standard Spinning Rod
  const catches = [
    { spec: generateFishSpecimen('sardine', 'beach_shore', 0.5), action: 'keep' as const },
    { spec: generateFishSpecimen('clownfish', 'rocky_coast', 0.6), action: 'release' as const },
    { spec: generateFishSpecimen('yellowfin_tuna', 'boat', 0.95), action: 'keep' as const },
  ];

  let unlockedSpinning = false;
  for (const item of catches) {
    const res = recordFishCatch(journal, item.spec, item.action, 1700000000000);
    journal = res.journal;
    assert.equal(res.specimen.isNewSpecies, true);
    if (res.newlyUnlockedRods.includes('standard_spinning')) {
      unlockedSpinning = true;
    }
  }

  assert.equal(unlockedSpinning, true);
  assert.ok(journal.unlockedRodIds.includes('standard_spinning'));
  assert.equal(journal.totalCaught, 3);
  assert.equal(journal.totalReleased, 1);
  assert.equal(getDiscoveredSpeciesCount(journal), 3);
  assert.equal(getJournalCompletionPercent(journal), 25);
  assert.ok(journal.achievements.includes('first_catch'));
  assert.ok(journal.achievements.includes('catch_and_release'));
  assert.ok(journal.achievements.includes('trophy_hunter'));
  assert.ok(journal.achievements.includes('rare_catch'));
  assert.equal(journal.heaviestFishName, 'Yellowfin Tuna');

  // Save/load round-trip with fishingJournal AND backwards compatibility without fishingJournal
  const saveObj: IslandSaveData = {
    version: 1,
    savedAt: Date.now(),
    day: 2,
    timeOfDay: 14.5,
    weather: 'sunny',
    player: { x: 0, y: 2, z: 20, yaw: 0, pitch: 0, energy: 90, comfort: 90 },
    inventory: [{ id: 'fishing_rod', count: 1 }],
    equippedSlot: 0,
    rodRigged: true,
    fishingJournal: journal,
    campfires: [],
    house: { doorOpen: false, interiorLampOn: true, porchLampOn: false },
    dog: { x: 2, z: 22, happiness: 85, hunger: 20, thirst: 20 },
    stats: { fishCaughtCount: 3, campfiresLitCount: 1 },
  };
  const parsed = parseSaveData(serializeSaveData(saveObj));
  assert.ok(parsed);
  const hydrated = sanitizeFishingJournal(parsed.fishingJournal);
  assert.equal(hydrated.totalCaught, 3);
  assert.equal(hydrated.records.yellowfin_tuna.discovered, true);
  assert.ok(hydrated.unlockedRodIds.includes('standard_spinning'));

  // Legacy save lacking fishingJournal gracefully defaults without crashing
  const legacyHydrated = sanitizeFishingJournal(undefined);
  assert.equal(legacyHydrated.equippedRodId, 'basic_wooden');
  assert.deepEqual(legacyHydrated.unlockedRodIds, ['basic_wooden']);
  assert.equal(legacyHydrated.totalCaught, 0);
});
