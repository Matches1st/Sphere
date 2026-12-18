import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cartesianToOrbitalAngles,
  computeOrthoFrustum,
  computeOrthoOutlineScale,
  computeOutlineScale,
  computeResponsiveFov,
  formatAzimuth,
  formatElevation,
  generateInscribedCubeEdgePositions,
  generateLatitudeCirclePoints,
  generateLongitudeArcPoints,
  getFacingDirectionLabel,
  getInscribedCubeHalfEdge,
  getInscribedCubeWallFillHex,
  getLongitudeLatitudeBounds,
  LATITUDE_CUT_DEG,
  LATITUDE_CUT_DEGS,
  LONGITUDE_CUT_AZIMUTHS_DEG,
  orbitalAnglesToCartesian,
  SPHERE_VIEW_PRESETS,
} from './sphere-math';

test('cartesianToOrbitalAngles maps cardinal camera positions accurately', () => {
  const front = cartesianToOrbitalAngles(0, 0, 4);
  assert.equal(front.azimuthDeg, 0);
  assert.equal(front.elevationDeg, 0);
  assert.equal(front.distance, 4);

  const right = cartesianToOrbitalAngles(4, 0, 0);
  assert.equal(Math.round(right.azimuthDeg), 90);
  assert.equal(right.elevationDeg, 0);

  const back = cartesianToOrbitalAngles(0, 0, -4);
  assert.equal(Math.round(back.azimuthDeg), 180);

  const left = cartesianToOrbitalAngles(-4, 0, 0);
  assert.equal(Math.round(left.azimuthDeg), 270);

  const top = cartesianToOrbitalAngles(0, 4, 0);
  assert.equal(Math.round(top.elevationDeg), 90);

  const bottom = cartesianToOrbitalAngles(0, -4, 0);
  assert.equal(Math.round(bottom.elevationDeg), -90);
});

test('formatAzimuth and formatElevation format fixed-width labels', () => {
  assert.equal(formatAzimuth(0), '000.0°');
  assert.equal(formatAzimuth(359.96), '000.0°');
  assert.equal(formatAzimuth(42.5), '042.5°');
  assert.equal(formatElevation(0), '0.0°');
  assert.equal(formatElevation(18.24), '+18.2°');
  assert.equal(formatElevation(-45.5), '-45.5°');
});

test('computeOutlineScale produces consistent screen-pixel thickness', () => {
  const scaleNear = computeOutlineScale(1, 3, 40, 900, 3);
  const scaleFar = computeOutlineScale(1, 6, 40, 900, 3);

  assert.ok(scaleNear > 1.001 && scaleNear < 1.05);
  assert.ok(scaleFar > scaleNear, 'farther camera needs larger world scale for same pixel thickness');
  assert.equal(computeOutlineScale(1, 4, 40, 900, 0), 1);
});

test('computeResponsiveFov widens vertical FOV on portrait viewports', () => {
  assert.equal(computeResponsiveFov(38, 16 / 9), 38);
  assert.equal(computeResponsiveFov(38, 1), 38);
  const portraitFov = computeResponsiveFov(38, 390 / 844);
  assert.ok(portraitFov > 65 && portraitFov <= 110);
});

test('latitude cuts spawn 2 opposite circles with exact 0.75 radius in XZ plane', () => {
  assert.equal(LATITUDE_CUT_DEGS.length, 2);
  assert.equal(LATITUDE_CUT_DEGS[0], -LATITUDE_CUT_DEGS[1]);

  const northPts = generateLatitudeCirclePoints(1, LATITUDE_CUT_DEGS[0], 64);
  const southPts = generateLatitudeCirclePoints(1, LATITUDE_CUT_DEGS[1], 64);

  assert.equal(northPts.length, 64);
  assert.equal(southPts.length, 64);

  const northRingRadius = Math.hypot(northPts[0].x, northPts[0].z);
  const southRingRadius = Math.hypot(southPts[0].x, southPts[0].z);
  assert.ok(Math.abs(northRingRadius - 0.75) < 1e-6);
  assert.ok(Math.abs(southRingRadius - 0.75) < 1e-6);
  assert.ok(Math.abs(northPts[0].y + southPts[0].y) < 1e-6);
});

