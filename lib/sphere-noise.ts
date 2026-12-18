import { clamp, type Point3D, type SphereViewId } from './sphere-math';
import { computeCrc32 } from './zip-archive';

export type SphereNoisePresetId =
  | 'none'
  | 'leopard'
  | 'zebra'
  | 'giraffe'
  | 'dalmatian'
  | 'perlin'
  | 'simplex'
  | 'worley'
  | 'turing'
  | 'gyroid'
  | 'marble';

export type SphereNoiseColorMode = 'color' | 'mono';

export interface SphereNoiseConfig {
  preset: SphereNoisePresetId;
  scale: number;
  contrast: number;
  seed: number;
  colorMode: SphereNoiseColorMode;
  invert: boolean;
}

export const DEFAULT_SPHERE_NOISE_CONFIG: SphereNoiseConfig = {
  preset: 'none',
  scale: 1,
  contrast: 1,
  seed: 7,
  colorMode: 'color',
  invert: false,
};

export interface SphereNoisePresetMeta {
  id: SphereNoisePresetId;
  label: string;
  category: 'off' | 'animal' | 'math';
  subtitle: string;
  swatchBg: string;
}

export const SPHERE_NOISE_PRESETS: readonly SphereNoisePresetMeta[] = [
  {
    id: 'none',
    label: 'Solid White',
    category: 'off',
    subtitle: 'Clean sphere surface',
    swatchBg: '#FFFFFF',
  },
  {
    id: 'leopard',
    label: 'Leopard',
    category: 'animal',
    subtitle: 'Broken Worley rosettes',
    swatchBg: '#E7C482',
  },
  {
    id: 'zebra',
    label: 'Zebra',
    category: 'animal',
    subtitle: 'Turbulent warped stripes',
    swatchBg: '#171717',
  },
  {
    id: 'giraffe',
    label: 'Giraffe',
    category: 'animal',
    subtitle: 'Voronoi F2−F1 plates',
    swatchBg: '#944D23',
  },
  {
    id: 'dalmatian',
    label: 'Dalmatian',
    category: 'animal',
    subtitle: 'Organic ink spots',
    swatchBg: '#F4F4F5',
  },
  {
    id: 'perlin',
    label: 'Perlin FBM',
    category: 'math',
    subtitle: '4-octave 3D gradient',
    swatchBg: '#64748B',
  },
  {
    id: 'simplex',
    label: 'Simplex Ridged',
    category: 'math',
    subtitle: 'Multifractal ridges',
    swatchBg: '#334155',
  },
  {
    id: 'worley',
    label: 'Worley Cellular',
    category: 'math',
    subtitle: '3D Voronoi F1 cells',
    swatchBg: '#52525B',
  },
  {
    id: 'turing',
    label: 'Turing',
    category: 'math',
    subtitle: 'Isotropic wave labyrinth',
    swatchBg: '#27272A',
  },
  {
    id: 'gyroid',
    label: 'Gyroid',
    category: 'math',
    subtitle: 'Triply periodic minimal',
    swatchBg: '#3F3F46',
  },
  {
    id: 'marble',
    label: 'Marble Veins',
    category: 'math',
    subtitle: 'Turbulent sine bands',
    swatchBg: '#CBD5E1',
  },
];

// ---------------------------------------------------------------------------
// Deterministic 3D Hash, Perlin Gradient, Simplex, & Worley Noise Primitives
// ---------------------------------------------------------------------------

function hashUint3(ix: number, iy: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393);
  h = (h + Math.imul(iy | 0, 668265263)) | 0;
  h = (h + Math.imul(iz | 0, 2147483647)) | 0;
  h = (h + Math.imul(seed | 0, 1597334677)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function hashFloat3(ix: number, iy: number, iz: number, seed: number): number {
  return hashUint3(ix, iy, iz, seed) / 4294967296;
}

const GRAD3: readonly [number, number, number][] = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
];

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function gradDot(
  ix: number,
  iy: number,
  iz: number,
  dx: number,
  dy: number,
  dz: number,
  seed: number,
): number {
  const g = GRAD3[hashUint3(ix, iy, iz, seed) % 12];
  return g[0] * dx + g[1] * dy + g[2] * dz;
}

