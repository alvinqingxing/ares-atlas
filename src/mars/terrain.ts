/**
 * @license
 * SPDX-License-Identifier: MIT
 *
 * Procedural equirectangular Mars MOLA-inspired elevation & albedo generator
 * plus custom GLSL planetary terraforming, visualization overlay, cloud, and
 * atmosphere shaders.
 */

import * as THREE from 'three';

const TEX_W = 1024;
const TEX_H = 512;

/** Convert planetographic lat/lon (East 0..360) to unit sphere direction */
export function latLonToVec3(latDeg: number, lonDeg: number, radius = 1): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - latDeg);
  // Align Three.js SphereGeometry UV u=0..1 -> lon 0..360 consistently
  const theta = THREE.MathUtils.degToRad(lonDeg);
  const sinPhi = Math.sin(phi);
  return new THREE.Vector3(
    -radius * sinPhi * Math.cos(theta),
    radius * Math.cos(phi),
    radius * sinPhi * Math.sin(theta)
  );
}

/** Deterministic 3D hash noise for seamless spherical FBM without polar seams */
function hash3(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;

  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;

  return nxy0 + (nxy1 - nxy0) * uz;
}

function fbm3(x: number, y: number, z: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * freq, y * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum;
}

interface FeatureSpot {
  x: number;
  y: number;
  z: number;
  radius: number; // radians
  outerRadius: number; // 1.25 * radius
  cosRadius: number;
  cosOuterRadius: number;
  height: number; // normalized elevation delta
  sharpness: number;
  caldera: number;
}

function spotFromLatLon(
  lat: number,
  lon: number,
  radiusDeg: number,
  height: number,
  sharpness = 2.0,
  caldera = 0
): FeatureSpot {
  const v = latLonToVec3(lat, lon, 1);
  const radius = THREE.MathUtils.degToRad(radiusDeg);
  const outerRadius = radius * 1.25;
  return {
    x: v.x,
    y: v.y,
    z: v.z,
    radius,
    outerRadius,
    cosRadius: Math.cos(radius),
    cosOuterRadius: Math.cos(Math.min(Math.PI, outerRadius)),
    height,
    sharpness,
    caldera,
  };
}

/** Deterministic PRNG for procedural crater placement */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MarsTerrainMaps {
  elevationData: Float32Array;
  width: number;
  height: number;
  heightTex: THREE.DataTexture;
  normalTex: THREE.DataTexture;
  sampleElevation: (latDeg: number, lonDeg: number) => number;
}

/**
 * Generates an accurate procedural Mars heightmap featuring:
 * - Northern Lowlands / Southern Highlands crustal dichotomy
 * - Tharsis Bulge, Olympus Mons, Ascraeus/Pavonis/Arsia Montes, Alba Patera
 * - Elysium volcanic rise
 * - Hellas, Argyre, Isidis impact basins
 * - Valles Marineris canyon rift & Kasei / Ares outflow channels (stored in Alpha for 2101 flood surge)
 * - Weighted crater distribution across ancient southern highlands
 */
