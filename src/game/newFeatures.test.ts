import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClampedDogHeadTracking,
  createDogDetectionMemory,
  DOG_HEAD_LIMITS,
  evaluateDogWildlifeDetection,
  wrapAngleRad,
  type WildlifeEntity,
} from './wildlifeDetection';
import { getHouseRainShelterVolume, isPointUnderRainShelter } from './rainShelter';
import {
  computeScooterShedColliders,
  computeScooterShedRainShelter,
  SCOOTER_SHED_SPEC,
} from './solarScooter';
import {
  computeShipwreckFloorY,
  resolveShipwreckHorizontalCollision,
  SHIPWRECK_POS,
} from './shipwreck';
import { ITEM_CATALOG } from './gameLogic';
import { getIslandZoneName } from './mapMath';
import { HOUSE_CENTER, HOUSE_FLOOR_Y } from './terrainMath';

test('wrapAngleRad wraps angles cleanly onto [-PI, PI] with zero 360-degree discontinuities', () => {
  assert.ok(Math.abs(wrapAngleRad(Math.PI * 2)) < 1e-6);
  assert.ok(Math.abs(wrapAngleRad(-Math.PI * 2)) < 1e-6);
  assert.ok(Math.abs(wrapAngleRad(Math.PI + 0.1) - (-Math.PI + 0.1)) < 1e-6);
  assert.ok(Math.abs(wrapAngleRad(-Math.PI - 0.1) - (Math.PI - 0.1)) < 1e-6);
});

test('dog head tracking never spins 360 degrees across PI boundary and enforces anatomical yaw/pitch clamps', () => {
  let lookYaw = 0;
  let lookPitch = 0;
  let maxStep = 0;

  for (let i = 0; i < 40; i++) {
    const targetAng = Math.PI - 0.35 + (i / 39) * 0.7; // Sweeps straight across PI -> -PI!
    const targetX = Math.sin(targetAng) * 4.0;
    const targetZ = Math.cos(targetAng) * 4.0;
    const prevYaw = lookYaw;

    const next = computeClampedDogHeadTracking({
      dogX: 0,
      dogY: 0,
      dogZ: 0,
      dogYaw: Math.PI - 0.02,
      target: { x: targetX, y: 1.5, z: targetZ },
      allowLookAt: true,
      posture: 'standing',
      currentLookYaw: lookYaw,
      currentLookPitch: lookPitch,
      dt: 0.016,
    });

    const totalBoneYaw = next.neck1Yaw + next.neck2Yaw + next.headYaw;
    maxStep = Math.max(maxStep, Math.abs(next.lookYaw - prevYaw));
    assert.ok(Math.abs(next.lookYaw) <= DOG_HEAD_LIMITS.maxTotalYaw + 0.01, `lookYaw ${next.lookYaw} exceeded clamp`);
    assert.ok(Math.abs(totalBoneYaw) <= DOG_HEAD_LIMITS.maxTotalYaw + 0.02, `Total bone yaw ${totalBoneYaw} exceeded clamp`);
    assert.ok(Math.abs(next.headYaw) <= DOG_HEAD_LIMITS.maxHeadYaw + 0.001);
    assert.ok(next.lookPitch >= DOG_HEAD_LIMITS.minPitch - 0.01 && next.lookPitch <= DOG_HEAD_LIMITS.maxPitch + 0.01);

    lookYaw = next.lookYaw;
    lookPitch = next.lookPitch;
  }

  assert.ok(maxStep < 0.25, `Detected abrupt head-spin discontinuity of ${maxStep} rad in one frame`);

  // Target directly behind the dog returns smoothly toward neutral rather than twisting backward
  const behind = computeClampedDogHeadTracking({
    dogX: 0,
    dogY: 0,
    dogZ: 0,
    dogYaw: 0, // facing +Z
    target: { x: 0, y: 1.5, z: -5.0 }, // directly behind!
    allowLookAt: true,
    posture: 'standing',
    currentLookYaw: 0.8,
    currentLookPitch: 0.2,
    dt: 0.25,
  });
  assert.equal(behind.inViewCone, false);
  assert.ok(Math.abs(behind.lookYaw) < 0.8, 'Head yaw should relax toward neutral when target is behind');
});

test('wildlife detection brain enforces crocodile > player command > crab/dolphin priority and cooldown throttling', () => {
  const memory = createDogDetectionMemory();
  const crab: WildlifeEntity = {
    id: 'crab_1',
    species: 'crab',
    threatLevel: 'curious',
    label: 'Beach Crab',
    x: 0,
    y: 0.4,
    z: 3.0,
    vx: 0,
    vz: 0,
    active: true,
    visible: true,
  };
  const croc: WildlifeEntity = {
    id: 'croc_1',
    species: 'crocodile',
    threatLevel: 'danger',
    label: 'Shoreline Crocodile',
    x: 0,
    y: 0.2,
    z: 9.0,
    vx: 0,
    vz: 0,
    active: true,
    visible: true,
  };

  // 1. Crocodile overrides even active player command AND closer crab!
  const dangerRes = evaluateDogWildlifeDetection({
    dogX: 0,
    dogZ: 0,
    dogYaw: 0, // facing +Z
    playerX: 0,
    playerZ: -2,
    hasActivePlayerCommand: true,
    isSleeping: false,
    entities: [crab, croc],
    memory,
    dt: 0.016,
  });
  assert.equal(dangerRes.priorityMode, 'danger_crocodile');
  assert.equal(dangerRes.targetEntity?.id, 'croc_1');
  assert.equal(dangerRes.triggeredVocal, 'warning_crocodile');

  // 2. Immediate next tick respects bark cooldown (no audio spam!)
  const cooldownRes = evaluateDogWildlifeDetection({
    dogX: 0,
    dogZ: 0,
    dogYaw: 0,
    playerX: 0,
    playerZ: -2,
    hasActivePlayerCommand: false,
    isSleeping: false,
    entities: [crab, croc],
    memory,
    dt: 0.1,
  });
  assert.equal(cooldownRes.priorityMode, 'danger_crocodile');
  assert.equal(cooldownRes.triggeredVocal, null);

  // 3. Without crocodile, active player command takes priority over curious crab
  const cmdRes = evaluateDogWildlifeDetection({
    dogX: 0,
    dogZ: 0,
    dogYaw: 0,
    playerX: 0,
    playerZ: -2,
    hasActivePlayerCommand: true,
    isSleeping: false,
    entities: [crab],
    memory,
    dt: 5.0,
  });
  assert.equal(cmdRes.priorityMode, 'player_command');

  // 4. Without crocodile or command, crab triggers curious_crab reaction
  const crabRes = evaluateDogWildlifeDetection({
    dogX: 0,
    dogZ: 0,
    dogYaw: 0,
    playerX: 0,
    playerZ: -2,
    hasActivePlayerCommand: false,
    isSleeping: false,
    entities: [crab],
    memory,
    dt: 5.0,
  });
  assert.equal(crabRes.priorityMode, 'curious_crab');
  assert.equal(crabRes.triggeredVocal, 'curious_crab');
});

