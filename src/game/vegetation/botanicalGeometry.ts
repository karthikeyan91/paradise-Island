import * as THREE from 'three';

export type VegetationLod = 'near' | 'medium' | 'far';

export interface BotanicalBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  leafData: number[]; // vec2(windFlex, translucency)
  indices: number[];
}

function createBuffers(): BotanicalBuffers {
  return {
    positions: [],
    normals: [],
    uvs: [],
    colors: [],
    leafData: [],
    indices: [],
  };
}

function finalizeGeometry(buf: BotanicalBuffers): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geo.setAttribute('aLeafData', new THREE.Float32BufferAttribute(buf.leafData, 2));
  geo.setIndex(buf.indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function makeRng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _col = new THREE.Color();

/**
 * Appends a tapered, segmented 3D woody branch tube along a smooth cubic/quadratic curve.
 * Includes baked bark vertex-color AO (darker at forks/bases, warmer on upper limbs).
 */
function appendTaperedBranch(
  buf: BotanicalBuffers,
  points: THREE.Vector3[],
  rBottom: number,
  rTop: number,
  radialSegs: number,
  lengthSegs: number,
  aoBottom = 0.72,
  aoTop = 0.96,
  ringAmplitude = 0,
  ringFreq = 0,
) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(lengthSegs, false);
  const baseVert = buf.positions.length / 3;

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const center = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    // Smooth taper + optional coconut palm horizontal leaf-scar rings + root buttress flare
    const flare = t < 0.14 ? Math.pow(1 - t / 0.14, 2) * 0.28 : 0;
    const ringWave =
      ringAmplitude > 0 ? Math.sin(t * ringFreq * Math.PI * 2) * ringAmplitude : 0;
    const radius = Math.max(0.012, THREE.MathUtils.lerp(rBottom, rTop, t) * (1 + flare) + ringWave);
    const ringAo = ringAmplitude > 0 ? 0.92 + Math.sin(t * ringFreq * Math.PI * 2 - 0.6) * 0.1 : 1.0;
    const ao = THREE.MathUtils.lerp(aoBottom, aoTop, t) * ringAo;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Subtle organic bark irregularity around circumference
      const bump = 1 + Math.sin(theta * 3 + t * 9) * 0.035;
      const vx = center.x + (N.x * cosT + B.x * sinT) * radius * bump;
      const vy = center.y + (N.y * cosT + B.y * sinT) * radius * bump;
      const vz = center.z + (N.z * cosT + B.z * sinT) * radius * bump;

      buf.positions.push(vx, vy, vz);
      buf.normals.push(N.x * cosT + B.x * sinT, N.y * cosT + B.y * sinT, N.z * cosT + B.z * sinT);
      buf.uvs.push(u, t);
      buf.colors.push(ao, ao, ao);
      buf.leafData.push(0, 0); // Trunks/branches stay anchored
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = baseVert + i * stride + j;
      const b = baseVert + (i + 1) * stride + j;
      const c = baseVert + (i + 1) * stride + j + 1;
      const d = baseVert + i * stride + j + 1;
      buf.indices.push(a, b, d, b, c, d);
    }
  }
}

export interface LeafAppendOptions {
  origin: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  length: number;
  width: number;
  arch: number;
  droop: number;
  cupDepth: number;
  segments?: number;
  edgeIrregularity?: number;
  tint: THREE.Color;
  aoBase: number;
  aoTip: number;
  windBase: number;
  windTip: number;
  translucency?: number;
}

/**
 * Appends a truly 3-dimensional, curved, V-creased botanical leaf blade with
 * raised central midrib fold, slightly irregular margins, and graceful arch/droop.
 * Visible volume from front, side, top, and underneath!
 */
export function append3DBroadleaf(buf: BotanicalBuffers, opts: LeafAppendOptions) {
  const segs = opts.segments ?? 4;
  const irreg = opts.edgeIrregularity ?? 0.08;
  const trans = opts.translucency ?? 0.85;

  _e.set(opts.pitch, opts.yaw, opts.roll, 'YXZ');
  _q.setFromEuler(_e);

  const baseVert = buf.positions.length / 3;
  const cols = 3; // Left margin, Central Midrib Keel, Right margin

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    // Natural ovate-lanceolate leaf profile: narrow petiole -> broad lower-mid belly -> pointed drip-tip
    const profile = Math.pow(Math.sin(t * Math.PI), 0.78) * (1.08 - t * 0.22);
    const waveL = 1 + Math.sin(t * 14.5 + opts.yaw * 2.1) * irreg;
    const waveR = 1 + Math.cos(t * 13.2 + opts.pitch * 3.0) * irreg;
    const halfWL = opts.width * 0.5 * profile * waveL;
    const halfWR = opts.width * 0.5 * profile * waveR;

    const z = t * opts.length;
    const yMid = Math.sin(t * Math.PI * 0.82) * opts.arch - t * t * opts.droop;
    // Pronounced V-fold / transverse cup along central midrib gives unmistakable 3D depth from side views!
    const cup = opts.cupDepth * Math.sin(t * Math.PI);
    const edgeDroop = -cup * 0.85;
    const midLift = cup * 0.45;

    const shade = THREE.MathUtils.lerp(opts.aoBase, opts.aoTip, t);
    const wind = THREE.MathUtils.lerp(opts.windBase, opts.windTip, Math.pow(t, 1.35));

    // Left margin, Center midrib, Right margin
    const rowPts: [number, number, number, number, number][] = [
      [-halfWL, yMid + edgeDroop, z, 0.02, trans],
      [0, yMid + midLift, z, 0.5, trans * 0.52], // Thicker central midrib is less translucent
      [halfWR, yMid + edgeDroop, z, 0.98, trans],
    ];

    for (let c = 0; c < cols; c++) {
      const [lx, ly, lz, u, tr] = rowPts[c];
      _v.set(lx, ly, lz).applyQuaternion(_q).add(opts.origin);
      buf.positions.push(_v.x, _v.y, _v.z);
      buf.normals.push(0, 1, 0);
      buf.uvs.push(u, t);
      const midBright = c === 1 ? 1.05 : 0.96;
      buf.colors.push(
        Math.min(1, opts.tint.r * shade * midBright),
        Math.min(1, opts.tint.g * shade * midBright),
        Math.min(1, opts.tint.b * shade * midBright),
      );
      buf.leafData.push(wind, tr);
    }
  }

  for (let i = 0; i < segs; i++) {
    const r0 = baseVert + i * cols;
    const r1 = baseVert + (i + 1) * cols;
    // Left half of blade
    buf.indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
    // Right half of blade
    buf.indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
  }
}

