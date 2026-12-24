/**
 * @license
 * SPDX-License-Identifier: MIT
 *
 * Self-contained vanilla Three.js Mars Trilogy 3D Globe Engine.
 * Handles WebGL lifecycle, software-WebGL detection & frame pacing,
 * RoomEnvironment PBR setup, smooth damped OrbitControls + spherical camera fly-to,
 * real-time terraforming & data overlay transitions, orbital dynamics, raycasting,
 * ray-sphere orbital occlusion, 2D label decluttering, and 60fps DOM label positioning.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  getHydroStatus,
  getMarsStateForYear,
  MAP_MARKERS,
  YEAR_MAX,
  YEAR_MIN,
  type HydroStatus,
  type LightingMode,
  type MapMarker,
  type MapViewMode,
  type MarsEnvironmentState,
} from './data';
import {
  buildMarsTerrainMaps,
  createAtmosphereMaterial,
  createCloudMaterial,
  createMarsSurfaceMaterial,
  latLonToVec3,
  type MarsTerrainMaps,
} from './terrain';
import {
  buildDebrisRing,
  buildDeimosModel,
  buildOrbitLine,
  buildPhobosModel,
  buildSolettaModel,
  buildSpaceElevator,
  type ElevatorBuild,
} from './orbital';

const MARS_RADIUS = 1.0;
const PHOBOS_ORBIT_R = 1.62;
const DEIMOS_ORBIT_R = 2.38;
const SOLETTA_ORBIT_R = 2.95;

const VIEW_MODE_INDEX: Record<MapViewMode, number> = {
  natural: 0,
  elevation: 1,
  temperature: 2,
  water: 3,
};

const LIGHTING_MODE_INDEX: Record<LightingMode, number> = {
  terminator: 0,
  daylight: 1,
  night: 2,
};

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _quatA = new THREE.Quaternion();

export interface ProjectedLabel {
  id: string;
  name: string;
  kind: MapMarker['kind'];
  x: number;
  y: number;
  visible: boolean;
  priority: number;
  subtitle: string;
}

interface CandidateLabel extends ProjectedLabel {
  distSq: number;
  halfW: number;
  halfH: number;
}

export interface MarsEngineOptions {
  container: HTMLElement;
  initialYear?: number;
  initialViewMode?: MapViewMode;
  initialLightingMode?: LightingMode;
  onSelectMarker: (marker: MapMarker) => void;
  onContextLost?: (lost: boolean) => void;
  onVisibleLabelsChange: (labels: ProjectedLabel[]) => void;
  onLabelsPosition: (labels: ProjectedLabel[]) => void;
}

export class MarsGlobeEngine {
  private container: HTMLElement;
  private onSelectMarker: (marker: MapMarker) => void;
  private onContextLost?: (lost: boolean) => void;
  private onVisibleLabelsChange: (labels: ProjectedLabel[]) => void;
  private onLabelsPosition: (labels: ProjectedLabel[]) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private resizeObserver: ResizeObserver;

  private maps: MarsTerrainMaps;
  private marsGroup: THREE.Group;
  private marsMat: THREE.ShaderMaterial;
  private cloudMat: THREE.ShaderMaterial;
  private cloudMesh: THREE.Mesh;
  private atmoMat: THREE.ShaderMaterial;
  private gridLines: THREE.Group;

  private phobos: THREE.Group;
  private phobosOrbit: THREE.LineLoop;
  private deimos: THREE.Group;
  private deimosOrbit: THREE.LineLoop;
  private debrisRing: THREE.Points;
  private elevator1: ElevatorBuild;
  private elevator2: ElevatorBuild;
  private soletta: ReturnType<typeof buildSolettaModel>;
  private solettaOrbit: THREE.LineLoop;

  private markerMeshes: Map<
    string,
    {
      group: THREE.Group;
      mat: THREE.MeshBasicMaterial;
      haloMat: THREE.MeshBasicMaterial;
      dir: THREE.Vector3;
      marker: MapMarker;
    }
  > = new Map();
  private moholeGlows: Map<string, THREE.MeshBasicMaterial> = new Map();
  private clickableObjects: THREE.Object3D[] = [];

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = new THREE.Vector2();

  // Dynamic state
  private targetYear = 2027;
  private currentYear = 2027;
  private envState: MarsEnvironmentState;
  private showLabels = true;
  private showOrbits = true;
  private showGrid = false;
  private autoRotate = true;
  private viewMode: MapViewMode = 'natural';
  private lightingMode: LightingMode = 'terminator';
  private selectedId: string | null = null;

  // Smooth spherical camera fly-to target (cancelled immediately on user drag/wheel)
  private flyTargetDir: THREE.Vector3 | null = null;
  private flyTargetDist = 3.65;
  private flyTargetLook: THREE.Vector3 | null = null;
  private flyTrackOrbital: 'phobos' | 'deimos' | 'soletta' | null = null;
  private flyTrackOffset = 1.5;
  private flyActive = false;

  // Animation loop management
  private frameId = 0;
  private disposed = false;
  private simTime = 0;
  private lastTickMs = 0;
  private phobosAngle = 0.72;
  private deimosAngle = 3.85;
  private solettaAngle = 1.95;

  private width = 1;
  private height = 1;
  private lastLabelIdsKey = '';

  constructor(options: MarsEngineOptions) {
    this.container = options.container;
    this.onSelectMarker = options.onSelectMarker;
    this.onContextLost = options.onContextLost;
    this.onVisibleLabelsChange = options.onVisibleLabelsChange;
    this.onLabelsPosition = options.onLabelsPosition;

    if (options.initialYear !== undefined) {
      const clamped = Math.max(YEAR_MIN, Math.min(YEAR_MAX, options.initialYear));
      this.targetYear = clamped;
      this.currentYear = clamped;
    }
    if (options.initialViewMode) this.viewMode = options.initialViewMode;
    if (options.initialLightingMode) this.lightingMode = options.initialLightingMode;

    // Software WebGL guard
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.width = Math.max(1, this.container.clientWidth || window.innerWidth);
    this.height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#05070B');

    this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 0.1, 120);
    const initPos = latLonToVec3(18, 304, 3.65);
    this.camera.position.copy(initPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.shadowMap.enabled = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    // Procedural studio environment map so metallic orbitals/mirrors catch specular highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Lighting rig for orbital megastructures & moons (surface uses custom shader sunDir)
    const sunDir = new THREE.Vector3(1.0, 0.32, 0.72).normalize();
    const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.4);
    sunLight.position.copy(sunDir).multiplyScalar(12);
    this.scene.add(sunLight);

    const hemiLight = new THREE.HemisphereLight(0x7ca2cc, 0x3b2318, 0.55);
    this.scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x5288b8, 0.65);
    rimLight.position.set(-8, -3, -6);
    this.scene.add(rimLight);

    // Starfield backdrop
    this.buildStarfield();

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 1.48;
    this.controls.maxDistance = 8.4;
    this.controls.rotateSpeed = 0.58;
    this.controls.zoomSpeed = 0.85;
    this.controls.addEventListener('start', this.handleControlStart);

    // Planet group
    this.marsGroup = new THREE.Group();
    this.scene.add(this.marsGroup);

    // Procedural heightmap + normal map
    this.maps = buildMarsTerrainMaps();

    // Mars sphere
    const marsGeo = new THREE.SphereGeometry(MARS_RADIUS, 128, 84);
    this.marsMat = createMarsSurfaceMaterial(this.maps);
    this.marsMat.uniforms.uSunDir.value.copy(sunDir);
    const marsMesh = new THREE.Mesh(marsGeo, this.marsMat);
    marsMesh.name = 'mars-surface';
    this.marsGroup.add(marsMesh);

    // Cloud & dust storm layer
    const cloudGeo = new THREE.SphereGeometry(MARS_RADIUS + 0.038, 64, 48);
    this.cloudMat = createCloudMaterial();
    this.cloudMat.uniforms.uSunDir.value.copy(sunDir);
    this.cloudMesh = new THREE.Mesh(cloudGeo, this.cloudMat);
    this.cloudMesh.renderOrder = 2;
    this.marsGroup.add(this.cloudMesh);

    // Atmospheric Fresnel glow shell
    const atmoGeo = new THREE.SphereGeometry(MARS_RADIUS + 0.115, 64, 48);
    this.atmoMat = createAtmosphereMaterial();
    this.atmoMat.uniforms.uSunDir.value.copy(sunDir);
    const atmoMesh = new THREE.Mesh(atmoGeo, this.atmoMat);
    atmoMesh.renderOrder = 3;
    this.marsGroup.add(atmoMesh);

    // Optional lat/lon graticule grid
    this.gridLines = this.buildGraticule();
    this.gridLines.visible = this.showGrid;
    this.marsGroup.add(this.gridLines);

    // Build orbital entities
    this.phobosOrbit = buildOrbitLine(PHOBOS_ORBIT_R, 0xc87455, 0.28);
    this.scene.add(this.phobosOrbit);
    this.phobos = buildPhobosModel();
    this.scene.add(this.phobos);
    this.collectClickables(this.phobos);

    this.deimosOrbit = buildOrbitLine(DEIMOS_ORBIT_R, 0x9aa4b2, 0.22);
    this.deimosOrbit.rotation.z = 0.06;
    this.scene.add(this.deimosOrbit);
    this.deimos = buildDeimosModel();
    this.scene.add(this.deimos);
    this.collectClickables(this.deimos);

    this.solettaOrbit = buildOrbitLine(SOLETTA_ORBIT_R, 0xf4cf76, 0.22);
    this.solettaOrbit.rotation.x = 0.42;
    this.solettaOrbit.rotation.z = -0.18;
    this.scene.add(this.solettaOrbit);
    this.soletta = buildSolettaModel();
    this.scene.add(this.soletta.group);
    this.collectClickables(this.soletta.group);

    this.debrisRing = buildDebrisRing();
    this.scene.add(this.debrisRing);

    // Space Elevators anchored at Pavonis Mons / Sheffield (1.5°N, 247°E)
    const pavonisDir = latLonToVec3(1.5, 247.0, 1).normalize();
    this.elevator1 = buildSpaceElevator(pavonisDir, MARS_RADIUS, 1);
    this.marsGroup.add(this.elevator1.group);
    this.collectClickables(this.elevator1.group);

    this.elevator2 = buildSpaceElevator(pavonisDir, MARS_RADIUS, 2);
    this.marsGroup.add(this.elevator2.group);
    this.collectClickables(this.elevator2.group);

    // Surface markers (settlements, geography, moholes)
    this.buildSurfaceMarkers();

    // Initialize visual state
    this.envState = getMarsStateForYear(this.currentYear);
    this.applyEnvironmentState(this.envState);

    // Pre-compile shaders on hardware GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Events
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Respect reduced motion preference
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.autoRotate = false;
    }

    this.lastTickMs = performance.now();
    this.updateOrbits(0);
    this.pushLabels(true);
    this.tick();
  }

  private collectClickables(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (obj.userData && obj.userData.markerId) {
        this.clickableObjects.push(obj);
      }
    });
  }

  private buildStarfield(): void {
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    let seed = 42019;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const u = rand();
      const v = rand();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 34 + rand() * 38;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = rand();
      const bright = 0.55 + Math.pow(rand(), 1.6) * 0.45;
      if (tint < 0.25) {
        colors[i * 3] = 0.78 * bright;
        colors[i * 3 + 1] = 0.86 * bright;
        colors[i * 3 + 2] = 1.0 * bright;
      } else if (tint > 0.8) {
        colors[i * 3] = 1.0 * bright;
        colors[i * 3 + 1] = 0.88 * bright;
        colors[i * 3 + 2] = 0.74 * bright;
      } else {
        colors[i * 3] = 0.94 * bright;
        colors[i * 3 + 1] = 0.94 * bright;
        colors[i * 3 + 2] = 0.96 * bright;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const stars = new THREE.Points(geo, mat);
    this.scene.add(stars);
  }

  private buildGraticule(): THREE.Group {
    const g = new THREE.Group();
    const r = MARS_RADIUS + 0.056;
    const mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    const eqMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });

    // Latitude parallels every 30°
    for (let lat = -60; lat <= 60; lat += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lon = 0; lon <= 360; lon += 6) {
        pts.push(latLonToVec3(lat, lon, r));
      }
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lat === 0 ? eqMat : mat));
    }

    // Longitude meridians every 30°
    for (let lon = 0; lon < 360; lon += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lat = -85; lat <= 85; lat += 5) {
        pts.push(latLonToVec3(lat, lon, r));
      }
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
    }

    return g;
  }

  private buildSurfaceMarkers(): void {
    const pinGeo = new THREE.SphereGeometry(0.018, 12, 12);
    const haloGeo = new THREE.RingGeometry(0.025, 0.036, 20);
    const hitGeo = new THREE.SphereGeometry(0.085, 8, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const up = new THREE.Vector3(0, 0, 1);

    for (const marker of MAP_MARKERS) {
      if (marker.kind === 'orbital') continue;

      const elev = this.maps.sampleElevation(marker.lat, marker.lon);
      const surfRadius = MARS_RADIUS + (Math.max(elev, 0.2) - 0.4) * 0.055 + 0.022;
      const dir = latLonToVec3(marker.lat, marker.lon, 1).normalize();

      const group = new THREE.Group();
      group.position.copy(dir).multiplyScalar(surfRadius);
      _quatA.setFromUnitVectors(up, dir);
      group.quaternion.copy(_quatA);

      if (marker.kind === 'mohole') {
        const glowMat = new THREE.MeshBasicMaterial({
          color: 0xff7a2f,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const core = new THREE.Mesh(new THREE.CircleGeometry(0.024, 16), glowMat);
        group.add(core);

        const outer = new THREE.Mesh(
          new THREE.RingGeometry(0.024, 0.055, 20),
          new THREE.MeshBasicMaterial({
            color: 0xd9480f,
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        group.add(outer);
        this.moholeGlows.set(marker.id, glowMat);
      }

      const colorHex =
        marker.kind === 'settlement'
          ? 0xf5d6a7
          : marker.kind === 'mohole'
          ? 0xff7b33
          : 0x9cb4c9;

      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
      });

      const pin = new THREE.Mesh(pinGeo, mat);
      if (marker.kind === 'geography') {
        pin.scale.setScalar(0.68);
      } else if (marker.kind === 'mohole') {
        pin.scale.setScalar(0.5);
      }
      group.add(pin);

      const haloMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.z = 0.002;
      group.add(halo);

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.markerId = marker.id;
      group.add(hit);
      this.clickableObjects.push(hit);

      this.marsGroup.add(group);
      this.markerMeshes.set(marker.id, { group, mat, haloMat, dir, marker });
    }
  }

  public getMarkerHydroStatus(marker: MapMarker | null): HydroStatus | null {
    if (!marker || marker.kind !== 'settlement') return null;
    const elev = this.maps.sampleElevation(marker.lat, marker.lon);
    return getHydroStatus(elev, this.envState.seaLevelNorm);
  }

  public setYear(year: number): void {
    this.targetYear = Math.max(YEAR_MIN, Math.min(YEAR_MAX, year));
    this.currentYear = this.targetYear;
    this.envState = getMarsStateForYear(this.currentYear);
    this.applyEnvironmentState(this.envState);
    this.pushLabels(true);
  }

  public setOptions(opts: {
    showLabels?: boolean;
    showOrbits?: boolean;
    showGrid?: boolean;
    autoRotate?: boolean;
    viewMode?: MapViewMode;
    lightingMode?: LightingMode;
    selectedId?: string | null;
  }): void {
    if (opts.showLabels !== undefined) this.showLabels = opts.showLabels;
    if (opts.showOrbits !== undefined) {
      this.showOrbits = opts.showOrbits;
      this.phobosOrbit.visible = this.showOrbits && this.envState.phobosIntact;
      this.deimosOrbit.visible = this.showOrbits;
      this.solettaOrbit.visible = this.showOrbits && this.envState.solettaActive;
    }
    if (opts.showGrid !== undefined) {
      this.showGrid = opts.showGrid;
      this.gridLines.visible = this.showGrid;
    }
    if (opts.autoRotate !== undefined) {
      this.autoRotate = opts.autoRotate;
    }
    if (opts.viewMode !== undefined) {
      this.viewMode = opts.viewMode;
      const idx = VIEW_MODE_INDEX[this.viewMode];
      this.marsMat.uniforms.uViewMode.value = idx;
      this.cloudMat.uniforms.uViewMode.value = idx;
    }
    if (opts.lightingMode !== undefined) {
      this.lightingMode = opts.lightingMode;
      const idx = LIGHTING_MODE_INDEX[this.lightingMode];
      this.marsMat.uniforms.uLightingMode.value = idx;
      this.cloudMat.uniforms.uLightingMode.value = idx;
      this.atmoMat.uniforms.uLightingMode.value = idx;
    }
    if (opts.selectedId !== undefined) {
      this.selectedId = opts.selectedId;
      this.syncSelectionRings();
      this.applyEnvironmentState(this.envState);
    }
    this.pushLabels(true);
  }

  private syncSelectionRings(): void {
    const toggleRing = (group: THREE.Object3D, id: string) => {
      const ring = group.getObjectByName('selection-ring');
      if (ring) {
        ring.visible = this.selectedId === id;
      }
    };
    toggleRing(this.phobos, 'phobos');
    toggleRing(this.deimos, 'deimos');
    toggleRing(this.elevator1.group, 'elevator-1');
    toggleRing(this.elevator2.group, 'elevator-2');
    toggleRing(this.soletta.group, 'soletta');
  }

  public focusLatLon(latDeg: number, lonDeg: number, dist = 3.1): void {
    const dir = latLonToVec3(latDeg, lonDeg, 1).normalize();
    dir.applyQuaternion(this.marsGroup.quaternion);
    this.flyTrackOrbital = null;
    this.flyTargetDir = dir;
    this.flyTargetDist = Math.max(1.75, Math.min(7.2, dist));
    this.flyTargetLook = new THREE.Vector3(0, 0, 0);
    this.flyActive = true;
  }

  public focusMarkerById(id: string, dist = 2.9): void {
    const marker = MAP_MARKERS.find((m) => m.id === id);
    if (!marker) return;

    this.selectedId = id;
    this.syncSelectionRings();
    this.applyEnvironmentState(this.envState);

    if (id === 'phobos' && (this.envState.phobosIntact || this.envState.phobosFalling)) {
      this.phobos.getWorldPosition(_vA);
      const dir = _vA.clone().normalize();
      this.flyTrackOrbital = 'phobos';
      this.flyTrackOffset = 1.35;
      this.flyTargetDir = dir;
      this.flyTargetDist = Math.max(1.85, _vA.length() + 1.35);
      this.flyTargetLook = new THREE.Vector3(0, 0, 0);
      this.flyActive = true;
      return;
    }
    if (id === 'deimos') {
      this.deimos.getWorldPosition(_vA);
      const dir = _vA.clone().normalize();
      this.flyTrackOrbital = 'deimos';
      this.flyTrackOffset = 1.65;
      this.flyTargetDir = dir;
      this.flyTargetDist = Math.max(2.4, _vA.length() + 1.65);
      this.flyTargetLook = new THREE.Vector3(0, 0, 0);
      this.flyActive = true;
      return;
    }
    if (id === 'soletta' && this.envState.solettaActive) {
      this.soletta.group.getWorldPosition(_vA);
      const dir = _vA.clone().normalize();
      this.flyTrackOrbital = 'soletta';
      this.flyTrackOffset = 2.1;
      this.flyTargetDir = dir;
      this.flyTargetDist = Math.max(3.2, _vA.length() + 2.1);
      this.flyTargetLook = new THREE.Vector3(0, 0, 0);
      this.flyActive = true;
      return;
    }
    if (id === 'elevator-1' || id === 'elevator-2') {
      this.focusLatLon(4, 247, 4.4);
      return;
    }

    this.focusLatLon(marker.lat, marker.lon, dist);
  }

  public resetView(): void {
    this.selectedId = null;
    this.syncSelectionRings();
    this.applyEnvironmentState(this.envState);
    const initDir = latLonToVec3(18, 304, 1).normalize();
    initDir.applyQuaternion(this.marsGroup.quaternion);
    this.flyTrackOrbital = null;
    this.flyTargetDir = initDir;
    this.flyTargetDist = 3.65;
    this.flyTargetLook = new THREE.Vector3(0, 0, 0);
    this.flyActive = true;
  }

  private applyEnvironmentState(state: MarsEnvironmentState): void {
    this.marsMat.uniforms.uSeaLevel.value = state.seaLevelNorm;
    this.marsMat.uniforms.uBioLevel.value = state.bioLevel;
    this.marsMat.uniforms.uIceMelt.value = state.iceMelt;
    this.marsMat.uniforms.uAtmoLevel.value = state.atmoLevel;
    this.marsMat.uniforms.uCityGlow.value = state.cityGlow;
    this.marsMat.uniforms.uCableScar.value = state.cableScarVisible
      ? Math.max(0.25, 1.0 - (state.year - 2061) / 33)
      : 0.0;
    this.marsMat.uniforms.uSolettaIntensity.value = state.solettaIntensity;
    this.marsMat.uniforms.uFloodSurge.value = state.floodSurge;
    this.marsMat.uniforms.uMeanTempC.value = state.meanTempC;
    this.marsMat.uniforms.uViewMode.value = VIEW_MODE_INDEX[this.viewMode];
    this.marsMat.uniforms.uLightingMode.value = LIGHTING_MODE_INDEX[this.lightingMode];

    this.cloudMat.uniforms.uCloudLevel.value = state.cloudLevel;
    this.cloudMat.uniforms.uDustLevel.value = state.dustOpacity;
    this.cloudMat.uniforms.uViewMode.value = VIEW_MODE_INDEX[this.viewMode];
    this.cloudMat.uniforms.uLightingMode.value = LIGHTING_MODE_INDEX[this.lightingMode];

    this.atmoMat.uniforms.uAtmoLevel.value = state.atmoLevel;
    this.atmoMat.uniforms.uLightingMode.value = LIGHTING_MODE_INDEX[this.lightingMode];

    // Orbital visibility
    this.phobos.visible = state.phobosIntact || state.phobosFalling;
    this.phobosOrbit.visible = this.showOrbits && state.phobosIntact;
    this.deimosOrbit.visible = this.showOrbits;

    this.elevator1.group.visible = state.firstElevatorActive;
    this.elevator2.group.visible = state.secondElevatorActive;

    this.soletta.group.visible = state.solettaActive;
    this.solettaOrbit.visible = this.showOrbits && state.solettaActive;
    this.soletta.beamMat.opacity = 0.06 + state.solettaIntensity * 0.14;

    // Debris ring fades in sharply at 2061 Phobos fall and gradually clears by 2080
    const debrisMat = this.debrisRing.material as THREE.PointsMaterial;
    if (state.year >= 2060.5 && state.year <= 2080) {
      const fade =
        state.year < 2061.5
          ? state.year - 2060.5
          : Math.max(0, 1 - (state.year - 2061.5) / 18.5);
      debrisMat.opacity = fade * 0.85;
      this.debrisRing.visible = fade > 0.01;
    } else {
      debrisMat.opacity = 0;
      this.debrisRing.visible = false;
    }

    // Update marker visibility & era/hydro tints
    for (const [id, entry] of this.markerMeshes) {
      const m = entry.marker;
      const alive =
        state.year >= m.appearedYear &&
        (m.endedYear === undefined || state.year <= m.endedYear);
      entry.group.visible = alive;
      if (!alive) continue;

      const isSelected = id === this.selectedId;
      const elev = this.maps.sampleElevation(m.lat, m.lon);
      const hydro = m.kind === 'settlement' ? getHydroStatus(elev, state.seaLevelNorm) : 'dry';

      if (m.kind === 'settlement') {
        entry.mat.color.setHex(
          isSelected
            ? 0xffffff
            : hydro === 'submerged'
            ? 0x7fd4e6
            : hydro === 'coastal'
            ? 0xa7f3d0
            : 0xf7dcb4
        );
        entry.haloMat.color.setHex(
          isSelected
            ? 0xffffff
            : hydro === 'submerged'
            ? 0x38bdf8
            : state.era === 'blue'
            ? 0x6ec0e8
            : state.era === 'green'
            ? 0x82cc8e
            : 0xe07b50
        );
        entry.group.scale.setScalar(isSelected ? 1.55 : 1.0);
      } else if (m.kind === 'mohole') {
        const glow = this.moholeGlows.get(id);
        if (glow) glow.opacity = state.moholesIntensity * 0.9;
      } else {
        entry.mat.color.setHex(isSelected ? 0xffffff : 0xa5bcd1);
        entry.group.scale.setScalar(isSelected ? 1.4 : 0.95);
      }
    }
    this.syncSelectionRings();
  }

  private updateOrbits(dt: number): void {
    this.phobosAngle += dt * 0.14;
    this.deimosAngle += dt * 0.065;
    this.solettaAngle += dt * 0.032;

    // Phobos de-orbits toward Mars surface around 2061
    let phobosR = PHOBOS_ORBIT_R;
    if (this.envState.phobosFalling && !this.envState.phobosIntact) {
      const t = Math.min(1, (this.envState.year - 2061) / 1.5);
      phobosR = THREE.MathUtils.lerp(PHOBOS_ORBIT_R, 1.12, t);
    }
    this.phobos.position.set(
      Math.cos(this.phobosAngle) * phobosR,
      Math.sin(this.phobosAngle * 0.5) * 0.04,
      Math.sin(this.phobosAngle) * phobosR
    );
    this.phobos.lookAt(0, 0, 0);

    // Deimos (slightly inclined plane)
    this.deimos.position.set(
      Math.cos(this.deimosAngle) * DEIMOS_ORBIT_R,
      Math.sin(this.deimosAngle) * DEIMOS_ORBIT_R * Math.sin(0.06),
      Math.sin(this.deimosAngle) * DEIMOS_ORBIT_R
    );
    this.deimos.rotation.y += dt * 0.15;

    // Soletta orbiting & aiming reflected beam straight at Mars
    const sx = Math.cos(this.solettaAngle) * SOLETTA_ORBIT_R;
    const sy = Math.sin(this.solettaAngle) * 1.15;
    const sz = Math.sin(this.solettaAngle) * SOLETTA_ORBIT_R * 0.88;
    this.soletta.group.position.set(sx, sy, sz);
    this.soletta.group.lookAt(0, 0, 0);
    this.soletta.slatsGroup.rotation.z += dt * 0.08;

    // Debris ring rotation
    if (this.debrisRing.visible) {
      this.debrisRing.rotation.y += dt * 0.25;
    }

    // Space Elevator climbers & counterweight spin
    const animateElevator = (el: ElevatorBuild, speed: number) => {
      if (!el.group.visible) return;
      el.spinner.rotation.y += dt * 0.45;
      const startY = MARS_RADIUS + 0.06;
      const span = el.anchorWorldLocal.y - startY - 0.14;
      for (let i = 0; i < el.climbers.length; i++) {
        const car = el.climbers[i];
        const phase = (this.simTime * speed + i / el.climbers.length) % 2;
        const u = phase < 1 ? phase : 2 - phase;
        car.position.y = startY + u * span;
      }
    };
    animateElevator(this.elevator1, 0.12);
    animateElevator(this.elevator2, 0.16);

    // Billboard visible orbital selection rings toward the camera
    const faceCamera = (group: THREE.Object3D) => {
      const ring = group.getObjectByName('selection-ring');
      if (ring && ring.visible) {
        ring.lookAt(this.camera.position);
      }
    };
    faceCamera(this.phobos);
    faceCamera(this.deimos);
    faceCamera(this.elevator1.group);
    faceCamera(this.elevator2.group);
    faceCamera(this.soletta.group);
  }

  private handleControlStart = (): void => {
    this.flyActive = false;
    this.flyTargetDir = null;
    this.flyTargetLook = null;
    this.flyTrackOrbital = null;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 7) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickableObjects, false);

    for (const hit of hits) {
      const id = hit.object.userData?.markerId as string | undefined;
      if (!id) continue;

      let curr: THREE.Object3D | null = hit.object;
      let vis = true;
      while (curr) {
        if (!curr.visible) {
          vis = false;
          break;
        }
        curr = curr.parent;
      }
      if (!vis) continue;

      // Ensure surface pin is on camera-facing hemisphere
      const entry = this.markerMeshes.get(id);
      if (entry) {
        entry.group.getWorldPosition(_vA);
        _vB.copy(_vA).normalize();
        _vC.copy(this.camera.position).normalize();
        if (_vB.dot(_vC) < 0.08) continue;
      }

      const marker = MAP_MARKERS.find((m) => m.id === id);
      if (marker) {
        this.selectedId = id;
        this.applyEnvironmentState(this.envState);
        this.onSelectMarker(marker);
        return;
      }
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.onContextLost?.(true);
  };

  private handleContextRestored = (): void => {
    this.onContextLost?.(false);
  };

  private handleResize(): void {
    if (this.disposed) return;
    this.width = Math.max(1, this.container.clientWidth || window.innerWidth);
    this.height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
    this.pushLabels(true);
  }

  /** Returns true if the line segment from camera to worldPos is occluded by the Mars sphere */
  private isOccludedByMars(worldPos: THREE.Vector3): boolean {
    _vD.copy(worldPos).sub(this.camera.position);
    const segLen = _vD.length();
    if (segLen < 1e-4) return false;
    _vD.divideScalar(segLen);
    // Project planet origin (0,0,0) onto ray starting at camera
    const t = -this.camera.position.dot(_vD);
    if (t <= 0 || t >= segLen) return false;
    const perpSq = this.camera.position.lengthSq() - t * t;
    return perpSq < 0.985 * 0.985;
  }

  private pushLabels(force = false): void {
    if (!this.showLabels) {
      if (force || this.lastLabelIdsKey !== '') {
        this.lastLabelIdsKey = '';
        this.onVisibleLabelsChange([]);
      }
      return;
    }

    const camDir = _vC.copy(this.camera.position).normalize();
    const camDist = this.camera.position.length();
    const candidates: CandidateLabel[] = [];

    const tryAdd = (
      id: string,
      name: string,
      kind: MapMarker['kind'],
      subtitle: string,
      priority: number,
      worldPos: THREE.Vector3,
      checkHorizon: boolean
    ) => {
      if (checkHorizon) {
        _vA.copy(worldPos).normalize();
        if (_vA.dot(camDir) < 0.22) return;
      } else if (this.isOccludedByMars(worldPos)) {
        return;
      }

      const distSq = this.camera.position.distanceToSquared(worldPos);
      _vA.copy(worldPos).project(this.camera);
      if (_vA.z < -1 || _vA.z > 1) return;
      const x = ((_vA.x + 1) / 2) * this.width;
      const y = (-(_vA.y - 1) / 2) * this.height;
      if (x < -40 || x > this.width + 40 || y < 56 || y > this.height - 96) return;

      const estW = Math.max(52, name.length * 6.8 + 26);
      candidates.push({
        id,
        name,
        kind,
        x,
        y,
        visible: true,
        priority,
        subtitle,
        distSq,
        halfW: estW * 0.5,
        halfH: 12,
      });
    };

    // Surface markers
    for (const [id, entry] of this.markerMeshes) {
      if (!entry.group.visible) continue;
      const m = entry.marker;
      const isSelected = id === this.selectedId;
      if (!isSelected) {
        if (m.priority === 3 && camDist > 2.55) continue;
        if (m.priority === 2 && camDist > 3.9 && this.width < 768) continue;
        if (m.priority === 2 && camDist > 4.6) continue;
      }
      entry.group.getWorldPosition(_vB);
      tryAdd(id, m.name, m.kind, m.subtitle, isSelected ? 0 : m.priority, _vB, true);
    }

    // Orbital entities (with ray-sphere planet occlusion)
    if (this.phobos.visible) {
      this.phobos.getWorldPosition(_vB);
      tryAdd('phobos', 'Phobos', 'orbital', 'Inner Moon', this.selectedId === 'phobos' ? 0 : 1, _vB, false);
    }
    if (this.deimos.visible) {
      this.deimos.getWorldPosition(_vB);
      tryAdd('deimos', 'Deimos', 'orbital', 'Outer Moon', this.selectedId === 'deimos' ? 0 : 1, _vB, false);
    }
    if (this.elevator1.group.visible) {
      _vB.copy(this.elevator1.anchorWorldLocal);
      this.elevator1.group.localToWorld(_vB);
      tryAdd('elevator-1', 'Clarke', 'orbital', '1st Elevator', this.selectedId === 'elevator-1' ? 0 : 1, _vB, false);
    }
    if (this.elevator2.group.visible) {
      _vB.copy(this.elevator2.anchorWorldLocal);
      this.elevator2.group.localToWorld(_vB);
      tryAdd('elevator-2', 'New Clarke', 'orbital', '2nd Elevator', this.selectedId === 'elevator-2' ? 0 : 1, _vB, false);
    }
    if (this.soletta.group.visible) {
      this.soletta.group.getWorldPosition(_vB);
      tryAdd('soletta', 'Soletta', 'orbital', 'Solar Mirror', this.selectedId === 'soletta' ? 0 : 1, _vB, false);
    }

    // Sort by priority (selected first), then nearest to camera
    candidates.sort((a, b) => a.priority - b.priority || a.distSq - b.distSq);

    // 2D screen-space AABB decluttering
    const accepted: CandidateLabel[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      let collides = false;
      if (c.priority > 0) {
        for (let j = 0; j < accepted.length; j++) {
          const a = accepted[j];
          if (
            Math.abs(c.x - a.x) < c.halfW + a.halfW + 4 &&
            Math.abs(c.y - a.y) < c.halfH + a.halfH + 2
          ) {
            collides = true;
            break;
          }
        }
      }
      if (!collides) accepted.push(c);
    }

    // Build stable membership key so React only re-renders when visible IDs change
    let idsKey = '';
    for (let i = 0; i < accepted.length; i++) {
      if (i > 0) idsKey += '|';
      idsKey += accepted[i].id;
    }

    if (force || idsKey !== this.lastLabelIdsKey) {
      this.lastLabelIdsKey = idsKey;
      this.onVisibleLabelsChange(accepted);
    }
    // Always push 60fps positions imperatively to DOM refs
    this.onLabelsPosition(accepted);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.08, (now - this.lastTickMs) / 1000);
    this.lastTickMs = now;
    this.simTime += dt;

    // Gentle planetary spin when autoRotate is on & not flying to a target
    if (this.autoRotate && !this.flyActive) {
      this.marsGroup.rotation.y += dt * 0.035;
    }

    // Drift cloud deck subtly faster than crust
    this.cloudMesh.rotation.y += dt * 0.012;

    this.marsMat.uniforms.uTime.value = this.simTime;
    this.cloudMat.uniforms.uTime.value = this.simTime;

    this.updateOrbits(dt);

    // Smooth spherical camera fly-to (arcs around the globe, never clips through Mars)
    if (this.flyActive && this.flyTargetDir && this.flyTargetLook) {
      if (this.flyTrackOrbital === 'phobos' && this.phobos.visible) {
        this.phobos.getWorldPosition(_vA);
        this.flyTargetDir.copy(_vA).normalize();
        this.flyTargetDist = Math.max(1.85, _vA.length() + this.flyTrackOffset);
      } else if (this.flyTrackOrbital === 'deimos') {
        this.deimos.getWorldPosition(_vA);
        this.flyTargetDir.copy(_vA).normalize();
        this.flyTargetDist = Math.max(2.4, _vA.length() + this.flyTrackOffset);
      } else if (this.flyTrackOrbital === 'soletta' && this.soletta.group.visible) {
        this.soletta.group.getWorldPosition(_vA);
        this.flyTargetDir.copy(_vA).normalize();
        this.flyTargetDist = Math.max(3.2, _vA.length() + this.flyTrackOffset);
      }

      const alpha = 1 - Math.exp(-4.8 * dt);
      const curDist = this.camera.position.length();
      const nextDist = THREE.MathUtils.lerp(curDist, this.flyTargetDist, alpha);

      _vA.copy(this.camera.position).normalize();
      const dot = _vA.dot(this.flyTargetDir);
      let angle = 0;

      if (dot < -0.999) {
        // Antipodal target: arc around equator cleanly instead of passing through origin
        _vB.set(0, 1, 0).cross(_vA);
        if (_vB.lengthSq() < 0.001) _vB.set(1, 0, 0).cross(_vA);
        _vB.normalize();
        _quatA.setFromAxisAngle(_vB, Math.PI * alpha);
        _vA.applyQuaternion(_quatA).normalize();
        angle = Math.PI;
      } else {
        angle = Math.acos(Math.max(-1, Math.min(1, dot)));
        if (angle > 0.0005) {
          const sinA = Math.sin(angle);
          const w0 = Math.sin((1 - alpha) * angle) / sinA;
          const w1 = Math.sin(alpha * angle) / sinA;
          _vA.multiplyScalar(w0).addScaledVector(this.flyTargetDir, w1).normalize();
        } else {
          _vA.copy(this.flyTargetDir);
        }
      }

      this.camera.position.copy(_vA).multiplyScalar(nextDist);
      this.controls.target.lerp(this.flyTargetLook, alpha);

      if (angle < 0.008 && Math.abs(nextDist - this.flyTargetDist) < 0.025) {
        this.flyActive = false;
        this.flyTrackOrbital = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.pushLabels(false);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.controls.removeEventListener('start', this.handleControlStart);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.envRT?.dispose();
    this.maps.heightTex.dispose();
    this.maps.normalTex.dispose();

    const disposedTextures = new Set<THREE.Texture>();
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          const std = mat as THREE.MeshStandardMaterial;
          const texList = [
            std.map,
            std.normalMap,
            std.roughnessMap,
            std.metalnessMap,
            std.emissiveMap,
          ];
          for (const tex of texList) {
            if (tex && !disposedTextures.has(tex)) {
              disposedTextures.add(tex);
              tex.dispose();
            }
          }
          mat.dispose();
        });
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
