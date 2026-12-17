import * as THREE from 'three';
import { MAP_HALF_SIZE, TERRAIN_SIZE } from './config';

const FOG_GRID = 128;
const UNEXPLORED_ALPHA = 0.94;
const EXPLORED_ALPHA = 0.48;
const FOG_R = 7;
const FOG_G = 11;
const FOG_B = 19;

export type VisionState = 0 | 1 | 2; // 0 = unexplored, 1 = explored shroud, 2 = currently visible

export class FogOfWar {
  private explored = new Uint8Array(FOG_GRID * FOG_GRID);
  private visible = new Uint8Array(FOG_GRID * FOG_GRID);
  private display = new Float32Array(FOG_GRID * FOG_GRID);
  private texBytes = new Uint8Array(FOG_GRID * FOG_GRID * 4);
  private texture: THREE.DataTexture;
  private mesh: THREE.Mesh;
  private geo: THREE.PlaneGeometry;
  private mat: THREE.MeshBasicMaterial;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private minimapImg: ImageData;
  private enabled = false;
  private exploredCount = 0;

  constructor() {
    this.display.fill(UNEXPLORED_ALPHA);

    this.texture = new THREE.DataTexture(this.texBytes, FOG_GRID, FOG_GRID, THREE.RGBAFormat);
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.flipY = false;
    this.texture.generateMipmaps = false;

    this.geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 128, 128);
    this.geo.rotateX(-Math.PI / 2);

    // Map UVs strictly onto [-MAP_HALF_SIZE, +MAP_HALF_SIZE]; outer rim clamps to dark edge pixel
    const span = MAP_HALF_SIZE * 2;
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const uv = this.geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      uv.setXY(i, (wx + MAP_HALF_SIZE) / span, (wz + MAP_HALF_SIZE) / span);
    }
    uv.needsUpdate = true;

    this.mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;

    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.width = FOG_GRID;
    this.minimapCanvas.height = FOG_GRID;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.minimapImg = this.minimapCtx.createImageData(FOG_GRID, FOG_GRID);

    this.flushTexture(true);
  }

  get object(): THREE.Mesh {
    return this.mesh;
  }

  get minimapOverlay(): HTMLCanvasElement {
    return this.minimapCanvas;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.mesh.visible = enabled;
  }

  conformToTerrain(heightAt: (x: number, z: number) => number, waterLevel: number, hasWater: boolean): void {
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const minFloor = hasWater ? waterLevel : -20;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const h = Math.max(minFloor, heightAt(wx, wz));
      pos.setY(i, h + 0.62);
    }
    pos.needsUpdate = true;
  }

  reset(): void {
    this.explored.fill(0);
    this.visible.fill(0);
    this.display.fill(UNEXPLORED_ALPHA);
    this.exploredCount = 0;
    this.flushTexture(true);
  }

  beginReveal(): void {
    this.visible.fill(0);
  }

  revealCircle(wx: number, wz: number, radius: number): void {
    const span = MAP_HALF_SIZE * 2;
    const cellSize = span / FOG_GRID;
    const cx = (wx + MAP_HALF_SIZE) / cellSize;
    const cz = (wz + MAP_HALF_SIZE) / cellSize;
    const rCells = radius / cellSize;
    const rSq = rCells * rCells;

    // Leave 1-cell dark border so outer TERRAIN_SIZE clamps smoothly into darkness
    const minX = Math.max(1, Math.floor(cx - rCells));
    const maxX = Math.min(FOG_GRID - 2, Math.ceil(cx + rCells));
    const minZ = Math.max(1, Math.floor(cz - rCells));
    const maxZ = Math.min(FOG_GRID - 2, Math.ceil(cz + rCells));

    for (let gz = minZ; gz <= maxZ; gz++) {
      const dz = gz + 0.5 - cz;
      const dzSq = dz * dz;
      const row = gz * FOG_GRID;
      for (let gx = minX; gx <= maxX; gx++) {
        const dx = gx + 0.5 - cx;
        if (dx * dx + dzSq <= rSq) {
          const idx = row + gx;
          this.visible[idx] = 1;
          if (this.explored[idx] === 0) {
            this.explored[idx] = 1;
            this.exploredCount++;
          }
        }
      }
    }
  }

  commitReveal(instant = false): void {
    this.flushTexture(instant);
  }

  private flushTexture(instant: boolean): void {
    const blend = instant ? 1 : 0.42;
    const total = FOG_GRID * FOG_GRID;
    const bytes = this.texBytes;
    const mm = this.minimapImg.data;
    const disp = this.display;
    const vis = this.visible;
    const exp = this.explored;

    for (let i = 0; i < total; i++) {
      const target = vis[i] ? 0 : exp[i] ? EXPLORED_ALPHA : UNEXPLORED_ALPHA;
      const next = instant ? target : disp[i] + (target - disp[i]) * blend;
      disp[i] = next;
      const alphaByte = Math.max(0, Math.min(255, Math.round(next * 255)));
      const p = i * 4;
      bytes[p] = FOG_R;
      bytes[p + 1] = FOG_G;
      bytes[p + 2] = FOG_B;
      bytes[p + 3] = alphaByte;

      mm[p] = FOG_R;
      mm[p + 1] = FOG_G;
      mm[p + 2] = FOG_B;
      mm[p + 3] = vis[i] ? 0 : exp[i] ? 132 : 238;
    }

    this.texture.needsUpdate = true;
    this.minimapCtx.putImageData(this.minimapImg, 0, 0);
  }

  getStateAt(wx: number, wz: number): VisionState {
    if (!this.enabled) return 2;
    const span = MAP_HALF_SIZE * 2;
    const gx = Math.floor(((wx + MAP_HALF_SIZE) / span) * FOG_GRID);
    const gz = Math.floor(((wz + MAP_HALF_SIZE) / span) * FOG_GRID);
    if (gx < 0 || gz < 0 || gx >= FOG_GRID || gz >= FOG_GRID) return 0;
    const idx = gz * FOG_GRID + gx;
    if (this.visible[idx]) return 2;
    if (this.explored[idx]) return 1;
    return 0;
  }

  isVisible(wx: number, wz: number): boolean {
    return this.getStateAt(wx, wz) === 2;
  }

  isExplored(wx: number, wz: number): boolean {
    return this.getStateAt(wx, wz) >= 1;
  }

  getExploredPercent(): number {
    const inner = (FOG_GRID - 2) * (FOG_GRID - 2);
    return Math.min(100, Math.round((this.exploredCount / inner) * 100));
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.texture.dispose();
  }
}
