import { buildSphereViewSvg, renderSphereViewPngBlob } from './sphere-export';
import { SPHERE_VIEW_PRESETS, type SphereViewId } from './sphere-math';
import {
  DEFAULT_SPHERE_NOISE_CONFIG,
  type SphereNoiseConfig,
} from './sphere-noise';
import { createZipBlob, type ZipArchiveEntry } from './zip-archive';

export type BulkZipScope = 'outside' | 'inside' | 'all';
export type BulkZipFormat = 'both' | 'png' | 'svg';

export interface BulkZipOptions {
  scope: BulkZipScope;
  format: BulkZipFormat;
  outlineWidthPx: number;
  sizePx?: number;
  showStickers: boolean;
  showCube: boolean;
  showCubeWalls: boolean;
  noiseConfig?: SphereNoiseConfig;
}

export interface BulkZipPlanItem {
  viewId: SphereViewId;
  isInsideView: boolean;
  kind: 'svg' | 'png';
  archivePath: string;
}

export function getBulkZipFilename(scope: BulkZipScope): string {
  if (scope === 'outside') return 'sphere-outside-views.zip';
  if (scope === 'inside') return 'sphere-inside-views.zip';
  return 'sphere-all-views.zip';
}

export function buildBulkZipPlan(
  scope: BulkZipScope,
  format: BulkZipFormat,
): BulkZipPlanItem[] {
  const modes: boolean[] =
    scope === 'outside' ? [false] : scope === 'inside' ? [true] : [false, true];
  const kinds: Array<'png' | 'svg'> =
    format === 'both' ? ['png', 'svg'] : [format];

  const items: BulkZipPlanItem[] = [];
  for (const isInsideView of modes) {
    const folderPrefix =
      scope === 'all' ? (isInsideView ? 'inside/' : 'outside/') : '';
    const suffix = isInsideView ? '-inside-view' : '-view';
    for (const preset of SPHERE_VIEW_PRESETS) {
      for (const kind of kinds) {
        items.push({
          viewId: preset.id,
          isInsideView,
          kind,
          archivePath: `${folderPrefix}sphere-${preset.id}${suffix}.${kind}`,
        });
      }
    }
  }
  return items;
}

export async function buildBulkSphereZipBlob(
  options: BulkZipOptions,
): Promise<{ blob: Blob; filename: string; entryCount: number }> {
  const plan = buildBulkZipPlan(options.scope, options.format);
  const encoder = new TextEncoder();
  const sizePx = options.sizePx ?? 1024;
  const noiseConfig = options.noiseConfig ?? DEFAULT_SPHERE_NOISE_CONFIG;
  const now = new Date();
  const entries: ZipArchiveEntry[] = [];

  for (const item of plan) {
    if (item.kind === 'svg') {
      const svg = buildSphereViewSvg(
        item.viewId,
        options.outlineWidthPx,
        sizePx,
        options.showStickers,
        options.showCube,
        options.showCubeWalls,
        item.isInsideView,
        noiseConfig,
      );
      entries.push({
        path: item.archivePath,
        data: encoder.encode(svg),
        modifiedAt: now,
      });
    } else {
      const pngBlob = await renderSphereViewPngBlob(
        item.viewId,
        options.outlineWidthPx,
        sizePx,
        options.showStickers,
        options.showCube,
        options.showCubeWalls,
        item.isInsideView,
        noiseConfig,
      );
      const buffer = await pngBlob.arrayBuffer();
      entries.push({
        path: item.archivePath,
        data: new Uint8Array(buffer),
        modifiedAt: now,
      });
    }
  }

  return {
    blob: createZipBlob(entries),
    filename: getBulkZipFilename(options.scope),
    entryCount: entries.length,
  };
}