/**
 * Standalone single 3D curved veined tropical leaf (useful for unit validation & close-ups).
 */
export function buildSingle3DLeafGeometry(length = 0.52, width = 0.24): THREE.BufferGeometry {
  const buf = createBuffers();
  append3DBroadleaf(buf, {
    origin: new THREE.Vector3(0, 0, 0),
    yaw: 0,
    pitch: 0.12,
    roll: 0,
    length,
    width,
    arch: 0.08,
    droop: 0.11,
    cupDepth: 0.048,
    segments: 5,
    edgeIrregularity: 0.09,
    tint: new THREE.Color(0x9cb976),
    aoBase: 0.72,
    aoTip: 1.0,
    windBase: 0.15,
    windTip: 0.95,
  });
  return finalizeGeometry(buf);
}

/**
 * Appends one detailed pinnate coconut palm frond:
 * - Sculpted 3D central woody rachis stem arching naturally outward & drooping
 * - Individual narrow V-creased 3D leaflets (pinnae) attached in pairs along both sides!
 */
function appendPinnatePalmFrond(
  buf: BotanicalBuffers,
  opts: {
    yaw: number;
    pitch: number;
    roll: number;
    length: number;
    arch: number;
    droop: number;
    leafletPairs: number;
    tint: THREE.Color;
    rng: () => number;
  },
) {
  _e.set(opts.pitch, opts.yaw, opts.roll, 'YXZ');
  _q.setFromEuler(_e);

  const rachisSegs = Math.max(6, Math.min(12, Math.floor(opts.leafletPairs * 0.45)));
  const rachisBase = buf.positions.length / 3;
  const stemColor = new THREE.Color(0x7c8f46).multiply(opts.tint);

  const sampleRachis = (t: number, out: THREE.Vector3) => {
    const z = t * opts.length;
    const y = Math.sin(t * Math.PI * 0.78) * opts.arch - t * t * opts.droop;
    return out.set(0, y, z);
  };

  // 1. 3D Triangular-Prism Tapered Central Rachis Stem
  for (let i = 0; i <= rachisSegs; i++) {
    const t = i / rachisSegs;
    const p = sampleRachis(t, new THREE.Vector3());
    const rW = THREE.MathUtils.lerp(0.042, 0.006, t);
    const rH = THREE.MathUtils.lerp(0.034, 0.005, t);
    const wind = Math.pow(t, 1.45) * 0.92;
    const ao = THREE.MathUtils.lerp(0.65, 0.98, t);

    const pts: [number, number, number][] = [
      [-rW, -rH * 0.4, 0],
      [0, rH, 0],
      [rW, -rH * 0.4, 0],
    ];
    for (let k = 0; k < 3; k++) {
      _v.set(p.x + pts[k][0], p.y + pts[k][1], p.z + pts[k][2]).applyQuaternion(_q);
      buf.positions.push(_v.x, _v.y, _v.z);
      buf.normals.push(0, 1, 0);
      buf.uvs.push(0.5, t);
      buf.colors.push(stemColor.r * ao, stemColor.g * ao, stemColor.b * ao);
      buf.leafData.push(wind, 0.12); // Thick woody stem = low translucency
    }
  }
  for (let i = 0; i < rachisSegs; i++) {
    const r0 = rachisBase + i * 3;
    const r1 = rachisBase + (i + 1) * 3;
    buf.indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
    buf.indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    buf.indices.push(r0 + 2, r1 + 2, r0, r0, r1 + 2, r1);
  }

  // 2. Individual Paired Narrow 3D Leaflets (Pinnae) Along Both Sides of the Central Stem!
  const pLocal = new THREE.Vector3();
  const pNext = new THREE.Vector3();
  const tang = new THREE.Vector3();
  const sideDir = new THREE.Vector3();
  const upDir = new THREE.Vector3();
  const leafDir = new THREE.Vector3();
  const lPos = new THREE.Vector3();
  const lColor = new THREE.Color();

  const pairCount = opts.leafletPairs;
  for (let i = 0; i < pairCount; i++) {
    const t = 0.1 + (i / Math.max(1, pairCount - 1)) * 0.88;
    sampleRachis(t, pLocal);
    sampleRachis(Math.min(1, t + 0.03), pNext);
    tang.subVectors(pNext, pLocal).normalize();

    // Natural coconut frond leaflet envelope: short near petiole, long & sweeping across middle, feathered tip
    const env = Math.pow(Math.sin(((t - 0.06) / 0.96) * Math.PI), 0.72);
    const leafletLen = (0.28 + env * 0.64) * (opts.length / 3.4);
    const leafletHalfW = (0.024 + env * 0.022) * (opts.length / 3.4);

    for (const side of [-1, 1]) {
      const jitter = (opts.rng() - 0.5) * 0.14;
      const lenJ = leafletLen * (0.9 + opts.rng() * 0.22);
      const droopJ = lenJ * (0.42 + t * 0.28 + opts.rng() * 0.14);
      const liftJ = lenJ * (0.14 + (1 - t) * 0.12);

      // Leaflet radiates outward-forward from rachis with natural V-angle
      sideDir.set(side, 0, 0);
      upDir.set(0, 1, 0);
      leafDir
        .copy(sideDir)
        .multiplyScalar(0.84)
        .addScaledVector(tang, 0.54 + jitter * 0.4)
        .addScaledVector(upDir, 0.18 + jitter * 0.3)
        .normalize();

      // Subtle per-leaflet natural chlorophyll shade shift (sun-warmed olive to rich emerald)
      const hueShift = (opts.rng() - 0.5) * 0.04;
      const valShift = 0.86 + opts.rng() * 0.24;
      lColor.copy(opts.tint).offsetHSL(hueShift, 0, (valShift - 1) * 0.14);

      const baseWind = Math.pow(t, 1.35) * 0.82;
      const tipWind = Math.min(1.0, baseWind + 0.28);

      // 3-segment V-folded narrow 3D leaflet (base -> arched mid -> drooping narrow tip)
      const v0 = buf.positions.length / 3;
      const segs = 3;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const along = u * lenJ;
        const yArc = Math.sin(u * Math.PI * 0.72) * liftJ - u * u * droopJ;
        const wScale = Math.sin(Math.pow(u, 0.65) * Math.PI);
        const hw = leafletHalfW * Math.max(0.06, wScale);
        // V-shaped keel fold along each leaflet gives crisp sunlit/shaded 3D facets!
        const keel = hw * 0.55;
        const ao = THREE.MathUtils.lerp(0.72 + t * 0.14, 1.0, u);
        const wind = THREE.MathUtils.lerp(baseWind, tipWind, u);
        const trans = THREE.MathUtils.lerp(0.68, 0.96, u);

        // 3 vertices across leaflet width (front edge, raised center keel, back edge)
        const crossOffsets: [number, number, number][] = [
          [-hw, -keel, 0.05],
          [0, keel * 0.65, 0.5],
          [hw, -keel, 0.95],
        ];
        for (let k = 0; k < 3; k++) {
          const [cOff, yOff, uvU] = crossOffsets[k];
          lPos
            .copy(pLocal)
            .addScaledVector(leafDir, along)
            .addScaledVector(tang, cOff)
            .addScaledVector(upDir, yArc + yOff);
          lPos.applyQuaternion(_q);
          buf.positions.push(lPos.x, lPos.y, lPos.z);
          buf.normals.push(0, 1, 0);
          buf.uvs.push(uvU, u);
          buf.colors.push(lColor.r * ao, lColor.g * ao, lColor.b * ao);
          buf.leafData.push(wind, k === 1 ? trans * 0.6 : trans);
        }
      }

      for (let s = 0; s < segs; s++) {
        const r0 = v0 + s * 3;
        const r1 = v0 + (s + 1) * 3;
        buf.indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
        buf.indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
      }
    }
  }
}

