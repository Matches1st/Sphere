import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBulkSphereZipBlob,
  buildBulkZipPlan,
  getBulkZipFilename,
} from './sphere-bulk-export';

function parseZipFileNames(zipBytes: Uint8Array): string[] {
  const view = new DataView(
    zipBytes.buffer,
    zipBytes.byteOffset,
    zipBytes.byteLength,
  );
  const eocdOffset = zipBytes.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  const total = view.getUint16(eocdOffset + 10, true);
  let cursor = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder();
  const names: string[] = [];

  for (let i = 0; i < total; i++) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const nameBytes = zipBytes.subarray(cursor + 46, cursor + 46 + nameLen);
    names.push(decoder.decode(nameBytes));
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}

test('buildBulkZipPlan produces expected filenames for outside, inside, and all scopes', () => {
  assert.equal(getBulkZipFilename('outside'), 'sphere-outside-views.zip');
  assert.equal(getBulkZipFilename('inside'), 'sphere-inside-views.zip');
  assert.equal(getBulkZipFilename('all'), 'sphere-all-views.zip');

  const outsideBoth = buildBulkZipPlan('outside', 'both');
  assert.equal(outsideBoth.length, 12);
  assert.equal(outsideBoth[0].archivePath, 'sphere-top-view.png');
  assert.equal(outsideBoth[1].archivePath, 'sphere-top-view.svg');

  const insideSvg = buildBulkZipPlan('inside', 'svg');
  assert.equal(insideSvg.length, 6);
  assert.ok(insideSvg.every((i) => i.archivePath.endsWith('-inside-view.svg')));

  const allBoth = buildBulkZipPlan('all', 'both');
  assert.equal(allBoth.length, 24);
  assert.equal(allBoth[0].archivePath, 'outside/sphere-top-view.png');
  assert.equal(allBoth[12].archivePath, 'inside/sphere-top-inside-view.png');
});

test('buildBulkSphereZipBlob respects cube/walls toggles in packed SVG archives', async () => {
  const withoutCube = await buildBulkSphereZipBlob({
    scope: 'all',
    format: 'svg',
    outlineWidthPx: 3,
    showStickers: true,
    showCube: false,
    showCubeWalls: false,
  });
  assert.equal(withoutCube.filename, 'sphere-all-views.zip');
  assert.equal(withoutCube.entryCount, 12);

  const bytesOff = new Uint8Array(await withoutCube.blob.arrayBuffer());
  const namesOff = parseZipFileNames(bytesOff);
  assert.equal(namesOff.length, 12);
  assert.ok(namesOff.includes('outside/sphere-south-view.svg'));
  assert.ok(namesOff.includes('inside/sphere-bottom-inside-view.svg'));

  const textOff = new TextDecoder().decode(bytesOff);
  assert.equal(textOff.includes('stroke-linejoin="miter"'), false);

  const withCube = await buildBulkSphereZipBlob({
    scope: 'outside',
    format: 'svg',
    outlineWidthPx: 4,
    showStickers: false,
    showCube: true,
    showCubeWalls: true,
  });
  assert.equal(withCube.filename, 'sphere-outside-views.zip');
  assert.equal(withCube.entryCount, 6);

  const bytesOn = new Uint8Array(await withCube.blob.arrayBuffer());
  const textOn = new TextDecoder().decode(bytesOn);
  assert.ok(textOn.includes('stroke-linejoin="miter"'));
  assert.equal(textOn.includes('>TOP</text>'), false);
});
