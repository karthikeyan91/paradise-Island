import * as THREE from 'three';
import {
  GRASSLAND_ISLAND_CENTER,
  GRASSLAND_WATERHOLES,
  RAINFOREST_ISLAND_CENTER,
  RAINFOREST_LAGOONS,
} from './islandsConfig';
import type { AcaciaBrowseSpot, ClimbableTreeAnchor } from './newIslandsWorld';
import { groundHeightAt } from './terrainMath';
import type { TextureBundle } from './textures';

export interface NewWildlifeCallbacks {
  onMonkeyCall?: (dist: number) => void;
  onLemurCall?: (dist: number) => void;
  onHippoGrunt?: (dist: number) => void;
  onTigerGrowl?: (dist: number) => void;
  onZebraSnort?: (dist: number) => void;
  onHippoPushPlayer?: (pushX: number, pushZ: number) => void;
}

export interface NewIslandsWildlifeSystem {
  group: THREE.Group;
  update: (
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    isRaining: boolean,
    callbacks?: NewWildlifeCallbacks,
  ) => void;
  getAnimalPositions: () => { kind: string; x: number; z: number }[];
  dispose: () => void;
}

function seededRand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSpeciesTextures(track: <T extends { dispose: () => void }>(d: T) => T) {
  const rand = seededRand(4051);

  // 1. Monkey warm chestnut-brown textured fur
  const monkeyFur = track(
    createCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#5c3d28';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const l = 6 + rand() * 12;
        const shade = rand();
        ctx.strokeStyle =
          shade > 0.65 ? '#795439' : shade > 0.3 ? '#4c311f' : '#3a2417';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 3, y + l);
        ctx.stroke();
      }
    }),
  );

  // 2. Ring-Tailed Lemur silver-grey fur & crisp black-and-white ringed tail
  const lemurFur = track(
    createCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#9b9fa4';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1500; i++) {
        const x = rand() * w;
        const y = rand() * h;
        ctx.strokeStyle = rand() > 0.5 ? '#b7bbc0' : '#73777c';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 2.5, y + 8 + rand() * 8);
        ctx.stroke();
      }
    }),
  );

  const lemurTailTex = track(
    createCanvasTex(128, 256, (ctx, w, h) => {
      const bands = 14;
      const bh = h / bands;
      for (let i = 0; i < bands; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#f0f1f2' : '#18191b';
        ctx.fillRect(0, i * bh, w, bh + 1);
      }
    }),
  );

  // 3. Hippopotamus thick wet slate-brown hide with skin folds & subtle mud speckle
  const hippoSkin = track(
    createCanvasTex(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#4f484b');
      g.addColorStop(0.55, '#64595a');
      g.addColorStop(1, '#7a6362');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Skin creases and mud flecks
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(42,35,34,0.22)' : 'rgba(135,102,96,0.16)';
        ctx.beginPath();
        ctx.ellipse(
          rand() * w,
          rand() * h,
          3 + rand() * 14,
          1.5 + rand() * 5,
          rand() * Math.PI,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(30,26,27,0.26)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 24; i++) {
        const y = (i / 24) * h + rand() * 6;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.quadraticCurveTo(w * 0.5, y + (rand() - 0.5) * 14, w, y);
        ctx.stroke();
      }
    }),
  );

  // 4. Reticulated Giraffe polygonal chestnut patches over cream network
  const giraffeCoat = track(
    createCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#efe2c6';
      ctx.fillRect(0, 0, w, h);
      // Voronoi-style polygonal spots
      const sites: { x: number; y: number; col: string }[] = [];
      const cols = ['#8c4b22', '#9c5628', '#7d411c', '#a8602c'];
      for (let gy = 0; gy < 7; gy++) {
        for (let gx = 0; gx < 7; gx++) {
          sites.push({
            x: ((gx + 0.25 + rand() * 0.5) / 7) * w,
            y: ((gy + 0.25 + rand() * 0.5) / 7) * h,
            col: cols[Math.floor(rand() * cols.length)],
          });
        }
      }
      const step = 4;
      for (let py = 0; py < h; py += step) {
        for (let px = 0; px < w; px += step) {
          let d1 = 1e9;
          let d2 = 1e9;
          let bestCol = cols[0];
          for (const s of sites) {
            // Wrap distance for seamless tiling
            let dx = Math.abs(px - s.x);
            let dy = Math.abs(py - s.y);
            if (dx > w * 0.5) dx = w - dx;
            if (dy > h * 0.5) dy = h - dy;
            const d = Math.hypot(dx, dy);
            if (d < d1) {
              d2 = d1;
              d1 = d;
              bestCol = s.col;
            } else if (d < d2) {
              d2 = d;
            }
          }
          if (d2 - d1 > 4.2) {
            ctx.fillStyle = bestCol;
            ctx.fillRect(px, py, step, step);
          }
        }
      }
    }, 2, 2),
  );

  // 5. Tiger vivid amber-orange coat with tapering organic black stripes
  const tigerCoat = track(
    createCanvasTex(256, 256, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#c8671c');
      grad.addColorStop(0.58, '#de7f27');
      grad.addColorStop(0.84, '#e9b06d');
      grad.addColorStop(1, '#f4ebd8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#181412';
      for (let i = 0; i < 16; i++) {
        const bx = (i / 16) * w + (rand() - 0.5) * 6;
        const stripeW = 4 + rand() * 5;
        const len = h * (0.48 + rand() * 0.36);
        ctx.beginPath();
        ctx.moveTo(bx - stripeW * 0.5, 0);
        ctx.quadraticCurveTo(
          bx + (rand() - 0.5) * 14,
          len * 0.5,
          bx + (rand() - 0.5) * 6,
          len,
        );
        ctx.quadraticCurveTo(
          bx + stripeW * 0.65,
          len * 0.45,
          bx + stripeW * 0.5,
          0,
        );
        ctx.closePath();
        ctx.fill();
      }
    }),
  );

  // 6. Zebra crisp anatomical black & off-white stripes
  const zebraCoat = track(
    createCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f3f1ea';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#171718';
      const stripes = 18;
      for (let i = 0; i < stripes; i++) {
        const x = (i / stripes) * w;
        const sw = (w / stripes) * (0.44 + (i % 3) * 0.07);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(
          x + 9,
          h * 0.33,
          x - 8,
          h * 0.66,
          x + 4,
          h,
        );
        ctx.lineTo(x + sw + 4, h);
        ctx.bezierCurveTo(
          x + sw - 7,
          h * 0.66,
          x + sw + 10,
          h * 0.33,
          x + sw,
          0,
        );
        ctx.closePath();
        ctx.fill();
      }
    }),
  );

  return { monkeyFur, lemurFur, lemurTailTex, hippoSkin, giraffeCoat, tigerCoat, zebraCoat };
}

function makeShadowDisc(
  radius: number,
  textures: TextureBundle,
  track: <T extends { dispose: () => void }>(d: T) => T,
): THREE.Mesh {
  const geo = track(new THREE.PlaneGeometry(radius * 2, radius * 2));
  geo.rotateX(-Math.PI / 2);
  const mat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.04;
  return mesh;
}

interface LimbPair {
  fl: THREE.Group;
  fr: THREE.Group;
  bl: THREE.Group;
  br: THREE.Group;
}

// =========================================================================
// 1. RAINFOREST MONKEY BUILDER
// =========================================================================
interface MonkeyActor {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  limbs: LimbPair;
  shadow: THREE.Mesh;
  state: 'forage' | 'groom' | 'climb' | 'perched' | 'leap';
  timer: number;
  treeIndex: number;
  perchIndex: number;
  climbT: number;
  leapStart: THREE.Vector3;
  leapEnd: THREE.Vector3;
  leapT: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  phase: number;
  callCooldown: number;
}

