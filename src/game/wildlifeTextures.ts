import * as THREE from 'three';

export interface WildlifePbrSet {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
}

export interface WildlifeTextureLibrary {
  crocDorsal: WildlifePbrSet;
  crocBelly: WildlifePbrSet;
  crabShell: WildlifePbrSet;
  dispose: () => void;
}

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2D(xi, yi, seed);
  const b = hash2D(xi + 1, yi, seed);
  const c = hash2D(xi, yi + 1, seed);
  const d = hash2D(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += valueNoise(x * freq, y * freq, seed + i * 19) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function heightFieldToNormalCanvas(
  height: Float32Array,
  size: number,
  strength: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const out = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      out[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates anatomically-inspired procedural PBR maps (albedo, normal, roughness)
 * for saltwater crocodile dorsal osteoderm scales, ventral belly scutes, and tropical crab exoskeleton.
 */
export function createWildlifeTextureLibrary(anisotropy = 4): WildlifeTextureLibrary {
  const size = 256;
  const disposables: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  // ---------------------------------------------------------------------------
  // 1. SALTWATER CROCODILE DORSAL OSTEODERM SCALES (Irregular rows & mottling)
  // ---------------------------------------------------------------------------
  const crocAlbedoCanvas = document.createElement('canvas');
  crocAlbedoCanvas.width = size;
  crocAlbedoCanvas.height = size;
  const crocRoughCanvas = document.createElement('canvas');
  crocRoughCanvas.width = size;
  crocRoughCanvas.height = size;

  const cCtx = crocAlbedoCanvas.getContext('2d')!;
  const rCtx = crocRoughCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const crocHeight = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Transverse dorsal bands along spine + irregular rectangular osteoderm plates
      const warpX = fbm(u * 6, v * 6, 3, 3) * 0.12;
      const warpY = fbm(u * 5, v * 5, 11, 3) * 0.1;

      const cols = 14;
      const rows = 18;
      const gx = (u + warpX) * cols;
      const gy = (v + warpY) * rows;
      const cellX = Math.floor(gx);
      const cellY = Math.floor(gy);
      // Offset alternating rows naturally like reptilian scutes
      const fx = ((gx + (cellY % 2) * 0.42) % 1 + 1) % 1;
      const fy = (gy % 1 + 1) % 1;

      // Distance from scale seam (crevice between osteoderms)
      const edgeX = Math.min(fx, 1 - fx) * 2;
      const edgeY = Math.min(fy, 1 - fy) * 2;
      const seam = Math.min(1, Math.min(edgeX, edgeY) * 3.4);
      const dome = Math.sin(Math.min(1, seam) * Math.PI * 0.5);
      // Subtle central keel ridge on dorsal scutes
      const keel = Math.exp(-Math.pow((fx - 0.5) * 4.5, 2)) * 0.34 * seam;
      const micro = fbm(u * 32, v * 32, 29, 3);
      const scaleJitter = hash2D(cellX, cellY, 41);

      const h = Math.max(0, Math.min(1, dome * 0.62 + keel + micro * 0.16 + scaleJitter * 0.1));
      crocHeight[y * size + x] = h;

      // Dark olive-bronze & muddy-charcoal banding along body
      const band = Math.sin(v * Math.PI * 6 + fbm(u * 4, v * 4, 7, 2) * 2.2) * 0.5 + 0.5;
      const mottle = fbm(u * 9, v * 9, 53, 3);
      const creviceDark = 0.42 + seam * 0.58;

      const baseR = (46 + band * 26 + mottle * 18 + scaleJitter * 10) * creviceDark;
      const baseG = (56 + band * 24 + mottle * 14 + scaleJitter * 8) * creviceDark;
      const baseB = (36 + band * 14 + mottle * 10) * creviceDark;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.min(255, Math.max(0, Math.round(baseR)));
      cImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(baseG)));
      cImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(baseB)));
      cImg.data[idx + 3] = 255;

      // Scale crowns slightly smoother (damp hide), seams matte
      const roughVal = Math.round((0.86 - dome * 0.24 - keel * 0.12 + (1 - micro) * 0.08) * 255);
      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const crocNormalCanvas = heightFieldToNormalCanvas(crocHeight, size, 4.2);

  const crocDorsal: WildlifePbrSet = {
    albedo: track(finalizeTexture(crocAlbedoCanvas, true, anisotropy, 2, 3)),
    normal: track(finalizeTexture(crocNormalCanvas, false, anisotropy, 2, 3)),
    roughness: track(finalizeTexture(crocRoughCanvas, false, anisotropy, 2, 3)),
  };

  // ---------------------------------------------------------------------------
  // 2. CROCODILE VENTRAL BELLY SCUTES (Pale ochre-cream rectangular plates)
  // ---------------------------------------------------------------------------
  const bellyAlbedoCanvas = document.createElement('canvas');
  bellyAlbedoCanvas.width = size;
  bellyAlbedoCanvas.height = size;
  const bellyRoughCanvas = document.createElement('canvas');
  bellyRoughCanvas.width = size;
  bellyRoughCanvas.height = size;
  const bCtx = bellyAlbedoCanvas.getContext('2d')!;
  const brCtx = bellyRoughCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);
  const brImg = brCtx.createImageData(size, size);
  const bellyHeight = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fx = ((u * 8) % 1 + 1) % 1;
      const fy = ((v * 14) % 1 + 1) % 1;
      const seam = Math.min(1, Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy)) * 6.0);
      const grain = fbm(u * 16, v * 16, 71, 3);
      bellyHeight[y * size + x] = seam * 0.72 + grain * 0.16;

      const tone = 0.65 + seam * 0.35;
      const idx = (y * size + x) * 4;
      bImg.data[idx] = Math.round((152 + grain * 24) * tone);
      bImg.data[idx + 1] = Math.round((142 + grain * 20) * tone);
      bImg.data[idx + 2] = Math.round((108 + grain * 16) * tone);
      bImg.data[idx + 3] = 255;

      const rv = Math.round((0.76 - seam * 0.18) * 255);
      brImg.data[idx] = rv;
      brImg.data[idx + 1] = rv;
      brImg.data[idx + 2] = rv;
      brImg.data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  brCtx.putImageData(brImg, 0, 0);
  const bellyNormalCanvas = heightFieldToNormalCanvas(bellyHeight, size, 2.8);

  const crocBelly: WildlifePbrSet = {
    albedo: track(finalizeTexture(bellyAlbedoCanvas, true, anisotropy, 1, 2)),
    normal: track(finalizeTexture(bellyNormalCanvas, false, anisotropy, 1, 2)),
    roughness: track(finalizeTexture(bellyRoughCanvas, false, anisotropy, 1, 2)),
  };

  // ---------------------------------------------------------------------------
  // 3. TROPICAL BEACH CRAB EXOSKELETON (Mottled biological chitin & tubercles)
  // ---------------------------------------------------------------------------
  const crabAlbedoCanvas = document.createElement('canvas');
  crabAlbedoCanvas.width = size;
  crabAlbedoCanvas.height = size;
  const crabRoughCanvas = document.createElement('canvas');
  crabRoughCanvas.width = size;
  crabRoughCanvas.height = size;
  const kCtx = crabAlbedoCanvas.getContext('2d')!;
  const krCtx = crabRoughCanvas.getContext('2d')!;
  const kImg = kCtx.createImageData(size, size);
  const krImg = krCtx.createImageData(size, size);
  const crabHeight = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Symmetrical carapace H-groove & mottled biological spots
      const su = Math.abs(u - 0.5) * 2;
      const macro = fbm(su * 5.5, v * 5.5, 97, 4);
      const speckle = fbm(u * 26, v * 26, 113, 3);
      const fine = hash2D(x, y, 131);

      // Subtle central carapace cardiac/branchial sulcus indentation
      const hGroove =
        Math.exp(-Math.pow((v - 0.52) * 14, 2)) * Math.exp(-Math.pow(su * 3.4, 2)) * 0.35 +
        Math.exp(-Math.pow((su - 0.24) * 16, 2)) * Math.exp(-Math.pow((v - 0.52) * 4.5, 2)) * 0.25;
      // Granular calcified shell tubercles
      const tubercle = Math.max(0, speckle - 0.56) * 1.45;
      const h = Math.max(0, Math.min(1, 0.58 - hGroove + tubercle * 0.42 + fine * 0.06));
      crabHeight[y * size + x] = h;

      // Natural muted russet-terracotta -> sandy ochre margin gradient (never cartoon neon!)
      const edgePale = Math.pow(su, 1.8) * 0.38;
      const darkSpot = Math.max(0, macro - 0.54) * 1.3;
      const r = 148 + edgePale * 44 - darkSpot * 62 + speckle * 24 - hGroove * 42;
      const g = 74 + edgePale * 52 - darkSpot * 36 + speckle * 18 - hGroove * 28;
      const b = 48 + edgePale * 38 - darkSpot * 22 + speckle * 12 - hGroove * 16;

      const idx = (y * size + x) * 4;
      kImg.data[idx] = Math.min(255, Math.max(0, Math.round(r)));
      kImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      kImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      kImg.data[idx + 3] = 255;

      // Biological chitin: slightly satin-matte with granular roughness variation
      const rv = Math.round((0.56 + (1 - speckle) * 0.22 + hGroove * 0.24) * 255);
      krImg.data[idx] = rv;
      krImg.data[idx + 1] = rv;
      krImg.data[idx + 2] = rv;
      krImg.data[idx + 3] = 255;
    }
  }
  kCtx.putImageData(kImg, 0, 0);
  krCtx.putImageData(krImg, 0, 0);
  const crabNormalCanvas = heightFieldToNormalCanvas(crabHeight, size, 3.0);

  const crabShell: WildlifePbrSet = {
    albedo: track(finalizeTexture(crabAlbedoCanvas, true, anisotropy, 1, 1)),
    normal: track(finalizeTexture(crabNormalCanvas, false, anisotropy, 1, 1)),
    roughness: track(finalizeTexture(crabRoughCanvas, false, anisotropy, 1, 1)),
  };

  return {
    crocDorsal,
    crocBelly,
    crabShell,
    dispose: () => {
      disposables.forEach((t) => t.dispose());
    },
  };
}
