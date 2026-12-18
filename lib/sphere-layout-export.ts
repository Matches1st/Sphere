import {
  buildSphereViewSvg,
  renderSphereViewPngBlob,
} from './sphere-export';
import {
  clamp,
  getInscribedCubeHalfEdge,
  getInscribedCubeWallFillHex,
  LATITUDE_CUT_DEG,
  type SphereViewId,
} from './sphere-math';
import {
  DEFAULT_SPHERE_NOISE_CONFIG,
  renderEquirectangularNoiseRgba,
  rgbaToPngDataUrl,
  type SphereNoiseConfig,
} from './sphere-noise';

export type SphereLayoutKind = 'panorama' | 'cross';

export interface CrossTilePlacement {
  viewId: SphereViewId;
  col: number;
  row: number;
}

export interface PanoramaPolygon {
  viewId: SphereViewId;
  wallFill: string | null;
  points: Array<{ x: number; y: number }>;
}

export interface PanoramaStickerBox {
  label: string;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  rx: number;
  strokeWidth: number;
  fontSize: number;
}

export interface SpherePanoramaGeometry {
  widthPx: number;
  heightPx: number;
  isInsideView: boolean;
  strokeWidthPx: number;
  latYTop: number;
  latYBottom: number;
  lonXs: number[];
  cubeFaces: PanoramaPolygon[];
  cubeEdgePolylines: Array<Array<{ x: number; y: number }>>;
  stickers: PanoramaStickerBox[];
}

const DEFAULT_CROSS_TILE_SIZE = 512;
const DEFAULT_PANORAMA_WIDTH = 2048;

/**
 * Returns the 4x3 unfolded box cross placements.
 * Inside mode places EAST | SOUTH | WEST | NORTH left-to-right (true interior look-around order);
 * Outside mode places WEST | SOUTH | EAST | NORTH left-to-right (exterior unfolded box order).
 */
export function getCrossLayoutPlacements(
  isInsideView: boolean,
): CrossTilePlacement[] {
  const middleRow: [SphereViewId, SphereViewId, SphereViewId, SphereViewId] =
    isInsideView
      ? ['east', 'south', 'west', 'north']
      : ['west', 'south', 'east', 'north'];

  return [
    { viewId: 'top', col: 1, row: 0 },
    { viewId: middleRow[0], col: 0, row: 1 },
    { viewId: middleRow[1], col: 1, row: 1 },
    { viewId: middleRow[2], col: 2, row: 1 },
    { viewId: middleRow[3], col: 3, row: 1 },
    { viewId: 'bottom', col: 1, row: 2 },
  ];
}

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function stripOuterSvgWrapper(svgMarkup: string): string {
  const firstNewline = svgMarkup.indexOf('\n');
  const lastTag = svgMarkup.lastIndexOf('</svg>');
  if (firstNewline === -1 || lastTag === -1) return svgMarkup;
  return svgMarkup.slice(firstNewline + 1, lastTag);
}

