import * as THREE from 'three';
import { FINGER_PHALANX_LENGTHS } from './FingerController';
import type { FingerBoneChain, FingerName, HandBoneRig, HandSide } from './handTypes';

export interface HandMaterialPack {
  skinMat: THREE.MeshStandardMaterial;
  nailMat: THREE.MeshStandardMaterial;
  sleeveMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

/**
 * Generates high-detail 512x512 procedural human hand skin albedo + bump textures
 * with subtle epidermal tone mottling, fine dermal micro-pores, visible palmar creases
 * (life/head/heart lines on the ventral UV half), and dorsal knuckle skin folds.
 */
function createAnatomicalSkinTextures(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  nailAlbedo: THREE.CanvasTexture;
} {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bCtx = b.getContext('2d')!;

  // Base neutral-warm skin canvas (tinted gracefully by anatomical vertex colors)
  ctx.fillStyle = '#e7c6ae';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random helper
  let seed = 4219;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Subtle multi-scale warm/cool subcutaneous color variation (melanin & capillary mottling)
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 34;
    const warm = i % 3 !== 0;
    const grad = ctx.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, warm ? 'rgba(202, 134, 102, 0.085)' : 'rgba(176, 146, 132, 0.065)');
    grad.addColorStop(1, 'rgba(202, 134, 102, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // 2. Fine skin micro-pores & dermal texture
  for (let i = 0; i < 7500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.6 + rng() * 1.1;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(138, 86, 62, 0.055)' : 'rgba(255, 232, 212, 0.05)';
    ctx.fillRect(x, y, r, r);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(98, 98, 98, 0.34)' : 'rgba(154, 154, 154, 0.28)';
    bCtx.fillRect(x, y, r, r);
  }

  // 3. UV Layout Convention in our lofted hand mesh:
  //    u in [0..0.5] = Dorsal surface (back of hand & back of fingers)
  //    u in [0.5..1.0] = Ventral / Palmar surface (palm & underside of fingers)
  //    v in [0..1] = Proximal (wrist/base) -> Distal (knuckles/fingertips)

  // Palmar subtle rosy-warm blush (u: 0.52..0.98)
  const palmGrad = ctx.createLinearGradient(size * 0.5, 0, size, 0);
  palmGrad.addColorStop(0, 'rgba(210, 148, 124, 0.05)');
  palmGrad.addColorStop(0.5, 'rgba(218, 152, 130, 0.16)');
  palmGrad.addColorStop(1, 'rgba(210, 148, 124, 0.05)');
  ctx.fillStyle = palmGrad;
  ctx.fillRect(size * 0.5, 0, size * 0.5, size);

  // Distinct Anatomical Palmar Creases (Life line, Head line, Heart line + wrist flexion creases)
  const drawCrease = (pts: [number, number][], width: number, alpha: number) => {
    ctx.strokeStyle = `rgba(128, 72, 50, ${alpha})`;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();

    bCtx.strokeStyle = 'rgba(42, 42, 42, 0.72)';
    bCtx.lineWidth = width + 0.8;
    bCtx.lineCap = 'round';
    bCtx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? bCtx.moveTo(x, y) : bCtx.lineTo(x, y)));
    bCtx.stroke();
  };

  // Wrist transverse flexion creases (palmar side, low V)
  drawCrease(
    [
      [272, 96],
      [384, 102],
      [496, 94],
    ],
    2.2,
    0.34,
  );
  drawCrease(
    [
      [278, 114],
      [386, 118],
      [490, 112],
    ],
    1.6,
    0.26,
  );

  // Thenar Life Line (curved arc around thumb pad on palmar half)
  drawCrease(
    [
      [304, 130],
      [346, 185],
      [362, 252],
      [340, 326],
      [294, 382],
    ],
    2.6,
    0.42,
  );
  // Head Line (diagonal across center palm)
  drawCrease(
    [
      [296, 370],
      [358, 344],
      [424, 314],
      [476, 290],
    ],
    2.2,
    0.38,
  );
  // Heart Line (distal palmar crease below knuckles)
  drawCrease(
    [
      [318, 428],
      [388, 412],
      [452, 390],
      [496, 366],
    ],
    2.4,
    0.4,
  );

  // Dorsal & Finger Joint Transverse Wrinkle Bands (at v ~ 0.34, 0.64, 0.84)
  for (const vy of [174, 326, 428]) {
    for (let k = -2; k <= 2; k++) {
      const yLine = vy + k * 4.5;
      const a = 0.24 - Math.abs(k) * 0.05;
      drawCrease(
        [
          [24, yLine],
          [128, yLine + (k % 2 === 0 ? 2 : -1.5)],
          [236, yLine],
        ],
        1.4,
        a,
      );
    }
  }

  // Subtle dorsal veins on back of hand (u: 0.08..0.44, v: 0.22..0.72)
  ctx.strokeStyle = 'rgba(116, 136, 146, 0.13)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(92, 118);
  ctx.quadraticCurveTo(118, 220, 86, 342);
  ctx.moveTo(156, 112);
  ctx.quadraticCurveTo(148, 232, 184, 355);
  ctx.stroke();

  const albedo = new THREE.CanvasTexture(c);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.ClampToEdgeWrapping;
  albedo.needsUpdate = true;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.ClampToEdgeWrapping;
  bump.needsUpdate = true;

  // 4. Realistic Contoured Fingernail Texture (translucent warm pink bed + pale lunula crescent + subtle ivory tip)
  const nc = document.createElement('canvas');
  nc.width = 128;
  nc.height = 128;
  const nCtx = nc.getContext('2d')!;
  const nailGrad = nCtx.createLinearGradient(0, 0, 0, 128);
  nailGrad.addColorStop(0, '#ead0bf'); // Cuticle base
  nailGrad.addColorStop(0.24, '#f0dcd0'); // Pale lunula half-moon area
  nailGrad.addColorStop(0.36, '#dda995'); // Natural pink nail bed
  nailGrad.addColorStop(0.8, '#d9a490');
  nailGrad.addColorStop(0.92, '#eadccf'); // Subtle natural nail free edge
  nailGrad.addColorStop(1.0, '#efe4d8');
  nCtx.fillStyle = nailGrad;
  nCtx.fillRect(0, 0, 128, 128);

  // Lunula crescent near proximal cuticle
  nCtx.fillStyle = 'rgba(248, 238, 230, 0.55)';
  nCtx.beginPath();
  nCtx.ellipse(64, 24, 34, 18, 0, 0, Math.PI * 2);
  nCtx.fill();

  // Delicate longitudinal nail sheen ridges
  nCtx.strokeStyle = 'rgba(255, 245, 238, 0.14)';
  nCtx.lineWidth = 1.5;
  for (let x = 18; x < 114; x += 8) {
    nCtx.beginPath();
    nCtx.moveTo(x, 12);
    nCtx.lineTo(x, 120);
    nCtx.stroke();
  }

  const nailAlbedo = new THREE.CanvasTexture(nc);
  nailAlbedo.colorSpace = THREE.SRGBColorSpace;
  nailAlbedo.needsUpdate = true;

  return { albedo, bump, nailAlbedo };
}

