import * as THREE from 'three';
import { PET_OPEN_FINGER_POSE, RELAXED_FINGER_POSE } from './GripController';
import type { HandActionType, HandFingerPose } from './handTypes';

export interface ActionAnimationResult {
  rightPosOffset: THREE.Vector3;
  rightQuatOffset: THREE.Quaternion;
  leftPosOffset: THREE.Vector3;
  leftQuatOffset: THREE.Quaternion;
  rightWristOffset: THREE.Quaternion;
  leftWristOffset: THREE.Quaternion;
  rightFingerOverride: HandFingerPose | null;
  leftFingerOverride: HandFingerPose | null;
  fingerOverrideWeight: number;
  sparkIntensity: number;
  /** Temporarily reduces left-hand tool support tracking during actions like throw/pet/open_door */
  leftSupportBlendMult: number;
  activeAction: HandActionType;
}

export interface HandAnimationController {
  triggerAction: (action: HandActionType) => void;
  update: (dt: number) => ActionAnimationResult;
  getClipNames: () => string[];
  dispose: () => void;
}

interface KeyframePose {
  t: number;
  rPos?: [number, number, number];
  rRot?: [number, number, number];
  lPos?: [number, number, number];
  lRot?: [number, number, number];
  rWrist?: [number, number, number];
  lWrist?: [number, number, number];
}

const _qTmp = new THREE.Quaternion();
const _eTmp = new THREE.Euler();

function buildActionClip(name: string, duration: number, frames: KeyframePose[]): THREE.AnimationClip {
  const times = frames.map((f) => f.t * duration);
  const rPosVals: number[] = [];
  const rQuatVals: number[] = [];
  const lPosVals: number[] = [];
  const lQuatVals: number[] = [];
  const rWVals: number[] = [];
  const lWVals: number[] = [];

  for (const f of frames) {
    const rp = f.rPos ?? [0, 0, 0];
    const lp = f.lPos ?? [0, 0, 0];
    rPosVals.push(rp[0], rp[1], rp[2]);
    lPosVals.push(lp[0], lp[1], lp[2]);

    const rr = f.rRot ?? [0, 0, 0];
    _eTmp.set(rr[0], rr[1], rr[2], 'XYZ');
    _qTmp.setFromEuler(_eTmp);
    rQuatVals.push(_qTmp.x, _qTmp.y, _qTmp.z, _qTmp.w);

    const lr = f.lRot ?? [0, 0, 0];
    _eTmp.set(lr[0], lr[1], lr[2], 'XYZ');
    _qTmp.setFromEuler(_eTmp);
    lQuatVals.push(_qTmp.x, _qTmp.y, _qTmp.z, _qTmp.w);

    const rw = f.rWrist ?? [0, 0, 0];
    _eTmp.set(rw[0], rw[1], rw[2], 'XYZ');
    _qTmp.setFromEuler(_eTmp);
    rWVals.push(_qTmp.x, _qTmp.y, _qTmp.z, _qTmp.w);

    const lw = f.lWrist ?? [0, 0, 0];
    _eTmp.set(lw[0], lw[1], lw[2], 'XYZ');
    _qTmp.setFromEuler(_eTmp);
    lWVals.push(_qTmp.x, _qTmp.y, _qTmp.z, _qTmp.w);
  }

  const tracks: THREE.KeyframeTrack[] = [
    new THREE.VectorKeyframeTrack('RightAnim.position', times, rPosVals),
    new THREE.QuaternionKeyframeTrack('RightAnim.quaternion', times, rQuatVals),
    new THREE.VectorKeyframeTrack('LeftAnim.position', times, lPosVals),
    new THREE.QuaternionKeyframeTrack('LeftAnim.quaternion', times, lQuatVals),
    new THREE.QuaternionKeyframeTrack('RightWristAnim.quaternion', times, rWVals),
    new THREE.QuaternionKeyframeTrack('LeftWristAnim.quaternion', times, lWVals),
  ];

  const clip = new THREE.AnimationClip(name, duration, tracks);
  return clip;
}

/**
 * Authored AnimationClip library for all 14 human hand actions,
 * played via THREE.AnimationMixer with smooth crossfading and quaternion interpolation.
 */
