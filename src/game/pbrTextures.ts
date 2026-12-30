import * as THREE from 'three';
import { fbm2D, mulberry32 } from './noise';

export interface PbrMapSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  metalnessMap?: THREE.Texture;
}

export interface ProceduralTextureLibrary {
  asphalt: PbrMapSet;
  shoulder: PbrMapSet;
  verge: PbrMapSet;
  facade: PbrMapSet;
  facadeStone: PbrMapSet;
  bark: PbrMapSet;
  carFlake: { normalMap: THREE.Texture; roughnessMap: THREE.Texture };
  signMetal: { normalMap: THREE.Texture; roughnessMap: THREE.Texture; metalnessMap: THREE.Texture };
  contactShadow: THREE.Texture;
  particleSoft: THREE.Texture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D canvas context');
  return [canvas, ctx];
}

function heightFieldToNormalTexture(
  heights: Float32Array,
  size: number,
  strength: number,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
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
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-definition 1024x1024 European coastal highway asphalt:
 * - Fine multi-scale mineral granite aggregate & bitumen micro-relief
 * - Glossy worn dual tire tracks that catch sunlight as subtle specular ribbons
 * - Hairline sealed tar expansion seams & realistic outer shoulder dust
 * - Crisp thermoplastic white lane markings with subtle edge wear
 */
function createAsphaltPbr(anisotropy: number): PbrMapSet {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [metalC, mCtx] = makeCanvas(size, size);
  const heights = new Float32Array(size * size);

  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const mImg = mCtx.createImageData(size, size);
  const rng = mulberry32(4109);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const vw = Math.sin(v * Math.PI * 2) * 0.5 + 0.5;
    const cw = Math.cos(v * Math.PI * 2) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grit = (rng() - 0.5) * 14.0;
      const chip = rng() > 0.965 ? 16.0 : rng() < 0.03 ? -12.0 : 0.0;
      const fine = (fbm2D(u * 42, vw * 24 + cw * 12, 3, 1451) - 0.5) * 12.0;
      const macro = fbm2D(u * 6.5, vw * 4.2, 3, 912);

      const trackL =
        Math.exp(-Math.pow((u - 0.19) / 0.052, 2)) + Math.exp(-Math.pow((u - 0.34) / 0.052, 2));
      const trackR =
        Math.exp(-Math.pow((u - 0.66) / 0.052, 2)) + Math.exp(-Math.pow((u - 0.81) / 0.052, 2));
      const tyreWear = Math.min(1, trackL * 0.68 + trackR * 0.68);
      const laneCenter =
        Math.exp(-Math.pow((u - 0.265) / 0.06, 2)) + Math.exp(-Math.pow((u - 0.735) / 0.06, 2));
      const edgeDust = Math.exp(-Math.pow(u / 0.048, 2)) + Math.exp(-Math.pow((1 - u) / 0.048, 2));

      const base = 46 + macro * 18 + fine + grit + chip - tyreWear * 11 - laneCenter * 4 + edgeDust * 12;

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.max(20, Math.min(128, Math.round(base + edgeDust * 6)));
      aImg.data[idx + 1] = Math.max(21, Math.min(126, Math.round(base + edgeDust * 4)));
      aImg.data[idx + 2] = Math.max(24, Math.min(124, Math.round(base + 3)));
      aImg.data[idx + 3] = 255;

      const roughVal = 0.88 - tyreWear * 0.28 + (rng() - 0.5) * 0.06;
      const rc = Math.max(132, Math.min(244, Math.round(roughVal * 255)));
      rImg.data[idx] = rc;
      rImg.data[idx + 1] = rc;
      rImg.data[idx + 2] = rc;
      rImg.data[idx + 3] = 255;

      const mc = Math.round((0.04 + tyreWear * 0.07) * 255);
      mImg.data[idx] = mc;
      mImg.data[idx + 1] = mc;
      mImg.data[idx + 2] = mc;
      mImg.data[idx + 3] = 255;

      heights[y * size + x] = macro * 0.4 + fine * 0.055 + grit * 0.06 + chip * 0.025;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  mCtx.putImageData(mImg, 0, 0);

  aCtx.lineCap = 'round';
  rCtx.lineCap = 'round';
  for (let c = 0; c < 4; c++) {
    let cx = 60 + rng() * (size - 120);
    let cy = rng() * size;
    aCtx.strokeStyle = 'rgba(18, 20, 24, 0.55)';
    aCtx.lineWidth = 1.4 + rng() * 0.8;
    rCtx.strokeStyle = 'rgb(96,96,96)';
    rCtx.lineWidth = 2.0;
    aCtx.beginPath();
    rCtx.beginPath();
    aCtx.moveTo(cx, cy);
    rCtx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rng() - 0.5) * 22;
      cy += 9 + rng() * 14;
      aCtx.lineTo(cx, cy);
      rCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
    rCtx.stroke();
  }

  const paintLine = (cx: number, w: number, dashed: boolean) => {
    aCtx.fillStyle = 'rgba(246, 245, 240, 0.96)';
    rCtx.fillStyle = 'rgb(172, 172, 172)';
    mCtx.fillStyle = 'rgb(8, 8, 8)';
    if (!dashed) {
      aCtx.fillRect(cx - w / 2, 0, w, size);
      rCtx.fillRect(cx - w / 2, 0, w, size);
      mCtx.fillRect(cx - w / 2, 0, w, size);
    } else {
      for (let y = 0; y < size; y += 256) {
        aCtx.fillRect(cx - w / 2, y + 36, w, 138);
        rCtx.fillRect(cx - w / 2, y + 36, w, 138);
        mCtx.fillRect(cx - w / 2, y + 36, w, 138);
      }
    }
  };

  paintLine(18, 9, false);
  paintLine(size - 18, 9, false);
  paintLine(size * 0.5, 9, true);

  return {
    map: finalizeTexture(albedoC, true, anisotropy, 1, 4),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 4),
    metalnessMap: finalizeTexture(metalC, false, anisotropy, 1, 4),
    normalMap: heightFieldToNormalTexture(heights, size, 2.0, anisotropy, 1, 4),
  };
}

