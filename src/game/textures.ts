import * as THREE from 'three';

export interface TextureBundle {
  woodAlbedo: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  roofAlbedo: THREE.CanvasTexture;
  roofBump: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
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

  // 1. Warm Cedar Wood Planks (Albedo + Bump)
  const [woodC, woodCtx] = makeCanvas(512, 512);
  const [woodBC, woodBCtx] = makeCanvas(512, 512);
  woodCtx.fillStyle = '#8b5e3b';
  woodCtx.fillRect(0, 0, 512, 512);
  woodBCtx.fillStyle = '#808080';
  woodBCtx.fillRect(0, 0, 512, 512);

  const plankCount = 8;
  const plankH = 512 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const tone = ((p * 37) % 19) - 9;
    woodCtx.fillStyle = `rgb(${138 + tone}, ${93 + Math.round(tone * 0.7)}, ${58 + Math.round(tone * 0.5)})`;
    woodCtx.fillRect(0, y0, 512, plankH - 2);

    // Fine wood grain fibers
    for (let i = 0; i < 65; i++) {
      const gy = y0 + (i / 65) * (plankH - 3);
      const alpha = 0.06 + ((i * 17 + p * 11) % 10) * 0.012;
      woodCtx.strokeStyle = i % 2 === 0 ? `rgba(52, 30, 14, ${alpha})` : `rgba(198, 152, 102, ${alpha * 0.8})`;
      woodCtx.lineWidth = 1 + (i % 2);
      woodCtx.beginPath();
      woodCtx.moveTo(0, gy);
      for (let x = 0; x <= 512; x += 32) {
        const wave = Math.sin(x * 0.025 + p * 1.9 + i * 0.3) * 2.2;
        woodCtx.lineTo(x, gy + wave);
      }
      woodCtx.stroke();

      woodBCtx.strokeStyle = i % 2 === 0 ? 'rgba(95,95,95,0.28)' : 'rgba(165,165,165,0.25)';
      woodBCtx.lineWidth = 1;
      woodBCtx.beginPath();
      woodBCtx.moveTo(0, gy);
      woodBCtx.lineTo(512, gy);
      woodBCtx.stroke();
    }

    // Plank dark seam
    woodCtx.fillStyle = 'rgba(34, 19, 10, 0.78)';
    woodCtx.fillRect(0, y0 + plankH - 2.5, 512, 2.5);
    woodBCtx.fillStyle = '#242424';
    woodBCtx.fillRect(0, y0 + plankH - 3, 512, 3);

    // Subtle knot
    const kx = ((p * 173 + 91) % 420) + 46;
    const ky = y0 + plankH * 0.5;
    woodCtx.fillStyle = 'rgba(62, 36, 18, 0.45)';
    woodCtx.beginPath();
    woodCtx.ellipse(kx, ky, 9, 4, 0.1, 0, Math.PI * 2);
    woodCtx.fill();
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

  // 4. Sand & Natural Terrain Micro-Relief Bump Map
  const [terBC, terBCtx] = makeCanvas(256, 256);
  const imgData = terBCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const ripple = Math.sin(y * 0.25 + Math.sin(x * 0.12) * 1.4) * 24;
      const grain = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const val = Math.max(0, Math.min(255, Math.round(128 + ripple + (grain - 0.5) * 48)));
      imgData.data[idx] = val;
      imgData.data[idx + 1] = val;
      imgData.data[idx + 2] = val;
      imgData.data[idx + 3] = 255;
    }
  }
  terBCtx.putImageData(imgData, 0, 0);
  const terrainBump = configureTexture(terBC, false, maxAniso, 28, 28);
  all.push(terrainBump);

  // 5. Volcanic Rock Micro-Relief Bump
  const [rockBC, rockBCtx] = makeCanvas(256, 256);
  rockBCtx.fillStyle = '#808080';
  rockBCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 600; i++) {
    const x = (i * 97) % 256;
    const y = (i * 53) % 256;
    const r = 3 + (i % 11);
    const shade = i % 2 === 0 ? 175 : 75;
    rockBCtx.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
    rockBCtx.beginPath();
    rockBCtx.arc(x, y, r, 0, Math.PI * 2);
    rockBCtx.fill();
  }
  const rockBump = configureTexture(rockBC, false, maxAniso, 3, 3);
  all.push(rockBump);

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
    rockBump,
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