/**
 * Standalone single detailed coconut palm frond with individual narrow 3D leaflets
 * (used for botanical validation & hero close-up inspection).
 */
export function buildDetailedPalmFrondGeometry(lod: VegetationLod = 'near'): THREE.BufferGeometry {
  const buf = createBuffers();
  const rng = makeRng(1907);
  const pairs = lod === 'near' ? 24 : lod === 'medium' ? 15 : 10;
  appendPinnatePalmFrond(buf, {
    yaw: 0,
    pitch: 0.18,
    roll: 0,
    length: 3.35,
    arch: 0.85,
    droop: 1.38,
    leafletPairs: pairs,
    tint: new THREE.Color(0x95ad74),
    rng,
  });
  return finalizeGeometry(buf);
}

/**
 * Full multi-whorl coconut palm crown geometry (14 curved pinnate fronds with hundreds of
 * individual 3D leaflets in 3 natural tiers: upright young fronds, wide arching canopy fronds,
 * and older sun-warmed drooping fronds).
 */
export function buildPalmCrownGeometry(lod: VegetationLod = 'near'): THREE.BufferGeometry {
  const buf = createBuffers();
  const rng = makeRng(lod === 'near' ? 3011 : lod === 'medium' ? 3017 : 3023);
  const pairsPerFrond = lod === 'near' ? 22 : lod === 'medium' ? 13 : 8;

  // 3 botanical frond whorls from crownshaft center
  const tiers: {
    count: number;
    pitch: number;
    length: number;
    arch: number;
    droop: number;
    hue: number;
    light: number;
  }[] = [
    // Inner upright young sunlit fronds
    { count: 4, pitch: -0.52, length: 2.65, arch: 0.72, droop: 0.86, hue: 0.25, light: 0.72 },
    // Middle full sweeping canopy fronds
    { count: 6, pitch: -0.08, length: 3.45, arch: 0.88, droop: 1.48, hue: 0.27, light: 0.64 },
    // Lower mature drooping fronds (slightly warmer olive-sun-kissed)
    { count: 5, pitch: 0.28, length: 3.3, arch: 0.56, droop: 1.72, hue: 0.22, light: 0.58 },
  ];

  let tierIdx = 0;
  for (const tier of tiers) {
    for (let f = 0; f < tier.count; f++) {
      const yaw =
        (f / tier.count) * Math.PI * 2 + tierIdx * 0.58 + (rng() - 0.5) * 0.26;
      const pitch = tier.pitch + (rng() - 0.5) * 0.14;
      const roll = (rng() - 0.5) * 0.22;
      const len = tier.length * (0.9 + rng() * 0.2);
      const tint = new THREE.Color().setHSL(
        tier.hue + (rng() - 0.5) * 0.03,
        0.26 + rng() * 0.12,
        tier.light + (rng() - 0.5) * 0.07,
        THREE.SRGBColorSpace,
      );
      appendPinnatePalmFrond(buf, {
        yaw,
        pitch,
        roll,
        length: len,
        arch: tier.arch,
        droop: tier.droop,
        leafletPairs: pairsPerFrond,
        tint,
        rng,
      });
    }
    tierIdx++;
  }

  return finalizeGeometry(buf);
}