function createMonkeyRig(
  furMat: THREE.MeshStandardMaterial,
  faceMat: THREE.MeshStandardMaterial,
  eyeMat: THREE.MeshStandardMaterial,
  textures: TextureBundle,
  track: <T extends { dispose: () => void }>(d: T) => T,
) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.44;
  root.add(body);

  // Lean primate torso
  const torsoGeo = track(new THREE.CapsuleGeometry(0.14, 0.34, 6, 10));
  torsoGeo.rotateX(Math.PI * 0.46);
  const torso = new THREE.Mesh(torsoGeo, furMat);
  torso.castShadow = true;
  body.add(torso);

  // Lighter chest patch
  const chestGeo = track(new THREE.SphereGeometry(0.12, 8, 8));
  const chest = new THREE.Mesh(chestGeo, faceMat);
  chest.position.set(0, -0.02, 0.14);
  chest.scale.set(0.85, 0.9, 1.1);
  body.add(chest);

  // Head + muzzle + ears + dark eyes
  const head = new THREE.Group();
  head.position.set(0, 0.12, 0.25);
  body.add(head);

  const cranium = new THREE.Mesh(track(new THREE.SphereGeometry(0.125, 10, 10)), furMat);
  cranium.castShadow = true;
  head.add(cranium);

  const muzzle = new THREE.Mesh(track(new THREE.SphereGeometry(0.085, 8, 8)), faceMat);
  muzzle.position.set(0, -0.03, 0.08);
  muzzle.scale.set(0.92, 0.8, 1.05);
  head.add(muzzle);

  const earGeo = track(new THREE.SphereGeometry(0.042, 6, 6));
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, faceMat);
    ear.position.set(s * 0.12, 0.02, 0.01);
    ear.scale.set(0.45, 1, 0.9);
    head.add(ear);

    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.02, 6, 6)), eyeMat);
    eye.position.set(s * 0.045, 0.025, 0.11);
    head.add(eye);
  }

  // Long agile limbs
  const makeLimb = (x: number, z: number, len: number) => {
    const g = new THREE.Group();
    g.position.set(x, -0.04, z);
    const mesh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.042, len, 5, 7)), furMat);
    mesh.position.y = -len * 0.55;
    mesh.castShadow = true;
    g.add(mesh);
    const hand = new THREE.Mesh(track(new THREE.SphereGeometry(0.046, 6, 6)), faceMat);
    hand.position.y = -len - 0.03;
    hand.scale.set(1, 0.55, 1.3);
    g.add(hand);
    body.add(g);
    return g;
  };
  const limbs: LimbPair = {
    fl: makeLimb(-0.12, 0.16, 0.3),
    fr: makeLimb(0.12, 0.16, 0.3),
    bl: makeLimb(-0.11, -0.17, 0.28),
    br: makeLimb(0.11, -0.17, 0.28),
  };

  // Prehensile curling tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.04, -0.24);
  body.add(tail);
  const t1 = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.028, 0.34, 4, 6)), furMat);
  t1.rotation.x = -Math.PI * 0.36;
  t1.position.set(0, 0.12, -0.15);
  tail.add(t1);
  const t2 = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.022, 0.28, 4, 6)), furMat);
  t2.rotation.x = Math.PI * 0.22;
  t2.position.set(0, 0.26, -0.34);
  tail.add(t2);

  const shadow = makeShadowDisc(0.45, textures, track);
  root.add(shadow);

  return { root, body, head, tail, limbs, shadow };
}

// =========================================================================
// 2. RING-TAILED LEMUR BUILDER
// =========================================================================
interface LemurActor {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  limbs: LimbPair;
  shadow: THREE.Mesh;
  state: 'forage' | 'sunbathe' | 'climb' | 'perched' | 'leap';
  timer: number;
  treeIndex: number;
  perchIndex: number;
  climbT: number;
  leapStart: THREE.Vector3;
  leapEnd: THREE.Vector3;
  leapT: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  phase: number;
  callCooldown: number;
}

function createLemurRig(
  furMat: THREE.MeshStandardMaterial,
  whiteMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
  tailMat: THREE.MeshStandardMaterial,
  amberEyeMat: THREE.MeshStandardMaterial,
  textures: TextureBundle,
  track: <T extends { dispose: () => void }>(d: T) => T,
) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.42;
  root.add(body);

  const torsoGeo = track(new THREE.CapsuleGeometry(0.125, 0.36, 6, 10));
  torsoGeo.rotateX(Math.PI * 0.48);
  const torso = new THREE.Mesh(torsoGeo, furMat);
  torso.castShadow = true;
  body.add(torso);

  const belly = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 8, 8)), whiteMat);
  belly.position.set(0, -0.05, 0.04);
  belly.scale.set(0.86, 0.8, 1.45);
  body.add(belly);

  // Distinctive white face with dark eye patches and fox-like black-tipped snout
  const head = new THREE.Group();
  head.position.set(0, 0.11, 0.25);
  body.add(head);

  const skull = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 10, 10)), whiteMat);
  skull.castShadow = true;
  head.add(skull);

  const crown = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 8, 8)), furMat);
  crown.position.set(0, 0.04, -0.02);
  head.add(crown);

  const snout = new THREE.Mesh(track(new THREE.ConeGeometry(0.062, 0.14, 8)), whiteMat);
  snout.rotation.x = Math.PI * 0.5;
  snout.position.set(0, -0.02, 0.11);
  head.add(snout);

  const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.026, 6, 6)), darkMat);
  nose.position.set(0, -0.018, 0.175);
  head.add(nose);

  for (const s of [-1, 1]) {
    // Triangular tufted ears
    const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.045, 0.095, 6)), whiteMat);
    ear.position.set(s * 0.095, 0.075, -0.01);
    ear.rotation.z = -s * 0.42;
    head.add(ear);

    // Signature black eye mask ring + bright amber eye
    const mask = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 7, 7)), darkMat);
    mask.position.set(s * 0.048, 0.018, 0.088);
    mask.scale.set(1.05, 0.85, 0.6);
    head.add(mask);

    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.017, 6, 6)), amberEyeMat);
    eye.position.set(s * 0.05, 0.02, 0.108);
    head.add(eye);
  }

  const makeLimb = (x: number, z: number, len: number) => {
    const g = new THREE.Group();
    g.position.set(x, -0.05, z);
    const mesh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.036, len, 5, 7)), furMat);
    mesh.position.y = -len * 0.55;
    mesh.castShadow = true;
    g.add(mesh);
    const paw = new THREE.Mesh(track(new THREE.SphereGeometry(0.04, 6, 6)), darkMat);
    paw.position.y = -len - 0.02;
    g.add(paw);
    body.add(g);
    return g;
  };
  const limbs: LimbPair = {
    fl: makeLimb(-0.11, 0.16, 0.27),
    fr: makeLimb(0.11, 0.16, 0.27),
    bl: makeLimb(-0.11, -0.17, 0.31),
    br: makeLimb(0.11, -0.17, 0.31),
  };

  // Iconic long arched black-and-white banded tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.06, -0.23);
  body.add(tail);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.28, -0.18),
    new THREE.Vector3(0, 0.58, -0.22),
    new THREE.Vector3(0, 0.72, -0.08),
  ]);
  const tailGeo = track(new THREE.TubeGeometry(tailCurve, 18, 0.038, 7, false));
  const tailMesh = new THREE.Mesh(tailGeo, tailMat);
  tailMesh.castShadow = true;
  tail.add(tailMesh);

  const shadow = makeShadowDisc(0.42, textures, track);
  root.add(shadow);

  return { root, body, head, tail, limbs, shadow };
}

// =========================================================================
// 3. WETLAND HIPPOPOTAMUS BUILDER
// =========================================================================
interface HippoActor {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  lowerJaw: THREE.Group;
  limbs: LimbPair;
  ripple: THREE.Mesh;
  rippleMat: THREE.MeshBasicMaterial;
  lagoonIndex: number;
  state: 'submerged' | 'surface' | 'bankGraze' | 'threatYawn';
  timer: number;
  submergeDepth: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  phase: number;
  gruntCooldown: number;
}

function createHippoRig(
  hideMat: THREE.MeshStandardMaterial,
  pinkMat: THREE.MeshStandardMaterial,
  ivoryMat: THREE.MeshStandardMaterial,
  eyeMat: THREE.MeshStandardMaterial,
  textures: TextureBundle,
  track: <T extends { dispose: () => void }>(d: T) => T,
) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.02;
  root.add(body);

  // Heavy muscular barrel torso
  const torso = new THREE.Mesh(track(new THREE.SphereGeometry(0.95, 16, 14)), hideMat);
  torso.scale.set(0.96, 0.86, 1.56);
  torso.castShadow = true;
  torso.receiveShadow = true;
  body.add(torso);

  // Thick shoulder & rump neck mass
  const neck = new THREE.Mesh(track(new THREE.SphereGeometry(0.68, 12, 10)), hideMat);
  neck.position.set(0, 0.08, 1.1);
  neck.scale.set(0.94, 0.88, 0.85);
  neck.castShadow = true;
  body.add(neck);

  // Broad blocky hippo head + hinged wide-opening jaw
  const head = new THREE.Group();
  head.position.set(0, 0.14, 1.48);
  body.add(head);

  const cranium = new THREE.Mesh(track(new THREE.SphereGeometry(0.46, 12, 10)), hideMat);
  cranium.scale.set(1.06, 0.88, 1.05);
  cranium.castShadow = true;
  head.add(cranium);

  const upperSnout = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.34, 0.72)), hideMat);
  upperSnout.position.set(0, 0.02, 0.48);
  upperSnout.castShadow = true;
  head.add(upperSnout);

  // Prominent elevated eyes, nostrils, and small rounded ears (classic hippo waterline profile!)
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 7, 7)), pinkMat);
    ear.position.set(s * 0.34, 0.38, -0.05);
    ear.scale.set(0.6, 1.15, 0.8);
    head.add(ear);

    const brow = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 8, 8)), hideMat);
    brow.position.set(s * 0.25, 0.27, 0.22);
    head.add(brow);

    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.042, 6, 6)), eyeMat);
    eye.position.set(s * 0.27, 0.28, 0.31);
    head.add(eye);

    const nostril = new THREE.Mesh(track(new THREE.SphereGeometry(0.075, 7, 7)), hideMat);
    nostril.position.set(s * 0.22, 0.18, 0.76);
    head.add(nostril);
  }

  // Hinged lower jaw with rosy mouth interior & ivory tusks
  const lowerJaw = new THREE.Group();
  lowerJaw.position.set(0, -0.12, 0.18);
  head.add(lowerJaw);

  const jawMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.22, 0.64)), hideMat);
  jawMesh.position.set(0, -0.05, 0.32);
  lowerJaw.add(jawMesh);

  const palate = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.08, 0.52)), pinkMat);
  palate.position.set(0, 0.04, 0.3);
  lowerJaw.add(palate);

  const tuskGeo = track(new THREE.CylinderGeometry(0.026, 0.038, 0.18, 7));
  for (const s of [-1, 1]) {
    const tusk = new THREE.Mesh(tuskGeo, ivoryMat);
    tusk.position.set(s * 0.22, 0.12, 0.52);
    tusk.rotation.x = 0.22;
    lowerJaw.add(tusk);
  }

  // Four stout columnar legs
  const makeLeg = (x: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, -0.25, z);
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.2, 0.82, 10)), hideMat);
    leg.position.y = -0.36;
    leg.castShadow = true;
    g.add(leg);
    body.add(g);
    return g;
  };
  const limbs: LimbPair = {
    fl: makeLeg(-0.56, 0.74),
    fr: makeLeg(0.56, 0.74),
    bl: makeLeg(-0.56, -0.78),
    br: makeLeg(0.56, -0.78),
  };

  // Short stubby tail
  const tail = new THREE.Mesh(track(new THREE.ConeGeometry(0.08, 0.32, 6)), hideMat);
  tail.position.set(0, -0.08, -1.48);
  tail.rotation.x = -Math.PI * 0.65;
  body.add(tail);

  // Water ripple ring shown when wading/submerged
  const rippleGeo = track(new THREE.PlaneGeometry(5.6, 5.6));
  rippleGeo.rotateX(-Math.PI / 2);
  const rippleMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.waterRipple,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const ripple = new THREE.Mesh(rippleGeo, rippleMat);
  ripple.position.y = 0.08;
  root.add(ripple);

  return { root, body, head, lowerJaw, limbs, ripple, rippleMat };
}

