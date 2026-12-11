import * as THREE from 'three';

export interface VegetationTexturePack {
  broadleafAlbedo: THREE.CanvasTexture;
  broadleafBump: THREE.CanvasTexture;
  broadleafRoughness: THREE.CanvasTexture;
  palmLeafletAlbedo: THREE.CanvasTexture;
  palmLeafletBump: THREE.CanvasTexture;
  palmBarkAlbedo: THREE.CanvasTexture;
  palmBarkBump: THREE.CanvasTexture;
  hardwoodBarkAlbedo: THREE.CanvasTexture;
  hardwoodBarkBump: THREE.CanvasTexture;
  grassAlbedo: THREE.CanvasTexture;
  dispose: () => void;
}

function makeRng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext('2d')! };
}

/**
 * Generates high-craft procedural PBR textures for tropical botanical leaves,
 * ringed coconut palm bark, tropical hardwood bark, and natural grass blades.
 * Zero external file fetches (zero 404s) and natural chlorophyll palettes.
 */
export function createVegetationTextures(maxAnisotropy = 4): VegetationTexturePack {
  const textures: THREE.CanvasTexture[] = [];
  const register = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1,
    wrapClamp = false,
  ) => {
    const tex = new THREE.CanvasTexture(canvas);
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.wrapS = wrapClamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = wrapClamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    if (!wrapClamp) {
      tex.repeat.set(repeatX, repeatY);
    }
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // --- 1. Broadleaf Tropical Leaf Texture (Albedo + Vein Bump + Waxy Roughness) ---
  // UV convention: u in [0..1] across leaf width (0.5 = central midrib), v in [0..1] petiole base -> tip
  const { c: blC, ctx: blCtx } = makeCanvas(512, 512);
  const { c: blB, ctx: blBCtx } = makeCanvas(512, 512);
  const { c: blR, ctx: blRCtx } = makeCanvas(512, 512);
  const rng1 = makeRng(7103);

  // Neutral-warm chlorophyll base gradient (darker near petiole base, subtly warmer sunlit tip)
  const leafGrad = blCtx.createLinearGradient(0, 512, 0, 0);
  leafGrad.addColorStop(0, '#5a7846');
  leafGrad.addColorStop(0.35, '#6d8f4f');
  leafGrad.addColorStop(0.75, '#7da157');
  leafGrad.addColorStop(1.0, '#90b164');
  blCtx.fillStyle = leafGrad;
  blCtx.fillRect(0, 0, 512, 512);

  blBCtx.fillStyle = '#7c7c7c';
  blBCtx.fillRect(0, 0, 512, 512);

  // Waxy tropical leaf cuticle (lower roughness on lamina, rougher on margins & veins)
  blRCtx.fillStyle = '#787878'; // ~0.47 roughness base
  blRCtx.fillRect(0, 0, 512, 512);

  // Subtle organic chlorophyll mottling & cellular micro-variation
  for (let i = 0; i < 360; i++) {
    const x = rng1() * 512;
    const y = rng1() * 512;
    const r = 8 + rng1() * 32;
    const warm = i % 3 === 0;
    const g = blCtx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, warm ? 'rgba(155, 178, 86, 0.14)' : 'rgba(54, 82, 42, 0.13)');
    g.addColorStop(1, 'rgba(90, 120, 60, 0)');
    blCtx.fillStyle = g;
    blCtx.fillRect(x - r, y - r, r * 2, r * 2);

    const rg = blRCtx.createRadialGradient(x, y, 1, x, y, r);
    rg.addColorStop(0, i % 2 === 0 ? 'rgba(92,92,92,0.18)' : 'rgba(150,150,150,0.16)');
    rg.addColorStop(1, 'rgba(120,120,120,0)');
    blRCtx.fillStyle = rg;
    blRCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Subtle darker margin shading & irregular edge wear
  const marginGradL = blCtx.createLinearGradient(0, 0, 110, 0);
  marginGradL.addColorStop(0, 'rgba(42, 62, 30, 0.42)');
  marginGradL.addColorStop(1, 'rgba(42, 62, 30, 0)');
  blCtx.fillStyle = marginGradL;
  blCtx.fillRect(0, 0, 110, 512);
  const marginGradR = blCtx.createLinearGradient(512, 0, 402, 0);
  marginGradR.addColorStop(0, 'rgba(42, 62, 30, 0.42)');
  marginGradR.addColorStop(1, 'rgba(42, 62, 30, 0)');
  blCtx.fillStyle = marginGradR;
  blCtx.fillRect(402, 0, 110, 512);

  // Arcuate Secondary Veins radiating cleanly from central midrib
  for (let i = 0; i < 11; i++) {
    const t = 0.08 + i * 0.078;
    const baseY = 512 * (1 - t);
    const tipY = Math.max(12, baseY - 115 * (1 - t * 0.35));
    const widthFactor = Math.sin(t * Math.PI) * 240 + 18;
    for (const side of [-1, 1]) {
      const endX = 256 + side * widthFactor;
      const ctrlX = 256 + side * widthFactor * 0.56;
      const ctrlY = baseY - (baseY - tipY) * 0.32;

      // Pale chartreuse secondary vein in albedo
      blCtx.strokeStyle = `rgba(176, 202, 116, ${0.42 - t * 0.14})`;
      blCtx.lineWidth = Math.max(1.4, 3.8 - t * 2.2);
      blCtx.lineCap = 'round';
      blCtx.beginPath();
      blCtx.moveTo(256, baseY);
      blCtx.quadraticCurveTo(ctrlX, ctrlY, endX, tipY);
      blCtx.stroke();

      // Subtle dark vein trough shadow beside secondary vein
      blCtx.strokeStyle = `rgba(38, 58, 28, ${0.22 - t * 0.08})`;
      blCtx.lineWidth = Math.max(1.2, 2.4 - t * 1.1);
      blCtx.beginPath();
      blCtx.moveTo(256, baseY + 2.5);
      blCtx.quadraticCurveTo(ctrlX, ctrlY + 2.5, endX, tipY + 2.5);
      blCtx.stroke();

      // Bump map ridge for vein relief
      blBCtx.strokeStyle = 'rgba(222, 222, 222, 0.72)';
      blBCtx.lineWidth = Math.max(1.6, 4.2 - t * 2.1);
      blBCtx.beginPath();
      blBCtx.moveTo(256, baseY);
      blBCtx.quadraticCurveTo(ctrlX, ctrlY, endX, tipY);
      blBCtx.stroke();

      // Higher roughness along fibrous vein
      blRCtx.strokeStyle = 'rgba(195, 195, 195, 0.55)';
      blRCtx.lineWidth = Math.max(2.0, 4.6 - t * 2.1);
      blRCtx.beginPath();
      blRCtx.moveTo(256, baseY);
      blRCtx.quadraticCurveTo(ctrlX, ctrlY, endX, tipY);
      blRCtx.stroke();

      // Fine tertiary veinlets branching from each secondary vein
      for (let sub = 0; sub < 3; sub++) {
        const st = 0.28 + sub * 0.24;
        const sx = 256 + side * widthFactor * st;
        const sy = baseY - (baseY - tipY) * st * 0.75;
        blCtx.strokeStyle = 'rgba(164, 190, 108, 0.18)';
        blCtx.lineWidth = 1.0;
        blCtx.beginPath();
        blCtx.moveTo(sx, sy);
        blCtx.lineTo(sx + side * 26, sy - 24);
        blCtx.stroke();

        blBCtx.strokeStyle = 'rgba(176, 176, 176, 0.38)';
        blBCtx.lineWidth = 1.0;
        blBCtx.beginPath();
        blBCtx.moveTo(sx, sy);
        blBCtx.lineTo(sx + side * 26, sy - 24);
        blBCtx.stroke();
      }
    }
  }

  // Prominent Tapered Central Midrib Vein (thick near base, fine at leaf tip)
  for (let seg = 0; seg < 24; seg++) {
    const t0 = seg / 24;
    const t1 = (seg + 1) / 24;
    const y0 = 512 * (1 - t0);
    const y1 = 512 * (1 - t1);
    const w = 10.5 * (1 - t0 * 0.84) + 1.4;

    blCtx.strokeStyle = 'rgba(186, 210, 124, 0.82)';
    blCtx.lineWidth = w;
    blCtx.lineCap = 'round';
    blCtx.beginPath();
    blCtx.moveTo(256, y0);
    blCtx.lineTo(256, y1);
    blCtx.stroke();

    blBCtx.strokeStyle = '#f2f2f2';
    blBCtx.lineWidth = w + 1.5;
    blBCtx.beginPath();
    blBCtx.moveTo(256, y0);
    blBCtx.lineTo(256, y1);
    blBCtx.stroke();

    blRCtx.strokeStyle = '#d4d4d4';
    blRCtx.lineWidth = w + 2.0;
    blRCtx.beginPath();
    blRCtx.moveTo(256, y0);
    blRCtx.lineTo(256, y1);
    blRCtx.stroke();
  }

  // --- 2. Coconut Palm Leaflet Texture (Longitudinal Parallel Veins + Sun-Kissed Tips) ---
  const { c: plC, ctx: plCtx } = makeCanvas(256, 256);
  const { c: plB, ctx: plBCtx } = makeCanvas(256, 256);
  const plGrad = plCtx.createLinearGradient(0, 256, 0, 0);
  plGrad.addColorStop(0, '#7c9652'); // Pale fibrous base near rachis
  plGrad.addColorStop(0.22, '#5c8240');
  plGrad.addColorStop(0.72, '#699047');
  plGrad.addColorStop(0.92, '#86a251'); // Sun-warmed leaflet tip
  plGrad.addColorStop(1.0, '#a3ab5b');
  plCtx.fillStyle = plGrad;
  plCtx.fillRect(0, 0, 256, 256);

  plBCtx.fillStyle = '#808080';
  plBCtx.fillRect(0, 0, 256, 256);

  // Fine parallel longitudinal palm striations
  for (let x = 6; x < 252; x += 6) {
    const distCenter = Math.abs(x - 128) / 128;
    plCtx.strokeStyle =
      x % 12 === 0
        ? `rgba(168, 192, 108, ${0.26 * (1 - distCenter * 0.4)})`
        : `rgba(42, 66, 28, ${0.22 * (1 - distCenter * 0.3)})`;
    plCtx.lineWidth = 1.4;
    plCtx.beginPath();
    plCtx.moveTo(x, 0);
    plCtx.lineTo(x, 256);
    plCtx.stroke();

    plBCtx.strokeStyle = x % 12 === 0 ? 'rgba(178,178,178,0.5)' : 'rgba(92,92,92,0.45)';
    plBCtx.lineWidth = 1.5;
    plBCtx.beginPath();
    plBCtx.moveTo(x, 0);
    plBCtx.lineTo(x, 256);
    plBCtx.stroke();
  }
  // Pronounced central keel midrib of palm leaflet
  plCtx.strokeStyle = 'rgba(198, 214, 134, 0.82)';
  plCtx.lineWidth = 7;
  plCtx.beginPath();
  plCtx.moveTo(128, 256);
  plCtx.lineTo(128, 0);
  plCtx.stroke();
  plBCtx.strokeStyle = '#f5f5f5';
  plBCtx.lineWidth = 9;
  plBCtx.beginPath();
  plBCtx.moveTo(128, 256);
  plBCtx.lineTo(128, 0);
  plBCtx.stroke();

  // --- 3. Ringed Coconut Palm Bark Texture (Pronounced Horizontal Leaf-Scar Annuli) ---
  const { c: pbC, ctx: pbCtx } = makeCanvas(512, 512);
  const { c: pbB, ctx: pbBCtx } = makeCanvas(512, 512);
  const rng2 = makeRng(8291);

  pbCtx.fillStyle = '#8b7a68';
  pbCtx.fillRect(0, 0, 512, 512);
  pbBCtx.fillStyle = '#808080';
  pbBCtx.fillRect(0, 0, 512, 512);

  // Subtle vertical fibrous bark cracks
  for (let i = 0; i < 480; i++) {
    const x = rng2() * 512;
    const y = rng2() * 512;
    const h = 18 + rng2() * 64;
    pbCtx.strokeStyle = i % 2 === 0 ? 'rgba(68, 56, 44, 0.24)' : 'rgba(172, 158, 140, 0.18)';
    pbCtx.lineWidth = 1 + rng2() * 2;
    pbCtx.beginPath();
    pbCtx.moveTo(x, y);
    pbCtx.lineTo(x + (rng2() - 0.5) * 4, y + h);
    pbCtx.stroke();
  }

  // Distinct coconut palm trunk rings (weathered organic leaf-scar annuli)
  const ringCount = 16;
  for (let r = 0; r < ringCount; r++) {
    const ry = (r / ringCount) * 512;
    const wobble = (rng2() - 0.5) * 6.5;
    // Soft weathered groove shadow under leaf scar
    pbCtx.strokeStyle = 'rgba(54, 42, 32, 0.42)';
    pbCtx.lineWidth = 4.6;
    pbCtx.beginPath();
    pbCtx.moveTo(0, ry + 5);
    pbCtx.bezierCurveTo(170, ry + 5 + wobble, 340, ry + 5 - wobble, 512, ry + 5);
    pbCtx.stroke();

    // Raised sun-bleached coastal ring lip
    pbCtx.strokeStyle = 'rgba(176, 164, 148, 0.44)';
    pbCtx.lineWidth = 3.6;
    pbCtx.beginPath();
    pbCtx.moveTo(0, ry);
    pbCtx.bezierCurveTo(170, ry + wobble, 340, ry - wobble, 512, ry);
    pbCtx.stroke();

    // Relief bump map ring (ridge + furrow)
    pbBCtx.strokeStyle = '#dcdcdc';
    pbBCtx.lineWidth = 6.2;
    pbBCtx.beginPath();
    pbBCtx.moveTo(0, ry);
    pbBCtx.bezierCurveTo(170, ry + wobble, 340, ry - wobble, 512, ry);
    pbBCtx.stroke();

    pbBCtx.strokeStyle = '#383838';
    pbBCtx.lineWidth = 4.2;
    pbBCtx.beginPath();
    pbBCtx.moveTo(0, ry + 5.5);
    pbBCtx.bezierCurveTo(170, ry + 5.5 + wobble, 340, ry + 5.5 - wobble, 512, ry + 5.5);
    pbBCtx.stroke();
  }

  // Over-layer fine weathered coastal grain & lichen flecks so rings blend organically into bark
  for (let i = 0; i < 320; i++) {
    const x = rng2() * 512;
    const y = rng2() * 512;
    const h = 10 + rng2() * 36;
    pbCtx.strokeStyle = i % 3 === 0 ? 'rgba(156, 146, 132, 0.22)' : 'rgba(64, 52, 40, 0.18)';
    pbCtx.lineWidth = 1.2 + rng2() * 1.8;
    pbCtx.beginPath();
    pbCtx.moveTo(x, y);
    pbCtx.lineTo(x + (rng2() - 0.5) * 3, y + h);
    pbCtx.stroke();
  }

  // --- 4. Tropical Hardwood Bark Texture (Deep Fissures + Subtle Moss/Lichen) ---
  const { c: hbC, ctx: hbCtx } = makeCanvas(512, 512);
  const { c: hbB, ctx: hbBCtx } = makeCanvas(512, 512);
  const rng3 = makeRng(9127);

  hbCtx.fillStyle = '#534131';
  hbCtx.fillRect(0, 0, 512, 512);
  hbBCtx.fillStyle = '#7e7e7e';
  hbBCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 240; i++) {
    const x = rng3() * 512;
    const y = rng3() * 512;
    const len = 45 + rng3() * 140;
    const dark = i % 3 !== 0;
    hbCtx.strokeStyle = dark ? 'rgba(32, 22, 15, 0.56)' : 'rgba(116, 98, 78, 0.34)';
    hbCtx.lineWidth = 2.5 + rng3() * 6.5;
    hbCtx.beginPath();
    hbCtx.moveTo(x, y);
    hbCtx.bezierCurveTo(
      x + (rng3() - 0.5) * 14,
      y + len * 0.35,
      x + (rng3() - 0.5) * 14,
      y + len * 0.7,
      x + (rng3() - 0.5) * 8,
      y + len,
    );
    hbCtx.stroke();

    hbBCtx.strokeStyle = dark ? 'rgba(32, 32, 32, 0.72)' : 'rgba(210, 210, 210, 0.58)';
    hbBCtx.lineWidth = 2.5 + rng3() * 6;
    hbBCtx.beginPath();
    hbBCtx.moveTo(x, y);
    hbBCtx.lineTo(x + (rng3() - 0.5) * 8, y + len);
    hbBCtx.stroke();
  }
  // Subtle tropical bark moss patches
  for (let i = 0; i < 36; i++) {
    const x = rng3() * 512;
    const y = rng3() * 512;
    const r = 10 + rng3() * 24;
    const mg = hbCtx.createRadialGradient(x, y, 2, x, y, r);
    mg.addColorStop(0, 'rgba(72, 98, 52, 0.32)');
    mg.addColorStop(1, 'rgba(72, 98, 52, 0)');
    hbCtx.fillStyle = mg;
    hbCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // --- 5. Natural Grass Blade Texture (Root-to-Tip Chlorophyll & Sun-Tip Gradient) ---
  const { c: grC, ctx: grCtx } = makeCanvas(128, 256);
  const grGrad = grCtx.createLinearGradient(0, 256, 0, 0);
  grGrad.addColorStop(0, '#365024'); // Shaded soil root AO
  grGrad.addColorStop(0.28, '#4e7330');
  grGrad.addColorStop(0.72, '#6d9440');
  grGrad.addColorStop(0.92, '#8eaa4f');
  grGrad.addColorStop(1.0, '#aba95c'); // Subtle sun-cured tip
  grCtx.fillStyle = grGrad;
  grCtx.fillRect(0, 0, 128, 256);
  // Central grass blade rib highlight
  grCtx.strokeStyle = 'rgba(182, 206, 118, 0.42)';
  grCtx.lineWidth = 6;
  grCtx.beginPath();
  grCtx.moveTo(64, 256);
  grCtx.lineTo(64, 0);
  grCtx.stroke();

  return {
    broadleafAlbedo: register(blC, true, 1, 1, true),
    broadleafBump: register(blB, false, 1, 1, true),
    broadleafRoughness: register(blR, false, 1, 1, true),
    palmLeafletAlbedo: register(plC, true, 1, 1, true),
    palmLeafletBump: register(plB, false, 1, 1, true),
    palmBarkAlbedo: register(pbC, true, 1, 3, false),
    palmBarkBump: register(pbB, false, 1, 3, false),
    hardwoodBarkAlbedo: register(hbC, true, 1, 2, false),
    hardwoodBarkBump: register(hbB, false, 1, 2, false),
    grassAlbedo: register(grC, true, 1, 1, true),
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