/**
 * Curved coconut palm trunk with visible sculpted 3D horizontal leaf-scar rings (annuli)
 * and flared fibrous root base. Normalized to unit height = 8.0m and lean = 1.6m for instancing!
 */
export function buildRingedPalmTrunkGeometry(
  height = 8.0,
  lean = 1.55,
  lod: VegetationLod = 'near',
): { trunkGeo: THREE.BufferGeometry; crownOffset: THREE.Vector3 } {
  const buf = createBuffers();
  const points = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(lean * 0.22, height * 0.3, 0),
    new THREE.Vector3(lean * 0.66, height * 0.68, 0),
    new THREE.Vector3(lean, height, 0),
  ];
  const radialSegs = lod === 'near' ? 9 : 6;
  const lengthSegs = lod === 'near' ? 32 : 14;
  appendTaperedBranch(buf, points, 0.28, 0.145, radialSegs, lengthSegs, 0.68, 0.96, 0.015, 22);
  return {
    trunkGeo: finalizeGeometry(buf),
    crownOffset: new THREE.Vector3(lean, height, 0),
  };
}

/**
 * Sculpted cluster of 6 tropical coconuts nestled beneath the palm crownshaft.
 */
export function buildCoconutClusterGeometry(): THREE.BufferGeometry {
  const buf = createBuffers();
  const rng = makeRng(4409);
  const sphere = new THREE.SphereGeometry(0.165, 8, 7);
  const sPos = sphere.attributes.position as THREE.BufferAttribute;
  const sIdx = sphere.index!;

  for (let k = 0; k < 6; k++) {
    const ang = (k / 6) * Math.PI * 2 + 0.35;
    const rad = 0.22 + (k % 2) * 0.07;
    const cy = -0.26 - (k % 2) * 0.13;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    const shade = 0.78 + rng() * 0.24;
    const base = buf.positions.length / 3;

    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i);
      const vy = sPos.getY(i);
      const vz = sPos.getZ(i);
      // Slight triangular coconut husk contour
      const a = Math.atan2(vz, vx);
      const lobe = 1 + Math.cos(a * 3) * 0.07;
      buf.positions.push(cx + vx * 0.92 * lobe, cy + vy * 1.18, cz + vz * 0.92 * lobe);
      buf.normals.push(vx, vy, vz);
      buf.uvs.push(0.5, 0.5);
      const ao = shade * (0.82 + (vy + 0.17) * 0.6);
      buf.colors.push(ao, ao * 0.96, ao * 0.9);
      buf.leafData.push(0.05, 0);
    }
    for (let i = 0; i < sIdx.count; i++) {
      buf.indices.push(base + sIdx.getX(i));
    }
  }
  sphere.dispose();
  return finalizeGeometry(buf);
}

/**
 * Detailed Multi-Branch Broadleaf Tropical Tree:
 * - Separate woody trunk + primary spreading limbs + secondary branches (clearly visible beneath & inside canopy!)
 * - Layered irregular clusters of individual 3D curved, veined, angled leaves oriented toward sunlight,
 *   with natural gaps between branches and darker interior ambient occlusion!
 */
