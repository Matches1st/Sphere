import {
  clamp,
  generateInscribedCubeEdgePositions,
  getInscribedCubeHalfEdge,
  getInscribedCubeWallFillHex,
  LATITUDE_CUT_DEG,
  LATITUDE_CUT_DEGS,
  LONGITUDE_CUT_AZIMUTHS_DEG,
  SPHERE_VIEW_PRESETS,
} from './sphere-math';
import { SPHERE_STICKER_FACES } from './sphere-stickers';
import {
  DEFAULT_SPHERE_NOISE_CONFIG,
  SPHERE_NOISE_PRESETS,
  type SphereNoiseConfig,
} from './sphere-noise';

export interface StandaloneHtmlOptions {
  outlineWidthPx: number;
  isInsideView: boolean;
  showStickers?: boolean;
  showCube?: boolean;
  showCubeWalls?: boolean;
  noiseConfig?: SphereNoiseConfig;
  autoOrbit: boolean;
  threeImportMapJson: string;
}

const LAT_Y = Math.sin(Math.acos(0.75));
const LAT_X = 0.75;
const DIAG_OUT = Math.SQRT1_2;
const DIAG_IN = LAT_X * DIAG_OUT;
const ARC_CTRL_X = 2 * DIAG_OUT - DIAG_IN;

function renderThumbnailSvg(viewId: string): string {
  if (viewId === 'inside') {
    return `<svg viewBox="-1.2 -1.2 2.4 2.4" class="thumb-svg" aria-hidden="true">
      <rect x="-1.02" y="-1.02" width="2.04" height="2.04" rx="0.28" class="thumb-fill" stroke="currentColor" stroke-width="0.115" />
      <path d="M -0.92 -0.58 Q 0 -0.26 0.92 -0.58" fill="none" stroke="currentColor" stroke-width="0.095" />
      <path d="M -0.92 0.58 Q 0 0.26 0.92 0.58" fill="none" stroke="currentColor" stroke-width="0.095" />
      <path d="M -0.54 -0.49 Q -0.42 0 -0.54 0.49" fill="none" stroke="currentColor" stroke-width="0.09" />
      <path d="M 0.54 -0.49 Q 0.42 0 0.54 0.49" fill="none" stroke="currentColor" stroke-width="0.09" />
    </svg>`;
  }

  if (viewId === 'top' || viewId === 'bottom') {
    return `<svg viewBox="-1.2 -1.2 2.4 2.4" class="thumb-svg" aria-hidden="true">
      <circle cx="0" cy="0" r="1" class="thumb-fill thumb-outer" stroke="currentColor" stroke-width="0.115" />
      <circle cx="0" cy="0" r="${LAT_X}" fill="none" stroke="currentColor" stroke-width="0.095" />
      <line x1="${-DIAG_OUT}" y1="${-DIAG_OUT}" x2="${-DIAG_IN}" y2="${-DIAG_IN}" stroke="currentColor" stroke-width="0.095" />
      <line x1="${DIAG_OUT}" y1="${-DIAG_OUT}" x2="${DIAG_IN}" y2="${-DIAG_IN}" stroke="currentColor" stroke-width="0.095" />
      <line x1="${-DIAG_OUT}" y1="${DIAG_OUT}" x2="${-DIAG_IN}" y2="${DIAG_IN}" stroke="currentColor" stroke-width="0.095" />
      <line x1="${DIAG_OUT}" y1="${DIAG_OUT}" x2="${DIAG_IN}" y2="${DIAG_IN}" stroke="currentColor" stroke-width="0.095" />
    </svg>`;
  }

  return `<svg viewBox="-1.2 -1.2 2.4 2.4" class="thumb-svg" aria-hidden="true">
    <circle cx="0" cy="0" r="1" class="thumb-fill thumb-outer" stroke="currentColor" stroke-width="0.115" />
    <line x1="${-LAT_X}" y1="${-LAT_Y}" x2="${LAT_X}" y2="${-LAT_Y}" stroke="currentColor" stroke-width="0.095" />
    <line x1="${-LAT_X}" y1="${LAT_Y}" x2="${LAT_X}" y2="${LAT_Y}" stroke="currentColor" stroke-width="0.095" />
    <path d="M ${-DIAG_IN} ${-LAT_Y} Q ${-ARC_CTRL_X} 0 ${-DIAG_IN} ${LAT_Y}" fill="none" stroke="currentColor" stroke-width="0.095" />
    <path d="M ${DIAG_IN} ${-LAT_Y} Q ${ARC_CTRL_X} 0 ${DIAG_IN} ${LAT_Y}" fill="none" stroke="currentColor" stroke-width="0.095" />
  </svg>`;
}

