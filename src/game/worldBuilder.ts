import * as THREE from 'three';
import {
  FRESHWATER_SPOTS,
  HOUSE_CENTER,
  groundHeightAt,
  isInsideHouseFootprint,
  terrainSlopeAt,
  trailFactorAt,
} from './terrainMath';
import type { TextureBundle } from './textures';
import type { ItemId } from './types';

export interface WorldPickup {
  id: string;
  itemId: ItemId;
  label: string;
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  collected: boolean;
  respawnTimer: number;
}

export interface ChoppableLog {
  id: string;
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  hp: number;
  maxHp: number;
  respawnTimer: number;
}

export interface TreeObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface IslandWorld {
  terrainMesh: THREE.Mesh;
  pickups: WorldPickup[];
  choppables: ChoppableLog[];
  obstacles: TreeObstacle[];
  updateWind: (time: number, windStrength: number, dt: number) => void;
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

export function buildIslandWorld(
  scene: THREE.Scene,
  textures: TextureBundle,
): IslandWorld {
  const rand = seededRand(4207);
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // --- 1. Sculpted Tropical Island Terrain Mesh ---
  const size = 300;
  const segs = 160;
  const terrainGeo = track(new THREE.PlaneGeometry(size, size, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const c = new THREE.Color();
  const cWetSand = new THREE.Color(0x9a825e);
  const cDrySand = new THREE.Color(0xd7c196);
  const cTrail = new THREE.Color(0x8e724d);
  const cGrassLow = new THREE.Color(0x3b6b2e);
  const cGrassHigh = new THREE.Color(0x1f491e);
  const cRock = new THREE.Color(0x454a48);
  const cMoss = new THREE.Color(0x2d5426);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const slope = terrainSlopeAt(x, z);
    const trail = trailFactorAt(x, z);

    if (y < 0.35) {
      c.copy(cWetSand);
    } else if (y < 2.2) {
      const t = THREE.MathUtils.smoothstep(y, 0.35, 2.2);
      c.copy(cWetSand).lerp(cDrySand, t);
    } else {
      const grassT = THREE.MathUtils.smoothstep(y, 2.0, 3.3);
      c.copy(cDrySand).lerp(cGrassLow, grassT);
      const highT = THREE.MathUtils.smoothstep(y, 4.5, 18.0);
      c.lerp(cGrassHigh, highT * 0.92);

      if (trail > 0.1 && y < 14) {
        c.lerp(cTrail, trail * 0.72);
      }
      // Keep mountain predominantly lush tropical green; expose dark basalt cliffs only on very steep faces
      if (slope > 0.72) {
        const rockT = THREE.MathUtils.smoothstep(slope, 0.72, 1.05) * 0.75;
        c.lerp(cRock, rockT);
        c.lerp(cMoss, 0.25);
      }
    }

    // Natural organic micro-variation in grass/sand tones
    const micro = Math.sin(x * 0.37) * Math.cos(z * 0.41) * 0.04 + Math.sin(x * 0.11 + z * 0.13) * 0.03;
    colors[i * 3] = Math.max(0, Math.min(1, c.r + micro));
    colors[i * 3 + 1] = Math.max(0, Math.min(1, c.g + micro));
    colors[i * 3 + 2] = Math.max(0, Math.min(1, c.b + micro));
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: textures.terrainBump,
      bumpScale: 0.11,
      roughness: 0.94,
      metalness: 0.01,
      envMapIntensity: 0.35,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // --- 2. Two Serene Freshwater Pools (Mountain Spring + Palm Lagoon Pool) ---
  const freshwaterMats: THREE.ShaderMaterial[] = [];
  for (const spot of FRESHWATER_SPOTS) {
    const fwGeo = track(new THREE.CircleGeometry(spot.radius + 0.8, 28));
    fwGeo.rotateX(-Math.PI / 2);
    const fwMat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            float ripple = sin(r * 16.0 - uTime * 2.6) * 0.5 + 0.5;
            vec3 col = mix(vec3(0.12, 0.52, 0.58), vec3(0.42, 0.80, 0.84), ripple * 0.35 + (1.0 - r) * 0.3);
            float alpha = smoothstep(1.0, 0.72, r) * 0.84;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );
    freshwaterMats.push(fwMat);
    const fwMesh = new THREE.Mesh(fwGeo, fwMat);
    fwMesh.position.set(spot.x, spot.waterY, spot.z);
    fwMesh.renderOrder = 2;
    scene.add(fwMesh);
  }

  // --- 3. Composite Procedural Palm & Coconut Trees (Curved Trunks + Layered Fronds + Coconuts) ---
  const palmBarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8cfc2,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.07,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.3,
    }),
  );
  const frondMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d6229,
      roughness: 0.68,
      metalness: 0.02,
      envMapIntensity: 0.3,
      side: THREE.DoubleSide,
    }),
  );
  const coconutMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c3d1e,
      roughness: 0.8,
      metalness: 0.02,
      envMapIntensity: 0.25,
    }),
  );

  // Build one sculpted arched palm frond geometry reused across crowns
  const buildFrondGeometry = () => {
    const segsLen = 8;
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= segsLen; i++) {
      const t = i / segsLen;
      const z = t * 3.3;
      const y = Math.sin(t * Math.PI * 0.72) * 0.68 - t * t * 0.92;
      const halfW = Math.sin(t * Math.PI) * 0.56 + 0.04;
      positions.push(-halfW, y - 0.09, z);
      positions.push(0, y + 0.04, z);
      positions.push(halfW, y - 0.09, z);
      normals.push(-0.2, 0.95, 0, 0, 1, 0, 0.2, 0.95, 0);
      if (i < segsLen) {
        const row = i * 3;
        const next = (i + 1) * 3;
        indices.push(row, next, row + 1, row + 1, next, next + 1);
        indices.push(row + 1, next + 1, row + 2, row + 2, next + 1, next + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return track(g);
  };
  const frondGeo = buildFrondGeometry();
  const cocoGeo = track(new THREE.SphereGeometry(0.17, 8, 7));

  const swayingCrowns: { group: THREE.Group; phase: number; baseRotX: number; baseRotZ: number }[] =
    [];
  const obstacles: TreeObstacle[] = [];

  const createPalmTree = (x: number, z: number, height: number, lean: number, yaw: number) => {
    const y = groundHeightAt(x, z);
    const palmGroup = new THREE.Group();
    palmGroup.position.set(x, y - 0.15, z);
    palmGroup.rotation.y = yaw;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(lean * 0.32, height * 0.35, 0),
      new THREE.Vector3(lean * 0.78, height * 0.72, 0),
      new THREE.Vector3(lean, height, 0),
    ]);
    const trunkGeo = track(new THREE.TubeGeometry(curve, 9, 0.22, 7, false));
    const tPos = trunkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const py = tPos.getY(i);
      const frac = Math.max(0, Math.min(1, py / height));
      const cPt = curve.getPoint(frac);
      const scale = 1.25 - frac * 0.62;
      tPos.setX(i, cPt.x + (tPos.getX(i) - cPt.x) * scale);
      tPos.setZ(i, cPt.z + (tPos.getZ(i) - cPt.z) * scale);
    }
    trunkGeo.computeVertexNormals();
    const trunkMesh = new THREE.Mesh(trunkGeo, palmBarkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    palmGroup.add(trunkMesh);

    const crown = new THREE.Group();
    crown.position.set(lean, height, 0);
    const frondCount = 11;
    for (let f = 0; f < frondCount; f++) {
      const ang = (f / frondCount) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const pitch = f % 2 === 0 ? -0.16 : 0.22;
      const fm = new THREE.Mesh(frondGeo, frondMat);
      fm.rotation.y = ang;
      fm.rotation.x = pitch;
      const s = 0.85 + rand() * 0.35;
      fm.scale.set(s, s, s);
      fm.castShadow = true;
      crown.add(fm);
    }

    for (let k = 0; k < 4; k++) {
      const ca = (k / 4) * Math.PI * 2 + 0.4;
      const coco = new THREE.Mesh(cocoGeo, coconutMat);
      coco.position.set(Math.cos(ca) * 0.24, -0.25 - (k % 2) * 0.1, Math.sin(ca) * 0.24);
      coco.scale.set(0.95, 1.15, 0.95);
      crown.add(coco);
    }

    palmGroup.add(crown);
    scene.add(palmGroup);
    swayingCrowns.push({
      group: crown,
      phase: rand() * Math.PI * 2,
      baseRotX: 0,
      baseRotZ: 0,
    });
    obstacles.push({ x, z, radius: 0.42 });
  };

  // Keep a wide, sunlit coastal clearing around the wooden house so the dense forest stands farther back
  const distFromHome = (x: number, z: number) =>
    Math.hypot(x - HOUSE_CENTER.x, z - HOUSE_CENTER.z);

  // Curated hero palm placements set well back from the house along the outer beach flanks
  const heroPalms: [number, number, number, number, number][] = [
    [-20.5, 25.0, 8.6, 1.8, 0.9],
    [21.0, 24.5, 8.2, 1.7, 3.6],
    [-26.0, 14.5, 9.2, 1.6, 0.4],
    [27.5, 13.0, 8.4, 1.5, 2.7],
    [-17.5, 33.0, 7.6, 1.9, 1.3],
    [18.5, 32.0, 7.9, 1.7, 4.4],
    [-31.0, 22.0, 8.8, 1.6, 1.1],
    [31.5, 19.5, 8.5, 1.5, 5.0],
  ];
  for (const [px, pz, ph, pl, py] of heroPalms) {
    createPalmTree(px, pz, ph, pl, py);
  }

  let placedPalms = 0;
  for (let attempt = 0; attempt < 460 && placedPalms < 68; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + rand() * 44;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = groundHeightAt(x, z);
    if (y < 1.2 || y > 18.0) continue;
    if (distFromHome(x, z) < 19.5) continue;
    if (isInsideHouseFootprint(x, z, 8.0)) continue;
    if (trailFactorAt(x, z) > 0.35) continue;
    if (Math.abs(x) < 12 && z > 14 && z < 38) continue;
    if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < 3.6)) continue;
    createPalmTree(x, z, 6.4 + rand() * 4.2, 0.8 + rand() * 1.5, rand() * Math.PI * 2);
    placedPalms++;
  }

  // --- 4. Dense Multi-Tier Tropical Rainforest (Mountain & Distant Flanks, Far From Home!) ---
  const buildLeafClusterGeometry = (blades: number, radius: number, height: number) => {
    const positions: number[] = [];
    const indices: number[] = [];
    let vOffset = 0;
    for (let i = 0; i < blades; i++) {
      const ang = (i / blades) * Math.PI * 2 + (i % 2) * 0.28;
      const tilt = 0.22 + (i % 3) * 0.25;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const len = radius * (0.8 + (i % 3) * 0.16);
      const w = radius * 0.42;
      const hMid = height * (0.48 + (i % 2) * 0.26);
      const hTip = height * 0.14 - tilt * 0.32;

      // 4-vertex diamond leaf blade radiating from cluster core
      const p0 = [0, 0.08, 0];
      const p1 = [cosA * len * 0.48 - sinA * w, hMid, sinA * len * 0.48 + cosA * w];
      const p2 = [cosA * len, hTip, sinA * len];
      const p3 = [cosA * len * 0.48 + sinA * w, hMid, sinA * len * 0.48 - cosA * w];
      positions.push(...p0, ...p1, ...p2, ...p3);
      indices.push(vOffset, vOffset + 1, vOffset + 2, vOffset, vOffset + 2, vOffset + 3);
      vOffset += 4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return track(g);
  };

  const mtnTreePositions: { x: number; y: number; z: number; scale: number; rot: number }[] = [];
  for (let attempt = 0; attempt < 7200 && mtnTreePositions.length < 680; attempt++) {
    const x = (rand() - 0.5) * 124;
    const z = -114 + rand() * 122;
    const y = groundHeightAt(x, z);
    const slope = terrainSlopeAt(x, z);
    if (y < 2.6 || y > 33.0 || slope > 2.4) continue;
    // Keep dense forest far from the wooden house, wide open backyard meadow gap, and front beach
    if (distFromHome(x, z) < 28.0) continue;
    if (z > -28.0 && Math.abs(x) < 26.0) continue;
    if (trailFactorAt(x, z) > 0.34) continue;
    if (FRESHWATER_SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + 1.8)) continue;
    if (mtnTreePositions.some((t) => Math.hypot(t.x - x, t.z - z) < 1.65)) continue;
    mtnTreePositions.push({ x, y, z, scale: 0.95 + rand() * 0.95, rot: rand() * Math.PI * 2 });
    if (y < 14) obstacles.push({ x, z, radius: 0.46 });
  }

  const mtnTrunkGeo = track(new THREE.CylinderGeometry(0.18, 0.36, 4.0, 7));
  mtnTrunkGeo.translate(0, 2.0, 0);
  const mtnTrunkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x453222,
      bumpMap: textures.barkBump,
      bumpScale: 0.05,
      roughness: 0.92,
      envMapIntensity: 0.24,
    }),
  );
  // 3 lush overlapping canopy tiers for thick, continuous rainforest cover
  const mtnCanopyGeo1 = buildLeafClusterGeometry(11, 3.25, 1.6);
  const mtnCanopyGeo2 = buildLeafClusterGeometry(9, 2.65, 1.5);
  const mtnCanopyGeo3 = buildLeafClusterGeometry(8, 2.05, 1.4);
  const mtnCanopyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.01,
      envMapIntensity: 0.22,
      side: THREE.DoubleSide,
    }),
  );

  const trunkInst = new THREE.InstancedMesh(mtnTrunkGeo, mtnTrunkMat, mtnTreePositions.length);
  const canopyInst1 = new THREE.InstancedMesh(mtnCanopyGeo1, mtnCanopyMat, mtnTreePositions.length);
  const canopyInst2 = new THREE.InstancedMesh(mtnCanopyGeo2, mtnCanopyMat, mtnTreePositions.length);
  const canopyInst3 = new THREE.InstancedMesh(mtnCanopyGeo3, mtnCanopyMat, mtnTreePositions.length);
  trunkInst.castShadow = true;
  canopyInst1.castShadow = true;
  canopyInst1.receiveShadow = true;
  canopyInst2.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  mtnTreePositions.forEach((t, idx) => {
    dummy.position.set(t.x, t.y - 0.55, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.set(t.scale, t.scale, t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, t.y + 2.55 * t.scale, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.set(t.scale, t.scale, t.scale);
    dummy.updateMatrix();
    canopyInst1.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, t.y + 3.55 * t.scale, t.z);
    dummy.rotation.set(0, t.rot + 0.55, 0);
    dummy.scale.set(t.scale * 0.92, t.scale * 0.96, t.scale * 0.92);
    dummy.updateMatrix();
    canopyInst2.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, t.y + 4.4 * t.scale, t.z);
    dummy.rotation.set(0, t.rot + 1.15, 0);
    dummy.scale.set(t.scale * 0.78, t.scale * 0.9, t.scale * 0.78);
    dummy.updateMatrix();
    canopyInst3.setMatrixAt(idx, dummy.matrix);

    // Rich layered rainforest greens (deep shaded understory to sunlit emerald crown)
    const hue = 0.29 + (rand() - 0.5) * 0.06;
    const sat = 0.48 + rand() * 0.16;
    tint.setHSL(hue, sat, 0.2 + rand() * 0.08, THREE.SRGBColorSpace);
    canopyInst1.setColorAt(idx, tint);
    tint.setHSL(hue + 0.01, sat, 0.26 + rand() * 0.08, THREE.SRGBColorSpace);
    canopyInst2.setColorAt(idx, tint);
    tint.setHSL(hue + 0.015, sat + 0.04, 0.31 + rand() * 0.08, THREE.SRGBColorSpace);
    canopyInst3.setColorAt(idx, tint);
  });
  trunkInst.computeBoundingSphere();
  canopyInst1.computeBoundingSphere();
  canopyInst2.computeBoundingSphere();
  canopyInst3.computeBoundingSphere();
  scene.add(trunkInst, canopyInst1, canopyInst2, canopyInst3);

  // --- 5. Dense Tropical Ferns, Forest Undergrowth & Hibiscus/Plumeria Flowers (Instanced) ---
  const bushPositions: { x: number; y: number; z: number; s: number; rot: number }[] = [];
  for (let attempt = 0; attempt < 2800 && bushPositions.length < 480; attempt++) {
    const x = (rand() - 0.5) * 120;
    const z = -110 + rand() * 140;
    const y = groundHeightAt(x, z);
    if (y < 2.2 || y > 31.0) continue;
    if (distFromHome(x, z) < 26.0) continue;
    if (z > -24.0 && Math.abs(x) < 24.0) continue;
    if (trailFactorAt(x, z) > 0.35) continue;
    if (FRESHWATER_SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius - 0.2)) continue;
    bushPositions.push({ x, y, z, s: 0.82 + rand() * 0.88, rot: rand() * Math.PI * 2 });
  }
  const bushGeo = buildLeafClusterGeometry(10, 1.45, 0.85);
  const bushMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      envMapIntensity: 0.22,
      side: THREE.DoubleSide,
    }),
  );
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushPositions.length);
  bushInst.receiveShadow = true;

  const flowerGeo = track(new THREE.OctahedronGeometry(0.12, 0));
  const flowerMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, envMapIntensity: 0.3 }));
  const flowerCount = 220;
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  const flowerPalette = [0xd94652, 0xe8a832, 0xf5ead2, 0xd4568d];

  bushPositions.forEach((b, i) => {
    dummy.position.set(b.x, b.y - 0.05, b.z);
    dummy.rotation.set(0, b.rot, 0);
    dummy.scale.set(b.s, b.s, b.s);
    dummy.updateMatrix();
    bushInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.30 + (rand() - 0.5) * 0.06, 0.48, 0.24 + rand() * 0.1, THREE.SRGBColorSpace);
    bushInst.setColorAt(i, tint);
  });
  for (let i = 0; i < flowerCount; i++) {
    const b = bushPositions[i % bushPositions.length];
    const ang = rand() * Math.PI * 2;
    const rad = 0.25 + rand() * 0.72;
    const fx = b.x + Math.cos(ang) * rad;
    const fz = b.z + Math.sin(ang) * rad;
    const fy = groundHeightAt(fx, fz);
    dummy.position.set(fx, fy + 0.28 + rand() * 0.26, fz);
    dummy.rotation.set(rand(), rand(), rand());
    dummy.scale.set(1, 0.5, 1);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);
    tint.setHex(flowerPalette[i % flowerPalette.length]);
    flowerInst.setColorAt(i, tint);
  }
  bushInst.computeBoundingSphere();
  flowerInst.computeBoundingSphere();
  scene.add(bushInst, flowerInst);

  // --- 6. Sculpted Dark Volcanic Basalt Boulders (Instanced) ---
  const rockGeo = track(new THREE.DodecahedronGeometry(1.0, 1));
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const n = 0.82 + 0.3 * Math.sin(vx * 3.1 + vy * 2.4 + vz * 2.9);
    rPos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
  }
  rockGeo.computeVertexNormals();
  const rockMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      bumpMap: textures.rockBump,
      bumpScale: 0.09,
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: 0.24,
    }),
  );
  const rockData: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }[] =
    [];
  for (const spot of FRESHWATER_SPOTS) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + rand() * 0.4;
      const x = spot.x + Math.cos(a) * (spot.radius + 0.7);
      const z = spot.z + Math.sin(a) * (spot.radius + 0.7);
      const s = 0.65 + rand() * 0.9;
      rockData.push({ x, y: groundHeightAt(x, z), z, sx: s * 1.2, sy: s * 0.8, sz: s, rot: rand() * 6 });
    }
  }
  for (let i = 0; i < 60; i++) {
    const a = rand() * Math.PI * 2;
    const r = 16 + rand() * 48;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = groundHeightAt(x, z);
    if (y < -0.2) continue;
    if (isInsideHouseFootprint(x, z, 4)) continue;
    if (trailFactorAt(x, z) > 0.35) continue;
    const s = 0.55 + rand() * 1.6;
    rockData.push({ x, y, z, sx: s * (0.9 + rand() * 0.4), sy: s * 0.72, sz: s, rot: rand() * 6 });
    if (s > 1.1) obstacles.push({ x, z, radius: s * 0.82 });
  }
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockData.length);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockData.forEach((r, i) => {
    dummy.position.set(r.x, r.y + r.sy * 0.16, r.z);
    dummy.rotation.set(0, r.rot, 0);
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    // Authentic dark volcanic basalt & coastal slate tones (sRGB hex converts properly to linear!)
    const basaltPalette = [0x4b4a46, 0x57544d, 0x3e4042, 0x625d54, 0x474540];
    tint.setHex(basaltPalette[i % basaltPalette.length]);
    rockInst.setColorAt(i, tint);
  });
  rockInst.computeBoundingSphere();
  scene.add(rockInst);

  // --- 7. Choppable Driftwood Logs (Yield Split Firewood with Stone Axe) ---
  const choppables: ChoppableLog[] = [];
  const logMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x866d54,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.04,
      roughness: 0.86,
    }),
  );
  const driftCoords: [number, number][] = [
    [-11.5, 29.5],
    [12.5, 30.2],
    [-21.0, 22.5],
    [24.5, 20.5],
    [-8.5, 5.5],
    [16.0, -3.5],
    [4.5, 33.8],
  ];
  driftCoords.forEach(([lx, lz], idx) => {
    const ly = groundHeightAt(lx, lz);
    const lg = new THREE.Group();
    lg.position.set(lx, ly + 0.16, lz);
    lg.rotation.y = rand() * Math.PI;
    const mainLog = new THREE.Mesh(track(new THREE.CylinderGeometry(0.19, 0.24, 2.3, 9)), logMat);
    mainLog.rotation.z = Math.PI / 2;
    mainLog.castShadow = true;
    mainLog.receiveShadow = true;
    lg.add(mainLog);
    const stub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.11, 0.7, 7)), logMat);
    stub.position.set(0.35, 0.18, 0.15);
    stub.rotation.set(0.4, 0, -0.7);
    lg.add(stub);
    scene.add(lg);
    choppables.push({
      id: `driftlog_${idx}`,
      mesh: lg,
      pos: new THREE.Vector3(lx, ly + 0.25, lz),
      hp: 3,
      maxHp: 3,
      respawnTimer: 0,
    });
  });

  // --- 8. Gatherable Ground Pickups (Branches, Dry Leaves, Stones, Firewood, Coconuts) ---
  const pickups: WorldPickup[] = [];
  const branchMat = track(new THREE.MeshStandardMaterial({ color: 0x7a5738, roughness: 0.86 }));
  const leafDryMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc29848, roughness: 0.84, side: THREE.DoubleSide }),
  );
  const pebbleMat = track(new THREE.MeshStandardMaterial({ color: 0x747b80, roughness: 0.82 }));
  const shadowPlaneGeo = track(new THREE.CircleGeometry(0.45, 12));
  shadowPlaneGeo.rotateX(-Math.PI / 2);
  const shadowPlaneMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );

  const spawnPickup = (itemId: ItemId, x: number, z: number, idx: number) => {
    const y = groundHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const shadow = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadow.position.y = 0.025;
    g.add(shadow);

    let label = 'Item';
    if (itemId === 'branch') {
      label = 'Small Branches';
      for (let b = 0; b < 3; b++) {
        const m = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.035, 0.75, 6)), branchMat);
        m.position.set((b - 1) * 0.08, 0.05 + b * 0.02, 0);
        m.rotation.set(Math.PI / 2, 0, (b - 1) * 0.35 + 0.2);
        g.add(m);
      }
    } else if (itemId === 'dry_leaves') {
      label = 'Dry Palm Leaves';
      for (let l = 0; l < 4; l++) {
        const m = new THREE.Mesh(track(new THREE.ConeGeometry(0.18, 0.55, 4)), leafDryMat);
        m.position.set(Math.cos(l * 1.5) * 0.14, 0.06, Math.sin(l * 1.5) * 0.14);
        m.rotation.set(Math.PI / 2 - 0.18, l * 1.5, 0);
        m.scale.set(1, 1, 0.25);
        g.add(m);
      }
    } else if (itemId === 'stone') {
      label = 'Smooth Stones';
      for (let s = 0; s < 3; s++) {
        const m = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.14 - s * 0.02, 1)), pebbleMat);
        m.position.set(Math.cos(s * 2.1) * 0.15, 0.09, Math.sin(s * 2.1) * 0.15);
        m.scale.set(1.2, 0.65, 1.0);
        g.add(m);
      }
    } else if (itemId === 'firewood') {
      label = 'Split Firewood';
      for (let w = 0; w < 3; w++) {
        const m = new THREE.Mesh(track(new THREE.CylinderGeometry(0.07, 0.075, 0.62, 7)), logMat);
        m.position.set((w - 1) * 0.11, w === 1 ? 0.14 : 0.07, 0);
        m.rotation.z = Math.PI / 2;
        g.add(m);
      }
    } else if (itemId === 'coconut') {
      label = 'Fresh Coconut';
      const m = new THREE.Mesh(cocoGeo, coconutMat);
      m.position.y = 0.16;
      m.scale.set(1.1, 1.25, 1.1);
      g.add(m);
    }

    scene.add(g);
    pickups.push({
      id: `pickup_${itemId}_${idx}`,
      itemId,
      label,
      mesh: g,
      pos: new THREE.Vector3(x, y + 0.15, z),
      collected: false,
      respawnTimer: 0,
    });
  };

  // Curated starter pickups right along the beach path from the house so the player finds materials naturally!
  const curatedPickups: [ItemId, number, number][] = [
    ['branch', -4.2, 23.2],
    ['dry_leaves', 4.8, 24.0],
    ['stone', 3.4, 28.5],
    ['stone', -5.6, 28.0],
    ['coconut', -7.2, 21.2],
    ['coconut', 8.5, 20.6],
    ['firewood', -8.8, 17.0],
    ['branch', 9.2, 24.8],
    ['dry_leaves', -11.0, 26.2],
    ['stone', 0.8, 32.5],
  ];
  curatedPickups.forEach(([id, x, z], i) => spawnPickup(id, x, z, i));

  // Scatter additional natural pickups around trails, beach, and mountain foothills
  const poolTypes: ItemId[] = ['branch', 'dry_leaves', 'stone', 'coconut', 'firewood'];
  for (let i = 0; i < 42; i++) {
    const a = rand() * Math.PI * 2;
    const r = 12 + rand() * 38;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = groundHeightAt(x, z);
    if (y < 0.7 || y > 13.0 || isInsideHouseFootprint(x, z, 2.5)) continue;
    spawnPickup(poolTypes[i % poolTypes.length], x, z, 100 + i);
  }

  // Wind animation updater
  const updateWind = (time: number, windStrength: number, dt: number) => {
    for (const fMat of freshwaterMats) {
      fMat.uniforms.uTime.value = time;
    }
    const swayAmp = 0.045 + windStrength * 0.11;
    const swaySpeed = 1.4 + windStrength * 1.5;
    for (const c of swayingCrowns) {
      c.group.rotation.z = c.baseRotZ + Math.sin(time * swaySpeed + c.phase) * swayAmp;
      c.group.rotation.x = c.baseRotX + Math.cos(time * swaySpeed * 0.8 + c.phase) * swayAmp * 0.7;
    }

    // Gentle respawn timers for collected world items
    for (const p of pickups) {
      if (p.collected) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.collected = false;
          p.mesh.visible = true;
        }
      }
    }
    for (const ch of choppables) {
      if (ch.hp <= 0) {
        ch.respawnTimer -= dt;
        if (ch.respawnTimer <= 0) {
          ch.hp = ch.maxHp;
          ch.mesh.visible = true;
        }
      }
    }
  };

  return {
    terrainMesh,
    pickups,
    choppables,
    obstacles,
    updateWind,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
