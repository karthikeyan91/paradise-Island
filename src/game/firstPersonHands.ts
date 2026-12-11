import * as THREE from 'three';
import { ITEM_CATALOG, isRawFish } from './gameLogic';
import type { TextureBundle } from './textures';
import type { FishingPhase, ItemId } from './types';

export type HandActionType =
  | 'none'
  | 'chop'
  | 'carve'
  | 'strike_fire'
  | 'cast'
  | 'pet'
  | 'pickup'
  | 'build'
  | 'throw'
  | 'eat';

interface ArticulatedFinger {
  base: THREE.Group;
  mid: THREE.Group;
  tip: THREE.Group | null;
  isThumb: boolean;
}

interface ArticulatedHand {
  root: THREE.Group;
  wrist: THREE.Group;
  fingers: ArticulatedFinger[]; // Always length 5: [Thumb, Index, Middle, Ring, Pinky]
  holdAnchor: THREE.Group;
}

export interface FirstPersonHandsRig {
  root: THREE.Group;
  triggerAction: (action: HandActionType) => void;
  setEquippedItem: (itemId: ItemId | null, roastingFishId?: ItemId | null, roastProgress?: number) => void;
  getRodTipWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  update: (params: {
    dt: number;
    time: number;
    moveSpeed: number;
    isRunning: boolean;
    isGrounded: boolean;
    fishingPhase: FishingPhase;
    roastingOverFire: boolean;
    roastProgress: number;
    lookDeltaX: number;
    lookDeltaY: number;
    isRidingScooter?: boolean;
    scooterSteer?: number;
  }) => void;
  dispose: () => void;
}

