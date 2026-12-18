'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import {
  cartesianToOrbitalAngles,
  computeOrthoFrustum,
  computeOrthoOutlineScale,
  generateInscribedCubeEdgePositions,
  generateLatitudeCirclePoints,
  generateLongitudeArcPoints,
  getInscribedCubeHalfEdge,
  getLongitudeLatitudeBounds,
  LATITUDE_CUT_DEGS,
  LONGITUDE_CUT_AZIMUTHS_DEG,
  orbitalAnglesToCartesian,
  type OrbitalAngles,
  type Point3D,
} from '@/lib/sphere-math';
import {
  generateStickerPatchGeometryData,
  SPHERE_STICKER_FACES,
} from '@/lib/sphere-stickers';
import {
  DEFAULT_SPHERE_NOISE_CONFIG,
  renderEquirectangularNoiseRgba,
  type SphereNoiseConfig,
} from '@/lib/sphere-noise';

export interface SphereTelemetry {
  angles: OrbitalAngles;
  zoom: number;
  fovDeg: number;
  cameraPos: Point3D;
  viewDir: Point3D;
}

export interface SphereTeleportRequest {
  azimuthDeg: number;
  elevationDeg: number;
  seq: number;
}

export interface SphereViewportProps {
  outlineWidthPx: number;
  isInsideView: boolean;
  showStickers: boolean;
  showCube: boolean;
  showCubeWalls: boolean;
  noiseConfig?: SphereNoiseConfig;
  autoOrbit: boolean;
  resetTrigger: number;
  teleportRequest: SphereTeleportRequest | null;
  onTelemetryChange: (telemetry: SphereTelemetry) => void;
}

const SPHERE_RADIUS = 1;
const OUTSIDE_DISTANCE = 5;
const INSIDE_DISTANCE = 0.01;
const INITIAL_CAMERA_POS = new THREE.Vector3(0, 0, OUTSIDE_DISTANCE);
const ORTHO_BASE_HEIGHT = 3.2;
const INSIDE_FOV = 104;
const NOISE_TEX_WIDTH = 1024;
const NOISE_TEX_HEIGHT = 512;

const SHARED_VERTEX_SHADER = /* glsl */ `
  out vec3 vWorldNormal;
  out vec3 vWorldPos;
  out vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const INNER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOutlineEnabled;
  uniform float uUseSkin;
  uniform sampler2D uSkinMap;
  in vec3 vWorldNormal;
  in vec3 vWorldPos;
  in vec3 vLocalPos;
  out vec4 fragColor;

  void main() {
    vec3 skinColor = vec3(1.0);
    if (uUseSkin > 0.5) {
      vec3 p = normalize(vLocalPos);
      float az = atan(p.x, p.z);
      float lat = asin(clamp(p.y, -1.0, 1.0));
      vec2 eqUv = vec2(0.5 + az / 6.283185307179586, 0.5 - lat / 3.141592653589793);
      skinColor = texture(uSkinMap, eqUv).rgb;
    }
    vec3 viewDir = normalize(cameraPosition);
    float ndotv = max(0.0, dot(normalize(vWorldNormal), viewDir));
    float ndotv2 = ndotv * ndotv;
    float aa = max(fwidth(ndotv2) * 1.45, 0.0025);
    float innerEdge = mix(1.0, smoothstep(0.0, aa, ndotv2), uOutlineEnabled);
    fragColor = vec4(skinColor * innerEdge, 1.0);
  }
`;

const INSIDE_SKIN_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uSkinMap;
  in vec3 vLocalPos;
  out vec4 fragColor;

  void main() {
    vec3 p = normalize(vLocalPos);
    float az = atan(p.x, p.z);
    float lat = asin(clamp(p.y, -1.0, 1.0));
    vec2 eqUv = vec2(0.5 + az / 6.283185307179586, 0.5 - lat / 3.141592653589793);
    fragColor = vec4(texture(uSkinMap, eqUv).rgb, 1.0);
  }
