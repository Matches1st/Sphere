import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStandaloneSphereHtml } from './sphere-html-export';

test('buildStandaloneSphereHtml outputs a complete self-contained HTML app without the HTML download button', () => {
  const html = buildStandaloneSphereHtml({
    outlineWidthPx: 5,
    isInsideView: false,
    showStickers: false,
    showCube: true,
    showCubeWalls: true,
    noiseConfig: {
      preset: 'leopard',
      scale: 1.2,
      contrast: 1.1,
      seed: 19,
      colorMode: 'color',
      invert: false,
    },
    autoOrbit: true,
    threeImportMapJson: JSON.stringify({
      imports: { three: 'data:text/javascript;base64,Cg==' },
    }),
  });

  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('<title>Sphere</title>'));
  assert.ok(html.includes('data-testid="sphere-specs"'));
  assert.ok(html.includes('data-testid="toggle-stickers-btn"'));
  assert.ok(html.includes('data-testid="toggle-cube-btn"'));
  assert.ok(html.includes('data-testid="toggle-cube-walls-btn"'));
  assert.ok(html.includes('data-testid="noise-menu-btn"'));
  assert.ok(html.includes('data-testid="noise-menu-dialog"'));
  assert.ok(html.includes('data-testid="noise-preset-leopard"'));
  assert.ok(html.includes('aria-label="Top View"'));
  assert.ok(html.includes('aria-label="Inside View"'));
  assert.ok(html.includes('data-testid="view-export-prompt"'));
  assert.ok(html.includes('data-testid="layout-export-btn"'));
  assert.ok(html.includes('data-testid="layout-export-prompt"'));
  assert.ok(html.includes('data-testid="download-panorama-svg-btn"'));
  assert.ok(html.includes('data-testid="download-cross-png-btn"'));
  assert.ok(html.includes('data-testid="download-zip-btn"'));
  assert.ok(html.includes('data-testid="bulk-zip-prompt"'));
  assert.ok(html.includes('data-testid="download-zip-all-btn"'));
  assert.ok(html.includes('"initialOutline":5'));
  assert.ok(html.includes('"initialStickers":false'));
  assert.ok(html.includes('"initialCube":true'));
  assert.ok(html.includes('"initialCubeWalls":true'));
  assert.ok(html.includes('"initialAutoOrbit":true'));
  assert.ok(html.includes('"preset":"leopard"'));
  assert.ok(html.includes('<script type="importmap">'));

  // Crucial requirement: the HTML download button itself must NOT exist inside the exported HTML file
  assert.equal(html.includes('Download HTML'), false);
  assert.equal(html.includes('download-html-btn'), false);
  assert.equal(html.includes('/api/export-html'), false);
});