export function buildSphereCrossSvg(
  outlineWidthPx: number,
  tileSizePx = DEFAULT_CROSS_TILE_SIZE,
  showStickers = false,
  showCube = false,
  showCubeWalls = false,
  isInsideView = false,
  noiseConfig: SphereNoiseConfig = DEFAULT_SPHERE_NOISE_CONFIG,
): string {
  const tile = Math.max(128, Math.round(tileSizePx));
  const totalW = tile * 4;
  const totalH = tile * 3;
  const placements = getCrossLayoutPlacements(isInsideView);

  const defs: string[] = [
    `    <clipPath id="cross-tile-clip"><rect x="0" y="0" width="${tile}" height="${tile}" /></clipPath>`,
  ];
  const groups: string[] = [];

  for (const slot of placements) {
    const ox = slot.col * tile;
    const oy = slot.row * tile;
    const tileSvg = buildSphereViewSvg(
      slot.viewId,
      outlineWidthPx,
      tile,
      showStickers,
      showCube,
      showCubeWalls,
      isInsideView,
      noiseConfig,
    );
    const inner = stripOuterSvgWrapper(tileSvg);
    const foldBorder = showCube
      ? ''
      : `\n    <rect x="0.75" y="0.75" width="${fmt(tile - 1.5)}" height="${fmt(tile - 1.5)}" fill="none" stroke="#D4D4D4" stroke-width="1.5" />`;

    groups.push(
      `  <g transform="translate(${ox}, ${oy})" clip-path="url(#cross-tile-clip)">\n${inner}${foldBorder}\n  </g>`,
    );
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}">`,
    `  <defs>`,
    ...defs,
    `  </defs>`,
    `  <rect width="${totalW}" height="${totalH}" fill="#FFFFFF" />`,
    ...groups,
    `</svg>`,
  ].join('\n');
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
): void {
  const r = Math.min(rx, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function renderSphereCrossPngBlob(
  outlineWidthPx: number,
  tileSizePx = DEFAULT_CROSS_TILE_SIZE,
  showStickers = false,
  showCube = false,
  showCubeWalls = false,
  isInsideView = false,
  noiseConfig: SphereNoiseConfig = DEFAULT_SPHERE_NOISE_CONFIG,
): Promise<Blob> {
  const tile = Math.max(128, Math.round(tileSizePx));
  const totalW = tile * 4;
  const totalH = tile * 3;
  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D cross export canvas');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalW, totalH);

  const placements = getCrossLayoutPlacements(isInsideView);
  for (const slot of placements) {
    const ox = slot.col * tile;
    const oy = slot.row * tile;
    const tileBlob = await renderSphereViewPngBlob(
      slot.viewId,
      outlineWidthPx,
      tile,
      showStickers,
      showCube,
      showCubeWalls,
      isInsideView,
      noiseConfig,
    );
    const bitmap = await createImageBitmap(tileBlob);
    ctx.drawImage(bitmap, ox, oy, tile, tile);
    bitmap.close();

    if (!showCube) {
      ctx.save();
      ctx.strokeStyle = '#D4D4D4';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox + 0.75, oy + 0.75, tile - 1.5, tile - 1.5);
      ctx.restore();
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode box cross PNG image'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

function projectPointToEquirectangular(
  x: number,
  y: number,
  z: number,
  widthPx: number,
  heightPx: number,
  isInsideView: boolean,
): { x: number; y: number } {
  const len = Math.hypot(x, y, z) || 1;
  const nx = x / len;
  const ny = clamp(y / len, -1, 1);
  const nz = z / len;

  const azRad = Math.atan2(nx, nz); // [-PI, PI], 0 at +Z (South)
  const latRad = Math.asin(ny); // [-PI/2, PI/2]

  const u = isInsideView
    ? 0.5 - azRad / (2 * Math.PI)
    : 0.5 + azRad / (2 * Math.PI);
  const v = 0.5 - latRad / Math.PI;

  return {
    x: u * widthPx,
    y: v * heightPx,
  };
}

function sampleCubeEdgeEquirectangular(
  p0: [number, number, number],
  p1: [number, number, number],
  widthPx: number,
  heightPx: number,
  isInsideView: boolean,
  steps = 48,
): Array<Array<{ x: number; y: number }>> {
  const segments: Array<Array<{ x: number; y: number }>> = [];
  let current: Array<{ x: number; y: number }> = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = p0[0] + (p1[0] - p0[0]) * t;
    const py = p0[1] + (p1[1] - p0[1]) * t;
    const pz = p0[2] + (p1[2] - p0[2]) * t;
    const pt = projectPointToEquirectangular(
      px,
      py,
      pz,
      widthPx,
      heightPx,
      isInsideView,
    );

    if (current.length > 0) {
      const prev = current[current.length - 1];
      if (Math.abs(pt.x - prev.x) > widthPx * 0.5) {
        // Handle wrapping cleanly across the +/-180 deg North seam
        const wrapDir = pt.x > prev.x ? -1 : 1;
        const shiftedNextX = pt.x + wrapDir * widthPx;
        const edgeX = wrapDir > 0 ? widthPx : 0;
        const frac = (edgeX - prev.x) / (shiftedNextX - prev.x || 1);
        const edgeY = prev.y + (pt.y - prev.y) * frac;
        current.push({ x: edgeX, y: edgeY });
        segments.push(current);

        const oppEdgeX = wrapDir > 0 ? 0 : widthPx;
        current = [{ x: oppEdgeX, y: edgeY }];
      }
    }
    current.push(pt);
  }

  if (current.length > 1) {
    segments.push(current);
  }
  return segments;
}

function buildCubeFacePolygons(
  widthPx: number,
  heightPx: number,
  isInsideView: boolean,
  showCubeWalls: boolean,
): PanoramaPolygon[] {
  const fillOf = (id: SphereViewId) =>
    showCubeWalls ? getInscribedCubeWallFillHex(id) : null;

  // Sample horizon y(x) for top (+Y) and bottom (-Y) cube faces across u in [0, 1]
  const steps = 192;
  const topHorizonPts: Array<{ x: number; y: number }> = [];
  const bottomHorizonPts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const xPx = u * widthPx;
    const azRad = isInsideView
      ? (0.5 - u) * 2 * Math.PI
      : (u - 0.5) * 2 * Math.PI;
    // On a top/bottom cube edge |y|=h, horizontal dist = h/max(|sin az|, |cos az|), so tan(lat) = max(|sin az|, |cos az|)
    const denom = Math.max(Math.abs(Math.sin(azRad)), Math.abs(Math.cos(azRad)));
    const latCubeTop = Math.atan(denom);
    const vTop = 0.5 - latCubeTop / Math.PI;
    const vBot = 0.5 + latCubeTop / Math.PI;
    topHorizonPts.push({ x: xPx, y: vTop * heightPx });
    bottomHorizonPts.push({ x: xPx, y: vBot * heightPx });
  }

  const sliceHorizon = (uStart: number, uEnd: number, horizon: Array<{ x: number; y: number }>) => {
    const i0 = Math.round(uStart * steps);
    const i1 = Math.round(uEnd * steps);
    return horizon.slice(i0, i1 + 1);
  };

  const makeSideQuad = (
    viewId: SphereViewId,
    uStart: number,
    uEnd: number,
  ): PanoramaPolygon => {
    const topEdge = sliceHorizon(uStart, uEnd, topHorizonPts);
    const botEdge = sliceHorizon(uStart, uEnd, bottomHorizonPts).reverse();
    return {
      viewId,
      wallFill: fillOf(viewId),
      points: [...topEdge, ...botEdge],
    };
  };

  const leftSideId: SphereViewId = isInsideView ? 'east' : 'west';
  const rightSideId: SphereViewId = isInsideView ? 'west' : 'east';

  return [
    {
      viewId: 'top',
      wallFill: fillOf('top'),
      points: [
        { x: 0, y: 0 },
        { x: widthPx, y: 0 },
        ...[...topHorizonPts].reverse(),
      ],
    },
    {
      viewId: 'bottom',
      wallFill: fillOf('bottom'),
      points: [
        ...bottomHorizonPts,
        { x: widthPx, y: heightPx },
        { x: 0, y: heightPx },
      ],
    },
    makeSideQuad(leftSideId, 1 / 8, 3 / 8),
    makeSideQuad('south', 3 / 8, 5 / 8),
    makeSideQuad(rightSideId, 5 / 8, 7 / 8),
    makeSideQuad('north', 0, 1 / 8),
    makeSideQuad('north', 7 / 8, 1),
  ];
}

export function computeSpherePanoramaGeometry(
  outlineWidthPx: number,
  widthPx = DEFAULT_PANORAMA_WIDTH,
  showStickers = false,
  showCube = false,
  showCubeWalls = false,
  isInsideView = true,
): SpherePanoramaGeometry {
  const safeW = Math.max(512, Math.round(widthPx));
  const safeH = Math.round(safeW / 2);
  const strokeWidthPx = clamp(outlineWidthPx, 1, 10) * (safeH / 900);

  const latYTop = safeH * (0.5 - LATITUDE_CUT_DEG / 180);
  const latYBottom = safeH * (0.5 + LATITUDE_CUT_DEG / 180);
  const lonXs = [1 / 8, 3 / 8, 5 / 8, 7 / 8].map((f) => f * safeW);

  const cubeFaces = showCube
    ? buildCubeFacePolygons(safeW, safeH, isInsideView, showCubeWalls)
    : [];

  const cubeEdgePolylines: Array<Array<{ x: number; y: number }>> = [];
  if (showCube) {
    const h = getInscribedCubeHalfEdge(1);
    const edges: Array<[[number, number, number], [number, number, number]]> = [
      // 4 top edges
      [[-h, h, -h], [h, h, -h]],
      [[h, h, -h], [h, h, h]],
      [[h, h, h], [-h, h, h]],
      [[-h, h, h], [-h, h, -h]],
      // 4 bottom edges
      [[-h, -h, -h], [h, -h, -h]],
      [[h, -h, -h], [h, -h, h]],
      [[h, -h, h], [-h, -h, h]],
      [[-h, -h, h], [-h, -h, -h]],
      // 4 vertical edges
      [[-h, -h, -h], [-h, h, -h]],
      [[h, -h, -h], [h, h, -h]],
      [[h, -h, h], [h, h, h]],
      [[-h, -h, h], [-h, h, h]],
    ];
    for (const [p0, p1] of edges) {
      cubeEdgePolylines.push(
        ...sampleCubeEdgeEquirectangular(p0, p1, safeW, safeH, isInsideView),
      );
    }
  }

  const insideOccludedByWall = isInsideView && showCube && showCubeWalls;
  const stickers: PanoramaStickerBox[] = [];
  if (showStickers && !insideOccludedByWall) {
    const patchW = (30 / 360) * safeW;
    const patchH = (15 / 180) * safeH;
    const w = patchW * (480 / 512);
    const h = patchH * (224 / 256);
    const rx = patchW * (36 / 512);
    const sw = patchW * (12 / 512);
    const fontSize = patchH * (92 / 256);

    const eqItems: Array<{ label: string; cx: number }> = [
      { label: isInsideView ? 'EAST' : 'WEST', cx: safeW * 0.25 },
      { label: 'SOUTH', cx: safeW * 0.5 },
      { label: isInsideView ? 'WEST' : 'EAST', cx: safeW * 0.75 },
      { label: 'NORTH', cx: 0 },
      { label: 'NORTH', cx: safeW },
    ];
    for (const item of eqItems) {
      stickers.push({
        label: item.label,
        centerX: item.cx,
        centerY: safeH * 0.5,
        width: w,
        height: h,
        rx,
        strokeWidth: sw,
        fontSize,
      });
    }

    // Polar TOP & BOTTOM stickers centered cleanly inside the polar cap regions
    stickers.push(
      {
        label: 'TOP',
        centerX: safeW * 0.5,
        centerY: safeH * 0.055,
        width: w,
        height: h,
        rx,
        strokeWidth: sw,
        fontSize,
      },
      {
        label: 'BOTTOM',
        centerX: safeW * 0.5,
        centerY: safeH * 0.945,
        width: w,
        height: h,
        rx,
        strokeWidth: sw,
        fontSize,
      },
    );
  }

  return {
    widthPx: safeW,
    heightPx: safeH,
    isInsideView,
    strokeWidthPx,
    latYTop,
    latYBottom,
    lonXs,
    cubeFaces,
    cubeEdgePolylines,
    stickers,
  };
}

export function buildSpherePanoramaSvg(
  outlineWidthPx: number,
  widthPx = DEFAULT_PANORAMA_WIDTH,
  showStickers = false,
  showCube = false,
  showCubeWalls = false,
  isInsideView = true,
  noiseConfig: SphereNoiseConfig = DEFAULT_SPHERE_NOISE_CONFIG,
): string {
  const g = computeSpherePanoramaGeometry(
    outlineWidthPx,
    widthPx,
    showStickers,
    showCube,
    showCubeWalls,
    isInsideView,
  );
  const sw = fmt(g.strokeWidthPx);
  const elements: string[] = [
    `  <rect width="${g.widthPx}" height="${g.heightPx}" fill="#FFFFFF" />`,
  ];
  const hasNoise =
    noiseConfig.preset !== 'none' && !(isInsideView && showCube && showCubeWalls);
  if (hasNoise) {
    const noiseW = Math.min(g.widthPx, 1024);
    const noiseH = Math.round(noiseW / 2);
    const rgba = renderEquirectangularNoiseRgba(
      noiseW,
      noiseH,
      noiseConfig,
      g.isInsideView,
    );
    const dataUrl = rgbaToPngDataUrl(noiseW, noiseH, rgba);
    elements.push(
      `  <image href="${dataUrl}" x="0" y="0" width="${g.widthPx}" height="${g.heightPx}" />`,
    );
  }

  const drawCutLinesAndStickers = () => {
    elements.push(
      `  <line x1="0" y1="${fmt(g.latYTop)}" x2="${g.widthPx}" y2="${fmt(g.latYTop)}" stroke="#000000" stroke-width="${sw}" />`,
      `  <line x1="0" y1="${fmt(g.latYBottom)}" x2="${g.widthPx}" y2="${fmt(g.latYBottom)}" stroke="#000000" stroke-width="${sw}" />`,
    );
    for (const lx of g.lonXs) {
      elements.push(
        `  <line x1="${fmt(lx)}" y1="${fmt(g.latYTop)}" x2="${fmt(lx)}" y2="${fmt(g.latYBottom)}" stroke="#000000" stroke-width="${sw}" stroke-linecap="round" />`,
      );
    }
    for (const s of g.stickers) {
      const sx = s.centerX - s.width / 2;
      const sy = s.centerY - s.height / 2;
      elements.push(
        `  <rect x="${fmt(sx)}" y="${fmt(sy)}" width="${fmt(s.width)}" height="${fmt(s.height)}" rx="${fmt(s.rx)}" fill="#FFFFFF" stroke="#0A0A0A" stroke-width="${fmt(s.strokeWidth)}" />`,
        `  <text x="${fmt(s.centerX)}" y="${fmt(s.centerY)}" fill="#0A0A0A" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="${fmt(s.fontSize)}" font-weight="700" text-anchor="middle" dominant-baseline="central">${s.label}</text>`,
      );
    }
  };

  const drawCubeWalls = () => {
    for (const face of g.cubeFaces) {
      if (!face.wallFill) continue;
      const d =
        face.points
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(pt.x)} ${fmt(pt.y)}`)
          .join(' ') + ' Z';
      elements.push(`  <path d="${d}" fill="${face.wallFill}" stroke="none" />`);
    }
  };

  const drawCubeEdges = () => {
    for (const poly of g.cubeEdgePolylines) {
      const d = poly
        .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(pt.x)} ${fmt(pt.y)}`)
        .join(' ');
      elements.push(
        `  <path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`,
      );
    }
  };

  if (g.isInsideView) {
    if (!(showCube && showCubeWalls)) {
      drawCutLinesAndStickers();
    }
    if (showCube) {
      drawCubeWalls();
      drawCubeEdges();
    }
  } else {
    if (showCube) {
      drawCubeWalls();
      drawCubeEdges();
    }
    drawCutLinesAndStickers();
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.widthPx} ${g.heightPx}" width="${g.widthPx}" height="${g.heightPx}">`,
    ...elements,
    `</svg>`,
  ].join('\n');
}