/** Classical Ken Perlin 3D quintic gradient noise in [-1, 1]. */
export function perlin3D(
  x: number,
  y: number,
  z: number,
  seed: number,
): number {
  const X = Math.floor(x);
  const Y = Math.floor(y);
  const Z = Math.floor(z);
  const xf = x - X;
  const yf = y - Y;
  const zf = z - Z;

  const u = fade(xf);
  const v = fade(yf);
  const w = fade(zf);

  const n000 = gradDot(X, Y, Z, xf, yf, zf, seed);
  const n100 = gradDot(X + 1, Y, Z, xf - 1, yf, zf, seed);
  const n010 = gradDot(X, Y + 1, Z, xf, yf - 1, zf, seed);
  const n110 = gradDot(X + 1, Y + 1, Z, xf - 1, yf - 1, zf, seed);
  const n001 = gradDot(X, Y, Z + 1, xf, yf, zf - 1, seed);
  const n101 = gradDot(X + 1, Y, Z + 1, xf - 1, yf, zf - 1, seed);
  const n011 = gradDot(X, Y + 1, Z + 1, xf, yf - 1, zf - 1, seed);
  const n111 = gradDot(X + 1, Y + 1, Z + 1, xf - 1, yf - 1, zf - 1, seed);

  const nx00 = lerp(n000, n100, u);
  const nx10 = lerp(n010, n110, u);
  const nx01 = lerp(n001, n101, u);
  const nx11 = lerp(n011, n111, u);

  return clamp(lerp(lerp(nx00, nx10, v), lerp(nx01, nx11, v), w) * 1.15, -1, 1);
}

const F3 = 1 / 3;
const G3 = 1 / 6;

/** Fast 3D Simplex noise in [-1, 1] with zero axis-aligned artifacts. */
export function simplex3D(
  xin: number,
  yin: number,
  zin: number,
  seed: number,
): number {
  const s = (xin + yin + zin) * F3;
  const i = Math.floor(xin + s);
  const j = Math.floor(yin + s);
  const k = Math.floor(zin + s);
  const t = (i + j + k) * G3;
  const X0 = i - t;
  const Y0 = j - t;
  const Z0 = k - t;
  const x0 = xin - X0;
  const y0 = yin - Y0;
  const z0 = zin - Z0;

  let i1 = 0;
  let j1 = 0;
  let k1 = 0;
  let i2 = 0;
  let j2 = 0;
  let k2 = 0;
  if (x0 >= y0) {
    if (y0 >= z0) {
      i1 = 1;
      i2 = 1;
      j2 = 1;
    } else if (x0 >= z0) {
      i1 = 1;
      i2 = 1;
      k2 = 1;
    } else {
      k1 = 1;
      i2 = 1;
      k2 = 1;
    }
  } else {
    if (y0 < z0) {
      k1 = 1;
      j2 = 1;
      k2 = 1;
    } else if (x0 < z0) {
      j1 = 1;
      j2 = 1;
      k2 = 1;
    } else {
      j1 = 1;
      i2 = 1;
      j2 = 1;
    }
  }

  const x1 = x0 - i1 + G3;
  const y1 = y0 - j1 + G3;
  const z1 = z0 - k1 + G3;
  const x2 = x0 - i2 + 2 * G3;
  const y2 = y0 - j2 + 2 * G3;
  const z2 = z0 - k2 + 2 * G3;
  const x3 = x0 - 1 + 3 * G3;
  const y3 = y0 - 1 + 3 * G3;
  const z3 = z0 - 1 + 3 * G3;

  let n = 0;
  let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
  if (t0 > 0) {
    t0 *= t0;
    n += t0 * t0 * gradDot(i, j, k, x0, y0, z0, seed);
  }
  let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
  if (t1 > 0) {
    t1 *= t1;
    n += t1 * t1 * gradDot(i + i1, j + j1, k + k1, x1, y1, z1, seed);
  }
  let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
  if (t2 > 0) {
    t2 *= t2;
    n += t2 * t2 * gradDot(i + i2, j + j2, k + k2, x2, y2, z2, seed);
  }
  let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
  if (t3 > 0) {
    t3 *= t3;
    n += t3 * t3 * gradDot(i + 1, j + 1, k + 1, x3, y3, z3, seed);
  }

  return clamp(32 * n, -1, 1);
}

