import * as THREE from 'three';
import { FISH_SPECIES, type FishSpeciesId } from './fishingCatalog';
import { ALL_FRESHWATER_SPOTS, WATER_LEVEL } from './terrainMath';
import { ISLANDS_META } from './islandsConfig';
import { SHIPWRECK_POS } from './shipwreck';

export interface Fish3DModelRig {
  speciesId: FishSpeciesId;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  tailPivot: THREE.Group;
  leftFin: THREE.Object3D | null;
  rightFin: THREE.Object3D | null;
  eelSegments?: THREE.Group[];
  wingLeft?: THREE.Object3D;
  wingRight?: THREE.Object3D;
  dispose: () => void;
}

const textureCache = new Map<FishSpeciesId, THREE.CanvasTexture>();

/**
 * Generates a detailed procedural PBR scale/stripe/spot CanvasTexture uniquely tailored per species.
 */
function getSpeciesSkinTexture(speciesId: FishSpeciesId): THREE.CanvasTexture {
  const existing = textureCache.get(speciesId);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const sp = FISH_SPECIES[speciesId];

  // Vertical dorsal-to-belly natural countershading gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, sp.accentHex);
  grad.addColorStop(0.35, sp.primaryHex);
  grad.addColorStop(0.74, sp.secondaryHex);
  grad.addColorStop(1, '#eef2f5');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Subtle overlapping scale texture across flanks
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  for (let row = 0; row < 12; row++) {
    const y = 8 + row * 10;
    for (let col = 0; col < 20; col++) {
      const x = col * 14 + (row % 2 === 0 ? 0 : 7);
      ctx.beginPath();
      ctx.arc(x, y, 5.5, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
    }
  }

  // Species-specific natural markings
  if (speciesId === 'clownfish') {
    ctx.fillStyle = sp.primaryHex;
    ctx.fillRect(0, 0, 256, 128);
    // 3 iconic pearl-white vertical saddle bands with crisp black borders
    for (const bx of [54, 126, 202]) {
      ctx.fillStyle = '#181412';
      ctx.fillRect(bx - 16, 0, 32, 128);
      ctx.fillStyle = '#faf6ee';
      ctx.fillRect(bx - 12, 0, 24, 128);
    }
  } else if (speciesId === 'butterflyfish') {
    // Diagonal dark chevron lines + iconic black eye band + dark ocellus spot near tail
    ctx.strokeStyle = 'rgba(40, 38, 32, 0.24)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(55 + i * 22, 0);
      ctx.lineTo(95 + i * 22, 128);
      ctx.stroke();
    }
    ctx.fillStyle = '#1d1f24';
    ctx.fillRect(36, 0, 18, 128);
    ctx.beginPath();
    ctx.arc(198, 42, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#faf6e8';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(198, 42, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#1d1f24';
    ctx.fill();
  } else if (speciesId === 'mackerel') {
    // Wavy dark teal pelagic tiger stripes along upper back
    ctx.strokeStyle = '#123345';
    ctx.lineWidth = 5;
    for (let x = 24; x < 236; x += 17) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x + 7, 26, x - 4, 52);
      ctx.stroke();
    }
  } else if (speciesId === 'coral_grouper') {
    // Jewel-like turquoise reef spots across reddish-ochre skin
    for (let i = 0; i < 65; i++) {
      const sx = ((i * 73) % 236) + 10;
      const sy = ((i * 47) % 100) + 12;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#255261';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = '#53c8de';
      ctx.fill();
    }
  } else if (speciesId === 'barracuda') {
    // Dark vertical predatory chevron bars along silver flanks
    ctx.fillStyle = 'rgba(26, 40, 48, 0.55)';
    for (let x = 44; x < 224; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.lineTo(x + 7, 4);
      ctx.lineTo(x + 3, 66);
      ctx.lineTo(x - 2, 66);
      ctx.closePath();
      ctx.fill();
    }
  } else if (speciesId === 'reef_lionfish') {
    // Bold maroon & cream zebra stripes
    ctx.fillStyle = '#f5ead6';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#7d1e1e';
    for (let x = 10; x < 246; x += 22) {
      ctx.fillRect(x, 0, 11, 128);
    }
  } else if (speciesId === 'yellowfin_tuna') {
    // Bright iridescent golden lateral stripe separating cobalt back and silver belly
    ctx.fillStyle = '#f5cc3b';
    ctx.fillRect(28, 48, 210, 10);
  } else if (speciesId === 'moray_eel') {
    // Mottled mossy emerald-and-olive skin dappling
    for (let i = 0; i < 90; i++) {
      const sx = (i * 53) % 256;
      const sy = (i * 37) % 128;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(24, 52, 28, 0.35)' : 'rgba(168, 204, 110, 0.28)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 9, 5, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (speciesId === 'spotted_stingray') {
    // Deep slate-indigo dorsal skin speckled with luminous pale ocelli spots
    ctx.fillStyle = '#293e54';
    ctx.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 85; i++) {
      const sx = ((i * 67) % 236) + 10;
      const sy = ((i * 41) % 108) + 10;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.8 + (i % 3), 0, Math.PI * 2);
      ctx.fillStyle = '#e8f1f7';
      ctx.fill();
    }
  } else {
    // Subtle shimmering lateral line for sardine, red_snapper, silver_seabass
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(46, 54);
    ctx.quadraticCurveTo(130, 44, 224, 58);
    ctx.stroke();
  }

  // Gill operculum curve near head
  if (speciesId !== 'spotted_stingray') {
    ctx.strokeStyle = 'rgba(18, 22, 26, 0.35)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(62, 66, 26, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  textureCache.set(speciesId, tex);
  return tex;
}

