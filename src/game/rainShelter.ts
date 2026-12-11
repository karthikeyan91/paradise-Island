import { HOUSE_CENTER, HOUSE_FLOOR_Y, HOUSE_HALF_D, HOUSE_HALF_W } from './terrainMath';
import { HOUSE_ARCH } from './house/houseArchitecture';

export interface RainShelterVolume {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** World Y height of roof surface above which rain falls normally and below which rain is blocked */
  roofY: number;
  /** World Y of the sheltered floor */
  floorY: number;
  /** World Y of the roof eaves where water drips off during rain */
  eaveY: number;
}

/**
 * Pure check determining whether a world point (x, y, z) lies inside/beneath a solid roof shelter.
 * Used to block raindrops from ever entering the wooden cabin or scooter shed while keeping
 * rain completely visible outdoors through cabin windows and doorways.
 */
export function isPointUnderRainShelter(
  x: number,
  y: number,
  z: number,
  shelters: readonly RainShelterVolume[],
  margin = 0.05,
): { sheltered: boolean; roofY: number; shelterId: string | null } {
  for (let i = 0; i < shelters.length; i++) {
    const s = shelters[i];
    if (
      x >= s.minX - margin &&
      x <= s.maxX + margin &&
      z >= s.minZ - margin &&
      z <= s.maxZ + margin &&
      y <= s.roofY + 0.35
    ) {
      return { sheltered: true, roofY: s.roofY, shelterId: s.id };
    }
  }
  return { sheltered: false, roofY: 0, shelterId: null };
}

/**
 * Returns the exact roof overhang + enclosed volume for the main wooden island cabin & front porch.
 */
export function getHouseRainShelterVolume(): RainShelterVolume {
  const hx = HOUSE_CENTER.x;
  const hz = HOUSE_CENTER.z;
  return {
    id: 'wooden_cabin',
    minX: hx - HOUSE_HALF_W - HOUSE_ARCH.roofOverhangX + 0.08,
    maxX: hx + HOUSE_HALF_W + HOUSE_ARCH.roofOverhangX - 0.08,
    minZ: hz - HOUSE_HALF_D - HOUSE_ARCH.roofOverhangBackZ + 0.08,
    maxZ: hz + HOUSE_HALF_D + HOUSE_ARCH.porchDepth + HOUSE_ARCH.roofOverhangFrontZ - 0.08,
    roofY: HOUSE_FLOOR_Y + HOUSE_ARCH.wallH + 0.25,
    floorY: HOUSE_FLOOR_Y,
    eaveY: HOUSE_FLOOR_Y + HOUSE_ARCH.wallH - 0.12,
  };
}