function fbmSimplex3D(
  x: number,
  y: number,
  z: number,
  seed: number,
  octaves = 4,
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * simplex3D(x * freq, y * freq, z * freq, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

function fbmPerlin3D(
  x: number,
  y: number,
  z: number,
  seed: number,
  octaves = 4,
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * perlin3D(x * freq, y * freq, z * freq, seed + o * 19);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function worley3D(
  x: number,
  y: number,
  z: number,
  seed: number,
  jitter = 0.9,
): { f1: number; f2: number; cellRand: number } {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;

  let d1 = 999;
  let d2 = 999;
  let closestHash = 0;
  const offset = (1 - jitter) * 0.5;

  for (let dz = -1; dz <= 1; dz++) {
    const cz = zi + dz;
    for (let dy = -1; dy <= 1; dy++) {
      const cy = yi + dy;
      for (let dx = -1; dx <= 1; dx++) {
        const cx = xi + dx;
        const h = hashUint3(cx, cy, cz, seed);
        const rx = ((h & 0xff) / 255) * jitter + offset;
        const ry = (((h >>> 8) & 0xff) / 255) * jitter + offset;
        const rz = (((h >>> 16) & 0xff) / 255) * jitter + offset;
        const vx = dx + rx - xf;
        const vy = dy + ry - yf;
        const vz = dz + rz - zf;
        const distSq = vx * vx + vy * vy + vz * vz;
        if (distSq < d1) {
          d2 = d1;
          d1 = distSq;
          closestHash = ((h >>> 24) & 0xff) / 255;
        } else if (distSq < d2) {
          d2 = distSq;
        }
      }
    }
  }

  return {
    f1: Math.sqrt(d1),
    f2: Math.sqrt(d2),
    cellRand: closestHash,
  };
}

// 9 isotropic Fibonacci sphere wave directions for Turing pattern
const TURING_DIRS: readonly [number, number, number][] = (() => {
  const dirs: [number, number, number][] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const count = 9;
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    dirs.push([Math.cos(theta) * r, y, Math.sin(theta) * r]);
  }
  return dirs;
})();

function mixRgb(
  c0: readonly [number, number, number],
  c1: readonly [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * k),
    Math.round(c0[1] + (c1[1] - c0[1]) * k),
    Math.round(c0[2] + (c1[2] - c0[2]) * k),
  ];
}

function applyContrast(val: number, contrast: number): number {
  return clamp((val - 0.5) * contrast + 0.5, 0, 1);
}

/**
 * Evaluates a seamlessly repeating 3D noise/skin pattern at unit sphere point (nx, ny, nz).
 * Guaranteed 100% continuous over S^2 with zero polar pinching or +/-180 deg seams.
 */
export function evaluateSphereNoiseRgb(
  nx: number,
  ny: number,
  nz: number,
  config: SphereNoiseConfig,
): [number, number, number] {
  if (config.preset === 'none') {
    return [255, 255, 255];
  }

  const scale = clamp(config.scale, 0.4, 3);
  const contrast = clamp(config.contrast, 0.5, 2.2);
  const seed = Math.round(config.seed);
  const isMono = config.colorMode === 'mono';

  // Deterministic coordinate offset so changing seed yields completely new patterns
  const ox = (hashFloat3(seed, 11, 23, 97) - 0.5) * 19.7;
  const oy = (hashFloat3(31, seed, 43, 97) - 0.5) * 19.7;
  const oz = (hashFloat3(53, 61, seed, 97) - 0.5) * 19.7;
  const px = nx + ox * 0.08;
  const py = ny + oy * 0.08;
  const pz = nz + oz * 0.08;

  const invertIfNeeded = (rgb: [number, number, number]): [number, number, number] =>
    config.invert
      ? [255 - rgb[0], 255 - rgb[1], 255 - rgb[2]]
      : rgb;

  switch (config.preset) {
    case 'leopard': {
      const f = 4.2 * scale;
      const wx = px * f + simplex3D(px * 2.5 * scale, py * 2.5 * scale, pz * 2.5 * scale, seed + 5) * 0.45;
      const wy = py * f + simplex3D(px * 2.5 * scale + 7.1, py * 2.5 * scale, pz * 2.5 * scale, seed + 13) * 0.45;
      const wz = pz * f + simplex3D(px * 2.5 * scale, py * 2.5 * scale + 9.3, pz * 2.5 * scale, seed + 29) * 0.45;

      const cell = worley3D(wx, wy, wz, seed, 0.88);
      const smallSpots = worley3D(px * 7.8 * scale + 4.2, py * 7.8 * scale, pz * 7.8 * scale, seed + 41, 0.85);
      const ringBand =
        smoothstep(0.16, 0.22, cell.f1) * (1 - smoothstep(0.32, 0.4, cell.f1));
      const petalBreak = simplex3D(
        wx * 2.4 + 3.1,
        wy * 2.4 + 5.7,
        wz * 2.4 + 1.9,
        seed + 71,
      );
      const rosette = smoothstep(
        0.28,
        0.58,
        ringBand * (0.78 + 0.52 * petalBreak),
      );
      const innerPatch = 1 - smoothstep(0.15, 0.23, cell.f1);
      const dotSpeckle =
        smallSpots.f1 < 0.23 && cell.f1 > 0.42
          ? 1 - smoothstep(0.17, 0.23, smallSpots.f1)
          : 0;
      const inkMask = applyContrast(Math.max(rosette, dotSpeckle), contrast);

      if (isMono) {
        const coatShade = lerp(246, 206, innerPatch);
        const coat: [number, number, number] = [coatShade, coatShade, coatShade];
        return invertIfNeeded(mixRgb(coat, [18, 18, 18], inkMask));
      }

      const baseCoat = mixRgb([238, 204, 142], [198, 128, 52], innerPatch);
      return invertIfNeeded(mixRgb(baseCoat, [28, 18, 12], inkMask));
    }

    case 'zebra': {
      const f = 5.2 * scale;
      const warp = fbmSimplex3D(px * 1.9 * scale, py * 1.9 * scale, pz * 1.9 * scale, seed + 3, 3);
      const tilt = fbmSimplex3D(px * 1.4 * scale + 4.1, py * 1.4 * scale, pz * 1.4 * scale, seed + 17, 2);
      const u = ny * 0.78 + nx * 0.56 + nz * 0.28;
      const phase = u * f * Math.PI + warp * 1.55 + tilt * 0.85;
      const wave = Math.sin(phase);
      const stripe = applyContrast(smoothstep(-0.18, 0.18, wave), contrast);
      if (isMono) {
        return invertIfNeeded(mixRgb([255, 255, 255], [10, 10, 10], stripe));
      }
      return invertIfNeeded(mixRgb([250, 248, 242], [18, 18, 20], stripe));
    }

    case 'giraffe': {
      const f = 3.5 * scale;
      const wx = px * f + simplex3D(px * 3.1 * scale, py * 3.1 * scale, pz * 3.1 * scale, seed + 11) * 0.22;
      const wy = py * f + simplex3D(px * 3.1 * scale + 4.3, py * 3.1 * scale, pz * 3.1 * scale, seed + 23) * 0.22;
      const wz = pz * f + simplex3D(px * 3.1 * scale, py * 3.1 * scale + 6.7, pz * 3.1 * scale, seed + 37) * 0.22;
      const cell = worley3D(wx, wy, wz, seed, 0.84);
      const borderWidth = 0.085 / clamp(contrast * 0.7 + 0.3, 0.6, 1.8);
      const plateMask = smoothstep(borderWidth * 0.65, borderWidth * 1.45, cell.f2 - cell.f1);
      const mottle = 0.5 + 0.5 * simplex3D(px * 10 * scale, py * 10 * scale, pz * 10 * scale, seed + 53);

      if (isMono) {
        const plateTone = Math.round(lerp(24, 68, cell.cellRand * 0.7 + mottle * 0.3));
        return invertIfNeeded(mixRgb([250, 250, 250], [plateTone, plateTone, plateTone], plateMask));
      }
      const plateColor = mixRgb([122, 61, 24], [174, 96, 44], cell.cellRand * 0.75 + mottle * 0.25);
      return invertIfNeeded(mixRgb([245, 235, 214], plateColor, plateMask));
    }

    case 'dalmatian': {
      const c1 = worley3D(px * 4.5 * scale, py * 4.5 * scale, pz * 4.5 * scale, seed, 0.92);
      const c2 = worley3D(px * 8.2 * scale + 5.3, py * 8.2 * scale, pz * 8.2 * scale, seed + 31, 0.92);
      const warp = simplex3D(px * 7.5 * scale, py * 7.5 * scale, pz * 7.5 * scale, seed + 61) * 0.12;
      const spotA = 1 - smoothstep(0.24, 0.3, c1.f1 + warp);
      const spotB = c2.cellRand > 0.35 ? 1 - smoothstep(0.18, 0.24, c2.f1 + warp * 0.6) : 0;
      const spot = applyContrast(Math.max(spotA, spotB), contrast);
      if (isMono) {
        return invertIfNeeded(mixRgb([255, 255, 255], [10, 10, 10], spot));
      }
      return invertIfNeeded(mixRgb([251, 249, 245], [16, 16, 18], spot));
    }

    case 'perlin': {
      const f = 3.2 * scale;
      const raw = 0.5 + 0.55 * fbmPerlin3D(px * f, py * f, pz * f, seed, 4);
      const v = applyContrast(raw, contrast);
      if (isMono) {
        const lum = Math.round(v * 255);
        return invertIfNeeded([lum, lum, lum]);
      }
      return invertIfNeeded(
        v < 0.5
          ? mixRgb([20, 32, 52], [96, 134, 164], v * 2)
          : mixRgb([96, 134, 164], [248, 246, 238], (v - 0.5) * 2),
      );
    }

    case 'simplex': {
      const f = 2.8 * scale;
      let sum = 0;
      let amp = 0.5;
      let freq = f;
      let norm = 0;
      for (let o = 0; o < 4; o++) {
        const r = 1 - Math.abs(simplex3D(px * freq, py * freq, pz * freq, seed + o * 23));
        sum += amp * r * r;
        norm += amp;
        amp *= 0.5;
        freq *= 2.08;
      }
      const v = applyContrast(sum / norm, contrast);
      if (isMono) {
        const lum = Math.round(v * 255);
        return invertIfNeeded([lum, lum, lum]);
      }
      return invertIfNeeded(
        v < 0.55
          ? mixRgb([22, 24, 30], [168, 92, 56], v / 0.55)
          : mixRgb([168, 92, 56], [250, 244, 234], (v - 0.55) / 0.45),
      );
    }

    case 'worley': {
      const f = 3.8 * scale;
      const c = worley3D(px * f, py * f, pz * f, seed, 0.9);
      const v = applyContrast(clamp(c.f1 * 1.15, 0, 1), contrast);
      if (isMono) {
        const lum = Math.round(v * 255);
        return invertIfNeeded([lum, lum, lum]);
      }
      return invertIfNeeded(
        mixRgb([18, 26, 38], [238, 244, 248], Math.pow(v, 0.9)),
      );
    }

    case 'turing': {
      const f = 19.5 * scale;
      const wx = px + 0.08 * simplex3D(px * 2.6 * scale, py * 2.6 * scale, pz * 2.6 * scale, seed + 5);
      const wy = py + 0.08 * simplex3D(px * 2.6 * scale + 3.7, py * 2.6 * scale, pz * 2.6 * scale, seed + 19);
      const wz = pz + 0.08 * simplex3D(px * 2.6 * scale, py * 2.6 * scale + 7.1, pz * 2.6 * scale, seed + 31);
      let acc = 0;
      for (let i = 0; i < TURING_DIRS.length; i++) {
        const d = TURING_DIRS[i];
        const phase = hashFloat3(i, seed, 7, 13) * Math.PI * 2;
        acc += Math.cos((d[0] * wx + d[1] * wy + d[2] * wz) * f + phase);
      }
      const norm = acc / TURING_DIRS.length;
      const v = applyContrast(smoothstep(-0.09, 0.09, norm), contrast);
      if (isMono) {
        return invertIfNeeded(mixRgb([14, 14, 16], [255, 255, 255], v));
      }
      return invertIfNeeded(mixRgb([24, 48, 56], [244, 238, 222], v));
    }

    case 'gyroid': {
      const f = 5.6 * scale;
      const gx = (px + ox * 0.15) * f;
      const gy = (py + oy * 0.15) * f;
      const gz = (pz + oz * 0.15) * f;
      const g =
        Math.sin(gx) * Math.cos(gy) +
        Math.sin(gy) * Math.cos(gz) +
        Math.sin(gz) * Math.cos(gx);
      const contour = smoothstep(0.18, 0.52, Math.abs(g));
      const v = applyContrast(contour, contrast);
      if (isMono) {
        return invertIfNeeded(mixRgb([12, 12, 12], [255, 255, 255], v));
      }
      return invertIfNeeded(mixRgb([28, 34, 48], [240, 236, 228], v));
    }

    case 'marble': {
      const f = 2.6 * scale;
      const turb = fbmPerlin3D(px * f * 1.4, py * f * 1.4, pz * f * 1.4, seed, 4);
      const vein = Math.pow(
        Math.abs(Math.sin((py * 3.8 * scale + px * 1.6 * scale + turb * 3.1) * Math.PI)),
        0.55,
      );
      const v = applyContrast(vein, contrast);
      if (isMono) {
        return invertIfNeeded(mixRgb([20, 20, 22], [252, 252, 252], v));
      }
      return invertIfNeeded(mixRgb([58, 54, 52], [250, 248, 244], v));
    }
  }
}

/**
 * Generates an equirectangular RGBA texture buffer evaluated cleanly on S^2.
 * Row y=0 corresponds to the North Pole (lat = +90 deg) when `topDown = true`.
 * `insideOrder = true` mirrors azimuth left-to-right to match inside panorama viewing.
 */
export function renderEquirectangularNoiseRgba(
  width: number,
  height: number,
  config: SphereNoiseConfig,
  insideOrder = false,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  if (config.preset === 'none') {
    out.fill(255);
    return out;
  }

  const sinAz = new Float64Array(width);
  const cosAz = new Float64Array(width);
  for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width;
    const az = insideOrder ? (0.5 - u) * 2 * Math.PI : (u - 0.5) * 2 * Math.PI;
    sinAz[x] = Math.sin(az);
    cosAz[x] = Math.cos(az);
  }

  let ptr = 0;
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const lat = (0.5 - v) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);

    for (let x = 0; x < width; x++) {
      const nx = cosLat * sinAz[x];
      const ny = sinLat;
      const nz = cosLat * cosAz[x];
      const [r, g, b] = evaluateSphereNoiseRgb(nx, ny, nz, config);
      out[ptr++] = r;
      out[ptr++] = g;
      out[ptr++] = b;
      out[ptr++] = 255;
    }
  }

  return out;
}

