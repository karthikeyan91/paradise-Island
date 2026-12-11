import * as THREE from 'three';
import type { HandActionType } from './handTypes';

export interface InteractionController {
  /** Raycasts slightly ahead of the camera so hands retract subtly instead of clipping into close walls */
  computeFrontClearance: (camera: THREE.PerspectiveCamera, obstacles?: THREE.Object3D[]) => number;
  /** Resolves the right physical hand animation for a semantic world interaction */
  resolveActionForInteraction: (
    kind:
      | 'door'
      | 'pickup'
      | 'putdown'
      | 'campfire_stones'
      | 'campfire_kindling'
      | 'campfire_ignite'
      | 'cook_place'
      | 'pet_dog'
      | 'feed_dog'
      | 'chop'
      | 'hammer'
      | 'carve'
      | 'cast'
      | 'throw'
      | 'eat',
  ) => HandActionType;
}

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

/**
 * Modular InteractionController:
 * - Raycasts camera forward clearance to prevent hand/tool clipping into nearby walls or doorframes
 * - Maps semantic world actions to dedicated skeletal hand animations
 */
export function createInteractionController(): InteractionController {
  const raycaster = new THREE.Raycaster();
  raycaster.near = 0.08;
  raycaster.far = 0.72;

  const computeFrontClearance: InteractionController['computeFrontClearance'] = (
    camera,
    obstacles,
  ) => {
    if (!obstacles || obstacles.length === 0) return 0;
    camera.getWorldPosition(_rayOrigin);
    camera.getWorldDirection(_rayDir);
    raycaster.set(_rayOrigin, _rayDir);
    const hits = raycaster.intersectObjects(obstacles, false);
    if (hits.length === 0) return 0;
    const d = hits[0].distance;
    return THREE.MathUtils.clamp((0.68 - d) / 0.45, 0, 1);
  };

  const resolveActionForInteraction: InteractionController['resolveActionForInteraction'] = (
    kind,
  ) => {
    switch (kind) {
      case 'door':
        return 'open_door';
      case 'pickup':
        return 'pickup';
      case 'putdown':
      case 'cook_place':
        return 'putdown';
      case 'campfire_stones':
        return 'hammer';
      case 'campfire_kindling':
        return 'place_firewood';
      case 'campfire_ignite':
        return 'strike_fire';
      case 'pet_dog':
      case 'feed_dog':
        return 'pet';
      case 'chop':
        return 'chop';
      case 'hammer':
        return 'hammer';
      case 'carve':
        return 'carve';
      case 'cast':
        return 'cast';
      case 'throw':
        return 'throw';
      case 'eat':
        return 'eat';
    }
  };

  return {
    computeFrontClearance,
    resolveActionForInteraction,
  };
}
