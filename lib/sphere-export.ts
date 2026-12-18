import {
  clamp,
  generateLongitudeArcPoints,
  getInscribedCubeHalfEdge,
  getInscribedCubeWallFillHex,
  LATITUDE_CUT_DEG,
  type SphereViewId,
} from './sphere-math';
import { SPHERE_STICKER_FACES } from './sphere-stickers';
import {
  DEFAULT_SPHERE_NOISE_CONFIG,
  renderInsideCubeFaceNoiseRgba,
  renderOrthographicSphereNoiseRgba,
  rgbaToPngDataUrl,
  type SphereNoiseConfig,
} from './sphere-noise';

export interface SphereExportSticker {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  strokeWidth: number;
  fontSize: number;
  centerX: number;
  centerY: number;
}

export interface SphereExportCube {
  x: number;
  y: number;
  size: number;
  wallFill: string | null;
}

export interface SphereExportGeometry {
  viewId: SphereViewId;
  isInsideView: boolean;
  sizePx: number;
  center: number;
  sphereRadiusPx: number;
  strokeWidthPx: number;
  latRadiusPx: number;
  latYOffsetPx: number;
  insideLatCircleRadiusPx: number;
  insideLatArcPolylines: Array<Array<{ x: number; y: number }>>;
  radialTicks: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  latChords: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  longitudePolylines: Array<Array<{ x: number; y: number }>>;
  cube: SphereExportCube | null;
  sticker: SphereExportSticker | null;
}

const DEFAULT_EXPORT_SIZE = 1024;
const SPHERE_RADIUS_RATIO = 0.36; // Diameter = 72% of export canvas width
const REFERENCE_VIEWPORT_DIAMETER_PX = 562.5; // 2.0 / 3.2 * 900px
const STICKER_HALF_ANGLE_U_RAD = (15 * Math.PI) / 180;
const STICKER_HALF_ANGLE_V_RAD = (7.5 * Math.PI) / 180;
// Radius in normalized 90-deg cube-face plane for +/-41.41 deg latitude ring: cos(lat)/sin(lat) = 3 / sqrt(7)
const INSIDE_LAT_CIRCLE_NORM_RADIUS = 3 / Math.sqrt(7);

function computeStickerExport(
  viewId: SphereViewId,
  center: number,
  projectionScalePx: number,
  showStickers: boolean,
  isInsideView: boolean,
): SphereExportSticker | null {
  if (!showStickers) return null;
  const face = SPHERE_STICKER_FACES.find((item) => item.id === viewId);
  if (!face) return null;

  const patchWidth =
    2 *
    projectionScalePx *
    (isInsideView
      ? Math.tan(STICKER_HALF_ANGLE_U_RAD)
      : Math.sin(STICKER_HALF_ANGLE_U_RAD));
  const patchHeight =
    2 *
    projectionScalePx *
    (isInsideView
      ? Math.tan(STICKER_HALF_ANGLE_V_RAD)
      : Math.sin(STICKER_HALF_ANGLE_V_RAD));
  const width = patchWidth * (480 / 512);
  const height = patchHeight * (224 / 256);

  return {
    label: face.label,
    x: center - width / 2,
    y: center - height / 2,
    width,
    height,
    rx: patchWidth * (36 / 512),
    strokeWidth: patchWidth * (12 / 512),
    fontSize: patchHeight * (92 / 256),
    centerX: center,
    centerY: center,
  };
}

function computeCubeExport(
  viewId: SphereViewId,
  center: number,
  sphereRadiusPx: number,
  sizePx: number,
  showCube: boolean,
  showCubeWalls: boolean,
  isInsideView: boolean,
): SphereExportCube | null {
  if (!showCube) return null;
  if (isInsideView) {
    return {
      x: 0,
      y: 0,
      size: sizePx,
      wallFill: showCubeWalls ? getInscribedCubeWallFillHex(viewId) : null,
    };
  }
  const half = getInscribedCubeHalfEdge(sphereRadiusPx);
  return {
    x: center - half,
    y: center - half,
    size: half * 2,
    wallFill: showCubeWalls ? getInscribedCubeWallFillHex(viewId) : null,
  };
}