`;

const OUTER_FRAGMENT_SHADER = /* glsl */ `
  in vec3 vWorldNormal;
  in vec3 vWorldPos;
  out vec4 fragColor;

  void main() {
    vec3 viewDir = normalize(cameraPosition);
    float ndotv = abs(dot(normalize(vWorldNormal), viewDir));
    float ndotv2 = ndotv * ndotv;
    float aa = max(fwidth(ndotv2) * 1.45, 0.0025);
    float alpha = smoothstep(0.0, aa, ndotv2);
    fragColor = vec4(0.0, 0.0, 0.0, alpha);
  }
`;

function toFlatPositions(points: Point3D[]): number[] {
  const arr: number[] = [];
  for (const p of points) {
    arr.push(p.x, p.y, p.z);
  }
  return arr;
}

function createPermanentCutLines(
  radius: number,
  initialWidth: number,
  widthPx: number,
  heightPx: number,
): {
  root: THREE.Group;
  material: LineMaterial;
  dispose: () => void;
} {
  const root = new THREE.Group();
  const geometries: LineGeometry[] = [];
  const lineRadius = radius * 1.002;

  const material = new LineMaterial({
    color: 0x000000,
    linewidth: initialWidth,
    worldUnits: false,
    resolution: new THREE.Vector2(widthPx, heightPx),
    toneMapped: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      'gl_Position = clip;',
      'gl_Position = clip;\n\tgl_Position.z -= 0.0012 * gl_Position.w;',
    );
  };

  // 2 permanent opposite latitude circles at +/-arccos(0.75) (~41.41 deg)
  for (const latDeg of LATITUDE_CUT_DEGS) {
    const pts = generateLatitudeCirclePoints(lineRadius, latDeg, 128);
    pts.push(pts[0]); // close loop cleanly
    const geo = new LineGeometry();
    geo.setPositions(toFlatPositions(pts));
    geometries.push(geo);
    const line = new Line2(geo, material);
    line.computeLineDistances();
    line.renderOrder = 3;
    root.add(line);
  }

  // 4 permanent evenly spaced longitude arcs clipped between the 2 latitude circles
  const bounds = getLongitudeLatitudeBounds(true);
  for (const azDeg of LONGITUDE_CUT_AZIMUTHS_DEG) {
    const pts = generateLongitudeArcPoints(
      lineRadius,
      azDeg,
      bounds.minLatDeg,
      bounds.maxLatDeg,
      64,
    );
    const geo = new LineGeometry();
    geo.setPositions(toFlatPositions(pts));
    geometries.push(geo);
    const line = new Line2(geo, material);
    line.computeLineDistances();
    line.renderOrder = 3;
    root.add(line);
  }

  return {
    root,
    material,
    dispose: () => {
      for (const geo of geometries) {
        geo.dispose();
      }
      material.dispose();
    },
  };
}

function createStickerTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const pad = 16;
    const w = canvas.width - pad * 2;
    const h = canvas.height - pad * 2;
    const r = 36;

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
    ctx.font =
      '700 92px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 4);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function createSphereStickerGroups(radius: number): {
  outsideRoot: THREE.Group;
  insideRoot: THREE.Group;
  dispose: () => void;
} {
  const outsideRoot = new THREE.Group();
  const insideRoot = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const buildGeo = (
    face: (typeof SPHERE_STICKER_FACES)[number],
    patchRadius: number,
    inward: boolean,
  ) => {
    const data = generateStickerPatchGeometryData(
      face,
      patchRadius,
      15,
      7.5,
      24,
      12,
      inward,
    );
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometries.push(geo);
    return geo;
  };

  for (const face of SPHERE_STICKER_FACES) {
    const texture = createStickerTexture(face.label);
    textures.push(texture);

    const outMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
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
      `,
      transparent: true,
      side: THREE.FrontSide,
      toneMapped: false,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    materials.push(outMaterial);

    const inMaterial = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      side: THREE.FrontSide,
      toneMapped: false,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    materials.push(inMaterial);

    const outMesh = new THREE.Mesh(
      buildGeo(face, radius * 1.0003, false),
      outMaterial,
    );
    outMesh.renderOrder = 4;
    outsideRoot.add(outMesh);

    const inMesh = new THREE.Mesh(
      buildGeo(face, radius * 0.997, true),
      inMaterial,
    );
    inMesh.renderOrder = 4;
    insideRoot.add(inMesh);
  }

  return {
    outsideRoot,
    insideRoot,
    dispose: () => {
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
      for (const tex of textures) tex.dispose();
    },
  };
}

