import * as THREE from 'three';
import type { FishingRodId } from './fishingCatalog';
import type { TextureBundle } from './textures';
import type { FishingPhase } from './types';

export interface RealisticFishingRodRig {
  group: THREE.Group;
  setRodTier: (rodId: FishingRodId) => void;
  getRodTipWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getReelCrankWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  update: (params: {
    dt: number;
    time: number;
    phase: FishingPhase;
    castPower: number;
    lineTension: number;
    fishDartDir: number;
    isReeling: boolean;
  }) => { reelPhase: number };
  dispose: () => void;
}

interface RodTierPalette {
  blankColor: number;
  blankRoughness: number;
  blankMetalness: number;
  gripColor: number;
  gripRoughness: number;
  seatColor: number;
  seatMetalness: number;
  seatRoughness: number;
  guideColor: number;
  reelBodyColor: number;
  reelSpoolColor: number;
  wrapAccentColor: number;
  lineColor: number;
  blankLengthScale: number;
  hasSplitGrip: boolean;
  hasBailArm: boolean;
  hasBambooNodes: boolean;
}

const ROD_PALETTES: Record<FishingRodId, RodTierPalette> = {
  basic_wooden: {
    blankColor: 0xc29650,
    blankRoughness: 0.56,
    blankMetalness: 0.04,
    gripColor: 0xa27545,
    gripRoughness: 0.88,
    seatColor: 0xb98e46,
    seatMetalness: 0.78,
    seatRoughness: 0.34,
    guideColor: 0xc69b4e,
    reelBodyColor: 0x6f4a2b,
    reelSpoolColor: 0xb88b47,
    wrapAccentColor: 0x5c361c,
    lineColor: 0xd9d2c2,
    blankLengthScale: 0.96,
    hasSplitGrip: false,
    hasBailArm: false,
    hasBambooNodes: true,
  },
  standard_spinning: {
    blankColor: 0x2c4b52,
    blankRoughness: 0.34,
    blankMetalness: 0.16,
    gripColor: 0x9b7247,
    gripRoughness: 0.85,
    seatColor: 0x242b30,
    seatMetalness: 0.45,
    seatRoughness: 0.38,
    guideColor: 0xc7d0d6,
    reelBodyColor: 0x3b4852,
    reelSpoolColor: 0xc4cdd4,
    wrapAccentColor: 0x4caab8,
    lineColor: 0xdff0f5,
    blankLengthScale: 1.04,
    hasSplitGrip: true,
    hasBailArm: true,
    hasBambooNodes: false,
  },
  advanced_carbon: {
    blankColor: 0x1d2329,
    blankRoughness: 0.28,
    blankMetalness: 0.36,
    gripColor: 0x20252a,
    gripRoughness: 0.86,
    seatColor: 0x5e6973,
    seatMetalness: 0.84,
    seatRoughness: 0.24,
    guideColor: 0x444c54,
    reelBodyColor: 0x232a30,
    reelSpoolColor: 0xd17e45,
    wrapAccentColor: 0xd97d3b,
    lineColor: 0xbfe2ec,
    blankLengthScale: 1.12,
    hasSplitGrip: true,
    hasBailArm: true,
    hasBambooNodes: false,
  },
  premium_ocean: {
    blankColor: 0x183459,
    blankRoughness: 0.22,
    blankMetalness: 0.48,
    gripColor: 0x1b2229,
    gripRoughness: 0.82,
    seatColor: 0xdba948,
    seatMetalness: 0.9,
    seatRoughness: 0.2,
    guideColor: 0xe6bb60,
    reelBodyColor: 0x1f2b3a,
    reelSpoolColor: 0xe3b352,
    wrapAccentColor: 0xf2c863,
    lineColor: 0xeaf4f8,
    blankLengthScale: 1.2,
    hasSplitGrip: true,
    hasBailArm: true,
    hasBambooNodes: false,
  },
};