export function computeSphereExportGeometry(
  viewId: SphereViewId,
  outlineWidthPx: number,
  sizePx = DEFAULT_EXPORT_SIZE,
  showStickers = false,
  showCube = false,
  showCubeWalls = false,
  isInsideView = false,
): SphereExportGeometry {
  const safeSize = Math.max(128, Math.round(sizePx));
  const center = safeSize / 2;
  const sphereRadiusPx = safeSize * SPHERE_RADIUS_RATIO;
  const scaleFactor = (sphereRadiusPx * 2) / REFERENCE_VIEWPORT_DIAMETER_PX;
  const strokeWidthPx = clamp(outlineWidthPx, 1, 10) * scaleFactor;

  const latRad = (LATITUDE_CUT_DEG * Math.PI) / 180;
  const latRadiusPx = sphereRadiusPx * Math.cos(latRad); // Exact 0.75 * R
  const latYOffsetPx = sphereRadiusPx * Math.sin(latRad); // ~0.6614 * R
  const cube = computeCubeExport(
    viewId,
    center,
    sphereRadiusPx,
    safeSize,
    showCube,
    showCubeWalls,
    isInsideView,
  );
  const insideOccludedByWall = isInsideView && showCube && showCubeWalls;
  const sticker = insideOccludedByWall
    ? null
    : computeStickerExport(
        viewId,
        center,
        isInsideView ? center : sphereRadiusPx,
        showStickers,
        isInsideView,
      );

  if (isInsideView) {
    if (insideOccludedByWall) {
      return {
        viewId,
        isInsideView: true,
        sizePx: safeSize,
        center,
        sphereRadiusPx,
        strokeWidthPx,
        latRadiusPx,
        latYOffsetPx,
        insideLatCircleRadiusPx: 0,
        insideLatArcPolylines: [],
        radialTicks: [],
        latChords: [],
        longitudePolylines: [],
        cube,
        sticker: null,
      };
    }

    if (viewId === 'top' || viewId === 'bottom') {
      const insideLatCircleRadiusPx = center * INSIDE_LAT_CIRCLE_NORM_RADIUS;
      const radialTicks = [45, 135, 225, 315].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        return {
          x1: center + insideLatCircleRadiusPx * cos,
          y1: center + insideLatCircleRadiusPx * sin,
          x2: center + Math.sign(cos) * center,
          y2: center + Math.sign(sin) * center,
        };
      });

      return {
        viewId,
        isInsideView: true,
        sizePx: safeSize,
        center,
        sphereRadiusPx,
        strokeWidthPx,
        latRadiusPx,
        latYOffsetPx,
        insideLatCircleRadiusPx,
        insideLatArcPolylines: [],
        radialTicks,
        latChords: [],
        longitudePolylines: [],
        cube,
        sticker,
      };
    }

    // Side inside view (90-deg cube face FOV): 2 curved latitude arcs + +/-45 deg meridians along left/right edges
    const tanLat = Math.tan(latRad);
    const maxAzDeg = 32;
    const segments = 96;
    const insideLatArcPolylines = [-1, 1].map((ySign) => {
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= segments; i++) {
        const azDeg = -maxAzDeg + (2 * maxAzDeg * i) / segments;
        const azRad = (azDeg * Math.PI) / 180;
        const nx = Math.tan(azRad);
        const ny = (ySign * tanLat) / Math.cos(azRad);
        pts.push({
          x: center + nx * center,
          y: center + ny * center,
        });
      }
      return pts;
    });

    const longitudePolylines = [
      [
        { x: 0, y: 0 },
        { x: 0, y: safeSize },
      ],
      [
        { x: safeSize, y: 0 },
        { x: safeSize, y: safeSize },
      ],
    ];

    return {
      viewId,
      isInsideView: true,
      sizePx: safeSize,
      center,
      sphereRadiusPx,
      strokeWidthPx,
      latRadiusPx,
      latYOffsetPx,
      insideLatCircleRadiusPx: 0,
      insideLatArcPolylines,
      radialTicks: [],
      latChords: [],
      longitudePolylines,
      cube,
      sticker,
    };
  }

  if (viewId === 'top' || viewId === 'bottom') {
    const anglesDeg = [45, 135, 225, 315];
    const radialTicks = anglesDeg.map((deg) => {
      const rad = (deg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      return {
        x1: center + latRadiusPx * cos,
        y1: center + latRadiusPx * sin,
        x2: center + sphereRadiusPx * cos,
        y2: center + sphereRadiusPx * sin,
      };
    });

    return {
      viewId,
      isInsideView: false,
      sizePx: safeSize,
      center,
      sphereRadiusPx,
      strokeWidthPx,
      latRadiusPx,
      latYOffsetPx,
      insideLatCircleRadiusPx: 0,
      insideLatArcPolylines: [],
      radialTicks,
      latChords: [],
      longitudePolylines: [],
      cube,
      sticker,
    };
  }

  // Side view (north, south, east, west): 2 horizontal latitude chords + 2 front curved +/-45 deg longitude arcs
  const latChords = [
    {
      x1: center - latRadiusPx,
      y1: center - latYOffsetPx,
      x2: center + latRadiusPx,
      y2: center - latYOffsetPx,
    },
    {
      x1: center - latRadiusPx,
      y1: center + latYOffsetPx,
      x2: center + latRadiusPx,
      y2: center + latYOffsetPx,
    },
  ];

  // Camera looks from +Z toward origin in canonical local space, so +45 and -45 sit symmetrically left & right.
  const longitudePolylines = [-45, 45].map((azDeg) => {
    const pts3d = generateLongitudeArcPoints(
      sphereRadiusPx,
      azDeg,
      -LATITUDE_CUT_DEG,
      LATITUDE_CUT_DEG,
      64,
    );
    return pts3d.map((pt) => ({
      x: center + pt.x,
      y: center - pt.y,
    }));
  });

  return {
    viewId,
    isInsideView: false,
    sizePx: safeSize,
    center,
    sphereRadiusPx,
    strokeWidthPx,
    latRadiusPx,
    latYOffsetPx,
    insideLatCircleRadiusPx: 0,
    insideLatArcPolylines: [],
    radialTicks: [],
    latChords,
    longitudePolylines,
    cube,
    sticker,
  };
}

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString();
}

