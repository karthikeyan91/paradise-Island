import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { solveScooterHandlebarHandPose } from './hands/HandController';
import {
  BATHYMETRY_CENTER_Z,
  BATHYMETRY_WORLD_SPAN,
  buildBathymetryDataTexture,
  computeShoreSwash,
  decodeBathymetryHeight,
  encodeBathymetryHeight,
  evaluateGerstnerWave,
  GERSTNER_WAVES,
} from './oceanMath';
import { computeFootprintMetrics, stepFootprintDecay } from './sandFootprints';
import { WATER_LEVEL } from './terrainMath';

test('Gerstner ocean has 5 non-parallel waves with smooth shallow-water damping and wind scaling', () => {
  assert.equal(GERSTNER_WAVES.length, 5);
  for (const w of GERSTNER_WAVES) {
    const dirLen = Math.hypot(w.dirX, w.dirZ);
    assert.ok(Math.abs(dirLen - 1.0) < 0.02, 'Wave direction should be unit normalized');
  }

  // Open ocean waves produce realistic vertical displacement & upward-facing unit normals
  let maxDeepAmp = 0;
  for (let t = 0; t < 6; t += 0.35) {
    const deep = evaluateGerstnerWave(25, 68, t, 0.6, 4.5);
    assert.ok(Math.abs(Math.hypot(deep.nx, deep.ny, deep.nz) - 1.0) < 0.001);
    assert.ok(deep.ny > 0.7, 'Ocean surface normal must point predominantly upward');
    maxDeepAmp = Math.max(maxDeepAmp, Math.abs(deep.dy));
  }
  assert.ok(maxDeepAmp > 0.12, 'Deep ocean should exhibit visible Gerstner wave height');

  // Very shallow surf (depth <= 0.05m) damps Gerstner displacement cleanly to 0
  const shallow = evaluateGerstnerWave(25, 68, 1.5, 0.8, 0.04);
  assert.equal(shallow.dy, 0);
  assert.equal(shallow.dx, 0);
  assert.equal(shallow.dz, 0);

  // Stronger wind produces larger wave crest displacement
  let maxCalm = 0;
  let maxStorm = 0;
  for (let t = 0; t < 8; t += 0.25) {
    maxCalm = Math.max(maxCalm, Math.abs(evaluateGerstnerWave(10, 80, t, 0.2, 4.5).dy));
    maxStorm = Math.max(maxStorm, Math.abs(evaluateGerstnerWave(10, 80, t, 1.2, 4.5).dy));
  }
  assert.ok(maxStorm > maxCalm * 1.35, 'Storm wind should increase Gerstner wave height');
});

test('Bathymetry DataTexture accurately encodes island elevation & ocean seabed depth', () => {
  for (const h of [-4.2, -1.5, 0.0, 1.2, 5.4, 12.0]) {
    const encoded = encodeBathymetryHeight(h);
    const decoded = decodeBathymetryHeight(encoded);
    assert.ok(Math.abs(decoded - h) < 0.09, `Bathymetry round-trip drift for ${h}: ${decoded}`);
  }

  const tex = buildBathymetryDataTexture(64);
  const data = tex.image.data as Uint8Array;
  assert.equal(data.length, 64 * 64 * 4);

  // Home Island center (world (0,0)) mapped through three-island bathymetry bounds should be dry land
  const homeCol = Math.floor(0.5 * 64);
  const homeRow = Math.floor(((0 - BATHYMETRY_CENTER_Z) / BATHYMETRY_WORLD_SPAN + 0.5) * 64);
  const centerIdx = (homeRow * 64 + homeCol) * 4;
  const centerH = decodeBathymetryHeight(data[centerIdx]);
  assert.ok(centerH > 1.5, `Home Island center should be dry land, got ${centerH}`);

  // Outer corner (u=0, v=0 -> world (-150,-150)) should be deep seabed (< -2m)
  const cornerH = decodeBathymetryHeight(data[0]);
  assert.ok(cornerH < -2.0, `Outer corner should be seabed, got ${cornerH}`);
  tex.dispose();
});

test('Shoreline swash oscillates naturally above sea level and washes away wet-sand footprints', () => {
  const s1 = computeShoreSwash(0, 40, 0.5, 0.4);
  const s2 = computeShoreSwash(0, 40, 2.8, 1.0);
  assert.ok(s1.swashY > WATER_LEVEL);
  assert.ok(s2.swashY > WATER_LEVEL);

  const walkDry = computeFootprintMetrics(false, false);
  const runWet = computeFootprintMetrics(true, true);
  assert.ok(runWet.length > walkDry.length, 'Running strides leave longer footprints');
  assert.ok(runWet.baseOpacity > walkDry.baseOpacity, 'Wet sand & running leave darker impressions');

  // Dry footprint far above swash stays crisp after 5s
  const dryStep = stepFootprintDecay(
    { age: 0, maxLife: 28, washDecay: 0, y: 1.6, isWetSand: false, isRunning: false },
    5.0,
    0.35,
  );
  assert.equal(dryStep.expired, false);
  assert.equal(dryStep.nextWashDecay, 0);
  assert.ok(dryStep.opacity > 0.5);

  // Wet shoreline footprint reached by surging wave washes away rapidly within ~1.6s
  let fp = { age: 0, maxLife: 18, washDecay: 0, y: 0.25, isWetSand: true, isRunning: false };
  let expired = false;
  for (let step = 0; step < 20; step++) {
    const res = stepFootprintDecay(fp, 0.1, 0.34);
    fp = { ...fp, age: res.nextAge, washDecay: res.nextWashDecay };
    if (res.expired) {
      expired = true;
      break;
    }
  }
  assert.equal(expired, true, 'Incoming ocean swash must wash away shoreline footprints');
});

