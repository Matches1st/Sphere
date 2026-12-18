'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Download,
  FolderArchive,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Square,
  Tag,
  Waves,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import SphereViewport, {
  type SphereTelemetry,
  type SphereTeleportRequest,
} from './SphereViewport';
import { SphereViewThumbnail } from './SphereViewThumbnails';
import {
  formatAzimuth,
  formatElevation,
  getFacingDirectionLabel,
  SPHERE_VIEW_PRESETS,
  type SphereViewPreset,
} from '@/lib/sphere-math';
import {
  buildSphereViewSvg,
  renderSphereViewPngBlob,
  triggerBlobDownload,
} from '@/lib/sphere-export';
import {
  buildBulkSphereZipBlob,
  type BulkZipFormat,
  type BulkZipScope,
} from '@/lib/sphere-bulk-export';
import {
  buildSphereCrossSvg,
  buildSpherePanoramaSvg,
  renderSphereCrossPngBlob,
  renderSpherePanoramaPngBlob,
  type SphereLayoutKind,
} from '@/lib/sphere-layout-export';
import {
  DEFAULT_SPHERE_NOISE_CONFIG,
  SPHERE_NOISE_PRESETS,
  type SphereNoiseConfig,
  type SphereNoisePresetId,
} from '@/lib/sphere-noise';

const INITIAL_TELEMETRY: SphereTelemetry = {
  angles: {
    azimuthDeg: 0,
    elevationDeg: 0,
    distance: 5,
  },
  zoom: 1,
  fovDeg: 0,
  cameraPos: { x: 0, y: 0, z: 5 },
  viewDir: { x: 0, y: 0, z: -1 },
};

function formatVec3(v: { x: number; y: number; z: number }): string {
  const fmt = (n: number) => (Math.abs(n) < 0.005 ? '0.00' : n.toFixed(2));
  return `${fmt(v.x)}, ${fmt(v.y)}, ${fmt(v.z)}`;
}