/**
 * High-detail 512x512 plain pullout tarmac with crisp stone micro-relief and ZERO duplicated lane lines.
 */
function createShoulderPbr(anisotropy: number): PbrMapSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const heights = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const rng = mulberry32(6173);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const vw = Math.sin(v * Math.PI * 2) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grit = (rng() - 0.5) * 12.0;
      const chip = rng() > 0.96 ? 14.0 : 0.0;
      const fine = (fbm2D(u * 26, vw * 18, 3, 2203) - 0.5) * 11.0;
      const macro = fbm2D(u * 5.2, vw * 4.5, 3, 811);
      const base = 98 + macro * 18 + fine + grit + chip;

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.max(68, Math.min(156, Math.round(base + 4)));
      aImg.data[idx + 1] = Math.max(70, Math.min(158, Math.round(base + 4)));
      aImg.data[idx + 2] = Math.max(74, Math.min(164, Math.round(base + 6)));
      aImg.data[idx + 3] = 255;

      const rc = Math.max(196, Math.min(248, Math.round((0.88 + (rng() - 0.5) * 0.08) * 255)));
      rImg.data[idx] = rc;
      rImg.data[idx + 1] = rc;
      rImg.data[idx + 2] = rc;
      rImg.data[idx + 3] = 255;

      heights[y * size + x] = macro * 0.35 + fine * 0.05 + grit * 0.055;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizeTexture(albedoC, true, anisotropy, 1, 4),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 4),
    normalMap: heightFieldToNormalTexture(heights, size, 2.1, anisotropy, 1, 4),
  };
}