function createInscribedCube(
  radius: number,
  lineMaterial: LineMaterial,
): {
  root: THREE.Group;
  wallsMesh: THREE.Mesh;
  dispose: () => void;
} {
  const root = new THREE.Group();
  const halfEdge = getInscribedCubeHalfEdge(radius);
  const fullEdge = halfEdge * 2;

  const wallGeometry = new THREE.BoxGeometry(fullEdge, fullEdge, fullEdge);
  const wallMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: /* glsl */ `
      out vec3 vObjNormal;
      void main() {
        vObjNormal = normal;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      in vec3 vObjNormal;
      out vec4 fragColor;
      void main() {
        vec3 lightDir = normalize(vec3(0.35, 0.85, 0.55));
        float d = dot(normalize(vObjNormal), lightDir);
        float shade = mix(0.86, 0.96, d * 0.5 + 0.5);
        fragColor = vec4(vec3(shade), 1.0);
      }
    `,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  const wallsMesh = new THREE.Mesh(wallGeometry, wallMaterial);
  wallsMesh.renderOrder = 1;
  wallsMesh.visible = false;
  root.add(wallsMesh);

  const edgeGeometry = new LineSegmentsGeometry();
  edgeGeometry.setPositions(generateInscribedCubeEdgePositions(radius));
  const edgesMesh = new LineSegments2(edgeGeometry, lineMaterial);
  edgesMesh.computeLineDistances();
  edgesMesh.renderOrder = 2;
  root.add(edgesMesh);

  return {
    root,
    wallsMesh,
    dispose: () => {
      wallGeometry.dispose();
      wallMaterial.dispose();
      edgeGeometry.dispose();
    },
  };
}

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export default function SphereViewport({
  outlineWidthPx,
  isInsideView,
  showStickers,
  showCube,
  showCubeWalls,
  noiseConfig = DEFAULT_SPHERE_NOISE_CONFIG,
  autoOrbit,
  resetTrigger,
  teleportRequest,
  onTelemetryChange,
}: SphereViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const outlineWidthRef = useRef(outlineWidthPx);
  const isInsideViewRef = useRef(isInsideView);
  const showStickersRef = useRef(showStickers);
  const showCubeRef = useRef(showCube);
  const showCubeWallsRef = useRef(showCubeWalls);
  const noiseConfigRef = useRef(noiseConfig);
  const autoOrbitRef = useRef(autoOrbit);
  const onTelemetryChangeRef = useRef(onTelemetryChange);
  const lastInsideRef = useRef(isInsideView);

  const sceneSyncRef = useRef<{
    requestRender: () => void;
    syncVisuals: () => void;
    syncNoiseTexture: () => void;
    resetCamera: () => void;
    teleportTo: (azimuthDeg: number, elevationDeg: number) => void;
    syncCameraMode: () => void;
  } | null>(null);

  useEffect(() => {
    outlineWidthRef.current = outlineWidthPx;
    const modeChanged = lastInsideRef.current !== isInsideView;
    lastInsideRef.current = isInsideView;
    isInsideViewRef.current = isInsideView;
    showStickersRef.current = showStickers;
    showCubeRef.current = showCube;
    showCubeWallsRef.current = showCubeWalls;
    noiseConfigRef.current = noiseConfig;
    autoOrbitRef.current = autoOrbit;
    onTelemetryChangeRef.current = onTelemetryChange;

    if (modeChanged) {
      sceneSyncRef.current?.syncCameraMode();
    }
    sceneSyncRef.current?.syncNoiseTexture();
    sceneSyncRef.current?.syncVisuals();
    sceneSyncRef.current?.requestRender();
  }, [
    outlineWidthPx,
    isInsideView,
    showStickers,
    showCube,
    showCubeWalls,
    noiseConfig,
    autoOrbit,
    onTelemetryChange,
  ]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      queueMicrotask(() => setWebglUnavailable(true));
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0xffffff, 1);
    renderer.autoClear = false;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'sphere-canvas');
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = null;

    const initialAspect = width / height;
    let frustum = computeOrthoFrustum(ORTHO_BASE_HEIGHT, initialAspect);

    const orthoCamera = new THREE.OrthographicCamera(
      -frustum.halfWidth,
      frustum.halfWidth,
      frustum.halfHeight,
      -frustum.halfHeight,
      0.1,
      100,
    );
    orthoCamera.position.copy(INITIAL_CAMERA_POS);
    orthoCamera.zoom = 1;
    orthoCamera.updateProjectionMatrix();

    const insideCamera = new THREE.PerspectiveCamera(
      INSIDE_FOV,
      initialAspect,
      0.1,
      20,
    );
    // Start inside looking toward South (+Z) by placing camera slightly at -Z looking through origin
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
    orthoControls.autoRotate = false;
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
    insideControls.autoRotate = false;
    insideControls.target.set(0, 0, 0);

    insideControls.enabled = isInsideViewRef.current;
    orthoControls.enabled = !isInsideViewRef.current;

    const sphereGroup = new THREE.Group();
    scene.add(sphereGroup);

    const sphereGeometry = new THREE.SphereGeometry(SPHERE_RADIUS, 128, 96);

    const initialSkinData = new Uint8Array(NOISE_TEX_WIDTH * NOISE_TEX_HEIGHT * 4);
    initialSkinData.fill(255);
    const skinTexture = new THREE.DataTexture(
      initialSkinData,
      NOISE_TEX_WIDTH,
      NOISE_TEX_HEIGHT,
      THREE.RGBAFormat,
      THREE.UnsignedByteType,
    );
    skinTexture.wrapS = THREE.RepeatWrapping;
    skinTexture.wrapT = THREE.ClampToEdgeWrapping;
    skinTexture.minFilter = THREE.LinearFilter;
    skinTexture.magFilter = THREE.LinearFilter;
    skinTexture.generateMipmaps = false;
    skinTexture.flipY = false;
    skinTexture.colorSpace = THREE.SRGBColorSpace;
    skinTexture.needsUpdate = true;

    const innerMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uOutlineEnabled: { value: outlineWidthRef.current > 0 ? 1.0 : 0.0 },
        uUseSkin: { value: 0.0 },
        uSkinMap: { value: skinTexture },
      },
      vertexShader: SHARED_VERTEX_SHADER,
      fragmentShader: INNER_FRAGMENT_SHADER,
      side: THREE.FrontSide,
      depthTest: true,
      depthWrite: true,
    });

    const innerMesh = new THREE.Mesh(sphereGeometry, innerMaterial);
    innerMesh.renderOrder = 2;
    sphereGroup.add(innerMesh);

    const insideSkinMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uSkinMap: { value: skinTexture },
      },
      vertexShader: SHARED_VERTEX_SHADER,
      fragmentShader: INSIDE_SKIN_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthTest: true,
      depthWrite: true,
    });

    const insideSkinMesh = new THREE.Mesh(sphereGeometry, insideSkinMaterial);
    insideSkinMesh.renderOrder = 1;
    insideSkinMesh.visible = false;
    sphereGroup.add(insideSkinMesh);

    const outerMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: SHARED_VERTEX_SHADER,
      fragmentShader: OUTER_FRAGMENT_SHADER,
      side: THREE.BackSide,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });

    const outerMesh = new THREE.Mesh(sphereGeometry, outerMaterial);
    outerMesh.renderOrder = 5;
    sphereGroup.add(outerMesh);

    const depthOnlyInnerMaterial = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      depthFunc: THREE.AlwaysDepth,
      side: THREE.FrontSide,
    });
    const depthOnlyInnerMesh = new THREE.Mesh(
      sphereGeometry,
      depthOnlyInnerMaterial,
    );
    depthOnlyInnerMesh.renderOrder = 1;
    depthOnlyInnerMesh.visible = false;
    sphereGroup.add(depthOnlyInnerMesh);

    const cutLines = createPermanentCutLines(
      SPHERE_RADIUS,
      outlineWidthRef.current,
      width,
      height,
    );
    sphereGroup.add(cutLines.root);

    const stickers = createSphereStickerGroups(SPHERE_RADIUS);
    sphereGroup.add(stickers.outsideRoot);
    sphereGroup.add(stickers.insideRoot);

    const inscribedCube = createInscribedCube(SPHERE_RADIUS, cutLines.material);
    sphereGroup.add(inscribedCube.root);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastEmitTime = 0;
    let autoLoopRunning = false;
    let lastAutoTime = performance.now();

    const _offset = new THREE.Vector3();
    const _spherical = new THREE.Spherical();
    const _viewDir = new THREE.Vector3();

    const getActiveCamera = () =>
      isInsideViewRef.current ? insideCamera : orthoCamera;

    const getActiveControls = () =>
      isInsideViewRef.current ? insideControls : orthoControls;

    const emitTelemetry = (force = false) => {
      const now = performance.now();
      if (!force && now - lastEmitTime < 45) return;
      lastEmitTime = now;

      const inside = isInsideViewRef.current;
      const cam = getActiveCamera();

      if (inside) {
        // Inside: camera sits at -dir * 0.01 looking through origin toward +dir
        _viewDir.copy(cam.position).negate().normalize();
        const angles = cartesianToOrbitalAngles(
          _viewDir.x,
          _viewDir.y,
          _viewDir.z,
        );
        onTelemetryChangeRef.current({
          angles: {
            ...angles,
            distance: 0,
          },
          zoom: 1,
          fovDeg: insideCamera.fov,
          cameraPos: {
            x: cam.position.x,
            y: cam.position.y,
            z: cam.position.z,
          },
          viewDir: {
            x: _viewDir.x,
            y: _viewDir.y,
            z: _viewDir.z,
          },
        });
      } else {
        _viewDir.copy(cam.position).negate().normalize();
        const angles = cartesianToOrbitalAngles(
          cam.position.x,
          cam.position.y,
          cam.position.z,
        );
        onTelemetryChangeRef.current({
          angles,
          zoom: orthoCamera.zoom,
          fovDeg: 0,
          cameraPos: {
            x: cam.position.x,
            y: cam.position.y,
            z: cam.position.z,
          },
          viewDir: {
            x: _viewDir.x,
            y: _viewDir.y,
            z: _viewDir.z,
          },
        });
      }
    };

    let lastNoiseKey = '';
    const syncNoiseTexture = () => {
      const cfg = noiseConfigRef.current;
      const key = `${cfg.preset}|${cfg.scale.toFixed(2)}|${cfg.contrast.toFixed(2)}|${cfg.seed}|${cfg.colorMode}|${cfg.invert}`;
      if (key === lastNoiseKey) return;
      lastNoiseKey = key;

      if (cfg.preset === 'none') {
        innerMaterial.uniforms.uUseSkin.value = 0.0;
        return;
      }

      const rgba = renderEquirectangularNoiseRgba(
        NOISE_TEX_WIDTH,
        NOISE_TEX_HEIGHT,
        cfg,
        false,
      );
      initialSkinData.set(rgba);
      skinTexture.needsUpdate = true;
      innerMaterial.uniforms.uUseSkin.value = 1.0;
    };

    const syncVisuals = () => {
      const viewportWidth = container.clientWidth || window.innerWidth;
      const viewportHeight = container.clientHeight || window.innerHeight;
      const outlinePx = outlineWidthRef.current;
      const inside = isInsideViewRef.current;
      const stickersVisible = showStickersRef.current;
      const cubeVisible = showCubeRef.current;
      const wallsVisible = cubeVisible && showCubeWallsRef.current;
      const hasSkin = noiseConfigRef.current.preset !== 'none';

      innerMaterial.uniforms.uOutlineEnabled.value = outlinePx > 0 ? 1.0 : 0.0;
      innerMaterial.uniforms.uUseSkin.value = hasSkin ? 1.0 : 0.0;
      outerMesh.visible = !inside && outlinePx > 0;
      innerMesh.visible = !inside;
      insideSkinMesh.visible = inside && hasSkin;
      stickers.outsideRoot.visible = stickersVisible && !inside;
      stickers.insideRoot.visible = stickersVisible && inside;
      inscribedCube.root.visible = cubeVisible;
      inscribedCube.wallsMesh.visible = wallsVisible;

      if (!inside && outlinePx > 0) {
        const scale = computeOrthoOutlineScale(
          SPHERE_RADIUS,
          frustum.effectiveHeight,
          orthoCamera.zoom,
          viewportHeight,
          outlinePx,
        );
        outerMesh.scale.setScalar(scale);
      }

      cutLines.material.linewidth = Math.max(0.5, outlinePx);
      cutLines.material.resolution.set(viewportWidth, viewportHeight);
    };

    const renderSceneFrame = (activeCam: THREE.Camera) => {
      const inside = isInsideViewRef.current;
      const outlinePx = outlineWidthRef.current;
      const stickersVisible = showStickersRef.current;
      const cubeVisible = showCubeRef.current;
      const wallsVisible = cubeVisible && showCubeWallsRef.current;
      const hasSkin = noiseConfigRef.current.preset !== 'none';

      if (inside || !cubeVisible) {
        innerMesh.visible = !inside;
        insideSkinMesh.visible = inside && hasSkin;
        outerMesh.visible = !inside && outlinePx > 0;
        depthOnlyInnerMesh.visible = false;
        cutLines.root.visible = true;
        stickers.outsideRoot.visible = !inside && stickersVisible;
        stickers.insideRoot.visible = inside && stickersVisible;
        inscribedCube.root.visible = cubeVisible;
        inscribedCube.wallsMesh.visible = wallsVisible;

        renderer.clear(true, true, true);
        renderer.render(scene, activeCam);
        return;
      }

      // Outside view with cube enabled:
      // 1. Render sphere fill (solid white or noise skin) + black silhouette rim
      innerMesh.visible = true;
      insideSkinMesh.visible = false;
      outerMesh.visible = outlinePx > 0;
      depthOnlyInnerMesh.visible = false;
      cutLines.root.visible = false;
      stickers.outsideRoot.visible = false;
      stickers.insideRoot.visible = false;
      inscribedCube.root.visible = false;
      inscribedCube.wallsMesh.visible = false;
      renderer.clear(true, true, true);
      renderer.render(scene, activeCam);

      // 2. Render inscribed cube inside the sphere (depth-cleared so cube is visible through the white shell)
      renderer.clearDepth();
      innerMesh.visible = false;
      outerMesh.visible = false;
      inscribedCube.root.visible = true;
      inscribedCube.wallsMesh.visible = wallsVisible;
      renderer.render(scene, activeCam);

      // 3. Re-establish front-sphere depth mask so front cut lines & stickers stay above the cube while back ones stay hidden
      depthOnlyInnerMesh.visible = true;
      inscribedCube.root.visible = false;
      inscribedCube.wallsMesh.visible = false;
      cutLines.root.visible = true;
      stickers.outsideRoot.visible = stickersVisible;
      renderer.render(scene, activeCam);
      depthOnlyInnerMesh.visible = false;
    };

    const syncCameraMode = () => {
      const inside = isInsideViewRef.current;
      orthoControls.enabled = !inside;
      insideControls.enabled = inside;

      if (inside) {
        // Carry over current orientation when stepping inside the sphere
        const angles = cartesianToOrbitalAngles(
          orthoCamera.position.x,
          orthoCamera.position.y,
          orthoCamera.position.z,
        );
        const dir = orbitalAnglesToCartesian(
          angles.azimuthDeg,
          angles.elevationDeg,
          INSIDE_DISTANCE,
        );
        insideCamera.position.set(-dir.x, -dir.y, -dir.z);
        insideControls.target.set(0, 0, 0);
        insideControls.update();
      } else {
        // Carry over current view direction when stepping back outside
        _viewDir.copy(insideCamera.position).negate().normalize();
        const angles = cartesianToOrbitalAngles(
          _viewDir.x,
          _viewDir.y,
          _viewDir.z,
        );
        const pos = orbitalAnglesToCartesian(
          angles.azimuthDeg,
          angles.elevationDeg,
          OUTSIDE_DISTANCE,
        );
        orthoCamera.position.set(pos.x, pos.y, pos.z);
        orthoControls.target.set(0, 0, 0);
        orthoControls.update();
      }
      emitTelemetry(true);
    };

    const teleportTo = (azimuthDeg: number, elevationDeg: number) => {
      const inside = isInsideViewRef.current;
      if (inside) {
        const dir = orbitalAnglesToCartesian(
          azimuthDeg,
          elevationDeg,
          INSIDE_DISTANCE,
        );
        insideCamera.position.set(-dir.x, -dir.y, -dir.z);
        insideControls.target.set(0, 0, 0);
        insideControls.update();
      } else {
        const pos = orbitalAnglesToCartesian(
          azimuthDeg,
          elevationDeg,
          OUTSIDE_DISTANCE,
        );
        orthoCamera.position.set(pos.x, pos.y, pos.z);
        orthoControls.target.set(0, 0, 0);
        orthoControls.update();
      }
      syncVisuals();
      emitTelemetry(true);
      requestRender();
    };

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed || autoLoopRunning) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const activeControls = getActiveControls();
        const activeCam = getActiveCamera();
        const changed = activeControls.update();
        syncVisuals();
        renderSceneFrame(activeCam);
        emitTelemetry(true);
        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (renderDirty || (activeControls.enableDamping && changed)) {
            requestRender();
          }
        };
        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    };

    const autoTick = () => {
      if (disposed || !autoOrbitRef.current) {
        autoLoopRunning = false;
        return;
      }
      const now = performance.now();
      const dt = Math.min((now - lastAutoTime) / 1000, 0.1);
      lastAutoTime = now;

      const activeControls = getActiveControls();
      const activeCam = getActiveCamera();

      _offset.copy(activeCam.position).sub(activeControls.target);
      _spherical.setFromVector3(_offset);
      _spherical.theta += dt * 0.45;
      _offset.setFromSpherical(_spherical);
      activeCam.position.copy(activeControls.target).add(_offset);
      activeCam.lookAt(activeControls.target);

      activeControls.update();
      syncVisuals();
      renderSceneFrame(activeCam);
      emitTelemetry(false);

      if (isSoftwareGl) {
        afterDraw(autoTick);
      } else {
        frameId = window.requestAnimationFrame(autoTick);
      }
    };

    const ensureAutoLoop = () => {
      if (autoOrbitRef.current && !autoLoopRunning) {
        autoLoopRunning = true;
        lastAutoTime = performance.now();
        if (isSoftwareGl) {
          frameId = window.setTimeout(autoTick, 16);
        } else {
          frameId = window.requestAnimationFrame(autoTick);
        }
      } else if (!autoOrbitRef.current) {
        autoLoopRunning = false;
        requestRender();
      }
    };

    const resetCamera = () => {
      orthoCamera.position.copy(INITIAL_CAMERA_POS);
      orthoCamera.zoom = 1;
      orthoCamera.updateProjectionMatrix();
      orthoControls.target.set(0, 0, 0);
      orthoControls.update();

      insideCamera.position.set(0, 0, -INSIDE_DISTANCE);
      insideControls.target.set(0, 0, 0);
      insideControls.update();

      syncVisuals();
      emitTelemetry(true);
      requestRender();
    };

    sceneSyncRef.current = {
      requestRender: () => {
        ensureAutoLoop();
        if (!autoOrbitRef.current) {
          requestRender();
        }
      },
      syncVisuals,
      syncNoiseTexture,
      resetCamera,
      teleportTo,
      syncCameraMode,
    };

    const handleControlChange = () => {
      emitTelemetry(false);
      if (!autoLoopRunning) {
        requestRender();
      }
    };

    const handleControlStart = () => {
      setIsDragging(true);
    };

    const handleControlEnd = () => {
      setIsDragging(false);
      emitTelemetry(true);
    };

    orthoControls.addEventListener('change', handleControlChange);
    orthoControls.addEventListener('start', handleControlStart);
    orthoControls.addEventListener('end', handleControlEnd);

    insideControls.addEventListener('change', handleControlChange);
    insideControls.addEventListener('start', handleControlStart);
    insideControls.addEventListener('end', handleControlEnd);

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const aspect = w / h;
      frustum = computeOrthoFrustum(ORTHO_BASE_HEIGHT, aspect);
      orthoCamera.left = -frustum.halfWidth;
      orthoCamera.right = frustum.halfWidth;
      orthoCamera.top = frustum.halfHeight;
      orthoCamera.bottom = -frustum.halfHeight;
      orthoCamera.updateProjectionMatrix();

      insideCamera.aspect = aspect;
      insideCamera.updateProjectionMatrix();

      renderer.setSize(w, h);
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
      );
      syncVisuals();
      requestRender();
    };

    window.addEventListener('resize', handleResize);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      const activeControls = getActiveControls();
      const activeCam = getActiveCamera();
      const inside = isInsideViewRef.current;

      const stepAzimuth = 0.085;
      const stepPolar = 0.075;
      let handled = false;
      let zoomChanged = false;

      _offset.copy(activeCam.position).sub(activeControls.target);
      _spherical.setFromVector3(_offset);

      switch (event.key) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          _spherical.theta += inside ? stepAzimuth : -stepAzimuth;
          handled = true;
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          _spherical.theta += inside ? -stepAzimuth : stepAzimuth;
          handled = true;
          break;
        case 'ArrowUp':
        case 'w':
        case 'W':
          if (inside) {
            _spherical.phi = Math.min(Math.PI - 0.001, _spherical.phi + stepPolar);
          } else {
            _spherical.phi = Math.max(0.001, _spherical.phi - stepPolar);
          }
          handled = true;
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          if (inside) {
            _spherical.phi = Math.max(0.001, _spherical.phi - stepPolar);
          } else {
            _spherical.phi = Math.min(Math.PI - 0.001, _spherical.phi + stepPolar);
          }
          handled = true;
          break;
        case '=':
        case '+':
          if (!inside) {
            orthoCamera.zoom = Math.min(
              orthoControls.maxZoom,
              orthoCamera.zoom + 0.15,
            );
            zoomChanged = true;
            handled = true;
          }
          break;
        case '-':
        case '_':
          if (!inside) {
            orthoCamera.zoom = Math.max(
              orthoControls.minZoom,
              orthoCamera.zoom - 0.15,
            );
            zoomChanged = true;
            handled = true;
          }
          break;
      }

      if (handled) {
        event.preventDefault();
        _offset.setFromSpherical(_spherical);
        activeCam.position.copy(activeControls.target).add(_offset);
        activeCam.lookAt(activeControls.target);
        if (zoomChanged) {
          orthoCamera.updateProjectionMatrix();
        }
        activeControls.update();
        syncVisuals();
        emitTelemetry(true);
        requestRender();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setContextLost(true);
    };

    const handleContextRestored = () => {
      setContextLost(false);
      syncVisuals();
      requestRender();
    };

    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored,
    );

    if (!isSoftwareGl) {
      renderer.compile(scene, orthoCamera);
    }

    syncNoiseTexture();
    syncVisuals();
    emitTelemetry(true);
    requestRender();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      orthoControls.removeEventListener('change', handleControlChange);
      orthoControls.removeEventListener('start', handleControlStart);
      orthoControls.removeEventListener('end', handleControlEnd);
      insideControls.removeEventListener('change', handleControlChange);
      insideControls.removeEventListener('start', handleControlStart);
      insideControls.removeEventListener('end', handleControlEnd);
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        handleContextLost,
      );
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        handleContextRestored,
      );
      orthoControls.dispose();
      insideControls.dispose();
      sphereGeometry.dispose();
      skinTexture.dispose();
      innerMaterial.dispose();
      insideSkinMaterial.dispose();
      outerMaterial.dispose();
      depthOnlyInnerMaterial.dispose();
      cutLines.dispose();
      stickers.dispose();
      inscribedCube.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneSyncRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (resetTrigger > 0) {
      sceneSyncRef.current?.resetCamera();
    }
  }, [resetTrigger]);

  useEffect(() => {
    if (teleportRequest) {
      sceneSyncRef.current?.teleportTo(
        teleportRequest.azimuthDeg,
        teleportRequest.elevationDeg,
      );
    }
  }, [teleportRequest]);

  return (
    <div
      className={`relative h-full w-full bg-white ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      <div
        ref={mountRef}
        className="h-full w-full touch-none"
        aria-label="Interactive 3D white sphere with a black outline and permanent latitude and longitude lines in a white void. Drag to orbit."
      />

      {(webglUnavailable || contextLost) && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white"
          role="img"
          aria-label="A white circle with a black outline in white space"
        >
          <div
            className="h-64 w-64 rounded-full bg-white"
            style={{
              border: `${Math.max(1, outlineWidthPx)}px solid #000000`,
            }}
          />
        </div>
      )}
    </div>
  );
}
