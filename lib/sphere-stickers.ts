import type { Point3D, SphereViewId } from './sphere-math';

export interface StickerFaceSpec {
  id: SphereViewId;
  label: string;
  normal: Point3D;
  right: Point3D;
  up: Point3D;
}

export const SPHERE_STICKER_FACES: readonly StickerFaceSpec[] = [
  {
    id: 'top',
    label: 'TOP',
    normal: { x: 0, y: 1, z: 0 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 0, z: -1 },
  },
  {
    id: 'bottom',
    label: 'BOTTOM',
    normal: { x: 0, y: -1, z: 0 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 0, z: 1 },
  },
  {
    id: 'north',
    label: 'NORTH',
    normal: { x: 0, y: 0, z: -1 },
    right: { x: -1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
  },
  {
    id: 'south',
    label: 'SOUTH',
    normal: { x: 0, y: 0, z: 1 },
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
  },
  {
    id: 'east',
    label: 'EAST',
    normal: { x: 1, y: 0, z: 0 },
    right: { x: 0, y: 0, z: -1 },
    up: { x: 0, y: 1, z: 0 },
  },
  {
    id: 'west',
    label: 'WEST',
    normal: { x: -1, y: 0, z: 0 },
    right: { x: 0, y: 0, z: 1 },
    up: { x: 0, y: 1, z: 0 },
  },
];

export interface StickerPatchGeometryData {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
}

/**
 * Generates a curved spherical surface patch conforming strictly to radius `radius`
 * so the label sits flush on the sphere like a physical sticker and rotates rigidly with it.
 */
export function generateStickerPatchGeometryData(
  face: StickerFaceSpec,
  radius: number,
  halfAngleUDeg = 15,
  halfAngleVDeg = 7.5,
  segU = 24,
  segV = 12,
  inward = false,
): StickerPatchGeometryData {
  const halfURad = (halfAngleUDeg * Math.PI) / 180;
  const halfVRad = (halfAngleVDeg * Math.PI) / 180;

  const right = inward
    ? { x: -face.right.x, y: -face.right.y, z: -face.right.z }
    : face.right;
  const up = face.up;
  const normal = face.normal;

  const vertCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  let pIdx = 0;
  let uvIdx = 0;

  for (let iy = 0; iy <= segV; iy++) {
    const vNorm = iy / segV; // 0 (bottom) -> 1 (top)
    const ty = Math.tan((vNorm * 2 - 1) * halfVRad);

    for (let ix = 0; ix <= segU; ix++) {
      const uNorm = ix / segU; // 0 (left) -> 1 (right)
      const tx = Math.tan((uNorm * 2 - 1) * halfURad);

      const px = normal.x + tx * right.x + ty * up.x;
      const py = normal.y + tx * right.y + ty * up.y;
      const pz = normal.z + tx * right.z + ty * up.z;
      const len = Math.hypot(px, py, pz);

      const nx = px / len;
      const ny = py / len;
      const nz = pz / len;

      positions[pIdx] = nx * radius;
      positions[pIdx + 1] = ny * radius;
      positions[pIdx + 2] = nz * radius;

      const sign = inward ? -1 : 1;
      normals[pIdx] = nx * sign;
      normals[pIdx + 1] = ny * sign;
      normals[pIdx + 2] = nz * sign;
      pIdx += 3;

      uvs[uvIdx] = uNorm;
      uvs[uvIdx + 1] = vNorm;
      uvIdx += 2;
    }
  }

  const indices = new Uint16Array(segU * segV * 6);
  let iIdx = 0;
  const stride = segU + 1;

  for (let iy = 0; iy < segV; iy++) {
    for (let ix = 0; ix < segU; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;

      // Counter-clockwise winding matches right x up = normal (for both outward & inward bases)
      indices[iIdx++] = a;
      indices[iIdx++] = b;
      indices[iIdx++] = d;
      indices[iIdx++] = a;
      indices[iIdx++] = d;
      indices[iIdx++] = c;
    }
  }

  return { positions, normals, uvs, indices };
}