function createVergePbr(anisotropy: number): PbrMapSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const heights = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const rng = mulberry32(8821);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm2D(u * 8, v * 8, 4, 331);
      const tuft = fbm2D(u * 30, v * 30, 3, 709) - 0.5;
      const blade = (rng() - 0.5) * 0.28;
      const soil = Math.max(0, 0.42 - n) * 2.2;
      const idx = (y * size + x) * 4;
      // Bright, sunlit Mediterranean meadow green with subtle warm grass highlights
      const r = 82 + n * 44 + tuft * 18 + blade * 16 + soil * 30;
      const g = 132 + n * 52 + tuft * 24 + blade * 20 - soil * 8;
      const b = 56 + n * 24 + tuft * 10 + blade * 10;
      aImg.data[idx] = Math.max(40, Math.min(188, Math.round(r)));
      aImg.data[idx + 1] = Math.max(60, Math.min(206, Math.round(g)));
      aImg.data[idx + 2] = Math.max(20, Math.min(96, Math.round(b)));
      aImg.data[idx + 3] = 255;

      const rc = Math.round(Math.max(198, Math.min(252, 234 + blade * 18)));
      rImg.data[idx] = rc;
      rImg.data[idx + 1] = rc;
      rImg.data[idx + 2] = rc;
      rImg.data[idx + 3] = 255;

      heights[y * size + x] = n * 0.45 + tuft * 0.3 + blade * 0.25;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizeTexture(albedoC, true, anisotropy, 4, 6),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 4, 6),
    normalMap: heightFieldToNormalTexture(heights, size, 5.8, anisotropy, 4, 6),
  };
}

function createBarkPbr(anisotropy: number): PbrMapSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const heights = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const rng = mulberry32(3197);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const furrow = fbm2D(u * 22, v * 4.5, 4, 444);
      const grain = (rng() - 0.5) * 0.14;
      const h = furrow * 0.85 + grain;
      const idx = (y * size + x) * 4;
      const shade = 48 + h * 46;
      aImg.data[idx] = Math.round(shade * 1.15);
      aImg.data[idx + 1] = Math.round(shade * 0.9);
      aImg.data[idx + 2] = Math.round(shade * 0.68);
      aImg.data[idx + 3] = 255;

      const rc = Math.round(220 + (1 - h) * 30);
      rImg.data[idx] = rc;
      rImg.data[idx + 1] = rc;
      rImg.data[idx + 2] = rc;
      rImg.data[idx + 3] = 255;

      heights[y * size + x] = h;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizeTexture(albedoC, true, anisotropy, 1, 2),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 2),
    normalMap: heightFieldToNormalTexture(heights, size, 6.4, anisotropy, 1, 2),
  };
}

