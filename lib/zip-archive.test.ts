import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCrc32, createZipBytes } from './zip-archive';

test('computeCrc32 matches standard IEEE 802.3 CRC-32 test vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(computeCrc32(bytes), 0xcbf43926);
});

test('createZipBytes writes valid PKZIP local headers, central directory, and EOCD records', () => {
  const enc = new TextEncoder();
  const payloadA = enc.encode('<svg>top</svg>');
  const payloadB = enc.encode('<svg>bottom</svg>');
  const zip = createZipBytes([
    { path: 'outside/top.svg', data: payloadA },
    { path: 'inside/bottom.svg', data: payloadB },
  ]);

  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // First local file header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // EOCD at end of archive (22 bytes)
  const eocdOffset = zip.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  assert.equal(view.getUint32(cdOffset, true), 0x02014b50);

  const decoded = new TextDecoder().decode(zip);
  assert.ok(decoded.includes('outside/top.svg'));
  assert.ok(decoded.includes('inside/bottom.svg'));
  assert.ok(decoded.includes('<svg>top</svg>'));
  assert.ok(decoded.includes('<svg>bottom</svg>'));
});