// =========================================================================
// 4. RETICULATED GIRAFFE BUILDER
// =========================================================================
interface GiraffeActor {
  root: THREE.Group;
  body: THREE.Group;
  neckPivot: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  limbs: LimbPair;
  state: 'roam' | 'browse' | 'drink' | 'rest';
  timer: number;
  targetX: number;
  targetZ: number;
  browseTreeIndex: number;
  yaw: number;
  phase: number;
}

function createGiraffeRig(
  coatMat: THREE.MeshStandardMaterial,
  creamMat: THREE.MeshStandardMaterial,
  hoofMat: THREE.MeshStandardMaterial,
  maneMat: THREE.MeshStandardMaterial,
  textures: TextureBundle,
  track: <T extends { dispose: () => void }>(d: T) => T,
) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.18;
  root.add(body);

  // Characteristic sloped giraffe back (taller shoulders, lower hindquarters)
  const torso = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.52, 1.38, 8, 12)), coatMat);
  torso.rotation.x = Math.PI * 0.5 + 0.16;
  torso.castShadow = true;
  torso.receiveShadow = true;
  body.add(torso);

  // Articulated tall neck
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.34, 0.72);
  body.add(neckPivot);

  const neckMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.34, 2.55, 10)), coatMat);
  neckMesh.position.set(0, 1.24, 0.24);
  neckMesh.rotation.x = 0.2;
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  // Short upright dark mane along back of neck
  const mane = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 2.35, 0.14)), maneMat);
  mane.position.set(0, 1.22, 0.02);
  mane.rotation.x = 0.2;
  neckPivot.add(mane);

  // Slender head with ossicones & ears
  const head = new THREE.Group();
  head.position.set(0, 2.48, 0.5);
  neckPivot.add(head);

  const skull = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.24, 0.62)), coatMat);
  skull.position.set(0, 0, 0.22);
  skull.castShadow = true;
  head.add(skull);

  const muzzle = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 8, 8)), creamMat);
  muzzle.position.set(0, -0.02, 0.54);
  muzzle.scale.set(0.95, 0.85, 1.1);
  head.add(muzzle);

  for (const s of [-1, 1]) {
    // Ossicones (giraffe horns)
    const horn = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.028, 0.22, 6)), maneMat);
    horn.position.set(s * 0.075, 0.2, 0.02);
    head.add(horn);

    const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.055, 0.2, 6)), coatMat);
    ear.position.set(s * 0.17, 0.1, -0.05);
    ear.rotation.z = -s * 1.1;
    head.add(ear);

    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.032, 6, 6)), hoofMat);
    eye.position.set(s * 0.12, 0.04, 0.14);
    head.add(eye);
  }

  // Four tall slender legs + dark hooves
  const makeLeg = (x: number, y: number, z: number, len: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const upper = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.075, len, 8)), coatMat);
    upper.position.y = -len * 0.5;
    upper.castShadow = true;
    g.add(upper);
    const hoof = new THREE.Mesh(track(new THREE.CylinderGeometry(0.07, 0.085, 0.14, 7)), hoofMat);
    hoof.position.y = -len - 0.05;
    g.add(hoof);
    body.add(g);
    return g;
  };
  const limbs: LimbPair = {
    fl: makeLeg(-0.34, 0.04, 0.66, 2.15),
    fr: makeLeg(0.34, 0.04, 0.66, 2.15),
    bl: makeLeg(-0.34, -0.18, -0.68, 1.94),
    br: makeLeg(0.34, -0.18, -0.68, 1.94),
  };

  // Tufted swishing tail
  const tail = new THREE.Group();
  tail.position.set(0, -0.15, -0.94);
  body.add(tail);
  const tShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.018, 0.95, 6)), creamMat);
  tShaft.position.y = -0.46;
  tail.add(tShaft);
  const tuft = new THREE.Mesh(track(new THREE.SphereGeometry(0.07, 7, 7)), maneMat);
  tuft.position.y = -0.98;
  tuft.scale.set(0.8, 1.5, 0.8);
  tail.add(tuft);

  root.add(makeShadowDisc(1.25, textures, track));
  return { root, body, neckPivot, head, tail, limbs };
}

// =========================================================================
// 5. SAVANNAH TIGER BUILDER
// =========================================================================
interface TigerActor {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  limbs: LimbPair;
  state: 'prowl' | 'stalk' | 'rest' | 'retreat';
  timer: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  phase: number;
  growlCooldown: number;
}

function createTigerRig(
  coatMat: THREE.MeshStandardMaterial,
  creamMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
  amberEyeMat: THREE.MeshStandardMaterial,
  textures: TextureBundle,
  track: <T extends { dispose: () => void }>(d: T) => T,
) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.78;
  root.add(body);

  // Muscular lithe big-cat body
  const torso = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.28, 1.02, 8, 12)), coatMat);
  torso.rotation.x = Math.PI * 0.5;
  torso.scale.set(0.95, 1, 1.04);
  torso.castShadow = true;
  torso.receiveShadow = true;
  body.add(torso);

  // White underside chest & belly
  const belly = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.22, 0.84, 6, 8)), creamMat);
  belly.rotation.x = Math.PI * 0.5;
  belly.position.set(0, -0.1, 0.04);
  body.add(belly);

  // Broad feline head with cheek ruffs, rounded ears, black nose & piercing amber eyes
  const head = new THREE.Group();
  head.position.set(0, 0.14, 0.78);
  body.add(head);

  const skull = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 10, 10)), coatMat);
  skull.scale.set(1.12, 0.94, 1.04);
  skull.castShadow = true;
  head.add(skull);

  const muzzle = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.16, 0.24)), creamMat);
  muzzle.position.set(0, -0.05, 0.2);
  head.add(muzzle);

  const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.045, 6, 6)), darkMat);
  nose.position.set(0, -0.01, 0.32);
  head.add(nose);

  for (const s of [-1, 1]) {
    const ruff = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 7, 7)), creamMat);
    ruff.position.set(s * 0.19, -0.04, 0.06);
    ruff.scale.set(0.75, 0.85, 0.9);
    head.add(ruff);

    const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.062, 7, 7)), coatMat);
    ear.position.set(s * 0.18, 0.2, -0.04);
    ear.scale.set(0.8, 0.95, 0.45);
    head.add(ear);

    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.028, 6, 6)), amberEyeMat);
    eye.position.set(s * 0.1, 0.04, 0.2);
    head.add(eye);
  }

  // Muscular feline legs + paws
  const makeLeg = (x: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, -0.06, z);
    const leg = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.088, 0.56, 6, 8)), coatMat);
    leg.position.y = -0.32;
    leg.castShadow = true;
    g.add(leg);
    const paw = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 7, 7)), creamMat);
    paw.position.set(0, -0.65, 0.04);
    paw.scale.set(1.0, 0.55, 1.3);
    g.add(paw);
    body.add(g);
    return g;
  };
  const limbs: LimbPair = {
    fl: makeLeg(-0.21, 0.46),
    fr: makeLeg(0.21, 0.46),
    bl: makeLeg(-0.21, -0.48),
    br: makeLeg(0.21, -0.48),
  };

  // Long sinuous striped feline tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.04, -0.68);
  body.add(tail);
  const tCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.14, -0.42),
    new THREE.Vector3(0, -0.06, -0.82),
    new THREE.Vector3(0, 0.08, -1.04),
  ]);
  const tMesh = new THREE.Mesh(track(new THREE.TubeGeometry(tCurve, 14, 0.045, 7, false)), coatMat);
  tMesh.castShadow = true;
  tail.add(tMesh);

  root.add(makeShadowDisc(0.95, textures, track));
  return { root, body, head, tail, limbs };
}

