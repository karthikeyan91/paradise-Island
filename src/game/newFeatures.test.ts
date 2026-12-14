import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BIRD_EYE_LIMITS,
  applyCursorAnchoredZoom,
  applyScreenDragPan,
  clampBirdEyeOrbit,
  computeBirdEyeCameraTransform,
  createDefaultBirdEyeOrbit,
  intersectRayWithIslandSurface,
} from './birdEyeCamera';
import { getHouseRainShelterVolume, isPointUnderRainShelter } from './rainShelter';
import { HOUSE_ARCH } from './house/houseArchitecture';
import { HOUSE_CENTER, HOUSE_FLOOR_Y, HOUSE_HALF_D, groundHeightAt, WATER_LEVEL } from './terrainMath';
import {
  VOLLEYBALL_RADIUS,
  getDefaultVolleyballSpawn,
  stepVolleyballPhysics,
  type VolleyballPhysicsState,
} from './volleyballCompanion';
import { createInitialInventory, parseSaveData, serializeSaveData } from './gameLogic';
import type { IslandSaveData } from './types';

describe("Bird's-Eye Island Exploration Camera Math", () => {
  it('default overview sits high above island center with clear view of full island', () => {
    const orbit = createDefaultBirdEyeOrbit();
    const pos = new THREE.Vector3();
    const target = new THREE.Vector3();
    computeBirdEyeCameraTransform(orbit, pos, target);

    assert.ok(pos.y > 35, `Expected high overview altitude, got ${pos.y}`);
    assert.ok(orbit.distance >= BIRD_EYE_LIMITS.minDistance && orbit.distance <= BIRD_EYE_LIMITS.maxDistance);
    assert.ok(Math.hypot(target.x, target.z) <= BIRD_EYE_LIMITS.maxPanRadius);
  });

  it('clamps extreme pan radius, pitch, and zoom distance safely within island bounds', () => {
    const clamped = clampBirdEyeOrbit({
      targetX: 500,
      targetZ: -400,
      yaw: 1.2,
      pitch: 5.0,
      distance: 999,
    });

    assert.ok(
      Math.hypot(clamped.targetX, clamped.targetZ) <= BIRD_EYE_LIMITS.maxPanRadius + 1e-6,
      'Pan radius must stay bounded over island and surrounding ocean',
    );
    assert.equal(clamped.pitch, BIRD_EYE_LIMITS.maxPitch);
    assert.equal(clamped.distance, BIRD_EYE_LIMITS.maxDistance);

    const low = clampBirdEyeOrbit({
      targetX: 0,
      targetZ: 0,
      yaw: 0,
      pitch: -2.0,
      distance: 1.0,
    });
    assert.equal(low.pitch, BIRD_EYE_LIMITS.minPitch);
    assert.equal(low.distance, BIRD_EYE_LIMITS.minDistance);
  });

  it('never clips below island mountain terrain or ocean surface at minimum pitch & zoom', () => {
    const orbit = clampBirdEyeOrbit({
      targetX: 0,
      targetZ: -14, // Mountain peak area
      yaw: 0.4,
      pitch: BIRD_EYE_LIMITS.minPitch,
      distance: BIRD_EYE_LIMITS.minDistance,
    });
    const pos = new THREE.Vector3();
    const target = new THREE.Vector3();
    computeBirdEyeCameraTransform(orbit, pos, target);
    const localTerrain = Math.max(WATER_LEVEL, groundHeightAt(pos.x, pos.z));
    assert.ok(
      pos.y >= localTerrain + 3.4,
      `Aerial camera (${pos.y.toFixed(2)}) must stay well above terrain (${localTerrain.toFixed(2)})`,
    );
  });

  it('zooms in toward the pointed cursor world location rather than staying fixed on the house', () => {
    const start = createDefaultBirdEyeOrbit();
    const shipwreckAnchor = { x: -34, z: 32 };

    // Multiple scroll-in ticks over the southwest shipwreck should pull target straight toward it
    let orbit = start;
    for (let i = 0; i < 6; i++) {
      orbit = applyCursorAnchoredZoom(orbit, -120, shipwreckAnchor);
    }

    assert.ok(orbit.distance < start.distance * 0.5, 'Expected zoom-in to shorten camera distance');
    const distBefore = Math.hypot(start.targetX - shipwreckAnchor.x, start.targetZ - shipwreckAnchor.z);
    const distAfter = Math.hypot(orbit.targetX - shipwreckAnchor.x, orbit.targetZ - shipwreckAnchor.z);
    assert.ok(
      distAfter < distBefore * 0.5,
      `Zoom-in should pull focus strongly toward cursor anchor (before=${distBefore.toFixed(1)}, after=${distAfter.toFixed(1)})`,
    );

    // Zooming back out while pointing at the same spot moves focus cleanly back out without getting stuck
    const zoomedOut = applyCursorAnchoredZoom(orbit, 120, shipwreckAnchor);
    assert.ok(zoomedOut.distance > orbit.distance);
    assert.notEqual(zoomedOut.targetX, orbit.targetX);
  });

  it('intersects aerial downward rays accurately with island terrain & ocean surface', () => {
    const hit = new THREE.Vector3();
    const origin = new THREE.Vector3(0, 60, -14);
    const downDir = new THREE.Vector3(0, -1, 0);
    const ok = intersectRayWithIslandSurface(origin, downDir, hit);
    assert.equal(ok, true);
    const expectedH = Math.max(WATER_LEVEL, groundHeightAt(0, -14));
    assert.ok(Math.abs(hit.y - expectedH) < 0.25, `Expected hit y ~ ${expectedH}, got ${hit.y}`);

    // Upward ray into sky returns false
    const skyOk = intersectRayWithIslandSurface(origin, new THREE.Vector3(0, 0.5, -0.86).normalize(), hit);
    assert.equal(skyOk, false);
  });

  it('pans ground target smoothly in grab-the-ground direction when right-click dragging', () => {
    // Facing North (yaw = 0): right is +X, forward is -Z
    const base = { ...createDefaultBirdEyeOrbit(), yaw: 0, targetX: 0, targetZ: 0, distance: 80 };

    // Dragging right (+dx) pulls world right -> camera target shifts West (-X)
    const draggedRight = applyScreenDragPan(base, 120, 0, 900, 50);
    assert.ok(draggedRight.targetX < -4, `Expected negative X pan on rightward drag, got ${draggedRight.targetX}`);
    assert.ok(Math.abs(draggedRight.targetZ) < 1e-4);

    // Dragging down (+dy) pulls world down -> camera target shifts North (-Z)
    const draggedDown = applyScreenDragPan(base, 0, 120, 900, 50);
    assert.ok(draggedDown.targetZ < -4, `Expected negative Z pan on downward drag, got ${draggedDown.targetZ}`);
    assert.ok(Math.abs(draggedDown.targetX) < 1e-4);

    // Closer zoom produces finer (smaller) world pan distance for the same pixel drag
    const close = { ...base, distance: 20 };
    const closeDrag = applyScreenDragPan(close, 120, 0, 900, 50);
    assert.ok(Math.abs(closeDrag.targetX) < Math.abs(draggedRight.targetX) * 0.4);

    // Extreme drag stays safely clamped inside island airspace
    const extreme = applyScreenDragPan(base, 50000, 50000, 900, 50);
    assert.ok(Math.hypot(extreme.targetX, extreme.targetZ) <= BIRD_EYE_LIMITS.maxPanRadius + 0.01);
  });
});