function makeExtrudedFin(
  points: [number, number][],
  thickness = 0.008,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.25,
    bevelSize: thickness * 0.25,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

/**
 * Builds a unique sculpted 3D fish model for any of the 12 Island Life species.
 * Nose points along -Z, tail points along +Z, dorsal up along +Y.
 */
export function createFish3DModel(
  speciesId: FishSpeciesId,
  scaleFactor = 1.0,
): Fish3DModelRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const sp = FISH_SPECIES[speciesId];
  const skinTex = getSpeciesSkinTexture(speciesId);

  const root = new THREE.Group();
  root.scale.setScalar(scaleFactor);
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const tailPivot = new THREE.Group();

  const bodyMat = track(
    new THREE.MeshStandardMaterial({
      map: skinTex,
      roughness: speciesId === 'moray_eel' ? 0.32 : 0.24,
      metalness:
        speciesId === 'sardine' ||
        speciesId === 'mackerel' ||
        speciesId === 'barracuda' ||
        speciesId === 'silver_seabass'
          ? 0.36
          : 0.14,
      envMapIntensity: 0.72,
    }),
  );

  const finMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(
        speciesId === 'yellowfin_tuna'
          ? '#f5cb38'
          : speciesId === 'butterflyfish'
            ? '#f5ca42'
            : speciesId === 'clownfish'
              ? '#ed7628'
              : speciesId === 'reef_lionfish'
                ? '#f0dec4'
                : sp.primaryHex,
      ),
      roughness: 0.34,
      metalness: 0.12,
      transparent: true,
      opacity: speciesId === 'reef_lionfish' ? 0.92 : 0.84,
      side: THREE.DoubleSide,
    }),
  );

  const irisMat = track(new THREE.MeshStandardMaterial({ color: 0xe6c86e, roughness: 0.18 }));
  const pupilMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.06, metalness: 0.2 }));

  const addEyes = (parent: THREE.Object3D, xOff: number, yOff: number, zOff: number, radius: number) => {
    for (const side of [-1, 1]) {
      const iris = new THREE.Mesh(track(new THREE.SphereGeometry(radius, 10, 8)), irisMat);
      iris.position.set(side * xOff, yOff, zOff);
      parent.add(iris);
      const pupil = new THREE.Mesh(track(new THREE.SphereGeometry(radius * 0.62, 8, 6)), pupilMat);
      pupil.position.set(side * (xOff + radius * 0.48), yOff, zOff - radius * 0.12);
      parent.add(pupil);
    }
  };

  let leftFin: THREE.Object3D | null = null;
  let rightFin: THREE.Object3D | null = null;
  let eelSegments: THREE.Group[] | undefined;
  let wingLeft: THREE.Object3D | undefined;
  let wingRight: THREE.Object3D | undefined;

  if (speciesId === 'spotted_stingray') {
    // --- UNIQUE DIAMOND WINGED STINGRAY ANATOMY ---
    const discCore = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 18, 14)), bodyMat);
    discCore.scale.set(1.15, 0.26, 1.55);
    bodyPivot.add(discCore);

    const bellyMat = track(new THREE.MeshStandardMaterial({ color: 0xe9eef2, roughness: 0.38 }));
    const underside = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 14, 10)), bellyMat);
    underside.scale.set(1.05, 0.16, 1.38);
    underside.position.y = -0.022;
    bodyPivot.add(underside);

    // Sculpted sweeping pectoral wing discs (left & right hinged for graceful underwater wingbeat!)
    const wingGeo = track(
      makeExtrudedFin(
        [
          [0, -0.22],
          [0.42, 0.04],
          [0.24, 0.22],
          [0, 0.24],
        ],
        0.024,
      ),
    );
    wingGeo.rotateX(Math.PI / 2);

    const wL = new THREE.Group();
    wL.position.set(-0.08, 0, 0);
    const wingMeshL = new THREE.Mesh(wingGeo, bodyMat);
    wingMeshL.scale.x = -1;
    wL.add(wingMeshL);
    bodyPivot.add(wL);
    wingLeft = wL;

    const wR = new THREE.Group();
    wR.position.set(0.08, 0, 0);
    const wingMeshR = new THREE.Mesh(wingGeo, bodyMat);
    wR.add(wingMeshR);
    bodyPivot.add(wR);
    wingRight = wR;

    // Prominent duck-bill eagle ray snout + raised dorsal eyes
    const snout = new THREE.Mesh(track(new THREE.ConeGeometry(0.065, 0.14, 10)), bodyMat);
    snout.rotation.x = -Math.PI / 2;
    snout.scale.set(1.1, 1.0, 0.45);
    snout.position.set(0, -0.005, -0.28);
    bodyPivot.add(snout);
    addEyes(bodyPivot, 0.065, 0.044, -0.15, 0.017);

    // Long whip tail with defensive barb
    tailPivot.position.set(0, 0, 0.24);
    bodyPivot.add(tailPivot);
    const whip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.003, 0.018, 0.62, 8)), bodyMat);
    whip.rotation.x = Math.PI / 2;
    whip.position.z = 0.31;
    tailPivot.add(whip);
    const barb = new THREE.Mesh(track(new THREE.ConeGeometry(0.006, 0.055, 5)), bellyMat);
    barb.rotation.x = Math.PI * 0.32;
    barb.position.set(0, 0.02, 0.09);
    tailPivot.add(barb);
  } else if (speciesId === 'moray_eel') {
    // --- UNIQUE 5-SEGMENT ARTICULATED SERPENTINE EEL ANATOMY ---
    eelSegments = [];
    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.072, 14, 12)), bodyMat);
    head.scale.set(0.74, 0.92, 1.78);
    head.position.set(0, 0, -0.08);
    bodyPivot.add(head);

    // Fierce narrow lower jaw + bright eyes
    const jaw = new THREE.Mesh(track(new THREE.BoxGeometry(0.062, 0.024, 0.13)), bodyMat);
    jaw.position.set(0, -0.036, -0.13);
    jaw.rotation.x = 0.14;
    bodyPivot.add(jaw);
    addEyes(bodyPivot, 0.044, 0.022, -0.14, 0.014);

    let parent: THREE.Object3D = bodyPivot;
    const segRadii = [0.062, 0.058, 0.05, 0.038, 0.024];
    const segLens = [0.16, 0.16, 0.16, 0.16, 0.15];
    for (let i = 0; i < segRadii.length; i++) {
      const segPivot = new THREE.Group();
      segPivot.position.set(0, 0, i === 0 ? 0.02 : segLens[i - 1]);
      parent.add(segPivot);
      eelSegments.push(segPivot);

      const segBody = new THREE.Mesh(
        track(new THREE.CylinderGeometry(segRadii[i] * 0.88, segRadii[i], segLens[i] + 0.02, 10)),
        bodyMat,
      );
      segBody.rotation.x = Math.PI / 2;
      segBody.scale.set(0.66, 1, 1.12);
      segBody.position.z = segLens[i] * 0.5;
      segPivot.add(segBody);

      // Continuous ribbon dorsal crest fin running along the entire spine
      const crest = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.008, 0.048 * (1 - i * 0.11), segLens[i] + 0.01)),
        finMat,
      );
      crest.position.set(0, segRadii[i] * 0.92, segLens[i] * 0.5);
      segPivot.add(crest);

      parent = segPivot;
    }
    tailPivot.position.set(0, 0, 0.14);
    parent.add(tailPivot);
  } else {
    // --- SCULPTED SPECIES-SPECIFIC TELEOST BODY PROFILES ---
    interface ProfileParams {
      rx: number;
      ry: number;
      rz: number;
      tailFork: number;
      tailSize: number;
      dorsalPts: [number, number][];
      analPts: [number, number][];
      pecLen: number;
      snoutLen: number;
      lionSpines?: boolean;
      tunaFinlets?: boolean;
    }

    const profiles: Record<Exclude<FishSpeciesId, 'spotted_stingray' | 'moray_eel'>, ProfileParams> = {
      sardine: {
        rx: 0.038,
        ry: 0.068,
        rz: 0.21,
        tailFork: 0.45,
        tailSize: 0.08,
        dorsalPts: [[-0.02, 0], [0.05, 0.052], [0.07, 0]],
        analPts: [[0.05, 0], [0.09, -0.028], [0.12, 0]],
        pecLen: 0.055,
        snoutLen: 0.04,
      },
      mackerel: {
        rx: 0.052,
        ry: 0.082,
        rz: 0.27,
        tailFork: 0.62,
        tailSize: 0.11,
        dorsalPts: [[-0.07, 0], [-0.01, 0.065], [0.03, 0]],
        analPts: [[0.06, 0], [0.11, -0.042], [0.14, 0]],
        pecLen: 0.072,
        snoutLen: 0.06,
        tunaFinlets: true,
      },
      clownfish: {
        rx: 0.052,
        ry: 0.095,
        rz: 0.16,
        tailFork: 0.0,
        tailSize: 0.078,
        dorsalPts: [[-0.06, 0], [-0.02, 0.06], [0.07, 0.055], [0.09, 0]],
        analPts: [[0.02, 0], [0.06, -0.045], [0.1, 0]],
        pecLen: 0.068,
        snoutLen: 0.02,
      },
      butterflyfish: {
        rx: 0.036,
        ry: 0.145,
        rz: 0.175,
        tailFork: 0.08,
        tailSize: 0.076,
        dorsalPts: [[-0.06, 0], [0.02, 0.085], [0.11, 0.045], [0.12, 0]],
        analPts: [[0.01, 0], [0.07, -0.075], [0.12, 0]],
        pecLen: 0.062,
        snoutLen: 0.058,
      },
      red_snapper: {
        rx: 0.068,
        ry: 0.125,
        rz: 0.28,
        tailFork: 0.28,
        tailSize: 0.12,
        dorsalPts: [[-0.1, 0], [-0.04, 0.078], [0.12, 0.056], [0.16, 0]],
        analPts: [[0.04, 0], [0.1, -0.058], [0.16, 0]],
        pecLen: 0.095,
        snoutLen: 0.065,
      },
      silver_seabass: {
        rx: 0.066,
        ry: 0.112,
        rz: 0.31,
        tailFork: 0.2,
        tailSize: 0.125,
        dorsalPts: [[-0.09, 0], [-0.03, 0.078], [0.04, 0.02], [0.11, 0.068], [0.17, 0]],
        analPts: [[0.07, 0], [0.12, -0.052], [0.18, 0]],
        pecLen: 0.088,
        snoutLen: 0.07,
      },
      coral_grouper: {
        rx: 0.096,
        ry: 0.142,
        rz: 0.32,
        tailFork: -0.1,
        tailSize: 0.135,
        dorsalPts: [[-0.12, 0], [-0.06, 0.072], [0.15, 0.068], [0.19, 0]],
        analPts: [[0.06, 0], [0.13, -0.062], [0.19, 0]],
        pecLen: 0.112,
        snoutLen: 0.055,
      },
      barracuda: {
        rx: 0.058,
        ry: 0.078,
        rz: 0.48,
        tailFork: 0.56,
        tailSize: 0.145,
        dorsalPts: [[0.14, 0], [0.21, 0.074], [0.26, 0]],
        analPts: [[0.15, 0], [0.22, -0.068], [0.27, 0]],
        pecLen: 0.085,
        snoutLen: 0.14,
      },
      reef_lionfish: {
        rx: 0.062,
        ry: 0.102,
        rz: 0.21,
        tailFork: -0.08,
        tailSize: 0.105,
        dorsalPts: [[-0.08, 0], [0.02, 0.075], [0.12, 0]],
        analPts: [[0.04, 0], [0.1, -0.055], [0.14, 0]],
        pecLen: 0.14,
        snoutLen: 0.045,
        lionSpines: true,
      },
      yellowfin_tuna: {
        rx: 0.118,
        ry: 0.165,
        rz: 0.46,
        tailFork: 0.72,
        tailSize: 0.22,
        dorsalPts: [[0.02, 0], [0.09, 0.21], [0.14, 0.05], [0.16, 0]],
        analPts: [[0.04, 0], [0.11, -0.195], [0.16, -0.04], [0.18, 0]],
        pecLen: 0.185,
        snoutLen: 0.095,
        tunaFinlets: true,
      },
    };

    const p = profiles[speciesId];

    // Sculpted fusiform body (smooth high-seg ellipsoid + tapered tail peduncle)
    const torso = new THREE.Mesh(track(new THREE.SphereGeometry(1, 20, 14)), bodyMat);
    torso.scale.set(p.rx, p.ry, p.rz);
    bodyPivot.add(torso);

    // Tapered snout / head cone
    const snout = new THREE.Mesh(
      track(new THREE.ConeGeometry(p.ry * 0.56, p.snoutLen * 1.4, 12)),
      bodyMat,
    );
    snout.rotation.x = -Math.PI / 2;
    snout.scale.set(p.rx / p.ry, 1, 1);
    snout.position.set(0, -p.ry * 0.05, -p.rz * 0.82 - p.snoutLen * 0.3);
    bodyPivot.add(snout);

    // Eyes placed proportionally near anterior head
    addEyes(
      bodyPivot,
      p.rx * 0.72,
      p.ry * 0.26,
      -p.rz * 0.58 - p.snoutLen * 0.18,
      Math.max(0.011, p.ry * 0.17),
    );

    // Dorsal Fin (extruded thin airfoil, rotated into YZ plane)
    const dorsalGeo = track(makeExtrudedFin(p.dorsalPts, 0.008));
    dorsalGeo.rotateY(Math.PI / 2);
    const dorsalFin = new THREE.Mesh(dorsalGeo, finMat);
    dorsalFin.position.set(0, p.ry * 0.86, 0);
    bodyPivot.add(dorsalFin);

    // Anal Fin
    const analGeo = track(makeExtrudedFin(p.analPts, 0.008));
    analGeo.rotateY(Math.PI / 2);
    const analFin = new THREE.Mesh(analGeo, finMat);
    analFin.position.set(0, -p.ry * 0.78, 0);
    bodyPivot.add(analFin);

    // Pectoral Fins (left + right, gently articulated!)
    const pecGeo = track(
      makeExtrudedFin(
        [
          [0, 0],
          [p.pecLen, -p.pecLen * 0.22],
          [p.pecLen * 0.76, -p.pecLen * 0.62],
          [0, -p.pecLen * 0.28],
        ],
        0.006,
      ),
    );
    pecGeo.rotateX(Math.PI * 0.45);

    const pL = new THREE.Mesh(pecGeo, finMat);
    pL.scale.x = -1;
    pL.position.set(-p.rx * 0.86, -p.ry * 0.24, -p.rz * 0.22);
    pL.rotation.y = 0.45;
    bodyPivot.add(pL);
    leftFin = pL;

    const pR = new THREE.Mesh(pecGeo, finMat);
    pR.position.set(p.rx * 0.86, -p.ry * 0.24, -p.rz * 0.22);
    pR.rotation.y = -0.45;
    bodyPivot.add(pR);
    rightFin = pR;

    // Dramatic ornate radiating spines for Crimson Lionfish!
    if (p.lionSpines) {
      const spineMat = track(
        new THREE.MeshStandardMaterial({ color: 0xf4e4c8, roughness: 0.4 }),
      );
      for (let si = 0; si < 9; si++) {
        const angle = -0.75 + (si / 8) * 1.65;
        const spine = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.0018, 0.0052, 0.22, 6)),
          spineMat,
        );
        spine.position.set(0, p.ry * 0.8 + Math.cos(angle) * 0.08, -0.09 + si * 0.028);
        spine.rotation.x = angle * 0.65;
        bodyPivot.add(spine);
      }
      // Ornate fanned pectoral plumes
      for (const side of [-1, 1]) {
        for (let fi = 0; fi < 4; fi++) {
          const plume = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.002, 0.005, 0.19, 5)),
            spineMat,
          );
          plume.position.set(side * (p.rx + 0.05), -0.01, -0.04 + fi * 0.032);
          plume.rotation.z = side * (1.05 + fi * 0.12);
          plume.rotation.y = -side * (0.2 + fi * 0.14);
          bodyPivot.add(plume);
        }
      }
    }

    // Yellowfin Tuna / Mackerel dorsal & ventral finlets
    if (p.tunaFinlets) {
      const finletMat = track(
        new THREE.MeshStandardMaterial({ color: 0xf4cd3b, roughness: 0.3 }),
      );
      for (let i = 0; i < 5; i++) {
        const zPos = p.rz * 0.42 + i * (p.rz * 0.1);
        const topF = new THREE.Mesh(track(new THREE.ConeGeometry(0.011, 0.026, 4)), finletMat);
        topF.position.set(0, p.ry * (0.6 - i * 0.08), zPos);
        const botF = new THREE.Mesh(track(new THREE.ConeGeometry(0.011, 0.024, 4)), finletMat);
        botF.rotation.z = Math.PI;
        botF.position.set(0, -p.ry * (0.56 - i * 0.08), zPos);
        bodyPivot.add(topF, botF);
      }
    }

    // Caudal Tail Peduncle & Shaped Tail Fin
    tailPivot.position.set(0, 0, p.rz * 0.88);
    bodyPivot.add(tailPivot);

    const peduncle = new THREE.Mesh(
      track(new THREE.CylinderGeometry(p.ry * 0.18, p.ry * 0.36, p.rz * 0.32, 8)),
      bodyMat,
    );
    peduncle.rotation.x = Math.PI / 2;
    peduncle.position.z = p.rz * 0.08;
    tailPivot.add(peduncle);

    const ts = p.tailSize;
    const notch = p.tailFork >= 0 ? ts * (1 - p.tailFork * 0.65) : ts * 1.18;
    const tailPts: [number, number][] = [
      [0, 0.012],
      [ts * 1.05, ts * 0.92],
      [notch * 0.68, 0],
      [ts * 1.05, -ts * 0.92],
      [0, -0.012],
    ];
    const tailGeo = track(makeExtrudedFin(tailPts, 0.008));
    tailGeo.rotateY(-Math.PI / 2);
    const tailFin = new THREE.Mesh(tailGeo, finMat);
    tailFin.position.z = p.rz * 0.18;
    tailPivot.add(tailFin);
  }

  return {
    speciesId,
    root,
    bodyPivot,
    tailPivot,
    leftFin,
    rightFin,
    eelSegments,
    wingLeft,
    wingRight,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Animates biological tail/body/wing locomotion for any of the 12 3D fish species.
 */
export function animateFish3DModel(
  rig: Fish3DModelRig,
  time: number,
  swimSpeed = 1.0,
  struggleAmount = 0,
): void {
  const freq = (4.8 + swimSpeed * 3.4) * (1 + struggleAmount * 1.45);
  const amp = 0.24 + struggleAmount * 0.36;

  if (rig.speciesId === 'spotted_stingray' && rig.wingLeft && rig.wingRight) {
    const flap = Math.sin(time * (2.8 + swimSpeed * 1.6 + struggleAmount * 3.5)) * (0.34 + struggleAmount * 0.24);
    rig.wingLeft.rotation.z = flap;
    rig.wingRight.rotation.z = -flap;
    rig.tailPivot.rotation.y = Math.sin(time * 3.4) * 0.18;
    rig.bodyPivot.rotation.x = Math.cos(time * 2.8) * 0.06;
    return;
  }

  if (rig.speciesId === 'moray_eel' && rig.eelSegments) {
    rig.bodyPivot.rotation.y = Math.sin(time * freq * 0.6) * (0.14 + struggleAmount * 0.16);
    for (let i = 0; i < rig.eelSegments.length; i++) {
      rig.eelSegments[i].rotation.y = Math.sin(time * freq * 0.72 - i * 0.85) * (0.3 + i * 0.05 + struggleAmount * 0.2);
    }
    return;
  }

  rig.bodyPivot.rotation.y = Math.sin(time * freq) * amp * 0.28;
  rig.tailPivot.rotation.y = Math.sin(time * freq - 0.95) * amp * 1.25;
  if (rig.leftFin && rig.rightFin) {
    const finWave = Math.sin(time * freq * 0.75) * (0.18 + struggleAmount * 0.18);
    rig.leftFin.rotation.z = finWave;
    rig.rightFin.rotation.z = -finWave;
  }
}

export interface UnderwaterFishSystem {
  update: (dt: number, time: number, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

interface AmbientFishAgent {
  rig: Fish3DModelRig;
  centerX: number;
  centerZ: number;
  waterY: number;
  orbitRadius: number;
  angle: number;
  angularSpeed: number;
  depthOffset: number;
  phase: number;
}

/**
 * Populates realistic ambient underwater fish swimming below the surface near beaches,
 * wooden docks, rocky reefs, the shipwreck, and freshwater lagoons — strictly below water!
 */
export function createUnderwaterFishSystem(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
): UnderwaterFishSystem {
  const group = new THREE.Group();
  group.name = 'UnderwaterFishSchools';
  scene.add(group);

  const agents: AmbientFishAgent[] = [];

  const habitats: {
    x: number;
    z: number;
    waterY: number;
    radius: number;
    count: number;
    species: FishSpeciesId[];
    scale: number;
  }[] = [
    // Home Island Wooden Boat Dock shallows
    {
      x: ISLANDS_META.home.dock.tipX + 1.5,
      z: ISLANDS_META.home.dock.tipZ + 2.5,
      waterY: WATER_LEVEL,
      radius: 6.5,
      count: 7,
      species: ['sardine', 'mackerel', 'red_snapper', 'butterflyfish'],
      scale: 1.05,
    },
    // Home Island South Beach clear surf
    {
      x: -2.0,
      z: 49.0,
      waterY: WATER_LEVEL,
      radius: 9.0,
      count: 7,
      species: ['sardine', 'clownfish', 'butterflyfish', 'silver_seabass'],
      scale: 0.98,
    },
    // Shipwreck Shoals reef (rich tropical diversity)
    {
      x: SHIPWRECK_POS.x - 2.0,
      z: SHIPWRECK_POS.z + 9.5,
      waterY: WATER_LEVEL,
      radius: 8.5,
      count: 8,
      species: ['clownfish', 'red_snapper', 'coral_grouper', 'reef_lionfish', 'barracuda'],
      scale: 1.15,
    },
    // East Rocky Coast cove
    {
      x: 42.0,
      z: 34.0,
      waterY: WATER_LEVEL,
      radius: 7.5,
      count: 6,
      species: ['butterflyfish', 'coral_grouper', 'mackerel', 'spotted_stingray'],
      scale: 1.1,
    },
    // Deeper ocean near Home dock boat berth
    {
      x: 24.0,
      z: 66.0,
      waterY: WATER_LEVEL,
      radius: 10.0,
      count: 5,
      species: ['yellowfin_tuna', 'barracuda', 'mackerel', 'spotted_stingray'],
      scale: 1.2,
    },
    // Freshwater ponds & outer island lagoons
    ...ALL_FRESHWATER_SPOTS.slice(0, 4).map((spot) => ({
      x: spot.x,
      z: spot.z,
      waterY: spot.waterY,
      radius: Math.max(2.2, spot.radius * 0.56),
      count: 3,
      species: ['silver_seabass', 'sardine', 'butterflyfish'] as FishSpeciesId[],
      scale: 0.9,
    })),
  ];

  let seed = 17;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const hab of habitats) {
    for (let i = 0; i < hab.count; i++) {
      const speciesId = hab.species[i % hab.species.length];
      const sc = hab.scale * (0.82 + nextRand() * 0.36);
      const rig = createFish3DModel(speciesId, sc);
      group.add(rig.root);

      const angle = (i / hab.count) * Math.PI * 2 + nextRand() * 0.8;
      const orbitRadius = Math.max(1.4, hab.radius * (0.38 + nextRand() * 0.62));
      const dir = nextRand() > 0.5 ? 1 : -1;
      const angularSpeed = dir * (0.22 + nextRand() * 0.28);

      agents.push({
        rig,
        centerX: hab.x,
        centerZ: hab.z,
        waterY: hab.waterY,
        orbitRadius,
        angle,
        angularSpeed,
        depthOffset: 0.42 + nextRand() * 0.95,
        phase: nextRand() * Math.PI * 2,
      });
    }
  }

  const update: UnderwaterFishSystem['update'] = (dt, time, playerPos) => {
    for (const agent of agents) {
      // Distance cull far outer-island schools for crisp framerate
      const dSq =
        (agent.centerX - playerPos.x) * (agent.centerX - playerPos.x) +
        (agent.centerZ - playerPos.z) * (agent.centerZ - playerPos.z);
      const visible = dSq < 95 * 95;
      agent.rig.root.visible = visible;
      if (!visible) continue;

      agent.angle += agent.angularSpeed * dt;
      const wobbleR = agent.orbitRadius + Math.sin(time * 0.7 + agent.phase) * 0.75;
      const x = agent.centerX + Math.cos(agent.angle) * wobbleR;
      const z = agent.centerZ + Math.sin(agent.angle) * wobbleR;

      const bedY = groundHeightAt(x, z);
      // Strictly clamp underwater: never break surface, never sink into sand!
      const maxY = agent.waterY - 0.34;
      const minY = bedY + 0.24;
      if (minY >= maxY - 0.04) {
        agent.rig.root.visible = false;
        continue;
      }
      const desiredY = agent.waterY - agent.depthOffset + Math.sin(time * 1.1 + agent.phase) * 0.12;
      const y = THREE.MathUtils.clamp(desiredY, minY, maxY);

      // Compute forward swim tangent (-Z is nose forward in fish model space)
      const vx = -Math.sin(agent.angle) * agent.angularSpeed;
      const vz = Math.cos(agent.angle) * agent.angularSpeed;
      const headingYaw = Math.atan2(-vx, -vz);

      agent.rig.root.position.set(x, y, z);
      agent.rig.root.rotation.set(0, headingYaw, 0);
      animateFish3DModel(agent.rig, time + agent.phase, 0.95, 0);
    }
  };

  return {
    update,
    dispose: () => {
      scene.remove(group);
      agents.forEach((a) => a.rig.dispose());
    },
  };
}
