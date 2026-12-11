import * as THREE from 'three';

export interface HousePbrSet {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
}

export interface HouseTextureLibrary {
  cedarSiding: HousePbrSet;
  teakTimber: HousePbrSet;
  floorPlanks: HousePbrSet;
  palmThatch: HousePbrSet;
  coralStone: HousePbrSet;
  wovenMat: THREE.CanvasTexture;
  foundationShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function createRng(seedInit: number) {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Converts a grayscale height canvas into a proper tangent-space RGB normal map canvas.
 * Ensures crisp wood grain relief, thatch fiber crevices, and stone mortar depth under ACES PBR lighting.
 */
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.6): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const [outC, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const out = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outC;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  aniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = aniso;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface WoodSpec {
  seed: number;
  baseRgb: [number, number, number];
  darkRgb: [number, number, number];
  lightRgb: [number, number, number];
  weathering: number; // 0..1 salt/sun weathering streaks
  roughBase: number; // 0..255 grayscale roughness
  roughVar: number;
  knots: number;
  cracks: number;
  plankRows: number;
  normalStrength: number;
}

/**
 * Synthesizes a cohesive Albedo + Normal + Roughness PBR wood plank/timber set with
 * flowing organic grain, knots, hairline seasoning splits, subtle scratches, and edge wear.
 */
function buildWoodPbrSet(
  spec: WoodSpec,
  aniso: number,
  all: THREE.Texture[],
  size = 512,
  repeatX = 1,
  repeatY = 1,
): HousePbrSet {
  const rng = createRng(spec.seed);
  const [albC, alb] = makeCanvas(size, size);
  const [hgtC, hgt] = makeCanvas(size, size);
  const [rghC, rgh] = makeCanvas(size, size);

  const [br, bg, bb] = spec.baseRgb;
  const [dr, dg, db] = spec.darkRgb;
  const [lr, lg, lb] = spec.lightRgb;

  alb.fillStyle = `rgb(${br},${bg},${bb})`;
  alb.fillRect(0, 0, size, size);
  hgt.fillStyle = '#868686';
  hgt.fillRect(0, 0, size, size);
  rgh.fillStyle = `rgb(${spec.roughBase},${spec.roughBase},${spec.roughBase})`;
  rgh.fillRect(0, 0, size, size);

  const rowH = size / spec.plankRows;

  for (let row = 0; row < spec.plankRows; row++) {
    const y0 = row * rowH;
    const toneShift = (rng() - 0.5) * 26;
    const bleach = rng() * 18 * spec.weathering;
    const pr = Math.min(235, Math.max(25, br + toneShift + bleach * 0.7));
    const pg = Math.min(220, Math.max(20, bg + toneShift * 0.8 + bleach * 0.65));
    const pb = Math.min(200, Math.max(15, bb + toneShift * 0.6 + bleach * 0.55));

    // Plank base gradient (slightly darker near bottom shadow edge)
    const grad = alb.createLinearGradient(0, y0, 0, y0 + rowH);
    grad.addColorStop(0, `rgb(${Math.round(pr + 7)},${Math.round(pg + 5)},${Math.round(pb + 3)})`);
    grad.addColorStop(0.76, `rgb(${Math.round(pr)},${Math.round(pg)},${Math.round(pb)})`);
    grad.addColorStop(1, `rgb(${Math.round(pr - 16)},${Math.round(pg - 12)},${Math.round(pb - 9)})`);
    alb.fillStyle = grad;
    alb.fillRect(0, y0, size, rowH);

    // Per-plank roughness band
    const pRough = Math.min(248, Math.max(115, Math.round(spec.roughBase + (rng() - 0.5) * spec.roughVar)));
    rgh.fillStyle = `rgb(${pRough},${pRough},${pRough})`;
    rgh.fillRect(0, y0, size, rowH);

    // Subtle salt-air bleaching & water-stain patches
    const stainCount = Math.round(3 + spec.weathering * 5);
    for (let s = 0; s < stainCount; s++) {
      const sx = rng() * size;
      const sw = 55 + rng() * 165;
      const sy = y0 + rng() * (rowH - 10);
      const sh = 6 + rng() * (rowH * 0.35);
      const isLight = rng() > 0.45;
      alb.fillStyle = isLight
        ? `rgba(${lr + 18},${lg + 14},${lb + 10},${0.07 + spec.weathering * 0.08})`
        : `rgba(${dr},${dg},${db},${0.08 + spec.weathering * 0.07})`;
      alb.fillRect(sx, sy, sw, sh);
      const sRgh = isLight ? Math.min(250, pRough + 24) : Math.max(120, pRough - 16);
      rgh.fillStyle = `rgba(${sRgh},${sRgh},${sRgh},0.4)`;
      rgh.fillRect(sx, sy, sw, sh);
    }

    // Knot centers for organic grain flow deflection
    const knotCenters: { kx: number; ky: number; rx: number; ry: number }[] = [];
    for (let k = 0; k < spec.knots; k++) {
      knotCenters.push({
        kx: 40 + rng() * (size - 80),
        ky: y0 + rowH * (0.24 + rng() * 0.52),
        rx: 7 + rng() * 9,
        ry: 3.5 + rng() * 4.5,
      });
    }

    // Flowing wood grain fibers
    const fiberCount = Math.max(36, Math.round(rowH * 0.72));
    const phaseA = rng() * Math.PI * 2;
    const freqA = 0.012 + rng() * 0.01;
    for (let f = 0; f < fiberCount; f++) {
      const fy = y0 + (f / fiberCount) * (rowH - 2);
      const fAlpha = 0.08 + rng() * 0.14;
      const isDarkFiber = f % 3 !== 1;
      alb.strokeStyle = isDarkFiber
        ? `rgba(${dr},${dg},${db},${fAlpha})`
        : `rgba(${lr},${lg},${lb},${fAlpha * 0.85})`;
      alb.lineWidth = 0.8 + (f % 3) * 0.55;
      hgt.strokeStyle = isDarkFiber ? 'rgba(92,92,92,0.38)' : 'rgba(176,176,176,0.3)';
      hgt.lineWidth = 1.05;
      rgh.strokeStyle = isDarkFiber ? 'rgba(235,235,235,0.22)' : 'rgba(165,165,165,0.18)';
      rgh.lineWidth = 1.1;

      alb.beginPath();
      hgt.beginPath();
      rgh.beginPath();
      for (let x = 0; x <= size; x += 16) {
        let deflect = Math.sin(x * freqA + phaseA + f * 0.22) * 2.4 + Math.sin(x * 0.04 + f) * 0.8;
        for (const kn of knotCenters) {
          const dkx = (x - kn.kx) * 0.48;
          const dky = fy - kn.ky;
          const dist = Math.hypot(dkx, dky);
          if (dist < kn.rx * 2.6) {
            deflect += Math.sign(dky || 1) * (1 - dist / (kn.rx * 2.6)) * kn.ry * 1.9;
          }
        }
        const py = Math.max(y0 + 1, Math.min(y0 + rowH - 2, fy + deflect));
        if (x === 0) {
          alb.moveTo(x, py);
          hgt.moveTo(x, py);
          rgh.moveTo(x, py);
        } else {
          alb.lineTo(x, py);
          hgt.lineTo(x, py);
          rgh.lineTo(x, py);
        }
      }
      alb.stroke();
      hgt.stroke();
      rgh.stroke();
    }

    // Draw knots
    for (const kn of knotCenters) {
      alb.fillStyle = `rgba(${Math.max(12, dr - 14)},${Math.max(8, dg - 10)},${Math.max(5, db - 6)},0.82)`;
      alb.beginPath();
      alb.ellipse(kn.kx, kn.ky, kn.rx, kn.ry, (rng() - 0.5) * 0.16, 0, Math.PI * 2);
      alb.fill();
      alb.strokeStyle = `rgba(${dr},${dg},${db},0.7)`;
      alb.lineWidth = 1.3;
      alb.stroke();

      hgt.fillStyle = '#383838';
      hgt.beginPath();
      hgt.ellipse(kn.kx, kn.ky, kn.rx * 0.9, kn.ry * 0.9, 0, 0, Math.PI * 2);
      hgt.fill();
    }

    // Hairline seasoning cracks & fine weathering scratches
    for (let c = 0; c < spec.cracks; c++) {
      let cx = 20 + rng() * (size - 120);
      let cy = y0 + 6 + rng() * (rowH - 14);
      const len = 34 + rng() * 98;
      alb.strokeStyle = `rgba(${Math.max(10, dr - 18)},${Math.max(6, dg - 12)},${Math.max(4, db - 8)},0.86)`;
      alb.lineWidth = 1.0 + rng() * 1.1;
      hgt.strokeStyle = '#141414';
      hgt.lineWidth = 1.9;
      rgh.strokeStyle = '#fafafa';
      rgh.lineWidth = 2.0;

      alb.beginPath();
      hgt.beginPath();
      rgh.beginPath();
      alb.moveTo(cx, cy);
      hgt.moveTo(cx, cy);
      rgh.moveTo(cx, cy);
      for (let st = 1; st <= 5; st++) {
        cx += len / 5;
        cy += (rng() - 0.5) * 3.4;
        alb.lineTo(cx, cy);
        hgt.lineTo(cx, cy);
        rgh.lineTo(cx, cy);
      }
      alb.stroke();
      hgt.stroke();
      rgh.stroke();
    }

    // Horizontal recessed plank seam (when multi-row)
    if (spec.plankRows > 1) {
      alb.fillStyle = 'rgba(18, 10, 5, 0.88)';
      alb.fillRect(0, y0 + rowH - 2.6, size, 2.6);
      hgt.fillStyle = '#101010';
      hgt.fillRect(0, y0 + rowH - 3.2, size, 3.2);
      rgh.fillStyle = '#f8f8f8';
      rgh.fillRect(0, y0 + rowH - 3.2, size, 3.2);

      // Staggered vertical end-butt joint + iron nails
      const jx = 55 + ((row * 179 + 67) % (size - 110));
      alb.fillStyle = 'rgba(20, 11, 5, 0.8)';
      alb.fillRect(jx, y0, 2.2, rowH - 2);
      hgt.fillStyle = '#181818';
      hgt.fillRect(jx, y0, 2.6, rowH - 2);
      for (const nx of [jx - 11, jx + 13]) {
        for (const ny of [y0 + rowH * 0.28, y0 + rowH * 0.72]) {
          alb.fillStyle = 'rgba(34, 20, 12, 0.42)';
          alb.fillRect(nx - 1.5, ny + 2, 3, 10);
          alb.fillStyle = '#26211e';
          alb.beginPath();
          alb.arc(nx, ny, 2.3, 0, Math.PI * 2);
          alb.fill();
          hgt.fillStyle = '#282828';
          hgt.beginPath();
          hgt.arc(nx, ny, 2.5, 0, Math.PI * 2);
          hgt.fill();
        }
      }
    }
  }

  const normC = heightToNormalCanvas(hgtC, spec.normalStrength);
  const albedo = finalizeTexture(albC, true, aniso, repeatX, repeatY);
  const normal = finalizeTexture(normC, false, aniso, repeatX, repeatY);
  const roughness = finalizeTexture(rghC, false, aniso, repeatX, repeatY);
  all.push(albedo, normal, roughness);
  return { albedo, normal, roughness };
}

/**
 * Synthesizes dense overlapping dried palm-leaf / straw thatch fibers running down-slope
 * with rich color variation (golden straw, sun-cured tan, weathered umber, deep reed shadows).
 */
function buildPalmThatchPbrSet(aniso: number, all: THREE.Texture[]): HousePbrSet {
  const size = 512;
  const rng = createRng(4109);
  const [albC, alb] = makeCanvas(size, size);
  const [hgtC, hgt] = makeCanvas(size, size);
  const [rghC, rgh] = makeCanvas(size, size);

  alb.fillStyle = '#6c5334';
  alb.fillRect(0, 0, size, size);
  hgt.fillStyle = '#505050';
  hgt.fillRect(0, 0, size, size);
  rgh.fillStyle = '#e8e8e8';
  rgh.fillRect(0, 0, size, size);

  // Horizontal subtle bundle tie-course shadow bands
  for (let band = 0; band < 4; band++) {
    const by = (band / 4) * size;
    const g = alb.createLinearGradient(0, by, 0, by + size / 4);
    g.addColorStop(0, 'rgba(34,23,12,0.42)');
    g.addColorStop(0.25, 'rgba(130,104,64,0.12)');
    g.addColorStop(1, 'rgba(28,19,10,0.34)');
    alb.fillStyle = g;
    alb.fillRect(0, by, size, size / 4);
  }

  // Thousands of individual vertical-ish dried palm leaflets & straw stems
  for (let i = 0; i < 2400; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 36 + rng() * 110;
    const sway = (rng() - 0.5) * 14;
    const width = 1.1 + rng() * 2.8;

    const palettePick = rng();
    let col: string;
    let hVal: number;
    let rVal: number;
    if (palettePick < 0.22) {
      // Deep shadow gap / aged umber frond
      col = `rgba(${56 + Math.round(rng() * 22)}, ${42 + Math.round(rng() * 16)}, ${22 + Math.round(rng() * 10)}, 0.85)`;
      hVal = 45 + Math.round(rng() * 35);
      rVal = 242;
    } else if (palettePick < 0.65) {
      // Sun-cured golden-brown palm frond
      col = `rgba(${132 + Math.round(rng() * 34)}, ${104 + Math.round(rng() * 28)}, ${62 + Math.round(rng() * 20)}, 0.88)`;
      hVal = 130 + Math.round(rng() * 55);
      rVal = 224;
    } else if (palettePick < 0.88) {
      // Warm straw highlight blade
      col = `rgba(${176 + Math.round(rng() * 28)}, ${146 + Math.round(rng() * 24)}, ${92 + Math.round(rng() * 18)}, 0.82)`;
      hVal = 185 + Math.round(rng() * 55);
      rVal = 205;
    } else {
      // Slightly olive-aged coastal reed tint
      col = `rgba(${104 + Math.round(rng() * 22)}, ${94 + Math.round(rng() * 18)}, ${58 + Math.round(rng() * 14)}, 0.78)`;
      hVal = 115 + Math.round(rng() * 45);
      rVal = 232;
    }

    alb.strokeStyle = col;
    alb.lineWidth = width;
    alb.beginPath();
    alb.moveTo(x, y);
    alb.quadraticCurveTo(x + sway * 0.5, y + len * 0.5, x + sway, y + len);
    alb.stroke();

    hgt.strokeStyle = `rgb(${hVal},${hVal},${hVal})`;
    hgt.lineWidth = width * 0.95;
    hgt.beginPath();
    hgt.moveTo(x, y);
    hgt.quadraticCurveTo(x + sway * 0.5, y + len * 0.5, x + sway, y + len);
    hgt.stroke();

    rgh.strokeStyle = `rgb(${rVal},${rVal},${rVal})`;
    rgh.lineWidth = width;
    rgh.beginPath();
    rgh.moveTo(x, y);
    rgh.lineTo(x + sway, y + len);
    rgh.stroke();
  }

  const normC = heightToNormalCanvas(hgtC, 3.2);
  const albedo = finalizeTexture(albC, true, aniso, 1, 1);
  const normal = finalizeTexture(normC, false, aniso, 1, 1);
  const roughness = finalizeTexture(rghC, false, aniso, 1, 1);
  all.push(albedo, normal, roughness);
  return { albedo, normal, roughness };
}

/**
 * Natural tropical river-stone / coral-limestone foundation pier texture (albedo + normal + roughness).
 */
function buildCoralStonePbrSet(aniso: number, all: THREE.Texture[]): HousePbrSet {
  const size = 256;
  const rng = createRng(9813);
  const [albC, alb] = makeCanvas(size, size);
  const [hgtC, hgt] = makeCanvas(size, size);
  const [rghC, rgh] = makeCanvas(size, size);

  // Sandy lime mortar background
  alb.fillStyle = '#8b8373';
  alb.fillRect(0, 0, size, size);
  hgt.fillStyle = '#282828';
  hgt.fillRect(0, 0, size, size);
  rgh.fillStyle = '#efefef';
  rgh.fillRect(0, 0, size, size);

  const rows = 5;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -(rng() * 24);
    while (x < size) {
      const sw = 38 + rng() * 36;
      const sh = rowH - 5 - rng() * 3;
      const y = r * rowH + 2.5 + rng() * 2;
      const lum = 112 + Math.round((rng() - 0.5) * 44);
      const warm = Math.round((rng() - 0.4) * 18);
      alb.fillStyle = `rgb(${lum + warm}, ${lum + Math.round(warm * 0.65)}, ${lum - 8})`;
      alb.beginPath();
      alb.roundRect(x + 2, y, sw - 4, sh, 8);
      alb.fill();

      hgt.fillStyle = `rgb(${165 + Math.round(rng() * 65)},${165 + Math.round(rng() * 65)},${165 + Math.round(rng() * 65)})`;
      hgt.beginPath();
      hgt.roundRect(x + 3, y + 1, sw - 6, sh - 2, 7);
      hgt.fill();

      const rv = 195 + Math.round(rng() * 42);
      rgh.fillStyle = `rgb(${rv},${rv},${rv})`;
      rgh.beginPath();
      rgh.roundRect(x + 3, y + 1, sw - 6, sh - 2, 7);
      rgh.fill();

      x += sw;
    }
  }

  // Mossy base weathering speckles & porous coral pits
  for (let i = 0; i < 650; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const rad = 0.8 + rng() * 2.2;
    alb.fillStyle = rng() > 0.84 ? 'rgba(72, 92, 54, 0.32)' : 'rgba(42, 38, 32, 0.25)';
    alb.beginPath();
    alb.arc(px, py, rad, 0, Math.PI * 2);
    alb.fill();
    hgt.fillStyle = 'rgba(40,40,40,0.4)';
    hgt.beginPath();
    hgt.arc(px, py, rad, 0, Math.PI * 2);
    hgt.fill();
  }

  const normC = heightToNormalCanvas(hgtC, 2.8);
  const albedo = finalizeTexture(albC, true, aniso, 1.5, 1.5);
  const normal = finalizeTexture(normC, false, aniso, 1.5, 1.5);
  const roughness = finalizeTexture(rghC, false, aniso, 1.5, 1.5);
  all.push(albedo, normal, roughness);
  return { albedo, normal, roughness };
}

function buildWovenMatTexture(aniso: number, all: THREE.Texture[]): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#c8aa79';
  ctx.fillRect(0, 0, size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x / cell + y / cell) & 1) === 0;
      ctx.fillStyle = alt ? '#d5b988' : '#b79461';
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      ctx.strokeStyle = 'rgba(76, 54, 28, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
    }
  }
  // Subtle coastal woven teal & terracotta border stripes
  ctx.fillStyle = 'rgba(48, 108, 114, 0.72)';
  ctx.fillRect(0, 12, size, 10);
  ctx.fillRect(0, size - 22, size, 10);
  ctx.fillStyle = 'rgba(166, 82, 52, 0.72)';
  ctx.fillRect(0, 26, size, 6);
  ctx.fillRect(0, size - 32, size, 6);

  const tex = finalizeTexture(c, true, aniso, 1, 1);
  all.push(tex);
  return tex;
}