export function createHandMaterialPack(): HandMaterialPack {
  const { albedo, bump, nailAlbedo } = createAnatomicalSkinTextures();

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: albedo,
    bumpMap: bump,
    bumpScale: 0.0042,
    roughness: 0.62,
    metalness: 0.02,
    envMapIntensity: 0.28,
  });

  const nailMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: nailAlbedo,
    roughness: 0.28,
    metalness: 0.04,
    envMapIntensity: 0.45,
  });

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0xc2b097,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });

  return {
    skinMat,
    nailMat,
    sleeveMat,
    dispose: () => {
      albedo.dispose();
      bump.dispose();
      nailAlbedo.dispose();
      skinMat.dispose();
      nailMat.dispose();
      sleeveMat.dispose();
    },
  };
}

interface SkinnedMeshBuilderBuffers {
  positions: number[];
  uvs: number[];
  colors: number[];
  skinIndices: number[];
  skinWeights: number[];
  indices: number[];
}

function pushVertex(
  buf: SkinnedMeshBuilderBuffers,
  x: number,
  y: number,
  z: number,
  u: number,
  v: number,
  color: THREE.Color,
  b0: number,
  w0: number,
  b1 = 0,
  w1 = 0,
) {
  const sum = w0 + w1 || 1;
  buf.positions.push(x, y, z);
  buf.uvs.push(u, v);
  buf.colors.push(color.r, color.g, color.b);
  buf.skinIndices.push(b0, b1, 0, 0);
  buf.skinWeights.push(w0 / sum, w1 / sum, 0, 0);
}

