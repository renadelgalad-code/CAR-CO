/**
 * Deterministic PRNG and smooth 1D/2D value noise + FBM for procedural world generation.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function noise1D(x: number, seed = 1337): number {
  const xi = Math.floor(x);
  const xf = x - xi;
  const u = fade(xf);
  return lerp(hash2(xi, 0, seed), hash2(xi + 1, 0, seed), u);
}

export function noise2D(x: number, z: number, seed = 1337): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = fade(xf);
  const v = fade(zf);

  const aa = hash2(xi, zi, seed);
  const ba = hash2(xi + 1, zi, seed);
  const ab = hash2(xi, zi + 1, seed);
  const bb = hash2(xi + 1, zi + 1, seed);

  return lerp(lerp(aa, ba, u), lerp(ab, bb, u), v);
}

export function fbm2D(x: number, z: number, octaves = 4, seed = 1337): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    value += amplitude * noise2D(x * frequency, z * frequency, seed + i * 97);
    norm += amplitude;
    frequency *= 2.02;
    amplitude *= 0.5;
  }

  return value / norm;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
