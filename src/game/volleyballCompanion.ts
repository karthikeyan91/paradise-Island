import * as THREE from 'three';
import { HOUSE_ARCH } from './house/houseArchitecture';
import { HOUSE_CENTER, HOUSE_FLOOR_Y, HOUSE_HALF_D, WATER_LEVEL, groundHeightAt, surfaceTypeAt } from './terrainMath';
import type { SurfaceType } from './types';
import type { WallCollider } from './houseBuilder';
import type { TextureBundle } from './textures';

export interface WorldObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface VolleyballSavedState {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface VolleyballPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  isGrounded: boolean;
  isCarried: boolean;
  wetness: number;
}

export const VOLLEYBALL_RADIUS = 0.145; // Authentic regulation-scale volleyball (~29cm visual presence on island)

/** Default home resting spot in front of the wooden house beside the front porch steps (never blocking entrance!) */
export function getDefaultVolleyballSpawn(): { x: number; y: number; z: number; yaw: number } {
  const x = HOUSE_CENTER.x - 2.18;
  const z = HOUSE_CENTER.z + HOUSE_HALF_D + HOUSE_ARCH.porchDepth + 1.15;
  const y = groundHeightAt(x, z) + VOLLEYBALL_RADIUS;
  return { x, y, z, yaw: 0.42 }; // Hand-painted face turned naturally toward approaching player!
}

/**
 * Pure physics integrator for volleyball gravity, surface-dependent bounce restitution,
 * rolling friction, slope roll, obstacle/wall bounce, and ground clamping (zero clipping!).
 */
export function stepVolleyballPhysics(
  state: VolleyballPhysicsState,
  params: {
    dt: number;
    floorY: number;
    surface: SurfaceType;
    slopeX: number;
    slopeZ: number;
    wallColliders: readonly WallCollider[];
    doorOpen: boolean;
    obstacles: readonly WorldObstacle[];
  },
): { state: VolleyballPhysicsState; bounceSpeed: number; rollSpeed: number } {
  const { dt, floorY, surface, slopeX, slopeZ, wallColliders, doorOpen, obstacles } = params;
  if (state.isCarried) {
    return { state, bounceSpeed: 0, rollSpeed: 0 };
  }

  let { x, y, z, vx, vy, vz } = state;
  const r = state.radius;
  const gravity = 15.6;

  // Gravity & gentle terrain slope pull when grounded
  vy -= gravity * dt;
  if (state.isGrounded) {
    vx -= slopeX * 4.2 * dt;
    vz -= slopeZ * 4.2 * dt;
  }

  // Integrate position
  x += vx * dt;
  y += vy * dt;
  z += vz * dt;

  // Ground collision & realistic surface-dependent bounce restitution
  let isGrounded = false;
  let bounceSpeed = 0;
  const minY = floorY + r;
  if (y <= minY) {
    y = minY;
    const impact = -vy;
    const restitution =
      surface === 'wood' ? 0.56 : surface === 'mountain' ? 0.52 : surface === 'beach' ? 0.36 : 0.42;
    if (impact > 0.72) {
      vy = impact * restitution;
      bounceSpeed = impact;
      vx *= 0.88;
      vz *= 0.88;
    } else {
      vy = 0;
      isGrounded = true;
    }
  }

  // Natural rolling friction on ground & light air drag
  if (isGrounded) {
    const drag = surface === 'beach' ? 2.6 : surface === 'wood' ? 1.15 : 1.9;
    const damp = Math.exp(-drag * dt);
    vx *= damp;
    vz *= damp;
    if (Math.hypot(vx, vz) < 0.045) {
      vx = 0;
      vz = 0;
    }
  } else {
    const airDamp = Math.exp(-0.22 * dt);
    vx *= airDamp;
    vz *= airDamp;
  }

  // Shallow ocean shoreline float / gentle pushback so ball never sinks out of reach
  if (y < WATER_LEVEL + r * 0.45) {
    y = WATER_LEVEL + r * 0.45;
    vy = Math.max(0, vy * 0.3);
    vx *= Math.exp(-2.8 * dt);
    vz *= Math.exp(-2.8 * dt);
    // Gently drift back toward shore if tossed far into ocean
    const rad = Math.hypot(x, z);
    if (rad > 42) {
      vx -= (x / rad) * 1.4 * dt;
      vz -= (z / rad) * 1.4 * dt;
    }
  }

  // Wall & porch railing horizontal bounce
  for (let i = 0; i < wallColliders.length; i++) {
    const w = wallColliders[i];
    if (w.isDoor && doorOpen) continue;
    const cx = Math.max(w.minX, Math.min(x, w.maxX));
    const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
    const dx = x - cx;
    const dz = z - cz;
    const distSq = dx * dx + dz * dz;
    if (distSq < r * r) {
      const dist = Math.sqrt(distSq) || 0.0001;
      const nx = dx / dist;
      const nz = dz / dist;
      x = cx + nx * (r + 0.005);
      z = cz + nz * (r + 0.005);
      const vn = vx * nx + vz * nz;
      if (vn < 0) {
        vx -= 1.45 * vn * nx;
        vz -= 1.45 * vn * nz;
        bounceSpeed = Math.max(bounceSpeed, Math.abs(vn));
      }
    }
  }

  // Tree / rock obstacle bounce
  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    const minDist = ob.radius + r;
    const dx = x - ob.x;
    const dz = z - ob.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      x = ob.x + nx * minDist;
      z = ob.z + nz * minDist;
      const vn = vx * nx + vz * nz;
      if (vn < 0) {
        vx -= 1.4 * vn * nx;
        vz -= 1.4 * vn * nz;
        bounceSpeed = Math.max(bounceSpeed, Math.abs(vn));
      }
    }
  }

  const rollSpeed = isGrounded ? Math.hypot(vx, vz) : 0;

  return {
    state: {
      ...state,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      isGrounded,
    },
    bounceSpeed,
    rollSpeed,
  };
}

