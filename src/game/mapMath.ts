import {
  FRESHWATER_SPOTS,
  HOUSE_CENTER,
  MOUNTAIN_CENTER,
  WATER_LEVEL,
  groundHeightAt,
  isInsideHouseFootprint,
} from './terrainMath';

/**
 * World-space bounds (in meters) covering the entire sculpted island,
 * northern mountain headland (-Z), and southern sandy beach cove (+Z).
 * Square aspect (204m x 204m) keeps East/West and North/South scale 1:1.
 */
export const ISLAND_MAP_BOUNDS = {
  minX: -102,
  maxX: 102,
  minZ: -120,
  maxZ: 84,
} as const;

export interface MapNormalizedPos {
  /** Normalized horizontal coordinate [0..1] (0 = West, 1 = East) */
  u: number;
  /** Normalized vertical coordinate [0..1] (0 = North, 1 = South) */
  v: number;
  /** True when the world coordinate lies inside the core map bounds */
  inBounds: boolean;
}

/**
 * Converts a 3D world (x, z) position to normalized [0..1] top-down minimap coordinates.
 * Convention matches the game compass: North = -Z (top), South = +Z (bottom), East = +X (right).
 */
export function worldToMapNorm(x: number, z: number): MapNormalizedPos {
  const { minX, maxX, minZ, maxZ } = ISLAND_MAP_BOUNDS;
  const rawU = (x - minX) / (maxX - minX);
  const rawV = (z - minZ) / (maxZ - minZ);
  const inBounds = rawU >= 0 && rawU <= 1 && rawV >= 0 && rawV <= 1;
  return {
    u: Math.max(0.03, Math.min(0.97, rawU)),
    v: Math.max(0.03, Math.min(0.97, rawV)),
    inBounds,
  };
}

/**
 * Inverse mapping from normalized [0..1] minimap pixel coordinates back to world (x, z),
 * used to bake the true analytical island coastline, trails, pools, and mountain contours.
 */
export function mapNormToWorld(u: number, v: number): { x: number; z: number } {
  const { minX, maxX, minZ, maxZ } = ISLAND_MAP_BOUNDS;
  return {
    x: minX + u * (maxX - minX),
    z: minZ + v * (maxZ - minZ),
  };
}

/**
 * Returns a clean human-readable island landmark/biome zone label for the player's current position.
 */
export function getIslandZoneName(x: number, z: number): string {
  if (isInsideHouseFootprint(x, z, 2.5)) return 'Wooden Cabin';
  if (Math.hypot(x - -27.5, z - 47.8) < 13.5) return 'Shipwreck Cove';
  for (const spot of FRESHWATER_SPOTS) {
    if (Math.hypot(x - spot.x, z - spot.z) <= spot.radius + 4.5) {
      return spot.name;
    }
  }
  const h = groundHeightAt(x, z);
  if (h <= WATER_LEVEL + 0.15) return 'Tropical Ocean';
  if (Math.hypot(x - MOUNTAIN_CENTER.x, z - MOUNTAIN_CENTER.z) < 28 || h > 11) {
    return 'Mountain Peak';
  }
  if (z > -38 && z < 10 && Math.abs(x) < 24 && h > 1.3) {
    return 'Open Meadow';
  }
  if (h < 2.25) {
    return z > HOUSE_CENTER.z ? 'South Beach Cove' : 'Coastal Shore';
  }
  return 'Rainforest Grove';
}
