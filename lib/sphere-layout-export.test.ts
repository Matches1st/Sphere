import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSphereCrossSvg,
  buildSpherePanoramaSvg,
  computeSpherePanoramaGeometry,
  getCrossLayoutPlacements,
} from './sphere-layout-export';

test('getCrossLayoutPlacements returns proper unfolded 4x3 order for outside and inside views', () => {
  const outside = getCrossLayoutPlacements(false);
  assert.equal(outside.length, 6);
  assert.deepEqual(
    outside.map((p) => [p.viewId, p.col, p.row]),
    [
      ['top', 1, 0],
      ['west', 0, 1],
      ['south', 1, 1],
      ['east', 2, 1],
      ['north', 3, 1],
      ['bottom', 1, 2],
    ],
  );

  const inside = getCrossLayoutPlacements(true);
  assert.deepEqual(
    inside.map((p) => [p.viewId, p.col, p.row]),
    [
      ['top', 1, 0],
      ['east', 0, 1],
      ['south', 1, 1],
      ['west', 2, 1],
      ['north', 3, 1],
      ['bottom', 1, 2],
    ],
  );
});

test('buildSphereCrossSvg produces 2048x1536 clipped 4x3 cross SVG respecting stickers, cube, and walls', () => {
  const outSvg = buildSphereCrossSvg(3, 512, true, false, false, false);
  assert.ok(outSvg.includes('viewBox="0 0 2048 1536"'));
  assert.ok(outSvg.includes('<clipPath id="cross-tile-clip">'));
  assert.ok(outSvg.includes('clip-path="url(#cross-tile-clip)"'));
  assert.ok(outSvg.includes('transform="translate(512, 0)"'));
  assert.ok(outSvg.includes('transform="translate(1536, 512)"'));
  assert.ok(outSvg.includes('>TOP</text>'));
  assert.ok(outSvg.includes('>SOUTH</text>'));
  assert.ok(outSvg.includes('stroke="#D4D4D4"'));

  const insideCubeSvg = buildSphereCrossSvg(3, 512, true, true, false, true);
  assert.equal(insideCubeSvg.includes('stroke="#D4D4D4"'), false);
  assert.ok(insideCubeSvg.includes('>EAST</text>'));

  const insideWallsSvg = buildSphereCrossSvg(3, 512, true, true, true, true);
  assert.equal(insideWallsSvg.includes('>SOUTH</text>'), false);
});

test('computeSpherePanoramaGeometry aligns cube face horizons cleanly with cube corner elevations', () => {
  const g = computeSpherePanoramaGeometry(3, 2048, true, true, true, true);
  assert.equal(g.widthPx, 2048);
  assert.equal(g.heightPx, 1024);
  assert.deepEqual(g.lonXs, [256, 768, 1280, 1792]);
  assert.equal(g.cubeFaces.length, 7);
  // Stickers are hidden inside when cube walls occlude the sphere interior
  assert.equal(g.stickers.length, 0);

  // Verify the top face horizon at cube corner azimuth (u = 1/8 -> az = +135 deg) matches atan(1/sqrt(2)) = 35.264 deg
  const southFace = g.cubeFaces.find((f) => f.viewId === 'south');
  assert.ok(southFace);
  const cornerPt = southFace.points[0];
  const expectedCornerLatDeg = (Math.atan(Math.SQRT1_2) * 180) / Math.PI; // ~35.264 deg
  const expectedCornerY = (0.5 - expectedCornerLatDeg / 180) * 1024;
  assert.ok(Math.abs(cornerPt.y - expectedCornerY) < 0.01);

  // Verify vertical cube edge endpoints sit at +/-35.264 deg and bottom midpoint bows to +45 deg
  const expectedMidBotY = 0.75 * 1024;
  const maxPolyY = Math.max(
    ...g.cubeEdgePolylines.flatMap((poly) => poly.map((p) => p.y)),
  );
  assert.ok(Math.abs(maxPolyY - expectedMidBotY) < 0.01);

  const verticalEdgeBotY = g.cubeEdgePolylines[g.cubeEdgePolylines.length - 1][0].y;
  const expectedBotCornerY = (0.5 + expectedCornerLatDeg / 180) * 1024;
  assert.ok(Math.abs(verticalEdgeBotY - expectedBotCornerY) < 0.01);
});

test('buildSpherePanoramaSvg outputs valid 2048x1024 equirectangular SVG for outside and inside views', () => {
  const outsidePano = buildSpherePanoramaSvg(3, 2048, true, true, true, false);
  assert.ok(outsidePano.includes('viewBox="0 0 2048 1024"'));
  assert.ok(outsidePano.includes('>TOP</text>'));
  assert.ok(outsidePano.includes('>WEST</text>'));
  assert.ok(outsidePano.includes('>NORTH</text>'));

  const insideFramePano = buildSpherePanoramaSvg(3, 2048, true, true, false, true);
  assert.ok(insideFramePano.includes('>EAST</text>'));
  assert.ok(insideFramePano.includes('>BOTTOM</text>'));
  assert.ok(insideFramePano.includes('<path d="M'));
});

test('buildSphereCrossSvg and buildSpherePanoramaSvg embed skin noise cleanly', () => {
  const noise = {
    preset: 'giraffe' as const,
    scale: 1,
    contrast: 1,
    seed: 7,
    colorMode: 'color' as const,
    invert: false,
  };
  const crossSvg = buildSphereCrossSvg(3, 64, true, false, false, false, noise);
  assert.ok(crossSvg.includes('clipPath id="sphere-skin-clip-south"'));
  assert.ok(crossSvg.includes('clipPath id="sphere-skin-clip-north"'));
  assert.ok(crossSvg.includes('href="data:image/png;base64,'));

  const panoSvg = buildSpherePanoramaSvg(3, 256, true, false, false, false, noise);
  assert.ok(panoSvg.includes('href="data:image/png;base64,'));
  assert.ok(panoSvg.includes('>SOUTH</text>'));
});

