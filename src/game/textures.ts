import * as THREE from 'three';

export interface TextureBundle {
  woodAlbedo: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  roofAlbedo: THREE.CanvasTexture;
  roofBump: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  rockAlbedo: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  footprintDecal: THREE.CanvasTexture;
  waterRipple: THREE.CanvasTexture;
  skinAlbedo: THREE.CanvasTexture;
  skinBump: THREE.CanvasTexture;
  furAlbedo: THREE.CanvasTexture;
  furBump: THREE.CanvasTexture;
  furShellAlpha: THREE.CanvasTexture;
  quiltAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): TextureBundle {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
  const all: THREE.Texture[] = [];

  // 1. Realistic Weathered Coastal Cedar Wood Planks with Hairline Cracks, Chips & Minute Damages (1024x1024 Albedo + Bump)
  const [woodC, woodCtx] = makeCanvas(1024, 1024);
  const [woodBC, woodBCtx] = makeCanvas(1024, 1024);
  woodCtx.fillStyle = '#7e5535';
  woodCtx.fillRect(0, 0, 1024, 1024);
  woodBCtx.fillStyle = '#808080';
  woodBCtx.fillRect(0, 0, 1024, 1024);

  let wSeed = 7731;
  const wRng = () => {
    wSeed = (wSeed * 16807) % 2147483647;
    return (wSeed - 1) / 2147483646;
  };

  const plankCount = 10;
  const plankH = 1024 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const tone = Math.round((wRng() - 0.5) * 34);
    const sunBleach = wRng() * 14; // Subtle coastal salt-air sun bleaching
    const baseR = Math.min(200, Math.max(84, 134 + tone + sunBleach * 0.6));
    const baseG = Math.min(165, Math.max(58, 92 + Math.round(tone * 0.72) + sunBleach * 0.55));
    const baseB = Math.min(130, Math.max(36, 59 + Math.round(tone * 0.52) + sunBleach * 0.5));

    // Base plank gradient (slightly weathered / darker near lower drip edge)
    const grad = woodCtx.createLinearGradient(0, y0, 0, y0 + plankH);
    grad.addColorStop(0, `rgb(${Math.round(baseR + 8)}, ${Math.round(baseG + 6)}, ${Math.round(baseB + 4)})`);
    grad.addColorStop(0.75, `rgb(${Math.round(baseR)}, ${Math.round(baseG)}, ${Math.round(baseB)})`);
    grad.addColorStop(1, `rgb(${Math.round(baseR - 18)}, ${Math.round(baseG - 14)}, ${Math.round(baseB - 10)})`);
    woodCtx.fillStyle = grad;
    woodCtx.fillRect(0, y0, 1024, plankH - 3);

    // Subtle salt-air horizontal sun-bleached streaks & rain-weathering blotches
    for (let b = 0; b < 5; b++) {
      const bx = wRng() * 960;
      const bw = 90 + wRng() * 220;
      const by = y0 + wRng() * (plankH - 18);
      woodCtx.fillStyle = b % 2 === 0 ? 'rgba(182, 162, 136, 0.11)' : 'rgba(54, 34, 18, 0.12)';
      woodCtx.fillRect(bx, by, bw, 8 + wRng() * 20);
    }

    // Fine organic wood grain fibers with knot deflection
    const kx = 120 + ((p * 263 + 117) % 780);
    const ky = y0 + plankH * (0.34 + (p % 3) * 0.15);
    for (let i = 0; i < 92; i++) {
      const gy = y0 + (i / 92) * (plankH - 4);
      const alpha = 0.065 + wRng() * 0.13;
      woodCtx.strokeStyle =
        i % 3 === 0 ? `rgba(42, 23, 11, ${alpha})` : i % 3 === 1 ? `rgba(196, 152, 104, ${alpha * 0.72})` : `rgba(74, 44, 22, ${alpha * 0.85})`;
      woodCtx.lineWidth = 0.8 + (i % 3) * 0.65;
      woodCtx.beginPath();
      woodBCtx.strokeStyle = i % 2 === 0 ? 'rgba(92,92,92,0.34)' : 'rgba(168,168,168,0.28)';
      woodBCtx.lineWidth = 1.1;
      woodBCtx.beginPath();
      for (let x = 0; x <= 1024; x += 24) {
        const dxK = x - kx;
        const dyK = gy - ky;
        const distK = Math.hypot(dxK * 0.45, dyK);
        const knotPush = distK < 44 ? Math.sign(dyK || 1) * (1 - distK / 44) * 11 : 0;
        const wave = Math.sin(x * 0.014 + p * 2.1 + i * 0.27) * 2.8 + knotPush;
        if (x === 0) {
          woodCtx.moveTo(x, gy + wave);
          woodBCtx.moveTo(x, gy + wave);
        } else {
          woodCtx.lineTo(x, gy + wave);
          woodBCtx.lineTo(x, gy + wave);
        }
      }
      woodCtx.stroke();
      woodBCtx.stroke();
    }

    // Realistic wood knot with dark cracked core + recessed bump
    woodCtx.fillStyle = 'rgba(48, 26, 13, 0.78)';
    woodCtx.beginPath();
    woodCtx.ellipse(kx, ky, 15, 7, 0.08, 0, Math.PI * 2);
    woodCtx.fill();
    woodCtx.strokeStyle = 'rgba(26, 14, 7, 0.85)';
    woodCtx.lineWidth = 1.6;
    woodCtx.stroke();
    woodBCtx.fillStyle = '#3c3c3c';
    woodBCtx.beginPath();
    woodBCtx.ellipse(kx, ky, 14, 6.5, 0.08, 0, Math.PI * 2);
    woodBCtx.fill();

    // Vertical staggered plank butt-joint + rusted iron nail heads with vertical weathering drips
    const jointX = 110 + ((p * 337 + 83) % 810);
    woodCtx.fillStyle = 'rgba(26, 14, 7, 0.85)';
    woodCtx.fillRect(jointX, y0, 3.2, plankH - 2);
    woodBCtx.fillStyle = '#181818';
    woodBCtx.fillRect(jointX - 0.5, y0, 4, plankH - 2);
    for (const nx of [jointX - 16, jointX + 19]) {
      for (const ny of [y0 + plankH * 0.26, y0 + plankH * 0.72]) {
        // Subtle rust/tannin vertical drip under nail
        woodCtx.fillStyle = 'rgba(46, 26, 14, 0.34)';
        woodCtx.fillRect(nx - 2.5, ny + 3, 5, 16);
        woodCtx.fillStyle = '#2b2522';
        woodCtx.beginPath();
        woodCtx.arc(nx, ny, 3.4, 0, Math.PI * 2);
        woodCtx.fill();
        woodBCtx.fillStyle = '#303030';
        woodBCtx.beginPath();
        woodBCtx.arc(nx, ny, 3.8, 0, Math.PI * 2);
        woodBCtx.fill();
      }
    }

    // Minute Wood Damages: Hairline grain splits / cracks (2-3 per plank)
    const crackCount = 2 + (p % 2);
    for (let c = 0; c < crackCount; c++) {
      let cx = 30 + wRng() * 840;
      let cy = y0 + 10 + wRng() * (plankH - 22);
      const len = 36 + wRng() * 115;
      const steps = 6;
      woodCtx.strokeStyle = 'rgba(24, 13, 6, 0.86)';
      woodCtx.lineWidth = 1.4 + wRng() * 1.3;
      woodCtx.beginPath();
      woodCtx.moveTo(cx, cy);
      woodBCtx.strokeStyle = '#121212';
      woodBCtx.lineWidth = 2.2;
      woodBCtx.beginPath();
      woodBCtx.moveTo(cx, cy);
      for (let s = 1; s <= steps; s++) {
        cx += len / steps;
        cy += (wRng() - 0.5) * 4.5;
        woodCtx.lineTo(cx, cy);
        woodBCtx.lineTo(cx, cy);
      }
      woodCtx.stroke();
      woodBCtx.stroke();
      // Subtle lighter splinter edge right beside the split
      woodCtx.strokeStyle = 'rgba(204, 166, 120, 0.28)';
      woodCtx.lineWidth = 0.9;
      woodCtx.beginPath();
      woodCtx.moveTo(cx - len, cy - 1.8);
      woodCtx.lineTo(cx, cy - 1.5);
      woodCtx.stroke();
    }

    // Minute Wood Damages: Chipped / splintered plank edge notches & tiny tool gouges
    for (let ch = 0; ch < 3; ch++) {
      const chipX = 40 + wRng() * 940;
      const chipY = ch % 2 === 0 ? y0 + plankH - 5 : y0 + 2;
      const chipW = 8 + wRng() * 20;
      const chipH = 3.5 + wRng() * 6.5;
      woodCtx.fillStyle = 'rgba(30, 17, 9, 0.82)';
      woodCtx.beginPath();
      woodCtx.moveTo(chipX, chipY);
      woodCtx.lineTo(chipX + chipW * 0.45, chipY + (ch % 2 === 0 ? -chipH : chipH));
      woodCtx.lineTo(chipX + chipW, chipY);
      woodCtx.closePath();
      woodCtx.fill();
      woodBCtx.fillStyle = '#161616';
      woodBCtx.beginPath();
      woodBCtx.moveTo(chipX, chipY);
      woodBCtx.lineTo(chipX + chipW * 0.45, chipY + (ch % 2 === 0 ? -chipH : chipH));
      woodBCtx.lineTo(chipX + chipW, chipY);
      woodBCtx.closePath();
      woodBCtx.fill();
    }

    // Tiny surface scratches & weathered gouges
    for (let g = 0; g < 6; g++) {
      const gx = wRng() * 980;
      const gy = y0 + 12 + wRng() * (plankH - 24);
      const gl = 10 + wRng() * 24;
      const ga = (wRng() - 0.5) * 0.4;
      woodCtx.strokeStyle = g % 2 === 0 ? 'rgba(38, 22, 11, 0.55)' : 'rgba(188, 152, 110, 0.36)';
      woodCtx.lineWidth = 1.2;
      woodCtx.beginPath();
      woodCtx.moveTo(gx, gy);
      woodCtx.lineTo(gx + Math.cos(ga) * gl, gy + Math.sin(ga) * gl);
      woodCtx.stroke();
      woodBCtx.strokeStyle = '#383838';
      woodBCtx.lineWidth = 1.4;
      woodBCtx.beginPath();
      woodBCtx.moveTo(gx, gy);
      woodBCtx.lineTo(gx + Math.cos(ga) * gl, gy + Math.sin(ga) * gl);
      woodBCtx.stroke();
    }

    // Deep weathered horizontal plank gap seam
    woodCtx.fillStyle = 'rgba(24, 13, 6, 0.88)';
    woodCtx.fillRect(0, y0 + plankH - 3.6, 1024, 3.6);
    woodBCtx.fillStyle = '#141414';
    woodBCtx.fillRect(0, y0 + plankH - 4.2, 1024, 4.2);
  }
  const woodAlbedo = configureTexture(woodC, true, maxAniso, 2, 2);
  const woodBump = configureTexture(woodBC, false, maxAniso, 2, 2);
  all.push(woodAlbedo, woodBump);

  // 2. Palm Bark Rings (Albedo + Bump)
  const [barkC, barkCtx] = makeCanvas(256, 512);
  const [barkBC, barkBCtx] = makeCanvas(256, 512);
  barkCtx.fillStyle = '#6f5b46';
  barkCtx.fillRect(0, 0, 256, 512);
  barkBCtx.fillStyle = '#808080';
  barkBCtx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 16) {
    const shade = ((y * 13) % 18) - 9;
    barkCtx.fillStyle = `rgb(${112 + shade}, ${91 + shade}, ${72 + Math.round(shade * 0.7)})`;
    barkCtx.fillRect(0, y, 256, 13);
    barkCtx.fillStyle = 'rgba(42, 31, 22, 0.58)';
    barkCtx.fillRect(0, y + 12, 256, 3.5);
    barkBCtx.fillStyle = '#363636';
    barkBCtx.fillRect(0, y + 12, 256, 4);
    barkBCtx.fillStyle = '#bdbdbd';
    barkBCtx.fillRect(0, y + 2, 256, 5);
  }
  const barkAlbedo = configureTexture(barkC, true, maxAniso, 1, 5);
  const barkBump = configureTexture(barkBC, false, maxAniso, 1, 5);
  all.push(barkAlbedo, barkBump);

  // 3. Tropical Shingle / Thatch Roof (Albedo + Bump)
  const [roofC, roofCtx] = makeCanvas(512, 512);
  const [roofBC, roofBCtx] = makeCanvas(512, 512);
  roofCtx.fillStyle = '#5c4129';
  roofCtx.fillRect(0, 0, 512, 512);
  roofBCtx.fillStyle = '#808080';
  roofBCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row++) {
    const y = row * 32;
    const offset = (row % 2) * 24;
    for (let x = -32; x < 544; x += 48) {
      const v = ((row * 31 + x * 17) % 24) - 12;
      roofCtx.fillStyle = `rgb(${98 + v}, ${70 + Math.round(v * 0.7)}, ${45 + Math.round(v * 0.5)})`;
      roofCtx.fillRect(x + offset, y, 45, 29);
      roofCtx.fillStyle = 'rgba(30, 18, 10, 0.55)';
      roofCtx.fillRect(x + offset, y + 28, 48, 4);
      roofBCtx.fillStyle = '#a8a8a8';
      roofBCtx.fillRect(x + offset + 1, y + 1, 44, 26);
      roofBCtx.fillStyle = '#282828';
      roofBCtx.fillRect(x + offset, y + 28, 48, 4);
    }
  }
  const roofAlbedo = configureTexture(roofC, true, maxAniso, 3, 2);
  const roofBump = configureTexture(roofBC, false, maxAniso, 3, 2);
  all.push(roofAlbedo, roofBump);

  // 4. High-Resolution Sand Ripple & Fine Mineral Grain Terrain Bump Map (512x512)
  const [terBC, terBCtx] = makeCanvas(512, 512);
  const imgData = terBCtx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const idx = (y * 512 + x) * 4;
      const windRipple = Math.sin(y * 0.14 + Math.sin(x * 0.06) * 2.1) * 20;
      const crossRipple = Math.sin((x * 0.09 + y * 0.07) * 1.4) * 10;
      const fineGrain = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1;
      const coarsePebble = ((Math.sin(Math.floor(x * 0.35) * 39.346 + Math.floor(y * 0.35) * 11.135) * 28461.23) % 1 + 1) % 1;
      const val = Math.max(
        0,
        Math.min(255, Math.round(128 + windRipple + crossRipple + (fineGrain - 0.5) * 52 + (coarsePebble - 0.5) * 24)),
      );
      imgData.data[idx] = val;
      imgData.data[idx + 1] = val;
      imgData.data[idx + 2] = val;
      imgData.data[idx + 3] = 255;
    }
  }
  terBCtx.putImageData(imgData, 0, 0);
  const terrainBump = configureTexture(terBC, false, maxAniso, 34, 34);
  all.push(terrainBump);

  // 5. Stratified Volcanic Basalt Rock Albedo & Deep Crevice Micro-Relief Bump (512x512)
  const [rockC, rockCtx] = makeCanvas(512, 512);
  const [rockBC, rockBCtx] = makeCanvas(512, 512);
  rockCtx.fillStyle = '#8b8882';
  rockCtx.fillRect(0, 0, 512, 512);
  rockBCtx.fillStyle = '#808080';
  rockBCtx.fillRect(0, 0, 512, 512);

  let rSeed = 9187;
  const rRng = () => {
    rSeed = (rSeed * 16807) % 2147483647;
    return (rSeed - 1) / 2147483646;
  };
  // Layered mineral strata bands
  for (let row = 0; row < 48; row++) {
    const y = (row / 48) * 512;
    const shade = Math.round(118 + (rRng() - 0.5) * 44);
    rockCtx.fillStyle = `rgba(${shade}, ${shade - 2}, ${shade - 6}, 0.28)`;
    rockCtx.fillRect(0, y, 512, 6 + rRng() * 14);
  }
  // Weathered mineral pits, basalt speckles & subtle coastal lichen mottling
  for (let i = 0; i < 1600; i++) {
    const x = rRng() * 512;
    const y = rRng() * 512;
    const rad = 2 + rRng() * 11;
    const dark = i % 3 === 0;
    const warm = i % 7 === 0;
    rockCtx.fillStyle = warm
      ? 'rgba(138, 126, 108, 0.16)'
      : dark
        ? 'rgba(54, 52, 50, 0.24)'
        : 'rgba(166, 163, 156, 0.18)';
    rockCtx.beginPath();
    rockCtx.arc(x, y, rad, 0, Math.PI * 2);
    rockCtx.fill();

    const bVal = dark ? 52 : 184;
    rockBCtx.fillStyle = `rgba(${bVal},${bVal},${bVal},0.25)`;
    rockBCtx.beginPath();
    rockBCtx.arc(x, y, rad * 0.9, 0, Math.PI * 2);
    rockBCtx.fill();
  }
  // Sharp fractured rock crevices
  for (let c = 0; c < 36; c++) {
    let cx = rRng() * 512;
    let cy = rRng() * 512;
    rockCtx.strokeStyle = 'rgba(34, 33, 32, 0.58)';
    rockCtx.lineWidth = 1.2 + rRng() * 1.8;
    rockCtx.beginPath();
    rockCtx.moveTo(cx, cy);
    rockBCtx.strokeStyle = 'rgba(20, 20, 20, 0.72)';
    rockBCtx.lineWidth = 2.2;
    rockBCtx.beginPath();
    rockBCtx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rRng() - 0.35) * 42;
      cy += (rRng() - 0.5) * 26;
      rockCtx.lineTo(cx, cy);
      rockBCtx.lineTo(cx, cy);
    }
    rockCtx.stroke();
    rockBCtx.stroke();
  }
  const rockAlbedo = configureTexture(rockC, true, maxAniso, 2, 2);
  const rockBump = configureTexture(rockBC, false, maxAniso, 2, 2);
  all.push(rockAlbedo, rockBump);

  // 5b. Anatomical Sand Footprint Impression Decal (128x128: dark recessed sole/toes + subtle sunlit displaced rim)
  const [fpC, fpCtx] = makeCanvas(128, 128);
  fpCtx.clearRect(0, 0, 128, 128);
  // Subtle warm raised displaced sand ridge around perimeter
  const rimGrad = fpCtx.createRadialGradient(64, 66, 20, 64, 66, 54);
  rimGrad.addColorStop(0, 'rgba(225, 204, 165, 0.0)');
  rimGrad.addColorStop(0.72, 'rgba(232, 212, 174, 0.24)');
  rimGrad.addColorStop(1, 'rgba(232, 212, 174, 0.0)');
  fpCtx.fillStyle = rimGrad;
  fpCtx.beginPath();
  fpCtx.ellipse(64, 66, 36, 54, 0, 0, Math.PI * 2);
  fpCtx.fill();

  // Heel depression
  const heelGrad = fpCtx.createRadialGradient(64, 96, 3, 64, 96, 20);
  heelGrad.addColorStop(0, 'rgba(64, 48, 30, 0.88)');
  heelGrad.addColorStop(0.65, 'rgba(78, 60, 38, 0.62)');
  heelGrad.addColorStop(1, 'rgba(78, 60, 38, 0)');
  fpCtx.fillStyle = heelGrad;
  fpCtx.beginPath();
  fpCtx.ellipse(64, 96, 15, 20, 0, 0, Math.PI * 2);
  fpCtx.fill();

  // Outer arch bridge (natural human foot narrows on medial arch)
  const archGrad = fpCtx.createRadialGradient(57, 72, 2, 57, 72, 16);
  archGrad.addColorStop(0, 'rgba(74, 57, 36, 0.70)');
  archGrad.addColorStop(1, 'rgba(74, 57, 36, 0)');
  fpCtx.fillStyle = archGrad;
  fpCtx.beginPath();
  fpCtx.ellipse(57, 72, 11, 18, 0.12, 0, Math.PI * 2);
  fpCtx.fill();

  // Forefoot / ball of foot depression
  const ballGrad = fpCtx.createRadialGradient(65, 48, 4, 65, 48, 22);
  ballGrad.addColorStop(0, 'rgba(60, 45, 28, 0.90)');
  ballGrad.addColorStop(0.68, 'rgba(78, 60, 38, 0.58)');
  ballGrad.addColorStop(1, 'rgba(78, 60, 38, 0)');
  fpCtx.fillStyle = ballGrad;
  fpCtx.beginPath();
  fpCtx.ellipse(65, 48, 20, 17, -0.1, 0, Math.PI * 2);
  fpCtx.fill();

  // Five distinct toe impressions (big toe on right/medial side; mirrored for left foot via scaleX)
  const toes: [number, number, number, number][] = [
    [77, 23, 7.2, 8.5],
    [66, 20, 4.6, 5.8],
    [57, 23, 4.2, 5.2],
    [49, 28, 3.8, 4.6],
    [43, 35, 3.4, 4.1],
  ];
  for (const [tx, ty, rx, ry] of toes) {
    const tGrad = fpCtx.createRadialGradient(tx, ty, 1, tx, ty, Math.max(rx, ry));
    tGrad.addColorStop(0, 'rgba(58, 43, 26, 0.85)');
    tGrad.addColorStop(0.75, 'rgba(76, 58, 36, 0.45)');
    tGrad.addColorStop(1, 'rgba(76, 58, 36, 0)');
    fpCtx.fillStyle = tGrad;
    fpCtx.beginPath();
    fpCtx.ellipse(tx, ty, rx, ry, 0, 0, Math.PI * 2);
    fpCtx.fill();
  }
  const footprintDecal = new THREE.CanvasTexture(fpC);
  footprintDecal.colorSpace = THREE.SRGBColorSpace;
  footprintDecal.anisotropy = maxAniso;
  all.push(footprintDecal);

  // 5c. Expanding Translucent Water Ripple Ring Texture (128x128)
  const [wrC, wrCtx] = makeCanvas(128, 128);
  wrCtx.clearRect(0, 0, 128, 128);
  const drawRing = (r: number, width: number, alpha: number) => {
    wrCtx.strokeStyle = `rgba(225, 246, 250, ${alpha})`;
    wrCtx.lineWidth = width;
    wrCtx.beginPath();
    wrCtx.arc(64, 64, r, 0, Math.PI * 2);
    wrCtx.stroke();
  };
  drawRing(52, 3.5, 0.72);
  drawRing(40, 2.2, 0.42);
  drawRing(27, 1.5, 0.22);
  const waterRipple = new THREE.CanvasTexture(wrC);
  waterRipple.colorSpace = THREE.SRGBColorSpace;
  all.push(waterRipple);

  // 6. Realistic Human Skin Texture (warm sunlit coastal skin tone + subtle pores)
  const [skinC, skinCtx] = makeCanvas(256, 256);
  const [skinBC, skinBCtx] = makeCanvas(256, 256);
  skinCtx.fillStyle = '#d39f7e';
  skinCtx.fillRect(0, 0, 256, 256);
  skinBCtx.fillStyle = '#808080';
  skinBCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const x = (i * 73 + 11) % 256;
    const y = (i * 139 + 29) % 256;
    skinCtx.fillStyle = i % 3 === 0 ? 'rgba(182, 118, 86, 0.14)' : 'rgba(232, 189, 158, 0.12)';
    skinCtx.fillRect(x, y, 2, 2);
    skinBCtx.fillStyle = i % 2 === 0 ? 'rgba(110,110,110,0.2)' : 'rgba(148,148,148,0.2)';
    skinBCtx.fillRect(x, y, 1.5, 1.5);
  }
  // Subtle knuckle crease lines
  skinCtx.strokeStyle = 'rgba(148, 96, 70, 0.18)';
  skinCtx.lineWidth = 1;
  for (let y = 32; y < 256; y += 64) {
    skinCtx.beginPath();
    skinCtx.moveTo(0, y);
    skinCtx.lineTo(256, y + 3);
    skinCtx.stroke();
  }
  const skinAlbedo = configureTexture(skinC, true, maxAniso, 1, 1);
  const skinBump = configureTexture(skinBC, false, maxAniso, 2, 2);
  all.push(skinAlbedo, skinBump);

  // 7. Ultra-Furry Golden Retriever Hair-Strand Coat + Bump + Volumetric Shell-Fur Alpha Map
  const [furC, furCtx] = makeCanvas(512, 512);
  furCtx.fillStyle = '#c48f4e';
  furCtx.fillRect(0, 0, 512, 512);
  const [furBC, furBCtx] = makeCanvas(256, 256);
  furBCtx.fillStyle = '#707070';
  furBCtx.fillRect(0, 0, 256, 256);
  const [furSC, furSCtx] = makeCanvas(256, 256);
  furSCtx.fillStyle = '#000000';
  furSCtx.fillRect(0, 0, 256, 256);

  // Paint thousands of layered combed hair strands across albedo & bump
  for (let i = 0; i < 5500; i++) {
    const x = (i * 97 + (i % 13) * 19) % 512;
    const y = (i * 173 + (i % 17) * 23) % 512;
    const len = 10 + (i % 14);
    const sway = ((i % 7) - 3) * 0.9;
    const palette = [
      'rgba(126, 78, 32, 0.42)',
      'rgba(176, 122, 58, 0.44)',
      'rgba(222, 178, 112, 0.42)',
      'rgba(247, 224, 178, 0.36)',
    ];
    furCtx.strokeStyle = palette[i % palette.length];
    furCtx.lineWidth = 1.1 + (i % 3) * 0.45;
    furCtx.beginPath();
    furCtx.moveTo(x, y);
    furCtx.quadraticCurveTo(x + sway, y + len * 0.5, x + sway * 1.4, y + len);
    furCtx.stroke();

    if (i < 2400) {
      const bx = x * 0.5;
      const by = y * 0.5;
      const shade = i % 2 === 0 ? 'rgba(235,235,235,0.45)' : 'rgba(40,40,40,0.45)';
      furBCtx.strokeStyle = shade;
      furBCtx.lineWidth = 1.1;
      furBCtx.beginPath();
      furBCtx.moveTo(bx, by);
      furBCtx.lineTo(bx + sway * 0.5, by + len * 0.55);
      furBCtx.stroke();
    }
  }

  // Paint dense volumetric hair follicle dots & wispy tufts for multi-layer shell fur (white = tall hair, gray = mid, black = gap)
  for (let i = 0; i < 4200; i++) {
    const sx = (i * 61 + (i % 29) * 11) % 256;
    const sy = (i * 113 + (i % 31) * 7) % 256;
    // Varying height threshold encoded in brightness: outer shells use higher alphaTest so hairs taper to fine tips!
    const hVal = 95 + ((i * 37) % 160);
    const r = 1.1 + ((i % 5) * 0.38);
    const grad = furSCtx.createRadialGradient(sx, sy, 0.1, sx, sy, r * 1.45);
    grad.addColorStop(0, `rgb(${hVal},${hVal},${hVal})`);
    grad.addColorStop(0.65, `rgb(${Math.round(hVal * 0.65)},${Math.round(hVal * 0.65)},${Math.round(hVal * 0.65)})`);
    grad.addColorStop(1, 'rgb(0,0,0)');
    furSCtx.fillStyle = grad;
    furSCtx.beginPath();
    furSCtx.arc(sx, sy, r * 1.45, 0, Math.PI * 2);
    furSCtx.fill();
  }

  const furAlbedo = configureTexture(furC, true, maxAniso, 2.5, 2.5);
  const furBump = configureTexture(furBC, false, maxAniso, 3, 3);
  const furShellAlpha = configureTexture(furSC, false, maxAniso, 4.5, 4.5);
  all.push(furAlbedo, furBump, furShellAlpha);

  // 8. Woven Coastal Quilt Texture for Bed
  const [quiltC, quiltCtx] = makeCanvas(256, 256);
  quiltCtx.fillStyle = '#d9cfb8';
  quiltCtx.fillRect(0, 0, 256, 256);
  quiltCtx.fillStyle = '#3b6d7c';
  for (let y = 0; y < 256; y += 64) {
    quiltCtx.fillRect(0, y, 256, 14);
  }
  quiltCtx.fillStyle = '#b96d49';
  for (let y = 20; y < 256; y += 64) {
    quiltCtx.fillRect(0, y, 256, 6);
  }
  const quiltAlbedo = configureTexture(quiltC, true, maxAniso, 2, 2);
  all.push(quiltAlbedo);

  // 9. Soft Contact Shadow Radial Disc
  const [csC, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(8, 12, 14, 0.65)');
  csGrad.addColorStop(0.55, 'rgba(8, 12, 14, 0.28)');
  csGrad.addColorStop(1, 'rgba(8, 12, 14, 0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csC);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  all.push(contactShadow);

  // 10. Soft Flame / Ember Glow Sprite
  const [glowC, glowCtx] = makeCanvas(128, 128);
  const gGrad = glowCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gGrad.addColorStop(0, 'rgba(255, 252, 224, 1)');
  gGrad.addColorStop(0.32, 'rgba(255, 178, 64, 0.9)');
  gGrad.addColorStop(0.68, 'rgba(232, 74, 22, 0.42)');
  gGrad.addColorStop(1, 'rgba(180, 32, 0, 0)');
  glowCtx.fillStyle = gGrad;
  glowCtx.fillRect(0, 0, 128, 128);
  const softGlow = new THREE.CanvasTexture(glowC);
  softGlow.colorSpace = THREE.SRGBColorSpace;
  all.push(softGlow);

  // 11. Smoke Puff Sprite
  const [smC, smCtx] = makeCanvas(128, 128);
  const smGrad = smCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
  smGrad.addColorStop(0, 'rgba(215, 212, 206, 0.55)');
  smGrad.addColorStop(0.55, 'rgba(180, 180, 178, 0.25)');
  smGrad.addColorStop(1, 'rgba(160, 160, 160, 0)');
  smCtx.fillStyle = smGrad;
  smCtx.fillRect(0, 0, 128, 128);
  const smokePuff = new THREE.CanvasTexture(smC);
  smokePuff.colorSpace = THREE.SRGBColorSpace;
  all.push(smokePuff);

  return {
    woodAlbedo,
    woodBump,
    barkAlbedo,
    barkBump,
    roofAlbedo,
    roofBump,
    terrainBump,
    rockAlbedo,
    rockBump,
    footprintDecal,
    waterRipple,
    skinAlbedo,
    skinBump,
    furAlbedo,
    furBump,
    furShellAlpha,
    quiltAlbedo,
    contactShadow,
    softGlow,
    smokePuff,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