export function buildHandActionClips(): Record<HandActionType, THREE.AnimationClip> {
  return {
    // 1. Living Idle Breathing & Micro-Sway Loop
    none: buildActionClip('idle', 3.4, [
      { t: 0.0, rPos: [0, 0, 0], lPos: [0, 0, 0], rWrist: [0, 0, 0], lWrist: [0, 0, 0] },
      { t: 0.5, rPos: [0.002, 0.0055, -0.002], lPos: [-0.002, 0.005, -0.002], rWrist: [0.025, 0.012, 0.01], lWrist: [0.022, -0.012, -0.01] },
      { t: 1.0, rPos: [0, 0, 0], lPos: [0, 0, 0], rWrist: [0, 0, 0], lWrist: [0, 0, 0] },
    ]),

    // 2. Two-Hand Wood Chopping: Overhead windup -> Weighty diagonal axe strike -> Recoil -> Recovery
    chop: buildActionClip('chop', 0.56, [
      { t: 0.0 },
      {
        t: 0.34,
        rPos: [0.02, 0.145, 0.065],
        rRot: [0.82, -0.18, -0.28],
        rWrist: [0.24, 0.12, 0],
        lPos: [0.04, 0.11, 0.05],
        lRot: [0.65, -0.12, -0.18],
      },
      {
        t: 0.56,
        rPos: [-0.115, -0.125, -0.155],
        rRot: [-0.88, 0.24, 0.32],
        rWrist: [-0.36, -0.16, 0.08],
        lPos: [-0.075, -0.095, -0.12],
        lRot: [-0.62, 0.16, 0.22],
      },
      {
        t: 0.72,
        rPos: [-0.085, -0.095, -0.115],
        rRot: [-0.62, 0.16, 0.22],
        rWrist: [-0.18, -0.08, 0],
        lPos: [-0.05, -0.06, -0.08],
        lRot: [-0.42, 0.1, 0.12],
      },
      { t: 1.0 },
    ]),

    // 3. Hammering: Snappy raised mallet -> Decisive wrist-driven downward impact -> Rebound
    hammer: buildActionClip('hammer', 0.44, [
      { t: 0.0 },
      {
        t: 0.32,
        rPos: [0.015, 0.125, 0.035],
        rRot: [0.72, -0.06, -0.12],
        rWrist: [0.34, 0.0, 0],
      },
      {
        t: 0.54,
        rPos: [-0.035, -0.095, -0.11],
        rRot: [-0.74, 0.08, 0.1],
        rWrist: [-0.46, 0.0, 0],
      },
      {
        t: 0.74,
        rPos: [-0.012, -0.025, -0.04],
        rRot: [-0.18, 0.03, 0.03],
        rWrist: [-0.12, 0, 0],
      },
      { t: 1.0 },
    ]),

    // 4. Knife Carving / Cutting: Left hand steadies branch while right hand performs controlled whittling strokes
    carve: buildActionClip('carve', 0.54, [
      { t: 0.0 },
      {
        t: 0.25,
        rPos: [-0.055, 0.02, -0.065],
        rRot: [-0.28, 0.28, -0.14],
        rWrist: [-0.24, -0.15, 0.18],
        lPos: [0.095, 0.015, -0.055],
        lRot: [0.12, 0.28, 0.16],
      },
      {
        t: 0.52,
        rPos: [-0.105, -0.025, -0.115],
        rRot: [-0.48, 0.36, -0.22],
        rWrist: [-0.34, -0.18, 0.24],
        lPos: [0.1, 0.01, -0.06],
        lRot: [0.1, 0.3, 0.18],
      },
      {
        t: 0.78,
        rPos: [-0.045, 0.02, -0.05],
        rRot: [-0.22, 0.22, -0.1],
        rWrist: [-0.18, -0.1, 0.12],
        lPos: [0.07, 0.008, -0.04],
      },
      { t: 1.0 },
    ]),

    // 5. Two-Hand Fishing Cast: Wind back behind right shoulder -> Whip forward cast -> Follow-through
    cast: buildActionClip('cast', 0.68, [
      { t: 0.0 },
      {
        t: 0.38,
        rPos: [0.035, 0.135, 0.055],
        rRot: [0.84, -0.12, -0.14],
        rWrist: [0.32, 0, 0],
        lPos: [0.025, 0.095, 0.035],
        lRot: [0.58, -0.1, -0.1],
      },
      {
        t: 0.64,
        rPos: [-0.025, -0.035, -0.115],
        rRot: [-0.72, 0.06, 0.1],
        rWrist: [-0.38, 0, 0],
        lPos: [-0.015, -0.025, -0.085],
        lRot: [-0.46, 0.05, 0.06],
      },
      { t: 1.0 },
    ]),

    // 6. Lighting Campfire (Flint & Steel): Two hands strike sharply together with spark burst
    strike_fire: buildActionClip('strike_fire', 0.72, [
      { t: 0.0 },
      {
        t: 0.24,
        lPos: [0.045, 0.015, -0.045],
        lRot: [0.12, 0.2, 0.12],
        rPos: [-0.02, 0.08, -0.035],
        rRot: [0.32, -0.16, -0.2],
        rWrist: [0.22, 0, 0],
      },
      {
        t: 0.44,
        lPos: [0.065, -0.015, -0.065],
        lRot: [-0.08, 0.24, 0.1],
        rPos: [-0.095, -0.055, -0.085],
        rRot: [-0.46, 0.22, 0.24],
        rWrist: [-0.34, 0, 0],
      },
      {
        t: 0.66,
        lPos: [0.055, 0.01, -0.05],
        rPos: [-0.035, 0.055, -0.04],
        rRot: [0.24, -0.12, -0.14],
      },
      {
        t: 0.82,
        lPos: [0.065, -0.018, -0.065],
        rPos: [-0.095, -0.058, -0.085],
        rRot: [-0.48, 0.22, 0.24],
        rWrist: [-0.36, 0, 0],
      },
      { t: 1.0 },
    ]),

    // 7. Petting the Dog: Left hand reaches out gently & strokes Bodie's head/coat with open fingers
    pet: buildActionClip('pet', 1.05, [
      { t: 0.0 },
      {
        t: 0.24,
        lPos: [0.185, 0.095, -0.165],
        lRot: [-0.36, 0.28, 0.42],
        lWrist: [-0.14, 0, 0],
      },
      {
        t: 0.44,
        lPos: [0.195, 0.045, -0.135],
        lRot: [-0.46, 0.28, 0.42],
        lWrist: [-0.28, 0, 0],
      },
      {
        t: 0.64,
        lPos: [0.185, 0.092, -0.168],
        lRot: [-0.34, 0.28, 0.42],
        lWrist: [-0.12, 0, 0],
      },
      {
        t: 0.82,
        lPos: [0.195, 0.042, -0.132],
        lRot: [-0.46, 0.28, 0.42],
        lWrist: [-0.28, 0, 0],
      },
      { t: 1.0 },
    ]),

    // 8. Picking Up Object: Reach down/forward -> Close fingers around object -> Bring back smoothly
    pickup: buildActionClip('pickup', 0.52, [
      { t: 0.0 },
      {
        t: 0.42,
        lPos: [0.115, -0.085, -0.175],
        lRot: [-0.42, 0.24, 0.26],
        lWrist: [-0.18, 0, 0],
      },
      {
        t: 0.68,
        lPos: [0.09, -0.04, -0.115],
        lRot: [-0.16, 0.18, 0.2],
        lWrist: [0.14, 0, 0],
      },
      { t: 1.0 },
    ]),

    // 9. Putting Down Object / Placing Food on Campfire: Extend forward & lower -> Release fingers -> Retract
    putdown: buildActionClip('putdown', 0.56, [
      { t: 0.0 },
      {
        t: 0.42,
        rPos: [-0.085, -0.075, -0.155],
        rRot: [-0.36, -0.16, -0.14],
        rWrist: [-0.2, 0, 0],
        lPos: [0.065, -0.065, -0.125],
        lRot: [-0.3, 0.14, 0.14],
      },
      {
        t: 0.7,
        rPos: [-0.075, -0.055, -0.14],
        rRot: [-0.26, -0.12, -0.1],
        lPos: [0.055, -0.045, -0.11],
      },
      { t: 1.0 },
    ]),

    // 10. Placing Firewood / Branches: Coordinated two-hand pass & arrangement
    place_firewood: buildActionClip('place_firewood', 0.62, [
      { t: 0.0 },
      {
        t: 0.35,
        lPos: [0.11, -0.055, -0.125],
        lRot: [-0.28, 0.34, 0.28],
        rPos: [-0.09, -0.065, -0.145],
        rRot: [-0.32, -0.32, -0.24],
      },
      {
        t: 0.65,
        lPos: [0.12, -0.095, -0.155],
        lRot: [-0.44, 0.38, 0.22],
        rPos: [-0.1, -0.105, -0.165],
        rRot: [-0.46, -0.36, -0.2],
      },
      { t: 1.0 },
    ]),

    // 11. Building / Arranging Stones: Coordinated dual-hand circular arrangement
    build: buildActionClip('build', 0.58, [
      { t: 0.0 },
      {
        t: 0.32,
        lPos: [0.095, -0.06, -0.115],
        lRot: [-0.3, 0.26, 0.2],
        rPos: [-0.095, -0.06, -0.115],
        rRot: [-0.3, -0.26, -0.2],
      },
      {
        t: 0.64,
        lPos: [0.075, -0.085, -0.145],
        lRot: [-0.4, 0.2, 0.16],
        rPos: [-0.075, -0.085, -0.145],
        rRot: [-0.4, -0.2, -0.16],
      },
      { t: 1.0 },
    ]),

    // 12. Throwing Stick: Wind back -> Rapid forward arm whip -> Open fingers on release
    throw: buildActionClip('throw', 0.5, [
      { t: 0.0 },
      {
        t: 0.32,
        rPos: [0.055, 0.145, 0.085],
        rRot: [0.76, -0.22, -0.24],
        rWrist: [0.35, 0, 0],
      },
      {
        t: 0.6,
        rPos: [-0.045, 0.035, -0.215],
        rRot: [-0.95, 0.12, 0.14],
        rWrist: [-0.48, 0, 0],
      },
      { t: 1.0 },
    ]),

    // 13. Eating Food: Smooth lift toward mouth with natural wrist supination & bite motion
    eat: buildActionClip('eat', 0.88, [
      { t: 0.0 },
      {
        t: 0.38,
        rPos: [-0.145, 0.155, 0.155],
        rRot: [0.58, 0.48, -0.28],
        rWrist: [0.22, 0.14, -0.32],
      },
      {
        t: 0.58,
        rPos: [-0.155, 0.175, 0.18],
        rRot: [0.68, 0.52, -0.34],
        rWrist: [0.28, 0.18, -0.36],
      },
      {
        t: 0.74,
        rPos: [-0.135, 0.14, 0.145],
        rRot: [0.52, 0.42, -0.24],
      },
      { t: 1.0 },
    ]),

    // 14. Opening / Closing Door: Left hand reaches to door handle, grips, twists wrist & pushes/pulls!
    open_door: buildActionClip('open_door', 0.56, [
      { t: 0.0 },
      {
        t: 0.32,
        lPos: [0.16, 0.055, -0.185],
        lRot: [-0.22, 0.24, 0.38],
        lWrist: [0.08, 0, 0.15],
      },
      {
        t: 0.54,
        lPos: [0.155, 0.05, -0.215],
        lRot: [-0.26, 0.26, 0.65],
        lWrist: [-0.08, 0, 0.42],
      },
      {
        t: 0.76,
        lPos: [0.11, 0.035, -0.24],
        lRot: [-0.24, 0.18, 0.48],
      },
      { t: 1.0 },
    ]),
  };
}