/**
 * Builds a realistic multi-part 3D fishing rod with:
 * - Sculpted cork/EVA handle + split grip option + butt cap
 * - Machined reel seat & locking hood
 * - Spinning / centerpin reel with spool, coiled line, optional stainless bail wire, and animated crank arm
 * - 6-segment chained tapered blank with live parabolic cantilever curvature under cast/bite/tension
 * - Metal guide frames + ceramic rings along the underside + live guide-threaded fishing line!
 */
export function createRealisticFishingRodRig(textures: TextureBundle): RealisticFishingRodRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  group.name = 'RealisticFishingRod';

  // Shared dynamic PBR materials updated when switching rod tier
  const blankMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc29650,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.45,
    }),
  );
  const gripMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa27545,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.012,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.2,
    }),
  );
  const seatMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb98e46,
      roughness: 0.34,
      metalness: 0.78,
      envMapIntensity: 0.85,
    }),
  );
  const guideMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc69b4e,
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 0.9,
    }),
  );
  const ceramicRingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b1e22,
      roughness: 0.16,
      metalness: 0.35,
    }),
  );
  const reelBodyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6f4a2b,
      roughness: 0.36,
      metalness: 0.6,
      envMapIntensity: 0.75,
    }),
  );
  const reelSpoolMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb88b47,
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 0.9,
    }),
  );
  const wrapMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c361c,
      roughness: 0.58,
      metalness: 0.18,
    }),
  );
  const spoolLineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9d2c2,
      roughness: 0.45,
      metalness: 0.08,
    }),
  );

  // --- 1. ERGONOMIC HANDLE, BUTT CAP & SPLIT GRIP ---
  // Origin (0,0,0) = Right-hand palm grip center
  const buttCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.017, 0.0185, 0.024, 14)), seatMat);
  buttCap.rotation.x = Math.PI / 2;
  buttCap.position.z = 0.2;
  group.add(buttCap);

  const rearGrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0158, 0.0172, 0.125, 14)), gripMat);
  rearGrip.rotation.x = Math.PI / 2;
  rearGrip.position.z = 0.125;
  group.add(rearGrip);

  // Center grip bridge (shrinks slightly for split-grip modern rods)
  const midGripBridge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0154, 0.0158, 0.09, 12)), gripMat);
  midGripBridge.rotation.x = Math.PI / 2;
  midGripBridge.position.z = 0.025;
  group.add(midGripBridge);

  const foreGrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0138, 0.0162, 0.115, 14)), gripMat);
  foreGrip.rotation.x = Math.PI / 2;
  foreGrip.position.z = -0.055;
  group.add(foreGrip);

  // Machined Reel Seat & Threaded Locking Rings
  const reelSeat = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0168, 0.0168, 0.072, 14)), seatMat);
  reelSeat.rotation.x = Math.PI / 2;
  reelSeat.position.z = -0.148;
  group.add(reelSeat);

  for (const rz of [-0.114, -0.182]) {
    const hood = new THREE.Mesh(track(new THREE.TorusGeometry(0.0172, 0.0026, 8, 16)), guideMat);
    hood.position.z = rz;
    group.add(hood);
  }

  // --- 2. SPINNING / CENTERPIN REEL ASSEMBLY ---
  const reelAssembly = new THREE.Group();
  reelAssembly.position.set(0, -0.022, -0.152);
  group.add(reelAssembly);

  // Reel foot stem
  const reelStem = new THREE.Mesh(track(new THREE.BoxGeometry(0.011, 0.036, 0.022)), reelBodyMat);
  reelStem.position.set(0, -0.016, 0);
  reelAssembly.add(reelStem);

  // Sculpted reel gearbox housing
  const reelHousing = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 14, 12)), reelBodyMat);
  reelHousing.scale.set(0.86, 0.92, 1.24);
  reelHousing.position.set(0, -0.038, 0.008);
  reelAssembly.add(reelHousing);

  // Forward spool drum + coiled fishing line
  const spoolGroup = new THREE.Group();
  spoolGroup.position.set(0, -0.038, -0.026);
  reelAssembly.add(spoolGroup);

  const spoolCore = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.023, 0.032, 16)), reelSpoolMat);
  spoolCore.rotation.x = Math.PI / 2;
  spoolGroup.add(spoolCore);

  const coiledLine = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.022, 14)), spoolLineMat);
  coiledLine.rotation.x = Math.PI / 2;
  spoolGroup.add(coiledLine);

  const spoolLipFront = new THREE.Mesh(track(new THREE.TorusGeometry(0.0225, 0.0024, 8, 16)), guideMat);
  spoolLipFront.position.z = -0.016;
  spoolGroup.add(spoolLipFront);

  // Stainless Spinning Bail Arm & Rotor (visible on spinning/carbon/ocean tiers!)
  const bailGroup = new THREE.Group();
  bailGroup.position.set(0, -0.038, -0.014);
  const bailArc = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.028, 0.0018, 6, 16, Math.PI * 1.12)),
    guideMat,
  );
  bailArc.rotation.z = -Math.PI * 0.06;
  bailGroup.add(bailArc);
  const bailRoller = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.004, 0.009, 8)), reelSpoolMat);
  bailRoller.position.set(0.028, 0, -0.008);
  bailGroup.add(bailRoller);
  reelAssembly.add(bailGroup);

  // Rotating Crank Arm + Ergonomic Knob on left side (tracked by Left Hand IK!)
  const reelPivot = new THREE.Group();
  reelPivot.position.set(-0.024, -0.036, 0.004);
  reelAssembly.add(reelPivot);

  const crankBoss = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10)), guideMat);
  crankBoss.rotation.z = Math.PI / 2;
  reelPivot.add(crankBoss);

  const crankArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.0055, 0.038, 0.0075)), guideMat);
  crankArm.position.set(-0.01, 0.017, 0);
  reelPivot.add(crankArm);

  const crankKnob = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0068, 0.0062, 0.022, 10)), gripMat);
  crankKnob.rotation.z = Math.PI / 2;
  crankKnob.position.set(-0.021, 0.034, 0);
  reelPivot.add(crankKnob);

  const reelCrankHandleMarker = new THREE.Object3D();
  reelCrankHandleMarker.position.set(-0.023, 0.034, 0);
  reelPivot.add(reelCrankHandleMarker);

  // --- 3. 6-SEGMENT CHAINED TAPERED BLANK WITH GUIDES & LIVE CURVATURE ---
  const SEGMENT_COUNT = 6;
  const segLenBase = 0.305; // Total blank ~1.83m (+ handle = ~2.05m realistic rod)
  const segPivots: THREE.Group[] = [];
  const guideEyeMarkers: THREE.Object3D[] = [];
  const bambooNodeRings: THREE.Mesh[] = [];

  const blankRoot = new THREE.Group();
  blankRoot.position.set(0, 0, -0.185);
  group.add(blankRoot);

  // Decorative winding check right ahead of reel seat
  const windingCheck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0135, 0.0155, 0.022, 12)), wrapMat);
  windingCheck.rotation.x = Math.PI / 2;
  windingCheck.position.z = -0.01;
  blankRoot.add(windingCheck);

  let parentObj: THREE.Object3D = blankRoot;
  for (let i = 0; i < SEGMENT_COUNT; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0, i === 0 ? 0 : -segLenBase);
    parentObj.add(pivot);
    segPivots.push(pivot);

    const t0 = i / SEGMENT_COUNT;
    const t1 = (i + 1) / SEGMENT_COUNT;
    const rBottom = THREE.MathUtils.lerp(0.0128, 0.0028, Math.pow(t0, 0.85));
    const rTop = THREE.MathUtils.lerp(0.0128, 0.0028, Math.pow(t1, 0.85));

    const segMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(rTop, rBottom, segLenBase + 0.004, 10)),
      blankMat,
    );
    segMesh.rotation.x = Math.PI / 2;
    segMesh.position.z = -segLenBase * 0.5;
    pivot.add(segMesh);

    // Subtle thread wrap collar at each guide mount
    const wrapRing = new THREE.Mesh(
      track(new THREE.CylinderGeometry(rTop + 0.0011, rTop + 0.0012, 0.018, 10)),
      wrapMat,
    );
    wrapRing.rotation.x = Math.PI / 2;
    wrapRing.position.z = -segLenBase * 0.88;
    pivot.add(wrapRing);

    // Bamboo natural raised internode rings (shown only on basic_wooden tier)
    const nodeRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(rBottom + 0.0008, 0.0014, 6, 12)),
      wrapMat,
    );
    nodeRing.position.z = -segLenBase * 0.36;
    pivot.add(nodeRing);
    bambooNodeRings.push(nodeRing);

    // Realistic Standoff Line Guide (twin wire feet + ceramic-lined metallic ring on underside)
    const guideRadius = THREE.MathUtils.lerp(0.0125, 0.0048, t1);
    const guideDrop = THREE.MathUtils.lerp(0.022, 0.0075, t1);
    const guideZ = i === SEGMENT_COUNT - 1 ? -segLenBase : -segLenBase * 0.88;

    const strut = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.0012, 0.0015, guideDrop, 6)),
      guideMat,
    );
    strut.position.set(0, -guideDrop * 0.5 - rTop * 0.6, guideZ + 0.004);
    strut.rotation.x = 0.25;
    pivot.add(strut);

    const outerRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(guideRadius, 0.0015, 6, 14)),
      guideMat,
    );
    outerRing.position.set(0, -guideDrop - rTop * 0.6, guideZ);
    pivot.add(outerRing);

    const innerCeramic = new THREE.Mesh(
      track(new THREE.TorusGeometry(guideRadius * 0.82, 0.001, 6, 12)),
      ceramicRingMat,
    );
    innerCeramic.position.copy(outerRing.position);
    pivot.add(innerCeramic);

    const eyeMarker = new THREE.Object3D();
    eyeMarker.position.copy(outerRing.position);
    pivot.add(eyeMarker);
    guideEyeMarkers.push(eyeMarker);

    parentObj = pivot;
  }

  // Tip-top eye marker
  const rodTipMarker = guideEyeMarkers[guideEyeMarkers.length - 1];

  // Live fishing line running from spool through all 6 guides along the curving rod!
  const internalLinePts = SEGMENT_COUNT + 1;
  const internalLinePos = new Float32Array(internalLinePts * 3);
  const internalLineGeo = track(new THREE.BufferGeometry());
  internalLineGeo.setAttribute('position', new THREE.BufferAttribute(internalLinePos, 3));
  const internalLineMat = track(
    new THREE.LineBasicMaterial({
      color: 0xe6e4dc,
      transparent: true,
      opacity: 0.72,
    }),
  );
  const internalLine = new THREE.Line(internalLineGeo, internalLineMat);
  internalLine.frustumCulled = false;
  group.add(internalLine);

  const spoolExitMarker = new THREE.Object3D();
  spoolExitMarker.position.set(0, -0.038, -0.044);
  reelAssembly.add(spoolExitMarker);

  let currentBend = 0.06;
  let currentSideBend = 0;
  let reelPhase = 0;
  const _tmpWorld = new THREE.Vector3();

  const setRodTier = (rodId: FishingRodId) => {
    const pal = ROD_PALETTES[rodId] ?? ROD_PALETTES.basic_wooden;
    blankMat.color.setHex(pal.blankColor);
    blankMat.roughness = pal.blankRoughness;
    blankMat.metalness = pal.blankMetalness;

    gripMat.color.setHex(pal.gripColor);
    gripMat.roughness = pal.gripRoughness;
    gripMat.map = pal.hasBambooNodes || rodId === 'standard_spinning' ? textures.woodAlbedo : null;
    gripMat.needsUpdate = true;

    seatMat.color.setHex(pal.seatColor);
    seatMat.metalness = pal.seatMetalness;
    seatMat.roughness = pal.seatRoughness;

    guideMat.color.setHex(pal.guideColor);
    reelBodyMat.color.setHex(pal.reelBodyColor);
    reelSpoolMat.color.setHex(pal.reelSpoolColor);
    wrapMat.color.setHex(pal.wrapAccentColor);
    spoolLineMat.color.setHex(pal.lineColor);
    internalLineMat.color.setHex(pal.lineColor);

    // Split grip vs full cork handle
    midGripBridge.scale.set(pal.hasSplitGrip ? 0.62 : 1.0, 1.0, pal.hasSplitGrip ? 0.62 : 1.0);
    bailGroup.visible = pal.hasBailArm;
    for (const node of bambooNodeRings) {
      node.visible = pal.hasBambooNodes;
    }
    blankRoot.scale.set(1, 1, pal.blankLengthScale);
  };

  setRodTier('basic_wooden');

  const update: RealisticFishingRodRig['update'] = ({
    dt,
    time,
    phase,
    castPower,
    lineTension,
    fishDartDir,
    isReeling,
  }) => {
    let targetBend = 0.08;
    let targetSide = 0;

    if (phase === 'charging') {
      // Smooth elastic backswing load while charging cast power!
      targetBend = -0.14 - castPower * 0.34;
    } else if (phase === 'casting') {
      // Whip-forward release snap!
      targetBend = 0.42;
    } else if (phase === 'waiting') {
      targetBend = 0.14 + Math.sin(time * 1.9) * 0.025;
    } else if (phase === 'biting') {
      // Dramatic rhythmic fish tugs bending the tip down!
      targetBend = 0.56 + Math.sin(time * 26) * 0.16;
      targetSide = Math.sin(time * 15) * 0.14;
    } else if (phase === 'reeling') {
      // Dynamic load proportional to live line tension + fish lateral darting!
      targetBend = 0.35 + lineTension * 0.78 + Math.sin(time * 14) * (0.04 + lineTension * 0.05);
      targetSide = fishDartDir * (0.1 + lineTension * 0.24) + Math.sin(time * 11) * 0.04;
      if (isReeling) {
        reelPhase += dt * (9.5 + (1 - lineTension * 0.35) * 4.5);
        reelPivot.rotation.x = reelPhase;
        bailGroup.rotation.z = -reelPhase * 1.4;
      }
    } else if (phase === 'caught') {
      targetBend = 0.22;
    }

    currentBend = THREE.MathUtils.damp(currentBend, targetBend, 12, dt);
    currentSideBend = THREE.MathUtils.damp(currentSideBend, targetSide, 10, dt);

    // Progressive parabolic cantilever distribution: base stays sturdy, tip bends gracefully!
    const weights = [0.06, 0.11, 0.16, 0.21, 0.23, 0.23];
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      segPivots[i].rotation.x = -currentBend * weights[i] * 1.45;
      segPivots[i].rotation.y = currentSideBend * weights[i] * 1.15;
    }

    // Update internal guide-threaded line vertices in rod-local space
    group.updateMatrixWorld(true);
    const posAttr = internalLineGeo.attributes.position as THREE.BufferAttribute;
    spoolExitMarker.getWorldPosition(_tmpWorld);
    group.worldToLocal(_tmpWorld);
    posAttr.setXYZ(0, _tmpWorld.x, _tmpWorld.y, _tmpWorld.z);

    for (let i = 0; i < SEGMENT_COUNT; i++) {
      guideEyeMarkers[i].getWorldPosition(_tmpWorld);
      group.worldToLocal(_tmpWorld);
      posAttr.setXYZ(i + 1, _tmpWorld.x, _tmpWorld.y, _tmpWorld.z);
    }
    posAttr.needsUpdate = true;

    return { reelPhase };
  };

  return {
    group,
    setRodTier,
    getRodTipWorldPos: (out) => {
      rodTipMarker.getWorldPosition(out);
      return out;
    },
    getReelCrankWorldPos: (out) => {
      reelCrankHandleMarker.getWorldPosition(out);
      return out;
    },
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
