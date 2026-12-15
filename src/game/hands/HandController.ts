import * as THREE from 'three';
import type { TextureBundle } from '../textures';
import type { ItemId } from '../types';
import { blendFingerPoses, createFingerController } from './FingerController';
import {
  HAND_GLB_MODEL_URL,
  convertAlignedWristDeltaToGlbBone,
  loadGlbHandRigs,
  type LoadedGlbHandPair,
} from './glbHandLoader';
import { createGripController } from './GripController';
import { createHandAnimationController } from './HandAnimationController';
import type {
  FirstPersonHandsRig,
  HandActionType,
  HandControllerOptions,
  HandRigLoadStatus,
  HandUpdateParams,
} from './handTypes';
import { createInteractionController } from './InteractionController';
import { createToolController } from './ToolController';

const _targetPosR = new THREE.Vector3();
const _targetPosL = new THREE.Vector3();
const _targetQuatR = new THREE.Quaternion();
const _targetQuatL = new THREE.Quaternion();
const _alignedWristR = new THREE.Quaternion();
const _alignedWristL = new THREE.Quaternion();
const _glbWristDeltaR = new THREE.Quaternion();
const _glbWristDeltaL = new THREE.Quaternion();
const _targetWristR = new THREE.Quaternion();
const _targetWristL = new THREE.Quaternion();
const _eulerTmp = new THREE.Euler();
const _quatTmp = new THREE.Quaternion();
const _supportWorld = new THREE.Vector3();
const _supportLocal = new THREE.Vector3();
const _leftSocketLocal = new THREE.Vector3();
const _camWorldQuatInv = new THREE.Quaternion();
const _anchorLocalPos = new THREE.Vector3();
const _anchorLocalQuat = new THREE.Quaternion();
const _socketOffsetRot = new THREE.Vector3();
const _shoulderAnchor = new THREE.Vector3();
const _shoulderToHand = new THREE.Vector3();

/**
 * Pure, unit-testable solver mapping a world-space scooter handlebar grip anchor into
 * first-person camera-local hand root pose so the GLB palm crease sits directly on the rubber grip,
 * with anatomical shoulder-to-wrist IK reach clamping so forearms never stretch or clip the camera.
 */
export function solveScooterHandlebarHandPose(params: {
  anchorWorldPos: THREE.Vector3;
  anchorWorldQuat: THREE.Quaternion;
  handRootParent: THREE.Object3D;
  gripSocketLocalOffset: readonly [number, number, number];
  side: -1 | 1;
  outPos: THREE.Vector3;
  outQuat: THREE.Quaternion;
  maxArmReach?: number;
}): { clamped: boolean } {
  const {
    anchorWorldPos,
    anchorWorldQuat,
    handRootParent,
    gripSocketLocalOffset,
    side,
    outPos,
    outQuat,
    maxArmReach = 0.72,
  } = params;

  // Convert world anchor position & orientation into handRootParent (camera) local space
  _anchorLocalPos.copy(anchorWorldPos);
  handRootParent.worldToLocal(_anchorLocalPos);

  handRootParent.getWorldQuaternion(_camWorldQuatInv).invert();
  _anchorLocalQuat.copy(_camWorldQuatInv).multiply(anchorWorldQuat);

  // Subtract rotated palm GripSocket offset so the exact palmar crease lands on the rubber handlebar grip!
  _socketOffsetRot
    .set(gripSocketLocalOffset[0], gripSocketLocalOffset[1], gripSocketLocalOffset[2])
    .applyQuaternion(_anchorLocalQuat);

  outPos.copy(_anchorLocalPos).sub(_socketOffsetRot);
  outQuat.copy(_anchorLocalQuat);

  // Anatomical shoulder-to-wrist IK reach clamp (prevents forearm detachment if player looks far away)
  _shoulderAnchor.set(side * 0.23, -0.22, 0.08);
  _shoulderToHand.copy(outPos).sub(_shoulderAnchor);
  const dist = _shoulderToHand.length();
  let clamped = false;
  if (dist > maxArmReach && dist > 0.0001) {
    _shoulderToHand.multiplyScalar(maxArmReach / dist);
    outPos.copy(_shoulderAnchor).add(_shoulderToHand);
    clamped = true;
  }
  // Keep hand safely ahead of camera near plane
  if (outPos.z > -0.18) {
    outPos.z = -0.18;
    clamped = true;
  }
  return { clamped };
}

