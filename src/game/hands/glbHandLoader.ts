import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { FingerBoneChain, FingerName, HandBoneRig, HandSide } from './handTypes';

/** Local rigged human hand GLB downloaded from reference asset 1fda09d0-bcdd-4696-a555-aff3022443ea */
export const HAND_GLB_MODEL_URL = '/models/human_hand_rig.glb';

/** Scale multiplier applied to the life-size (22cm) GLB hand for crisp first-person camera presence */
export const HAND_GLB_SCALE = 1.06;

/** Exact wrist translation Y inside human_hand_rig.glb (mixamorig:RightHand relative to RightForeArm) */
export const HAND_GLB_WRIST_Y = 0.035;

/** Exact palmar crease center inside mixamorig:RightHand local bone space (+Y along palm, -Z palmar) */
export const HAND_GLB_PALM_SOCKET_BONE_POS: [number, number, number] = [0.0, 0.056, -0.022];

/** Core Mixamo + volume-deformer bones required to drive full 5-finger articulation on human_hand_rig.glb */
export const REQUIRED_GLB_HAND_BONES = [
  'mixamorig:RightForeArm',
  'mixamorig:RightHand',
  'mixamorig:RightHandThumb1',
  'mixamorig:RightHandThumb2',
  'mixamorig:RightHandThumb3',
  'mixamorig:RightHandIndexMetacarpal',
  'mixamorig:RightHandIndex1',
  'mixamorig:RightHandIndex2',
  'mixamorig:RightHandIndex3',
  'mixamorig:RightHandMiddleMetacarpal',
  'mixamorig:RightHandMiddle1',
  'mixamorig:RightHandMiddle2',
  'mixamorig:RightHandMiddle3',
  'mixamorig:RightHandRingMetacarpal',
  'mixamorig:RightHandRing1',
  'mixamorig:RightHandRing2',
  'mixamorig:RightHandRing3',
  'mixamorig:RightHandPinkyMetacarpal',
  'mixamorig:RightHandPinky1',
  'mixamorig:RightHandPinky2',
  'mixamorig:RightHandPinky3',
  'DEF_Thumb_MCP_volume',
  'DEF_Thumb_IP_volume',
  'DEF_Index_PIP_volume',
  'DEF_Index_DIP_volume',
  'DEF_Middle_PIP_volume',
  'DEF_Middle_DIP_volume',
  'DEF_Ring_PIP_volume',
  'DEF_Ring_DIP_volume',
  'DEF_Pinky_PIP_volume',
  'DEF_Pinky_DIP_volume',
] as const;

/** All 6 SkinnedMeshes (skin + 5 anatomical fingernails) expected in human_hand_rig.glb */
export const REQUIRED_GLB_SKINNED_MESHES = [
  'hand_skin',
  'nail_thumb_r',
  'nail_index_r',
  'nail_middle_r',
  'nail_ring_r',
  'nail_little_r',
] as const;

export interface GlbBoneValidationResult {
  valid: boolean;
  missingBones: string[];
}

/**
 * Three.js GLTFLoader calls PropertyBinding.sanitizeNodeName() which strips ':' from Mixamo bone names
 * (e.g. `mixamorig:RightHand` -> `mixamorigRightHand`). Normalizing removes colons so lookups match
 * both raw glTF JSON and runtime Three.js Bone names cleanly.
 */
export function normalizeGlbBoneName(name: string): string {
  return name.replace(/:/g, '');
}

/**
 * Pure validator checking that a loaded GLB hand skeleton provides every required finger & volume bone.
 */
export function validateGlbBoneInventory(boneNames: Iterable<string>): GlbBoneValidationResult {
  const present = new Set<string>();
  for (const name of boneNames) {
    present.add(normalizeGlbBoneName(name));
  }
  const missingBones: string[] = [];
  for (const name of REQUIRED_GLB_HAND_BONES) {
    if (!present.has(normalizeGlbBoneName(name))) {
      missingBones.push(name);
    }
  }
  return { valid: missingBones.length === 0, missingBones };
}

// Pre-allocated basis alignment quaternions: Rx(-90 deg) maps GLB (+Y fingers, +Z dorsal, -Z palm) -> Aligned (-Z fingers, +Y dorsal, -Y palm)
const _qAlign = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const _qAlignInv = _qAlign.clone().invert();

