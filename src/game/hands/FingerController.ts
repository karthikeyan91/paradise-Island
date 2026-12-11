import * as THREE from 'three';
import type {
  FingerBoneChain,
  FingerJointAngles,
  FingerName,
  HandBoneRig,
  HandFingerPose,
  ThumbJointAngles,
} from './handTypes';

const _euler = new THREE.Euler();
const _targetQuat = new THREE.Quaternion();
const _deltaQuat = new THREE.Quaternion();

/** Anatomical phalanx lengths (in meters) matching human_hand_rig.glb bone measurements */
export const FINGER_PHALANX_LENGTHS: Record<FingerName, [number, number, number]> = {
  thumb: [0.055, 0.028, 0.022],
  index: [0.050, 0.025, 0.019],
  middle: [0.053, 0.026, 0.024],
  ring: [0.049, 0.026, 0.023],
  pinky: [0.042, 0.022, 0.020],
};

/** Anatomical finger tissue half-thickness (in meters) so skin rests tangent to handle, never penetrating */
export const FINGER_TISSUE_RADIUS: Record<FingerName, number> = {
  thumb: 0.0096,
  index: 0.0078,
  middle: 0.0082,
  ring: 0.0077,
  pinky: 0.0066,
};

/**
 * Analytical Inverse Kinematics for wrapping an anatomical 3-segment human finger
 * around a cylindrical or oval tool handle of radius `handleRadius` without penetrating the handle surface.
 *
 * Uses chord-angle geometry: for each phalanx of length L wrapping around effective radius
 * R_eff = handleRadius + tissueRadius, the required joint flexion angle is
 * theta = 2 * atan2(L * 0.5, R_eff), clamped to real human anatomical joint limits.
 */
export function solveFingerWrapIK(
  finger: Exclude<FingerName, 'thumb'>,
  handleRadius: number,
  gripTightness = 1.0,
  splay = 0,
): FingerJointAngles {
  const [l1, l2, l3] = FINGER_PHALANX_LENGTHS[finger];
  const rEff = Math.max(0.012, handleRadius) + FINGER_TISSUE_RADIUS[finger];
  const tight = THREE.MathUtils.clamp(gripTightness, 0, 1.15);

  // Chord-derived joint angles keep every phalanx segment cleanly outside R_eff
  // Calibrated against human_hand_rig.glb's natural slightly-curved bind pose
  const rawMcp = 2 * Math.atan2(l1 * 0.36, rEff) * 0.88;
  const rawPip = 2 * Math.atan2((l1 + l2) * 0.28, rEff) * 0.98;
  const rawDip = 2 * Math.atan2((l2 + l3) * 0.25, rEff) * 0.78;

  // Natural anatomical joint flexion caps (MCP <= 1.38 rad, PIP <= 1.72 rad, DIP <= 1.25 rad)
  return {
    mcpFlex: THREE.MathUtils.clamp(rawMcp * tight, 0.04, 1.38),
    pipFlex: THREE.MathUtils.clamp(rawPip * tight, 0.06, 1.72),
    dipFlex: THREE.MathUtils.clamp(rawDip * tight, 0.04, 1.25),
    splay: THREE.MathUtils.clamp(splay, -0.28, 0.28),
  };
}

/**
 * Analytical Inverse Kinematics for anatomical thumb opposition across a handle of radius `handleRadius`.
 */
export function solveThumbOppositionIK(
  handleRadius: number,
  opposition = 0.85,
  pressStrength = 0.9,
): ThumbJointAngles {
  const rEff = Math.max(0.012, handleRadius) + FINGER_TISSUE_RADIUS.thumb;
  const wrapScale = THREE.MathUtils.clamp(0.024 / rEff, 0.48, 1.18);

  return {
    cmcFlex: THREE.MathUtils.clamp(0.28 + 0.36 * pressStrength * wrapScale, 0.05, 0.92),
    cmcOppose: THREE.MathUtils.clamp(0.22 + 0.66 * opposition * Math.min(1.05, wrapScale), -0.1, 1.05),
    mcpFlex: THREE.MathUtils.clamp(0.16 + 0.52 * pressStrength * wrapScale, 0.02, 0.95),
    ipFlex: THREE.MathUtils.clamp(0.10 + 0.46 * pressStrength * wrapScale, 0.02, 0.98),
  };
}

/**
 * Builds a full 5-finger pose wrapped around a cylindrical handle via IK, with optional per-finger overrides.
 */
export function buildHandleWrapPose(
  handleRadius: number,
  options?: {
    tightness?: number;
    thumbOpposition?: number;
    thumbPress?: number;
    indexTightness?: number;
    splayScale?: number;
    cascade?: number; // Pinky slightly tighter than index in natural human grips
  },
): HandFingerPose {
  const tight = options?.tightness ?? 1.0;
  const indexTight = options?.indexTightness ?? tight * 0.95;
  const splay = options?.splayScale ?? 1.0;
  const cascade = options?.cascade ?? 0.06;

  return {
    thumb: solveThumbOppositionIK(
      handleRadius,
      options?.thumbOpposition ?? 0.88,
      options?.thumbPress ?? tight,
    ),
    index: solveFingerWrapIK('index', handleRadius, indexTight, -0.05 * splay),
    middle: solveFingerWrapIK('middle', handleRadius, tight, -0.01 * splay),
    ring: solveFingerWrapIK('ring', handleRadius, tight + cascade * 0.5, 0.03 * splay),
    pinky: solveFingerWrapIK('pinky', handleRadius, tight + cascade, 0.08 * splay),
  };
}

