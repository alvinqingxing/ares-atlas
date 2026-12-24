/**
 * @license
 * SPDX-License-Identifier: MIT
 *
 * Composite multi-part procedural 3D models for Mars orbital infrastructure
 * and natural satellites: Phobos, Deimos, Clarke (1st Elevator), New Clarke
 * (2nd Elevator), the Soletta solar mirror, and 2061 fall debris halo.
 */

import * as THREE from 'three';

function createAsteroidGeometry(
  baseRadius: number,
  stretch: [number, number, number],
  seed: number,
  stickneyCrater = false
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(baseRadius, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const craterDir = new THREE.Vector3(0.85, 0.25, 0.45).normalize();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const nDir = v.clone().normalize();
    const lump =
      1.0 +
      0.16 * Math.sin(nDir.x * 3.8 + seed) * Math.cos(nDir.y * 4.1 - seed * 0.5) +
      0.09 * Math.sin(nDir.z * 7.2 + seed * 1.3) +
      0.05 * Math.cos((nDir.x + nDir.y + nDir.z) * 11.0 + seed);

    let r = baseRadius * lump;

    if (stickneyCrater) {
      const ang = Math.acos(Math.max(-1, Math.min(1, nDir.dot(craterDir))));
      if (ang < 0.65) {
        const t = 1 - ang / 0.65;
        r -= baseRadius * 0.34 * t * t;
      } else if (ang < 0.85) {
        const rimT = (ang - 0.65) / 0.2;
        r += baseRadius * 0.08 * Math.sin(rimT * Math.PI);
      }
    }

    v.copy(nDir).multiplyScalar(r);
    v.x *= stretch[0];
    v.y *= stretch[1];
    v.z *= stretch[2];
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Generate subtle cratered rocky CanvasTexture for moon surfaces */
function createRegolithTexture(baseHex: string, darkHex: string, seed: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 2 + Math.pow(rand(), 2) * 16;
    const grad = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    grad.addColorStop(0, darkHex);
    grad.addColorStop(0.75, 'rgba(180,165,155,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle horizontal groove streaks (Phobos signature texture)
  ctx.strokeStyle = 'rgba(20,16,14,0.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 28; i++) {
    ctx.beginPath();
    const y = rand() * size;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.3, y + (rand() - 0.5) * 14, size * 0.7, y + (rand() - 0.5) * 14, size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Build Phobos with Stickney crater + UNTA orbital garrison beacons */
export function buildPhobosModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'phobos';

  const tex = createRegolithTexture('#7E6E64', '#3D322D', 101);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.92,
    metalness: 0.04,
  });

  const body = new THREE.Mesh(
    createAsteroidGeometry(0.068, [1.26, 0.92, 1.04], 1.7, true),
    bodyMat
  );
  body.castShadow = false;
  body.receiveShadow = true;
  group.add(body);

  // Subtle metallic garrison ring/mast (UNTA outpost in Red Mars)
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xbac2cc,
    roughness: 0.32,
    metalness: 0.85,
  });
  const outpost = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.022, 8), metalMat);
  outpost.position.set(0.06, 0.032, 0.02);
  outpost.rotation.z = -0.6;
  group.add(outpost);

  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xe68452 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 8), beaconMat);
  beacon.position.set(0.072, 0.042, 0.022);
  group.add(beacon);

  // Subtle selection highlight ring
  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(0.115, 0.132, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  selectRing.name = 'selection-ring';
  selectRing.visible = false;
  group.add(selectRing);

  // Generous invisible touch/click proxy for mobile raycasting
  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.userData.markerId = 'phobos';
  group.add(hitProxy);

  return group;
}

/** Build Deimos (smaller, smoother outer moon + observatory dish) */
export function buildDeimosModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'deimos';

  const tex = createRegolithTexture('#8D8279', '#4D453F', 207);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.88,
    metalness: 0.05,
  });

  const body = new THREE.Mesh(
    createAsteroidGeometry(0.048, [1.2, 0.9, 0.98], 4.3, false),
    bodyMat
  );
  group.add(body);

  // Small transit observatory dome & solar vane
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xd0d6de,
    roughness: 0.28,
    metalness: 0.88,
  });
  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.01, 10, 1, true), steelMat);
  dish.position.set(0, 0.044, 0);
  dish.rotation.x = Math.PI;
  group.add(dish);

  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x2a4d78,
    roughness: 0.25,
    metalness: 0.72,
  });
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.003, 0.014), wingMat);
  wing.position.set(0.028, 0.041, 0);
  group.add(wing);

  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(0.088, 0.104, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  selectRing.name = 'selection-ring';
  selectRing.visible = false;
  group.add(selectRing);

  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.userData.markerId = 'deimos';
  group.add(hitProxy);

  return group;
}

