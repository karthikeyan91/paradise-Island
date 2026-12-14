import {
  GRASSLAND_ISLAND_CENTER,
  GRASSLAND_WATERHOLES,
  ISLANDS_META,
  RAINFOREST_ISLAND_CENTER,
  RAINFOREST_LAGOONS,
  RAINFOREST_WATERFALL,
  getIslandIdForCoord,
} from './islandsConfig';
import type { SurfaceType } from './types';

export const ISLAND_RADIUS = 72;
export const WATER_LEVEL = 0.0;

// House sits near the southern beach overlooking the ocean (+Z is South / Ocean, -Z is North / Mountain)
export const HOUSE_CENTER = { x: 0, z: 14 };
export const HOUSE_FLOOR_Y = 2.75;
export const HOUSE_HALF_W = 4.2;
export const HOUSE_HALF_D = 3.4;

// Mountain peak rises far in the distance behind the house with a wide open meadow gap in between
export const MOUNTAIN_CENTER = { x: -2, z: -74 };

// Two serene freshwater spots on the home island
export const FRESHWATER_SPOTS = [
  { id: 'mountain_spring', name: 'Mountain Spring', x: -16, z: -2, radius: 4.8, waterY: 2.35 },
  { id: 'east_pond', name: 'Palm Lagoon Pool', x: 22, z: 6, radius: 5.5, waterY: 1.55 },
] as const;

export const ALL_FRESHWATER_SPOTS = [
  ...FRESHWATER_SPOTS,
  ...RAINFOREST_LAGOONS,
  ...GRASSLAND_WATERHOLES,
] as const;

// Smooth deterministic 2D noise helpers (zero external deps, pure math)
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

/**
 * Signed distance from the walking/biking trail network across all three islands.
 */
export function trailFactorAt(x: number, z: number): number {
  // Home Island trails (unchanged)
  const t1 = Math.abs(x - Math.sin((z - 18) * 0.14) * 3.5);
  const inT1 = z >= 18 && z <= 42 ? smoothstep(2.4, 0.7, t1) : 0;

  const curveX2 = -10 - Math.sin((z - 14) * 0.08) * 7.5;
  const t2 = Math.abs(x - curveX2);
  const inT2 = z >= -18 && z <= 17 ? smoothstep(2.1, 0.6, t2) : 0;

  const curveZ3 = 14 - (x - 4) * 0.36 + Math.sin(x * 0.15) * 2.0;
  const t3 = Math.abs(z - curveZ3);
  const inT3 = x >= 4 && x <= 30 ? smoothstep(2.1, 0.6, t3) : 0;

  let best = Math.max(inT1, inT2, inT3);

  // Rainforest Island winding loop trail from NE jetty around wetlands & waterfall
  const rx = x - RAINFOREST_ISLAND_CENTER.x;
  const rz = z - RAINFOREST_ISLAND_CENTER.z;
  const rDist = Math.hypot(rx, rz);
  if (rDist < 72) {
    // Trail from NE jetty (42, -42) inward to central clearing
    const diagDist = Math.abs(rx + rz) * 0.707;
    const alongDiag = (rx - rz) * 0.5;
    const inJettyTrail = alongDiag >= 4 && alongDiag <= 44 ? smoothstep(3.0, 0.9, diagDist) : 0;
    // Organic forest loop trail at radius ~32m
    const ringR = 32 + Math.sin(Math.atan2(rz, rx) * 3 + 0.5) * 6;
    const inLoop = smoothstep(2.8, 0.85, Math.abs(rDist - ringR));
    best = Math.max(best, inJettyTrail, inLoop * 0.9);
  }

  // Grassland Island sweeping dusty savannah trail from NW bay across rolling plains & waterholes
  const gx = x - GRASSLAND_ISLAND_CENTER.x;
  const gz = z - GRASSLAND_ISLAND_CENTER.z;
  const gDist = Math.hypot(gx, gz);
  if (gDist < 78) {
    const diagDist = Math.abs(gx - gz) * 0.707;
    const alongDiag = -(gx + gz) * 0.5;
    const inBayTrail = alongDiag >= 4 && alongDiag <= 48 ? smoothstep(3.4, 1.0, diagDist) : 0;
    const ringR = 36 + Math.cos(Math.atan2(gz, gx) * 2 - 0.6) * 7;
    const inLoop = smoothstep(3.2, 0.9, Math.abs(gDist - ringR));
    best = Math.max(best, inBayTrail, inLoop * 0.88);
  }

  return best;
}

