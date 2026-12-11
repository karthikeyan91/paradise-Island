import type * as THREE from 'three';
import type { FishingPhase, ItemId } from '../types';

export type HandSide = -1 | 1; // -1 = Left Hand, +1 = Right Hand

export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

export type HandActionType =
  | 'none'
  | 'chop'
  | 'hammer'
  | 'carve'
  | 'strike_fire'
  | 'cast'
  | 'pet'
  | 'pickup'
  | 'putdown'
  | 'place_firewood'
  | 'build'
  | 'throw'
  | 'eat'
  | 'open_door';

export type GripCategory =
  | 'relaxed'
  | 'axe'
  | 'hammer'
  | 'knife'
  | 'fishing_rod'
  | 'fish'
  | 'stick'
  | 'roasting_stick'
  | 'fire_starter'
  | 'spherical'
  | 'grill'
  | 'scooter';

export interface FingerJointAngles {
  mcpFlex: number; // Metacarpophalangeal (knuckle) flexion in radians (positive = curl toward palm)
  pipFlex: number; // Proximal interphalangeal flexion
  dipFlex: number; // Distal interphalangeal flexion
  splay: number; // Side-to-side abduction/adduction in radians
}

export interface ThumbJointAngles {
  cmcFlex: number; // Carpometacarpal saddle flexion
  cmcOppose: number; // Opposition across the palm toward fingers
  mcpFlex: number; // Thumb MCP bend
  ipFlex: number; // Thumb distal tip bend
}

export interface HandFingerPose {
  thumb: ThumbJointAngles;
  index: FingerJointAngles;
  middle: FingerJointAngles;
  ring: FingerJointAngles;
  pinky: FingerJointAngles;
}

export interface HandTransformPose {
  position: [number, number, number];
  rotation: [number, number, number]; // Euler XYZ in radians
  wristBend: [number, number, number]; // Local wrist flexion/radial-ulnar deviation/pronation
}

export interface ToolGripProfile {
  category: GripCategory;
  handleRadius: number; // Meters; drives FingerController IK wrap so fingers stay tangent & never penetrate
  massKg: number; // Drives ToolController spring inertia & swing weight
  twoHanded: boolean;
  rightHand: HandTransformPose;
  leftHand: HandTransformPose;
  rightFingers: HandFingerPose;
  leftFingers: HandFingerPose;
  /** Offset of the tool's grip origin inside rightHand's GripSocket bone */
  toolSocketOffset: [number, number, number];
  toolSocketRotation: [number, number, number];
  /** Optional local point on the tool where leftHand's palm tracks for two-handed coordination */
  leftSupportPointOnTool?: [number, number, number];
  /** Blend factor [0..1] for how tightly leftHand tracks leftSupportPointOnTool */
  leftSupportWeight?: number;
}

export interface FingerBoneChain {
  mcp: THREE.Bone;
  pip: THREE.Bone;
  dip: THREE.Bone;
  restMcp: THREE.Quaternion;
  restPip: THREE.Quaternion;
  restDip: THREE.Quaternion;
}

export interface HandBoneRig {
  side: HandSide;
  root: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  forearmBone: THREE.Bone;
  wristBone: THREE.Bone;
  palmBone: THREE.Bone;
  gripSocket: THREE.Bone;
  fingers: Record<FingerName, FingerBoneChain>;
  dispose: () => void;
}

export interface HandUpdateParams {
  dt: number;
  time: number;
  moveSpeed: number;
  isRunning: boolean;
  isGrounded: boolean;
  fishingPhase: FishingPhase;
  roastingOverFire: boolean;
  roastProgress: number;
  lookDeltaX: number;
  lookDeltaY: number;
  isRidingScooter?: boolean;
  scooterSteer?: number;
  /** Optional normalized proximity [0..1] to an obstacle right in front of the player (wall/door clearance) */
  frontClearance?: number;
}

export interface FirstPersonHandsRig {
  root: THREE.Group;
  triggerAction: (action: HandActionType) => void;
  setEquippedItem: (itemId: ItemId | null, roastingFishId?: ItemId | null, roastProgress?: number) => void;
  getRodTipWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  update: (params: HandUpdateParams) => void;
  dispose: () => void;
}