export interface ElevatorBuild {
  group: THREE.Group;
  climbers: THREE.Mesh[];
  spinner: THREE.Group;
  anchorWorldLocal: THREE.Vector3; // local position of counterweight for label projection
}

/**
 * Build a composite Space Elevator anchored vertically at a planet surface direction.
 * variant = 1 (Clarke, Red Mars 2047–2061) or 2 (New Clarke, Green/Blue Mars 2082+)
 */
export function buildSpaceElevator(
  anchorDir: THREE.Vector3,
  marsRadius: number,
  variant: 1 | 2
): ElevatorBuild {
  const group = new THREE.Group();
  group.name = variant === 1 ? 'elevator-1' : 'elevator-2';

  // Orient local +Y straight along anchorDir (Pavonis Mons / Sheffield radial)
  const up = new THREE.Vector3(0, 1, 0);
  group.quaternion.setFromUnitVectors(up, anchorDir.clone().normalize());

  const height = variant === 1 ? 1.48 : 1.72;
  const startY = marsRadius + 0.025;
  const topY = startY + height;

  // Ground anchor tower (Sheffield / New Sheffield plinth)
  const concreteMat = new THREE.MeshStandardMaterial({
    color: variant === 1 ? 0x9b8e84 : 0xaeb6bf,
    roughness: 0.75,
    metalness: 0.2,
  });
  const baseTower = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.032, 0.045, 8), concreteMat);
  baseTower.position.y = startY + 0.01;
  group.add(baseTower);

  // Main tether ribbon / cable
  const cableMat = new THREE.MeshBasicMaterial({
    color: variant === 1 ? 0xe5a27a : 0xa7d3f0,
    transparent: true,
    opacity: variant === 1 ? 0.72 : 0.82,
  });
  const cableGeo = new THREE.CylinderGeometry(
    variant === 1 ? 0.004 : 0.0055,
    variant === 1 ? 0.003 : 0.004,
    height,
    6
  );
  const cable = new THREE.Mesh(cableGeo, cableMat);
  cable.position.y = startY + height / 2;
  group.add(cable);

  // Second parallel guide wire for New Clarke
  if (variant === 2) {
    const subCable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0022, 0.0022, height, 6),
      new THREE.MeshBasicMaterial({ color: 0x6ea8cc, transparent: true, opacity: 0.55 })
    );
    subCable.position.set(0.011, startY + height / 2, 0);
    group.add(subCable);
  }

  // Animated climber cars moving along tether
  const climberMat = new THREE.MeshStandardMaterial({
    color: variant === 1 ? 0xf2f0ec : 0xdfe9f3,
    roughness: 0.3,
    metalness: 0.78,
    emissive: variant === 1 ? 0xc85a32 : 0x4ca3d9,
    emissiveIntensity: 0.55,
  });
  const climbers: THREE.Mesh[] = [];
  const climberCount = variant === 1 ? 2 : 3;
  for (let i = 0; i < climberCount; i++) {
    const car = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.028, 0.016), climberMat);
    car.position.y = startY + ((i + 0.5) / climberCount) * height;
    group.add(car);
    climbers.push(car);
  }

  // Counterweight Asteroid & Habitat Ring (Clarke / New Clarke)
  const spinner = new THREE.Group();
  spinner.position.y = topY;
  group.add(spinner);

  const astMat = new THREE.MeshStandardMaterial({
    map: createRegolithTexture(variant === 1 ? '#57524E' : '#65696E', '#2A2724', variant * 55),
    roughness: 0.9,
    metalness: 0.12,
  });
  const asteroid = new THREE.Mesh(
    createAsteroidGeometry(variant === 1 ? 0.056 : 0.068, [1.18, 0.85, 1.05], variant * 3.1, false),
    astMat
  );
  spinner.add(asteroid);

  // Orbital docking torus ring & solar trusses
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.9,
  });
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(variant === 1 ? 0.088 : 0.118, variant === 1 ? 0.008 : 0.011, 8, 28),
    trussMat
  );
  ring.rotation.x = Math.PI / 2;
  spinner.add(ring);

  // Radiating solar wings
  const solarMat = new THREE.MeshStandardMaterial({
    color: variant === 1 ? 0x264166 : 0x2e648c,
    roughness: 0.2,
    metalness: 0.82,
    emissive: variant === 1 ? 0x10223a : 0x15344f,
    emissiveIntensity: 0.4,
  });
  for (let i = 0; i < (variant === 1 ? 2 : 4); i++) {
    const angle = (i * Math.PI * 2) / (variant === 1 ? 2 : 4);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.004, 0.026), solarMat);
    wing.position.set(Math.cos(angle) * 0.13, 0, Math.sin(angle) * 0.13);
    wing.rotation.y = -angle;
    spinner.add(wing);
  }

  // Selection highlight ring around the counterweight station
  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(variant === 1 ? 0.16 : 0.195, variant === 1 ? 0.178 : 0.214, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  selectRing.name = 'selection-ring';
  selectRing.position.y = topY;
  selectRing.visible = false;
  group.add(selectRing);

  // Full-length invisible tether tap cylinder so users can tap anywhere along the cable
  const cableHit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, height, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  cableHit.position.y = startY + height / 2;
  cableHit.userData.markerId = variant === 1 ? 'elevator-1' : 'elevator-2';
  group.add(cableHit);

  // Click/tap hit proxy on counterweight station
  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.y = topY;
  hitProxy.userData.markerId = variant === 1 ? 'elevator-1' : 'elevator-2';
  group.add(hitProxy);

  return {
    group,
    climbers,
    spinner,
    anchorWorldLocal: new THREE.Vector3(0, topY, 0),
  };
}