test('longitude cuts spawn 4 evenly spaced arcs clipped to latitude bounds', () => {
  assert.deepEqual([...LONGITUDE_CUT_AZIMUTHS_DEG], [45, 135, 225, 315]);

  const unclippedBounds = getLongitudeLatitudeBounds(false);
  assert.deepEqual(unclippedBounds, { minLatDeg: -90, maxLatDeg: 90 });

  const clippedBounds = getLongitudeLatitudeBounds(true);
  assert.deepEqual(clippedBounds, {
    minLatDeg: -LATITUDE_CUT_DEG,
    maxLatDeg: LATITUDE_CUT_DEG,
  });

  const arcPts = generateLongitudeArcPoints(
    1,
    45,
    clippedBounds.minLatDeg,
    clippedBounds.maxLatDeg,
    32,
  );
  assert.equal(arcPts.length, 33);

  const maxAllowedY = Math.sin((LATITUDE_CUT_DEG * Math.PI) / 180) + 1e-6;
  for (const pt of arcPts) {
    assert.ok(Math.abs(pt.y) <= maxAllowedY, 'longitude arc must not exceed latitude cut');
  }
});

test('computeOrthoFrustum and computeOrthoOutlineScale preserve proportions and outline width', () => {
  const landscape = computeOrthoFrustum(3.2, 16 / 9);
  assert.equal(landscape.effectiveHeight, 3.2);
  assert.equal(landscape.halfHeight, 1.6);

  const portrait = computeOrthoFrustum(3.2, 390 / 844);
  assert.ok(Math.abs(portrait.halfWidth - 1.6) < 1e-6);

  const scale1x = computeOrthoOutlineScale(1, 3.2, 1, 900, 3);
  const scale2x = computeOrthoOutlineScale(1, 3.2, 2, 900, 3);
  assert.ok(Math.abs((scale1x - 1) - 2 * (scale2x - 1)) < 1e-6);
  assert.equal(computeOrthoOutlineScale(1, 3.2, 1, 900, 0), 1);
});

test('orbitalAnglesToCartesian round-trips all 6 compass view presets accurately', () => {
  assert.equal(SPHERE_VIEW_PRESETS.length, 6);
  for (const preset of SPHERE_VIEW_PRESETS) {
    const pos = orbitalAnglesToCartesian(
      preset.azimuthDeg,
      preset.elevationDeg,
      5,
    );
    const back = cartesianToOrbitalAngles(pos.x, pos.y, pos.z);
    assert.ok(
      Math.abs(back.elevationDeg - preset.elevationDeg) < 0.05,
      `${preset.id} elevation round-trip`,
    );
    if (Math.abs(preset.elevationDeg) < 89) {
      assert.ok(
        Math.abs(back.azimuthDeg - preset.azimuthDeg) < 0.05,
        `${preset.id} azimuth round-trip`,
      );
    }
    assert.equal(
      getFacingDirectionLabel(preset.azimuthDeg, preset.elevationDeg),
      preset.facingLabel,
    );
  }
});

test('inscribed cube edges fit maximally inside the unit sphere with all 8 corners on R', () => {
  const half = getInscribedCubeHalfEdge(1);
  assert.ok(Math.abs(half - 1 / Math.sqrt(3)) < 1e-12);
  assert.ok(Math.abs(half * 2 - 2 / Math.sqrt(3)) < 1e-12);

  const positions = generateInscribedCubeEdgePositions(1);
  assert.equal(positions.length, 12 * 6);

  for (let i = 0; i < positions.length; i += 6) {
    const [x1, y1, z1, x2, y2, z2] = positions.slice(i, i + 6);
    const r1 = Math.hypot(x1, y1, z1);
    const r2 = Math.hypot(x2, y2, z2);
    const edgeLen = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
    assert.ok(Math.abs(r1 - 1) < 1e-9);
    assert.ok(Math.abs(r2 - 1) < 1e-9);
    assert.ok(Math.abs(edgeLen - half * 2) < 1e-9);
  }

  for (const preset of SPHERE_VIEW_PRESETS) {
    const hex = getInscribedCubeWallFillHex(preset.id);
    assert.match(hex, /^#[0-9A-F]{6}$/);
  }
});

