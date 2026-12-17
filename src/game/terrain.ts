import * as THREE from 'three';
import { MAP_HALF_SIZE, TERRAIN_SIZE, WORLD_SCALE } from './config';
import { COASTAL_BRIDGES, EARTH_BRIDGES, MAPS, type MapDefinition } from './maps';
import type { MapId } from './types';

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += smoothNoise(x * freq, z * freq) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function makeRng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function coastalBridgeMask(x: number, z: number): number {
  let m = 0;
  for (const [bx, bz] of COASTAL_BRIDGES) {
    // Along-strait coordinate is (x+z)/sqrt2; bridge crosses across (x-z)/sqrt2
    const along = Math.abs((x + z) - (bx + bz)) / Math.SQRT2;
    m = Math.max(m, 1 - smoothstep(8.6, 11.8, along));
  }
  return m;
}

function distToSegment(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const len2 = vx * vx + vz * vz;
  if (len2 <= 1e-6) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (pz - z1) * vz) / len2));
  return Math.hypot(px - (x1 + vx * t), pz - (z1 + vz * t));
}

function earthBridgeMask(x: number, z: number): number {
  let m = 0;
  for (const b of EARTH_BRIDGES) {
    const d = distToSegment(x, z, b.x1, b.z1, b.x2, b.z2);
    m = Math.max(m, 1 - smoothstep(b.width * 0.46, b.width * 0.68, d));
  }
  return m;
}

// Smooth elliptical blobs forming recognizable Earth continents
const EARTH_BLOBS: ReadonlyArray<readonly [number, number, number, number]> = [
  // North America + North Atlantic bridge anchor
  [-58, -28, 28, 22],
  [-44, -46, 18, 14],
  [-66, -46, 16, 12],
  [-54, -10, 14, 12],
  [-31, -25, 10, 9],
  // South America + South Atlantic bridge anchor
  [-42, 34, 20, 22],
  [-36, 56, 14, 16],
  [-34, 22, 13, 12],
  [-25, 28, 9, 8],
  // Europe + Eurasia connector + anchors
  [2, -32, 20, 16],
  [16, -46, 18, 14],
  [-6, -22, 13, 10],
  [20, -34, 14, 14],
  [-10, -25, 9, 8],
  [-4, -15, 8, 7],
  // Africa + anchors
  [8, 18, 20, 18],
  [12, 38, 15, 18],
  [-4, 12, 14, 12],
  [22, 14, 13, 12],
  [14, 56, 10, 12],
  [-6, 20, 9, 8],
  [-3, 6, 8, 7],
  [20, 9, 8, 7],
  // Asia + East China + anchors
  [50, -26, 28, 24],
  [34, -44, 22, 18],
  [66, -42, 20, 16],
  [42, -8, 18, 14],
  [64, -6, 16, 14],
  [28, -20, 18, 16],
  [70, -20, 13, 13],
  [24, -10, 8, 7],
  [59, 5, 8, 8],
  // Australia + anchor
  [64, 42, 18, 15],
  [58, 50, 13, 11],
  [61, 29, 8, 8],
  // Greenland & iconic scenic islands (UK, Madagascar, Japan, Indonesia, New Zealand)
  [-20, -64, 14, 11],
  [-12, -39, 5.5, 6.2],
  [27, 41, 4.2, 7.2],
  [80, -24, 4.4, 6.8],
  [60, 13, 5.6, 4.2],
  [82, 56, 4.2, 6.2],
];

const EARTH_PEAKS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-77, -36, 12, 8.6], // Rockies
  [-51, 40, 9, 8.8], // Andes N
  [-46, 54, 8.5, 8.2], // Andes S
  [7, -29, 6.5, 5.2], // Alps
  [48, -16, 10, 11.2], // Himalayas W
  [55, -14, 9.5, 10.6], // Himalayas E
  [26, -43, 8.5, 5.8], // Urals
  [-20, -65, 9.5, 7.0], // Greenland ice ridge
];

const EARTH_ROADS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  // Main intercontinental highway: NA -> North Atlantic -> Europe -> Asia
  [-52, -24, -29, -25, 0.92],
  [-29, -25, -11, -25, 0.95],
  [-11, -25, 8, -28, 0.88],
  [8, -28, 30, -26, 0.88],
  [30, -26, 54, -22, 0.92],
  // Americas Panama corridor -> South America -> South Atlantic
  [-52, -24, -50, -4, 0.78],
  [-50, -4, -42, 26, 0.78],
  [-42, 26, -38, 48, 0.7],
  [-42, 26, -24, 28, 0.82],
  [-24, 28, -7, 20, 0.9],
  // Gibraltar & African trunk & Suez
  [-8, -24, -4, -14, 0.8],
  [-4, -14, -3, 5, 0.9],
  [-3, 5, 10, 18, 0.78],
  [10, 18, 12, 46, 0.7],
  [10, 18, 20, 9, 0.78],
  [20, 9, 24, -9, 0.9],
  [24, -9, 36, -20, 0.78],
  // SE Asia -> Indo-Australia -> Outback
  [54, -22, 59, 6, 0.78],
  [59, 6, 61, 28, 0.9],
  [61, 28, 64, 44, 0.74],
];

function earthLandMask(wx: number, wz: number, def: MapDefinition): number {
  const x = wx / WORLD_SCALE;
  const z = wz / WORLD_SCALE;
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 106) return 0;

  let land = 0;
  for (let i = 0; i < EARTH_BLOBS.length; i++) {
    const b = EARTH_BLOBS[i];
    const dx = (x - b[0]) / b[2];
    const dz = (z - b[1]) / b[3];
    const d2 = dx * dx + dz * dz;
    if (d2 < 1) land += 1 - d2;
  }
  // Panama Isthmus connecting North & South America
  const pd = distToSegment(x, z, -50, -2, -44, 18);
  if (pd < 8.2) {
    const t = pd / 8.2;
    land = Math.max(land, (1 - t * t) * 1.12);
  }

  // Subtle organic coastal perturbation
  if (land > 0.02 && land < 1.35) {
    land += (fbm(x * 0.055 + 1.7, z * 0.055 - 2.3, 3) - 0.5) * 0.3;
  }

  // Guarantee generous flat buildable land at player & enemy capitals
  const pDist2 = (x - def.playerBase[0] / WORLD_SCALE) ** 2 + (z - def.playerBase[1] / WORLD_SCALE) ** 2;
  if (pDist2 < 676) {
    land = Math.max(land, 1.3 * (1 - smoothstep(19, 26, Math.sqrt(pDist2))));
  }
  const eDist2 = (x - def.enemyBase[0] / WORLD_SCALE) ** 2 + (z - def.enemyBase[1] / WORLD_SCALE) ** 2;
  if (eDist2 < 676) {
    land = Math.max(land, 1.3 * (1 - smoothstep(19, 26, Math.sqrt(eDist2))));
  }

  // Guarantee every resource node sits cleanly on dry land
  if (land < 0.72) {
    for (let i = 0; i < def.resources.length; i++) {
      const r = def.resources[i];
      const dx = x - r.x / WORLD_SCALE;
      const dz = z - r.z / WORLD_SCALE;
      const d2 = dx * dx + dz * dz;
      if (d2 < 64) {
        land = Math.max(land, 0.95 * (1 - smoothstep(4.5, 8.0, Math.sqrt(d2))));
        break;
      }
    }
  }

  return land;
}