export default function SphereApp() {
  const [telemetry, setTelemetry] =
    useState<SphereTelemetry>(INITIAL_TELEMETRY);
  const [outlineWidthPx, setOutlineWidthPx] = useState<number>(3);
  const [isInsideView, setIsInsideView] = useState<boolean>(false);
  const [showStickers, setShowStickers] = useState<boolean>(true);
  const [showCube, setShowCube] = useState<boolean>(false);
  const [showCubeWalls, setShowCubeWalls] = useState<boolean>(false);
  const [autoOrbit, setAutoOrbit] = useState<boolean>(false);
  const [controlsOpen, setControlsOpen] = useState<boolean>(true);
  const [resetTrigger, setResetTrigger] = useState<number>(0);
  const [teleportRequest, setTeleportRequest] =
    useState<SphereTeleportRequest | null>(null);
  const [exportPrompt, setExportPrompt] = useState<{
    preset: SphereViewPreset;
    x: number;
    y: number;
  } | null>(null);
  const [isExportingPng, setIsExportingPng] = useState<boolean>(false);
  const [isExportingHtml, setIsExportingHtml] = useState<boolean>(false);
  const [bulkZipOpen, setBulkZipOpen] = useState<boolean>(false);
  const [bulkZipFormat, setBulkZipFormat] = useState<BulkZipFormat>('both');
  const [exportingZipScope, setExportingZipScope] =
    useState<BulkZipScope | null>(null);
  const [layoutExportOpen, setLayoutExportOpen] = useState<boolean>(false);
  const [layoutPerspective, setLayoutPerspective] = useState<
    'outside' | 'inside'
  >('outside');
  const [exportingLayoutKey, setExportingLayoutKey] = useState<string | null>(
    null,
  );
  const [noiseConfig, setNoiseConfig] = useState<SphereNoiseConfig>(
    DEFAULT_SPHERE_NOISE_CONFIG,
  );
  const [noiseMenuOpen, setNoiseMenuOpen] = useState<boolean>(false);

  const handleTelemetryChange = useCallback((next: SphereTelemetry) => {
    setTelemetry(next);
  }, []);

  const handleSelectView = useCallback((preset: SphereViewPreset) => {
    setAutoOrbit(false);
    setExportPrompt(null);
    setBulkZipOpen(false);
    setLayoutExportOpen(false);
    setNoiseMenuOpen(false);
    setTeleportRequest((prev) => ({
      azimuthDeg: preset.azimuthDeg,
      elevationDeg: preset.elevationDeg,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const handleViewContextMenu = useCallback(
    (
      event: React.MouseEvent<HTMLButtonElement>,
      preset: SphereViewPreset,
    ) => {
      event.preventDefault();
      event.stopPropagation();
      const rect = event.currentTarget.getBoundingClientRect();
      const menuWidth = 276;
      const menuHeight = 166;
      const preferredX = rect.left - menuWidth - 12;
      const x = Math.max(
        12,
        Math.min(
          preferredX >= 12 ? preferredX : window.innerWidth - menuWidth - 12,
          window.innerWidth - menuWidth - 12,
        ),
      );
      const y = Math.max(
        12,
        Math.min(rect.top, window.innerHeight - menuHeight - 12),
      );
      setBulkZipOpen(false);
      setLayoutExportOpen(false);
      setNoiseMenuOpen(false);
      setExportPrompt({ preset, x, y });
    },
    [],
  );

  const handleDownloadSvg = useCallback(() => {
    if (!exportPrompt) return;
    const { preset } = exportPrompt;
    const svg = buildSphereViewSvg(
      preset.id,
      outlineWidthPx,
      1024,
      showStickers,
      showCube,
      showCubeWalls,
      isInsideView,
      noiseConfig,
    );
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const suffix = isInsideView ? '-inside-view' : '-view';
    triggerBlobDownload(blob, `sphere-${preset.id}${suffix}.svg`);
    setExportPrompt(null);
  }, [
    exportPrompt,
    isInsideView,
    noiseConfig,
    outlineWidthPx,
    showStickers,
    showCube,
    showCubeWalls,
  ]);

  const handleDownloadPng = useCallback(async () => {
    if (!exportPrompt || isExportingPng) return;
    const { preset } = exportPrompt;
    setIsExportingPng(true);
    try {
      const blob = await renderSphereViewPngBlob(
        preset.id,
        outlineWidthPx,
        1024,
        showStickers,
        showCube,
        showCubeWalls,
        isInsideView,
        noiseConfig,
      );
      const suffix = isInsideView ? '-inside-view' : '-view';
      triggerBlobDownload(blob, `sphere-${preset.id}${suffix}.png`);
      setExportPrompt(null);
    } finally {
      setIsExportingPng(false);
    }
  }, [
    exportPrompt,
    isExportingPng,
    isInsideView,
    noiseConfig,
    outlineWidthPx,
    showStickers,
    showCube,
    showCubeWalls,
  ]);

  const handleDownloadHtml = useCallback(async () => {
    if (isExportingHtml) return;
    setIsExportingHtml(true);
    try {
      const response = await fetch('/api/export-html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outlineWidthPx,
          isInsideView,
          showStickers,
          showCube,
          showCubeWalls,
          noiseConfig,
          autoOrbit,
        }),
      });
      if (!response.ok) {
        throw new Error('Failed to generate standalone HTML export');
      }
      const htmlBlob = await response.blob();
      triggerBlobDownload(htmlBlob, 'sphere.html');
    } finally {
      setIsExportingHtml(false);
    }
  }, [
    autoOrbit,
    isExportingHtml,
    isInsideView,
    noiseConfig,
    outlineWidthPx,
    showStickers,
    showCube,
    showCubeWalls,
  ]);

  const handleDownloadBulkZip = useCallback(
    async (scope: BulkZipScope) => {
      if (exportingZipScope !== null) return;
      setExportingZipScope(scope);
      try {
        const result = await buildBulkSphereZipBlob({
          scope,
          format: bulkZipFormat,
          outlineWidthPx,
          sizePx: 1024,
          showStickers,
          showCube,
          showCubeWalls,
          noiseConfig,
        });
        triggerBlobDownload(result.blob, result.filename);
        setBulkZipOpen(false);
      } finally {
        setExportingZipScope(null);
      }
    },
    [
      bulkZipFormat,
      exportingZipScope,
      noiseConfig,
      outlineWidthPx,
      showStickers,
      showCube,
      showCubeWalls,
    ],
  );

  const handleDownloadLayout = useCallback(
    async (kind: SphereLayoutKind, format: 'svg' | 'png') => {
      if (exportingLayoutKey !== null) return;
      const key = `${kind}-${format}`;
      const inside = layoutPerspective === 'inside';
      const filename =
        kind === 'panorama'
          ? `sphere-panorama-${layoutPerspective}.${format}`
          : `sphere-box-cross-${layoutPerspective}.${format}`;

      setExportingLayoutKey(key);
      try {
        if (format === 'svg') {
          const svg =
            kind === 'panorama'
              ? buildSpherePanoramaSvg(
                  outlineWidthPx,
                  2048,
                  showStickers,
                  showCube,
                  showCubeWalls,
                  inside,
                  noiseConfig,
                )
              : buildSphereCrossSvg(
                  outlineWidthPx,
                  512,
                  showStickers,
                  showCube,
                  showCubeWalls,
                  inside,
                  noiseConfig,
                );
          triggerBlobDownload(
            new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
            filename,
          );
        } else {
          const blob =
            kind === 'panorama'
              ? await renderSpherePanoramaPngBlob(
                  outlineWidthPx,
                  2048,
                  showStickers,
                  showCube,
                  showCubeWalls,
                  inside,
                  noiseConfig,
                )
              : await renderSphereCrossPngBlob(
                  outlineWidthPx,
                  512,
                  showStickers,
                  showCube,
                  showCubeWalls,
                  inside,
                  noiseConfig,
                );
          triggerBlobDownload(blob, filename);
        }
        setLayoutExportOpen(false);
      } finally {
        setExportingLayoutKey(null);
      }
    },
    [
      exportingLayoutKey,
      layoutPerspective,
      noiseConfig,
      outlineWidthPx,
      showStickers,
      showCube,
      showCubeWalls,
    ],
  );

  const handleToggleInsideView = useCallback(() => {
    setAutoOrbit(false);
    setExportPrompt(null);
    setBulkZipOpen(false);
    setLayoutExportOpen(false);
    setNoiseMenuOpen(false);
    setIsInsideView((prev) => !prev);
  }, []);

  const handleReset = useCallback(() => {
    setAutoOrbit(false);
    setIsInsideView(false);
    setExportPrompt(null);
    setBulkZipOpen(false);
    setLayoutExportOpen(false);
    setNoiseMenuOpen(false);
    setResetTrigger((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExportPrompt(null);
        setBulkZipOpen(false);
        setLayoutExportOpen(false);
        setNoiseMenuOpen(false);
        return;
      }
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (event.key === 'h' || event.key === 'H') {
        setControlsOpen((prev) => !prev);
      } else if (event.key === 'r' || event.key === 'R') {
        handleReset();
      } else if (event.key === 'i' || event.key === 'I') {
        handleToggleInsideView();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleReset, handleToggleInsideView]);

  const azimuthLabel = formatAzimuth(telemetry.angles.azimuthDeg);
  const elevationLabel = formatElevation(telemetry.angles.elevationDeg);
  const facingLabel = getFacingDirectionLabel(
    telemetry.angles.azimuthDeg,
    telemetry.angles.elevationDeg,
  );
  const zoomOrFovLabel = isInsideView
    ? `${telemetry.fovDeg.toFixed(0)}° FOV`
    : `${telemetry.zoom.toFixed(2)}×`;

  const activeNoiseMeta =
    SPHERE_NOISE_PRESETS.find((p) => p.id === noiseConfig.preset) ??
    SPHERE_NOISE_PRESETS[0];

  return (
    <main
      className="relative h-dvh w-screen overflow-hidden bg-white text-neutral-950"
      data-azimuth={telemetry.angles.azimuthDeg.toFixed(1)}
      data-elevation={telemetry.angles.elevationDeg.toFixed(1)}
      data-zoom={telemetry.zoom.toFixed(2)}
      data-outline={outlineWidthPx}
      data-inside={isInsideView ? 'on' : 'off'}
      data-stickers={showStickers ? 'on' : 'off'}
      data-cube={showCube ? 'on' : 'off'}
      data-cube-walls={showCube && showCubeWalls ? 'on' : 'off'}
      data-noise={noiseConfig.preset}
      data-auto-orbit={autoOrbit ? 'on' : 'off'}
    >
      {/* Full-viewport 3D WebGL Canvas */}
      <div className="absolute inset-0">
        <SphereViewport
          outlineWidthPx={outlineWidthPx}
          isInsideView={isInsideView}
          showStickers={showStickers}
          showCube={showCube}
          showCubeWalls={showCubeWalls}
          noiseConfig={noiseConfig}
          autoOrbit={autoOrbit}
          resetTrigger={resetTrigger}
          teleportRequest={teleportRequest}
          onTelemetryChange={handleTelemetryChange}
        />
      </div>

      {/* Permanent Left-Side Minecraft F3-Style Specifications HUD (Cannot Be Hidden) */}
      <aside
        aria-label="Sphere specifications"
        data-testid="sphere-specs"
        className="pointer-events-none fixed top-3 left-3 z-10 w-[224px] select-none sm:top-5 sm:left-5 sm:w-[298px]"
      >
        <div className="rounded-lg border border-neutral-950/15 bg-white/88 px-2.5 py-2 backdrop-blur-[2px] sm:px-3.5 sm:py-3">
          <div className="mb-1.5 flex items-baseline justify-between border-b border-neutral-950/10 pb-1.5">
            <h1 className="font-display text-sm font-semibold tracking-tight text-neutral-950 sm:text-lg">
              Sphere
            </h1>
            <span className="font-mono text-[9.5px] text-neutral-600 sm:text-[11px]">
              F3 Spec Overlay
            </span>
          </div>

          <div className="space-y-1.5 font-mono text-[9.5px] leading-[1.45] whitespace-nowrap text-neutral-800 tabular-nums sm:space-y-2 sm:text-[11px]">
            <div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Mode</span>
                <span className="font-medium text-neutral-950">
                  {isInsideView ? 'Inside (Perspective)' : 'Outside (Ortho)'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Az / El</span>
                <span
                  className="font-medium text-neutral-950"
                  data-testid="spec-az-el"
                >
                  {azimuthLabel} / {elevationLabel}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">
                  {isInsideView ? 'Lens' : 'Zoom'}
                </span>
                <span data-testid="spec-zoom">{zoomOrFovLabel}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Facing</span>
                <span data-testid="spec-facing">{facingLabel}</span>
              </div>
              <div className="hidden justify-between gap-2 sm:flex">
                <span className="text-neutral-500">XYZ</span>
                <span>{formatVec3(telemetry.cameraPos)}</span>
              </div>
              <div className="hidden justify-between gap-2 sm:flex">
                <span className="text-neutral-500">Look</span>
                <span>{formatVec3(telemetry.viewDir)}</span>
              </div>
            </div>

            <div className="border-t border-neutral-950/10 pt-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Visible Surface</span>
                <span data-testid="spec-visible">
                  {isInsideView ? '100% interior' : '50.0% hemisphere'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Horizon Edge</span>
                <span>
                  {isInsideView ? 'Full 360° surround' : 'Equator (0.0°)'}
                </span>
              </div>
              <div className="hidden justify-between gap-2 sm:flex">
                <span className="text-neutral-500">Radius / Dia</span>
                <span>1.00 / 2.00 u</span>
              </div>
              <div className="hidden justify-between gap-2 sm:flex">
                <span className="text-neutral-500">Fill / Void</span>
                <span>#FFFFFF / #FFFFFF</span>
              </div>
            </div>

            <div className="border-t border-neutral-950/10 pt-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Latitude Lines</span>
                <span>2 (±41.41° · 75% R)</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Longitude Lines</span>
                <span>4 (45/135/225/315°)</span>
              </div>
              <div className="hidden justify-between gap-2 sm:flex">
                <span className="text-neutral-500">Longitude Span</span>
                <span>[-41.41°, +41.41°]</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Line Thickness</span>
                <span data-testid="spec-thickness">
                  {outlineWidthPx.toFixed(1)} px (synced)
                </span>
              </div>
              <div className="hidden justify-between gap-2 sm:flex">
                <span className="text-neutral-500">Auto-Orbit</span>
                <span>{autoOrbit ? 'Active' : 'Off'}</span>
              </div>
              <div className="hidden justify-between gap-2 sm:flex">
                <span className="text-neutral-500">Side Stickers</span>
                <span data-testid="spec-stickers">
                  {showStickers ? 'On (6 faces)' : 'Off'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Inscribed Cube</span>
                <span data-testid="spec-cube">
                  {showCube
                    ? showCubeWalls
                      ? 'On (Walls)'
                      : 'On (Frame)'
                    : 'Off'}
                </span>
              </div>
              {showCube && (
                <div className="hidden justify-between gap-2 sm:flex">
                  <span className="text-neutral-500">Cube Edge / Diag</span>
                  <span>1.15 / 2.00 u</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Skin Noise</span>
                <span data-testid="spec-noise">
                  {noiseConfig.preset === 'none'
                    ? 'Solid White'
                    : `${activeNoiseMeta.label} (${noiseConfig.scale.toFixed(1)}×)`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Right-Side Square Compass View Buttons + Inside View */}
      <nav
        aria-label="Compass sphere views"
        className="fixed top-3 right-3 z-20 grid grid-cols-2 gap-1.5 sm:top-1/2 sm:right-5 sm:-translate-y-1/2 sm:gap-2"
      >
        {SPHERE_VIEW_PRESETS.map((preset) => {
          const isCurrentAngle =
            Math.abs(telemetry.angles.elevationDeg - preset.elevationDeg) < 1 &&
            (Math.abs(preset.elevationDeg) > 85 ||
              Math.abs(
                ((telemetry.angles.azimuthDeg - preset.azimuthDeg + 540) % 360) -
                  180,
              ) < 1);

          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectView(preset)}
              onContextMenu={(event) => handleViewContextMenu(event, preset)}
              aria-label={preset.label}
              className={`flex aspect-square h-[62px] w-[62px] flex-col items-center justify-center gap-0.5 rounded-xl border p-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 sm:h-[78px] sm:w-[78px] sm:gap-1 sm:p-1.5 ${
                isCurrentAngle
                  ? 'border-neutral-950 bg-neutral-950 text-white'
                  : 'border-neutral-950/15 bg-white text-neutral-900 hover:border-neutral-950/40 hover:bg-neutral-50'
              }`}
            >
              <SphereViewThumbnail
                viewId={preset.id}
                active={isCurrentAngle}
                insideMode={isInsideView}
              />
              <span className="text-[9px] leading-none font-medium tracking-tight whitespace-nowrap sm:text-[11px] sm:tracking-normal">
                {preset.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={handleToggleInsideView}
          onContextMenu={() => {
            setExportPrompt(null);
            setLayoutExportOpen(false);
          }}
          aria-pressed={isInsideView}
          aria-label="Inside View"
          className={`flex aspect-square h-[62px] w-[62px] flex-col items-center justify-center gap-0.5 rounded-xl border p-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 sm:h-[78px] sm:w-[78px] sm:gap-1 sm:p-1.5 ${
            isInsideView
              ? 'border-neutral-950 bg-neutral-950 text-white'
              : 'border-neutral-950/15 bg-white text-neutral-900 hover:border-neutral-950/40 hover:bg-neutral-50'
          }`}
        >
          <SphereViewThumbnail
            viewId="inside"
            active={isInsideView}
            insideMode={isInsideView}
          />
          <span className="text-[9px] leading-none font-medium tracking-tight whitespace-nowrap sm:text-[11px] sm:tracking-normal">
            Inside View
          </span>
        </button>
      </nav>

      {/* Right-Click View Export Prompt (SVG or PNG) */}
      <AnimatePresence>
        {exportPrompt && (
          <>
            <div
              className="fixed inset-0 z-30"
              aria-hidden="true"
              onClick={() => setExportPrompt(null)}
              onContextMenu={(event) => {
                event.preventDefault();
                setExportPrompt(null);
              }}
            />
            <motion.section
              key={exportPrompt.preset.id}
              role="dialog"
              aria-label={`Download ${exportPrompt.preset.label}`}
              data-testid="view-export-prompt"
              initial={{ opacity: 0, scale: 0.96, y: 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 4 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              style={{ left: exportPrompt.x, top: exportPrompt.y }}
              className="fixed z-40 w-[276px] rounded-xl border border-neutral-950/20 bg-white p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.12)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-950/15 bg-white">
                    <SphereViewThumbnail
                      viewId={exportPrompt.preset.id}
                      insideMode={isInsideView}
                    />
                  </div>
                  <div>
                    <h2 className="text-xs font-semibold text-neutral-950">
                      Download {exportPrompt.preset.label}?
                    </h2>
                    <p className="mt-0.5 font-mono text-[10px] text-neutral-500">
                      {isInsideView ? 'inside · ' : ''}
                      {outlineWidthPx}px · stickers {showStickers ? 'on' : 'off'}
                      {showCube
                        ? ` · cube ${showCubeWalls ? 'walls' : 'frame'}`
                        : ''}{' '}
                      · 1024×1024
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExportPrompt(null)}
                  aria-label="Close download prompt"
                  className="rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-neutral-950"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  data-testid="download-svg-btn"
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-950 bg-neutral-950 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>SVG</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  disabled={isExportingPng}
                  data-testid="download-png-btn"
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-950/20 bg-white px-3 py-1.5 text-xs font-medium text-neutral-950 transition-colors hover:border-neutral-950 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isExportingPng ? 'Saving…' : 'PNG'}</span>
                </button>
              </div>
            </motion.section>
          </>
        )}
      </AnimatePresence>

      {/* Bulk ZIP Download Dialog */}
      <AnimatePresence>
        {bulkZipOpen && (
          <>
            <div
              className="fixed inset-0 z-30"
              aria-hidden="true"
              onClick={() => setBulkZipOpen(false)}
              onContextMenu={(event) => {
                event.preventDefault();
                setBulkZipOpen(false);
              }}
            />
            <motion.section
              key="bulk-zip-dialog"
              role="dialog"
              aria-label="Download views ZIP"
              data-testid="bulk-zip-prompt"
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="fixed right-3 bottom-24 left-3 z-40 mx-auto max-w-[336px] rounded-xl border border-neutral-950/20 bg-white p-4 shadow-[0_12px_32px_rgba(0,0,0,0.12)] sm:bottom-24"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold text-neutral-950">
                    Download Views ZIP
                  </h2>
                  <p className="mt-0.5 font-mono text-[10px] text-neutral-500">
                    {outlineWidthPx}px · stickers {showStickers ? 'on' : 'off'}
                    {showCube
                      ? ` · cube ${showCubeWalls ? 'walls' : 'frame'}`
                      : ''}{' '}
                    · 1024×1024
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkZipOpen(false)}
                  aria-label="Close ZIP download dialog"
                  className="rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-neutral-950"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div
                className="mt-3 grid grid-cols-3 gap-1.5"
                role="group"
                aria-label="ZIP export format"
              >
                {(
                  [
                    { id: 'both', label: 'PNG + SVG' },
                    { id: 'png', label: 'PNG Only' },
                    { id: 'svg', label: 'SVG Only' },
                  ] as const
                ).map((fmtOpt) => (
                  <button
                    key={fmtOpt.id}
                    type="button"
                    onClick={() => setBulkZipFormat(fmtOpt.id)}
                    aria-pressed={bulkZipFormat === fmtOpt.id}
                    data-testid={`zip-format-${fmtOpt.id}`}
                    className={`min-h-8 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                      bulkZipFormat === fmtOpt.id
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                    }`}
                  >
                    {fmtOpt.label}
                  </button>
                ))}
              </div>

              <div className="mt-2.5 flex flex-col gap-1.5">
                <button
                  type="button"
                  disabled={exportingZipScope !== null}
                  onClick={() => handleDownloadBulkZip('outside')}
                  data-testid="download-zip-outside-btn"
                  className="flex min-h-9 w-full items-center justify-between rounded-lg border border-neutral-950/20 bg-white px-3 py-1.5 text-xs font-medium text-neutral-950 transition-colors hover:border-neutral-950 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FolderArchive className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {exportingZipScope === 'outside'
                        ? 'Packing Outside Views…'
                        : 'Outside Views (6)'}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-neutral-500">
                    {bulkZipFormat === 'both'
                      ? '12 files'
                      : `6 ${bulkZipFormat.toUpperCase()}`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={exportingZipScope !== null}
                  onClick={() => handleDownloadBulkZip('inside')}
                  data-testid="download-zip-inside-btn"
                  className="flex min-h-9 w-full items-center justify-between rounded-lg border border-neutral-950/20 bg-white px-3 py-1.5 text-xs font-medium text-neutral-950 transition-colors hover:border-neutral-950 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FolderArchive className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {exportingZipScope === 'inside'
                        ? 'Packing Inside Views…'
                        : 'Inside Views (6)'}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-neutral-500">
                    {bulkZipFormat === 'both'
                      ? '12 files'
                      : `6 ${bulkZipFormat.toUpperCase()}`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={exportingZipScope !== null}
                  onClick={() => handleDownloadBulkZip('all')}
                  data-testid="download-zip-all-btn"
                  className="flex min-h-9 w-full items-center justify-between rounded-lg border border-neutral-950 bg-neutral-950 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FolderArchive className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {exportingZipScope === 'all'
                        ? 'Packing All Views…'
                        : 'All Views — Outside + Inside (12)'}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-neutral-300">
                    {bulkZipFormat === 'both'
                      ? '24 files'
                      : `12 ${bulkZipFormat.toUpperCase()}`}
                  </span>
                </button>
              </div>
            </motion.section>
          </>
        )}
      </AnimatePresence>

      {/* Panorama & Box Cross Download Dialog */}
      <AnimatePresence>
        {layoutExportOpen && (
          <>
            <div
              className="fixed inset-0 z-30"
              aria-hidden="true"
              onClick={() => setLayoutExportOpen(false)}
              onContextMenu={(event) => {
                event.preventDefault();
                setLayoutExportOpen(false);
              }}
            />
            <motion.section
              key="layout-export-dialog"
              role="dialog"
              aria-label="Download Panorama or Box Cross"
              data-testid="layout-export-prompt"
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="fixed right-3 bottom-24 left-3 z-40 mx-auto max-w-[356px] rounded-xl border border-neutral-950/20 bg-white p-4 shadow-[0_12px_32px_rgba(0,0,0,0.12)] sm:bottom-24"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold text-neutral-950">
                    Panorama &amp; Box Cross
                  </h2>
                  <p className="mt-0.5 font-mono text-[10px] text-neutral-500">
                    {layoutPerspective} · {outlineWidthPx}px · stickers{' '}
                    {showStickers ? 'on' : 'off'}
                    {showCube
                      ? ` · cube ${showCubeWalls ? 'walls' : 'frame'}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLayoutExportOpen(false)}
                  aria-label="Close panorama and cross dialog"
                  className="rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-neutral-950"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div
                className="mt-3 grid grid-cols-2 gap-1.5"
                role="group"
                aria-label="Layout perspective"
              >
                {(['outside', 'inside'] as const).map((persp) => (
                  <button
                    key={persp}
                    type="button"
                    onClick={() => setLayoutPerspective(persp)}
                    aria-pressed={layoutPerspective === persp}
                    data-testid={`layout-perspective-${persp}`}
                    className={`min-h-8 rounded-lg border px-2 py-1 text-[11px] font-medium capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                      layoutPerspective === persp
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                    }`}
                  >
                    {persp}
                  </button>
                ))}
              </div>

              <div className="mt-3 space-y-2">
                <div className="rounded-lg border border-neutral-950/15 bg-neutral-50/60 p-2.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-neutral-950">
                      360° Panorama
                    </span>
                    <span className="font-mono text-[10px] text-neutral-500">
                      2048×1024
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={exportingLayoutKey !== null}
                      onClick={() => handleDownloadLayout('panorama', 'svg')}
                      data-testid="download-panorama-svg-btn"
                      className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-neutral-950 bg-neutral-950 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {exportingLayoutKey === 'panorama-svg'
                          ? 'Saving…'
                          : 'SVG'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingLayoutKey !== null}
                      onClick={() => handleDownloadLayout('panorama', 'png')}
                      data-testid="download-panorama-png-btn"
                      className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-neutral-950/20 bg-white px-2.5 py-1 text-xs font-medium text-neutral-950 transition-colors hover:border-neutral-950 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {exportingLayoutKey === 'panorama-png'
                          ? 'Saving…'
                          : 'PNG'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-neutral-950/15 bg-neutral-50/60 p-2.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-neutral-950">
                      Box Cross
                    </span>
                    <span className="font-mono text-[10px] text-neutral-500">
                      2048×1536 · 4×3
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={exportingLayoutKey !== null}
                      onClick={() => handleDownloadLayout('cross', 'svg')}
                      data-testid="download-cross-svg-btn"
                      className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-neutral-950 bg-neutral-950 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {exportingLayoutKey === 'cross-svg' ? 'Saving…' : 'SVG'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingLayoutKey !== null}
                      onClick={() => handleDownloadLayout('cross', 'png')}
                      data-testid="download-cross-png-btn"
                      className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-neutral-950/20 bg-white px-2.5 py-1 text-xs font-medium text-neutral-950 transition-colors hover:border-neutral-950 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {exportingLayoutKey === 'cross-png' ? 'Saving…' : 'PNG'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.section>
          </>
        )}
      </AnimatePresence>

      {/* Skin Noise Generator Dialog */}
      <AnimatePresence>
        {noiseMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-30"
              aria-hidden="true"
              onClick={() => setNoiseMenuOpen(false)}
              onContextMenu={(event) => {
                event.preventDefault();
                setNoiseMenuOpen(false);
              }}
            />
            <motion.section
              key="noise-menu-dialog"
              role="dialog"
              aria-label="Sphere skin noise generator"
              data-testid="noise-menu-dialog"
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="fixed right-3 bottom-24 left-3 z-40 mx-auto max-h-[calc(100dvh-132px)] max-w-[444px] overflow-y-auto rounded-xl border border-neutral-950/20 bg-white p-4 shadow-[0_12px_32px_rgba(0,0,0,0.12)] sm:bottom-24"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold text-neutral-950">
                    Sphere Skin Noise
                  </h2>
                  <p className="mt-0.5 font-mono text-[10px] text-neutral-500">
                    {noiseConfig.preset === 'none'
                      ? 'Solid White · Seamless 3D S² field'
                      : `${activeNoiseMeta.label} · ${noiseConfig.scale.toFixed(1)}× · seed ${noiseConfig.seed} · ${noiseConfig.colorMode}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNoiseMenuOpen(false)}
                  aria-label="Close skin noise menu"
                  className="rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-neutral-950"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  setNoiseConfig((prev) => ({ ...prev, preset: 'none' }))
                }
                aria-pressed={noiseConfig.preset === 'none'}
                data-testid="noise-preset-none"
                className={`mt-3 flex min-h-8 w-full items-center justify-between rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                  noiseConfig.preset === 'none'
                    ? 'border-neutral-950 bg-neutral-950 text-white'
                    : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded border border-neutral-400 bg-white"
                    aria-hidden="true"
                  />
                  <span>Solid White (Off)</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${noiseConfig.preset === 'none' ? 'text-neutral-300' : 'text-neutral-500'}`}
                >
                  default
                </span>
              </button>

              <div className="mt-3">
                <div className="mb-1.5 font-mono text-[10px] font-semibold tracking-wider text-neutral-500 uppercase">
                  Animal Coats
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SPHERE_NOISE_PRESETS.filter((p) => p.category === 'animal').map(
                    (preset) => {
                      const active = noiseConfig.preset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            setNoiseConfig((prev) => ({
                              ...prev,
                              preset: preset.id as SphereNoisePresetId,
                            }))
                          }
                          aria-pressed={active}
                          data-testid={`noise-preset-${preset.id}`}
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                            active
                              ? 'border-neutral-950 bg-neutral-950 text-white'
                              : 'border-neutral-950/15 bg-white text-neutral-900 hover:border-neutral-950/35 hover:bg-neutral-50'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded border border-neutral-950/25"
                            style={{ backgroundColor: preset.swatchBg }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs leading-tight font-medium">
                              {preset.label}
                            </div>
                            <div
                              className={`truncate font-mono text-[9.5px] ${active ? 'text-neutral-300' : 'text-neutral-500'}`}
                            >
                              {preset.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    },
                  )}
                </div>
              </div>

              <div className="mt-3">
                <div className="mb-1.5 font-mono text-[10px] font-semibold tracking-wider text-neutral-500 uppercase">
                  Mathematical Noise
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SPHERE_NOISE_PRESETS.filter((p) => p.category === 'math').map(
                    (preset) => {
                      const active = noiseConfig.preset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            setNoiseConfig((prev) => ({
                              ...prev,
                              preset: preset.id as SphereNoisePresetId,
                            }))
                          }
                          aria-pressed={active}
                          data-testid={`noise-preset-${preset.id}`}
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                            active
                              ? 'border-neutral-950 bg-neutral-950 text-white'
                              : 'border-neutral-950/15 bg-white text-neutral-900 hover:border-neutral-950/35 hover:bg-neutral-50'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded border border-neutral-950/25"
                            style={{ backgroundColor: preset.swatchBg }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs leading-tight font-medium">
                              {preset.label}
                            </div>
                            <div
                              className={`truncate font-mono text-[9.5px] ${active ? 'text-neutral-300' : 'text-neutral-500'}`}
                            >
                              {preset.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    },
                  )}
                </div>
              </div>

              <div className="mt-3 space-y-2 border-t border-neutral-950/10 pt-3">
                <div className="flex items-center gap-2.5">
                  <label
                    htmlFor="noise-scale-slider"
                    className="w-16 text-xs font-medium text-neutral-700"
                  >
                    Scale
                  </label>
                  <input
                    id="noise-scale-slider"
                    data-testid="noise-scale-slider"
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={noiseConfig.scale}
                    onChange={(e) =>
                      setNoiseConfig((prev) => ({
                        ...prev,
                        scale: Number(e.target.value),
                      }))
                    }
                    className="h-1.5 flex-1 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono text-[11px] text-neutral-600 tabular-nums">
                    {noiseConfig.scale.toFixed(1)}×
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <label
                    htmlFor="noise-contrast-slider"
                    className="w-16 text-xs font-medium text-neutral-700"
                  >
                    Contrast
                  </label>
                  <input
                    id="noise-contrast-slider"
                    data-testid="noise-contrast-slider"
                    type="range"
                    min={0.6}
                    max={2.0}
                    step={0.1}
                    value={noiseConfig.contrast}
                    onChange={(e) =>
                      setNoiseConfig((prev) => ({
                        ...prev,
                        contrast: Number(e.target.value),
                      }))
                    }
                    className="h-1.5 flex-1 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono text-[11px] text-neutral-600 tabular-nums">
                    {noiseConfig.contrast.toFixed(1)}×
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setNoiseConfig((prev) => ({
                          ...prev,
                          seed: (prev.seed + 99) % 100,
                        }))
                      }
                      aria-label="Previous noise seed"
                      className="min-h-8 rounded-lg border border-neutral-950/15 bg-white px-2 text-xs font-medium text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50"
                    >
                      −
                    </button>
                    <span
                      className="w-14 text-center font-mono text-[11px] text-neutral-700 tabular-nums"
                      data-testid="noise-seed-value"
                    >
                      Seed {noiseConfig.seed}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setNoiseConfig((prev) => ({
                          ...prev,
                          seed: (prev.seed + 1) % 100,
                        }))
                      }
                      aria-label="Next noise seed"
                      className="min-h-8 rounded-lg border border-neutral-950/15 bg-white px-2 text-xs font-medium text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setNoiseConfig((prev) => ({
                          ...prev,
                          seed: (prev.seed + 13 + Math.floor(Math.random() * 59)) % 100,
                        }))
                      }
                      data-testid="noise-shuffle-btn"
                      aria-label="Randomize noise seed"
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-neutral-950/15 bg-white px-2 text-[11px] font-medium text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50"
                    >
                      <Shuffle className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setNoiseConfig((prev) => ({
                          ...prev,
                          colorMode: 'color',
                        }))
                      }
                      aria-pressed={noiseConfig.colorMode === 'color'}
                      data-testid="noise-color-btn"
                      className={`min-h-8 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                        noiseConfig.colorMode === 'color'
                          ? 'border-neutral-950 bg-neutral-950 text-white'
                          : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                      }`}
                    >
                      Color
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setNoiseConfig((prev) => ({
                          ...prev,
                          colorMode: 'mono',
                        }))
                      }
                      aria-pressed={noiseConfig.colorMode === 'mono'}
                      data-testid="noise-mono-btn"
                      className={`min-h-8 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                        noiseConfig.colorMode === 'mono'
                          ? 'border-neutral-950 bg-neutral-950 text-white'
                          : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                      }`}
                    >
                      Mono
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setNoiseConfig((prev) => ({
                          ...prev,
                          invert: !prev.invert,
                        }))
                      }
                      aria-pressed={noiseConfig.invert}
                      data-testid="noise-invert-btn"
                      className={`min-h-8 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                        noiseConfig.invert
                          ? 'border-neutral-950 bg-neutral-950 text-white'
                          : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                      }`}
                    >
                      Invert
                    </button>
                  </div>
                </div>
              </div>
            </motion.section>
          </>
        )}
      </AnimatePresence>

      {/* Collapsible Bottom Control Dock (Outline Thickness, Auto-Orbit, Reset) */}
      <div className="pointer-events-none fixed right-0 bottom-3 left-0 z-20 flex flex-col items-center px-3 sm:bottom-5 sm:px-6">
        <button
          type="button"
          onClick={() => setControlsOpen((prev) => !prev)}
          aria-expanded={controlsOpen}
          aria-label={controlsOpen ? 'Hide controls' : 'Show controls'}
          className="pointer-events-auto mb-1 inline-flex min-h-7 items-center gap-1.5 rounded-t-md border border-neutral-950/15 bg-white px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-neutral-700 transition-colors hover:border-neutral-950/35 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 sm:mb-1.5 sm:min-h-8 sm:px-3 sm:py-1 sm:text-xs"
        >
          {controlsOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hide Controls</span>
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Show Controls</span>
            </>
          )}
        </button>

        <AnimatePresence initial={false}>
          {controlsOpen && (
            <motion.section
              key="sphere-dock"
              aria-label="Sphere controls"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border border-neutral-950/15 bg-white px-4 py-2 shadow-[0_6px_24px_rgba(0,0,0,0.06)] xl:flex-nowrap xl:gap-x-5 xl:px-5 xl:py-2.5"
            >
              {/* Synced Outline & Line Thickness Slider */}
              <div className="flex items-center gap-2.5">
                <label
                  htmlFor="outline-width-slider"
                  className="text-xs font-medium whitespace-nowrap text-neutral-700"
                >
                  Outline
                </label>
                <input
                  id="outline-width-slider"
                  type="range"
                  min={1}
                  max={10}
                  step={0.5}
                  value={outlineWidthPx}
                  onChange={(e) => setOutlineWidthPx(Number(e.target.value))}
                  className="h-1.5 w-24 cursor-pointer sm:w-28"
                />
                <span
                  className="w-9 font-mono text-xs text-neutral-600 tabular-nums"
                  data-testid="outline-value"
                >
                  {outlineWidthPx}px
                </span>
              </div>

              {/* Stickers, Cube, Walls, Orbit, Reset, Download ZIP, Download HTML */}
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowStickers((prev) => !prev)}
                  aria-pressed={showStickers}
                  data-testid="toggle-stickers-btn"
                  aria-label="Toggle side stickers"
                  className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                    showStickers
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                  }`}
                >
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stickers</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCube((prev) => !prev)}
                  aria-pressed={showCube}
                  data-testid="toggle-cube-btn"
                  aria-label="Toggle inscribed cube"
                  className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                    showCube
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cube</span>
                </button>

                {showCube && (
                  <button
                    type="button"
                    onClick={() => setShowCubeWalls((prev) => !prev)}
                    aria-pressed={showCubeWalls}
                    data-testid="toggle-cube-walls-btn"
                    aria-label="Toggle cube walls"
                    className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                      showCubeWalls
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                    }`}
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Walls</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setAutoOrbit((prev) => !prev)}
                  aria-pressed={autoOrbit}
                  className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                    autoOrbit
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                  }`}
                >
                  {autoOrbit ? (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Orbit</span>
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-neutral-950/15 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-neutral-800 transition-colors hover:border-neutral-950/35 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExportPrompt(null);
                    setBulkZipOpen(false);
                    setLayoutExportOpen(false);
                    setNoiseMenuOpen((prev) => !prev);
                  }}
                  aria-expanded={noiseMenuOpen}
                  data-testid="noise-menu-btn"
                  aria-label="Sphere skin noise"
                  className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                    noiseMenuOpen || noiseConfig.preset !== 'none'
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-950/15 bg-white text-neutral-800 hover:border-neutral-950/35 hover:bg-neutral-50'
                  }`}
                >
                  <Waves className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {noiseConfig.preset === 'none'
                      ? 'Skin'
                      : activeNoiseMeta.label}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExportPrompt(null);
                    setBulkZipOpen(false);
                    setNoiseMenuOpen(false);
                    setLayoutExportOpen((prev) => {
                      const next = !prev;
                      if (next) {
                        setLayoutPerspective(
                          isInsideView ? 'inside' : 'outside',
                        );
                      }
                      return next;
                    });
                  }}
                  aria-expanded={layoutExportOpen}
                  data-testid="layout-export-btn"
                  aria-label="Panorama and Box Cross"
                  className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                    layoutExportOpen
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-950/20 bg-white text-neutral-950 hover:border-neutral-950 hover:bg-neutral-50'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Panorama &amp; Cross</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExportPrompt(null);
                    setLayoutExportOpen(false);
                    setNoiseMenuOpen(false);
                    setBulkZipOpen((prev) => !prev);
                  }}
                  aria-expanded={bulkZipOpen}
                  data-testid="download-zip-btn"
                  aria-label="Download views ZIP"
                  className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 ${
                    bulkZipOpen
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-950/20 bg-white text-neutral-950 hover:border-neutral-950 hover:bg-neutral-50'
                  }`}
                >
                  <FolderArchive className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download ZIP</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadHtml}
                  disabled={isExportingHtml}
                  data-testid="download-html-btn"
                  aria-label="Download HTML"
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-neutral-950 bg-neutral-950 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isExportingHtml ? 'Saving…' : 'Download HTML'}</span>
                </button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}
