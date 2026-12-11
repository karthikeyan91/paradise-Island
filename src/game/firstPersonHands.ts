import type * as THREE from 'three';
import type { TextureBundle } from './textures';
import { createHandController } from './hands/HandController';
import type { FirstPersonHandsRig, HandActionType } from './hands/handTypes';

export type { FirstPersonHandsRig, HandActionType };

export function createFirstPersonHands(
  camera: THREE.PerspectiveCamera,
  textures: TextureBundle,
): FirstPersonHandsRig {
  return createHandController(camera, textures);
}