/**
 * Signed distance to the winding freshwater stream connecting the Rainforest waterfall
 * down into the Hippo Wetland Lagoon.
 */
export function rainforestStreamFactorAt(x: number, z: number): number {
  const rx = x - RAINFOREST_ISLAND_CENTER.x;
  const rz = z - RAINFOREST_ISLAND_CENTER.z;
  if (rz < -24 || rz > 14 || rx < -24 || rx > 24) return 0;
  const t = (rz - -22) / (10 - -22);
  if (t < 0 || t > 1) return 0;
  const streamCenterX = -10 + t * 22 + Math.sin(t * Math.PI * 2.2) * 5.2;
  const dist = Math.abs(rx - streamCenterX);
  return smoothstep(4.2, 1.3, dist);
}

/**
 * Exact original Home Island heightfield (preserved bit-for-bit!).
 */
export function homeIslandHeightAt(x: number, z: number): number {
  const angle = Math.atan2(z, x);
  const coastNoise =
    Math.sin(angle * 3 + 0.6) * 6.5 +
    Math.cos(angle * 5 - 0.9) * 3.8 +
    (fbm2D(x * 0.03 + 4.1, z * 0.03 - 2.3, 3) - 0.5) * 14.0;

  const southCove = z > 10 ? 4.5 : 0;
  const northHeadland = z < -10 ? 52.0 * smoothstep(-10, -58, z) : 0;
  const effRadius = ISLAND_RADIUS + coastNoise + southCove + northHeadland;
  const dist = Math.hypot(x, z);

  const islandMask = 1.0 - smoothstep(effRadius * 0.42, effRadius, dist);
  const seabed = -4.2 * smoothstep(effRadius * 0.75, effRadius * 1.35, dist);

  const rolling = (fbm2D(x * 0.045, z * 0.045, 4) - 0.45) * 3.0;
  let h = islandMask * (4.4 + rolling) + seabed;

  const mx = x - MOUNTAIN_CENTER.x;
  const mz = z - MOUNTAIN_CENTER.z;
  const mDist = Math.hypot(mx * 0.86, mz * 1.12);
  const mNoise = fbm2D(x * 0.07 + 11, z * 0.07 + 7, 4);
  const ridge = Math.abs(fbm2D(x * 0.055 - 3, z * 0.055 + 5, 3) - 0.5) * 2.0;
  const mountainPeak =
    Math.exp(-(mDist * mDist) / (2 * 18.5 * 18.5)) * (26.5 + (mNoise - 0.5) * 6.5 - ridge * 2.5);
  const sDist = Math.hypot(x - 22, z + 66);
  const shoulder = Math.exp(-(sDist * sDist) / (2 * 15.5 * 15.5)) * 12.6;

  h += (mountainPeak + shoulder) * smoothstep(effRadius, effRadius * 0.52, dist);

  for (const spot of FRESHWATER_SPOTS) {
    const fd = Math.hypot(x - spot.x, z - spot.z);
    if (fd < spot.radius * 1.9) {
      const basin = smoothstep(spot.radius * 1.9, spot.radius * 0.35, fd);
      const targetDepth = spot.waterY - 0.65;
      h = h * (1 - basin) + targetDepth * basin;
    }
  }

  const hx = x - HOUSE_CENTER.x;
  const hz = z - HOUSE_CENTER.z;
  const hDist = Math.hypot(hx * 0.78, hz * 0.92);
  if (hDist < 15.0) {
    const flatBlend = smoothstep(15.0, 6.2, hDist);
    const houseGroundY = 2.05;
    h = h * (1 - flatBlend) + houseGroundY * flatBlend;
  }
  if (z > -44 && z < 14 && Math.abs(x) < 36) {
    const gapZ = smoothstep(-44, -26, z) * smoothstep(14, 6, z);
    const gapX = smoothstep(36, 16, Math.abs(x));
    const meadowBlend = gapZ * gapX * 0.92;
    const meadowY = 2.15 + (fbm2D(x * 0.055, z * 0.055, 2) - 0.5) * 0.42;
    h = h * (1 - meadowBlend) + meadowY * meadowBlend;
  }

  if (z > 20 && Math.abs(x) < 38) {
    const beachBlend =
      smoothstep(20, 25, z) * smoothstep(68, 52, z) * smoothstep(38, 16, Math.abs(x));
    const gentleBeach = 2.05 - (z - 21) * 0.112;
    h = h * (1 - beachBlend * 0.82) + gentleBeach * (beachBlend * 0.82);
  }

  return h;
}