function buildFoundationShadowTexture(all: THREE.Texture[]): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  // Soft rectangular-oval ambient occlusion shadow + subtle damp earth edge underneath the cabin
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0, 'rgba(20, 15, 9, 0.72)');
  grad.addColorStop(0.58, 'rgba(28, 21, 13, 0.48)');
  grad.addColorStop(0.84, 'rgba(42, 32, 19, 0.18)');
  grad.addColorStop(1, 'rgba(42, 32, 19, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  all.push(tex);
  return tex;
}

/**
 * Generates the dedicated PBR material texture library for the upgraded tropical wooden home.
 */
export function createHouseTextureLibrary(anisotropy = 4): HouseTextureLibrary {
  const all: THREE.Texture[] = [];

  // 1. Sun-Weathered Coastal Cedar Cladding (warm honey-cedar + salt-air driftwood variations)
  const cedarSiding = buildWoodPbrSet(
    {
      seed: 1307,
      baseRgb: [152, 108, 69],
      darkRgb: [62, 38, 20],
      lightRgb: [194, 154, 112],
      weathering: 0.78,
      roughBase: 214,
      roughVar: 30,
      knots: 2,
      cracks: 3,
      plankRows: 4,
      normalStrength: 2.5,
    },
    anisotropy,
    all,
    512,
    1,
    1,
  );

  // 2. Heavy Aged Structural Teak (deeper rich hardwood for posts, beams, rafters, shutters & door framing)
  const teakTimber = buildWoodPbrSet(
    {
      seed: 2843,
      baseRgb: [96, 65, 41],
      darkRgb: [38, 23, 12],
      lightRgb: [134, 98, 66],
      weathering: 0.55,
      roughBase: 218,
      roughVar: 26,
      knots: 2,
      cracks: 4,
      plankRows: 2,
      normalStrength: 2.8,
    },
    anisotropy,
    all,
    512,
    1,
    1,
  );

  // 3. Hand-Scraped Warm Acacia / Mahogany Interior Flooring (warmer, smoother matte-satin foot wear)
  const floorPlanks = buildWoodPbrSet(
    {
      seed: 6211,
      baseRgb: [164, 118, 76],
      darkRgb: [78, 48, 26],
      lightRgb: [204, 162, 118],
      weathering: 0.35,
      roughBase: 186,
      roughVar: 28,
      knots: 1,
      cracks: 2,
      plankRows: 4,
      normalStrength: 2.1,
    },
    anisotropy,
    all,
    512,
    1,
    1,
  );

  // 4. Natural Layered Dried Palm-Leaf Thatch
  const palmThatch = buildPalmThatchPbrSet(anisotropy, all);

  // 5. River-Stone & Coral-Limestone Masonry Footings
  const coralStone = buildCoralStonePbrSet(anisotropy, all);

  // 6. Woven Pandanus / Coastal Rug & Ground Contact Shadow
  const wovenMat = buildWovenMatTexture(anisotropy, all);
  const foundationShadow = buildFoundationShadowTexture(all);

  return {
    cedarSiding,
    teakTimber,
    floorPlanks,
    palmThatch,
    coralStone,
    wovenMat,
    foundationShadow,
    dispose: () => {
      for (const tex of all) tex.dispose();
    },
  };
}
