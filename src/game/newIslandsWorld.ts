import * as THREE from 'three';
import {
  ALL_ISLAND_IDS,
  GRASSLAND_ISLAND_CENTER,
  GRASSLAND_WATERHOLES,
  ISLANDS_META,
  RAINFOREST_ISLAND_CENTER,
  RAINFOREST_LAGOONS,
  RAINFOREST_WATERFALL,
  type IslandDockSpec,
} from './islandsConfig';
import {
  groundHeightAt,
  rainforestStreamFactorAt,
  terrainSlopeAt,
  trailFactorAt,
  WATER_LEVEL,
} from './terrainMath';
import type { TextureBundle } from './textures';
import type { TreeObstacle } from './worldBuilder';

export interface ClimbableTreeAnchor {
  x: number;
  z: number;
  groundY: number;
  trunkRadius: number;
  branchY: number;
  /** World-space perched branch coordinates around the upper fork */
  perches: { x: number; y: number; z: number }[];
}

export interface AcaciaBrowseSpot {
  x: number;
  z: number;
  groundY: number;
  canopyY: number;
  radius: number;
}

export interface DockWalkBox {
  spec: IslandDockSpec;
  centerX: number;
  centerZ: number;
  cosY: number;
  sinY: number;
  halfW: number;
  halfL: number;
  deckY: number;
}