/** Smoothly blends two HandFingerPose objects (pure utility for transitions & action layers) */
export function blendFingerPoses(
  a: HandFingerPose,
  b: HandFingerPose,
  alpha: number,
): HandFingerPose {
  const t = THREE.MathUtils.clamp(alpha, 0, 1);
  const lerpFinger = (fa: FingerJointAngles, fb: FingerJointAngles): FingerJointAngles => ({
    mcpFlex: THREE.MathUtils.lerp(fa.mcpFlex, fb.mcpFlex, t),
    pipFlex: THREE.MathUtils.lerp(fa.pipFlex, fb.pipFlex, t),
    dipFlex: THREE.MathUtils.lerp(fa.dipFlex, fb.dipFlex, t),
    splay: THREE.MathUtils.lerp(fa.splay, fb.splay, t),
  });
  return {
    thumb: {
      cmcFlex: THREE.MathUtils.lerp(a.thumb.cmcFlex, b.thumb.cmcFlex, t),
      cmcOppose: THREE.MathUtils.lerp(a.thumb.cmcOppose, b.thumb.cmcOppose, t),
      mcpFlex: THREE.MathUtils.lerp(a.thumb.mcpFlex, b.thumb.mcpFlex, t),
      ipFlex: THREE.MathUtils.lerp(a.thumb.ipFlex, b.thumb.ipFlex, t),
    },
    index: lerpFinger(a.index, b.index),
    middle: lerpFinger(a.middle, b.middle),
    ring: lerpFinger(a.ring, b.ring),
    pinky: lerpFinger(a.pinky, b.pinky),
  };
}

/**
 * Pure bone-axis mapping for `human_hand_rig.glb` finger joints (+Y finger length, -Z palm, -X thumb, +X pinky).
 * Because the Left Hand rig lives inside an X-mirrored container (scale.x = -1),
 * local `-X` flexion and local `-Z` splay automatically mirror anatomically for BOTH hands without sign flipping!
 */
export function computeGlbFingerLocalDeltas(
  angles: FingerJointAngles,
  microFlex = 0,
): {
  mcpEuler: [number, number, number];
  pipFlexX: number;
  dipFlexX: number;
  pipVolumeX: number;
  dipVolumeX: number;
} {
  const mcpX = -(angles.mcpFlex + microFlex);
  const pipX = -(angles.pipFlex + microFlex * 1.15);
  const dipX = -(angles.dipFlex + microFlex * 0.75);
  // In GLB space (+Y fingers), +Z tilts tip toward -X (thumb) and -Z tilts tip toward +X (pinky)
  const splayZ = -angles.splay;

  return {
    mcpEuler: [mcpX, 0, splayZ],
    pipFlexX: pipX,
    dipFlexX: dipX,
    // Volume-preserving deformer bones rotate at exact 50% of their partner joint (verified from GLB hand_articulation)
    pipVolumeX: pipX * 0.5,
    dipVolumeX: dipX * 0.5,
  };
}

/**
 * Pure bone-axis mapping for `human_hand_rig.glb` Thumb CMC/MCP/IP + volume deformers.
 * Rest pose of RightHandThumb1 already angles thumb ~46 deg radially toward -X (`qz = +0.391`).
 * Local -X flexes thumb toward palm, -Y pronates thumb pad to oppose fingers, -Z adducts across palm.
 */
export function computeGlbThumbLocalDeltas(
  thumb: ThumbJointAngles,
  microFlex = 0,
  crankPinch = 0,
): {
  cmcEuler: [number, number, number];
  mcpFlexX: number;
  ipFlexX: number;
  mcpVolumeX: number;
  ipVolumeX: number;
} {
  const cmcX = -(thumb.cmcFlex * 0.78 + microFlex);
  const cmcY = -(thumb.cmcOppose * 0.56);
  const cmcZ = -(thumb.cmcOppose * 0.24);
  const mcpX = -(thumb.mcpFlex * 0.92 + crankPinch);
  const ipX = -(thumb.ipFlex * 0.9 + microFlex * 0.8);

  return {
    cmcEuler: [cmcX, cmcY, cmcZ],
    mcpFlexX: mcpX,
    ipFlexX: ipX,
    mcpVolumeX: mcpX * 0.5,
    ipVolumeX: ipX * 0.5,
  };
}

export interface FingerController {
  /** Updates all articulated finger bones, volume deformers, and metacarpal cupping smoothly via slerp */
  applyPose: (
    rig: HandBoneRig,
    targetPose: HandFingerPose,
    dt: number,
    time: number,
    options?: {
      stiffness?: number;
      aliveIdleAmount?: number;
      reelCrankPhase?: number;
      instantSnap?: boolean;
    },
  ) => void;
}