/**
 * Converts a wrist delta quaternion authored in Aligned First-Person Hand Space
 * (-Z forward, +Y dorsal/up, +X right) into local `mixamorig:RightHand` bone space
 * (+Y forward, +Z dorsal, -Z palm), accounting for X-mirror reflection on the Left Hand rig.
 *
 * Algebraic derivation:
 *   Right hand: q_bone = Q_align^-1 * q_aligned * Q_align
 *   Mirrored left hand (scale.x = -1): M * q_bone * M^-1 negates (qy, qz), preserving qx and qw.
 */
export function convertAlignedWristDeltaToGlbBone(
  alignedDelta: THREE.Quaternion,
  isMirroredLeft: boolean,
  out: THREE.Quaternion,
): THREE.Quaternion {
  out.copy(_qAlignInv).multiply(alignedDelta).multiply(_qAlign);
  if (isMirroredLeft) {
    out.set(out.x, -out.y, -out.z, out.w);
  }
  return out;
}

function createWovenLinenTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#736350';
  ctx.fillRect(0, 0, 128, 128);
  // Subtle woven linen warp & weft slub threads
  for (let y = 0; y < 128; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(48, 39, 30, 0.22)' : 'rgba(155, 138, 114, 0.16)';
    ctx.fillRect(0, y, 128, 1);
  }
  for (let x = 0; x < 128; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? 'rgba(42, 34, 26, 0.18)' : 'rgba(165, 148, 122, 0.14)';
    ctx.fillRect(x, 0, 1, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 5);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a subtle rolled island-linen shirt cuff attached to `mixamorig:RightForeArm`
 * behind Y = 0.008m so the wrist never appears cut off at the bottom of the first-person viewport.
 * All visible skin, wrist creases, knuckles, and nails come 100% from the rigged GLB hand asset.
 */
function createForearmSleeveCuff(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'ForearmLinenSleeve';

  const linenTex = createWovenLinenTexture();
  // Natural woven island linen sleeve (warm weathered khaki-olive)
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: linenTex,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.14,
    side: THREE.DoubleSide,
  });
  const cuffTrimMat = new THREE.MeshStandardMaterial({
    color: 0x615242,
    map: linenTex,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.12,
    side: THREE.DoubleSide,
  });

  // GLB wrist cross-section at Y=0..0.008 is X: [-0.025, 0.025], Z: [-0.018, 0.0155]
  // Start cuff slightly overlapping Y = 0.004 and extend smoothly back toward elbow (Y = -0.26)
  const sleeveGeo = new THREE.CylinderGeometry(0.0272, 0.0385, 0.265, 18, 4, true);
  sleeveGeo.scale(1.0, 1.0, 0.78);
  sleeveGeo.translate(0, -0.128, -0.0012);
  const sleeveMesh = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeveMesh.castShadow = false;
  sleeveMesh.receiveShadow = true;
  sleeveMesh.frustumCulled = false;
  group.add(sleeveMesh);

  // Slim folded hem band at the distal wrist edge
  const cuffGeo = new THREE.TorusGeometry(0.0276, 0.0031, 8, 22);
  cuffGeo.rotateX(Math.PI / 2);
  cuffGeo.scale(1.0, 1.0, 0.78);
  cuffGeo.translate(0, 0.0025, -0.0012);
  const cuffMesh = new THREE.Mesh(cuffGeo, cuffTrimMat);
  cuffMesh.castShadow = false;
  cuffMesh.receiveShadow = true;
  cuffMesh.frustumCulled = false;
  group.add(cuffMesh);

  return {
    group,
    dispose: () => {
      sleeveGeo.dispose();
      cuffGeo.dispose();
      sleeveMat.dispose();
      cuffTrimMat.dispose();
      linenTex?.dispose();
    },
  };
}

