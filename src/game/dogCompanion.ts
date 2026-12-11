import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  chooseNextDogBehavior,
  getNearestFreshwaterTarget,
  resolveDogObstacles,
  type ObstacleBox,
  type ObstacleCircle,
} from './gameLogic';
import { groundHeightAt, HOUSE_CENTER, HOUSE_FLOOR_Y, isInsideHouseFootprint } from './terrainMath';
import type { TextureBundle } from './textures';
import type { DogBehaviorState, DogStateData } from './types';
import {
  computeClampedDogHeadTracking,
  createDogDetectionMemory,
  evaluateDogWildlifeDetection,
  wrapAngleRad,
  type DogPriorityMode,
  type DogVocalType,
  type WildlifeEntity,
} from './wildlifeDetection';

export interface ThrownStickState {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  landed: boolean;
}

export interface DogCompanionRig {
  group: THREE.Group;
  state: DogStateData;
  thrownStickMesh: THREE.Mesh;
  isLoaded: () => boolean;
  getPriorityMode: () => DogPriorityMode;
  callDog: (playerPos: THREE.Vector3) => boolean;
  petDog: (playerPos?: THREE.Vector3) => void;
  feedDog: (playerPos?: THREE.Vector3) => void;
  notifySound: (soundPos: THREE.Vector3) => void;
  throwFetchStick: (origin: THREE.Vector3, dir: THREE.Vector3) => void;
  update: (params: {
    dt: number;
    time: number;
    playerPos: THREE.Vector3;
    playerCameraPos?: THREE.Vector3;
    playerSpeed?: number;
    playerIsSeated?: boolean;
    litCampfirePos: THREE.Vector3 | null;
    porchSleepPos: THREE.Vector3;
    timeOfDay: number;
    obstacles?: readonly ObstacleCircle[];
    wallColliders?: readonly ObstacleBox[];
    doorOpen?: boolean;
    wildlifeEntities?: readonly WildlifeEntity[];
    onBark: (dist: number) => void;
    onVocal?: (type: DogVocalType, worldPos: THREE.Vector3, dist: number) => void;
    onFootstep: (dist: number) => void;
    onFetchReturned: () => void;
  }) => void;
  dispose: () => void;
}

type DogClipName =
  | 'Idle'
  | 'Walk'
  | 'Trot'
  | 'Run'
  | 'Sit'
  | 'Bark'
  | 'LieDown'
  | 'Sleep'
  | 'Sniff'
  | 'Drink'
  | 'Eat';

// Reusable scratch math objects (zero per-frame GC allocations)
const _qTmp = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _eTmp = new THREE.Euler();
const _vTmp = new THREE.Vector3();
const _vLook = new THREE.Vector3();

const DOG_MODEL_URL = '/models/golden-retriever.glb';
const DOG_SCALE = 1.08;
const DOG_RADIUS = 0.42;

// Ground-speed reference calibration matching the GLB Walk/Trot/Run stride lengths (prevents foot sliding)
const WALK_REF_SPEED = 1.55;
const TROT_REF_SPEED = 3.25;
const RUN_REF_SPEED = 5.45;

/**
 * Helper to create a clean QuaternionKeyframeTrack for a named bone on the real GLB skeleton.
 */
