import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  FINGER_PHALANX_LENGTHS,
  FINGER_TISSUE_RADIUS,
  buildHandleWrapPose,
  computeGlbFingerLocalDeltas,
  computeGlbThumbLocalDeltas,
  solveFingerWrapIK,
  solveThumbOppositionIK,
} from './FingerController';
import {
  REQUIRED_GLB_HAND_BONES,
  REQUIRED_GLB_SKINNED_MESHES,
  convertAlignedWristDeltaToGlbBone,
  validateGlbBoneInventory,
} from './glbHandLoader';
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

test('GLB hand asset contains complete rigged skeleton, volume deformers, and 6 skinned meshes', () => {
  const glbPath = path.resolve(process.cwd(), 'public/models/human_hand_rig.glb');
  assert.ok(fs.existsSync(glbPath), 'public/models/human_hand_rig.glb must exist');

  const buf = fs.readFileSync(glbPath);
  assert.equal(buf.toString('utf8', 0, 4), 'glTF', 'Must be valid glTF 2.0 binary magic header');
  assert.equal(buf.readUInt32LE(4), 2, 'Must be glTF version 2');

  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8')) as {
    nodes: Array<{ name?: string; mesh?: number }>;
    skins?: Array<{ joints: number[] }>;
    materials?: Array<{ name?: string; doubleSided?: boolean }>;
  };

  assert.ok(gltf.skins && gltf.skins.length >= 1, 'GLB must contain at least one skin');
  const nodeNames = gltf.nodes.map((n) => n.name ?? '').filter(Boolean);
  const validation = validateGlbBoneInventory(nodeNames);
  assert.equal(
    validation.valid,
    true,
    `GLB hand skeleton missing bones: ${validation.missingBones.join(', ')}`,
  );
  // Also verify Three.js PropertyBinding.sanitizeNodeName() colon-stripped runtime bone names pass validation
  const sanitizedNames = nodeNames.map((n) => n.replace(/:/g, ''));
  assert.equal(
    validateGlbBoneInventory(sanitizedNames).valid,
    true,
    'Sanitized Three.js runtime bone names (without colons) must validate cleanly',
  );
  assert.ok(REQUIRED_GLB_HAND_BONES.length >= 31);

  const meshNodeNames = new Set(gltf.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name));
  for (const meshName of REQUIRED_GLB_SKINNED_MESHES) {
    assert.ok(meshNodeNames.has(meshName), `Missing expected GLB skinned mesh '${meshName}'`);
  }

  assert.ok(gltf.materials && gltf.materials.length >= 4, 'GLB must preserve realistic skin & nail materials');
});

test('GLB finger articulation drives -X flexion, -Z splay, and exact 50% volume-deformer coupling', () => {
  const deltas = computeGlbFingerLocalDeltas(
    { mcpFlex: 0.8, pipFlex: 1.2, dipFlex: 0.6, splay: -0.1 },
    0,
  );
  assert.equal(deltas.mcpEuler[0], -0.8);
  assert.equal(deltas.mcpEuler[2], 0.1, 'Negative splay (index outward) must map to +Z in GLB space');
  assert.equal(deltas.pipFlexX, -1.2);
  assert.equal(deltas.dipFlexX, -0.6);
  assert.equal(deltas.pipVolumeX, -0.6, 'PIP volume deformer must rotate at exact 50% of PIP flexion');
  assert.equal(deltas.dipVolumeX, -0.3, 'DIP volume deformer must rotate at exact 50% of DIP flexion');

  const thumb = computeGlbThumbLocalDeltas(
    { cmcFlex: 0.5, cmcOppose: 0.8, mcpFlex: 0.6, ipFlex: 0.4 },
    0,
    0,
  );
  assert.ok(thumb.cmcEuler[0] < 0 && thumb.cmcEuler[1] < 0 && thumb.cmcEuler[2] < 0);
  assert.equal(thumb.mcpVolumeX, thumb.mcpFlexX * 0.5);
  assert.equal(thumb.ipVolumeX, thumb.ipFlexX * 0.5);
});

test('convertAlignedWristDeltaToGlbBone accurately maps aligned wrist pitch/roll for Right and Mirrored Left hands', () => {
  const outR = new THREE.Quaternion();
  const outL = new THREE.Quaternion();
  // Pure pitch (+0.4 rad around aligned X) should stay +0.4 around GLB X on both hands
  const pitchQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4);
  convertAlignedWristDeltaToGlbBone(pitchQ, false, outR);
  convertAlignedWristDeltaToGlbBone(pitchQ, true, outL);
  assert.ok(Math.abs(outR.x - pitchQ.x) < 1e-6 && Math.abs(outR.w - pitchQ.w) < 1e-6);
  assert.ok(Math.abs(outL.x - pitchQ.x) < 1e-6 && Math.abs(outL.w - pitchQ.w) < 1e-6);

  // Pure roll (+0.5 rad around aligned Z) maps to -0.5 around GLB Y on Right Hand and +0.5 on Mirrored Left Hand
  const rollQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5);
  convertAlignedWristDeltaToGlbBone(rollQ, false, outR);
  convertAlignedWristDeltaToGlbBone(rollQ, true, outL);
  assert.ok(outR.y < -0.2, 'Right hand aligned +Z roll maps to -Y in GLB space');
  assert.ok(Math.abs(outL.y + outR.y) < 1e-6, 'Mirrored left hand negates qy to cancel X reflection');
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
    assert.ok(p.rightHand.position[2] <= -0.35, `Right hand for ${cat} must stay well ahead of camera near plane`);
    assert.ok(p.leftHand.position[2] <= -0.35, `Left hand for ${cat} must stay well ahead of camera near plane`);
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