/**
 * Builds one anatomically accurate, single-piece SkinnedMesh human hand & forearm
 * with 19 real THREE.Bones (Forearm, Wrist, Palm, GripSocket + 5x3 articulated finger joints)
 * and contoured anatomical fingernails attached directly to each distal bone.
 */
export function buildSkinnedHumanHand(
  side: HandSide,
  materials: HandMaterialPack,
): HandBoneRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const prefix = side === 1 ? 'R' : 'L';
  const root = new THREE.Group();
  root.name = `${prefix}_HandRoot`;

  // --- 1. Build 19-Bone Anatomical Skeleton Hierarchy in Rest Pose ---
  const bones: THREE.Bone[] = [];
  const makeBone = (name: string, x: number, y: number, z: number, parent?: THREE.Bone) => {
    const b = new THREE.Bone();
    b.name = `${prefix}_${name}`;
    b.position.set(x, y, z);
    if (parent) parent.add(b);
    const idx = bones.length;
    bones.push(b);
    return { bone: b, idx };
  };

  // Index 0: Forearm (at proximal elbow/cuff end z = +0.24)
  const { bone: forearmBone, idx: idxForearm } = makeBone('Forearm', 0, 0, 0.24);
  // Index 1: Wrist (at z = 0 in mesh local space)
  const { bone: wristBone, idx: idxWrist } = makeBone('Wrist', 0, 0, -0.24, forearmBone);
  // Index 2: Palm (metacarpal arch)
  const { bone: palmBone, idx: idxPalm } = makeBone('Palm', 0, 0, 0, wristBone);
  // Index 3: GripSocket (exact center of palm curl where tool grip origins attach!)
  const { bone: gripSocket } = makeBone('GripSocket', -side * 0.004, -0.022, -0.056, palmBone);

  // Digit 1: Opposable 3-Bone Thumb (medial side = -side * X)
  const [tL1, tL2, tL3] = FINGER_PHALANX_LENGTHS.thumb;
  const { bone: thumbCmc, idx: idxThumbCmc } = makeBone(
    'Thumb_CMC',
    -side * 0.030,
    -0.008,
    -0.026,
    palmBone,
  );
  thumbCmc.rotation.set(-0.08, side * 0.56, side * 0.36);
  const { bone: thumbMcp, idx: idxThumbMcp } = makeBone('Thumb_MCP', 0, 0, -tL1, thumbCmc);
  const { bone: thumbIp, idx: idxThumbIp } = makeBone('Thumb_IP', 0, 0, -tL2, thumbMcp);

  // Digits 2-5: Index, Middle, Ring, Pinky (each 3 phalanges along curved anatomical knuckle arch!)
  const fingerLayout: {
    name: Exclude<FingerName, 'thumb'>;
    x: number;
    y: number;
    z: number;
    rBase: number;
    splayY: number;
  }[] = [
    { name: 'index', x: -side * 0.0285, y: 0.0025, z: -0.0855, rBase: 0.0088, splayY: side * 0.05 },
    { name: 'middle', x: -side * 0.0092, y: 0.0045, z: -0.0905, rBase: 0.0092, splayY: side * 0.01 },
    { name: 'ring', x: side * 0.0102, y: 0.0032, z: -0.0865, rBase: 0.0086, splayY: -side * 0.025 },
    { name: 'pinky', x: side * 0.0278, y: 0.0005, z: -0.0795, rBase: 0.0074, splayY: -side * 0.07 },
  ];

  const fingerIndices: Record<
    FingerName,
    { mcp: number; pip: number; dip: number }
  > = {
    thumb: { mcp: idxThumbCmc, pip: idxThumbMcp, dip: idxThumbIp },
    index: { mcp: 0, pip: 0, dip: 0 },
    middle: { mcp: 0, pip: 0, dip: 0 },
    ring: { mcp: 0, pip: 0, dip: 0 },
    pinky: { mcp: 0, pip: 0, dip: 0 },
  };

  const fingerChains: Partial<Record<FingerName, FingerBoneChain>> = {
    thumb: {
      mcp: thumbCmc,
      pip: thumbMcp,
      dip: thumbIp,
      restMcp: thumbCmc.quaternion.clone(),
      restPip: thumbMcp.quaternion.clone(),
      restDip: thumbIp.quaternion.clone(),
    },
  };

  for (const spec of fingerLayout) {
    const [l1, l2] = FINGER_PHALANX_LENGTHS[spec.name];
    const capName = spec.name[0].toUpperCase() + spec.name.slice(1);
    const { bone: mcp, idx: iMcp } = makeBone(`${capName}_MCP`, spec.x, spec.y, spec.z, palmBone);
    mcp.rotation.y = spec.splayY;
    const { bone: pip, idx: iPip } = makeBone(`${capName}_PIP`, 0, 0, -l1, mcp);
    const { bone: dip, idx: iDip } = makeBone(`${capName}_DIP`, 0, 0, -l2, pip);

    fingerIndices[spec.name] = { mcp: iMcp, pip: iPip, dip: iDip };
    fingerChains[spec.name] = {
      mcp,
      pip,
      dip,
      restMcp: mcp.quaternion.clone(),
      restPip: pip.quaternion.clone(),
      restDip: dip.quaternion.clone(),
    };
  }

  // Compute exact bone world matrices in rest pose so we can bake continuous skinned mesh geometry in bind space
  forearmBone.updateMatrixWorld(true);

  // --- 2. Sculpt Unified Continuous Anatomical Skin Mesh (Forearm -> Wrist -> Palm -> 5 Fingers) ---
  const buf: SkinnedMeshBuilderBuffers = {
    positions: [],
    uvs: [],
    colors: [],
    skinIndices: [],
    skinWeights: [],
    indices: [],
  };

  // Realistic sun-warmed skin vertex color tints
  const colForearm = new THREE.Color(0xc98d6b);
  const colSkinBase = new THREE.Color(0xd9a17e);
  const colPalmWarm = new THREE.Color(0xd29172);
  const colKnuckleFlush = new THREE.Color(0xc97f64);
  const colCreaseShade = new THREE.Color(0xb87559);
  const tmpCol = new THREE.Color();

  // Helper: loft an anatomical closed tube given ring generator, with verified outward CCW winding
  const addLoftedTube = (
    numRings: number,
    radialSegs: number,
    evalVertex: (
      ringIdx: number,
      colIdx: number,
      u: number,
      v: number,
      outPos: THREE.Vector3,
      outCol: THREE.Color,
    ) => { b0: number; w0: number; b1: number; w1: number },
  ) => {
    const baseVertex = buf.positions.length / 3;
    const stride = radialSegs + 1;
    const p = new THREE.Vector3();

    for (let r = 0; r <= numRings; r++) {
      const v = r / numRings;
      for (let c = 0; c <= radialSegs; c++) {
        const u = c / radialSegs;
        const weights = evalVertex(r, c, u, v, p, tmpCol);
        pushVertex(buf, p.x, p.y, p.z, u, v, tmpCol, weights.b0, weights.w0, weights.b1, weights.w1);
      }
    }

    for (let r = 0; r < numRings; r++) {
      for (let c = 0; c < radialSegs; c++) {
        const a = baseVertex + r * stride + c;
        const b = a + 1;
        const cIdx = a + stride;
        const d = cIdx + 1;
        // Verified outward winding for proximal (+Z) -> distal (-Z) rings with CCW theta in XY!
        buf.indices.push(a, cIdx, b);
        buf.indices.push(b, cIdx, d);
      }
    }
  };

  // --- Part A: Continuous Forearm -> Tapered Wrist -> Sculpted Metacarpal Palm (28 rings x 24 radial) ---
  // z runs seamlessly from +0.25 (inside linen cuff) -> 0.0 (wrist joint) -> -0.092 (curved knuckle arch)
  const armPalmRings = 28;
  const armPalmSegs = 24;
  addLoftedTube(armPalmRings, armPalmSegs, (r, _c, u, v, outPos, outCol) => {
    // theta = 0 at +X, PI/2 at +Y (dorsal back of hand), PI at -X, 3PI/2 at -Y (palmar underside)
    const theta = u * Math.PI * 2;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);

    // Map v in [0..1] to z from +0.25 (proximal) down to -0.095 (distal closed knuckle dome)
    let z: number;
    let rx: number;
    let ry: number;
    let offsetX = 0;
    let offsetY = 0;

    if (v <= 0.62) {
      // Forearm tapering organically to anatomical wrist (v: 0..0.62 -> z: +0.25..0.0)
      const tf = v / 0.62;
      z = 0.25 * (1 - tf);
      // Forearm muscle swell mid-forearm, narrowing gracefully at wrist
      const belly = Math.sin(tf * Math.PI) * 0.0042;
      rx = THREE.MathUtils.lerp(0.041, 0.0275, Math.pow(tf, 0.85)) + belly;
      ry = THREE.MathUtils.lerp(0.034, 0.0175, Math.pow(tf, 0.9)) + belly * 0.6;
      // Ulnar styloid subtle wrist bone bump on lateral (+side) dorsal side near wrist
      const styloid =
        Math.exp(-Math.pow((tf - 0.94) * 14, 2)) *
        Math.max(0, side * ct) *
        Math.max(0, st + 0.35);
      rx += styloid * 0.0028;
      ry += styloid * 0.0018;
    } else if (v <= 0.96) {
      // Metacarpal Palm expanding from wrist (z = 0) to curved MCP knuckle arch (z = -0.091)
      const tp = (v - 0.62) / 0.34; // 0 = wrist, 1 = knuckle ridge
      z = -tp * 0.091;
      // Width swells cleanly from wrist (0.0275) out to palm (0.0415) with slight taper at knuckle corners
      rx =
        0.0275 +
        0.0155 * Math.sin(Math.pow(tp, 0.72) * Math.PI * 0.62) -
        0.0015 * Math.pow(tp, 3);
      // Palm flattens vertically into realistic human hand thickness (0.0175 -> 0.0138)
      ry = THREE.MathUtils.lerp(0.0172, 0.0136, tp);

      // Squircle cross-section for flat palm & sculpted lateral borders (never a round tube!)
      const sq = 1 + 0.14 * Math.pow(Math.sin(2 * theta), 2);
      rx *= sq;
      ry *= 1 + 0.06 * Math.pow(Math.sin(2 * theta), 2);

      // Medial side is -side * ct (thumb side), Lateral side is +side * ct (pinky side)
      const medial = -side * ct;
      const lateral = side * ct;

      // Prominent Thenar Eminence (fleshy thumb muscle mound on palmar-medial side!)
      const thenar =
        Math.max(0, medial) *
        Math.max(0, -st + 0.2) *
        Math.exp(-Math.pow((tp - 0.42) * 3.2, 2));
      offsetY -= thenar * 0.0068;
      offsetX += -side * thenar * 0.0052;

      // Hypothenar muscle pad along pinky outer edge of palm
      const hypo =
        Math.max(0, lateral) *
        Math.max(0, -st + 0.15) *
        Math.exp(-Math.pow((tp - 0.54) * 3.0, 2));
      offsetY -= hypo * 0.0038;

      // Subtle concave palmar hollow in center of palm
      const centerPalm = (1 - ct * ct) * Math.max(0, -st) * Math.sin(tp * Math.PI);
      offsetY += centerPalm * 0.0032;

      // Dorsal extensor tendon ridges along back of hand + 4 distinct MCP knuckle domes!
      const dorsalArch = (1 - ct * ct) * Math.max(0, st) * Math.sin(tp * Math.PI * 0.85);
      offsetY += dorsalArch * 0.0036;

      // 4 sculpted MCP knuckle domes along distal ridge (tp ~ 0.90)
      const knuckleWave =
        Math.exp(-Math.pow((tp - 0.92) * 7.5, 2)) *
        Math.max(0, st) *
        (0.5 + 0.5 * Math.cos(ct * Math.PI * 3.8));
      offsetY += knuckleWave * 0.0032;

      // Natural anatomical curved knuckle arch (middle knuckle farthest forward, pinky recessed!)
      z += tp * (0.005 * lateral - 0.004 * (1 - ct * ct));
    } else {
      // Smooth rounded distal knuckle end cap tucked inside finger bases
      const tc = (v - 0.96) / 0.04; // 0..1
      const capAngle = tc * (Math.PI * 0.5);
      const shrink = Math.max(0.03, Math.cos(capAngle));
      rx = 0.038 * shrink;
      ry = 0.0125 * shrink;
      z = -0.091 - Math.sin(capAngle) * 0.008;
    }

    const x = ct * rx + offsetX;
    const y = st * ry + offsetY;
    outPos.set(x, y, z);

    // Anatomical skin shading (warmer tan on forearm, rosy flush over knuckles & palmar pads)
    outCol.copy(colSkinBase);
    if (z > 0.02) {
      outCol.lerp(colForearm, THREE.MathUtils.clamp((z - 0.02) / 0.16, 0, 0.88));
    }
    if (st < -0.15 && z < -0.01) {
      outCol.lerp(colPalmWarm, 0.35);
    }
    if (z < -0.068 && st > 0.05) {
      outCol.lerp(colKnuckleFlush, THREE.MathUtils.clamp((-z - 0.068) / 0.024, 0, 0.52));
    }
    // Slight crease darkening right at wrist fold
    if (Math.abs(z) < 0.012 && st < 0) {
      outCol.lerp(colCreaseShade, 0.22);
    }

    // Smooth dual-bone skin weights across Forearm -> Wrist -> Palm
    if (z >= 0.035) {
      return { b0: idxForearm, w0: 1.0, b1: idxWrist, w1: 0.0 };
    } else if (z >= -0.022) {
      const blend = THREE.MathUtils.clamp((0.035 - z) / 0.057, 0, 1);
      // Smoothstep wrist flexion blend so bending the wrist never creases or pinches!
      const s = blend * blend * (3 - 2 * blend);
      return { b0: idxForearm, w0: 1 - s, b1: idxWrist, w1: s };
    } else {
      const blend = THREE.MathUtils.clamp((-0.022 - z) / 0.03, 0, 1);
      return { b0: idxWrist, w0: 1 - blend, b1: idxPalm, w1: blend };
    }
  });

  // --- Part B: Build Each of the 5 Continuous Multi-Joint Skinned Fingers + Contoured Fingernails ---
  const addSkinnedFinger = (
    name: FingerName,
    rBase: number,
    boneMatMcp: THREE.Matrix4,
    dipBone: THREE.Bone,
  ) => {
    const [l1, l2, l3] = FINGER_PHALANX_LENGTHS[name];
    const totalLen = l1 + l2 + l3;
    const bIdx = fingerIndices[name];
    const isThumb = name === 'thumb';

    const fingerRings = 22;
    const fingerSegs = 14;
    const localP = new THREE.Vector3();

    addLoftedTube(fingerRings, fingerSegs, (_r, _c, u, v, outPos, outCol) => {
      const theta = u * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      // Overlap slightly inside palm/metacarpal web (-0.014m) so MCP flexion reveals continuous skin!
      const overlap = isThumb ? 0.016 : 0.012;
      let localZ: number;
      let rx: number;
      let ry: number;
      let yPadOffset = 0;

      if (v < 0.92) {
        const tf = v / 0.92; // 0 = inside palm web, 1 = fingertip distal curve start
        const dist = -overlap + tf * (totalLen + overlap);
        localZ = -dist;

        const normDist = THREE.MathUtils.clamp(dist / totalLen, 0, 1);
        // Natural anatomical taper from base to tip
        let baseR = THREE.MathUtils.lerp(rBase * (isThumb ? 1.18 : 1.06), rBase * 0.68, normDist);

        // Flare smoothly at base webbing where finger merges into palm
        if (dist < 0.008) {
          const web = THREE.MathUtils.clamp((0.008 - dist) / (0.008 + overlap), 0, 1);
          baseR *= 1 + web * (isThumb ? 0.42 : 0.24);
        }

        // Subtle anatomical knuckle joint fullness at PIP (dist ~ l1) and DIP (dist ~ l1 + l2)
        const pipBump = Math.exp(-Math.pow((dist - l1) / 0.0065, 2));
        const dipBump = Math.exp(-Math.pow((dist - (l1 + l2)) / 0.0055, 2));
        baseR *= 1 + pipBump * 0.065 + dipBump * 0.045;

        // Oval cross-section (slightly wider horizontally than thick vertically)
        rx = baseR * 1.05;
        ry = baseR * 0.92;

        // Dorsal knuckle ridge slight prominence + ventral fleshy pad mid-phalanx
        if (st > 0) {
          ry *= 1 + (pipBump * 0.09 + dipBump * 0.06) * st;
        } else {
          // Soft fleshy finger pulp pad near distal fingertip
          const pulp = Math.exp(-Math.pow((normDist - 0.88) * 6.0, 2));
          ry *= 1 + pulp * 0.14 * (-st);
          yPadOffset -= pulp * 0.0012;
        }
      } else {
        // Smooth rounded anatomical fingertip cap
        const tc = (v - 0.92) / 0.08;
        const a = tc * (Math.PI * 0.5);
        const shrink = Math.max(0.03, Math.cos(a));
        const tipR = rBase * 0.68;
        rx = tipR * 1.02 * shrink;
        ry = tipR * 0.86 * shrink;
        localZ = -totalLen - Math.sin(a) * tipR * 0.95;
      }

      // Subtle natural upward/downward arch along rest finger
      localP.set(ct * rx, st * ry + yPadOffset, localZ);
      localP.applyMatrix4(boneMatMcp);
      outPos.copy(localP);

      // Rosier vascular flush at knuckles & fingertip pads
      const dist = -localZ;
      outCol.copy(colSkinBase);
      const tipFlush = THREE.MathUtils.clamp((dist - (l1 + l2 * 0.6)) / (l3 + 0.01), 0, 1);
      outCol.lerp(colKnuckleFlush, tipFlush * 0.44);
      const pipFlush = Math.exp(-Math.pow((dist - l1) / 0.007, 2)) * Math.max(0, st);
      outCol.lerp(colKnuckleFlush, pipFlush * 0.32);

      // Smooth dual-bone skin weights across Palm -> MCP -> PIP -> DIP!
      const blendZone = 0.0065;
      if (dist < blendZone) {
        const w = THREE.MathUtils.clamp((dist + overlap * 0.5) / (blendZone + overlap * 0.5), 0, 1);
        const s = w * w * (3 - 2 * w);
        return { b0: idxPalm, w0: 1 - s, b1: bIdx.mcp, w1: s };
      } else if (dist < l1 - blendZone) {
        return { b0: bIdx.mcp, w0: 1.0, b1: bIdx.pip, w1: 0.0 };
      } else if (dist < l1 + blendZone) {
        const w = (dist - (l1 - blendZone)) / (blendZone * 2);
        const s = w * w * (3 - 2 * w);
        return { b0: bIdx.mcp, w0: 1 - s, b1: bIdx.pip, w1: s };
      } else if (dist < l1 + l2 - blendZone) {
        return { b0: bIdx.pip, w0: 1.0, b1: bIdx.dip, w1: 0.0 };
      } else if (dist < l1 + l2 + blendZone) {
        const w = (dist - (l1 + l2 - blendZone)) / (blendZone * 2);
        const s = w * w * (3 - 2 * w);
        return { b0: bIdx.pip, w0: 1 - s, b1: bIdx.dip, w1: s };
      } else {
        return { b0: bIdx.dip, w0: 1.0, b1: bIdx.pip, w1: 0.0 };
      }
    });

    // Attach contoured curved anatomical fingernail directly to the distal bone (DIP / Thumb_IP)!
    const nailW = rBase * (isThumb ? 1.18 : 1.14);
    const nailLen = l3 * (isThumb ? 0.64 : 0.68);
    const nailGeo = track(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.34));
    nailGeo.scale(nailW, nailW * 0.32, nailLen);
    nailGeo.computeVertexNormals();

    const nailMesh = new THREE.Mesh(nailGeo, materials.nailMat);
    // Position flush on dorsal surface of distal phalanx
    nailMesh.position.set(0, rBase * (isThumb ? 0.44 : 0.43), -l3 * 0.62);
    nailMesh.rotation.x = 0.05;
    dipBone.add(nailMesh);
  };

  // Build Thumb + Index, Middle, Ring, Pinky onto the unified SkinnedMesh
  addSkinnedFinger('thumb', 0.0102, thumbCmc.matrixWorld, thumbIp);
  for (const spec of fingerLayout) {
    const chain = fingerChains[spec.name]!;
    addSkinnedFinger(spec.name, spec.rBase, chain.mcp.matrixWorld, chain.dip);
  }

  // --- 3. Assemble Indexed Skinned BufferGeometry & Bind Skeleton ---
  const geo = track(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(buf.skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(buf.skinWeights, 4));
  geo.setIndex(buf.indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const skinnedMesh = new THREE.SkinnedMesh(geo, materials.skinMat);
  skinnedMesh.name = `${prefix}_SkinnedHand`;
  skinnedMesh.frustumCulled = false; // First-person hands always stay visible near camera!
  skinnedMesh.add(forearmBone);

  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.updateMatrixWorld(true);
  skinnedMesh.bind(skeleton);
  root.add(skinnedMesh);

  // --- 4. Rolled Linen Island Shirt Cuff bound cleanly to Forearm Bone ---
  const cuffGeo = track(new THREE.CylinderGeometry(0.043, 0.05, 0.16, 16));
  cuffGeo.rotateX(Math.PI / 2);
  const cuff = new THREE.Mesh(cuffGeo, materials.sleeveMat);
  cuff.position.set(0, -0.004, 0.055); // Relative to forearmBone (which is at z = +0.24)
  cuff.scale.set(1.06, 0.86, 1.0);
  forearmBone.add(cuff);

  const cuffHem = new THREE.Mesh(track(new THREE.TorusGeometry(0.043, 0.0065, 8, 18)), materials.sleeveMat);
  cuffHem.position.set(0, -0.004, -0.022);
  cuffHem.scale.set(1.06, 0.86, 1.0);
  forearmBone.add(cuffHem);

  return {
    side,
    root,
    skinnedMesh,
    skeleton,
    forearmBone,
    wristBone,
    palmBone,
    gripSocket,
    fingers: fingerChains as Record<FingerName, FingerBoneChain>,
    dispose: () => {
      skeleton.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