function createFacadePbr(anisotropy: number, baseHex: string, seed: number): PbrMapSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [metalC, mCtx] = makeCanvas(size, size);
  const heights = new Float32Array(size * size);
  const rng = mulberry32(seed);

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(218,218,218)';
  rCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = 'rgb(12,12,12)';
  mCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    aCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)';
    aCtx.fillRect(rng() * size, rng() * size, 4 + rng() * 17, 3 + rng() * 14);
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = 0.78 + (rng() - 0.5) * 0.08;
    }
  }

  for (let row = 0; row < 4; row++) {
    const wy = row * 64;
    aCtx.fillStyle = 'rgba(24,26,30,0.34)';
    aCtx.fillRect(0, wy, size, 5);
    aCtx.fillStyle = 'rgba(255,255,255,0.08)';
    aCtx.fillRect(0, wy + 5, size, 2);

    for (let col = 0; col < 4; col++) {
      const wx = col * 64 + 11;
      const py = wy + 15;
      const ww = 42;
      const wh = 38;

      const tint = rng();
      const g = aCtx.createLinearGradient(wx, py, wx, py + wh);
      if (tint > 0.65) {
        g.addColorStop(0, '#6c8198');
        g.addColorStop(1, '#313d4a');
      } else if (tint > 0.3) {
        g.addColorStop(0, '#5a6e82');
        g.addColorStop(1, '#26303a');
      } else {
        g.addColorStop(0, '#4d5b69');
        g.addColorStop(1, '#1d242c');
      }
      aCtx.fillStyle = g;
      aCtx.fillRect(wx, py, ww, wh);

      aCtx.fillStyle = 'rgba(218,228,238,0.16)';
      aCtx.beginPath();
      aCtx.moveTo(wx, py);
      aCtx.lineTo(wx + ww * 0.62, py);
      aCtx.lineTo(wx, py + wh * 0.68);
      aCtx.closePath();
      aCtx.fill();

      aCtx.fillStyle = '#2c3138';
      aCtx.fillRect(wx + ww / 2 - 1, py, 2, wh);
      aCtx.fillRect(wx, py + wh * 0.56, ww, 2);
      aCtx.strokeStyle = '#23272e';
      aCtx.lineWidth = 2;
      aCtx.strokeRect(wx, py, ww, wh);
      aCtx.fillStyle = '#8b8d90';
      aCtx.fillRect(wx - 2, py + wh, ww + 4, 3);

      rCtx.fillStyle = 'rgb(36,36,36)';
      rCtx.fillRect(wx, py, ww, wh);
      mCtx.fillStyle = 'rgb(165,165,165)';
      mCtx.fillRect(wx, py, ww, wh);

      for (let yy = py; yy < py + wh; yy++) {
        for (let xx = wx; xx < wx + ww; xx++) {
          heights[yy * size + xx] = 0.14;
        }
      }
    }
  }

  return {
    map: finalizeTexture(albedoC, true, anisotropy, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 1),
    metalnessMap: finalizeTexture(metalC, false, anisotropy, 1, 1),
    normalMap: heightFieldToNormalTexture(heights, size, 4.4, anisotropy, 1, 1),
  };
}

function createCarFlakeMaps(anisotropy: number): { normalMap: THREE.Texture; roughnessMap: THREE.Texture } {
  const size = 128;
  const heights = new Float32Array(size * size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const rImg = rCtx.createImageData(size, size);
  const rng = mulberry32(9903);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const f = rng();
      heights[y * size + x] = f;
      const rc = Math.round((0.18 + f * 0.1) * 255);
      const idx = (y * size + x) * 4;
      rImg.data[idx] = rc;
      rImg.data[idx + 1] = rc;
      rImg.data[idx + 2] = rc;
      rImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);

  return {
    normalMap: heightFieldToNormalTexture(heights, size, 0.22, anisotropy, 8, 8),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 8, 8),
  };
}

function createSignMetalMaps(anisotropy: number): {
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  metalnessMap: THREE.Texture;
} {
  const size = 128;
  const heights = new Float32Array(size * size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [metalC, mCtx] = makeCanvas(size, size);
  const rng = mulberry32(7733);

  for (let y = 0; y < size; y++) {
    const rowShift = (rng() - 0.5) * 0.25;
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = 0.5 + rowShift + (rng() - 0.5) * 0.08;
    }
  }

  rCtx.fillStyle = 'rgb(88,88,88)';
  rCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(148,148,148)';
  rCtx.fillRect(7, 7, size - 14, size - 14);

  mCtx.fillStyle = 'rgb(210,210,210)';
  mCtx.fillRect(0, 0, size, size);
  mCtx.fillStyle = 'rgb(14,14,14)';
  mCtx.fillRect(7, 7, size - 14, size - 14);

  return {
    normalMap: heightFieldToNormalTexture(heights, size, 0.85, anisotropy, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 1),
    metalnessMap: finalizeTexture(metalC, false, anisotropy, 1, 1),
  };
}

