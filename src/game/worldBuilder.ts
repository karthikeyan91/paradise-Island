import * as THREE from 'three';
import {
  FRESHWATER_SPOTS,
  groundHeightAt,
  isInsideHouseFootprint,
  terrainSlopeAt,
  trailFactorAt,
} from './terrainMath';
import type { TextureBundle } from './textures';
import type { ItemId } from './types';
import { buildVegetationSystem } from './vegetation/vegetationSystem';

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
  updateWind: (
    time: number,
    windStrength: number,
    dt: number,
    cameraPos?: THREE.Vector3,
    sunPos?: THREE.Vector3,
    sunColor?: THREE.Color,
  ) => void;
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

  // --- 3, 4 & 5. Structured 3D Tropical Vegetation System (Instanced + LOD + Wind + SSS) ---
  // Replaces flat cutout canopies with ringed coconut palms (individual pinnate leaflets),
  // multi-branch broadleaf tropical trees (exposed limbs + veined 3D leaves), sword ferns,
  // woody shrubs, broadleaf Alocasia plants, beach dune vegetation, 3D flowers, and 3D grass blades.
  const vegetation = track(buildVegetationSystem(scene));
  const obstacles: TreeObstacle[] = [...vegetation.obstacles];

  // Shared pickup geometry/material for fallen coconuts on the beach
  const coconutMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c3d1e,
      roughness: 0.8,
      metalness: 0.02,
      envMapIntensity: 0.25,
    }),
  );
  const cocoGeo = track(new THREE.SphereGeometry(0.17, 8, 7));
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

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

  // Wind, LOD, subsurface lighting & respawn updater
  const updateWind: IslandWorld['updateWind'] = (
    time,
    windStrength,
    dt,
    cameraPos,
    sunPos,
    sunColor,
  ) => {
    for (const fMat of freshwaterMats) {
      fMat.uniforms.uTime.value = time;
    }
    vegetation.update({ time, windStrength, cameraPos, sunPos, sunColor });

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
