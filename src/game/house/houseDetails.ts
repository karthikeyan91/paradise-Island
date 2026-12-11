import * as THREE from 'three';
import { HOUSE_ARCH } from './houseArchitecture';

export interface HouseMaterialPalette {
  cedarWall: THREE.MeshStandardMaterial;
  cedarInterior: THREE.MeshStandardMaterial;
  teakTimber: THREE.MeshStandardMaterial;
  shutterWood: THREE.MeshStandardMaterial;
  floorWood: THREE.MeshStandardMaterial;
  porchDeckWood: THREE.MeshStandardMaterial;
  thatch: THREE.MeshStandardMaterial;
  thatchUnder: THREE.MeshStandardMaterial;
  bamboo: THREE.MeshStandardMaterial;
  rattanTie: THREE.MeshStandardMaterial;
  coralStone: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  iron: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  quilt: THREE.MeshStandardMaterial;
  linen: THREE.MeshStandardMaterial;
  wovenMat: THREE.MeshStandardMaterial;
  clay: THREE.MeshStandardMaterial;
  interiorLampGlass: THREE.MeshStandardMaterial;
  porchLampGlass: THREE.MeshStandardMaterial;
  radioCabinet: THREE.MeshStandardMaterial;
  radioGrille: THREE.MeshStandardMaterial;
  radioDialGlow: THREE.MeshStandardMaterial;
  radioChrome: THREE.MeshStandardMaterial;
}

export type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

export function addTrackedBox(
  track: TrackFn,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  parent: THREE.Object3D,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

/**
 * Builds a custom sculpted 3D palm-thatch bundle geometry (normalized to ~1x1x1 before instancing):
 * - X axis: down-slope length (-0.5 at upper tied end -> +0.5 at lower drooping fringed tip)
 * - Y axis: bundle depth/thickness (thick crown with natural arched crest and drooping eaves)
 * - Z axis: bundle width along ridge with slightly organic notched front fringe
 */
export function createThatchBundleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, 1, 1, 4, 2, 5);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i); // -0.5 (top) .. +0.5 (bottom eave tip)
    let y = pos.getY(i); // -0.5 .. +0.5
    let z = pos.getZ(i); // -0.5 .. +0.5

    const downT = x + 0.5; // 0 at top tie, 1 at bottom tip

    // Natural gravity arch: rises slightly in the middle, droops subtly toward the hanging fringe tip
    const archY = Math.sin(downT * Math.PI) * 0.14 - downT * downT * 0.18;

    // Bundle thickens into a lush overlapping lip near 0.72 down-slope, then tapers at extreme frond tip
    const thicknessProfile = downT < 0.78 ? 0.78 + downT * 0.45 : 1.13 - (downT - 0.78) * 1.45;
    y = y * Math.max(0.32, thicknessProfile) + archY;

    // Gentle dome across Z so adjacent bundles visibly separate into rounded palm sheaves
    const zCrown = (1 - Math.pow(z * 2, 2)) * 0.16;
    if (y > 0) y += zCrown;

    // Irregular ragged palm-frond tips along the lower edge (x > 0.3)
    if (x > 0.3) {
      const serration =
        Math.sin((z + 0.5) * Math.PI * 5.0) * 0.055 +
        Math.cos((z + 0.5) * Math.PI * 3.0) * 0.035;
      x += serration * ((x - 0.3) / 0.2);
    }

    // Slight splay outward in Z toward lower tip like bundled fronds
    z *= 0.94 + downT * 0.12;

    pos.setXYZ(i, x, y, z);

    // Orient UVs so thatch fiber striations run cleanly along the down-slope X axis
    uv.setXY(i, (z + 0.5) * 0.85, downT * 1.1);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a deeply recessed tropical timber window complete with:
 * - Outer molded casing & projecting sloped window sill with drip lip
 * - Heavy top header lintel with subtle corbel blocks
 * - Recessed inner reveal frame & beveled divided-light wooden muntins
 * - Low-roughness reflective glass pane
 * - Pair of hinged louvered wooden tropical shutters on forged iron hinges
 */