export function createFirstPersonHands(
  camera: THREE.PerspectiveCamera,
  textures: TextureBundle,
): FirstPersonHandsRig {
  const root = new THREE.Group();
  camera.add(root);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Natural sun-kissed human skin PBR with subtle anatomical vertex-color shading (warmer knuckles & fingertips)
  const skinMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: textures.skinAlbedo,
      bumpMap: textures.skinBump,
      bumpScale: 0.008,
      roughness: 0.66,
      metalness: 0.01,
      envMapIntensity: 0.22,
    }),
  );
  // Subtle natural contoured fingernail bed (flush curved shell, never bright white boxes!)
  const nailMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdab097,
      roughness: 0.42,
      metalness: 0.02,
      envMapIntensity: 0.2,
    }),
  );
  const sleeveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2b097,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.18,
    }),
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7a5130,
      map: textures.woodAlbedo,
      roughness: 0.82,
      envMapIntensity: 0.24,
    }),
  );
  const bambooMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb98e49,
      roughness: 0.6,
      metalness: 0.04,
      envMapIntensity: 0.28,
    }),
  );
  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4b5156,
      bumpMap: textures.rockBump,
      bumpScale: 0.03,
      roughness: 0.88,
      metalness: 0.08,
      envMapIntensity: 0.28,
    }),
  );
  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xaeb7be,
      roughness: 0.26,
      metalness: 0.86,
    }),
  );
  const ropeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa48858,
      roughness: 0.92,
      envMapIntensity: 0.2,
    }),
  );
  const corkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x946b3f,
      roughness: 0.86,
      envMapIntensity: 0.2,
    }),
  );
  const sparkMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0,
    }),
  );

  // Warm realistic skin color palette for vertex coloring (sRGB hex converts to linear cleanly)
  const baseSkin = new THREE.Color(0xd79f7c);
  const warmKnuckleSkin = new THREE.Color(0xcf8b6d);
  const shadedPalmSkin = new THREE.Color(0xc58a69);
  const forearmTanSkin = new THREE.Color(0xcf9673);

  const applySkinVertexColors = (
    geo: THREE.BufferGeometry,
    colorFn: (x: number, y: number, z: number, out: THREE.Color) => void,
  ) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      colorFn(pos.getX(i), pos.getY(i), pos.getZ(i), c);
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  };

  // Sculpted seamless organic forearm (ascending Y so normals face cleanly outward, extending smoothly inside palm!)
  const buildOrganicForearmGeo = () => {
    const pts: THREE.Vector2[] = [];
    // Closed rounded wrist tip tucked smoothly inside palm (-0.024 -> +0.24 ascending Y = outward normals!)
    pts.push(new THREE.Vector2(0.001, -0.028));
    pts.push(new THREE.Vector2(0.016, -0.024));
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = inside wrist (-0.020), 1 = elbow/cuff (+0.24)
      const r =
        0.0255 * (1 - t) +
        0.039 * t +
        Math.sin(t * Math.PI) * 0.003;
      const yPos = -0.02 + t * 0.26;
      pts.push(new THREE.Vector2(r, yPos));
    }

    const geo = new THREE.LatheGeometry(pts, 20);
    geo.rotateX(Math.PI / 2);
    // Oval anatomical forearm/wrist cross section matching palm wrist seamlessly
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      const wristBlend = THREE.MathUtils.clamp(1 - (z + 0.02) / 0.26, 0, 1);
      const flatY = 0.8 - wristBlend * 0.28; // Flattens cleanly to match palm thickness at wrist
      const wideX = 1.02 + wristBlend * 0.08;
      pos.setXYZ(i, pos.getX(i) * wideX, pos.getY(i) * flatY, z);
    }
    geo.computeVertexNormals();
    applySkinVertexColors(geo, (_x, y, z, out) => {
      out.copy(forearmTanSkin);
      if (y < 0) out.lerp(baseSkin, 0.35);
      if (z < 0.06) out.lerp(baseSkin, THREE.MathUtils.clamp((0.06 - z) / 0.08, 0, 0.92));
    });
    return track(geo);
  };

  // Sculpted single-piece anatomical metacarpal palm (NaN-safe smooth tapering into wrist & knuckles!)
  const buildOrganicPalmGeo = (side: -1 | 1) => {
    const w = 0.072;
    const h = 0.024;
    const d = 0.098;
    const geo = new THREE.BoxGeometry(w, h, d, 12, 6, 14);
    const pos = geo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const nx = THREE.MathUtils.clamp(pos.getX(i) / (w * 0.5), -1, 1);
      const ny = THREE.MathUtils.clamp(pos.getY(i) / (h * 0.5), -1, 1);
      const nz = THREE.MathUtils.clamp(pos.getZ(i) / (d * 0.5), -1, 1); // +1 = wrist, -1 = knuckles

      const rSq = nx * nx + ny * ny;
      const edgeSoft = Math.sqrt(1 + 0.14 * rSq);
      let x = (pos.getX(i) / edgeSoft) * (1 - 0.18 * ny * ny);
      let y = pos.getY(i) * (1 - 0.24 * nx * nx);

      // Taper smoothly from wide knuckles down to exact forearm wrist width (clamp >= 0 to prevent NaN!)
      const tWrist = THREE.MathUtils.clamp((nz + 1) * 0.5, 0, 1);
      const widthTaper = 1.02 - 0.28 * Math.pow(tWrist, 1.25);
      x *= widthTaper;

      // Smoothly round BOTH knuckle front and wrist back so wrist merges seamlessly into forearm!
      const wristCapTaper = nz > 0.72 ? 1 - 0.18 * Math.pow((nz - 0.72) / 0.28, 2) : 1;
      x *= wristCapTaper;
      const endRoundY = 1 - 0.22 * Math.pow(Math.abs(nz), 3);
      y *= endRoundY;

      const medial = -side * nx;
      const knuckleArcZ = (1 - tWrist) * (0.006 * medial - 0.0045 * (1 - nx * nx));

      const dorsalArch = (1 - nx * nx) * 0.004 * (1 - tWrist * 0.55);
      y += dorsalArch;

      const thenarFactor =
        Math.max(0, medial) * Math.max(0, tWrist - 0.15) * (1 - Math.abs(tWrist - 0.62));
      if (ny < 0.2) {
        y -= thenarFactor * 0.01;
        x += -side * thenarFactor * 0.0055;
      }

      const knuckleWave =
        Math.exp(-Math.pow((nz + 0.88) * 5.2, 2)) *
        Math.max(0, ny) *
        (0.5 + 0.5 * Math.cos(nx * Math.PI * 3.8));
      y += knuckleWave * 0.002;

      const z = -0.041 + pos.getZ(i) - knuckleArcZ;
      pos.setXYZ(i, x, y, z);
    }

    geo.computeVertexNormals();
    applySkinVertexColors(geo, (_x, y, z, out) => {
      out.copy(baseSkin);
      if (z < -0.068 && y > -0.002) {
        out.lerp(warmKnuckleSkin, Math.min(1, (-z - 0.068) / 0.022) * 0.55);
      }
      if (y < -0.005) {
        out.lerp(shadedPalmSkin, 0.3);
      }
      if (z > -0.01) {
        out.lerp(forearmTanSkin, THREE.MathUtils.clamp((z + 0.01) / 0.03, 0, 0.45));
      }
    });
    return track(geo);
  };

  // Seamless organic tapered phalanx segment (LatheGeometry with smooth rounded caps — zero ball-joint seams!)
  const buildOrganicPhalanxGeo = (rBase: number, rTip: number, length: number, isTip: boolean) => {
    const pts: THREE.Vector2[] = [];
    const overlap = rBase * 0.58; // Overlaps neatly inside parent joint so bending looks continuous!
    const totalLen = length + overlap;
    const segs = 12;

    // Rounded proximal base tucked inside joint
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.sin(a) * rBase * 0.98, -overlap + (1 - Math.cos(a)) * rBase * 0.6));
    }
    // Gently contoured organic shaft (slight fleshy pad mid-segment, subtle narrowing near joint crease)
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const linearR = rBase * (1 - t) + rTip * t;
      const organicPad = Math.sin(t * Math.PI) * rBase * 0.045;
      pts.push(new THREE.Vector2(linearR + organicPad, t * length));
    }
    // Rounded distal tip (fleshy fingertip pad if isTip, else smooth joint dome)
    const capSteps = 5;
    for (let i = 0; i <= capSteps; i++) {
      const a = (i / capSteps) * (Math.PI / 2);
      const capLen = isTip ? rTip * 1.12 : rTip * 0.72;
      pts.push(new THREE.Vector2(Math.cos(a) * rTip, length + Math.sin(a) * capLen));
    }

    const geo = new THREE.LatheGeometry(pts, 12);
    // Align along -Z (pointing forward from hand)
    geo.rotateX(-Math.PI / 2);

    // Subtle anatomical finger oval cross-section + fingertip pad fullness
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      let newY = y * 0.9;
      if (isTip && y < 0 && z < -length * 0.5) {
        newY *= 1.08; // Soft ventral fingertip pad
      }
      pos.setXYZ(i, x * 1.04, newY, z);
    }

    geo.computeVertexNormals();
    applySkinVertexColors(geo, (_x, y, z, out) => {
      out.copy(baseSkin);
      // Warm rosy flush near fingertip & knuckle dorsal crest
      if (isTip && z < -length * 0.45) {
        out.lerp(warmKnuckleSkin, 0.55);
      } else if (Math.abs(z) < rBase * 0.8 && y > 0) {
        out.lerp(warmKnuckleSkin, 0.32);
      }
    });
    return track(geo);
  };

  // Curved thin organic fingernail shell (flush on dorsal fingertip!)
  const buildFingernailGeo = (width: number, len: number) => {
    const geo = new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.32);
    geo.scale(width, width * 0.36, len);
    geo.computeVertexNormals();
    return track(geo);
  };

  const sharedForearmGeo = buildOrganicForearmGeo();

  // Build one naturally sculpted 5-fingered human hand & forearm
  // side: -1 for Left Hand, +1 for Right Hand
  const buildHand = (side: -1 | 1): ArticulatedHand => {
    const handRoot = new THREE.Group();

    // Rolled linen shirt cuff (higher up forearm)
    const cuffGeo = track(new THREE.CylinderGeometry(0.041, 0.048, 0.16, 16));
    cuffGeo.rotateX(Math.PI / 2);
    const cuff = new THREE.Mesh(cuffGeo, sleeveMat);
    cuff.position.set(0, -0.008, 0.285);
    cuff.scale.set(1.06, 0.86, 1.0);
    handRoot.add(cuff);

    // Rolled cloth hem ring
    const cuffHem = new THREE.Mesh(track(new THREE.TorusGeometry(0.041, 0.006, 8, 18)), sleeveMat);
    cuffHem.position.set(0, -0.008, 0.21);
    cuffHem.scale.set(1.06, 0.86, 1.0);
    handRoot.add(cuffHem);

    // Seamless organic forearm tapering cleanly into wrist & palm
    const forearm = new THREE.Mesh(sharedForearmGeo, skinMat);
    forearm.position.set(0, 0.001, 0);
    handRoot.add(forearm);

    // Wrist pivot
    const wrist = new THREE.Group();
    wrist.position.set(0, 0, 0);
    handRoot.add(wrist);

    // Single-piece anatomically sculpted palm
    const palmMesh = new THREE.Mesh(buildOrganicPalmGeo(side), skinMat);
    wrist.add(palmMesh);

    const fingers: ArticulatedFinger[] = [];

    // DIGIT 1: OPPOSABLE THUMB (medial side: -side * X, 2 smooth tapered phalanges + curved nail)
    const thumbBase = new THREE.Group();
    thumbBase.position.set(-side * 0.032, -0.005, -0.036);
    thumbBase.rotation.set(0.14, side * 0.58, side * 0.42);
    wrist.add(thumbBase);

    const thumbProxLen = 0.032;
    const thumbDistLen = 0.025;
    const tProx = new THREE.Mesh(
      buildOrganicPhalanxGeo(0.0108, 0.0092, thumbProxLen, false),
      skinMat,
    );
    thumbBase.add(tProx);

    const thumbMid = new THREE.Group();
    thumbMid.position.z = -thumbProxLen;
    thumbBase.add(thumbMid);

    const tDist = new THREE.Mesh(
      buildOrganicPhalanxGeo(0.0092, 0.0076, thumbDistLen, true),
      skinMat,
    );
    thumbMid.add(tDist);

    const tNail = new THREE.Mesh(buildFingernailGeo(0.011, 0.013), nailMat);
    tNail.position.set(0, 0.0046, -thumbDistLen + 0.004);
    thumbMid.add(tNail);

    fingers.push({ base: thumbBase, mid: thumbMid, tip: null, isThumb: true });

    // DIGITS 2-5: INDEX, MIDDLE, RING, PINKY (each with 3 seamless tapered phalanges + flush curved nail!)
    const fingerSpecs = [
      { xOff: -side * 0.027, zOff: -0.086, r: 0.0082, l1: 0.033, l2: 0.022, l3: 0.017, splay: side * 0.055 },
      { xOff: -side * 0.009, zOff: -0.090, r: 0.0085, l1: 0.038, l2: 0.025, l3: 0.018, splay: side * 0.012 },
      { xOff: side * 0.009, zOff: -0.086, r: 0.0080, l1: 0.034, l2: 0.022, l3: 0.017, splay: -side * 0.022 },
      { xOff: side * 0.026, zOff: -0.080, r: 0.0068, l1: 0.026, l2: 0.017, l3: 0.014, splay: -side * 0.068 },
    ];

    for (const f of fingerSpecs) {
      const fBase = new THREE.Group();
      fBase.position.set(f.xOff, 0.002, f.zOff);
      fBase.rotation.y = f.splay;
      wrist.add(fBase);

      const p1 = new THREE.Mesh(buildOrganicPhalanxGeo(f.r, f.r * 0.89, f.l1, false), skinMat);
      fBase.add(p1);

      const fMid = new THREE.Group();
      fMid.position.z = -f.l1;
      fBase.add(fMid);

      const p2 = new THREE.Mesh(buildOrganicPhalanxGeo(f.r * 0.89, f.r * 0.78, f.l2, false), skinMat);
      fMid.add(p2);

      const fTip = new THREE.Group();
      fTip.position.z = -f.l2;
      fMid.add(fTip);

      const p3 = new THREE.Mesh(buildOrganicPhalanxGeo(f.r * 0.78, f.r * 0.65, f.l3, true), skinMat);
      fTip.add(p3);

      const nail = new THREE.Mesh(buildFingernailGeo(f.r * 1.15, 0.011), nailMat);
      nail.position.set(0, f.r * 0.42, -f.l3 + 0.003);
      fTip.add(nail);

      fingers.push({ base: fBase, mid: fMid, tip: fTip, isThumb: false });
    }

    const holdAnchor = new THREE.Group();
    holdAnchor.position.set(-side * 0.008, -0.02, -0.068);
    wrist.add(holdAnchor);

    root.add(handRoot);
    return { root: handRoot, wrist, fingers, holdAnchor };
  };

  const leftHand = buildHand(-1);
  const rightHand = buildHand(1);

  // --- Build Detailed Held 3D Tools & Objects ---
  // 1. Stone Axe (Refined natural proportions angled cleanly at right side so center view stays open!)
  const axeGroup = new THREE.Group();
  const axeHandle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.015, 0.4, 10)), woodMat);
  axeHandle.position.set(0, 0.11, 0);
  axeGroup.add(axeHandle);
  const axeHead = new THREE.Mesh(track(new THREE.ConeGeometry(0.044, 0.118, 6)), stoneMat);
  axeHead.position.set(0, 0.27, -0.04);
  axeHead.rotation.x = -Math.PI / 2;
  axeHead.scale.set(0.38, 1.0, 0.88);
  axeGroup.add(axeHead);
  const axeLash = new THREE.Mesh(track(new THREE.TorusGeometry(0.021, 0.0065, 6, 12)), ropeMat);
  axeLash.position.set(0, 0.265, -0.006);
  axeGroup.add(axeLash);
  axeGroup.rotation.set(0.24, -0.18, -0.2);
  axeGroup.position.set(0.02, -0.04, 0.01);
  axeGroup.visible = false;
  rightHand.holdAnchor.add(axeGroup);

  // 2. Small Carving Knife (Right Hand)
  const knifeGroup = new THREE.Group();
  const knifeGrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.013, 0.015, 0.13, 8)), woodMat);
  knifeGroup.add(knifeGrip);
  const knifeGuard = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.011, 0.018)), stoneMat);
  knifeGuard.position.y = 0.068;
  knifeGroup.add(knifeGuard);
  const knifeBlade = new THREE.Mesh(track(new THREE.ConeGeometry(0.015, 0.165, 4)), steelMat);
  knifeBlade.position.y = 0.152;
  knifeBlade.scale.set(0.28, 1.0, 1.0);
  knifeGroup.add(knifeBlade);
  knifeGroup.rotation.set(0.55, 0, 0);
  knifeGroup.visible = false;
  rightHand.holdAnchor.add(knifeGroup);

  // 3. Fire Starter (Flint in Left Hand + Steel Striker in Right Hand + Spark Flash)
  const flintMesh = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.038, 0)), stoneMat);
  flintMesh.scale.set(1.2, 0.75, 1.0);
  flintMesh.visible = false;
  leftHand.holdAnchor.add(flintMesh);

  const strikerGroup = new THREE.Group();
  const strikerBar = new THREE.Mesh(track(new THREE.TorusGeometry(0.032, 0.0075, 6, 12, Math.PI * 1.4)), steelMat);
  strikerGroup.add(strikerBar);
  const sparkSphere = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.028, 0)), sparkMat);
  sparkSphere.position.set(-0.04, 0, -0.04);
  strikerGroup.add(sparkSphere);
  strikerGroup.visible = false;
  rightHand.holdAnchor.add(strikerGroup);

  // 4. Bamboo Fishing Rod (Right Hand holds cork handle; Left Hand cranks spool)
  const rodGroup = new THREE.Group();
  const rodCork = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.018, 0.24, 10)), corkMat);
  rodCork.rotation.x = Math.PI / 2;
  rodCork.position.z = -0.02;
  rodGroup.add(rodCork);
  const rodShaft1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.015, 0.95, 8)), bambooMat);
  rodShaft1.rotation.x = Math.PI / 2;
  rodShaft1.position.z = -0.6;
  rodGroup.add(rodShaft1);
  const rodTipPivot = new THREE.Group();
  rodTipPivot.position.z = -1.06;
  rodGroup.add(rodTipPivot);
  const rodShaft2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0045, 0.01, 0.95, 8)), bambooMat);
  rodShaft2.rotation.x = Math.PI / 2;
  rodShaft2.position.z = -0.47;
  rodTipPivot.add(rodShaft2);
  const rodTipMarker = new THREE.Object3D();
  rodTipMarker.position.set(0, 0, -0.95);
  rodTipPivot.add(rodTipMarker);
  const reelDrum = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 12)), woodMat);
  reelDrum.rotation.z = Math.PI / 2;
  reelDrum.position.set(-0.025, -0.022, -0.15);
  rodGroup.add(reelDrum);
  rodGroup.visible = false;
  rightHand.holdAnchor.add(rodGroup);

  // 5. Fetch Stick (Right Hand)
  const fetchStickMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.02, 0.46, 7)), woodMat);
  fetchStickMesh.rotation.set(0.35, 0, 0.2);
  fetchStickMesh.position.set(0, 0.1, -0.04);
  fetchStickMesh.visible = false;
  rightHand.holdAnchor.add(fetchStickMesh);

  // 6. Sculpted 3D Fish Mesh
  const createFishVisual = () => {
    const fg = new THREE.Group();
    const fMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd95d4a,
        roughness: 0.34,
        metalness: 0.15,
      }),
    );
    const body = new THREE.Mesh(track(new THREE.SphereGeometry(0.052, 12, 10)), fMat);
    body.scale.set(0.45, 0.9, 2.3);
    fg.add(body);
    const tail = new THREE.Mesh(track(new THREE.ConeGeometry(0.045, 0.085, 4)), fMat);
    tail.rotation.x = -Math.PI / 2;
    tail.scale.set(0.28, 1, 1);
    tail.position.z = 0.135;
    fg.add(tail);
    const dorsal = new THREE.Mesh(track(new THREE.BoxGeometry(0.008, 0.032, 0.105)), fMat);
    dorsal.position.set(0, 0.05, 0.01);
    fg.add(dorsal);
    const eyeMat = track(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1 }));
    const eyeL = new THREE.Mesh(track(new THREE.SphereGeometry(0.0075, 6, 6)), eyeMat);
    eyeL.position.set(-0.019, 0.013, -0.078);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.019;
    fg.add(eyeL, eyeR);
    return { group: fg, mat: fMat };
  };

  const heldFish = createFishVisual();
  heldFish.group.rotation.set(0.1, 0.45, 0.35);
  heldFish.group.position.set(-0.03, 0.01, -0.05);
  heldFish.group.visible = false;
  rightHand.holdAnchor.add(heldFish.group);

  // 7. Roasting Stick with Optional Skewered Fish
  const roastStickGroup = new THREE.Group();
  const skewerRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.012, 0.85, 7)), woodMat);
  skewerRod.rotation.x = Math.PI / 2;
  skewerRod.position.z = -0.36;
  roastStickGroup.add(skewerRod);
  const roastFish = createFishVisual();
  roastFish.group.position.set(0, 0, -0.68);
  roastFish.group.rotation.y = Math.PI / 2;
  roastFish.group.visible = false;
  roastStickGroup.add(roastFish.group);
  roastStickGroup.visible = false;
  rightHand.holdAnchor.add(roastStickGroup);

  // 8. Held Coconut, Stone, or Grill Rack
  const heldCoconut = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.068, 12, 10)),
    track(new THREE.MeshStandardMaterial({ color: 0x6b4728, roughness: 0.9, envMapIntensity: 0.2 })),
  );
  heldCoconut.scale.set(0.95, 1.08, 0.95);
  heldCoconut.visible = false;
  rightHand.holdAnchor.add(heldCoconut);

  const heldStone = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.052, 1)), stoneMat);
  heldStone.scale.set(1.15, 0.72, 1.0);
  heldStone.visible = false;
  rightHand.holdAnchor.add(heldStone);

  const heldGrill = new THREE.Group();
  const grillRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.11, 0.008, 6, 16)), steelMat);
  grillRing.rotation.x = Math.PI / 2;
  heldGrill.add(grillRing);
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.004, 0.21, 5)), steelMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.z = i * 0.028;
    heldGrill.add(bar);
  }
  heldGrill.position.set(-0.02, 0.02, -0.08);
  heldGrill.visible = false;
  rightHand.holdAnchor.add(heldGrill);

  let equippedId: ItemId | null = null;
  let activeAction: HandActionType = 'none';
  let actionTime = 0;
  let actionDuration = 0.5;
  let walkCycle = 0;
  let swayX = 0;
  let swayY = 0;

  const _rawColor = new THREE.Color();
  const _cookedColor = new THREE.Color(0xb86d32);

  // Animate individual finger curls (5 fingers per hand: [Thumb, Index, Middle, Ring, Pinky])
  const applyFingerPose = (
    hand: ArticulatedHand,
    side: -1 | 1,
    curls: [number, number, number, number, number],
    dt: number,
  ) => {
    for (let i = 0; i < 5; i++) {
      const f = hand.fingers[i];
      const c = curls[i];
      if (f.isThumb) {
        f.base.rotation.x = THREE.MathUtils.damp(f.base.rotation.x, 0.14 - c * 0.55, 14, dt);
        f.base.rotation.y = THREE.MathUtils.damp(f.base.rotation.y, side * (0.58 - c * 0.44), 14, dt);
        f.mid.rotation.x = THREE.MathUtils.damp(f.mid.rotation.x, -c * 0.85, 14, dt);
      } else {
        f.base.rotation.x = THREE.MathUtils.damp(f.base.rotation.x, -c * 1.02, 14, dt);
        f.mid.rotation.x = THREE.MathUtils.damp(f.mid.rotation.x, -c * 1.12, 14, dt);
        if (f.tip) {
          f.tip.rotation.x = THREE.MathUtils.damp(f.tip.rotation.x, -c * 0.72, 14, dt);
        }
      }
    }
  };

  const hideAllProps = () => {
    axeGroup.visible = false;
    knifeGroup.visible = false;
    flintMesh.visible = false;
    strikerGroup.visible = false;
    rodGroup.visible = false;
    fetchStickMesh.visible = false;
    heldFish.group.visible = false;
    roastStickGroup.visible = false;
    heldCoconut.visible = false;
    heldStone.visible = false;
    heldGrill.visible = false;
  };

  const setEquippedItem: FirstPersonHandsRig['setEquippedItem'] = (
    itemId,
    roastingFishId = null,
    roastProgress = 0,
  ) => {
    equippedId = itemId;
    hideAllProps();
    if (!itemId) return;

    if (itemId === 'stone_axe') {
      axeGroup.visible = true;
    } else if (itemId === 'small_knife') {
      knifeGroup.visible = true;
    } else if (itemId === 'fire_starter') {
      flintMesh.visible = true;
      strikerGroup.visible = true;
    } else if (itemId === 'fishing_rod') {
      rodGroup.visible = true;
    } else if (itemId === 'fetch_stick') {
      fetchStickMesh.visible = true;
    } else if (itemId === 'roasting_stick') {
      roastStickGroup.visible = true;
      roastFish.group.visible = Boolean(roastingFishId);
      if (roastingFishId) {
        const def = ITEM_CATALOG[roastingFishId];
        _rawColor.setHex(def.fishColor ?? 0xd95d4a);
        roastFish.mat.color.copy(_rawColor).lerp(_cookedColor, roastProgress);
        roastFish.mat.roughness = 0.34 + roastProgress * 0.48;
      }
    } else if (itemId === 'coconut') {
      heldCoconut.visible = true;
    } else if (itemId === 'stone') {
      heldStone.visible = true;
    } else if (itemId === 'cooking_grill') {
      heldGrill.visible = true;
    } else if (ITEM_CATALOG[itemId]?.fishColor !== undefined) {
      heldFish.group.visible = true;
      heldFish.mat.color.setHex(ITEM_CATALOG[itemId].fishColor!);
      heldFish.mat.roughness = isRawFish(itemId) ? 0.32 : 0.78;
    }
  };

  const triggerAction: FirstPersonHandsRig['triggerAction'] = (action) => {
    activeAction = action;
    actionTime = 0;
    actionDuration =
      action === 'pet'
        ? 0.95
        : action === 'eat'
          ? 0.85
          : action === 'strike_fire'
            ? 0.7
            : action === 'cast'
              ? 0.65
              : action === 'build'
                ? 0.55
                : 0.46;
  };

  const getRodTipWorldPos: FirstPersonHandsRig['getRodTipWorldPos'] = (out) => {
    rodTipMarker.getWorldPosition(out);
    return out;
  };

  const update: FirstPersonHandsRig['update'] = ({
    dt,
    time,
    moveSpeed,
    isRunning,
    isGrounded,
    fishingPhase,
    roastingOverFire,
    roastProgress,
    lookDeltaX,
    lookDeltaY,
    isRidingScooter = false,
    scooterSteer = 0,
  }) => {
    if (isGrounded && moveSpeed > 0.2) {
      walkCycle += dt * (isRunning ? 10.5 : 7.0);
    }
    const bobAmp = isGrounded ? Math.min(1, moveSpeed / 4.5) * (isRunning ? 0.02 : 0.012) : 0;
    const bobX = Math.cos(walkCycle) * bobAmp;
    const bobY = Math.abs(Math.sin(walkCycle)) * bobAmp * 1.12;
    const breath = Math.sin(time * 1.85) * 0.0048;

    swayX = THREE.MathUtils.damp(swayX, THREE.MathUtils.clamp(-lookDeltaX * 0.0005, -0.036, 0.036), 10, dt);
    swayY = THREE.MathUtils.damp(swayY, THREE.MathUtils.clamp(lookDeltaY * 0.0004, -0.028, 0.028), 10, dt);

    // Ergonomic human-scale first-person posture (slightly lower & naturally pronated so hands look lifelike!)
    let lx = -0.245 + bobX + swayX;
    let ly = -0.245 - bobY + breath + swayY;
    let lz = -0.42;
    let lrx = 0.22;
    let lry = -0.32;
    let lrz = -0.52;

    let rx = 0.245 + bobX + swayX;
    let ry = -0.245 - bobY + breath + swayY;
    let rz = -0.42;
    let rrx = 0.22;
    let rry = 0.32;
    let rrz = 0.52;

    // Natural relaxed anatomical finger cascade (pinky curls more than index!)
    let lCurls: [number, number, number, number, number] = [0.24, 0.32, 0.42, 0.52, 0.62];
    let rCurls: [number, number, number, number, number] = [0.24, 0.32, 0.42, 0.52, 0.62];

    if (isRidingScooter) {
      // Both realistic 5-fingered hands grip the solar scooter's handlebars naturally in first-person!
      const vibe = Math.sin(time * 26) * 0.0025 * Math.min(1, moveSpeed / 5);
      const steerPush = scooterSteer * 0.14;
      lx = -0.245 + swayX * 0.4;
      ly = -0.255 + vibe + swayY * 0.4;
      lz = -0.46 + steerPush;
      lrx = 0.06;
      lry = -0.06 + scooterSteer * 0.35;
      lrz = -0.18;
      lCurls = [0.76, 0.9, 0.94, 0.94, 0.9];

      rx = 0.245 + swayX * 0.4;
      ry = -0.255 + vibe + swayY * 0.4;
      rz = -0.46 - steerPush;
      rrx = 0.06;
      rry = 0.06 + scooterSteer * 0.35;
      rrz = 0.18;
      rCurls = [0.76, 0.9, 0.94, 0.94, 0.9];
    } else if (equippedId === 'stone_axe' || equippedId === 'small_knife' || equippedId === 'fetch_stick') {
      rx = 0.235 + bobX + swayX;
      ry = -0.235 - bobY + breath + swayY;
      rz = -0.43;
      rrx = 0.14;
      rry = 0.22;
      rrz = 0.66;
      rCurls = [0.78, 0.92, 0.96, 0.95, 0.92];
    } else if (equippedId === 'fire_starter') {
      lx = -0.15 + bobX + swayX;
      ly = -0.22 + breath;
      lz = -0.41;
      lry = -0.56;
      lrz = -0.48;
      lCurls = [0.75, 0.86, 0.9, 0.88, 0.85];

      rx = 0.15 + bobX + swayX;
      ry = -0.22 + breath;
      rz = -0.41;
      rry = 0.56;
      rrz = 0.48;
      rCurls = [0.75, 0.86, 0.9, 0.88, 0.85];
    } else if (equippedId === 'fishing_rod') {
      rx = 0.175 + swayX;
      ry = -0.225 + breath + swayY;
      rz = -0.39;
      rrx = 0.12;
      rry = 0.1;
      rrz = 0.5;
      rCurls = [0.8, 0.92, 0.95, 0.95, 0.92];

      lx = 0.03 + swayX;
      ly = -0.25 + breath + swayY;
      lz = -0.49;
      lrx = 0.15;
      lry = -0.48;
      lrz = -0.54;
      lCurls = [0.72, 0.85, 0.88, 0.82, 0.78];

      let targetFlex = 0.05;
      if (fishingPhase === 'waiting') {
        targetFlex = 0.08 + Math.sin(time * 2.1) * 0.02;
      } else if (fishingPhase === 'biting') {
        targetFlex = 0.34 + Math.sin(time * 28) * 0.08;
        rx += Math.sin(time * 34) * 0.008;
        ry += Math.cos(time * 29) * 0.008;
      } else if (fishingPhase === 'reeling') {
        targetFlex = 0.46 + Math.sin(time * 14) * 0.05;
        lx += Math.cos(time * 12) * 0.032;
        ly += Math.sin(time * 12) * 0.032;
        reelDrum.rotation.x = time * 12;
      }
      rodTipPivot.rotation.x = THREE.MathUtils.damp(rodTipPivot.rotation.x, -targetFlex, 11, dt);
    } else if (equippedId === 'roasting_stick') {
      rx = 0.165 + swayX;
      ry = -0.215 + breath;
      rz = -0.44;
      rrx = roastingOverFire ? -0.15 : 0.05;
      rry = 0.24;
      rrz = 0.52;
      rCurls = [0.8, 0.9, 0.94, 0.92, 0.9];
      if (roastingOverFire) {
        roastStickGroup.rotation.z = Math.sin(time * 1.4) * 0.35;
        if (roastFish.group.visible) {
          roastFish.mat.roughness = 0.34 + roastProgress * 0.48;
        }
      }
    } else if (
      equippedId &&
      (ITEM_CATALOG[equippedId].fishColor !== undefined ||
        equippedId === 'coconut' ||
        equippedId === 'stone' ||
        equippedId === 'cooking_grill')
    ) {
      rx = 0.185 + bobX + swayX;
      ry = -0.215 - bobY + breath;
      rz = -0.42;
      rrx = 0.18;
      rry = 0.34;
      rrz = 0.22;
      rCurls = [0.66, 0.72, 0.78, 0.8, 0.76];
    }

    // Active one-shot hand & arm animations
    sparkMat.opacity = 0;
    if (activeAction !== 'none') {
      actionTime += dt;
      const t = Math.min(1, actionTime / actionDuration);
      if (t >= 1) {
        activeAction = 'none';
      } else if (activeAction === 'chop') {
        const windup = t < 0.35 ? t / 0.35 : 0;
        const strike = t >= 0.35 ? (t - 0.35) / 0.65 : 0;
        if (t < 0.35) {
          ry += windup * 0.14;
          rz += windup * 0.06;
          rrx += windup * 0.95;
          rrz -= windup * 0.35;
        } else {
          const swing = Math.sin(strike * Math.PI);
          ry += 0.14 * (1 - strike) - swing * 0.16;
          rx -= swing * 0.12;
          rz -= swing * 0.14;
          rrx += 0.95 * (1 - strike) - swing * 1.45;
          rrz += swing * 0.45;
        }
      } else if (activeAction === 'carve') {
        const s = Math.sin(t * Math.PI * 2);
        rx -= Math.abs(s) * 0.08;
        rz -= Math.abs(s) * 0.09;
        rrx -= s * 0.45;
      } else if (activeAction === 'strike_fire') {
        const clash = Math.sin(t * Math.PI * 2);
        lx += Math.abs(clash) * 0.08;
        rx -= Math.abs(clash) * 0.08;
        ry += clash * 0.05;
        if (t > 0.3 && t < 0.65) {
          sparkMat.opacity = 0.95;
          sparkSphere.scale.setScalar(0.8 + Math.random() * 0.8);
        }
      } else if (activeAction === 'cast') {
        if (t < 0.4) {
          const w = t / 0.4;
          ry += w * 0.13;
          rrx += w * 0.85;
        } else {
          const f = (t - 0.4) / 0.6;
          const snap = Math.sin(f * Math.PI);
          ry -= snap * 0.06;
          rz -= snap * 0.1;
          rrx -= snap * 0.95;
        }
      } else if (activeAction === 'pet') {
        const reach = Math.sin(t * Math.PI);
        const stroke = Math.sin(t * Math.PI * 3) * 0.04;
        lx = THREE.MathUtils.lerp(lx, -0.06, reach);
        ly = THREE.MathUtils.lerp(ly, -0.14, reach) + stroke * 0.4;
        lz = THREE.MathUtils.lerp(lz, -0.56, reach) + stroke;
        lrx = -0.25 * reach;
        lry = -0.05;
        lrz = -0.08;
        lCurls = [0.1, 0.18 + Math.max(0, stroke * 4), 0.22, 0.25, 0.28];
      } else if (activeAction === 'pickup') {
        const dip = Math.sin(t * Math.PI);
        lx += dip * 0.1;
        ly -= dip * 0.08;
        lz -= dip * 0.16;
        lrx -= dip * 0.4;
        const grab = t > 0.4 ? 0.85 : 0.12;
        lCurls = [grab * 0.7, grab, grab, grab, grab];
      } else if (activeAction === 'build') {
        const p = Math.sin(t * Math.PI * 2);
        lx += Math.abs(p) * 0.09;
        rx -= Math.abs(p) * 0.09;
        lz -= Math.abs(p) * 0.1;
        rz -= Math.abs(p) * 0.1;
        lCurls = [0.6, 0.7, 0.75, 0.75, 0.7];
        rCurls = [0.6, 0.7, 0.75, 0.75, 0.7];
      } else if (activeAction === 'throw') {
        const whip = Math.sin(t * Math.PI);
        ry += whip * 0.18;
        rz -= whip * 0.18;
        rrx -= whip * 1.1;
        rCurls = t > 0.45 ? [0.05, 0.05, 0.05, 0.05, 0.05] : [0.8, 0.9, 0.9, 0.9, 0.9];
      } else if (activeAction === 'eat') {
        const lift = Math.sin(t * Math.PI);
        rx = THREE.MathUtils.lerp(rx, 0.04, lift);
        ry = THREE.MathUtils.lerp(ry, -0.06, lift);
        rz = THREE.MathUtils.lerp(rz, -0.24, lift);
        rrx += lift * 0.65;
        rry += lift * 0.55;
      }
    }

    // Smoothly damp arm positions & rotations
    const dampRate = 16;
    leftHand.root.position.set(
      THREE.MathUtils.damp(leftHand.root.position.x, lx, dampRate, dt),
      THREE.MathUtils.damp(leftHand.root.position.y, ly, dampRate, dt),
      THREE.MathUtils.damp(leftHand.root.position.z, lz, dampRate, dt),
    );
    leftHand.root.rotation.set(
      THREE.MathUtils.damp(leftHand.root.rotation.x, lrx, dampRate, dt),
      THREE.MathUtils.damp(leftHand.root.rotation.y, lry, dampRate, dt),
      THREE.MathUtils.damp(leftHand.root.rotation.z, lrz, dampRate, dt),
    );

    rightHand.root.position.set(
      THREE.MathUtils.damp(rightHand.root.position.x, rx, dampRate, dt),
      THREE.MathUtils.damp(rightHand.root.position.y, ry, dampRate, dt),
      THREE.MathUtils.damp(rightHand.root.position.z, rz, dampRate, dt),
    );
    rightHand.root.rotation.set(
      THREE.MathUtils.damp(rightHand.root.rotation.x, rrx, dampRate, dt),
      THREE.MathUtils.damp(rightHand.root.rotation.y, rry, dampRate, dt),
      THREE.MathUtils.damp(rightHand.root.rotation.z, rrz, dampRate, dt),
    );

    applyFingerPose(leftHand, -1, lCurls, dt);
    applyFingerPose(rightHand, 1, rCurls, dt);
  };

  return {
    root,
    triggerAction,
    setEquippedItem,
    getRodTipWorldPos,
    update,
    dispose: () => {
      camera.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
