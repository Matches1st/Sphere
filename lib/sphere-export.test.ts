import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSphereViewSvg, computeSphereExportGeometry } from './sphere-export';

test('computeSphereExportGeometry generates exact 75% latitude ring and 4 diagonal ticks for top/bottom views', () => {
  const top = computeSphereExportGeometry('top', 3, 1000);
  assert.equal(top.center, 500);
  assert.equal(top.sphereRadiusPx, 360);
  assert.ok(Math.abs(top.latRadiusPx - 270) < 1e-6);
  assert.equal(top.radialTicks.length, 4);
  assert.equal(top.latChords.length, 0);
  assert.equal(top.longitudePolylines.length, 0);

  for (const tick of top.radialTicks) {
    const r1 = Math.hypot(tick.x1 - top.center, tick.y1 - top.center);
    const r2 = Math.hypot(tick.x2 - top.center, tick.y2 - top.center);
    assert.ok(Math.abs(r1 - 270) < 1e-6);
    assert.ok(Math.abs(r2 - 360) < 1e-6);
  }
});

test('computeSphereExportGeometry generates symmetric +/-45 longitude arcs and latitude chords for side views', () => {
  const east = computeSphereExportGeometry('east', 5, 1000);
  assert.equal(east.latChords.length, 2);
  assert.equal(east.longitudePolylines.length, 2);
  assert.equal(east.radialTicks.length, 0);

  const [leftArc, rightArc] = east.longitudePolylines;
  assert.equal(leftArc.length, 65);
  assert.equal(rightArc.length, 65);

  const leftMid = leftArc[32];
  const rightMid = rightArc[32];
  assert.ok(Math.abs(leftMid.y - 500) < 1e-6);
  assert.ok(Math.abs(rightMid.y - 500) < 1e-6);
  assert.ok(Math.abs((leftMid.x - 500) + (rightMid.x - 500)) < 1e-6);
});

test('buildSphereViewSvg outputs valid standalone SVG markup scaled to outline thickness', () => {
  const svgTop = buildSphereViewSvg('top', 4, 1024);
  assert.ok(svgTop.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svgTop.includes('width="1024" height="1024"'));
  assert.ok(svgTop.includes('#FFFFFF'));
  assert.ok(svgTop.includes('#000000'));
  assert.equal((svgTop.match(/<circle /g) ?? []).length, 2);
  assert.equal((svgTop.match(/<line /g) ?? []).length, 4);

  const svgThin = buildSphereViewSvg('north', 1, 1024);
  const svgThick = buildSphereViewSvg('north', 8, 1024);
  assert.notEqual(svgThin, svgThick);
  assert.equal((svgThick.match(/<path /g) ?? []).length, 2);
  assert.equal((svgThick.match(/<line /g) ?? []).length, 2);
});

test('computeSphereExportGeometry and buildSphereViewSvg include centered side stickers only when showStickers is enabled', () => {
  const withoutSticker = computeSphereExportGeometry('east', 3, 1024, false);
  assert.equal(withoutSticker.sticker, null);

  const withSticker = computeSphereExportGeometry('east', 3, 1024, true);
  assert.ok(withSticker.sticker !== null);
  assert.equal(withSticker.sticker.label, 'EAST');
  assert.equal(withSticker.sticker.centerX, 512);
  assert.equal(withSticker.sticker.centerY, 512);
  assert.ok(withSticker.sticker.width > 160 && withSticker.sticker.width < 200);
  assert.ok(withSticker.sticker.height > 75 && withSticker.sticker.height < 100);

  const svgOff = buildSphereViewSvg('south', 3, 1024, false);
  assert.equal(svgOff.includes('<text '), false);
  assert.equal(svgOff.includes('SOUTH'), false);

  const svgOn = buildSphereViewSvg('south', 3, 1024, true);
  assert.ok(svgOn.includes('<text '));
  assert.ok(svgOn.includes('>SOUTH</text>'));
  assert.equal((svgOn.match(/<rect /g) ?? []).length, 2);
});

