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

// Two serene freshwater spots on the island
export const FRESHWATER_SPOTS = [
  { id: 'mountain_spring', name: 'Mountain Spring', x: -16, z: -2, radius: 4.8, waterY: 2.35 },
  { id: 'east_pond', name: 'Palm Lagoon Pool', x: 22, z: 6, radius: 5.5, waterY: 1.55 },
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
 * Signed distance from the walking trail network (0 = center of trail).
 */
export function trailFactorAt(x: number, z: number): number {
  // Trail 1: House front steps down to beach cove
  const t1 = Math.abs(x - Math.sin((z - 18) * 0.14) * 3.5);
  const inT1 = z >= 18 && z <= 42 ? smoothstep(2.4, 0.7, t1) : 0;

  // Trail 2: House west side around toward the mountain spring and up to mountain overlook
  const curveX2 = -10 - Math.sin((z - 14) * 0.08) * 7.5;
  const t2 = Math.abs(x - curveX2);
  const inT2 = z >= -18 && z <= 17 ? smoothstep(2.1, 0.6, t2) : 0;

  // Trail 3: House east side toward the freshwater pond & eastern beach
  const curveZ3 = 14 - (x - 4) * 0.36 + Math.sin(x * 0.15) * 2.0;
  const t3 = Math.abs(z - curveZ3);
  const inT3 = x >= 4 && x <= 30 ? smoothstep(2.1, 0.6, t3) : 0;

  return Math.max(inT1, inT2, inT3);
}

/**
 * Analytical island terrain elevation at world (x, z).
 * Ocean surface is at y = 0.0.
 */
export function groundHeightAt(x: number, z: number): number {
  // Slight organic coastline distortion
  const angle = Math.atan2(z, x);
  const coastNoise =
    Math.sin(angle * 3 + 0.6) * 6.5 +
    Math.cos(angle * 5 - 0.9) * 3.8 +
    (fbm2D(x * 0.03 + 4.1, z * 0.03 - 2.3, 3) - 0.5) * 14.0;

  // Slightly wider south beach cove and extended northern mountain headland
  const southCove = z > 10 ? 4.5 : 0;
  const northHeadland = z < -10 ? 52.0 * smoothstep(-10, -58, z) : 0;
  const effRadius = ISLAND_RADIUS + coastNoise + southCove + northHeadland;
  const dist = Math.hypot(x, z);

  // Outside island -> seabed sloping down smoothly
  const islandMask = 1.0 - smoothstep(effRadius * 0.42, effRadius, dist);
  const seabed = -4.2 * smoothstep(effRadius * 0.75, effRadius * 1.35, dist);

  // Base gentle island rise (beach -> grassy terrace)
  const rolling = (fbm2D(x * 0.045, z * 0.045, 4) - 0.45) * 3.0;
  let h = islandMask * (4.4 + rolling) + seabed;

  // Lush green mountain rising far behind the house (-Z), leaving a wide flat meadow gap behind the home!
  const mx = x - MOUNTAIN_CENTER.x;
  const mz = z - MOUNTAIN_CENTER.z;
  const mDist = Math.hypot(mx * 0.86, mz * 1.12);
  const mNoise = fbm2D(x * 0.07 + 11, z * 0.07 + 7, 4);
  const ridge = Math.abs(fbm2D(x * 0.055 - 3, z * 0.055 + 5, 3) - 0.5) * 2.0;
  const mountainPeak =
    Math.exp(-(mDist * mDist) / (2 * 18.5 * 18.5)) * (26.5 + (mNoise - 0.5) * 6.5 - ridge * 2.5);
  // Secondary eastern shoulder ridge also set far back
  const sDist = Math.hypot(x - 22, z + 66);
  const shoulder = Math.exp(-(sDist * sDist) / (2 * 15.5 * 15.5)) * 12.6;

  h += (mountainPeak + shoulder) * smoothstep(effRadius, effRadius * 0.52, dist);

  // Carve shallow freshwater basins
  for (const spot of FRESHWATER_SPOTS) {
    const fd = Math.hypot(x - spot.x, z - spot.z);
    if (fd < spot.radius * 1.9) {
      const basin = smoothstep(spot.radius * 1.9, spot.radius * 0.35, fd);
      const targetDepth = spot.waterY - 0.65;
      h = h * (1 - basin) + targetDepth * basin;
    }
  }

  // Smoothly flatten the sandy terrace around the wooden house + spacious open backyard meadow gap toward the hill!
  const hx = x - HOUSE_CENTER.x;
  const hz = z - HOUSE_CENTER.z;
  const hDist = Math.hypot(hx * 0.78, hz * 0.92);
  if (hDist < 15.0) {
    const flatBlend = smoothstep(15.0, 6.2, hDist);
    const houseGroundY = 2.05;
    h = h * (1 - flatBlend) + houseGroundY * flatBlend;
  }
  // Wide open flat grassy meadow gap between back of house (z ~ 10) and foot of far distant hill (z ~ -44)
  if (z > -44 && z < 14 && Math.abs(x) < 36) {
    const gapZ = smoothstep(-44, -26, z) * smoothstep(14, 6, z);
    const gapX = smoothstep(36, 16, Math.abs(x));
    const meadowBlend = gapZ * gapX * 0.92;
    const meadowY = 2.15 + (fbm2D(x * 0.055, z * 0.055, 2) - 0.5) * 0.42;
    h = h * (1 - meadowBlend) + meadowY * meadowBlend;
  }

  // Gentle sandy beach slope in front of house meeting the ocean at ~z = 40..44m
  if (z > 20 && Math.abs(x) < 38) {
    const beachBlend =
      smoothstep(20, 25, z) * smoothstep(68, 52, z) * smoothstep(38, 16, Math.abs(x));
    const gentleBeach = 2.05 - (z - 21) * 0.112;
    h = h * (1 - beachBlend * 0.82) + gentleBeach * (beachBlend * 0.82);
  }

  return h;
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
  for (const spot of FRESHWATER_SPOTS) {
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
  if (freshwater) {
    return 'freshwater';
  }
  const h = groundHeightAt(x, z);
  if (h <= WATER_LEVEL + 0.05) {
    return 'ocean';
  }
  if (h < 2.25) {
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
  if (getFreshwaterSpotAt(x, z)) {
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
  const dist = Math.hypot(x, z);
  if (dist < 18) return false;
  const nx = x / dist;
  const nz = z / dist;
  for (let probe = 4; probe <= 18; probe += 4) {
    if (groundHeightAt(x + nx * probe, z + nz * probe) <= WATER_LEVEL + 0.02) {
      return true;
    }
  }
  return false;
}
