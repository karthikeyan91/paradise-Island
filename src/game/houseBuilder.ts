import * as THREE from 'three';
import { HOUSE_CENTER, HOUSE_FLOOR_Y, HOUSE_HALF_D, HOUSE_HALF_W } from './terrainMath';
import type { TextureBundle } from './textures';
import type { HouseStateData } from './types';

export interface WallCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isDoor?: boolean;
}

export interface HouseInteractable {
  id: string;
  type: 'door' | 'lamp' | 'bed' | 'storage' | 'chair' | 'radio';
  label: string;
  mesh: THREE.Object3D;
  worldPos: THREE.Vector3;
}

export interface HouseRig {
  group: THREE.Group;
  colliders: WallCollider[];
  interactables: HouseInteractable[];
  chairSeatPos: THREE.Vector3;
  chairLookDir: THREE.Vector3;
  porchSleepPos: THREE.Vector3;
  radioWorldPos: THREE.Vector3;
  updateState: (state: HouseStateData, dt: number, isNight: boolean, radioPlaying?: boolean) => void;
  dispose: () => void;
}

export function buildCosyWoodenHouse(
  scene: THREE.Scene,
  textures: TextureBundle,
  isSoftwareGl: boolean,
): HouseRig {
  const group = new THREE.Group();
  group.position.set(HOUSE_CENTER.x, HOUSE_FLOOR_Y, HOUSE_CENTER.z);
  scene.add(group);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Materials with varied roughness & warmth
  const wallWoodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.068,
      roughness: 0.87,
      metalness: 0.02,
      envMapIntensity: 0.24,
    }),
  );
  const darkTimberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6b4a2e,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.064,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.22,
    }),
  );
  const warmFloorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdcc2a2,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.056,
      roughness: 0.78,
      metalness: 0.03,
      envMapIntensity: 0.26,
    }),
  );
  const roofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.roofAlbedo,
      bumpMap: textures.roofBump,
      bumpScale: 0.05,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9f1f7,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: isSoftwareGl ? 0.28 : 0.24,
      depthWrite: false,
      clearcoat: 0.9,
    }),
  );
  const ironMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2f3438,
      roughness: 0.35,
      metalness: 0.85,
    }),
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc59a45,
      roughness: 0.28,
      metalness: 0.82,
    }),
  );
  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7e8385,
      bumpMap: textures.rockBump,
      bumpScale: 0.03,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const quiltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.quiltAlbedo,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );
  const linenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf2eadc,
      roughness: 0.86,
      metalness: 0.0,
    }),
  );
  const clayMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa65f41,
      roughness: 0.72,
      metalness: 0.05,
    }),
  );
  const lanternGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffdf9e,
      emissive: 0xffaa44,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    }),
  );
  const porchLanternGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: 0xffa83c,
      emissiveIntensity: 1.3,
      roughness: 0.25,
    }),
  );

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    parent: THREE.Object3D = group,
    castShadow = true,
  ) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const W = HOUSE_HALF_W * 2; // 8.4m
  const D = HOUSE_HALF_D * 2; // 6.8m
  const wallH = 3.25;
  const porchDepth = 2.4;

  // --- 1. Foundation Pilings & Elevated Deck (Interior Floor + Front Porch) ---
  // Interior plank floor (y = 0 at top surface)
  addBox(W + 0.2, 0.22, D + 0.2, 0, -0.11, 0, warmFloorMat);
  // Front porch deck (+Z facing the ocean!)
  addBox(W + 0.2, 0.2, porchDepth, 0, -0.12, HOUSE_HALF_D + porchDepth / 2, wallWoodMat);

  // Foundation timber stilts reaching cleanly into the sand terrace below
  const stiltPositions: [number, number][] = [
    [-HOUSE_HALF_W + 0.25, -HOUSE_HALF_D + 0.25],
    [0, -HOUSE_HALF_D + 0.25],
    [HOUSE_HALF_W - 0.25, -HOUSE_HALF_D + 0.25],
    [-HOUSE_HALF_W + 0.25, HOUSE_HALF_D],
    [HOUSE_HALF_W - 0.25, HOUSE_HALF_D],
    [-HOUSE_HALF_W + 0.25, HOUSE_HALF_D + porchDepth - 0.2],
    [-1.4, HOUSE_HALF_D + porchDepth - 0.2],
    [1.4, HOUSE_HALF_D + porchDepth - 0.2],
    [HOUSE_HALF_W - 0.25, HOUSE_HALF_D + porchDepth - 0.2],
  ];
  for (const [sx, sz] of stiltPositions) {
    addBox(0.26, 1.4, 0.26, sx, -0.82, sz, darkTimberMat);
  }

  // Porch steps leading gently down to the sandy trail (+Z)
  for (let i = 0; i < 3; i++) {
    addBox(2.4, 0.14, 0.45, 0, -0.26 - i * 0.2, HOUSE_HALF_D + porchDepth + 0.22 + i * 0.42, wallWoodMat);
  }

  // Porch posts & wooden railing (leaving wide 2.2m center entrance open)
  const postXs = [-HOUSE_HALF_W + 0.2, -1.25, 1.25, HOUSE_HALF_W - 0.2];
  for (const px of postXs) {
    addBox(0.18, wallH, 0.18, px, wallH / 2, HOUSE_HALF_D + porchDepth - 0.18, darkTimberMat);
  }
  // Porch top rail left & right
  addBox(2.8, 0.1, 0.12, -2.65, 0.95, HOUSE_HALF_D + porchDepth - 0.18, darkTimberMat);
  addBox(2.8, 0.1, 0.12, 2.65, 0.95, HOUSE_HALF_D + porchDepth - 0.18, darkTimberMat);
  // Porch side rails
  addBox(0.12, 0.1, porchDepth - 0.3, -HOUSE_HALF_W + 0.2, 0.95, HOUSE_HALF_D + porchDepth / 2, darkTimberMat);
  addBox(0.12, 0.1, porchDepth - 0.3, HOUSE_HALF_W - 0.2, 0.95, HOUSE_HALF_D + porchDepth / 2, darkTimberMat);
  // Balusters (with subtle hand-built weathered tilt variation & salt-worn patch boards)
  for (let bx = -3.7; bx <= -1.6; bx += 0.42) {
    addBox(0.06, 0.9, 0.06, bx, 0.45, HOUSE_HALF_D + porchDepth - 0.18, wallWoodMat);
    addBox(0.06, 0.9, 0.06, -bx, 0.45, HOUSE_HALF_D + porchDepth - 0.18, wallWoodMat);
  }
  // Subtle physical weathered driftwood repair slats & aged trim patches on exterior walls & porch
  const weatheredPatchMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f7458,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.075,
      roughness: 0.94,
      envMapIntensity: 0.18,
    }),
  );
  const patch1 = addBox(1.15, 0.22, 0.035, -2.95, 0.62, HOUSE_HALF_D + 0.11, weatheredPatchMat);
  patch1.rotation.z = 0.025;
  const patch2 = addBox(0.86, 0.19, 0.035, 3.15, 0.46, HOUSE_HALF_D + 0.11, weatheredPatchMat);
  patch2.rotation.z = -0.02;
  const patch3 = addBox(0.035, 0.24, 1.35, HOUSE_HALF_W + 0.11, 0.78, 1.1, weatheredPatchMat);
  patch3.rotation.x = 0.018;
  const patch4 = addBox(1.3, 0.025, 0.26, -2.1, 0.0, HOUSE_HALF_D + 1.45, weatheredPatchMat);
  patch4.rotation.y = 0.03;

  // --- Vintage Coastal Wooden Patio Radio on Porch Side Table (Right Side of Front Patio) ---
  const patioTableX = 2.45;
  const patioTableZ = HOUSE_HALF_D + 1.05;
  // Side table
  addBox(0.76, 0.06, 0.52, patioTableX, 0.66, patioTableZ, wallWoodMat);
  for (const [lx, lz] of [
    [-0.31, -0.2],
    [0.31, -0.2],
    [-0.31, 0.2],
    [0.31, 0.2],
  ]) {
    addBox(0.06, 0.64, 0.06, patioTableX + lx, 0.32, patioTableZ + lz, darkTimberMat);
  }
  // 3D Retro Wooden Tabletop Radio
  const radioGroup = new THREE.Group();
  radioGroup.position.set(patioTableX, 0.69, patioTableZ);
  radioGroup.rotation.y = -0.32; // Angled welcomingly toward patio center & stairs
  group.add(radioGroup);

  const radioCabinetMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c361e,
      map: textures.woodAlbedo,
      roughness: 0.58,
      metalness: 0.04,
      envMapIntensity: 0.3,
    }),
  );
  const grilleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9c8a5,
      roughness: 0.92,
      envMapIntensity: 0.2,
    }),
  );
  const dialGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4d28b,
      emissive: new THREE.Color(0xffaa38),
      emissiveIntensity: 0.12,
      roughness: 0.3,
    }),
  );
  const antennaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2cbd1,
      roughness: 0.24,
      metalness: 0.88,
    }),
  );

  // Main wooden cabinet body
  addBox(0.42, 0.24, 0.19, 0, 0.12, 0, radioCabinetMat, radioGroup);
  // Speaker woven cloth grille on left front face
  addBox(0.21, 0.16, 0.02, -0.075, 0.12, 0.092, grilleMat, radioGroup, false);
  for (let slat = -2; slat <= 2; slat++) {
    addBox(0.21, 0.012, 0.024, -0.075, 0.12 + slat * 0.032, 0.095, darkTimberMat, radioGroup, false);
  }
  // Backlit warm FM tuning dial window on right front face
  const dialMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.072, 0.02)), dialGlowMat);
  dialMesh.position.set(0.115, 0.155, 0.092);
  radioGroup.add(dialMesh);
  // Red tuning needle
  const dialNeedle = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.008, 0.06, 0.024)),
    track(new THREE.MeshBasicMaterial({ color: 0xd93829 })),
  );
  dialNeedle.position.set(0.115, 0.155, 0.096);
  radioGroup.add(dialNeedle);
  // Two brushed brass rotary knobs (Volume & Tuning)
  const knobGeo = track(new THREE.CylinderGeometry(0.02, 0.022, 0.026, 12));
  knobGeo.rotateX(Math.PI / 2);
  const knob1 = new THREE.Mesh(knobGeo, brassMat);
  knob1.position.set(0.08, 0.07, 0.1);
  const knob2 = new THREE.Mesh(knobGeo, brassMat);
  knob2.position.set(0.15, 0.07, 0.1);
  radioGroup.add(knob1, knob2);
  // Telescoping chrome FM antenna angled toward the island sky
  const antenna = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.007, 0.56, 8)), antennaMat);
  antenna.position.set(0.22, 0.44, -0.05);
  antenna.rotation.z = -0.34;
  radioGroup.add(antenna);
  const antennaTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.011, 8, 8)), antennaMat);
  antennaTip.position.set(0.315, 0.705, -0.05);
  radioGroup.add(antennaTip);

  // --- 2. Timber Walls with Ocean-View Windows & Framed Doorway ---
  const t = 0.22; // wall thickness

  // Helper to build a framed glass window opening
  const addWindowFrame = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY = 0,
  ) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    // Outer frame
    addBox(w + 0.12, 0.1, 0.28, 0, h / 2, 0, darkTimberMat, wg);
    addBox(w + 0.12, 0.1, 0.28, 0, -h / 2, 0, darkTimberMat, wg);
    addBox(0.1, h, 0.28, -w / 2, 0, 0, darkTimberMat, wg);
    addBox(0.1, h, 0.28, w / 2, 0, 0, darkTimberMat, wg);
    // Cross mullions
    addBox(0.05, h - 0.1, 0.08, 0, 0, 0, darkTimberMat, wg);
    addBox(w - 0.1, 0.05, 0.08, 0, 0, 0, darkTimberMat, wg);
    // Glass pane
    const glass = new THREE.Mesh(track(new THREE.PlaneGeometry(w - 0.08, h - 0.08)), glassMat);
    glass.renderOrder = 3;
    wg.add(glass);
    group.add(wg);
  };

  // FRONT WALL (+Z = HOUSE_HALF_D): Center Doorway (x: -0.75..+0.75, h: 2.35) + Two Panoramic Ocean Windows!
  // Door jamb pillars
  addBox(0.16, wallH, 0.28, -0.78, wallH / 2, HOUSE_HALF_D, darkTimberMat);
  addBox(0.16, wallH, 0.28, 0.78, wallH / 2, HOUSE_HALF_D, darkTimberMat);
  // Header above door
  addBox(1.72, wallH - 2.35, t, 0, 2.35 + (wallH - 2.35) / 2, HOUSE_HALF_D, wallWoodMat);
  // Left front window section (x: -4.2 to -0.82) -> window at x = -2.5, w = 1.9, y = 1.65, h = 1.35
  addBox(3.4, 0.98, t, -2.5, 0.49, HOUSE_HALF_D, wallWoodMat);
  addBox(3.4, 0.92, t, -2.5, 2.79, HOUSE_HALF_D, wallWoodMat);
  addBox(0.8, 1.38, t, -3.82, 1.66, HOUSE_HALF_D, wallWoodMat);
  addBox(0.8, 1.38, t, -1.18, 1.66, HOUSE_HALF_D, wallWoodMat);
  addWindowFrame(-2.5, 1.66, HOUSE_HALF_D, 1.84, 1.34, 0);
  // Right front window section (x: +0.82 to +4.2)
  addBox(3.4, 0.98, t, 2.5, 0.49, HOUSE_HALF_D, wallWoodMat);
  addBox(3.4, 0.92, t, 2.5, 2.79, HOUSE_HALF_D, wallWoodMat);
  addBox(0.8, 1.38, t, 3.82, 1.66, HOUSE_HALF_D, wallWoodMat);
  addBox(0.8, 1.38, t, 1.18, 1.66, HOUSE_HALF_D, wallWoodMat);
  addWindowFrame(2.5, 1.66, HOUSE_HALF_D, 1.84, 1.34, 0);

  // BACK WALL (-Z = -HOUSE_HALF_D) with mountain-view window
  addBox(W, 1.05, t, 0, 0.525, -HOUSE_HALF_D, wallWoodMat);
  addBox(W, 0.9, t, 0, 2.8, -HOUSE_HALF_D, wallWoodMat);
  addBox(3.1, 1.35, t, -2.65, 1.7, -HOUSE_HALF_D, wallWoodMat);
  addBox(3.1, 1.35, t, 2.65, 1.7, -HOUSE_HALF_D, wallWoodMat);
  addWindowFrame(0, 1.7, -HOUSE_HALF_D, 2.2, 1.3, 0);

  // LEFT WALL (-X = -HOUSE_HALF_W) with sunset beach window
  addBox(t, 1.0, D, -HOUSE_HALF_W, 0.5, 0, wallWoodMat);
  addBox(t, 0.92, D, -HOUSE_HALF_W, 2.79, 0, wallWoodMat);
  addBox(t, 1.38, 2.45, -HOUSE_HALF_W, 1.66, -2.18, wallWoodMat);
  addBox(t, 1.38, 2.45, -HOUSE_HALF_W, 1.66, 2.18, wallWoodMat);
  addWindowFrame(-HOUSE_HALF_W, 1.66, 0, 1.9, 1.34, Math.PI / 2);

  // RIGHT WALL (+X = +HOUSE_HALF_W) with lagoon window
  addBox(t, 1.0, D, HOUSE_HALF_W, 0.5, 0, wallWoodMat);
  addBox(t, 0.92, D, HOUSE_HALF_W, 2.79, 0, wallWoodMat);
  addBox(t, 1.38, 2.45, HOUSE_HALF_W, 1.66, -2.18, wallWoodMat);
  addBox(t, 1.38, 2.45, HOUSE_HALF_W, 1.66, 2.18, wallWoodMat);
  addWindowFrame(HOUSE_HALF_W, 1.66, 0, 1.9, 1.34, Math.PI / 2);

  // Corner structural timber beams
  for (const cx of [-HOUSE_HALF_W, HOUSE_HALF_W]) {
    for (const cz of [-HOUSE_HALF_D, HOUSE_HALF_D]) {
      addBox(0.28, wallH + 0.1, 0.28, cx, wallH / 2, cz, darkTimberMat);
    }
  }

  // --- 3. Interactive Hinged Wooden Front Door ---
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.7, 0, HOUSE_HALF_D);
  group.add(doorPivot);
  // Door leaf (width 1.4, height 2.32)
  const doorLeaf = addBox(1.38, 2.32, 0.1, 0.7, 1.16, 0, darkTimberMat, doorPivot);
  // Inset vertical planks & upper window pane in door
  addBox(1.12, 0.95, 0.12, 0.7, 0.62, 0, wallWoodMat, doorPivot);
  addBox(0.95, 0.75, 0.04, 0.7, 1.68, 0, glassMat, doorPivot, false);
  // Brass handles both sides
  addBox(0.06, 0.22, 0.18, 1.24, 1.1, 0, brassMat, doorPivot);

  // --- 4. Pitched Tropical Overhang Roof & Exposed Rafters ---
  const roofOverhangX = 0.7;
  const roofLenZ = D + porchDepth + 1.1;
  const roofCenterZ = porchDepth / 2 - 0.05;
  const slopeLen = Math.hypot(HOUSE_HALF_W + roofOverhangX, 2.15);
  const roofAngle = Math.atan2(2.15, HOUSE_HALF_W + roofOverhangX);

  const leftSlope = new THREE.Mesh(track(new THREE.BoxGeometry(slopeLen, 0.18, roofLenZ)), roofMat);
  leftSlope.position.set(-(HOUSE_HALF_W + roofOverhangX) / 2, wallH + 1.05, roofCenterZ);
  leftSlope.rotation.z = roofAngle;
  leftSlope.castShadow = true;
  leftSlope.receiveShadow = true;
  group.add(leftSlope);

  const rightSlope = new THREE.Mesh(track(new THREE.BoxGeometry(slopeLen, 0.18, roofLenZ)), roofMat);
  rightSlope.position.set((HOUSE_HALF_W + roofOverhangX) / 2, wallH + 1.05, roofCenterZ);
  rightSlope.rotation.z = -roofAngle;
  rightSlope.castShadow = true;
  rightSlope.receiveShadow = true;
  group.add(rightSlope);

  // Ridge cap beam
  addBox(0.28, 0.26, roofLenZ + 0.12, 0, wallH + 2.14, roofCenterZ, darkTimberMat);

  // Front & back gable triangles
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-HOUSE_HALF_W, 0);
  gableShape.lineTo(HOUSE_HALF_W, 0);
  gableShape.lineTo(0, 2.08);
  gableShape.closePath();
  const gableGeo = track(new THREE.ExtrudeGeometry(gableShape, { depth: 0.18, bevelEnabled: false }));
  const backGable = new THREE.Mesh(gableGeo, wallWoodMat);
  backGable.position.set(0, wallH, -HOUSE_HALF_D - 0.09);
  group.add(backGable);
  const frontGable = new THREE.Mesh(gableGeo, wallWoodMat);
  frontGable.position.set(0, wallH, HOUSE_HALF_D - 0.09);
  group.add(frontGable);

  // Exposed interior ceiling rafters
  for (let rz = -2.4; rz <= 2.4; rz += 1.6) {
    addBox(W - 0.3, 0.14, 0.14, 0, wallH - 0.04, rz, darkTimberMat);
  }

  // --- 5. Cozy Interior Furnishings ---

  // A. BEDROOM AREA (Back-Left: x = -2.65, z = -1.9)
  const bedGroup = new THREE.Group();
  bedGroup.position.set(-2.65, 0, -1.9);
  group.add(bedGroup);
  // Bed timber frame & legs
  addBox(1.75, 0.22, 2.25, 0, 0.36, 0, darkTimberMat, bedGroup);
  addBox(1.8, 1.08, 0.14, 0, 0.62, -1.1, darkTimberMat, bedGroup); // Headboard
  addBox(1.8, 0.58, 0.12, 0, 0.34, 1.1, darkTimberMat, bedGroup); // Footboard
  // Mattress & Woven Coastal Quilt
  addBox(1.62, 0.24, 2.08, 0, 0.56, 0, linenMat, bedGroup);
  addBox(1.66, 0.18, 1.52, 0, 0.62, 0.26, quiltMat, bedGroup);
  // Two Plump Pillows
  addBox(0.68, 0.16, 0.42, -0.38, 0.75, -0.78, linenMat, bedGroup);
  addBox(0.68, 0.16, 0.42, 0.38, 0.75, -0.78, linenMat, bedGroup);

  // Bedside Nightstand + Warm Interior Oil Lamp (x = -1.25, z = -2.55)
  addBox(0.68, 0.64, 0.58, -1.25, 0.32, -2.55, wallWoodMat);
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-1.25, 0.64, -2.55);
  group.add(lampGroup);
  const lampBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.14, 0.09, 12)), brassMat);
  lampBase.position.y = 0.045;
  lampGroup.add(lampBase);
  const lampShade = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.12, 0.26, 12)), lanternGlassMat);
  lampShade.position.y = 0.22;
  lampGroup.add(lampShade);
  const lampCap = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.08, 12)), brassMat);
  lampCap.position.y = 0.39;
  lampGroup.add(lampCap);

  // Warm Interior Ceiling/Room PointLight (stays within 4-6 light budget!)
  const interiorLight = new THREE.PointLight(0xffb86b, 3.2, 13.5, 1.6);
  interiorLight.position.set(0, 2.65, -0.4);
  group.add(interiorLight);

  // Hanging Front Porch Lantern
  const porchLanternGroup = new THREE.Group();
  porchLanternGroup.position.set(1.25, 2.55, HOUSE_HALF_D + 0.55);
  group.add(porchLanternGroup);
  addBox(0.04, 0.45, 0.04, 0, 0.25, 0, ironMat, porchLanternGroup);
  const porchGlobe = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.1, 0.1, 0.24, 10)),
    porchLanternGlassMat,
  );
  porchLanternGroup.add(porchGlobe);
  const porchLight = new THREE.PointLight(0xffae52, 2.4, 11, 1.7);
  porchLight.position.set(1.25, 2.4, HOUSE_HALF_D + 0.85);
  group.add(porchLight);

  // B. SMALL KITCHEN (Back-Right: x = 2.45, z = -2.45)
  addBox(2.8, 0.88, 0.82, 2.5, 0.44, -2.75, wallWoodMat);
  addBox(2.86, 0.08, 0.88, 2.5, 0.9, -2.75, stoneMat); // Stone countertop
  // Clay water pitcher & cooking bowls
  const pitcher = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.15, 0.34, 12)), clayMat);
  pitcher.position.set(1.7, 1.11, -2.75);
  group.add(pitcher);
  const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.11, 0.12, 12)), clayMat);
  bowl.position.set(2.35, 1.0, -2.72);
  group.add(bowl);
  // Wooden cutting board
  addBox(0.46, 0.04, 0.32, 3.05, 0.96, -2.72, warmFloorMat);
  // Kitchen shelf above counter
  addBox(2.4, 0.08, 0.32, 2.5, 1.85, -3.05, darkTimberMat);
  for (let j = 0; j < 4; j++) {
    const jar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 10)), j % 2 === 0 ? clayMat : glassMat);
    jar.position.set(1.65 + j * 0.52, 1.98, -3.02);
    group.add(jar);
  }

  // C. DINING TABLE & TWO CHAIRS overlooking the Ocean Window (Front-Right: x = 2.35, z = 1.65)
  const tableX = 2.35;
  const tableZ = 1.55;
  addBox(1.55, 0.09, 0.95, tableX, 0.78, tableZ, warmFloorMat);
  for (const lx of [-0.66, 0.66]) {
    for (const lz of [-0.36, 0.36]) {
      addBox(0.08, 0.76, 0.08, tableX + lx, 0.38, tableZ + lz, darkTimberMat);
    }
  }
  // Wooden mug on table
  const mug = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.055, 0.12, 10)), clayMat);
  mug.position.set(tableX - 0.3, 0.88, tableZ + 0.1);
  group.add(mug);

  // Chair 1 (faces ocean window +Z)
  const buildChair = (cx: number, cz: number, rotY: number) => {
    const cg = new THREE.Group();
    cg.position.set(cx, 0, cz);
    cg.rotation.y = rotY;
    addBox(0.5, 0.07, 0.48, 0, 0.46, 0, wallWoodMat, cg);
    addBox(0.5, 0.55, 0.07, 0, 0.74, -0.21, darkTimberMat, cg);
    for (const lx of [-0.2, 0.2]) {
      for (const lz of [-0.19, 0.19]) {
        addBox(0.06, 0.46, 0.06, lx, 0.23, lz, darkTimberMat, cg);
      }
    }
    group.add(cg);
    return cg;
  };
  const oceanChair = buildChair(tableX, tableZ - 0.75, 0);
  buildChair(tableX - 1.05, tableZ, Math.PI / 2);

  // D. STORAGE SHELVES & CHEST (Left Wall: x = -3.65, z = 1.55)
  addBox(0.46, 1.95, 1.5, -3.78, 0.98, 1.75, darkTimberMat);
  for (let sy = 0.45; sy <= 1.65; sy += 0.42) {
    addBox(0.42, 0.06, 1.4, -3.76, sy, 1.75, warmFloorMat);
  }
  // Interactive Wooden Storage Chest
  const chestGroup = new THREE.Group();
  chestGroup.position.set(-2.55, 0, 2.55);
  group.add(chestGroup);
  addBox(1.1, 0.56, 0.62, 0, 0.28, 0, darkTimberMat, chestGroup);
  addBox(1.14, 0.12, 0.66, 0, 0.6, 0, wallWoodMat, chestGroup);
  addBox(0.14, 0.12, 0.08, 0, 0.54, 0.34, brassMat, chestGroup);

  // Woven floor rug in center of cabin (offset y = 0.02 so zero z-fighting!)
  addBox(2.4, 0.02, 1.75, 0.1, 0.02, 0.1, quiltMat, group, false);

  // --- 6. Wall Colliders (in world space, leaving front doorway open when doorOpen) ---
  const hx = HOUSE_CENTER.x;
  const hz = HOUSE_CENTER.z;
  const colliders: WallCollider[] = [
    // Back wall
    { minX: hx - HOUSE_HALF_W - 0.3, maxX: hx + HOUSE_HALF_W + 0.3, minZ: hz - HOUSE_HALF_D - 0.35, maxZ: hz - HOUSE_HALF_D + 0.35 },
    // Left wall
    { minX: hx - HOUSE_HALF_W - 0.35, maxX: hx - HOUSE_HALF_W + 0.35, minZ: hz - HOUSE_HALF_D - 0.3, maxZ: hz + HOUSE_HALF_D + 0.3 },
    // Right wall
    { minX: hx + HOUSE_HALF_W - 0.35, maxX: hx + HOUSE_HALF_W + 0.35, minZ: hz - HOUSE_HALF_D - 0.3, maxZ: hz + HOUSE_HALF_D + 0.3 },
    // Front wall left of doorway
    { minX: hx - HOUSE_HALF_W - 0.3, maxX: hx - 0.72, minZ: hz + HOUSE_HALF_D - 0.3, maxZ: hz + HOUSE_HALF_D + 0.3 },
    // Front wall right of doorway
    { minX: hx + 0.72, maxX: hx + HOUSE_HALF_W + 0.3, minZ: hz + HOUSE_HALF_D - 0.3, maxZ: hz + HOUSE_HALF_D + 0.3 },
    // Front door leaf collider (active only when closed)
    { minX: hx - 0.74, maxX: hx + 0.74, minZ: hz + HOUSE_HALF_D - 0.25, maxZ: hz + HOUSE_HALF_D + 0.25, isDoor: true },
    // Porch railings left & right
    { minX: hx - HOUSE_HALF_W - 0.2, maxX: hx - 1.2, minZ: hz + HOUSE_HALF_D + porchDepth - 0.35, maxZ: hz + HOUSE_HALF_D + porchDepth + 0.2 },
    { minX: hx + 1.2, maxX: hx + HOUSE_HALF_W + 0.2, minZ: hz + HOUSE_HALF_D + porchDepth - 0.35, maxZ: hz + HOUSE_HALF_D + porchDepth + 0.2 },
  ];

  // --- 7. Interactable Handles ---
  const interactables: HouseInteractable[] = [
    {
      id: 'house_door',
      type: 'door',
      label: 'Front Door',
      mesh: doorLeaf,
      worldPos: new THREE.Vector3(hx, HOUSE_FLOOR_Y + 1.2, hz + HOUSE_HALF_D),
    },
    {
      id: 'house_lamp',
      type: 'lamp',
      label: 'Interior Oil Lamp',
      mesh: lampGroup,
      worldPos: new THREE.Vector3(hx - 1.25, HOUSE_FLOOR_Y + 0.9, hz - 2.55),
    },
    {
      id: 'porch_lamp',
      type: 'lamp',
      label: 'Porch Lantern',
      mesh: porchLanternGroup,
      worldPos: new THREE.Vector3(hx + 1.25, HOUSE_FLOOR_Y + 2.35, hz + HOUSE_HALF_D + 0.55),
    },
    {
      id: 'house_bed',
      type: 'bed',
      label: 'Wooden Bed (Rest Until Morning)',
      mesh: bedGroup,
      worldPos: new THREE.Vector3(hx - 2.65, HOUSE_FLOOR_Y + 0.7, hz - 1.9),
    },
    {
      id: 'house_storage',
      type: 'storage',
      label: 'Storage Chest',
      mesh: chestGroup,
      worldPos: new THREE.Vector3(hx - 2.55, HOUSE_FLOOR_Y + 0.5, hz + 2.55),
    },
    {
      id: 'house_chair',
      type: 'chair',
      label: 'Ocean-View Chair',
      mesh: oceanChair,
      worldPos: new THREE.Vector3(hx + tableX, HOUSE_FLOOR_Y + 0.65, hz + tableZ - 0.75),
    },
    {
      id: 'patio_radio',
      type: 'radio',
      label: 'Patio Tamil Radio',
      mesh: radioGroup,
      worldPos: new THREE.Vector3(hx + patioTableX, HOUSE_FLOOR_Y + 0.85, hz + patioTableZ),
    },
  ];

  let currentDoorAngle = 0;

  const updateState = (state: HouseStateData, dt: number, isNight: boolean, radioPlaying = false) => {
    const targetAngle = state.doorOpen ? -Math.PI * 0.58 : 0;
    currentDoorAngle = THREE.MathUtils.damp(currentDoorAngle, targetAngle, 7.5, dt);
    doorPivot.rotation.y = currentDoorAngle;

    const flicker = 0.95 + Math.sin(performance.now() * 0.009) * 0.05;
    const lampBoost = isNight ? 1.35 : 0.75;
    interiorLight.intensity = state.interiorLampOn ? 3.2 * lampBoost * flicker : 0;
    lanternGlassMat.emissiveIntensity = state.interiorLampOn ? 1.5 : 0.05;

    porchLight.intensity = state.porchLampOn ? 2.6 * lampBoost * flicker : 0;
    porchLanternGlassMat.emissiveIntensity = state.porchLampOn ? 1.4 : 0.05;

    // Warm backlit tuning dial glow & gentle pulse when live Tamil songs are playing on the patio radio!
    dialGlowMat.emissiveIntensity = radioPlaying
      ? 1.35 + Math.sin(performance.now() * 0.008) * 0.22
      : 0.08;
    dialNeedle.position.x = radioPlaying
      ? 0.115 + Math.sin(performance.now() * 0.0012) * 0.025
      : 0.085;
  };

  return {
    group,
    colliders,
    interactables,
    chairSeatPos: new THREE.Vector3(hx + tableX, HOUSE_FLOOR_Y + 1.22, hz + tableZ - 0.72),
    chairLookDir: new THREE.Vector3(0, -0.05, 1).normalize(),
    porchSleepPos: new THREE.Vector3(hx - 2.4, HOUSE_FLOOR_Y, hz + HOUSE_HALF_D + 1.2),
    radioWorldPos: new THREE.Vector3(hx + patioTableX, HOUSE_FLOOR_Y + 0.85, hz + patioTableZ),
    updateState,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