function makeRoadFn(mapId: MapId, def: MapDefinition): (x: number, z: number) => number {
  const px = def.playerBase[0] / WORLD_SCALE;
  const pz = def.playerBase[1] / WORLD_SCALE;
  const ex = def.enemyBase[0] / WORLD_SCALE;
  const ez = def.enemyBase[1] / WORLD_SCALE;
  return (wx: number, wz: number): number => {
    const x = wx / WORLD_SCALE;
    const z = wz / WORLD_SCALE;
    let road = 0;
    if (mapId === 'earth') {
      for (let i = 0; i < EARTH_ROADS.length; i++) {
        const seg = EARTH_ROADS[i];
        const d = distToSegment(x, z, seg[0], seg[1], seg[2], seg[3]);
        if (d < 4.6) {
          road = Math.max(road, (1 - smoothstep(1.6, 4.2, d)) * seg[4]);
        }
      }
    } else if (mapId === 'tundra') {
      // Main diagonal (-48,-48) to (48,48)
      const diag = Math.abs(x - z) / Math.SQRT2;
      const along = Math.abs(x + z) / Math.SQRT2;
      if (along < 72) road = Math.max(road, 1 - smoothstep(2.2, 4.8, diag));
      const cross = Math.abs(x + z) / Math.SQRT2;
      const cAlong = Math.abs(x - z) / Math.SQRT2;
      if (cAlong < 56) road = Math.max(road, (1 - smoothstep(1.8, 3.8, cross)) * 0.7);
    } else if (mapId === 'coastal') {
      // Primary center crossing + side crossings
      const diag = Math.abs(x + z) / Math.SQRT2;
      const along = Math.abs(x - z) / Math.SQRT2;
      if (along < 72) road = Math.max(road, 1 - smoothstep(2.6, 5.2, diag));
      for (const [sbx, sbz] of COASTAL_BRIDGES) {
        const bx = sbx / WORLD_SCALE;
        const bz = sbz / WORLD_SCALE;
        if (Math.abs(bx) < 1) continue;
        const dAlong = Math.abs((x + z) - (bx + bz)) / Math.SQRT2;
        const dAcross = Math.abs((x - z) - (bx - bz)) / Math.SQRT2;
        if (dAcross < 24) road = Math.max(road, (1 - smoothstep(3.2, 6.2, dAlong)) * 0.9);
      }
      // Coastal ring roads on both banks
      const bankDist = Math.abs(x - z) / Math.SQRT2;
      const bankAlong = Math.abs(x + z) / Math.SQRT2;
      if (bankAlong < 60 && Math.abs(bankDist - 26) < 4.5) {
        road = Math.max(road, (1 - smoothstep(1.8, 4.0, Math.abs(bankDist - 26))) * 0.65);
      }
    } else {
      const diag = Math.abs(x + z) / Math.SQRT2;
      const along = Math.abs(x - z) / Math.SQRT2;
      if (along < 72) road = Math.max(road, 1 - smoothstep(2.3, 5.0, diag));
      const cross = Math.abs(x - z) / Math.SQRT2;
      const cAlong = Math.abs(x + z) / Math.SQRT2;
      if (cAlong < 56) road = Math.max(road, (1 - smoothstep(1.8, 3.9, cross)) * 0.72);
      if (mapId === 'mediterranean') {
        road = Math.max(road, (1 - smoothstep(8.0, 12.5, Math.hypot(x, z))) * 0.65);
      } else if (mapId === 'desert') {
        // Ring road circling the central oasis
        const cd = Math.hypot(x, z);
        road = Math.max(road, (1 - smoothstep(1.5, 3.6, Math.abs(cd - 14.5))) * 0.78);
      }
    }

    const pDist = Math.hypot(x - px, z - pz);
    const eDist = Math.hypot(x - ex, z - ez);
    road = Math.max(road, (1 - smoothstep(11, 18, Math.min(pDist, eDist))) * 0.45);
    return road;
  };
}

function makeHeightFn(
  mapId: MapId,
  def: MapDefinition,
  roadFn: (x: number, z: number) => number,
): (x: number, z: number) => number {
  const px = def.playerBase[0] / WORLD_SCALE;
  const pz = def.playerBase[1] / WORLD_SCALE;
  const ex = def.enemyBase[0] / WORLD_SCALE;
  const ez = def.enemyBase[1] / WORLD_SCALE;
  const seedShift = mapId === 'desert' ? 41.2 : mapId === 'tundra' ? -27.5 : mapId === 'coastal' ? 73.8 : 11.4;

  return (wx: number, wz: number): number => {
    const x = wx / WORLD_SCALE;
    const z = wz / WORLD_SCALE;

    if (mapId === 'earth') {
      const land = earthLandMask(wx, wz, def);
      const bridge = earthBridgeMask(wx, wz);
      const shore = smoothstep(0.3, 0.56, land);
      let h = -2.8 + shore * 3.0;

      // Subtle scenic distant polar ice shelves far outside the playable area
      if (z < -104 || z > 106) {
        const iceT = z < -104 ? smoothstep(-104, -124, z) : smoothstep(106, 126, z);
        const iceNoise = fbm(x * 0.032 + 4.1, z * 0.032 - 1.9, 3);
        if (iceNoise > 0.42) {
          h = Math.max(h, -0.35 + iceT * (iceNoise - 0.42) * 3.2);
        }
      }

      if (shore > 0.01) {
        const interior = smoothstep(0.54, 0.92, land);
        const gentle = (fbm(x * 0.048 + 9.2, z * 0.048 - 4.1, 3) - 0.46) * 1.25;
        let peaks = 0;
        for (let i = 0; i < EARTH_PEAKS.length; i++) {
          const pk = EARTH_PEAKS[i];
          const dx = x - pk[0];
          const dz = z - pk[1];
          const r = pk[2];
          const d2 = dx * dx + dz * dz;
          if (d2 < r * r) {
            const t = 1 - Math.sqrt(d2) / r;
            const ridge = 0.65 + fbm(x * 0.14 + i * 3.7, z * 0.14 - i * 2.1, 2) * 0.55;
            peaks = Math.max(peaks, t * t * pk[3] * 1.12 * ridge);
          }
        }
        const pFlat = smoothstep(18, 28, Math.hypot(x - px, z - pz));
        const eFlat = smoothstep(18, 28, Math.hypot(x - ex, z - ez));
        const rFlat = 1 - smoothstep(0.16, 0.68, roadFn(wx, wz));
        const bFlat = 1 - smoothstep(0.08, 0.4, bridge);
        let addH = (Math.max(0, gentle) + peaks) * interior * pFlat * eFlat * rFlat * bFlat;

        if (addH > 0.12) {
          for (let i = 0; i < def.resources.length; i++) {
            const res = def.resources[i];
            const dx = wx - res.x;
            const dz = wz - res.z;
            const d2 = dx * dx + dz * dz;
            if (d2 < 81) {
              addH *= smoothstep(5.0, 9.0, Math.sqrt(d2));
              if (addH <= 0.01) break;
            }
          }
        }
        h += addH;
      }

      if (bridge > 0.32) {
        h = Math.max(h, 0.08);
      }
      return h;
    }

    const edgeDist = Math.max(Math.abs(wx), Math.abs(wz));
    const rimT = smoothstep(MAP_HALF_SIZE - 3, MAP_HALF_SIZE + 68, edgeDist);
    let outer = rimT * (9.5 + fbm(x * 0.032 + seedShift, z * 0.032 - seedShift * 0.4, 4) * 26);

    if (mapId === 'desert') {
      // Stepped dramatic flat-topped sandstone mesas around the desert rim
      outer = Math.min(22, Math.round(outer / 4.2) * 4.2 + smoothstep(0, 1, (outer % 4.2) / 4.2) * 2.4);
    }

    // Gentle interior scenic hills
    const c1 = mapId === 'tundra' ? Math.hypot(x + 56, z - 56) : Math.hypot(x + 56, z + 56);
    const c2 = mapId === 'tundra' ? Math.hypot(x - 56, z + 56) : Math.hypot(x - 56, z - 56);
    const cornerHills = ((1 - smoothstep(8, 28, c1)) + (1 - smoothstep(8, 28, c2))) * (mapId === 'coastal' ? 3.4 : 4.2);
    const gentle = (fbm(x * 0.036 + seedShift * 0.3, z * 0.036 + 7.7, 3) - 0.48) * 1.15;

    const pFlat = smoothstep(16, 29, Math.hypot(x - px, z - pz));
    const eFlat = smoothstep(16, 29, Math.hypot(x - ex, z - ez));
    const cFlat = smoothstep(16, 28, Math.hypot(x, z));
    const rFlat = 1 - smoothstep(0.14, 0.68, roadFn(wx, wz));
    const interiorMask = (1 - rimT) * pFlat * eFlat * cFlat * rFlat;

    let h = outer + (cornerHills + Math.max(0, gentle)) * interiorMask;

    if (mapId === 'desert') {
      // Carve shimmering turquoise oasis basin at (0,0)
      const cd = Math.hypot(x, z);
      const oasisDip = (1 - smoothstep(7.2, 11.4, cd)) * 1.9;
      h -= oasisDip;
    } else if (mapId === 'coastal') {
      // Carve wide turquoise strait running NW-to-SE along (x - z = 0)
      const across = Math.abs(x - z) / Math.SQRT2;
      const bridge = coastalBridgeMask(wx, wz);
      const channel = (1 - smoothstep(5.5, 11.2, across)) * (1 - bridge) * (1 - rimT * 0.9);
      h -= channel * 2.6;
      // Keep bridges crisp and flush at y = 0.08
      if (across < 11.5 && bridge > 0.35 && rimT < 0.2) {
        h = Math.max(h, 0.08);
      }
    }

    return h;
  };
}