function makeBoneRotTrack(
  boneName: string,
  times: number[],
  eulers: [number, number, number][],
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'XYZ');
  for (const [rx, ry, rz] of eulers) {
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

/**
 * Authors additional skeletal AnimationClips directly targeting the GLB model's 31-bone armature
 * (using the verified bone axes of golden-retriever.glb) so all 12 animations run natively through AnimationMixer.
 */
function buildAdditionalSkeletalClips(): Record<'LieDown' | 'Sleep' | 'Sniff' | 'Drink' | 'Eat', THREE.AnimationClip> {
  // 1. LieDown: sphinx-style comfortable resting pose with alert head & gentle chest breathing
  const lieTimes = [0, 1.5, 3.0];
  const lieDownClip = new THREE.AnimationClip('LieDown', 3.0, [
    new THREE.VectorKeyframeTrack('Root.position', lieTimes, [
      0, -0.34, 0,
      0, -0.346, 0,
      0, -0.34, 0,
    ]),
    makeBoneRotTrack('Hips', lieTimes, [[-0.08, 0, 0], [-0.09, 0, 0], [-0.08, 0, 0]]),
    makeBoneRotTrack('Spine', lieTimes, [[0.04, 0, 0], [0.06, 0, 0], [0.04, 0, 0]]),
    makeBoneRotTrack('Chest', lieTimes, [[0.02, 0, 0], [0.055, 0, 0], [0.02, 0, 0]]),
    makeBoneRotTrack('Neck1', lieTimes, [[-0.14, 0, 0], [-0.11, 0, 0], [-0.14, 0, 0]]),
    makeBoneRotTrack('Neck2', lieTimes, [[-0.08, 0, 0], [-0.06, 0, 0], [-0.08, 0, 0]]),
    makeBoneRotTrack('Head', lieTimes, [[0.14, 0, 0], [0.16, 0.03, 0], [0.14, 0, 0]]),
    makeBoneRotTrack('Front_Upper_L', lieTimes, [[-1.18, 0.06, 0], [-1.18, 0.06, 0], [-1.18, 0.06, 0]]),
    makeBoneRotTrack('Front_Lower_L', lieTimes, [[0.22, 0, 0], [0.22, 0, 0], [0.22, 0, 0]]),
    makeBoneRotTrack('Front_Pastern_L', lieTimes, [[-0.38, 0, 0], [-0.38, 0, 0], [-0.38, 0, 0]]),
    makeBoneRotTrack('Front_Upper_R', lieTimes, [[-1.18, -0.06, 0], [-1.18, -0.06, 0], [-1.18, -0.06, 0]]),
    makeBoneRotTrack('Front_Lower_R', lieTimes, [[0.22, 0, 0], [0.22, 0, 0], [0.22, 0, 0]]),
    makeBoneRotTrack('Front_Pastern_R', lieTimes, [[-0.38, 0, 0], [-0.38, 0, 0], [-0.38, 0, 0]]),
    makeBoneRotTrack('Hind_Upper_L', lieTimes, [[-1.08, -0.18, 0.14], [-1.08, -0.18, 0.14], [-1.08, -0.18, 0.14]]),
    makeBoneRotTrack('Hind_Lower_L', lieTimes, [[1.22, 0, 0], [1.22, 0, 0], [1.22, 0, 0]]),
    makeBoneRotTrack('Hind_Pastern_L', lieTimes, [[-0.58, 0, 0], [-0.58, 0, 0], [-0.58, 0, 0]]),
    makeBoneRotTrack('Hind_Upper_R', lieTimes, [[-1.08, 0.18, -0.14], [-1.08, 0.18, -0.14], [-1.08, 0.18, -0.14]]),
    makeBoneRotTrack('Hind_Lower_R', lieTimes, [[1.22, 0, 0], [1.22, 0, 0], [1.22, 0, 0]]),
    makeBoneRotTrack('Hind_Pastern_R', lieTimes, [[-0.58, 0, 0], [-0.58, 0, 0], [-0.58, 0, 0]]),
    makeBoneRotTrack('Tail1', lieTimes, [[0.34, 0.12, 0], [0.34, 0.18, 0], [0.34, 0.12, 0]]),
    makeBoneRotTrack('Tail2', lieTimes, [[0.14, 0.14, 0], [0.14, 0.18, 0], [0.14, 0.14, 0]]),
  ]);

  // 2. Sleep: deeply relaxed curled posture with head resting down on front paws & slow deep breathing
  const sleepTimes = [0, 2.1, 4.2];
  const sleepClip = new THREE.AnimationClip('Sleep', 4.2, [
    new THREE.VectorKeyframeTrack('Root.position', sleepTimes, [
      0, -0.365, 0,
      0, -0.372, 0,
      0, -0.365, 0,
    ]),
    makeBoneRotTrack('Hips', sleepTimes, [[-0.06, 0.12, 0.1], [-0.07, 0.12, 0.1], [-0.06, 0.12, 0.1]]),
    makeBoneRotTrack('Spine', sleepTimes, [[0.06, 0.16, 0.04], [0.095, 0.16, 0.04], [0.06, 0.16, 0.04]]),
    makeBoneRotTrack('Chest', sleepTimes, [[0.06, 0.14, 0.02], [0.11, 0.14, 0.02], [0.06, 0.14, 0.02]]),
    makeBoneRotTrack('Neck1', sleepTimes, [[0.34, 0.18, 0.08], [0.37, 0.18, 0.08], [0.34, 0.18, 0.08]]),
    makeBoneRotTrack('Neck2', sleepTimes, [[0.28, 0.14, 0.06], [0.3, 0.14, 0.06], [0.28, 0.14, 0.06]]),
    makeBoneRotTrack('Head', sleepTimes, [[0.18, 0.1, 0.16], [0.2, 0.1, 0.16], [0.18, 0.1, 0.16]]),
    makeBoneRotTrack('Ear_L', sleepTimes, [[0.12, 0, 0.15], [0.14, 0, 0.15], [0.12, 0, 0.15]]),
    makeBoneRotTrack('Ear_R', sleepTimes, [[0.12, 0, -0.15], [0.14, 0, -0.15], [0.12, 0, -0.15]]),
    makeBoneRotTrack('Front_Upper_L', sleepTimes, [[-1.24, 0.14, 0], [-1.24, 0.14, 0], [-1.24, 0.14, 0]]),
    makeBoneRotTrack('Front_Lower_L', sleepTimes, [[0.24, 0, 0], [0.24, 0, 0], [0.24, 0, 0]]),
    makeBoneRotTrack('Front_Pastern_L', sleepTimes, [[-0.4, 0, 0], [-0.4, 0, 0], [-0.4, 0, 0]]),
    makeBoneRotTrack('Front_Upper_R', sleepTimes, [[-1.24, -0.06, 0], [-1.24, -0.06, 0], [-1.24, -0.06, 0]]),
    makeBoneRotTrack('Front_Lower_R', sleepTimes, [[0.24, 0, 0], [0.24, 0, 0], [0.24, 0, 0]]),
    makeBoneRotTrack('Front_Pastern_R', sleepTimes, [[-0.4, 0, 0], [-0.4, 0, 0], [-0.4, 0, 0]]),
    makeBoneRotTrack('Hind_Upper_L', sleepTimes, [[-1.15, -0.22, 0.18], [-1.15, -0.22, 0.18], [-1.15, -0.22, 0.18]]),
    makeBoneRotTrack('Hind_Lower_L', sleepTimes, [[1.3, 0, 0], [1.3, 0, 0], [1.3, 0, 0]]),
    makeBoneRotTrack('Hind_Pastern_L', sleepTimes, [[-0.64, 0, 0], [-0.64, 0, 0], [-0.64, 0, 0]]),
    makeBoneRotTrack('Hind_Upper_R', sleepTimes, [[-1.15, 0.22, -0.18], [-1.15, 0.22, -0.18], [-1.15, 0.22, -0.18]]),
    makeBoneRotTrack('Hind_Lower_R', sleepTimes, [[1.3, 0, 0], [1.3, 0, 0], [1.3, 0, 0]]),
    makeBoneRotTrack('Hind_Pastern_R', sleepTimes, [[-0.64, 0, 0], [-0.64, 0, 0], [-0.64, 0, 0]]),
    makeBoneRotTrack('Tail1', sleepTimes, [[0.36, 0.28, 0], [0.36, 0.28, 0], [0.36, 0.28, 0]]),
    makeBoneRotTrack('Tail2', sleepTimes, [[0.14, 0.34, 0], [0.14, 0.34, 0], [0.14, 0.34, 0]]),
    makeBoneRotTrack('Tail3', sleepTimes, [[0.06, 0.32, 0], [0.06, 0.32, 0], [0.06, 0.32, 0]]),
  ]);

  // 3. Sniff: lowers head near sand/grass and sweeps side-to-side curiously sniffing
  const sniffTimes = [0, 0.55, 1.1, 1.65, 2.2];
  const sniffClip = new THREE.AnimationClip('Sniff', 2.2, [
    new THREE.VectorKeyframeTrack('Root.position', sniffTimes, [
      0, -0.02, 0,
      0, -0.025, 0,
      0, -0.02, 0,
      0, -0.025, 0,
      0, -0.02, 0,
    ]),
    makeBoneRotTrack('Spine', sniffTimes, [
      [0.08, 0, 0],
      [0.1, 0.04, 0],
      [0.09, 0, 0],
      [0.1, -0.04, 0],
      [0.08, 0, 0],
    ]),
    makeBoneRotTrack('Chest', sniffTimes, [
      [0.1, 0, 0],
      [0.12, 0.06, 0],
      [0.1, 0, 0],
      [0.12, -0.06, 0],
      [0.1, 0, 0],
    ]),
    makeBoneRotTrack('Neck1', sniffTimes, [
      [0.54, 0, 0],
      [0.62, 0.16, 0],
      [0.58, 0, 0],
      [0.62, -0.16, 0],
      [0.54, 0, 0],
    ]),
    makeBoneRotTrack('Neck2', sniffTimes, [
      [0.34, 0, 0],
      [0.4, 0.14, 0],
      [0.36, 0, 0],
      [0.4, -0.14, 0],
      [0.34, 0, 0],
    ]),
    makeBoneRotTrack('Head', sniffTimes, [
      [0.18, 0, 0],
      [0.24, 0.18, 0.05],
      [0.16, 0, 0],
      [0.24, -0.18, -0.05],
      [0.18, 0, 0],
    ]),
    makeBoneRotTrack('Ear_L', sniffTimes, [
      [0.26, 0, 0.12],
      [0.3, 0, 0.16],
      [0.26, 0, 0.12],
      [0.3, 0, 0.16],
      [0.26, 0, 0.12],
    ]),
    makeBoneRotTrack('Ear_R', sniffTimes, [
      [0.26, 0, -0.12],
      [0.3, 0, -0.16],
      [0.26, 0, -0.12],
      [0.3, 0, -0.16],
      [0.26, 0, -0.12],
    ]),
  ]);

  // 4. Drink: lowers neck to freshwater edge with rhythmic lapping jaw & gentle head bob
  const drinkTimes = [0, 0.22, 0.44, 0.66, 0.88];
  const drinkClip = new THREE.AnimationClip('Drink', 0.88, [
    new THREE.VectorKeyframeTrack('Root.position', drinkTimes, [
      0, -0.04, 0,
      0, -0.045, 0,
      0, -0.04, 0,
      0, -0.045, 0,
      0, -0.04, 0,
    ]),
    makeBoneRotTrack('Spine', drinkTimes, [
      [0.12, 0, 0],
      [0.13, 0, 0],
      [0.12, 0, 0],
      [0.13, 0, 0],
      [0.12, 0, 0],
    ]),
    makeBoneRotTrack('Chest', drinkTimes, [
      [0.14, 0, 0],
      [0.16, 0, 0],
      [0.14, 0, 0],
      [0.16, 0, 0],
      [0.14, 0, 0],
    ]),
    makeBoneRotTrack('Neck1', drinkTimes, [
      [0.64, 0, 0],
      [0.7, 0, 0],
      [0.64, 0, 0],
      [0.7, 0, 0],
      [0.64, 0, 0],
    ]),
    makeBoneRotTrack('Neck2', drinkTimes, [
      [0.38, 0, 0],
      [0.44, 0, 0],
      [0.38, 0, 0],
      [0.44, 0, 0],
      [0.38, 0, 0],
    ]),
    makeBoneRotTrack('Head', drinkTimes, [
      [0.2, 0, 0],
      [0.28, 0, 0],
      [0.2, 0, 0],
      [0.28, 0, 0],
      [0.2, 0, 0],
    ]),
    makeBoneRotTrack('Jaw', drinkTimes, [
      [0.06, 0, 0],
      [0.26, 0, 0],
      [0.06, 0, 0],
      [0.26, 0, 0],
      [0.06, 0, 0],
    ]),
    makeBoneRotTrack('Front_Upper_L', drinkTimes, [
      [-0.14, 0.06, 0],
      [-0.14, 0.06, 0],
      [-0.14, 0.06, 0],
      [-0.14, 0.06, 0],
      [-0.14, 0.06, 0],
    ]),
    makeBoneRotTrack('Front_Upper_R', drinkTimes, [
      [-0.14, -0.06, 0],
      [-0.14, -0.06, 0],
      [-0.14, -0.06, 0],
      [-0.14, -0.06, 0],
      [-0.14, -0.06, 0],
    ]),
  ]);

  // 5. Eat: enthusiastic nibbling & chewing animation when fed fish/treats by the player
  const eatTimes = [0, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5];
  const eatClip = new THREE.AnimationClip('Eat', 1.5, [
    new THREE.VectorKeyframeTrack('Root.position', eatTimes, [
      0, -0.03, 0,
      0, -0.04, 0,
      0, -0.025, 0,
      0, -0.04, 0,
      0, -0.02, 0,
      0, -0.03, 0,
      0, -0.03, 0,
    ]),
    makeBoneRotTrack('Chest', eatTimes, [
      [0.12, 0, 0],
      [0.15, 0, 0],
      [0.11, 0, 0],
      [0.15, 0, 0],
      [0.09, 0, 0],
      [0.12, 0, 0],
      [0.12, 0, 0],
    ]),
    makeBoneRotTrack('Neck1', eatTimes, [
      [0.52, 0, 0],
      [0.62, 0.04, 0],
      [0.44, 0, 0],
      [0.58, -0.04, 0],
      [0.34, 0, 0],
      [0.42, 0, 0],
      [0.52, 0, 0],
    ]),
    makeBoneRotTrack('Neck2', eatTimes, [
      [0.32, 0, 0],
      [0.38, 0, 0],
      [0.24, 0, 0],
      [0.36, 0, 0],
      [0.18, 0, 0],
      [0.24, 0, 0],
      [0.32, 0, 0],
    ]),
    makeBoneRotTrack('Head', eatTimes, [
      [0.18, 0, 0],
      [0.26, 0.06, 0],
      [0.12, 0, 0],
      [0.24, -0.06, 0],
      [0.06, 0, 0],
      [0.14, 0, 0],
      [0.18, 0, 0],
    ]),
    makeBoneRotTrack('Jaw', eatTimes, [
      [0.04, 0, 0],
      [0.32, 0, 0],
      [0.04, 0, 0],
      [0.3, 0, 0],
      [0.05, 0, 0],
      [0.24, 0, 0],
      [0.04, 0, 0],
    ]),
  ]);

  return {
    LieDown: lieDownClip,
    Sleep: sleepClip,
    Sniff: sniffClip,
    Drink: drinkClip,
    Eat: eatClip,
  };
}

export function createDogCompanion(
  scene: THREE.Scene,
  textures: TextureBundle,
  initialPos = { x: 0.65, z: 18.8 },
): DogCompanionRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  const initialOnPorch =
    Math.abs(initialPos.x - HOUSE_CENTER.x) < 4.1 &&
    initialPos.z >= HOUSE_CENTER.z - 3.3 &&
    initialPos.z <= HOUSE_CENTER.z + 5.9;
  const startY = initialOnPorch ? HOUSE_FLOOR_Y : groundHeightAt(initialPos.x, initialPos.z);
  group.position.set(initialPos.x, startY, initialPos.z);
  scene.add(group);

  // Inner slope-alignment pivot so the dog tilts smoothly with beach & hillside terrain
  const tiltPivot = new THREE.Group();
  group.add(tiltPivot);

  // Subtle grounded contact shadow beneath paws
  const shadowGeo = track(new THREE.CircleGeometry(0.62, 18));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.018, -0.05);
  group.add(contactShadow);

  // World thrown stick prop for Fetch gameplay + carried mouth stick prop
  const stickMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f6640,
      roughness: 0.86,
      envMapIntensity: 0.2,
    }),
  );
  const thrownStickMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.02, 0.024, 0.52, 7)),
    stickMat,
  );
  thrownStickMesh.visible = false;
  thrownStickMesh.castShadow = true;
  scene.add(thrownStickMesh);

  const mouthStick = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.015, 0.018, 0.44, 6)),
    stickMat,
  );
  mouthStick.rotation.z = Math.PI / 2;
  mouthStick.position.set(0, 0.01, 0.14);
  mouthStick.visible = false;

  // GLTF Rigged Golden Retriever state
  let modelRoot: THREE.Object3D | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  const actions: Partial<Record<DogClipName, THREE.AnimationAction>> = {};
  let activeClip: DogClipName | null = null;
  let loaded = false;
  let disposed = false;

  // Real skeleton bone references for anatomical head look-at, 5-segment tail wag, and ear reactions
  let boneNeck1: THREE.Bone | null = null;
  let boneNeck2: THREE.Bone | null = null;
  let boneHead: THREE.Bone | null = null;
  let boneJaw: THREE.Bone | null = null;
  let boneEarL: THREE.Bone | null = null;
  let boneEarR: THREE.Bone | null = null;
  const tailBones: THREE.Bone[] = [];
  // Pre-overlay quaternion snapshot per bone so procedural overlays NEVER feed back into AnimationMixer or accumulate 360°!
  const overlayBones: THREE.Bone[] = [];
  const preOverlayQuats = new Map<THREE.Bone, THREE.Quaternion>();
  const registerOverlayBone = (b: THREE.Bone | null) => {
    if (!b || preOverlayQuats.has(b)) return;
    overlayBones.push(b);
    preOverlayQuats.set(b, b.quaternion.clone());
  };

  // Smoothly switch AnimationMixer actions with crossfading
  const transitionToClip = (clipName: DogClipName, fadeSec = 0.28, loopOnce = false) => {
    if (!mixer) return;
    const nextAction = actions[clipName] ?? actions.Idle;
    if (!nextAction) return;
    if (activeClip === clipName && !loopOnce) return;

    const prevAction = activeClip ? actions[activeClip] : undefined;
    nextAction.enabled = true;
    nextAction.setLoop(loopOnce ? THREE.LoopOnce : THREE.LoopRepeat, loopOnce ? 1 : Infinity);
    nextAction.clampWhenFinished = loopOnce;
    nextAction.reset();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, fadeSec, false);
    } else {
      nextAction.fadeIn(fadeSec);
    }
    nextAction.play();
    activeClip = clipName;
  };

  // Load the real rigged & textured Golden Retriever GLB asynchronously
  const gltfLoader = new GLTFLoader();
  gltfLoader.load(
    DOG_MODEL_URL,
    (gltf) => {
      if (disposed) return;

      const root = gltf.scene;
      root.scale.setScalar(DOG_SCALE);
      root.position.set(0, 0, 0);

      // Preserve original model skeleton & PBR materials while configuring shadows & texture sharpness
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          // Prevent skinned mesh bounding-box frustum pop when animating
          mesh.frustumCulled = false;

          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m instanceof THREE.MeshStandardMaterial) {
              if (m.map) {
                m.map.anisotropy = 4;
              }
              // Keep fur natural and non-plastic under tropical sunlight
              m.envMapIntensity = m.name === 'Eye_Dark' ? 0.9 : m.name === 'Nose' ? 0.55 : 0.32;
            }
          }
        }
        if ((obj as THREE.Bone).isBone) {
          const b = obj as THREE.Bone;
          if (b.name === 'Neck1') boneNeck1 = b;
          else if (b.name === 'Neck2') boneNeck2 = b;
          else if (b.name === 'Head') boneHead = b;
          else if (b.name === 'Jaw') boneJaw = b;
          else if (b.name === 'Ear_L') boneEarL = b;
          else if (b.name === 'Ear_R') boneEarR = b;
          else if (/^Tail[1-5]$/.test(b.name)) {
            const idx = Number(b.name.slice(4)) - 1;
            tailBones[idx] = b;
          }
        }
      });

      // Register every procedurally overlaid bone with its clean bind rest quaternion
      registerOverlayBone(boneNeck1);
      registerOverlayBone(boneNeck2);
      registerOverlayBone(boneHead);
      registerOverlayBone(boneEarL);
      registerOverlayBone(boneEarR);
      for (const tb of tailBones) {
        registerOverlayBone(tb);
      }

      // Attach carried stick directly to the real Jaw bone!
      if (boneJaw) {
        boneJaw.add(mouthStick);
      } else if (boneHead) {
        boneHead.add(mouthStick);
      } else {
        tiltPivot.add(mouthStick);
      }

      tiltPivot.add(root);
      modelRoot = root;

      // Setup AnimationMixer with all 6 embedded GLB clips + 5 authored skeletal clips
      // NOTE: Do NOT call clip.optimize() because stripping constant bone tracks can leave bones
      // unwritten during blends; our pre-overlay quaternion restore guarantees zero accumulation too.
      mixer = new THREE.AnimationMixer(root);
      for (const clip of gltf.animations) {
        const name = clip.name as DogClipName;
        if (['Idle', 'Walk', 'Trot', 'Run', 'Sit', 'Bark'].includes(name)) {
          actions[name] = mixer.clipAction(clip);
        }
      }

      const extraClips = buildAdditionalSkeletalClips();
      (Object.keys(extraClips) as (keyof typeof extraClips)[]).forEach((key) => {
        const clip = extraClips[key];
        actions[key] = mixer!.clipAction(clip);
      });

      loaded = true;
      transitionToClip('Idle', 0.12);
    },
    undefined,
    (err) => {
      console.error('Failed to load Golden Retriever GLB model:', err);
    },
  );

  const thrownStick: ThrownStickState = {
    active: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    landed: false,
  };

  const state: DogStateData = {
    x: initialPos.x,
    y: startY,
    z: initialPos.z,
    yaw: Math.PI, // Warmly facing the wooden house porch on morning arrival
    behavior: 'FOLLOW',
    happiness: 82,
    thirst: 20,
    hunger: 18,
    stateTimer: 4.5,
    hasBallInMouth: false,
  };

  let roamTarget = new THREE.Vector3(initialPos.x + 3.5, startY, initialPos.z + 2.0);
  let calledTimer = 0;
  let happyWagBoost = 0;
  let petReactionTimer = 0;
  let barkAnimTimer = 0;
  let eatAnimTimer = 0;
  let barkCooldown = 12;
  let stepPhase = 0;
  let lastStepHalf = 0;
  let isFollowingActive = false;
  let playerIdleTimer = 0;

  // Attentive reaction to nearby sounds, player calls, and wildlife detection
  let soundAttentionTimer = 0;
  const soundAttentionPos = new THREE.Vector3();
  let callBarkCooldown = 0;
  let calledArrivalPending = false;
  let pantCooldown = 6.5;
  const detectionMemory = createDogDetectionMemory();
  let activePriorityMode: DogPriorityMode = 'normal';
  const _dogHeadWorldPos = new THREE.Vector3();

  // Damped skeletal look-at angles & ground slope pitch
  let lookYaw = 0;
  let lookPitch = 0;
  let groundPitch = 0;
  let smoothSpeed = 0;

  const triggerBarkAnim = (duration = 1.15) => {
    barkAnimTimer = Math.max(barkAnimTimer, duration);
  };

  /**
   * Calls Bodie toward the player. Returns true if an acknowledgement bark should play
   * (enforcing a cooldown so holding/spamming Call never barks every frame!).
   */
  const callDog = (playerPos: THREE.Vector3): boolean => {
    calledTimer = 7.5;
    calledArrivalPending = true;
    state.behavior = 'GREET_PET';
    state.stateTimer = 6.5;
    state.happiness = Math.min(100, state.happiness + 8);
    happyWagBoost = 5.0;
    soundAttentionTimer = 4.2;
    soundAttentionPos.copy(playerPos);
    roamTarget.set(playerPos.x + 1.5, playerPos.y, playerPos.z + 1.5);
    if (callBarkCooldown <= 0) {
      callBarkCooldown = 1.6;
      triggerBarkAnim(0.95);
      return true;
    }
    return false;
  };

  const petDog = (playerPos?: THREE.Vector3) => {
    state.happiness = Math.min(100, state.happiness + 18);
    happyWagBoost = 5.5;
    petReactionTimer = 2.4;
    state.behavior = 'GREET_PET';
    state.stateTimer = 4.8;
    if (playerPos) {
      soundAttentionPos.copy(playerPos);
      soundAttentionTimer = 3.5;
      const dx = playerPos.x - state.x;
      const dz = playerPos.z - state.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.35 && d < 3.5) {
        const pull = (d - 1.25) * 0.45;
        state.x += (dx / d) * pull;
        state.z += (dz / d) * pull;
      }
      state.yaw = wrapAngleRad(Math.atan2(dx, dz));
    }
  };

  const feedDog = (playerPos?: THREE.Vector3) => {
    state.hunger = Math.max(0, state.hunger - 45);
    state.happiness = Math.min(100, state.happiness + 24);
    happyWagBoost = 6.0;
    eatAnimTimer = 3.2;
    state.behavior = 'EAT_FOOD';
    state.stateTimer = 3.4;
    if (playerPos) {
      const dx = playerPos.x - state.x;
      const dz = playerPos.z - state.z;
      state.yaw = wrapAngleRad(Math.atan2(dx, dz));
    }
  };

  const notifySound = (soundPos: THREE.Vector3) => {
    const d = Math.hypot(soundPos.x - state.x, soundPos.z - state.z);
    if (d < 20) {
      soundAttentionPos.copy(soundPos);
      soundAttentionTimer = 2.6;
      if (state.behavior === 'SLEEP_HOUSE' && d < 5.5) {
        happyWagBoost = Math.max(happyWagBoost, 0.8);
      }
    }
  };

  const throwFetchStick = (origin: THREE.Vector3, dir: THREE.Vector3) => {
    thrownStick.active = true;
    thrownStick.landed = false;
    thrownStick.pos.copy(origin).addScaledVector(dir, 0.7);
    thrownStick.vel.copy(dir).multiplyScalar(14.5);
    thrownStick.vel.y = Math.max(3.5, thrownStick.vel.y + 4.2);
    thrownStickMesh.position.copy(thrownStick.pos);
    thrownStickMesh.visible = true;
    state.hasBallInMouth = false;
    state.behavior = 'FETCH';
    eatAnimTimer = 0;
    happyWagBoost = 4.5;
    triggerBarkAnim(0.85);
  };

  const update: DogCompanionRig['update'] = ({
    dt,
    time,
    playerPos,
    playerCameraPos,
    playerSpeed = 0,
    playerIsSeated = false,
    litCampfirePos,
    porchSleepPos,
    timeOfDay,
    obstacles = [],
    wallColliders = [],
    doorOpen = false,
    wildlifeEntities = [],
    onBark,
    onVocal,
    onFootstep,
    onFetchReturned,
  }) => {
    const emitVocal = (type: DogVocalType, dist: number) => {
      _dogHeadWorldPos.set(state.x, state.y + 0.72, state.z);
      if (onVocal) {
        onVocal(type, _dogHeadWorldPos, dist);
      } else if (type !== 'sniff' && type !== 'pant') {
        onBark(dist);
      }
    };
    // 1. Update thrown stick ballistic arc
    if (thrownStick.active && !thrownStick.landed) {
      thrownStick.vel.y -= 14.0 * dt;
      thrownStick.pos.addScaledVector(thrownStick.vel, dt);
      thrownStickMesh.rotation.x += dt * 7.5;
      thrownStickMesh.rotation.z += dt * 4.2;
      const gh = groundHeightAt(thrownStick.pos.x, thrownStick.pos.z);
      if (thrownStick.pos.y <= Math.max(0.12, gh + 0.08)) {
        thrownStick.pos.y = Math.max(0.12, gh + 0.08);
        thrownStick.landed = true;
        thrownStickMesh.rotation.set(0, Math.random() * Math.PI, Math.PI / 2);
      }
      thrownStickMesh.position.copy(thrownStick.pos);
    }

    // 2. Needs, timers & player idle tracking
    state.thirst = Math.min(100, state.thirst + dt * 0.42);
    state.hunger = Math.min(100, state.hunger + dt * 0.24);
    happyWagBoost = Math.max(0, happyWagBoost - dt);
    calledTimer = Math.max(0, calledTimer - dt);
    callBarkCooldown = Math.max(0, callBarkCooldown - dt);
    petReactionTimer = Math.max(0, petReactionTimer - dt);
    barkAnimTimer = Math.max(0, barkAnimTimer - dt);
    eatAnimTimer = Math.max(0, eatAnimTimer - dt);
    soundAttentionTimer = Math.max(0, soundAttentionTimer - dt);
    state.stateTimer -= dt;

    if (playerSpeed < 0.25) {
      playerIdleTimer += dt;
    } else {
      playerIdleTimer = 0;
    }

    // Finish eating cleanly into happy greeting
    if (state.behavior === 'EAT_FOOD' && eatAnimTimer <= 0) {
      state.behavior = 'GREET_PET';
      state.stateTimer = 3.0;
    }

    // 2B. Reusable Wildlife Detection & Strict Priority Arbitration
    const playerDist = Math.hypot(playerPos.x - state.x, playerPos.z - state.z);
    const hasPlayerCommand =
      calledTimer > 0 ||
      petReactionTimer > 0 ||
      eatAnimTimer > 0 ||
      state.behavior === 'FETCH' ||
      thrownStick.active ||
      state.hasBallInMouth;

    const wildlifeEval = evaluateDogWildlifeDetection({
      dogX: state.x,
      dogZ: state.z,
      dogYaw: state.yaw,
      playerX: playerPos.x,
      playerZ: playerPos.z,
      hasActivePlayerCommand: hasPlayerCommand,
      isSleeping: state.behavior === 'SLEEP_HOUSE',
      entities: wildlifeEntities,
      memory: detectionMemory,
      dt,
    });
    activePriorityMode = wildlifeEval.priorityMode;

    if (wildlifeEval.shouldWake && state.behavior === 'SLEEP_HOUSE') {
      state.behavior = 'FOLLOW';
      state.stateTimer = 4.0;
    }
    if (wildlifeEval.triggeredVocal && !state.hasBallInMouth) {
      emitVocal(wildlifeEval.triggeredVocal, playerDist);
      if (
        wildlifeEval.triggeredVocal === 'warning_crocodile' ||
        wildlifeEval.triggeredVocal === 'curious_crab' ||
        wildlifeEval.triggeredVocal === 'excited_dolphin'
      ) {
        triggerBarkAnim(wildlifeEval.triggeredVocal === 'warning_crocodile' ? 1.25 : 0.85);
      }
      if (wildlifeEval.triggeredVocal === 'excited_dolphin') {
        happyWagBoost = Math.max(happyWagBoost, 2.8);
      }
    }

    // 3. Companion AI Behavior Selection
    if (
      playerDist > 7.5 &&
      (state.behavior === 'SNIFF' || state.behavior === 'LIE_DOWN' || state.behavior === 'GREET_PET') &&
      calledTimer <= 0 &&
      eatAnimTimer <= 0 &&
      activePriorityMode === 'normal'
    ) {
      state.behavior = 'FOLLOW';
      state.stateTimer = 4.0;
    }

    if (
      state.stateTimer <= 0 &&
      state.behavior !== 'FETCH' &&
      state.behavior !== 'EAT_FOOD' &&
      activePriorityMode === 'normal'
    ) {
      const next: DogBehaviorState = chooseNextDogBehavior({
        dog: state,
        playerPos: { x: playerPos.x, z: playerPos.z },
        litCampfire: litCampfirePos ? { x: litCampfirePos.x, z: litCampfirePos.z } : null,
        timeOfDay,
        hasActiveFetchTarget: thrownStick.active || state.hasBallInMouth,
        playerCalled: calledTimer > 0,
        randVal: Math.random(),
        playerIsSeated,
        playerIdleTime: playerIdleTimer,
      });
      state.behavior = next;
      state.stateTimer =
        next === 'PLAY_ROAM'
          ? 5.5
          : next === 'SNIFF'
            ? 4.2 + Math.random() * 2.5
            : next === 'LIE_DOWN'
              ? 6.5 + Math.random() * 4.0
              : 4.5 + Math.random() * 3.5;

      if (next === 'PLAY_ROAM' || next === 'SNIFF') {
        for (let tries = 0; tries < 6; tries++) {
          const ang = Math.random() * Math.PI * 2;
          const r = next === 'SNIFF' ? 2.4 + Math.random() * 3.6 : 4.2 + Math.random() * 5.8;
          const rx = playerPos.x + Math.cos(ang) * r;
          const rz = playerPos.z + Math.sin(ang) * r;
          if (groundHeightAt(rx, rz) > 0.25 && !isInsideHouseFootprint(rx, rz, 0.8)) {
            roamTarget.set(rx, 0, rz);
            break;
          }
        }
      }
    }

    // 4. Target & Speed Selection (Wildlife Priorities + Comfortable Following Hysteresis)
    let targetX = playerPos.x;
    let targetZ = playerPos.z;
    let stopRadius = 2.6;
    let moveSpeed = 3.2;
    let faceWildlifePos: { x: number; z: number } | null = null;

    if (activePriorityMode === 'danger_crocodile' && wildlifeEval.targetEntity) {
      // DANGER: Stop approaching crocodile, back away toward player / inland safety, face threat tensely!
      const croc = wildlifeEval.targetEntity;
      faceWildlifePos = { x: croc.x, z: croc.z };
      const awayX = state.x - croc.x;
      const awayZ = state.z - croc.z;
      const dCroc = Math.hypot(awayX, awayZ) || 1;
      if (dCroc < 8.5) {
        // Retreat cleanly away from crocodile toward player's safe side
        const safeX = state.x + (awayX / dCroc) * 4.5;
        const safeZ = state.z + (awayZ / dCroc) * 4.5;
        targetX = THREE.MathUtils.lerp(safeX, playerPos.x, 0.45);
        targetZ = THREE.MathUtils.lerp(safeZ, playerPos.z, 0.45);
        stopRadius = 0.8;
        moveSpeed = 3.9;
      } else {
        targetX = state.x;
        targetZ = state.z;
        stopRadius = 0.4;
        moveSpeed = 0;
      }
    } else if (activePriorityMode === 'curious_crab' && wildlifeEval.targetEntity) {
      // CURIOUS CRAB: Cautious slow approach keeping safe 2.1m distance; step back slightly if crab scuttles close!
      const crab = wildlifeEval.targetEntity;
      faceWildlifePos = { x: crab.x, z: crab.z };
      const dCrab = wildlifeEval.targetDistance;
      if (dCrab < 1.35) {
        const backX = state.x - crab.x;
        const backZ = state.z - crab.z;
        const bl = Math.hypot(backX, backZ) || 1;
        targetX = state.x + (backX / bl) * 1.4;
        targetZ = state.z + (backZ / bl) * 1.4;
        stopRadius = 0.35;
        moveSpeed = 1.9;
      } else if (dCrab > 2.45) {
        targetX = crab.x;
        targetZ = crab.z;
        stopRadius = 2.15;
        moveSpeed = 1.55;
      } else {
        targetX = state.x;
        targetZ = state.z;
        stopRadius = 0.4;
        moveSpeed = 0;
      }
    } else if (activePriorityMode === 'excited_dolphin' && wildlifeEval.targetEntity) {
      // EXCITED DOLPHIN: Trot safely toward dry shoreline to watch leaping dolphins without entering deep water!
      const dol = wildlifeEval.targetEntity;
      faceWildlifePos = { x: dol.x, z: dol.z };
      const shoreDirX = dol.x - state.x;
      const shoreDirZ = dol.z - state.z;
      const dl = Math.hypot(shoreDirX, shoreDirZ) || 1;
      const candShoreX = state.x + (shoreDirX / dl) * 2.2;
      const candShoreZ = state.z + (shoreDirZ / dl) * 2.2;
      if (groundHeightAt(candShoreX, candShoreZ) > 0.42 && wildlifeEval.targetDistance > 16) {
        targetX = candShoreX;
        targetZ = candShoreZ;
        stopRadius = 0.6;
        moveSpeed = 2.8;
      } else {
        targetX = state.x;
        targetZ = state.z;
        stopRadius = 0.4;
        moveSpeed = 0;
      }
    } else if (state.behavior === 'FETCH') {
      if (!state.hasBallInMouth && thrownStick.active) {
        targetX = thrownStick.pos.x;
        targetZ = thrownStick.pos.z;
        stopRadius = 0.78;
        moveSpeed = 6.4;
      } else {
        targetX = playerPos.x;
        targetZ = playerPos.z;
        stopRadius = 1.85;
        moveSpeed = 5.0;
      }
    } else if (state.behavior === 'EAT_FOOD') {
      targetX = state.x;
      targetZ = state.z;
      stopRadius = 0.5;
      moveSpeed = 0;
    } else if (state.behavior === 'GREET_PET') {
      targetX = playerPos.x;
      targetZ = playerPos.z;
      stopRadius = petReactionTimer > 0 ? 1.35 : 1.95;
      moveSpeed = playerDist > 6 ? 4.8 : 3.2;
    } else if (state.behavior === 'SIT_CAMPFIRE' && litCampfirePos) {
      const ang = Math.atan2(state.z - litCampfirePos.z, state.x - litCampfirePos.x);
      targetX = litCampfirePos.x + Math.cos(ang) * 2.25;
      targetZ = litCampfirePos.z + Math.sin(ang) * 2.25;
      stopRadius = 0.55;
      moveSpeed = 2.6;
    } else if (state.behavior === 'SLEEP_HOUSE') {
      targetX = porchSleepPos.x;
      targetZ = porchSleepPos.z;
      stopRadius = 0.55;
      moveSpeed = 2.2;
    } else if (state.behavior === 'LIE_DOWN') {
      targetX = state.x;
      targetZ = state.z;
      stopRadius = 0.5;
      moveSpeed = 0;
    } else if (state.behavior === 'DRINK_WATER') {
      const fw = getNearestFreshwaterTarget(state.x, state.z);
      targetX = fw.x;
      targetZ = fw.z;
      stopRadius = 0.55;
      moveSpeed = 2.8;
    } else if (state.behavior === 'SNIFF') {
      targetX = roamTarget.x;
      targetZ = roamTarget.z;
      stopRadius = 0.65;
      moveSpeed = 1.65;
    } else if (state.behavior === 'PLAY_ROAM') {
      targetX = roamTarget.x;
      targetZ = roamTarget.z;
      stopRadius = 0.75;
      moveSpeed = 4.6;
    } else {
      // FOLLOW with hysteresis: start walking when > 3.5m away, settle peacefully at 2.4m
      if (playerDist > 3.5) isFollowingActive = true;
      else if (playerDist < 2.45 && playerSpeed < 0.35) isFollowingActive = false;

      if (!isFollowingActive) {
        targetX = state.x;
        targetZ = state.z;
        stopRadius = 0.5;
        moveSpeed = 0;
      } else {
        stopRadius = 2.45;
        moveSpeed = playerDist > 10 ? 5.8 : playerDist > 5.5 ? 3.8 : 2.1;
      }
    }

    // 5. Obstacle-Avoiding Steering & Movement
    const dx = targetX - state.x;
    const dz = targetZ - state.z;
    const dist = Math.hypot(dx, dz);
    let actualSpeed = 0;

    if (dist > stopRadius && moveSpeed > 0.05) {
      let dirX = dx / dist;
      let dirZ = dz / dist;

      // Soft repulsion steering around nearby trees, rocks, and boulders
      let avoidX = 0;
      let avoidZ = 0;
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const ox = state.x - obs.x;
        const oz = state.z - obs.z;
        const avoidR = obs.radius + DOG_RADIUS + 0.95;
        const dSq = ox * ox + oz * oz;
        if (dSq < avoidR * avoidR && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const weight = (1 - d / avoidR) * 1.85;
          avoidX += (ox / d) * weight;
          avoidZ += (oz / d) * weight;
        }
      }

      // Soft repulsion from house walls / porch railings
      for (let i = 0; i < wallColliders.length; i++) {
        const box = wallColliders[i];
        if (box.isDoor && doorOpen) continue;
        const cx = Math.max(box.minX, Math.min(state.x, box.maxX));
        const cz = Math.max(box.minZ, Math.min(state.z, box.maxZ));
        const wx = state.x - cx;
        const wz = state.z - cz;
        const dSq = wx * wx + wz * wz;
        const wallMargin = DOG_RADIUS + 0.55;
        if (dSq < wallMargin * wallMargin && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const weight = (1 - d / wallMargin) * 2.1;
          avoidX += (wx / d) * weight;
          avoidZ += (wz / d) * weight;
        }
      }

      dirX += avoidX;
      dirZ += avoidZ;
      const steerLen = Math.hypot(dirX, dirZ);
      if (steerLen > 0.001) {
        dirX /= steerLen;
        dirZ /= steerLen;
      }

      const step = Math.min(dist - stopRadius * 0.45, moveSpeed * dt);
      const candX = state.x + dirX * step;
      const candZ = state.z + dirZ * step;

      // Hard collision resolution against trees, rocks, walls & furniture
      const resolved = resolveDogObstacles(candX, candZ, DOG_RADIUS, obstacles, wallColliders, doorOpen);
      const validTerrain =
        groundHeightAt(resolved.x, resolved.z) > 0.14 || isInsideHouseFootprint(resolved.x, resolved.z);

      if (validTerrain) {
        const moved = Math.hypot(resolved.x - state.x, resolved.z - state.z);
        state.x = resolved.x;
        state.z = resolved.z;
        actualSpeed = moved / Math.max(dt, 0.001);
      }

      if (actualSpeed > 0.12) {
        const desiredYaw = Math.atan2(dirX, dirZ);
        const diff = wrapAngleRad(desiredYaw - state.yaw);
        state.yaw = wrapAngleRad(state.yaw + diff * Math.min(1, dt * 8.0));
      }
    } else {
      // Arrival / Stationary behavior actions
      if (calledArrivalPending && playerDist < 2.55) {
        calledArrivalPending = false;
        happyWagBoost = Math.max(happyWagBoost, 3.2);
        emitVocal('happy', playerDist);
      }

      if (faceWildlifePos) {
        const desiredYaw = Math.atan2(faceWildlifePos.x - state.x, faceWildlifePos.z - state.z);
        const diff = wrapAngleRad(desiredYaw - state.yaw);
        state.yaw = wrapAngleRad(state.yaw + diff * Math.min(1, dt * 6.5));
      } else if (state.behavior === 'FETCH') {
        if (!state.hasBallInMouth && thrownStick.active) {
          state.hasBallInMouth = true;
          thrownStick.active = false;
          thrownStickMesh.visible = false;
          mouthStick.visible = true;
          triggerBarkAnim(0.7);
          emitVocal('happy', playerDist);
        } else if (state.hasBallInMouth) {
          state.hasBallInMouth = false;
          mouthStick.visible = false;
          state.happiness = Math.min(100, state.happiness + 15);
          happyWagBoost = 5.0;
          state.behavior = 'GREET_PET';
          state.stateTimer = 3.5;
          triggerBarkAnim(0.95);
          emitVocal('happy', playerDist);
          onFetchReturned();
        }
      } else if (state.behavior === 'DRINK_WATER') {
        state.thirst = Math.max(0, state.thirst - dt * 24);
        if (state.thirst <= 5) {
          state.behavior = 'FOLLOW';
          state.stateTimer = 5;
        }
      } else if (state.behavior === 'SIT_CAMPFIRE' && litCampfirePos) {
        const desiredYaw = Math.atan2(litCampfirePos.x - state.x, litCampfirePos.z - state.z);
        const diff = wrapAngleRad(desiredYaw - state.yaw);
        state.yaw = wrapAngleRad(state.yaw + diff * Math.min(1, dt * 3.8));
      } else if (state.behavior !== 'SLEEP_HOUSE' && state.behavior !== 'SNIFF') {
        const desiredYaw = Math.atan2(playerPos.x - state.x, playerPos.z - state.z);
        const diff = wrapAngleRad(desiredYaw - state.yaw);
        state.yaw = wrapAngleRad(state.yaw + diff * Math.min(1, dt * 4.2));
      }
    }

    // 6. Accurate Ground Height & Natural Slope Pitch Alignment
    const onPorch =
      Math.abs(state.x - HOUSE_CENTER.x) < 4.1 &&
      state.z >= HOUSE_CENTER.z - 3.3 &&
      state.z <= HOUSE_CENTER.z + 5.9;
    const onStairs =
      Math.abs(state.x - HOUSE_CENTER.x) < 1.35 &&
      state.z > HOUSE_CENTER.z + 5.9 &&
      state.z <= HOUSE_CENTER.z + 7.5;

    let targetY: number;
    let targetSlopePitch = 0;
    if (onPorch) {
      targetY = HOUSE_FLOOR_Y;
    } else if (onStairs) {
      const t = (state.z - (HOUSE_CENTER.z + 5.9)) / 1.6;
      const gAt = groundHeightAt(state.x, state.z);
      targetY = THREE.MathUtils.lerp(HOUSE_FLOOR_Y, gAt, THREE.MathUtils.clamp(t, 0, 1));
    } else {
      targetY = Math.max(0.14, groundHeightAt(state.x, state.z));
      // Sample forward & back ground height to align dog spine cleanly with island slopes
      const fx = Math.sin(state.yaw) * 0.45;
      const fz = Math.cos(state.yaw) * 0.45;
      const hFront = groundHeightAt(state.x + fx, state.z + fz);
      const hBack = groundHeightAt(state.x - fx, state.z - fz);
      targetSlopePitch = THREE.MathUtils.clamp(-Math.atan2(hFront - hBack, 0.9), -0.32, 0.32);
    }

    state.y = THREE.MathUtils.damp(state.y, targetY, 12, dt);
    groundPitch = THREE.MathUtils.damp(groundPitch, targetSlopePitch, 8, dt);

    group.position.set(state.x, state.y, state.z);
    group.rotation.y = state.yaw;
    tiltPivot.rotation.x = groundPitch;
    mouthStick.visible = state.hasBallInMouth;

    // 7. Smooth Speed Filtering & Footstep Audio Sync
    smoothSpeed = THREE.MathUtils.damp(smoothSpeed, actualSpeed, 10, dt);
    const isMoving = smoothSpeed > 0.28;
    const isSitting =
      !isMoving && (state.behavior === 'SIT_CAMPFIRE' || state.behavior === 'GREET_PET');
    const isLyingDown = !isMoving && state.behavior === 'LIE_DOWN';
    const isSleeping = !isMoving && state.behavior === 'SLEEP_HOUSE';
    const isDrinking = !isMoving && state.behavior === 'DRINK_WATER';
    const isEating = !isMoving && (state.behavior === 'EAT_FOOD' || eatAnimTimer > 0);
    const isSniffing = !isMoving && state.behavior === 'SNIFF';

    if (isMoving) {
      stepPhase += dt * (3.8 + smoothSpeed * 1.45);
      const half = Math.floor(stepPhase / Math.PI);
      if (half !== lastStepHalf) {
        lastStepHalf = half;
        onFootstep(Math.hypot(state.x - playerPos.x, state.z - playerPos.z));
      }
    }

    // 8. AnimationMixer State Machine (All 12 Animations + Zero Head-Spin Accumulation!)
    if (loaded && mixer) {
      // CRITICAL FIX: Restore clean pre-overlay bone quaternions BEFORE mixer.update(dt)
      // so procedural head/neck/tail/ear overlays can NEVER accumulate across frames or spin 360°!
      for (let i = 0; i < overlayBones.length; i++) {
        const b = overlayBones[i];
        const saved = preOverlayQuats.get(b);
        if (saved) b.quaternion.copy(saved);
      }

      let desiredClip: DogClipName = 'Idle';
      let desiredTimeScale = 1.0;

      if (isMoving) {
        if (smoothSpeed > 4.2) {
          desiredClip = 'Run';
          desiredTimeScale = THREE.MathUtils.clamp(smoothSpeed / RUN_REF_SPEED, 0.72, 1.45);
        } else if (smoothSpeed > 2.35) {
          desiredClip = 'Trot';
          desiredTimeScale = THREE.MathUtils.clamp(smoothSpeed / TROT_REF_SPEED, 0.72, 1.4);
        } else {
          desiredClip = 'Walk';
          desiredTimeScale = THREE.MathUtils.clamp(smoothSpeed / WALK_REF_SPEED, 0.65, 1.55);
        }
      } else if (isEating) {
        desiredClip = 'Eat';
        desiredTimeScale = 1.15;
      } else if (isDrinking) {
        desiredClip = 'Drink';
        desiredTimeScale = 1.05;
      } else if (isSleeping) {
        desiredClip = 'Sleep';
        desiredTimeScale = 0.85;
      } else if (isLyingDown) {
        desiredClip = 'LieDown';
        desiredTimeScale = 0.9;
      } else if (
        isSniffing ||
        (activePriorityMode === 'curious_crab' && barkAnimTimer <= 0 && wildlifeEval.targetDistance < 2.6)
      ) {
        desiredClip = 'Sniff';
        desiredTimeScale = 0.95;
      } else if (barkAnimTimer > 0 && !state.hasBallInMouth) {
        desiredClip = 'Bark';
        desiredTimeScale = activePriorityMode === 'danger_crocodile' ? 1.25 : 1.1;
      } else if (isSitting && activePriorityMode === 'normal') {
        desiredClip = 'Sit';
        desiredTimeScale = 1.0;
      } else {
        desiredClip = 'Idle';
        desiredTimeScale = 1.0;
      }

      if (activeClip !== desiredClip) {
        const fade = desiredClip === 'Bark' ? 0.14 : isMoving ? 0.22 : 0.34;
        transitionToClip(desiredClip, fade, false);
      }

      const curAct = activeClip ? actions[activeClip] : undefined;
      if (curAct) {
        curAct.timeScale = desiredTimeScale;
      }

      // Advance the real GLB skeletal AnimationMixer
      mixer.update(dt);

      // Snapshot clean animated quaternions immediately AFTER mixer.update(dt)
      for (let i = 0; i < overlayBones.length; i++) {
        const b = overlayBones[i];
        preOverlayQuats.get(b)?.copy(b.quaternion);
      }

      // 9. Anatomical Post-Mixer Skeletal Overlays (purely additive over snapshot, never accumulating!):
      const isDangerAlert = activePriorityMode === 'danger_crocodile';
      const isCuriousCrab = activePriorityMode === 'curious_crab';
      const isExcitedDolphin = activePriorityMode === 'excited_dolphin';

      // (a) 5-Segment Realistic Tail Wagging (tense/still during crocodile warning; exuberant for dolphins/pets)
      if (tailBones.length > 0) {
        const wagFreq = isSleeping
          ? 0.4
          : isDangerAlert
            ? 2.2
            : happyWagBoost > 0 || petReactionTimer > 0 || isExcitedDolphin
              ? 13.0
              : isCuriousCrab
                ? 7.2
                : isSitting || isEating
                  ? 8.0
                  : 5.5 + (state.happiness / 100) * 3.0;
        const wagAmp = isSleeping
          ? 0.015
          : isDangerAlert
            ? 0.035
            : happyWagBoost > 0 || petReactionTimer > 0 || isExcitedDolphin
              ? 0.34
              : isCuriousCrab
                ? 0.14
                : isSitting || isLyingDown
                  ? 0.16
                  : isMoving
                    ? 0.12
                    : 0.18;

        for (let i = 0; i < tailBones.length; i++) {
          const tb = tailBones[i];
          if (!tb) continue;
          const phase = time * wagFreq - i * 0.48;
          const segWeight = 0.65 + i * 0.16;
          const wagY = Math.sin(phase) * wagAmp * segWeight;
          const postureLiftX =
            i === 0
              ? isDangerAlert
                ? 0.24
                : !isSleeping && (happyWagBoost > 0 || petReactionTimer > 0 || isExcitedDolphin)
                  ? -0.2
                  : 0
              : 0;
          _eTmp.set(postureLiftX, wagY, 0, 'XYZ');
          _qDelta.setFromEuler(_eTmp);
          tb.quaternion.multiply(_qDelta);
        }
      }

      // (b) Anatomically Clamped, Shortest-Arc Head & Neck Look-At (Zero 360° Spinning!)
      const allowLookAt = !isSleeping && !isDrinking && !isEating && !(isSniffing && !isCuriousCrab);
      let lookTarget: { x: number; y: number; z: number } | null = null;
      let lookMaxRange = 14.0;

      if (allowLookAt) {
        if (wildlifeEval.targetEntity && activePriorityMode !== 'normal') {
          lookTarget = {
            x: wildlifeEval.targetEntity.x,
            y: wildlifeEval.targetEntity.y,
            z: wildlifeEval.targetEntity.z,
          };
          lookMaxRange = activePriorityMode === 'excited_dolphin' ? 46 : 22;
        } else if (soundAttentionTimer > 0 && petReactionTimer <= 0) {
          lookTarget = { x: soundAttentionPos.x, y: soundAttentionPos.y, z: soundAttentionPos.z };
          lookMaxRange = 22;
        } else {
          const cam = playerCameraPos ?? _vLook.set(playerPos.x, playerPos.y + 1.55, playerPos.z);
          lookTarget = { x: cam.x, y: cam.y, z: cam.z };
          lookMaxRange = 14.0;
        }
      }

      const headTrack = computeClampedDogHeadTracking({
        dogX: state.x,
        dogY: state.y,
        dogZ: state.z,
        dogYaw: state.yaw,
        target: lookTarget,
        allowLookAt,
        posture: isSleeping ? 'sleeping' : isLyingDown ? 'lying' : isSitting ? 'sitting' : 'standing',
        currentLookYaw: lookYaw,
        currentLookPitch: lookPitch,
        dt,
        maxRange: lookMaxRange,
      });

      lookYaw = headTrack.lookYaw;
      lookPitch = headTrack.lookPitch;

      // Apply clean local-space offsets on top of the post-mixer snapshot
      if (boneNeck1) {
        _eTmp.set(headTrack.neck1Pitch, headTrack.neck1Yaw, 0, 'XYZ');
        _qDelta.setFromEuler(_eTmp);
        boneNeck1.quaternion.multiply(_qDelta);
      }
      if (boneNeck2) {
        _eTmp.set(headTrack.neck2Pitch, headTrack.neck2Yaw, 0, 'XYZ');
        _qDelta.setFromEuler(_eTmp);
        boneNeck2.quaternion.multiply(_qDelta);
      }
      if (boneHead) {
        // Expressive head tilt when curiously watching a beach crab or enjoying pets
        const curiousTiltZ = isCuriousCrab ? 0.24 * Math.sin(time * 1.4 + 0.6) : 0;
        const petTiltZ = petReactionTimer > 0 ? Math.sin(time * 4.5) * 0.14 : 0;
        const petNodX = petReactionTimer > 0 ? -0.14 + Math.sin(time * 5.2) * 0.05 : 0;
        _eTmp.set(headTrack.headPitch + petNodX, headTrack.headYaw, petTiltZ + curiousTiltZ, 'XYZ');
        _qDelta.setFromEuler(_eTmp);
        boneHead.quaternion.multiply(_qDelta);
      }
      if (boneEarL && boneEarR) {
        if (isDangerAlert || isExcitedDolphin || isCuriousCrab || calledTimer > 0) {
          // Perked, forward-listening alert ears
          const perkPitch = isDangerAlert ? 0.22 : 0.16;
          _eTmp.set(perkPitch, 0, -0.16, 'XYZ');
          _qTmp.setFromEuler(_eTmp);
          boneEarL.quaternion.multiply(_qTmp);
          _eTmp.set(perkPitch, 0, 0.16, 'XYZ');
          _qTmp.setFromEuler(_eTmp);
          boneEarR.quaternion.multiply(_qTmp);
        } else if (petReactionTimer > 0) {
          // Soft relaxed ears when enjoying pets
          _eTmp.set(-0.12, 0, 0.18, 'XYZ');
          _qTmp.setFromEuler(_eTmp);
          boneEarL.quaternion.multiply(_qTmp);
          _eTmp.set(-0.12, 0, -0.18, 'XYZ');
          _qTmp.setFromEuler(_eTmp);
          boneEarR.quaternion.multiply(_qTmp);
        }
      }
    }

    // 10. Friendly Occasional Ambient Barks & Soft Tropical Panting (when calm & near player)
    barkCooldown -= dt;
    if (
      barkCooldown <= 0 &&
      activePriorityMode === 'normal' &&
      !isSleeping &&
      !isDrinking &&
      !isEating &&
      !state.hasBallInMouth
    ) {
      barkCooldown = 22 + Math.random() * 24;
      if (playerDist < 20) {
        emitVocal('happy', playerDist);
        happyWagBoost = Math.max(happyWagBoost, 1.8);
        if (!isMoving) {
          triggerBarkAnim(1.0);
        }
      }
    }

    pantCooldown -= dt;
    if (pantCooldown <= 0 && !isSleeping && !isDrinking && !isEating && activePriorityMode === 'normal') {
      pantCooldown = smoothSpeed > 2.2 ? 3.2 + Math.random() * 2.5 : 8.5 + Math.random() * 6.0;
      if (playerDist < 6.5) {
        emitVocal('pant', playerDist);
      }
    }
  };

  return {
    group,
    state,
    thrownStickMesh,
    isLoaded: () => loaded,
    getPriorityMode: () => activePriorityMode,
    callDog,
    petDog,
    feedDog,
    notifySound,
    throwFetchStick,
    update,
    dispose: () => {
      disposed = true;
      if (mixer) {
        mixer.stopAllAction();
        if (modelRoot) mixer.uncacheRoot(modelRoot);
      }
      if (modelRoot) {
        modelRoot.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.geometry?.dispose();
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of mats) {
              if (mat instanceof THREE.MeshStandardMaterial) {
                mat.map?.dispose();
                mat.normalMap?.dispose();
                mat.roughnessMap?.dispose();
                mat.metalnessMap?.dispose();
              }
              mat?.dispose();
            }
          }
        });
      }
      disposables.forEach((d) => d.dispose());
      scene.remove(group);
      scene.remove(thrownStickMesh);
    },
  };
}
