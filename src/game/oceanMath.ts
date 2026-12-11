import * as THREE from 'three';
import { groundHeightAt, terrainSlopeAt, WATER_LEVEL } from './terrainMath';

export interface GerstnerWaveComponent {
  dirX: number;
  dirZ: number;
  wavelength: number;
  amplitude: number;
  steepness: number;
  speed: number;
}

/**
 * Five overlapping, non-parallel Gerstner wave trains creating organic tropical ocean swell,
 * cross-chop, and coastal ripples with zero artificial parallel bands.
 * Keep in exact sync with the ocean vertex shader in oceanAndSky.ts.
 */
export const GERSTNER_WAVES: readonly GerstnerWaveComponent[] = [
  { dirX: 0.78, dirZ: -0.625, wavelength: 26.0, amplitude: 0.19, steepness: 0.34, speed: 1.15 },
  { dirX: -0.44, dirZ: -0.898, wavelength: 17.5, amplitude: 0.13, steepness: 0.30, speed: 1.38 },
  { dirX: 0.94, dirZ: 0.341, wavelength: 11.2, amplitude: 0.085, steepness: 0.26, speed: 1.62 },
  { dirX: -0.86, dirZ: 0.510, wavelength: 7.4, amplitude: 0.052, steepness: 0.22, speed: 1.95 },
  { dirX: 0.21, dirZ: -0.978, wavelength: 4.8, amplitude: 0.032, steepness: 0.18, speed: 2.28 },
];

export const BATHYMETRY_WORLD_SPAN = 300;
export const BATHYMETRY_HALF_SPAN = BATHYMETRY_WORLD_SPAN * 0.5;
export const BATHYMETRY_MIN_H = -5.5;
export const BATHYMETRY_MAX_H = 14.0;

export interface GerstnerEvalResult {
  dx: number;
  dy: number;
  dz: number;
  nx: number;
  ny: number;
  nz: number;
  crestFactor: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pure CPU evaluation of the 5-wave Gerstner ocean surface (matches GLSL vertex shader).
 * Damps smoothly in shallow water (depth -> 0) so waves never clip abruptly into beach sand.
 */
export function evaluateGerstnerWave(
  x: number,
  z: number,
  time: number,
  windStrength: number,
  waterDepth: number,
): GerstnerEvalResult {
  const windScale = 0.65 + clamp(windStrength, 0, 1.6) * 0.72;
  const depthAtten = smoothstep(0.05, 3.2, waterDepth);
  const scale = windScale * depthAtten;

  let dx = 0;
  let dy = 0;
  let dz = 0;

  let tx = 1;
  let ty = 0;
  let tz = 0;
  let bx = 0;
  let by = 0;
  let bz = 1;

  for (let i = 0; i < GERSTNER_WAVES.length; i++) {
    const w = GERSTNER_WAVES[i];
    const k = (Math.PI * 2) / w.wavelength;
    const amp = w.amplitude * scale;
    const q = Math.min(0.62, w.steepness * (0.75 + windStrength * 0.35));
    const phase = k * (w.dirX * x + w.dirZ * z) + time * w.speed;
    const c = Math.cos(phase);
    const s = Math.sin(phase);

    dx += q * amp * w.dirX * c;
    dy += amp * s;
    dz += q * amp * w.dirZ * c;

    const wa = k * amp;
    const qwa = q * wa;
    tx -= qwa * w.dirX * w.dirX * s;
    ty += wa * w.dirX * c;
    tz -= qwa * w.dirX * w.dirZ * s;

    bx -= qwa * w.dirX * w.dirZ * s;
    by += wa * w.dirZ * c;
    bz -= qwa * w.dirZ * w.dirZ * s;
  }

  // Surface normal = normalize(B x T) (pointing +Y upward)
  const rawNx = by * tz - bz * ty;
  const rawNy = bz * tx - bx * tz;
  const rawNz = bx * ty - by * tx;
  const nLen = Math.hypot(rawNx, rawNy, rawNz) || 1;

  const crestFactor = clamp((dy / Math.max(0.08, 0.34 * windScale) + 0.15) * depthAtten, 0, 1);

  return {
    dx,
    dy,
    dz,
    nx: rawNx / nLen,
    ny: rawNy / nLen,
    nz: rawNz / nLen,
    crestFactor,
  };
}

/**
 * Evaluates the live shoreline wave swash run-up height at world (x, z).
 * Shared by the ocean shoreline foam shader, dynamic wet-sand band, and sand footprint wash-away.
 */
export function computeShoreSwash(
  x: number,
  z: number,
  time: number,
  windStrength: number,
): { swashY: number; surge01: number } {
  const angle = Math.atan2(z, x);
  const irregularity =
    Math.sin(angle * 4.0 + x * 0.055) * 0.55 +
    Math.cos(angle * 7.0 - z * 0.048) * 0.35;
  const primaryWave = Math.sin(time * 1.12 + irregularity * 1.45);
  const secondaryWave = Math.sin(time * 0.67 - irregularity * 1.1 + 1.4) * 0.42;
  const combined = clamp((primaryWave * 0.72 + secondaryWave * 0.38) * 0.5 + 0.5, 0, 1);
  const windBoost = 0.85 + clamp(windStrength, 0, 1.5) * 0.42;
  const swashY = WATER_LEVEL + (0.08 + combined * 0.34) * windBoost;
  return { swashY, surge01: combined };
}

export function encodeBathymetryHeight(heightMeters: number): number {
  const norm = clamp(
    (heightMeters - BATHYMETRY_MIN_H) / (BATHYMETRY_MAX_H - BATHYMETRY_MIN_H),
    0,
    1,
  );
  return Math.round(norm * 255);
}

export function decodeBathymetryHeight(byteVal: number): number {
  const norm = clamp(byteVal / 255, 0, 1);
  return BATHYMETRY_MIN_H + norm * (BATHYMETRY_MAX_H - BATHYMETRY_MIN_H);
}

/**
 * Generates a high-precision 256x256 DataTexture encoding island terrain elevation & coastal slope
 * so the ocean shader knows exact water depth (WATER_LEVEL - seabedY) at every world coordinate.
 * R = encoded terrain elevation [-5.5m .. +14.0m]
 * G = encoded slope [0 .. 1.4]
 * B = normalized distance from island center [0 .. 1]
 * A = 255
 */
export function buildBathymetryDataTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    const v = (row + 0.5) / size;
    const worldZ = (v - 0.5) * BATHYMETRY_WORLD_SPAN;
    for (let col = 0; col < size; col++) {
      const u = (col + 0.5) / size;
      const worldX = (u - 0.5) * BATHYMETRY_WORLD_SPAN;
      const h = groundHeightAt(worldX, worldZ);
      const slope = terrainSlopeAt(worldX, worldZ);
      const distNorm = clamp(Math.hypot(worldX, worldZ) / 145, 0, 1);

      const idx = (row * size + col) * 4;
      data[idx] = encodeBathymetryHeight(h);
      data[idx + 1] = Math.round(clamp(slope / 1.4, 0, 1) * 255);
      data[idx + 2] = Math.round(distNorm * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