/**
 * Creates original weathered stitched 18-panel island volleyball PBR maps
 * with an original hand-painted human face (rustic ochre-clay & charcoal brushwork,
 * faded fabric, panel seam stitching, salt/sand wear — zero copyrighted logos/brands!).
 */
function createWeatheredVolleyballTextures(anisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  // 1. Base sun-bleached weathered off-white stitched synthetic leather panels
  ctx.fillStyle = '#ddd4c1';
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#8a8a8a';
  bCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, w, h);

  // Subtle faded coastal teal & terracotta accent stripes on alternate side panels (original design!)
  ctx.fillStyle = 'rgba(72, 114, 118, 0.28)';
  ctx.fillRect(0, h * 0.34, w * 0.26, h * 0.32);
  ctx.fillRect(w * 0.74, h * 0.34, w * 0.26, h * 0.32);

  // Fine pebbled synthetic leather grain & sand/salt mottling
  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let i = 0; i < 4200; i++) {
    const px = hash(i, 1) * w;
    const py = hash(i, 2) * h;
    const rad = 1.5 + hash(i, 3) * 6.5;
    const isSand = hash(i, 4) > 0.45;
    ctx.fillStyle = isSand
      ? `rgba(176, 152, 116, ${0.04 + hash(i, 5) * 0.08})`
      : `rgba(105, 88, 68, ${0.03 + hash(i, 6) * 0.07})`;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();

    // Subtle fabric pebble micro-bump
    const gv = Math.round(124 + (hash(i, 7) - 0.5) * 32);
    bCtx.fillStyle = `rgb(${gv},${gv},${gv})`;
    bCtx.fillRect(px, py, 2, 2);
  }

  // 2. Authentic 18-panel curved stitched volleyball seam grooves
  const drawSeam = (fn: (c: CanvasRenderingContext2D) => void) => {
    // Dark recessed stitch seam in albedo
    ctx.save();
    ctx.strokeStyle = 'rgba(76, 62, 46, 0.72)';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    fn(ctx);
    ctx.stroke();

    // Fine stitch tick marks along seam
    ctx.strokeStyle = 'rgba(54, 42, 30, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    fn(ctx);
    ctx.stroke();
    ctx.restore();

    // Deep groove in bump map
    bCtx.save();
    bCtx.strokeStyle = '#181818';
    bCtx.lineWidth = 5.5;
    bCtx.beginPath();
    fn(bCtx);
    bCtx.stroke();
    bCtx.restore();

    // Matte recessed groove in roughness map
    rCtx.save();
    rCtx.strokeStyle = '#f2f2f2';
    rCtx.lineWidth = 5.5;
    rCtx.beginPath();
    fn(rCtx);
    rCtx.stroke();
    rCtx.restore();
  };

  // Six primary latitude/longitude curved volleyball panel clusters
  for (let s = 0; s < 4; s++) {
    const x0 = (s / 4) * w;
    drawSeam((c) => {
      c.moveTo(x0, 0);
      c.bezierCurveTo(x0 + 26, h * 0.33, x0 - 26, h * 0.67, x0, h);
    });
    // Sub-panel parallel strip seams inside each quadrant
    for (const frac of [0.33, 0.66]) {
      const sy = h * frac;
      drawSeam((c) => {
        c.moveTo(x0, sy);
        c.quadraticCurveTo(x0 + w * 0.125, sy + (s % 2 === 0 ? 18 : -18), x0 + w * 0.25, sy);
      });
    }
  }
  for (const py of [h * 0.19, h * 0.81]) {
    drawSeam((c) => {
      c.moveTo(0, py);
      c.lineTo(w, py);
    });
  }

  // Scratches & salt-water tide smudges from drifting ashore
  for (let sc = 0; sc < 28; sc++) {
    const sx = hash(sc, 31) * w;
    const sy = hash(sc, 32) * h;
    const len = 18 + hash(sc, 33) * 48;
    const ang = (hash(sc, 34) - 0.5) * 1.4;
    ctx.strokeStyle = `rgba(98, 82, 64, ${0.12 + hash(sc, 35) * 0.14})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();
  }

  // 3. ORIGINAL HAND-PAINTED FACE (Centered on front equatorial panel u = 0.5, v = 0.5!)
  // Uses earthy red-ochre clay / burnt sienna & charcoal smudge strokes so it feels genuinely handmade
  const cx = w * 0.5;
  const cy = h * 0.5;

  // Soft weathered clay palm/brush smudge framing the face softly (original organic wash, not a trademark print)
  const faceWash = ctx.createRadialGradient(cx, cy - 10, 14, cx, cy - 4, 118);
  faceWash.addColorStop(0, 'rgba(154, 72, 46, 0.22)');
  faceWash.addColorStop(0.65, 'rgba(138, 66, 42, 0.11)');
  faceWash.addColorStop(1, 'rgba(138, 66, 42, 0)');
  ctx.fillStyle = faceWash;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 6, 108, 122, -0.06, 0, Math.PI * 2);
  ctx.fill();

  const paintStroke = (
    points: [number, number][],
    width: number,
    color: string,
  ) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Layer 3 slightly jittered dry-brush passes for authentic hand-painted uneven edges
    for (let pass = 0; pass < 3; pass++) {
      ctx.lineWidth = width * (1 - pass * 0.22);
      ctx.beginPath();
      points.forEach(([px, py], idx) => {
        const jx = (hash(idx * 7 + pass, 81) - 0.5) * 3.2;
        const jy = (hash(idx * 7 + pass, 82) - 0.5) * 3.2;
        if (idx === 0) ctx.moveTo(px + jx, py + jy);
        else ctx.lineTo(px + jx, py + jy);
      });
      ctx.stroke();
    }
    ctx.restore();
  };

  // Simple hand-painted dark charcoal-umber eyebrows (slight thoughtful asymmetric arch)
  paintStroke(
    [
      [cx - 64, cy - 46],
      [cx - 42, cy - 54],
      [cx - 19, cy - 47],
    ],
    6.5,
    'rgba(58, 36, 26, 0.78)',
  );
  paintStroke(
    [
      [cx + 18, cy - 46],
      [cx + 42, cy - 56],
      [cx + 66, cy - 44],
    ],
    6.2,
    'rgba(58, 36, 26, 0.78)',
  );

  // Two naturally positioned hand-daubed dark expressive eyes (slightly imperfect, never cartoon emoji)
  for (const [ex, ey, rx, ry] of [
    [cx - 38, cy - 22, 13.5, 11.5],
    [cx + 39, cy - 23, 12.8, 11.8],
  ] as [number, number, number, number][]) {
    ctx.fillStyle = 'rgba(46, 28, 20, 0.84)';
    ctx.beginPath();
    ctx.ellipse(ex, ey, rx, ry, -0.08, 0, Math.PI * 2);
    ctx.fill();
    // Faded dry-paint inner speck so it looks brushed on canvas leather
    ctx.fillStyle = 'rgba(218, 206, 184, 0.55)';
    ctx.beginPath();
    ctx.arc(ex - 3.5, ey - 3.2, 3.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle hand-brushed nose stroke
  paintStroke(
    [
      [cx - 2, cy - 12],
      [cx - 5, cy + 12],
      [cx + 7, cy + 16],
    ],
    5.4,
    'rgba(116, 54, 34, 0.74)',
  );

  // Gentle crooked hand-painted quiet companion smile/mouth
  paintStroke(
    [
      [cx - 40, cy + 44],
      [cx - 14, cy + 52],
      [cx + 14, cy + 50],
      [cx + 39, cy + 39],
    ],
    7.2,
    'rgba(104, 44, 28, 0.8)',
  );

  // Subtle weathered charcoal hair-tuft smudges at top crown of the ball
  for (let tuft = -3; tuft <= 3; tuft++) {
    const tx = cx + tuft * 18;
    paintStroke(
      [
        [tx, cy - 86],
        [tx + tuft * 4, cy - 118 + Math.abs(tuft) * 6],
      ],
      6.0,
      'rgba(78, 46, 32, 0.52)',
    );
  }

  // Slightly drier matte roughness over hand-painted strokes
  rCtx.fillStyle = 'rgba(235, 235, 235, 0.35)';
  rCtx.beginPath();
  rCtx.arc(cx, cy, 96, 0, Math.PI * 2);
  rCtx.fill();

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = anisotropy;
  albedo.needsUpdate = true;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.colorSpace = THREE.NoColorSpace;
  bump.anisotropy = anisotropy;
  bump.needsUpdate = true;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.colorSpace = THREE.NoColorSpace;
  roughness.anisotropy = anisotropy;
  roughness.needsUpdate = true;

  return { albedo, bump, roughness };
}

export interface VolleyballCompanionRig {
  mesh: THREE.Mesh;
  state: VolleyballPhysicsState;
  getWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  isCarried: () => boolean;
  pickUp: () => void;
  putDown: (playerPos: THREE.Vector3, forwardDir: THREE.Vector3, floorYFn: (x: number, z: number) => number) => void;
  toss: (origin: THREE.Vector3, forwardDir: THREE.Vector3, strength?: number) => void;
  nudgeFromPlayer: (playerPos: THREE.Vector3, playerSpeed: number, dt: number) => number;
  getSaveState: () => VolleyballSavedState;
  restoreSaveState: (saved?: VolleyballSavedState | null) => void;
  update: (params: {
    dt: number;
    time: number;
    isRaining: boolean;
    isSheltered: boolean;
    camera: THREE.PerspectiveCamera;
    floorYFn: (x: number, z: number) => number;
    wallColliders: readonly WallCollider[];
    doorOpen: boolean;
    obstacles: readonly WorldObstacle[];
    onBounce?: (impactSpeed: number, surface: SurfaceType) => void;
    onRoll?: (speed: number, surface: SurfaceType) => void;
  }) => void;
  dispose: () => void;
}

/**
 * Builds the Cast Away-inspired original island volleyball companion ("Silent Companion"):
 * - Positioned naturally in front of the house beside the porch steps
 * - 18-panel weathered leather PBR material with original curved hand-painted human face
 * - Rain wetness & sunshine drying, soft grounded contact shadow
 * - First-person hand carry, gentle drop/toss, rolling friction, surface-aware bounce & save persistence
 */
export function createVolleyballCompanion(
  scene: THREE.Scene,
  textures: TextureBundle,
  anisotropy = 4,
): VolleyballCompanionRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const maps = createWeatheredVolleyballTextures(anisotropy);
  disposables.push(maps.albedo, maps.bump, maps.roughness);

  // SphereGeometry with u=0.5 aligned to local +Z so the hand-painted face naturally faces outward along +Z!
  const ballGeo = track(new THREE.SphereGeometry(VOLLEYBALL_RADIUS, 28, 20));
  ballGeo.rotateY(-Math.PI * 0.5);

  const dryColor = new THREE.Color(0xffffff);
  const wetColor = new THREE.Color(0xb8b2a6);

  const ballMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: maps.albedo,
      bumpMap: maps.bump,
      bumpScale: 0.008,
      roughnessMap: maps.roughness,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.24,
    }),
  );

  const mesh = new THREE.Mesh(ballGeo, ballMat);
  mesh.name = 'IslandVolleyballCompanion';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const shadowMesh = new THREE.Mesh(
    track(new THREE.CircleGeometry(VOLLEYBALL_RADIUS * 1.42, 16)),
    shadowMat,
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  scene.add(shadowMesh);

  const spawn = getDefaultVolleyballSpawn();
  let state: VolleyballPhysicsState = {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: VOLLEYBALL_RADIUS,
    isGrounded: true,
    isCarried: false,
    wetness: 0,
  };
  let savedYaw = spawn.yaw;
  mesh.position.set(state.x, state.y, state.z);
  mesh.quaternion.setFromEuler(new THREE.Euler(0, savedYaw, 0));

  const _rollAxis = new THREE.Vector3();
  const _rollQuat = new THREE.Quaternion();
  const _up = new THREE.Vector3(0, 1, 0);
  const _carryOffset = new THREE.Vector3();
  const _carryWorld = new THREE.Vector3();
  const _camForward = new THREE.Vector3();
  const _targetQuat = new THREE.Quaternion();
  const _lookMat = new THREE.Matrix4();
  let rollSoundCooldown = 0;

  const pickUp = () => {
    state.isCarried = true;
    state.vx = 0;
    state.vy = 0;
    state.vz = 0;
    state.isGrounded = false;
    shadowMesh.visible = false;
  };

  const putDown: VolleyballCompanionRig['putDown'] = (playerPos, forwardDir, floorYFn) => {
    state.isCarried = false;
    const flatX = forwardDir.x;
    const flatZ = forwardDir.z;
    const len = Math.hypot(flatX, flatZ) || 1;
    const nx = flatX / len;
    const nz = flatZ / len;
    const px = playerPos.x + nx * 1.05;
    const pz = playerPos.z + nz * 1.05;
    const fy = floorYFn(px, pz);
    state.x = px;
    state.z = pz;
    state.y = fy + state.radius + 0.14; // Gentle low drop so it settles with a soft natural mini-bounce
    state.vx = nx * 0.45;
    state.vy = -0.35;
    state.vz = nz * 0.45;
    state.isGrounded = false;
    // Turn the hand-painted face slightly back toward the player when placed down!
    savedYaw = Math.atan2(-nx, -nz) + 0.12;
    mesh.quaternion.setFromEuler(new THREE.Euler(0, savedYaw, 0));
  };

  const toss: VolleyballCompanionRig['toss'] = (origin, forwardDir, strength = 6.2) => {
    state.isCarried = false;
    state.x = origin.x + forwardDir.x * 0.48;
    state.y = origin.y + forwardDir.y * 0.32 - 0.12;
    state.z = origin.z + forwardDir.z * 0.48;
    state.vx = forwardDir.x * strength;
    state.vy = Math.max(1.8, forwardDir.y * strength + 2.6);
    state.vz = forwardDir.z * strength;
    state.isGrounded = false;
  };

  const nudgeFromPlayer: VolleyballCompanionRig['nudgeFromPlayer'] = (playerPos, playerSpeed, dt) => {
    if (state.isCarried) return 0;
    const dx = state.x - playerPos.x;
    const dz = state.z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    const minDist = 0.58 + state.radius;
    if (dist < minDist && dist > 0.001 && Math.abs(state.y - (playerPos.y + state.radius)) < 0.75) {
      const nx = dx / dist;
      const nz = dz / dist;
      const push = Math.max(1.2, playerSpeed * 0.65);
      state.x = playerPos.x + nx * minDist;
      state.z = playerPos.z + nz * minDist;
      state.vx += nx * push * Math.min(1, dt * 12 + 0.25);
      state.vz += nz * push * Math.min(1, dt * 12 + 0.25);
      return push;
    }
    return 0;
  };

  const getSaveState = (): VolleyballSavedState => ({
    x: state.x,
    y: state.y,
    z: state.z,
    yaw: savedYaw,
  });

  const restoreSaveState: VolleyballCompanionRig['restoreSaveState'] = (saved) => {
    const src = saved && Number.isFinite(saved.x) && Number.isFinite(saved.z) ? saved : getDefaultVolleyballSpawn();
    const minY = Math.max(WATER_LEVEL, groundHeightAt(src.x, src.z)) + VOLLEYBALL_RADIUS;
    state = {
      x: src.x,
      y: Math.max(minY, Number.isFinite(src.y) ? src.y : minY),
      z: src.z,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: VOLLEYBALL_RADIUS,
      isGrounded: true,
      isCarried: false,
      wetness: 0,
    };
    savedYaw = Number.isFinite(src.yaw) ? src.yaw : 0.42;
    mesh.position.set(state.x, state.y, state.z);
    mesh.quaternion.setFromEuler(new THREE.Euler(0, savedYaw, 0));
  };

  const update: VolleyballCompanionRig['update'] = ({
    dt,
    time,
    isRaining,
    isSheltered,
    camera,
    floorYFn,
    wallColliders,
    doorOpen,
    obstacles,
    onBounce,
    onRoll,
  }) => {
    // Rain wetness & natural sunshine drying on weathered leather fabric
    const targetWet = isRaining && !isSheltered && !state.isCarried ? 1 : 0;
    state.wetness = THREE.MathUtils.damp(state.wetness, targetWet, targetWet > 0.5 ? 1.2 : 0.35, dt);
    ballMat.color.copy(dryColor).lerp(wetColor, state.wetness);
    ballMat.roughness = THREE.MathUtils.lerp(0.86, 0.52, state.wetness);
    ballMat.envMapIntensity = THREE.MathUtils.lerp(0.24, 0.52, state.wetness);

    if (state.isCarried) {
      // Hold naturally in front-right first-person cupped hand position with subtle breathing sway
      const breath = Math.sin(time * 2.1) * 0.006;
      _carryOffset.set(0.23, -0.22 + breath, -0.52);
      _carryWorld.copy(_carryOffset).applyMatrix4(camera.matrixWorld);
      mesh.position.copy(_carryWorld);
      state.x = _carryWorld.x;
      state.y = _carryWorld.y;
      state.z = _carryWorld.z;

      // Orient hand-painted face slightly angled toward the player for subtle Cast Away charm
      camera.getWorldDirection(_camForward);
      _lookMat.lookAt(mesh.position, camera.position, _up);
      _targetQuat.setFromRotationMatrix(_lookMat);
      mesh.quaternion.slerp(_targetQuat, Math.min(1, dt * 10));
      shadowMesh.visible = false;
      return;
    }

    const floorY = floorYFn(state.x, state.z);
    const surface =
      Math.abs(floorY - HOUSE_FLOOR_Y) < 0.08 &&
      Math.abs(state.x - HOUSE_CENTER.x) < 5.0 &&
      state.z > HOUSE_CENTER.z - 4.0 &&
      state.z < HOUSE_CENTER.z + 6.4
        ? 'wood'
        : surfaceTypeAt(state.x, state.z);

    // Finite-difference local terrain slope for realistic rolling down sandy banks
    const eps = 0.25;
    const slopeX = (floorYFn(state.x + eps, state.z) - floorYFn(state.x - eps, state.z)) / (eps * 2);
    const slopeZ = (floorYFn(state.x, state.z + eps) - floorYFn(state.x, state.z - eps)) / (eps * 2);

    const prevX = state.x;
    const prevZ = state.z;

    const stepped = stepVolleyballPhysics(state, {
      dt,
      floorY,
      surface,
      slopeX: surface === 'wood' ? 0 : slopeX,
      slopeZ: surface === 'wood' ? 0 : slopeZ,
      wallColliders,
      doorOpen,
      obstacles,
    });
    state = stepped.state;

    // Synchronize sphere rotation authentically to ground rolling displacement (axis = up × delta)
    const moveDx = state.x - prevX;
    const moveDz = state.z - prevZ;
    const moveDist = Math.hypot(moveDx, moveDz);
    if (moveDist > 0.0005) {
      _rollAxis.set(moveDz / moveDist, 0, -moveDx / moveDist).normalize();
      _rollQuat.setFromAxisAngle(_rollAxis, moveDist / state.radius);
      mesh.quaternion.premultiply(_rollQuat);
      savedYaw = Math.atan2(moveDx, moveDz);
    }

    mesh.position.set(state.x, state.y, state.z);

    // Contact shadow grounded flush on surface beneath the ball, shrinking & fading slightly when airborne
    const heightAboveFloor = Math.max(0, state.y - state.radius - floorY);
    shadowMesh.visible = state.y >= WATER_LEVEL + 0.02;
    shadowMesh.position.set(state.x, floorY + 0.016, state.z);
    const shadowScale = Math.max(0.45, 1 - heightAboveFloor * 0.22);
    shadowMesh.scale.setScalar(shadowScale);
    shadowMat.opacity = Math.max(0.08, 0.42 * (1 - heightAboveFloor * 0.3));

    if (stepped.bounceSpeed > 0.72) {
      onBounce?.(stepped.bounceSpeed, surface);
    }
    rollSoundCooldown = Math.max(0, rollSoundCooldown - dt);
    if (stepped.rollSpeed > 0.65 && rollSoundCooldown <= 0) {
      rollSoundCooldown = 0.26;
      onRoll?.(stepped.rollSpeed, surface);
    }
  };

  return {
    mesh,
    get state() {
      return state;
    },
    getWorldPosition: (out) => out.set(state.x, state.y, state.z),
    isCarried: () => state.isCarried,
    pickUp,
    putDown,
    toss,
    nudgeFromPlayer,
    getSaveState,
    restoreSaveState,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      scene.remove(mesh);
      scene.remove(shadowMesh);
    },
  };
}