function createSkyDome(def: MapDefinition): { mesh: THREE.Mesh; dispose: () => void } {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, def.skyTop);
  grad.addColorStop(0.36, def.skyMid);
  grad.addColorStop(0.56, def.skyHorizon);
  grad.addColorStop(1.0, def.skyHorizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft glowing sun halo
  const sx = w * 0.22;
  const sy = h * 0.34;
  const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 76);
  sg.addColorStop(0, def.sunColorHex);
  sg.addColorStop(0.28, 'rgba(255, 246, 224, 0.55)');
  sg.addColorStop(1, 'rgba(255, 246, 224, 0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, h);

  // Subtle wispy cloud bands
  const rand = makeRng(8842);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (let i = 0; i < 34; i++) {
    const cx = rand() * w;
    const cy = h * (0.2 + rand() * 0.28);
    const rx = 24 + rand() * 64;
    const ry = 4 + rand() * 11;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(520, 28, 16);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

export interface TerrainAssets {
  mapId: MapId;
  group: THREE.Group;
  groundMesh: THREE.Mesh;
  minimapBase: HTMLCanvasElement;
  heightAt: (x: number, z: number) => number;
  isWaterAt: (x: number, z: number) => boolean;
  isBuildable: (x: number, z: number, footprint: number) => boolean;
  findPath: (sx: number, sz: number, tx: number, tz: number) => Array<[number, number]>;
  updateFoliageFog: (getState: (x: number, z: number) => 0 | 1 | 2) => void;
  dispose: () => void;
}

export function buildTerrain(
  mapId: MapId,
  anisotropy: number,
  waterBump: THREE.CanvasTexture,
): TerrainAssets {
  const def = MAPS[mapId];
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const roadFn = makeRoadFn(mapId, def);
  const heightAt = makeHeightFn(mapId, def, roadFn);
  const isWaterAt = (x: number, z: number): boolean => {
    if (!def.hasWater) return false;
    return heightAt(x, z) < def.waterLevel - 0.12;
  };
  const isBuildable = (x: number, z: number, footprint: number): boolean => {
    const limit = MAP_HALF_SIZE - footprint - 3.5;
    if (Math.abs(x) > limit || Math.abs(z) > limit) return false;
    if (mapId === 'earth' && earthBridgeMask(x, z) > 0.22) return false;
    if (mapId === 'coastal' && coastalBridgeMask(x, z) > 0.22 && Math.abs(x - z) / Math.SQRT2 < 12 * WORLD_SCALE) return false;
    const h0 = heightAt(x, z);
    if (h0 > 1.35 || (def.hasWater && h0 < def.waterLevel + 0.32)) return false;
    for (const [ox, oz] of [
      [footprint, 0],
      [-footprint, 0],
      [0, footprint],
      [0, -footprint],
    ]) {
      const hi = heightAt(x + ox, z + oz);
      if (Math.abs(hi - h0) > 0.52 || (def.hasWater && hi < def.waterLevel + 0.25)) return false;
    }
    return true;
  };

  // Sky dome
  const sky = createSkyDome(def);
  group.add(sky.mesh);

  // High-res procedural terrain albedo canvas (1024x1024) + minimap base (180x180)
  const texSize = 1024;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = texSize;
  albedoCanvas.height = texSize;
  const ctx = albedoCanvas.getContext('2d')!;
  const img = ctx.createImageData(texSize, texSize);
  const data = img.data;

  const mmSize = 180;
  const minimapBase = document.createElement('canvas');
  minimapBase.width = mmSize;
  minimapBase.height = mmSize;
  const mmCtx = minimapBase.getContext('2d')!;
  const mmImg = mmCtx.createImageData(mmSize, mmSize);
  const mmData = mmImg.data;

  const sampleColor = (worldX: number, worldZ: number, out: [number, number, number]) => {
    const wx = worldX / WORLD_SCALE;
    const wz = worldZ / WORLD_SCALE;
    const h = heightAt(worldX, worldZ);
    const n1 = fbm(wx * 0.045 + 3.1, wz * 0.045 - 8.4, 4);
    const n2 = fbm(wx * 0.16 - 4.7, wz * 0.16 + 1.9, 2);
    const road = roadFn(worldX, worldZ);

    let r = 100;
    let g = 120;
    let b = 75;

    if (mapId === 'earth') {
      // Base Dawn of Man / Age of Empires sunlit temperate meadows
      const meadow = smoothstep(0.32, 0.72, n1);
      r = 84 + (142 - 84) * meadow + (n2 - 0.5) * 20;
      g = 128 + (148 - 128) * meadow + (n2 - 0.5) * 18;
      b = 62 + (82 - 62) * meadow + (n2 - 0.5) * 12;

      // Lush emerald Amazon & Congo rainforests
      const amazon = (1 - smoothstep(-32, -20, wx)) * smoothstep(10, 22, wz) * (1 - smoothstep(42, 52, wz));
      const congo = smoothstep(-8, 2, wx) * (1 - smoothstep(18, 28, wx)) * smoothstep(20, 28, wz) * (1 - smoothstep(38, 46, wz));
      const jungle = Math.min(1, Math.max(amazon, congo));
      if (jungle > 0) {
        r += (48 - r) * jungle;
        g += (104 - g) * jungle;
        b += (48 - b) * jungle;
      }

      // Golden Sahara & Arabian desert with verdant Nile strip
      const sahara =
        smoothstep(-16, -2, wx) *
        (1 - smoothstep(28, 38, wx)) *
        smoothstep(-8, 4, wz) *
        (1 - smoothstep(18, 26, wz));
      if (sahara > 0) {
        const nile = (1 - smoothstep(1.4, 3.6, Math.abs(wx - 19 + Math.sin(wz * 0.25) * 1.4))) * smoothstep(4, 9, wz) * (1 - smoothstep(22, 26, wz));
        const dMix = sahara * (1 - nile * 0.9);
        r += (210 + (n2 - 0.5) * 16 - r) * dMix;
        g += (174 + (n2 - 0.5) * 14 - g) * dMix;
        b += (112 + (n2 - 0.5) * 10 - b) * dMix;
        if (nile > 0) {
          r += (68 - r) * nile;
          g += (122 - g) * nile;
          b += (56 - b) * nile;
        }
      }

      // Australian terracotta outback
      const outback = smoothstep(48, 58, wx) * smoothstep(28, 38, wz) * smoothstep(0.28, 0.68, n1 + 0.15);
      if (outback > 0) {
        r += (186 - r) * outback;
        g += (114 - g) * outback;
        b += (72 - b) * outback;
      }

      // Arctic snow: Greenland, northern Canada/Siberia & distant polar shelves
      const arctic = Math.max(smoothstep(-47, -59, wz + (n1 - 0.5) * 10), smoothstep(96, 114, wz));
      if (arctic > 0 && h > def.waterLevel - 0.08) {
        r += (220 - r) * arctic;
        g += (230 - g) * arctic;
        b += (238 - b) * arctic;
      }

      // Rocky mountain slopes & snow-capped Himalayan/Andean/Alpine peaks
      const rock = smoothstep(2.0, 5.2, h);
      if (rock > 0) {
        r += (112 - r) * rock;
        g += (108 - g) * rock;
        b += (102 - b) * rock;
      }
      const snowPeak = smoothstep(5.6, 8.2, h);
      if (snowPeak > 0) {
        r += (236 - r) * snowPeak;
        g += (242 - g) * snowPeak;
        b += (248 - b) * snowPeak;
      }

      // Warm golden sandy beaches along coastlines (masked out on bridges)
      const sand = smoothstep(0.32, -0.18, h) * (1 - earthBridgeMask(worldX, worldZ));
      if (sand > 0) {
        r += (218 - r) * sand;
        g += (196 - g) * sand;
        b += (144 - b) * sand;
      }

      // Luminous turquoise shallow shelf & deep sapphire ocean floor
      if (h < -0.25) {
        const shallow = smoothstep(-0.25, -1.15, h);
        r += (32 - r) * shallow;
        g += (146 - g) * shallow;
        b += (162 - b) * shallow;
      }
      if (h < -1.15) {
        const deep = smoothstep(-1.15, -2.55, h);
        r += (12 - r) * deep;
        g += (52 - g) * deep;
        b += (104 - b) * deep;
      }
    } else if (mapId === 'mediterranean') {
      const dry = smoothstep(0.36, 0.72, n1);
      r = 98 + (160 - 98) * dry + (n2 - 0.5) * 20;
      g = 118 + (142 - 118) * dry + (n2 - 0.5) * 18;
      b = 68 + (94 - 68) * dry + (n2 - 0.5) * 14;
      const rock = smoothstep(1.8, 7.5, h);
      r += (128 - r) * rock;
      g += (120 - g) * rock;
      b += (108 - b) * rock;
      const peak = smoothstep(15.5, 25, h);
      r += (198 - r) * peak;
      g += (196 - g) * peak;
      b += (190 - b) * peak;
    } else if (mapId === 'desert') {
      const dune = smoothstep(0.32, 0.72, n1);
      r = 198 + (176 - 198) * dune + (n2 - 0.5) * 18;
      g = 160 + (128 - 160) * dune + (n2 - 0.5) * 16;
      b = 108 + (82 - 108) * dune + (n2 - 0.5) * 12;
      // Lush green grass ring right around the central oasis
      const cd = Math.hypot(wx, wz);
      const oasisGrass = (1 - smoothstep(9.0, 14.2, cd)) * smoothstep(6.2, 8.8, cd);
      if (oasisGrass > 0) {
        r += (78 - r) * oasisGrass;
        g += (118 - g) * oasisGrass;
        b += (60 - b) * oasisGrass;
      }
      // Wet dark sandy bed under oasis
      if (h < -0.25) {
        const wMix = smoothstep(-0.25, -1.2, h);
        r += (42 - r) * wMix;
        g += (116 - g) * wMix;
        b += (122 - b) * wMix;
      }
      // Red-terracotta sandstone mesas on high terrain
      const mesa = smoothstep(2.0, 7.0, h);
      r += (156 - r) * mesa;
      g += (86 - g) * mesa;
      b += (56 - b) * mesa;
      const cap = smoothstep(14, 19.5, h);
      r += (186 - r) * cap;
      g += (122 - g) * cap;
      b += (84 - b) * cap;
    } else if (mapId === 'tundra') {
      const wind = smoothstep(0.35, 0.72, n1);
      r = 212 + (186 - 212) * wind + (n2 - 0.5) * 14;
      g = 224 + (204 - 224) * wind + (n2 - 0.5) * 12;
      b = 234 + (220 - 234) * wind + (n2 - 0.5) * 12;
      // Pale blue frozen glacial lake in center
      const ice = 1 - smoothstep(9.5, 16.5, Math.hypot(wx, wz));
      if (ice > 0) {
        r += (142 - r) * ice;
        g += (188 - g) * ice;
        b += (216 - b) * ice;
      }
      // Exposed dark slate rock on steep foothills & mountains
      const rock = smoothstep(1.8, 6.5, h);
      r += (78 - r) * rock;
      g += (88 - g) * rock;
      b += (98 - b) * rock;
      const snowCap = smoothstep(13, 21, h);
      r += (226 - r) * snowCap;
      g += (234 - g) * snowCap;
      b += (242 - b) * snowCap;
    } else {
      // Coastal emerald peninsula
      const meadow = smoothstep(0.3, 0.7, n1);
      r = 76 + (112 - 76) * meadow + (n2 - 0.5) * 18;
      g = 122 + (142 - 122) * meadow + (n2 - 0.5) * 18;
      b = 64 + (74 - 64) * meadow + (n2 - 0.5) * 12;
      // Warm sandy beaches bordering the strait
      const sand = smoothstep(0.55, -0.05, h) * (1 - coastalBridgeMask(worldX, worldZ));
      if (sand > 0) {
        r += (208 - r) * sand;
        g += (190 - g) * sand;
        b += (142 - b) * sand;
      }
      if (h < -0.35) {
        const wMix = smoothstep(-0.35, -1.8, h);
        r += (22 - r) * wMix;
        g += (96 - g) * wMix;
        b += (124 - b) * wMix;
      }
      const rock = smoothstep(2.4, 8.0, h);
      r += (118 - r) * rock;
      g += (118 - g) * rock;
      b += (112 - b) * rock;
    }

    // Tactical road overlay
    if (road > 0.01 && (!def.hasWater || h > def.waterLevel + 0.15)) {
      const roadR = mapId === 'desert' ? 164 : mapId === 'tundra' ? 116 : mapId === 'earth' ? 174 : 108;
      const roadG = mapId === 'desert' ? 142 : mapId === 'tundra' ? 124 : mapId === 'earth' ? 150 : 108;
      const roadB = mapId === 'desert' ? 110 : mapId === 'tundra' ? 132 : mapId === 'earth' ? 112 : 104;
      r += (roadR + (n2 - 0.5) * 12 - r) * road;
      g += (roadG + (n2 - 0.5) * 10 - g) * road;
      b += (roadB + (n2 - 0.5) * 10 - b) * road;

      // Subtle dashed lane divider on main paved highways
      if (mapId !== 'desert' && mapId !== 'earth') {
        const diag = mapId === 'tundra' ? Math.abs(wx - wz) / Math.SQRT2 : Math.abs(wx + wz) / Math.SQRT2;
        const along = mapId === 'tundra' ? Math.abs(wx + wz) / Math.SQRT2 : Math.abs(wx - wz) / Math.SQRT2;
        if (along > 12 && along < 58 && diag < 0.24 && Math.floor(along / 3.2) % 2 === 0) {
          r += 48;
          g += 42;
          b += 18;
        }
      }
    }

    // Subtle dark playable-zone perimeter line
    const edge = Math.max(Math.abs(worldX), Math.abs(worldZ));
    const border = 1 - smoothstep(0.0, 1.4, Math.abs(edge - (MAP_HALF_SIZE - 2.0)));
    if (border > 0) {
      r *= 1 - border * 0.22;
      g *= 1 - border * 0.18;
      b *= 1 - border * 0.15;
    }

    out[0] = Math.max(0, Math.min(255, r));
    out[1] = Math.max(0, Math.min(255, g));
    out[2] = Math.max(0, Math.min(255, b));
  };

  const rgb: [number, number, number] = [0, 0, 0];
  for (let py = 0; py < texSize; py++) {
    const wz = (py / (texSize - 1) - 0.5) * TERRAIN_SIZE;
    for (let px = 0; px < texSize; px++) {
      const wx = (px / (texSize - 1) - 0.5) * TERRAIN_SIZE;
      sampleColor(wx, wz, rgb);
      const idx = (py * texSize + px) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  for (let py = 0; py < mmSize; py++) {
    const wz = (py / (mmSize - 1) - 0.5) * (MAP_HALF_SIZE * 2);
    for (let px = 0; px < mmSize; px++) {
      const wx = (px / (mmSize - 1) - 0.5) * (MAP_HALF_SIZE * 2);
      sampleColor(wx, wz, rgb);
      const idx = (py * mmSize + px) * 4;
      if (isWaterAt(wx, wz)) {
        mmData[idx] = 20;
        mmData[idx + 1] = 104;
        mmData[idx + 2] = 134;
      } else {
        mmData[idx] = rgb[0] * 0.62;
        mmData[idx + 1] = rgb[1] * 0.66;
        mmData[idx + 2] = rgb[2] * 0.68;
      }
      mmData[idx + 3] = 255;
    }
  }
  mmCtx.putImageData(mmImg, 0, 0);

  mmCtx.strokeStyle = 'rgba(255,255,255,0.08)';
  mmCtx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const p = (mmSize / 4) * i;
    mmCtx.beginPath();
    mmCtx.moveTo(p, 0);
    mmCtx.lineTo(p, mmSize);
    mmCtx.stroke();
    mmCtx.beginPath();
    mmCtx.moveTo(0, p);
    mmCtx.lineTo(mmSize, p);
    mmCtx.stroke();
  }

  const albedoTex = new THREE.CanvasTexture(albedoCanvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.anisotropy = anisotropy;
  textures.push(albedoTex);

  // Terrain mesh
  const segs = mapId === 'earth' ? 224 : 176;
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    posAttr.setY(i, heightAt(posAttr.getX(i), posAttr.getZ(i)));
  }
  terrainGeo.computeVertexNormals();
  geometries.push(terrainGeo);

  const terrainMat = new THREE.MeshStandardMaterial({
    map: albedoTex,
    roughness: mapId === 'tundra' ? 0.72 : 0.92,
    metalness: 0.02,
  });
  materials.push(terrainMat);

  const groundMesh = new THREE.Mesh(terrainGeo, terrainMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Shimmering water plane for Desert Oasis & Coastal Strait
  if (def.hasWater) {
    const waterGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    geometries.push(waterGeo);
    const waterMat = new THREE.MeshStandardMaterial({
      color: def.waterColor,
      bumpMap: waterBump,
      bumpScale: 0.14,
      roughness: 0.14,
      metalness: 0.28,
      transparent: true,
      opacity: 0.84,
    });
    materials.push(waterMat);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = def.waterLevel;
    waterMesh.receiveShadow = true;
    group.add(waterMesh);
  }

  // Concrete guardrail parapets on the 3 Coastal Strait bridges
  if (mapId === 'coastal') {
    const railGeo = new THREE.BoxGeometry(34, 0.78, 0.58);
    const postGeo = new THREE.BoxGeometry(0.68, 1.2, 0.68);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xaab2ba, roughness: 0.82, metalness: 0.1 });
    const deckGeo = new THREE.BoxGeometry(34, 0.26, 18.0);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x6f767d, roughness: 0.88, metalness: 0.06 });
    geometries.push(railGeo, postGeo, deckGeo);
    materials.push(railMat, deckMat);

    for (const [bx, bz] of COASTAL_BRIDGES) {
      const bg = new THREE.Group();
      bg.position.set(bx, 0.08, bz);
      bg.rotation.y = Math.PI / 4; // perpendicular to NW-SE strait
      const deck = new THREE.Mesh(deckGeo, deckMat);
      deck.receiveShadow = true;
      bg.add(deck);
      for (const sz of [-8.8, 8.8]) {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(0, 0.44, sz);
        rail.castShadow = true;
        rail.receiveShadow = true;
        bg.add(rail);
        for (const px of [-15, -5, 5, 15]) {
          const post = new THREE.Mesh(postGeo, railMat);
          post.position.set(px, 0.6, sz);
          bg.add(post);
        }
      }
      group.add(bg);
    }
  }

  // Concrete & suspension-style intercontinental bridges on Earth
  if (mapId === 'earth') {
    const railMat = new THREE.MeshStandardMaterial({ color: 0xbac2ca, roughness: 0.78, metalness: 0.14 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x737a82, roughness: 0.88, metalness: 0.06 });
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xe6c86e });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
    const postGeo = new THREE.BoxGeometry(0.62, 1.3, 0.62);
    const lampGeo = new THREE.SphereGeometry(0.22, 6, 6);
    geometries.push(postGeo, lampGeo);
    materials.push(railMat, deckMat, lineMat, lampMat);

    for (const b of EARTH_BRIDGES) {
      const dx = b.x2 - b.x1;
      const dz = b.z2 - b.z1;
      const len = Math.hypot(dx, dz) + 4.2;
      const bg = new THREE.Group();
      bg.position.set((b.x1 + b.x2) / 2, 0.1, (b.z1 + b.z2) / 2);
      bg.rotation.y = -Math.atan2(dz, dx);

      const deckGeo = new THREE.BoxGeometry(len, 0.28, b.width);
      const railGeo = new THREE.BoxGeometry(len, 0.76, 0.56);
      const stripeGeo = new THREE.PlaneGeometry(len - 1.5, 0.24).rotateX(-Math.PI / 2);
      geometries.push(deckGeo, railGeo, stripeGeo);

      const deck = new THREE.Mesh(deckGeo, deckMat);
      deck.receiveShadow = true;
      bg.add(deck);

      const stripe = new THREE.Mesh(stripeGeo, lineMat);
      stripe.position.y = 0.16;
      bg.add(stripe);

      const halfW = b.width / 2 - 0.1;
      const steps = Math.max(2, Math.round(len / 7.5));
      for (const sz of [-halfW, halfW]) {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(0, 0.44, sz);
        rail.castShadow = true;
        rail.receiveShadow = true;
        bg.add(rail);
        for (let i = 0; i <= steps; i++) {
          const px = -len / 2 + 1 + ((len - 2) * i) / steps;
          const post = new THREE.Mesh(postGeo, railMat);
          post.position.set(px, 0.68, sz);
          bg.add(post);
          if (i > 0 && i < steps && i % 2 === 1) {
            const lamp = new THREE.Mesh(lampGeo, lampMat);
            lamp.position.set(px, 1.48, sz);
            bg.add(lamp);
          }
        }
      }

      // Twin architectural suspension pylons on wide trans-oceanic bridges
      if (len > 20) {
        const pylonGeo = new THREE.BoxGeometry(0.95, 5.4, 0.95);
        const crossGeo = new THREE.BoxGeometry(0.75, 0.65, b.width + 0.4);
        geometries.push(pylonGeo, crossGeo);
        for (const px of [-len * 0.22, len * 0.22]) {
          for (const sz of [-halfW, halfW]) {
            const pylon = new THREE.Mesh(pylonGeo, railMat);
            pylon.position.set(px, 2.7, sz);
            pylon.castShadow = true;
            bg.add(pylon);
          }
          const cross = new THREE.Mesh(crossGeo, railMat);
          cross.position.set(px, 4.9, 0);
          bg.add(cross);
        }
      }
      group.add(bg);
    }
  }

  // Biome-specific instanced foliage
  const rand = makeRng(mapId === 'earth' ? 2026 : mapId === 'desert' ? 404 : mapId === 'tundra' ? 707 : mapId === 'coastal' ? 808 : 90210);
  const keepClear: Array<{ x: number; z: number; r: number }> = [
    { x: def.playerBase[0], z: def.playerBase[1], r: 28 },
    { x: def.enemyBase[0], z: def.enemyBase[1], r: 28 },
    ...def.resources.map((r) => ({ x: r.x, z: r.z, r: 7.2 })),
  ];
  if (mapId === 'mediterranean') keepClear.push({ x: 0, z: 0, r: 20 });
  if (mapId === 'tundra') keepClear.push({ x: 0, z: 0, r: 19 });
  if (mapId === 'coastal') {
    for (const [bx, bz] of COASTAL_BRIDGES) keepClear.push({ x: bx, z: bz, r: 14 });
  }

  type TreeSpot = { x: number; z: number; s: number; rot: number; tint: number };
  const treeSpots: TreeSpot[] = [];
  const earthOaks: TreeSpot[] = [];
  const earthPines: TreeSpot[] = [];
  const earthPalms: TreeSpot[] = [];
  const earthSpruce: TreeSpot[] = [];

  if (mapId === 'earth') {
    for (let i = 0; i < 2400 && earthOaks.length + earthPines.length + earthPalms.length + earthSpruce.length < 440; i++) {
      const x = (rand() - 0.5) * (MAP_HALF_SIZE * 2.02);
      const z = (rand() - 0.5) * (MAP_HALF_SIZE * 2.02);
      const h = heightAt(x, z);
      if (h < def.waterLevel + 0.52 || h > 4.6) continue;
      if (earthBridgeMask(x, z) > 0.08) continue;
      if (roadFn(x, z) > 0.16) continue;
      if (keepClear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
      const ux = x / WORLD_SCALE;
      const uz = z / WORLD_SCALE;
      const grove = fbm(ux * 0.085 + 2.5, uz * 0.085 - 4.1, 2);
      if (grove < 0.42) continue;
      const spot: TreeSpot = { x, z, s: 0.78 + rand() * 0.46, rot: rand() * Math.PI * 2, tint: rand() };
      if (uz < -42) {
        earthSpruce.push(spot);
      } else if ((ux > -10 && ux < 34 && uz > -2 && uz < 22) || (ux > 48 && uz > 28 && rand() < 0.65)) {
        // Sparse desert & outback palms (denser near Nile)
        if (Math.abs(ux - 19) < 5 || rand() < 0.35) earthPalms.push(spot);
      } else if (uz > 10 && rand() < 0.76) {
        earthOaks.push(spot);
      } else if (rand() < 0.56) {
        earthOaks.push(spot);
      } else {
        earthPines.push(spot);
      }
    }
  } else if (mapId === 'desert') {
    // Lush palm ring around the central oasis + occasional scattered desert palms near canyon edges
    for (let i = 0; i < 32; i++) {
      const ang = (i / 32) * Math.PI * 2 + (rand() - 0.5) * 0.18;
      const dist = (10.6 + rand() * 3.0) * WORLD_SCALE;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (roadFn(x, z) > 0.35) continue;
      treeSpots.push({ x, z, s: 0.9 + rand() * 0.42, rot: rand() * Math.PI * 2, tint: rand() });
    }
    for (let i = 0; i < 160 && treeSpots.length < 72; i++) {
      const x = (rand() - 0.5) * (MAP_HALF_SIZE * 2.0);
      const z = (rand() - 0.5) * (MAP_HALF_SIZE * 2.0);
      if (Math.max(Math.abs(x), Math.abs(z)) < 58 * WORLD_SCALE || heightAt(x, z) > 3.2) continue;
      if (roadFn(x, z) > 0.15) continue;
      if (keepClear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
      treeSpots.push({ x, z, s: 0.85 + rand() * 0.38, rot: rand() * Math.PI * 2, tint: rand() });
    }
  } else {
    for (let i = 0; i < 820 && treeSpots.length < 250; i++) {
      const x = (rand() - 0.5) * (MAP_HALF_SIZE * 2.15);
      const z = (rand() - 0.5) * (MAP_HALF_SIZE * 2.15);
      const h = heightAt(x, z);
      if (h > 5.8 || (def.hasWater && h < def.waterLevel + 0.55)) continue;
      if (roadFn(x, z) > 0.14) continue;
      if (keepClear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
      const edge = Math.max(Math.abs(x), Math.abs(z));
      const grove = fbm((x / WORLD_SCALE) * 0.08 + 5, (z / WORLD_SCALE) * 0.08 - 3, 2);
      if (edge < 56 * WORLD_SCALE && grove < 0.48) continue;
      treeSpots.push({ x, z, s: 0.86 + rand() * 0.42, rot: rand() * Math.PI * 2, tint: rand() });
    }
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const fogTargets: Array<{ mesh: THREE.InstancedMesh; coords: Float32Array; base: Float32Array }> = [];
  const registerFogInstanced = (
    mesh: THREE.InstancedMesh,
    coords: Array<{ x: number; z: number }>,
    fallbackHex?: number,
  ) => {
    const n = coords.length;
    const xy = new Float32Array(n * 2);
    const base = new Float32Array(n * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < n; i++) {
      xy[i * 2] = coords[i].x;
      xy[i * 2 + 1] = coords[i].z;
      if (fallbackHex !== undefined && !mesh.instanceColor) {
        tmp.setHex(fallbackHex);
        mesh.setColorAt(i, tmp);
      } else if (mesh.instanceColor) {
        mesh.getColorAt(i, tmp);
      } else {
        tmp.setRGB(1, 1, 1);
        mesh.setColorAt(i, tmp);
      }
      base[i * 3] = tmp.r;
      base[i * 3 + 1] = tmp.g;
      base[i * 3 + 2] = tmp.b;
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    fogTargets.push({ mesh, coords: xy, base });
  };

  const spawnPalms = (list: TreeSpot[]) => {
    if (list.length === 0) return;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.28, 1.8, 0.08),
      new THREE.Vector3(0.45, 3.6, 0.16),
      new THREE.Vector3(0.25, 5.2, 0.12),
    ]);
    const trunkGeo = new THREE.TubeGeometry(curve, 8, 0.24, 6, false);
    const crownGeo = new THREE.ConeGeometry(2.6, 0.9, 7);
    crownGeo.scale(1, -1, 1);
    crownGeo.translate(0.25, 5.15, 0.12);
    const upperGeo = new THREE.ConeGeometry(1.9, 0.85, 7);
    upperGeo.translate(0.25, 5.7, 0.12);
    geometries.push(trunkGeo, crownGeo, upperGeo);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5a3c, roughness: 0.95 });
    const frondMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    materials.push(trunkMat, frondMat);
    const n = list.length;
    const tMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    const cMesh = new THREE.InstancedMesh(crownGeo, frondMat, n);
    const uMesh = new THREE.InstancedMesh(upperGeo, frondMat, n);
    tMesh.castShadow = cMesh.castShadow = true;
    const palette = [0x4c7c32, 0x5c8b38, 0x3e6b29, 0x678f3c];
    for (let i = 0; i < n; i++) {
      const t = list[i];
      dummy.position.set(t.x, heightAt(t.x, t.z) - 0.1, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      tMesh.setMatrixAt(i, dummy.matrix);
      cMesh.setMatrixAt(i, dummy.matrix);
      uMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(palette[Math.floor(t.tint * palette.length) % palette.length]);
      cMesh.setColorAt(i, color);
      color.offsetHSL(0.01, 0.05, 0.06);
      uMesh.setColorAt(i, color);
    }
    tMesh.instanceMatrix.needsUpdate = cMesh.instanceMatrix.needsUpdate = uMesh.instanceMatrix.needsUpdate = true;
    if (cMesh.instanceColor) cMesh.instanceColor.needsUpdate = true;
    if (uMesh.instanceColor) uMesh.instanceColor.needsUpdate = true;
    tMesh.computeBoundingSphere();
    cMesh.computeBoundingSphere();
    uMesh.computeBoundingSphere();
    registerFogInstanced(tMesh, list, 0xffffff);
    registerFogInstanced(cMesh, list);
    registerFogInstanced(uMesh, list);
    group.add(tMesh, cMesh, uMesh);
  };

  const spawnOaks = (list: TreeSpot[]) => {
    if (list.length === 0) return;
    // Lush Dawn of Man / Age of Empires broadleaf deciduous oak trees
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.34, 1.9, 6).translate(0, 0.95, 0);
    const mainCrownGeo = new THREE.DodecahedronGeometry(1.48, 0).translate(0, 2.85, 0);
    const sideCrownGeo = new THREE.DodecahedronGeometry(1.06, 0).translate(0.75, 2.45, 0.42);
    geometries.push(trunkGeo, mainCrownGeo, sideCrownGeo);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x62462d, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, flatShading: true });
    materials.push(trunkMat, leafMat);
    const n = list.length;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    const cMain = new THREE.InstancedMesh(mainCrownGeo, leafMat, n);
    const cSide = new THREE.InstancedMesh(sideCrownGeo, leafMat, n);
    trunks.castShadow = cMain.castShadow = cSide.castShadow = true;
    const palette = [0x3b7232, 0x4b8238, 0x2e612b, 0x5c8c38, 0x437835, 0x7c8f36, 0xb58932];
    for (let i = 0; i < n; i++) {
      const t = list[i];
      dummy.position.set(t.x, heightAt(t.x, t.z) - 0.08, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(t.s * 1.05, t.s, t.s * 1.05);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      cMain.setMatrixAt(i, dummy.matrix);
      cSide.setMatrixAt(i, dummy.matrix);
      const isJungle = (t.x < -20 && t.z > 10 && t.z < 46) || (t.x > -4 && t.x < 22 && t.z > 20 && t.z < 40);
      const idx = isJungle ? Math.floor(t.tint * 3) : Math.floor(t.tint * palette.length) % palette.length;
      color.setHex(palette[idx]);
      cMain.setColorAt(i, color);
      color.offsetHSL(0.012, 0.04, 0.05);
      cSide.setColorAt(i, color);
    }
    trunks.instanceMatrix.needsUpdate = cMain.instanceMatrix.needsUpdate = cSide.instanceMatrix.needsUpdate = true;
    if (cMain.instanceColor) cMain.instanceColor.needsUpdate = true;
    if (cSide.instanceColor) cSide.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    cMain.computeBoundingSphere();
    cSide.computeBoundingSphere();
    registerFogInstanced(trunks, list, 0xffffff);
    registerFogInstanced(cMain, list);
    registerFogInstanced(cSide, list);
    group.add(trunks, cMain, cSide);
  };

  const spawnConifers = (list: TreeSpot[], kind: 'pine' | 'spruce' | 'coastal') => {
    if (list.length === 0) return;
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 1.8, 6).translate(0, 0.9, 0);
    const fLowGeo = new THREE.ConeGeometry(1.5, 2.6, 7).translate(0, 2.5, 0);
    const fTopGeo = new THREE.ConeGeometry(1.05, 2.3, 7).translate(0, 4.1, 0);
    geometries.push(trunkGeo, fLowGeo, fTopGeo);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
    const fLowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
    const fTopMat = new THREE.MeshStandardMaterial({
      color: kind === 'spruce' ? 0xdde9f2 : 0xffffff,
      roughness: kind === 'spruce' ? 0.68 : 0.82,
    });
    materials.push(trunkMat, fLowMat, fTopMat);
    const n = list.length;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    const fLow = new THREE.InstancedMesh(fLowGeo, fLowMat, n);
    const fTop = new THREE.InstancedMesh(fTopGeo, fTopMat, n);
    trunks.castShadow = fLow.castShadow = fTop.castShadow = true;
    const palette =
      kind === 'spruce'
        ? [0x2a453e, 0x32524a, 0x243b36, 0x3c5c52]
        : kind === 'coastal'
          ? [0x2e6b34, 0x3b7d3b, 0x265c2e, 0x468740]
          : [0x3d5c38, 0x4b6b3e, 0x2f4d31, 0x556e3f];
    for (let i = 0; i < n; i++) {
      const t = list[i];
      dummy.position.set(t.x, heightAt(t.x, t.z) - 0.05, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      fLow.setMatrixAt(i, dummy.matrix);
      fTop.setMatrixAt(i, dummy.matrix);
      color.setHex(palette[Math.floor(t.tint * palette.length) % palette.length]);
      fLow.setColorAt(i, color);
      if (kind !== 'spruce') {
        color.offsetHSL(0.01, 0.04, 0.05);
        fTop.setColorAt(i, color);
      }
    }
    trunks.instanceMatrix.needsUpdate = fLow.instanceMatrix.needsUpdate = fTop.instanceMatrix.needsUpdate = true;
    if (fLow.instanceColor) fLow.instanceColor.needsUpdate = true;
    if (fTop.instanceColor) fTop.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    fLow.computeBoundingSphere();
    fTop.computeBoundingSphere();
    registerFogInstanced(trunks, list, 0xffffff);
    registerFogInstanced(fLow, list);
    registerFogInstanced(fTop, list, 0xffffff);
    group.add(trunks, fLow, fTop);
  };

  if (def.foliage === 'earth') {
    spawnOaks(earthOaks);
    spawnConifers(earthPines, 'pine');
    spawnPalms(earthPalms);
    spawnConifers(earthSpruce, 'spruce');
  } else if (def.foliage === 'palm') {
    spawnPalms(treeSpots);
  } else {
    spawnConifers(treeSpots, def.foliage);
  }


  // Biome-tinted instanced boulders on foothills & mountain slopes
  const rockSpots: Array<{ x: number; z: number; sx: number; sy: number; sz: number; rot: number; tint: number }> = [];
  for (let i = 0; i < 360 && rockSpots.length < 145; i++) {
    const x = (rand() - 0.5) * (MAP_HALF_SIZE * 2.35);
    const z = (rand() - 0.5) * (MAP_HALF_SIZE * 2.35);
    const h = heightAt(x, z);
    if (h < 1.2 || h > 16) continue;
    rockSpots.push({
      x,
      z,
      sx: 1.1 + rand() * 2.2,
      sy: 0.7 + rand() * 1.4,
      sz: 1.0 + rand() * 2.0,
      rot: rand() * Math.PI * 2,
      tint: rand(),
    });
  }
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.06, flatShading: true });
  geometries.push(rockGeo);
  materials.push(rockMat);
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockSpots.length);
  rocks.castShadow = rocks.receiveShadow = true;
  for (let i = 0; i < rockSpots.length; i++) {
    const r = rockSpots[i];
    dummy.position.set(r.x, heightAt(r.x, r.z) + r.sy * 0.22, r.z);
    dummy.rotation.set(rand() * 0.4, r.rot, rand() * 0.4);
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    const s = 0.42 + r.tint * 0.18;
    if (mapId === 'desert') color.setRGB(s * 1.25, s * 0.76, s * 0.52);
    else if (mapId === 'tundra') color.setRGB(s * 0.78, s * 0.86, s * 0.94);
    else color.setRGB(s, s * 0.96, s * 0.9);
    rocks.setColorAt(i, color);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  registerFogInstanced(rocks, rockSpots);
  group.add(rocks);

  const fogColorTmp = new THREE.Color();
  const updateFoliageFog = (getState: (x: number, z: number) => 0 | 1 | 2) => {
    for (let t = 0; t < fogTargets.length; t++) {
      const target = fogTargets[t];
      const { mesh, coords, base } = target;
      const n = coords.length >> 1;
      for (let i = 0; i < n; i++) {
        const st = getState(coords[i * 2], coords[i * 2 + 1]);
        const mul = st === 2 ? 1.0 : st === 1 ? 0.44 : 0.05;
        fogColorTmp.setRGB(base[i * 3] * mul, base[i * 3 + 1] * mul, base[i * 3 + 2] * mul);
        mesh.setColorAt(i, fogColorTmp);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };

  // Lightweight 80x80 A* waypoint pathfinder for water maps (Earth, Coastal, Desert)
  const GRID = 80;
  const span = MAP_HALF_SIZE * 2;
  const cellSize = span / GRID;
  const walkable = def.hasWater ? new Uint8Array(GRID * GRID) : null;
  if (walkable) {
    for (let gz = 0; gz < GRID; gz++) {
      const wz = -MAP_HALF_SIZE + (gz + 0.5) * cellSize;
      for (let gx = 0; gx < GRID; gx++) {
        const wx = -MAP_HALF_SIZE + (gx + 0.5) * cellSize;
        walkable[gz * GRID + gx] = isWaterAt(wx, wz) ? 0 : 1;
      }
    }
  }
  const gScore = new Float32Array(GRID * GRID);
  const fScore = new Float32Array(GRID * GRID);
  const parent = new Int16Array(GRID * GRID);
  const state = new Uint8Array(GRID * GRID); // 0 unseen, 1 open, 2 closed

  const toCell = (w: number) => Math.max(0, Math.min(GRID - 1, Math.floor((w + MAP_HALF_SIZE) / cellSize)));
  const toWorld = (c: number) => -MAP_HALF_SIZE + (c + 0.5) * cellSize;
  const lineClear = (x1: number, z1: number, x2: number, z2: number): boolean => {
    const d = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(4, Math.ceil(d / 2.8));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (isWaterAt(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t)) return false;
    }
    return true;
  };
  const snapWalkable = (cx: number, cz: number): number => {
    if (!walkable) return -1;
    if (walkable[cz * GRID + cx]) return cz * GRID + cx;
    for (let rad = 1; rad <= 6; rad++) {
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.abs(dx) !== rad && Math.abs(dz) !== rad) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= GRID || nz >= GRID) continue;
          if (walkable[nz * GRID + nx]) return nz * GRID + nx;
        }
      }
    }
    return -1;
  };

  const findPath = (sx: number, sz: number, tx: number, tz: number): Array<[number, number]> => {
    if (!walkable || lineClear(sx, sz, tx, tz)) return [[tx, tz]];
    const startIdx = snapWalkable(toCell(sx), toCell(sz));
    const goalIdx = snapWalkable(toCell(tx), toCell(tz));
    if (startIdx < 0 || goalIdx < 0 || startIdx === goalIdx) return [[tx, tz]];

    gScore.fill(1e9);
    fScore.fill(1e9);
    parent.fill(-1);
    state.fill(0);

    const gxGoal = goalIdx % GRID;
    const gzGoal = (goalIdx / GRID) | 0;
    const heap: number[] = [startIdx];
    const heapPush = (node: number) => {
      heap.push(node);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (fScore[heap[p]] <= fScore[heap[i]]) break;
        const tmp = heap[p];
        heap[p] = heap[i];
        heap[i] = tmp;
        i = p;
      }
    };
    const heapPop = (): number => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        const n = heap.length;
        while (true) {
          let s = i;
          const l = (i << 1) + 1;
          const r = l + 1;
          if (l < n && fScore[heap[l]] < fScore[heap[s]]) s = l;
          if (r < n && fScore[heap[r]] < fScore[heap[s]]) s = r;
          if (s === i) break;
          const tmp = heap[i];
          heap[i] = heap[s];
          heap[s] = tmp;
          i = s;
        }
      }
      return top;
    };

    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot((startIdx % GRID) - gxGoal, ((startIdx / GRID) | 0) - gzGoal);
    state[startIdx] = 1;

    const dirs: ReadonlyArray<readonly [number, number, number]> = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [-1, 1, 1.414],
      [1, -1, 1.414],
      [-1, -1, 1.414],
    ];

    let found = false;
    let iter = 0;
    while (heap.length > 0 && iter < 4400) {
      iter++;
      const cur = heapPop();
      if (cur === goalIdx) {
        found = true;
        break;
      }
      if (state[cur] === 2) continue;
      state[cur] = 2;
      const cx = cur % GRID;
      const cz = (cur / GRID) | 0;
      const cg = gScore[cur];

      for (let d = 0; d < 8; d++) {
        const [dx, dz, cost] = dirs[d];
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= GRID || nz >= GRID) continue;
        const ni = nz * GRID + nx;
        if (state[ni] === 2 || !walkable[ni]) continue;
        if (dx !== 0 && dz !== 0 && (!walkable[cz * GRID + nx] || !walkable[nz * GRID + cx])) continue;
        const ng = cg + cost;
        if (ng < gScore[ni]) {
          parent[ni] = cur;
          gScore[ni] = ng;
          fScore[ni] = ng + Math.hypot(nx - gxGoal, nz - gzGoal);
          state[ni] = 1;
          heapPush(ni);
        }
      }
    }

    if (!found) return [[toWorld(gxGoal), toWorld(gzGoal)]];
    const raw: Array<[number, number]> = [];
    let cur = goalIdx;
    while (cur >= 0 && cur !== startIdx) {
      raw.push([toWorld(cur % GRID), toWorld((cur / GRID) | 0)]);
      cur = parent[cur];
    }
    raw.reverse();
    if (raw.length === 0) return [[tx, tz]];
    if (!isWaterAt(tx, tz)) raw[raw.length - 1] = [tx, tz];

    // String-pull / line-of-sight smoothing for crisp diagonal movement
    const smooth: Array<[number, number]> = [];
    let anchorX = sx;
    let anchorZ = sz;
    let i = 0;
    while (i < raw.length) {
      let far = i;
      for (let j = raw.length - 1; j > i; j--) {
        if (lineClear(anchorX, anchorZ, raw[j][0], raw[j][1])) {
          far = j;
          break;
        }
      }
      smooth.push(raw[far]);
      anchorX = raw[far][0];
      anchorZ = raw[far][1];
      i = far + 1;
    }
    return smooth;
  };

  return {
    mapId,
    group,
    groundMesh,
    minimapBase,
    heightAt,
    isWaterAt,
    isBuildable,
    findPath,
    updateFoliageFog,
    dispose: () => {
      sky.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