function buildHandRigFromClonedScene(
  sourceScene: THREE.Object3D,
  side: HandSide,
): HandBoneRig {
  const isMirroredLeft = side === -1;
  const clonedScene = SkeletonUtils.clone(sourceScene);
  clonedScene.name = isMirroredLeft ? 'GlbLeftHandScene' : 'GlbRightHandScene';

  // Index all bones & skinned meshes inside this independent skeleton instance
  const boneMap = new Map<string, THREE.Bone>();
  const meshMap = new Map<string, THREE.SkinnedMesh>();
  const allSkinnedMeshes: THREE.SkinnedMesh[] = [];
  const ownedMaterials: THREE.Material[] = [];

  clonedScene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      boneMap.set(normalizeGlbBoneName(obj.name), obj as THREE.Bone);
    }
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      meshMap.set(sm.name, sm);
      allSkinnedMeshes.push(sm);

      // Prevent view-frustum culling glitches when close to the first-person camera
      sm.frustumCulled = false;
      sm.castShadow = false;
      sm.receiveShadow = true;

      // Clone materials per hand rig so Left & Right can be disposed & tuned independently
      // while preserving 100% of the GLB's embedded fine-pore texture, normal map, & keratin clearcoat nails!
      const configureMaterial = (mat: THREE.Material): THREE.Material => {
        const matClone = mat.clone();
        ownedMaterials.push(matClone);
        if (matClone instanceof THREE.MeshStandardMaterial) {
          // Ensure double-sided rendering (critical for X-mirrored left hand winding & close camera views)
          matClone.side = THREE.DoubleSide;
          const isNail = sm.name.startsWith('nail_') || matClone.name.toLowerCase().includes('nail');
          if (isNail) {
            // Preserve the GLB's exact translucent rosy keratin, lunula, and ivory free-edge colors
            matClone.envMapIntensity = 0.45;
            matClone.roughness = Math.max(0.32, matClone.roughness);
          } else {
            // The GLB's embedded hand_skin PNG is a fine-pore detail/normal image with neutral white factor;
            // apply natural warm sun-kissed human skin albedo & satin-matte micro-roughness so skin matches the rosy nails!
            matClone.color.setHex(0xd49872);
            matClone.roughness = 0.68;
            matClone.metalness = 0.0;
            matClone.envMapIntensity = 0.2;
            if (matClone.normalScale) {
              matClone.normalScale.set(0.55, 0.55);
            }
          }
          matClone.needsUpdate = true;
        }
        return matClone;
      };

      if (Array.isArray(sm.material)) {
        sm.material = sm.material.map(configureMaterial);
      } else if (sm.material) {
        sm.material = configureMaterial(sm.material);
      }
    }
  });

  // Validate bone & mesh inventory explicitly — never silently proceed with a broken skeleton
  const validation = validateGlbBoneInventory(boneMap.keys());
  if (!validation.valid) {
    throw new Error(
      `GLB hand rig (${isMirroredLeft ? 'Left' : 'Right'}) is missing required bones: ${validation.missingBones.join(', ')}`,
    );
  }
  const primaryMesh = meshMap.get('hand_skin') ?? allSkinnedMeshes[0];
  if (!primaryMesh || !primaryMesh.skeleton) {
    throw new Error(
      `GLB hand rig (${isMirroredLeft ? 'Left' : 'Right'}) does not contain a valid SkinnedMesh ('hand_skin').`,
    );
  }

  const getBone = (name: string): THREE.Bone => {
    const b = boneMap.get(normalizeGlbBoneName(name));
    if (!b) throw new Error(`Missing required GLB bone: ${name}`);
    return b;
  };

  const forearmBone = getBone('mixamorig:RightForeArm');
  const wristBone = getBone('mixamorig:RightHand');

  const buildChain = (
    mcpName: string,
    pipName: string,
    dipName: string,
    pipVolName: string,
    dipVolName: string,
    metacarpalName?: string,
  ): FingerBoneChain => {
    const mcp = getBone(mcpName);
    const pip = getBone(pipName);
    const dip = getBone(dipName);
    const pipVolume = boneMap.get(normalizeGlbBoneName(pipVolName));
    const dipVolume = boneMap.get(normalizeGlbBoneName(dipVolName));
    const metacarpal = metacarpalName ? boneMap.get(normalizeGlbBoneName(metacarpalName)) : undefined;
    return {
      metacarpal,
      restMetacarpal: metacarpal?.quaternion.clone(),
      mcp,
      pip,
      dip,
      restMcp: mcp.quaternion.clone(),
      restPip: pip.quaternion.clone(),
      restDip: dip.quaternion.clone(),
      pipVolume,
      restPipVolume: pipVolume?.quaternion.clone(),
      dipVolume,
      restDipVolume: dipVolume?.quaternion.clone(),
    };
  };

  const fingers: Record<FingerName, FingerBoneChain> = {
    thumb: buildChain(
      'mixamorig:RightHandThumb1',
      'mixamorig:RightHandThumb2',
      'mixamorig:RightHandThumb3',
      'DEF_Thumb_MCP_volume',
      'DEF_Thumb_IP_volume',
    ),
    index: buildChain(
      'mixamorig:RightHandIndex1',
      'mixamorig:RightHandIndex2',
      'mixamorig:RightHandIndex3',
      'DEF_Index_PIP_volume',
      'DEF_Index_DIP_volume',
      'mixamorig:RightHandIndexMetacarpal',
    ),
    middle: buildChain(
      'mixamorig:RightHandMiddle1',
      'mixamorig:RightHandMiddle2',
      'mixamorig:RightHandMiddle3',
      'DEF_Middle_PIP_volume',
      'DEF_Middle_DIP_volume',
      'mixamorig:RightHandMiddleMetacarpal',
    ),
    ring: buildChain(
      'mixamorig:RightHandRing1',
      'mixamorig:RightHandRing2',
      'mixamorig:RightHandRing3',
      'DEF_Ring_PIP_volume',
      'DEF_Ring_DIP_volume',
      'mixamorig:RightHandRingMetacarpal',
    ),
    pinky: buildChain(
      'mixamorig:RightHandPinky1',
      'mixamorig:RightHandPinky2',
      'mixamorig:RightHandPinky3',
      'DEF_Pinky_PIP_volume',
      'DEF_Pinky_DIP_volume',
      'mixamorig:RightHandPinkyMetacarpal',
    ),
  };

  // Attach rolled linen sleeve cuff to forearm so the proximal wrist never looks abruptly cut off
  const sleeve = createForearmSleeveCuff();
  forearmBone.add(sleeve.group);

  // Create aligned GripSocket directly under mixamorig:RightHand at the anatomical palmar crease!
  // Rotating gripSocket by +90 deg X cancels alignGroup's -90 deg X so attached tools use exact aligned axes:
  //   -Z = forward along fingers, +Y = dorsal (up), -Y = palmar (down), -X = thumb (right hand) / +X = thumb (left hand)
  // On the mirrored Left Hand, setting scale.x = -1 on gripSocket restores positive determinant (+1) for left-hand tools!
  const gripSocket = new THREE.Bone();
  gripSocket.name = isMirroredLeft ? 'LeftPalmGripSocket' : 'RightPalmGripSocket';
  gripSocket.position.set(...HAND_GLB_PALM_SOCKET_BONE_POS);
  gripSocket.rotation.set(Math.PI / 2, 0, 0);
  if (isMirroredLeft) {
    gripSocket.scale.set(-1, 1, 1);
  }
  wristBone.add(gripSocket);

  // Align GLB hand (+Y fingers, +Z dorsal, -Z palm, -X thumb) -> First-Person Hand Space (-Z fingers, +Y dorsal, -Y palm)
  // Mirroring X on the Left Hand flips thumb cleanly to +X (medial/right side of left hand) and pinky to -X (lateral/left side)!
  const root = new THREE.Group();
  root.name = isMirroredLeft ? 'LeftHandRigRoot' : 'RightHandRigRoot';

  const alignGroup = new THREE.Group();
  alignGroup.name = isMirroredLeft ? 'LeftHandAlignment' : 'RightHandAlignment';
  alignGroup.rotation.x = -Math.PI / 2;
  alignGroup.scale.set(
    isMirroredLeft ? -HAND_GLB_SCALE : HAND_GLB_SCALE,
    HAND_GLB_SCALE,
    HAND_GLB_SCALE,
  );
  // Shift along +Z by wrist offset so mixamorig:RightHand wrist pivot sits directly at root local (0, 0, 0)
  alignGroup.position.set(0, 0, HAND_GLB_WRIST_Y * HAND_GLB_SCALE);
  alignGroup.add(clonedScene);
  root.add(alignGroup);

  // Compute exact aligned-space gripSocket offset for two-hand tracking:
  // GLB bone (0, +0.056, -0.022) under Rx(-90 deg) & scale 1.06 -> (0, -0.022*1.06, -0.056*1.06)
  const gripSocketLocalOffset: [number, number, number] = [
    (isMirroredLeft ? -1 : 1) * HAND_GLB_PALM_SOCKET_BONE_POS[0] * HAND_GLB_SCALE,
    HAND_GLB_PALM_SOCKET_BONE_POS[2] * HAND_GLB_SCALE,
    -HAND_GLB_PALM_SOCKET_BONE_POS[1] * HAND_GLB_SCALE,
  ];

  return {
    side,
    root,
    skinnedMesh: primaryMesh,
    allSkinnedMeshes,
    skeleton: primaryMesh.skeleton,
    forearmBone,
    wristBone,
    palmBone: wristBone,
    gripSocket,
    restWrist: wristBone.quaternion.clone(),
    isGlbRig: true,
    isMirroredLeft,
    gripSocketLocalOffset,
    fingers,
    dispose: () => {
      forearmBone.remove(sleeve.group);
      wristBone.remove(gripSocket);
      sleeve.dispose();
      ownedMaterials.forEach((m) => m.dispose());
    },
  };
}