test('computeSphereExportGeometry and buildSphereViewSvg include inscribed cube frame and optional walls', () => {
  const noCube = computeSphereExportGeometry('top', 3, 1000, false, false, true);
  assert.equal(noCube.cube, null);

  const frameOnly = computeSphereExportGeometry('top', 3, 1000, false, true, false);
  assert.ok(frameOnly.cube !== null);
  assert.equal(frameOnly.cube.wallFill, null);
  assert.ok(Math.abs(frameOnly.cube.size - (2 * 360) / Math.sqrt(3)) < 1e-6);

  const withWalls = computeSphereExportGeometry('top', 3, 1000, false, true, true);
  assert.ok(withWalls.cube !== null);
  assert.match(withWalls.cube.wallFill ?? '', /^#[0-9A-F]{6}$/);

  const svgFrame = buildSphereViewSvg('east', 3, 1024, false, true, false);
  assert.equal((svgFrame.match(/<rect /g) ?? []).length, 2);
  assert.ok(svgFrame.includes('fill="none" stroke="#000000"'));

  const svgWallsAndSticker = buildSphereViewSvg('east', 3, 1024, true, true, true);
  assert.equal((svgWallsAndSticker.match(/<rect /g) ?? []).length, 3);
  assert.ok(svgWallsAndSticker.includes('>EAST</text>'));
});

test('computeSphereExportGeometry and buildSphereViewSvg frame Inside View to the exact 90-degree inscribed cube face', () => {
  const bottom = computeSphereExportGeometry('bottom', 3, 1024, true, true, false, true);
  assert.equal(bottom.isInsideView, true);
  assert.ok(Math.abs(bottom.insideLatCircleRadiusPx - (512 * 3) / Math.sqrt(7)) < 1e-6);
  assert.equal(bottom.radialTicks.length, 4);
  for (const tick of bottom.radialTicks) {
    assert.ok(tick.x2 === 0 || tick.x2 === 1024);
    assert.ok(tick.y2 === 0 || tick.y2 === 1024);
    const rStart = Math.hypot(tick.x1 - bottom.center, tick.y1 - bottom.center);
    assert.ok(Math.abs(rStart - bottom.insideLatCircleRadiusPx) < 1e-6);
  }
  assert.ok(bottom.sticker !== null);
  assert.equal(bottom.sticker.label, 'BOTTOM');
  const expectedStickerW = 1024 * Math.tan((15 * Math.PI) / 180) * (480 / 512);
  const expectedStickerH = 1024 * Math.tan((7.5 * Math.PI) / 180) * (224 / 256);
  assert.ok(Math.abs(bottom.sticker.width - expectedStickerW) < 1e-6);
  assert.ok(Math.abs(bottom.sticker.height - expectedStickerH) < 1e-6);
  assert.deepEqual(bottom.cube, { x: 0, y: 0, size: 1024, wallFill: null });

  const svgBottom = buildSphereViewSvg('bottom', 3, 1024, true, true, false, true);
  assert.equal((svgBottom.match(/<circle /g) ?? []).length, 1);
  assert.equal((svgBottom.match(/<line /g) ?? []).length, 4);
  assert.ok(svgBottom.includes('>BOTTOM</text>'));

  // With cube walls ON in Inside View, the solid wall occludes cut lines & inside sticker behind it
  const bottomWalls = computeSphereExportGeometry('bottom', 3, 1024, true, true, true, true);
  assert.equal(bottomWalls.sticker, null);
  assert.equal(bottomWalls.insideLatCircleRadiusPx, 0);
  const svgBottomWalls = buildSphereViewSvg('bottom', 3, 1024, true, true, true, true);
  assert.equal(svgBottomWalls.includes('>BOTTOM</text>'), false);
  assert.match(bottomWalls.cube?.wallFill ?? '', /^#[0-9A-F]{6}$/);

  // Side view in Inside View: 2 curved latitude arcs dipping inward at center and 2 vertical +/-45 meridians at left/right edges
  const north = computeSphereExportGeometry('north', 3, 1024, true, false, false, true);
  assert.equal(north.insideLatArcPolylines.length, 2);
  assert.equal(north.longitudePolylines.length, 2);
  const [topArc, botArc] = north.insideLatArcPolylines;
  const midIdx = Math.floor(topArc.length / 2);
  const expectedMidOffset = 512 * (Math.sqrt(7) / 3);
  assert.ok(Math.abs(topArc[midIdx].x - 512) < 1e-6);
  assert.ok(Math.abs(topArc[midIdx].y - (512 - expectedMidOffset)) < 1e-4);
  assert.ok(Math.abs(botArc[midIdx].y - (512 + expectedMidOffset)) < 1e-4);
});

test('buildSphereViewSvg embeds clipped skin noise texture when active preset is chosen', () => {
  const noise = {
    preset: 'leopard' as const,
    scale: 1,
    contrast: 1,
    seed: 7,
    colorMode: 'color' as const,
    invert: false,
  };
  const svgOut = buildSphereViewSvg('south', 3, 128, true, false, false, false, noise);
  assert.ok(svgOut.includes('<clipPath id="sphere-skin-clip-south">'));
  assert.ok(svgOut.includes('href="data:image/png;base64,'));
  assert.ok(svgOut.includes('>SOUTH</text>'));

  const svgInside = buildSphereViewSvg('bottom', 3, 128, true, true, false, true, noise);
  assert.ok(svgInside.includes('href="data:image/png;base64,'));
  assert.ok(svgInside.includes('>BOTTOM</text>'));

  // Cube walls ON in Inside view occlude sphere skin interior
  const svgInsideWalls = buildSphereViewSvg('bottom', 3, 128, true, true, true, true, noise);
  assert.equal(svgInsideWalls.includes('data:image/png;base64,'), false);
});