// =========================================================================
// 6. PLAINS ZEBRA BUILDER
// =========================================================================
interface ZebraActor {
  root: THREE.Group;
  body: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  limbs: LimbPair;
  offsetX: number;
  offsetZ: number;
  yaw: number;
  phase: number;
  grazeBias: number;
}

function createZebraRig(
  coatMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
  textures: TextureBundle,
  track: <T extends { dispose: () => void }>(d: T) => T,
) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.18;
  root.add(body);

  // Muscular equine barrel
  const torso = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.36, 0.96, 8, 12)), coatMat);
  torso.rotation.x = Math.PI * 0.5;
  torso.castShadow = true;
  torso.receiveShadow = true;
  body.add(torso);

  // Arched neck with signature upright striped mane
  const neck = new THREE.Group();
  neck.position.set(0, 0.16, 0.54);
  body.add(neck);

  const neckMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.25, 0.78, 9)), coatMat);
  neckMesh.position.set(0, 0.34, 0.2);
  neckMesh.rotation.x = 0.56;
  neckMesh.castShadow = true;
  neck.add(neckMesh);

  const mane = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.74, 0.15)), darkMat);
  mane.position.set(0, 0.42, 0.06);
  mane.rotation.x = 0.56;
  neck.add(mane);

  // Equine head + dark velvety muzzle + pointed ears
  const head = new THREE.Group();
  head.position.set(0, 0.66, 0.46);
  neck.add(head);

  const skull = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.24, 0.56)), coatMat);
  skull.position.set(0, -0.02, 0.22);
  skull.rotation.x = 0.26;
  skull.castShadow = true;
  head.add(skull);

  const muzzle = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.17, 0.2)), darkMat);
  muzzle.position.set(0, -0.1, 0.52);
  muzzle.rotation.x = 0.26;
  head.add(muzzle);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.048, 0.19, 6)), coatMat);
    ear.position.set(s * 0.09, 0.18, -0.02);
    ear.rotation.z = -s * 0.25;
    head.add(ear);

    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.028, 6, 6)), darkMat);
    eye.position.set(s * 0.11, 0.02, 0.16);
    head.add(eye);
  }

  // Slender striped legs + dark hooves
  const makeLeg = (x: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, -0.12, z);
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.06, 0.96, 8)), coatMat);
    leg.position.y = -0.48;
    leg.castShadow = true;
    g.add(leg);
    const hoof = new THREE.Mesh(track(new THREE.CylinderGeometry(0.062, 0.072, 0.12, 7)), darkMat);
    hoof.position.y = -1.0;
    g.add(hoof);
    body.add(g);
    return g;
  };
  const limbs: LimbPair = {
    fl: makeLeg(-0.22, 0.45),
    fr: makeLeg(0.22, 0.45),
    bl: makeLeg(-0.22, -0.48),
    br: makeLeg(0.22, -0.48),
  };

  // Whisking tufted tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.05, -0.68);
  body.add(tail);
  const tShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.02, 0.56, 6)), coatMat);
  tShaft.position.y = -0.28;
  tail.add(tShaft);
  const tuft = new THREE.Mesh(track(new THREE.SphereGeometry(0.065, 6, 6)), darkMat);
  tuft.position.y = -0.58;
  tuft.scale.set(0.8, 1.6, 0.8);
  tail.add(tuft);

  root.add(makeShadowDisc(0.95, textures, track));
  return { root, body, neck, head, tail, limbs };
}

function stepYaw(current: number, target: number, rate: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, rate);
}

