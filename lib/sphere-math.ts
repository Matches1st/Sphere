export interface OrbitalAngles {
  azimuthDeg: number;
  elevationDeg: number;
  distance: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Converts a 3D camera position relative to the origin into orbital angles.
 * Azimuth is measured in the XZ plane from +Z toward +X in [0, 360).
 * Elevation is measured from the XZ plane toward +Y in [-90, 90].
 */
export function cartesianToOrbitalAngles(
  x: number,
  y: number,
  z: number,
): OrbitalAngles {
  const distance = Math.hypot(x, y, z);
  if (distance <= 1e-6) {
    return { azimuthDeg: 0, elevationDeg: 0, distance: 0 };
  }

  let azimuthDeg = (Math.atan2(x, z) * 180) / Math.PI;
  if (azimuthDeg < 0) {
    azimuthDeg += 360;
  }
  if (Math.abs(azimuthDeg - 360) < 1e-6 || Math.abs(azimuthDeg) < 1e-6) {
    azimuthDeg = 0;
  }

  const sinElevation = clamp(y / distance, -1, 1);
  let elevationDeg = (Math.asin(sinElevation) * 180) / Math.PI;
  if (Math.abs(elevationDeg) < 1e-6) {
    elevationDeg = 0;
  }

  return {
    azimuthDeg,
    elevationDeg,
    distance,
  };
}

/**
 * Formats an azimuth angle in [0, 360) to a fixed-width readout such as "042.5°".
 */
export function formatAzimuth(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const rounded = Math.round(normalized * 10) / 10;
  const wrapped = rounded >= 360 ? 0 : rounded;
  return `${wrapped.toFixed(1).padStart(5, '0')}°`;
}

/**
 * Formats an elevation angle in [-90, 90] with an explicit sign such as "+18.0°".
 */
export function formatElevation(deg: number): string {
  const clamped = clamp(deg, -90, 90);
  const rounded = Math.round(clamped * 10) / 10;
  if (Math.abs(rounded) < 0.05) {
    return '0.0°';
  }
  const sign = rounded > 0 ? '+' : '-';
  return `${sign}${Math.abs(rounded).toFixed(1)}°`;
}

/**
 * Computes the uniform scale factor (> 1) for a concentric BackSide outline sphere
 * so its projected silhouette extends by a consistent screen-pixel thickness around
 * the inner sphere under perspective projection.
 */
export function computeOutlineScale(
  radius: number,
  cameraDistance: number,
  fovDeg: number,
  viewportHeightPx: number,
  outlineWidthPx: number,
): number {
  if (
    radius <= 0 ||
    outlineWidthPx <= 0 ||
    viewportHeightPx <= 0 ||
    fovDeg <= 0 ||
    fovDeg >= 179
  ) {
    return 1;
  }

  const safeDistance = Math.max(cameraDistance, radius * 1.05);
  const fovRad = (fovDeg * Math.PI) / 180;
  const focalPx = viewportHeightPx / (2 * Math.tan(fovRad / 2));

  const horizonTan = radius / Math.sqrt(safeDistance * safeDistance - radius * radius);
  const apparentRadiusPx = focalPx * horizonTan;
  const targetTan = (apparentRadiusPx + outlineWidthPx) / focalPx;
  const sinOuter = targetTan / Math.sqrt(1 + targetTan * targetTan);
  const outerRadius = safeDistance * sinOuter;

  return clamp(outerRadius / radius, 1.001, 1.5);
}

/**
 * Adjusts vertical FOV on portrait viewports (aspect < 1) so the horizontal
 * span matches a landscape viewport and the sphere never clips at the sides.
 */
export function computeResponsiveFov(
  baseFovDeg: number,
  aspect: number,
): number {
  if (aspect <= 0 || aspect >= 1) {
    return baseFovDeg;
  }
  const baseRad = (baseFovDeg * Math.PI) / 180;
  const adjustedRad = 2 * Math.atan(Math.tan(baseRad / 2) / aspect);
  return clamp((adjustedRad * 180) / Math.PI, baseFovDeg, 110);
}

/**
 * Computes orthographic frustum half-extents so portrait viewports preserve
 * horizontal framing and never clip the sphere.
 */
export function computeOrthoFrustum(
  baseFrustumHeight: number,
  aspect: number,
): { halfWidth: number; halfHeight: number; effectiveHeight: number } {
  const safeAspect = Math.max(aspect, 0.1);
  const effectiveHeight =
    safeAspect < 1 ? baseFrustumHeight / safeAspect : baseFrustumHeight;
  return {
    halfWidth: (effectiveHeight * safeAspect) / 2,
    halfHeight: effectiveHeight / 2,
    effectiveHeight,
  };
}

/**
 * Computes the uniform scale factor (> 1) for a concentric BackSide outline sphere
 * under orthographic projection so its silhouette extends by outlineWidthPx pixels.
 */
export function computeOrthoOutlineScale(
  radius: number,
  effectiveFrustumHeight: number,
  zoom: number,
  viewportHeightPx: number,
  outlineWidthPx: number,
): number {
  if (
    radius <= 0 ||
    outlineWidthPx <= 0 ||
    viewportHeightPx <= 0 ||
    effectiveFrustumHeight <= 0 ||
    zoom <= 0
  ) {
    return 1;
  }
  const worldPerPixel = effectiveFrustumHeight / (viewportHeightPx * zoom);
  return clamp(1 + (outlineWidthPx * worldPerPixel) / radius, 1.001, 1.5);
}

/**
 * Two opposite latitude circles at +/-arccos(0.75) (~41.41 deg) have horizontal
 * radius R * 0.75, so from a top-down or bottom-up orthographic view each latitude
 * circle reaches 75% of the way from the center to the outer edge.
 */
export const LATITUDE_CUT_DEG = (Math.acos(0.75) * 180) / Math.PI;
export const LATITUDE_CUT_DEGS: readonly [number, number] = [
  LATITUDE_CUT_DEG,
  -LATITUDE_CUT_DEG,
];

/**
 * Four perfectly evenly spaced longitude meridians offset by 45 deg (45, 135, 225, 315)
 * so every cardinal side view (North, South, East, West) is centered between two longitude lines.
 */
export const LONGITUDE_CUT_AZIMUTHS_DEG: readonly [number, number, number, number] = [
  45, 135, 225, 315,
];

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export function getLongitudeLatitudeBounds(hasLatitudeCuts: boolean): {
  minLatDeg: number;
  maxLatDeg: number;
} {
  if (hasLatitudeCuts) {
    return {
      minLatDeg: -LATITUDE_CUT_DEG,
      maxLatDeg: LATITUDE_CUT_DEG,
    };
  }
  return {
    minLatDeg: -90,
    maxLatDeg: 90,
  };
}

export function generateLatitudeCirclePoints(
  radius: number,
  latDeg: number,
  segments = 128,
): Point3D[] {
  const latRad = (latDeg * Math.PI) / 180;
  const ringRadius = Math.cos(latRad) * radius;
  const y = Math.sin(latRad) * radius;
  const points: Point3D[] = [];

  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    points.push({
      x: Math.cos(theta) * ringRadius,
      y,
      z: Math.sin(theta) * ringRadius,
    });
  }
  return points;
}

