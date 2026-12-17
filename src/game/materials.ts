import * as THREE from 'three';
import { FACTION_COLORS } from './config';
import type { Faction } from './types';

function makeRng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(8, 12, 18, 0.58)');
  grad.addColorStop(0.55, 'rgba(8, 12, 18, 0.3)');
  grad.addColorStop(1, 'rgba(8, 12, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Paired military composite-armor texture (subtle camo mottling, welded panel seams, rivets, weathering) */
function createArmorTextures(
  baseRgb: [number, number, number],
  camoRgb: [number, number, number],
  anisotropy: number,
  seed: number,
): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const rand = makeRng(seed);

  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const btx = bCanvas.getContext('2d')!;

  ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, size, size);

  // Subtle angular modern NATO-style camouflage patches
  for (let i = 0; i < 18; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rx = 24 + rand() * 52;
    const ry = 18 + rand() * 38;
    const alpha = 0.22 + rand() * 0.22;
    ctx.fillStyle = `rgba(${camoRgb[0]},${camoRgb[1]},${camoRgb[2]},${alpha})`;
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.6, cy - ry * 0.4);
    ctx.lineTo(cx + rx * 0.5, cy - ry * 0.6);
    ctx.lineTo(cx + rx * 0.8, cy + ry * 0.2);
    ctx.lineTo(cx + rx * 0.1, cy + ry * 0.7);
    ctx.lineTo(cx - rx * 0.7, cy + ry * 0.4);
    ctx.closePath();
    ctx.fill();
  }

  // Fine metallic micro-grain & dust weathering
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const d = (rand() - 0.5) * 24;
    ctx.fillStyle = d > 0 ? `rgba(255,255,255,${d / 280})` : `rgba(0,0,0,${-d / 240})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Welded armor panel seams + specular edge highlights
  ctx.strokeStyle = 'rgba(15, 18, 22, 0.55)';
  ctx.lineWidth = 2;
  btx.strokeStyle = '#303030';
  btx.lineWidth = 3;
  const grid = [0, 64, 128, 192, 256];
  for (const p of grid) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    btx.beginPath();
    btx.moveTo(p, 0);
    btx.lineTo(p, size);
    btx.stroke();
    btx.beginPath();
    btx.moveTo(0, p);
    btx.lineTo(size, p);
    btx.stroke();
  }

  // Rivets along panel corners & edges
  ctx.fillStyle = 'rgba(220, 230, 240, 0.35)';
  btx.fillStyle = '#d8d8d8';
  for (let gx = 0; gx < size; gx += 64) {
    for (let gy = 0; gy < size; gy += 64) {
      for (const [rx, ry] of [
        [7, 7],
        [57, 7],
        [7, 57],
        [57, 57],
        [32, 7],
        [32, 57],
      ]) {
        ctx.beginPath();
        ctx.arc(gx + rx, gy + ry, 1.5, 0, Math.PI * 2);
        ctx.fill();
        btx.beginPath();
        btx.arc(gx + rx, gy + ry, 2.0, 0, Math.PI * 2);
        btx.fill();
      }
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = anisotropy;

  return { map, bump };
}

/** Segmented rubber/steel tank track links */
function createTrackTextures(anisotropy: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = w;
  b.height = h;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = '#1b1e21';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#242424';
  btx.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y += 16) {
    // Steel connector bar
    ctx.fillStyle = '#383d42';
    ctx.fillRect(4, y + 2, w - 8, 11);
    btx.fillStyle = '#9a9a9a';
    btx.fillRect(4, y + 2, w - 8, 11);
    // Dual dark rubber tread pads
    ctx.fillStyle = '#16181a';
    ctx.fillRect(10, y + 3, 46, 9);
    ctx.fillRect(w - 56, y + 3, 46, 9);
    btx.fillStyle = '#e6e6e6';
    btx.fillRect(10, y + 3, 46, 9);
    btx.fillRect(w - 56, y + 3, 46, 9);
    // Subtle dusty wear
    ctx.fillStyle = 'rgba(130, 118, 96, 0.16)';
    ctx.fillRect(0, y + 13, w, 3);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 3);
  map.anisotropy = anisotropy;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1, 3);
  bump.anisotropy = anisotropy;

  return { map, bump };
}

/** Weathered architectural concrete pad */
function createConcreteTextures(anisotropy: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const rand = makeRng(1337);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = '#98a0a6';
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, size, size);

  for (let i = 0; i < 5200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(126 + rand() * 48);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);
    const bv = Math.floor(105 + rand() * 46);
    btx.fillStyle = `rgb(${bv},${bv},${bv})`;
    btx.fillRect(x, y, 2, 2);
  }

  // Subtle weathered oil/dirt stains
  for (let i = 0; i < 10; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 14 + rand() * 32;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(52, 56, 58, 0.22)');
    g.addColorStop(1, 'rgba(52, 56, 58, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Expansion joint seams
  ctx.strokeStyle = 'rgba(42, 48, 54, 0.45)';
  ctx.lineWidth = 2;
  btx.strokeStyle = '#363636';
  btx.lineWidth = 3;
  for (let p = 0; p <= size; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    btx.beginPath();
    btx.moveTo(p, 0);
    btx.lineTo(p, size);
    btx.stroke();
    btx.beginPath();
    btx.moveTo(0, p);
    btx.lineTo(size, p);
    btx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = anisotropy;

  return { map, bump };
}

/** Ribbed modern architectural wall cladding */
function createFacadeTextures(
  wallHex: string,
  anisotropy: number,
): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, size, size);
  btx.fillStyle = '#888888';
  btx.fillRect(0, 0, size, size);

  // Vertical architectural concrete/steel panel ribs
  for (let x = 0; x < size; x += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(x + 2, 0, 1, size);
    btx.fillStyle = '#404040';
    btx.fillRect(x, 0, 2, size);
  }
  for (let y = 0; y < size; y += 64) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, y, size, 2);
    btx.fillStyle = '#404040';
    btx.fillRect(0, y, size, 2);
  }
  // Ambient occlusion grime at bottom edge
  const g = ctx.createLinearGradient(0, size - 48, 0, size);
  g.addColorStop(0, 'rgba(20, 24, 28, 0)');
  g.addColorStop(1, 'rgba(20, 24, 28, 0.34)');
  ctx.fillStyle = g;
  ctx.fillRect(0, size - 48, size, 48);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = anisotropy;
  return { map, bump };
}

/** Corrugated industrial steel cladding */
function createCorrugatedTextures(hex: string, anisotropy: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 8) {
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(x, 0, 3, size);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(x + 4, 0, 3, size);
    btx.fillStyle = '#d4d4d4';
    btx.fillRect(x, 0, 4, size);
    btx.fillStyle = '#383838';
    btx.fillRect(x + 4, 0, 4, size);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1);
  map.anisotropy = anisotropy;
  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 1);
  bump.anisotropy = anisotropy;
  return { map, bump };
}

function createHazardTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e5a014';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#1b1f25';
  for (let i = -size; i < size * 2; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - size, size);
    ctx.lineTo(i - size + 16, size);
    ctx.lineTo(i + 16, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

function createHelipadTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const rand = makeRng(4411);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4c535a';
  ctx.fillRect(0, 0, size, size);

  // Asphalt grain
  for (let i = 0; i < 6500; i++) {
    const v = Math.floor(54 + rand() * 32);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  // Concrete outer collar
  ctx.strokeStyle = '#7c848c';
  ctx.lineWidth = 26;
  ctx.strokeRect(13, 13, size - 26, size - 26);

  // Subtle weathered tire/exhaust smudge in center
  const g = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, 145);
  g.addColorStop(0, 'rgba(18, 20, 22, 0.34)');
  g.addColorStop(1, 'rgba(18, 20, 22, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Dashed amber safety box
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 8;
  ctx.setLineDash([28, 16]);
  ctx.strokeRect(48, 48, size - 96, size - 96);
  ctx.setLineDash([]);

  // Touchdown aiming circle
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 136, 0, Math.PI * 2);
  ctx.stroke();

  // Inner yellow ring
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 114, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp H mark
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(size / 2 - 66, size / 2 - 78, 28, 156);
  ctx.fillRect(size / 2 + 38, size / 2 - 78, 28, 156);
  ctx.fillRect(size / 2 - 66, size / 2 - 16, 132, 32);

  // Approach chevron ticks
  ctx.fillStyle = '#f8fafc';
  for (const ang of [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2]) {
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(ang);
    ctx.fillRect(-10, -190, 20, 28);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createSolarTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#102849';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#6ea0d8';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= size; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }
  for (let j = 0; j <= size; j += 32) {
    ctx.beginPath();
    ctx.moveTo(0, j);
    ctx.lineTo(size, j);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createWaterRippleTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  const rand = makeRng(7721);
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 12 + rand() * 34;
    const h = 3 + rand() * 6;
    const v = rand() > 0.5 ? '#c0c0c0' : '#4a4a4a';
    ctx.fillStyle = v;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, rand() * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = anisotropy;
  return tex;
}

/** Crisp international medical red cross emblem on white tactical backing */
function createMedicalCrossTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f6f8fa';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, size - 20, size - 20);
  ctx.fillStyle = '#dc2626';
  const arm = 156;
  const thick = 56;
  ctx.fillRect((size - thick) / 2, (size - arm) / 2, thick, arm);
  ctx.fillRect((size - arm) / 2, (size - thick) / 2, arm, thick);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export interface FactionMaterialSet {
  primary: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  hull: THREE.MeshStandardMaterial;
  hullDark: THREE.MeshStandardMaterial;
  era: THREE.MeshStandardMaterial;
  flag: THREE.MeshStandardMaterial;
  selectRing: THREE.MeshBasicMaterial;
}

export class MaterialLibrary {
  readonly textures: THREE.Texture[] = [];
  readonly materials: THREE.Material[] = [];

  readonly faction: Record<Faction, FactionMaterialSet>;
  readonly concrete: THREE.MeshStandardMaterial;
  readonly concreteDark: THREE.MeshStandardMaterial;
  readonly facadeLight: THREE.MeshStandardMaterial;
  readonly facadeDark: THREE.MeshStandardMaterial;
  readonly corrugated: THREE.MeshStandardMaterial;
  readonly corrugatedKhaki: THREE.MeshStandardMaterial;
  readonly steel: THREE.MeshStandardMaterial;
  readonly gunmetal: THREE.MeshStandardMaterial;
  readonly steelDark: THREE.MeshStandardMaterial;
  readonly chrome: THREE.MeshStandardMaterial;
  readonly copper: THREE.MeshStandardMaterial;
  readonly rubber: THREE.MeshStandardMaterial;
  readonly track: THREE.MeshStandardMaterial;
  readonly glass: THREE.MeshPhysicalMaterial;
  readonly aviatorGlass: THREE.MeshPhysicalMaterial;
  readonly greenhouse: THREE.MeshPhysicalMaterial;
  readonly solar: THREE.MeshStandardMaterial;
  readonly hazard: THREE.MeshStandardMaterial;
  readonly helipad: THREE.MeshStandardMaterial;
  readonly skin: THREE.MeshStandardMaterial;
  readonly khaki: THREE.MeshStandardMaterial;
  readonly oliveDrab: THREE.MeshStandardMaterial;
  readonly crateOlive: THREE.MeshStandardMaterial;
  readonly crateTan: THREE.MeshStandardMaterial;
  readonly crateBlue: THREE.MeshStandardMaterial;
  readonly woodPallet: THREE.MeshStandardMaterial;
  readonly tarp: THREE.MeshStandardMaterial;
  readonly cropGreen: THREE.MeshStandardMaterial;
  readonly oreMetal: THREE.MeshStandardMaterial;
  readonly oreRock: THREE.MeshStandardMaterial;
  readonly oilPool: THREE.MeshStandardMaterial;
  readonly sandbag: THREE.MeshStandardMaterial;
  readonly ember: THREE.MeshStandardMaterial;
  readonly amberLight: THREE.MeshStandardMaterial;
  readonly redBeacon: THREE.MeshBasicMaterial;
  readonly greenBeacon: THREE.MeshBasicMaterial;
  readonly headlight: THREE.MeshBasicMaterial;
  readonly taillight: THREE.MeshBasicMaterial;
  readonly scaffold: THREE.MeshStandardMaterial;
  readonly contactShadow: THREE.MeshBasicMaterial;
  readonly ghostValid: THREE.MeshStandardMaterial;
  readonly ghostInvalid: THREE.MeshStandardMaterial;
  readonly hitProxy: THREE.MeshBasicMaterial;
  readonly whiteWall: THREE.MeshStandardMaterial;
  readonly siloWhite: THREE.MeshStandardMaterial;
  readonly medicalWhite: THREE.MeshStandardMaterial;
  readonly medicalRed: THREE.MeshStandardMaterial;
  readonly medicalTeal: THREE.MeshStandardMaterial;
  readonly medicalCrossMat: THREE.MeshStandardMaterial;
  readonly blueBeacon: THREE.MeshBasicMaterial;
  readonly wheatGold: THREE.MeshStandardMaterial;
  readonly brickWarm: THREE.MeshStandardMaterial;
  readonly timberBark: THREE.MeshStandardMaterial;
  readonly burlap: THREE.MeshStandardMaterial;
  readonly ghillie: THREE.MeshStandardMaterial;
  readonly soilDark: THREE.MeshStandardMaterial;
  readonly selectHover: THREE.MeshBasicMaterial;
  readonly waterBump: THREE.CanvasTexture;

  constructor(anisotropy: number) {
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      this.textures.push(t);
      return t;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    const shadowTex = trackTex(createContactShadowTexture());
    const concreteSet = createConcreteTextures(anisotropy);
    trackTex(concreteSet.map);
    trackTex(concreteSet.bump);

    const trackSet = createTrackTextures(anisotropy);
    trackTex(trackSet.map);
    trackTex(trackSet.bump);

    const facadeLightSet = createFacadeTextures('#cfd5dc', anisotropy);
    trackTex(facadeLightSet.map);
    trackTex(facadeLightSet.bump);

    const facadeDarkSet = createFacadeTextures('#5f6871', anisotropy);
    trackTex(facadeDarkSet.map);
    trackTex(facadeDarkSet.bump);

    const corrSteel = createCorrugatedTextures('#646d76', anisotropy);
    trackTex(corrSteel.map);
    trackTex(corrSteel.bump);

    const corrKhaki = createCorrugatedTextures('#73755a', anisotropy);
    trackTex(corrKhaki.map);
    trackTex(corrKhaki.bump);

    const hazardTex = trackTex(createHazardTexture(anisotropy));
    const helipadTex = trackTex(createHelipadTexture(anisotropy));
    const solarTex = trackTex(createSolarTexture(anisotropy));
    const medicalCrossTex = trackTex(createMedicalCrossTexture(anisotropy));
    this.waterBump = trackTex(createWaterRippleTexture(anisotropy));

    const playerArmor = createArmorTextures([118, 126, 118], [86, 94, 88], anisotropy, 301);
    const playerArmorDark = createArmorTextures([70, 78, 86], [52, 58, 66], anisotropy, 302);
    const enemyArmor = createArmorTextures([102, 92, 86], [70, 62, 58], anisotropy, 401);
    const enemyArmorDark = createArmorTextures([60, 54, 52], [42, 38, 36], anisotropy, 402);
    trackTex(playerArmor.map);
    trackTex(playerArmor.bump);
    trackTex(playerArmorDark.map);
    trackTex(playerArmorDark.bump);
    trackTex(enemyArmor.map);
    trackTex(enemyArmor.bump);
    trackTex(enemyArmorDark.map);
    trackTex(enemyArmorDark.bump);

    const makeFaction = (
      key: Faction,
      armor: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture },
      armorDark: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture },
    ): FactionMaterialSet => {
      const cfg = FACTION_COLORS[key];
      return {
        primary: trackMat(
          new THREE.MeshStandardMaterial({ color: cfg.primary, roughness: 0.44, metalness: 0.22 }),
        ),
        accent: trackMat(
          new THREE.MeshStandardMaterial({
            color: cfg.accent,
            emissive: cfg.primary,
            emissiveIntensity: 0.45,
            roughness: 0.24,
            metalness: 0.4,
          }),
        ),
        hull: trackMat(
          new THREE.MeshStandardMaterial({
            map: armor.map,
            bumpMap: armor.bump,
            bumpScale: 0.045,
            roughness: 0.58,
            metalness: 0.46,
          }),
        ),
        hullDark: trackMat(
          new THREE.MeshStandardMaterial({
            map: armorDark.map,
            bumpMap: armorDark.bump,
            bumpScale: 0.04,
            roughness: 0.62,
            metalness: 0.52,
          }),
        ),
        era: trackMat(
          new THREE.MeshStandardMaterial({
            color: key === 'player' ? 0x525d56 : 0x4e433e,
            roughness: 0.72,
            metalness: 0.34,
          }),
        ),
        flag: trackMat(
          new THREE.MeshStandardMaterial({
            color: cfg.primary,
            roughness: 0.8,
            metalness: 0.04,
            side: THREE.DoubleSide,
          }),
        ),
        selectRing: trackMat(
          new THREE.MeshBasicMaterial({
            color: key === 'player' ? 0x38bdf8 : 0xf87171,
            transparent: true,
            opacity: 0.92,
            side: THREE.DoubleSide,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        ),
      };
    };

    this.faction = {
      player: makeFaction('player', playerArmor, playerArmorDark),
      enemy: makeFaction('enemy', enemyArmor, enemyArmorDark),
    };

    this.concrete = trackMat(
      new THREE.MeshStandardMaterial({
        map: concreteSet.map,
        bumpMap: concreteSet.bump,
        bumpScale: 0.05,
        roughness: 0.88,
        metalness: 0.05,
      }),
    );
    this.concreteDark = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x626a72, roughness: 0.9, metalness: 0.08 }),
    );
    this.facadeLight = trackMat(
      new THREE.MeshStandardMaterial({
        map: facadeLightSet.map,
        bumpMap: facadeLightSet.bump,
        bumpScale: 0.04,
        roughness: 0.74,
        metalness: 0.12,
      }),
    );
    this.facadeDark = trackMat(
      new THREE.MeshStandardMaterial({
        map: facadeDarkSet.map,
        bumpMap: facadeDarkSet.bump,
        bumpScale: 0.04,
        roughness: 0.78,
        metalness: 0.18,
      }),
    );
    this.corrugated = trackMat(
      new THREE.MeshStandardMaterial({
        map: corrSteel.map,
        bumpMap: corrSteel.bump,
        bumpScale: 0.06,
        roughness: 0.56,
        metalness: 0.58,
      }),
    );
    this.corrugatedKhaki = trackMat(
      new THREE.MeshStandardMaterial({
        map: corrKhaki.map,
        bumpMap: corrKhaki.bump,
        bumpScale: 0.05,
        roughness: 0.76,
        metalness: 0.14,
      }),
    );
    this.whiteWall = trackMat(new THREE.MeshStandardMaterial({ color: 0xd5dbe1, roughness: 0.74, metalness: 0.08 }));
    this.siloWhite = trackMat(new THREE.MeshStandardMaterial({ color: 0xe3e7eb, roughness: 0.34, metalness: 0.44 }));
    this.steel = trackMat(new THREE.MeshStandardMaterial({ color: 0x8e99a4, roughness: 0.32, metalness: 0.84 }));
    this.gunmetal = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4249, roughness: 0.24, metalness: 0.9 }));
    this.steelDark = trackMat(new THREE.MeshStandardMaterial({ color: 0x262c33, roughness: 0.4, metalness: 0.78 }));
    this.chrome = trackMat(new THREE.MeshStandardMaterial({ color: 0xd6e0ea, roughness: 0.14, metalness: 0.94 }));
    this.copper = trackMat(new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.26, metalness: 0.86 }));
    this.rubber = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.94, metalness: 0.06 }));
    this.track = trackMat(
      new THREE.MeshStandardMaterial({
        map: trackSet.map,
        bumpMap: trackSet.bump,
        bumpScale: 0.09,
        roughness: 0.88,
        metalness: 0.28,
      }),
    );
    this.glass = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x173752,
        roughness: 0.08,
        metalness: 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        reflectivity: 0.95,
      }),
    );
    this.aviatorGlass = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x132636,
        roughness: 0.06,
        metalness: 0.48,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        reflectivity: 1.0,
      }),
    );
    this.greenhouse = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x9cd4c9,
        roughness: 0.12,
        metalness: 0.06,
        transparent: true,
        opacity: 0.48,
        clearcoat: 0.9,
        depthWrite: false,
      }),
    );
    this.solar = trackMat(new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.2, metalness: 0.6 }));
    this.hazard = trackMat(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.58, metalness: 0.15 }));
    this.helipad = trackMat(new THREE.MeshStandardMaterial({ map: helipadTex, roughness: 0.84, metalness: 0.08 }));
    this.skin = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a17a, roughness: 0.84, metalness: 0.0 }));
    this.khaki = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b6f54, roughness: 0.84, metalness: 0.04 }));
    this.oliveDrab = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b563c, roughness: 0.82, metalness: 0.1 }));
    this.crateOlive = trackMat(new THREE.MeshStandardMaterial({ color: 0x4c653e, roughness: 0.72, metalness: 0.14 }));
    this.crateTan = trackMat(new THREE.MeshStandardMaterial({ color: 0xb69461, roughness: 0.78, metalness: 0.06 }));
    this.crateBlue = trackMat(new THREE.MeshStandardMaterial({ color: 0x2d6496, roughness: 0.52, metalness: 0.28 }));
    this.woodPallet = trackMat(new THREE.MeshStandardMaterial({ color: 0x8f6b43, roughness: 0.9, metalness: 0.0 }));
    this.tarp = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c644d, roughness: 0.92, metalness: 0.02 }));
    this.cropGreen = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b8c3f, roughness: 0.86, metalness: 0.0 }));
    this.oreMetal = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8096ad, roughness: 0.3, metalness: 0.82, flatShading: true }),
    );
    this.oreRock = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4d5257, roughness: 0.9, metalness: 0.12, flatShading: true }),
    );
    this.oilPool = trackMat(new THREE.MeshStandardMaterial({ color: 0x0d1014, roughness: 0.1, metalness: 0.42 }));
    this.sandbag = trackMat(new THREE.MeshStandardMaterial({ color: 0xb9a17a, roughness: 0.95, metalness: 0.0 }));
    this.ember = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff922b,
        emissive: 0xff5500,
        emissiveIntensity: 1.7,
        roughness: 0.28,
      }),
    );
    this.amberLight = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.95,
        roughness: 0.22,
      }),
    );
    this.redBeacon = trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    this.blueBeacon = trackMat(new THREE.MeshBasicMaterial({ color: 0x2563eb }));
    this.greenBeacon = trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    this.medicalWhite = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.42, metalness: 0.08 }));
    this.medicalRed = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x7f1d1d, emissiveIntensity: 0.25, roughness: 0.36, metalness: 0.1 }),
    );
    this.medicalTeal = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.48, metalness: 0.14 }));
    this.medicalCrossMat = trackMat(
      new THREE.MeshStandardMaterial({ map: medicalCrossTex, roughness: 0.4, metalness: 0.06 }),
    );
    this.wheatGold = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9a841, roughness: 0.88, metalness: 0.02 }));
    this.brickWarm = trackMat(new THREE.MeshStandardMaterial({ color: 0x9a4b36, roughness: 0.86, metalness: 0.04 }));
    this.timberBark = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b472a, roughness: 0.94, metalness: 0.0 }));
    this.burlap = trackMat(new THREE.MeshStandardMaterial({ color: 0xc9b086, roughness: 0.95, metalness: 0.0 }));
    this.ghillie = trackMat(new THREE.MeshStandardMaterial({ color: 0x445234, roughness: 0.95, metalness: 0.02 }));
    this.soilDark = trackMat(new THREE.MeshStandardMaterial({ color: 0x4f3b28, roughness: 0.96, metalness: 0.0 }));
    this.headlight = trackMat(new THREE.MeshBasicMaterial({ color: 0xfefce8 }));
    this.taillight = trackMat(new THREE.MeshBasicMaterial({ color: 0xdc2626 }));
    this.scaffold = trackMat(new THREE.MeshStandardMaterial({ color: 0xd99b1e, roughness: 0.52, metalness: 0.48 }));
    this.contactShadow = trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    this.ghostValid = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x15803d,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      }),
    );
    this.ghostInvalid = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x991b1b,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    this.hitProxy = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    this.selectHover = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
  }

  dispose(): void {
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
