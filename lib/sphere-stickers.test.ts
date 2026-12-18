import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateStickerPatchGeometryData,
  SPHERE_STICKER_FACES,
} from './sphere-stickers';

test('SPHERE_STICKER_FACES defines orthonormal right-handed bases for all 6 sides', () => {
  assert.equal(SPHERE_STICKER_FACES.length, 6);
  assert.deepEqual(
    SPHERE_STICKER_FACES.map((f) => f.label),
    ['TOP', 'BOTTOM', 'NORTH', 'SOUTH', 'EAST', 'WEST'],
  );

  for (const face of SPHERE_STICKER_FACES) {
    const cross = {
      x: face.right.y * face.up.z - face.right.z * face.up.y,
      y: face.right.z * face.up.x - face.right.x * face.up.z,
      z: face.right.x * face.up.y - face.right.y * face.up.x,
    };
    assert.ok(Math.abs(cross.x - face.normal.x) < 1e-6, `${face.id} cross x`);
    assert.ok(Math.abs(cross.y - face.normal.y) < 1e-6, `${face.id} cross y`);
    assert.ok(Math.abs(cross.z - face.normal.z) < 1e-6, `${face.id} cross z`);
  }
});

test('generateStickerPatchGeometryData conforms every vertex strictly to target sphere radius', () => {
  const outerRadius = 1.003;
  for (const face of SPHERE_STICKER_FACES) {
    const patch = generateStickerPatchGeometryData(face, outerRadius);
    const vertCount = patch.positions.length / 3;
    assert.equal(vertCount, 25 * 13);

    for (let i = 0; i < vertCount; i++) {
      const x = patch.positions[i * 3];
      const y = patch.positions[i * 3 + 1];
      const z = patch.positions[i * 3 + 2];
      const r = Math.hypot(x, y, z);
      assert.ok(Math.abs(r - outerRadius) < 1e-5, `${face.id} vertex radius`);
    }
  }

  const innerPatch = generateStickerPatchGeometryData(
    SPHERE_STICKER_FACES[3],
    0.997,
    15,
    7.5,
    8,
    4,
    true,
  );
  // Center vertex normal on inward South (+Z) patch must point inward (-Z)
  const centerIdx = (2 * 9 + 4) * 3;
  assert.ok(innerPatch.normals[centerIdx + 2] < -0.99);
});