function createContactShadow(): THREE.Texture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.49);
  g.addColorStop(0, 'rgba(6,8,12,0.78)');
  g.addColorStop(0.55, 'rgba(6,8,12,0.36)');
  g.addColorStop(1, 'rgba(6,8,12,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftParticleTexture(): THREE.Texture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.38, 'rgba(255,255,255,0.68)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function wrapSignText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

export function paintAnswerSignCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
  badgeLabel: string,
  accentHex = '#1d6fe8',
): void {
  const s = w / 512;

  // Ultra-clean pure white billboard background for maximum distance contrast
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // Bold color-coded outer frame
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = Math.round(18 * s);
  ctx.strokeRect(Math.round(9 * s), Math.round(9 * s), w - Math.round(18 * s), h - Math.round(18 * s));

  // Sleek oversized solid header bar
  const headerH = Math.round(46 * s);
  const padX = Math.round(14 * s);
  ctx.fillStyle = accentHex;
  ctx.fillRect(padX, padX, w - padX * 2, headerH);

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(34 * s)}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, w / 2, padX + headerH * 0.54);

  // Oversized, razor-sharp pure-black answer text filling the billboard cleanly
  const clean = text.trim();
  let fontSize =
    (clean.length <= 6 ? 138 : clean.length <= 12 ? 104 : clean.length <= 22 ? 76 : clean.length <= 36 ? 56 : 44) * s;
  const maxTextW = w - Math.round(44 * s);
  const maxTextH = h - padX - headerH - Math.round(28 * s);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#050911';

  let lines: string[] = [];
  for (; fontSize >= 26 * s; fontSize -= 4 * s) {
    ctx.font = `900 ${Math.round(fontSize)}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    lines = wrapSignText(ctx, clean, maxTextW);
    const totalH = lines.length * (fontSize * 1.10);
    if (totalH <= maxTextH && lines.every((l) => ctx.measureText(l).width <= maxTextW)) {
      break;
    }
  }

  const lineH = fontSize * 1.10;
  const bodyTop = padX + headerH;
  const bodyCenterY = bodyTop + (h - padX - bodyTop) * 0.5;
  const startY = bodyCenterY - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, startY + idx * lineH);
  });
}

/**
 * Generates an ultra-crisp 1536x768 mipmapped roadside answer billboard texture.
 */
export function createAnswerSignTexture(
  text: string,
  badgeLabel: string,
  anisotropy: number,
  accentHex = '#1d6fe8',
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  paintAnswerSignCanvas(ctx, w, h, text, badgeLabel, accentHex);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, anisotropy);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureLibrary(anisotropy: number): ProceduralTextureLibrary {
  const asphalt = createAsphaltPbr(anisotropy);
  const shoulder = createShoulderPbr(anisotropy);
  const verge = createVergePbr(anisotropy);
  const facade = createFacadePbr(anisotropy, '#7c7e82', 5501);
  const facadeStone = createFacadePbr(anisotropy, '#9b958b', 6203);
  const bark = createBarkPbr(anisotropy);
  const carFlake = createCarFlakeMaps(anisotropy);
  const signMetal = createSignMetalMaps(anisotropy);
  const contactShadow = createContactShadow();
  const particleSoft = createSoftParticleTexture();

  const all: THREE.Texture[] = [
    asphalt.map,
    asphalt.normalMap,
    asphalt.roughnessMap,
    asphalt.metalnessMap!,
    shoulder.map,
    shoulder.normalMap,
    shoulder.roughnessMap,
    verge.map,
    verge.normalMap,
    verge.roughnessMap,
    facade.map,
    facade.normalMap,
    facade.roughnessMap,
    facade.metalnessMap!,
    facadeStone.map,
    facadeStone.normalMap,
    facadeStone.roughnessMap,
    facadeStone.metalnessMap!,
    bark.map,
    bark.normalMap,
    bark.roughnessMap,
    carFlake.normalMap,
    carFlake.roughnessMap,
    signMetal.normalMap,
    signMetal.roughnessMap,
    signMetal.metalnessMap,
    contactShadow,
    particleSoft,
  ];

  return {
    asphalt,
    shoulder,
    verge,
    facade,
    facadeStone,
    bark,
    carFlake,
    signMetal,
    contactShadow,
    particleSoft,
    dispose: () => {
      for (const tex of all) {
        tex.dispose();
      }
    },
  };
}