export interface LoadedGlbHandPair {
  leftHand: HandBoneRig;
  rightHand: HandBoneRig;
  /** Disposes shared GLB geometries/textures plus both independent hand rigs */
  dispose: () => void;
}

/**
 * Loads the rigged human hand GLB via Three.js GLTFLoader, verifies its skeleton & meshes,
 * and constructs two anatomically distinct, independently rigged Left & Right human hand rigs.
 *
 * Never silently generates primitive fallback geometry: throws a descriptive Error on failure.
 */
export async function loadGlbHandRigs(
  modelUrl = HAND_GLB_MODEL_URL,
): Promise<LoadedGlbHandPair> {
  const loader = new GLTFLoader();
  let gltf;
  try {
    gltf = await loader.loadAsync(modelUrl);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to load rigged human hand GLB from '${modelUrl}': ${detail}`);
  }

  if (!gltf?.scene) {
    throw new Error(`Loaded GLB from '${modelUrl}' did not contain a valid scene graph.`);
  }

  // Verify skinned meshes before cloning (in glTF, multi-material meshes like nail_*_r become a Group containing SkinnedMesh primitives nail_*_r_1..N)
  const foundSkinnedMeshOrGroupNames = new Set<string>();
  const sharedGeometries = new Set<THREE.BufferGeometry>();
  const sharedTextures = new Set<THREE.Texture>();
  gltf.scene.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      foundSkinnedMeshOrGroupNames.add(sm.name);
      if (sm.parent?.name) {
        foundSkinnedMeshOrGroupNames.add(sm.parent.name);
      }
      if (sm.geometry) sharedGeometries.add(sm.geometry);
      const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          if (m.map) sharedTextures.add(m.map);
          if (m.normalMap) sharedTextures.add(m.normalMap);
          if (m.roughnessMap) sharedTextures.add(m.roughnessMap);
          if (m.metalnessMap) sharedTextures.add(m.metalnessMap);
          if (m.aoMap) sharedTextures.add(m.aoMap);
        }
      }
    }
  });

  const missingMeshes = REQUIRED_GLB_SKINNED_MESHES.filter(
    (n) => !foundSkinnedMeshOrGroupNames.has(n),
  );
  if (missingMeshes.length > 0) {
    throw new Error(
      `Loaded GLB '${modelUrl}' is missing expected skinned hand meshes: ${missingMeshes.join(', ')}`,
    );
  }

  const leftHand = buildHandRigFromClonedScene(gltf.scene, -1);
  const rightHand = buildHandRigFromClonedScene(gltf.scene, 1);

  return {
    leftHand,
    rightHand,
    dispose: () => {
      leftHand.dispose();
      rightHand.dispose();
      sharedGeometries.forEach((g) => g.dispose());
      sharedTextures.forEach((t) => t.dispose());
    },
  };
}