export function buildSphereViewSvg(
  viewId: SphereViewId,
  outlineWidthPx: number,
  sizePx = DEFAULT_EXPORT_SIZE,
  showStickers = false,
  showCube = false,
  showCubeWalls = false,
  isInsideView = false,
  noiseConfig: SphereNoiseConfig = DEFAULT_SPHERE_NOISE_CONFIG,
): string {
  const g = computeSphereExportGeometry(
    viewId,
    outlineWidthPx,
    sizePx,
    showStickers,
    showCube,
    showCubeWalls,
    isInsideView,
  );
  const sw = fmt(g.strokeWidthPx);
  const hasNoise = noiseConfig.preset !== 'none';
  const insideOccludedByWall = g.isInsideView && showCube && showCubeWalls;
  const defs: string[] = [];
  const elements: string[] = [
    `  <rect width="${g.sizePx}" height="${g.sizePx}" fill="#FFFFFF" />`,
  ];

  if (hasNoise && !insideOccludedByWall) {
    const noiseSize = Math.min(g.sizePx, 512);
    if (g.isInsideView) {
      const rgba = renderInsideCubeFaceNoiseRgba(noiseSize, viewId, noiseConfig);
      const dataUrl = rgbaToPngDataUrl(noiseSize, noiseSize, rgba);
      elements.push(
        `  <image href="${dataUrl}" x="0" y="0" width="${g.sizePx}" height="${g.sizePx}" />`,
      );
    } else {
      const noiseCenter = noiseSize / 2;
      const noiseR = noiseSize * SPHERE_RADIUS_RATIO;
      const rgba = renderOrthographicSphereNoiseRgba(
        noiseSize,
        noiseCenter,
        noiseR,
        viewId,
        noiseConfig,
      );
      const dataUrl = rgbaToPngDataUrl(noiseSize, noiseSize, rgba);
      const clipId = `sphere-skin-clip-${viewId}`;
      defs.push(
        `    <clipPath id="${clipId}"><circle cx="${fmt(g.center)}" cy="${fmt(g.center)}" r="${fmt(g.sphereRadiusPx)}" /></clipPath>`,
      );
      elements.push(
        `  <image href="${dataUrl}" x="0" y="0" width="${g.sizePx}" height="${g.sizePx}" clip-path="url(#${clipId})" />`,
      );
    }
  }

  if (g.isInsideView) {
    if (g.insideLatCircleRadiusPx > 0) {
      elements.push(
        `  <circle cx="${fmt(g.center)}" cy="${fmt(g.center)}" r="${fmt(g.insideLatCircleRadiusPx)}" fill="none" stroke="#000000" stroke-width="${sw}" />`,
      );
      for (const tick of g.radialTicks) {
        elements.push(
          `  <line x1="${fmt(tick.x1)}" y1="${fmt(tick.y1)}" x2="${fmt(tick.x2)}" y2="${fmt(tick.y2)}" stroke="#000000" stroke-width="${sw}" stroke-linecap="round" />`,
        );
      }
    } else if (g.insideLatArcPolylines.length > 0) {
      for (const poly of g.insideLatArcPolylines) {
        const d = poly
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(pt.x)} ${fmt(pt.y)}`)
          .join(' ');
        elements.push(
          `  <path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`,
        );
      }
      for (const poly of g.longitudePolylines) {
        const d = poly
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(pt.x)} ${fmt(pt.y)}`)
          .join(' ');
        elements.push(
          `  <path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linecap="square" />`,
        );
      }
    }

    if (g.sticker) {
      const s = g.sticker;
      elements.push(
        `  <rect x="${fmt(s.x)}" y="${fmt(s.y)}" width="${fmt(s.width)}" height="${fmt(s.height)}" rx="${fmt(s.rx)}" fill="#FFFFFF" stroke="#0A0A0A" stroke-width="${fmt(s.strokeWidth)}" />`,
        `  <text x="${fmt(s.centerX)}" y="${fmt(s.centerY)}" fill="#0A0A0A" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="${fmt(s.fontSize)}" font-weight="700" text-anchor="middle" dominant-baseline="central">${s.label}</text>`,
      );
    }

    if (g.cube) {
      const c = g.cube;
      const inset = g.strokeWidthPx / 2;
      if (c.wallFill) {
        elements.push(
          `  <rect x="0" y="0" width="${g.sizePx}" height="${g.sizePx}" fill="${c.wallFill}" />`,
        );
      }
      elements.push(
        `  <rect x="${fmt(inset)}" y="${fmt(inset)}" width="${fmt(g.sizePx - g.strokeWidthPx)}" height="${fmt(g.sizePx - g.strokeWidthPx)}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linejoin="miter" />`,
      );
    }
  } else {
    elements.push(
      `  <circle cx="${fmt(g.center)}" cy="${fmt(g.center)}" r="${fmt(g.sphereRadiusPx)}" fill="${hasNoise ? 'none' : '#FFFFFF'}" stroke="#000000" stroke-width="${sw}" />`,
    );

    if (g.cube) {
      const c = g.cube;
      elements.push(
        `  <rect x="${fmt(c.x)}" y="${fmt(c.y)}" width="${fmt(c.size)}" height="${fmt(c.size)}" fill="${c.wallFill ?? 'none'}" stroke="#000000" stroke-width="${sw}" stroke-linejoin="miter" />`,
      );
    }

    if (viewId === 'top' || viewId === 'bottom') {
      elements.push(
        `  <circle cx="${fmt(g.center)}" cy="${fmt(g.center)}" r="${fmt(g.latRadiusPx)}" fill="none" stroke="#000000" stroke-width="${sw}" />`,
      );
      for (const tick of g.radialTicks) {
        elements.push(
          `  <line x1="${fmt(tick.x1)}" y1="${fmt(tick.y1)}" x2="${fmt(tick.x2)}" y2="${fmt(tick.y2)}" stroke="#000000" stroke-width="${sw}" stroke-linecap="round" />`,
        );
      }
    } else {
      for (const chord of g.latChords) {
        elements.push(
          `  <line x1="${fmt(chord.x1)}" y1="${fmt(chord.y1)}" x2="${fmt(chord.x2)}" y2="${fmt(chord.y2)}" stroke="#000000" stroke-width="${sw}" stroke-linecap="round" />`,
        );
      }
      for (const poly of g.longitudePolylines) {
        const d = poly
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(pt.x)} ${fmt(pt.y)}`)
          .join(' ');
        elements.push(
          `  <path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`,
        );
      }
    }

    if (g.sticker) {
      const s = g.sticker;
      elements.push(
        `  <rect x="${fmt(s.x)}" y="${fmt(s.y)}" width="${fmt(s.width)}" height="${fmt(s.height)}" rx="${fmt(s.rx)}" fill="#FFFFFF" stroke="#0A0A0A" stroke-width="${fmt(s.strokeWidth)}" />`,
        `  <text x="${fmt(s.centerX)}" y="${fmt(s.centerY)}" fill="#0A0A0A" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="${fmt(s.fontSize)}" font-weight="700" text-anchor="middle" dominant-baseline="central">${s.label}</text>`,
      );
    }
  }

  const defsBlock =
    defs.length > 0 ? [`  <defs>`, ...defs, `  </defs>`] : [];

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.sizePx} ${g.sizePx}" width="${g.sizePx}" height="${g.sizePx}">`,
    ...defsBlock,
    ...elements,
    `</svg>`,
  ].join('\n');
}

