import {
  HOUSE_CENTER,
  HOUSE_FLOOR_Y,
  HOUSE_HALF_D,
  HOUSE_HALF_W,
  groundHeightAt,
} from '../terrainMath';

export const HOUSE_ARCH = {
  width: HOUSE_HALF_W * 2, // 8.4m
  depth: HOUSE_HALF_D * 2, // 6.8m
  wallH: 3.28,
  wallThickness: 0.24,
  porchDepth: 2.4,
  roofOverhangX: 0.88,
  roofOverhangFrontZ: 0.72,
  roofOverhangBackZ: 0.68,
  roofRise: 2.28,
  doorWidth: 1.44,
  doorHeight: 2.34,
} as const;

export interface WallOpening {
  /** Center along the wall axis (u) */
  uCenter: number;
  /** Bottom elevation from interior floor (y = 0) */
  yBottom: number;
  /** Width along wall axis */
  width: number;
  /** Height of opening */
  height: number;
  kind: 'door' | 'window';
}

export interface PlankSpan {
  /** Center along wall axis */
  u: number;
  /** Center height */
  y: number;
  /** Segment length along wall axis */
  length: number;
  /** Plank vertical height */
  height: number;
  /** Plank thickness (with subtle organic variation) */
  thickness: number;
  /** Slight clapboard overlap tilt (radians) */
  tilt: number;
  /** Subtle deterministic color/weathering brightness multiplier (0.86..1.14) */
  tone: number;
  /** Course index */
  course: number;
}

export interface ThatchBundlePlacement {
  side: -1 | 1; // -1 left slope, +1 right slope
  course: number; // 0 = lowest eave course, N-1 = top ridge course
  /** Distance down along roof slope from ridge (m) */
  slopeDist: number;
  /** Z coordinate along roof ridge (m) */
  z: number;
  /** Bundle width along Z (m) */
  widthZ: number;
  /** Bundle length along roof slope (m) */
  lenSlope: number;
  /** Bundle thickness perpendicular to roof slope (m) */
  thickness: number;
  /** Subtle organic pitch/yaw/roll wobble (radians) */
  jitterPitch: number;
  jitterYaw: number;
  /** Warm straw to weathered umber tint multiplier (0.80..1.18) */
  tone: number;
}

export interface FoundationPierSpec {
  localX: number;
  localZ: number;
  /** Top of stone pier footing (local Y, below sill beam) */
  pierTopY: number;
  /** Bottom of stone pier footing (anchored safely below local terrain height) */
  pierBottomY: number;
  /** Local terrain elevation at this piling */
  terrainLocalY: number;
  /** Radius/half-width of stone footing */
  pierWidth: number;
}

