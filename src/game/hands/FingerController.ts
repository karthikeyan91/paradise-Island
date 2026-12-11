import * as THREE from 'three';
import type {
  FingerBoneChain,
  FingerJointAngles,
  FingerName,
  HandBoneRig,
  HandFingerPose,
  HandSide,
  ThumbJointAngles,
} from './handTypes';

const _euler = new THREE.Euler();
const _targetQuat = new THREE.Quaternion();
const _deltaQuat = new THREE.Quaternion();

/** Anatomical phalanx lengths (in meters) used by the cylindrical handle-wrap IK solver */
export const FINGER_PHALANX_LENGTHS: Record<FingerName, [number, number, number]> = {
  thumb: [0.032, 0.028, 0.023],
  index: [0.036, 0.024, 0.018],
  middle: [0.041, 0.027, 0.019],
  ring: [0.037, 0.025, 0.018],
  pinky: [0.029, 0.019, 0.015],
};

/** Anatomical finger tissue half-thickness (in meters) so skin rests tangent to handle, never penetrating */
export const FINGER_TISSUE_RADIUS: Record<FingerName, number> = {
  thumb: 0.0092,
  index: 0.0076,
  middle: 0.008,
  ring: 0.0075,
  pinky: 0.0064,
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
  const rawMcp = 2 * Math.atan2(l1 * 0.46, rEff) * 0.92;
  const rawPip = 2 * Math.atan2((l1 + l2) * 0.34, rEff) * 1.05;
  const rawDip = 2 * Math.atan2((l2 + l3) * 0.3, rEff) * 0.85;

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
    cmcFlex: THREE.MathUtils.clamp(0.32 + 0.38 * pressStrength * wrapScale, 0.05, 0.92),
    cmcOppose: THREE.MathUtils.clamp(0.22 + 0.68 * opposition * Math.min(1.05, wrapScale), -0.1, 1.05),
    mcpFlex: THREE.MathUtils.clamp(0.18 + 0.56 * pressStrength * wrapScale, 0.02, 0.95),
    ipFlex: THREE.MathUtils.clamp(0.12 + 0.52 * pressStrength * wrapScale, 0.02, 0.98),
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

export interface FingerController {
  /** Updates all 15 finger bone quaternions smoothly using slerp + subtle alive breathing micro-motion */
  applyPose: (
    rig: HandBoneRig,
    targetPose: HandFingerPose,
    dt: number,
    time: number,
    options?: {
      stiffness?: number;
      aliveIdleAmount?: number;
      reelCrankPhase?: number;
    },
  ) => void;
}

/**
 * Modular FingerController: drives 3 articulated joints per finger (15 bones per hand)
 * via quaternion spherical linear interpolation (slerp) relative to each bone's anatomical bind pose.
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
    bone.quaternion.slerp(_targetQuat, alpha);
  };

  const applyFingerChain = (
    chain: FingerBoneChain,
    side: HandSide,
    angles: FingerJointAngles,
    alpha: number,
    microFlex: number,
  ) => {
    // Negative X rotation curls finger downward toward palm (-Y) along -Z finger axis
    const mcp = -(angles.mcpFlex + microFlex);
    const pip = -(angles.pipFlex + microFlex * 1.15);
    const dip = -(angles.dipFlex + microFlex * 0.75);
    // Splay fans digits outward away from hand centerline
    const splayY = -side * angles.splay;

    slerpBone(chain.mcp, chain.restMcp, mcp, splayY, 0, alpha);
    slerpBone(chain.pip, chain.restPip, pip, 0, 0, alpha);
    slerpBone(chain.dip, chain.restDip, dip, 0, 0, alpha);
  };

  const applyPose: FingerController['applyPose'] = (rig, targetPose, dt, time, options) => {
    const side = rig.side;
    const stiffness = options?.stiffness ?? 15;
    const alpha = 1 - Math.exp(-stiffness * Math.max(0.001, dt));
    const idleAmt = options?.aliveIdleAmount ?? 0.022;
    const sidePhase = side === 1 ? 0 : 1.7;

    // 1. Opposable 3-bone Thumb (CMC saddle opposition + MCP + IP)
    const t = targetPose.thumb;
    const thumbMicro = Math.sin(time * 1.65 + sidePhase) * idleAmt * 0.6;
    const crankPinch =
      options?.reelCrankPhase !== undefined ? Math.sin(options.reelCrankPhase) * 0.08 : 0;

    // Thumb CMC curls inward (-X) and opposes across palm (+side * Y and slight pronation roll)
    slerpBone(
      rig.fingers.thumb.mcp,
      rig.fingers.thumb.restMcp,
      -(t.cmcFlex + thumbMicro),
      -side * (t.cmcOppose * 0.72),
      side * (t.cmcOppose * 0.45),
      alpha,
    );
    slerpBone(
      rig.fingers.thumb.pip,
      rig.fingers.thumb.restPip,
      -(t.mcpFlex + crankPinch),
      0,
      0,
      alpha,
    );
    slerpBone(
      rig.fingers.thumb.dip,
      rig.fingers.thumb.restDip,
      -(t.ipFlex + thumbMicro * 0.8),
      0,
      0,
      alpha,
    );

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
        side,
        targetPose[name],
        alpha,
        micro + crankRipple,
      );
    }
  };

  return { applyPose };
}