/**
 * Modular HandAnimationController powered by THREE.AnimationMixer + authored AnimationClips.
 */
export function createHandAnimationController(): HandAnimationController {
  // Virtual animation root driven by THREE.AnimationMixer (keeps base tool grip pose cleanly decoupled!)
  const animRoot = new THREE.Group();
  animRoot.name = 'HandAnimMixerRoot';

  const rightAnimNode = new THREE.Object3D();
  rightAnimNode.name = 'RightAnim';
  const leftAnimNode = new THREE.Object3D();
  leftAnimNode.name = 'LeftAnim';
  const rightWristNode = new THREE.Object3D();
  rightWristNode.name = 'RightWristAnim';
  const leftWristNode = new THREE.Object3D();
  leftWristNode.name = 'LeftWristAnim';

  animRoot.add(rightAnimNode, leftAnimNode, rightWristNode, leftWristNode);

  const mixer = new THREE.AnimationMixer(animRoot);
  const clips = buildHandActionClips();

  const actions = {} as Record<HandActionType, THREE.AnimationAction>;
  (Object.keys(clips) as HandActionType[]).forEach((key) => {
    const act = mixer.clipAction(clips[key]);
    if (key === 'none') {
      act.setLoop(THREE.LoopRepeat, Infinity);
    } else {
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = false;
    }
    actions[key] = act;
  });

  // Start living idle breathing clip
  actions.none.play();

  let activeAction: HandActionType = 'none';
  let activeElapsed = 0;
  let activeDuration = 1;

  const GRAB_CLOSED_POSE: HandFingerPose = {
    thumb: { cmcFlex: 0.62, cmcOppose: 0.85, mcpFlex: 0.54, ipFlex: 0.45 },
    index: { mcpFlex: 0.92, pipFlex: 1.12, dipFlex: 0.68, splay: -0.02 },
    middle: { mcpFlex: 0.96, pipFlex: 1.18, dipFlex: 0.72, splay: 0.0 },
    ring: { mcpFlex: 0.98, pipFlex: 1.2, dipFlex: 0.74, splay: 0.02 },
    pinky: { mcpFlex: 0.95, pipFlex: 1.15, dipFlex: 0.7, splay: 0.05 },
  };

  const triggerAction = (action: HandActionType) => {
    if (action === 'none') return;
    const prev = actions[activeAction];
    const next = actions[action];
    if (!next) return;

    activeAction = action;
    activeElapsed = 0;
    activeDuration = clips[action].duration;

    next.reset();
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    if (prev && prev !== next) {
      prev.crossFadeTo(next, 0.08, false);
    }
    next.play();
  };

  const update = (dt: number): ActionAnimationResult => {
    mixer.update(dt);

    let rightFingerOverride: HandFingerPose | null = null;
    let leftFingerOverride: HandFingerPose | null = null;
    let fingerOverrideWeight = 0;
    let sparkIntensity = 0;
    let leftSupportBlendMult = 1;

    if (activeAction !== 'none') {
      activeElapsed += dt;
      const t = THREE.MathUtils.clamp(activeElapsed / Math.max(0.05, activeDuration), 0, 1);

      if (activeAction === 'strike_fire') {
        if ((t > 0.36 && t < 0.54) || (t > 0.74 && t < 0.9)) {
          sparkIntensity = 0.95;
        }
      } else if (activeAction === 'pet') {
        leftFingerOverride = PET_OPEN_FINGER_POSE;
        fingerOverrideWeight = Math.sin(t * Math.PI);
        leftSupportBlendMult = 1 - fingerOverrideWeight;
      } else if (activeAction === 'pickup') {
        leftFingerOverride = t < 0.42 ? PET_OPEN_FINGER_POSE : GRAB_CLOSED_POSE;
        fingerOverrideWeight = Math.sin(t * Math.PI);
        leftSupportBlendMult = 1 - fingerOverrideWeight;
      } else if (activeAction === 'putdown') {
        rightFingerOverride = t > 0.45 ? PET_OPEN_FINGER_POSE : null;
        leftFingerOverride = t > 0.45 ? PET_OPEN_FINGER_POSE : null;
        fingerOverrideWeight = t > 0.45 ? Math.sin(((t - 0.45) / 0.55) * Math.PI) : 0;
      } else if (activeAction === 'throw') {
        if (t > 0.48) {
          rightFingerOverride = PET_OPEN_FINGER_POSE;
          fingerOverrideWeight = Math.sin(((t - 0.48) / 0.52) * Math.PI);
        }
        leftSupportBlendMult = 0.2;
      } else if (activeAction === 'open_door') {
        leftFingerOverride = t > 0.22 && t < 0.78 ? GRAB_CLOSED_POSE : RELAXED_FINGER_POSE;
        fingerOverrideWeight = Math.sin(t * Math.PI);
        leftSupportBlendMult = 1 - fingerOverrideWeight;
      } else if (activeAction === 'place_firewood' || activeAction === 'build') {
        leftFingerOverride = t < 0.6 ? GRAB_CLOSED_POSE : PET_OPEN_FINGER_POSE;
        fingerOverrideWeight = Math.sin(t * Math.PI) * 0.85;
        leftSupportBlendMult = 0.25;
      }

      if (t >= 1) {
        const finished = actions[activeAction];
        activeAction = 'none';
        actions.none.reset().play();
        finished.crossFadeTo(actions.none, 0.14, false);
      }
    }

    return {
      rightPosOffset: rightAnimNode.position,
      rightQuatOffset: rightAnimNode.quaternion,
      leftPosOffset: leftAnimNode.position,
      leftQuatOffset: leftAnimNode.quaternion,
      rightWristOffset: rightWristNode.quaternion,
      leftWristOffset: leftWristNode.quaternion,
      rightFingerOverride,
      leftFingerOverride,
      fingerOverrideWeight,
      sparkIntensity,
      leftSupportBlendMult,
      activeAction,
    };
  };

  return {
    triggerAction,
    update,
    getClipNames: () => Object.keys(clips),
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(animRoot);
    },
  };
}
