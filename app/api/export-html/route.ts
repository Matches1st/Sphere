import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { buildStandaloneSphereHtml } from '@/lib/sphere-html-export';
import {
  DEFAULT_SPHERE_NOISE_CONFIG,
  type SphereNoiseConfig,
} from '@/lib/sphere-noise';

let cachedImportMapJson: string | null = null;

function toDataModuleUrl(source: string): string {
  return `data:text/javascript;base64,${Buffer.from(source, 'utf8').toString('base64')}`;
}

function getThreeImportMapJson(): string {
  if (cachedImportMapJson) {
    return cachedImportMapJson;
  }

  const root = process.cwd();
  const threeCore = fs.readFileSync(
    path.join(root, 'node_modules/three/build/three.core.js'),
    'utf8',
  );
  const threeModule = fs
    .readFileSync(
      path.join(root, 'node_modules/three/build/three.module.js'),
      'utf8',
    )
    .replaceAll("'./three.core.js'", "'three/core'");

  const orbitControls = fs.readFileSync(
    path.join(root, 'node_modules/three/examples/jsm/controls/OrbitControls.js'),
    'utf8',
  );
  const lineMaterial = fs.readFileSync(
    path.join(root, 'node_modules/three/examples/jsm/lines/LineMaterial.js'),
    'utf8',
  );
  const lineSegmentsGeometry = fs.readFileSync(
    path.join(
      root,
      'node_modules/three/examples/jsm/lines/LineSegmentsGeometry.js',
    ),
    'utf8',
  );
  const lineGeometry = fs
    .readFileSync(
      path.join(root, 'node_modules/three/examples/jsm/lines/LineGeometry.js'),
      'utf8',
    )
    .replaceAll(
      "'./LineSegmentsGeometry.js'",
      "'three/addons/lines/LineSegmentsGeometry.js'",
    );
  const lineSegments2 = fs
    .readFileSync(
      path.join(root, 'node_modules/three/examples/jsm/lines/LineSegments2.js'),
      'utf8',
    )
    .replaceAll(
      "'./LineSegmentsGeometry.js'",
      "'three/addons/lines/LineSegmentsGeometry.js'",
    )
    .replaceAll(
      "'./LineMaterial.js'",
      "'three/addons/lines/LineMaterial.js'",
    );
  const line2 = fs
    .readFileSync(
      path.join(root, 'node_modules/three/examples/jsm/lines/Line2.js'),
      'utf8',
    )
    .replaceAll(
      "'./LineSegments2.js'",
      "'three/addons/lines/LineSegments2.js'",
    )
    .replaceAll(
      "'./LineGeometry.js'",
      "'three/addons/lines/LineGeometry.js'",
    )
    .replaceAll(
      "'./LineMaterial.js'",
      "'three/addons/lines/LineMaterial.js'",
    );

  cachedImportMapJson = JSON.stringify({
    imports: {
      'three/core': toDataModuleUrl(threeCore),
      three: toDataModuleUrl(threeModule),
      'three/addons/controls/OrbitControls.js': toDataModuleUrl(orbitControls),
      'three/addons/lines/LineMaterial.js': toDataModuleUrl(lineMaterial),
      'three/addons/lines/LineSegmentsGeometry.js': toDataModuleUrl(
        lineSegmentsGeometry,
      ),
      'three/addons/lines/LineGeometry.js': toDataModuleUrl(lineGeometry),
      'three/addons/lines/LineSegments2.js': toDataModuleUrl(lineSegments2),
      'three/addons/lines/Line2.js': toDataModuleUrl(line2),
    },
  });

  return cachedImportMapJson;
}

export async function POST(req: NextRequest) {
  let outlineWidthPx = 3;
  let isInsideView = false;
  let showStickers = true;
  let showCube = false;
  let showCubeWalls = false;
  let autoOrbit = false;
  let noiseConfig: SphereNoiseConfig = DEFAULT_SPHERE_NOISE_CONFIG;

  try {
    const body = await req.json();
    if (typeof body?.outlineWidthPx === 'number') {
      outlineWidthPx = body.outlineWidthPx;
    }
    if (typeof body?.isInsideView === 'boolean') {
      isInsideView = body.isInsideView;
    }
    if (typeof body?.showStickers === 'boolean') {
      showStickers = body.showStickers;
    }
    if (typeof body?.showCube === 'boolean') {
      showCube = body.showCube;
    }
    if (typeof body?.showCubeWalls === 'boolean') {
      showCubeWalls = body.showCubeWalls;
    }
    if (typeof body?.autoOrbit === 'boolean') {
      autoOrbit = body.autoOrbit;
    }
    if (body?.noiseConfig && typeof body.noiseConfig === 'object') {
      noiseConfig = {
        ...DEFAULT_SPHERE_NOISE_CONFIG,
        ...body.noiseConfig,
      };
    }
  } catch {
    // Use defaults if request body is empty
  }

  const html = buildStandaloneSphereHtml({
    outlineWidthPx,
    isInsideView,
    showStickers,
    showCube,
    showCubeWalls,
    noiseConfig,
    autoOrbit,
    threeImportMapJson: getThreeImportMapJson(),
  });

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': 'attachment; filename="sphere.html"',
      'Cache-Control': 'no-store',
    },
  });
}