export interface NewIslandsWorldRig {
  group: THREE.Group;
  obstacles: TreeObstacle[];
  climbTrees: ClimbableTreeAnchor[];
  acaciaTrees: AcaciaBrowseSpot[];
  dockBoxes: DockWalkBox[];
  getDockFloorY: (x: number, z: number) => number | null;
  update: (time: number, dt: number, isNight: boolean) => void;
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

function createSculptedRockGeo(seedOffset: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const n =
      0.84 +
      Math.sin(x * 2.9 + seedOffset + z * 2.1) * 0.18 +
      Math.cos(y * 4.4 - z * 3.1 + seedOffset) * 0.11;
    x *= n * 1.16;
    y *= n * 0.68;
    z *= n * 1.04;
    if (y < -0.35) y = -0.35 + (y + 0.35) * 0.3;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createMultiBladeGrassGeo(height: number, spread: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOff = 0;
  const blades = 7;

  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + (b % 2) * 0.31;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const ox = c * spread * 0.25;
    const oz = s * spread * 0.25;
    const h = height * (0.72 + ((b * 37) % 10) * 0.045);
    const baseW = 0.065;
    const segs = 3;

    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const w = baseW * (1 - t * 0.88);
      const y = t * h;
      const bend = t * t * spread * 0.55;
      const px = ox + c * bend;
      const pz = oz + s * bend;
      const sx = -s * w;
      const sz = c * w;
      positions.push(px - sx, y, pz - sz, px + sx, y, pz + sz);
      normals.push(c * 0.28, 0.94, s * 0.28, c * 0.28, 0.94, s * 0.28);
    }

    for (let k = 0; k < segs; k++) {
      const a = vOff + k * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    vOff += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function createFernRosetteGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOff = 0;
  const fronds = 8;

  for (let f = 0; f < fronds; f++) {
    const ang = (f / fronds) * Math.PI * 2 + (f % 2) * 0.22;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const len = 0.85 + (f % 3) * 0.22;
    const segs = 4;

    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const archY = Math.sin(t * Math.PI * 0.78) * 0.52 + 0.06;
      const reach = t * len;
      const w = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.24 + 0.025;
      const px = c * reach;
      const pz = s * reach;
      const sx = -s * w;
      const sz = c * w;
      positions.push(px - sx, archY, pz - sz, px + sx, archY, pz + sz);
      normals.push(c * 0.18, 0.96, s * 0.18, c * 0.18, 0.96, s * 0.18);
    }
    for (let k = 0; k < segs; k++) {
      const a = vOff + k * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    vOff += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds an island terrain mesh centered at (centerX, centerZ) with biome-specific vertex colors.
 */
function buildIslandTerrainMesh(
  centerX: number,
  centerZ: number,
  span: number,
  segs: number,
  biome: 'rainforest' | 'grassland',
  textures: TextureBundle,
): { mesh: THREE.Mesh; geo: THREE.PlaneGeometry; mat: THREE.MeshStandardMaterial } {
  const geo = new THREE.PlaneGeometry(span, span, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const wx = centerX + lx;
    const wz = centerZ + lz;
    const h = groundHeightAt(wx, wz);
    pos.setY(i, h);

    const slope = terrainSlopeAt(wx, wz);
    const trail = trailFactorAt(wx, wz);

    if (biome === 'rainforest') {
      const stream = rainforestStreamFactorAt(wx, wz);
      let nearLagoon = false;
      for (const lag of RAINFOREST_LAGOONS) {
        if (Math.hypot(wx - lag.x, wz - lag.z) < lag.radius * 1.32) {
          nearLagoon = true;
          break;
        }
      }

      if (h < 0.35) {
        col.setRGB(0.58, 0.52, 0.38); // wet shoreline sand
      } else if (nearLagoon || stream > 0.25) {
        col.setRGB(0.26, 0.22, 0.16); // rich wet muddy riverbank & wetland silt
      } else if (h < 1.55) {
        col.setRGB(0.68, 0.61, 0.44); // warm cove sand
      } else if (trail > 0.35 && h < 11) {
        col.setRGB(0.42, 0.33, 0.23); // damp rainforest clay trail
      } else if (slope > 0.65 || h > 16) {
        col.setRGB(0.28, 0.31, 0.27); // mossy volcanic cliff & waterfall rock
      } else {
        // Deep humid emerald rainforest floor with mossy shade variation
        const n = 0.5 + 0.5 * Math.sin(wx * 0.13 + wz * 0.11);
        col.setRGB(0.14 + n * 0.06, 0.33 + n * 0.11, 0.13 + n * 0.05);
      }
    } else {
      // Grassland & Savannah palette: golden ochre grass, dry yellow-green scrub, dusty terracotta trails
      let nearWh = false;
      for (const wh of GRASSLAND_WATERHOLES) {
        if (Math.hypot(wx - wh.x, wz - wh.z) < wh.radius * 1.4) {
          nearWh = true;
          break;
        }
      }

      if (h < 0.38) {
        col.setRGB(0.62, 0.55, 0.40);
      } else if (nearWh) {
        col.setRGB(0.36, 0.28, 0.19); // muddy waterhole apron
      } else if (h < 1.55) {
        col.setRGB(0.76, 0.68, 0.49); // sunlit golden coast
      } else if (trail > 0.35 && h < 12) {
        col.setRGB(0.57, 0.41, 0.27); // dusty red-earth savannah track
      } else if (slope > 0.52) {
        col.setRGB(0.52, 0.40, 0.29); // weathered sandstone kopje slope
      } else {
        // Warm golden savannah rolling hills blended with dry olive scrub
        const n = 0.5 + 0.5 * Math.sin(wx * 0.085 - wz * 0.092);
        const hillT = Math.min(1, Math.max(0, (h - 2.0) / 13.0));
        col.setRGB(
          0.66 - hillT * 0.07 + n * 0.08,
          0.56 - hillT * 0.05 + n * 0.06,
          0.26 + hillT * 0.04 + n * 0.03,
        );
      }
    }

    col.convertSRGBToLinear();
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: textures.terrainBump,
    bumpScale: biome === 'rainforest' ? 0.24 : 0.2,
    roughness: biome === 'rainforest' ? 0.88 : 0.92,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(centerX, 0, centerZ);
  mesh.receiveShadow = true;
  mesh.name = biome === 'rainforest' ? 'RainforestTerrain' : 'GrasslandTerrain';
  return { mesh, geo, mat };
}

/**
 * Builds a realistic weathered wooden boat jetty extending from shore into navigable deep water,
 * with mooring bollards, rope coils, cross-bracing, and a solar-powered navigation beacon lantern.
 */
function buildWoodenJetty(
  spec: IslandDockSpec,
  textures: TextureBundle,
  track: <T extends { dispose: () => void }>(d: T) => T,
): { group: THREE.Group; walkBox: DockWalkBox; beaconMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  group.name = `IslandDock_${spec.islandId}`;

  const dx = spec.tipX - spec.shoreX;
  const dz = spec.tipZ - spec.shoreZ;
  const length = Math.hypot(dx, dz);
  const width = 3.2;
  const deckY = 1.05;
  const midX = (spec.shoreX + spec.tipX) * 0.5;
  const midZ = (spec.shoreZ + spec.tipZ) * 0.5;
  const yaw = Math.atan2(dx, dz);

  group.position.set(midX, 0, midZ);
  group.rotation.y = yaw;

  const plankMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb69572,
      map: textures.woodAlbedo,
      bumpMap: textures.woodBump,
      bumpScale: 0.08,
      roughness: 0.84,
      metalness: 0.04,
    }),
  );
  const pilingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x765e46,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.1,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  const ropeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc9b086,
      roughness: 0.95,
    }),
  );
  const metalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b444c,
      roughness: 0.42,
      metalness: 0.78,
    }),
  );
  const beaconMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffdf99,
      emissive: new THREE.Color(0xffb84d),
      emissiveIntensity: 0.9,
      roughness: 0.25,
    }),
  );

  // Longitudinal timber stringers
  const stringerGeo = track(new THREE.BoxGeometry(0.18, 0.22, length + 0.6));
  for (const sx of [-width * 0.42, 0, width * 0.42]) {
    const s = new THREE.Mesh(stringerGeo, pilingMat);
    s.position.set(sx, deckY - 0.16, 0);
    s.castShadow = true;
    s.receiveShadow = true;
    group.add(s);
  }

  // Individual weathered timber deck planks with slight gaps
  const plankCount = Math.max(12, Math.floor(length / 0.46));
  const plankGeo = track(new THREE.BoxGeometry(width, 0.11, 0.39));
  for (let i = 0; i < plankCount; i++) {
    const pz = -length * 0.5 + (i + 0.5) * (length / plankCount);
    const plank = new THREE.Mesh(plankGeo, plankMat);
    plank.position.set(0, deckY, pz);
    plank.castShadow = true;
    plank.receiveShadow = true;
    group.add(plank);
  }

  // Shore approach timber ramp so player walks onto the jetty smoothly with zero lip
  const rampGeo = track(new THREE.BoxGeometry(width - 0.2, 0.12, 2.4));
  const ramp = new THREE.Mesh(rampGeo, plankMat);
  ramp.position.set(0, deckY - 0.18, -length * 0.5 - 1.05);
  ramp.rotation.x = 0.16;
  ramp.receiveShadow = true;
  group.add(ramp);

  // Structural piling posts & mooring bollards on both sides
  const pilingGeo = track(new THREE.CylinderGeometry(0.14, 0.16, 4.8, 10));
  const ropeGeo = track(new THREE.TorusGeometry(0.18, 0.045, 7, 14));
  const postSteps = 4;
  for (let i = 0; i <= postSteps; i++) {
    const pz = -length * 0.45 + (i / postSteps) * length * 0.9;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(pilingGeo, pilingMat);
      post.position.set(side * (width * 0.48), deckY - 1.55, pz);
      post.castShadow = true;
      post.receiveShadow = true;
      group.add(post);

      // Mooring rope loops on water-side bollards
      if (i >= postSteps - 1) {
        const rope = new THREE.Mesh(ropeGeo, ropeMat);
        rope.rotation.x = Math.PI * 0.5;
        rope.position.set(side * (width * 0.48), deckY + 0.55, pz);
        group.add(rope);
      }
    }
  }

  // Dock-end solar beacon lantern post (visible across open ocean for easy navigation!)
  const lanternPoleGeo = track(new THREE.CylinderGeometry(0.06, 0.08, 2.5, 8));
  const pole = new THREE.Mesh(lanternPoleGeo, metalMat);
  pole.position.set(-width * 0.46, deckY + 1.25, length * 0.46);
  pole.castShadow = true;
  group.add(pole);

  const lampHousingGeo = track(new THREE.CylinderGeometry(0.2, 0.16, 0.34, 8));
  const lamp = new THREE.Mesh(lampHousingGeo, beaconMat);
  lamp.position.set(-width * 0.46, deckY + 2.58, length * 0.46);
  group.add(lamp);

  const capGeo = track(new THREE.ConeGeometry(0.28, 0.16, 8));
  const cap = new THREE.Mesh(capGeo, metalMat);
  cap.position.set(-width * 0.46, deckY + 2.82, length * 0.46);
  group.add(cap);

  return {
    group,
    walkBox: {
      spec,
      centerX: midX,
      centerZ: midZ,
      cosY: Math.cos(-yaw),
      sinY: Math.sin(-yaw),
      halfW: width * 0.5 + 0.25,
      halfL: length * 0.5 + 1.8,
      deckY: deckY + 0.06,
    },
    beaconMat,
  };
}

