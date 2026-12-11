import * as THREE from 'three';
import type { TextureBundle } from '../textures';
import type { ItemId } from '../types';
import { blendFingerPoses, createFingerController } from './FingerController';
import { createGripController } from './GripController';
import { createHandAnimationController } from './HandAnimationController';
import { buildSkinnedHumanHand, createHandMaterialPack } from './handMeshBuilder';
import type { FirstPersonHandsRig, HandActionType, HandUpdateParams } from './handTypes';
import { createInteractionController } from './InteractionController';
import { createToolController } from './ToolController';

const _targetPosR = new THREE.Vector3();
const _targetPosL = new THREE.Vector3();
const _targetQuatR = new THREE.Quaternion();
const _targetQuatL = new THREE.Quaternion();
const _targetWristR = new THREE.Quaternion();
const _targetWristL = new THREE.Quaternion();
const _eulerTmp = new THREE.Euler();
const _quatTmp = new THREE.Quaternion();
const _supportWorld = new THREE.Vector3();
const _supportLocal = new THREE.Vector3();
const _leftSocketLocal = new THREE.Vector3();

/**
 * Master HandController orchestrating:
 * - Anatomically sculpted 19-bone SkinnedMesh Left & Right human hands
 * - FingerController (5-finger IK handle wrap + quaternion slerp + living idle micro-motion)
 * - GripController (distinct tool-specific grips for Axe, Hammer, Knife, Fishing Rod, Fish, Stick, Cooking, etc.)
 * - ToolController (composite gripped tools + weight-based spring inertia + two-hand tracking points)
 * - HandAnimationController (THREE.AnimationMixer + 14 authored skeletal AnimationClips)
 * - InteractionController (camera clearance & semantic action mapping)
 */
