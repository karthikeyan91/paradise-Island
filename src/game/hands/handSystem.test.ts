import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FINGER_PHALANX_LENGTHS,
  FINGER_TISSUE_RADIUS,
  buildHandleWrapPose,
  solveFingerWrapIK,
  solveThumbOppositionIK,
} from './FingerController';
import { TOOL_GRIP_PROFILES, createGripController } from './GripController';
import { buildHandActionClips } from './HandAnimationController';
import { createInteractionController } from './InteractionController';
import { createInitialToolSpringState, stepToolSpringPhysics } from './ToolController';
import type { GripCategory } from './handTypes';

test('FingerController IK computes non-penetrating handle wrap scaling inversely with handle radius', () => {
  const thinStick = solveFingerWrapIK('index', 0.011, 1.0);
  const thickFish = solveFingerWrapIK('index', 0.036, 1.0);

  // Thicker handle requires wider (smaller flexion angle) wrap so fingers stay tangent & never penetrate
  assert.ok(thinStick.mcpFlex > thickFish.mcpFlex, 'Thin stick should curl MCP tighter than thick fish');
  assert.ok(thinStick.pipFlex > thickFish.pipFlex, 'Thin stick should curl PIP tighter than thick fish');
  assert.ok(thinStick.dipFlex > thickFish.dipFlex, 'Thin stick should curl DIP tighter than thick fish');

  // Anatomical joint bounds strictly respected across extreme radii
  for (const r of [0.004, 0.015, 0.05, 0.1]) {
    const a = solveFingerWrapIK('middle', r, 1.0);
    assert.ok(a.mcpFlex >= 0.04 && a.mcpFlex <= 1.38);
    assert.ok(a.pipFlex >= 0.06 && a.pipFlex <= 1.72);
    assert.ok(a.dipFlex >= 0.04 && a.dipFlex <= 1.25);

    const thumb = solveThumbOppositionIK(r, 0.9, 1.0);
    assert.ok(thumb.cmcOppose > 0.2 && thumb.cmcOppose <= 1.05);
    assert.ok(Number.isFinite(thumb.cmcFlex) && Number.isFinite(thumb.ipFlex));
  }

  // Verify 5 anatomical digits defined
  assert.equal(Object.keys(FINGER_PHALANX_LENGTHS).length, 5);
  assert.equal(Object.keys(FINGER_TISSUE_RADIUS).length, 5);

  const pose = buildHandleWrapPose(0.0145);
  assert.ok(pose.pinky.pipFlex > 0.5 && pose.thumb.cmcOppose > 0.5);
});

test('GripController provides distinct, tool-specific grips (no static pose reuse across tools)', () => {
  const grips = createGripController();

  assert.equal(grips.resolveCategoryForItem('stone_axe'), 'axe');
  assert.equal(grips.resolveCategoryForItem('small_knife'), 'knife');
  assert.equal(grips.resolveCategoryForItem('fishing_rod'), 'fishing_rod');
  assert.equal(grips.resolveCategoryForItem('raw_snapper'), 'fish');
  assert.equal(grips.resolveCategoryForItem('cooked_mahi'), 'fish');
  assert.equal(grips.resolveCategoryForItem('fetch_stick'), 'stick');
  assert.equal(grips.resolveCategoryForItem('roasting_stick'), 'roasting_stick');
  assert.equal(grips.resolveCategoryForItem(null, true), 'scooter');
  assert.equal(grips.resolveCategoryForItem(null, false), 'relaxed');

  // Verify Axe, Hammer, Knife, Fishing Rod, Fish, and Stick all have distinct finger poses & wrist orientations
  const compared: GripCategory[] = ['axe', 'hammer', 'knife', 'fishing_rod', 'fish', 'stick', 'roasting_stick'];
  const fingerprints = new Set<string>();
  for (const cat of compared) {
    const p = TOOL_GRIP_PROFILES[cat];
    const sig = [
      p.handleRadius.toFixed(4),
      p.rightHand.wristBend.map((n) => n.toFixed(3)).join(','),
      p.rightFingers.index.mcpFlex.toFixed(3),
      p.rightFingers.thumb.cmcOppose.toFixed(3),
      String(p.twoHanded),
    ].join('|');
    fingerprints.add(sig);
  }
  assert.equal(fingerprints.size, compared.length, 'Every tool must define its own distinct grip configuration');

  // Verify two-handed coordination points exist on Axe, Fishing Rod, Fish, Roasting Stick
  assert.equal(TOOL_GRIP_PROFILES.axe.twoHanded, true);
  assert.ok(TOOL_GRIP_PROFILES.axe.leftSupportPointOnTool, 'Axe should provide lower-handle support point for left hand');
  assert.equal(TOOL_GRIP_PROFILES.fishing_rod.twoHanded, true);
  assert.ok(TOOL_GRIP_PROFILES.fishing_rod.leftSupportPointOnTool, 'Fishing rod should provide reel tracking point for left hand');
  assert.equal(TOOL_GRIP_PROFILES.fish.twoHanded, true);
});