/**
 * Build the Soletta: iconic giant sunward orbital mirror ring reflecting warm
 * solar light toward Mars to sublimate ice and thicken the atmosphere.
 */
export function buildSolettaModel(): {
  group: THREE.Group;
  beamMat: THREE.MeshBasicMaterial;
  slatsGroup: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = 'soletta';

  // Articulated gold-silver reflector slats ring
  const slatsGroup = new THREE.Group();
  group.add(slatsGroup);

  const goldMirrorMat = new THREE.MeshStandardMaterial({
    color: 0xf4cf76,
    roughness: 0.14,
    metalness: 0.96,
    emissive: 0xdca13a,
    emissiveIntensity: 0.55,
    side: THREE.DoubleSide,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.3,
    metalness: 0.9,
  });

  // Outer structural tension torus
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.008, 8, 36), frameMat);
  slatsGroup.add(outerRing);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.006, 8, 24), frameMat);
  slatsGroup.add(innerRing);

  // 12 parabolic mirror petals around the central aperture
  const petalCount = 12;
  const petalGeo = new THREE.PlaneGeometry(0.11, 0.15);
  for (let i = 0; i < petalCount; i++) {
    const angle = (i / petalCount) * Math.PI * 2;
    const petal = new THREE.Mesh(petalGeo, goldMirrorMat);
    petal.position.set(Math.cos(angle) * 0.195, Math.sin(angle) * 0.195, 0);
    petal.rotation.z = angle + Math.PI / 2;
    petal.rotation.x = 0.2;
    slatsGroup.add(petal);

    // Structural spoke strut
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.27, 6), frameMat);
    spoke.position.set(Math.cos(angle) * 0.14, Math.sin(angle) * 0.14, -0.006);
    spoke.rotation.z = angle + Math.PI / 2;
    slatsGroup.add(spoke);
  }

  // Central gleaming focal emitter disk
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.012, 16),
    new THREE.MeshBasicMaterial({ color: 0xffe8a6 })
  );
  hub.rotation.x = Math.PI / 2;
  slatsGroup.add(hub);

  // Soft additive reflected light cone aimed along +Z toward Mars (group.lookAt(0,0,0) aligns +Z)
  const beamGeo = new THREE.ConeGeometry(0.68, 2.25, 24, 1, true);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, 1.12);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd782,
    transparent: true,
    opacity: 0.11,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  group.add(beam);

  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.345, 40),
    new THREE.MeshBasicMaterial({
      color: 0xffe8a6,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  selectRing.name = 'selection-ring';
  selectRing.visible = false;
  group.add(selectRing);

  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.userData.markerId = 'soletta';
  group.add(hitProxy);

  return { group, beamMat, slatsGroup };
}

/** Build a delicate equatorial ring of debris fragments visible around 2061 (Phobos fall) */
export function buildDebrisRing(): THREE.Points {
  const count = 420;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  let seed = 2061;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return sTo01(seed);
  };
  const sTo01 = (v: number) => v / 4294967296;

  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const rad = 1.18 + rand() * 0.62;
    const y = (rand() - 0.5) * 0.12;
    positions[i * 3] = Math.cos(angle) * rad;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(angle) * rad;

    // Hot ember orange fading to rocky grey
    const hot = rand();
    colors[i * 3] = 0.8 + hot * 0.2;
    colors[i * 3 + 1] = 0.42 + hot * 0.35;
    colors[i * 3 + 2] = 0.22 + (1 - hot) * 0.35;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.028,
    vertexColors: true,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const pts = new THREE.Points(geo, mat);
  pts.name = 'debris-ring';
  return pts;
}

/** Build a circular orbital trajectory guide ring */
export function buildOrbitLine(radius: number, colorHex: number, opacity = 0.28): THREE.LineLoop {
  const segments = 96;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return new THREE.LineLoop(geo, mat);
}