export function buildBroadleafTreeGeometries(
  variant: 0 | 1,
  lod: VegetationLod,
): { branchGeo: THREE.BufferGeometry; foliageGeo: THREE.BufferGeometry } {
  const rng = makeRng(variant === 0 ? 5501 : 6607);
  const bBuf = createBuffers();
  const fBuf = createBuffers();

  const trunkH = variant === 0 ? 4.1 : 4.7;
  const leanX = (rng() - 0.5) * 0.45;
  const leanZ = (rng() - 0.5) * 0.45;

  // 1. Main Organic Trunk with Flared Buttress Roots
  appendTaperedBranch(
    bBuf,
    [
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(leanX * 0.3, trunkH * 0.35, leanZ * 0.3),
      new THREE.Vector3(leanX * 0.75, trunkH * 0.72, leanZ * 0.75),
      new THREE.Vector3(leanX, trunkH, leanZ),
    ],
    variant === 0 ? 0.34 : 0.3,
    0.16,
    lod === 'near' ? 7 : 5,
    lod === 'near' ? 8 : 5,
    0.66,
    0.92,
  );

  // 2. Primary Spreading Boughs + Secondary Branch Forks (exposing real woody architecture!)
  const boughCount = variant === 0 ? 5 : 4;
  interface LeafAnchor {
    pos: THREE.Vector3;
    radius: number;
    sunFactor: number;
  }
  const leafAnchors: LeafAnchor[] = [];

  for (let b = 0; b < boughCount; b++) {
    const yaw = (b / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.42;
    const startH = trunkH * (0.58 + (b % 2) * 0.14 + rng() * 0.1);
    const startPt = new THREE.Vector3(
      leanX * (startH / trunkH),
      startH,
      leanZ * (startH / trunkH),
    );
    const boughLen = (variant === 0 ? 2.55 : 2.15) + rng() * 0.85;
    const rise = 1.25 + rng() * 0.95;
    const midPt = startPt
      .clone()
      .add(new THREE.Vector3(Math.cos(yaw) * boughLen * 0.52, rise * 0.58, Math.sin(yaw) * boughLen * 0.52));
    const endPt = startPt
      .clone()
      .add(new THREE.Vector3(Math.cos(yaw) * boughLen, rise, Math.sin(yaw) * boughLen));

    appendTaperedBranch(
      bBuf,
      [startPt, midPt, endPt],
      0.135,
      0.048,
      lod === 'near' ? 6 : 4,
      lod === 'near' ? 5 : 3,
      0.74,
      0.94,
    );

    leafAnchors.push({ pos: endPt.clone(), radius: 1.15 + rng() * 0.35, sunFactor: 0.72 });

    // Secondary sub-branches forking off each main limb
    const subCount = lod === 'far' ? 1 : 2;
    for (let s = 0; s < subCount; s++) {
      const subYaw = yaw + (s === 0 ? 0.62 : -0.68) + (rng() - 0.5) * 0.25;
      const subStart = midPt.clone().lerp(endPt, 0.25 + s * 0.35);
      const subLen = 1.1 + rng() * 0.65;
      const subEnd = subStart
        .clone()
        .add(new THREE.Vector3(Math.cos(subYaw) * subLen, 0.55 + rng() * 0.65, Math.sin(subYaw) * subLen));

      appendTaperedBranch(
        bBuf,
        [subStart, subStart.clone().lerp(subEnd, 0.5).add(new THREE.Vector3(0, 0.16, 0)), subEnd],
        0.075,
        0.026,
        lod === 'near' ? 5 : 4,
        3,
        0.78,
        0.96,
      );
      leafAnchors.push({ pos: subEnd, radius: 0.95 + rng() * 0.3, sunFactor: 0.85 });
    }
  }

  // Central upper crown leader branch for lush irregular vertical height
  const crownTop = new THREE.Vector3(leanX * 1.15, trunkH + 2.35, leanZ * 1.15);
  appendTaperedBranch(
    bBuf,
    [
      new THREE.Vector3(leanX, trunkH * 0.92, leanZ),
      new THREE.Vector3(leanX * 1.05 + 0.18, trunkH + 1.15, leanZ - 0.12),
      crownTop,
    ],
    0.13,
    0.04,
    lod === 'near' ? 5 : 4,
    4,
    0.78,
    0.96,
  );
  leafAnchors.push({ pos: crownTop, radius: 1.35, sunFactor: 1.0 });
  leafAnchors.push({
    pos: crownTop.clone().add(new THREE.Vector3(-0.65, -0.45, 0.55)),
    radius: 1.05,
    sunFactor: 0.92,
  });

  // 3. Populate Individual 3D Curved, Veined Tropical Leaves Around Every Branch Tip!
  //    Near LOD: rich multi-angled sprays of individual 3D leaves; Med/Far LOD: progressively fewer larger 3D leaves
  const leavesPerAnchor = lod === 'near' ? 15 : lod === 'medium' ? 9 : 5;
  const leafScaleMult = lod === 'near' ? 1.05 : lod === 'medium' ? 1.35 : 1.78;
  const leafSegs = lod === 'near' ? 3 : 2;

  const crownCenter = new THREE.Vector3(leanX, trunkH + 1.0, leanZ);

  for (const anchor of leafAnchors) {
    for (let l = 0; l < leavesPerAnchor; l++) {
      // Irregular 3D spherical-shell phyllotaxis burst around the branch node
      const a = (l / leavesPerAnchor) * Math.PI * 2 + rng() * 0.65;
      const elev = (rng() - 0.35) * 1.25;
      const dist = anchor.radius * (0.18 + rng() * 0.8);
      const offset = new THREE.Vector3(
        Math.cos(a) * Math.cos(elev) * dist,
        Math.sin(elev) * dist * 0.78,
        Math.sin(a) * Math.cos(elev) * dist,
      );
      const leafPos = anchor.pos.clone().add(offset);

      // Compute radial exposure for natural dark canopy interior AO vs sunlit outer leaves!
      const outDir = leafPos.clone().sub(crownCenter);
      const radialDist = outDir.length();
      const exposure = THREE.MathUtils.clamp((radialDist / 3.4) * 0.62 + (leafPos.y - trunkH) * 0.17, 0.22, 1.0);

      // Rich 3D multi-axis orientation (drooping outer tips, angled side blades, sunlit crown leaves)
      const leafYaw = Math.atan2(outDir.x, outDir.z) + (rng() - 0.5) * 1.15;
      const leafPitch = -0.18 + (rng() - 0.35) * 0.95;
      const leafRoll = (rng() - 0.5) * 1.05;

      const sizeVar = (0.74 + rng() * 0.58) * leafScaleMult;
      const leafLen = 0.68 * sizeVar;
      const leafW = 0.38 * sizeVar;

      // Natural tropical rainforest chlorophyll spectrum (deep shaded jade -> warm sunlit olive-emerald)
      _col.setHSL(
        0.265 + (rng() - 0.5) * 0.06 + exposure * 0.02,
        0.34 + rng() * 0.16,
        0.34 + exposure * 0.28 + (rng() - 0.5) * 0.08,
        THREE.SRGBColorSpace,
      );

      append3DBroadleaf(fBuf, {
        origin: leafPos,
        yaw: leafYaw,
        pitch: leafPitch,
        roll: leafRoll,
        length: leafLen,
        width: leafW,
        arch: leafLen * 0.2,
        droop: leafLen * 0.32,
        cupDepth: leafW * 0.26,
        segments: leafSegs,
        edgeIrregularity: 0.11,
        tint: _col,
        aoBase: 0.42 + exposure * 0.34,
        aoTip: 0.7 + exposure * 0.3,
        windBase: 0.18 + exposure * 0.25,
        windTip: 0.55 + exposure * 0.45,
        translucency: 0.65 + exposure * 0.3,
      });
    }
  }

  return {
    branchGeo: finalizeGeometry(bBuf),
    foliageGeo: finalizeGeometry(fBuf),
  };
}

/**
 * Tropical Sword Fern: Rosette of arching central stems lined with individual paired 3D leaflets (pinnae).
 */
export function buildFernGeometry(lod: VegetationLod = 'near'): THREE.BufferGeometry {
  const buf = createBuffers();
  const rng = makeRng(7703);
  const frondCount = lod === 'near' ? 9 : 6;
  const pairsPerFrond = lod === 'near' ? 10 : 6;

  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.28;
    const isInner = f % 3 === 0;
    const length = isInner ? 0.78 + rng() * 0.18 : 1.05 + rng() * 0.28;
    const pitch = isInner ? -0.68 : -0.32 + (rng() - 0.5) * 0.16;
    const arch = length * 0.34;
    const droop = length * 0.46;

    const tint = new THREE.Color().setHSL(
      0.275 + (rng() - 0.5) * 0.035,
      0.34 + rng() * 0.1,
      isInner ? 0.66 : 0.55 + rng() * 0.1,
      THREE.SRGBColorSpace,
    );

    appendPinnatePalmFrond(buf, {
      yaw,
      pitch,
      roll: (rng() - 0.5) * 0.2,
      length,
      arch,
      droop,
      leafletPairs: pairsPerFrond,
      tint,
      rng,
    });
  }
  return finalizeGeometry(buf);
}

