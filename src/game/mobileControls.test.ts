import assert from 'node:assert/strict';
import test from 'node:test';
import { computeJoystickVector, computePinchPanGesture } from './mobileControls';

test('computeJoystickVector ignores tiny movement inside deadzone', () => {
  const res = computeJoystickVector(4, -3, 50, 0.14);
  assert.equal(res.x, 0);
  assert.equal(res.y, 0);
  assert.equal(res.magnitude, 0);
  assert.equal(res.isSprint, false);
});

test('computeJoystickVector maps screen up to positive forward y and right to positive x', () => {
  const up = computeJoystickVector(0, -35, 50);
  assert.ok(up.y > 0.5, `expected positive forward y, got ${up.y}`);
  assert.ok(Math.abs(up.x) < 1e-6);
  assert.equal(up.isSprint, false);

  const right = computeJoystickVector(38, 0, 50);
  assert.ok(right.x > 0.55, `expected positive right x, got ${right.x}`);
  assert.ok(Math.abs(right.y) < 1e-6);
});

test('computeJoystickVector clamps diagonal deflection to unit circle and triggers outer-rim auto-sprint', () => {
  const res = computeJoystickVector(80, -80, 50);
  assert.ok(Math.abs(res.magnitude - 1) < 1e-6);
  assert.ok(Math.hypot(res.x, res.y) <= 1.0001);
  assert.equal(res.isSprint, true);
  assert.ok(Math.hypot(res.puckX, res.puckY) <= 50.0001);
});

test('computePinchPanGesture reports negative zoomDeltaY when pinching outward (zoom in)', () => {
  const res = computePinchPanGesture(
    { x: 100, y: 200 },
    { x: 200, y: 200 },
    { x: 75, y: 200 },
    { x: 225, y: 200 },
  );
  // Distance grew from 100 -> 150, so zoomDeltaY should be negative (zoom closer)
  assert.ok(res.zoomDeltaY < 0, `expected negative zoomDeltaY for pinch-out, got ${res.zoomDeltaY}`);
  assert.equal(res.panDeltaX, 0);
  assert.equal(res.panDeltaY, 0);
  assert.equal(res.midX, 150);
  assert.equal(res.midY, 200);
});

test('computePinchPanGesture reports positive zoomDeltaY when pinching inward (zoom out) and tracks 2-finger pan', () => {
  const res = computePinchPanGesture(
    { x: 100, y: 200 },
    { x: 300, y: 200 },
    { x: 140, y: 230 },
    { x: 300, y: 230 },
  );
  // Distance shrank from 200 -> 160 => zoom out (> 0)
  assert.ok(res.zoomDeltaY > 0, `expected positive zoomDeltaY for pinch-in, got ${res.zoomDeltaY}`);
  // Midpoint shifted from (200, 200) -> (220, 230)
  assert.equal(res.panDeltaX, 20);
  assert.equal(res.panDeltaY, 30);
  assert.equal(res.midX, 220);
  assert.equal(res.midY, 230);
});