/**
 * Modular FingerController: drives 3 articulated joints per finger + 10 volume-preserving knuckle deformer bones
 * + ring/pinky metacarpal palm cupping via quaternion slerp relative to each bone's GLB bind pose.
 */
export function createFingerController(): FingerController {
  const slerpBone = (
    bone: THREE.Bone,
    restQuat: THREE.Quaternion,
    rx: number,
    ry: number,
    rz: number,
    alpha: number,
  ) => {
    _euler.set(rx, ry, rz, 'XYZ');
    _deltaQuat.setFromEuler(_euler);
    _targetQuat.copy(restQuat).multiply(_deltaQuat);
    if (alpha >= 0.999) {
      bone.quaternion.copy(_targetQuat);
    } else {
      bone.quaternion.slerp(_targetQuat, alpha);
    }
  };

  const applyFingerChain = (
    chain: FingerBoneChain,
    digitName: Exclude<FingerName, 'thumb'>,
    angles: FingerJointAngles,
    alpha: number,
    microFlex: number,
  ) => {
    const d = computeGlbFingerLocalDeltas(angles, microFlex);

    // Subtle anatomical metacarpal palm cupping on ring & pinky during firm grips
    if (chain.metacarpal && chain.restMetacarpal) {
      const cupWeight = digitName === 'pinky' ? 0.14 : digitName === 'ring' ? 0.075 : 0;
      const cupFlex = cupWeight > 0 ? -Math.min(1, angles.mcpFlex / 1.0) * cupWeight : 0;
      slerpBone(chain.metacarpal, chain.restMetacarpal, cupFlex, 0, 0, alpha);
    }

    slerpBone(chain.mcp, chain.restMcp, d.mcpEuler[0], d.mcpEuler[1], d.mcpEuler[2], alpha);
    slerpBone(chain.pip, chain.restPip, d.pipFlexX, 0, 0, alpha);
    slerpBone(chain.dip, chain.restDip, d.dipFlexX, 0, 0, alpha);

    // Drive volume-preserving joint deformer bones at exact 50% half-angle so skin & knuckles stay organic
    if (chain.pipVolume && chain.restPipVolume) {
      slerpBone(chain.pipVolume, chain.restPipVolume, d.pipVolumeX, 0, 0, alpha);
    }
    if (chain.dipVolume && chain.restDipVolume) {
      slerpBone(chain.dipVolume, chain.restDipVolume, d.dipVolumeX, 0, 0, alpha);
    }
  };

  const applyPose: FingerController['applyPose'] = (rig, targetPose, dt, time, options) => {
    const side = rig.side;
    const stiffness = options?.stiffness ?? 16;
    const alpha = options?.instantSnap ? 1 : 1 - Math.exp(-stiffness * Math.max(0.001, dt));
    const idleAmt = options?.aliveIdleAmount ?? 0.02;
    const sidePhase = side === 1 ? 0 : 1.7;

    // 1. Opposable 3-bone Thumb (CMC saddle opposition + MCP + IP + 2 volume deformers)
    const thumbMicro = Math.sin(time * 1.65 + sidePhase) * idleAmt * 0.6;
    const crankPinch =
      options?.reelCrankPhase !== undefined ? Math.sin(options.reelCrankPhase) * 0.08 : 0;
    const td = computeGlbThumbLocalDeltas(targetPose.thumb, thumbMicro, crankPinch);

    const thumbChain = rig.fingers.thumb;
    slerpBone(
      thumbChain.mcp,
      thumbChain.restMcp,
      td.cmcEuler[0],
      td.cmcEuler[1],
      td.cmcEuler[2],
      alpha,
    );
    slerpBone(thumbChain.pip, thumbChain.restPip, td.mcpFlexX, 0, 0, alpha);
    slerpBone(thumbChain.dip, thumbChain.restDip, td.ipFlexX, 0, 0, alpha);
    if (thumbChain.pipVolume && thumbChain.restPipVolume) {
      slerpBone(thumbChain.pipVolume, thumbChain.restPipVolume, td.mcpVolumeX, 0, 0, alpha);
    }
    if (thumbChain.dipVolume && thumbChain.restDipVolume) {
      slerpBone(thumbChain.dipVolume, thumbChain.restDipVolume, td.ipVolumeX, 0, 0, alpha);
    }

    // 2. Index, Middle, Ring, Pinky with staggered subtle living micro-motion (never frozen!)
    const digits: Exclude<FingerName, 'thumb'>[] = ['index', 'middle', 'ring', 'pinky'];
    for (let i = 0; i < digits.length; i++) {
      const name = digits[i];
      const micro = Math.sin(time * (1.45 + i * 0.22) + sidePhase + i * 0.65) * idleAmt;
      const crankRipple =
        options?.reelCrankPhase !== undefined && i < 2
          ? Math.cos(options.reelCrankPhase + i * 0.5) * 0.1
          : 0;
      applyFingerChain(
        rig.fingers[name],
        name,
        targetPose[name],
        alpha,
        micro + crankRipple,
      );
    }
  };

  return { applyPose };
}
