import * as THREE from 'three';
import { computeShoreSwash } from './oceanMath';
import { groundHeightAt } from './terrainMath';
import type { TextureBundle } from './textures';

export interface FootprintRecord {
  active: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  isLeft: boolean;
  isRunning: boolean;
  isWetSand: boolean;
  age: number;
  maxLife: number;
  washDecay: number;
}

export interface WaterRippleRecord {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  maxLife: number;
  maxRadius: number;
}

export interface SandFootprintSystem {
  addFootprint: (params: {
    x: number;
    z: number;
    yaw: number;
    isLeft: boolean;
    isRunning: boolean;
    time: number;
    windStrength: number;
  }) => { isWetSand: boolean };
  addWaterRipple: (params: { x: number; y: number; z: number; heavy?: boolean }) => void;
  update: (dt: number, time: number, windStrength: number) => void;
  getActiveFootprintCount: () => number;
  dispose: () => void;
}

/**
 * Pure footprint scale & base intensity calculation:
 * Running leaves deeper, slightly longer stride prints; wet sand retains sharper darker impressions.
 */
export function computeFootprintMetrics(isRunning: boolean, isWetSand: boolean): {
  width: number;
  length: number;
  baseOpacity: number;
  maxLife: number;
} {
  return {
    width: isRunning ? 0.20 : 0.175,
    length: isRunning ? 0.36 : 0.31,
    baseOpacity: isWetSand ? (isRunning ? 0.90 : 0.80) : isRunning ? 0.72 : 0.60,
    maxLife: isWetSand ? 18.0 : 28.0,
  };
}

/**
 * Pure footprint opacity & wave-wash decay evaluation (unit-testable).
 */
export function stepFootprintDecay(
  rec: Pick<FootprintRecord, 'age' | 'maxLife' | 'washDecay' | 'y' | 'isWetSand' | 'isRunning'>,
  dt: number,
  swashY: number,
): { nextAge: number; nextWashDecay: number; opacity: number; expired: boolean } {
  const nextAge = rec.age + dt;
  // Incoming shoreline waves wash away wet-sand footprints smoothly within ~1.4s of contact!
  const waveReached = swashY >= rec.y - 0.04;
  const nextWashDecay = Math.min(1, rec.washDecay + (waveReached ? dt * 0.72 : 0));

  const metrics = computeFootprintMetrics(rec.isRunning, rec.isWetSand);
  const lifeFrac = Math.max(0, 1 - nextAge / rec.maxLife);
  // Hold crisp impression for first 65% of lifetime, then soften naturally into wind-blown sand
  const ageFade = lifeFrac > 0.35 ? 1.0 : lifeFrac / 0.35;
  const washFade = Math.max(0, 1 - nextWashDecay);
  const opacity = metrics.baseOpacity * ageFade * washFade;
  const expired = nextAge >= rec.maxLife || nextWashDecay >= 0.99 || opacity < 0.01;

  return { nextAge, nextWashDecay, opacity, expired };
}

const _up = new THREE.Vector3(0, 1, 0);
const _normal = new THREE.Vector3();
const _quatAlign = new THREE.Quaternion();
const _quatYaw = new THREE.Quaternion();
const _quatFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

function computeTerrainNormal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const eps = 0.35;
  const hx = groundHeightAt(x + eps, z) - groundHeightAt(x - eps, z);
  const hz = groundHeightAt(x, z + eps) - groundHeightAt(x, z - eps);
  return out.set(-hx, 2 * eps, -hz).normalize();
}

/**
 * Pooled First-Person Sand Footprint & Water Wading Ripple System.
 * Zero per-frame allocations; aligned to real terrain slope with polygonOffset to eliminate Z-fighting.
 */