function hashDet(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Computes exact horizontal clapboard/shiplap plank spans across a wall of length `wallLen`
 * (spanning u in [-wallLen/2, +wallLen/2] and y in [0, wallH]), cleanly cutting around all
 * door and window openings with realistic gaps and subtle plank-by-plank irregularities.
 */
export function generateWallClapboardSpans(
  wallLen: number,
  wallH: number,
  openings: WallOpening[],
  seedOffset = 0,
): PlankSpan[] {
  const courses = 15;
  const courseStep = wallH / courses;
  const plankH = courseStep * 1.07; // Slight clapboard vertical overlap
  const spans: PlankSpan[] = [];
  const halfLen = wallLen / 2;
  const minMargin = 0.04;

  for (let c = 0; c < courses; c++) {
    const yBottom = c * courseStep;
    const yTop = yBottom + courseStep;
    const yCenter = yBottom + courseStep * 0.5;

    // Collect horizontal intervals blocked by openings that overlap this plank's vertical band
    const blocked: [number, number][] = [];
    for (const op of openings) {
      const opTop = op.yBottom + op.height;
      if (yTop > op.yBottom + 0.02 && yBottom < opTop - 0.02) {
        blocked.push([op.uCenter - op.width / 2, op.uCenter + op.width / 2]);
      }
    }
    blocked.sort((a, b) => a[0] - b[0]);

    // Subtract blocked intervals from [-halfLen, +halfLen]
    const openIntervals: [number, number][] = [];
    let cursor = -halfLen;
    for (const [b0, b1] of blocked) {
      if (b0 > cursor + minMargin) {
        openIntervals.push([cursor, Math.min(halfLen, b0)]);
      }
      cursor = Math.max(cursor, b1);
    }
    if (cursor < halfLen - minMargin) {
      openIntervals.push([cursor, halfLen]);
    }

    // Subdivide long intervals into realistic staggered timber board lengths (1.9m..3.4m)
    for (let ivIdx = 0; ivIdx < openIntervals.length; ivIdx++) {
      const [a, b] = openIntervals[ivIdx];
      const spanLen = b - a;
      if (spanLen < 0.08) continue;

      const maxBoard = 2.6 + hashDet(seedOffset + c * 19 + ivIdx * 7) * 0.9;
      if (spanLen <= maxBoard + 0.35) {
        const h1 = hashDet(seedOffset + c * 31 + ivIdx * 13);
        const h2 = hashDet(seedOffset + c * 47 + ivIdx * 23);
        spans.push({
          u: (a + b) * 0.5,
          y: yCenter,
          length: Math.max(0.06, spanLen - 0.012), // Tiny end-butt shadow seam
          height: plankH,
          thickness: 0.036 + (h1 - 0.5) * 0.008,
          tilt: 0.055 + (h2 - 0.5) * 0.014,
          tone: 0.87 + h1 * 0.25,
          course: c,
        });
      } else {
        // Split at a natural staggered butt-joint
        const splitFrac = 0.34 + hashDet(seedOffset + c * 41 + ivIdx * 11) * 0.32;
        const splitU = a + spanLen * splitFrac;
        const pieces: [number, number][] = [
          [a, splitU - 0.006],
          [splitU + 0.006, b],
        ];
        for (let pi = 0; pi < pieces.length; pi++) {
          const [p0, p1] = pieces[pi];
          const pLen = p1 - p0;
          if (pLen < 0.08) continue;
          const h1 = hashDet(seedOffset + c * 59 + ivIdx * 17 + pi * 29);
          const h2 = hashDet(seedOffset + c * 71 + ivIdx * 19 + pi * 37);
          spans.push({
            u: (p0 + p1) * 0.5,
            y: yCenter,
            length: pLen - 0.008,
            height: plankH,
            thickness: 0.036 + (h1 - 0.5) * 0.008,
            tilt: 0.055 + (h2 - 0.5) * 0.014,
            tone: 0.86 + h1 * 0.26,
            course: c,
          });
        }
      }
    }
  }

  return spans;
}

/**
 * Generates multi-course overlapping 3D palm-thatch roof bundle placements across both pitched slopes.
 * Every higher course physically overlaps the course below it, with stepped depth and ragged eaves.
 */
export function generateThatchRoofBundles(): {
  bundles: ThatchBundlePlacement[];
  slopeLen: number;
  roofAngle: number;
  roofLenZ: number;
  roofCenterZ: number;
  courseCount: number;
} {
  const halfSpanX = HOUSE_HALF_W + HOUSE_ARCH.roofOverhangX; // 5.08m
  const rise = HOUSE_ARCH.roofRise; // 2.28m
  const slopeLen = Math.hypot(halfSpanX, rise); // ~5.57m
  const roofAngle = Math.atan2(rise, halfSpanX);
  const roofMinZ = -HOUSE_HALF_D - HOUSE_ARCH.roofOverhangBackZ;
  const roofMaxZ = HOUSE_HALF_D + HOUSE_ARCH.porchDepth + HOUSE_ARCH.roofOverhangFrontZ;
  const roofLenZ = roofMaxZ - roofMinZ;
  const roofCenterZ = (roofMinZ + roofMaxZ) * 0.5;

  const courseCount = 8;
  const stepSlope = (slopeLen + 0.28) / courseCount;
  const bundlesPerRow = 18;
  const bundleStepZ = roofLenZ / bundlesPerRow;
  const bundles: ThatchBundlePlacement[] = [];

  for (const side of [-1, 1] as const) {
    for (let c = 0; c < courseCount; c++) {
      // c = 0 is bottom-most eave course; c = courseCount - 1 is ridge course
      const fracFromTop = 1 - (c + 0.5) / courseCount;
      const baseSlopeDist = fracFromTop * (slopeLen + 0.16);
      const staggerZ = (c % 2) * (bundleStepZ * 0.35);

      for (let b = 0; b < bundlesPerRow; b++) {
        const seed = (side === 1 ? 1000 : 0) + c * 97 + b * 17;
        const h1 = hashDet(seed + 1);
        const h2 = hashDet(seed + 2);
        const h3 = hashDet(seed + 3);

        const rawZ = roofMinZ + (b + 0.5) * bundleStepZ + (b === 0 || b === bundlesPerRow - 1 ? 0 : staggerZ * 0.35);
        const z = Math.max(roofMinZ + bundleStepZ * 0.42, Math.min(roofMaxZ - bundleStepZ * 0.42, rawZ));

        // Eave course bundles droop slightly longer with richer organic ragged edge variation
        const isEave = c === 0;
        const extraLen = isEave ? 0.22 + h1 * 0.16 : 0.08 + h1 * 0.09;
        const lenSlope = stepSlope * 1.48 + extraLen; // Strong physical overlap over course below!
        const widthZ = bundleStepZ * (1.16 + h2 * 0.12);
        const thickness = (isEave ? 0.15 : 0.125) + h3 * 0.038;

        bundles.push({
          side,
          course: c,
          slopeDist: baseSlopeDist + (isEave ? 0.08 + h1 * 0.08 : (h2 - 0.5) * 0.04),
          z,
          widthZ,
          lenSlope,
          thickness,
          jitterPitch: (h2 - 0.5) * 0.055 + (isEave ? 0.035 : 0),
          jitterYaw: (h3 - 0.5) * 0.04,
          tone: 0.80 + h1 * 0.34 - (c === 0 ? 0.05 : 0),
        });
      }
    }
  }

  return { bundles, slopeLen, roofAngle, roofLenZ, roofCenterZ, courseCount };
}

/**
 * Computes ground-hugging stone foundation piers beneath all structural timber pilings so
 * every pier extends cleanly below the actual sculpted terrain height (never floating!).
 */
export function computeFoundationPiers(): FoundationPierSpec[] {
  const porchZ = HOUSE_HALF_D + HOUSE_ARCH.porchDepth - 0.22;
  const coords: [number, number][] = [
    // Rear wall piers
    [-HOUSE_HALF_W + 0.24, -HOUSE_HALF_D + 0.24],
    [-1.4, -HOUSE_HALF_D + 0.24],
    [1.4, -HOUSE_HALF_D + 0.24],
    [HOUSE_HALF_W - 0.24, -HOUSE_HALF_D + 0.24],
    // Mid-span beam piers
    [-HOUSE_HALF_W + 0.24, 0],
    [0, 0],
    [HOUSE_HALF_W - 0.24, 0],
    // Front wall piers
    [-HOUSE_HALF_W + 0.24, HOUSE_HALF_D - 0.05],
    [-1.25, HOUSE_HALF_D - 0.05],
    [1.25, HOUSE_HALF_D - 0.05],
    [HOUSE_HALF_W - 0.24, HOUSE_HALF_D - 0.05],
    // Porch front piers
    [-HOUSE_HALF_W + 0.22, porchZ],
    [-1.25, porchZ],
    [1.25, porchZ],
    [HOUSE_HALF_W - 0.22, porchZ],
  ];

  return coords.map(([localX, localZ]) => {
    const worldX = HOUSE_CENTER.x + localX;
    const worldZ = HOUSE_CENTER.z + localZ;
    const terrainLocalY = groundHeightAt(worldX, worldZ) - HOUSE_FLOOR_Y;
    // Stone pier rises nicely above local sand/soil while sinking >= 0.45m below ground so slopes never expose air
    const pierTopY = Math.min(-0.34, terrainLocalY + 0.34);
    const pierBottomY = terrainLocalY - 0.55;
    return {
      localX,
      localZ,
      pierTopY,
      pierBottomY,
      terrainLocalY,
      pierWidth: 0.44,
    };
  });
}

/**
 * Returns the exact front, back, left, and right wall openings so both geometry construction
 * and unit tests share a single source of truth.
 */
export function getHouseWallOpenings(): {
  front: WallOpening[];
  back: WallOpening[];
  left: WallOpening[];
  right: WallOpening[];
} {
  return {
    front: [
      { uCenter: -2.5, yBottom: 0.99, width: 1.84, height: 1.34, kind: 'window' },
      { uCenter: 0, yBottom: 0.0, width: HOUSE_ARCH.doorWidth, height: HOUSE_ARCH.doorHeight, kind: 'door' },
      { uCenter: 2.5, yBottom: 0.99, width: 1.84, height: 1.34, kind: 'window' },
    ],
    back: [
      { uCenter: 0, yBottom: 1.05, width: 2.2, height: 1.3, kind: 'window' },
    ],
    left: [
      { uCenter: 0, yBottom: 0.99, width: 1.9, height: 1.34, kind: 'window' },
    ],
    right: [
      { uCenter: 0, yBottom: 0.99, width: 1.9, height: 1.34, kind: 'window' },
    ],
  };
}