/**
 * Multi-Branch Tropical Shrub: Exposed crooked woody stems supporting layered 3D veined leaves.
 */
export function buildTropicalShrubGeometry(lod: VegetationLod = 'near'): {
  branchGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
} {
  const rng = makeRng(8821);
  const bBuf = createBuffers();
  const fBuf = createBuffers();

  const stemCount = lod === 'near' ? 7 : 4;
  const leavesPerStem = lod === 'near' ? 8 : 5;

  for (let s = 0; s < stemCount; s++) {
    const yaw = (s / stemCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const spread = 0.48 + rng() * 0.42;
    const height = 0.65 + rng() * 0.48;
    const p0 = new THREE.Vector3(0, -0.06, 0);
    const p1 = new THREE.Vector3(Math.cos(yaw) * spread * 0.45, height * 0.52, Math.sin(yaw) * spread * 0.45);
    const p2 = new THREE.Vector3(Math.cos(yaw) * spread, height, Math.sin(yaw) * spread);

    appendTaperedBranch(bBuf, [p0, p1, p2], 0.042, 0.014, 4, 3, 0.6, 0.9);

    for (let l = 0; l < leavesPerStem; l++) {
      const t = 0.35 + (l / leavesPerStem) * 0.65;
      const origin = p1.clone().lerp(p2, (t - 0.35) / 0.65);
      const lYaw = yaw + (l % 2 === 0 ? 0.85 : -0.85) + (rng() - 0.5) * 0.65;
      const lPitch = -0.35 + (rng() - 0.5) * 0.55;
      const len = 0.34 + rng() * 0.22;
      const w = len * 0.56;

      _col.setHSL(0.27 + (rng() - 0.5) * 0.05, 0.36, 0.46 + t * 0.18, THREE.SRGBColorSpace);
      append3DBroadleaf(fBuf, {
        origin,
        yaw: lYaw,
        pitch: lPitch,
        roll: (rng() - 0.5) * 0.5,
        length: len,
        width: w,
        arch: len * 0.18,
        droop: len * 0.24,
        cupDepth: w * 0.24,
        segments: lod === 'near' ? 3 : 2,
        tint: _col,
        aoBase: 0.52 + t * 0.25,
        aoTip: 0.86 + t * 0.14,
        windBase: 0.18 * t,
        windTip: 0.72 * t + 0.15,
      });
    }
  }

  return {
    branchGeo: finalizeGeometry(bBuf),
    foliageGeo: finalizeGeometry(fBuf),
  };
}

/**
 * Broadleaf Tropical Ground Plant (Alocasia / Elephant-Ear):
 * Long curving succulent stalks topped by large dramatic arched, deeply-ribbed 3D leaves!
 */
export function buildBroadleafGroundPlantGeometry(): {
  stemGeo: THREE.BufferGeometry;
  leafGeo: THREE.BufferGeometry;
} {
  const rng = makeRng(9931);
  const sBuf = createBuffers();
  const lBuf = createBuffers();

  const count = 6;
  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const h = 0.55 + rng() * 0.42;
    const r = 0.28 + rng() * 0.24;
    const tip = new THREE.Vector3(Math.cos(yaw) * r, h, Math.sin(yaw) * r);
    const mid = new THREE.Vector3(Math.cos(yaw) * r * 0.42, h * 0.62, Math.sin(yaw) * r * 0.42);
    appendTaperedBranch(sBuf, [new THREE.Vector3(0, -0.05, 0), mid, tip], 0.032, 0.015, 5, 4, 0.62, 0.94);

    const len = 0.62 + rng() * 0.26;
    const w = len * 0.68;
    _col.setHSL(0.285 + (rng() - 0.5) * 0.03, 0.38, 0.5 + rng() * 0.14, THREE.SRGBColorSpace);
    append3DBroadleaf(lBuf, {
      origin: tip,
      yaw,
      pitch: 0.18 + rng() * 0.24,
      roll: (rng() - 0.5) * 0.22,
      length: len,
      width: w,
      arch: len * 0.16,
      droop: len * 0.34,
      cupDepth: w * 0.22,
      segments: 4,
      edgeIrregularity: 0.11,
      tint: _col,
      aoBase: 0.68,
      aoTip: 0.98,
      windBase: 0.25,
      windTip: 0.85,
      translucency: 0.86,
    });
  }

  return {
    stemGeo: finalizeGeometry(sBuf),
    leafGeo: finalizeGeometry(lBuf),
  };
}