export function createHandController(
  camera: THREE.PerspectiveCamera,
  textures: TextureBundle,
): FirstPersonHandsRig {
  const root = new THREE.Group();
  root.name = 'FirstPersonHandRigRoot';
  camera.add(root);

  const materials = createHandMaterialPack();
  const leftHand = buildSkinnedHumanHand(-1, materials);
  const rightHand = buildSkinnedHumanHand(1, materials);
  root.add(leftHand.root, rightHand.root);

  const fingerController = createFingerController();
  const gripController = createGripController();
  const toolController = createToolController(leftHand, rightHand, textures);
  const animController = createHandAnimationController();
  const interactionController = createInteractionController();

  let equippedId: ItemId | null = null;
  let walkCycle = 0;
  let currentProfile = gripController.getProfile('relaxed');
  let initialized = false;

  // Store rest wrist quaternions
  const restWristR = rightHand.wristBone.quaternion.clone();
  const restWristL = leftHand.wristBone.quaternion.clone();

  const setEquippedItem: FirstPersonHandsRig['setEquippedItem'] = (
    itemId,
    roastingFishId = null,
    roastProgress = 0,
  ) => {
    equippedId = itemId;
    currentProfile = gripController.getProfileForItem(itemId, false);
    toolController.setEquippedItem(itemId, currentProfile, roastingFishId, roastProgress);
  };

  const triggerAction: FirstPersonHandsRig['triggerAction'] = (action: HandActionType) => {
    animController.triggerAction(action);
  };

  const getRodTipWorldPos: FirstPersonHandsRig['getRodTipWorldPos'] = (out) =>
    toolController.getRodTipWorldPos(out);

  const update: FirstPersonHandsRig['update'] = ({
    dt,
    time,
    moveSpeed,
    isRunning,
    isGrounded,
    fishingPhase,
    roastingOverFire,
    roastProgress,
    lookDeltaX,
    lookDeltaY,
    isRidingScooter = false,
    scooterSteer = 0,
    frontClearance = 0,
  }: HandUpdateParams) => {
    const safeDt = THREE.MathUtils.clamp(dt, 0.001, 0.05);

    // 1. Resolve active ToolGripProfile (always distinct per tool/state!)
    const profile = gripController.getProfileForItem(equippedId, isRidingScooter);
    currentProfile = profile;

    // 2. Step AnimationMixer (all 14 authored skeletal action clips + idle breathing)
    const anim = animController.update(safeDt);

    // 3. Step Physics-Based Tool Spring Inertia & Dynamic Tool Parts (rod flex, reel spin, skewer turn)
    const { spring, reelPhase } = toolController.updateTools({
      dt: safeDt,
      time,
      profile,
      fishingPhase,
      roastingOverFire,
      roastProgress,
      lookDeltaX,
      lookDeltaY,
      moveSpeed,
      isRunning,
      isGrounded,
    });
    toolController.setSparkIntensity(anim.sparkIntensity);

    // 4. Distinct Walk vs Run First-Person Stride Kinematics
    if (isGrounded && moveSpeed > 0.25 && !isRidingScooter) {
      walkCycle += safeDt * (isRunning ? 10.6 : 6.8);
    }
    const strideIntensity =
      isGrounded && !isRidingScooter ? Math.min(1, moveSpeed / (isRunning ? 6.5 : 4.2)) : 0;
    const bobAmp = strideIntensity * (isRunning ? 0.022 : 0.011);
    const bobX = Math.cos(walkCycle) * bobAmp;
    const bobY = Math.abs(Math.sin(walkCycle)) * bobAmp * (isRunning ? 1.35 : 1.05);
    const runTuckZ = isRunning && strideIntensity > 0.3 ? 0.032 * strideIntensity : 0;
    const runPumpPitch = isRunning && strideIntensity > 0.3 ? Math.sin(walkCycle) * 0.08 * strideIntensity : 0;
    const wallPullbackZ = THREE.MathUtils.clamp(frontClearance, 0, 1) * 0.095;

    // Subtle fishing bite tremor on hands when a fish tugs the line
    const biteShakeX = fishingPhase === 'biting' ? Math.sin(time * 34) * 0.007 : 0;
    const biteShakeY = fishingPhase === 'biting' ? Math.cos(time * 29) * 0.007 : 0;

    // --- 5. Compute Right Hand Target Pose (Base Profile + Inertia + Stride + Action Clip) ---
    const rp = profile.rightHand.position;
    const rr = profile.rightHand.rotation;
    const rw = profile.rightHand.wristBend;

    _targetPosR.set(
      rp[0] + bobX + spring.swayPosX + biteShakeX + anim.rightPosOffset.x,
      rp[1] - bobY + spring.swayPosY + spring.equipDrop + biteShakeY + anim.rightPosOffset.y,
      Math.min(-0.22, rp[2] + runTuckZ + wallPullbackZ + anim.rightPosOffset.z),
    );

    if (isRidingScooter) {
      const vibe = Math.sin(time * 26) * 0.0022 * Math.min(1, moveSpeed / 5);
      _targetPosR.y += vibe;
      _targetPosR.z -= scooterSteer * 0.14;
    } else if (profile.category === 'roasting_stick' && roastingOverFire) {
      // Extend forward & tilt down slightly over campfire embers while gently turning wrist!
      _targetPosR.z -= 0.06;
      _targetPosR.y -= 0.015;
    }

    _eulerTmp.set(
      rr[0] + spring.rotLagX + runPumpPitch + (roastingOverFire ? -0.18 : 0),
      rr[1] + spring.rotLagY + (isRidingScooter ? scooterSteer * 0.35 : 0),
      rr[2] + (roastingOverFire ? Math.sin(time * 1.45) * 0.22 : 0),
      'XYZ',
    );
    _quatTmp.setFromEuler(_eulerTmp);
    _targetQuatR.copy(anim.rightQuatOffset).multiply(_quatTmp);

    // Local Wrist Articulation (quaternion interpolation!)
    _eulerTmp.set(
      rw[0] + (roastingOverFire ? Math.sin(time * 1.45) * 0.08 : 0),
      rw[1],
      rw[2] + (roastingOverFire ? Math.sin(time * 1.45) * 0.26 : 0),
      'XYZ',
    );
    _targetWristR.copy(restWristR).multiply(_quatTmp.setFromEuler(_eulerTmp)).multiply(anim.rightWristOffset);

    // Apply Right Hand Smoothly (or snap on first frame)
    const armAlpha = initialized ? 1 - Math.exp(-16 * safeDt) : 1;
    const wristAlpha = initialized ? 1 - Math.exp(-18 * safeDt) : 1;

    rightHand.root.position.lerp(_targetPosR, armAlpha);
    rightHand.root.quaternion.slerp(_targetQuatR, armAlpha);
    rightHand.wristBone.quaternion.slerp(_targetWristR, wristAlpha);

    // Update right hand matrices NOW so two-hand tool support tracking sees exact current-frame tool position!
    rightHand.root.updateMatrixWorld(true);

    // --- 6. Compute Left Hand Target Pose (Base Profile + Two-Hand Support Tracking + Action Clip) ---
    const lp = profile.leftHand.position;
    const lr = profile.leftHand.rotation;
    const lw = profile.leftHand.wristBend;

    // Opposite-phase arm swing while running unarmed for natural human locomotion
    const leftStrideX = profile.twoHanded ? bobX : -bobX * 0.85;
    const leftStrideY = profile.twoHanded ? -bobY : -bobY * 0.9;
    const leftRunPitch = profile.twoHanded ? runPumpPitch : -runPumpPitch;

    _targetPosL.set(
      lp[0] + leftStrideX + spring.swayPosX * 0.85 + anim.leftPosOffset.x,
      lp[1] + leftStrideY + spring.swayPosY * 0.85 + (profile.twoHanded ? spring.equipDrop * 0.7 : 0) + anim.leftPosOffset.y,
      Math.min(-0.22, lp[2] + runTuckZ + wallPullbackZ + anim.leftPosOffset.z),
    );

    if (isRidingScooter) {
      const vibe = Math.sin(time * 26) * 0.0022 * Math.min(1, moveSpeed / 5);
      _targetPosL.y += vibe;
      _targetPosL.z += scooterSteer * 0.14;
    }

    _eulerTmp.set(
      lr[0] + spring.rotLagX * 0.85 + leftRunPitch,
      lr[1] + spring.rotLagY * 0.85 + (isRidingScooter ? scooterSteer * 0.35 : 0),
      lr[2],
      'XYZ',
    );
    _quatTmp.setFromEuler(_eulerTmp);
    _targetQuatL.copy(anim.leftQuatOffset).multiply(_quatTmp);

    // Two-Hand Physical Coordination: Left hand tracks exact attachment point on right-hand tool!
    // (Lower axe handle during idle/chopping, rotating reel crank during fishing, fish body, roasting skewer!)
    const supportBaseWeight =
      profile.category === 'roasting_stick'
        ? roastingOverFire
          ? 0.68
          : 0.25
        : (profile.leftSupportWeight ?? 0);
    const supportBlend =
      !isRidingScooter && profile.twoHanded ? supportBaseWeight * anim.leftSupportBlendMult : 0;

    if (supportBlend > 0.04 && toolController.getLeftSupportPointWorld(profile, _supportWorld)) {
      _supportLocal.copy(_supportWorld);
      root.worldToLocal(_supportLocal);
      // Offset by leftHand's palm gripSocket so the palm center lands directly on the handle/crank!
      _leftSocketLocal.set(0.004, -0.022, -0.056).applyQuaternion(_targetQuatL);
      _supportLocal.sub(_leftSocketLocal);
      _targetPosL.lerp(_supportLocal, supportBlend);
      // Clamp cleanly ahead of camera near plane
      _targetPosL.z = Math.min(-0.22, _targetPosL.z);
    }

    _eulerTmp.set(
      lw[0],
      lw[1],
      lw[2] + (profile.category === 'fishing_rod' && fishingPhase === 'reeling' ? Math.sin(reelPhase) * 0.18 : 0),
      'XYZ',
    );
    _targetWristL.copy(restWristL).multiply(_quatTmp.setFromEuler(_eulerTmp)).multiply(anim.leftWristOffset);

    leftHand.root.position.lerp(_targetPosL, armAlpha);
    leftHand.root.quaternion.slerp(_targetQuatL, armAlpha);
    leftHand.wristBone.quaternion.slerp(_targetWristL, wristAlpha);

    // --- 7. Independent 5-Finger Articulation (IK Grip Pose + Action Finger Overrides + Living Micro-Motion) ---
    const rightFingerTarget =
      anim.rightFingerOverride && anim.fingerOverrideWeight > 0.01
        ? blendFingerPoses(profile.rightFingers, anim.rightFingerOverride, anim.fingerOverrideWeight)
        : profile.rightFingers;

    const leftFingerTarget =
      anim.leftFingerOverride && anim.fingerOverrideWeight > 0.01
        ? blendFingerPoses(profile.leftFingers, anim.leftFingerOverride, anim.fingerOverrideWeight)
        : profile.leftFingers;

    const aliveAmount = profile.category === 'relaxed' ? 0.036 : 0.014;
    fingerController.applyPose(rightHand, rightFingerTarget, safeDt, time, {
      stiffness: 16,
      aliveIdleAmount: aliveAmount,
    });
    fingerController.applyPose(leftHand, leftFingerTarget, safeDt, time, {
      stiffness: 16,
      aliveIdleAmount: aliveAmount,
      reelCrankPhase:
        profile.category === 'fishing_rod' && fishingPhase === 'reeling' ? reelPhase : undefined,
    });

    initialized = true;
  };

  // Suppress unused variable warning while keeping InteractionController available for extension
  void interactionController;

  return {
    root,
    triggerAction,
    setEquippedItem,
    getRodTipWorldPos,
    update,
    dispose: () => {
      camera.remove(root);
      animController.dispose();
      toolController.dispose();
      leftHand.dispose();
      rightHand.dispose();
      materials.dispose();
    },
  };
}