/**
 * Reusable Master HandController orchestrating:
 * - Anatomically rigged GLB Left & Right human hands (`GLTFLoader` + `SkeletonUtils.clone`, 37 bones each)
 * - FingerController (5-finger IK handle wrap + 10 volume-preserving knuckle deformers + metacarpal cupping)
 * - GripController (distinct tool-specific grips for Axe, Hammer, Knife, Fishing Rod, Fish, Stick, Cooking, etc.)
 * - ToolController (composite gripped tools + weight-based spring inertia + two-hand tracking points)
 * - HandAnimationController (THREE.AnimationMixer + 14 authored skeletal AnimationClips)
 * - InteractionController (camera clearance & semantic action mapping)
 *
 * Strictly loads real GLB hand rigs — never silently falls back to procedural/primitive hands if loading fails.
 */
export function createHandController(
  camera: THREE.PerspectiveCamera,
  textures: TextureBundle,
  options?: HandControllerOptions,
): FirstPersonHandsRig {
  const root = new THREE.Group();
  root.name = 'FirstPersonHandRigRoot';
  camera.add(root);

  // Temporary pre-load tool anchors until the real GLB hand rigs finish loading
  const pendingLeftAnchor = new THREE.Group();
  pendingLeftAnchor.visible = false;
  const pendingRightAnchor = new THREE.Group();
  pendingRightAnchor.visible = false;
  root.add(pendingLeftAnchor, pendingRightAnchor);

  const fingerController = createFingerController();
  const gripController = createGripController();
  const toolController = createToolController(pendingLeftAnchor, pendingRightAnchor, textures);
  const animController = createHandAnimationController();
  const interactionController = createInteractionController();

  let loadedPair: LoadedGlbHandPair | null = null;
  let loadStatus: HandRigLoadStatus = 'loading';
  let loadError: string | null = null;
  let disposed = false;

  let equippedId: ItemId | null = null;
  let equippedRoastFishId: ItemId | null = null;
  let equippedRoastProgress = 0;
  let walkCycle = 0;
  let currentProfile = gripController.getProfile('relaxed');
  let initialized = false;

  const modelUrl = options?.modelUrl ?? HAND_GLB_MODEL_URL;

  loadGlbHandRigs(modelUrl)
    .then((pair) => {
      if (disposed) {
        pair.dispose();
        return;
      }
      loadedPair = pair;
      loadStatus = 'ready';
      loadError = null;

      root.remove(pendingLeftAnchor, pendingRightAnchor);
      root.add(pair.leftHand.root, pair.rightHand.root);

      // Re-parent tools onto the real GLB mixamorig:RightHand palm GripSockets
      toolController.attachToHandRigs(pair.leftHand, pair.rightHand);
      toolController.setEquippedItem(
        equippedId,
        currentProfile,
        equippedRoastFishId,
        equippedRoastProgress,
      );

      // Snap fingers cleanly to active grip pose on first visible frame (no pop from open rest pose)
      fingerController.applyPose(pair.rightHand, currentProfile.rightFingers, 0.016, 0, {
        instantSnap: true,
      });
      fingerController.applyPose(pair.leftHand, currentProfile.leftFingers, 0.016, 0, {
        instantSnap: true,
      });
      initialized = false;
    })
    .catch((err) => {
      if (disposed) return;
      const msg = err instanceof Error ? err.message : String(err);
      loadStatus = 'error';
      loadError = msg;
      console.error('[HandController] Rigged GLB human hand asset failed to load:', msg);
      options?.onLoadError?.(msg);
    });

  const setEquippedItem: FirstPersonHandsRig['setEquippedItem'] = (
    itemId,
    roastingFishId = null,
    roastProgress = 0,
  ) => {
    equippedId = itemId;
    equippedRoastFishId = roastingFishId;
    equippedRoastProgress = roastProgress;
    currentProfile = gripController.getProfileForItem(itemId, false);
    toolController.setEquippedItem(itemId, currentProfile, roastingFishId, roastProgress);
  };

  const triggerAction: FirstPersonHandsRig['triggerAction'] = (action: HandActionType) => {
    animController.triggerAction(action);
  };

  const setFishingRodTier: FirstPersonHandsRig['setFishingRodTier'] = (rodId) => {
    toolController.setFishingRodTier(rodId);
  };

  const getRodTipWorldPos: FirstPersonHandsRig['getRodTipWorldPos'] = (out) =>
    toolController.getRodTipWorldPos(out);

  const getLoadState: FirstPersonHandsRig['getLoadState'] = () => ({
    status: loadStatus,
    error: loadError,
  });

  const update: FirstPersonHandsRig['update'] = ({
    dt,
    time,
    moveSpeed,
    isRunning,
    isGrounded,
    fishingPhase,
    fishingCastPower = 0,
    fishingLineTension = 0,
    fishingFishDartDir = 0,
    isReelingInput = false,
    roastingOverFire,
    roastProgress,
    lookDeltaX,
    lookDeltaY,
    isRidingScooter = false,
    scooterSteer = 0,
    scooterGripTargets = null,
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
      fishingCastPower,
      fishingLineTension,
      fishingFishDartDir,
      isReelingInput,
      roastingOverFire,
      roastProgress,
      lookDeltaX,
      lookDeltaY,
      moveSpeed,
      isRunning,
      isGrounded,
    });
    toolController.setSparkIntensity(anim.sparkIntensity);

    // Wait for GLB hand rigs to finish loading (never render primitive fallback hands)
    if (!loadedPair) return;
    const { leftHand, rightHand } = loadedPair;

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

    // --- 5. Compute Right & Left Hand Target Poses ---
    const usePhysicalScooterAnchors = isRidingScooter && scooterGripTargets != null;
    const throttleIn = scooterGripTargets?.throttleInput ?? 0;
    const vibe = isRidingScooter
      ? Math.sin(time * 28) * 0.0018 * Math.min(1, moveSpeed / 6)
      : 0;

    if (usePhysicalScooterAnchors) {
      // Physically lock BOTH GLB hands directly onto the scooter's real world-space handlebar rubber grips!
      root.updateMatrixWorld(true);

      solveScooterHandlebarHandPose({
        anchorWorldPos: scooterGripTargets.rightPos,
        anchorWorldQuat: scooterGripTargets.rightQuat,
        handRootParent: root,
        gripSocketLocalOffset: rightHand.gripSocketLocalOffset,
        side: 1,
        outPos: _targetPosR,
        outQuat: _targetQuatR,
      });
      _targetPosR.y += vibe;

      solveScooterHandlebarHandPose({
        anchorWorldPos: scooterGripTargets.leftPos,
        anchorWorldQuat: scooterGripTargets.leftQuat,
        handRootParent: root,
        gripSocketLocalOffset: leftHand.gripSocketLocalOffset,
        side: -1,
        outPos: _targetPosL,
        outQuat: _targetQuatL,
      });
      _targetPosL.y += vibe;

      // Subtle right-wrist throttle roll when accelerating & slight neutral brace on left wrist
      const throttleTwist = Math.max(0, throttleIn) * 0.24;
      const brakePitch = throttleIn < -0.05 ? -0.10 : 0;
      _eulerTmp.set(-0.06 + throttleTwist + brakePitch, 0, 0, 'XYZ');
      _alignedWristR.setFromEuler(_eulerTmp);
      convertAlignedWristDeltaToGlbBone(_alignedWristR, rightHand.isMirroredLeft, _glbWristDeltaR);
      _targetWristR.copy(rightHand.restWrist).multiply(_glbWristDeltaR);

      _eulerTmp.set(-0.06 + brakePitch, 0, 0, 'XYZ');
      _alignedWristL.setFromEuler(_eulerTmp);
      convertAlignedWristDeltaToGlbBone(_alignedWristL, leftHand.isMirroredLeft, _glbWristDeltaL);
      _targetWristL.copy(leftHand.restWrist).multiply(_glbWristDeltaL);

      // High-responsiveness handlebar lock so hands NEVER lag behind fast left/right steering!
      const lockAlpha = initialized ? 1 - Math.exp(-38 * safeDt) : 1;
      const wristAlpha = initialized ? 1 - Math.exp(-20 * safeDt) : 1;

      rightHand.root.position.lerp(_targetPosR, lockAlpha);
      rightHand.root.quaternion.slerp(_targetQuatR, lockAlpha);
      rightHand.wristBone.quaternion.slerp(_targetWristR, wristAlpha);

      leftHand.root.position.lerp(_targetPosL, lockAlpha);
      leftHand.root.quaternion.slerp(_targetQuatL, lockAlpha);
      leftHand.wristBone.quaternion.slerp(_targetWristL, wristAlpha);
    } else {
      const rp = profile.rightHand.position;
      const rr = profile.rightHand.rotation;
      const rw = profile.rightHand.wristBend;

      // Subtle cast-charging backswing raise & fish-fight tension brace on the fishing rod
      const chargeRaiseY =
        profile.category === 'fishing_rod' && fishingPhase === 'charging' ? fishingCastPower * 0.08 : 0;
      const chargePullZ =
        profile.category === 'fishing_rod' && fishingPhase === 'charging' ? fishingCastPower * 0.055 : 0;
      const chargePitch =
        profile.category === 'fishing_rod' && fishingPhase === 'charging' ? fishingCastPower * 0.42 : 0;
      const tensionShake =
        profile.category === 'fishing_rod' && fishingPhase === 'reeling' && fishingLineTension > 0.65
          ? Math.sin(time * 42) * 0.004 * (fishingLineTension - 0.65)
          : 0;

      _targetPosR.set(
        rp[0] + bobX + spring.swayPosX + biteShakeX + tensionShake + anim.rightPosOffset.x,
        rp[1] - bobY + spring.swayPosY + spring.equipDrop + biteShakeY + chargeRaiseY + anim.rightPosOffset.y,
        Math.min(-0.24, rp[2] + runTuckZ + wallPullbackZ + chargePullZ + anim.rightPosOffset.z),
      );

      if (isRidingScooter) {
        _targetPosR.y += vibe;
        _targetPosR.z -= scooterSteer * 0.14;
      } else if (profile.category === 'roasting_stick' && roastingOverFire) {
        _targetPosR.z -= 0.06;
        _targetPosR.y -= 0.015;
      }

      _eulerTmp.set(
        rr[0] + spring.rotLagX + runPumpPitch + chargePitch + (roastingOverFire ? -0.18 : 0),
        rr[1] + spring.rotLagY + (isRidingScooter ? scooterSteer * 0.35 : 0),
        rr[2] + (roastingOverFire ? Math.sin(time * 1.45) * 0.22 : 0),
        'XYZ',
      );
      _quatTmp.setFromEuler(_eulerTmp);
      _targetQuatR.copy(anim.rightQuatOffset).multiply(_quatTmp);

      // Local Wrist Articulation converted accurately from Aligned Hand Space into GLB mixamorig:RightHand bone space
      _eulerTmp.set(
        rw[0] + (roastingOverFire ? Math.sin(time * 1.45) * 0.08 : 0),
        rw[1],
        rw[2] + (roastingOverFire ? Math.sin(time * 1.45) * 0.26 : 0),
        'XYZ',
      );
      _alignedWristR.setFromEuler(_eulerTmp).multiply(anim.rightWristOffset);
      convertAlignedWristDeltaToGlbBone(_alignedWristR, rightHand.isMirroredLeft, _glbWristDeltaR);
      _targetWristR.copy(rightHand.restWrist).multiply(_glbWristDeltaR);

      // Apply Right Hand Smoothly (or snap on first frame after GLB loads)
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

      const leftStrideX = profile.twoHanded ? bobX : -bobX * 0.85;
      const leftStrideY = profile.twoHanded ? -bobY : -bobY * 0.9;
      const leftRunPitch = profile.twoHanded ? runPumpPitch : -runPumpPitch;

      _targetPosL.set(
        lp[0] + leftStrideX + spring.swayPosX * 0.85 + anim.leftPosOffset.x,
        lp[1] + leftStrideY + spring.swayPosY * 0.85 + (profile.twoHanded ? spring.equipDrop * 0.7 : 0) + anim.leftPosOffset.y,
        Math.min(-0.24, lp[2] + runTuckZ + wallPullbackZ + anim.leftPosOffset.z),
      );

      if (isRidingScooter) {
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
        _leftSocketLocal
          .set(...leftHand.gripSocketLocalOffset)
          .applyQuaternion(_targetQuatL);
        _supportLocal.sub(_leftSocketLocal);
        _targetPosL.lerp(_supportLocal, supportBlend);
        _targetPosL.z = Math.min(-0.24, _targetPosL.z);
      }

      _eulerTmp.set(
        lw[0],
        lw[1],
        lw[2] + (profile.category === 'fishing_rod' && fishingPhase === 'reeling' ? Math.sin(reelPhase) * 0.18 : 0),
        'XYZ',
      );
      _alignedWristL.setFromEuler(_eulerTmp).multiply(anim.leftWristOffset);
      convertAlignedWristDeltaToGlbBone(_alignedWristL, leftHand.isMirroredLeft, _glbWristDeltaL);
      _targetWristL.copy(leftHand.restWrist).multiply(_glbWristDeltaL);

      leftHand.root.position.lerp(_targetPosL, armAlpha);
      leftHand.root.quaternion.slerp(_targetQuatL, armAlpha);
      leftHand.wristBone.quaternion.slerp(_targetWristL, wristAlpha);
    }

    // --- 7. Independent 5-Finger Articulation (37-Bone GLB Skeleton + Volume Deformers + Living Micro-Motion) ---
    const rightFingerTarget =
      anim.rightFingerOverride && anim.fingerOverrideWeight > 0.01
        ? blendFingerPoses(profile.rightFingers, anim.rightFingerOverride, anim.fingerOverrideWeight)
        : profile.rightFingers;

    const leftFingerTarget =
      anim.leftFingerOverride && anim.fingerOverrideWeight > 0.01
        ? blendFingerPoses(profile.leftFingers, anim.leftFingerOverride, anim.fingerOverrideWeight)
        : profile.leftFingers;

    const aliveAmount = profile.category === 'relaxed' ? 0.032 : 0.013;
    fingerController.applyPose(rightHand, rightFingerTarget, safeDt, time, {
      stiffness: 16,
      aliveIdleAmount: aliveAmount,
      instantSnap: !initialized,
    });
    fingerController.applyPose(leftHand, leftFingerTarget, safeDt, time, {
      stiffness: 16,
      aliveIdleAmount: aliveAmount,
      reelCrankPhase:
        profile.category === 'fishing_rod' && fishingPhase === 'reeling' ? reelPhase : undefined,
      instantSnap: !initialized,
    });

    initialized = true;
  };

  // Keep InteractionController exported/available for future world raycast integration
  void interactionController;

  return {
    root,
    triggerAction,
    setEquippedItem,
    setFishingRodTier,
    getRodTipWorldPos,
    getLoadState,
    update,
    dispose: () => {
      disposed = true;
      camera.remove(root);
      animController.dispose();
      toolController.dispose();
      loadedPair?.dispose();
    },
  };
}