/**
 * Coastal Beach Vegetation (Beach Spider Lily / Sea Oats / Coastal Pandanus Clump):
 * Radiating curved, V-creased, sun-hardened coastal strap blades that thrive on sandy dunes.
 */
export function buildBeachPlantGeometry(): THREE.BufferGeometry {
  const buf = createBuffers();
  const rng = makeRng(4117);
  const blades = 15;
  for (let i = 0; i < blades; i++) {
    const yaw = (i / blades) * Math.PI * 2 + (rng() - 0.5) * 0.3;
    const inner = i < 5;
    const len = inner ? 0.52 + rng() * 0.18 : 0.72 + rng() * 0.26;
    const w = 0.068 + rng() * 0.025;
    _col.setHSL(0.24 + (rng() - 0.5) * 0.04, 0.28, inner ? 0.64 : 0.54 + rng() * 0.1, THREE.SRGBColorSpace);
    append3DBroadleaf(buf, {
      origin: new THREE.Vector3((rng() - 0.5) * 0.08, -0.02, (rng() - 0.5) * 0.08),
      yaw,
      pitch: inner ? -0.95 : -0.45 + (rng() - 0.5) * 0.25,
      roll: (rng() - 0.5) * 0.25,
      length: len,
      width: w,
      arch: len * 0.26,
      droop: len * 0.42,
      cupDepth: w * 0.4,
      segments: 3,
      edgeIrregularity: 0.04,
      tint: _col,
      aoBase: 0.58,
      aoTip: 1.0,
      windBase: 0.06,
      windTip: 0.95,
      translucency: 0.78,
    });
  }
  return finalizeGeometry(buf);
}

/**
 * 3D Sculpted Tropical Hibiscus / Plumeria Blossom Cluster:
 * Cupped 5-petal 3D flowers with protruding golden stamen centers (zero flat blobs!).
 */
