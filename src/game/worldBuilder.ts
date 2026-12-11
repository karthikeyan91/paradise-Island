import * as THREE from 'three';
import {
  FRESHWATER_SPOTS,
  groundHeightAt,
  isInsideHouseFootprint,
  terrainSlopeAt,
  trailFactorAt,
} from './terrainMath';
import { isInsideAnyFarmFootprint } from './farmLayout';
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
    rainWetness?: number,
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

/**
 * Builds 3 distinct weathered volcanic/coastal boulder prototypes so rocks never look like repeated identical blobs:
 * 0: Jagged volcanic crag boulder
 * 1: Stratified coastal shelf slab
 * 2: Rounded weathered river/forest boulder
 */
function createRockPrototype(kind: 0 | 1 | 2): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);

    if (kind === 0) {
      // Jagged faceted basalt ridges
      const ridge1 = Math.abs(Math.sin(vx * 2.8 + vz * 2.1 + vy * 1.6));
      const ridge2 = Math.sin(vx * 5.2 - vy * 3.7 + vz * 4.1) * 0.12;
      const scale = 0.78 + ridge1 * 0.34 + ridge2;
      vx *= scale * 1.08;
      vy *= scale * 0.84;
      vz *= scale * 0.96;
      if (vy < -0.35) vy = -0.35 + (vy + 0.35) * 0.35; // flat stable bottom embed
    } else if (kind === 1) {
      // Layered coastal volcanic shelf slab
      const strata = Math.sin(vy * 9.0 + vx * 1.5) * 0.08;
      const outline = 0.86 + Math.sin(Math.atan2(vz, vx) * 3.0 + 0.9) * 0.22 + Math.cos(vx * 3.4 - vz * 2.8) * 0.11;
      vx *= outline * 1.28;
      vy *= (0.48 + strata);
      vz *= outline * 1.05;
      if (vy > 0.28) vy = 0.28 + (vy - 0.28) * 0.45;
    } else {
      // Organic weathered inland boulder with subtle crevices
      const broad = 0.88 + Math.sin(vx * 2.2 + vy * 1.8) * 0.16 + Math.cos(vz * 2.6 - vx * 1.9) * 0.12;
      const pit = Math.sin(vx * 6.5 + vz * 5.8 + vy * 4.4) * 0.05;
      const s = broad + pit;
      vx *= s * 1.04;
      vy *= s * 0.76;
      vz *= s * 1.02;
    }

    pos.setXYZ(i, vx, vy, vz);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a small tapered curved buttress root geometry flaring outward from a tree trunk base.
 */
function createButtressRootGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.055, 0.16, 1.05, 6, 4);
  geo.translate(0, 0.52, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // 0..1.05
    const z = pos.getZ(i);
    const t = y / 1.05;
    // Curve naturally into forest soil at the base (y=0) and tuck tightly into trunk at top
    const archZ = Math.pow(1 - t, 1.75) * 0.36;
    const flattenY = t < 0.28 ? y * 0.5 : y;
    const gnarl = Math.sin(t * 7.5 + x * 8.0) * 0.015;
    pos.setXYZ(i, x * (1.12 - t * 0.42) + gnarl, flattenY * 0.44 - (1 - t) * 0.14, z + archZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a small natural shell / scalloped beach detail geometry.
 */
function createSeashellGeometry(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(0.09, 0.14, 7, 1);
  geo.rotateX(Math.PI * 0.48);
  geo.scale(1.15, 0.45, 1.0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a small cluster of 3 underwater seagrass blades swaying in shallow clear coves.
 */
function createSeagrassClusterGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  for (let b = 0; b < 4; b++) {
    const angle = (b / 4) * Math.PI * 2 + b * 0.35;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const ox = cosA * 0.06;
    const oz = sinA * 0.06;
    const height = 0.42 + (b % 3) * 0.14;
    const segs = 3;
    const baseW = 0.048;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = baseW * (1 - t * 0.82);
      const y = t * height;
      const lean = t * t * 0.16;
      const px = ox + cosA * lean;
      const pz = oz + sinA * lean;
      const sx = -sinA * w;
      const sz = cosA * w;

      positions.push(px - sx, y, pz - sz);
      positions.push(px + sx, y, pz + sz);
      normals.push(cosA * 0.3, 0.92, sinA * 0.3);
      normals.push(cosA * 0.3, 0.92, sinA * 0.3);
    }

    for (let s = 0; s < segs; s++) {
      const a = vertOffset + s * 2;
      const b0 = a + 1;
      const c0 = a + 2;
      const d0 = a + 3;
      indices.push(a, b0, c0, b0, d0, c0);
    }
    vertOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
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

  // --- 1. Sculpted Tropical Island Terrain Mesh (Higher Resolution + Dynamic Wet-Sand & Rain PBR Shader) ---
  const size = 300;
  const segs = 184;
  const terrainGeo = track(new THREE.PlaneGeometry(size, size, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const c = new THREE.Color();
  const cSeabed = new THREE.Color(0x94825f);
  const cWetSand = new THREE.Color(0x9b8259);
  const cDrySand = new THREE.Color(0xcab286);
  const cWarmSand = new THREE.Color(0xba9e6f);
  const cTrail = new THREE.Color(0x846744);
  const cGrassLow = new THREE.Color(0x3a6c2d);
  const cGrassHigh = new THREE.Color(0x1f491e);
  const cRock = new THREE.Color(0x454947);
  const cMoss = new THREE.Color(0x2d5426);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const slope = terrainSlopeAt(x, z);
    const trail = trailFactorAt(x, z);

    if (y < -0.1) {
      const deepT = THREE.MathUtils.smoothstep(y, -0.1, -3.5);
      c.copy(cSeabed).lerp(new THREE.Color(0x5b6150), deepT * 0.55);
    } else if (y < 0.42) {
      c.copy(cWetSand);
    } else if (y < 2.25) {
      const t = THREE.MathUtils.smoothstep(y, 0.42, 2.25);
      const duneTone = Math.sin(x * 0.17 + z * 0.13) * 0.5 + 0.5;
      c.copy(cWetSand).lerp(cDrySand, t);
      c.lerp(cWarmSand, duneTone * 0.25 * t);
    } else {
      const grassT = THREE.MathUtils.smoothstep(y, 2.0, 3.35);
      c.copy(cDrySand).lerp(cGrassLow, grassT);
      const highT = THREE.MathUtils.smoothstep(y, 4.5, 18.0);
      c.lerp(cGrassHigh, highT * 0.92);

      if (trail > 0.1 && y < 14) {
        c.lerp(cTrail, trail * 0.72);
      }
      // Keep mountain predominantly lush tropical green; expose weathered basalt cliffs on very steep faces
      if (slope > 0.72) {
        const rockT = THREE.MathUtils.smoothstep(slope, 0.72, 1.05) * 0.78;
        c.lerp(cRock, rockT);
        c.lerp(cMoss, 0.24);
      }
    }

    // Natural organic micro-variation in grass/sand tones
    const micro =
      Math.sin(x * 0.37) * Math.cos(z * 0.41) * 0.036 +
      Math.sin(x * 0.11 + z * 0.13) * 0.028;
    colors[i * 3] = Math.max(0, Math.min(1, c.r + micro));
    colors[i * 3 + 1] = Math.max(0, Math.min(1, c.g + micro));
    colors[i * 3 + 2] = Math.max(0, Math.min(1, c.b + micro));
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  // Shared reactive uniforms for terrain wet shoreline sand, seabed caustics, and rain wetness
  const terrainUniforms = {
    uTime: { value: 0 },
    uWind: { value: 0.4 },
    uRainWetness: { value: 0 },
    uSunElev: { value: 0.5 },
  };

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: textures.terrainBump,
      bumpScale: 0.15,
      roughness: 0.94,
      metalness: 0.01,
      envMapIntensity: 0.42,
    }),
  );

  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = terrainUniforms.uTime;
    shader.uniforms.uWind = terrainUniforms.uWind;
    shader.uniforms.uRainWetness = terrainUniforms.uRainWetness;
    shader.uniforms.uSunElev = terrainUniforms.uSunElev;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 tWorld = modelMatrix * vec4(transformed, 1.0);
        vTerrainWorldPos = tWorld.xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWind;
        uniform float uRainWetness;
        uniform float uSunElev;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;

        float tHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float tNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
            mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wpXZ = vTerrainWorldPos.xz;
        float wpY = vTerrainWorldPos.y;

        // Multi-scale world-space sand grain, grass dapple & organic weathering (prevents flat terrain)
        float fineGrain = tNoise(wpXZ * 5.2);
        float medPatch = tNoise(wpXZ * 0.42);
        float windRipple = sin(wpXZ.y * 2.6 + sin(wpXZ.x * 0.9) * 1.4) * 0.5 + 0.5;
        float sandMask = smoothstep(2.65, 1.55, wpY);

        // Warm dry sand grain sparkle & tactile wind-ripple tonal contrast
        float sandDetail = (fineGrain - 0.5) * 0.11 + (windRipple - 0.5) * 0.065;
        float grassDetail = (medPatch - 0.5) * 0.15 + (fineGrain - 0.5) * 0.055;
        diffuseColor.rgb *= (1.0 + mix(grassDetail, sandDetail, sandMask));

        // Dynamic wet shoreline sand zone synced to incoming/retreating ocean swash
        float coastAngle = atan(wpXZ.y, wpXZ.x);
        float coastIrreg = sin(coastAngle * 4.0 + wpXZ.x * 0.055) * 0.55 + cos(coastAngle * 7.0 - wpXZ.y * 0.048) * 0.35;
        float swashWave = sin(uTime * 1.12 + coastIrreg * 1.45) * 0.72 + sin(uTime * 0.67 - coastIrreg * 1.1 + 1.4) * 0.28;
        float swashRunup = 0.52 + (swashWave * 0.5 + 0.5) * 0.32 * (0.85 + uWind * 0.35);
        float shoreWet = smoothstep(swashRunup + 0.48, swashRunup - 0.12, wpY) * smoothstep(-2.4, -0.05, wpY);
        float totalWet = clamp(max(shoreWet, uRainWetness * 0.72), 0.0, 1.0);

        // Wet sand & damp soil darken naturally with warm saturation
        diffuseColor.rgb *= mix(1.0, 0.56, shoreWet * 0.88);
        diffuseColor.rgb *= mix(1.0, 0.76, uRainWetness * (1.0 - shoreWet) * 0.65);

        // Animated underwater sunlight caustics right on the shallow sandy seabed
        float seabedMask = smoothstep(0.08, -0.22, wpY) * smoothstep(-3.6, -0.8, wpY);
        if (seabedMask > 0.01) {
          float c1 = abs(tNoise(wpXZ * 0.62 + vec2(uTime * 0.24, -uTime * 0.18)) - 0.5);
          float c2 = abs(tNoise(wpXZ * 0.94 - vec2(uTime * 0.17, uTime * 0.26)) - 0.5);
          float caustic = pow(clamp(1.0 - min(c1, c2) * 3.1, 0.0, 1.0), 3.0);
          diffuseColor.rgb += vec3(0.32, 0.36, 0.28) * caustic * seabedMask * smoothstep(-0.05, 0.25, uSunElev);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Dry sand & grass stay matte (~0.94); wet shoreline sand glistens smoothly (~0.20) as waves recede!
        float coastAngleR = atan(vTerrainWorldPos.z, vTerrainWorldPos.x);
        float coastIrregR = sin(coastAngleR * 4.0 + vTerrainWorldPos.x * 0.055) * 0.55 + cos(coastAngleR * 7.0 - vTerrainWorldPos.z * 0.048) * 0.35;
        float swashWaveR = sin(uTime * 1.12 + coastIrregR * 1.45) * 0.72 + sin(uTime * 0.67 - coastIrregR * 1.1 + 1.4) * 0.28;
        float swashRunupR = 0.52 + (swashWaveR * 0.5 + 0.5) * 0.32 * (0.85 + uWind * 0.35);
        float shoreWetR = smoothstep(swashRunupR + 0.38, swashRunupR - 0.10, vTerrainWorldPos.y) * smoothstep(-0.5, 0.0, vTerrainWorldPos.y);
        roughnessFactor = mix(roughnessFactor, 0.20, shoreWetR * 0.92);
        roughnessFactor = mix(roughnessFactor, 0.36, uRainWetness * 0.65);`,
      );
  };
  terrainMat.customProgramCacheKey = () => 'island-pbr-wet-sand-terrain-v2';

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // --- 2. Two Serene Freshwater Pools (Mountain Spring + Palm Lagoon Pool) ---
  const freshwaterMats: THREE.ShaderMaterial[] = [];
  for (const spot of FRESHWATER_SPOTS) {
    const fwGeo = track(new THREE.CircleGeometry(spot.radius + 0.8, 32));
    fwGeo.rotateX(-Math.PI / 2);
    const fwMat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            float ripple1 = sin(r * 16.0 - uTime * 2.4 + sin(p.x * 5.0) * 0.6) * 0.5 + 0.5;
            float ripple2 = sin((vWorldPos.x * 2.1 + vWorldPos.z * 1.9) + uTime * 1.7) * 0.5 + 0.5;
            vec3 col = mix(vec3(0.10, 0.48, 0.54), vec3(0.42, 0.80, 0.84), ripple1 * 0.28 + ripple2 * 0.14 + (1.0 - r) * 0.28);
            float edgeFoam = smoothstep(0.76, 0.92, r) * smoothstep(1.0, 0.90, r) * 0.35;
            col = mix(col, vec3(0.88, 0.95, 0.96), edgeFoam);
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

  // --- 6. Three Distinct Sculpted Volcanic & Coastal Rock Prototypes (Firmly Grounded + Underwater Reefs) ---
  const rockGeos: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry] = [
    track(createRockPrototype(0)),
    track(createRockPrototype(1)),
    track(createRockPrototype(2)),
  ];

  const rockMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.rockAlbedo,
      bumpMap: textures.rockBump,
      bumpScale: 0.12,
      roughness: 0.90,
      metalness: 0.04,
      envMapIntensity: 0.28,
    }),
  );

  type RockPlacement = {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rx: number;
    ry: number;
    rz: number;
    hex: number;
  };
  const rockBuckets: [RockPlacement[], RockPlacement[], RockPlacement[]] = [[], [], []];
  const coastalPalette = [0x6e6a62, 0x5c5952, 0x7a7468, 0x515354, 0x676258];
  const forestMossPalette = [0x5b6355, 0x525a4d, 0x676a5d, 0x4b5248];
  const reefPalette = [0x4c5e5b, 0x5a6860, 0x435355];

  // Rocks ringing the two freshwater springs (coastal shelf slabs & rounded boulders)
  for (const spot of FRESHWATER_SPOTS) {
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + rand() * 0.4;
      const x = spot.x + Math.cos(a) * (spot.radius + 0.65 + rand() * 0.6);
      const z = spot.z + Math.sin(a) * (spot.radius + 0.65 + rand() * 0.6);
      const s = 0.55 + rand() * 0.85;
      const bucketIdx: 0 | 1 | 2 = k % 2 === 0 ? 1 : 2;
      rockBuckets[bucketIdx].push({
        x,
        y: groundHeightAt(x, z),
        z,
        sx: s * (1.05 + rand() * 0.35),
        sy: s * (0.68 + rand() * 0.28),
        sz: s * (0.95 + rand() * 0.3),
        rx: (rand() - 0.5) * 0.16,
        ry: rand() * Math.PI * 2,
        rz: (rand() - 0.5) * 0.16,
        hex: forestMossPalette[k % forestMossPalette.length],
      });
    }
  }

  // Natural island rocks across foothills, coves & meadow edges (embedded cleanly so ZERO float!)
  for (let i = 0; i < 78; i++) {
    const a = rand() * Math.PI * 2;
    const r = 16 + rand() * 52;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = groundHeightAt(x, z);
    if (y < -0.15) continue;
    if (isInsideHouseFootprint(x, z, 4.5)) continue;
    if (isInsideAnyFarmFootprint(x, z, 1.8)) continue;
    if (trailFactorAt(x, z) > 0.32) continue;

    const s = 0.52 + rand() * 1.55;
    const bucketIdx: 0 | 1 | 2 = y < 1.6 ? (i % 3 === 0 ? 0 : 1) : ((i % 3) as 0 | 1 | 2);
    const palette = y > 2.4 ? forestMossPalette : coastalPalette;
    rockBuckets[bucketIdx].push({
      x,
      y,
      z,
      sx: s * (0.88 + rand() * 0.45),
      sy: s * (0.62 + rand() * 0.35),
      sz: s * (0.88 + rand() * 0.42),
      rx: (rand() - 0.5) * 0.22,
      ry: rand() * Math.PI * 2,
      rz: (rand() - 0.5) * 0.22,
      hex: palette[i % palette.length],
    });
    if (s > 1.05) obstacles.push({ x, z, radius: s * 0.82 });
  }

  // Submerged Shallow Underwater Reef Rocks (visible through crystal-clear turquoise shoreline water!)
  for (let i = 0; i < 42; i++) {
    const a = rand() * Math.PI * 2;
    const r = 36 + rand() * 44;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = groundHeightAt(x, z);
    if (y > -0.28 || y < -2.45) continue;
    const s = 0.55 + rand() * 1.25;
    const bucketIdx: 0 | 1 | 2 = i % 2 === 0 ? 1 : 2;
    rockBuckets[bucketIdx].push({
      x,
      y,
      z,
      sx: s * 1.2,
      sy: s * 0.58,
      sz: s * 1.05,
      rx: (rand() - 0.5) * 0.14,
      ry: rand() * Math.PI * 2,
      rz: (rand() - 0.5) * 0.14,
      hex: reefPalette[i % reefPalette.length],
    });
  }

  for (let b = 0; b < 3; b++) {
    const list = rockBuckets[b];
    if (list.length === 0) continue;
    const inst = new THREE.InstancedMesh(rockGeos[b], rockMat, list.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    list.forEach((r, i) => {
      // Embed bottom solidly into terrain slope (-0.08 * sy) so zero boulders ever float!
      const embedOffset = r.y < 0 ? -r.sy * 0.12 : r.sy * 0.04;
      dummy.position.set(r.x, r.y + embedOffset, r.z);
      dummy.rotation.set(r.rx, r.ry, r.rz);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      tint.setHex(r.hex);
      inst.setColorAt(i, tint);
    });
    inst.computeBoundingSphere();
    scene.add(inst);
  }

  // --- 6b. Underwater Swaying Seagrass Patches (Visible through crystal shallow coves) ---
  const seagrassGeo = track(createSeagrassClusterGeometry());
  const seagrassUniforms = { uTime: { value: 0 } };
  const seagrassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d6b47,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  seagrassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = seagrassUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float sway = smoothstep(0.0, 0.55, position.y);
        transformed.x += sin(uTime * 1.45 + instanceMatrix[3][0] * 0.4) * 0.10 * sway;
        transformed.z += cos(uTime * 1.20 + instanceMatrix[3][2] * 0.4) * 0.08 * sway;`,
      );
  };
  seagrassMat.customProgramCacheKey = () => 'underwater-seagrass-sway-v1';

  const seagrassSpots: { x: number; y: number; z: number; s: number; ry: number }[] = [];
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2;
    const r = 34 + rand() * 48;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = groundHeightAt(x, z);
    if (y > -0.45 || y < -2.35) continue;
    seagrassSpots.push({ x, y, z, s: 0.75 + rand() * 0.85, ry: rand() * Math.PI * 2 });
  }
  if (seagrassSpots.length > 0) {
    const seagrassInst = new THREE.InstancedMesh(seagrassGeo, seagrassMat, seagrassSpots.length);
    seagrassSpots.forEach((sg, i) => {
      dummy.position.set(sg.x, sg.y - 0.04, sg.z);
      dummy.rotation.set(0, sg.ry, 0);
      dummy.scale.set(sg.s, sg.s, sg.s);
      dummy.updateMatrix();
      seagrassInst.setMatrixAt(i, dummy.matrix);
      tint.setHex(i % 2 === 0 ? 0x2c6b48 : 0x3a7a4f);
      seagrassInst.setColorAt(i, tint);
    });
    seagrassInst.computeBoundingSphere();
    scene.add(seagrassInst);
  }

  // --- 6c. Exposed Buttress Tree Roots Grounding Large Inland Broadleaf Trees ---
  const rootGeo = track(createButtressRootGeometry());
  const rootMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x624e3b,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.05,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const rootMatrices: THREE.Matrix4[] = [];
  for (const obs of vegetation.obstacles) {
    // Only add buttress roots to large inland broadleaf trunks (not beach coconut palms!)
    if (obs.radius < 0.42) continue;
    if (isInsideHouseFootprint(obs.x, obs.z, 2.5)) continue;
    const baseY = groundHeightAt(obs.x, obs.z);
    if (baseY < 2.8) continue;
    const count = 4;
    const baseAngle = rand() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const ang = baseAngle + (k / count) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      const scale = obs.radius * (1.28 + rand() * 0.42);
      dummy.position.set(
        obs.x + Math.sin(ang) * obs.radius * 0.44,
        baseY - 0.06,
        obs.z + Math.cos(ang) * obs.radius * 0.44,
      );
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(scale * 0.88, scale * 0.82, scale * 1.0);
      dummy.updateMatrix();
      rootMatrices.push(dummy.matrix.clone());
    }
  }
  if (rootMatrices.length > 0) {
    const rootInst = new THREE.InstancedMesh(rootGeo, rootMat, rootMatrices.length);
    rootInst.castShadow = true;
    rootInst.receiveShadow = true;
    rootMatrices.forEach((m, i) => rootInst.setMatrixAt(i, m));
    rootInst.computeBoundingSphere();
    scene.add(rootInst);
  }

  // --- 6d. Natural Beach Details (Smooth Coastal Pebbles, Seashells) & Forest Floor Debris (Twigs/Leaves) ---
  const pebbleGeo = track(new THREE.DodecahedronGeometry(0.085, 1));
  pebbleGeo.scale(1.25, 0.55, 0.95);
  const beachPebbleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.02,
    }),
  );
  const shellGeo = track(createSeashellGeometry());
  const shellMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.04,
    }),
  );
  const debrisLeafGeo = track(new THREE.PlaneGeometry(0.24, 0.14));
  debrisLeafGeo.rotateX(-Math.PI / 2);
  const debrisLeafMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      side: THREE.DoubleSide,
    }),
  );

  const beachPebbles: { x: number; y: number; z: number; s: number; ry: number; hex: number }[] = [];
  const beachShells: { x: number; y: number; z: number; s: number; ry: number; hex: number }[] = [];
  const forestLeaves: { x: number; y: number; z: number; s: number; ry: number; hex: number }[] = [];

  const pebblePalette = [0x8b8478, 0x6f6c66, 0xa89b84, 0x5c5b58, 0x998e7c];
  const shellPalette = [0xf0e4d2, 0xe8cfb9, 0xd8c3aa, 0xf2dfd0];
  const leafDebrisPalette = [0x7c5b32, 0x624d29, 0x8f6b36, 0x526430, 0x9e7d43];

  for (let i = 0; i < 240; i++) {
    const a = rand() * Math.PI * 2;
    const r = 20 + rand() * 52;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (isInsideHouseFootprint(x, z, 2.0)) continue;
    const y = groundHeightAt(x, z);
    if (y >= 0.16 && y <= 2.15) {
      if (i % 3 === 0) {
        beachShells.push({
          x,
          y,
          z,
          s: 0.75 + rand() * 0.9,
          ry: rand() * Math.PI * 2,
          hex: shellPalette[i % shellPalette.length],
        });
      } else {
        beachPebbles.push({
          x,
          y,
          z,
          s: 0.65 + rand() * 1.45,
          ry: rand() * Math.PI * 2,
          hex: pebblePalette[i % pebblePalette.length],
        });
      }
    } else if (y > 2.35 && y < 14.0 && trailFactorAt(x, z) < 0.5) {
      forestLeaves.push({
        x,
        y,
        z,
        s: 0.75 + rand() * 1.15,
        ry: rand() * Math.PI * 2,
        hex: leafDebrisPalette[i % leafDebrisPalette.length],
      });
    }
  }

  // Extra curated shells & pebbles right along the south front beach cove so players see rich sand detail immediately!
  for (let i = 0; i < 48; i++) {
    const x = (rand() - 0.5) * 34;
    const z = 25 + rand() * 17;
    const y = groundHeightAt(x, z);
    if (y < 0.12 || y > 2.1) continue;
    if (i % 2 === 0) {
      beachShells.push({
        x,
        y,
        z,
        s: 0.8 + rand() * 0.85,
        ry: rand() * Math.PI * 2,
        hex: shellPalette[i % shellPalette.length],
      });
    } else {
      beachPebbles.push({
        x,
        y,
        z,
        s: 0.7 + rand() * 1.2,
        ry: rand() * Math.PI * 2,
        hex: pebblePalette[i % pebblePalette.length],
      });
    }
  }

  if (beachPebbles.length > 0) {
    const inst = new THREE.InstancedMesh(pebbleGeo, beachPebbleMat, beachPebbles.length);
    inst.receiveShadow = true;
    beachPebbles.forEach((p, i) => {
      dummy.position.set(p.x, p.y + 0.015 * p.s, p.z);
      dummy.rotation.set((rand() - 0.5) * 0.3, p.ry, (rand() - 0.5) * 0.3);
      dummy.scale.set(p.s, p.s, p.s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      tint.setHex(p.hex);
      inst.setColorAt(i, tint);
    });
    inst.computeBoundingSphere();
    scene.add(inst);
  }
  if (beachShells.length > 0) {
    const inst = new THREE.InstancedMesh(shellGeo, shellMat, beachShells.length);
    inst.receiveShadow = true;
    beachShells.forEach((sh, i) => {
      dummy.position.set(sh.x, sh.y + 0.022, sh.z);
      dummy.rotation.set((rand() - 0.5) * 0.25, sh.ry, (rand() - 0.5) * 0.25);
      dummy.scale.set(sh.s, sh.s, sh.s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      tint.setHex(sh.hex);
      inst.setColorAt(i, tint);
    });
    inst.computeBoundingSphere();
    scene.add(inst);
  }
  if (forestLeaves.length > 0) {
    const inst = new THREE.InstancedMesh(debrisLeafGeo, debrisLeafMat, forestLeaves.length);
    inst.receiveShadow = true;
    forestLeaves.forEach((lf, i) => {
      dummy.position.set(lf.x, lf.y + 0.026, lf.z);
      dummy.rotation.set((rand() - 0.5) * 0.2, lf.ry, (rand() - 0.5) * 0.2);
      dummy.scale.set(lf.s, 1, lf.s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      tint.setHex(lf.hex);
      inst.setColorAt(i, tint);
    });
    inst.computeBoundingSphere();
    scene.add(inst);
  }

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

  // Curated starter pickups right along the beach path from the house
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

  // Wind, wet-sand swash, rain sheen, LOD, subsurface lighting & respawn updater
  const updateWind: IslandWorld['updateWind'] = (
    time,
    windStrength,
    dt,
    cameraPos,
    sunPos,
    sunColor,
    rainWetness = 0,
  ) => {
    terrainUniforms.uTime.value = time;
    terrainUniforms.uWind.value = windStrength;
    terrainUniforms.uRainWetness.value = rainWetness;
    if (sunPos) {
      terrainUniforms.uSunElev.value = sunPos.y / Math.max(1, sunPos.length());
    }
    seagrassUniforms.uTime.value = time;

    // Subtle rain sheen on volcanic rocks during rain/storm
    rockMat.roughness = THREE.MathUtils.lerp(0.90, 0.36, rainWetness * 0.78);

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