export function buildNewIslandsWorld(
  scene: THREE.Scene,
  textures: TextureBundle,
): NewIslandsWorldRig {
  const group = new THREE.Group();
  group.name = 'ThreeIslandExpansionWorld';
  scene.add(group);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const obstacles: TreeObstacle[] = [];
  const climbTrees: ClimbableTreeAnchor[] = [];
  const acaciaTrees: AcaciaBrowseSpot[] = [];
  const dockBoxes: DockWalkBox[] = [];
  const beaconMats: THREE.MeshStandardMaterial[] = [];

  // =========================================================================
  // 1. THREE WOODEN BOAT JETTIES (Home SE, Rainforest NE, Grassland NW)
  // =========================================================================
  for (const id of ALL_ISLAND_IDS) {
    const jetty = buildWoodenJetty(ISLANDS_META[id].dock, textures, track);
    group.add(jetty.group);
    dockBoxes.push(jetty.walkBox);
    beaconMats.push(jetty.beaconMat);
  }

  // =========================================================================
  // 2. ISLAND 2: TROPICAL RAINFOREST & FRESHWATER WETLANDS
  // =========================================================================
  const rfTerrain = buildIslandTerrainMesh(
    RAINFOREST_ISLAND_CENTER.x,
    RAINFOREST_ISLAND_CENTER.z,
    220,
    108,
    'rainforest',
    textures,
  );
  track(rfTerrain.geo);
  track(rfTerrain.mat);
  group.add(rfTerrain.mesh);

  // Shimmering Freshwater Wetland Lagoons & Stream Surface
  const wetlandWaterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a7a78,
      roughness: 0.16,
      metalness: 0.12,
      transparent: true,
      opacity: 0.84,
    }),
  );
  for (const lag of RAINFOREST_LAGOONS) {
    const pondGeo = track(new THREE.CircleGeometry(lag.radius * 1.18, 28));
    pondGeo.rotateX(-Math.PI / 2);
    const pond = new THREE.Mesh(pondGeo, wetlandWaterMat);
    pond.position.set(lag.x, lag.waterY, lag.z);
    pond.receiveShadow = true;
    group.add(pond);
  }

  // Winding stream ribbon connecting Cascade Pool -> Hippo Wetland Lagoon
  const streamPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const rz = -22 + t * 32;
    const rx = -10 + t * 22 + Math.sin(t * Math.PI * 2.2) * 5.2;
    const wx = RAINFOREST_ISLAND_CENTER.x + rx;
    const wz = RAINFOREST_ISLAND_CENTER.z + rz;
    const wy = THREE.MathUtils.lerp(2.12, 1.08, t);
    streamPts.push(new THREE.Vector3(wx, wy, wz));
  }
  const streamCurve = new THREE.CatmullRomCurve3(streamPts);
  const streamTubeGeo = track(new THREE.TubeGeometry(streamCurve, 28, 1.55, 6, false));
  streamTubeGeo.scale(1, 0.14, 1);
  // Adjust tube vertices back to target Y because scaling shifts Y
  const sPos = streamTubeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const wx = sPos.getX(i);
    const wz = sPos.getZ(i);
    const t = THREE.MathUtils.clamp((wz - (RAINFOREST_ISLAND_CENTER.z - 22)) / 32, 0, 1);
    const wy = THREE.MathUtils.lerp(2.12, 1.08, t);
    sPos.setY(i, wy + (sPos.getY(i) - wy * 0.14) * 0.25);
  }
  streamTubeGeo.computeVertexNormals();
  const streamMesh = new THREE.Mesh(streamTubeGeo, wetlandWaterMat);
  group.add(streamMesh);

  // Animated Rainforest Waterfall Cascade + Splash Mist Ring
  const waterfallGroup = new THREE.Group();
  waterfallGroup.position.set(RAINFOREST_WATERFALL.x, RAINFOREST_WATERFALL.poolY, RAINFOREST_WATERFALL.z);
  const wfHeight = RAINFOREST_WATERFALL.topY - RAINFOREST_WATERFALL.poolY;
  const wfCanvas = document.createElement('canvas');
  wfCanvas.width = 128;
  wfCanvas.height = 256;
  const wfCtx = wfCanvas.getContext('2d')!;
  const wfGrad = wfCtx.createLinearGradient(0, 0, 128, 0);
  wfGrad.addColorStop(0, 'rgba(195,240,245,0.12)');
  wfGrad.addColorStop(0.28, 'rgba(218,248,252,0.78)');
  wfGrad.addColorStop(0.5, 'rgba(244,254,255,0.92)');
  wfGrad.addColorStop(0.74, 'rgba(210,244,248,0.72)');
  wfGrad.addColorStop(1, 'rgba(180,234,240,0.10)');
  wfCtx.fillStyle = wfGrad;
  wfCtx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 42; i++) {
    wfCtx.fillStyle = `rgba(255,255,255,${0.25 + (i % 4) * 0.16})`;
    wfCtx.fillRect((i * 29) % 108 + 10, (i * 53) % 240, 4 + (i % 5), 26 + (i % 30));
  }
  const wfTex = track(new THREE.CanvasTexture(wfCanvas));
  wfTex.wrapS = THREE.RepeatWrapping;
  wfTex.wrapT = THREE.RepeatWrapping;
  wfTex.colorSpace = THREE.SRGBColorSpace;

  const wfMat = track(
    new THREE.MeshStandardMaterial({
      map: wfTex,
      transparent: true,
      opacity: 0.86,
      roughness: 0.25,
      emissive: new THREE.Color(0x88ccd4),
      emissiveIntensity: 0.22,
      side: THREE.DoubleSide,
    }),
  );
  const wfPlaneGeo = track(new THREE.PlaneGeometry(4.4, wfHeight, 6, 12));
  const wfPos = wfPlaneGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wfPos.count; i++) {
    const py = wfPos.getY(i);
    const t = (wfHeight * 0.5 - py) / wfHeight; // 0 top -> 1 bottom
    wfPos.setZ(i, Math.pow(t, 1.45) * 2.1);
  }
  wfPlaneGeo.computeVertexNormals();
  const wfMesh = new THREE.Mesh(wfPlaneGeo, wfMat);
  wfMesh.position.set(0, wfHeight * 0.5, 0);
  waterfallGroup.add(wfMesh);

  const mistGeo = track(new THREE.RingGeometry(1.0, 3.6, 20));
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xeaf9fb,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  const mistRing = new THREE.Mesh(mistGeo, mistMat);
  mistRing.position.set(0, 0.14, 2.0);
  waterfallGroup.add(mistRing);
  group.add(waterfallGroup);

  // Rainforest Instanced Canopy Giant Trees (Trunks + Forked Limbs + Layered Lush Crowns)
  const randRF = seededRand(8411);
  const rfTrunkGeo = track(new THREE.CylinderGeometry(0.32, 0.72, 10.5, 8));
  rfTrunkGeo.translate(0, 5.25, 0);
  const rfTrunkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x624f3c,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.12,
      roughness: 0.92,
    }),
  );
  const rfBranchGeo = track(new THREE.CylinderGeometry(0.11, 0.24, 4.4, 6));
  rfBranchGeo.translate(0, 2.2, 0);

  const rfCanopyGeo = track(new THREE.IcosahedronGeometry(3.25, 2));
  {
    const cp = rfCanopyGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < cp.count; vi++) {
      let x = cp.getX(vi);
      let y = cp.getY(vi);
      let z = cp.getZ(vi);
      const ang = Math.atan2(z, x);
      const ruffle =
        0.84 +
        Math.sin(ang * 5.0 + y * 1.4) * 0.17 +
        Math.cos(x * 1.3 - z * 1.1) * 0.14 +
        Math.sin((x + z) * 1.7 + y * 2.1) * 0.09;
      x *= 1.18 * ruffle;
      y *= (y < 0 ? 0.52 : 0.72) * ruffle;
      z *= 1.14 * ruffle;
      cp.setXYZ(vi, x, y, z);
    }
    rfCanopyGeo.computeVertexNormals();
  }
  const rfCanopyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.02,
      flatShading: true,
    }),
  );
  const rfVineGeo = track(new THREE.CylinderGeometry(0.03, 0.025, 4.6, 5));
  const rfVineMat = track(new THREE.MeshStandardMaterial({ color: 0x3b6f2b, roughness: 0.85 }));

  const rfTreePlacements: { x: number; y: number; z: number; scale: number; yaw: number }[] = [];
  const rfDock = ISLANDS_META.rainforest.dock;
  const rfBike = ISLANDS_META.rainforest.bikeSpawn!;

  for (let attempt = 0; attempt < 520 && rfTreePlacements.length < 135; attempt++) {
    const r = Math.sqrt(randRF()) * 72;
    const ang = randRF() * Math.PI * 2;
    const wx = RAINFOREST_ISLAND_CENTER.x + Math.cos(ang) * r;
    const wz = RAINFOREST_ISLAND_CENTER.z + Math.sin(ang) * r;
    const wy = groundHeightAt(wx, wz);
    if (wy < 1.85 || wy > 19) continue;
    if (trailFactorAt(wx, wz) > 0.35) continue;
    if (rainforestStreamFactorAt(wx, wz) > 0.25) continue;
    if (Math.hypot(wx - rfDock.shoreX, wz - rfDock.shoreZ) < 11) continue;
    if (Math.hypot(wx - rfBike.x, wz - rfBike.z) < 7) continue;

    let tooClose = false;
    for (const lag of RAINFOREST_LAGOONS) {
      if (Math.hypot(wx - lag.x, wz - lag.z) < lag.radius + 2.8) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    for (const prev of rfTreePlacements) {
      if (Math.hypot(wx - prev.x, wz - prev.z) < 5.6) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const scale = 0.84 + randRF() * 0.56;
    const yaw = randRF() * Math.PI * 2;
    rfTreePlacements.push({ x: wx, y: wy, z: wz, scale, yaw });
    obstacles.push({ x: wx, z: wz, radius: 0.72 * scale });

    // Record climbable rainforest trees with real upper limb perch points for Monkeys & Lemurs!
    if (climbTrees.length < 28 && r < 52) {
      const branchY = wy + 6.4 * scale;
      const perches: { x: number; y: number; z: number }[] = [];
      for (let b = 0; b < 3; b++) {
        const ba = yaw + (b / 3) * Math.PI * 2;
        const reach = 2.15 * scale;
        perches.push({
          x: wx + Math.cos(ba) * reach,
          y: branchY + 1.15 * scale,
          z: wz + Math.sin(ba) * reach,
        });
      }
      climbTrees.push({
        x: wx,
        z: wz,
        groundY: wy,
        trunkRadius: 0.45 * scale,
        branchY,
        perches,
      });
    }
  }

  const rfTrunks = new THREE.InstancedMesh(rfTrunkGeo, rfTrunkMat, rfTreePlacements.length);
  const rfBranches = new THREE.InstancedMesh(rfBranchGeo, rfTrunkMat, rfTreePlacements.length * 3);
  const rfCrowns = new THREE.InstancedMesh(rfCanopyGeo, rfCanopyMat, rfTreePlacements.length * 3);
  const rfVines = new THREE.InstancedMesh(rfVineGeo, rfVineMat, rfTreePlacements.length);
  rfTrunks.castShadow = true;
  rfTrunks.receiveShadow = true;
  rfCrowns.castShadow = true;
  rfCrowns.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  rfTreePlacements.forEach((tp, i) => {
    dummy.position.set(tp.x, tp.y - 0.35, tp.z);
    dummy.rotation.set((randRF() - 0.5) * 0.08, tp.yaw, (randRF() - 0.5) * 0.08);
    dummy.scale.setScalar(tp.scale);
    dummy.updateMatrix();
    rfTrunks.setMatrixAt(i, dummy.matrix);

    // 3 spreading upper limbs per giant tree
    for (let b = 0; b < 3; b++) {
      const ba = tp.yaw + (b / 3) * Math.PI * 2;
      dummy.position.set(tp.x, tp.y + 6.4 * tp.scale, tp.z);
      dummy.rotation.set(Math.sin(ba) * 0.72, ba, -Math.cos(ba) * 0.72);
      dummy.scale.setScalar(tp.scale * 0.95);
      dummy.updateMatrix();
      rfBranches.setMatrixAt(i * 3 + b, dummy.matrix);
    }

    // 3 sculpted organic multi-lobe rainforest foliage crowns per tree (varied emerald/olive/sunlit leaf tones)
    dummy.position.set(tp.x, tp.y + 10.9 * tp.scale, tp.z);
    dummy.rotation.set(0.08, tp.yaw, -0.05);
    dummy.scale.set(tp.scale * 1.02, tp.scale * 0.92, tp.scale * 0.96);
    dummy.updateMatrix();
    rfCrowns.setMatrixAt(i * 3, dummy.matrix);
    tint.setHSL(0.31 + (randRF() - 0.5) * 0.05, 0.52, 0.25 + randRF() * 0.09);
    rfCrowns.setColorAt(i * 3, tint);

    dummy.position.set(
      tp.x + Math.cos(tp.yaw) * 2.0 * tp.scale,
      tp.y + 9.2 * tp.scale,
      tp.z + Math.sin(tp.yaw) * 2.0 * tp.scale,
    );
    dummy.rotation.set(-0.06, tp.yaw + 2.1, 0.08);
    dummy.scale.set(tp.scale * 0.84, tp.scale * 0.78, tp.scale * 0.86);
    dummy.updateMatrix();
    rfCrowns.setMatrixAt(i * 3 + 1, dummy.matrix);
    tint.setHSL(0.28 + (randRF() - 0.5) * 0.05, 0.54, 0.29 + randRF() * 0.1);
    rfCrowns.setColorAt(i * 3 + 1, tint);

    dummy.position.set(
      tp.x + Math.cos(tp.yaw + 2.4) * 1.9 * tp.scale,
      tp.y + 8.5 * tp.scale,
      tp.z + Math.sin(tp.yaw + 2.4) * 1.9 * tp.scale,
    );
    dummy.rotation.set(0.05, tp.yaw + 4.0, -0.07);
    dummy.scale.set(tp.scale * 0.76, tp.scale * 0.72, tp.scale * 0.78);
    dummy.updateMatrix();
    rfCrowns.setMatrixAt(i * 3 + 2, dummy.matrix);
    tint.setHSL(0.34 + (randRF() - 0.5) * 0.04, 0.48, 0.21 + randRF() * 0.08);
    rfCrowns.setColorAt(i * 3 + 2, tint);

    // Hanging vine draping from canopy limb
    dummy.position.set(
      tp.x + Math.cos(tp.yaw + 1.2) * 2.1 * tp.scale,
      tp.y + 6.1 * tp.scale,
      tp.z + Math.sin(tp.yaw + 1.2) * 2.1 * tp.scale,
    );
    dummy.rotation.set(0, 0, (randRF() - 0.5) * 0.12);
    dummy.scale.set(1, tp.scale * 0.9, 1);
    dummy.updateMatrix();
    rfVines.setMatrixAt(i, dummy.matrix);
  });

  rfTrunks.computeBoundingSphere();
  rfBranches.computeBoundingSphere();
  rfCrowns.computeBoundingSphere();
  rfVines.computeBoundingSphere();
  group.add(rfTrunks, rfBranches, rfCrowns, rfVines);

  // Lush Rainforest Ferns & Wetland Reeds (InstancedMesh)
  const fernGeo = track(createFernRosetteGeo());
  const fernMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b8434,
      roughness: 0.72,
      side: THREE.DoubleSide,
    }),
  );
  const fernCount = 260;
  const ferns = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
  let fIdx = 0;
  for (let a = 0; a < 700 && fIdx < fernCount; a++) {
    const r = Math.sqrt(randRF()) * 68;
    const ang = randRF() * Math.PI * 2;
    const wx = RAINFOREST_ISLAND_CENTER.x + Math.cos(ang) * r;
    const wz = RAINFOREST_ISLAND_CENTER.z + Math.sin(ang) * r;
    const wy = groundHeightAt(wx, wz);
    if (wy < 1.1 || wy > 16) continue;
    if (trailFactorAt(wx, wz) > 0.55) continue;
    dummy.position.set(wx, wy - 0.05, wz);
    dummy.rotation.set(0, randRF() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.75 + randRF() * 0.95);
    dummy.updateMatrix();
    ferns.setMatrixAt(fIdx, dummy.matrix);
    tint.setHSL(0.31 + (randRF() - 0.5) * 0.06, 0.54, 0.28 + randRF() * 0.12);
    ferns.setColorAt(fIdx, tint);
    fIdx++;
  }
  ferns.count = fIdx;
  ferns.computeBoundingSphere();
  group.add(ferns);

  // Mossy Rainforest Boulders & Fallen Logs
  const rfRockGeo = track(createSculptedRockGeo(1.7));
  const rfRockMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5b6658,
      map: textures.rockAlbedo,
      bumpMap: textures.rockBump,
      bumpScale: 0.14,
      roughness: 0.9,
    }),
  );
  const rfRocks = new THREE.InstancedMesh(rfRockGeo, rfRockMat, 46);
  let rfRockIdx = 0;
  for (let a = 0; a < 160 && rfRockIdx < 46; a++) {
    const r = 8 + randRF() * 62;
    const ang = randRF() * Math.PI * 2;
    const wx = RAINFOREST_ISLAND_CENTER.x + Math.cos(ang) * r;
    const wz = RAINFOREST_ISLAND_CENTER.z + Math.sin(ang) * r;
    const wy = groundHeightAt(wx, wz);
    if (wy < 0.7 || trailFactorAt(wx, wz) > 0.4) continue;
    const s = 0.8 + randRF() * 1.9;
    dummy.position.set(wx, wy - 0.2 * s, wz);
    dummy.rotation.set(randRF() * 0.4, randRF() * Math.PI * 2, randRF() * 0.4);
    dummy.scale.set(s * 1.1, s * 0.75, s);
    dummy.updateMatrix();
    rfRocks.setMatrixAt(rfRockIdx, dummy.matrix);
    rfRockIdx++;
  }
  rfRocks.count = rfRockIdx;
  rfRocks.castShadow = true;
  rfRocks.receiveShadow = true;
  rfRocks.computeBoundingSphere();
  group.add(rfRocks);

  // =========================================================================
  // 3. ISLAND 3: OPEN GRASSLAND & SAVANNAH
  // =========================================================================
  const glTerrain = buildIslandTerrainMesh(
    GRASSLAND_ISLAND_CENTER.x,
    GRASSLAND_ISLAND_CENTER.z,
    236,
    108,
    'grassland',
    textures,
  );
  track(glTerrain.geo);
  track(glTerrain.mat);
  group.add(glTerrain.mesh);

  // Two Calm Savannah Waterholes
  const waterholeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b767c,
      roughness: 0.18,
      metalness: 0.14,
      transparent: true,
      opacity: 0.86,
    }),
  );
  for (const wh of GRASSLAND_WATERHOLES) {
    const whGeo = track(new THREE.CircleGeometry(wh.radius * 1.14, 28));
    whGeo.rotateX(-Math.PI / 2);
    const whMesh = new THREE.Mesh(whGeo, waterholeMat);
    whMesh.position.set(wh.x, wh.waterY, wh.z);
    whMesh.receiveShadow = true;
    group.add(whMesh);
  }

  // Scattered Iconic Flat-Topped Umbrella Acacia Trees (for Giraffes to browse!)
  const randGL = seededRand(9923);
  const acaciaTrunkGeo = track(new THREE.CylinderGeometry(0.24, 0.48, 6.4, 8));
  acaciaTrunkGeo.translate(0, 3.2, 0);
  const acaciaLimbGeo = track(new THREE.CylinderGeometry(0.11, 0.21, 3.6, 6));
  acaciaLimbGeo.translate(0, 1.8, 0);
  const acaciaBarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x82725e,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.11,
      roughness: 0.94,
    }),
  );
  // Signature flat wide umbrella acacia canopy with organic ruffled leaf clusters
  const acaciaCanopyGeo = track(new THREE.IcosahedronGeometry(3.8, 2));
  {
    const ap = acaciaCanopyGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < ap.count; vi++) {
      let x = ap.getX(vi);
      let y = ap.getY(vi);
      let z = ap.getZ(vi);
      const ang = Math.atan2(z, x);
      const ruffle = 0.88 + Math.sin(ang * 6.0) * 0.14 + Math.cos(x * 0.9 - z * 0.8) * 0.11;
      x *= 1.24 * ruffle;
      y = y > 0 ? y * 0.24 * ruffle : y * 0.15;
      z *= 1.18 * ruffle;
      ap.setXYZ(vi, x, y, z);
    }
    acaciaCanopyGeo.computeVertexNormals();
  }
  const acaciaLeafMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.02,
      flatShading: true,
    }),
  );

  const acaciaPlacements: { x: number; y: number; z: number; scale: number; yaw: number }[] = [];
  const glDock = ISLANDS_META.grassland.dock;
  const glBike = ISLANDS_META.grassland.bikeSpawn!;

  for (let a = 0; a < 360 && acaciaPlacements.length < 44; a++) {
    const r = 10 + Math.sqrt(randGL()) * 68;
    const ang = randGL() * Math.PI * 2;
    const wx = GRASSLAND_ISLAND_CENTER.x + Math.cos(ang) * r;
    const wz = GRASSLAND_ISLAND_CENTER.z + Math.sin(ang) * r;
    const wy = groundHeightAt(wx, wz);
    if (wy < 1.95 || wy > 14.5) continue;
    if (trailFactorAt(wx, wz) > 0.35) continue;
    if (Math.hypot(wx - glDock.shoreX, wz - glDock.shoreZ) < 12) continue;
    if (Math.hypot(wx - glBike.x, wz - glBike.z) < 8) continue;

    let skip = false;
    for (const wh of GRASSLAND_WATERHOLES) {
      if (Math.hypot(wx - wh.x, wz - wh.z) < wh.radius + 4.5) {
        skip = true;
        break;
      }
    }
    if (skip) continue;
    for (const prev of acaciaPlacements) {
      if (Math.hypot(wx - prev.x, wz - prev.z) < 11.5) {
        skip = true;
        break;
      }
    }
    if (skip) continue;

    const scale = 0.85 + randGL() * 0.45;
    const yaw = randGL() * Math.PI * 2;
    acaciaPlacements.push({ x: wx, y: wy, z: wz, scale, yaw });
    obstacles.push({ x: wx, z: wz, radius: 0.56 * scale });
    acaciaTrees.push({
      x: wx,
      z: wz,
      groundY: wy,
      canopyY: wy + 7.2 * scale,
      radius: 4.5 * scale,
    });
  }

  const acTrunks = new THREE.InstancedMesh(acaciaTrunkGeo, acaciaBarkMat, acaciaPlacements.length);
  const acLimbs = new THREE.InstancedMesh(acaciaLimbGeo, acaciaBarkMat, acaciaPlacements.length * 3);
  const acCrowns = new THREE.InstancedMesh(acaciaCanopyGeo, acaciaLeafMat, acaciaPlacements.length * 2);
  acTrunks.castShadow = true;
  acTrunks.receiveShadow = true;
  acCrowns.castShadow = true;
  acCrowns.receiveShadow = true;

  acaciaPlacements.forEach((ap, i) => {
    dummy.position.set(ap.x, ap.y - 0.28, ap.z);
    dummy.rotation.set((randGL() - 0.5) * 0.1, ap.yaw, (randGL() - 0.5) * 0.1);
    dummy.scale.setScalar(ap.scale);
    dummy.updateMatrix();
    acTrunks.setMatrixAt(i, dummy.matrix);

    for (let b = 0; b < 3; b++) {
      const ba = ap.yaw + (b / 3) * Math.PI * 2;
      dummy.position.set(ap.x, ap.y + 4.6 * ap.scale, ap.z);
      dummy.rotation.set(Math.sin(ba) * 0.68, ba, -Math.cos(ba) * 0.68);
      dummy.scale.setScalar(ap.scale * 0.92);
      dummy.updateMatrix();
      acLimbs.setMatrixAt(i * 3 + b, dummy.matrix);
    }

    // Flat wide umbrella top + offset secondary flat tier
    dummy.position.set(ap.x, ap.y + 7.45 * ap.scale, ap.z);
    dummy.rotation.set(0, ap.yaw, 0);
    dummy.scale.set(ap.scale * 1.08, ap.scale * 0.85, ap.scale * 0.98);
    dummy.updateMatrix();
    acCrowns.setMatrixAt(i * 2, dummy.matrix);
    tint.setHSL(0.21 + (randGL() - 0.5) * 0.04, 0.36, 0.33 + randGL() * 0.09);
    acCrowns.setColorAt(i * 2, tint);

    dummy.position.set(
      ap.x + Math.cos(ap.yaw) * 2.1 * ap.scale,
      ap.y + 6.7 * ap.scale,
      ap.z + Math.sin(ap.yaw) * 2.1 * ap.scale,
    );
    dummy.scale.set(ap.scale * 0.72, ap.scale * 0.68, ap.scale * 0.72);
    dummy.updateMatrix();
    acCrowns.setMatrixAt(i * 2 + 1, dummy.matrix);
    tint.setHSL(0.2 + (randGL() - 0.5) * 0.04, 0.34, 0.3 + randGL() * 0.08);
    acCrowns.setColorAt(i * 2 + 1, tint);
  });

  acTrunks.computeBoundingSphere();
  acLimbs.computeBoundingSphere();
  acCrowns.computeBoundingSphere();
  group.add(acTrunks, acLimbs, acCrowns);

  // Expansive Tall Golden Dry Savannah Grass Tufts (InstancedMesh)
  const savGrassGeo = track(createMultiBladeGrassGeo(1.05, 0.52));
  const savGrassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc4a44e,
      roughness: 0.86,
      side: THREE.DoubleSide,
    }),
  );
  const savGrassCount = 460;
  const savGrass = new THREE.InstancedMesh(savGrassGeo, savGrassMat, savGrassCount);
  let sgIdx = 0;
  for (let a = 0; a < 1100 && sgIdx < savGrassCount; a++) {
    const r = Math.sqrt(randGL()) * 76;
    const ang = randGL() * Math.PI * 2;
    const wx = GRASSLAND_ISLAND_CENTER.x + Math.cos(ang) * r;
    const wz = GRASSLAND_ISLAND_CENTER.z + Math.sin(ang) * r;
    const wy = groundHeightAt(wx, wz);
    if (wy < 1.8 || wy > 14) continue;
    if (trailFactorAt(wx, wz) > 0.45) continue;
    let inWh = false;
    for (const wh of GRASSLAND_WATERHOLES) {
      if (Math.hypot(wx - wh.x, wz - wh.z) < wh.radius + 1.8) {
        inWh = true;
        break;
      }
    }
    if (inWh) continue;

    dummy.position.set(wx, wy - 0.06, wz);
    dummy.rotation.set(0, randGL() * Math.PI * 2, 0);
    const s = 0.75 + randGL() * 0.95;
    dummy.scale.set(s, s * (0.85 + randGL() * 0.4), s);
    dummy.updateMatrix();
    savGrass.setMatrixAt(sgIdx, dummy.matrix);
    tint.setHSL(0.12 + (randGL() - 0.5) * 0.045, 0.48, 0.46 + randGL() * 0.12);
    savGrass.setColorAt(sgIdx, tint);
    sgIdx++;
  }
  savGrass.count = sgIdx;
  savGrass.computeBoundingSphere();
  group.add(savGrass);

  // Red-Sandstone Kopje Outcrops on Grassland Hills
  const kopjeGeo = track(createSculptedRockGeo(5.3));
  const kopjeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb68a65,
      map: textures.rockAlbedo,
      bumpMap: textures.rockBump,
      bumpScale: 0.16,
      roughness: 0.9,
    }),
  );
  const kopjes = new THREE.InstancedMesh(kopjeGeo, kopjeMat, 42);
  let kIdx = 0;
  for (let a = 0; a < 150 && kIdx < 42; a++) {
    const r = 14 + randGL() * 64;
    const ang = randGL() * Math.PI * 2;
    const wx = GRASSLAND_ISLAND_CENTER.x + Math.cos(ang) * r;
    const wz = GRASSLAND_ISLAND_CENTER.z + Math.sin(ang) * r;
    const wy = groundHeightAt(wx, wz);
    if (wy < 2.1 || trailFactorAt(wx, wz) > 0.35) continue;
    const s = 1.1 + randGL() * 2.5;
    dummy.position.set(wx, wy - 0.28 * s, wz);
    dummy.rotation.set(randGL() * 0.3, randGL() * Math.PI * 2, randGL() * 0.3);
    dummy.scale.set(s * 1.25, s * 0.65, s * 1.05);
    dummy.updateMatrix();
    kopjes.setMatrixAt(kIdx, dummy.matrix);
    if (s > 1.8) {
      obstacles.push({ x: wx, z: wz, radius: s * 0.92 });
    }
    kIdx++;
  }
  kopjes.count = kIdx;
  kopjes.castShadow = true;
  kopjes.receiveShadow = true;
  kopjes.computeBoundingSphere();
  group.add(kopjes);

  // Walkable wooden jetty deck floor lookup
  const getDockFloorY = (x: number, z: number): number | null => {
    for (const box of dockBoxes) {
      const dx = x - box.centerX;
      const dz = z - box.centerZ;
      if (Math.abs(dx) > 22 || Math.abs(dz) > 22) continue;
      const localX = dx * box.cosY - dz * box.sinY;
      const localZ = dx * box.sinY + dz * box.cosY;
      if (Math.abs(localX) <= box.halfW && Math.abs(localZ) <= box.halfL) {
        return box.deckY;
      }
    }
    return null;
  };

  const update = (time: number, dt: number, isNight: boolean) => {
    // Scroll waterfall cascade downwards + pulse splash mist
    wfTex.offset.y = (wfTex.offset.y + dt * 1.45) % 1;
    const mistPulse = 0.92 + Math.sin(time * 3.8) * 0.14;
    mistRing.scale.set(mistPulse, mistPulse, 1);
    mistMat.opacity = 0.34 + Math.sin(time * 2.7) * 0.1;

    // Brighten solar dock beacon lanterns warmly at dusk & night
    const emissiveTarget = isNight ? 2.4 : 0.75;
    for (const bm of beaconMats) {
      bm.emissiveIntensity = emissiveTarget;
    }
  };

  return {
    group,
    obstacles,
    climbTrees,
    acaciaTrees,
    dockBoxes,
    getDockFloorY,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(group);
    },
  };
}