export function buildMarsTerrainMaps(): MarsTerrainMaps {
  const elevationData = new Float32Array(TEX_W * TEX_H);

  // Positive landforms (volcanoes, domes, highlands)
  const rises: FeatureSpot[] = [
    // Tharsis broad bulge
    spotFromLatLon(-1, 252, 46, 0.34, 1.8),
    spotFromLatLon(14, 246, 26, 0.16, 2.0),
    // Olympus Mons
    spotFromLatLon(18.6, 226.2, 8.8, 0.56, 2.8, 0.14),
    // Tharsis Montes chain
    spotFromLatLon(11.9, 255.9, 5.2, 0.34, 2.8, 0.08),
    spotFromLatLon(1.5, 247.0, 5.0, 0.32, 2.8, 0.07),
    spotFromLatLon(-8.3, 239.9, 5.8, 0.34, 2.8, 0.09),
    // Alba Patera
    spotFromLatLon(40.5, 250.4, 14.0, 0.22, 2.1, 0.04),
    // Elysium Rise & Mons
    spotFromLatLon(24.5, 147.2, 18.0, 0.25, 2.0),
    spotFromLatLon(25.0, 147.2, 5.2, 0.31, 2.9, 0.06),
    // Syrtis Major dark basalt plateau
    spotFromLatLon(8.4, 69.5, 14.0, 0.18, 2.0),
    // Highlands south of Valles Marineris / Thaumasia
    spotFromLatLon(-24, 272, 22, 0.18, 1.9),
    // Arabia Terra bulge
    spotFromLatLon(20, 30, 28, 0.16, 2.0),
    // Tempe Terra
    spotFromLatLon(39, 290, 15, 0.18, 2.2),
  ];

  // Major impact basins (depressions with raised rim)
  const basins: FeatureSpot[] = [
    spotFromLatLon(-42.4, 70.5, 20.5, -0.56, 2.4), // Hellas Planitia
    spotFromLatLon(-49.7, 316.0, 10.5, -0.34, 2.6), // Argyre Planitia
    spotFromLatLon(12.9, 87.0, 11.5, -0.24, 2.4), // Isidis Planitia
    spotFromLatLon(46.0, 116.0, 26.0, -0.22, 2.0), // Utopia Planitia
    spotFromLatLon(48.0, 338.0, 24.0, -0.23, 2.0), // Acidalia Planitia
    spotFromLatLon(21.0, 320.0, 15.0, -0.18, 2.1), // Chryse Planitia
    spotFromLatLon(26.0, 198.0, 22.0, -0.20, 1.9), // Amazonis Planitia
  ];

  // Procedural crater field biased to southern highlands
  const rand = mulberry32(202607);
  const craters: FeatureSpot[] = [];
  for (let i = 0; i < 210; i++) {
    const lon = rand() * 360;
    const u = rand();
    const lat = u < 0.72 ? -72 + rand() * 92 : 10 + rand() * 58;
    const radDeg = 0.8 + Math.pow(rand(), 2.8) * 4.8;
    const depth = -0.025 - (radDeg / 5.5) * 0.085;
    craters.push(spotFromLatLon(lat, lon, radDeg, depth, 2.0));
  }

  // Precompute longitude trig tables once (avoids 524k sin/cos calls per pass)
  const lonArr = new Float32Array(TEX_W);
  const cosThetaArr = new Float32Array(TEX_W);
  const sinThetaArr = new Float32Array(TEX_W);
  const dichLonTerm = new Float32Array(TEX_W);
  for (let px = 0; px < TEX_W; px++) {
    const lon = (px / (TEX_W - 1)) * 360;
    const theta = THREE.MathUtils.degToRad(lon);
    lonArr[px] = lon;
    cosThetaArr[px] = Math.cos(theta);
    sinThetaArr[px] = Math.sin(theta);
    dichLonTerm[px] =
      0.16 * Math.sin(THREE.MathUtils.degToRad(lon - 18)) +
      0.09 * Math.cos(THREE.MathUtils.degToRad(lon * 2 + 40));
  }

  // Precompute dark basaltic region unit vectors once outside the pixel loop
  const syrtisVec = latLonToVec3(8.4, 69.5, 1);
  const acidaliaVec = latLonToVec3(45, 336, 1);
  const erythVec = latLonToVec3(-25, 326, 1);
  const cosSyrtis = Math.cos(0.35);
  const cosAcidalia = Math.cos(0.45);
  const cosEryth = Math.cos(0.42);

  const heightBytes = new Uint8Array(TEX_W * TEX_H * 4);

  for (let py = 0; py < TEX_H; py++) {
    const v = py / (TEX_H - 1);
    const lat = 90 - v * 180;
    const phi = THREE.MathUtils.degToRad(90 - lat);
    const sinPhi = Math.sin(phi);
    const ny = Math.cos(phi);
    const absLat = Math.abs(lat);
    const polarDome = absLat > 78 ? ((absLat - 78) / 12) * 0.055 : 0;

    for (let px = 0; px < TEX_W; px++) {
      const lon = lonArr[px];
      const nx = -sinPhi * cosThetaArr[px];
      const nz = sinPhi * sinThetaArr[px];

      // Seamless multi-scale noise in 3D sphere coords
      const fbmBroad = fbm3(nx * 2.1 + 3.1, ny * 2.1 - 1.4, nz * 2.1 + 0.7, 4) - 0.5;
      const fbmDetail = fbm3(nx * 7.8 + 1.9, ny * 7.8 + 4.3, nz * 7.8 - 2.2, 4) - 0.5;
      const fbmFine = fbm3(nx * 20.0 - 2.1, ny * 20.0 + 0.5, nz * 20.0 + 3.7, 2) - 0.5;

      // Hemispheric crustal dichotomy
      const dichotomyShift = dichLonTerm[px] + fbmBroad * 0.22;
      const dich = Math.tanh((-ny + dichotomyShift) * 3.1);
      let h = 0.44 + dich * 0.19 + fbmBroad * 0.21 + fbmDetail * 0.085 + fbmFine * 0.025;

      // Positive landforms (fast dot-product reject before Math.acos)
      for (let i = 0; i < rises.length; i++) {
        const s = rises[i];
        const dot = nx * s.x + ny * s.y + nz * s.z;
        if (dot <= s.cosRadius) continue;
        const d = Math.acos(dot > 1 ? 1 : dot);
        const t = 1 - d / s.radius;
        h += s.height * Math.pow(t, s.sharpness);
        if (s.caldera && d < s.radius * 0.16) {
          const ct = 1 - d / (s.radius * 0.16);
          h -= s.caldera * ct * ct;
        }
      }

      // Impact basins with subtle raised ejecta rims
      for (let i = 0; i < basins.length; i++) {
        const b = basins[i];
        const dot = nx * b.x + ny * b.y + nz * b.z;
        if (dot <= b.cosOuterRadius) continue;
        const d = Math.acos(dot > 1 ? 1 : dot);
        if (d < b.radius) {
          const t = 1 - d / b.radius;
          h += b.height * Math.pow(t, b.sharpness);
        } else {
          const rt = (d - b.radius) / (b.radius * 0.25);
          h += Math.abs(b.height) * 0.13 * Math.sin(rt * Math.PI);
        }
      }

      let floodCh = 0;

      // Valles Marineris giant rift canyon (lon 260..324, lat ~ -13.5..-6)
      if (lon > 256 && lon < 332 && lat > -24 && lat < 4) {
        const lonT = (lon - 258) / 70;
        if (lonT >= 0 && lonT <= 1) {
          const canyonCenterLat =
            -7.0 - lonT * 9.5 + Math.sin(lonT * Math.PI * 3.0) * 1.9 + fbmDetail * 3.2;
          const distLat = Math.abs(lat - canyonCenterLat);
          const halfWidth = 1.4 + Math.sin(lonT * Math.PI) * 3.6 + Math.abs(fbmBroad) * 2.0;
          if (distLat < halfWidth) {
            const ct = 1 - distLat / halfWidth;
            const endFade = Math.sin(lonT * Math.PI);
            h -= 0.37 * Math.pow(ct, 1.15) * (0.4 + 0.6 * endFade);
            // Eastern Marineris outflows surge during 2101 floods
            if (lonT > 0.55) {
              floodCh = Math.max(floodCh, ct * ((lonT - 0.55) / 0.45) * 0.85);
            }
          }
          // Parallel Coprates/Candor chasmata branch
          const branchLat = canyonCenterLat + 4.4;
          const distB = Math.abs(lat - branchLat);
          if (lonT > 0.22 && lonT < 0.72 && distB < 1.8) {
            const bt = 1 - distB / 1.8;
            h -= 0.22 * bt;
          }
        }
      }

      // Kasei Vallis & Ares Vallis outflow channels connecting Marineris -> Chryse -> Borealis
      if (lon > 275 && lon < 345 && lat > -12 && lat < 34) {
        const channelLat = -12 + ((lon - 290) / 34) * 38;
        const distCh = Math.abs(lat - channelLat + fbmDetail * 4.5);
        if (lon > 286 && lon < 326 && distCh < 3.8) {
          const kaseiT = 1 - distCh / 3.8;
          h -= 0.14 * kaseiT;
          floodCh = Math.max(floodCh, kaseiT);
        }
        // Ares Vallis curve into Underhill/Chryse
        const aresLon = 335 - (lat + 5) * 0.85;
        const distAres = Math.abs(lon - aresLon + fbmDetail * 5.0);
        if (lat > -4 && lat < 28 && distAres < 3.4) {
          const aresT = 1 - distAres / 3.4;
          h -= 0.14 * aresT;
          floodCh = Math.max(floodCh, aresT);
        }
      }

      // Dao / Harmakhis outflow channels pouring into eastern Hellas during 2101 floods
      if (lon > 78 && lon < 102 && lat > -44 && lat < -26) {
        const daoLat = -42 + ((lon - 78) / 22) * 14;
        const distDao = Math.abs(lat - daoLat + fbmDetail * 3.0);
        if (distDao < 2.6) {
          const daoT = 1 - distDao / 2.6;
          h -= 0.08 * daoT;
          floodCh = Math.max(floodCh, daoT * 0.9);
        }
      }

      // Procedural impact craters (fast dot-product reject skips >99% of checks)
      for (let i = 0; i < craters.length; i++) {
        const c = craters[i];
        const dot = nx * c.x + ny * c.y + nz * c.z;
        if (dot <= c.cosOuterRadius) continue;
        const d = Math.acos(dot > 1 ? 1 : dot);
        if (d < c.radius) {
          const t = d / c.radius;
          h += c.height * (1 - t * t);
        } else {
          const rt = (d - c.radius) / (c.radius * 0.25);
          h += Math.abs(c.height) * 0.22 * Math.sin(rt * Math.PI);
        }
      }

      h = Math.max(0.0, Math.min(1.0, h + polarDome));
      const flatIdx = py * TEX_W + px;
      elevationData[flatIdx] = h;

      // Pack RGBA height/biome-aux texture in the same pass:
      // R = elevation, G = basaltic albedo darkness, B = roughness noise, A = outflow flood channel mask
      const nAlbedo = fbm3(nx * 4.5 + 7.2, ny * 4.5 - 2.3, nz * 4.5 + 1.1, 4);
      const dSyrtis = nx * syrtisVec.x + ny * syrtisVec.y + nz * syrtisVec.z;
      const syrtis =
        dSyrtis > cosSyrtis ? 1 - Math.acos(dSyrtis > 1 ? 1 : dSyrtis) / 0.35 : 0;
      const dAcidalia = nx * acidaliaVec.x + ny * acidaliaVec.y + nz * acidaliaVec.z;
      const acidalia =
        dAcidalia > cosAcidalia ? 1 - Math.acos(dAcidalia > 1 ? 1 : dAcidalia) / 0.45 : 0;
      const dEryth = nx * erythVec.x + ny * erythVec.y + nz * erythVec.z;
      const eryth =
        dEryth > cosEryth ? 1 - Math.acos(dEryth > 1 ? 1 : dEryth) / 0.42 : 0;

      const mareDark = Math.min(1, nAlbedo * 0.58 + syrtis * 0.48 + acidalia * 0.42 + eryth * 0.35);
      const detail = fbm3(nx * 24.0, ny * 24.0, nz * 24.0, 2);

      const idx = flatIdx * 4;
      heightBytes[idx] = Math.round(h * 255);
      heightBytes[idx + 1] = Math.round(mareDark * 255);
      heightBytes[idx + 2] = Math.round(detail * 255);
      heightBytes[idx + 3] = Math.round(Math.min(1, floodCh) * 255);
    }
  }

  // Build tangent-space normal map from elevation gradients
  const normalBytes = new Uint8Array(TEX_W * TEX_H * 4);
  const strength = 10.5;
  for (let py = 0; py < TEX_H; py++) {
    const pyUp = Math.max(0, py - 1);
    const pyDn = Math.min(TEX_H - 1, py + 1);
    for (let px = 0; px < TEX_W; px++) {
      const pxL = (px - 1 + TEX_W) % TEX_W;
      const pxR = (px + 1) % TEX_W;
      const dX = (elevationData[py * TEX_W + pxR] - elevationData[py * TEX_W + pxL]) * strength;
      const dY = (elevationData[pyDn * TEX_W + px] - elevationData[pyUp * TEX_W + px]) * strength;
      const len = Math.sqrt(dX * dX + dY * dY + 1);
      const idx = (py * TEX_W + px) * 4;
      normalBytes[idx] = Math.round(((-dX / len) * 0.5 + 0.5) * 255);
      normalBytes[idx + 1] = Math.round(((dY / len) * 0.5 + 0.5) * 255);
      normalBytes[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      normalBytes[idx + 3] = 255;
    }
  }

  const heightTex = new THREE.DataTexture(heightBytes, TEX_W, TEX_H, THREE.RGBAFormat);
  heightTex.wrapS = THREE.RepeatWrapping;
  heightTex.wrapT = THREE.ClampToEdgeWrapping;
  heightTex.minFilter = THREE.LinearFilter;
  heightTex.magFilter = THREE.LinearFilter;
  heightTex.generateMipmaps = false;
  heightTex.needsUpdate = true;

  const normalTex = new THREE.DataTexture(normalBytes, TEX_W, TEX_H, THREE.RGBAFormat);
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.ClampToEdgeWrapping;
  normalTex.minFilter = THREE.LinearFilter;
  normalTex.magFilter = THREE.LinearFilter;
  normalTex.generateMipmaps = false;
  normalTex.needsUpdate = true;

  const sampleElevation = (latDeg: number, lonDeg: number): number => {
    const normLon = ((lonDeg % 360) + 360) % 360;
    const u = normLon / 360;
    const v = (90 - Math.max(-90, Math.min(90, latDeg))) / 180;
    const px = Math.min(TEX_W - 1, Math.floor(u * (TEX_W - 1)));
    const py = Math.min(TEX_H - 1, Math.floor(v * (TEX_H - 1)));
    return elevationData[py * TEX_W + px];
  };

  return {
    elevationData,
    width: TEX_W,
    height: TEX_H,
    heightTex,
    normalTex,
    sampleElevation,
  };
}

/**
 * Custom GLSL Mars terraforming surface shader:
 * - Natural mode: oceans, lichen -> tundra -> forests, polar ice, 2101 flood torrents,
 *   night-side city lights, 2061–2094 equatorial cable scar, soletta warmth
 * - Elevation mode: MOLA hypsometric relief + contour bands + active shoreline
 * - Temperature mode: latitude/altitude/soletta thermal field + 0°C freezing isotherm
 * - Water & Biosphere mode: high-contrast bathymetry, flood channels & vegetation map
 * - Lighting modes: Terminator (realistic sun), Daylight (even inspection), Night Lights
 */
export function createMarsSurfaceMaterial(maps: MarsTerrainMaps): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uHeightMap: { value: maps.heightTex },
      uNormalMap: { value: maps.normalTex },
      uSunDir: { value: new THREE.Vector3(1, 0.32, 0.72).normalize() },
      uSeaLevel: { value: 0.0 },
      uBioLevel: { value: 0.0 },
      uIceMelt: { value: 0.0 },
      uAtmoLevel: { value: 0.0 },
      uCityGlow: { value: 0.0 },
      uCableScar: { value: 0.0 },
      uSolettaIntensity: { value: 0.0 },
      uFloodSurge: { value: 0.0 },
      uMeanTempC: { value: -63.0 },
      uViewMode: { value: 0.0 }, // 0=natural, 1=elevation, 2=temperature, 3=water
      uLightingMode: { value: 0.0 }, // 0=terminator, 1=daylight, 2=night
      uTime: { value: 0.0 },
      uDispScale: { value: 0.055 },
    },
    vertexShader: /* glsl */ `
      uniform sampler2D uHeightMap;
      uniform float uDispScale;
      uniform float uSeaLevel;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vElev;

      void main() {
        vec2 mapUv = vec2(uv.x, 1.0 - uv.y);
        float elev = texture2D(uHeightMap, mapUv).r;
        vElev = elev;
        vUv = mapUv;

        // Clamp ocean height smoothly so water surface reads flat while peaks protrude
        float waterH = mix(0.05, 0.435, uSeaLevel);
        float dispElev = max(elev, waterH);
        vec3 displaced = position + normal * (dispElev - 0.4) * uDispScale;

        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uHeightMap;
      uniform sampler2D uNormalMap;
      uniform vec3 uSunDir;
      uniform float uSeaLevel;
      uniform float uBioLevel;
      uniform float uIceMelt;
      uniform float uAtmoLevel;
      uniform float uCityGlow;
      uniform float uCableScar;
      uniform float uSolettaIntensity;
      uniform float uFloodSurge;
      uniform float uMeanTempC;
      uniform float uViewMode;
      uniform float uLightingMode;
      uniform float uTime;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vElev;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      void main() {
        vec4 data = texture2D(uHeightMap, vUv);
        float elev = data.r;
        float mare = data.g;
        float micro = data.b;
        float floodChannel = data.a;

        // Tangent-space perturbed normal for crisp crater/ridge shading
        vec3 nBase = normalize(vWorldNormal);
        vec3 up = abs(nBase.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 tangent = normalize(cross(up, nBase));
        vec3 bitangent = cross(nBase, tangent);
        vec3 nMap = texture2D(uNormalMap, vUv).rgb * 2.0 - 1.0;
        vec3 surfNormal = normalize(nBase + tangent * nMap.x * 1.15 + bitangent * nMap.y * 1.15);

        // Water level threshold (rises from deep Hellas/Borealis floor up to Great Escarpment)
        float seaLevel = mix(0.04, 0.445, uSeaLevel);
        float waterDepth = seaLevel - elev;
        bool isWater = (uSeaLevel > 0.005) && (waterDepth > 0.0);

        // Latitude from UV (0 = North Pole, 1 = South Pole)
        float absLat = abs(vUv.y - 0.5) * 2.0;

        // Polar ice mask
        float polarNoise = (micro - 0.5) * 0.08 + (mare - 0.5) * 0.05;
        float polarThreshold = mix(0.84, 0.925, uIceMelt);
        float polarMask = smoothstep(polarThreshold - 0.05, polarThreshold + 0.02, absLat + polarNoise);
        float alpineSnow = smoothstep(0.79, 0.89, elev) * smoothstep(0.15, 0.85, uAtmoLevel);
        float iceMask = clamp(polarMask + alpineSnow * 0.65, 0.0, 1.0);

        // Terraformed biosphere potential
        float coastProximity = 1.0 - smoothstep(0.0, 0.13, max(0.0, elev - seaLevel));
        float tempZone = 1.0 - smoothstep(0.55, 0.88, absLat);
        float altZone = 1.0 - smoothstep(0.50, 0.75, elev);
        float bioPotential = clamp((0.35 + coastProximity * 0.65) * tempZone * altZone, 0.0, 1.0);
        float bioGrow = smoothstep(0.08, 0.82, uBioLevel * (0.5 + bioPotential * 1.15) - (micro - 0.5) * 0.12);

        // 2101 Great Aquifer Flood surge along Kasei, Ares & Hellas outflow channels
        float floodMask = smoothstep(0.05, 0.55, floodChannel) * uFloodSurge;
        float floodWave = 0.55 + 0.45 * sin(vUv.y * 220.0 - uTime * 3.8 + micro * 12.0);

        // Natural regolith & terraforming albedo
        vec3 rustHigh = vec3(0.76, 0.41, 0.25);
        vec3 rustMid = vec3(0.58, 0.27, 0.16);
        vec3 basaltDark = vec3(0.29, 0.16, 0.12);
        vec3 peakOchre = vec3(0.68, 0.47, 0.36);

        vec3 dryCol = mix(rustMid, rustHigh, smoothstep(0.32, 0.72, elev));
        dryCol = mix(dryCol, basaltDark, smoothstep(0.45, 0.85, mare) * 0.68);
        dryCol = mix(dryCol, peakOchre, smoothstep(0.70, 0.92, elev));
        dryCol *= (0.86 + 0.26 * micro);

        vec3 lichenCol = vec3(0.31, 0.36, 0.20);
        vec3 tundraCol = vec3(0.24, 0.39, 0.23);
        vec3 forestCol = vec3(0.11, 0.26, 0.14);
        vec3 sandCol = vec3(0.62, 0.51, 0.37);

        vec3 landCol = mix(dryCol, lichenCol, clamp(bioGrow * 0.9, 0.0, 1.0));
        landCol = mix(landCol, tundraCol, smoothstep(0.28, 0.68, bioGrow) * 0.92);
        landCol = mix(landCol, forestCol, smoothstep(0.58, 0.95, bioGrow) * coastProximity * 0.95);

        if (uSeaLevel > 0.02) {
          float beach = (1.0 - smoothstep(0.0, 0.015, max(0.0, elev - seaLevel)));
          landCol = mix(landCol, sandCol * (0.85 + 0.2 * micro), beach * 0.72 * smoothstep(0.02, 0.15, uSeaLevel));
        }

        // Apply surging floodwaters on dry outflow channels around 2101
        if (floodMask > 0.01 && !isWater) {
          vec3 torrentCol = mix(vec3(0.15, 0.49, 0.64), vec3(0.78, 0.92, 0.98), floodWave * 0.68);
          landCol = mix(landCol, torrentCol, floodMask * 0.86);
        }

        vec3 iceCol = vec3(0.90, 0.93, 0.96);
        landCol = mix(landCol, iceCol, iceMask);

        // First Revolution Equatorial Cable Scar (2061 - 2094)
        float scarGlow = 0.0;
        if (uCableScar > 0.01) {
          float eqDist = abs(vUv.y - 0.493);
          float scarLine = (1.0 - smoothstep(0.0, 0.0055, eqDist));
          float shimmer = 0.65 + 0.35 * sin(vUv.x * 160.0 + uTime * 2.0);
          scarGlow = scarLine * uCableScar * shimmer;
          landCol = mix(landCol, vec3(0.95, 0.42, 0.18), scarGlow * 0.85);
        }

        vec3 finalAlbedo = landCol;
        vec3 finalNormal = surfNormal;
        float specStrength = (floodMask > 0.1 && !isWater) ? 0.38 : 0.04;
        float specPower = (floodMask > 0.1 && !isWater) ? 32.0 : 18.0;

        if (isWater) {
          float depthT = clamp(waterDepth / 0.18, 0.0, 1.0);
          vec3 shallowCol = vec3(0.11, 0.43, 0.52);
          vec3 midCol = vec3(0.05, 0.24, 0.41);
          vec3 deepCol = vec3(0.02, 0.10, 0.23);
          vec3 waterCol = mix(shallowCol, midCol, smoothstep(0.0, 0.45, depthT));
          waterCol = mix(waterCol, deepCol, smoothstep(0.42, 1.0, depthT));

          float seaIce = smoothstep(polarThreshold - 0.02, polarThreshold + 0.05, absLat + polarNoise * 0.5);
          waterCol = mix(waterCol, vec3(0.76, 0.85, 0.91), seaIce * 0.85);

          float foam = (1.0 - smoothstep(0.0, 0.006, waterDepth)) * (0.5 + 0.5 * sin(uTime * 1.4 + vUv.x * 400.0));
          waterCol = mix(waterCol, vec3(0.75, 0.88, 0.92), foam * 0.32 * (1.0 - seaIce));

          finalAlbedo = waterCol;
          finalNormal = mix(nBase, surfNormal, 0.08 + seaIce * 0.3);
          specStrength = mix(0.62, 0.15, seaIce);
          specPower = 48.0;
        }

        // ---- DATA OVERLAY MODES ----
        if (uViewMode > 0.5 && uViewMode < 1.5) {
          // Mode 1: MOLA Hypsometric Elevation
          vec3 c0 = vec3(0.07, 0.12, 0.38);
          vec3 c1 = vec3(0.12, 0.46, 0.68);
          vec3 c2 = vec3(0.24, 0.66, 0.46);
          vec3 c3 = vec3(0.86, 0.74, 0.32);
          vec3 c4 = vec3(0.82, 0.34, 0.18);
          vec3 c5 = vec3(0.95, 0.92, 0.90);
          vec3 hypso = mix(c0, c1, smoothstep(0.05, 0.28, elev));
          hypso = mix(hypso, c2, smoothstep(0.28, 0.48, elev));
          hypso = mix(hypso, c3, smoothstep(0.48, 0.66, elev));
          hypso = mix(hypso, c4, smoothstep(0.66, 0.84, elev));
          hypso = mix(hypso, c5, smoothstep(0.84, 0.98, elev));
          float contour = 1.0 - smoothstep(0.0, 0.045, abs(fract(elev * 18.0) - 0.5));
          hypso = mix(hypso, hypso * 0.72, contour * 0.45);
          if (uSeaLevel > 0.02) {
            float shore = 1.0 - smoothstep(0.0, 0.008, abs(elev - seaLevel));
            hypso = mix(hypso, vec3(0.90, 0.98, 1.0), shore * 0.85);
          }
          finalAlbedo = hypso;
          finalNormal = surfNormal;
          specStrength = 0.08;
          specPower = 18.0;
        } else if (uViewMode >= 1.5 && uViewMode < 2.5) {
          // Mode 2: Surface Temperature Map (°C)
          float localTemp = uMeanTempC
            + 24.0 * (1.0 - absLat * 1.45)
            - (elev - 0.42) * 34.0
            + uSolettaIntensity * smoothstep(0.62, 0.95, absLat) * 14.0;
          float tNorm = clamp((localTemp + 85.0) / 110.0, 0.0, 1.0);
          vec3 t0 = vec3(0.11, 0.10, 0.36); // -85°C
          vec3 t1 = vec3(0.14, 0.34, 0.68); // -45°C
          vec3 t2 = vec3(0.16, 0.66, 0.72); // -15°C
          vec3 t3 = vec3(0.32, 0.76, 0.42); // 0°C
          vec3 t4 = vec3(0.92, 0.68, 0.24); // +12°C
          vec3 t5 = vec3(0.86, 0.26, 0.18); // +25°C
          vec3 therm = mix(t0, t1, smoothstep(0.0, 0.32, tNorm));
          therm = mix(therm, t2, smoothstep(0.32, 0.60, tNorm));
          therm = mix(therm, t3, smoothstep(0.60, 0.77, tNorm));
          therm = mix(therm, t4, smoothstep(0.77, 0.90, tNorm));
          therm = mix(therm, t5, smoothstep(0.90, 1.0, tNorm));
          // Highlight the 0°C freezing isotherm cleanly
          float freezeLine = 1.0 - smoothstep(0.0, 1.4, abs(localTemp));
          therm = mix(therm, vec3(0.94, 0.98, 1.0), freezeLine * 0.78);
          finalAlbedo = therm;
          finalNormal = mix(nBase, surfNormal, 0.55);
          specStrength = 0.06;
          specPower = 16.0;
        } else if (uViewMode >= 2.5) {
          // Mode 3: Water Bathymetry & Biosphere Focus
          if (!isWater) {
            vec3 slate = vec3(0.13, 0.15, 0.19) * (0.72 + 0.55 * elev);
            vec3 bioVis = mix(vec3(0.28, 0.56, 0.30), vec3(0.16, 0.76, 0.42), smoothstep(0.35, 0.9, bioGrow));
            vec3 mapped = mix(slate, bioVis, clamp(bioGrow * 0.95, 0.0, 1.0));
            if (floodMask > 0.01) {
              vec3 floodBright = mix(vec3(0.20, 0.72, 0.92), vec3(0.84, 0.97, 1.0), floodWave * 0.7);
              mapped = mix(mapped, floodBright, floodMask * 0.92);
            }
            mapped = mix(mapped, vec3(0.78, 0.86, 0.92), iceMask * 0.55);
            finalAlbedo = mapped;
            finalNormal = surfNormal;
            specStrength = floodMask > 0.1 ? 0.4 : 0.05;
          } else {
            float depthT = clamp(waterDepth / 0.18, 0.0, 1.0);
            vec3 wCol = mix(vec3(0.20, 0.74, 0.84), vec3(0.06, 0.34, 0.62), smoothstep(0.0, 0.5, depthT));
            wCol = mix(wCol, vec3(0.02, 0.12, 0.34), smoothstep(0.45, 1.0, depthT));
            finalAlbedo = wCol;
            finalNormal = nBase;
            specStrength = 0.45;
            specPower = 36.0;
          }
        }

        // ---- LIGHTING ----
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndl = dot(finalNormal, uSunDir);
        float geoNdl = dot(nBase, uSunDir);
        float diffuse = max(ndl, 0.0);

        vec3 color;
        float nightFactor = 0.0;

        if (uLightingMode > 0.5 && uLightingMode < 1.5) {
          // Daylight Inspection Mode: soft camera-aligned fill, no dark shadow side
          vec3 inspectDir = normalize(viewDir + vec3(0.18, 0.24, 0.12));
          float hillShade = 0.64 + 0.46 * max(dot(finalNormal, inspectDir), 0.0);
          vec3 halfInspect = normalize(inspectDir + viewDir);
          float specDay = pow(max(dot(finalNormal, halfInspect), 0.0), specPower) * specStrength * 0.45;
          float fresnel = pow(1.0 - max(dot(viewDir, nBase), 0.0), 3.4);
          vec3 limbCol = mix(vec3(0.84, 0.44, 0.24), vec3(0.36, 0.66, 0.96), uAtmoLevel);
          color = finalAlbedo * hillShade + vec3(0.92, 0.96, 1.0) * specDay;
          color += limbCol * fresnel * (0.10 + 0.18 * uAtmoLevel);
          nightFactor = 0.0;
        } else if (uLightingMode >= 1.5) {
          // Night Lights Mode: twilight surface so cities, moholes & cable scar shine globally
          float subtleRelief = 0.16 + 0.12 * max(dot(finalNormal, viewDir), 0.0);
          float fresnel = pow(1.0 - max(dot(viewDir, nBase), 0.0), 3.2);
          vec3 limbCol = mix(vec3(0.75, 0.38, 0.22), vec3(0.28, 0.56, 0.92), uAtmoLevel);
          color = finalAlbedo * subtleRelief + limbCol * fresnel * (0.18 + 0.28 * uAtmoLevel);
          color += vec3(1.0, 0.44, 0.18) * scarGlow * 0.85;
          nightFactor = 1.0;
        } else {
          // Terminator Mode (Default): physically-motivated directional sun
          vec3 terminatorTint = mix(vec3(0.95, 0.48, 0.26), vec3(0.46, 0.68, 0.95), uAtmoLevel);
          float twilight = smoothstep(-0.14, 0.20, geoNdl) * (1.0 - smoothstep(0.0, 0.28, geoNdl));
          vec3 ambientCol = mix(vec3(0.05, 0.04, 0.045), vec3(0.055, 0.075, 0.11), uAtmoLevel);
          vec3 sunColor = vec3(1.06, 0.99, 0.92) + vec3(0.10, 0.08, 0.03) * uSolettaIntensity;

          vec3 halfVec = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(finalNormal, halfVec), 0.0), specPower) * specStrength * smoothstep(-0.02, 0.25, geoNdl);

          float fresnel = pow(1.0 - max(dot(viewDir, nBase), 0.0), 3.4);
          vec3 limbCol = mix(vec3(0.84, 0.44, 0.24), vec3(0.36, 0.66, 0.96), uAtmoLevel);

          color = finalAlbedo * (ambientCol + sunColor * diffuse * 1.12);
          color += terminatorTint * twilight * 0.14 * finalAlbedo;
          color += vec3(0.92, 0.96, 1.0) * spec;
          color += limbCol * fresnel * (0.14 + 0.24 * uAtmoLevel) * smoothstep(-0.35, 0.35, geoNdl);
          color += vec3(1.0, 0.44, 0.18) * scarGlow * 0.45 * smoothstep(0.15, -0.2, geoNdl);
          nightFactor = smoothstep(0.08, -0.22, geoNdl);
        }

        // Subtle polar warmth glint when soletta is active (natural/night modes)
        if (uViewMode < 0.5 && uSolettaIntensity > 0.05 && absLat > 0.72) {
          float poleBoost = smoothstep(0.72, 0.96, absLat) * uSolettaIntensity * 0.12;
          color += vec3(1.0, 0.88, 0.56) * poleBoost;
        }

        // Night-side city lights (never underwater)
        if (!isWater && uCityGlow > 0.02 && nightFactor > 0.01) {
          vec2 grid = vUv * vec2(260.0, 130.0);
          float cell = hash21(floor(grid));
          float sub = length(fract(grid) - 0.5);
          float cluster = smoothstep(0.55, 0.92, mare * 0.5 + coastProximity * 0.55 + tempZone * 0.35);
          float spark = step(0.935 - uCityGlow * 0.085, cell) * (1.0 - smoothstep(0.08, 0.34, sub));
          float boost = uLightingMode >= 1.5 ? 1.65 : 1.35;
          color += vec3(1.0, 0.74, 0.38) * spark * cluster * nightFactor * uCityGlow * boost;
        }

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

/** Procedural wispy cloud / dust storm shell shifting with terraforming progress */
export function createCloudMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(1, 0.32, 0.72).normalize() },
      uCloudLevel: { value: 0.0 },
      uDustLevel: { value: 1.0 },
      uViewMode: { value: 0.0 },
      uLightingMode: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vNormalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vNormalPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uCloudLevel;
      uniform float uDustLevel;
      uniform float uViewMode;
      uniform float uLightingMode;
      uniform float uTime;
      varying vec3 vNormalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.1 + vec3(1.7, 9.2, 4.1);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        // Keep data overlay modes crisp by suppressing heavy cloud cover
        float modeFade = uViewMode > 0.5 ? 0.16 : 1.0;

        vec3 p = vNormalPos * 3.4;
        float drift = uTime * 0.018;
        p.x += drift;
        p.z -= drift * 0.6;
        float w = fbm(p * 1.4);
        float c = fbm(p + vec3(w * 1.4, -w * 0.8, w * 0.5));

        float geoNdl = dot(normalize(vWorldNormal), uSunDir);
        float day = uLightingMode > 0.5 && uLightingMode < 1.5
          ? 0.92
          : uLightingMode >= 1.5
          ? 0.18
          : smoothstep(-0.22, 0.35, geoNdl);

        float dust = smoothstep(0.56, 0.86, c) * uDustLevel * 0.22;
        vec3 dustCol = vec3(0.84, 0.54, 0.34);

        float cloud = smoothstep(0.54 - uCloudLevel * 0.14, 0.84, c) * uCloudLevel * 0.58;
        vec3 cloudCol = vec3(0.95, 0.97, 1.0);

        float alpha = clamp(dust + cloud, 0.0, 0.66) * (0.28 + 0.72 * day) * modeFade;
        vec3 col = mix(dustCol, cloudCol, clamp(cloud / (dust + cloud + 0.001), 0.0, 1.0));
        col *= (0.28 + 0.78 * day);

        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Atmospheric Fresnel glow halo shifting smoothly from burnt amber to azure blue */
export function createAtmosphereMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(1, 0.32, 0.72).normalize() },
      uAtmoLevel: { value: 0.0 },
      uLightingMode: { value: 0.0 },
    },
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uAtmoLevel;
      uniform float uLightingMode;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float rim = clamp(0.62 - dot(vWorldNormal, viewDir), 0.0, 1.0);
        float glow = pow(rim, 3.6);
        float sunSide = uLightingMode > 0.5 && uLightingMode < 1.5
          ? 0.92
          : uLightingMode >= 1.5
          ? 0.45
          : smoothstep(-0.4, 0.65, dot(-vWorldNormal, uSunDir));
        vec3 redSky = vec3(0.84, 0.42, 0.24);
        vec3 greenSky = vec3(0.56, 0.70, 0.68);
        vec3 blueSky = vec3(0.32, 0.66, 0.98);
        vec3 col = mix(redSky, greenSky, smoothstep(0.0, 0.5, uAtmoLevel));
        col = mix(col, blueSky, smoothstep(0.45, 1.0, uAtmoLevel));
        float intensity = (0.34 + 0.58 * uAtmoLevel) * (0.25 + 0.75 * sunSide);
        gl_FragColor = vec4(col * intensity * glow * 1.45, glow * intensity);
      }
    `,
  });
}