export function buildShutteredWindow(
  track: TrackFn,
  mats: HouseMaterialPalette,
  parent: THREE.Object3D,
  opts: {
    x: number;
    y: number;
    z: number;
    width: number;
    height: number;
    rotY?: number;
    outwardSign?: 1 | -1; // +1 means +Z local is exterior
    shutterSpread?: number; // slight per-window organic variation
  },
): THREE.Group {
  const { x, y, z, width: w, height: h, rotY = 0, outwardSign = 1, shutterSpread = 0 } = opts;
  const wg = new THREE.Group();
  wg.position.set(x, y, z);
  wg.rotation.y = rotY;
  parent.add(wg);

  const depth = HOUSE_ARCH.wallThickness + 0.08; // 0.32m protruding slightly past wall faces
  const jambT = 0.095;

  // 1. Structural jamb box (full wall depth)
  addTrackedBox(track, w + 0.16, jambT, depth, 0, h / 2 + jambT * 0.2, 0, mats.teakTimber, wg);
  addTrackedBox(track, jambT, h + 0.04, depth, -w / 2 - jambT * 0.2, 0, 0, mats.teakTimber, wg);
  addTrackedBox(track, jambT, h + 0.04, depth, w / 2 + jambT * 0.2, 0, 0, mats.teakTimber, wg);

  // Projecting weathered sill with slight exterior overhang & under-sill apron molding
  const sill = addTrackedBox(
    track,
    w + 0.28,
    0.09,
    depth + 0.14,
    0,
    -h / 2 - 0.025,
    outwardSign * 0.045,
    mats.teakTimber,
    wg,
  );
  sill.rotation.x = outwardSign * 0.05;
  addTrackedBox(track, w + 0.14, 0.08, 0.045, 0, -h / 2 - 0.1, outwardSign * (depth * 0.5 - 0.01), mats.teakTimber, wg);

  // Heavy top header hood trim + decorative corbel brackets on exterior
  addTrackedBox(
    track,
    w + 0.32,
    0.11,
    0.12,
    0,
    h / 2 + 0.1,
    outwardSign * (depth * 0.5 + 0.02),
    mats.teakTimber,
    wg,
  );
  for (const sx of [-1, 1]) {
    addTrackedBox(
      track,
      0.08,
      0.16,
      0.09,
      sx * (w / 2 + 0.06),
      h / 2 - 0.02,
      outwardSign * (depth * 0.5 + 0.01),
      mats.teakTimber,
      wg,
    );
  }

  // 2. Recessed wooden sash frame & divided-light cross muntins
  const sashW = w - 0.06;
  const sashH = h - 0.06;
  addTrackedBox(track, sashW, 0.065, 0.075, 0, sashH / 2 - 0.02, 0, mats.shutterWood, wg, false);
  addTrackedBox(track, sashW, 0.065, 0.075, 0, -sashH / 2 + 0.02, 0, mats.shutterWood, wg, false);
  addTrackedBox(track, 0.065, sashH, 0.075, -sashW / 2 + 0.02, 0, 0, mats.shutterWood, wg, false);
  addTrackedBox(track, 0.065, sashH, 0.075, sashW / 2 - 0.02, 0, 0, mats.shutterWood, wg, false);
  // Central vertical & horizontal muntin bars
  addTrackedBox(track, 0.048, sashH - 0.06, 0.065, 0, 0, 0, mats.shutterWood, wg, false);
  addTrackedBox(track, sashW - 0.06, 0.048, 0.065, 0, 0.05, 0, mats.shutterWood, wg, false);

  // 3. Reflective double-sided glass pane
  const glass = new THREE.Mesh(track(new THREE.PlaneGeometry(sashW - 0.08, sashH - 0.08)), mats.glass);
  glass.renderOrder = 3;
  wg.add(glass);

  // 4. Exterior Hinged Louvered Tropical Shutters (left & right, naturally latched open!)
  const shutterW = w * 0.46;
  const shutterH = h - 0.04;
  const shutterD = 0.042;
  const louverCount = 7;

  for (const side of [-1, 1] as const) {
    const hingePivot = new THREE.Group();
    hingePivot.position.set(
      side * (w / 2 + 0.06),
      0,
      outwardSign * (depth * 0.5 + 0.015),
    );
    // Open outward against the clapboard siding (~156..166 deg open, with natural slight asymmetry)
    const openAngle = Math.PI * (0.86 + shutterSpread * 0.03 * side);
    hingePivot.rotation.y = outwardSign > 0 ? side * openAngle : -side * openAngle;
    wg.add(hingePivot);

    // Forged iron strap hinges
    for (const hy of [-shutterH * 0.34, shutterH * 0.34]) {
      addTrackedBox(track, 0.14, 0.036, 0.052, -side * 0.05, hy, 0, mats.iron, hingePivot, false);
    }

    // Shutter outer stiles & rails (centered along -side direction from hinge)
    const cx = -side * (shutterW * 0.5 + 0.015);
    addTrackedBox(track, 0.055, shutterH, shutterD, cx - shutterW * 0.5 + 0.028, 0, 0, mats.shutterWood, hingePivot);
    addTrackedBox(track, 0.055, shutterH, shutterD, cx + shutterW * 0.5 - 0.028, 0, 0, mats.shutterWood, hingePivot);
    addTrackedBox(track, shutterW, 0.07, shutterD, cx, shutterH * 0.5 - 0.035, 0, mats.shutterWood, hingePivot);
    addTrackedBox(track, shutterW, 0.07, shutterD, cx, -shutterH * 0.5 + 0.035, 0, mats.shutterWood, hingePivot);
    addTrackedBox(track, shutterW - 0.08, 0.055, shutterD, cx, 0, 0, mats.shutterWood, hingePivot);

    // Angled tropical airflow louver slats
    const innerH = shutterH - 0.2;
    for (let li = 0; li < louverCount; li++) {
      const ly = -innerH * 0.45 + (li / (louverCount - 1)) * innerH * 0.9;
      if (Math.abs(ly) < 0.045) continue; // skip middle rail
      const slat = addTrackedBox(
        track,
        shutterW - 0.11,
        0.024,
        0.048,
        cx,
        ly,
        0,
        mats.cedarWall,
        hingePivot,
        false,
      );
      slat.rotation.x = 0.48;
    }
  }

  return wg;
}

/**
 * Builds the handcrafted multi-panel hinged wooden front door with mortised frame,
 * individual vertical lower panels, upper mullioned glass panes, 3 forged iron strap hinges,
 * and turned brass handles on both faces.
 */
export function buildFrontDoor(
  track: TrackFn,
  mats: HouseMaterialPalette,
  parent: THREE.Object3D,
  doorZ: number,
): { doorPivot: THREE.Group; doorInteractMesh: THREE.Object3D } {
  const doorW = HOUSE_ARCH.doorWidth; // 1.44m
  const doorH = HOUSE_ARCH.doorHeight; // 2.34m
  const frameD = HOUSE_ARCH.wallThickness + 0.1;

  // Recessed outer door frame jambs, heavy header lintel, stepped threshold sill, and corner corbels
  addTrackedBox(track, 0.14, doorH + 0.12, frameD, -doorW / 2 - 0.06, doorH / 2 + 0.04, doorZ, mats.teakTimber, parent);
  addTrackedBox(track, 0.14, doorH + 0.12, frameD, doorW / 2 + 0.06, doorH / 2 + 0.04, doorZ, mats.teakTimber, parent);
  addTrackedBox(track, doorW + 0.36, 0.16, frameD + 0.06, 0, doorH + 0.08, doorZ + 0.02, mats.teakTimber, parent);
  // Subtle hardwood threshold sill (low profile so player steps smoothly over it)
  addTrackedBox(track, doorW + 0.14, 0.036, frameD + 0.04, 0, 0.018, doorZ, mats.teakTimber, parent, false);

  // Door hinge pivot on left jamb
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-doorW / 2 + 0.01, 0.03, doorZ);
  parent.add(doorPivot);

  const leafW = doorW - 0.04; // 1.40m
  const leafH = doorH - 0.05; // 2.29m
  const leafD = 0.078;
  const cx = leafW * 0.5;

  // Invisible hit-box / main core group for interaction raycast
  const doorCore = new THREE.Group();
  doorPivot.add(doorCore);

  // Outer stiles (left & right) and rails (bottom, lock-mid, top)
  const stileW = 0.145;
  addTrackedBox(track, stileW, leafH, leafD, stileW * 0.5, leafH * 0.5, 0, mats.teakTimber, doorCore);
  addTrackedBox(track, stileW, leafH, leafD, leafW - stileW * 0.5, leafH * 0.5, 0, mats.teakTimber, doorCore);
  addTrackedBox(track, leafW - stileW * 2, 0.18, leafD, cx, 0.09, 0, mats.teakTimber, doorCore);
  addTrackedBox(track, leafW - stileW * 2, 0.16, leafD, cx, 1.18, 0, mats.teakTimber, doorCore);
  addTrackedBox(track, leafW - stileW * 2, 0.16, leafD, cx, leafH - 0.08, 0, mats.teakTimber, doorCore);

  // Lower recessed vertical tongue-and-groove timber panels (5 distinct boards with micro-gaps!)
  const panelAreaW = leafW - stileW * 2;
  const panelCount = 5;
  const boardW = panelAreaW / panelCount;
  for (let i = 0; i < panelCount; i++) {
    const bx = stileW + (i + 0.5) * boardW;
    addTrackedBox(
      track,
      boardW - 0.012,
      0.94,
      0.044,
      bx,
      0.64,
      0,
      i % 2 === 0 ? mats.cedarWall : mats.shutterWood,
      doorCore,
    );
  }
  // Interior diagonal craftsman brace across lower panel
  const diagBrace = addTrackedBox(track, 1.18, 0.09, 0.028, cx, 0.64, -0.032, mats.teakTimber, doorCore, false);
  diagBrace.rotation.z = 0.62;

  // Upper divided-light mullioned window (4 panes with reflective glass)
  const winH = leafH - 1.42; // ~0.87m
  const winY = 1.26 + winH * 0.5;
  addTrackedBox(track, 0.045, winH, 0.058, cx, winY, 0, mats.teakTimber, doorCore, false);
  addTrackedBox(track, panelAreaW, 0.045, 0.058, cx, winY, 0, mats.teakTimber, doorCore, false);
  const doorGlass = new THREE.Mesh(track(new THREE.PlaneGeometry(panelAreaW - 0.02, winH - 0.02)), mats.glass);
  doorGlass.position.set(cx, winY, 0);
  doorGlass.renderOrder = 3;
  doorCore.add(doorGlass);

  // Three forged iron strap hinges with pin barrels & bolt heads
  for (const hy of [0.34, 1.18, leafH - 0.34]) {
    addTrackedBox(track, 0.34, 0.055, leafD + 0.018, 0.17, hy, 0, mats.iron, doorCore, false);
    const pin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 0.095, 8)), mats.iron);
    pin.position.set(0.01, hy, leafD * 0.5 + 0.01);
    doorCore.add(pin);
  }

  // Forged iron lock escutcheon + turned brass lever handles on both exterior (+Z) and interior (-Z)
  const handleX = leafW - 0.14;
  addTrackedBox(track, 0.075, 0.24, leafD + 0.016, handleX, 1.08, 0, mats.iron, doorCore, false);
  const spindle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, leafD + 0.14, 10)), mats.brass);
  spindle.rotation.x = Math.PI / 2;
  spindle.position.set(handleX, 1.08, 0);
  doorCore.add(spindle);
  for (const sideZ of [-1, 1]) {
    const lever = new THREE.Mesh(track(new THREE.CylinderGeometry(0.013, 0.011, 0.13, 10)), mats.brass);
    lever.rotation.z = Math.PI / 2;
    lever.position.set(handleX - 0.055, 1.08, sideZ * (leafD * 0.5 + 0.068));
    doorCore.add(lever);
  }

  return { doorPivot, doorInteractMesh: doorCore };
}

function createClockFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Warm parchment dial with subtle aged vignette
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 126);
  grad.addColorStop(0, '#f5ecd4');
  grad.addColorStop(0.82, '#e4d3b0');
  grad.addColorStop(1, '#c2aa80');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  // Inner brass hairline ring
  ctx.strokeStyle = '#6c502b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.stroke();

  // 12 crisp hour numerals / tick marks
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const isQuarter = i % 3 === 0;
    const r0 = isQuarter ? 88 : 96;
    const r1 = 108;
    ctx.strokeStyle = '#2d2014';
    ctx.lineWidth = isQuarter ? 6 : 3.2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
    ctx.lineTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the detailed interior furnishings, kitchen galley, dining set, shelving,
 * chest, hurricane oil lamps, central woven pendant lantern, working wall clock,
 * hanging kitchen utensils, woven storage baskets, potted tropical plant, and front patio Tamil radio.
 */
export function buildHouseInteriorAndPatioProps(
  track: TrackFn,
  mats: HouseMaterialPalette,
  group: THREE.Group,
  porchZStart: number,
): {
  bedGroup: THREE.Group;
  lampGroup: THREE.Group;
  porchLanternGroup: THREE.Group;
  chestGroup: THREE.Group;
  oceanChair: THREE.Group;
  radioGroup: THREE.Group;
  dialNeedle: THREE.Mesh;
  interiorLight: THREE.PointLight;
  porchLight: THREE.PointLight;
  windowFillLight: THREE.PointLight;
  pendantLight: THREE.PointLight;
  pendantBulbMat: THREE.MeshStandardMaterial;
  clockHourHand: THREE.Group;
  clockMinuteHand: THREE.Group;
  tableX: number;
  tableZ: number;
  patioTableX: number;
  patioTableZ: number;
  patioChair: THREE.Group;
  patioChairX: number;
  patioChairZ: number;
} {
  // --- A. WOVEN PANDANUS FLOOR RUG WITH BRAIDED COASTAL BORDER (y = 0.022) ---
  addTrackedBox(track, 2.55, 0.018, 1.85, 0.12, 0.022, 0.08, mats.wovenMat, group, false, true);
  // Subtle braided border framing rug perimeter
  addTrackedBox(track, 2.62, 0.014, 0.08, 0.12, 0.02, 0.08 - 0.94, mats.quilt, group, false, true);
  addTrackedBox(track, 2.62, 0.014, 0.08, 0.12, 0.02, 0.08 + 0.94, mats.quilt, group, false, true);
  addTrackedBox(track, 0.08, 0.014, 1.82, 0.12 - 1.27, 0.02, 0.08, mats.quilt, group, false, true);
  addTrackedBox(track, 0.08, 0.014, 1.82, 0.12 + 1.27, 0.02, 0.08, mats.quilt, group, false, true);

  // --- B. HANDCRAFTED TIMBER BED (Back-Left: x = -2.65, z = -1.9) ---
  const bedGroup = new THREE.Group();
  bedGroup.position.set(-2.65, 0, -1.9);
  group.add(bedGroup);

  // 4 solid corner timber posts with carved square caps
  for (const [px, pz, h] of [
    [-0.86, -1.08, 1.24],
    [0.86, -1.08, 1.24],
    [-0.86, 1.08, 0.72],
    [0.86, 1.08, 0.72],
  ] as [number, number, number][]) {
    addTrackedBox(track, 0.11, h, 0.11, px, h * 0.5, pz, mats.teakTimber, bedGroup);
    addTrackedBox(track, 0.135, 0.05, 0.135, px, h + 0.025, pz, mats.teakTimber, bedGroup, false);
  }
  // Timber side rails & slats
  addTrackedBox(track, 0.08, 0.22, 2.1, -0.85, 0.34, 0, mats.teakTimber, bedGroup);
  addTrackedBox(track, 0.08, 0.22, 2.1, 0.85, 0.34, 0, mats.teakTimber, bedGroup);
  addTrackedBox(track, 1.72, 0.22, 0.08, 0, 0.34, 1.08, mats.teakTimber, bedGroup);
  addTrackedBox(track, 1.72, 0.22, 0.08, 0, 0.34, -1.08, mats.teakTimber, bedGroup);
  // Slatted wooden headboard (top rail + vertical spindles)
  addTrackedBox(track, 1.76, 0.12, 0.09, 0, 1.08, -1.08, mats.teakTimber, bedGroup);
  for (let hx = -0.66; hx <= 0.67; hx += 0.22) {
    addTrackedBox(track, 0.065, 0.66, 0.045, hx, 0.72, -1.08, mats.shutterWood, bedGroup, false);
  }
  // Footboard rail
  addTrackedBox(track, 1.74, 0.09, 0.075, 0, 0.62, 1.08, mats.teakTimber, bedGroup);
  // Mattress + draped folded coastal quilt + two softly shaped pillows
  addTrackedBox(track, 1.62, 0.24, 2.06, 0, 0.53, 0, mats.linen, bedGroup);
  addTrackedBox(track, 1.68, 0.19, 1.48, 0, 0.59, 0.28, mats.quilt, bedGroup);
  // Folded quilt edge accent
  addTrackedBox(track, 1.69, 0.065, 0.22, 0, 0.675, -0.38, mats.linen, bedGroup, false);
  // Folded woven extra blanket resting neatly at the foot of the bed
  addTrackedBox(track, 1.66, 0.075, 0.38, 0, 0.70, 0.78, mats.wovenMat, bedGroup, false);
  const pillowGeo = track(new THREE.BoxGeometry(0.64, 0.14, 0.38));
  for (const [px, tilt] of [
    [-0.38, 0.12],
    [0.38, 0.1],
  ]) {
    const pillow = new THREE.Mesh(pillowGeo, mats.linen);
    pillow.position.set(px, 0.72, -0.78);
    pillow.rotation.x = tilt;
    pillow.castShadow = true;
    bedGroup.add(pillow);
  }

  // --- C. BEDSIDE NIGHTSTAND + DETAILED HURRICANE OIL LAMP (x = -1.25, z = -2.55) ---
  const nsGroup = new THREE.Group();
  nsGroup.position.set(-1.25, 0, -2.55);
  group.add(nsGroup);
  addTrackedBox(track, 0.7, 0.055, 0.56, 0, 0.64, 0, mats.floorWood, nsGroup);
  addTrackedBox(track, 0.62, 0.045, 0.48, 0, 0.22, 0, mats.cedarInterior, nsGroup);
  addTrackedBox(track, 0.58, 0.18, 0.48, 0, 0.52, 0, mats.shutterWood, nsGroup);
  // Drawer brass pull
  const knobMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.022, 8, 8)), mats.brass);
  knobMesh.position.set(0, 0.52, 0.255);
  nsGroup.add(knobMesh);
  for (const [lx, lz] of [
    [-0.29, -0.22],
    [0.29, -0.22],
    [-0.29, 0.22],
    [0.29, 0.22],
  ]) {
    addTrackedBox(track, 0.055, 0.62, 0.055, lx, 0.31, lz, mats.teakTimber, nsGroup);
  }
  // Small leather-bound island journal on lower nightstand shelf
  addTrackedBox(track, 0.22, 0.038, 0.16, -0.06, 0.26, 0.02, mats.clay, nsGroup, false);

  const lampGroup = new THREE.Group();
  lampGroup.position.set(-1.25, 0.67, -2.55);
  group.add(lampGroup);
  const lampReservoirPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.125, 0.04),
    new THREE.Vector2(0.095, 0.1),
    new THREE.Vector2(0.055, 0.12),
    new THREE.Vector2(0.065, 0.145),
  ];
  const lampBase = new THREE.Mesh(track(new THREE.LatheGeometry(lampReservoirPoints, 16)), mats.brass);
  lampGroup.add(lampBase);
  const lampChimneyPts = [
    new THREE.Vector2(0.058, 0.145),
    new THREE.Vector2(0.092, 0.21),
    new THREE.Vector2(0.088, 0.30),
    new THREE.Vector2(0.052, 0.39),
  ];
  const lampGlass = new THREE.Mesh(track(new THREE.LatheGeometry(lampChimneyPts, 16)), mats.interiorLampGlass);
  lampGroup.add(lampGlass);
  const lampCap = new THREE.Mesh(track(new THREE.ConeGeometry(0.09, 0.06, 14)), mats.brass);
  lampCap.position.y = 0.42;
  lampGroup.add(lampCap);

  // Warm Interior Oil Lamp PointLight + Subtle Daytime Window Bounce Fill
  const interiorLight = new THREE.PointLight(0xffb45c, 3.2, 13.5, 1.55);
  interiorLight.position.set(-0.2, 2.55, -0.35);
  group.add(interiorLight);

  const windowFillLight = new THREE.PointLight(0xfff1d6, 0.85, 11.5, 1.8);
  windowFillLight.position.set(0.1, 2.05, 0.85);
  group.add(windowFillLight);

  // --- D. HANGING WROUGHT-IRON FRONT PORCH HURRICANE LANTERN ---
  const porchLanternGroup = new THREE.Group();
  porchLanternGroup.position.set(1.25, 2.52, porchZStart + 0.58);
  group.add(porchLanternGroup);
  // Hanging chain rod up to porch rafter
  const chainRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, 0.65, 8)), mats.iron);
  chainRod.position.y = 0.44;
  porchLanternGroup.add(chainRod);
  // Lantern top hood & base
  const pHood = new THREE.Mesh(track(new THREE.ConeGeometry(0.15, 0.1, 10)), mats.iron);
  pHood.position.y = 0.14;
  porchLanternGroup.add(pHood);
  const pBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.13, 0.055, 10)), mats.iron);
  pBase.position.y = -0.14;
  porchLanternGroup.add(pBase);
  const porchGlobe = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.088, 0.082, 0.24, 12)),
    mats.porchLampGlass,
  );
  porchLanternGroup.add(porchGlobe);
  // Protective lantern cage bars
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 6)), mats.iron);
    bar.position.set(Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11);
    porchLanternGroup.add(bar);
  }
  const porchLight = new THREE.PointLight(0xffa94a, 2.5, 11.5, 1.65);
  porchLight.position.set(1.25, 2.34, porchZStart + 1.18);
  group.add(porchLight);

  // --- E. RUSTIC ISLAND GALLEY COUNTER & OPEN SHELVES (Back-Right: x = 2.45, z = -2.72) ---
  const galley = new THREE.Group();
  galley.position.set(2.45, 0, -2.75);
  group.add(galley);
  // Main plank cabinet carcass + 3 framed wooden cupboard doors with brass knobs
  addTrackedBox(track, 2.74, 0.84, 0.78, 0, 0.42, 0, mats.cedarInterior, galley);
  for (const dx of [-0.88, 0, 0.88]) {
    addTrackedBox(track, 0.76, 0.68, 0.04, dx, 0.43, 0.4, mats.shutterWood, galley, false);
    addTrackedBox(track, 0.64, 0.56, 0.048, dx, 0.43, 0.4, mats.cedarWall, galley, false);
    const pull = new THREE.Mesh(track(new THREE.SphereGeometry(0.02, 8, 8)), mats.brass);
    pull.position.set(dx + 0.28, 0.45, 0.435);
    galley.add(pull);
  }
  // Honed coral-stone countertop slab
  addTrackedBox(track, 2.86, 0.085, 0.88, 0, 0.88, 0.02, mats.coralStone, galley);

  // Hand-turned Lathe terracotta water pitcher
  const pitcherPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.145, 0.11),
    new THREE.Vector2(0.125, 0.21),
    new THREE.Vector2(0.072, 0.28),
    new THREE.Vector2(0.092, 0.34),
  ];
  const pitcher = new THREE.Mesh(track(new THREE.LatheGeometry(pitcherPts, 16)), mats.clay);
  pitcher.position.set(-0.78, 0.92, -0.02);
  pitcher.castShadow = true;
  galley.add(pitcher);

  // Clay mixing bowl
  const bowlPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.09, 0.0),
    new THREE.Vector2(0.155, 0.065),
    new THREE.Vector2(0.175, 0.125),
    new THREE.Vector2(0.155, 0.125),
    new THREE.Vector2(0.085, 0.02),
  ];
  const bowl = new THREE.Mesh(track(new THREE.LatheGeometry(bowlPts, 16)), mats.clay);
  bowl.position.set(-0.12, 0.92, 0.04);
  galley.add(bowl);

  // Hardwood cutting board + subtle knife prop
  addTrackedBox(track, 0.48, 0.038, 0.32, 0.62, 0.94, 0.04, mats.floorWood, galley, false);
  addTrackedBox(track, 0.18, 0.012, 0.032, 0.68, 0.965, 0.06, mats.radioChrome, galley, false);
  addTrackedBox(track, 0.09, 0.022, 0.028, 0.55, 0.968, 0.06, mats.teakTimber, galley, false);

  // Two open timber kitchen wall shelves with wooden wall brackets + jars & cups
  for (const sy of [1.68, 2.15]) {
    addTrackedBox(track, 2.38, 0.065, 0.30, 0, sy, -0.28, mats.teakTimber, galley);
    for (const bx of [-0.92, 0, 0.92]) {
      addTrackedBox(track, 0.055, 0.22, 0.24, bx, sy - 0.12, -0.30, mats.teakTimber, galley, false);
    }
  }
  for (let j = 0; j < 4; j++) {
    const jar = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.064, 0.068, 0.17, 12)),
      j % 2 === 0 ? mats.clay : mats.glass,
    );
    jar.position.set(-0.82 + j * 0.5, 1.80, -0.25);
    galley.add(jar);
    const lid = new THREE.Mesh(track(new THREE.CylinderGeometry(0.068, 0.068, 0.025, 12)), mats.teakTimber);
    lid.position.set(-0.82 + j * 0.5, 1.895, -0.25);
    galley.add(lid);
  }
  // Coiled rope & woven bowl on upper shelf
  const ropeCoil = new THREE.Mesh(track(new THREE.TorusGeometry(0.11, 0.032, 8, 16)), mats.bamboo);
  ropeCoil.rotation.x = Math.PI / 2;
  ropeCoil.position.set(-0.55, 2.21, -0.25);
  galley.add(ropeCoil);
  const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.052, 0.044, 0.1, 10)), mats.clay);
  cup.position.set(0.45, 2.23, -0.25);
  galley.add(cup);

  // Forged iron wall utensil rail with hanging cast-iron skillet, wooden spoon & brass ladle
  addTrackedBox(track, 1.38, 0.024, 0.028, 0.05, 1.40, -0.44, mats.iron, galley, false);
  for (const hx of [-0.52, 0.05, 0.58]) {
    addTrackedBox(track, 0.025, 0.06, 0.06, hx, 1.40, -0.42, mats.iron, galley, false);
  }
  // Hanging seasoned cast-iron skillet
  const skilletRim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.15, 0.135, 0.045, 16)), mats.iron);
  skilletRim.rotation.x = Math.PI / 2;
  skilletRim.position.set(-0.42, 1.15, -0.41);
  galley.add(skilletRim);
  addTrackedBox(track, 0.032, 0.22, 0.016, -0.42, 1.33, -0.41, mats.iron, galley, false);
  // Hanging carved wooden spoon
  addTrackedBox(track, 0.022, 0.28, 0.014, 0.02, 1.24, -0.41, mats.floorWood, galley, false);
  const spoonBowl = new THREE.Mesh(track(new THREE.SphereGeometry(0.038, 10, 8)), mats.floorWood);
  spoonBowl.scale.set(0.85, 1.25, 0.45);
  spoonBowl.position.set(0.02, 1.09, -0.41);
  galley.add(spoonBowl);
  // Hanging brass ladle
  addTrackedBox(track, 0.018, 0.26, 0.014, 0.36, 1.25, -0.41, mats.brass, galley, false);
  const ladleCup = new THREE.Mesh(track(new THREE.SphereGeometry(0.044, 10, 8)), mats.brass);
  ladleCup.scale.set(1, 0.85, 0.65);
  ladleCup.position.set(0.36, 1.10, -0.41);
  galley.add(ladleCup);
  // Ceramic salt crock & small fresh tropical limes in the clay bowl
  const saltCrock = new THREE.Mesh(track(new THREE.CylinderGeometry(0.058, 0.065, 0.11, 12)), mats.linen);
  saltCrock.position.set(0.24, 0.975, -0.14);
  galley.add(saltCrock);
  const fruitMat = track(new THREE.MeshStandardMaterial({ color: 0x6ba644, roughness: 0.55 }));
  const fruitWarmMat = track(new THREE.MeshStandardMaterial({ color: 0xdf9238, roughness: 0.52 }));
  for (const [fx, fy, fz, fm] of [
    [-0.16, 0.99, 0.02, fruitMat],
    [-0.08, 0.99, 0.07, fruitWarmMat],
    [-0.12, 1.03, 0.03, fruitWarmMat],
  ] as [number, number, number, THREE.Material][]) {
    const f = new THREE.Mesh(track(new THREE.SphereGeometry(0.042, 10, 8)), fm);
    f.position.set(fx, fy, fz);
    galley.add(f);
  }

  // --- F. HANDCRAFTED OCEAN-VIEW DINING TABLE & TWO SLATTED CHAIRS (Front-Right: x = 2.35, z = 1.55) ---
  const tableX = 2.35;
  const tableZ = 1.55;
  const tableGroup = new THREE.Group();
  tableGroup.position.set(tableX, 0, tableZ);
  group.add(tableGroup);

  // Plank tabletop (4 distinct boards with subtle seam lines)
  for (let p = 0; p < 4; p++) {
    addTrackedBox(track, 1.56, 0.065, 0.225, 0, 0.78, -0.35 + p * 0.233, mats.floorWood, tableGroup);
  }
  // Perimeter under-table apron rails & lower stretcher bar
  addTrackedBox(track, 1.38, 0.11, 0.045, 0, 0.70, -0.36, mats.teakTimber, tableGroup, false);
  addTrackedBox(track, 1.38, 0.11, 0.045, 0, 0.70, 0.36, mats.teakTimber, tableGroup, false);
  addTrackedBox(track, 0.045, 0.11, 0.72, -0.66, 0.70, 0, mats.teakTimber, tableGroup, false);
  addTrackedBox(track, 0.045, 0.11, 0.72, 0.66, 0.70, 0, mats.teakTimber, tableGroup, false);
  addTrackedBox(track, 1.28, 0.05, 0.055, 0, 0.24, 0, mats.teakTimber, tableGroup, false);
  for (const lx of [-0.66, 0.66]) {
    addTrackedBox(track, 0.05, 0.055, 0.68, lx, 0.24, 0, mats.teakTimber, tableGroup, false);
    for (const lz of [-0.36, 0.36]) {
      addTrackedBox(track, 0.08, 0.75, 0.08, lx, 0.375, lz, mats.teakTimber, tableGroup);
    }
  }
  // Table details: woven runner, terracotta mug, wooden dish
  addTrackedBox(track, 0.44, 0.01, 0.88, 0.08, 0.818, 0, mats.wovenMat, tableGroup, false);
  const mug = new THREE.Mesh(track(new THREE.CylinderGeometry(0.052, 0.046, 0.11, 12)), mats.clay);
  mug.position.set(-0.34, 0.865, 0.12);
  tableGroup.add(mug);
  const plate = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.11, 0.025, 14)), mats.shutterWood);
  plate.position.set(0.08, 0.835, -0.04);
  tableGroup.add(plate);

  // Handcrafted Slatted Wooden Chair builder
  const buildChair = (cx: number, cz: number, rotY: number) => {
    const cg = new THREE.Group();
    cg.position.set(cx, 0, cz);
    cg.rotation.y = rotY;
    // Plank seat
    for (let sp = 0; sp < 3; sp++) {
      addTrackedBox(track, 0.50, 0.05, 0.145, 0, 0.46, -0.155 + sp * 0.155, mats.floorWood, cg);
    }
    // Front legs
    addTrackedBox(track, 0.058, 0.46, 0.058, -0.21, 0.23, 0.19, mats.teakTimber, cg);
    addTrackedBox(track, 0.058, 0.46, 0.058, 0.21, 0.23, 0.19, mats.teakTimber, cg);
    // Continuous rear backrest stiles
    addTrackedBox(track, 0.058, 1.02, 0.058, -0.21, 0.51, -0.20, mats.teakTimber, cg);
    addTrackedBox(track, 0.058, 1.02, 0.058, 0.21, 0.51, -0.20, mats.teakTimber, cg);
    // Horizontal backrest slats
    for (const by of [0.64, 0.80, 0.95]) {
      addTrackedBox(track, 0.40, 0.085, 0.036, 0, by, -0.20, mats.shutterWood, cg, false);
    }
    // Leg stretchers
    addTrackedBox(track, 0.40, 0.038, 0.038, 0, 0.18, 0.19, mats.teakTimber, cg, false);
    addTrackedBox(track, 0.40, 0.038, 0.038, 0, 0.18, -0.20, mats.teakTimber, cg, false);
    group.add(cg);
    return cg;
  };
  const oceanChair = buildChair(tableX, tableZ - 0.75, 0);
  buildChair(tableX - 1.08, tableZ, Math.PI / 2);

  // --- G. OPEN TIMBER STORAGE SHELVES & IRON-BOUND CHEST (Left Wall) ---
  const shelfGroup = new THREE.Group();
  shelfGroup.position.set(-3.76, 0, 1.65);
  group.add(shelfGroup);
  // 4 corner uprights & 4 plank shelves
  for (const [ux, uz] of [
    [-0.18, -0.68],
    [0.18, -0.68],
    [-0.18, 0.68],
    [0.18, 0.68],
  ]) {
    addTrackedBox(track, 0.065, 1.98, 0.065, ux, 0.99, uz, mats.teakTimber, shelfGroup);
  }
  for (const sy of [0.22, 0.72, 1.24, 1.76]) {
    addTrackedBox(track, 0.42, 0.055, 1.42, 0, sy, 0, mats.floorWood, shelfGroup);
  }
  // Lived-in household items on shelves (folded linen stack, clay pot, glass bottle)
  addTrackedBox(track, 0.28, 0.08, 0.36, 0.02, 0.785, -0.32, mats.linen, shelfGroup, false);
  addTrackedBox(track, 0.26, 0.07, 0.34, 0.02, 0.855, -0.32, mats.quilt, shelfGroup, false);
  const shelfJar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.095, 0.24, 12)), mats.clay);
  shelfJar.position.set(0.02, 1.38, 0.28);
  shelfGroup.add(shelfJar);
  const shelfBottle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.06, 0.26, 10)), mats.glass);
  shelfBottle.position.set(0.02, 1.91, -0.18);
  shelfGroup.add(shelfBottle);

  // Hardcover coastal books on the middle-upper left shelf
  const bookMatA = track(new THREE.MeshStandardMaterial({ color: 0x2d5466, roughness: 0.85 }));
  const bookMatB = track(new THREE.MeshStandardMaterial({ color: 0x7b3b2c, roughness: 0.85 }));
  const bookMatC = track(new THREE.MeshStandardMaterial({ color: 0x3b5c3d, roughness: 0.85 }));
  addTrackedBox(track, 0.24, 0.045, 0.17, 0.02, 1.29, -0.34, bookMatA, shelfGroup, false);
  addTrackedBox(track, 0.22, 0.04, 0.16, 0.02, 1.335, -0.34, bookMatB, shelfGroup, false);
  addTrackedBox(track, 0.20, 0.038, 0.15, 0.02, 1.375, -0.34, bookMatC, shelfGroup, false);

  // Interactive Iron-Bound Wooden Storage Chest (x = -2.55, z = 2.55)
  const chestGroup = new THREE.Group();
  chestGroup.position.set(-2.55, 0, 2.55);
  group.add(chestGroup);
  addTrackedBox(track, 1.12, 0.52, 0.62, 0, 0.27, 0, mats.teakTimber, chestGroup);
  addTrackedBox(track, 1.16, 0.14, 0.66, 0, 0.58, 0, mats.shutterWood, chestGroup);
  // Forged iron straps & brass hasp clasp
  for (const sx of [-0.42, 0.42]) {
    addTrackedBox(track, 0.065, 0.66, 0.68, sx, 0.34, 0, mats.iron, chestGroup, false);
  }
  addTrackedBox(track, 0.12, 0.14, 0.05, 0, 0.52, 0.335, mats.brass, chestGroup, false);

  // --- G2. WOVEN SEAGRASS STORAGE BASKETS (Beside Chest & Left Shelving) ---
  const buildWovenBasket = (bx: number, bz: number, radius: number, height: number, withLinen: boolean) => {
    const bg = new THREE.Group();
    bg.position.set(bx, 0, bz);
    const body = new THREE.Mesh(
      track(new THREE.CylinderGeometry(radius, radius * 0.78, height, 14, 1, false)),
      mats.wovenMat,
    );
    body.position.y = height * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    bg.add(body);
    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(radius, 0.018, 8, 16)), mats.bamboo);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = height;
    bg.add(rim);
    if (withLinen) {
      const roll = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.065, height * 0.85, 10)), mats.linen);
      roll.position.set(-0.05, height * 0.68, 0.02);
      roll.rotation.z = 0.22;
      bg.add(roll);
      const roll2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, height * 0.78, 10)), mats.quilt);
      roll2.position.set(0.06, height * 0.64, -0.03);
      roll2.rotation.z = -0.18;
      bg.add(roll2);
    }
    group.add(bg);
  };
  buildWovenBasket(-1.62, 2.66, 0.22, 0.36, true);
  buildWovenBasket(-3.55, 0.52, 0.20, 0.32, false);

  // --- G3. POTTED TROPICAL INDOOR PLANT (Sunlit Front-Right Window Corner) ---
  const plantGroup = new THREE.Group();
  plantGroup.position.set(3.56, 0, 2.64);
  group.add(plantGroup);
  const potPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.14, 0.0),
    new THREE.Vector2(0.20, 0.32),
    new THREE.Vector2(0.225, 0.36),
    new THREE.Vector2(0.215, 0.40),
    new THREE.Vector2(0.175, 0.40),
  ];
  const potMesh = new THREE.Mesh(track(new THREE.LatheGeometry(potPts, 16)), mats.clay);
  potMesh.castShadow = true;
  potMesh.receiveShadow = true;
  plantGroup.add(potMesh);
  const soilMat = track(new THREE.MeshStandardMaterial({ color: 0x3a2a1d, roughness: 0.96 }));
  const soilDisk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.175, 0.17, 0.04, 12)), soilMat);
  soilDisk.position.y = 0.36;
  plantGroup.add(soilDisk);

  const leafMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2f6b3a,
      roughness: 0.56,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  const stemMat = track(new THREE.MeshStandardMaterial({ color: 0x3b6935, roughness: 0.72 }));
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.14, 0.08, 0.11, 0.26);
  leafShape.quadraticCurveTo(0.06, 0.38, 0, 0.42);
  leafShape.quadraticCurveTo(-0.06, 0.38, -0.11, 0.26);
  leafShape.quadraticCurveTo(-0.14, 0.08, 0, 0);
  const leafGeo = track(new THREE.ShapeGeometry(leafShape, 6));
  for (let li = 0; li < 7; li++) {
    const ang = (li / 7) * Math.PI * 2 + 0.3;
    const stemLen = 0.38 + (li % 3) * 0.11;
    const tilt = 0.35 + (li % 2) * 0.22;
    const frond = new THREE.Group();
    frond.position.set(0, 0.36, 0);
    frond.rotation.y = ang;
    const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.012, stemLen, 6)), stemMat);
    stem.position.set(0, stemLen * 0.46, Math.sin(tilt) * stemLen * 0.32);
    stem.rotation.x = tilt;
    frond.add(stem);
    const blade = new THREE.Mesh(leafGeo, leafMat);
    blade.position.set(0, stemLen * 0.88, Math.sin(tilt) * stemLen * 0.64);
    blade.rotation.x = tilt + 0.68;
    blade.scale.setScalar(0.85 + (li % 3) * 0.15);
    frond.add(blade);
    plantGroup.add(frond);
  }

  // --- G4. WORKING HANDCRAFTED WOODEN WALL CLOCK (Mounted on solid cedar planking beside rear window) ---
  const clockGroup = new THREE.Group();
  clockGroup.position.set(-1.68, 2.28, -3.24);
  group.add(clockGroup);
  const clockTex = track(createClockFaceTexture());
  const clockCase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.25, 0.055, 22)), mats.teakTimber);
  clockCase.rotation.x = Math.PI / 2;
  clockCase.castShadow = true;
  clockGroup.add(clockCase);
  const clockBezel = new THREE.Mesh(track(new THREE.TorusGeometry(0.225, 0.015, 8, 24)), mats.brass);
  clockBezel.position.z = 0.026;
  clockGroup.add(clockBezel);
  const clockDial = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.215, 22)),
    track(new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.72 })),
  );
  clockDial.position.z = 0.03;
  clockGroup.add(clockDial);
  // Pivoting hour & minute hands driven from real game timeOfDay!
  const clockHourHand = new THREE.Group();
  clockHourHand.position.z = 0.036;
  const hBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.016, 0.115, 0.008)), mats.iron);
  hBar.position.y = 0.048;
  clockHourHand.add(hBar);
  clockGroup.add(clockHourHand);

  const clockMinuteHand = new THREE.Group();
  clockMinuteHand.position.z = 0.042;
  const mBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.011, 0.165, 0.008)), mats.iron);
  mBar.position.y = 0.072;
  clockMinuteHand.add(mBar);
  clockGroup.add(clockMinuteHand);

  const centerPin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 10)), mats.brass);
  centerPin.rotation.x = Math.PI / 2;
  centerPin.position.z = 0.042;
  clockGroup.add(centerPin);

  // --- G5. HANGING WOVEN-RATTAN & BRASS CENTRAL PENDANT LANTERN (Solar-Backed Night Glow) ---
  const pendantGroup = new THREE.Group();
  pendantGroup.position.set(0.12, 2.74, 0.08);
  group.add(pendantGroup);
  // Iron suspension rod rising to overhead roof tie beam
  const pendantRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 1.05, 8)), mats.iron);
  pendantRod.position.y = 0.54;
  pendantGroup.add(pendantRod);
  // Brass ceiling canopy & lamp socket collar
  const pCollar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.065, 0.07, 12)), mats.brass);
  pCollar.position.y = 0.05;
  pendantGroup.add(pCollar);
  // Open woven rattan dome shade (bell profile)
  const shadePts = [
    new THREE.Vector2(0.06, 0.04),
    new THREE.Vector2(0.18, -0.02),
    new THREE.Vector2(0.26, -0.14),
    new THREE.Vector2(0.28, -0.24),
  ];
  const shadeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc9a36b,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  const pendantShade = new THREE.Mesh(track(new THREE.LatheGeometry(shadePts, 18)), shadeMat);
  pendantShade.castShadow = true;
  pendantGroup.add(pendantShade);
  const shadeRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.28, 0.014, 8, 20)), mats.teakTimber);
  shadeRim.rotation.x = Math.PI / 2;
  shadeRim.position.y = -0.24;
  pendantGroup.add(shadeRim);

  const pendantBulbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d4,
      emissive: 0xffb858,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );
  const pendantBulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 12, 10)), pendantBulbMat);
  pendantBulb.position.y = -0.10;
  pendantGroup.add(pendantBulb);

  const pendantLight = new THREE.PointLight(0xffbe6b, 2.2, 12.5, 1.6);
  pendantLight.position.set(0.12, 2.48, 0.08);
  group.add(pendantLight);

  // --- H. FRONT PATIO SIDE TABLE + VINTAGE WOODEN TAMIL RADIO (Right Side of Porch) ---
  const patioTableX = 2.45;
  const patioTableZ = porchZStart + 1.05;
  addTrackedBox(track, 0.78, 0.055, 0.54, patioTableX, 0.66, patioTableZ, mats.floorWood, group);
  addTrackedBox(track, 0.64, 0.04, 0.42, patioTableX, 0.24, patioTableZ, mats.cedarWall, group, false);
  for (const [lx, lz] of [
    [-0.32, -0.2],
    [0.32, -0.2],
    [-0.32, 0.2],
    [0.32, 0.2],
  ]) {
    addTrackedBox(track, 0.058, 0.64, 0.058, patioTableX + lx, 0.32, patioTableZ + lz, mats.teakTimber, group);
  }

  const radioGroup = new THREE.Group();
  radioGroup.position.set(patioTableX, 0.69, patioTableZ);
  radioGroup.rotation.y = -0.32;
  group.add(radioGroup);

  addTrackedBox(track, 0.42, 0.24, 0.19, 0, 0.12, 0, mats.radioCabinet, radioGroup);
  addTrackedBox(track, 0.21, 0.16, 0.02, -0.075, 0.12, 0.092, mats.radioGrille, radioGroup, false);
  for (let slat = -2; slat <= 2; slat++) {
    addTrackedBox(track, 0.21, 0.012, 0.024, -0.075, 0.12 + slat * 0.032, 0.095, mats.teakTimber, radioGroup, false);
  }
  const dialMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.072, 0.02)), mats.radioDialGlow);
  dialMesh.position.set(0.115, 0.155, 0.092);
  radioGroup.add(dialMesh);
  const dialNeedle = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.008, 0.06, 0.024)),
    track(new THREE.MeshBasicMaterial({ color: 0xd93829 })),
  );
  dialNeedle.position.set(0.115, 0.155, 0.096);
  radioGroup.add(dialNeedle);
  const knobGeo = track(new THREE.CylinderGeometry(0.02, 0.022, 0.026, 12));
  knobGeo.rotateX(Math.PI / 2);
  const knob1 = new THREE.Mesh(knobGeo, mats.brass);
  knob1.position.set(0.08, 0.07, 0.1);
  const knob2 = new THREE.Mesh(knobGeo, mats.brass);
  knob2.position.set(0.15, 0.07, 0.1);
  radioGroup.add(knob1, knob2);
  const antenna = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.007, 0.56, 8)), mats.radioChrome);
  antenna.position.set(0.22, 0.44, -0.05);
  antenna.rotation.z = -0.34;
  radioGroup.add(antenna);
  const antennaTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.011, 8, 8)), mats.radioChrome);
  antennaTip.position.set(0.315, 0.705, -0.05);
  radioGroup.add(antennaTip);

  // --- I. HANDCRAFTED TROPICAL TEAK PATIO LOUNGE CHAIR (Opposite Radio, Facing Ocean) ---
  const patioChairX = -2.42;
  const patioChairZ = porchZStart + 1.02;
  const patioChair = new THREE.Group();
  patioChair.position.set(patioChairX, 0, patioChairZ);
  patioChair.rotation.y = 0.14; // Facing South (+Z) toward open ocean with gentle inward warmth toward radio
  group.add(patioChair);

  // Subtle weathered teak side drink rest / coaster pad on right armrest + woven outdoor cushion fabric
  const cushionCanvasMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6dac5,
      map: mats.quilt.map,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.18,
    }),
  );
  const cushionAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b6e78,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.16,
    }),
  );

  // Four sturdy tapered teak legs (angled slightly rearward for coastal Adirondack/lounge posture)
  for (const side of [-1, 1]) {
    // Front vertical support post rising to armrest
    addTrackedBox(track, 0.068, 0.62, 0.068, side * 0.36, 0.31, 0.30, mats.teakTimber, patioChair);
    // Rear sloped lounge leg supporting reclined backrest
    const backLeg = new THREE.Mesh(track(new THREE.BoxGeometry(0.068, 0.56, 0.072)), mats.teakTimber);
    backLeg.position.set(side * 0.36, 0.25, -0.28);
    backLeg.rotation.x = 0.18;
    backLeg.castShadow = true;
    backLeg.receiveShadow = true;
    patioChair.add(backLeg);
    // Lower side stretcher rail connecting front & rear legs
    const stretcher = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.068, 0.66)), mats.teakTimber);
    stretcher.position.set(side * 0.36, 0.17, 0.01);
    stretcher.castShadow = true;
    patioChair.add(stretcher);
    // Sloped seat frame side rail (slightly higher at knees for ergonomic lounging!)
    const seatRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.078, 0.68)), mats.shutterWood);
    seatRail.position.set(side * 0.36, 0.39, 0.01);
    seatRail.rotation.x = -0.09;
    seatRail.castShadow = true;
    patioChair.add(seatRail);
    // Wide sculpted wooden armrest paddles
    const armRest = new THREE.Mesh(track(new THREE.BoxGeometry(0.115, 0.042, 0.74)), mats.floorWood);
    armRest.position.set(side * 0.38, 0.635, 0.0);
    armRest.rotation.x = -0.04;
    armRest.castShadow = true;
    armRest.receiveShadow = true;
    patioChair.add(armRest);
    // Under-arm diagonal knee brace
    const brace = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.20, 0.045)), mats.teakTimber);
    brace.position.set(side * 0.36, 0.52, 0.22);
    brace.rotation.x = -0.45;
    patioChair.add(brace);
  }

  // Front & rear cross apron rails
  addTrackedBox(track, 0.74, 0.075, 0.052, 0, 0.41, 0.31, mats.teakTimber, patioChair);
  addTrackedBox(track, 0.74, 0.075, 0.052, 0, 0.35, -0.29, mats.teakTimber, patioChair);

  // Slatted teak wooden seat deck (6 breathable outdoor slats)
  for (let s = 0; s < 6; s++) {
    const sz = -0.24 + s * 0.105;
    const sy = 0.39 + (s - 2.5) * 0.009;
    addTrackedBox(track, 0.68, 0.026, 0.078, 0, sy, sz, mats.shutterWood, patioChair, false);
  }

  // Reclined slatted teak backrest frame (18-degree natural relaxation angle!)
  const backrestGroup = new THREE.Group();
  backrestGroup.position.set(0, 0.37, -0.29);
  backrestGroup.rotation.x = -0.28;
  patioChair.add(backrestGroup);

  for (const side of [-1, 1]) {
    addTrackedBox(track, 0.062, 0.76, 0.058, side * 0.35, 0.38, 0, mats.teakTimber, backrestGroup);
  }
  addTrackedBox(track, 0.76, 0.075, 0.055, 0, 0.73, 0, mats.floorWood, backrestGroup);
  addTrackedBox(track, 0.68, 0.058, 0.048, 0, 0.14, 0, mats.teakTimber, backrestGroup, false);
  for (let bx = -0.25; bx <= 0.26; bx += 0.10) {
    addTrackedBox(track, 0.068, 0.58, 0.024, bx, 0.43, 0, mats.shutterWood, backrestGroup, false);
  }

  // Comfortable Weather-Resistant Outdoor Seat Cushion & Supportive Back Cushion
  const seatCushion = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.64, 0.088, 0.58)),
    cushionCanvasMat,
  );
  seatCushion.position.set(0, 0.455, 0.02);
  seatCushion.rotation.x = -0.09;
  seatCushion.castShadow = true;
  seatCushion.receiveShadow = true;
  patioChair.add(seatCushion);

  const backCushion = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.62, 0.52, 0.095)),
    cushionCanvasMat,
  );
  backCushion.position.set(0, 0.36, 0.065);
  backCushion.castShadow = true;
  backCushion.receiveShadow = true;
  backrestGroup.add(backCushion);

  // Small ocean-teal lumbar throw pillow resting snugly in the chair
  const lumbarPillow = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.42, 0.21, 0.085)),
    cushionAccentMat,
  );
  lumbarPillow.position.set(0.02, 0.17, 0.125);
  lumbarPillow.rotation.z = -0.05;
  lumbarPillow.castShadow = true;
  backrestGroup.add(lumbarPillow);

  return {
    bedGroup,
    lampGroup,
    porchLanternGroup,
    chestGroup,
    oceanChair,
    radioGroup,
    dialNeedle,
    interiorLight,
    porchLight,
    windowFillLight,
    pendantLight,
    pendantBulbMat,
    clockHourHand,
    clockMinuteHand,
    tableX,
    tableZ,
    patioTableX,
    patioTableZ,
    patioChair,
    patioChairX,
    patioChairZ,
  };
}