export function buildStandaloneSphereHtml(options: StandaloneHtmlOptions): string {
  const initialOutline = clamp(options.outlineWidthPx || 3, 1, 10);
  const initialInside = Boolean(options.isInsideView);
  const initialStickers = options.showStickers !== false;
  const initialCube = Boolean(options.showCube);
  const initialCubeWalls = Boolean(options.showCubeWalls);
  const initialAutoOrbit = Boolean(options.autoOrbit);
  const initialNoise: SphereNoiseConfig = options.noiseConfig
    ? { ...options.noiseConfig }
    : { ...DEFAULT_SPHERE_NOISE_CONFIG };
  const activeNoiseMeta =
    SPHERE_NOISE_PRESETS.find((p) => p.id === initialNoise.preset) ??
    SPHERE_NOISE_PRESETS[0];

  const compassButtonsHtml = SPHERE_VIEW_PRESETS.map(
    (preset) => `
      <button
        type="button"
        class="view-btn"
        data-view-id="${preset.id}"
        data-az="${preset.azimuthDeg}"
        data-el="${preset.elevationDeg}"
        aria-label="${preset.label}"
      >
        ${renderThumbnailSvg(preset.id)}
        <span class="view-label">${preset.label}</span>
      </button>`,
  ).join('\n');

  const renderNoiseButtonsHtml = (category: 'animal' | 'math') =>
    SPHERE_NOISE_PRESETS.filter((p) => p.category === category)
      .map(
        (p) => `
        <button type="button" class="noise-preset-btn${initialNoise.preset === p.id ? ' active' : ''}" data-noise-preset="${p.id}" data-testid="noise-preset-${p.id}" aria-pressed="${initialNoise.preset === p.id}">
          <span class="noise-swatch" style="background:${p.swatchBg}" aria-hidden="true"></span>
          <span class="noise-preset-text">
            <span class="noise-preset-label">${p.label}</span>
            <span class="noise-preset-sub">${p.subtitle}</span>
          </span>
        </button>`,
      )
      .join('\n');

  const cubeWallFills: Record<string, string> = {};
  for (const preset of SPHERE_VIEW_PRESETS) {
    cubeWallFills[preset.id] = getInscribedCubeWallFillHex(preset.id);
  }

  const configJson = JSON.stringify({
    initialOutline,
    initialInside,
    initialStickers,
    initialCube,
    initialCubeWalls,
    initialAutoOrbit,
    initialNoise,
    noisePresets: SPHERE_NOISE_PRESETS,
    latDeg: LATITUDE_CUT_DEG,
    latDegs: LATITUDE_CUT_DEGS,
    lonAzimuths: LONGITUDE_CUT_AZIMUTHS_DEG,
    presets: SPHERE_VIEW_PRESETS,
    stickerFaces: SPHERE_STICKER_FACES,
    cubeHalfEdge: getInscribedCubeHalfEdge(1),
    cubeEdgePositions: generateInscribedCubeEdgePositions(1),
    cubeWallFills,
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Sphere</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #ffffff;
      color: #0a0a0a;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    button, input { font-family: inherit; }
    .app-root {
      position: relative;
      width: 100vw;
      height: 100dvh;
      overflow: hidden;
      background: #ffffff;
    }
    .canvas-host {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      touch-action: none;
      cursor: grab;
    }
    .canvas-host.dragging { cursor: grabbing; }
    .canvas-host canvas { display: block; width: 100%; height: 100%; }

    /* Permanent Left F3 Specs HUD */
    .f3-aside {
      pointer-events: none;
      position: fixed;
      top: 12px;
      left: 12px;
      z-index: 10;
      width: 224px;
      user-select: none;
    }
    .f3-card {
      border-radius: 8px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: rgba(255, 255, 255, 0.88);
      backdrop-filter: blur(2px);
      padding: 8px 10px;
    }
    .f3-header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      border-bottom: 1px solid rgba(10, 10, 10, 0.1);
      padding-bottom: 6px;
      margin-bottom: 6px;
    }
    .f3-title {
      font-size: 14px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: #0a0a0a;
    }
    .f3-sub {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 9.5px;
      color: #525252;
    }
    .f3-body {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 9.5px;
      line-height: 1.45;
      color: #262626;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .f3-section + .f3-section {
      margin-top: 6px;
      padding-top: 6px;
      border-top: 1px solid rgba(10, 10, 10, 0.1);
    }
    .f3-row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
    }
    .f3-k { color: #737373; }
    .f3-v-strong { font-weight: 600; color: #0a0a0a; }
    .desktop-only { display: none; }

    /* Right Compass View Grid */
    .views-nav {
      position: fixed;
      top: 12px;
      right: 12px;
      z-index: 20;
      display: grid;
      grid-template-columns: repeat(2, auto);
      gap: 6px;
    }
    .view-btn {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      width: 62px;
      height: 62px;
      padding: 4px;
      border-radius: 12px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: #ffffff;
      color: #171717;
      cursor: pointer;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .view-btn:hover {
      border-color: rgba(10, 10, 10, 0.4);
      background: #fafafa;
    }
    .view-btn.active {
      border-color: #0a0a0a;
      background: #0a0a0a;
      color: #ffffff;
    }
    .thumb-svg {
      width: 28px;
      height: 28px;
      flex-shrink: 0;
    }
    .thumb-fill { fill: #ffffff; }
    .view-btn.active .thumb-fill { fill: #0a0a0a; }
    .app-root[data-inside="on"] .thumb-outer { stroke-dasharray: 0.18 0.12; }
    .view-label {
      font-size: 9px;
      font-weight: 500;
      line-height: 1;
      letter-spacing: -0.02em;
      white-space: nowrap;
    }

    /* Bottom Collapsible Dock */
    .dock-wrap {
      pointer-events: none;
      position: fixed;
      left: 0;
      right: 0;
      bottom: 12px;
      z-index: 20;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 0 12px;
    }
    .dock-toggle {
      pointer-events: auto;
      margin-bottom: 4px;
      display: inline-flex;
      min-height: 28px;
      align-items: center;
      gap: 6px;
      border-radius: 6px 6px 0 0;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: #ffffff;
      padding: 2px 10px;
      font-size: 11px;
      font-weight: 500;
      color: #404040;
      cursor: pointer;
    }
    .dock-toggle:hover {
      border-color: rgba(10, 10, 10, 0.35);
      color: #0a0a0a;
    }
    .dock-panel {
      pointer-events: auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px 16px;
      border-radius: 12px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: #ffffff;
      padding: 8px 16px;
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.06);
    }
    .dock-panel[hidden] { display: none; }
    .slider-group {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .slider-label {
      font-size: 12px;
      font-weight: 500;
      color: #404040;
    }
    .outline-slider {
      width: 96px;
      height: 6px;
      accent-color: #0a0a0a;
      cursor: pointer;
    }
    .slider-val {
      width: 36px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      color: #525252;
      font-variant-numeric: tabular-nums;
    }
    .btn-group {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .dock-btn {
      display: inline-flex;
      min-height: 36px;
      align-items: center;
      gap: 6px;
      border-radius: 8px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: #ffffff;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 500;
      color: #262626;
      cursor: pointer;
      white-space: nowrap;
    }
    .dock-btn:hover {
      border-color: rgba(10, 10, 10, 0.35);
      background: #fafafa;
    }
    .dock-btn.active {
      border-color: #0a0a0a;
      background: #0a0a0a;
      color: #ffffff;
    }
    .dock-btn[hidden], .f3-row[hidden] { display: none; }

    /* Right-click View Export Prompt (SVG / PNG) */
    .export-backdrop {
      position: fixed;
      inset: 0;
      z-index: 30;
    }
    .export-backdrop[hidden], .export-dialog[hidden] { display: none; }
    .export-dialog {
      position: fixed;
      z-index: 40;
      width: 276px;
      border-radius: 12px;
      border: 1px solid rgba(10, 10, 10, 0.2);
      background: #ffffff;
      padding: 14px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.12);
    }
    .export-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }
    .export-meta {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .export-thumb-box {
      display: flex;
      width: 40px;
      height: 40px;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: #ffffff;
      flex-shrink: 0;
    }
    .export-title {
      font-size: 12px;
      font-weight: 600;
      color: #0a0a0a;
    }
    .export-sub {
      margin-top: 2px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 10px;
      color: #737373;
    }
    .export-close {
      border: none;
      background: transparent;
      color: #737373;
      padding: 4px;
      border-radius: 6px;
      cursor: pointer;
      line-height: 1;
      font-size: 14px;
    }
    .export-close:hover { background: #f5f5f5; color: #0a0a0a; }
    .export-actions {
      margin-top: 12px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .export-action-primary {
      min-height: 36px;
      border-radius: 8px;
      border: 1px solid #0a0a0a;
      background: #0a0a0a;
      color: #ffffff;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .export-action-primary:hover { background: #262626; }
    .export-action-secondary {
      min-height: 36px;
      border-radius: 8px;
      border: 1px solid rgba(10, 10, 10, 0.2);
      background: #ffffff;
      color: #0a0a0a;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .export-action-secondary:hover { border-color: #0a0a0a; background: #fafafa; }

    /* Bulk ZIP Dialog */
    .zip-dialog {
      position: fixed;
      left: 12px;
      right: 12px;
      bottom: 96px;
      z-index: 40;
      max-width: 336px;
      margin: 0 auto;
      border-radius: 12px;
      border: 1px solid rgba(10, 10, 10, 0.2);
      background: #ffffff;
      padding: 16px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.12);
    }
    .zip-dialog[hidden] { display: none; }
    .zip-format-row {
      margin-top: 12px;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
    }
    .zip-format-btn {
      min-height: 32px;
      border-radius: 8px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: #ffffff;
      color: #262626;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
    }
    .zip-format-btn:hover { border-color: rgba(10, 10, 10, 0.35); background: #fafafa; }
    .zip-format-btn.active { border-color: #0a0a0a; background: #0a0a0a; color: #ffffff; }
    .zip-scope-list {
      margin-top: 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .zip-scope-btn, .zip-scope-primary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 36px;
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .zip-scope-btn {
      border: 1px solid rgba(10, 10, 10, 0.2);
      background: #ffffff;
      color: #0a0a0a;
    }
    .zip-scope-btn:hover { border-color: #0a0a0a; background: #fafafa; }
    .zip-scope-primary {
      border: 1px solid #0a0a0a;
      background: #0a0a0a;
      color: #ffffff;
    }
    .zip-scope-primary:hover { background: #262626; }
    .zip-scope-count {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 10px;
      color: #737373;
    }
    .zip-scope-primary .zip-scope-count { color: #d4d4d4; }
    .layout-card-list {
      margin-top: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .layout-card {
      border-radius: 8px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: rgba(250, 250, 250, 0.7);
      padding: 10px;
    }
    .layout-card-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .layout-card-title {
      font-size: 12px;
      font-weight: 600;
      color: #0a0a0a;
    }
    .layout-card-dim {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 10px;
      color: #737373;
    }
    .layout-card-actions {
      margin-top: 8px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }

    /* Skin Noise Generator Menu */
    .noise-dialog {
      max-width: 444px;
      max-height: calc(100dvh - 132px);
      overflow-y: auto;
    }
    .noise-none-btn {
      margin-top: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 32px;
      padding: 4px 10px;
      border-radius: 8px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: #ffffff;
      color: #262626;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .noise-none-btn:hover { border-color: rgba(10, 10, 10, 0.35); background: #fafafa; }
    .noise-none-btn.active { border-color: #0a0a0a; background: #0a0a0a; color: #ffffff; }
    .noise-sec { margin-top: 12px; }
    .noise-sec-title {
      margin-bottom: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #737373;
    }
    .noise-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    .noise-preset-btn {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: #ffffff;
      color: #171717;
      text-align: left;
      cursor: pointer;
    }
    .noise-preset-btn:hover { border-color: rgba(10, 10, 10, 0.35); background: #fafafa; }
    .noise-preset-btn.active { border-color: #0a0a0a; background: #0a0a0a; color: #ffffff; }
    .noise-swatch {
      width: 14px;
      height: 14px;
      border-radius: 4px;
      border: 1px solid rgba(10, 10, 10, 0.25);
      flex-shrink: 0;
    }
    .noise-preset-text { display: flex; flex-direction: column; min-width: 0; }
    .noise-preset-label {
      font-size: 12px;
      font-weight: 500;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .noise-preset-sub {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 9.5px;
      color: #737373;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .noise-preset-btn.active .noise-preset-sub { color: #d4d4d4; }
    .noise-controls {
      margin-top: 12px;
      padding-top: 12px;
      border-top: 1px solid rgba(10, 10, 10, 0.1);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .noise-ctrl-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .noise-ctrl-lbl {
      width: 64px;
      font-size: 12px;
      font-weight: 500;
      color: #404040;
    }
    .noise-ctrl-slider {
      flex: 1;
      height: 6px;
      accent-color: #0a0a0a;
      cursor: pointer;
    }
    .noise-ctrl-val {
      width: 40px;
      text-align: right;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      color: #525252;
      font-variant-numeric: tabular-nums;
    }
    .noise-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 4px;
    }
    .noise-pill-grp { display: inline-flex; align-items: center; gap: 4px; }
    .noise-sm-btn {
      min-height: 32px;
      padding: 4px 8px;
      border-radius: 8px;
      border: 1px solid rgba(10, 10, 10, 0.15);
      background: #ffffff;
      color: #262626;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
    }
    .noise-sm-btn:hover { border-color: rgba(10, 10, 10, 0.35); background: #fafafa; }
    .noise-sm-btn.active { border-color: #0a0a0a; background: #0a0a0a; color: #ffffff; }
    .noise-seed-val {
      width: 56px;
      text-align: center;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      color: #404040;
      font-variant-numeric: tabular-nums;
    }

    @media (min-width: 640px) {
      .f3-aside { top: 20px; left: 20px; width: 298px; }
      .f3-card { padding: 12px 14px; }
      .f3-title { font-size: 18px; }
      .f3-sub { font-size: 11px; }
      .f3-body { font-size: 11px; }
      .f3-section + .f3-section { margin-top: 8px; padding-top: 8px; }
      .desktop-only { display: flex; }
      .views-nav { top: 50%; right: 20px; transform: translateY(-50%); gap: 8px; }
      .view-btn { width: 78px; height: 78px; gap: 4px; padding: 6px; }
      .thumb-svg { width: 36px; height: 36px; }
      .view-label { font-size: 11px; letter-spacing: 0; }
      .dock-wrap { bottom: 20px; padding: 0 24px; }
      .dock-toggle { margin-bottom: 6px; min-height: 32px; padding: 4px 12px; font-size: 12px; }
      .dock-panel { gap: 10px 20px; padding: 10px 20px; }
      .outline-slider { width: 112px; }
    }
    @media (min-width: 1200px) {
      .dock-panel { flex-wrap: nowrap; }
    }
  </style>
</head>
<body>
  <main id="app-root" class="app-root" data-inside="${initialInside ? 'on' : 'off'}" data-stickers="${initialStickers ? 'on' : 'off'}" data-cube="${initialCube ? 'on' : 'off'}" data-cube-walls="${initialCube && initialCubeWalls ? 'on' : 'off'}" data-noise="${initialNoise.preset}" data-outline="${initialOutline}" data-auto-orbit="${initialAutoOrbit ? 'on' : 'off'}">
    <div id="canvas-host" class="canvas-host" aria-label="Interactive 3D white sphere with a black outline and permanent latitude and longitude lines in a white void. Drag to orbit."></div>

    <aside class="f3-aside" aria-label="Sphere specifications" data-testid="sphere-specs">
      <div class="f3-card">
        <div class="f3-header">
          <h1 class="f3-title">Sphere</h1>
          <span class="f3-sub">F3 Spec Overlay</span>
        </div>
        <div class="f3-body">
          <div class="f3-section">
            <div class="f3-row"><span class="f3-k">Mode</span><span id="spec-mode" class="f3-v-strong">Outside (Ortho)</span></div>
            <div class="f3-row"><span class="f3-k">Az / El</span><span id="spec-az-el" class="f3-v-strong">000.0° / 0.0°</span></div>
            <div class="f3-row"><span id="spec-zoom-label" class="f3-k">Zoom</span><span id="spec-zoom">1.00×</span></div>
            <div class="f3-row"><span class="f3-k">Facing</span><span id="spec-facing">South (+Z)</span></div>
            <div class="f3-row desktop-only"><span class="f3-k">XYZ</span><span id="spec-xyz">0.00, 0.00, 5.00</span></div>
            <div class="f3-row desktop-only"><span class="f3-k">Look</span><span id="spec-look">0.00, 0.00, -1.00</span></div>
          </div>
          <div class="f3-section">
            <div class="f3-row"><span class="f3-k">Visible Surface</span><span id="spec-visible">50.0% hemisphere</span></div>
            <div class="f3-row"><span class="f3-k">Horizon Edge</span><span id="spec-horizon">Equator (0.0°)</span></div>
            <div class="f3-row desktop-only"><span class="f3-k">Radius / Dia</span><span>1.00 / 2.00 u</span></div>
            <div class="f3-row desktop-only"><span class="f3-k">Fill / Void</span><span>#FFFFFF / #FFFFFF</span></div>
          </div>
          <div class="f3-section">
            <div class="f3-row"><span class="f3-k">Latitude Lines</span><span>2 (±41.41° · 75% R)</span></div>
            <div class="f3-row"><span class="f3-k">Longitude Lines</span><span>4 (45/135/225/315°)</span></div>
            <div class="f3-row desktop-only"><span class="f3-k">Longitude Span</span><span>[-41.41°, +41.41°]</span></div>
            <div class="f3-row"><span class="f3-k">Line Thickness</span><span id="spec-thickness">${initialOutline.toFixed(1)} px (synced)</span></div>
            <div class="f3-row desktop-only"><span class="f3-k">Auto-Orbit</span><span id="spec-orbit">${initialAutoOrbit ? 'Active' : 'Off'}</span></div>
            <div class="f3-row desktop-only"><span class="f3-k">Side Stickers</span><span id="spec-stickers">${initialStickers ? 'On (6 faces)' : 'Off'}</span></div>
            <div class="f3-row"><span class="f3-k">Inscribed Cube</span><span id="spec-cube" data-testid="spec-cube">${initialCube ? (initialCubeWalls ? 'On (Walls)' : 'On (Frame)') : 'Off'}</span></div>
            <div id="spec-cube-dim-row" class="f3-row desktop-only"${initialCube ? '' : ' hidden'}><span class="f3-k">Cube Edge / Diag</span><span>1.15 / 2.00 u</span></div>
            <div class="f3-row"><span class="f3-k">Skin Noise</span><span id="spec-noise" data-testid="spec-noise">${initialNoise.preset === 'none' ? 'Solid White' : `${activeNoiseMeta.label} (${initialNoise.scale.toFixed(1)}×)`}</span></div>
          </div>
        </div>
      </div>
    </aside>

    <nav class="views-nav" aria-label="Compass sphere views">
      ${compassButtonsHtml}
      <button type="button" id="inside-view-btn" class="view-btn" aria-label="Inside View" aria-pressed="${initialInside ? 'true' : 'false'}">
        ${renderThumbnailSvg('inside')}
        <span class="view-label">Inside View</span>
      </button>
    </nav>

    <div id="export-backdrop" class="export-backdrop" hidden></div>
    <section id="export-dialog" class="export-dialog" role="dialog" aria-label="Download view" data-testid="view-export-prompt" hidden>
      <div class="export-head">
        <div class="export-meta">
          <div id="export-thumb-box" class="export-thumb-box"></div>
          <div>
            <h2 id="export-title" class="export-title">Download View?</h2>
            <p id="export-sub" class="export-sub">3px · 1024×1024</p>
          </div>
        </div>
        <button type="button" id="export-close" class="export-close" aria-label="Close download prompt">✕</button>
      </div>
      <div class="export-actions">
        <button type="button" id="export-svg-btn" class="export-action-primary" data-testid="download-svg-btn">SVG</button>
        <button type="button" id="export-png-btn" class="export-action-secondary" data-testid="download-png-btn">PNG</button>
      </div>
    </section>

    <section id="zip-dialog" class="zip-dialog" role="dialog" aria-label="Download views ZIP" data-testid="bulk-zip-prompt" hidden>
      <div class="export-head">
        <div>
          <h2 class="export-title">Download Views ZIP</h2>
          <p id="zip-sub" class="export-sub">3px · 1024×1024</p>
        </div>
        <button type="button" id="zip-close" class="export-close" aria-label="Close ZIP download dialog">✕</button>
      </div>
      <div class="zip-format-row" role="group" aria-label="ZIP export format">
        <button type="button" class="zip-format-btn active" data-zip-fmt="both" data-testid="zip-format-both" aria-pressed="true">PNG + SVG</button>
        <button type="button" class="zip-format-btn" data-zip-fmt="png" data-testid="zip-format-png" aria-pressed="false">PNG Only</button>
        <button type="button" class="zip-format-btn" data-zip-fmt="svg" data-testid="zip-format-svg" aria-pressed="false">SVG Only</button>
      </div>
      <div class="zip-scope-list">
        <button type="button" id="zip-outside-btn" class="zip-scope-btn" data-testid="download-zip-outside-btn">
          <span>Outside Views (6)</span>
          <span class="zip-scope-count" data-zip-count="6">12 files</span>
        </button>
        <button type="button" id="zip-inside-btn" class="zip-scope-btn" data-zip-count="6" data-testid="download-zip-inside-btn">
          <span>Inside Views (6)</span>
          <span class="zip-scope-count" data-zip-count="6">12 files</span>
        </button>
        <button type="button" id="zip-all-btn" class="zip-scope-primary" data-testid="download-zip-all-btn">
          <span>All Views — Outside + Inside (12)</span>
          <span class="zip-scope-count" data-zip-count="12">24 files</span>
        </button>
      </div>
    </section>

    <section id="layout-dialog" class="zip-dialog" role="dialog" aria-label="Download Panorama or Box Cross" data-testid="layout-export-prompt" hidden>
      <div class="export-head">
        <div>
          <h2 class="export-title">Panorama &amp; Box Cross</h2>
          <p id="layout-sub" class="export-sub">outside · 3px</p>
        </div>
        <button type="button" id="layout-close" class="export-close" aria-label="Close panorama and cross dialog">✕</button>
      </div>
      <div class="zip-format-row" style="grid-template-columns: 1fr 1fr;" role="group" aria-label="Layout perspective">
        <button type="button" class="zip-format-btn active" data-layout-persp="outside" data-testid="layout-perspective-outside" aria-pressed="true">Outside</button>
        <button type="button" class="zip-format-btn" data-layout-persp="inside" data-testid="layout-perspective-inside" aria-pressed="false">Inside</button>
      </div>
      <div class="layout-card-list">
        <div class="layout-card">
          <div class="layout-card-head">
            <span class="layout-card-title">360° Panorama</span>
            <span class="layout-card-dim">2048×1024</span>
          </div>
          <div class="layout-card-actions">
            <button type="button" id="layout-pano-svg" class="export-action-primary" data-testid="download-panorama-svg-btn">SVG</button>
            <button type="button" id="layout-pano-png" class="export-action-secondary" data-testid="download-panorama-png-btn">PNG</button>
          </div>
        </div>
        <div class="layout-card">
          <div class="layout-card-head">
            <span class="layout-card-title">Box Cross</span>
            <span class="layout-card-dim">2048×1536 · 4×3</span>
          </div>
          <div class="layout-card-actions">
            <button type="button" id="layout-cross-svg" class="export-action-primary" data-testid="download-cross-svg-btn">SVG</button>
            <button type="button" id="layout-cross-png" class="export-action-secondary" data-testid="download-cross-png-btn">PNG</button>
          </div>
        </div>
      </div>
    </section>

    <section id="noise-dialog" class="zip-dialog noise-dialog" role="dialog" aria-label="Sphere skin noise generator" data-testid="noise-menu-dialog" hidden>
      <div class="export-head">
        <div>
          <h2 class="export-title">Sphere Skin Noise</h2>
          <p id="noise-sub" class="export-sub">Solid White · Seamless 3D S² field</p>
        </div>
        <button type="button" id="noise-close" class="export-close" aria-label="Close skin noise menu">✕</button>
      </div>
      <button type="button" id="noise-none-btn" class="noise-none-btn${initialNoise.preset === 'none' ? ' active' : ''}" data-noise-preset="none" data-testid="noise-preset-none" aria-pressed="${initialNoise.preset === 'none'}">
        <span style="display:inline-flex;align-items:center;gap:8px;"><span class="noise-swatch" style="background:#ffffff;width:12px;height:12px;" aria-hidden="true"></span><span>Solid White (Off)</span></span>
        <span style="font-family:ui-monospace,monospace;font-size:10px;opacity:0.75;">default</span>
      </button>
      <div class="noise-sec">
        <div class="noise-sec-title">Animal Coats</div>
        <div class="noise-grid">${renderNoiseButtonsHtml('animal')}</div>
      </div>
      <div class="noise-sec">
        <div class="noise-sec-title">Mathematical Noise</div>
        <div class="noise-grid">${renderNoiseButtonsHtml('math')}</div>
      </div>
      <div class="noise-controls">
        <div class="noise-ctrl-row">
          <label for="noise-scale-slider" class="noise-ctrl-lbl">Scale</label>
          <input id="noise-scale-slider" data-testid="noise-scale-slider" class="noise-ctrl-slider" type="range" min="0.5" max="2.5" step="0.1" value="${initialNoise.scale}" />
          <span id="noise-scale-val" class="noise-ctrl-val">${initialNoise.scale.toFixed(1)}×</span>
        </div>
        <div class="noise-ctrl-row">
          <label for="noise-contrast-slider" class="noise-ctrl-lbl">Contrast</label>
          <input id="noise-contrast-slider" data-testid="noise-contrast-slider" class="noise-ctrl-slider" type="range" min="0.6" max="2.0" step="0.1" value="${initialNoise.contrast}" />
          <span id="noise-contrast-val" class="noise-ctrl-val">${initialNoise.contrast.toFixed(1)}×</span>
        </div>
        <div class="noise-bar">
          <div class="noise-pill-grp">
            <button type="button" id="noise-seed-prev" class="noise-sm-btn" aria-label="Previous noise seed">−</button>
            <span id="noise-seed-value" data-testid="noise-seed-value" class="noise-seed-val">Seed ${initialNoise.seed}</span>
            <button type="button" id="noise-seed-next" class="noise-sm-btn" aria-label="Next noise seed">+</button>
            <button type="button" id="noise-shuffle-btn" data-testid="noise-shuffle-btn" class="noise-sm-btn" aria-label="Randomize noise seed">Shuffle</button>
          </div>
          <div class="noise-pill-grp">
            <button type="button" id="noise-color-btn" data-testid="noise-color-btn" class="noise-sm-btn${initialNoise.colorMode === 'color' ? ' active' : ''}" aria-pressed="${initialNoise.colorMode === 'color'}">Color</button>
            <button type="button" id="noise-mono-btn" data-testid="noise-mono-btn" class="noise-sm-btn${initialNoise.colorMode === 'mono' ? ' active' : ''}" aria-pressed="${initialNoise.colorMode === 'mono'}">Mono</button>
            <button type="button" id="noise-invert-btn" data-testid="noise-invert-btn" class="noise-sm-btn${initialNoise.invert ? ' active' : ''}" aria-pressed="${initialNoise.invert}">Invert</button>
          </div>
        </div>
      </div>
    </section>

    <div class="dock-wrap">
      <button type="button" id="dock-toggle" class="dock-toggle" aria-expanded="true" aria-label="Hide controls">Hide Controls</button>
      <section id="dock-panel" class="dock-panel" aria-label="Sphere controls">
        <div class="slider-group">
          <label for="outline-width-slider" class="slider-label">Outline</label>
          <input id="outline-width-slider" class="outline-slider" type="range" min="1" max="10" step="0.5" value="${initialOutline}" />
          <span id="outline-value" class="slider-val">${initialOutline}px</span>
        </div>
        <div class="btn-group">
          <button type="button" id="stickers-btn" class="dock-btn" data-testid="toggle-stickers-btn" aria-label="Toggle side stickers" aria-pressed="${initialStickers ? 'true' : 'false'}">Stickers</button>
          <button type="button" id="cube-btn" class="dock-btn" data-testid="toggle-cube-btn" aria-label="Toggle inscribed cube" aria-pressed="${initialCube ? 'true' : 'false'}">Cube</button>
          <button type="button" id="walls-btn" class="dock-btn" data-testid="toggle-cube-walls-btn" aria-label="Toggle cube walls" aria-pressed="${initialCubeWalls ? 'true' : 'false'}"${initialCube ? '' : ' hidden'}>Walls</button>
          <button type="button" id="orbit-btn" class="dock-btn" aria-pressed="${initialAutoOrbit ? 'true' : 'false'}">Orbit</button>
          <button type="button" id="reset-btn" class="dock-btn">Reset</button>
          <button type="button" id="noise-menu-btn" class="dock-btn" data-testid="noise-menu-btn" aria-label="Sphere skin noise" aria-expanded="false">${initialNoise.preset === 'none' ? 'Skin' : activeNoiseMeta.label}</button>
          <button type="button" id="layout-export-btn" class="dock-btn" data-testid="layout-export-btn" aria-label="Panorama and Box Cross" aria-expanded="false">Panorama &amp; Cross</button>
          <button type="button" id="download-zip-btn" class="dock-btn" data-testid="download-zip-btn" aria-label="Download views ZIP" aria-expanded="false">Download ZIP</button>
        </div>
      </section>
    </div>
  </main>

  <script id="sphere-config" type="application/json">${configJson}</script>
  <script type="importmap">${options.threeImportMapJson}</script>
  <script type="module">
    import * as THREE from 'three';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    import { Line2 } from 'three/addons/lines/Line2.js';
    import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
    import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
    import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
    import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';

    const CFG = JSON.parse(document.getElementById('sphere-config').textContent);
    const SPHERE_RADIUS = 1;
    const OUTSIDE_DISTANCE = 5;
    const INSIDE_DISTANCE = 0.01;
    const ORTHO_BASE_HEIGHT = 3.2;
    const INSIDE_FOV = 104;

    const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

    function cartesianToOrbitalAngles(x, y, z) {
      const distance = Math.hypot(x, y, z);
      if (distance <= 1e-6) return { azimuthDeg: 0, elevationDeg: 0, distance: 0 };
      let azimuthDeg = (Math.atan2(x, z) * 180) / Math.PI;
      if (azimuthDeg < 0) azimuthDeg += 360;
      if (Math.abs(azimuthDeg - 360) < 1e-6 || Math.abs(azimuthDeg) < 1e-6) azimuthDeg = 0;
      let elevationDeg = (Math.asin(clamp(y / distance, -1, 1)) * 180) / Math.PI;
      if (Math.abs(elevationDeg) < 1e-6) elevationDeg = 0;
      return { azimuthDeg, elevationDeg, distance };
    }

    function orbitalAnglesToCartesian(azimuthDeg, elevationDeg, radius) {
      const azRad = (azimuthDeg * Math.PI) / 180;
      const elRad = (clamp(elevationDeg, -89.98, 89.98) * Math.PI) / 180;
      const cosEl = Math.cos(elRad);
      return {
        x: radius * cosEl * Math.sin(azRad),
        y: radius * Math.sin(elRad),
        z: radius * cosEl * Math.cos(azRad),
      };
    }

    function formatAzimuth(deg) {
      const norm = ((deg % 360) + 360) % 360;
      const rounded = Math.round(norm * 10) / 10;
      const wrapped = rounded >= 360 ? 0 : rounded;
      return wrapped.toFixed(1).padStart(5, '0') + '°';
    }

    function formatElevation(deg) {
      const rounded = Math.round(clamp(deg, -90, 90) * 10) / 10;
      if (Math.abs(rounded) < 0.05) return '0.0°';
      return (rounded > 0 ? '+' : '-') + Math.abs(rounded).toFixed(1) + '°';
    }

    function getFacingLabel(az, el) {
      if (el >= 67.5) return 'Top (+Y)';
      if (el <= -67.5) return 'Bottom (-Y)';
      const n = ((az % 360) + 360) % 360;
      if (n >= 45 && n < 135) return 'East (+X)';
      if (n >= 135 && n < 225) return 'North (-Z)';
      if (n >= 225 && n < 315) return 'West (-X)';
      return 'South (+Z)';
    }

    function computeOrthoFrustum(baseH, aspect) {
      const safeAspect = Math.max(aspect, 0.1);
      const effectiveHeight = safeAspect < 1 ? baseH / safeAspect : baseH;
      return {
        halfWidth: (effectiveHeight * safeAspect) / 2,
        halfHeight: effectiveHeight / 2,
        effectiveHeight,
      };
    }

    function computeOrthoOutlineScale(radius, effectiveH, zoom, viewportH, px) {
      if (radius <= 0 || px <= 0 || viewportH <= 0 || effectiveH <= 0 || zoom <= 0) return 1;
      const worldPerPx = effectiveH / (viewportH * zoom);
      return clamp(1 + (px * worldPerPx) / radius, 1.001, 1.5);
    }

    function generateLatitudeCirclePoints(radius, latDeg, segments = 128) {
      const latRad = (latDeg * Math.PI) / 180;
      const ringRadius = Math.cos(latRad) * radius;
      const y = Math.sin(latRad) * radius;
      const pts = [];
      for (let i = 0; i < segments; i++) {
        const theta = (i / segments) * Math.PI * 2;
        pts.push({ x: Math.cos(theta) * ringRadius, y, z: Math.sin(theta) * ringRadius });
      }
      return pts;
    }

    function generateLongitudeArcPoints(radius, azimuthDeg, minLatDeg, maxLatDeg, segments = 64) {
      const azRad = (azimuthDeg * Math.PI) / 180;
      const cosAz = Math.cos(azRad);
      const sinAz = Math.sin(azRad);
      const lo = Math.min(minLatDeg, maxLatDeg);
      const hi = Math.max(minLatDeg, maxLatDeg);
      const pts = [];
      for (let i = 0; i <= segments; i++) {
        const latRad = ((lo + (hi - lo) * (i / segments)) * Math.PI) / 180;
        const cosLat = Math.cos(latRad);
        pts.push({ x: cosLat * sinAz * radius, y: Math.sin(latRad) * radius, z: cosLat * cosAz * radius });
      }
      return pts;
    }

    function detectSoftwareGl() {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    }

    let outlineWidthPx = CFG.initialOutline;
    let isInsideView = CFG.initialInside;
    let showStickers = CFG.initialStickers;
    let showCube = CFG.initialCube;
    let showCubeWalls = CFG.initialCubeWalls;
    let autoOrbit = CFG.initialAutoOrbit;
    let noiseConfig = { ...CFG.initialNoise };
    let controlsOpen = true;
    let exportPreset = null;

    const appRoot = document.getElementById('app-root');
    const host = document.getElementById('canvas-host');
    const specMode = document.getElementById('spec-mode');
    const specAzEl = document.getElementById('spec-az-el');
    const specZoomLabel = document.getElementById('spec-zoom-label');
    const specZoom = document.getElementById('spec-zoom');
    const specFacing = document.getElementById('spec-facing');
    const specXyz = document.getElementById('spec-xyz');
    const specLook = document.getElementById('spec-look');
    const specVisible = document.getElementById('spec-visible');
    const specHorizon = document.getElementById('spec-horizon');
    const specThickness = document.getElementById('spec-thickness');
    const specOrbit = document.getElementById('spec-orbit');
    const specStickers = document.getElementById('spec-stickers');
    const specCube = document.getElementById('spec-cube');
    const specCubeDimRow = document.getElementById('spec-cube-dim-row');
    const specNoise = document.getElementById('spec-noise');
    const insideBtn = document.getElementById('inside-view-btn');
    const stickersBtn = document.getElementById('stickers-btn');
    const cubeBtn = document.getElementById('cube-btn');
    const wallsBtn = document.getElementById('walls-btn');
    const orbitBtn = document.getElementById('orbit-btn');
    const resetBtn = document.getElementById('reset-btn');
    const dockToggle = document.getElementById('dock-toggle');
    const dockPanel = document.getElementById('dock-panel');
    const outlineSlider = document.getElementById('outline-width-slider');
    const outlineValue = document.getElementById('outline-value');
    const viewButtons = Array.from(document.querySelectorAll('.view-btn[data-view-id]'));

    const exportBackdrop = document.getElementById('export-backdrop');
    const exportDialog = document.getElementById('export-dialog');
    const exportThumbBox = document.getElementById('export-thumb-box');
    const exportTitle = document.getElementById('export-title');
    const exportSub = document.getElementById('export-sub');
    const exportClose = document.getElementById('export-close');
    const exportSvgBtn = document.getElementById('export-svg-btn');
    const exportPngBtn = document.getElementById('export-png-btn');

    const zipDialog = document.getElementById('zip-dialog');
    const zipSub = document.getElementById('zip-sub');
    const zipClose = document.getElementById('zip-close');
    const downloadZipBtn = document.getElementById('download-zip-btn');
    const zipOutsideBtn = document.getElementById('zip-outside-btn');
    const zipInsideBtn = document.getElementById('zip-inside-btn');
    const zipAllBtn = document.getElementById('zip-all-btn');
    const zipFormatButtons = Array.from(document.querySelectorAll('.zip-format-btn[data-zip-fmt]'));
    let bulkZipFormat = 'both';
    let bulkZipBusy = false;

    const layoutDialog = document.getElementById('layout-dialog');
    const layoutSub = document.getElementById('layout-sub');
    const layoutClose = document.getElementById('layout-close');
    const layoutExportBtn = document.getElementById('layout-export-btn');
    const layoutPerspButtons = Array.from(document.querySelectorAll('[data-layout-persp]'));
    const layoutPanoSvgBtn = document.getElementById('layout-pano-svg');
    const layoutPanoPngBtn = document.getElementById('layout-pano-png');
    const layoutCrossSvgBtn = document.getElementById('layout-cross-svg');
    const layoutCrossPngBtn = document.getElementById('layout-cross-png');
    let layoutPerspective = isInsideView ? 'inside' : 'outside';
    let layoutBusy = false;

    const noiseDialog = document.getElementById('noise-dialog');
    const noiseSub = document.getElementById('noise-sub');
    const noiseClose = document.getElementById('noise-close');
    const noiseMenuBtn = document.getElementById('noise-menu-btn');
    const noisePresetButtons = Array.from(document.querySelectorAll('[data-noise-preset]'));
    const noiseScaleSlider = document.getElementById('noise-scale-slider');
    const noiseScaleVal = document.getElementById('noise-scale-val');
    const noiseContrastSlider = document.getElementById('noise-contrast-slider');
    const noiseContrastVal = document.getElementById('noise-contrast-val');
    const noiseSeedPrev = document.getElementById('noise-seed-prev');
    const noiseSeedNext = document.getElementById('noise-seed-next');
    const noiseSeedVal = document.getElementById('noise-seed-value');
    const noiseShuffleBtn = document.getElementById('noise-shuffle-btn');
    const noiseColorBtn = document.getElementById('noise-color-btn');
    const noiseMonoBtn = document.getElementById('noise-mono-btn');
    const noiseInvertBtn = document.getElementById('noise-invert-btn');

    // Seamless S^2 spherical noise evaluation
    function hashUint3(ix, iy, iz, seed) {
      let h = Math.imul(ix | 0, 374761393);
      h = (h + Math.imul(iy | 0, 668265263)) | 0;
      h = (h + Math.imul(iz | 0, 2147483647)) | 0;
      h = (h + Math.imul(seed | 0, 1597334677)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return (h ^ (h >>> 16)) >>> 0;
    }
    const hashFloat3 = (ix, iy, iz, seed) => hashUint3(ix, iy, iz, seed) / 4294967296;
    const GRAD3 = [[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]];
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerpN = (a, b, t) => a + (b - a) * t;
    function smoothstepN(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1); return t * t * (3 - 2 * t); }
    function gradDot(ix, iy, iz, dx, dy, dz, seed) { const g = GRAD3[hashUint3(ix, iy, iz, seed) % 12]; return g[0] * dx + g[1] * dy + g[2] * dz; }
    function perlin3D(x, y, z, seed) {
      const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      const xf = x - X, yf = y - Y, zf = z - Z, u = fade(xf), v = fade(yf), w = fade(zf);
      const nx00 = lerpN(gradDot(X,Y,Z,xf,yf,zf,seed), gradDot(X+1,Y,Z,xf-1,yf,zf,seed), u);
      const nx10 = lerpN(gradDot(X,Y+1,Z,xf,yf-1,zf,seed), gradDot(X+1,Y+1,Z,xf-1,yf-1,zf,seed), u);
      const nx01 = lerpN(gradDot(X,Y,Z+1,xf,yf,zf-1,seed), gradDot(X+1,Y,Z+1,xf-1,yf,zf-1,seed), u);
      const nx11 = lerpN(gradDot(X,Y+1,Z+1,xf,yf-1,zf-1,seed), gradDot(X+1,Y+1,Z+1,xf-1,yf-1,zf-1,seed), u);
      return clamp(lerpN(lerpN(nx00, nx10, v), lerpN(nx01, nx11, v), w) * 1.15, -1, 1);
    }
    const F3S = 1 / 3, G3S = 1 / 6;
    function simplex3D(xin, yin, zin, seed) {
      const s = (xin + yin + zin) * F3S;
      const i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
      const t = (i + j + k) * G3S;
      const x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
      let i1=0,j1=0,k1=0,i2=0,j2=0,k2=0;
      if (x0 >= y0) { if (y0 >= z0) { i1=1;i2=1;j2=1; } else if (x0 >= z0) { i1=1;i2=1;k2=1; } else { k1=1;i2=1;k2=1; } }
      else { if (y0 < z0) { k1=1;j2=1;k2=1; } else if (x0 < z0) { j1=1;j2=1;k2=1; } else { j1=1;i2=1;j2=1; } }
      const x1=x0-i1+G3S, y1=y0-j1+G3S, z1=z0-k1+G3S;
      const x2=x0-i2+2*G3S, y2=y0-j2+2*G3S, z2=z0-k2+2*G3S;
      const x3=x0-1+3*G3S, y3=y0-1+3*G3S, z3=z0-1+3*G3S;
      let n = 0;
      let t0 = 0.6 - x0*x0 - y0*y0 - z0*z0; if (t0 > 0) { t0*=t0; n += t0*t0*gradDot(i,j,k,x0,y0,z0,seed); }
      let t1 = 0.6 - x1*x1 - y1*y1 - z1*z1; if (t1 > 0) { t1*=t1; n += t1*t1*gradDot(i+i1,j+j1,k+k1,x1,y1,z1,seed); }
      let t2 = 0.6 - x2*x2 - y2*y2 - z2*z2; if (t2 > 0) { t2*=t2; n += t2*t2*gradDot(i+i2,j+j2,k+k2,x2,y2,z2,seed); }
      let t3 = 0.6 - x3*x3 - y3*y3 - z3*z3; if (t3 > 0) { t3*=t3; n += t3*t3*gradDot(i+1,j+1,k+1,x3,y3,z3,seed); }
      return clamp(32 * n, -1, 1);
    }
    function fbmSimplex3D(x, y, z, seed, oct = 4) {
      let sum = 0, amp = 0.5, freq = 1, norm = 0;
      for (let o = 0; o < oct; o++) { sum += amp * simplex3D(x*freq, y*freq, z*freq, seed + o * 17); norm += amp; amp *= 0.5; freq *= 2.04; }
      return sum / norm;
    }
    function fbmPerlin3D(x, y, z, seed, oct = 4) {
      let sum = 0, amp = 0.5, freq = 1, norm = 0;
      for (let o = 0; o < oct; o++) { sum += amp * perlin3D(x*freq, y*freq, z*freq, seed + o * 19); norm += amp; amp *= 0.5; freq *= 2.03; }
      return sum / norm;
    }
    function worley3D(x, y, z, seed, jitter = 0.9) {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
      const xf = x - xi, yf = y - yi, zf = z - zi;
      let d1 = 999, d2 = 999, cellRand = 0;
      const offset = (1 - jitter) * 0.5;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const h = hashUint3(xi + dx, yi + dy, zi + dz, seed);
            const vx = dx + ((h & 0xff) / 255) * jitter + offset - xf;
            const vy = dy + (((h >>> 8) & 0xff) / 255) * jitter + offset - yf;
            const vz = dz + (((h >>> 16) & 0xff) / 255) * jitter + offset - zf;
            const distSq = vx * vx + vy * vy + vz * vz;
            if (distSq < d1) { d2 = d1; d1 = distSq; cellRand = ((h >>> 24) & 0xff) / 255; }
            else if (distSq < d2) { d2 = distSq; }
          }
        }
      }
      return { f1: Math.sqrt(d1), f2: Math.sqrt(d2), cellRand };
    }
    const TURING_DIRS = (() => {
      const dirs = [], ga = Math.PI * (3 - Math.sqrt(5)), cnt = 9;
      for (let i = 0; i < cnt; i++) {
        const y = 1 - (i / (cnt - 1)) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), th = ga * i;
        dirs.push([Math.cos(th) * r, y, Math.sin(th) * r]);
      }
      return dirs;
    })();
    function mixRgb(c0, c1, t) {
      const k = clamp(t, 0, 1);
      return [Math.round(c0[0] + (c1[0] - c0[0]) * k), Math.round(c0[1] + (c1[1] - c0[1]) * k), Math.round(c0[2] + (c1[2] - c0[2]) * k)];
    }
    const applyContrast = (val, c) => clamp((val - 0.5) * c + 0.5, 0, 1);
    function evalNoiseRgb(nx, ny, nz, cfg) {
      if (cfg.preset === 'none') return [255, 255, 255];
      const scale = clamp(cfg.scale, 0.4, 3), contrast = clamp(cfg.contrast, 0.5, 2.2), seed = Math.round(cfg.seed), isMono = cfg.colorMode === 'mono';
      const ox = (hashFloat3(seed, 11, 23, 97) - 0.5) * 19.7;
      const oy = (hashFloat3(31, seed, 43, 97) - 0.5) * 19.7;
      const oz = (hashFloat3(53, 61, seed, 97) - 0.5) * 19.7;
      const px = nx + ox * 0.08, py = ny + oy * 0.08, pz = nz + oz * 0.08;
      const inv = (rgb) => cfg.invert ? [255 - rgb[0], 255 - rgb[1], 255 - rgb[2]] : rgb;
      if (cfg.preset === 'leopard') {
        const f = 4.2 * scale;
        const wx = px * f + simplex3D(px * 2.5 * scale, py * 2.5 * scale, pz * 2.5 * scale, seed + 5) * 0.45;
        const wy = py * f + simplex3D(px * 2.5 * scale + 7.1, py * 2.5 * scale, pz * 2.5 * scale, seed + 13) * 0.45;
        const wz = pz * f + simplex3D(px * 2.5 * scale, py * 2.5 * scale + 9.3, pz * 2.5 * scale, seed + 29) * 0.45;
        const cell = worley3D(wx, wy, wz, seed, 0.88);
        const small = worley3D(px * 7.8 * scale + 4.2, py * 7.8 * scale, pz * 7.8 * scale, seed + 41, 0.85);
        const ringBand = smoothstepN(0.16, 0.22, cell.f1) * (1 - smoothstepN(0.32, 0.4, cell.f1));
        const petal = simplex3D(wx * 2.4 + 3.1, wy * 2.4 + 5.7, wz * 2.4 + 1.9, seed + 71);
        const rosette = smoothstepN(0.28, 0.58, ringBand * (0.78 + 0.52 * petal));
        const innerPatch = 1 - smoothstepN(0.15, 0.23, cell.f1);
        const dotSp = (small.f1 < 0.23 && cell.f1 > 0.42) ? (1 - smoothstepN(0.17, 0.23, small.f1)) : 0;
        const ink = applyContrast(Math.max(rosette, dotSp), contrast);
        if (isMono) { const sh = lerpN(246, 206, innerPatch); return inv(mixRgb([sh, sh, sh], [18, 18, 18], ink)); }
        return inv(mixRgb(mixRgb([238, 204, 142], [198, 128, 52], innerPatch), [28, 18, 12], ink));
      }
      if (cfg.preset === 'zebra') {
        const f = 5.2 * scale;
        const warp = fbmSimplex3D(px * 1.9 * scale, py * 1.9 * scale, pz * 1.9 * scale, seed + 3, 3);
        const tilt = fbmSimplex3D(px * 1.4 * scale + 4.1, py * 1.4 * scale, pz * 1.4 * scale, seed + 17, 2);
        const u = ny * 0.78 + nx * 0.56 + nz * 0.28;
        const wave = Math.sin(u * f * Math.PI + warp * 1.55 + tilt * 0.85);
        const st = applyContrast(smoothstepN(-0.18, 0.18, wave), contrast);
        return inv(mixRgb(isMono ? [255, 255, 255] : [250, 248, 242], isMono ? [10, 10, 10] : [18, 18, 20], st));
      }
      if (cfg.preset === 'giraffe') {
        const f = 3.5 * scale;
        const wx = px * f + simplex3D(px * 3.1 * scale, py * 3.1 * scale, pz * 3.1 * scale, seed + 11) * 0.22;
        const wy = py * f + simplex3D(px * 3.1 * scale + 4.3, py * 3.1 * scale, pz * 3.1 * scale, seed + 23) * 0.22;
        const wz = pz * f + simplex3D(px * 3.1 * scale, py * 3.1 * scale + 6.7, pz * 3.1 * scale, seed + 37) * 0.22;
        const cell = worley3D(wx, wy, wz, seed, 0.84);
        const bw = 0.085 / clamp(contrast * 0.7 + 0.3, 0.6, 1.8);
        const pm = smoothstepN(bw * 0.65, bw * 1.45, cell.f2 - cell.f1);
        const mot = 0.5 + 0.5 * simplex3D(px * 10 * scale, py * 10 * scale, pz * 10 * scale, seed + 53);
        if (isMono) { const pt = Math.round(lerpN(24, 68, cell.cellRand * 0.7 + mot * 0.3)); return inv(mixRgb([250, 250, 250], [pt, pt, pt], pm)); }
        return inv(mixRgb([245, 235, 214], mixRgb([122, 61, 24], [174, 96, 44], cell.cellRand * 0.75 + mot * 0.25), pm));
      }
      if (cfg.preset === 'dalmatian') {
        const c1 = worley3D(px * 4.5 * scale, py * 4.5 * scale, pz * 4.5 * scale, seed, 0.92);
        const c2 = worley3D(px * 8.2 * scale + 5.3, py * 8.2 * scale, pz * 8.2 * scale, seed + 31, 0.92);
        const warp = simplex3D(px * 7.5 * scale, py * 7.5 * scale, pz * 7.5 * scale, seed + 61) * 0.12;
        const sp = applyContrast(Math.max(1 - smoothstepN(0.24, 0.3, c1.f1 + warp), c2.cellRand > 0.35 ? 1 - smoothstepN(0.18, 0.24, c2.f1 + warp * 0.6) : 0), contrast);
        return inv(mixRgb(isMono ? [255, 255, 255] : [251, 249, 245], isMono ? [10, 10, 10] : [16, 16, 18], sp));
      }
      if (cfg.preset === 'perlin') {
        const v = applyContrast(0.5 + 0.55 * fbmPerlin3D(px * 3.2 * scale, py * 3.2 * scale, pz * 3.2 * scale, seed, 4), contrast);
        if (isMono) { const l = Math.round(v * 255); return inv([l, l, l]); }
        return inv(v < 0.5 ? mixRgb([20, 32, 52], [96, 134, 164], v * 2) : mixRgb([96, 134, 164], [248, 246, 238], (v - 0.5) * 2));
      }
      if (cfg.preset === 'simplex') {
        let sum = 0, amp = 0.5, freq = 2.8 * scale, norm = 0;
        for (let o = 0; o < 4; o++) { const r = 1 - Math.abs(simplex3D(px * freq, py * freq, pz * freq, seed + o * 23)); sum += amp * r * r; norm += amp; amp *= 0.5; freq *= 2.08; }
        const v = applyContrast(sum / norm, contrast);
        if (isMono) { const l = Math.round(v * 255); return inv([l, l, l]); }
        return inv(v < 0.55 ? mixRgb([22, 24, 30], [168, 92, 56], v / 0.55) : mixRgb([168, 92, 56], [250, 244, 234], (v - 0.55) / 0.45));
      }
      if (cfg.preset === 'worley') {
        const c = worley3D(px * 3.8 * scale, py * 3.8 * scale, pz * 3.8 * scale, seed, 0.9);
        const v = applyContrast(clamp(c.f1 * 1.15, 0, 1), contrast);
        if (isMono) { const l = Math.round(v * 255); return inv([l, l, l]); }
        return inv(mixRgb([18, 26, 38], [238, 244, 248], Math.pow(v, 0.9)));
      }
      if (cfg.preset === 'turing') {
        const f = 19.5 * scale;
        const wx = px + 0.08 * simplex3D(px * 2.6 * scale, py * 2.6 * scale, pz * 2.6 * scale, seed + 5);
        const wy = py + 0.08 * simplex3D(px * 2.6 * scale + 3.7, py * 2.6 * scale, pz * 2.6 * scale, seed + 19);
        const wz = pz + 0.08 * simplex3D(px * 2.6 * scale, py * 2.6 * scale + 7.1, pz * 2.6 * scale, seed + 31);
        let acc = 0;
        for (let i = 0; i < TURING_DIRS.length; i++) {
          const d = TURING_DIRS[i], ph = hashFloat3(i, seed, 7, 13) * Math.PI * 2;
          acc += Math.cos((d[0] * wx + d[1] * wy + d[2] * wz) * f + ph);
        }
        const v = applyContrast(smoothstepN(-0.09, 0.09, acc / TURING_DIRS.length), contrast);
        return inv(mixRgb(isMono ? [14, 14, 16] : [24, 48, 56], isMono ? [255, 255, 255] : [244, 238, 222], v));
      }
      if (cfg.preset === 'gyroid') {
        const f = 5.6 * scale, gx = (px + ox * 0.15) * f, gy = (py + oy * 0.15) * f, gz = (pz + oz * 0.15) * f;
        const g = Math.sin(gx) * Math.cos(gy) + Math.sin(gy) * Math.cos(gz) + Math.sin(gz) * Math.cos(gx);
        const v = applyContrast(smoothstepN(0.18, 0.52, Math.abs(g)), contrast);
        return inv(mixRgb(isMono ? [12, 12, 12] : [28, 34, 48], isMono ? [255, 255, 255] : [240, 236, 228], v));
      }
      // marble
      const turb = fbmPerlin3D(px * 2.6 * scale * 1.4, py * 2.6 * scale * 1.4, pz * 2.6 * scale * 1.4, seed, 4);
      const v = applyContrast(Math.pow(Math.abs(Math.sin((py * 3.8 * scale + px * 1.6 * scale + turb * 3.1) * Math.PI)), 0.55), contrast);
      return inv(mixRgb(isMono ? [20, 20, 22] : [58, 54, 52], isMono ? [252, 252, 252] : [250, 248, 244], v));
    }
    function renderEquirectNoiseRgba(w, h, cfg, insideOrder = false) {
      const out = new Uint8ClampedArray(w * h * 4);
      if (cfg.preset === 'none') { out.fill(255); return out; }
      const sinAz = new Float64Array(w), cosAz = new Float64Array(w);
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w, az = insideOrder ? (0.5 - u) * 2 * Math.PI : (u - 0.5) * 2 * Math.PI;
        sinAz[x] = Math.sin(az); cosAz[x] = Math.cos(az);
      }
      let p = 0;
      for (let y = 0; y < h; y++) {
        const lat = (0.5 - (y + 0.5) / h) * Math.PI, cL = Math.cos(lat), sL = Math.sin(lat);
        for (let x = 0; x < w; x++) {
          const rgb = evalNoiseRgb(cL * sinAz[x], sL, cL * cosAz[x], cfg);
          out[p++] = rgb[0]; out[p++] = rgb[1]; out[p++] = rgb[2]; out[p++] = 255;
        }
      }
      return out;
    }
    function getViewBasis(id) {
      if (id === 'north') return { f: [0,0,-1], r: [-1,0,0], u: [0,1,0] };
      if (id === 'east') return { f: [1,0,0], r: [0,0,-1], u: [0,1,0] };
      if (id === 'west') return { f: [-1,0,0], r: [0,0,1], u: [0,1,0] };
      if (id === 'top') return { f: [0,1,0], r: [1,0,0], u: [0,0,-1] };
      if (id === 'bottom') return { f: [0,-1,0], r: [1,0,0], u: [0,0,1] };
      return { f: [0,0,1], r: [1,0,0], u: [0,1,0] };
    }
    function renderOrthoNoiseRgba(size, center, rad, viewId, cfg) {
      const out = new Uint8ClampedArray(size * size * 4); out.fill(255);
      if (cfg.preset === 'none') return out;
      const b = getViewBasis(viewId), invR = 1 / Math.max(1, rad); let p = 0;
      for (let py = 0; py < size; py++) {
        const uy = (center - (py + 0.5)) * invR;
        for (let px = 0; px < size; px++) {
          const ux = (px + 0.5 - center) * invR, r2 = ux * ux + uy * uy;
          if (r2 <= 1) {
            const uz = Math.sqrt(1 - r2);
            const rgb = evalNoiseRgb(b.r[0]*ux + b.u[0]*uy + b.f[0]*uz, b.r[1]*ux + b.u[1]*uy + b.f[1]*uz, b.r[2]*ux + b.u[2]*uy + b.f[2]*uz, cfg);
            out[p] = rgb[0]; out[p+1] = rgb[1]; out[p+2] = rgb[2]; out[p+3] = 255;
          }
          p += 4;
        }
      }
      return out;
    }
    function renderInsideFaceNoiseRgba(size, viewId, cfg) {
      const out = new Uint8ClampedArray(size * size * 4); out.fill(255);
      if (cfg.preset === 'none') return out;
      const b = getViewBasis(viewId), half = size / 2; let p = 0;
      for (let py = 0; py < size; py++) {
        const uy = (half - (py + 0.5)) / half;
        for (let px = 0; px < size; px++) {
          const ux = (px + 0.5 - half) / half;
          const rx = b.f[0] - b.r[0]*ux + b.u[0]*uy, ry = b.f[1] - b.r[1]*ux + b.u[1]*uy, rz = b.f[2] - b.r[2]*ux + b.u[2]*uy;
          const len = Math.hypot(rx, ry, rz) || 1;
          const rgb = evalNoiseRgb(rx / len, ry / len, rz / len, cfg);
          out[p++] = rgb[0]; out[p++] = rgb[1]; out[p++] = rgb[2]; out[p++] = 255;
        }
      }
      return out;
    }
    function rgbaToCanvas(w, h, rgba) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
      return c;
    }
    const rgbaToDataUrl = (w, h, rgba) => rgbaToCanvas(w, h, rgba).toDataURL('image/png');

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0xffffff, 1);
    renderer.autoClear = false;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    const w0 = host.clientWidth || window.innerWidth;
    const h0 = host.clientHeight || window.innerHeight;
    renderer.setSize(w0, h0);
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = null;

    let frustum = computeOrthoFrustum(ORTHO_BASE_HEIGHT, w0 / h0);
    const orthoCamera = new THREE.OrthographicCamera(
      -frustum.halfWidth,
      frustum.halfWidth,
      frustum.halfHeight,
      -frustum.halfHeight,
      0.1,
      100,
    );
    orthoCamera.position.set(0, 0, OUTSIDE_DISTANCE);
    orthoCamera.updateProjectionMatrix();

    const insideCamera = new THREE.PerspectiveCamera(INSIDE_FOV, w0 / h0, 0.1, 20);
    insideCamera.position.set(0, 0, -INSIDE_DISTANCE);
    insideCamera.lookAt(0, 0, 0);

    const orthoControls = new OrbitControls(orthoCamera, renderer.domElement);
    orthoControls.enablePan = false;
    orthoControls.enableZoom = true;
    orthoControls.enableRotate = true;
    orthoControls.minZoom = 0.5;
    orthoControls.maxZoom = 3.0;
    orthoControls.rotateSpeed = 0.85;
    orthoControls.zoomSpeed = 0.8;
    orthoControls.enableDamping = !isSoftwareGl;
    orthoControls.dampingFactor = 0.08;
    orthoControls.target.set(0, 0, 0);

    const insideControls = new OrbitControls(insideCamera, renderer.domElement);
    insideControls.enablePan = false;
    insideControls.enableZoom = false;
    insideControls.enableRotate = true;
    insideControls.minDistance = INSIDE_DISTANCE;
    insideControls.maxDistance = INSIDE_DISTANCE;
    insideControls.rotateSpeed = -0.6;
    insideControls.enableDamping = !isSoftwareGl;
    insideControls.dampingFactor = 0.08;
    insideControls.target.set(0, 0, 0);

    orthoControls.enabled = !isInsideView;
    insideControls.enabled = isInsideView;

    const whiteSkinData = new Uint8Array([255,255,255,255, 255,255,255,255, 255,255,255,255, 255,255,255,255]);
    const whiteSkinTex = new THREE.DataTexture(whiteSkinData, 2, 2, THREE.RGBAFormat);
    whiteSkinTex.colorSpace = THREE.SRGBColorSpace;
    whiteSkinTex.needsUpdate = true;
    let activeSkinTex = null;
    let lastNoiseKey = '';

    const sphereGeometry = new THREE.SphereGeometry(SPHERE_RADIUS, 128, 96);
    const VERT = \`
      out vec3 vWorldNormal;
      out vec3 vLocalPos;
      void main() {
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vLocalPos = position;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }
    \`;
    const innerMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uOutlineEnabled: { value: 1.0 },
        uHasSkin: { value: 0.0 },
        uSkinMap: { value: whiteSkinTex },
      },
      vertexShader: VERT,
      fragmentShader: \`
        uniform float uOutlineEnabled;
        uniform float uHasSkin;
        uniform sampler2D uSkinMap;
        in vec3 vWorldNormal;
        in vec3 vLocalPos;
        out vec4 fragColor;
        void main() {
          vec3 p = normalize(vLocalPos);
          float az = atan(p.x, p.z);
          float lat = asin(clamp(p.y, -1.0, 1.0));
          vec2 skinUv = vec2(0.5 + az / 6.28318530718, 0.5 - lat / 3.14159265359);
          vec3 skinRgb = mix(vec3(1.0), texture(uSkinMap, skinUv).rgb, uHasSkin);
          vec3 viewDir = normalize(cameraPosition);
          float ndotv = max(0.0, dot(normalize(vWorldNormal), viewDir));
          float ndotv2 = ndotv * ndotv;
          float aa = max(fwidth(ndotv2) * 1.45, 0.0025);
          float innerEdge = mix(1.0, smoothstep(0.0, aa, ndotv2), uOutlineEnabled);
          fragColor = vec4(skinRgb * innerEdge, 1.0);
        }
      \`,
      side: THREE.FrontSide,
      depthTest: true,
      depthWrite: true,
    });
    const innerMesh = new THREE.Mesh(sphereGeometry, innerMaterial);
    innerMesh.renderOrder = 2;
    scene.add(innerMesh);

    const insideSkinMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uSkinMap: { value: whiteSkinTex } },
      vertexShader: VERT,
      fragmentShader: \`
        uniform sampler2D uSkinMap;
        in vec3 vLocalPos;
        out vec4 fragColor;
        void main() {
          vec3 p = normalize(vLocalPos);
          float az = atan(p.x, p.z);
          float lat = asin(clamp(p.y, -1.0, 1.0));
          vec2 skinUv = vec2(0.5 + az / 6.28318530718, 0.5 - lat / 3.14159265359);
          fragColor = vec4(texture(uSkinMap, skinUv).rgb, 1.0);
        }
      \`,
      side: THREE.BackSide,
      depthTest: true,
      depthWrite: true,
    });
    const insideSkinMesh = new THREE.Mesh(sphereGeometry, insideSkinMaterial);
    insideSkinMesh.renderOrder = 1;
    insideSkinMesh.visible = false;
    scene.add(insideSkinMesh);

    const outerMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: \`
        in vec3 vWorldNormal;
        out vec4 fragColor;
        void main() {
          vec3 viewDir = normalize(cameraPosition);
          float ndotv = abs(dot(normalize(vWorldNormal), viewDir));
          float ndotv2 = ndotv * ndotv;
          float aa = max(fwidth(ndotv2) * 1.45, 0.0025);
          fragColor = vec4(0.0, 0.0, 0.0, smoothstep(0.0, aa, ndotv2));
        }
      \`,
      side: THREE.BackSide,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const outerMesh = new THREE.Mesh(sphereGeometry, outerMaterial);
    outerMesh.renderOrder = 5;
    scene.add(outerMesh);

    const depthOnlyInnerMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      depthFunc: THREE.AlwaysDepth,
      side: THREE.FrontSide,
    });
    const depthOnlyInnerMesh = new THREE.Mesh(sphereGeometry, depthOnlyInnerMat);
    depthOnlyInnerMesh.renderOrder = 1;
    depthOnlyInnerMesh.visible = false;
    scene.add(depthOnlyInnerMesh);

    const lineMaterial = new LineMaterial({
      color: 0x000000,
      linewidth: outlineWidthPx,
      worldUnits: false,
      resolution: new THREE.Vector2(w0, h0),
      toneMapped: false,
    });
    lineMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        'gl_Position = clip;',
        'gl_Position = clip;\\n\\tgl_Position.z -= 0.0012 * gl_Position.w;',
      );
    };

    const toFlat = (pts) => {
      const a = [];
      for (const p of pts) a.push(p.x, p.y, p.z);
      return a;
    };

    const cutLinesGroup = new THREE.Group();
    const lineRadius = SPHERE_RADIUS * 1.002;
    for (const latDeg of CFG.latDegs) {
      const pts = generateLatitudeCirclePoints(lineRadius, latDeg, 128);
      pts.push(pts[0]);
      const geo = new LineGeometry();
      geo.setPositions(toFlat(pts));
      const line = new Line2(geo, lineMaterial);
      line.computeLineDistances();
      line.renderOrder = 3;
      cutLinesGroup.add(line);
    }
    for (const azDeg of CFG.lonAzimuths) {
      const pts = generateLongitudeArcPoints(lineRadius, azDeg, -CFG.latDeg, CFG.latDeg, 64);
      const geo = new LineGeometry();
      geo.setPositions(toFlat(pts));
      const line = new Line2(geo, lineMaterial);
      line.computeLineDistances();
      line.renderOrder = 3;
      cutLinesGroup.add(line);
    }
    scene.add(cutLinesGroup);

    const cubeGroup = new THREE.Group();
    const cubeFullEdge = CFG.cubeHalfEdge * 2;
    const cubeWallsMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: \`
        out vec3 vObjNormal;
        void main() {
          vObjNormal = normal;
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        }
      \`,
      fragmentShader: \`
        in vec3 vObjNormal;
        out vec4 fragColor;
        void main() {
          vec3 lightDir = normalize(vec3(0.35, 0.85, 0.55));
          float d = dot(normalize(vObjNormal), lightDir);
          float shade = mix(0.86, 0.96, d * 0.5 + 0.5);
          fragColor = vec4(vec3(shade), 1.0);
        }
      \`,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const cubeWallsMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cubeFullEdge, cubeFullEdge, cubeFullEdge),
      cubeWallsMat,
    );
    cubeWallsMesh.renderOrder = 1;
    cubeWallsMesh.visible = false;
    cubeGroup.add(cubeWallsMesh);

    const cubeEdgeGeo = new LineSegmentsGeometry();
    cubeEdgeGeo.setPositions(CFG.cubeEdgePositions);
    const cubeEdgesMesh = new LineSegments2(cubeEdgeGeo, lineMaterial);
    cubeEdgesMesh.computeLineDistances();
    cubeEdgesMesh.renderOrder = 2;
    cubeGroup.add(cubeEdgesMesh);
    scene.add(cubeGroup);

    function createStickerTexture(label) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      const pad = 16, w = canvas.width - pad * 2, h = canvas.height - pad * 2, r = 36;
      ctx.beginPath();
      ctx.moveTo(pad + r, pad);
      ctx.lineTo(pad + w - r, pad);
      ctx.quadraticCurveTo(pad + w, pad, pad + w, pad + r);
      ctx.lineTo(pad + w, pad + h - r);
      ctx.quadraticCurveTo(pad + w, pad + h, pad + w - r, pad + h);
      ctx.lineTo(pad + r, pad + h);
      ctx.quadraticCurveTo(pad, pad + h, pad, pad + h - r);
      ctx.lineTo(pad, pad + r);
      ctx.quadraticCurveTo(pad, pad, pad + r, pad);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 12;
      ctx.strokeStyle = '#0a0a0a';
      ctx.stroke();
      ctx.fillStyle = '#0a0a0a';
      ctx.font = '700 92px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 4);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    }

    function createStickerPatchGeo(face, patchRadius, inward) {
      const segU = 24, segV = 12;
      const halfU = (15 * Math.PI) / 180, halfV = (7.5 * Math.PI) / 180;
      const right = inward ? { x: -face.right.x, y: -face.right.y, z: -face.right.z } : face.right;
      const up = face.up, normal = face.normal;
      const vertCount = (segU + 1) * (segV + 1);
      const pos = new Float32Array(vertCount * 3);
      const norm = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      let pIdx = 0, uvIdx = 0;
      for (let iy = 0; iy <= segV; iy++) {
        const vNorm = iy / segV;
        const ty = Math.tan((vNorm * 2 - 1) * halfV);
        for (let ix = 0; ix <= segU; ix++) {
          const uNorm = ix / segU;
          const tx = Math.tan((uNorm * 2 - 1) * halfU);
          const px = normal.x + tx * right.x + ty * up.x;
          const py = normal.y + tx * right.y + ty * up.y;
          const pz = normal.z + tx * right.z + ty * up.z;
          const len = Math.hypot(px, py, pz);
          const nx = px / len, ny = py / len, nz = pz / len;
          pos[pIdx] = nx * patchRadius; pos[pIdx + 1] = ny * patchRadius; pos[pIdx + 2] = nz * patchRadius;
          const s = inward ? -1 : 1;
          norm[pIdx] = nx * s; norm[pIdx + 1] = ny * s; norm[pIdx + 2] = nz * s;
          pIdx += 3;
          uvs[uvIdx] = uNorm; uvs[uvIdx + 1] = vNorm; uvIdx += 2;
        }
      }
      const idx = new Uint16Array(segU * segV * 6);
      let ii = 0; const stride = segU + 1;
      for (let iy = 0; iy < segV; iy++) {
        for (let ix = 0; ix < segU; ix++) {
          const a = iy * stride + ix, b = a + 1, c = a + stride, d = c + 1;
          idx[ii++] = a; idx[ii++] = b; idx[ii++] = d;
          idx[ii++] = a; idx[ii++] = d; idx[ii++] = c;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      return geo;
    }

    const outsideStickers = new THREE.Group();
    const insideStickers = new THREE.Group();
    for (const face of CFG.stickerFaces) {
      const tex = createStickerTexture(face.label);
      const outMat = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: tex } },
        vertexShader: \`
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          void main() {
            vUv = uv;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
          }
        \`,
        fragmentShader: \`
          uniform sampler2D uMap;
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          void main() {
            vec4 tex = texture2D(uMap, vUv);
            vec3 viewDir = normalize(cameraPosition);
            float ndotv = max(0.0, dot(normalize(vWorldNormal), viewDir));
            float rimFade = smoothstep(0.14, 0.24, ndotv);
            gl_FragColor = vec4(tex.rgb, tex.a * rimFade);
          }
        \`,
        transparent: true,
        side: THREE.FrontSide,
        toneMapped: false,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      const inMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        side: THREE.FrontSide,
        toneMapped: false,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      const outM = new THREE.Mesh(createStickerPatchGeo(face, SPHERE_RADIUS * 1.0003, false), outMat);
      outM.renderOrder = 4;
      outsideStickers.add(outM);
      const inM = new THREE.Mesh(createStickerPatchGeo(face, SPHERE_RADIUS * 0.997, true), inMat);
      inM.renderOrder = 4;
      insideStickers.add(inM);
    }
    scene.add(outsideStickers);
    scene.add(insideStickers);

    const _viewDir = new THREE.Vector3();
    const _offset = new THREE.Vector3();
    const _spherical = new THREE.Spherical();
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let autoLoopRunning = false;
    let lastAutoTime = performance.now();

    const fmtVec3 = (v) => {
      const f = (n) => (Math.abs(n) < 0.005 ? '0.00' : n.toFixed(2));
      return f(v.x) + ', ' + f(v.y) + ', ' + f(v.z);
    };

    function updateHud() {
      const cam = isInsideView ? insideCamera : orthoCamera;
      let angles;
      if (isInsideView) {
        _viewDir.copy(cam.position).negate().normalize();
        angles = cartesianToOrbitalAngles(_viewDir.x, _viewDir.y, _viewDir.z);
      } else {
        _viewDir.copy(cam.position).negate().normalize();
        angles = cartesianToOrbitalAngles(cam.position.x, cam.position.y, cam.position.z);
      }

      appRoot.dataset.inside = isInsideView ? 'on' : 'off';
      appRoot.dataset.stickers = showStickers ? 'on' : 'off';
      appRoot.dataset.cube = showCube ? 'on' : 'off';
      appRoot.dataset.cubeWalls = showCube && showCubeWalls ? 'on' : 'off';
      appRoot.dataset.noise = noiseConfig.preset;
      appRoot.dataset.outline = String(outlineWidthPx);
      appRoot.dataset.autoOrbit = autoOrbit ? 'on' : 'off';

      const activeMeta = CFG.noisePresets.find((p) => p.id === noiseConfig.preset) || CFG.noisePresets[0];
      specMode.textContent = isInsideView ? 'Inside (Perspective)' : 'Outside (Ortho)';
      specAzEl.textContent = formatAzimuth(angles.azimuthDeg) + ' / ' + formatElevation(angles.elevationDeg);
      specZoomLabel.textContent = isInsideView ? 'Lens' : 'Zoom';
      specZoom.textContent = isInsideView ? INSIDE_FOV + '° FOV' : orthoCamera.zoom.toFixed(2) + '×';
      specFacing.textContent = getFacingLabel(angles.azimuthDeg, angles.elevationDeg);
      specXyz.textContent = fmtVec3(cam.position);
      specLook.textContent = fmtVec3(_viewDir);
      specVisible.textContent = isInsideView ? '100% interior' : '50.0% hemisphere';
      specHorizon.textContent = isInsideView ? 'Full 360° surround' : 'Equator (0.0°)';
      specThickness.textContent = outlineWidthPx.toFixed(1) + ' px (synced)';
      specOrbit.textContent = autoOrbit ? 'Active' : 'Off';
      if (specStickers) specStickers.textContent = showStickers ? 'On (6 faces)' : 'Off';
      if (specCube) specCube.textContent = showCube ? (showCubeWalls ? 'On (Walls)' : 'On (Frame)') : 'Off';
      if (specCubeDimRow) specCubeDimRow.hidden = !showCube;
      if (specNoise) specNoise.textContent = noiseConfig.preset === 'none' ? 'Solid White' : activeMeta.label + ' (' + noiseConfig.scale.toFixed(1) + '×)';

      insideBtn.classList.toggle('active', isInsideView);
      insideBtn.setAttribute('aria-pressed', String(isInsideView));
      stickersBtn.classList.toggle('active', showStickers);
      stickersBtn.setAttribute('aria-pressed', String(showStickers));
      cubeBtn.classList.toggle('active', showCube);
      cubeBtn.setAttribute('aria-pressed', String(showCube));
      wallsBtn.hidden = !showCube;
      wallsBtn.classList.toggle('active', showCubeWalls);
      wallsBtn.setAttribute('aria-pressed', String(showCubeWalls));
      orbitBtn.classList.toggle('active', autoOrbit);
      orbitBtn.setAttribute('aria-pressed', String(autoOrbit));
      noiseMenuBtn.textContent = noiseConfig.preset === 'none' ? 'Skin' : activeMeta.label;
      noiseMenuBtn.classList.toggle('active', !noiseDialog.hidden || noiseConfig.preset !== 'none');

      for (const btn of viewButtons) {
        const az = Number(btn.dataset.az);
        const el = Number(btn.dataset.el);
        const active =
          Math.abs(angles.elevationDeg - el) < 1 &&
          (Math.abs(el) > 85 || Math.abs(((angles.azimuthDeg - az + 540) % 360) - 180) < 1);
        btn.classList.toggle('active', active);
      }
    }

    function syncNoiseTexture() {
      const key = JSON.stringify(noiseConfig);
      if (key === lastNoiseKey) return;
      lastNoiseKey = key;
      if (activeSkinTex) { activeSkinTex.dispose(); activeSkinTex = null; }
      if (noiseConfig.preset === 'none') {
        innerMaterial.uniforms.uHasSkin.value = 0.0;
        innerMaterial.uniforms.uSkinMap.value = whiteSkinTex;
        insideSkinMaterial.uniforms.uSkinMap.value = whiteSkinTex;
        return;
      }
      const texW = 1024, texH = 512;
      const rgba = renderEquirectNoiseRgba(texW, texH, noiseConfig, false);
      const tex = new THREE.DataTexture(new Uint8Array(rgba.buffer), texW, texH, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.flipY = false;
      tex.needsUpdate = true;
      activeSkinTex = tex;
      innerMaterial.uniforms.uSkinMap.value = tex;
      innerMaterial.uniforms.uHasSkin.value = 1.0;
      insideSkinMaterial.uniforms.uSkinMap.value = tex;
    }

    function syncVisuals() {
      syncNoiseTexture();
      const vw = host.clientWidth || window.innerWidth;
      const vh = host.clientHeight || window.innerHeight;
      const hasSkin = noiseConfig.preset !== 'none';
      outerMesh.visible = !isInsideView && outlineWidthPx > 0;
      innerMesh.visible = !isInsideView;
      insideSkinMesh.visible = isInsideView && hasSkin;
      outsideStickers.visible = showStickers && !isInsideView;
      insideStickers.visible = showStickers && isInsideView;
      cubeGroup.visible = showCube;
      cubeWallsMesh.visible = showCube && showCubeWalls;
      if (!isInsideView && outlineWidthPx > 0) {
        outerMesh.scale.setScalar(computeOrthoOutlineScale(SPHERE_RADIUS, frustum.effectiveHeight, orthoCamera.zoom, vh, outlineWidthPx));
      }
      lineMaterial.linewidth = Math.max(0.5, outlineWidthPx);
      lineMaterial.resolution.set(vw, vh);
    }

    function renderSceneFrame(activeCam) {
      const hasSkin = noiseConfig.preset !== 'none';
      if (isInsideView || !showCube) {
        innerMesh.visible = !isInsideView;
        insideSkinMesh.visible = isInsideView && hasSkin;
        outerMesh.visible = !isInsideView && outlineWidthPx > 0;
        depthOnlyInnerMesh.visible = false;
        cutLinesGroup.visible = true;
        outsideStickers.visible = !isInsideView && showStickers;
        insideStickers.visible = isInsideView && showStickers;
        cubeGroup.visible = showCube;
        cubeWallsMesh.visible = showCube && showCubeWalls;
        renderer.clear(true, true, true);
        renderer.render(scene, activeCam);
        return;
      }

      innerMesh.visible = true;
      insideSkinMesh.visible = false;
      outerMesh.visible = outlineWidthPx > 0;
      depthOnlyInnerMesh.visible = false;
      cutLinesGroup.visible = false;
      outsideStickers.visible = false;
      insideStickers.visible = false;
      cubeGroup.visible = false;
      cubeWallsMesh.visible = false;
      renderer.clear(true, true, true);
      renderer.render(scene, activeCam);

      renderer.clearDepth();
      innerMesh.visible = false;
      outerMesh.visible = false;
      cubeGroup.visible = true;
      cubeWallsMesh.visible = showCubeWalls;
      renderer.render(scene, activeCam);

      depthOnlyInnerMesh.visible = true;
      cubeGroup.visible = false;
      cubeWallsMesh.visible = false;
      cutLinesGroup.visible = true;
      outsideStickers.visible = showStickers;
      renderer.render(scene, activeCam);
      depthOnlyInnerMesh.visible = false;
    }

    function afterDraw(cb) {
      const gl = renderer.getContext();
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (autoLoopRunning) return;
      if (renderBusy) { renderDirty = true; return; }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        renderDirty = false;
        const activeControls = isInsideView ? insideControls : orthoControls;
        const activeCam = isInsideView ? insideCamera : orthoCamera;
        const changed = activeControls.update();
        syncVisuals();
        renderSceneFrame(activeCam);
        updateHud();
        const done = () => {
          renderBusy = false;
          if (renderDirty || (activeControls.enableDamping && changed)) requestRender();
        };
        if (isSoftwareGl) afterDraw(done); else done();
      });
    }

    function autoTick() {
      if (!autoOrbit) { autoLoopRunning = false; return; }
      const now = performance.now();
      const dt = Math.min((now - lastAutoTime) / 1000, 0.1);
      lastAutoTime = now;
      const activeControls = isInsideView ? insideControls : orthoControls;
      const activeCam = isInsideView ? insideCamera : orthoCamera;
      _offset.copy(activeCam.position).sub(activeControls.target);
      _spherical.setFromVector3(_offset);
      _spherical.theta += dt * 0.45;
      _offset.setFromSpherical(_spherical);
      activeCam.position.copy(activeControls.target).add(_offset);
      activeCam.lookAt(activeControls.target);
      activeControls.update();
      syncVisuals();
      renderSceneFrame(activeCam);
      updateHud();
      if (isSoftwareGl) afterDraw(autoTick);
      else frameId = window.requestAnimationFrame(autoTick);
    }

    function syncAutoLoop() {
      if (autoOrbit && !autoLoopRunning) {
        autoLoopRunning = true;
        lastAutoTime = performance.now();
        if (isSoftwareGl) frameId = window.setTimeout(autoTick, 16);
        else frameId = window.requestAnimationFrame(autoTick);
      } else if (!autoOrbit) {
        autoLoopRunning = false;
        requestRender();
      }
    }

    function teleportTo(azDeg, elDeg) {
      if (isInsideView) {
        const dir = orbitalAnglesToCartesian(azDeg, elDeg, INSIDE_DISTANCE);
        insideCamera.position.set(-dir.x, -dir.y, -dir.z);
        insideControls.target.set(0, 0, 0);
        insideControls.update();
      } else {
        const pos = orbitalAnglesToCartesian(azDeg, elDeg, OUTSIDE_DISTANCE);
        orthoCamera.position.set(pos.x, pos.y, pos.z);
        orthoControls.target.set(0, 0, 0);
        orthoControls.update();
      }
      syncVisuals();
      updateHud();
      requestRender();
    }

    function toggleInsideView() {
      autoOrbit = false;
      closeExport();
      isInsideView = !isInsideView;
      orthoControls.enabled = !isInsideView;
      insideControls.enabled = isInsideView;
      if (isInsideView) {
        const angles = cartesianToOrbitalAngles(orthoCamera.position.x, orthoCamera.position.y, orthoCamera.position.z);
        const dir = orbitalAnglesToCartesian(angles.azimuthDeg, angles.elevationDeg, INSIDE_DISTANCE);
        insideCamera.position.set(-dir.x, -dir.y, -dir.z);
        insideControls.target.set(0, 0, 0);
        insideControls.update();
      } else {
        _viewDir.copy(insideCamera.position).negate().normalize();
        const angles = cartesianToOrbitalAngles(_viewDir.x, _viewDir.y, _viewDir.z);
        const pos = orbitalAnglesToCartesian(angles.azimuthDeg, angles.elevationDeg, OUTSIDE_DISTANCE);
        orthoCamera.position.set(pos.x, pos.y, pos.z);
        orthoControls.target.set(0, 0, 0);
        orthoControls.update();
      }
      syncAutoLoop();
      syncVisuals();
      updateHud();
      requestRender();
    }

    function resetAll() {
      autoOrbit = false;
      isInsideView = false;
      closeExport();
      orthoControls.enabled = true;
      insideControls.enabled = false;
      orthoCamera.position.set(0, 0, OUTSIDE_DISTANCE);
      orthoCamera.zoom = 1;
      orthoCamera.updateProjectionMatrix();
      orthoControls.target.set(0, 0, 0);
      orthoControls.update();
      insideCamera.position.set(0, 0, -INSIDE_DISTANCE);
      insideControls.target.set(0, 0, 0);
      insideControls.update();
      syncAutoLoop();
      syncVisuals();
      updateHud();
      requestRender();
    }

    // Export helpers (SVG / PNG on right-click of directional views)
    function computeExportGeom(viewId, size = 1024, inside = isInsideView) {
      const center = size / 2;
      const r = size * 0.36;
      const sw = clamp(outlineWidthPx, 1, 10) * ((r * 2) / 562.5);
      const latRad = (CFG.latDeg * Math.PI) / 180;
      const latR = r * Math.cos(latRad);
      const latY = r * Math.sin(latRad);
      const insideOccludedByWall = inside && showCube && showCubeWalls;
      let cube = null;
      if (showCube) {
        if (inside) {
          cube = {
            x: 0,
            y: 0,
            size,
            wallFill: showCubeWalls ? (CFG.cubeWallFills[viewId] || '#EDEDED') : null,
          };
        } else {
          const half = r * CFG.cubeHalfEdge;
          cube = {
            x: center - half,
            y: center - half,
            size: half * 2,
            wallFill: showCubeWalls ? (CFG.cubeWallFills[viewId] || '#EDEDED') : null,
          };
        }
      }
      const face = (!insideOccludedByWall && showStickers) ? CFG.stickerFaces.find((f) => f.id === viewId) : null;
      let sticker = null;
      if (face) {
        const scalePx = inside ? center : r;
        const patchW = 2 * scalePx * (inside ? Math.tan((15 * Math.PI) / 180) : Math.sin((15 * Math.PI) / 180));
        const patchH = 2 * scalePx * (inside ? Math.tan((7.5 * Math.PI) / 180) : Math.sin((7.5 * Math.PI) / 180));
        const width = patchW * (480 / 512);
        const height = patchH * (224 / 256);
        sticker = {
          label: face.label,
          x: center - width / 2,
          y: center - height / 2,
          width,
          height,
          rx: patchW * (36 / 512),
          strokeWidth: patchW * (12 / 512),
          fontSize: patchH * (92 / 256),
          centerX: center,
          centerY: center,
        };
      }
      if (inside) {
        if (insideOccludedByWall) {
          return { viewId, inside: true, size, center, r, sw, latR, latY, insideLatR: 0, insideLatPolys: [], radialTicks: [], latChords: [], polys: [], cube, sticker: null };
        }
        if (viewId === 'top' || viewId === 'bottom') {
          const insideLatR = center * (3 / Math.sqrt(7));
          const radialTicks = [45, 135, 225, 315].map((d) => {
            const rad = (d * Math.PI) / 180;
            const c = Math.cos(rad);
            const s = Math.sin(rad);
            return { x1: center + insideLatR * c, y1: center + insideLatR * s, x2: center + Math.sign(c) * center, y2: center + Math.sign(s) * center };
          });
          return { viewId, inside: true, size, center, r, sw, latR, latY, insideLatR, insideLatPolys: [], radialTicks, latChords: [], polys: [], cube, sticker };
        }
        const tanLat = Math.tan(latRad);
        const insideLatPolys = [-1, 1].map((ySign) => {
          const pts = [];
          for (let i = 0; i <= 96; i++) {
            const azRad = ((-32 + (64 * i) / 96) * Math.PI) / 180;
            pts.push({
              x: center + Math.tan(azRad) * center,
              y: center + ((ySign * tanLat) / Math.cos(azRad)) * center,
            });
          }
          return pts;
        });
        const polys = [
          [{ x: 0, y: 0 }, { x: 0, y: size }],
          [{ x: size, y: 0 }, { x: size, y: size }],
        ];
        return { viewId, inside: true, size, center, r, sw, latR, latY, insideLatR: 0, insideLatPolys, radialTicks: [], latChords: [], polys, cube, sticker };
      }
      if (viewId === 'top' || viewId === 'bottom') {
        const radialTicks = [45, 135, 225, 315].map((d) => {
          const rad = (d * Math.PI) / 180;
          return { x1: center + latR * Math.cos(rad), y1: center + latR * Math.sin(rad), x2: center + r * Math.cos(rad), y2: center + r * Math.sin(rad) };
        });
        return { viewId, inside: false, size, center, r, sw, latR, latY, insideLatR: 0, insideLatPolys: [], radialTicks, latChords: [], polys: [], cube, sticker };
      }
      const latChords = [
        { x1: center - latR, y1: center - latY, x2: center + latR, y2: center - latY },
        { x1: center - latR, y1: center + latY, x2: center + latR, y2: center + latY },
      ];
      const polys = [-45, 45].map((az) =>
        generateLongitudeArcPoints(r, az, -CFG.latDeg, CFG.latDeg, 64).map((p) => ({ x: center + p.x, y: center - p.y })),
      );
      return { viewId, inside: false, size, center, r, sw, latR, latY, insideLatR: 0, insideLatPolys: [], radialTicks: [], latChords, polys, cube, sticker };
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function openExport(btn, preset) {
      exportPreset = preset;
      const rect = btn.getBoundingClientRect();
      const mw = 276, mh = 166;
      const prefX = rect.left - mw - 12;
      const x = Math.max(12, Math.min(prefX >= 12 ? prefX : window.innerWidth - mw - 12, window.innerWidth - mw - 12));
      const y = Math.max(12, Math.min(rect.top, window.innerHeight - mh - 12));
      exportDialog.style.left = x + 'px';
      exportDialog.style.top = y + 'px';
      exportTitle.textContent = 'Download ' + preset.label + '?';
      exportSub.textContent =
        (isInsideView ? 'inside · ' : '') +
        outlineWidthPx + 'px · stickers ' + (showStickers ? 'on' : 'off') +
        (noiseConfig.preset !== 'none' ? ' · ' + noiseConfig.preset : '') +
        (showCube ? ' · cube ' + (showCubeWalls ? 'walls' : 'frame') : '') +
        ' · 1024×1024';
      exportThumbBox.innerHTML = btn.querySelector('svg').outerHTML;
      exportBackdrop.hidden = false;
      exportDialog.hidden = false;
    }

    function syncBackdrop() {
      exportBackdrop.hidden = exportDialog.hidden && zipDialog.hidden && layoutDialog.hidden && noiseDialog.hidden;
    }

    function closeExport() {
      exportPreset = null;
      exportDialog.hidden = true;
      syncBackdrop();
    }

    exportSvgBtn.addEventListener('click', () => {
      if (!exportPreset) return;
      const svg = buildSvgString(exportPreset.id, isInsideView);
      const suffix = isInsideView ? '-inside-view' : '-view';
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), \`sphere-\${exportPreset.id}\${suffix}.svg\`);
      closeExport();
    });

    function buildSvgString(viewId, inside = isInsideView, size = 1024) {
      const g = computeExportGeom(viewId, size, inside);
      const f = (n) => Number(n.toFixed(2));
      const hasSkin = noiseConfig.preset !== 'none';
      const defs = [];
      const parts = [\`<rect width="\${g.size}" height="\${g.size}" fill="#FFFFFF" />\`];
      if (g.inside) {
        if (hasSkin && !(showCube && showCubeWalls)) {
          const skinUrl = rgbaToDataUrl(g.size, g.size, renderInsideFaceNoiseRgba(g.size, viewId, noiseConfig));
          parts.push(\`<image href="\${skinUrl}" x="0" y="0" width="\${g.size}" height="\${g.size}" />\`);
        }
        if (g.insideLatR > 0) {
          parts.push(\`<circle cx="\${f(g.center)}" cy="\${f(g.center)}" r="\${f(g.insideLatR)}" fill="none" stroke="#000000" stroke-width="\${f(g.sw)}" />\`);
          for (const t of g.radialTicks) parts.push(\`<line x1="\${f(t.x1)}" y1="\${f(t.y1)}" x2="\${f(t.x2)}" y2="\${f(t.y2)}" stroke="#000000" stroke-width="\${f(g.sw)}" stroke-linecap="round" />\`);
        } else if (g.insideLatPolys.length > 0) {
          for (const poly of g.insideLatPolys) {
            const d = poly.map((p, i) => \`\${i === 0 ? 'M' : 'L'} \${f(p.x)} \${f(p.y)}\`).join(' ');
            parts.push(\`<path d="\${d}" fill="none" stroke="#000000" stroke-width="\${f(g.sw)}" stroke-linecap="round" stroke-linejoin="round" />\`);
          }
          for (const poly of g.polys) {
            const d = poly.map((p, i) => \`\${i === 0 ? 'M' : 'L'} \${f(p.x)} \${f(p.y)}\`).join(' ');
            parts.push(\`<path d="\${d}" fill="none" stroke="#000000" stroke-width="\${f(g.sw)}" stroke-linecap="square" />\`);
          }
        }
        if (g.sticker) {
          const s = g.sticker;
          parts.push(\`<rect x="\${f(s.x)}" y="\${f(s.y)}" width="\${f(s.width)}" height="\${f(s.height)}" rx="\${f(s.rx)}" fill="#FFFFFF" stroke="#0A0A0A" stroke-width="\${f(s.strokeWidth)}" />\`);
          parts.push(\`<text x="\${f(s.centerX)}" y="\${f(s.centerY)}" fill="#0A0A0A" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="\${f(s.fontSize)}" font-weight="700" text-anchor="middle" dominant-baseline="central">\${s.label}</text>\`);
        }
        if (g.cube) {
          const c = g.cube;
          const inset = g.sw / 2;
          if (c.wallFill) parts.push(\`<rect x="0" y="0" width="\${g.size}" height="\${g.size}" fill="\${c.wallFill}" />\`);
          parts.push(\`<rect x="\${f(inset)}" y="\${f(inset)}" width="\${f(g.size - g.sw)}" height="\${f(g.size - g.sw)}" fill="none" stroke="#000000" stroke-width="\${f(g.sw)}" stroke-linejoin="miter" />\`);
        }
      } else {
        parts.push(\`<circle cx="\${f(g.center)}" cy="\${f(g.center)}" r="\${f(g.r)}" fill="#FFFFFF" />\`);
        if (hasSkin) {
          const skinUrl = rgbaToDataUrl(g.size, g.size, renderOrthoNoiseRgba(g.size, g.center, g.r, viewId, noiseConfig));
          const cid = 'sphere-skin-clip-' + viewId;
          defs.push(\`<clipPath id="\${cid}"><circle cx="\${f(g.center)}" cy="\${f(g.center)}" r="\${f(g.r)}" /></clipPath>\`);
          parts.push(\`<image href="\${skinUrl}" x="0" y="0" width="\${g.size}" height="\${g.size}" clip-path="url(#\${cid})" />\`);
        }
        parts.push(\`<circle cx="\${f(g.center)}" cy="\${f(g.center)}" r="\${f(g.r)}" fill="none" stroke="#000000" stroke-width="\${f(g.sw)}" />\`);
        if (g.cube) {
          const c = g.cube;
          parts.push(\`<rect x="\${f(c.x)}" y="\${f(c.y)}" width="\${f(c.size)}" height="\${f(c.size)}" fill="\${c.wallFill || 'none'}" stroke="#000000" stroke-width="\${f(g.sw)}" stroke-linejoin="miter" />\`);
        }
        if (g.viewId === 'top' || g.viewId === 'bottom') {
          parts.push(\`<circle cx="\${f(g.center)}" cy="\${f(g.center)}" r="\${f(g.latR)}" fill="none" stroke="#000000" stroke-width="\${f(g.sw)}" />\`);
          for (const t of g.radialTicks) parts.push(\`<line x1="\${f(t.x1)}" y1="\${f(t.y1)}" x2="\${f(t.x2)}" y2="\${f(t.y2)}" stroke="#000000" stroke-width="\${f(g.sw)}" stroke-linecap="round" />\`);
        } else {
          for (const c of g.latChords) parts.push(\`<line x1="\${f(c.x1)}" y1="\${f(c.y1)}" x2="\${f(c.x2)}" y2="\${f(c.y2)}" stroke="#000000" stroke-width="\${f(g.sw)}" stroke-linecap="round" />\`);
          for (const poly of g.polys) {
            const d = poly.map((p, i) => \`\${i === 0 ? 'M' : 'L'} \${f(p.x)} \${f(p.y)}\`).join(' ');
            parts.push(\`<path d="\${d}" fill="none" stroke="#000000" stroke-width="\${f(g.sw)}" stroke-linecap="round" stroke-linejoin="round" />\`);
          }
        }
        if (g.sticker) {
          const s = g.sticker;
          parts.push(\`<rect x="\${f(s.x)}" y="\${f(s.y)}" width="\${f(s.width)}" height="\${f(s.height)}" rx="\${f(s.rx)}" fill="#FFFFFF" stroke="#0A0A0A" stroke-width="\${f(s.strokeWidth)}" />\`);
          parts.push(\`<text x="\${f(s.centerX)}" y="\${f(s.centerY)}" fill="#0A0A0A" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="\${f(s.fontSize)}" font-weight="700" text-anchor="middle" dominant-baseline="central">\${s.label}</text>\`);
        }
      }
      const defsXml = defs.length > 0 ? \`\\n  <defs>\${defs.join('')}</defs>\` : '';
      return \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 \${g.size} \${g.size}" width="\${g.size}" height="\${g.size}">\${defsXml}\\n  \${parts.join('\\n  ')}\\n</svg>\`;
    }

    function renderPngBlob(viewId, inside = isInsideView, size = 1024) {
      const g = computeExportGeom(viewId, size, inside);
      const canvas = document.createElement('canvas');
      canvas.width = g.size;
      canvas.height = g.size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, g.size, g.size);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = g.sw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const hasSkin = noiseConfig.preset !== 'none';
      const drawSticker = (s) => {
        ctx.beginPath();
        ctx.moveTo(s.x + s.rx, s.y);
        ctx.lineTo(s.x + s.width - s.rx, s.y);
        ctx.quadraticCurveTo(s.x + s.width, s.y, s.x + s.width, s.y + s.rx);
        ctx.lineTo(s.x + s.width, s.y + s.height - s.rx);
        ctx.quadraticCurveTo(s.x + s.width, s.y + s.height, s.x + s.width - s.rx, s.y + s.height);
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
        ctx.font = \`700 \${s.fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace\`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.label, s.centerX, s.centerY + s.fontSize * 0.04);
      };
      if (g.inside) {
        if (hasSkin && !(showCube && showCubeWalls)) {
          ctx.drawImage(rgbaToCanvas(g.size, g.size, renderInsideFaceNoiseRgba(g.size, viewId, noiseConfig)), 0, 0);
        }
        if (g.insideLatR > 0) {
          ctx.beginPath();
          ctx.arc(g.center, g.center, g.insideLatR, 0, Math.PI * 2);
          ctx.stroke();
          for (const t of g.radialTicks) {
            ctx.beginPath(); ctx.moveTo(t.x1, t.y1); ctx.lineTo(t.x2, t.y2); ctx.stroke();
          }
        } else if (g.insideLatPolys.length > 0) {
          for (const poly of g.insideLatPolys) {
            ctx.beginPath();
            ctx.moveTo(poly[0].x, poly[0].y);
            for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
            ctx.stroke();
          }
          ctx.save();
          ctx.lineCap = 'square';
          for (const poly of g.polys) {
            ctx.beginPath();
            ctx.moveTo(poly[0].x, poly[0].y);
            for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
            ctx.stroke();
          }
          ctx.restore();
        }
        if (g.sticker) drawSticker(g.sticker);
        if (g.cube) {
          const c = g.cube;
          const inset = g.sw / 2;
          ctx.save();
          ctx.lineJoin = 'miter';
          if (c.wallFill) {
            ctx.fillStyle = c.wallFill;
            ctx.fillRect(0, 0, g.size, g.size);
          }
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = g.sw;
          ctx.strokeRect(inset, inset, g.size - g.sw, g.size - g.sw);
          ctx.restore();
        }
      } else {
        ctx.beginPath();
        ctx.arc(g.center, g.center, g.r, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        if (hasSkin) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(g.center, g.center, g.r, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(rgbaToCanvas(g.size, g.size, renderOrthoNoiseRgba(g.size, g.center, g.r, viewId, noiseConfig)), 0, 0);
          ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(g.center, g.center, g.r, 0, Math.PI * 2);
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
          ctx.lineWidth = g.sw;
          ctx.strokeRect(c.x, c.y, c.size, c.size);
          ctx.restore();
        }
        if (g.viewId === 'top' || g.viewId === 'bottom') {
          ctx.beginPath();
          ctx.arc(g.center, g.center, g.latR, 0, Math.PI * 2);
          ctx.stroke();
          for (const t of g.radialTicks) {
            ctx.beginPath(); ctx.moveTo(t.x1, t.y1); ctx.lineTo(t.x2, t.y2); ctx.stroke();
          }
        } else {
          for (const c of g.latChords) {
            ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x2, c.y2); ctx.stroke();
          }
          for (const poly of g.polys) {
            ctx.beginPath();
            ctx.moveTo(poly[0].x, poly[0].y);
            for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
            ctx.stroke();
          }
        }
        if (g.sticker) drawSticker(g.sticker);
      }
      return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
    }

    exportPngBtn.addEventListener('click', async () => {
      if (!exportPreset) return;
      const id = exportPreset.id;
      const suffix = isInsideView ? '-inside-view' : '-view';
      const blob = await renderPngBlob(id, isInsideView);
      if (blob) downloadBlob(blob, \`sphere-\${id}\${suffix}.png\`);
      closeExport();
    });

    const CRC_TABLE = (() => {
      const t = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        t[i] = c >>> 0;
      }
      return t;
    })();
    function crc32(bytes) {
      let c = 0xffffffff;
      for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    }
    function buildZipBlob(entries) {
      const enc = new TextEncoder();
      const now = new Date();
      const dt = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
      const dd = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);
      let localSize = 0, cdSize = 0;
      const prep = entries.map((e) => {
        const name = enc.encode(e.path);
        const item = { name, data: e.data, crc: crc32(e.data), off: localSize };
        localSize += 30 + name.length + e.data.length;
        cdSize += 46 + name.length;
        return item;
      });
      const out = new Uint8Array(localSize + cdSize + 22);
      const v = new DataView(out.buffer);
      let p = 0;
      for (const it of prep) {
        v.setUint32(p, 0x04034b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, 0x0800, true);
        v.setUint16(p + 10, dt, true); v.setUint16(p + 12, dd, true); v.setUint32(p + 14, it.crc, true);
        v.setUint32(p + 18, it.data.length, true); v.setUint32(p + 22, it.data.length, true);
        v.setUint16(p + 26, it.name.length, true); out.set(it.name, p + 30); p += 30 + it.name.length;
        out.set(it.data, p); p += it.data.length;
      }
      const cdOff = p;
      for (const it of prep) {
        v.setUint32(p, 0x02014b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, 20, true);
        v.setUint16(p + 8, 0x0800, true); v.setUint16(p + 12, dt, true); v.setUint16(p + 14, dd, true);
        v.setUint32(p + 16, it.crc, true); v.setUint32(p + 20, it.data.length, true);
        v.setUint32(p + 24, it.data.length, true); v.setUint16(p + 28, it.name.length, true);
        v.setUint32(p + 42, it.off, true); out.set(it.name, p + 46); p += 46 + it.name.length;
      }
      v.setUint32(p, 0x06054b50, true); v.setUint16(p + 8, prep.length, true); v.setUint16(p + 10, prep.length, true);
      v.setUint32(p + 12, cdSize, true); v.setUint32(p + 16, cdOff, true);
      return new Blob([out.buffer], { type: 'application/zip' });
    }

    function syncZipUi() {
      zipSub.textContent = outlineWidthPx + 'px · stickers ' + (showStickers ? 'on' : 'off') + (noiseConfig.preset !== 'none' ? ' · ' + noiseConfig.preset : '') + (showCube ? ' · cube ' + (showCubeWalls ? 'walls' : 'frame') : '') + ' · 1024×1024';
      for (const b of zipFormatButtons) {
        const active = b.dataset.zipFmt === bulkZipFormat;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      }
      for (const el of zipDialog.querySelectorAll('[data-zip-count]')) {
        const n = Number(el.dataset.zipCount);
        el.textContent = bulkZipFormat === 'both' ? (n * 2) + ' files' : n + ' ' + bulkZipFormat.toUpperCase();
      }
    }
    function openBulkZip() {
      closeExport(); closeLayoutDialog(); closeNoiseDialog();
      syncZipUi();
      exportBackdrop.hidden = false;
      zipDialog.hidden = false;
      downloadZipBtn.classList.add('active');
      downloadZipBtn.setAttribute('aria-expanded', 'true');
    }
    function closeBulkZip() {
      zipDialog.hidden = true;
      syncBackdrop();
      downloadZipBtn.classList.remove('active');
      downloadZipBtn.setAttribute('aria-expanded', 'false');
    }
    async function runBulkZip(scope) {
      if (bulkZipBusy) return;
      bulkZipBusy = true;
      try {
        const enc = new TextEncoder();
        const modes = scope === 'outside' ? [false] : scope === 'inside' ? [true] : [false, true];
        const kinds = bulkZipFormat === 'both' ? ['png', 'svg'] : [bulkZipFormat];
        const entries = [];
        for (const inside of modes) {
          const dir = scope === 'all' ? (inside ? 'inside/' : 'outside/') : '';
          const suf = inside ? '-inside-view' : '-view';
          for (const preset of CFG.presets) {
            for (const kind of kinds) {
              const path = dir + 'sphere-' + preset.id + suf + '.' + kind;
              if (kind === 'svg') {
                entries.push({ path, data: enc.encode(buildSvgString(preset.id, inside)) });
              } else {
                const blob = await renderPngBlob(preset.id, inside);
                entries.push({ path, data: new Uint8Array(await blob.arrayBuffer()) });
              }
            }
          }
        }
        const zipName = scope === 'outside' ? 'sphere-outside-views.zip' : scope === 'inside' ? 'sphere-inside-views.zip' : 'sphere-all-views.zip';
        downloadBlob(buildZipBlob(entries), zipName);
        closeBulkZip();
      } finally {
        bulkZipBusy = false;
      }
    }

    function getCrossPlacements(inside) {
      const mid = inside ? ['east', 'south', 'west', 'north'] : ['west', 'south', 'east', 'north'];
      return [
        { viewId: 'top', col: 1, row: 0 },
        { viewId: mid[0], col: 0, row: 1 },
        { viewId: mid[1], col: 1, row: 1 },
        { viewId: mid[2], col: 2, row: 1 },
        { viewId: mid[3], col: 3, row: 1 },
        { viewId: 'bottom', col: 1, row: 2 },
      ];
    }

    function buildCrossSvgString(inside, tile = 512) {
      const totalW = tile * 4, totalH = tile * 3;
      const f = (n) => Number(n.toFixed(2));
      const groups = [];
      for (const slot of getCrossPlacements(inside)) {
        const tileSvg = buildSvgString(slot.viewId, inside, tile);
        const nl = tileSvg.indexOf('\\n'), end = tileSvg.lastIndexOf('</svg>');
        const inner = (nl !== -1 && end !== -1) ? tileSvg.slice(nl + 1, end) : tileSvg;
        const border = showCube ? '' : \`\\n  <rect x="0.75" y="0.75" width="\${f(tile - 1.5)}" height="\${f(tile - 1.5)}" fill="none" stroke="#D4D4D4" stroke-width="1.5" />\`;
        groups.push(\`  <g transform="translate(\${slot.col * tile}, \${slot.row * tile})" clip-path="url(#cross-tile-clip)">\\n\${inner}\${border}\\n  </g>\`);
      }
      return \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 \${totalW} \${totalH}" width="\${totalW}" height="\${totalH}">\\n  <defs>\\n    <clipPath id="cross-tile-clip"><rect x="0" y="0" width="\${tile}" height="\${tile}" /></clipPath>\\n  </defs>\\n  <rect width="\${totalW}" height="\${totalH}" fill="#FFFFFF" />\\n\${groups.join('\\n')}\\n</svg>\`;
    }

    async function renderCrossPngBlob(inside, tile = 512) {
      const totalW = tile * 4, totalH = tile * 3;
      const canvas = document.createElement('canvas');
      canvas.width = totalW; canvas.height = totalH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, totalW, totalH);
      for (const slot of getCrossPlacements(inside)) {
        const blob = await renderPngBlob(slot.viewId, inside, tile);
        const bmp = await createImageBitmap(blob);
        const ox = slot.col * tile, oy = slot.row * tile;
        ctx.drawImage(bmp, ox, oy, tile, tile);
        bmp.close();
        if (!showCube) {
          ctx.save(); ctx.strokeStyle = '#D4D4D4'; ctx.lineWidth = 1.5;
          ctx.strokeRect(ox + 0.75, oy + 0.75, tile - 1.5, tile - 1.5); ctx.restore();
        }
      }
      return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
    }

    function projectEquirect(x, y, z, w, h, inside) {
      const len = Math.hypot(x, y, z) || 1;
      const az = Math.atan2(x / len, z / len);
      const lat = Math.asin(clamp(y / len, -1, 1));
      const u = inside ? 0.5 - az / (2 * Math.PI) : 0.5 + az / (2 * Math.PI);
      const v = 0.5 - lat / Math.PI;
      return { x: u * w, y: v * h };
    }

    function sampleCubeEdgeEquirect(p0, p1, w, h, inside, steps = 48) {
      const segs = []; let cur = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const pt = projectEquirect(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t, w, h, inside);
        if (cur.length > 0) {
          const prev = cur[cur.length - 1];
          if (Math.abs(pt.x - prev.x) > w * 0.5) {
            const wd = pt.x > prev.x ? -1 : 1;
            const ex = wd > 0 ? w : 0;
            const ey = prev.y + (pt.y - prev.y) * ((ex - prev.x) / ((pt.x + wd * w) - prev.x || 1));
            cur.push({ x: ex, y: ey }); segs.push(cur);
            cur = [{ x: wd > 0 ? 0 : w, y: ey }];
          }
        }
        cur.push(pt);
      }
      if (cur.length > 1) segs.push(cur);
      return segs;
    }

    function computePanoramaGeom(inside, w = 2048) {
      const h = Math.round(w / 2);
      const sw = clamp(outlineWidthPx, 1, 10) * (h / 900);
      const latYTop = h * (0.5 - CFG.latDeg / 180), latYBot = h * (0.5 + CFG.latDeg / 180);
      const lonXs = [1 / 8, 3 / 8, 5 / 8, 7 / 8].map((f) => f * w);
      const cubeFaces = [];
      const cubeEdges = [];
      if (showCube) {
        const fillOf = (id) => showCubeWalls ? (CFG.cubeWallFills[id] || '#EDEDED') : null;
        const steps = 192, topH = [], botH = [];
        for (let i = 0; i <= steps; i++) {
          const u = i / steps, xPx = u * w;
          const az = inside ? (0.5 - u) * 2 * Math.PI : (u - 0.5) * 2 * Math.PI;
          const denom = Math.max(Math.abs(Math.sin(az)), Math.abs(Math.cos(az)));
          const latCube = Math.atan(denom);
          topH.push({ x: xPx, y: (0.5 - latCube / Math.PI) * h });
          botH.push({ x: xPx, y: (0.5 + latCube / Math.PI) * h });
        }
        const sl = (u0, u1, arr) => arr.slice(Math.round(u0 * steps), Math.round(u1 * steps) + 1);
        const mkQuad = (id, u0, u1) => ({ viewId: id, wallFill: fillOf(id), points: [...sl(u0, u1, topH), ...sl(u0, u1, botH).reverse()] });
        cubeFaces.push(
          { viewId: 'top', wallFill: fillOf('top'), points: [{ x: 0, y: 0 }, { x: w, y: 0 }, ...[...topH].reverse()] },
          { viewId: 'bottom', wallFill: fillOf('bottom'), points: [...botH, { x: w, y: h }, { x: 0, y: h }] },
          mkQuad(inside ? 'east' : 'west', 1 / 8, 3 / 8),
          mkQuad('south', 3 / 8, 5 / 8),
          mkQuad(inside ? 'west' : 'east', 5 / 8, 7 / 8),
          mkQuad('north', 0, 1 / 8),
          mkQuad('north', 7 / 8, 1),
        );
        const ch = CFG.cubeHalfEdge;
        const pairs = [
          [[-ch, ch, -ch], [ch, ch, -ch]], [[ch, ch, -ch], [ch, ch, ch]], [[ch, ch, ch], [-ch, ch, ch]], [[-ch, ch, ch], [-ch, ch, -ch]],
          [[-ch, -ch, -ch], [ch, -ch, -ch]], [[ch, -ch, -ch], [ch, -ch, ch]], [[ch, -ch, ch], [-ch, -ch, ch]], [[-ch, -ch, ch], [-ch, -ch, -ch]],
          [[-ch, -ch, -ch], [-ch, ch, -ch]], [[ch, -ch, -ch], [ch, ch, -ch]], [[ch, -ch, ch], [ch, ch, ch]], [[-ch, -ch, ch], [-ch, ch, ch]],
        ];
        for (const [p0, p1] of pairs) cubeEdges.push(...sampleCubeEdgeEquirect(p0, p1, w, h, inside));
      }
      const stickers = [];
      if (showStickers && !(inside && showCube && showCubeWalls)) {
        const pw = (30 / 360) * w, ph = (15 / 180) * h;
        const swRect = pw * (480 / 512), shRect = ph * (224 / 256), rx = pw * (36 / 512), stw = pw * (12 / 512), fs = ph * (92 / 256);
        const items = [
          { label: inside ? 'EAST' : 'WEST', cx: w * 0.25, cy: h * 0.5 },
          { label: 'SOUTH', cx: w * 0.5, cy: h * 0.5 },
          { label: inside ? 'WEST' : 'EAST', cx: w * 0.75, cy: h * 0.5 },
          { label: 'NORTH', cx: 0, cy: h * 0.5 },
          { label: 'NORTH', cx: w, cy: h * 0.5 },
          { label: 'TOP', cx: w * 0.5, cy: h * 0.055 },
          { label: 'BOTTOM', cx: w * 0.5, cy: h * 0.945 },
        ];
        for (const it of items) stickers.push({ label: it.label, cx: it.cx, cy: it.cy, w: swRect, h: shRect, rx, stw, fs });
      }
      return { w, h, inside, sw, latYTop, latYBot, lonXs, cubeFaces, cubeEdges, stickers };
    }

    function buildPanoramaSvgString(inside, w = 2048) {
      const g = computePanoramaGeom(inside, w);
      const f = (n) => Number(n.toFixed(2));
      const sw = f(g.sw);
      const parts = [\`<rect width="\${g.w}" height="\${g.h}" fill="#FFFFFF" />\`];
      if (noiseConfig.preset !== 'none' && !(inside && showCube && showCubeWalls)) {
        const skinUrl = rgbaToDataUrl(g.w, g.h, renderEquirectNoiseRgba(g.w, g.h, noiseConfig, inside));
        parts.push(\`<image href="\${skinUrl}" x="0" y="0" width="\${g.w}" height="\${g.h}" />\`);
      }
      const addCut = () => {
        parts.push(\`<line x1="0" y1="\${f(g.latYTop)}" x2="\${g.w}" y2="\${f(g.latYTop)}" stroke="#000000" stroke-width="\${sw}" />\`);
        parts.push(\`<line x1="0" y1="\${f(g.latYBot)}" x2="\${g.w}" y2="\${f(g.latYBot)}" stroke="#000000" stroke-width="\${sw}" />\`);
        for (const lx of g.lonXs) parts.push(\`<line x1="\${f(lx)}" y1="\${f(g.latYTop)}" x2="\${f(lx)}" y2="\${f(g.latYBot)}" stroke="#000000" stroke-width="\${sw}" stroke-linecap="round" />\`);
        for (const s of g.stickers) {
          parts.push(\`<rect x="\${f(s.cx - s.w / 2)}" y="\${f(s.cy - s.h / 2)}" width="\${f(s.w)}" height="\${f(s.h)}" rx="\${f(s.rx)}" fill="#FFFFFF" stroke="#0A0A0A" stroke-width="\${f(s.stw)}" />\`);
          parts.push(\`<text x="\${f(s.cx)}" y="\${f(s.cy)}" fill="#0A0A0A" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="\${f(s.fs)}" font-weight="700" text-anchor="middle" dominant-baseline="central">\${s.label}</text>\`);
        }
      };
      const addWalls = () => {
        for (const fc of g.cubeFaces) {
          if (!fc.wallFill) continue;
          parts.push(\`<path d="\${fc.points.map((pt, i) => \`\${i === 0 ? 'M' : 'L'} \${f(pt.x)} \${f(pt.y)}\`).join(' ')} Z" fill="\${fc.wallFill}" stroke="none" />\`);
        }
      };
      const addEdges = () => {
        for (const poly of g.cubeEdges) {
          parts.push(\`<path d="\${poly.map((pt, i) => \`\${i === 0 ? 'M' : 'L'} \${f(pt.x)} \${f(pt.y)}\`).join(' ')}" fill="none" stroke="#000000" stroke-width="\${sw}" stroke-linecap="round" stroke-linejoin="round" />\`);
        }
      };
      if (g.inside) {
        if (!(showCube && showCubeWalls)) addCut();
        if (showCube) { addWalls(); addEdges(); }
      } else {
        if (showCube) { addWalls(); addEdges(); }
        addCut();
      }
      return \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 \${g.w} \${g.h}" width="\${g.w}" height="\${g.h}">\\n  \${parts.join('\\n  ')}\\n</svg>\`;
    }

    function renderPanoramaPngBlob(inside, w = 2048) {
      const g = computePanoramaGeom(inside, w);
      const canvas = document.createElement('canvas');
      canvas.width = g.w; canvas.height = g.h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, g.w, g.h);
      if (noiseConfig.preset !== 'none' && !(inside && showCube && showCubeWalls)) {
        ctx.drawImage(rgbaToCanvas(g.w, g.h, renderEquirectNoiseRgba(g.w, g.h, noiseConfig, inside)), 0, 0);
      }
      const drawCut = () => {
        ctx.strokeStyle = '#000000'; ctx.lineWidth = g.sw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(0, g.latYTop); ctx.lineTo(g.w, g.latYTop); ctx.moveTo(0, g.latYBot); ctx.lineTo(g.w, g.latYBot); ctx.stroke();
        for (const lx of g.lonXs) { ctx.beginPath(); ctx.moveTo(lx, g.latYTop); ctx.lineTo(lx, g.latYBot); ctx.stroke(); }
        for (const s of g.stickers) {
          const sx = s.cx - s.w / 2, sy = s.cy - s.h / 2, r = Math.min(s.rx, s.w / 2, s.h / 2);
          ctx.beginPath();
          ctx.moveTo(sx + r, sy); ctx.lineTo(sx + s.w - r, sy); ctx.quadraticCurveTo(sx + s.w, sy, sx + s.w, sy + r);
          ctx.lineTo(sx + s.w, sy + s.h - r); ctx.quadraticCurveTo(sx + s.w, sy + s.h, sx + s.w - r, sy + s.h);
          ctx.lineTo(sx + r, sy + s.h); ctx.quadraticCurveTo(sx, sy + s.h, sx, sy + s.h - r);
          ctx.lineTo(sx, sy + r); ctx.quadraticCurveTo(sx, sy, sx + r, sy); ctx.closePath();
          ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.lineWidth = s.stw; ctx.strokeStyle = '#0A0A0A'; ctx.stroke();
          ctx.fillStyle = '#0A0A0A'; ctx.font = \`700 \${s.fs}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace\`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s.label, s.cx, s.cy + s.fs * 0.04);
        }
      };
      const drawWalls = () => {
        for (const fc of g.cubeFaces) {
          if (!fc.wallFill || fc.points.length === 0) continue;
          ctx.beginPath(); ctx.moveTo(fc.points[0].x, fc.points[0].y);
          for (let i = 1; i < fc.points.length; i++) ctx.lineTo(fc.points[i].x, fc.points[i].y);
          ctx.closePath(); ctx.fillStyle = fc.wallFill; ctx.fill();
        }
      };
      const drawEdges = () => {
        ctx.strokeStyle = '#000000'; ctx.lineWidth = g.sw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const poly of g.cubeEdges) {
          if (poly.length === 0) continue;
          ctx.beginPath(); ctx.moveTo(poly[0].x, poly[0].y);
          for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
          ctx.stroke();
        }
      };
      if (g.inside) {
        if (!(showCube && showCubeWalls)) drawCut();
        if (showCube) { drawWalls(); drawEdges(); }
      } else {
        if (showCube) { drawWalls(); drawEdges(); }
        drawCut();
      }
      return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
    }

    function syncLayoutUi() {
      layoutSub.textContent = layoutPerspective + ' · ' + outlineWidthPx + 'px · stickers ' + (showStickers ? 'on' : 'off') + (noiseConfig.preset !== 'none' ? ' · ' + noiseConfig.preset : '') + (showCube ? ' · cube ' + (showCubeWalls ? 'walls' : 'frame') : '');
      for (const b of layoutPerspButtons) {
        const active = b.dataset.layoutPersp === layoutPerspective;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      }
    }
    function openLayoutDialog() {
      closeExport(); closeBulkZip(); closeNoiseDialog();
      layoutPerspective = isInsideView ? 'inside' : 'outside';
      syncLayoutUi();
      exportBackdrop.hidden = false;
      layoutDialog.hidden = false;
      layoutExportBtn.classList.add('active');
      layoutExportBtn.setAttribute('aria-expanded', 'true');
    }
    function closeLayoutDialog() {
      layoutDialog.hidden = true;
      syncBackdrop();
      layoutExportBtn.classList.remove('active');
      layoutExportBtn.setAttribute('aria-expanded', 'false');
    }

    function syncNoiseUi() {
      const activeMeta = CFG.noisePresets.find((p) => p.id === noiseConfig.preset) || CFG.noisePresets[0];
      noiseSub.textContent = noiseConfig.preset === 'none'
        ? 'Solid White · Seamless 3D S² field'
        : activeMeta.label + ' · ' + noiseConfig.scale.toFixed(1) + '× · seed ' + noiseConfig.seed + ' · ' + noiseConfig.colorMode;
      for (const b of noisePresetButtons) {
        const act = b.dataset.noisePreset === noiseConfig.preset;
        b.classList.toggle('active', act);
        b.setAttribute('aria-pressed', String(act));
      }
      noiseScaleSlider.value = String(noiseConfig.scale);
      noiseScaleVal.textContent = noiseConfig.scale.toFixed(1) + '×';
      noiseContrastSlider.value = String(noiseConfig.contrast);
      noiseContrastVal.textContent = noiseConfig.contrast.toFixed(1) + '×';
      noiseSeedVal.textContent = 'Seed ' + noiseConfig.seed;
      noiseColorBtn.classList.toggle('active', noiseConfig.colorMode === 'color');
      noiseColorBtn.setAttribute('aria-pressed', String(noiseConfig.colorMode === 'color'));
      noiseMonoBtn.classList.toggle('active', noiseConfig.colorMode === 'mono');
      noiseMonoBtn.setAttribute('aria-pressed', String(noiseConfig.colorMode === 'mono'));
      noiseInvertBtn.classList.toggle('active', noiseConfig.invert);
      noiseInvertBtn.setAttribute('aria-pressed', String(noiseConfig.invert));
    }
    function applyNoiseChange() {
      syncNoiseUi();
      syncVisuals();
      updateHud();
      syncZipUi();
      syncLayoutUi();
      requestRender();
    }
    function openNoiseDialog() {
      closeExport(); closeBulkZip(); closeLayoutDialog();
      syncNoiseUi();
      exportBackdrop.hidden = false;
      noiseDialog.hidden = false;
      noiseMenuBtn.classList.add('active');
      noiseMenuBtn.setAttribute('aria-expanded', 'true');
    }
    function closeNoiseDialog() {
      noiseDialog.hidden = true;
      syncBackdrop();
      noiseMenuBtn.classList.toggle('active', noiseConfig.preset !== 'none');
      noiseMenuBtn.setAttribute('aria-expanded', 'false');
    }
    async function runLayoutDownload(kind, format) {
      if (layoutBusy) return;
      layoutBusy = true;
      const inside = layoutPerspective === 'inside';
      const filename = kind === 'panorama' ? \`sphere-panorama-\${layoutPerspective}.\${format}\` : \`sphere-box-cross-\${layoutPerspective}.\${format}\`;
      try {
        if (format === 'svg') {
          const svg = kind === 'panorama' ? buildPanoramaSvgString(inside) : buildCrossSvgString(inside);
          downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), filename);
        } else {
          const blob = kind === 'panorama' ? await renderPanoramaPngBlob(inside) : await renderCrossPngBlob(inside);
          if (blob) downloadBlob(blob, filename);
        }
        closeLayoutDialog();
      } finally {
        layoutBusy = false;
      }
    }

    exportBackdrop.addEventListener('click', () => { closeExport(); closeBulkZip(); closeLayoutDialog(); closeNoiseDialog(); });
    exportBackdrop.addEventListener('contextmenu', (e) => { e.preventDefault(); closeExport(); closeBulkZip(); closeLayoutDialog(); closeNoiseDialog(); });
    exportClose.addEventListener('click', closeExport);
    noiseMenuBtn.addEventListener('click', () => { if (noiseDialog.hidden) openNoiseDialog(); else closeNoiseDialog(); });
    noiseClose.addEventListener('click', closeNoiseDialog);
    for (const b of noisePresetButtons) {
      b.addEventListener('click', () => { noiseConfig.preset = b.dataset.noisePreset; applyNoiseChange(); });
    }
    noiseScaleSlider.addEventListener('input', (e) => { noiseConfig.scale = Number(e.target.value); applyNoiseChange(); });
    noiseContrastSlider.addEventListener('input', (e) => { noiseConfig.contrast = Number(e.target.value); applyNoiseChange(); });
    noiseSeedPrev.addEventListener('click', () => { noiseConfig.seed = (noiseConfig.seed + 99) % 100; applyNoiseChange(); });
    noiseSeedNext.addEventListener('click', () => { noiseConfig.seed = (noiseConfig.seed + 1) % 100; applyNoiseChange(); });
    noiseShuffleBtn.addEventListener('click', () => { noiseConfig.seed = (noiseConfig.seed + 13 + Math.floor(Math.random() * 59)) % 100; applyNoiseChange(); });
    noiseColorBtn.addEventListener('click', () => { noiseConfig.colorMode = 'color'; applyNoiseChange(); });
    noiseMonoBtn.addEventListener('click', () => { noiseConfig.colorMode = 'mono'; applyNoiseChange(); });
    noiseInvertBtn.addEventListener('click', () => { noiseConfig.invert = !noiseConfig.invert; applyNoiseChange(); });

    layoutExportBtn.addEventListener('click', () => { if (layoutDialog.hidden) openLayoutDialog(); else closeLayoutDialog(); });
    layoutClose.addEventListener('click', closeLayoutDialog);
    for (const b of layoutPerspButtons) {
      b.addEventListener('click', () => { layoutPerspective = b.dataset.layoutPersp; syncLayoutUi(); });
    }
    layoutPanoSvgBtn.addEventListener('click', () => runLayoutDownload('panorama', 'svg'));
    layoutPanoPngBtn.addEventListener('click', () => runLayoutDownload('panorama', 'png'));
    layoutCrossSvgBtn.addEventListener('click', () => runLayoutDownload('cross', 'svg'));
    layoutCrossPngBtn.addEventListener('click', () => runLayoutDownload('cross', 'png'));

    downloadZipBtn.addEventListener('click', () => { if (zipDialog.hidden) openBulkZip(); else closeBulkZip(); });
    zipClose.addEventListener('click', closeBulkZip);
    for (const b of zipFormatButtons) {
      b.addEventListener('click', () => { bulkZipFormat = b.dataset.zipFmt; syncZipUi(); });
    }
    zipOutsideBtn.addEventListener('click', () => runBulkZip('outside'));
    zipInsideBtn.addEventListener('click', () => runBulkZip('inside'));
    zipAllBtn.addEventListener('click', () => runBulkZip('all'));

    for (const btn of viewButtons) {
      const preset = CFG.presets.find((p) => p.id === btn.dataset.viewId);
      btn.addEventListener('click', () => {
        autoOrbit = false;
        closeExport(); closeBulkZip(); closeLayoutDialog(); closeNoiseDialog();
        syncAutoLoop();
        teleportTo(preset.azimuthDeg, preset.elevationDeg);
      });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeBulkZip(); closeLayoutDialog(); closeNoiseDialog();
        openExport(btn, preset);
      });
    }

    insideBtn.addEventListener('click', () => { closeBulkZip(); closeLayoutDialog(); closeNoiseDialog(); toggleInsideView(); });
    insideBtn.addEventListener('contextmenu', () => { closeExport(); closeBulkZip(); closeLayoutDialog(); closeNoiseDialog(); });

    stickersBtn.addEventListener('click', () => {
      showStickers = !showStickers;
      syncVisuals(); updateHud(); syncZipUi(); syncLayoutUi(); requestRender();
    });

    cubeBtn.addEventListener('click', () => {
      showCube = !showCube;
      syncVisuals(); updateHud(); syncZipUi(); syncLayoutUi(); requestRender();
    });

    wallsBtn.addEventListener('click', () => {
      showCubeWalls = !showCubeWalls;
      syncVisuals(); updateHud(); syncZipUi(); syncLayoutUi(); requestRender();
    });

    orbitBtn.addEventListener('click', () => {
      autoOrbit = !autoOrbit;
      syncAutoLoop(); updateHud();
    });

    resetBtn.addEventListener('click', () => { closeBulkZip(); closeLayoutDialog(); closeNoiseDialog(); resetAll(); });

    dockToggle.addEventListener('click', () => {
      controlsOpen = !controlsOpen;
      dockPanel.hidden = !controlsOpen;
      dockToggle.textContent = controlsOpen ? 'Hide Controls' : 'Show Controls';
      dockToggle.setAttribute('aria-expanded', String(controlsOpen));
      dockToggle.setAttribute('aria-label', controlsOpen ? 'Hide controls' : 'Show controls');
    });

    outlineSlider.addEventListener('input', (e) => {
      outlineWidthPx = Number(e.target.value);
      outlineValue.textContent = outlineWidthPx + 'px';
      syncVisuals(); updateHud(); syncZipUi(); syncLayoutUi(); requestRender();
    });

    orthoControls.addEventListener('change', () => { updateHud(); if (!autoLoopRunning) requestRender(); });
    orthoControls.addEventListener('start', () => host.classList.add('dragging'));
    orthoControls.addEventListener('end', () => { host.classList.remove('dragging'); updateHud(); });
    insideControls.addEventListener('change', () => { updateHud(); if (!autoLoopRunning) requestRender(); });
    insideControls.addEventListener('start', () => host.classList.add('dragging'));
    insideControls.addEventListener('end', () => { host.classList.remove('dragging'); updateHud(); });

    window.addEventListener('resize', () => {
      const w = host.clientWidth || window.innerWidth;
      const h = host.clientHeight || window.innerHeight;
      frustum = computeOrthoFrustum(ORTHO_BASE_HEIGHT, w / h);
      orthoCamera.left = -frustum.halfWidth;
      orthoCamera.right = frustum.halfWidth;
      orthoCamera.top = frustum.halfHeight;
      orthoCamera.bottom = -frustum.halfHeight;
      orthoCamera.updateProjectionMatrix();
      insideCamera.aspect = w / h;
      insideCamera.updateProjectionMatrix();
      renderer.setSize(w, h);
      syncVisuals();
      requestRender();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeExport(); closeBulkZip(); closeLayoutDialog(); closeNoiseDialog(); return; }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') dockToggle.click();
      else if (e.key === 'r' || e.key === 'R') resetAll();
      else if (e.key === 'i' || e.key === 'I') toggleInsideView();
    });

    syncNoiseUi();
    syncVisuals();
    updateHud();
    if (autoOrbit) syncAutoLoop();
    else requestRender();
  </script>
</body>
</html>`;
}