export function generateLongitudeArcPoints(
  radius: number,
  azimuthDeg: number,
  minLatDeg: number,
  maxLatDeg: number,
  segments = 64,
): Point3D[] {
  const azRad = (azimuthDeg * Math.PI) / 180;
  const cosAz = Math.cos(azRad);
  const sinAz = Math.sin(azRad);
  const lo = Math.min(minLatDeg, maxLatDeg);
  const hi = Math.max(minLatDeg, maxLatDeg);
  const points: Point3D[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const latDeg = lo + (hi - lo) * t;
    const latRad = (latDeg * Math.PI) / 180;
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);

    points.push({
      x: cosLat * sinAz * radius,
      y: sinLat * radius,
      z: cosLat * cosAz * radius,
    });
  }
  return points;
}

export type SphereViewId =
  | 'top'
  | 'bottom'
  | 'north'
  | 'east'
  | 'south'
  | 'west';

export interface SphereViewPreset {
  id: SphereViewId;
  label: string;
  shortLabel: string;
  azimuthDeg: number;
  elevationDeg: number;
  facingLabel: string;
}

export const SPHERE_VIEW_PRESETS: readonly SphereViewPreset[] = [
  {
    id: 'top',
    label: 'Top View',
    shortLabel: 'Top',
    azimuthDeg: 0,
    elevationDeg: 90,
    facingLabel: 'Top (+Y)',
  },
  {
    id: 'bottom',
    label: 'Bottom View',
    shortLabel: 'Bottom',
    azimuthDeg: 0,
    elevationDeg: -90,
    facingLabel: 'Bottom (-Y)',
  },
  {
    id: 'north',
    label: 'North View',
    shortLabel: 'North',
    azimuthDeg: 180,
    elevationDeg: 0,
    facingLabel: 'North (-Z)',
  },
  {
    id: 'south',
    label: 'South View',
    shortLabel: 'South',
    azimuthDeg: 0,
    elevationDeg: 0,
    facingLabel: 'South (+Z)',
  },
  {
    id: 'east',
    label: 'East View',
    shortLabel: 'East',
    azimuthDeg: 90,
    elevationDeg: 0,
    facingLabel: 'East (+X)',
  },
  {
    id: 'west',
    label: 'West View',
    shortLabel: 'West',
    azimuthDeg: 270,
    elevationDeg: 0,
    facingLabel: 'West (-X)',
  },
];