interface ViewBasis {
  forward: Point3D;
  right: Point3D;
  up: Point3D;
}

export function getViewBasis(viewId: SphereViewId): ViewBasis {
  switch (viewId) {
    case 'south':
      return {
        forward: { x: 0, y: 0, z: 1 },
        right: { x: 1, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
      };
    case 'north':
      return {
        forward: { x: 0, y: 0, z: -1 },
        right: { x: -1, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
      };
    case 'east':
      return {
        forward: { x: 1, y: 0, z: 0 },
        right: { x: 0, y: 0, z: -1 },
        up: { x: 0, y: 1, z: 0 },
      };
    case 'west':
      return {
        forward: { x: -1, y: 0, z: 0 },
        right: { x: 0, y: 0, z: 1 },
        up: { x: 0, y: 1, z: 0 },
      };
    case 'top':
      return {
        forward: { x: 0, y: 1, z: 0 },
        right: { x: 1, y: 0, z: 0 },
        up: { x: 0, y: 0, z: -1 },
      };
    case 'bottom':
      return {
        forward: { x: 0, y: -1, z: 0 },
        right: { x: 1, y: 0, z: 0 },
        up: { x: 0, y: 0, z: 1 },
      };
  }
}

/**
 * Evaluates the spherical noise across an orthographic circle view (Outside mode).
 * Pixels outside the sphere disk remain pure white (255, 255, 255, 255).
 */
export function renderOrthographicSphereNoiseRgba(
  sizePx: number,
  centerPx: number,
  sphereRadiusPx: number,
  viewId: SphereViewId,
  config: SphereNoiseConfig,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sizePx * sizePx * 4);
  out.fill(255);
  if (config.preset === 'none') {
    return out;
  }

  const basis = getViewBasis(viewId);
  const invR = 1 / Math.max(1, sphereRadiusPx);
  let ptr = 0;

  for (let py = 0; py < sizePx; py++) {
    const uy = (centerPx - (py + 0.5)) * invR;
    for (let px = 0; px < sizePx; px++) {
      const ux = (px + 0.5 - centerPx) * invR;
      const r2 = ux * ux + uy * uy;
      if (r2 <= 1) {
        const uz = Math.sqrt(1 - r2);
        const nx = basis.right.x * ux + basis.up.x * uy + basis.forward.x * uz;
        const ny = basis.right.y * ux + basis.up.y * uy + basis.forward.y * uz;
        const nz = basis.right.z * ux + basis.up.z * uy + basis.forward.z * uz;
        const [r, g, b] = evaluateSphereNoiseRgb(nx, ny, nz, config);
        out[ptr] = r;
        out[ptr + 1] = g;
        out[ptr + 2] = b;
        out[ptr + 3] = 255;
      }
      ptr += 4;
    }
  }

  return out;
}

/**
 * Evaluates the spherical noise across an Inside 90-deg cube face view.
 */
export function renderInsideCubeFaceNoiseRgba(
  sizePx: number,
  viewId: SphereViewId,
  config: SphereNoiseConfig,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sizePx * sizePx * 4);
  out.fill(255);
  if (config.preset === 'none') {
    return out;
  }

  // Note: Inside camera looks from origin along +forward, so screen-right matches -basis.right!
  const basis = getViewBasis(viewId);
  const half = sizePx / 2;
  let ptr = 0;

  for (let py = 0; py < sizePx; py++) {
    const uy = (half - (py + 0.5)) / half;
    for (let px = 0; px < sizePx; px++) {
      const ux = (px + 0.5 - half) / half;
      const rx = basis.forward.x - basis.right.x * ux + basis.up.x * uy;
      const ry = basis.forward.y - basis.right.y * ux + basis.up.y * uy;
      const rz = basis.forward.z - basis.right.z * ux + basis.up.z * uy;
      const len = Math.hypot(rx, ry, rz) || 1;
      const [r, g, b] = evaluateSphereNoiseRgb(rx / len, ry / len, rz / len, config);
      out[ptr++] = r;
      out[ptr++] = g;
      out[ptr++] = b;
      out[ptr++] = 255;
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Zero-dependency PNG encoder (uses Canvas in Browser, uncompressed PNG in Node)
// ---------------------------------------------------------------------------

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = computeCrc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

export function encodeRgbaToUncompressedPngBytes(
  width: number,
  height: number,
  rgba: Uint8ClampedArray,
): Uint8Array {
  const stride = width * 4 + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0; // filter type 0
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), rowOff + 1);
  }

  // Zlib stream with non-compressed DEFLATE blocks (max 65535 bytes each)
  const blockCount = Math.max(1, Math.ceil(raw.length / 65535));
  const zlib = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
  zlib[0] = 0x78;
  zlib[1] = 0x01;
  let zp = 2;
  let rp = 0;
  while (rp < raw.length || rp === 0) {
    const len = Math.min(65535, raw.length - rp);
    const isFinal = rp + len >= raw.length ? 1 : 0;
    zlib[zp++] = isFinal;
    zlib[zp++] = len & 0xff;
    zlib[zp++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    zlib[zp++] = nlen & 0xff;
    zlib[zp++] = (nlen >>> 8) & 0xff;
    if (len > 0) {
      zlib.set(raw.subarray(rp, rp + len), zp);
      zp += len;
      rp += len;
    }
    if (raw.length === 0) break;
  }
  const adler = adler32(raw);
  const zv = new DataView(zlib.buffer);
  zv.setUint32(zp, adler, false);

  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, width, false);
  iv.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const ihdrChunk = makePngChunk('IHDR', ihdr);
  const idatChunk = makePngChunk('IDAT', zlib);
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const total = new Uint8Array(
    sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let off = 0;
  total.set(sig, off);
  off += sig.length;
  total.set(ihdrChunk, off);
  off += ihdrChunk.length;
  total.set(idatChunk, off);
  off += idatChunk.length;
  total.set(iendChunk, off);
  return total;
}

export function rgbaToPngDataUrl(
  width: number,
  height: number,
  rgba: Uint8ClampedArray,
): string {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = new ImageData(new Uint8ClampedArray(rgba), width, height);
      ctx.putImageData(img, 0, 0);
      return canvas.toDataURL('image/png');
    }
  }
  const bytes = encodeRgbaToUncompressedPngBytes(width, height, rgba);
  if (typeof Buffer !== 'undefined') {
    return `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return `data:image/png;base64,${btoa(bin)}`;
}