export function createSandFootprintSystem(
  scene: THREE.Scene,
  textures: TextureBundle,
): SandFootprintSystem {
  const MAX_FOOTPRINTS = 96;
  const MAX_RIPPLES = 24;

  const fpGeo = new THREE.PlaneGeometry(1, 1);
  const rippleGeo = new THREE.PlaneGeometry(1, 1);
  rippleGeo.rotateX(-Math.PI / 2);

  const fpRecords: FootprintRecord[] = [];
  const fpMeshes: THREE.Mesh[] = [];
  const fpMats: THREE.MeshStandardMaterial[] = [];

  for (let i = 0; i < MAX_FOOTPRINTS; i++) {
    const mat = new THREE.MeshStandardMaterial({
      map: textures.footprintDecal,
      color: 0xd8c39b,
      transparent: true,
      opacity: 0,
      roughness: 0.95,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(fpGeo, mat);
    mesh.visible = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    scene.add(mesh);

    fpMats.push(mat);
    fpMeshes.push(mesh);
    fpRecords.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      isLeft: false,
      isRunning: false,
      isWetSand: false,
      age: 0,
      maxLife: 24,
      washDecay: 0,
    });
  }

  const rippleRecords: WaterRippleRecord[] = [];
  const rippleMeshes: THREE.Mesh[] = [];
  const rippleMats: THREE.MeshBasicMaterial[] = [];

  for (let i = 0; i < MAX_RIPPLES; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: textures.waterRipple,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);

    rippleMats.push(mat);
    rippleMeshes.push(mesh);
    rippleRecords.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      age: 0,
      maxLife: 1.4,
      maxRadius: 1.4,
    });
  }

  let nextFpIdx = 0;
  let nextRippleIdx = 0;

  const addFootprint: SandFootprintSystem['addFootprint'] = ({
    x,
    z,
    yaw,
    isLeft,
    isRunning,
    time,
    windStrength,
  }) => {
    // Lateral stance offset so left & right footprints alternate naturally beside center stride line
    const lateralSign = isLeft ? -1 : 1;
    const stanceHalfWidth = isRunning ? 0.14 : 0.125;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const fx = x + rightX * lateralSign * stanceHalfWidth;
    const fz = z + rightZ * lateralSign * stanceHalfWidth;
    const fy = groundHeightAt(fx, fz);

    // Determine if this sand patch is inside the wet shoreline zone
    const { swashY } = computeShoreSwash(fx, fz, time, windStrength);
    const isWetSand = fy < Math.max(0.76, swashY + 0.32);

    const metrics = computeFootprintMetrics(isRunning, isWetSand);
    const idx = nextFpIdx;
    nextFpIdx = (nextFpIdx + 1) % MAX_FOOTPRINTS;

    const rec = fpRecords[idx];
    rec.active = true;
    rec.x = fx;
    rec.y = fy;
    rec.z = fz;
    rec.yaw = yaw;
    rec.isLeft = isLeft;
    rec.isRunning = isRunning;
    rec.isWetSand = isWetSand;
    rec.age = 0;
    rec.maxLife = metrics.maxLife;
    rec.washDecay = 0;

    // Orient decal flush with terrain slope normal & forward heading (player faces -Z at yaw=0)
    computeTerrainNormal(fx, fz, _normal);
    _quatAlign.setFromUnitVectors(_up, _normal);
    _quatYaw.setFromAxisAngle(_up, yaw + (isLeft ? 0.08 : -0.08));

    const mesh = fpMeshes[idx];
    const mat = fpMats[idx];
    mesh.position.set(
      fx + _normal.x * 0.022,
      fy + _normal.y * 0.022,
      fz + _normal.z * 0.022,
    );
    mesh.quaternion.copy(_quatAlign).multiply(_quatYaw).multiply(_quatFlat);
    // Mirror X cleanly for left foot so big toe always faces medial/inward
    mesh.scale.set(isLeft ? -metrics.width : metrics.width, metrics.length, 1);

    mat.color.setHex(isWetSand ? 0x6f593b : 0xb89c72);
    mat.roughness = isWetSand ? 0.34 : 0.94;
    mat.opacity = metrics.baseOpacity;
    mesh.visible = true;

    return { isWetSand };
  };

  const addWaterRipple: SandFootprintSystem['addWaterRipple'] = ({ x, y, z, heavy = false }) => {
    const idx = nextRippleIdx;
    nextRippleIdx = (nextRippleIdx + 1) % MAX_RIPPLES;
    const rec = rippleRecords[idx];
    rec.active = true;
    rec.x = x;
    rec.y = y + 0.035;
    rec.z = z;
    rec.age = 0;
    rec.maxLife = heavy ? 1.75 : 1.25;
    rec.maxRadius = heavy ? 2.15 : 1.35;

    const mesh = rippleMeshes[idx];
    const mat = rippleMats[idx];
    mesh.position.set(rec.x, rec.y, rec.z);
    mesh.scale.set(0.28, 1, 0.28);
    mat.opacity = heavy ? 0.72 : 0.56;
    mesh.visible = true;
  };

  const update: SandFootprintSystem['update'] = (dt, time, windStrength) => {
    for (let i = 0; i < MAX_FOOTPRINTS; i++) {
      const rec = fpRecords[i];
      if (!rec.active) continue;

      const { swashY } = computeShoreSwash(rec.x, rec.z, time, windStrength);
      const next = stepFootprintDecay(rec, dt, swashY);
      rec.age = next.nextAge;
      rec.washDecay = next.nextWashDecay;

      if (next.expired) {
        rec.active = false;
        fpMeshes[i].visible = false;
      } else {
        fpMats[i].opacity = next.opacity;
      }
    }

    for (let i = 0; i < MAX_RIPPLES; i++) {
      const rec = rippleRecords[i];
      if (!rec.active) continue;
      rec.age += dt;
      if (rec.age >= rec.maxLife) {
        rec.active = false;
        rippleMeshes[i].visible = false;
        continue;
      }
      const t = rec.age / rec.maxLife;
      const radius = 0.28 + (rec.maxRadius - 0.28) * Math.pow(t, 0.72);
      rippleMeshes[i].scale.set(radius, 1, radius);
      rippleMats[i].opacity = (1 - t) * (1 - t) * 0.62;
    }
  };

  const getActiveFootprintCount = () => {
    let count = 0;
    for (let i = 0; i < MAX_FOOTPRINTS; i++) {
      if (fpRecords[i].active) count++;
    }
    return count;
  };

  return {
    addFootprint,
    addWaterRipple,
    update,
    getActiveFootprintCount,
    dispose: () => {
      fpGeo.dispose();
      rippleGeo.dispose();
      for (let i = 0; i < MAX_FOOTPRINTS; i++) {
        scene.remove(fpMeshes[i]);
        fpMats[i].dispose();
      }
      for (let i = 0; i < MAX_RIPPLES; i++) {
        scene.remove(rippleMeshes[i]);
        rippleMats[i].dispose();
      }
    },
  };
}