export async function renderSpherePanoramaPngBlob(
  outlineWidthPx: number,
  widthPx = DEFAULT_PANORAMA_WIDTH,
  showStickers = false,
  showCube = false,
  showCubeWalls = false,
  isInsideView = true,
  noiseConfig: SphereNoiseConfig = DEFAULT_SPHERE_NOISE_CONFIG,
): Promise<Blob> {
  const g = computeSpherePanoramaGeometry(
    outlineWidthPx,
    widthPx,
    showStickers,
    showCube,
    showCubeWalls,
    isInsideView,
  );
  const canvas = document.createElement('canvas');
  canvas.width = g.widthPx;
  canvas.height = g.heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D panorama export canvas');
  }

  const hasNoise =
    noiseConfig.preset !== 'none' && !(isInsideView && showCube && showCubeWalls);
  if (hasNoise) {
    const rgba = renderEquirectangularNoiseRgba(
      g.widthPx,
      g.heightPx,
      noiseConfig,
      g.isInsideView,
    );
    ctx.putImageData(
      new ImageData(new Uint8ClampedArray(rgba), g.widthPx, g.heightPx),
      0,
      0,
    );
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, g.widthPx, g.heightPx);
  }

  const drawCutLinesAndStickers = () => {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = g.strokeWidthPx;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(0, g.latYTop);
    ctx.lineTo(g.widthPx, g.latYTop);
    ctx.moveTo(0, g.latYBottom);
    ctx.lineTo(g.widthPx, g.latYBottom);
    ctx.stroke();

    for (const lx of g.lonXs) {
      ctx.beginPath();
      ctx.moveTo(lx, g.latYTop);
      ctx.lineTo(lx, g.latYBottom);
      ctx.stroke();
    }

    for (const s of g.stickers) {
      const sx = s.centerX - s.width / 2;
      const sy = s.centerY - s.height / 2;
      drawRoundedRectPath(ctx, sx, sy, s.width, s.height, s.rx);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = s.strokeWidth;
      ctx.strokeStyle = '#0A0A0A';
      ctx.stroke();

      ctx.fillStyle = '#0A0A0A';
      ctx.font = `700 ${s.fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.label, s.centerX, s.centerY + s.fontSize * 0.04);
    }
  };

  const drawCubeWalls = () => {
    for (const face of g.cubeFaces) {
      if (!face.wallFill || face.points.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(face.points[0].x, face.points[0].y);
      for (let i = 1; i < face.points.length; i++) {
        ctx.lineTo(face.points[i].x, face.points[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = face.wallFill;
      ctx.fill();
    }
  };

  const drawCubeEdges = () => {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = g.strokeWidthPx;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const poly of g.cubeEdgePolylines) {
      if (poly.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.stroke();
    }
  };

  if (g.isInsideView) {
    if (!(showCube && showCubeWalls)) {
      drawCutLinesAndStickers();
    }
    if (showCube) {
      drawCubeWalls();
      drawCubeEdges();
    }
  } else {
    if (showCube) {
      drawCubeWalls();
      drawCubeEdges();
    }
    drawCutLinesAndStickers();
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode panorama PNG image'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}