test('rain shelter volumes strictly exclude rain inside cabin & under scooter shed while keeping outdoor rain visible', () => {
  const shelters = [getHouseRainShelterVolume(), computeScooterShedRainShelter()];

  // Inside cabin center & bed -> MUST block rain
  assert.equal(
    isPointUnderRainShelter(HOUSE_CENTER.x, HOUSE_FLOOR_Y + 1.5, HOUSE_CENTER.z, shelters).sheltered,
    true,
  );
  assert.equal(
    isPointUnderRainShelter(HOUSE_CENTER.x - 2.5, HOUSE_FLOOR_Y + 2.0, HOUSE_CENTER.z - 2.0, shelters).sheltered,
    true,
  );
  // Underneath scooter parking shed roof -> MUST block rain
  assert.equal(
    isPointUnderRainShelter(SCOOTER_SHED_SPEC.centerX, 2.8, SCOOTER_SHED_SPEC.centerZ, shelters).sheltered,
    true,
  );

  // Outdoors just outside the cabin front porch & windows -> MUST allow rain so it is visible through windows!
  assert.equal(
    isPointUnderRainShelter(HOUSE_CENTER.x, HOUSE_FLOOR_Y + 1.5, HOUSE_CENTER.z + 8.5, shelters).sheltered,
    false,
  );
  assert.equal(
    isPointUnderRainShelter(HOUSE_CENTER.x - 7.0, HOUSE_FLOOR_Y + 1.5, HOUSE_CENTER.z, shelters).sheltered,
    false,
  );
  // High sky above cabin roof -> MUST allow falling rain above the roof
  assert.equal(
    isPointUnderRainShelter(HOUSE_CENTER.x, HOUSE_FLOOR_Y + 9.0, HOUSE_CENTER.z, shelters).sheltered,
    false,
  );
});

test('scooter parking shed provides wide unobstructed drive-through clearance around parked scooter', () => {
  const colliders = computeScooterShedColliders();
  const sx = SCOOTER_SHED_SPEC.scooterInitX;
  const sz = SCOOTER_SHED_SPEC.scooterInitZ;
  const scooterRad = 0.65;

  // Scooter spawn point must not intersect any shed post or rear utility wall
  for (const box of colliders) {
    const cx = Math.max(box.minX, Math.min(sx, box.maxX));
    const cz = Math.max(box.minZ, Math.min(sz, box.maxZ));
    const dist = Math.hypot(sx - cx, sz - cz);
    assert.ok(dist > scooterRad, `Scooter spawn too close to shed collider (${dist.toFixed(2)}m)`);
  }

  // Front drive-out lane straight South (+Z) from scooter center must stay clear for 5 meters
  for (let dz = 0.5; dz <= 4.5; dz += 0.5) {
    const testZ = sz + dz;
    for (const box of colliders) {
      const cx = Math.max(box.minX, Math.min(sx, box.maxX));
      const cz = Math.max(box.minZ, Math.min(testZ, box.maxZ));
      const dist = Math.hypot(sx - cx, testZ - cz);
      assert.ok(dist > 0.75, `Front exit lane blocked at dz=${dz}m (dist=${dist.toFixed(2)}m)`);
    }
  }
});

test('explorable shipwreck offers walkable ramp/deck/hold floors, open access, and discovery items', () => {
  const midY = computeShipwreckFloorY(SHIPWRECK_POS.x, SHIPWRECK_POS.z);
  assert.ok(midY !== null && Number.isFinite(midY), 'Expected walkable main deck elevation at ship center');

  // Far away on the beach should return null
  assert.equal(computeShipwreckFloorY(0, 30), null);

  // Solid starboard outer hull should push player back smoothly without NaN
  const res = resolveShipwreckHorizontalCollision(SHIPWRECK_POS.x, SHIPWRECK_POS.z, 0.4);
  assert.ok(Number.isFinite(res.x) && Number.isFinite(res.z));

  // New shipwreck discovery items exist in ITEM_CATALOG & zone map recognizes Shipwreck Cove
  assert.equal(ITEM_CATALOG.old_compass.name, 'Weathered Brass Compass');
  assert.equal(ITEM_CATALOG.ship_journal.name, "Captain's Logbook");
  assert.equal(ITEM_CATALOG.old_map.name, 'Tattered Sea Chart');
  assert.equal(getIslandZoneName(SHIPWRECK_POS.x, SHIPWRECK_POS.z), 'Shipwreck Cove');
});
