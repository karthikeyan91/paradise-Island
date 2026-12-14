import {
  GRASSLAND_WATERHOLES,
  ISLANDS_META,
  RAINFOREST_LAGOONS,
  RAINFOREST_WATERFALL,
  getIslandIdForCoord,
  type IslandId,
} from './islandsConfig';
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

export interface MapBoundsRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function worldToMapNormInBounds(
  x: number,
  z: number,
  bounds: MapBoundsRect,
): { u: number; v: number } {
  return {
    u: (x - bounds.minX) / (bounds.maxX - bounds.minX),
    v: (z - bounds.minZ) / (bounds.maxZ - bounds.minZ),
  };
}

export function mapNormToWorldInBounds(
  u: number,
  v: number,
  bounds: MapBoundsRect,
): { x: number; z: number } {
  return {
    x: bounds.minX + u * (bounds.maxX - bounds.minX),
    z: bounds.minZ + v * (bounds.maxZ - bounds.minZ),
  };
}

export function projectWorldToRadarInBounds(
  worldX: number,
  worldZ: number,
  playerX: number,
  playerZ: number,
  playerHeadingDeg: number,
  zoom: number,
  bounds: MapBoundsRect,
  clampRadius?: number,
): RadarPoint {
  const p = worldToMapNormInBounds(playerX, playerZ, bounds);
  const t = worldToMapNormInBounds(worldX, worldZ, bounds);
  const dx = (t.u - p.u) * 100 * zoom;
  const dy = (t.v - p.v) * 100 * zoom;
  const rad = (-playerHeadingDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  let rx = dx * cos - dy * sin;
  let ry = dx * sin + dy * cos;
  let clamped = false;
  if (typeof clampRadius === 'number' && clampRadius > 0) {
    const dist = Math.hypot(rx, ry);
    if (dist > clampRadius) {
      const scale = clampRadius / dist;
      rx *= scale;
      ry *= scale;
      clamped = true;
    }
  }
  return { x: 50 + rx, y: 50 + ry, clamped };
}

export function getRadarBoundsForIsland(islandId: IslandId): MapBoundsRect {
  if (islandId === 'home') return ISLAND_MAP_BOUNDS;
  if (islandId === 'rainforest') {
    const m = ISLANDS_META.rainforest;
    return { minX: m.centerX - 102, maxX: m.centerX + 102, minZ: m.centerZ - 102, maxZ: m.centerZ + 102 };
  }
  if (islandId === 'grassland') {
    const m = ISLANDS_META.grassland;
    return { minX: m.centerX - 106, maxX: m.centerX + 106, minZ: m.centerZ - 106, maxZ: m.centerZ + 106 };
  }
  // Open Ocean archipelago view spanning all three islands!
  return { minX: -410, maxX: 410, minZ: -210, maxZ: 610 };
}

/**
 * Returns a clean human-readable island landmark/biome zone label for the player's current position.
 */
export function getIslandZoneName(x: number, z: number): string {
  const islandId = getIslandIdForCoord(x, z);
  const h = groundHeightAt(x, z);

  if (islandId === 'rainforest') {
    if (Math.hypot(x - RAINFOREST_WATERFALL.x, z - RAINFOREST_WATERFALL.z) < 15) {
      return 'Rainforest Waterfall';
    }
    for (const lag of RAINFOREST_LAGOONS) {
      if (Math.hypot(x - lag.x, z - lag.z) <= lag.radius + 5.5) return lag.name;
    }
    const rfDock = ISLANDS_META.rainforest.dock;
    if (Math.hypot(x - rfDock.shoreX, z - rfDock.shoreZ) < 16) return 'Rainforest Jetty';
    if (h <= WATER_LEVEL + 0.15) return 'Rainforest Bay';
    return h > 10 ? 'Rainforest Ridge' : 'Rainforest Wetlands';
  }

  if (islandId === 'grassland') {
    for (const wh of GRASSLAND_WATERHOLES) {
      if (Math.hypot(x - wh.x, z - wh.z) <= wh.radius + 6) return wh.name;
    }
    const glDock = ISLANDS_META.grassland.dock;
    if (Math.hypot(x - glDock.shoreX, z - glDock.shoreZ) < 16) return 'Grassland Jetty';
    if (h <= WATER_LEVEL + 0.15) return 'Savannah Bay';
    return h > 9.5 ? 'Golden Kopje Ridge' : 'Open Savannah';
  }

  if (islandId === 'ocean') {
    return 'Open Tropical Sea';
  }

  // Home Island landmarks (preserved exactly)
  if (isInsideHouseFootprint(x, z, 2.5)) return 'Wooden Cabin';
  if (Math.hypot(x - -27.5, z - 47.8) < 13.5) return 'Shipwreck Cove';
  const homeDock = ISLANDS_META.home.dock;
  if (Math.hypot(x - homeDock.tipX, z - homeDock.tipZ) < 13) return 'Home Boat Jetty';
  for (const spot of FRESHWATER_SPOTS) {
    if (Math.hypot(x - spot.x, z - spot.z) <= spot.radius + 4.5) {
      return spot.name;
    }
  }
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

export interface RadarPoint {
  /** Radar SVG X coordinate (0..100, center = 50) */
  x: number;
  /** Radar SVG Y coordinate (0..100, center = 50, UP = 0) */
  y: number;
  /** True when the blip was clamped onto the circular GTA radar rim */
  clamped: boolean;
}

/**
 * Unclamped normalized [0..1] map coordinates for accurate player-centered radar transforms.
 */
export function worldToMapNormRaw(x: number, z: number): { u: number; v: number } {
  const { minX, maxX, minZ, maxZ } = ISLAND_MAP_BOUNDS;
  return {
    u: (x - minX) / (maxX - minX),
    v: (z - minZ) / (maxZ - minZ),
  };
}

/**
 * Computes shortest-arc continuous angle so CSS rotation never snaps 359deg -> 1deg across North.
 */
export function unwrapAngleDeg(prevContinuousDeg: number, nextModDeg: number): number {
  const prevMod = ((prevContinuousDeg % 360) + 360) % 360;
  const targetMod = ((nextModDeg % 360) + 360) % 360;
  let delta = targetMod - prevMod;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return prevContinuousDeg + delta;
}

/**
 * Projects a world (x, z) landmark onto a GTA-style heading-up circular radar (0..100 space)
 * centered on the player, where straight ahead (playerHeadingDeg) always points UP (-Y).
 * Optionally clamps off-screen blips smoothly onto the circular radar rim.
 */
export function projectWorldToRadar(
  worldX: number,
  worldZ: number,
  playerX: number,
  playerZ: number,
  playerHeadingDeg: number,
  zoom: number,
  clampRadius?: number,
): RadarPoint {
  const p = worldToMapNormRaw(playerX, playerZ);
  const t = worldToMapNormRaw(worldX, worldZ);

  const dx = (t.u - p.u) * 100 * zoom;
  const dy = (t.v - p.v) * 100 * zoom;

  const rad = (-playerHeadingDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  let rx = dx * cos - dy * sin;
  let ry = dx * sin + dy * cos;
  let clamped = false;

  if (typeof clampRadius === 'number' && clampRadius > 0) {
    const dist = Math.hypot(rx, ry);
    if (dist > clampRadius) {
      const scale = clampRadius / dist;
      rx *= scale;
      ry *= scale;
      clamped = true;
    }
  }

  return {
    x: 50 + rx,
    y: 50 + ry,
    clamped,
  };
}

/**
 * Computes the orbiting North ('N') badge position around the circular GTA radar rim.
 * Heading 0deg (North) => top (50, 50 - r); 90deg (East) => left (50 - r, 50);
 * 180deg (South) => bottom (50, 50 + r); 270deg (West) => right (50 + r, 50).
 */
export function getRadarNorthPosition(
  playerHeadingDeg: number,
  rimRadius = 46,
): { x: number; y: number } {
  const rad = (playerHeadingDeg * Math.PI) / 180;
  return {
    x: 50 - rimRadius * Math.sin(rad),
    y: 50 - rimRadius * Math.cos(rad),
  };
}

