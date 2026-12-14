import assert from 'node:assert/strict';
import test from 'node:test';
import { getRadarNorthPosition, projectWorldToRadar, unwrapAngleDeg } from './mapMath';

test('projectWorldToRadar places ahead landmarks straight UP across all 4 cardinal headings', () => {
  // Facing North (0 deg): point 20m North (-Z) must appear straight UP (x=50, y<50)
  const northAhead = projectWorldToRadar(0, -20, 0, 0, 0, 1.8);
  assert.ok(Math.abs(northAhead.x - 50) < 1e-4);
  assert.ok(northAhead.y < 50);

  // Facing East (90 deg): point 20m East (+X) must appear straight UP (x=50, y<50)
  const eastAhead = projectWorldToRadar(20, 0, 0, 0, 90, 1.8);
  assert.ok(Math.abs(eastAhead.x - 50) < 1e-4);
  assert.ok(eastAhead.y < 50);

  // Facing South (180 deg): point 20m South (+Z) must appear straight UP (x=50, y<50)
  const southAhead = projectWorldToRadar(0, 20, 0, 0, 180, 1.8);
  assert.ok(Math.abs(southAhead.x - 50) < 1e-4);
  assert.ok(southAhead.y < 50);

  // Facing West (270 deg): point 20m West (-X) must appear straight UP (x=50, y<50)
  const westAhead = projectWorldToRadar(-20, 0, 0, 0, 270, 1.8);
  assert.ok(Math.abs(westAhead.x - 50) < 1e-4);
  assert.ok(westAhead.y < 50);
});

test('projectWorldToRadar places right-side landmarks to the right and clamps distant blips to radar rim', () => {
  // Facing South (180 deg): West (-X) is to the player's RIGHT!
  const rightSide = projectWorldToRadar(-15, 0, 0, 0, 180, 1.8);
  assert.ok(rightSide.x > 50, `expected x > 50 when landmark is on player's right, got ${rightSide.x}`);
  assert.ok(Math.abs(rightSide.y - 50) < 1e-4);
  assert.equal(rightSide.clamped, false);

  // Distant blip 140m ahead must clamp cleanly onto circular rim radius 43
  const distant = projectWorldToRadar(0, -140, 0, 0, 0, 1.8, 43);
  assert.equal(distant.clamped, true);
  const distFromCenter = Math.hypot(distant.x - 50, distant.y - 50);
  assert.ok(Math.abs(distFromCenter - 43) < 1e-4);
  assert.ok(distant.y < 50);
});

test('getRadarNorthPosition orbits clockwise/counter-clockwise accurately around radar bezel', () => {
  // Heading 0 (North) -> Top
  const n0 = getRadarNorthPosition(0, 46);
  assert.ok(Math.abs(n0.x - 50) < 1e-4 && Math.abs(n0.y - 4) < 1e-4);

  // Heading 90 (East) -> North is on the LEFT
  const n90 = getRadarNorthPosition(90, 46);
  assert.ok(Math.abs(n90.x - 4) < 1e-4 && Math.abs(n90.y - 50) < 1e-4);

  // Heading 180 (South) -> North is at the BOTTOM
  const n180 = getRadarNorthPosition(180, 46);
  assert.ok(Math.abs(n180.x - 50) < 1e-4 && Math.abs(n180.y - 96) < 1e-4);

  // Heading 270 (West) -> North is on the RIGHT
  const n270 = getRadarNorthPosition(270, 46);
  assert.ok(Math.abs(n270.x - 96) < 1e-4 && Math.abs(n270.y - 50) < 1e-4);
});

test('unwrapAngleDeg smoothly bridges 359deg <-> 1deg boundary without spinning 358deg', () => {
  assert.equal(unwrapAngleDeg(358, 2), 362);
  assert.equal(unwrapAngleDeg(2, 358), -2);
  assert.equal(unwrapAngleDeg(719, 3), 723);
});