function drawStickerOnCanvas(
  ctx: CanvasRenderingContext2D,
  s: SphereExportSticker,
): void {
  ctx.beginPath();
  ctx.moveTo(s.x + s.rx, s.y);
  ctx.lineTo(s.x + s.width - s.rx, s.y);
  ctx.quadraticCurveTo(s.x + s.width, s.y, s.x + s.width, s.y + s.rx);
  ctx.lineTo(s.x + s.width, s.y + s.height - s.rx);
  ctx.quadraticCurveTo(
    s.x + s.width,
    s.y + s.height,
    s.x + s.width - s.rx,
    s.y + s.height,
  );
  ctx.lineTo(s.x + s.rx, s.y + s.height);
  ctx.quadraticCurveTo(s.x, s.y + s.height, s.x, s.y + s.height - s.rx);
  ctx.lineTo(s.x, s.y + s.rx);
  ctx.quadraticCurveTo(s.x, s.y, s.x + s.rx, s.y);
  ctx.closePath();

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

export async function renderSphereViewPngBlob(
  viewId: SphereViewId,
  outlineWidthPx: number,
  sizePx = DEFAULT_EXPORT_SIZE,
  showStickers = false,
  showCube = false,
  showCubeWalls = false,
  isInsideView = false,
  noiseConfig: SphereNoiseConfig = DEFAULT_SPHERE_NOISE_CONFIG,
): Promise<Blob> {
  const g = computeSphereExportGeometry(
    viewId,
    outlineWidthPx,
    sizePx,
    showStickers,
    showCube,
    showCubeWalls,
    isInsideView,
  );
  const canvas = document.createElement('canvas');
  canvas.width = g.sizePx;
  canvas.height = g.sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D export canvas');
  }

  const hasNoise = noiseConfig.preset !== 'none';
  const insideOccludedByWall = g.isInsideView && showCube && showCubeWalls;

  if (hasNoise && !insideOccludedByWall) {
    const rgba = g.isInsideView
      ? renderInsideCubeFaceNoiseRgba(g.sizePx, viewId, noiseConfig)
      : renderOrthographicSphereNoiseRgba(
          g.sizePx,
          g.center,
          g.sphereRadiusPx,
          viewId,
          noiseConfig,
        );
    ctx.putImageData(
      new ImageData(new Uint8ClampedArray(rgba), g.sizePx, g.sizePx),
      0,
      0,
    );
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, g.sizePx, g.sizePx);
  }

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = g.strokeWidthPx;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (g.isInsideView) {
    if (g.insideLatCircleRadiusPx > 0) {
      ctx.beginPath();
      ctx.arc(g.center, g.center, g.insideLatCircleRadiusPx, 0, Math.PI * 2);
      ctx.stroke();

      for (const tick of g.radialTicks) {
        ctx.beginPath();
        ctx.moveTo(tick.x1, tick.y1);
        ctx.lineTo(tick.x2, tick.y2);
        ctx.stroke();
      }
    } else if (g.insideLatArcPolylines.length > 0) {
      for (const poly of g.insideLatArcPolylines) {
        if (poly.length === 0) continue;
        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          ctx.lineTo(poly[i].x, poly[i].y);
        }
        ctx.stroke();
      }

      ctx.save();
      ctx.lineCap = 'square';
      for (const poly of g.longitudePolylines) {
        if (poly.length === 0) continue;
        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          ctx.lineTo(poly[i].x, poly[i].y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    if (g.sticker) {
      drawStickerOnCanvas(ctx, g.sticker);
    }

    if (g.cube) {
      const c = g.cube;
      const inset = g.strokeWidthPx / 2;
      ctx.save();
      ctx.lineJoin = 'miter';
      if (c.wallFill) {
        ctx.fillStyle = c.wallFill;
        ctx.fillRect(0, 0, g.sizePx, g.sizePx);
      }
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = g.strokeWidthPx;
      ctx.strokeRect(
        inset,
        inset,
        g.sizePx - g.strokeWidthPx,
        g.sizePx - g.strokeWidthPx,
      );
      ctx.restore();
    }
  } else {
    // Outer sphere silhouette
    ctx.beginPath();
    ctx.arc(g.center, g.center, g.sphereRadiusPx, 0, Math.PI * 2);
    if (!hasNoise) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
    }
    ctx.stroke();

    if (g.cube) {
      const c = g.cube;
      ctx.save();
      ctx.lineJoin = 'miter';
      if (c.wallFill) {
        ctx.fillStyle = c.wallFill;
        ctx.fillRect(c.x, c.y, c.size, c.size);
      }
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = g.strokeWidthPx;
      ctx.strokeRect(c.x, c.y, c.size, c.size);
      ctx.restore();
    }

    if (viewId === 'top' || viewId === 'bottom') {
      ctx.beginPath();
      ctx.arc(g.center, g.center, g.latRadiusPx, 0, Math.PI * 2);
      ctx.stroke();

      for (const tick of g.radialTicks) {
        ctx.beginPath();
        ctx.moveTo(tick.x1, tick.y1);
        ctx.lineTo(tick.x2, tick.y2);
        ctx.stroke();
      }
    } else {
      for (const chord of g.latChords) {
        ctx.beginPath();
        ctx.moveTo(chord.x1, chord.y1);
        ctx.lineTo(chord.x2, chord.y2);
        ctx.stroke();
      }

      for (const poly of g.longitudePolylines) {
        if (poly.length === 0) continue;
        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          ctx.lineTo(poly[i].x, poly[i].y);
        }
        ctx.stroke();
      }
    }

    if (g.sticker) {
      drawStickerOnCanvas(ctx, g.sticker);
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode PNG image'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
