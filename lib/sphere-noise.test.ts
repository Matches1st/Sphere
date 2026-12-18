import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SPHERE_NOISE_CONFIG,
  SPHERE_NOISE_PRESETS,
  encodeRgbaToUncompressedPngBytes,
  evaluateSphereNoiseRgb,
  renderEquirectangularNoiseRgba,
  renderInsideCubeFaceNoiseRgba,
  renderOrthographicSphereNoiseRgba,
  type SphereNoiseConfig,
} from './sphere-noise';

test('SPHERE_NOISE_PRESETS covers none, animal coats, and mathematical noise with valid [0..255] outputs', () => {
  const ids = SPHERE_NOISE_PRESETS.map((p) => p.id);
  for (const expected of [
    'none',
    'leopard',
    'zebra',
    'giraffe',
    'dalmatian',
    'perlin',
    'simplex',
    'worley',
    'turing',
    'gyroid',
    'marble',
  ]) {
    assert.ok(ids.includes(expected as SphereNoiseConfig['preset']));
  }

  for (const preset of SPHERE_NOISE_PRESETS) {
    const cfg: SphereNoiseConfig = {
      ...DEFAULT_SPHERE_NOISE_CONFIG,
      preset: preset.id,
    };
    const [r, g, b] = evaluateSphereNoiseRgb(0.36, 0.48, 0.8, cfg);
    assert.ok(Number.isInteger(r) && r >= 0 && r <= 255);
    assert.ok(Number.isInteger(g) && g >= 0 && g <= 255);
    assert.ok(Number.isInteger(b) && b >= 0 && b <= 255);
  }
});

test('3D spherical noise has zero seam across +/-180 deg and zero polar pinching at +/-90 deg', () => {
  for (const presetId of ['leopard', 'zebra', 'giraffe', 'turing', 'gyroid'] as const) {
    const cfg: SphereNoiseConfig = {
      ...DEFAULT_SPHERE_NOISE_CONFIG,
      preset: presetId,
    };

    // -180 deg (sin(-PI), cos(-PI)) vs +180 deg (sin(+PI), cos(+PI)) evaluate at identical 3D vectors
    const lat = 0.42;
    const c = Math.cos(lat);
    const s = Math.sin(lat);
    const leftRgb = evaluateSphereNoiseRgb(c * Math.sin(-Math.PI), s, c * Math.cos(-Math.PI), cfg);
    const rightRgb = evaluateSphereNoiseRgb(c * Math.sin(Math.PI), s, c * Math.cos(Math.PI), cfg);
    assert.deepEqual(leftRgb, rightRgb);

    // Exact pole point (0, 1, 0) and nearby azimuth circle have tight bounded continuity
    const poleRgb = evaluateSphereNoiseRgb(0, 1, 0, cfg);
    const near0 = evaluateSphereNoiseRgb(1e-5, Math.sqrt(1 - 1e-10), 0, cfg);
    const near180 = evaluateSphereNoiseRgb(-1e-5, Math.sqrt(1 - 1e-10), 0, cfg);
    for (let ch = 0; ch < 3; ch++) {
      assert.ok(Math.abs(poleRgb[ch] - near0[ch]) <= 2);
      assert.ok(Math.abs(poleRgb[ch] - near180[ch]) <= 2);
    }
  }
});

test('colorMode mono produces grayscale, color produces chromatic animal skins, and invert flips channels cleanly', () => {
  const leopardColor: SphereNoiseConfig = {
    ...DEFAULT_SPHERE_NOISE_CONFIG,
    preset: 'leopard',
    colorMode: 'color',
  };
  const giraffeColor: SphereNoiseConfig = {
    ...DEFAULT_SPHERE_NOISE_CONFIG,
    preset: 'giraffe',
    colorMode: 'color',
  };
  const leopardMono: SphereNoiseConfig = {
    ...leopardColor,
    colorMode: 'mono',
  };
  const leopardInverted: SphereNoiseConfig = {
    ...leopardColor,
    invert: true,
  };

  let sawChromatic = false;
  for (let i = 0; i < 20; i++) {
    const a = i * 0.31;
    const nx = Math.cos(a) * 0.8;
    const ny = Math.sin(a) * 0.6;
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

    const lc = evaluateSphereNoiseRgb(nx, ny, nz, leopardColor);
    const li = evaluateSphereNoiseRgb(nx, ny, nz, leopardInverted);
    assert.deepEqual(li, [255 - lc[0], 255 - lc[1], 255 - lc[2]]);
    if (lc[0] !== lc[1] || lc[1] !== lc[2]) sawChromatic = true;

    const gc = evaluateSphereNoiseRgb(nx, ny, nz, giraffeColor);
    if (gc[0] !== gc[1] || gc[1] !== gc[2]) sawChromatic = true;

    const lm = evaluateSphereNoiseRgb(nx, ny, nz, leopardMono);
    assert.equal(lm[0], lm[1]);
    assert.equal(lm[1], lm[2]);
  }
  assert.ok(sawChromatic);
});

test('equirectangular, orthographic, inside cube face buffers and uncompressed PNG encoder succeed', () => {
  const cfg: SphereNoiseConfig = {
    ...DEFAULT_SPHERE_NOISE_CONFIG,
    preset: 'zebra',
  };

  const eq = renderEquirectangularNoiseRgba(64, 32, cfg, false);
  assert.equal(eq.length, 64 * 32 * 4);
  const ortho = renderOrthographicSphereNoiseRgba(64, 32, 24, 'south', cfg);
  assert.equal(ortho.length, 64 * 64 * 4);
  // Corner outside orthographic sphere disk stays crisp white
  assert.deepEqual(Array.from(ortho.subarray(0, 4)), [255, 255, 255, 255]);

  const inside = renderInsideCubeFaceNoiseRgba(64, 'bottom', cfg);
  assert.equal(inside.length, 64 * 64 * 4);

  const png = encodeRgbaToUncompressedPngBytes(64, 32, eq);
  assert.deepEqual(Array.from(png.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
});