export function createNewIslandsWildlife(
  scene: THREE.Scene,
  textures: TextureBundle,
  climbTrees: ClimbableTreeAnchor[],
  acaciaTrees: AcaciaBrowseSpot[],
): NewIslandsWildlifeSystem {
  const group = new THREE.Group();
  group.name = 'NewIslandsWildlife';
  scene.add(group);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const rand = seededRand(7177);
  const spTex = createSpeciesTextures(track);

  // Shared PBR species materials
  const monkeyFurMat = track(new THREE.MeshStandardMaterial({ map: spTex.monkeyFur, roughness: 0.9 }));
  const monkeyFaceMat = track(new THREE.MeshStandardMaterial({ color: 0xcba182, roughness: 0.78 }));
  const lemurFurMat = track(new THREE.MeshStandardMaterial({ map: spTex.lemurFur, roughness: 0.88 }));
  const lemurWhiteMat = track(new THREE.MeshStandardMaterial({ color: 0xeeefe9, roughness: 0.86 }));
  const lemurTailMat = track(new THREE.MeshStandardMaterial({ map: spTex.lemurTailTex, roughness: 0.85 }));
  const hippoHideMat = track(new THREE.MeshStandardMaterial({ map: spTex.hippoSkin, roughness: 0.42, metalness: 0.06 }));
  const hippoPinkMat = track(new THREE.MeshStandardMaterial({ color: 0xc27b7e, roughness: 0.48 }));
  const ivoryMat = track(new THREE.MeshStandardMaterial({ color: 0xf4ecd4, roughness: 0.32 }));
  const giraffeCoatMat = track(new THREE.MeshStandardMaterial({ map: spTex.giraffeCoat, roughness: 0.84 }));
  const creamMat = track(new THREE.MeshStandardMaterial({ color: 0xf0e6d2, roughness: 0.86 }));
  const tigerCoatMat = track(new THREE.MeshStandardMaterial({ map: spTex.tigerCoat, roughness: 0.84 }));
  const zebraCoatMat = track(new THREE.MeshStandardMaterial({ map: spTex.zebraCoat, roughness: 0.82 }));
  const darkMat = track(new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.65 }));
  const eyeMat = track(new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.12 }));
  const amberEyeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf2a922,
      emissive: new THREE.Color(0x704200),
      emissiveIntensity: 0.35,
      roughness: 0.15,
    }),
  );

  // =========================================================================
  // SPAWN RAINFOREST MONKEYS (4)
  // =========================================================================
  const monkeys: MonkeyActor[] = [];
  for (let i = 0; i < 4; i++) {
    const rig = createMonkeyRig(monkeyFurMat, monkeyFaceMat, eyeMat, textures, track);
    const treeIndex = climbTrees.length > 0 ? (i * 3) % climbTrees.length : -1;
    const anchor = treeIndex >= 0 ? climbTrees[treeIndex] : null;
    const startX = anchor ? anchor.x + 2.4 : RAINFOREST_ISLAND_CENTER.x + 14 + i * 6;
    const startZ = anchor ? anchor.z + 1.8 : RAINFOREST_ISLAND_CENTER.z - 12 + i * 7;
    const startY = groundHeightAt(startX, startZ);
    rig.root.position.set(startX, startY, startZ);
    group.add(rig.root);

    monkeys.push({
      ...rig,
      state: i % 2 === 0 && anchor ? 'perched' : 'forage',
      timer: 2 + rand() * 5,
      treeIndex,
      perchIndex: i % 3,
      climbT: i % 2 === 0 ? 1 : 0,
      leapStart: new THREE.Vector3(),
      leapEnd: new THREE.Vector3(),
      leapT: 0,
      targetX: startX + 3,
      targetZ: startZ + 3,
      yaw: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
      callCooldown: 4 + rand() * 8,
    });
  }

  // =========================================================================
  // SPAWN RAINFOREST RING-TAILED LEMURS (4)
  // =========================================================================
  const lemurs: LemurActor[] = [];
  for (let i = 0; i < 4; i++) {
    const rig = createLemurRig(
      lemurFurMat,
      lemurWhiteMat,
      darkMat,
      lemurTailMat,
      amberEyeMat,
      textures,
      track,
    );
    const treeIndex = climbTrees.length > 1 ? (i * 4 + 2) % climbTrees.length : -1;
    const anchor = treeIndex >= 0 ? climbTrees[treeIndex] : null;
    const startX = anchor ? anchor.x - 2.2 : RAINFOREST_ISLAND_CENTER.x - 8 + i * 5;
    const startZ = anchor ? anchor.z + 2.2 : RAINFOREST_ISLAND_CENTER.z - 4 + i * 5;
    rig.root.position.set(startX, groundHeightAt(startX, startZ), startZ);
    group.add(rig.root);

    lemurs.push({
      ...rig,
      state: i % 2 === 1 && anchor ? 'perched' : 'forage',
      timer: 2.5 + rand() * 5,
      treeIndex,
      perchIndex: (i + 1) % 3,
      climbT: i % 2 === 1 ? 1 : 0,
      leapStart: new THREE.Vector3(),
      leapEnd: new THREE.Vector3(),
      leapT: 0,
      targetX: startX - 2,
      targetZ: startZ + 2,
      yaw: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
      callCooldown: 5 + rand() * 9,
    });
  }

  // =========================================================================
  // SPAWN RAINFOREST WETLAND HIPPOPOTAMUSES (3)
  // =========================================================================
  const hippos: HippoActor[] = [];
  const hippoLagoonIndices = [1, 1, 2]; // 2 in Hippo Wetland Lagoon, 1 in Fern Marsh Pond
  for (let i = 0; i < 3; i++) {
    const rig = createHippoRig(hippoHideMat, hippoPinkMat, ivoryMat, eyeMat, textures, track);
    const lagIdx = hippoLagoonIndices[i];
    const lag = RAINFOREST_LAGOONS[lagIdx];
    const ang = (i / 3) * Math.PI * 2 + 0.5;
    const r = lag.radius * 0.45;
    const hx = lag.x + Math.cos(ang) * r;
    const hz = lag.z + Math.sin(ang) * r;
    rig.root.position.set(hx, lag.waterY - 0.6, hz);
    group.add(rig.root);

    hippos.push({
      ...rig,
      lagoonIndex: lagIdx,
      state: i === 2 ? 'bankGraze' : 'surface',
      timer: 4 + rand() * 6,
      submergeDepth: i === 2 ? 0 : 0.72,
      targetX: hx,
      targetZ: hz,
      yaw: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
      gruntCooldown: 3 + rand() * 6,
    });
  }

  // =========================================================================
  // SPAWN GRASSLAND RETICULATED GIRAFFES (4)
  // =========================================================================
  const giraffes: GiraffeActor[] = [];
  for (let i = 0; i < 4; i++) {
    const rig = createGiraffeRig(giraffeCoatMat, creamMat, darkMat, darkMat, textures, track);
    const acIdx = acaciaTrees.length > 0 ? (i * 5) % acaciaTrees.length : -1;
    const ac = acIdx >= 0 ? acaciaTrees[acIdx] : null;
    const gx = ac ? ac.x + 3.2 : GRASSLAND_ISLAND_CENTER.x - 18 + i * 14;
    const gz = ac ? ac.z + 2.4 : GRASSLAND_ISLAND_CENTER.z - 12 + i * 10;
    rig.root.position.set(gx, groundHeightAt(gx, gz), gz);
    group.add(rig.root);

    giraffes.push({
      ...rig,
      state: i % 2 === 0 && ac ? 'browse' : 'roam',
      timer: 4 + rand() * 6,
      targetX: gx,
      targetZ: gz,
      browseTreeIndex: acIdx,
      yaw: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
    });
  }

  // =========================================================================
  // SPAWN GRASSLAND SAVANNAH TIGERS (2)
  // =========================================================================
  const tigers: TigerActor[] = [];
  const tigerSpawns = [
    { x: GRASSLAND_ISLAND_CENTER.x + 14, z: GRASSLAND_ISLAND_CENTER.z + 22 },
    { x: GRASSLAND_ISLAND_CENTER.x + 28, z: GRASSLAND_ISLAND_CENTER.z - 10 },
  ];
  for (let i = 0; i < tigerSpawns.length; i++) {
    const rig = createTigerRig(tigerCoatMat, creamMat, darkMat, amberEyeMat, textures, track);
    const sp = tigerSpawns[i];
    rig.root.position.set(sp.x, groundHeightAt(sp.x, sp.z), sp.z);
    group.add(rig.root);

    tigers.push({
      ...rig,
      state: i === 0 ? 'prowl' : 'rest',
      timer: 5 + rand() * 5,
      targetX: sp.x + 8,
      targetZ: sp.z - 6,
      yaw: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
      growlCooldown: 2 + rand() * 4,
    });
  }

  // =========================================================================
  // SPAWN GRASSLAND ZEBRA HERD (5 coordinated grazers)
  // =========================================================================
  const zebras: ZebraActor[] = [];
  const herdCenter = new THREE.Vector2(
    GRASSLAND_ISLAND_CENTER.x - 18,
    GRASSLAND_ISLAND_CENTER.z + 18,
  );
  const herdTarget = new THREE.Vector2(herdCenter.x, herdCenter.y);
  let herdState: 'graze' | 'walk' | 'drink' | 'flee' = 'graze';
  let herdTimer = 5.5;
  let zebraSnortCooldown = 4;

  for (let i = 0; i < 5; i++) {
    const rig = createZebraRig(zebraCoatMat, darkMat, textures, track);
    const ang = (i / 5) * Math.PI * 2;
    const rad = i === 0 ? 0.5 : 3.2 + (i % 2) * 1.4;
    const ox = Math.cos(ang) * rad;
    const oz = Math.sin(ang) * rad;
    const zx = herdCenter.x + ox;
    const zz = herdCenter.y + oz;
    rig.root.position.set(zx, groundHeightAt(zx, zz), zz);
    group.add(rig.root);

    zebras.push({
      ...rig,
      offsetX: ox,
      offsetZ: oz,
      yaw: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
      grazeBias: (rand() - 0.5) * 0.4,
    });
  }

  // Distance-based LOD accumulators so far-away island wildlife costs near-zero CPU
  let rfLodAccum = 0;
  let glLodAccum = 0;

  const updatePrimate = (
    p: MonkeyActor | LemurActor,
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    isLemur: boolean,
    callbacks?: NewWildlifeCallbacks,
  ) => {
    const distPlayer = Math.hypot(p.root.position.x - playerPos.x, p.root.position.z - playerPos.z);
    p.callCooldown -= dt;
    if (distPlayer < 26 && p.callCooldown <= 0) {
      p.callCooldown = 7 + Math.random() * 9;
      if (isLemur) callbacks?.onLemurCall?.(distPlayer);
      else callbacks?.onMonkeyCall?.(distPlayer);
    }

    // Startle up nearest climbable tree if player gets close on ground
    if ((p.state === 'forage' || p.state === 'groom' || p.state === 'sunbathe') && distPlayer < 6.0 && climbTrees.length > 0) {
      let bestIdx = 0;
      let bestD = Infinity;
      for (let i = 0; i < climbTrees.length; i++) {
        const d = Math.hypot(climbTrees[i].x - p.root.position.x, climbTrees[i].z - p.root.position.z);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      p.treeIndex = bestIdx;
      p.state = 'climb';
      p.climbT = 0;
    }

    p.timer -= dt;
    const anchor = p.treeIndex >= 0 ? climbTrees[p.treeIndex] : null;

    if (p.state === 'forage') {
      const dx = p.targetX - p.root.position.x;
      const dz = p.targetZ - p.root.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.4) {
        const spd = isLemur ? 2.4 : 2.8;
        p.yaw = stepYaw(p.yaw, Math.atan2(dx, dz), dt * 6);
        p.root.position.x += (dx / d) * spd * dt;
        p.root.position.z += (dz / d) * spd * dt;
        const gy = groundHeightAt(p.root.position.x, p.root.position.z);
        p.root.position.y = gy;
        p.phase += dt * 11;
        const sw = Math.sin(p.phase) * 0.65;
        p.limbs.fl.rotation.x = sw;
        p.limbs.br.rotation.x = sw;
        p.limbs.fr.rotation.x = -sw;
        p.limbs.bl.rotation.x = -sw;
        p.body.rotation.x = 0.08 + Math.abs(Math.sin(p.phase)) * 0.08;
      } else if (p.timer <= 0) {
        if (climbTrees.length > 0 && Math.random() < 0.55) {
          p.treeIndex = Math.floor(Math.random() * climbTrees.length);
          p.state = 'climb';
          p.climbT = 0;
        } else {
          p.state = isLemur ? 'sunbathe' : 'groom';
          p.timer = 2.5 + Math.random() * 3.5;
        }
      }
      p.shadow.visible = true;
    } else if (p.state === 'groom' || p.state === 'sunbathe') {
      const gy = groundHeightAt(p.root.position.x, p.root.position.z);
      p.root.position.y = gy;
      // Upright seated posture (lemurs love sitting upright with hands out sunbathing!)
      p.body.rotation.x = THREE.MathUtils.lerp(p.body.rotation.x, -0.68, dt * 5);
      p.head.rotation.y = Math.sin(time * 2.1 + p.phase) * 0.45;
      p.limbs.fl.rotation.x = -0.7 + Math.sin(time * 6) * 0.25;
      p.limbs.fr.rotation.x = -0.7 - Math.sin(time * 6) * 0.25;
      p.shadow.visible = true;
      if (p.timer <= 0) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 6 + Math.random() * 22;
        p.targetX = RAINFOREST_ISLAND_CENTER.x + Math.cos(ang) * rad;
        p.targetZ = RAINFOREST_ISLAND_CENTER.z + Math.sin(ang) * rad;
        if (groundHeightAt(p.targetX, p.targetZ) < 1.8) {
          p.targetX = RAINFOREST_ISLAND_CENTER.x + 8;
          p.targetZ = RAINFOREST_ISLAND_CENTER.z - 6;
        }
        p.state = 'forage';
        p.timer = 4 + Math.random() * 4;
      }
    } else if (p.state === 'climb' && anchor) {
      // Approach trunk base then scale straight up to upper branch perch!
      const tx = anchor.x + Math.cos(p.yaw) * (anchor.trunkRadius + 0.16);
      const tz = anchor.z + Math.sin(p.yaw) * (anchor.trunkRadius + 0.16);
      const distToTrunk = Math.hypot(tx - p.root.position.x, tz - p.root.position.z);
      if (p.climbT === 0 && distToTrunk > 0.75) {
        const dx = tx - p.root.position.x;
        const dz = tz - p.root.position.z;
        p.yaw = stepYaw(p.yaw, Math.atan2(dx, dz), dt * 7);
        p.root.position.x += (dx / distToTrunk) * 3.8 * dt;
        p.root.position.z += (dz / distToTrunk) * 3.8 * dt;
        p.root.position.y = groundHeightAt(p.root.position.x, p.root.position.z);
        p.phase += dt * 13;
        const sw = Math.sin(p.phase) * 0.7;
        p.limbs.fl.rotation.x = sw;
        p.limbs.fr.rotation.x = -sw;
        p.limbs.bl.rotation.x = -sw;
        p.limbs.br.rotation.x = sw;
      } else {
        p.climbT = Math.min(1, p.climbT + dt * 0.42);
        const perch = anchor.perches[p.perchIndex % anchor.perches.length];
        const climbX = THREE.MathUtils.lerp(tx, perch.x, Math.max(0, (p.climbT - 0.65) / 0.35));
        const climbZ = THREE.MathUtils.lerp(tz, perch.z, Math.max(0, (p.climbT - 0.65) / 0.35));
        const climbY = THREE.MathUtils.lerp(anchor.groundY, perch.y, p.climbT);
        p.root.position.set(climbX, climbY, climbZ);
        p.yaw = Math.atan2(anchor.x - climbX, anchor.z - climbZ);
        p.body.rotation.x = -1.15 * (1 - Math.max(0, (p.climbT - 0.75) / 0.25));
        p.phase += dt * 14;
        const scr = Math.sin(p.phase) * 0.8;
        p.limbs.fl.rotation.x = -0.8 + scr;
        p.limbs.fr.rotation.x = -0.8 - scr;
        p.limbs.bl.rotation.x = -0.6 - scr;
        p.limbs.br.rotation.x = -0.6 + scr;
        p.shadow.visible = false;
        if (p.climbT >= 1) {
          p.state = 'perched';
          p.timer = 3.5 + Math.random() * 5.5;
        }
      }
    } else if (p.state === 'perched' && anchor) {
      const perch = anchor.perches[p.perchIndex % anchor.perches.length];
      p.root.position.set(perch.x, perch.y, perch.z);
      p.body.rotation.x = THREE.MathUtils.lerp(p.body.rotation.x, -0.58, dt * 6);
      p.head.rotation.y = Math.sin(time * 1.7 + p.phase) * 0.65;
      p.limbs.fl.rotation.x = -0.45;
      p.limbs.fr.rotation.x = -0.45;
      p.shadow.visible = false;
      if (p.timer <= 0) {
        // Leap across to another perch on same or neighboring tree, or climb down!
        if (Math.random() < 0.72) {
          let nextTree = p.treeIndex;
          let nextPerch = (p.perchIndex + 1) % anchor.perches.length;
          // Try finding a nearby neighbor tree within 13m for authentic canopy-to-canopy leaps
          for (let k = 0; k < climbTrees.length; k++) {
            if (k === p.treeIndex) continue;
            const d = Math.hypot(climbTrees[k].x - anchor.x, climbTrees[k].z - anchor.z);
            if (d < 13.5 && Math.random() < 0.5) {
              nextTree = k;
              nextPerch = Math.floor(Math.random() * climbTrees[k].perches.length);
              break;
            }
          }
          p.leapStart.copy(p.root.position);
          const dstPerch = climbTrees[nextTree].perches[nextPerch];
          p.leapEnd.set(dstPerch.x, dstPerch.y, dstPerch.z);
          p.treeIndex = nextTree;
          p.perchIndex = nextPerch;
          p.leapT = 0;
          p.state = 'leap';
        } else {
          // Drop back to forest floor to forage
          p.leapStart.copy(p.root.position);
          const gx = anchor.x + (Math.random() - 0.5) * 4.5;
          const gz = anchor.z + (Math.random() - 0.5) * 4.5;
          p.leapEnd.set(gx, groundHeightAt(gx, gz), gz);
          p.leapT = 0;
          p.targetX = gx + (Math.random() - 0.5) * 8;
          p.targetZ = gz + (Math.random() - 0.5) * 8;
          p.state = 'leap';
          p.timer = -1; // flag landing -> forage
        }
      }
    } else if (p.state === 'leap') {
      p.leapT = Math.min(1, p.leapT + dt * 1.45);
      const t = p.leapT;
      p.root.position.lerpVectors(p.leapStart, p.leapEnd, t);
      p.root.position.y += Math.sin(t * Math.PI) * 1.65;
      p.yaw = Math.atan2(p.leapEnd.x - p.leapStart.x, p.leapEnd.z - p.leapStart.z);
      p.body.rotation.x = 0.25 - t * 0.5;
      p.limbs.fl.rotation.x = -1.1;
      p.limbs.fr.rotation.x = -1.1;
      p.limbs.bl.rotation.x = 0.9;
      p.limbs.br.rotation.x = 0.9;
      p.shadow.visible = false;
      if (p.leapT >= 1) {
        if (p.timer < 0) {
          p.state = 'forage';
          p.timer = 4 + Math.random() * 4;
        } else {
          p.state = 'perched';
          p.timer = 3 + Math.random() * 5;
        }
      }
    }

    // Lively tail sway
    p.tail.rotation.z = Math.sin(time * (isLemur ? 2.4 : 3.2) + p.phase) * (isLemur ? 0.18 : 0.34);
    p.root.rotation.y = p.yaw;
  };

  const update = (
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    _isRaining: boolean,
    callbacks?: NewWildlifeCallbacks,
  ) => {
    const safeDt = Math.min(0.05, dt);

    // -----------------------------------------------------------------------
    // A. RAINFOREST ISLAND WILDLIFE (Monkeys, Lemurs, Hippopotamuses)
    // -----------------------------------------------------------------------
    const distToRF = Math.hypot(
      playerPos.x - RAINFOREST_ISLAND_CENTER.x,
      playerPos.z - RAINFOREST_ISLAND_CENTER.z,
    );
    const rfStepRate = distToRF < 115 ? 0 : distToRF < 270 ? 0.065 : 0.22;
    rfLodAccum += safeDt;
    if (rfLodAccum >= rfStepRate) {
      const uDt = Math.min(0.18, rfLodAccum);
      rfLodAccum = 0;

      for (const m of monkeys) updatePrimate(m, uDt, time, playerPos, false, callbacks);
      for (const l of lemurs) updatePrimate(l, uDt, time, playerPos, true, callbacks);

      for (const h of hippos) {
        const lag = RAINFOREST_LAGOONS[h.lagoonIndex];
        const distPlayer = Math.hypot(h.root.position.x - playerPos.x, h.root.position.z - playerPos.z);
        h.gruntCooldown -= uDt;
        h.timer -= uDt;

        // Territorial warning if player wades right next to a hippo
        if (distPlayer < 6.4 && h.state !== 'threatYawn') {
          h.state = 'threatYawn';
          h.timer = 2.6;
          if (h.gruntCooldown <= 0) {
            h.gruntCooldown = 4.5;
            callbacks?.onHippoGrunt?.(distPlayer);
          }
        }
        if (distPlayer < 3.4) {
          const px = playerPos.x - h.root.position.x;
          const pz = playerPos.z - h.root.position.z;
          const len = Math.max(0.01, Math.hypot(px, pz));
          callbacks?.onHippoPushPlayer?.((px / len) * 5.2 * uDt, (pz / len) * 5.2 * uDt);
        }

        if (h.state === 'threatYawn') {
          h.yaw = stepYaw(
            h.yaw,
            Math.atan2(playerPos.x - h.root.position.x, playerPos.z - h.root.position.z),
            uDt * 4.5,
          );
          h.submergeDepth = THREE.MathUtils.lerp(h.submergeDepth, 0.32, uDt * 3);
          // Massive iconic hippo territorial jaw display!
          h.lowerJaw.rotation.x = THREE.MathUtils.lerp(h.lowerJaw.rotation.x, 1.05, uDt * 5.5);
          h.head.rotation.x = THREE.MathUtils.lerp(h.head.rotation.x, -0.25, uDt * 4);
          if (h.timer <= 0 && distPlayer > 6.8) {
            h.state = 'surface';
            h.timer = 5 + Math.random() * 5;
          }
        } else {
          h.lowerJaw.rotation.x = THREE.MathUtils.lerp(
            h.lowerJaw.rotation.x,
            Math.max(0, Math.sin(time * 0.45 + h.phase) - 0.72) * 2.2,
            uDt * 3,
          );
          h.head.rotation.x = THREE.MathUtils.lerp(h.head.rotation.x, 0, uDt * 3);

          const dx = h.targetX - h.root.position.x;
          const dz = h.targetZ - h.root.position.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.6) {
            const spd = h.state === 'bankGraze' ? 1.15 : 0.85;
            h.yaw = stepYaw(h.yaw, Math.atan2(dx, dz), uDt * 2.2);
            h.root.position.x += (dx / d) * spd * uDt;
            h.root.position.z += (dz / d) * spd * uDt;
            h.phase += uDt * 4.2;
            const sw = Math.sin(h.phase) * 0.35;
            h.limbs.fl.rotation.x = sw;
            h.limbs.br.rotation.x = sw;
            h.limbs.fr.rotation.x = -sw;
            h.limbs.bl.rotation.x = -sw;
          }

          if (h.timer <= 0) {
            const roll = Math.random();
            if (roll < 0.36) {
              h.state = 'submerged';
              const ang = Math.random() * Math.PI * 2;
              const r = Math.random() * lag.radius * 0.62;
              h.targetX = lag.x + Math.cos(ang) * r;
              h.targetZ = lag.z + Math.sin(ang) * r;
            } else if (roll < 0.72) {
              h.state = 'surface';
              const ang = Math.random() * Math.PI * 2;
              const r = lag.radius * (0.25 + Math.random() * 0.55);
              h.targetX = lag.x + Math.cos(ang) * r;
              h.targetZ = lag.z + Math.sin(ang) * r;
              if (distPlayer < 35 && h.gruntCooldown <= 0) {
                h.gruntCooldown = 8;
                callbacks?.onHippoGrunt?.(distPlayer);
              }
            } else {
              // Wade out onto muddy wetland riverbank to graze!
              h.state = 'bankGraze';
              const ang = Math.random() * Math.PI * 2;
              const r = lag.radius * 1.12;
              h.targetX = lag.x + Math.cos(ang) * r;
              h.targetZ = lag.z + Math.sin(ang) * r;
            }
            h.timer = 6 + Math.random() * 7;
          }

          const targetDepth = h.state === 'submerged' ? 1.18 : h.state === 'surface' ? 0.68 : 0.0;
          h.submergeDepth = THREE.MathUtils.lerp(h.submergeDepth, targetDepth, uDt * 1.1);
        }

        const gy = groundHeightAt(h.root.position.x, h.root.position.z);
        const inLagoon = Math.hypot(h.root.position.x - lag.x, h.root.position.z - lag.z) < lag.radius * 1.04;
        if (inLagoon) {
          const waterBase = lag.waterY - h.submergeDepth;
          h.root.position.y = Math.max(gy - 0.15, waterBase + Math.sin(time * 1.2 + h.phase) * 0.04);
          h.ripple.visible = true;
          h.ripple.position.y = lag.waterY - h.root.position.y + 0.04;
          const rPulse = 0.85 + ((time * 0.55 + h.phase) % 1) * 0.55;
          h.ripple.scale.setScalar(rPulse);
          h.rippleMat.opacity = (1 - ((time * 0.55 + h.phase) % 1)) * 0.48;
        } else {
          h.root.position.y = gy;
          h.ripple.visible = false;
        }
        h.root.rotation.y = h.yaw;
      }
    }

    // -----------------------------------------------------------------------
    // B. GRASSLAND ISLAND WILDLIFE (Giraffes, Tigers, Zebra Herd)
    // -----------------------------------------------------------------------
    const distToGL = Math.hypot(
      playerPos.x - GRASSLAND_ISLAND_CENTER.x,
      playerPos.z - GRASSLAND_ISLAND_CENTER.z,
    );
    const glStepRate = distToGL < 120 ? 0 : distToGL < 280 ? 0.065 : 0.22;
    glLodAccum += safeDt;
    if (glLodAccum >= glStepRate) {
      const uDt = Math.min(0.18, glLodAccum);
      glLodAccum = 0;

      // 1. Giraffes
      for (const g of giraffes) {
        g.timer -= uDt;
        const dx = g.targetX - g.root.position.x;
        const dz = g.targetZ - g.root.position.z;
        const d = Math.hypot(dx, dz);

        if (d > 0.9) {
          g.yaw = stepYaw(g.yaw, Math.atan2(dx, dz), uDt * 2.0);
          const spd = 2.0;
          g.root.position.x += (dx / d) * spd * uDt;
          g.root.position.z += (dz / d) * spd * uDt;
          g.root.position.y = groundHeightAt(g.root.position.x, g.root.position.z);
          g.phase += uDt * 3.8;
          // Iconic pacing giraffe gait (same-side legs swing together!)
          const sw = Math.sin(g.phase) * 0.34;
          g.limbs.fl.rotation.x = sw;
          g.limbs.bl.rotation.x = sw * 0.9;
          g.limbs.fr.rotation.x = -sw;
          g.limbs.br.rotation.x = -sw * 0.9;
          g.neckPivot.rotation.x = THREE.MathUtils.lerp(
            g.neckPivot.rotation.x,
            0.08 + Math.sin(g.phase) * 0.06,
            uDt * 3,
          );
        } else {
          // Arrived at browsing tree or waterhole!
          g.limbs.fl.rotation.x = THREE.MathUtils.lerp(g.limbs.fl.rotation.x, 0, uDt * 4);
          g.limbs.fr.rotation.x = THREE.MathUtils.lerp(g.limbs.fr.rotation.x, 0, uDt * 4);
          g.limbs.bl.rotation.x = THREE.MathUtils.lerp(g.limbs.bl.rotation.x, 0, uDt * 4);
          g.limbs.br.rotation.x = THREE.MathUtils.lerp(g.limbs.br.rotation.x, 0, uDt * 4);

          if (g.state === 'browse' && g.browseTreeIndex >= 0) {
            const ac = acaciaTrees[g.browseTreeIndex];
            g.yaw = stepYaw(g.yaw, Math.atan2(ac.x - g.root.position.x, ac.z - g.root.position.z), uDt * 2.4);
            g.neckPivot.rotation.x = THREE.MathUtils.lerp(
              g.neckPivot.rotation.x,
              -0.18 + Math.sin(time * 2.4 + g.phase) * 0.08,
              uDt * 2.5,
            );
            g.head.rotation.x = Math.sin(time * 4.5 + g.phase) * 0.14;
          } else if (g.state === 'drink') {
            g.neckPivot.rotation.x = THREE.MathUtils.lerp(g.neckPivot.rotation.x, 1.15, uDt * 1.8);
          } else {
            g.neckPivot.rotation.x = THREE.MathUtils.lerp(g.neckPivot.rotation.x, 0.05, uDt * 2.5);
            g.head.rotation.y = Math.sin(time * 0.9 + g.phase) * 0.35;
          }
        }

        if (g.timer <= 0) {
          const r = Math.random();
          if (r < 0.48 && acaciaTrees.length > 0) {
            g.state = 'browse';
            g.browseTreeIndex = Math.floor(Math.random() * acaciaTrees.length);
            const ac = acaciaTrees[g.browseTreeIndex];
            const ang = Math.random() * Math.PI * 2;
            g.targetX = ac.x + Math.cos(ang) * (ac.radius * 0.85);
            g.targetZ = ac.z + Math.sin(ang) * (ac.radius * 0.85);
          } else if (r < 0.72) {
            g.state = 'drink';
            const wh = GRASSLAND_WATERHOLES[Math.floor(Math.random() * GRASSLAND_WATERHOLES.length)];
            const ang = Math.random() * Math.PI * 2;
            g.targetX = wh.x + Math.cos(ang) * (wh.radius + 1.5);
            g.targetZ = wh.z + Math.sin(ang) * (wh.radius + 1.5);
          } else {
            g.state = 'roam';
            const ang = Math.random() * Math.PI * 2;
            const rad = 10 + Math.random() * 44;
            g.targetX = GRASSLAND_ISLAND_CENTER.x + Math.cos(ang) * rad;
            g.targetZ = GRASSLAND_ISLAND_CENTER.z + Math.sin(ang) * rad;
          }
          g.timer = 7 + Math.random() * 8;
        }
        g.tail.rotation.z = Math.sin(time * 2.2 + g.phase) * 0.24;
        g.root.rotation.y = g.yaw;
      }

      // 2. Tigers (stealthy prowling, crouching, cautious distance + low growl warning)
      for (const t of tigers) {
        const distPlayer = Math.hypot(t.root.position.x - playerPos.x, t.root.position.z - playerPos.z);
        t.growlCooldown -= uDt;
        t.timer -= uDt;

        if (distPlayer < 11.5 && t.state !== 'retreat') {
          if (t.growlCooldown <= 0) {
            t.growlCooldown = 6.5;
            callbacks?.onTigerGrowl?.(distPlayer);
          }
          // Cautious wild predator backs off into taller grass rather than hugging the player
          const awayX = t.root.position.x - playerPos.x;
          const awayZ = t.root.position.z - playerPos.z;
          const len = Math.max(0.01, Math.hypot(awayX, awayZ));
          t.targetX = t.root.position.x + (awayX / len) * 14;
          t.targetZ = t.root.position.z + (awayZ / len) * 14;
          if (groundHeightAt(t.targetX, t.targetZ) < 1.8) {
            t.targetX = GRASSLAND_ISLAND_CENTER.x + 12;
            t.targetZ = GRASSLAND_ISLAND_CENTER.z + 12;
          }
          t.state = 'retreat';
          t.timer = 4.2;
        }

        if (t.state === 'rest') {
          t.body.position.y = THREE.MathUtils.lerp(t.body.position.y, 0.36, uDt * 3);
          t.limbs.fl.rotation.x = THREE.MathUtils.lerp(t.limbs.fl.rotation.x, -1.15, uDt * 3);
          t.limbs.fr.rotation.x = THREE.MathUtils.lerp(t.limbs.fr.rotation.x, -1.15, uDt * 3);
          t.limbs.bl.rotation.x = THREE.MathUtils.lerp(t.limbs.bl.rotation.x, 0.9, uDt * 3);
          t.limbs.br.rotation.x = THREE.MathUtils.lerp(t.limbs.br.rotation.x, 0.9, uDt * 3);
          t.head.rotation.y = Math.sin(time * 0.9 + t.phase) * 0.45;
        } else {
          const targetHeight = t.state === 'stalk' ? 0.58 : 0.78;
          t.body.position.y = THREE.MathUtils.lerp(t.body.position.y, targetHeight, uDt * 4);
          const dx = t.targetX - t.root.position.x;
          const dz = t.targetZ - t.root.position.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.6) {
            const spd = t.state === 'retreat' ? 4.4 : t.state === 'stalk' ? 1.45 : 2.3;
            t.yaw = stepYaw(t.yaw, Math.atan2(dx, dz), uDt * 4.5);
            t.root.position.x += (dx / d) * spd * uDt;
            t.root.position.z += (dz / d) * spd * uDt;
            t.root.position.y = groundHeightAt(t.root.position.x, t.root.position.z);
            t.phase += uDt * (spd * 3.1);
            const sw = Math.sin(t.phase) * 0.52;
            t.limbs.fl.rotation.x = sw;
            t.limbs.br.rotation.x = sw;
            t.limbs.fr.rotation.x = -sw;
            t.limbs.bl.rotation.x = -sw;
          }
        }

        if (t.timer <= 0) {
          const r = Math.random();
          if (r < 0.3) {
            t.state = 'rest';
            t.timer = 6 + Math.random() * 6;
          } else {
            t.state = r < 0.65 ? 'prowl' : 'stalk';
            const ang = Math.random() * Math.PI * 2;
            const rad = 12 + Math.random() * 44;
            t.targetX = GRASSLAND_ISLAND_CENTER.x + Math.cos(ang) * rad;
            t.targetZ = GRASSLAND_ISLAND_CENTER.z + Math.sin(ang) * rad;
            if (groundHeightAt(t.targetX, t.targetZ) < 1.9) {
              t.targetX = GRASSLAND_ISLAND_CENTER.x + 15;
              t.targetZ = GRASSLAND_ISLAND_CENTER.z;
            }
            t.timer = 6 + Math.random() * 6;
          }
        }
        t.tail.rotation.y = Math.sin(time * 2.6 + t.phase) * 0.35;
        t.root.rotation.y = t.yaw;
      }

      // 3. Zebra Herd (coordinated grazing, drinking, and unified startling!)
      herdTimer -= uDt;
      zebraSnortCooldown -= uDt;
      const distPlayerHerd = Math.hypot(herdCenter.x - playerPos.x, herdCenter.y - playerPos.z);
      if (distPlayerHerd < 11.5 && herdState !== 'flee') {
        herdState = 'flee';
        herdTimer = 4.6;
        const awayX = herdCenter.x - playerPos.x;
        const awayZ = herdCenter.y - playerPos.z;
        const len = Math.max(0.01, Math.hypot(awayX, awayZ));
        let tx = herdCenter.x + (awayX / len) * 26;
        let tz = herdCenter.y + (awayZ / len) * 26;
        if (groundHeightAt(tx, tz) < 1.9) {
          tx = GRASSLAND_ISLAND_CENTER.x - 6;
          tz = GRASSLAND_ISLAND_CENTER.z + 6;
        }
        herdTarget.set(tx, tz);
        if (zebraSnortCooldown <= 0) {
          zebraSnortCooldown = 7;
          callbacks?.onZebraSnort?.(distPlayerHerd);
        }
      }

      if (herdTimer <= 0) {
        const r = Math.random();
        if (r < 0.42) {
          herdState = 'graze';
          herdTimer = 6 + Math.random() * 6;
        } else if (r < 0.68) {
          herdState = 'drink';
          const wh = GRASSLAND_WATERHOLES[0];
          const ang = Math.random() * Math.PI * 2;
          herdTarget.set(wh.x + Math.cos(ang) * (wh.radius + 2.4), wh.z + Math.sin(ang) * (wh.radius + 2.4));
          herdTimer = 9 + Math.random() * 5;
        } else {
          herdState = 'walk';
          const ang = Math.random() * Math.PI * 2;
          const rad = 10 + Math.random() * 38;
          herdTarget.set(
            GRASSLAND_ISLAND_CENTER.x + Math.cos(ang) * rad,
            GRASSLAND_ISLAND_CENTER.z + Math.sin(ang) * rad,
          );
          herdTimer = 8 + Math.random() * 6;
        }
      }

      const hdx = herdTarget.x - herdCenter.x;
      const hdz = herdTarget.y - herdCenter.y;
      const hd = Math.hypot(hdx, hdz);
      if (herdState !== 'graze' && hd > 1.0) {
        const hSpd = herdState === 'flee' ? 5.6 : 2.2;
        herdCenter.x += (hdx / hd) * hSpd * uDt;
        herdCenter.y += (hdz / hd) * hSpd * uDt;
      }

      for (const z of zebras) {
        const goalX = herdCenter.x + z.offsetX;
        const goalZ = herdCenter.y + z.offsetZ;
        const dx = goalX - z.root.position.x;
        const dz = goalZ - z.root.position.z;
        const d = Math.hypot(dx, dz);

        if (d > 0.55) {
          const spd = herdState === 'flee' ? 6.0 : 2.5;
          z.yaw = stepYaw(z.yaw, Math.atan2(dx, dz), uDt * 4.5);
          z.root.position.x += (dx / d) * spd * uDt;
          z.root.position.z += (dz / d) * spd * uDt;
          z.root.position.y = groundHeightAt(z.root.position.x, z.root.position.z);
          z.phase += uDt * (spd * 2.8);
          const sw = Math.sin(z.phase) * 0.48;
          z.limbs.fl.rotation.x = sw;
          z.limbs.br.rotation.x = sw;
          z.limbs.fr.rotation.x = -sw;
          z.limbs.bl.rotation.x = -sw;
          z.neck.rotation.x = THREE.MathUtils.lerp(z.neck.rotation.x, 0.05, uDt * 4);
        } else {
          z.limbs.fl.rotation.x = THREE.MathUtils.lerp(z.limbs.fl.rotation.x, 0, uDt * 5);
          z.limbs.fr.rotation.x = THREE.MathUtils.lerp(z.limbs.fr.rotation.x, 0, uDt * 5);
          z.limbs.bl.rotation.x = THREE.MathUtils.lerp(z.limbs.bl.rotation.x, 0, uDt * 5);
          z.limbs.br.rotation.x = THREE.MathUtils.lerp(z.limbs.br.rotation.x, 0, uDt * 5);
          const neckDip =
            herdState === 'graze' || herdState === 'drink'
              ? 0.92 + Math.sin(time * 2.2 + z.phase) * 0.08 + z.grazeBias * 0.2
              : 0.08;
          z.neck.rotation.x = THREE.MathUtils.lerp(z.neck.rotation.x, neckDip, uDt * 2.8);
        }
        z.tail.rotation.z = Math.sin(time * 3.1 + z.phase) * 0.28;
        z.root.rotation.y = z.yaw;
      }
    }
  };

  const getAnimalPositions = () => {
    const out: { kind: string; x: number; z: number }[] = [];
    monkeys.forEach((m) => out.push({ kind: 'monkey', x: m.root.position.x, z: m.root.position.z }));
    lemurs.forEach((l) => out.push({ kind: 'lemur', x: l.root.position.x, z: l.root.position.z }));
    hippos.forEach((h) => out.push({ kind: 'hippo', x: h.root.position.x, z: h.root.position.z }));
    giraffes.forEach((g) => out.push({ kind: 'giraffe', x: g.root.position.x, z: g.root.position.z }));
    tigers.forEach((t) => out.push({ kind: 'tiger', x: t.root.position.x, z: t.root.position.z }));
    zebras.forEach((z) => out.push({ kind: 'zebra', x: z.root.position.x, z: z.root.position.z }));
    return out;
  };

  return {
    group,
    update,
    getAnimalPositions,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(group);
    },
  };
}