describe('Patio Lounge Chair & Rain Shelter Verification', () => {
  it('places patio lounge chair opposite the Tamil radio and safely beneath the porch rain shelter', () => {
    const porchZStart = HOUSE_HALF_D + 0.08;
    const patioChairWorldX = HOUSE_CENTER.x - 2.42;
    const patioChairWorldZ = HOUSE_CENTER.z + porchZStart + 1.02;
    const patioRadioWorldX = HOUSE_CENTER.x + 2.45;

    // Opposite side of porch from radio, leaving central doorway completely clear
    assert.ok(patioChairWorldX < HOUSE_CENTER.x - 1.5, 'Chair should be on West side of porch');
    assert.ok(patioRadioWorldX > HOUSE_CENTER.x + 1.5, 'Radio should be on East side of porch');

    const houseShelter = getHouseRainShelterVolume();
    const shelterCheck = isPointUnderRainShelter(
      patioChairWorldX,
      HOUSE_FLOOR_Y + 1.18,
      patioChairWorldZ,
      [houseShelter],
    );
    assert.equal(shelterCheck.sheltered, true, 'Seated player on patio lounge chair must be sheltered from rain');
  });
});

describe('Weathered Volleyball Companion Physics & Persistence', () => {
  it('spawns visibly in front of the house beside porch steps without blocking the front entrance', () => {
    const spawn = getDefaultVolleyballSpawn();
    const frontPorchEdgeZ = HOUSE_CENTER.z + HOUSE_HALF_D + HOUSE_ARCH.porchDepth;
    assert.ok(spawn.z > frontPorchEdgeZ + 0.4, 'Volleyball should rest clearly in front of the porch');
    assert.ok(Math.abs(spawn.x - HOUSE_CENTER.x) > 1.5, 'Volleyball must sit beside steps, never blocking the doorway');
    const groundY = groundHeightAt(spawn.x, spawn.z);
    assert.ok(
      Math.abs(spawn.y - (groundY + VOLLEYBALL_RADIUS)) < 0.005,
      'Volleyball must sit flush on terrain with zero floating or ground clipping',
    );
  });

  it('bounces with higher restitution on wood than sand and settles smoothly to rest via rolling friction', () => {
    const baseState: VolleyballPhysicsState = {
      x: 0,
      y: 2.0,
      z: 24,
      vx: 2.5,
      vy: -4.2,
      vz: 0,
      radius: VOLLEYBALL_RADIUS,
      isGrounded: false,
      isCarried: false,
      wetness: 0,
    };

    const woodHit = stepVolleyballPhysics(
      { ...baseState, y: 1.0 + VOLLEYBALL_RADIUS + 0.01 },
      {
        dt: 0.02,
        floorY: 1.0,
        surface: 'wood',
        slopeX: 0,
        slopeZ: 0,
        wallColliders: [],
        doorOpen: true,
        obstacles: [],
      },
    );

    const sandHit = stepVolleyballPhysics(
      { ...baseState, y: 1.0 + VOLLEYBALL_RADIUS + 0.01 },
      {
        dt: 0.02,
        floorY: 1.0,
        surface: 'beach',
        slopeX: 0,
        slopeZ: 0,
        wallColliders: [],
        doorOpen: true,
        obstacles: [],
      },
    );

    assert.ok(woodHit.state.vy > sandHit.state.vy, 'Volleyball should bounce higher on timber deck than soft beach sand');
    assert.ok(woodHit.state.y >= 1.0 + VOLLEYBALL_RADIUS - 1e-6, 'Ball must never clip beneath floor');

    // Simulate rolling decay on flat sand until rest
    let rolling: VolleyballPhysicsState = {
      ...baseState,
      y: 1.0 + VOLLEYBALL_RADIUS,
      vx: 3.0,
      vy: 0,
      vz: 1.2,
      isGrounded: true,
    };
    for (let i = 0; i < 240; i++) {
      rolling = stepVolleyballPhysics(rolling, {
        dt: 1 / 60,
        floorY: 1.0,
        surface: 'beach',
        slopeX: 0,
        slopeZ: 0,
        wallColliders: [],
        doorOpen: true,
        obstacles: [],
      }).state;
    }
    assert.ok(Math.hypot(rolling.vx, rolling.vz) < 0.02, 'Rolling friction must bring volleyball to a natural rest');
  });

  it('rebounds off solid walls and tree obstacles cleanly', () => {
    const hitObs = stepVolleyballPhysics(
      {
        x: 0.0,
        y: 1.0 + VOLLEYBALL_RADIUS,
        z: 0.0,
        vx: 4.0,
        vy: 0,
        vz: 0,
        radius: VOLLEYBALL_RADIUS,
        isGrounded: true,
        isCarried: false,
        wetness: 0,
      },
      {
        dt: 0.05,
        floorY: 1.0,
        surface: 'grass',
        slopeX: 0,
        slopeZ: 0,
        wallColliders: [],
        doorOpen: true,
        obstacles: [{ x: 0.45, z: 0, radius: 0.4 }],
      },
    );
    assert.ok(hitObs.state.vx < 0, 'Volleyball hitting a trunk obstacle should bounce back');
  });

  it('round-trips optional volleyball coordinates cleanly through save/load serialization', () => {
    const save: IslandSaveData = {
      version: 1,
      savedAt: Date.now(),
      day: 2,
      timeOfDay: 10.5,
      weather: 'sunny',
      player: { x: 0, y: 2.5, z: 18, yaw: Math.PI, pitch: 0, energy: 90, comfort: 95 },
      inventory: createInitialInventory(),
      equippedSlot: 0,
      rodRigged: true,
      campfires: [],
      house: { doorOpen: true, interiorLampOn: true, porchLampOn: true },
      dog: { x: 1, z: 20, happiness: 85, hunger: 20, thirst: 20 },
      stats: { fishCaughtCount: 2, campfiresLitCount: 1 },
      volleyball: { x: -3.5, y: 1.9, z: 26.2, yaw: 1.1 },
    };
    const parsed = parseSaveData(serializeSaveData(save));
    assert.ok(parsed !== null);
    assert.deepEqual(parsed?.volleyball, save.volleyball);
  });
});
