import type * as THREE from 'three';
import type { TextureBundle } from './textures';
import { createHandController } from './hands/HandController';
import type {
  FirstPersonHandsRig,
  HandActionType,
  HandControllerOptions,
} from './hands/handTypes';

export type { FirstPersonHandsRig, HandActionType, HandControllerOptions };

export function createFirstPersonHands(
  camera: THREE.PerspectiveCamera,
  textures: TextureBundle,
  options?: HandControllerOptions,
): FirstPersonHandsRig {
  return createHandController(camera, textures, options);
}