test('Scooter handlebar solver physically locks both GLB palms to rubber grips across straight, left & right steering', () => {
  const scene = new THREE.Scene();

  // Build exact scooter hierarchy matching solarScooter.ts
  const scooterGroup = new THREE.Group();
  scooterGroup.position.set(6.55, 2.05, 16.35);
  scooterGroup.rotation.y = 0.35;
  scene.add(scooterGroup);

  const steerPivot = new THREE.Group();
  steerPivot.position.set(0, 0.24, 0.54);
  scooterGroup.add(steerPivot);

  const handleGroup = new THREE.Group();
  handleGroup.position.set(0, 0.89, -0.18);
  steerPivot.add(handleGroup);

  const leftGripAnchor = new THREE.Object3D();
  leftGripAnchor.position.set(0.26, 0.004, -0.004);
  leftGripAnchor.rotation.order = 'YXZ';
  leftGripAnchor.rotation.set(-0.2, Math.PI - 0.09, 0.09);
  handleGroup.add(leftGripAnchor);

  const rightGripAnchor = new THREE.Object3D();
  rightGripAnchor.position.set(-0.26, 0.004, -0.004);
  rightGripAnchor.rotation.order = 'YXZ';
  rightGripAnchor.rotation.set(-0.2, Math.PI + 0.09, -0.09);
  handleGroup.add(rightGripAnchor);

  // First-person rider camera looking straight forward along scooter +Z
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.06, 900);
  const sx = Math.sin(scooterGroup.rotation.y);
  const sz = Math.cos(scooterGroup.rotation.y);
  camera.position.set(
    scooterGroup.position.x - sx * 0.15,
    scooterGroup.position.y + 1.38,
    scooterGroup.position.z - sz * 0.15,
  );
  camera.rotation.order = 'YXZ';
  camera.rotation.y = scooterGroup.rotation.y + Math.PI; // Camera -Z faces scooter +Z
  camera.rotation.x = -0.04;
  scene.add(camera);

  const handParent = new THREE.Group();
  camera.add(handParent);

  const socketOffsetR: [number, number, number] = [0.0, -0.023, -0.096];
  const socketOffsetL: [number, number, number] = [0.0, -0.023, -0.096];

  const outPos = new THREE.Vector3();
  const outQuat = new THREE.Quaternion();
  const anchorWorldPos = new THREE.Vector3();
  const anchorWorldQuat = new THREE.Quaternion();

  // Verify exact palm-to-grip lock across straight (0), hard left (+0.48), and hard right (-0.48) steering!
  for (const steerAngle of [0, 0.48, -0.48]) {
    steerPivot.rotation.y = steerAngle;
    scene.updateMatrixWorld(true);

    for (const side of [-1, 1] as const) {
      const anchor = side === -1 ? leftGripAnchor : rightGripAnchor;
      const sock = side === -1 ? socketOffsetL : socketOffsetR;
      anchor.getWorldPosition(anchorWorldPos);
      anchor.getWorldQuaternion(anchorWorldQuat);

      const res = solveScooterHandlebarHandPose({
        anchorWorldPos,
        anchorWorldQuat,
        handRootParent: handParent,
        gripSocketLocalOffset: sock,
        side,
        outPos,
        outQuat,
      });

      assert.equal(res.clamped, false, `Normal steering (${steerAngle}) side ${side} should not clamp`);

      // Reconstruct where the hand's palm GripSocket lands in world space -> must match rubber grip anchor exactly!
      const palmLocal = new THREE.Vector3(...sock).applyQuaternion(outQuat).add(outPos);
      const palmWorld = palmLocal.clone();
      handParent.localToWorld(palmWorld);

      const err = palmWorld.distanceTo(anchorWorldPos);
      assert.ok(err < 0.0005, `Palm grip mismatch at steer=${steerAngle}, side=${side}: ${err}m`);
    }
  }

  // Verify extreme free-look triggers natural shoulder-to-wrist IK reach clamp (never stretches forearm!)
  camera.rotation.y += 1.9; // Look 109 deg away from handlebars
  scene.updateMatrixWorld(true);
  rightGripAnchor.getWorldPosition(anchorWorldPos);
  rightGripAnchor.getWorldQuaternion(anchorWorldQuat);

  const extreme = solveScooterHandlebarHandPose({
    anchorWorldPos,
    anchorWorldQuat,
    handRootParent: handParent,
    gripSocketLocalOffset: socketOffsetR,
    side: 1,
    outPos,
    outQuat,
    maxArmReach: 0.72,
  });
  assert.equal(extreme.clamped, true, 'Extreme free-look should trigger arm IK reach clamp');
  assert.ok(outPos.z <= -0.18 + 1e-6, 'Clamped hand must stay safely ahead of camera near plane');
});