/**
 * Island 2: Dense Tropical Rainforest & Freshwater Wetlands heightfield.
 */
export function rainforestIslandHeightAt(x: number, z: number): number {
  const lx = x - RAINFOREST_ISLAND_CENTER.x;
  const lz = z - RAINFOREST_ISLAND_CENTER.z;
  const dist = Math.hypot(lx, lz);
  if (dist > 125) return -4.4;

  const angle = Math.atan2(lz, lx);
  const coastNoise =
    Math.sin(angle * 3 - 0.7) * 7.2 +
    Math.cos(angle * 4 + 1.1) * 4.6 +
    (fbm2D(lx * 0.032 + 17.3, lz * 0.032 - 8.4, 3) - 0.5) * 14.5;
  // Sheltered NE landing cove facing Home Island
  const neCove = lx > 25 && lz < -20 ? -8.5 * smoothstep(25, 48, lx) * smoothstep(-20, -44, lz) : 0;
  const effRadius = 76 + coastNoise + neCove;

  const islandMask = 1.0 - smoothstep(effRadius * 0.42, effRadius, dist);
  const seabed = -4.4 * smoothstep(effRadius * 0.72, effRadius * 1.28, dist);
  const rolling = (fbm2D(lx * 0.045 + 3.2, lz * 0.045 + 9.1, 4) - 0.44) * 3.8;

  let h = islandMask * (4.1 + rolling) + seabed;

  // Lush rainforest volcanic ridge & waterfall bluff on the northern flank
  const hill1 = Math.exp(-((lx + 14) ** 2 + (lz + 38) ** 2) / (2 * 19 * 19)) * 18.5;
  const hill2 = Math.exp(-((lx - 26) ** 2 + (lz + 26) ** 2) / (2 * 16 * 16)) * 11.4;
  const hill3 = Math.exp(-((lx + 34) ** 2 + (lz - 12) ** 2) / (2 * 18 * 18)) * 9.8;
  // Crisp rocky waterfall ledge right behind the Emerald Cascade Pool
  const wfDist = Math.hypot(x - RAINFOREST_WATERFALL.x, z - (RAINFOREST_WATERFALL.z - 4));
  const wfBluff = Math.exp(-(wfDist * wfDist) / (2 * 9.5 * 9.5)) * 7.4;

  h += (hill1 + hill2 + hill3 + wfBluff) * smoothstep(effRadius, effRadius * 0.45, dist);

  // Carve winding freshwater stream channel
  const stream = rainforestStreamFactorAt(x, z);
  if (stream > 0.01) {
    const streamBed = 1.25;
    h = h * (1 - stream * 0.86) + streamBed * (stream * 0.86);
  }

  // Carve shallow wetland lagoons & muddy banks for hippos
  for (const lagoon of RAINFOREST_LAGOONS) {
    const ld = Math.hypot(x - lagoon.x, z - lagoon.z);
    if (ld < lagoon.radius * 1.75) {
      const basin = smoothstep(lagoon.radius * 1.75, lagoon.radius * 0.4, ld);
      const targetBed = lagoon.waterY - 0.85;
      h = h * (1 - basin) + targetBed * basin;
    }
  }

  // Smooth landing beach & e-bike trailhead around NE jetty
  const dock = ISLANDS_META.rainforest.dock;
  const dd = Math.hypot(x - dock.shoreX, z - dock.shoreZ);
  if (dd < 16) {
    const blend = smoothstep(16, 4.5, dd);
    const targetY = 1.35;
    h = h * (1 - blend * 0.75) + targetY * (blend * 0.75);
  }

  return h;
}