/**
 * Converts orbital azimuth/elevation angles (in degrees) and radius to 3D Cartesian coordinates.
 * Clamps elevation just shy of +/-90 deg to prevent lookAt up-vector gimbal singularity.
 */
export function orbitalAnglesToCartesian(
  azimuthDeg: number,
  elevationDeg: number,
  radius: number,
): Point3D {
  const azRad = (azimuthDeg * Math.PI) / 180;
  const safeElDeg = clamp(elevationDeg, -89.98, 89.98);
  const elRad = (safeElDeg * Math.PI) / 180;
  const cosEl = Math.cos(elRad);

  return {
    x: radius * cosEl * Math.sin(azRad),
    y: radius * Math.sin(elRad),
    z: radius * cosEl * Math.cos(azRad),
  };
}

export function getFacingDirectionLabel(
  azimuthDeg: number,
  elevationDeg: number,
): string {
  if (elevationDeg >= 67.5) return 'Top (+Y)';
  if (elevationDeg <= -67.5) return 'Bottom (-Y)';

  const az = ((azimuthDeg % 360) + 360) % 360;
  if (az >= 45 && az < 135) return 'East (+X)';
  if (az >= 135 && az < 225) return 'North (-Z)';
  if (az >= 225 && az < 315) return 'West (-X)';
  return 'South (+Z)';
}

/**
 * Half-edge factor (1 / sqrt(3)) of the largest axis-aligned cube that fits inside a unit sphere,
 * placing all 8 corners ( +/-h, +/-h, +/-h ) strictly on the sphere surface at radius R.
 */
export const INSCRIBED_CUBE_HALF_EDGE_FACTOR = 1 / Math.sqrt(3);

export function getInscribedCubeHalfEdge(sphereRadius: number): number {
  return Math.max(0, sphereRadius) * INSCRIBED_CUBE_HALF_EDGE_FACTOR;
}

/**
 * Returns the 12 edges (24 endpoints = 72 floats) for the largest cube inscribed in a sphere
 * of radius `sphereRadius`, formatted for Three.js LineSegmentsGeometry.
 */
export function generateInscribedCubeEdgePositions(
  sphereRadius: number,
): number[] {
  const h = getInscribedCubeHalfEdge(sphereRadius);
  const edges: number[] = [];
  const pushEdge = (
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
  ) => {
    edges.push(x1, y1, z1, x2, y2, z2);
  };

  // 4 edges along X
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) {
      pushEdge(-h, sy * h, sz * h, h, sy * h, sz * h);
    }
  }
  // 4 edges along Y
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      pushEdge(sx * h, -h, sz * h, sx * h, h, sz * h);
    }
  }
  // 4 edges along Z
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      pushEdge(sx * h, sy * h, -h, sx * h, sy * h, h);
    }
  }

  return edges;
}

const CUBE_LIGHT_DIR = (() => {
  const lx = 0.35;
  const ly = 0.85;
  const lz = 0.55;
  const len = Math.hypot(lx, ly, lz);
  return { x: lx / len, y: ly / len, z: lz / len };
})();

const CUBE_FACE_NORMALS: Record<SphereViewId, Point3D> = {
  top: { x: 0, y: 1, z: 0 },
  bottom: { x: 0, y: -1, z: 0 },
  north: { x: 0, y: 0, z: -1 },
  south: { x: 0, y: 0, z: 1 },
  east: { x: 1, y: 0, z: 0 },
  west: { x: -1, y: 0, z: 0 },
};

/**
 * Matches the 3D inscribed cube wall directional luminance (subtle monochrome neutral shade
 * in [0.86, 0.96]) for 2D orthographic view exports.
 */
export function getInscribedCubeWallFillHex(viewId: SphereViewId): string {
  const n = CUBE_FACE_NORMALS[viewId];
  const d = n.x * CUBE_LIGHT_DIR.x + n.y * CUBE_LIGHT_DIR.y + n.z * CUBE_LIGHT_DIR.z;
  const shade = 0.86 + (d * 0.5 + 0.5) * 0.1;
  const ch = Math.round(clamp(shade, 0, 1) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  return `#${ch}${ch}${ch}`;
}