export function buildTropicalFlowerClusterGeometry(): THREE.BufferGeometry {
  const buf = createBuffers();
  const rng = makeRng(5193);

  const bloomOffsets: [number, number, number, number, number][] = [
    [0, 0.42, 0, 0.2, 0.15],
    [0.2, 0.34, 0.14, 0.45, -0.3],
    [-0.18, 0.36, -0.12, -0.35, 0.4],
  ];

  const white = new THREE.Color(0xffffff);
  const stamenCol = new THREE.Color(0xf6c945);

  for (const [bx, by, bz, tiltX, tiltZ] of bloomOffsets) {
    const center = new THREE.Vector3(bx, by, bz);
    // 5 cupped 3D petals radiating around flower throat
    for (let p = 0; p < 5; p++) {
      const yaw = (p / 5) * Math.PI * 2 + rng() * 0.18;
      append3DBroadleaf(buf, {
        origin: center,
        yaw,
        pitch: -0.42 + tiltX,
        roll: tiltZ,
        length: 0.145,
        width: 0.115,
        arch: 0.032,
        droop: 0.042,
        cupDepth: -0.022, // Cupped upward petal!
        segments: 2,
        edgeIrregularity: 0.12,
        tint: white,
        aoBase: 0.68, // Darker velvety flower throat
        aoTip: 1.0,
        windBase: 0.35,
        windTip: 0.62,
        translucency: 0.9,
      });
    }
    // Protruding golden pistil/stamen column
    appendTaperedBranch(
      buf,
      [center, center.clone().add(new THREE.Vector3(0, 0.095, 0))],
      0.015,
      0.024,
      4,
      2,
      stamenCol.r,
      stamenCol.g,
    );
  }

  return finalizeGeometry(buf);
}

/**
 * True 3D Grass Blade Tuft:
 * Individual tapered, arched, V-creased 3D grass blades of varied heights, lean angles,
 * and chlorophyll tints arranged in natural irregular clumps — zero flat billboard planes!
 */
export function buildGrassTuftGeometry(lod: VegetationLod = 'near'): THREE.BufferGeometry {
  const buf = createBuffers();
  const rng = makeRng(lod === 'near' ? 6113 : 6121);
  const bladeCount = lod === 'near' ? 14 : 7;
  const heightSegs = lod === 'near' ? 3 : 2;

  for (let b = 0; b < bladeCount; b++) {
    const angle = (b / bladeCount) * Math.PI * 2 + (rng() - 0.5) * 0.75;
    const dist = Math.sqrt(rng()) * 0.42;
    const ox = Math.cos(angle) * dist;
    const oz = Math.sin(angle) * dist;

    const h = 0.28 + rng() * 0.44;
    const baseW = 0.036 + rng() * 0.024;
    const leanDir = angle + (rng() - 0.5) * 1.35;
    const leanAmt = 0.1 + rng() * 0.28;
    const cosL = Math.cos(leanDir);
    const sinL = Math.sin(leanDir);
    // Blade cross-axis perpendicular to lean direction
    const px = -sinL;
    const pz = cosL;

    _col.setHSL(
      0.255 + (rng() - 0.5) * 0.055,
      0.34 + rng() * 0.14,
      0.56 + rng() * 0.2,
      THREE.SRGBColorSpace,
    );

    const v0 = buf.positions.length / 3;
    for (let s = 0; s <= heightSegs; s++) {
      const t = s / heightSegs;
      const y = t * h - Math.pow(t, 2.4) * leanAmt * 0.32;
      const bend = Math.pow(t, 1.8) * leanAmt;
      const cx = ox + cosL * bend;
      const cz = oz + sinL * bend;
      const hw = baseW * (1 - Math.pow(t, 1.35)) * 0.5;
      const ao = THREE.MathUtils.lerp(0.45, 1.0, Math.pow(t, 0.7));
      const wind = Math.pow(t, 1.45);
      const trans = THREE.MathUtils.lerp(0.2, 0.95, t);

      if (s === heightSegs) {
        // Pointed blade tip vertex
        buf.positions.push(cx, y, cz);
        buf.normals.push(cosL * 0.3, 0.95, sinL * 0.3);
        buf.uvs.push(0.5, 1.0);
        buf.colors.push(_col.r * ao, _col.g * ao, _col.b * ao);
        buf.leafData.push(wind, trans);
      } else {
        // Left & right edges with subtle V-rib normal tilt
        buf.positions.push(cx - px * hw, y, cz - pz * hw);
        buf.normals.push(-px * 0.25, 0.95, -pz * 0.25);
        buf.uvs.push(0.05, t);
        buf.colors.push(_col.r * ao, _col.g * ao, _col.b * ao);
        buf.leafData.push(wind, trans);

        buf.positions.push(cx + px * hw, y, cz + pz * hw);
        buf.normals.push(px * 0.25, 0.95, pz * 0.25);
        buf.uvs.push(0.95, t);
        buf.colors.push(_col.r * ao, _col.g * ao, _col.b * ao);
        buf.leafData.push(wind, trans);
      }
    }

    for (let s = 0; s < heightSegs; s++) {
      const r0 = v0 + s * 2;
      if (s === heightSegs - 1) {
        const tip = v0 + heightSegs * 2;
        buf.indices.push(r0, r0 + 1, tip);
      } else {
        const r1 = v0 + (s + 1) * 2;
        buf.indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      }
    }
  }

  return finalizeGeometry(buf);
}