/**
 * Island 3: Wide Open Grassland & Savannah Rolling Hills heightfield.
 */
export function grasslandIslandHeightAt(x: number, z: number): number {
  const lx = x - GRASSLAND_ISLAND_CENTER.x;
  const lz = z - GRASSLAND_ISLAND_CENTER.z;
  const dist = Math.hypot(lx, lz);
  if (dist > 132) return -4.4;

  const angle = Math.atan2(lz, lx);
  const coastNoise =
    Math.sin(angle * 2 + 0.9) * 8.4 +
    Math.cos(angle * 4 - 0.5) * 4.2 +
    (fbm2D(lx * 0.028 - 11.2, lz * 0.028 + 6.7, 3) - 0.5) * 14.0;
  // Sheltered NW landing bay facing Home Island
  const nwBay = lx < -26 && lz < -22 ? -9.0 * smoothstep(-26, -50, lx) * smoothstep(-22, -46, lz) : 0;
  const effRadius = 82 + coastNoise + nwBay;

  const islandMask = 1.0 - smoothstep(effRadius * 0.4, effRadius, dist);
  const seabed = -4.4 * smoothstep(effRadius * 0.72, effRadius * 1.28, dist);

  // Broad, sweeping golden savannah swells (spacious long sightlines!)
  const broadRolling = (fbm2D(lx * 0.024 + 21.0, lz * 0.024 - 14.0, 4) - 0.42) * 6.2;
  let h = islandMask * (4.6 + broadRolling) + seabed;

  // Sun-warmed savannah kopje ridge & rolling upland hills
  const ridge1 = Math.exp(-((lx - 26) ** 2 + (lz - 26) ** 2) / (2 * 26 * 26)) * 11.2;
  const ridge2 = Math.exp(-((lx + 24) ** 2 + (lz - 30) ** 2) / (2 * 22 * 22)) * 8.8;
  const plateau = Math.exp(-((lx - 8) ** 2 + (lz + 34) ** 2) / (2 * 24 * 24)) * 9.5;

  h += (ridge1 + ridge2 + plateau) * smoothstep(effRadius, effRadius * 0.48, dist);

  // Sunken savannah waterholes with gently sloping muddy aprons
  for (const wh of GRASSLAND_WATERHOLES) {
    const wd = Math.hypot(x - wh.x, z - wh.z);
    if (wd < wh.radius * 1.9) {
      const basin = smoothstep(wh.radius * 1.9, wh.radius * 0.42, wd);
      const targetBed = wh.waterY - 0.72;
      h = h * (1 - basin) + targetBed * basin;
    }
  }

  // Smooth NW landing bay & savannah bike trailhead
  const dock = ISLANDS_META.grassland.dock;
  const dd = Math.hypot(x - dock.shoreX, z - dock.shoreZ);
  if (dd < 16) {
    const blend = smoothstep(16, 4.5, dd);
    const targetY = 1.4;
    h = h * (1 - blend * 0.75) + targetY * (blend * 0.75);
  }

  return h;
}

/**
 * Unified analytical terrain elevation across all three islands & continuous ocean seabed.
 * Ocean surface is at y = 0.0. Home Island stays bit-for-bit identical!
 */