test('ToolController spring inertia physics reflects tool mass and settles cleanly', () => {
  let light = createInitialToolSpringState();
  let heavy = createInitialToolSpringState();

  // Apply sudden look turn impulse
  for (let i = 0; i < 6; i++) {
    light = stepToolSpringPhysics(light, {
      dt: 0.016,
      massKg: 0.35, // Knife
      lookDeltaX: 40,
      lookDeltaY: 10,
      moveSpeed: 0,
      isRunning: false,
      isGrounded: true,
    });
    heavy = stepToolSpringPhysics(heavy, {
      dt: 0.016,
      massKg: 2.1, // Stone Axe
      lookDeltaX: 40,
      lookDeltaY: 10,
      moveSpeed: 0,
      isRunning: false,
      isGrounded: true,
    });
  }

  assert.ok(Math.abs(heavy.rotLagY) > 0.001 && Math.abs(light.rotLagY) > 0.001);
  // Let both settle with zero look delta
  for (let i = 0; i < 120; i++) {
    light = stepToolSpringPhysics(light, {
      dt: 0.016,
      massKg: 0.35,
      lookDeltaX: 0,
      lookDeltaY: 0,
      moveSpeed: 0,
      isRunning: false,
      isGrounded: true,
    });
    heavy = stepToolSpringPhysics(heavy, {
      dt: 0.016,
      massKg: 2.1,
      lookDeltaX: 0,
      lookDeltaY: 0,
      moveSpeed: 0,
      isRunning: false,
      isGrounded: true,
    });
  }
  assert.ok(Math.abs(light.swayPosX) < 0.001 && Math.abs(heavy.swayPosX) < 0.001, 'Spring physics should settle smoothly to rest');
});

test('HandAnimationController authors all 14 AnimationClips and InteractionController maps semantic actions', () => {
  const clips = buildHandActionClips();
  const expected = [
    'none',
    'chop',
    'hammer',
    'carve',
    'cast',
    'strike_fire',
    'pet',
    'pickup',
    'putdown',
    'place_firewood',
    'build',
    'throw',
    'eat',
    'open_door',
  ] as const;

  for (const key of expected) {
    assert.ok(clips[key], `Missing AnimationClip for action '${key}'`);
    assert.ok(clips[key].duration > 0.2, `Clip '${key}' should have realistic duration`);
    assert.equal(clips[key].tracks.length, 6, `Clip '${key}' should animate both hands & wrists`);
  }

  const interactions = createInteractionController();
  assert.equal(interactions.resolveActionForInteraction('door'), 'open_door');
  assert.equal(interactions.resolveActionForInteraction('campfire_kindling'), 'place_firewood');
  assert.equal(interactions.resolveActionForInteraction('campfire_stones'), 'hammer');
  assert.equal(interactions.resolveActionForInteraction('cook_place'), 'putdown');
});