export function groundHeightAt(x: number, z: number): number {
  // Fast spatial dispatch — preserves Home Island bit-for-bit and keeps 60fps queries ultra-fast!
  const dRain = Math.hypot(x - RAINFOREST_ISLAND_CENTER.x, z - RAINFOREST_ISLAND_CENTER.z);
  if (dRain < 122) {
    return rainforestIslandHeightAt(x, z);
  }
  const dGrass = Math.hypot(x - GRASSLAND_ISLAND_CENTER.x, z - GRASSLAND_ISLAND_CENTER.z);
  if (dGrass < 128) {
    return grasslandIslandHeightAt(x, z);
  }
  return homeIslandHeightAt(x, z);
}

export function terrainSlopeAt(x: number, z: number): number {
  const eps = 0.75;
  const hx = (groundHeightAt(x + eps, z) - groundHeightAt(x - eps, z)) / (2 * eps);
  const hz = (groundHeightAt(x, z + eps) - groundHeightAt(x, z - eps)) / (2 * eps);
  return Math.hypot(hx, hz);
}

export function isInsideHouseFootprint(x: number, z: number, margin = 0): boolean {
  return (
    Math.abs(x - HOUSE_CENTER.x) <= HOUSE_HALF_W + margin &&
    z >= HOUSE_CENTER.z - HOUSE_HALF_D - margin &&
    z <= HOUSE_CENTER.z + HOUSE_HALF_D + 2.4 + margin // includes front porch
  );
}

export function getFreshwaterSpotAt(x: number, z: number) {
  for (const spot of ALL_FRESHWATER_SPOTS) {
    if (Math.hypot(x - spot.x, z - spot.z) <= spot.radius) {
      return spot;
    }
  }
  return null;
}

export function surfaceTypeAt(x: number, z: number): SurfaceType {
  if (isInsideHouseFootprint(x, z, -0.15)) {
    return 'wood';
  }
  const freshwater = getFreshwaterSpotAt(x, z);
  if (freshwater || rainforestStreamFactorAt(x, z) > 0.55) {
    return 'freshwater';
  }
  const h = groundHeightAt(x, z);
  if (h <= WATER_LEVEL + 0.05) {
    return 'ocean';
  }
  if (h < 2.05) {
    return 'beach';
  }
  if (trailFactorAt(x, z) > 0.45 && h < 13) {
    return 'trail';
  }
  const slope = terrainSlopeAt(x, z);
  if (h > 10.5 || slope > 0.62) {
    return 'mountain';
  }
  return 'grass';
}

export function isSuitableForCampfire(x: number, z: number): { ok: boolean; reason?: string } {
  if (isInsideHouseFootprint(x, z, 2.2)) {
    return { ok: false, reason: 'Too close to the wooden house' };
  }
  if (getFreshwaterSpotAt(x, z) || rainforestStreamFactorAt(x, z) > 0.35) {
    return { ok: false, reason: 'Cannot build a fire in freshwater' };
  }
  const h = groundHeightAt(x, z);
  if (h < 0.45) {
    return { ok: false, reason: 'Too close to the ocean waves' };
  }
  const slope = terrainSlopeAt(x, z);
  if (slope > 0.42) {
    return { ok: false, reason: 'Ground is too steep here' };
  }
  return { ok: true };
}

export function isNearOceanShore(x: number, z: number): boolean {
  const h = groundHeightAt(x, z);
  if (h > 2.6 || h < -0.6) return false;
  const island = getIslandIdForCoord(x, z);
  const cx =
    island === 'rainforest'
      ? RAINFOREST_ISLAND_CENTER.x
      : island === 'grassland'
        ? GRASSLAND_ISLAND_CENTER.x
        : 0;
  const cz =
    island === 'rainforest'
      ? RAINFOREST_ISLAND_CENTER.z
      : island === 'grassland'
        ? GRASSLAND_ISLAND_CENTER.z
        : 0;
  const dx = x - cx;
  const dz = z - cz;
  const dist = Math.hypot(dx, dz);
  if (dist < 18) return false;
  const nx = dx / dist;
  const nz = dz / dist;
  for (let probe = 4; probe <= 18; probe += 4) {
    if (groundHeightAt(x + nx * probe, z + nz * probe) <= WATER_LEVEL + 0.02) {
      return true;
    }
  }
  return false;
}
