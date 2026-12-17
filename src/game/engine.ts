import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AiCommander } from './ai';
import { SoundEngine } from './audio';
import {
  BUILDINGS,
  ERAS,
  FACTION_COLORS,
  HELI_ALTITUDE,
  MAP_HALF_SIZE,
  MAX_POP_CAP,
  RESOURCE_LABELS,
  UNITS,
  UPGRADES,
  canAfford,
  getBuildingVision,
  getUnitVision,
} from './config';
import { FogOfWar } from './fog';
import { MAPS } from './maps';
import { MaterialLibrary } from './materials';
import { ModelFactory, type BuildingRig, type ResourceRig, type UnitRig } from './models';
import { buildTerrain, type TerrainAssets } from './terrain';
import type {
  BuildingType,
  Difficulty,
  EraId,
  Faction,
  FactionState,
  GamePhase,
  HudSnapshot,
  MapId,
  MatchConfig,
  MatchLaunchOptions,
  NetBuildingState,
  NetCommand,
  NetEvent,
  NetMode,
  NetSnapshot,
  NetUnitState,
  ProductionItem,
  ResourceCost,
  ResourcePool,
  ResourceType,
  SelectionBoxRect,
  SelectionBuildingSummary,
  SelectionResourceSummary,
  SelectionUnitSummary,
  ShowcaseAngle,
  Stance,
  ToastMessage,
  UnitCategory,
  UnitType,
  UpgradeType,
} from './types';

type UnitOrderState = 'idle' | 'move' | 'attack_move' | 'attack' | 'gather' | 'return' | 'build' | 'heal';

interface UnitEntity {
  id: number;
  type: UnitType;
  faction: Faction;
  x: number;
  y: number;
  z: number;
  yaw: number;
  turretYaw: number;
  hp: number;
  maxHp: number;
  state: UnitOrderState;
  targetX: number;
  targetZ: number;
  targetUnitId: number | null;
  targetBuildingId: number | null;
  targetResourceId: number | null;
  carryType: ResourceType | null;
  carryAmount: number;
  gatherTimer: number;
  attackCooldown: number;
  healCooldown: number;
  recoil: number;
  walkPhase: number;
  stance: Stance;
  waypoints: Array<[number, number]>;
  pathGoalX: number;
  pathGoalZ: number;
  pathCooldown: number;
  rig: UnitRig;
  lastDamagedAt: number;
  netX?: number;
  netZ?: number;
  netYaw?: number;
  netTurretYaw?: number;
}

interface BuildingEntity {
  id: number;
  type: BuildingType;
  faction: Faction;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  buildProgress: number;
  complete: boolean;
  queue: ProductionItem[];
  rallyX: number;
  rallyZ: number;
  turretYaw: number;
  attackCooldown: number;
  smokeTimer: number;
  healTimer: number;
  rig: BuildingRig;
  lastDamagedAt: number;
}

interface ResourceEntity {
  id: number;
  type: ResourceType;
  x: number;
  y: number;
  z: number;
  remaining: number;
  maxAmount: number;
  rig: ResourceRig;
}

interface ProjectileEntity {
  mesh: THREE.Mesh;
  faction: Faction;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetUnitId: number | null;
  targetBuildingId: number | null;
  progress: number;
  duration: number;
  arcHeight: number;
  damage: number;
  bonusVs?: UnitCategory | 'building';
  bonusMult?: number;
  splashRadius: number;
  kind: 'bullet' | 'shell' | 'rocket';
  smokeTimer: number;
}

interface ParticleEntity {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  gravity: number;
}

interface OrderRingEntity {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

// Reusable scratch math objects to prevent GC inside render/simulation loops
const _vec3 = new THREE.Vector3();
const _vec3b = new THREE.Vector3();
const _mouseNdc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const STATE_LABELS: Record<UnitOrderState, string> = {
  idle: 'جاهز',
  move: 'يتحرك',
  attack_move: 'هجوم متحرك',
  attack: 'يشتبك',
  gather: 'يجمع موارد',
  return: 'يعود للتسليم',
  build: 'يبني / يصلح',
  heal: 'يسعف حليفاً',
};

function disposeObjectGeometries(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry && !mesh.geometry.userData?.shared) {
      mesh.geometry.dispose();
    }
  });
}

function createEmptyFactionState(faction: Faction): FactionState {
  return {
    faction,
    resources: { steel: 500, oil: 280, supplies: 420 },
    era: 1,
    eraAdvancing: false,
    upgrades: { weapons: false, armor: false, economy: false },
    upgradesResearching: { weapons: false, armor: false, economy: false },
    powerProduced: 0,
    powerUsed: 0,
    popUsed: 0,
    popCap: 0,
    stats: {
      unitsTrained: 0,
      unitsLost: 0,
      enemiesDestroyed: 0,
      buildingsBuilt: 0,
      resourcesGathered: 0,
    },
  };
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export interface GameEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onSelectionBox: (rect: SelectionBoxRect) => void;
  onMatchEnd: (victory: boolean, elapsed: number, difficulty: Difficulty, netMode: NetMode) => void;
  onContextError: (message: string) => void;
  onSendNetCommand?: (cmd: NetCommand) => void;
  onSendNetSnapshot?: (snapshot: NetSnapshot) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private overlayCtx: CanvasRenderingContext2D | null = null;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private callbacks: GameEngineCallbacks;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private maxAniso: number;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private mats: MaterialLibrary;
  private models: ModelFactory;
  private terrain!: TerrainAssets;
  private sound: SoundEngine;
  private ai: AiCommander;
  private raycaster = new THREE.Raycaster();

  // Shared VFX geometries & materials
  private bulletGeo: THREE.BoxGeometry;
  private shellGeo: THREE.CylinderGeometry;
  private rocketGeo: THREE.ConeGeometry;
  private particleGeo: THREE.BoxGeometry;
  private ringGeo: THREE.RingGeometry;
  private bulletMat: THREE.MeshBasicMaterial;
  private shellMat: THREE.MeshBasicMaterial;
  private rocketMat: THREE.MeshBasicMaterial;
  private vfxMats: THREE.Material[] = [];

  // World groups
  private entityGroup = new THREE.Group();
  private vfxGroup = new THREE.Group();

  // Camera state
  private camTarget = new THREE.Vector3(-42, 0, 42);
  private camGoal = new THREE.Vector3(-42, 0, 42);
  private camDist = 48;
  private camDistGoal = 48;
  private camYaw = 0.0;
  private camYawGoal = 0.0;
  private camPitch = 0.88; // radians from vertical (approx 50 deg)
  private titleOrbitAngle = 0.62;
  private showcaseAngle: ShowcaseAngle = 'base';
  private showcaseCamPos = new THREE.Vector3(-44, 24, 43);
  private showcaseCamLook = new THREE.Vector3(-44, 2, 43);
  private showcaseSnap = true;
  private shakeIntensity = 0;

  // Game state
  private phase: GamePhase = 'title';
  private currentMapId: MapId = 'earth';
  private matchConfig: MatchConfig = {
    mapId: 'earth',
    difficulty: 'normal',
    startingResources: 'standard',
    startingEra: 1,
  };
  private difficulty: Difficulty = 'normal';
  private elapsed = 0;
  private gameSpeed = 1;
  private nextId = 1;
  private factions: Record<Faction, FactionState> = {
    player: createEmptyFactionState('player'),
    enemy: createEmptyFactionState('enemy'),
  };
  private units = new Map<number, UnitEntity>();
  private buildings = new Map<number, BuildingEntity>();
  private resources = new Map<number, ResourceEntity>();
  private projectiles: ProjectileEntity[] = [];
  private particles: ParticleEntity[] = [];
  private orderRings: OrderRingEntity[] = [];
  private popups: FloatingPopup[] = [];
  private hitProxies: THREE.Mesh[] = [];
  private controlGroups = new Map<number, number[]>();

  // Selection & placement state
  private selectedUnitIds = new Set<number>();
  private selectedBuildingId: number | null = null;
  private selectedResourceId: number | null = null;
  private placingBuilding: BuildingType | null = null;
  private ghostRig: BuildingRig | null = null;
  private ghostValid = false;
  private attackMoveMode = false;
  private lastAttackAlertAt = -999;
  private alertBlip: { x: number; z: number; life: number } | null = null;

  // Pointer & keyboard state
  private keys = new Set<string>();
  private isBoxDragging = false;
  private isRotating = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private lastClickTime = 0;
  private lastClickUnitId: number | null = null;
  private lastRotateX = 0;
  private pointerX = 0;
  private pointerY = 0;
  private lastGhostUpdate = 0;
  private idleEngCycle = 0;
  private activeTouches = new Map<number, { x: number; y: number }>();
  private touchMoved = false;
  private touchStartX = 0;
  private touchStartY = 0;
  private lastPinchDist = 0;
  private lastPinchMidX = 0;
  private lastPinchMidY = 0;

  // HUD throttle & toast
  private hudTimer = 0;
  private hudDirty = true;
  private toast: ToastMessage | null = null;
  private toastTimer = 0;
  private toastSeq = 1;

  // Fog of war & multiplayer sync
  private fog = new FogOfWar();
  private fogTimer = 0;
  private netMode: NetMode = 'single';
  private localFaction: Faction = 'player';
  private opponentName: string | undefined = undefined;
  private roomCode: string | undefined = undefined;
  private opponentConnected = true;
  private netSnapTimer = 0;
  private pendingNetEvents: NetEvent[] = [];
  private guestHostHqRatio = 1;
  private lastGuestAlertAt = -999;
  private guestHasSnapshot = false;

  // Loop
  private frameId = 0;
  private lastFrameMs = 0;
  private disposed = false;

  private get enemyFaction(): Faction {
    return this.localFaction === 'player' ? 'enemy' : 'player';
  }

  constructor(container: HTMLElement, callbacks: GameEngineCallbacks, initialMuted = false) {
    this.container = container;
    this.callbacks = callbacks;
    this.sound = new SoundEngine(initialMuted);
    this.ai = new AiCommander('normal');

    // Detect software WebGL via renderer string
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc5dce8);
    this.scene.fog = new THREE.FogExp2(0xc5dce8, 0.0036);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 1.2, 1450);

    // Procedural RoomEnvironment reflections (always enabled on every device)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Balanced 3-point outdoor daylight rig (1 shadow caster)
    this.hemiLight = new THREE.HemisphereLight(0x9ad0ff, 0x62533e, 0.95);
    this.hemiLight.position.set(0, 80, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.25);
    this.sunLight.position.set(-100, 95, 90);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 64;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 250;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x88b4e6, 0.55);
    this.rimLight.position.set(90, 50, -80);
    this.scene.add(this.rimLight);

    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.mats = new MaterialLibrary(this.maxAniso);
    this.models = new ModelFactory(this.mats);
    this.scene.add(this.entityGroup, this.vfxGroup, this.fog.object);
    this.loadMap('earth');

    // Shared VFX geometry/materials
    this.bulletGeo = new THREE.BoxGeometry(0.14, 0.14, 1.05);
    this.shellGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.85, 6);
    this.shellGeo.rotateX(Math.PI / 2);
    this.rocketGeo = new THREE.ConeGeometry(0.18, 0.95, 6);
    this.rocketGeo.rotateX(Math.PI / 2);
    this.particleGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
    this.ringGeo = new THREE.RingGeometry(0.72, 1.0, 24);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.bulletMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.shellMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
    this.rocketMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    this.vfxMats.push(this.bulletMat, this.shellMat, this.rocketMat);

    this.setupTitleShowcase('earth');
    this.updateCamera(1);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastFrameMs = performance.now();
    this.emitHud(true);
    this.tick();
  }

  attachOverlayCanvases(overlay: HTMLCanvasElement | null, minimap: HTMLCanvasElement | null): void {
    this.overlayCanvas = overlay;
    this.overlayCtx = overlay ? overlay.getContext('2d') : null;
    this.minimapCanvas = minimap;
    this.minimapCtx = minimap ? minimap.getContext('2d') : null;
    this.handleResize();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.callbacks.onContextError('توقف سياق الرسوميات ثلاثية الأبعاد مؤقتاً.');
  };

  private handleContextRestored = (): void => {
    this.lastFrameMs = performance.now();
    this.tick();
  };

  private clearWorld(): void {
    for (const u of this.units.values()) {
      this.entityGroup.remove(u.rig.root);
      disposeObjectGeometries(u.rig.root);
    }
    for (const b of this.buildings.values()) {
      this.entityGroup.remove(b.rig.root);
      disposeObjectGeometries(b.rig.root);
    }
    for (const r of this.resources.values()) {
      this.entityGroup.remove(r.rig.root);
      disposeObjectGeometries(r.rig.root);
    }
    for (const p of this.projectiles) this.vfxGroup.remove(p.mesh);
    for (const pt of this.particles) {
      this.vfxGroup.remove(pt.mesh);
      (pt.mesh.material as THREE.Material).dispose();
    }
    for (const rg of this.orderRings) {
      this.vfxGroup.remove(rg.mesh);
      (rg.mesh.material as THREE.Material).dispose();
    }
    this.units.clear();
    this.buildings.clear();
    this.resources.clear();
    this.projectiles = [];
    this.particles = [];
    this.orderRings = [];
    this.popups = [];
    this.hitProxies = [];
    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedResourceId = null;
    this.controlGroups.clear();
    this.cancelPlacement();
    this.attackMoveMode = false;
    this.alertBlip = null;
    this.nextId = 1;
  }

  private getBaseBasis(base: [number, number]): { fx: number; fz: number; rx: number; rz: number; yaw: number } {
    const def = MAPS[this.currentMapId];
    const isPlayer = Math.hypot(base[0] - def.playerBase[0], base[1] - def.playerBase[1]) < 4;
    const other = isPlayer ? def.enemyBase : def.playerBase;
    const dx = other[0] - base[0];
    const dz = other[1] - base[1];
    const len = Math.hypot(dx, dz) || 1;
    const fx = dx / len;
    const fz = dz / len;
    const rx = -fz;
    const rz = fx;
    return { fx, fz, rx, rz, yaw: Math.atan2(fx, fz) };
  }

  private loadMap(mapId: MapId): void {
    if (this.terrain) {
      this.scene.remove(this.terrain.group);
      this.terrain.dispose();
    }
    this.currentMapId = mapId;
    const def = MAPS[mapId];
    this.terrain = buildTerrain(mapId, this.maxAniso, this.mats.waterBump);
    this.scene.add(this.terrain.group);
    this.fog.conformToTerrain(this.terrain.heightAt, def.waterLevel, def.hasWater);

    this.scene.background = new THREE.Color(def.fogColor);
    this.scene.fog = new THREE.FogExp2(def.fogColor, def.fogDensity);
    this.sunLight.color.setHex(def.sunLightColor);
    this.sunLight.intensity = def.sunIntensity;
    this.hemiLight.color.setHex(def.hemiSky);
    this.hemiLight.groundColor.setHex(def.hemiGround);
    this.hemiLight.intensity = def.hemiIntensity;
    this.rimLight.color.setHex(def.rimColor);
    this.rimLight.intensity = def.rimIntensity;
    this.renderer.toneMappingExposure = def.exposure;
  }

  private populateMapResources(): void {
    const def = MAPS[this.currentMapId];
    for (const spot of def.resources) {
      this.spawnResource(spot.type, spot.x, spot.z, spot.amount);
    }
  }

  private findSafeShowcaseBuildingSpot(type: BuildingType, tx: number, tz: number): [number, number] | null {
    if (this.canPlaceBuildingClean(type, tx, tz)) return [tx, tz];
    for (let ring = 1; ring <= 4; ring++) {
      const rad = ring * 3.0;
      const steps = 8 + ring * 4;
      for (let s = 0; s < steps; s++) {
        const ang = (s / steps) * Math.PI * 2;
        const px = tx + Math.cos(ang) * rad;
        const pz = tz + Math.sin(ang) * rad;
        if (this.canPlaceBuildingClean(type, px, pz)) return [px, pz];
      }
    }
    return null;
  }

  private findSafeShowcaseUnitSpot(tx: number, tz: number, isAir: boolean): [number, number] {
    const limit = MAP_HALF_SIZE - 5;
    const cx = THREE.MathUtils.clamp(tx, -limit, limit);
    const cz = THREE.MathUtils.clamp(tz, -limit, limit);
    if (isAir || !this.terrain.isWaterAt(cx, cz)) return [cx, cz];
    for (let r = 2; r <= 12; r += 2) {
      for (let s = 0; s < 10; s++) {
        const ang = (s / 10) * Math.PI * 2;
        const px = THREE.MathUtils.clamp(cx + Math.cos(ang) * r, -limit, limit);
        const pz = THREE.MathUtils.clamp(cz + Math.sin(ang) * r, -limit, limit);
        if (!this.terrain.isWaterAt(px, pz)) return [px, pz];
      }
    }
    return [cx, cz];
  }

  private setupTitleShowcase(mapId?: MapId): void {
    const targetMap = mapId ?? this.currentMapId;
    this.clearWorld();
    if (!this.terrain || this.currentMapId !== targetMap) {
      this.loadMap(targetMap);
    }
    this.phase = 'title';
    this.netMode = 'single';
    this.localFaction = 'player';
    this.opponentName = undefined;
    this.roomCode = undefined;
    this.opponentConnected = true;
    this.pendingNetEvents = [];
    this.fog.setEnabled(false);
    this.terrain.updateFoliageFog(() => 2);
    this.factions.player = createEmptyFactionState('player');
    this.factions.enemy = createEmptyFactionState('enemy');
    this.populateMapResources();

    const def = MAPS[this.currentMapId];
    const pb = def.playerBase;
    const b = this.getBaseBasis(pb);
    const at = (fwd: number, right: number): [number, number] => [
      pb[0] + b.fx * fwd + b.rx * right,
      pb[1] + b.fz * fwd + b.rz * right,
    ];

    // Player showcase base (abundant modern settlement + medical & command district)
    this.spawnBuilding('hq', 'player', pb[0], pb[1], true);
    const pBuildings: Array<[BuildingType, number, number]> = [
      ['hospital', 1.5, 11.5],
      ['silo', -10.5, -1.5],
      ['farm', -9.5, 10.5],
      ['farm', -16.5, 5.5],
      ['housing', -10, -10.5],
      ['housing', -2, -13],
      ['power', -17.5, -6.5],
      ['power', -17.5, -13.5],
      ['barracks', 10.5, 8],
      ['factory', 10.5, -8.5],
      ['refinery', 2.5, -19.5],
      ['lab', -4.5, 19],
      ['radar', 7.5, 17.5],
      ['airfield', 18.5, -18.5],
      ['bunker', 19.5, 0],
      ['turret', 21, 9.5],
      ['turret', 21, -9.5],
      ['missile_tower', 16.5, 15.5],
    ];
    for (const [bt, fwd, right] of pBuildings) {
      const [tx, tz] = at(fwd, right);
      const spot = this.findSafeShowcaseBuildingSpot(bt, tx, tz);
      if (spot) this.spawnBuilding(bt, 'player', spot[0], spot[1], true);
    }

    // Combined-arms column, medical evacuation & infantry formations
    const pUnits: Array<[UnitType, number, number, number]> = [
      ['heavy_tank', 26, 2.2, 0],
      ['heavy_tank', 26, -2.6, 0.04],
      ['tank', 23.5, 9.5, -0.12],
      ['tank', 23.5, -9.5, 0.12],
      ['tank', 20.5, 5.5, -0.06],
      ['ifv', 24.5, 6.2, -0.08],
      ['ifv', 24.5, -6.2, 0.08],
      ['artillery', 14.5, -14.5, 0.18],
      ['artillery', 11.5, -18.5, 0.22],
      ['buggy', 29.5, 4.4, -0.1],
      ['buggy', 29.5, -4.4, 0.1],
      ['ambulance', 6.5, 12.2, -0.15],
      ['ambulance', 18.5, 12.8, -0.08],
      ['medic', 15.5, 10.6, -0.05],
      ['medic', 16.8, 11.8, 0.05],
      ['sniper', 17.5, -5.5, 0.1],
      ['sniper', 19.2, -6.8, 0.06],
      ['rifleman', 17.5, 7.8, -0.05],
      ['rifleman', 19.2, 8.6, 0.06],
      ['rifleman', 18.0, 9.9, -0.04],
      ['rifleman', 19.8, 10.8, 0.08],
      ['rocket', 16.2, 6.4, -0.12],
      ['rocket', 17.4, -3.5, 0.08],
      ['rocket', 19.0, -2.6, 0.04],
      ['helicopter', 14.5, 2.8, 0.12],
      ['helicopter', 23, -12, -0.22],
    ];
    for (const [ut, fwd, right, yawOff] of pUnits) {
      const [tx, tz] = at(fwd, right);
      const [ux, uz] = this.findSafeShowcaseUnitSpot(tx, tz, Boolean(UNITS[ut].isAir));
      const u = this.spawnUnit(ut, 'player', ux, uz);
      u.yaw = b.yaw + yawOff;
    }

    // Four active engineers harvesting nearby resources
    const engDefs: Array<[number, number, ResourceType]> = [
      [-2.5, -7, 'steel'],
      [-1, 7.5, 'supplies'],
      [-6.5, -2.5, 'oil'],
      [2.5, 9.5, 'supplies'],
    ];
    for (const [fwd, right, rType] of engDefs) {
      const [tx, tz] = at(fwd, right);
      const [ex, ez] = this.findSafeShowcaseUnitSpot(tx, tz, false);
      const eng = this.spawnUnit('engineer', 'player', ex, ez);
      const node = this.findNearestResource(ex, ez, rType, 60) ?? this.findNearestResource(ex, ez, undefined, 60);
      if (node) this.orderGather(eng, node.id);
    }

    // Distant enemy outpost visible in panorama overview
    const eb = def.enemyBase;
    const eBasis = this.getBaseBasis(eb);
    const eAt = (fwd: number, right: number): [number, number] => [
      eb[0] + eBasis.fx * fwd + eBasis.rx * right,
      eb[1] + eBasis.fz * fwd + eBasis.rz * right,
    ];
    this.spawnBuilding('hq', 'enemy', eb[0], eb[1], true);
    const eBuildings: Array<[BuildingType, number, number]> = [
      ['hospital', 1.5, 11.5],
      ['silo', -10.5, -1.5],
      ['barracks', 10.5, 7],
      ['factory', 10.5, -7.5],
      ['power', -10.5, 9],
      ['bunker', 19.5, 0],
      ['turret', 19.5, 8.5],
      ['airfield', 18, -16],
    ];
    for (const [bt, fwd, right] of eBuildings) {
      const [tx, tz] = eAt(fwd, right);
      const spot = this.findSafeShowcaseBuildingSpot(bt, tx, tz);
      if (spot) this.spawnBuilding(bt, 'enemy', spot[0], spot[1], true);
    }
    for (const [ut, fwd, right] of [
      ['heavy_tank', 24, 0],
      ['tank', 22, 7.5],
      ['tank', 22, -7.5],
      ['ifv', 24, 4.2],
      ['ambulance', 15, 10],
      ['helicopter', 14, -4],
    ] as Array<[UnitType, number, number]>) {
      const [tx, tz] = eAt(fwd, right);
      const [ux, uz] = this.findSafeShowcaseUnitSpot(tx, tz, Boolean(UNITS[ut].isAir));
      const u = this.spawnUnit(ut, 'enemy', ux, uz);
      u.yaw = eBasis.yaw;
    }

    this.titleOrbitAngle = b.yaw + 2.55;
    this.showcaseSnap = true;
    this.recomputeFactionEconomy('player');
    this.recomputeFactionEconomy('enemy');
    this.hudDirty = true;
  }

  previewMap(mapId: MapId): void {
    this.matchConfig = { ...this.matchConfig, mapId };
    if (this.phase === 'title' && this.currentMapId !== mapId) {
      this.setupTitleShowcase(mapId);
      this.updateCamera(1);
      this.emitHud(true);
    }
  }

  setShowcaseAngle(angle: ShowcaseAngle): void {
    this.showcaseAngle = angle;
    if (angle === 'overview') {
      this.titleOrbitAngle = 0.72;
    } else if (angle === 'frontline') {
      const b = this.getBaseBasis(MAPS[this.currentMapId].playerBase);
      this.titleOrbitAngle = b.yaw + 0.52;
    } else {
      const b = this.getBaseBasis(MAPS[this.currentMapId].playerBase);
      this.titleOrbitAngle = b.yaw + 2.55;
    }
  }

  startNewMatch(config: MatchConfig, opts?: MatchLaunchOptions): void {
    this.sound.unlock();
    this.matchConfig = { ...config };
    this.clearWorld();
    if (!this.terrain || this.currentMapId !== config.mapId) {
      this.loadMap(config.mapId);
    }
    this.netMode = opts?.netMode ?? 'single';
    this.localFaction = opts?.localFaction ?? (this.netMode === 'guest' ? 'enemy' : 'player');
    this.opponentName = opts?.opponentName;
    this.roomCode = opts?.roomCode;
    this.opponentConnected = true;
    this.pendingNetEvents = [];
    this.netSnapTimer = 0;
    this.guestHostHqRatio = 1;
    this.lastGuestAlertAt = -999;
    this.guestHasSnapshot = false;
    this.fogTimer = 0;
    this.fog.reset();
    this.fog.setEnabled(true);

    this.difficulty = config.difficulty;
    this.phase = 'playing';
    this.elapsed = 0;
    this.gameSpeed = 1;
    this.toast = null;
    this.toastTimer = 0;
    this.lastAttackAlertAt = -999;

    const startPool =
      config.startingResources === 'high'
        ? { steel: 2000, oil: 1400, supplies: 1800 }
        : { steel: 850, oil: 550, supplies: 750 };
    this.factions.player = createEmptyFactionState('player');
    this.factions.enemy = createEmptyFactionState('enemy');
    this.factions.player.resources = { ...startPool };
    this.factions.enemy.resources = { ...startPool };
    this.factions.player.era = config.startingEra;
    this.factions.enemy.era = config.startingEra;

    this.ai.reset(config.difficulty);
    this.populateMapResources();

    const def = MAPS[config.mapId];
    const spawnStarterBase = (faction: Faction, base: [number, number]) => {
      const basis = this.getBaseBasis(base);
      const at = (fwd: number, right: number): [number, number] => [
        base[0] + basis.fx * fwd + basis.rx * right,
        base[1] + basis.fz * fwd + basis.rz * right,
      ];
      this.spawnBuilding('hq', faction, base[0], base[1], true);

      const [hx, hz] = at(-1.5, 11.5);
      const [hxAlt, hzAlt] = at(-11.5, 1.5);
      const hospSpot =
        this.findSafeShowcaseBuildingSpot('hospital', hx, hz) ??
        this.findSafeShowcaseBuildingSpot('hospital', hxAlt, hzAlt);
      if (hospSpot) this.spawnBuilding('hospital', faction, hospSpot[0], hospSpot[1], true);

      const engRoles: Array<[number, number, ResourceType]> = [
        [-2.5, -6.5, 'steel'],
        [1.5, -6.8, 'steel'],
        [0, 6.8, 'supplies'],
        [3.5, 6.2, 'supplies'],
        [-6.8, -1.5, 'oil'],
        [-6.8, 2.5, 'oil'],
      ];
      for (const [fwd, right, resType] of engRoles) {
        const [tx, tz] = at(fwd, right);
        const [ex, ez] = this.findSafeShowcaseUnitSpot(tx, tz, false);
        const eng = this.spawnUnit('engineer', faction, ex, ez);
        eng.yaw = basis.yaw;
        const node = this.findNearestResource(ex, ez, resType, 80) ?? this.findNearestResource(ex, ez, undefined, 80);
        if (node) this.orderGather(eng, node.id);
      }

      const starterSquad: Array<[UnitType, number, number]> = [
        ['rifleman', 9.5, -2.0],
        ['rifleman', 10.2, 0.2],
        ['rifleman', 9.5, 2.4],
        ['rocket', 8.0, -3.4],
        ['rocket', 8.0, 3.6],
        ['medic', 7.2, 1.4],
        ['buggy', 12.2, -1.5],
        ['ambulance', 6.8, 5.2],
      ];
      if (config.startingResources === 'high') {
        starterSquad.push(['tank', 12.4, 2.2]);
      }
      for (const [ut, fwd, right] of starterSquad) {
        const [tx, tz] = at(fwd, right);
        const [ux, uz] = this.findSafeShowcaseUnitSpot(tx, tz, Boolean(UNITS[ut].isAir));
        const unit = this.spawnUnit(ut, faction, ux, uz);
        unit.yaw = basis.yaw;
      }
    };

    if (this.netMode !== 'guest') {
      spawnStarterBase('player', def.playerBase);
      spawnStarterBase('enemy', def.enemyBase);
    }

    this.recomputeFactionEconomy('player');
    this.recomputeFactionEconomy('enemy');

    const myBase = this.localFaction === 'player' ? def.playerBase : def.enemyBase;
    const pBasis = this.getBaseBasis(myBase);
    const camX = myBase[0] + pBasis.fx * 4;
    const camZ = myBase[1] + pBasis.fz * 4;
    this.camTarget.set(camX, 0, camZ);
    this.camGoal.set(camX, 0, camZ);
    this.camDist = 48;
    this.camDistGoal = 48;
    this.camYaw = 0;
    this.camYawGoal = 0;

    this.updateFog(true);

    if (this.netMode === 'single') {
      this.showToast(`ساحة ${def.name} — قاعدتك ومستشفاك وفرقتك جاهزة؛ استكشف الخريطة ودمّر مركز قيادة العدو.`, 'info');
    } else {
      this.showToast(
        `مباراة ضد ${this.opponentName ?? 'الخصم'} في ${def.name} — أنت تقود ${FACTION_COLORS[this.localFaction].name}.`,
        'info',
      );
    }
    this.sound.playComplete();
    this.emitHud(true);
    if (this.netMode === 'host') {
      this.flushNetSnapshot();
    }
  }

  returnToTitle(): void {
    this.setupTitleShowcase(this.currentMapId);
    this.emitHud(true);
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keys.clear();
      this.emitHud(true);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastFrameMs = performance.now();
      this.emitHud(true);
    }
  }

  cycleSpeed(): void {
    if (this.netMode !== 'single') return;
    this.gameSpeed = this.gameSpeed === 1 ? 1.5 : this.gameSpeed === 1.5 ? 2 : 1;
    this.emitHud(true);
  }

  toggleMute(): boolean {
    this.sound.unlock();
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    this.emitHud(true);
    return next;
  }

  centerOnHq(): void {
    for (const b of this.buildings.values()) {
      if (b.faction === this.localFaction && b.type === 'hq') {
        this.camGoal.set(b.x, 0, b.z);
        return;
      }
    }
  }

  rotateCamera(delta: number): void {
    this.camYawGoal += delta;
  }

  selectIdleEngineer(): void {
    const idle: UnitEntity[] = [];
    for (const u of this.units.values()) {
      if (u.faction === this.localFaction && u.type === 'engineer' && u.state === 'idle') {
        idle.push(u);
      }
    }
    if (idle.length === 0) {
      // Fallback: pick any friendly engineer so the player can quickly build
      for (const u of this.units.values()) {
        if (u.faction === this.localFaction && u.type === 'engineer') {
          idle.push(u);
        }
      }
    }
    if (idle.length === 0) {
      this.showToast('لا يوجد مهندسون. درّب مهندساً من مركز القيادة.', 'warn');
      this.sound.playError();
      return;
    }
    const pick = idle[this.idleEngCycle % idle.length];
    this.idleEngCycle++;
    this.clearSelection();
    this.selectedUnitIds.add(pick.id);
    this.syncSelectionRings();
    this.camGoal.set(pick.x, 0, pick.z);
    this.sound.playSelect();
    this.emitHud(true);
  }

  selectHq(): void {
    for (const b of this.buildings.values()) {
      if (b.faction === this.localFaction && b.type === 'hq') {
        this.clearSelection();
        this.selectedBuildingId = b.id;
        this.syncSelectionRings();
        this.camGoal.set(b.x, 0, b.z);
        this.sound.playSelect();
        this.emitHud(true);
        return;
      }
    }
  }

  filterSelectionByType(type: UnitType): void {
    const keep = new Set<number>();
    for (const id of this.selectedUnitIds) {
      const u = this.units.get(id);
      if (u && u.type === type) keep.add(id);
    }
    if (keep.size > 0) {
      this.selectedUnitIds = keep;
      this.syncSelectionRings();
      this.emitHud(true);
    }
  }

  startBuildingPlacement(type: BuildingType): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    const def = BUILDINGS[type];
    const st = this.factions[this.localFaction];
    if (st.era < def.era) {
      this.showToast(`يتطلب ${ERAS[def.era].name}.`, 'warn');
      this.sound.playError();
      return;
    }
    if (!canAfford(st.resources, def.cost)) {
      this.showToast('موارد غير كافية لبناء هذه المنشأة.', 'warn');
      this.sound.playError();
      return;
    }
    this.cancelPlacement();
    this.attackMoveMode = false;
    this.placingBuilding = type;
    this.ghostRig = this.models.createBuilding(type, this.localFaction, -1, true);
    this.ghostRig.root.visible = false;
    this.scene.add(this.ghostRig.root);
    this.emitHud(true);
  }

  cancelPlacement(): void {
    if (this.ghostRig) {
      this.scene.remove(this.ghostRig.root);
      disposeObjectGeometries(this.ghostRig.root);
      this.ghostRig = null;
    }
    this.placingBuilding = null;
    this.hudDirty = true;
  }

  toggleAttackMoveMode(): void {
    if (this.selectedUnitIds.size === 0) return;
    this.cancelPlacement();
    this.attackMoveMode = !this.attackMoveMode;
    this.emitHud(true);
  }

  stopSelectedUnits(): void {
    const ids = Array.from(this.selectedUnitIds).filter((id) => this.units.get(id)?.faction === this.localFaction);
    if (ids.length === 0) return;
    this.dispatchLocalCommand({ kind: 'stop', ids });
    this.attackMoveMode = false;
    this.sound.playOrder(false);
    this.emitHud(true);
  }

  toggleSelectedStance(): void {
    const ids = Array.from(this.selectedUnitIds).filter((id) => this.units.get(id)?.faction === this.localFaction);
    if (ids.length === 0) return;
    const first = this.units.get(ids[0])?.stance ?? 'aggressive';
    const next: Stance = first === 'aggressive' ? 'defensive' : 'aggressive';
    this.dispatchLocalCommand({ kind: 'stance', ids, stance: next });
    this.sound.playSelect();
    this.emitHud(true);
  }

  queuePlayerUnit(type: UnitType): void {
    this.sound.unlock();
    if (this.phase !== 'playing' || !this.selectedBuildingId) return;
    const b = this.buildings.get(this.selectedBuildingId);
    if (!b || b.faction !== this.localFaction || !b.complete) return;
    const def = UNITS[type];
    const st = this.factions[this.localFaction];
    if (st.era < def.era) {
      this.showToast(`يتطلب ${ERAS[def.era].name}.`, 'warn');
      this.sound.playError();
      return;
    }
    if (b.queue.length >= 6) {
      this.showToast('قائمة الإنتاج ممتلئة (الحد الأقصى 6).', 'warn');
      this.sound.playError();
      return;
    }
    if (st.popUsed + def.pop > st.popCap) {
      this.showToast('السكان ممتلئون — ابنِ مجمعاً سكنياً.', 'warn');
      this.sound.playError();
      return;
    }
    if (!canAfford(st.resources, def.cost)) {
      this.showToast('موارد غير كافية للتدريب.', 'warn');
      this.sound.playError();
      return;
    }
    this.dispatchLocalCommand({ kind: 'queue_unit', buildingId: b.id, unitType: type });
    this.sound.playSelect();
    this.emitHud(true);
  }

  queuePlayerEraAdvance(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    const st = this.factions[this.localFaction];
    if (st.era >= 3 || st.eraAdvancing) return;
    const hq = Array.from(this.buildings.values()).find(
      (b) => b.faction === this.localFaction && b.type === 'hq' && b.complete,
    );
    if (!hq) return;
    const nextEra = (st.era + 1) as 2 | 3;
    const def = ERAS[nextEra];
    if (!canAfford(st.resources, def.cost)) {
      this.showToast('موارد غير كافية للتطور إلى العصر التالي.', 'warn');
      this.sound.playError();
      return;
    }
    this.dispatchLocalCommand({ kind: 'queue_era' });
    this.showToast(`بدأ التطور إلى ${def.name}...`, 'info');
    this.sound.playBuildPlace();
    this.emitHud(true);
  }

  queuePlayerUpgrade(type: UpgradeType): void {
    this.sound.unlock();
    if (this.phase !== 'playing' || !this.selectedBuildingId) return;
    const b = this.buildings.get(this.selectedBuildingId);
    if (!b || b.faction !== this.localFaction || !b.complete || b.type !== 'lab') return;
    const st = this.factions[this.localFaction];
    if (st.upgrades[type] || st.upgradesResearching[type]) return;
    const def = UPGRADES[type];
    if (!canAfford(st.resources, def.cost)) {
      this.showToast('موارد غير كافية لإجراء البحث.', 'warn');
      this.sound.playError();
      return;
    }
    this.dispatchLocalCommand({ kind: 'queue_upgrade', buildingId: b.id, upgradeType: type });
    this.sound.playBuildPlace();
    this.emitHud(true);
  }

  cancelQueueItem(index: number): void {
    if (!this.selectedBuildingId) return;
    const b = this.buildings.get(this.selectedBuildingId);
    if (!b || b.faction !== this.localFaction || index < 0 || index >= b.queue.length) return;
    this.dispatchLocalCommand({ kind: 'cancel_queue', buildingId: b.id, index });
    this.sound.playSelect();
    this.emitHud(true);
  }

  handleMinimapPointer(normX: number, normY: number, isRightClick: boolean): void {
    const wx = (normX - 0.5) * MAP_HALF_SIZE * 2;
    const wz = (normY - 0.5) * MAP_HALF_SIZE * 2;
    if (isRightClick && this.selectedUnitIds.size > 0) {
      const ids = Array.from(this.selectedUnitIds).filter((id) => this.units.get(id)?.faction === this.localFaction);
      if (ids.length > 0) {
        this.dispatchLocalCommand({ kind: 'move', ids, x: wx, z: wz, attackMove: false });
        this.spawnOrderRing(wx, wz, 0x22c55e, 1.8);
        this.sound.playOrder(false);
      }
    } else {
      const clamp = MAP_HALF_SIZE - 8;
      this.camGoal.set(THREE.MathUtils.clamp(wx, -clamp, clamp), 0, THREE.MathUtils.clamp(wz, -clamp, clamp));
    }
  }

  private showToast(text: string, tone: 'info' | 'warn' | 'success'): void {
    this.toast = { id: this.toastSeq++, text, tone };
    this.toastTimer = 3.2;
    this.hudDirty = true;
  }

  private spendResources(faction: Faction, cost: ResourceCost): void {
    const r = this.factions[faction].resources;
    r.steel -= cost.steel;
    r.oil -= cost.oil;
    r.supplies -= cost.supplies;
    this.hudDirty = true;
  }

  private getUnitMaxHp(type: UnitType, faction: Faction): number {
    const base = UNITS[type].hp;
    const st = this.factions[faction];
    let mult = 1;
    if (st.era >= 3) mult += 0.15;
    if (st.upgrades.armor) mult += 0.25;
    return Math.round(base * mult);
  }

  private getPowerEfficiency(faction: Faction): number {
    const st = this.factions[faction];
    return st.powerUsed > st.powerProduced ? 0.55 : 1.0;
  }

  private recomputeFactionEconomy(faction: Faction): void {
    const st = this.factions[faction];
    let powerProd = 0;
    let powerUse = 0;
    let popCap = 0;
    let popUsed = 0;

    for (const b of this.buildings.values()) {
      if (b.faction !== faction) continue;
      const def = BUILDINGS[b.type];
      if (b.complete) {
        if (def.powerDelta > 0) powerProd += def.powerDelta;
        else powerUse += -def.powerDelta;
        popCap += def.popBonus;
      }
      for (const item of b.queue) {
        if (item.kind === 'unit') popUsed += UNITS[item.id as UnitType].pop;
      }
    }
    for (const u of this.units.values()) {
      if (u.faction === faction) popUsed += UNITS[u.type].pop;
    }

    st.powerProduced = powerProd;
    st.powerUsed = powerUse;
    st.popCap = Math.min(MAX_POP_CAP, popCap);
    st.popUsed = popUsed;
    if (faction === this.localFaction) this.hudDirty = true;
  }

  private spawnUnit(type: UnitType, faction: Faction, x: number, z: number, forcedId?: number): UnitEntity {
    const id = forcedId ?? this.nextId++;
    this.nextId = Math.max(this.nextId, id + 1);
    const def = UNITS[type];
    const rig = this.models.createUnit(type, faction, id);
    const gy = this.terrain.heightAt(x, z);
    const y = def.isAir ? Math.max(0, gy) + HELI_ALTITUDE : gy;
    rig.root.position.set(x, gy, z);
    if (def.isAir) {
      rig.body.position.y = y - gy;
      rig.shadow.scale.setScalar(1.35);
    }
    if (this.fog.isEnabled() && faction !== this.localFaction) {
      rig.root.visible = this.fog.isVisible(x, z);
    }
    this.entityGroup.add(rig.root);
    this.hitProxies.push(rig.hitProxy);

    const defMap = MAPS[this.currentMapId];
    const defaultYaw = this.getBaseBasis(faction === 'player' ? defMap.playerBase : defMap.enemyBase).yaw;
    const maxHp = this.getUnitMaxHp(type, faction);
    const u: UnitEntity = {
      id,
      type,
      faction,
      x,
      y,
      z,
      yaw: defaultYaw,
      turretYaw: 0,
      hp: maxHp,
      maxHp,
      state: 'idle',
      targetX: x,
      targetZ: z,
      targetUnitId: null,
      targetBuildingId: null,
      targetResourceId: null,
      carryType: null,
      carryAmount: 0,
      gatherTimer: 0,
      attackCooldown: 0,
      healCooldown: 0,
      recoil: 0,
      walkPhase: Math.random() * Math.PI * 2,
      stance: 'aggressive',
      waypoints: [],
      pathGoalX: x,
      pathGoalZ: z,
      pathCooldown: 0,
      rig,
      lastDamagedAt: -999,
    };
    this.units.set(id, u);
    return u;
  }

  private spawnBuilding(
    type: BuildingType,
    faction: Faction,
    x: number,
    z: number,
    complete: boolean,
    forcedId?: number,
  ): BuildingEntity {
    const id = forcedId ?? this.nextId++;
    this.nextId = Math.max(this.nextId, id + 1);
    const def = BUILDINGS[type];
    const rig = this.models.createBuilding(type, faction, id, false);
    const y = this.terrain.heightAt(x, z);
    rig.root.position.set(x, y, z);
    if (!complete) {
      rig.structure.scale.y = 0.16;
      rig.scaffold.visible = true;
    }
    if (this.fog.isEnabled() && faction !== this.localFaction) {
      rig.root.visible = this.fog.isVisible(x, z);
    }
    this.entityGroup.add(rig.root);
    this.hitProxies.push(rig.hitProxy);

    const defMap = MAPS[this.currentMapId];
    const basis = this.getBaseBasis(faction === 'player' ? defMap.playerBase : defMap.enemyBase);
    const b: BuildingEntity = {
      id,
      type,
      faction,
      x,
      y,
      z,
      hp: complete ? def.hp : Math.max(40, Math.round(def.hp * 0.15)),
      maxHp: def.hp,
      buildProgress: complete ? 1 : 0.08,
      complete,
      queue: [],
      rallyX: x + (def.footprint + 3.8) * basis.fx,
      rallyZ: z + (def.footprint + 3.8) * basis.fz,
      turretYaw: basis.yaw,
      attackCooldown: 0,
      smokeTimer: Math.random(),
      healTimer: 0.4 + Math.random() * 0.4,
      rig,
      lastDamagedAt: -999,
    };
    this.buildings.set(id, b);
    return b;
  }

  private spawnResource(type: ResourceType, x: number, z: number, amount: number, forcedId?: number): ResourceEntity {
    const [rx, rz] = this.terrain.isWaterAt(x, z) ? this.findSafeShowcaseUnitSpot(x, z, false) : [x, z];
    const id = forcedId ?? this.nextId++;
    this.nextId = Math.max(this.nextId, id + 1);
    const rig = this.models.createResourceNode(type, id);
    const y = this.terrain.heightAt(rx, rz);
    rig.root.position.set(rx, y, rz);
    if (this.fog.isEnabled()) {
      rig.root.visible = this.fog.isExplored(rx, rz);
    }
    this.entityGroup.add(rig.root);
    this.hitProxies.push(rig.hitProxy);
    const r: ResourceEntity = { id, type, x: rx, y, z: rz, remaining: amount, maxAmount: amount, rig };
    this.resources.set(id, r);
    return r;
  }

  private syncResourceVisual(node: ResourceEntity): void {
    const ratio = Math.max(0, node.remaining / Math.max(1, node.maxAmount));
    if (node.rig.crates) {
      const showCount = Math.ceil(ratio * node.rig.crates.length);
      node.rig.crates.forEach((c, idx) => {
        c.visible = idx < showCount;
      });
    } else if (node.type === 'steel') {
      node.rig.visual.scale.setScalar(0.38 + ratio * 0.62);
    }
  }

  private removeProxy(proxy: THREE.Mesh): void {
    const idx = this.hitProxies.indexOf(proxy);
    if (idx >= 0) this.hitProxies.splice(idx, 1);
  }

  private canPlaceBuildingClean(type: BuildingType, x: number, z: number): boolean {
    const def = BUILDINGS[type];
    if (!this.terrain.isBuildable(x, z, def.footprint)) return false;
    for (const b of this.buildings.values()) {
      if (Math.hypot(b.x - x, b.z - z) < def.footprint + BUILDINGS[b.type].footprint + 1.0) return false;
    }
    for (const r of this.resources.values()) {
      if (Math.hypot(r.x - x, r.z - z) < def.footprint + 3.3) return false;
    }
    return true;
  }

  private findNearestResource(x: number, z: number, type?: ResourceType, maxDist = 130): ResourceEntity | null {
    let best: ResourceEntity | null = null;
    let bestD = maxDist;
    for (const r of this.resources.values()) {
      if (type && r.type !== type) continue;
      if (r.remaining <= 0) continue;
      const d = Math.hypot(r.x - x, r.z - z);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  private findNearestDropoff(faction: Faction, x: number, z: number): BuildingEntity | null {
    let best: BuildingEntity | null = null;
    let bestD = Infinity;
    for (const b of this.buildings.values()) {
      if (b.faction !== faction || !b.complete || !BUILDINGS[b.type].isDropoff) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  private orderGather(u: UnitEntity, resourceId: number): void {
    u.state = 'gather';
    u.targetResourceId = resourceId;
    u.targetUnitId = null;
    u.targetBuildingId = null;
    u.gatherTimer = 0;
  }

  private orderBuild(u: UnitEntity, buildingId: number): void {
    u.state = 'build';
    u.targetBuildingId = buildingId;
    u.targetUnitId = null;
    u.targetResourceId = null;
  }

  private orderMoveGroup(ids: number[], tx: number, tz: number, attackMove: boolean): void {
    const valid = ids.map((id) => this.units.get(id)).filter((u): u is UnitEntity => Boolean(u));
    if (valid.length === 0) return;
    const cols = Math.ceil(Math.sqrt(valid.length));
    const maxR = Math.max(...valid.map((u) => UNITS[u.type].radius));
    const spacing = maxR * 2.55;
    const limit = MAP_HALF_SIZE - 4;

    valid.forEach((u, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const rows = Math.ceil(valid.length / cols);
      const ox = (col - (cols - 1) / 2) * spacing;
      const oz = (row - (rows - 1) / 2) * spacing;
      u.state = attackMove ? 'attack_move' : 'move';
      u.targetX = THREE.MathUtils.clamp(tx + ox, -limit, limit);
      u.targetZ = THREE.MathUtils.clamp(tz + oz, -limit, limit);
      u.targetUnitId = null;
      u.targetBuildingId = null;
      u.targetResourceId = null;
      u.waypoints = [];
    });
  }

  private orderAttackUnit(ids: number[], targetId: number): void {
    const tgt = this.units.get(targetId);
    for (const id of ids) {
      const u = this.units.get(id);
      if (!u || UNITS[u.type].category === 'worker') continue;
      if (UNITS[u.type].healAmount) {
        if (tgt) {
          u.state = 'attack_move';
          u.targetX = tgt.x;
          u.targetZ = tgt.z;
          u.targetUnitId = null;
          u.targetBuildingId = null;
          u.targetResourceId = null;
          u.waypoints = [];
        }
        continue;
      }
      u.state = 'attack';
      u.targetUnitId = targetId;
      u.targetBuildingId = null;
      u.targetResourceId = null;
      u.waypoints = [];
    }
  }

  private orderAttackBuilding(ids: number[], targetId: number): void {
    const tgt = this.buildings.get(targetId);
    for (const id of ids) {
      const u = this.units.get(id);
      if (!u || UNITS[u.type].category === 'worker') continue;
      if (UNITS[u.type].healAmount) {
        if (tgt) {
          u.state = 'attack_move';
          u.targetX = tgt.x;
          u.targetZ = tgt.z;
          u.targetUnitId = null;
          u.targetBuildingId = null;
          u.targetResourceId = null;
          u.waypoints = [];
        }
        continue;
      }
      u.state = 'attack';
      u.targetBuildingId = targetId;
      u.targetUnitId = null;
      u.targetResourceId = null;
      u.waypoints = [];
    }
  }

  private clearSelection(): void {
    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedResourceId = null;
    this.attackMoveMode = false;
    this.syncSelectionRings();
  }

  private syncSelectionRings(): void {
    for (const u of this.units.values()) {
      u.rig.selectRing.visible = this.selectedUnitIds.has(u.id);
    }
    for (const b of this.buildings.values()) {
      b.rig.selectRing.visible = this.selectedBuildingId === b.id;
    }
    for (const r of this.resources.values()) {
      r.rig.selectRing.visible = this.selectedResourceId === r.id;
    }
  }

  // VFX helpers
  private spawnOrderRing(x: number, z: number, colorHex: number, maxScale = 1.6): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, this.terrain.heightAt(x, z) + 0.14, z);
    mesh.scale.setScalar(0.35);
    this.vfxGroup.add(mesh);
    this.orderRings.push({ mesh, life: 0.55, maxLife: 0.55, maxScale });
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    maxLife: number,
    startScale: number,
    endScale: number,
    gravity = 0,
  ): void {
    if (this.fog.isEnabled() && !this.fog.isVisible(x, z)) return;
    if (this.particles.length >= 165) {
      const oldest = this.particles.shift()!;
      this.vfxGroup.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9, depthWrite: false });
    const mesh = new THREE.Mesh(this.particleGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(startScale);
    this.vfxGroup.add(mesh);
    this.particles.push({ mesh, vx, vy, vz, life: maxLife, maxLife, startScale, endScale, gravity });
  }

  private spawnExplosion(x: number, y: number, z: number, big: boolean): void {
    if (this.netMode === 'host' && this.pendingNetEvents.length < 40 && this.isNearGuest(x, z, 68)) {
      this.pendingNetEvents.push({ k: 'boom', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, z: Math.round(z * 10) / 10, big });
    }
    if (this.fog.isEnabled() && !this.fog.isVisible(x, z)) return;
    const count = big ? 16 : 8;
    const colors = [0xffedd5, 0xfb923c, 0xef4444, 0x475569];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (big ? 5.5 : 3.2) * (0.35 + Math.random() * 0.85);
      const vy = (big ? 6.5 : 3.8) * (0.4 + Math.random() * 0.8);
      const col = colors[i % colors.length];
      this.spawnParticle(
        x,
        y + 0.5,
        z,
        Math.cos(ang) * spd,
        vy,
        Math.sin(ang) * spd,
        col,
        (big ? 0.85 : 0.45) * (0.7 + Math.random() * 0.5),
        big ? 1.6 : 0.95,
        big ? 0.25 : 0.15,
        big ? 9.5 : 6.5,
      );
    }
    this.spawnOrderRing(x, z, big ? 0xf97316 : 0xfbbf24, big ? 4.4 : 2.1);
    const dist = Math.hypot(x - this.camTarget.x, z - this.camTarget.z);
    if (dist < 65) {
      this.sound.playExplosion(big, 1 - dist / 75);
      if (big && dist < 42) {
        this.shakeIntensity = Math.min(0.65, this.shakeIntensity + 0.35);
      }
    }
  }

  private spawnPopup(x: number, y: number, z: number, text: string, color: string): void {
    this.popups.push({ x, y, z, text, color, life: 1.35, maxLife: 1.35 });
  }

  private getDamageMultiplier(faction: Faction): number {
    const base = this.factions[faction].upgrades.weapons ? 1.25 : 1;
    const eff = this.getPowerEfficiency(faction);
    let radarBonus = 0;
    for (const b of this.buildings.values()) {
      if (b.faction !== faction || !b.complete) continue;
      const aura = BUILDINGS[b.type].damageAuraMult;
      if (aura) radarBonus += aura * eff;
    }
    return base * (1 + Math.min(0.3, radarBonus));
  }

  private spawnHealVfx(x: number, y: number, z: number, amount: number, isLocalFaction: boolean): void {
    if (this.netMode === 'host' && !isLocalFaction && this.pendingNetEvents.length < 40) {
      this.pendingNetEvents.push({ k: 'heal', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, z: Math.round(z * 10) / 10, amt: Math.max(1, Math.round(amount)) });
    }
    if (this.fog.isEnabled() && !this.fog.isVisible(x, z)) return;
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.6;
      const rad = 0.25 + Math.random() * 0.45;
      this.spawnParticle(
        x + Math.cos(ang) * rad,
        y + 0.7 + Math.random() * 0.35,
        z + Math.sin(ang) * rad,
        Math.cos(ang) * 0.3,
        1.6 + Math.random() * 0.9,
        Math.sin(ang) * 0.3,
        0x4ade80,
        0.75,
        0.55,
        0.15,
        0,
      );
    }
    if (isLocalFaction && this.phase === 'playing') {
      this.spawnPopup(x, y + 2.2, z, `+${Math.max(1, Math.round(amount))}`, '#4ade80');
    }
    const dist = Math.hypot(x - this.camTarget.x, z - this.camTarget.z);
    if (dist < 60 && this.phase === 'playing') {
      this.sound.playHeal();
    }
  }

  private spawnProjectile(
    faction: Faction,
    kind: 'bullet' | 'shell' | 'rocket',
    sx: number,
    sy: number,
    sz: number,
    tx: number,
    ty: number,
    tz: number,
    targetUnitId: number | null,
    targetBuildingId: number | null,
    damage: number,
    splashRadius: number,
    bonusVs?: UnitCategory | 'building',
    bonusMult?: number,
  ): void {
    if (
      this.netMode === 'host' &&
      damage > 0 &&
      this.pendingNetEvents.length < 40 &&
      (this.isNearGuest(sx, sz, 68) || this.isNearGuest(tx, tz, 68))
    ) {
      const r1 = (n: number) => Math.round(n * 10) / 10;
      this.pendingNetEvents.push({ k: 'shot', pk: kind, sx: r1(sx), sy: r1(sy), sz: r1(sz), tx: r1(tx), ty: r1(ty), tz: r1(tz) });
    }
    const geo = kind === 'bullet' ? this.bulletGeo : kind === 'shell' ? this.shellGeo : this.rocketGeo;
    const mat = kind === 'bullet' ? this.bulletMat : kind === 'shell' ? this.shellMat : this.rocketMat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(sx, sy, sz);
    mesh.lookAt(tx, ty, tz);
    mesh.visible = !this.fog.isEnabled() || this.fog.isVisible(sx, sz);
    this.vfxGroup.add(mesh);

    const dist = Math.hypot(tx - sx, tz - sz);
    const speed = kind === 'bullet' ? 58 : kind === 'shell' ? 38 : 26;
    const duration = Math.max(0.08, dist / speed);
    const arcHeight = kind === 'bullet' ? 0 : kind === 'shell' ? Math.min(3.2, dist * 0.08) : Math.min(8.5, dist * 0.24);

    this.projectiles.push({
      mesh,
      faction,
      startX: sx,
      startY: sy,
      startZ: sz,
      targetX: tx,
      targetY: ty,
      targetZ: tz,
      targetUnitId,
      targetBuildingId,
      progress: 0,
      duration,
      arcHeight,
      damage,
      bonusVs,
      bonusMult,
      splashRadius,
      kind,
      smokeTimer: 0,
    });

    // Muzzle flash particle (skipped inside fog automatically)
    this.spawnParticle(sx, sy, sz, 0, 0.3, 0, 0xfef08a, 0.12, kind === 'bullet' ? 0.55 : 1.15, 0.1, 0);

    if (!this.fog.isEnabled() || this.fog.isVisible(sx, sz)) {
      const camD = Math.hypot(sx - this.camTarget.x, sz - this.camTarget.z);
      if (camD < 68) {
        this.sound.playShot(kind, 1 - camD / 76);
      }
    }
  }

  private dealDamageToUnit(
    u: UnitEntity,
    rawDamage: number,
    attackerFaction: Faction,
    bonusVs?: UnitCategory | 'building',
    bonusMult?: number,
  ): void {
    const def = UNITS[u.type];
    const mult = bonusVs && bonusMult && def.category === bonusVs ? bonusMult : 1;
    const armor = def.armor + (this.factions[u.faction].upgrades.armor ? 3 : 0);
    const dmg = Math.max(3, rawDamage * mult - armor * 0.55);
    u.hp -= dmg;
    u.lastDamagedAt = this.elapsed;

    if (u.faction === this.localFaction && this.elapsed - this.lastAttackAlertAt > 12) {
      this.lastAttackAlertAt = this.elapsed;
      this.alertBlip = { x: u.x, z: u.z, life: 4.5 };
      this.showToast('قواتك تتعرض للهجوم!', 'warn');
    } else if (this.netMode === 'host' && u.faction === 'enemy' && this.elapsed - this.lastGuestAlertAt > 12) {
      this.lastGuestAlertAt = this.elapsed;
      this.pendingNetEvents.push({ k: 'toast', text: 'قواتك تتعرض للهجوم!', tone: 'warn' });
    }

    if (u.hp <= 0) {
      this.spawnExplosion(u.x, u.y + 0.5, u.z, def.category === 'vehicle' || def.category === 'air');
      this.entityGroup.remove(u.rig.root);
      this.removeProxy(u.rig.hitProxy);
      disposeObjectGeometries(u.rig.root);
      this.units.delete(u.id);
      this.selectedUnitIds.delete(u.id);
      this.factions[u.faction].stats.unitsLost++;
      this.factions[attackerFaction].stats.enemiesDestroyed++;
      this.recomputeFactionEconomy(u.faction);
      this.hudDirty = true;
    }
  }

  private dealDamageToBuilding(
    b: BuildingEntity,
    rawDamage: number,
    attackerFaction: Faction,
    bonusVs?: UnitCategory | 'building',
    bonusMult?: number,
  ): void {
    const def = BUILDINGS[b.type];
    const mult = bonusVs === 'building' && bonusMult ? bonusMult : 1;
    const dmg = Math.max(4, rawDamage * mult - def.armor * 0.45);
    b.hp -= dmg;
    b.lastDamagedAt = this.elapsed;

    if (b.faction === this.localFaction && this.elapsed - this.lastAttackAlertAt > 10) {
      this.lastAttackAlertAt = this.elapsed;
      this.alertBlip = { x: b.x, z: b.z, life: 5.0 };
      this.showToast('قاعدتك تتعرض للهجوم!', 'warn');
    } else if (this.netMode === 'host' && b.faction === 'enemy' && this.elapsed - this.lastGuestAlertAt > 10) {
      this.lastGuestAlertAt = this.elapsed;
      this.pendingNetEvents.push({ k: 'toast', text: 'قاعدتك تتعرض للهجوم!', tone: 'warn' });
    }

    if (b.hp <= 0) {
      this.spawnExplosion(b.x, b.y + 1.4, b.z, true);
      this.spawnExplosion(b.x + 1.4, b.y + 0.8, b.z - 1.2, true);
      // Clear any era/upgrade researching flags
      const st = this.factions[b.faction];
      for (const item of b.queue) {
        if (item.kind === 'era') st.eraAdvancing = false;
        if (item.kind === 'upgrade') st.upgradesResearching[item.id as UpgradeType] = false;
      }
      this.entityGroup.remove(b.rig.root);
      this.removeProxy(b.rig.hitProxy);
      disposeObjectGeometries(b.rig.root);
      this.buildings.delete(b.id);
      if (this.selectedBuildingId === b.id) this.selectedBuildingId = null;
      this.factions[attackerFaction].stats.enemiesDestroyed++;
      this.recomputeFactionEconomy(b.faction);
      this.hudDirty = true;

      if (b.type === 'hq' && (this.phase === 'playing' || (this.phase === 'paused' && this.netMode !== 'single'))) {
        const winner: Faction = b.faction === 'enemy' ? 'player' : 'enemy';
        const victory = winner === this.localFaction;
        this.phase = victory ? 'victory' : 'defeat';
        this.cancelPlacement();
        this.sound.playFanfare(victory);
        if (this.netMode === 'host') {
          this.pendingNetEvents.push({ k: 'end', winner, elapsed: this.elapsed });
          this.flushNetSnapshot();
        }
        this.callbacks.onMatchEnd(victory, this.elapsed, this.difficulty, this.netMode);
        this.emitHud(true);
      }
    }
  }

  private findNearestEnemy(
    faction: Faction,
    x: number,
    z: number,
    range: number,
    canHitAir: boolean,
  ): { kind: 'unit' | 'building'; id: number; dist: number } | null {
    let best: { kind: 'unit' | 'building'; id: number; dist: number } | null = null;
    for (const u of this.units.values()) {
      if (u.faction === faction) continue;
      if (UNITS[u.type].isAir && !canHitAir) continue;
      const d = Math.hypot(u.x - x, u.z - z) - UNITS[u.type].radius;
      if (d <= range && (!best || d < best.dist)) {
        best = { kind: 'unit', id: u.id, dist: d };
      }
    }
    if (best) return best;
    for (const b of this.buildings.values()) {
      if (b.faction === faction) continue;
      const d = Math.hypot(b.x - x, b.z - z) - BUILDINGS[b.type].footprint;
      if (d <= range && (!best || d < best.dist)) {
        best = { kind: 'building', id: b.id, dist: d };
      }
    }
    return best;
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;

    // 1. Passive income from Farms & Refineries
    for (const f of ['player', 'enemy'] as Faction[]) {
      const st = this.factions[f];
      const eff = this.getPowerEfficiency(f) * (st.upgrades.economy ? 1.35 : 1);
      for (const b of this.buildings.values()) {
        if (b.faction !== f || !b.complete) continue;
        const inc = BUILDINGS[b.type].passiveIncome;
        if (!inc) continue;
        if (inc.steel) {
          st.resources.steel += inc.steel * eff * dt;
          st.stats.resourcesGathered += inc.steel * eff * dt;
        }
        if (inc.oil) {
          st.resources.oil += inc.oil * eff * dt;
          st.stats.resourcesGathered += inc.oil * eff * dt;
        }
        if (inc.supplies) {
          st.resources.supplies += inc.supplies * eff * dt;
          st.stats.resourcesGathered += inc.supplies * eff * dt;
        }
      }
    }

    // 2. Update buildings (production, turrets, animations)
    for (const b of this.buildings.values()) {
      const def = BUILDINGS[b.type];
      if (b.complete) {
        if (b.rig.radar) b.rig.radar.rotation.y += dt * 1.15;
        if (b.rig.flag) b.rig.flag.rotation.y = Math.sin(this.elapsed * 3.8 + b.id) * 0.22;
        if (b.rig.beacon) b.rig.beacon.rotation.y += dt * 4.5;

        // Subtle steam puffs from power plants
        if (b.type === 'power' || b.type === 'refinery') {
          b.smokeTimer -= dt;
          if (b.smokeTimer <= 0) {
            b.smokeTimer = b.type === 'power' ? 0.65 : 0.9;
            const sy = b.y + (b.type === 'power' ? 4.6 : 6.1);
            const sx = b.x + (b.type === 'power' ? -1.25 : 2.55);
            const sz = b.z + (b.type === 'power' ? -0.6 : -1.95);
            this.spawnParticle(
              sx,
              sy,
              sz,
              0.45 + Math.random() * 0.35,
              1.4 + Math.random() * 0.4,
              0.25,
              b.type === 'power' ? 0xe2e8f0 : 0x64748b,
              1.8,
              0.65,
              2.2,
              0,
            );
          }
        }

        // Hospital healing aura
        if (def.healAmount && def.healRange) {
          b.healTimer -= dt;
          if (b.healTimer <= 0) {
            b.healTimer = 1.0;
            const eff = this.getPowerEfficiency(b.faction);
            let healedCount = 0;
            for (const u of this.units.values()) {
              if (healedCount >= 4) break;
              if (u.faction !== b.faction || u.hp >= u.maxHp) continue;
              const uDef = UNITS[u.type];
              if (uDef.isAir) continue;
              const dist = Math.hypot(u.x - b.x, u.z - b.z) - uDef.radius;
              if (dist > def.healRange) continue;
              const mult = uDef.category === 'vehicle' ? 0.5 : 1;
              const gain = def.healAmount * eff * mult;
              const before = u.hp;
              u.hp = Math.min(u.maxHp, u.hp + gain);
              if (u.hp > before) {
                this.spawnHealVfx(u.x, u.y, u.z, u.hp - before, b.faction === this.localFaction);
                this.hudDirty = true;
                healedCount++;
              }
            }
          }
        }

        // Production queue
        if (b.queue.length > 0) {
          const item = b.queue[0];
          const eff = this.getPowerEfficiency(b.faction);
          item.remaining -= dt * eff;
          if (item.remaining <= 0) {
            b.queue.shift();
            const st = this.factions[b.faction];
            if (item.kind === 'unit') {
              const ut = item.id as UnitType;
              const ang = Math.atan2(b.rallyZ - b.z, b.rallyX - b.x);
              const spawnDist = def.footprint + UNITS[ut].radius + 1.1;
              const [sx, sz] = this.findSafeShowcaseUnitSpot(
                b.x + Math.cos(ang) * spawnDist,
                b.z + Math.sin(ang) * spawnDist,
                Boolean(UNITS[ut].isAir),
              );
              const u = this.spawnUnit(ut, b.faction, sx, sz);
              st.stats.unitsTrained++;
              this.orderMoveGroup([u.id], b.rallyX, b.rallyZ, ut !== 'engineer');
              if (b.faction === this.localFaction) {
                this.sound.playComplete();
                this.showToast(`اكتمل تدريب ${UNITS[ut].name}.`, 'success');
              } else if (this.netMode === 'host') {
                this.pendingNetEvents.push({ k: 'toast', text: `اكتمل تدريب ${UNITS[ut].name}.`, tone: 'success' });
              }
            } else if (item.kind === 'era') {
              const nextEra = item.id as EraId;
              st.era = nextEra;
              st.eraAdvancing = false;
              if (nextEra === 3) {
                // Retroactively boost max HP of existing units by 15%
                for (const u of this.units.values()) {
                  if (u.faction !== b.faction) continue;
                  const newMax = this.getUnitMaxHp(u.type, b.faction);
                  u.hp += newMax - u.maxHp;
                  u.maxHp = newMax;
                }
              }
              if (b.faction === this.localFaction) {
                this.sound.playEraUp();
                this.showToast(`تهانينا! وصلت إلى ${ERAS[nextEra].name}.`, 'success');
              } else if (this.netMode === 'host') {
                this.pendingNetEvents.push({ k: 'toast', text: `تهانينا! وصلت إلى ${ERAS[nextEra].name}.`, tone: 'success' });
              }
            } else if (item.kind === 'upgrade') {
              const up = item.id as UpgradeType;
              st.upgrades[up] = true;
              st.upgradesResearching[up] = false;
              if (up === 'armor') {
                for (const u of this.units.values()) {
                  if (u.faction !== b.faction) continue;
                  const newMax = this.getUnitMaxHp(u.type, b.faction);
                  u.hp += newMax - u.maxHp;
                  u.maxHp = newMax;
                }
              }
              if (b.faction === this.localFaction) {
                this.sound.playComplete();
                this.showToast(`اكتمل البحث: ${UPGRADES[up].name}.`, 'success');
              } else if (this.netMode === 'host') {
                this.pendingNetEvents.push({ k: 'toast', text: `اكتمل البحث: ${UPGRADES[up].name}.`, tone: 'success' });
              }
            }
            this.recomputeFactionEconomy(b.faction);
            this.hudDirty = true;
          }
        }

        // Defense turret targeting
        if (def.damage && def.range && def.cooldown) {
          b.attackCooldown -= dt * this.getPowerEfficiency(b.faction);
          const enemy = this.findNearestEnemy(b.faction, b.x, b.z, def.range, Boolean(def.canHitAir));
          if (enemy) {
            const tx = enemy.kind === 'unit' ? this.units.get(enemy.id)!.x : this.buildings.get(enemy.id)!.x;
            const tz = enemy.kind === 'unit' ? this.units.get(enemy.id)!.z : this.buildings.get(enemy.id)!.z;
            const ty =
              enemy.kind === 'unit' ? this.units.get(enemy.id)!.y + 0.9 : this.buildings.get(enemy.id)!.y + 1.8;
            const aimYaw = Math.atan2(tx - b.x, tz - b.z);
            b.turretYaw = dampAngle(b.turretYaw, aimYaw, 9, dt);
            if (b.rig.turret) b.rig.turret.rotation.y = b.turretYaw;
            if (b.attackCooldown <= 0) {
              b.attackCooldown = def.cooldown;
              const dmgMult = this.getDamageMultiplier(b.faction);
              this.spawnProjectile(
                b.faction,
                def.projectile ?? 'bullet',
                b.x + Math.sin(b.turretYaw) * 1.6,
                b.y + (b.type === 'missile_tower' ? 3.8 : 2.15),
                b.z + Math.cos(b.turretYaw) * 1.6,
                tx,
                ty,
                tz,
                enemy.kind === 'unit' ? enemy.id : null,
                enemy.kind === 'building' ? enemy.id : null,
                def.damage * dmgMult,
                def.splashRadius ?? 0,
              );
            }
          }
        }
      }
    }

    // 3. Animate resource pumpjacks
    for (const r of this.resources.values()) {
      if (r.rig.pumpBeam) {
        r.rig.pumpBeam.rotation.z = Math.sin(this.elapsed * 2.2 + r.id) * 0.28;
      }
      if (r.rig.pumpCrank) {
        r.rig.pumpCrank.rotation.z += dt * 2.2;
      }
    }

    // 4. Update units
    let pathsComputedThisTick = 0;
    const unitList = Array.from(this.units.values());
    for (const u of unitList) {
      if (!this.units.has(u.id)) continue;
      const def = UNITS[u.type];
      u.attackCooldown = Math.max(0, u.attackCooldown - dt);
      u.healCooldown = Math.max(0, u.healCooldown - dt);
      u.pathCooldown = Math.max(0, u.pathCooldown - dt);
      u.recoil = Math.max(0, u.recoil - dt * 2.8);

      let moveGoalX: number | null = null;
      let moveGoalZ: number | null = null;
      let stopDist = 0.65;
      let aimTargetX: number | null = null;
      let aimTargetZ: number | null = null;

      // Worker states
      if (u.state === 'gather') {
        let node = u.targetResourceId ? this.resources.get(u.targetResourceId) ?? null : null;
        if (!node || node.remaining <= 0) {
          node = this.findNearestResource(u.x, u.z, u.carryType ?? undefined, 60) ?? this.findNearestResource(u.x, u.z, undefined, 45);
          if (node) {
            u.targetResourceId = node.id;
          } else {
            u.state = u.carryAmount > 0 ? 'return' : 'idle';
          }
        }
        if (node && u.state === 'gather') {
          const d = Math.hypot(node.x - u.x, node.z - u.z);
          if (d > 3.25) {
            moveGoalX = node.x;
            moveGoalZ = node.z;
            stopDist = 2.95;
          } else {
            aimTargetX = node.x;
            aimTargetZ = node.z;
            const st = this.factions[u.faction];
            const rate = (st.era >= 2 ? 1.15 : 1) * (st.upgrades.economy ? 1.35 : 1);
            u.gatherTimer += dt * rate;
            if (Math.random() < dt * 3.5) {
              this.spawnParticle(
                u.x + Math.sin(u.yaw) * 0.8,
                u.y + 1.0,
                u.z + Math.cos(u.yaw) * 0.8,
                (Math.random() - 0.5) * 1.4,
                1.6,
                (Math.random() - 0.5) * 1.4,
                node.type === 'oil' ? 0xf59e0b : node.type === 'steel' ? 0xbae6fd : 0x86efac,
                0.32,
                0.28,
                0.08,
                4.5,
              );
            }
            if (u.gatherTimer >= 2.0) {
              const take = Math.min(24, node.remaining);
              node.remaining -= take;
              u.carryType = node.type;
              u.carryAmount = take;
              u.gatherTimer = 0;
              u.state = 'return';
              if (u.rig.carryCrate) {
                u.rig.carryCrate.visible = true;
                u.rig.carryCrate.material =
                  node.type === 'steel' ? this.mats.steel : node.type === 'oil' ? this.mats.scaffold : this.mats.crateOlive;
              }
              this.syncResourceVisual(node);
              if (node.remaining <= 0) {
                this.entityGroup.remove(node.rig.root);
                this.removeProxy(node.rig.hitProxy);
                disposeObjectGeometries(node.rig.root);
                this.resources.delete(node.id);
                if (this.selectedResourceId === node.id) this.selectedResourceId = null;
              }
            }
          }
        }
      } else if (u.state === 'return') {
        const drop = this.findNearestDropoff(u.faction, u.x, u.z);
        if (!drop) {
          u.state = 'idle';
        } else {
          const d = Math.hypot(drop.x - u.x, drop.z - u.z);
          const reach = BUILDINGS[drop.type].footprint + 1.8;
          if (d > reach) {
            moveGoalX = drop.x;
            moveGoalZ = drop.z;
            stopDist = reach - 0.3;
          } else {
            if (u.carryType && u.carryAmount > 0) {
              const st = this.factions[u.faction];
              st.resources[u.carryType] += u.carryAmount;
              st.stats.resourcesGathered += u.carryAmount;
              if (u.faction === this.localFaction && this.phase === 'playing') {
                this.spawnPopup(u.x, u.y + 2.2, u.z, `+${u.carryAmount}`, RESOURCE_LABELS[u.carryType].color);
                this.hudDirty = true;
              }
            }
            u.carryAmount = 0;
            if (u.rig.carryCrate) u.rig.carryCrate.visible = false;
            if (u.targetResourceId && this.resources.has(u.targetResourceId)) {
              u.state = 'gather';
            } else {
              const next = this.findNearestResource(u.x, u.z, u.carryType ?? undefined, 65);
              if (next) {
                u.targetResourceId = next.id;
                u.state = 'gather';
              } else {
                u.state = 'idle';
              }
            }
          }
        }
      } else if (u.state === 'build') {
        const b = u.targetBuildingId ? this.buildings.get(u.targetBuildingId) ?? null : null;
        if (!b || (b.complete && b.hp >= b.maxHp)) {
          u.state = 'idle';
          u.targetBuildingId = null;
        } else {
          const d = Math.hypot(b.x - u.x, b.z - u.z);
          const reach = BUILDINGS[b.type].footprint + 1.9;
          if (d > reach) {
            moveGoalX = b.x;
            moveGoalZ = b.z;
            stopDist = reach - 0.35;
          } else {
            aimTargetX = b.x;
            aimTargetZ = b.z;
            if (Math.random() < dt * 7) {
              this.spawnParticle(
                u.x + Math.sin(u.yaw) * 0.9,
                u.y + 1.15,
                u.z + Math.cos(u.yaw) * 0.9,
                (Math.random() - 0.5) * 2.5,
                1.8 + Math.random(),
                (Math.random() - 0.5) * 2.5,
                0xfde047,
                0.28,
                0.24,
                0.05,
                6.0,
              );
            }
            if (!b.complete) {
              const rate = dt / BUILDINGS[b.type].buildTime;
              b.buildProgress = Math.min(1, b.buildProgress + rate);
              b.hp = Math.min(b.maxHp, b.hp + b.maxHp * rate * 0.9);
              b.rig.structure.scale.y = 0.16 + b.buildProgress * 0.84;
              if (b.buildProgress >= 1) {
                b.complete = true;
                b.hp = b.maxHp;
                b.rig.structure.scale.y = 1;
                b.rig.scaffold.visible = false;
                this.factions[b.faction].stats.buildingsBuilt++;
                this.recomputeFactionEconomy(b.faction);
                if (b.faction === this.localFaction) {
                  this.sound.playComplete();
                  this.showToast(`اكتمل بناء ${BUILDINGS[b.type].name}.`, 'success');
                } else if (this.netMode === 'host') {
                  this.pendingNetEvents.push({ k: 'toast', text: `اكتمل بناء ${BUILDINGS[b.type].name}.`, tone: 'success' });
                }
                // After finishing, send engineer back to nearest resource if nothing else pending
                const other = Array.from(this.buildings.values()).find(
                  (ob) => ob.faction === u.faction && !ob.complete && Math.hypot(ob.x - u.x, ob.z - u.z) < 28,
                );
                if (other) {
                  u.targetBuildingId = other.id;
                } else {
                  u.state = 'idle';
                  u.targetBuildingId = null;
                }
              }
            } else {
              // Repair damaged building
              b.hp = Math.min(b.maxHp, b.hp + dt * 55);
            }
          }
        }
      } else {
        // Medical / combat / movement states
        if (def.healAmount && def.healRange) {
          const canHealTarget = (cand: UnitEntity): boolean => {
            if (cand.id === u.id || cand.faction !== u.faction || cand.hp >= cand.maxHp) return false;
            const cDef = UNITS[cand.type];
            if (cDef.isAir) return false;
            if (cDef.category === 'vehicle' && (def.healVehiclesMult ?? 0) <= 0) return false;
            return true;
          };

          let tu = u.targetUnitId ? this.units.get(u.targetUnitId) ?? null : null;
          if (tu && !canHealTarget(tu)) {
            tu = null;
            u.targetUnitId = null;
          }

          if (!tu && (u.state === 'idle' || u.state === 'attack_move')) {
            const scan = def.healRange + 9;
            let bestRatio = 1;
            for (const cand of this.units.values()) {
              if (!canHealTarget(cand)) continue;
              const d = Math.hypot(cand.x - u.x, cand.z - u.z) - UNITS[cand.type].radius;
              if (d > scan) continue;
              const ratio = cand.hp / cand.maxHp;
              if (ratio < bestRatio) {
                bestRatio = ratio;
                tu = cand;
              }
            }
            if (tu) u.targetUnitId = tu.id;
          }

          if (tu) {
            const tDef = UNITS[tu.type];
            const dist = Math.hypot(tu.x - u.x, tu.z - u.z) - tDef.radius;
            if (dist > def.healRange) {
              moveGoalX = tu.x;
              moveGoalZ = tu.z;
              stopDist = Math.max(0.8, def.healRange + tDef.radius - 0.8);
            } else {
              aimTargetX = tu.x;
              aimTargetZ = tu.z;
              if (u.healCooldown <= 0) {
                const isVeh = tDef.category === 'vehicle';
                const amount = def.healAmount * (isVeh ? (def.healVehiclesMult ?? 0) : 1);
                const before = tu.hp;
                tu.hp = Math.min(tu.maxHp, tu.hp + amount);
                u.healCooldown = def.healCooldown ?? 0.8;
                const gained = tu.hp - before;
                if (gained > 0) {
                  this.spawnHealVfx(tu.x, tu.y, tu.z, gained, u.faction === this.localFaction);
                  this.hudDirty = true;
                }
              }
            }
          } else if (u.state === 'heal' || u.state === 'attack') {
            u.state = 'idle';
          }
        } else if (def.category !== 'worker') {
          // Validate current explicit target
          let tgtUnit = u.targetUnitId ? this.units.get(u.targetUnitId) ?? null : null;
          let tgtBld = u.targetBuildingId ? this.buildings.get(u.targetBuildingId) ?? null : null;
          if (tgtUnit && (tgtUnit.faction === u.faction || (UNITS[tgtUnit.type].isAir && !def.canHitAir))) {
            tgtUnit = null;
            u.targetUnitId = null;
          }
          if (tgtBld && tgtBld.faction === u.faction) {
            tgtBld = null;
            u.targetBuildingId = null;
          }

          // Auto-acquire enemy when idle or attack-moving
          if (!tgtUnit && !tgtBld && (u.state === 'idle' || u.state === 'attack_move')) {
            const scanRange = u.state === 'attack_move' || u.stance === 'aggressive' ? def.aggroRange : def.range;
            const found = this.findNearestEnemy(u.faction, u.x, u.z, scanRange, Boolean(def.canHitAir));
            if (found) {
              if (found.kind === 'unit') {
                u.targetUnitId = found.id;
                tgtUnit = this.units.get(found.id) ?? null;
              } else {
                u.targetBuildingId = found.id;
                tgtBld = this.buildings.get(found.id) ?? null;
              }
            }
          }

          if (tgtUnit || tgtBld) {
            const tx = tgtUnit ? tgtUnit.x : tgtBld!.x;
            const tz = tgtUnit ? tgtUnit.z : tgtBld!.z;
            const ty = tgtUnit ? tgtUnit.y + 0.95 : tgtBld!.y + 1.8;
            const tRadius = tgtUnit ? UNITS[tgtUnit.type].radius : BUILDINGS[tgtBld!.type].footprint;
            const dist = Math.hypot(tx - u.x, tz - u.z) - tRadius;

            if (dist > def.range) {
              if (u.state === 'idle' && u.stance === 'defensive') {
                u.targetUnitId = null;
                u.targetBuildingId = null;
              } else {
                moveGoalX = tx;
                moveGoalZ = tz;
                stopDist = def.range + tRadius - 0.6;
              }
            } else {
              aimTargetX = tx;
              aimTargetZ = tz;
              if (u.attackCooldown <= 0 && def.projectile !== 'none') {
                u.attackCooldown = def.cooldown;
                u.recoil = 0.45;
                const dmgMult = this.getDamageMultiplier(u.faction);
                const fireYaw = u.rig.turret ? u.yaw + u.turretYaw : u.yaw;
                const muzzleDist = def.category === 'vehicle' ? def.radius + 1.2 : 0.95;
                const muzzleY = def.isAir ? u.y + 0.6 : u.y + (def.category === 'vehicle' ? 1.65 : 1.25);
                this.spawnProjectile(
                  u.faction,
                  def.projectile,
                  u.x + Math.sin(fireYaw) * muzzleDist,
                  muzzleY,
                  u.z + Math.cos(fireYaw) * muzzleDist,
                  tx,
                  ty,
                  tz,
                  tgtUnit ? tgtUnit.id : null,
                  tgtBld ? tgtBld.id : null,
                  def.damage * dmgMult,
                  def.splashRadius ?? 0,
                  def.bonusVs,
                  def.bonusMult,
                );
              }
            }
          } else if (u.state === 'attack') {
            u.state = 'idle';
          }
        }

        if (moveGoalX === null && (u.state === 'move' || (u.state === 'attack_move' && aimTargetX === null))) {
          const d = Math.hypot(u.targetX - u.x, u.targetZ - u.z);
          if (d <= 0.85) {
            u.state = 'idle';
            u.waypoints = [];
          } else {
            moveGoalX = u.targetX;
            moveGoalZ = u.targetZ;
            stopDist = 0.6;
          }
        }
      }

      // Smart A* waypoint routing for ground units on water maps
      if (!def.isAir && MAPS[this.currentMapId].hasWater && moveGoalX !== null && moveGoalZ !== null) {
        const goalShifted = Math.hypot(moveGoalX - u.pathGoalX, moveGoalZ - u.pathGoalZ) > 3.5;
        if ((u.waypoints.length === 0 || goalShifted) && u.pathCooldown <= 0 && pathsComputedThisTick < 6) {
          u.waypoints = this.terrain.findPath(u.x, u.z, moveGoalX, moveGoalZ);
          u.pathGoalX = moveGoalX;
          u.pathGoalZ = moveGoalZ;
          u.pathCooldown = 0.65;
          pathsComputedThisTick++;
        }
        while (u.waypoints.length > 1 && Math.hypot(u.waypoints[0][0] - u.x, u.waypoints[0][1] - u.z) < 3.6) {
          u.waypoints.shift();
        }
        if (u.waypoints.length > 0) {
          moveGoalX = u.waypoints[0][0];
          moveGoalZ = u.waypoints[0][1];
          if (u.waypoints.length > 1) {
            stopDist = 0.4;
          }
        }
      }

      // Compute steering velocity + soft separation + building avoidance
      let vx = 0;
      let vz = 0;
      let moving = false;
      if (moveGoalX !== null && moveGoalZ !== null) {
        const dx = moveGoalX - u.x;
        const dz = moveGoalZ - u.z;
        const dist = Math.hypot(dx, dz);
        if (dist > stopDist) {
          vx = (dx / dist) * def.speed;
          vz = (dz / dist) * def.speed;
          moving = true;
        }
      }

      // Soft separation between units on the same altitude layer
      for (const o of unitList) {
        if (o.id === u.id) continue;
        if (Boolean(UNITS[o.type].isAir) !== Boolean(def.isAir)) continue;
        const minSep = def.radius + UNITS[o.type].radius + 0.35;
        const dx = u.x - o.x;
        const dz = u.z - o.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const push = ((minSep - d) / minSep) * (moving ? 5.8 : 2.8);
          vx += (dx / d) * push;
          vz += (dz / d) * push;
        }
      }

      // Building obstacle push-out for ground units
      if (!def.isAir) {
        for (const b of this.buildings.values()) {
          const minSep = def.radius + BUILDINGS[b.type].footprint + 0.25;
          const dx = u.x - b.x;
          const dz = u.z - b.z;
          const dSq = dx * dx + dz * dz;
          if (dSq > 0.0001 && dSq < minSep * minSep) {
            const d = Math.sqrt(dSq);
            const push = (minSep - d) * 14;
            vx += (dx / d) * push;
            vz += (dz / d) * push;
          }
        }
      }

      // Clamp speed & integrate
      const spd = Math.hypot(vx, vz);
      const maxSpd = def.speed * 1.15;
      if (spd > maxSpd) {
        vx = (vx / spd) * maxSpd;
        vz = (vz / spd) * maxSpd;
      }

      const limit = MAP_HALF_SIZE - 3;
      const nx = THREE.MathUtils.clamp(u.x + vx * dt, -limit, limit);
      const nz = THREE.MathUtils.clamp(u.z + vz * dt, -limit, limit);
      if (!def.isAir && this.terrain.isWaterAt(nx, nz)) {
        // Slide cleanly along dry bank or around central desert oasis
        if (!this.terrain.isWaterAt(nx, u.z)) {
          u.x = nx;
        } else if (!this.terrain.isWaterAt(u.x, nz)) {
          u.z = nz;
        } else if (this.currentMapId === 'desert') {
          const od = Math.hypot(u.x, u.z) || 1;
          const ox = u.x / od;
          const oz = u.z / od;
          const tx = -oz;
          const tz = ox;
          const tangSign = vx * tx + vz * tz >= 0 ? 1 : -1;
          u.x = THREE.MathUtils.clamp(u.x + (ox * 3.5 + tx * tangSign * def.speed * 0.75) * dt, -limit, limit);
          u.z = THREE.MathUtils.clamp(u.z + (oz * 3.5 + tz * tangSign * def.speed * 0.75) * dt, -limit, limit);
        } else if (this.terrain.isWaterAt(u.x, u.z)) {
          const [sx, sz] = this.findSafeShowcaseUnitSpot(u.x, u.z, false);
          u.x = sx;
          u.z = sz;
        }
      } else {
        u.x = nx;
        u.z = nz;
      }
      const gy = this.terrain.heightAt(u.x, u.z);
      u.y = def.isAir ? Math.max(0, gy) + HELI_ALTITUDE + Math.sin(this.elapsed * 2.8 + u.id) * 0.22 : gy;

      // Facing yaw & turret tracking
      if (moving && spd > 0.4) {
        u.yaw = dampAngle(u.yaw, Math.atan2(vx, vz), def.category === 'vehicle' ? 6.5 : 11, dt);
      } else if (aimTargetX !== null && aimTargetZ !== null && !u.rig.turret) {
        u.yaw = dampAngle(u.yaw, Math.atan2(aimTargetX - u.x, aimTargetZ - u.z), 12, dt);
      }

      if (u.rig.turret) {
        const desiredLocal =
          aimTargetX !== null && aimTargetZ !== null ? Math.atan2(aimTargetX - u.x, aimTargetZ - u.z) - u.yaw : 0;
        u.turretYaw = dampAngle(u.turretYaw, desiredLocal, 8.5, dt);
        u.rig.turret.rotation.y = u.turretYaw;
      }

      // Apply transforms to rig
      u.rig.root.position.set(u.x, gy, u.z);
      u.rig.body.rotation.y = u.yaw;
      if (def.isAir) {
        u.rig.body.position.y = u.y - gy;
        // Subtle banking tilt when flying
        const forwardTilt = moving ? 0.14 : 0;
        u.rig.body.rotation.x = THREE.MathUtils.damp(u.rig.body.rotation.x, forwardTilt, 5, dt);
      }
      if (u.rig.barrel && u.rig.barrelBaseZ !== undefined) {
        u.rig.barrel.position.z = u.rig.barrelBaseZ - u.recoil * 0.42;
      }
      if (u.rig.rotor) u.rig.rotor.rotation.y += dt * 22;
      if (u.rig.tailRotor) u.rig.tailRotor.rotation.x += dt * 28;
      if (u.rig.leftLeg && u.rig.rightLeg) {
        if (moving) {
          u.walkPhase += dt * 11.5;
          u.rig.leftLeg.rotation.x = Math.sin(u.walkPhase) * 0.55;
          u.rig.rightLeg.rotation.x = -Math.sin(u.walkPhase) * 0.55;
        } else {
          u.rig.leftLeg.rotation.x = THREE.MathUtils.damp(u.rig.leftLeg.rotation.x, 0, 10, dt);
          u.rig.rightLeg.rotation.x = THREE.MathUtils.damp(u.rig.rightLeg.rotation.x, 0, 10, dt);
        }
      }
      if (u.rig.lightbarL && u.rig.lightbarR) {
        const flash = Math.sin(this.elapsed * 11 + u.id * 1.7) > 0;
        u.rig.lightbarL.visible = flash;
        u.rig.lightbarR.visible = !flash;
      }
      if (this.fog.isEnabled() && u.faction !== this.localFaction) {
        u.rig.root.visible = this.fog.isVisible(u.x, u.z);
      }
    }

    // 5. Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      // Track moving unit for homing rockets
      if (p.kind === 'rocket' && p.targetUnitId) {
        const tu = this.units.get(p.targetUnitId);
        if (tu) {
          p.targetX = tu.x;
          p.targetY = tu.y + 0.9;
          p.targetZ = tu.z;
        }
      }
      p.progress += dt / p.duration;
      const t = Math.min(1, p.progress);
      const prevX = p.mesh.position.x;
      const prevY = p.mesh.position.y;
      const prevZ = p.mesh.position.z;
      const nx = p.startX + (p.targetX - p.startX) * t;
      const nz = p.startZ + (p.targetZ - p.startZ) * t;
      const ny = p.startY + (p.targetY - p.startY) * t + Math.sin(t * Math.PI) * p.arcHeight;
      p.mesh.position.set(nx, ny, nz);
      p.mesh.visible = !this.fog.isEnabled() || this.fog.isVisible(nx, nz);
      if (t > 0.02) {
        _vec3.set(nx + (nx - prevX), ny + (ny - prevY), nz + (nz - prevZ));
        p.mesh.lookAt(_vec3);
      }

      if (p.kind === 'rocket') {
        p.smokeTimer -= dt;
        if (p.smokeTimer <= 0) {
          p.smokeTimer = 0.045;
          this.spawnParticle(nx, ny, nz, 0, 0.35, 0, 0xe2e8f0, 0.36, 0.38, 1.05, 0);
        }
      }

      if (p.progress >= 1) {
        this.vfxGroup.remove(p.mesh);
        this.projectiles.splice(i, 1);

        if (p.splashRadius > 0) {
          this.spawnExplosion(p.targetX, p.targetY, p.targetZ, p.splashRadius >= 3.0);
          for (const u of Array.from(this.units.values())) {
            if (u.faction === p.faction) continue;
            const d = Math.hypot(u.x - p.targetX, u.z - p.targetZ);
            if (d <= p.splashRadius + UNITS[u.type].radius) {
              const falloff = 1 - (d / (p.splashRadius + UNITS[u.type].radius + 0.5)) * 0.45;
              this.dealDamageToUnit(u, p.damage * falloff, p.faction, p.bonusVs, p.bonusMult);
            }
          }
          for (const b of Array.from(this.buildings.values())) {
            if (b.faction === p.faction) continue;
            const d = Math.hypot(b.x - p.targetX, b.z - p.targetZ);
            if (d <= p.splashRadius + BUILDINGS[b.type].footprint) {
              this.dealDamageToBuilding(b, p.damage, p.faction, p.bonusVs, p.bonusMult);
            }
          }
        } else {
          if (p.targetUnitId) {
            const tu = this.units.get(p.targetUnitId);
            if (tu) this.dealDamageToUnit(tu, p.damage, p.faction, p.bonusVs, p.bonusMult);
          } else if (p.targetBuildingId) {
            const tb = this.buildings.get(p.targetBuildingId);
            if (tb) this.dealDamageToBuilding(tb, p.damage, p.faction, p.bonusVs, p.bonusMult);
          }
          if (p.kind !== 'bullet') {
            this.spawnExplosion(p.targetX, p.targetY, p.targetZ, false);
          } else {
            this.spawnParticle(p.targetX, p.targetY, p.targetZ, 0, 0.8, 0, 0xfef08a, 0.16, 0.35, 0.08, 3);
          }
        }
      }
    }

    // 6. Update particles, order rings, popups
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.vfxGroup.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      const t = 1 - pt.life / pt.maxLife;
      const s = pt.startScale + (pt.endScale - pt.startScale) * t;
      pt.mesh.scale.setScalar(s);
      (pt.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.88;
    }

    for (let i = this.orderRings.length - 1; i >= 0; i--) {
      const rg = this.orderRings[i];
      rg.life -= dt;
      if (rg.life <= 0) {
        this.vfxGroup.remove(rg.mesh);
        (rg.mesh.material as THREE.Material).dispose();
        this.orderRings.splice(i, 1);
        continue;
      }
      const t = 1 - rg.life / rg.maxLife;
      rg.mesh.scale.setScalar(0.35 + (rg.maxScale - 0.35) * t);
      (rg.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pp = this.popups[i];
      pp.life -= dt;
      pp.y += dt * 1.4;
      if (pp.life <= 0) this.popups.splice(i, 1);
    }

    if (this.alertBlip) {
      this.alertBlip.life -= dt;
      if (this.alertBlip.life <= 0) this.alertBlip = null;
    }

    // 7. Step AI Commander (single-player only)
    if (this.phase === 'playing' && this.netMode === 'single') {
      this.ai.update(dt, this.elapsed, {
        getState: () => this.factions.enemy,
        getEnemyUnits: () =>
          Array.from(this.units.values())
            .filter((u) => u.faction === 'enemy')
            .map((u) => ({
              id: u.id,
              type: u.type,
              x: u.x,
              z: u.z,
              idle: u.state === 'idle',
              isCombat: UNITS[u.type].category !== 'worker',
            })),
        getEnemyBuildings: () =>
          Array.from(this.buildings.values())
            .filter((b) => b.faction === 'enemy')
            .map((b) => ({
              id: b.id,
              type: b.type,
              x: b.x,
              z: b.z,
              complete: b.complete,
              queueLen: b.queue.length,
            })),
        getPlayerBuildings: () =>
          Array.from(this.buildings.values())
            .filter((b) => b.faction === 'player')
            .map((b) => ({ id: b.id, type: b.type, x: b.x, z: b.z })),
        getPlayerUnitsNear: (x, z, r) =>
          Array.from(this.units.values())
            .filter((u) => u.faction === 'player' && Math.hypot(u.x - x, u.z - z) <= r)
            .map((u) => ({ id: u.id, x: u.x, z: u.z })),
        findNearestResource: (x, z, type) => {
          const n = this.findNearestResource(x, z, type);
          return n ? { id: n.id, x: n.x, z: n.z } : null;
        },
        placeAiBuilding: (type, nearX, nearZ) => {
          const def = BUILDINGS[type];
          if (!canAfford(this.factions.enemy.resources, def.cost)) return false;
          for (let ring = 0; ring < 5; ring++) {
            const rad = 2 + ring * 5.2;
            const steps = 8 + ring * 4;
            for (let s = 0; s < steps; s++) {
              const ang = (s / steps) * Math.PI * 2 + ring * 0.4;
              const px = nearX + Math.cos(ang) * rad;
              const pz = nearZ + Math.sin(ang) * rad;
              if (this.canPlaceBuildingClean(type, px, pz)) {
                this.spendResources('enemy', def.cost);
                const bld = this.spawnBuilding(type, 'enemy', px, pz, false);
                // Dispatch an engineer
                const eng = Array.from(this.units.values()).find(
                  (u) => u.faction === 'enemy' && u.type === 'engineer' && u.state !== 'build',
                );
                if (eng) this.orderBuild(eng, bld.id);
                return true;
              }
            }
          }
          return false;
        },
        queueAiUnit: (buildingId, type) => {
          const b = this.buildings.get(buildingId);
          if (!b || b.faction !== 'enemy' || !b.complete) return false;
          const def = UNITS[type];
          const st = this.factions.enemy;
          if (st.era < def.era || st.popUsed + def.pop > st.popCap || !canAfford(st.resources, def.cost)) return false;
          this.spendResources('enemy', def.cost);
          b.queue.push({ kind: 'unit', id: type, remaining: def.trainTime, total: def.trainTime });
          this.recomputeFactionEconomy('enemy');
          return true;
        },
        queueAiEra: (hqId) => {
          const hq = this.buildings.get(hqId);
          const st = this.factions.enemy;
          if (!hq || st.era >= 3 || st.eraAdvancing) return false;
          const nextEra = (st.era + 1) as 2 | 3;
          const def = ERAS[nextEra];
          if (!canAfford(st.resources, def.cost)) return false;
          this.spendResources('enemy', def.cost);
          st.eraAdvancing = true;
          hq.queue.unshift({ kind: 'era', id: nextEra, remaining: def.researchTime, total: def.researchTime });
          return true;
        },
        queueAiUpgrade: (labId, type) => {
          const lab = this.buildings.get(labId);
          const st = this.factions.enemy;
          if (!lab || st.upgrades[type] || st.upgradesResearching[type]) return false;
          const def = UPGRADES[type];
          if (!canAfford(st.resources, def.cost)) return false;
          this.spendResources('enemy', def.cost);
          st.upgradesResearching[type] = true;
          lab.queue.push({ kind: 'upgrade', id: type, remaining: def.researchTime, total: def.researchTime });
          return true;
        },
        assignGather: (unitId, resourceId) => {
          const u = this.units.get(unitId);
          if (u) this.orderGather(u, resourceId);
        },
        assignBuild: (unitId, buildingId) => {
          const u = this.units.get(unitId);
          if (u) this.orderBuild(u, buildingId);
        },
        orderAttackMove: (ids, x, z) => {
          this.orderMoveGroup(ids, x, z, true);
        },
        grantBonus: (steel, oil, supplies) => {
          this.factions.enemy.resources.steel += steel;
          this.factions.enemy.resources.oil += oil;
          this.factions.enemy.resources.supplies += supplies;
        },
      });
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      const def = MAPS[this.currentMapId];
      const pb = def.playerBase;
      const b = this.getBaseBasis(pb);

      const orbitSpeed = this.showcaseAngle === 'overview' ? 0.05 : this.showcaseAngle === 'frontline' ? 0.075 : 0.065;
      this.titleOrbitAngle += dt * orbitSpeed;

      const isEarth = this.currentMapId === 'earth';
      let anchorX = pb[0] + b.fx * 10;
      let anchorY = 2.6;
      let anchorZ = pb[1] + b.fz * 10;
      let dist = isEarth ? 46 : 41;
      let pitch = 1.04;

      if (this.showcaseAngle === 'frontline') {
        const fwd = isEarth ? 20 : 21;
        anchorX = pb[0] + b.fx * fwd;
        anchorY = 2.1;
        anchorZ = pb[1] + b.fz * fwd;
        dist = isEarth ? 27 : 25;
        pitch = 1.19;
      } else if (this.showcaseAngle === 'overview') {
        anchorX = 0;
        anchorY = isEarth ? 0 : 2.0;
        anchorZ = 0;
        dist = isEarth ? 225 : 132;
        pitch = isEarth ? 0.78 : 0.94;
      }

      const horiz = Math.sin(pitch) * dist;
      const goalPx = anchorX + Math.sin(this.titleOrbitAngle) * horiz;
      const goalPz = anchorZ + Math.cos(this.titleOrbitAngle) * horiz;
      const groundAtCam = Math.max(0, this.terrain.heightAt(goalPx, goalPz));
      const goalPy = Math.max(groundAtCam + 5.5, Math.cos(pitch) * dist + 1.8);

      // Frame slightly right-of-target on wide screens so the base sits cleanly left of the RTL menu panel
      const wideScreen = this.container.clientWidth >= 900;
      let goalLx = anchorX;
      let goalLz = anchorZ;
      if (wideScreen) {
        const fx = anchorX - goalPx;
        const fz = anchorZ - goalPz;
        const fl = Math.hypot(fx, fz) || 1;
        const rightX = -fz / fl;
        const rightZ = fx / fl;
        const shift = this.showcaseAngle === 'overview' ? dist * 0.14 : dist * 0.18;
        goalLx += rightX * shift;
        goalLz += rightZ * shift;
      }

      if (this.showcaseSnap) {
        this.showcaseCamPos.set(goalPx, goalPy, goalPz);
        this.showcaseCamLook.set(goalLx, anchorY, goalLz);
        this.showcaseSnap = false;
      } else {
        this.showcaseCamPos.x = THREE.MathUtils.damp(this.showcaseCamPos.x, goalPx, 4.2, dt);
        this.showcaseCamPos.y = THREE.MathUtils.damp(this.showcaseCamPos.y, goalPy, 4.2, dt);
        this.showcaseCamPos.z = THREE.MathUtils.damp(this.showcaseCamPos.z, goalPz, 4.2, dt);
        this.showcaseCamLook.x = THREE.MathUtils.damp(this.showcaseCamLook.x, goalLx, 4.2, dt);
        this.showcaseCamLook.y = THREE.MathUtils.damp(this.showcaseCamLook.y, anchorY, 4.2, dt);
        this.showcaseCamLook.z = THREE.MathUtils.damp(this.showcaseCamLook.z, goalLz, 4.2, dt);
      }

      this.camera.position.copy(this.showcaseCamPos);
      this.camera.lookAt(this.showcaseCamLook);
      this.sunLight.target.position.set(anchorX, 0, anchorZ);
      this.sunLight.position.set(anchorX - 52, 86, anchorZ + 44);
      return;
    }

    if (this.phase === 'playing') {
      const panSpeed = 38 + (this.camDist - 24) * 0.65;
      let moveForward = 0;
      let moveRight = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

      if (moveForward !== 0 || moveRight !== 0) {
        const len = Math.hypot(moveForward, moveRight);
        moveForward /= len;
        moveRight /= len;
        const sinY = Math.sin(this.camYawGoal);
        const cosY = Math.cos(this.camYawGoal);
        // Forward on screen points toward (-sinY, -cosY), right points toward (cosY, -sinY)
        this.camGoal.x += (-sinY * moveForward + cosY * moveRight) * panSpeed * dt;
        this.camGoal.z += (-cosY * moveForward - sinY * moveRight) * panSpeed * dt;
      }

      if (this.keys.has('BracketLeft')) this.camYawGoal -= dt * 1.4;
      if (this.keys.has('BracketRight')) this.camYawGoal += dt * 1.4;
    }

    const clamp = MAP_HALF_SIZE - 8;
    this.camGoal.x = THREE.MathUtils.clamp(this.camGoal.x, -clamp, clamp);
    this.camGoal.z = THREE.MathUtils.clamp(this.camGoal.z, -clamp, clamp);

    this.camTarget.x = THREE.MathUtils.damp(this.camTarget.x, this.camGoal.x, 10, dt);
    this.camTarget.z = THREE.MathUtils.damp(this.camTarget.z, this.camGoal.z, 10, dt);
    this.camDist = THREE.MathUtils.damp(this.camDist, this.camDistGoal, 10, dt);
    this.camYaw = THREE.MathUtils.damp(this.camYaw, this.camYawGoal, 10, dt);

    // Subtle pitch flatten as you zoom in for cinematic closeness
    const maxCamDist = this.currentMapId === 'earth' ? 145 : 112;
    const zoomT = THREE.MathUtils.clamp((this.camDist - 24) / (maxCamDist - 24), 0, 1);
    this.camPitch = THREE.MathUtils.lerp(0.96, 0.72, zoomT);

    const horiz = Math.sin(this.camPitch) * this.camDist;
    const vert = Math.cos(this.camPitch) * this.camDist;

    let sx = 0;
    let sz = 0;
    if (this.shakeIntensity > 0.005) {
      sx = (Math.random() - 0.5) * this.shakeIntensity;
      sz = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 10, dt);
    }

    this.camera.position.set(
      this.camTarget.x + Math.sin(this.camYaw) * horiz + sx,
      vert + Math.max(0, this.terrain.heightAt(this.camTarget.x, this.camTarget.z)) * 0.4,
      this.camTarget.z + Math.cos(this.camYaw) * horiz + sz,
    );
    this.camera.lookAt(this.camTarget.x, 0, this.camTarget.z);

    // Keep shadow frustum anchored on camera target for crisp shadows everywhere
    this.sunLight.target.position.set(this.camTarget.x, 0, this.camTarget.z);
    this.sunLight.position.set(this.camTarget.x - 52, 86, this.camTarget.z + 44);
  }

  private renderOverlay2D(): void {
    const ctx = this.overlayCtx;
    const canvas = this.overlayCanvas;
    if (!ctx || !canvas) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = canvas.width / Math.max(1, w);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (this.phase === 'title') return;

    const project = (wx: number, wy: number, wz: number): { x: number; y: number; visible: boolean } => {
      _vec3.set(wx, wy, wz).project(this.camera);
      return {
        x: ((_vec3.x + 1) * 0.5) * w,
        y: ((-_vec3.y + 1) * 0.5) * h,
        visible: _vec3.z >= -1 && _vec3.z <= 1,
      };
    };

    const drawBar = (cx: number, cy: number, bw: number, bh: number, ratio: number, color: string) => {
      const clamped = Math.max(0, Math.min(1, ratio));
      ctx.fillStyle = 'rgba(10, 15, 24, 0.85)';
      ctx.fillRect(cx - bw / 2 - 1, cy - 1, bw + 2, bh + 2);
      ctx.fillStyle = color;
      ctx.fillRect(cx - bw / 2, cy, bw * clamped, bh);
    };

    // Draw selected building rally line
    if (this.selectedBuildingId) {
      const b = this.buildings.get(this.selectedBuildingId);
      if (b && b.faction === this.localFaction && b.complete && BUILDINGS[b.type].canTrain) {
        const p0 = project(b.x, b.y + 0.4, b.z);
        const p1 = project(b.rallyX, this.terrain.heightAt(b.rallyX, b.rallyZ) + 0.3, b.rallyZ);
        if (p0.visible && p1.visible) {
          ctx.save();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(p1.x, p1.y, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Unit HP bars
    for (const u of this.units.values()) {
      if (!u.rig.root.visible) continue;
      const selected = this.selectedUnitIds.has(u.id);
      const damaged = u.hp < u.maxHp;
      if (!selected && !damaged) continue;
      const def = UNITS[u.type];
      const p = project(u.x, u.y + (def.category === 'vehicle' || def.isAir ? 2.6 : 2.35), u.z);
      if (!p.visible || p.x < -40 || p.x > w + 40 || p.y < -20 || p.y > h + 20) continue;
      const ratio = u.hp / u.maxHp;
      const col = u.faction === this.enemyFaction ? '#ef4444' : ratio > 0.55 ? '#22c55e' : ratio > 0.28 ? '#f59e0b' : '#ef4444';
      drawBar(p.x, p.y, def.category === 'vehicle' || def.isAir ? 36 : 24, 3.5, ratio, col);
    }

    // Building HP & build progress bars
    for (const b of this.buildings.values()) {
      if (!b.rig.root.visible) continue;
      const selected = this.selectedBuildingId === b.id;
      const damaged = b.hp < b.maxHp;
      if (!selected && !damaged && b.complete) continue;
      const p = project(b.x, b.y + (b.type === 'hq' ? 6.8 : 4.4), b.z);
      if (!p.visible || p.x < -60 || p.x > w + 60 || p.y < -30 || p.y > h + 30) continue;
      const bw = b.type === 'hq' ? 62 : 46;
      if (!b.complete) {
        drawBar(p.x, p.y, bw, 4.5, b.buildProgress, '#f59e0b');
      } else {
        const ratio = b.hp / b.maxHp;
        const col = b.faction === this.enemyFaction ? '#ef4444' : ratio > 0.55 ? '#22c55e' : ratio > 0.28 ? '#f59e0b' : '#ef4444';
        drawBar(p.x, p.y, bw, 4.5, ratio, col);
      }
    }

    // Floating gather popups
    if (this.popups.length > 0) {
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (const pp of this.popups) {
        const p = project(pp.x, pp.y, pp.z);
        if (!p.visible) continue;
        ctx.globalAlpha = Math.max(0, Math.min(1, pp.life / pp.maxLife));
        ctx.fillStyle = 'rgba(10, 15, 24, 0.85)';
        ctx.fillText(pp.text, p.x + 1, p.y + 1);
        ctx.fillStyle = pp.color;
        ctx.fillText(pp.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;
    }
  }

  private renderMinimap(): void {
    const ctx = this.minimapCtx;
    const canvas = this.minimapCanvas;
    if (!ctx || !canvas) return;
    const size = canvas.width;
    ctx.drawImage(this.terrain.minimapBase, 0, 0, size, size);

    const toMm = (wx: number, wz: number): [number, number] => [
      ((wx / (MAP_HALF_SIZE * 2)) + 0.5) * size,
      ((wz / (MAP_HALF_SIZE * 2)) + 0.5) * size,
    ];

    // Resource nodes (visible once explored)
    for (const r of this.resources.values()) {
      if (!this.fog.isExplored(r.x, r.z)) continue;
      const [mx, my] = toMm(r.x, r.z);
      ctx.fillStyle = RESOURCE_LABELS[r.type].color;
      ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
    }

    // Buildings (enemy visible only when currently in sight)
    for (const b of this.buildings.values()) {
      if (b.faction !== this.localFaction && !this.fog.isVisible(b.x, b.z)) continue;
      const [mx, my] = toMm(b.x, b.z);
      ctx.fillStyle = FACTION_COLORS[b.faction].hex;
      const s = b.type === 'hq' ? 6.5 : 4.2;
      ctx.fillRect(mx - s / 2, my - s / 2, s, s);
      if (this.selectedBuildingId === b.id) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.strokeRect(mx - s / 2 - 1, my - s / 2 - 1, s + 2, s + 2);
      }
    }

    // Units (enemy visible only when currently in sight)
    for (const u of this.units.values()) {
      if (u.faction !== this.localFaction && !this.fog.isVisible(u.x, u.z)) continue;
      const [mx, my] = toMm(u.x, u.z);
      ctx.fillStyle = u.faction === 'player' ? '#60a5fa' : '#f87171';
      ctx.fillRect(mx - 1.3, my - 1.3, 2.6, 2.6);
    }

    // Fog of war overlay on minimap
    if (this.fog.isEnabled()) {
      ctx.drawImage(this.fog.minimapOverlay, 0, 0, size, size);
    }

    // Attack alert diamond
    if (this.alertBlip) {
      const [mx, my] = toMm(this.alertBlip.x, this.alertBlip.z);
      const r = 5 + ((4.5 - this.alertBlip.life) * 8) % 9;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Camera viewport frame
    const corners: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    let started = false;
    for (const [nx, ny] of corners) {
      _mouseNdc.set(nx, ny);
      this.raycaster.setFromCamera(_mouseNdc, this.camera);
      if (this.raycaster.ray.intersectPlane(_groundPlane, _vec3b)) {
        const [mx, my] = toMm(
          THREE.MathUtils.clamp(_vec3b.x, -MAP_HALF_SIZE, MAP_HALF_SIZE),
          THREE.MathUtils.clamp(_vec3b.z, -MAP_HALF_SIZE, MAP_HALF_SIZE),
        );
        if (!started) {
          ctx.moveTo(mx, my);
          started = true;
        } else {
          ctx.lineTo(mx, my);
        }
      }
    }
    if (started) {
      ctx.closePath();
      ctx.stroke();
    }
  }

  private computeIncomePerSec(faction: Faction): ResourcePool {
    const out: ResourcePool = { steel: 0, oil: 0, supplies: 0 };
    const st = this.factions[faction];
    const eff = this.getPowerEfficiency(faction) * (st.upgrades.economy ? 1.35 : 1);
    for (const b of this.buildings.values()) {
      if (b.faction !== faction || !b.complete) continue;
      const inc = BUILDINGS[b.type].passiveIncome;
      if (!inc) continue;
      out.steel += (inc.steel ?? 0) * eff;
      out.oil += (inc.oil ?? 0) * eff;
      out.supplies += (inc.supplies ?? 0) * eff;
    }
    return out;
  }

  private emitHud(force = false): void {
    if (!force && !this.hudDirty) return;
    this.hudDirty = false;
    const st = this.factions[this.localFaction];

    let idleEngineers = 0;
    for (const u of this.units.values()) {
      if (u.faction === this.localFaction && u.type === 'engineer' && u.state === 'idle') idleEngineers++;
    }

    const selectedUnits: SelectionUnitSummary[] = [];
    for (const id of this.selectedUnitIds) {
      const u = this.units.get(id);
      if (!u) continue;
      selectedUnits.push({
        id: u.id,
        type: u.type,
        hp: Math.ceil(u.hp),
        maxHp: u.maxHp,
        stateLabel: STATE_LABELS[u.state],
        faction: u.faction,
        stance: u.stance,
        carrying: u.carryType && u.carryAmount > 0 ? { type: u.carryType, amount: u.carryAmount } : undefined,
      });
    }

    let selectedBuilding: SelectionBuildingSummary | null = null;
    if (this.selectedBuildingId) {
      const b = this.buildings.get(this.selectedBuildingId);
      if (b) {
        selectedBuilding = {
          id: b.id,
          type: b.type,
          hp: Math.ceil(b.hp),
          maxHp: b.maxHp,
          buildProgress: b.buildProgress,
          complete: b.complete,
          faction: b.faction,
          queue: b.queue.map((q) => ({ ...q })),
          rallyPoint: BUILDINGS[b.type].canTrain ? { x: b.rallyX, z: b.rallyZ } : null,
        };
      }
    }

    let selectedResource: SelectionResourceSummary | null = null;
    if (this.selectedResourceId) {
      const r = this.resources.get(this.selectedResourceId);
      if (r) {
        selectedResource = {
          id: r.id,
          type: r.type,
          remaining: Math.ceil(r.remaining),
          maxAmount: r.maxAmount,
        };
      }
    }

    let enemyHqHpRatio = this.netMode === 'guest' ? this.guestHostHqRatio : 0;
    let playerHqHpRatio = 0;
    for (const b of this.buildings.values()) {
      if (b.type === 'hq') {
        if (b.faction === this.enemyFaction) enemyHqHpRatio = Math.max(0, b.hp / b.maxHp);
        else playerHqHpRatio = Math.max(0, b.hp / b.maxHp);
      }
    }

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mapId: this.currentMapId,
      difficulty: this.difficulty,
      elapsed: this.elapsed,
      gameSpeed: this.gameSpeed,
      muted: this.sound.isMuted(),
      resources: {
        steel: Math.floor(st.resources.steel),
        oil: Math.floor(st.resources.oil),
        supplies: Math.floor(st.resources.supplies),
      },
      incomePerSec: this.computeIncomePerSec(this.localFaction),
      powerProduced: st.powerProduced,
      powerUsed: st.powerUsed,
      popUsed: st.popUsed,
      popCap: st.popCap,
      era: st.era,
      eraAdvancing: st.eraAdvancing,
      upgrades: { ...st.upgrades },
      upgradesResearching: { ...st.upgradesResearching },
      idleEngineers,
      placingBuilding: this.placingBuilding,
      attackMoveMode: this.attackMoveMode,
      selectedUnits,
      selectedBuilding,
      selectedResource,
      enemyHqHpRatio,
      playerHqHpRatio,
      localFaction: this.localFaction,
      netMode: this.netMode,
      opponentName: this.opponentName,
      roomCode: this.roomCode,
      opponentConnected: this.opponentConnected,
      exploredPercent: this.fog.getExploredPercent(),
      stats: { ...st.stats, resourcesGathered: Math.floor(st.stats.resourcesGathered) },
      toast: this.toast,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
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
    const rawDt = Math.min(0.1, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    const simActive = this.phase === 'playing' || (this.phase === 'paused' && this.netMode !== 'single');
    if (simActive) {
      if (this.netMode === 'guest') {
        this.stepGuestVisuals(rawDt);
      } else {
        this.stepSimulation(rawDt * (this.netMode === 'single' ? this.gameSpeed : 1));
        if (this.netMode === 'host') {
          this.netSnapTimer += rawDt;
          if (this.netSnapTimer >= 0.09) {
            this.netSnapTimer = 0;
            this.flushNetSnapshot();
          }
        }
      }
      this.fogTimer += rawDt;
      if (this.fogTimer >= 0.15) {
        this.fogTimer = 0;
        this.updateFog(false);
      }
    } else if (this.phase === 'title') {
      // Gentle showcase animation (rotors, radar, engineers harvesting)
      this.stepSimulation(rawDt);
    }

    if (MAPS[this.currentMapId].hasWater) {
      this.mats.waterBump.offset.x += rawDt * 0.04;
      this.mats.waterBump.offset.y += rawDt * 0.025;
    }

    this.updateCamera(rawDt);
    this.renderer.render(this.scene, this.camera);
    this.renderOverlay2D();
    this.renderMinimap();

    if (this.toastTimer > 0) {
      this.toastTimer -= rawDt;
      if (this.toastTimer <= 0) {
        this.toast = null;
        this.hudDirty = true;
      }
    }

    this.hudTimer += rawDt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.emitHud(true);
    } else if (this.hudDirty) {
      this.emitHud(true);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  // Input handling
  private getGroundPoint(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouseNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(_mouseNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(_groundPlane, _vec3b);
    if (!hit) return null;
    hit.y = this.terrain.heightAt(hit.x, hit.z);
    return hit;
  }

  private pickEntity(clientX: number, clientY: number): { entityKind: 'unit' | 'building' | 'resource'; entityId: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouseNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(_mouseNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitProxies, false);
    for (const hit of hits) {
      const ud = hit.object.userData as { entityKind: 'unit' | 'building' | 'resource'; entityId: number };
      if (ud.entityKind === 'unit') {
        if (!this.units.get(ud.entityId)?.rig.root.visible) continue;
      } else if (ud.entityKind === 'building') {
        if (!this.buildings.get(ud.entityId)?.rig.root.visible) continue;
      } else if (ud.entityKind === 'resource') {
        if (!this.resources.get(ud.entityId)?.rig.root.visible) continue;
      }
      return { entityKind: ud.entityKind, entityId: ud.entityId };
    }
    return null;
  }

  private updateGhostPreview(clientX: number, clientY: number): void {
    if (!this.placingBuilding || !this.ghostRig) return;
    const pt = this.getGroundPoint(clientX, clientY);
    if (!pt) {
      this.ghostRig.root.visible = false;
      return;
    }
    const sx = Math.round(pt.x * 2) / 2;
    const sz = Math.round(pt.z * 2) / 2;
    this.ghostRig.root.position.set(sx, this.terrain.heightAt(sx, sz), sz);
    this.ghostRig.root.visible = true;
    const valid =
      this.fog.isExplored(sx, sz) &&
      this.canPlaceBuildingClean(this.placingBuilding, sx, sz) &&
      canAfford(this.factions[this.localFaction].resources, BUILDINGS[this.placingBuilding].cost);
    if (valid !== this.ghostValid) {
      this.ghostValid = valid;
      const mat = valid ? this.mats.ghostValid : this.mats.ghostInvalid;
      this.ghostRig.structure.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) (obj as THREE.Mesh).material = mat;
      });
    }
  }

  private panCameraByScreenDelta(dx: number, dy: number): void {
    const sinY = Math.sin(this.camYawGoal);
    const cosY = Math.cos(this.camYawGoal);
    const scale = this.camDist * 0.0022;
    const clamp = MAP_HALF_SIZE - 8;
    this.camGoal.x = THREE.MathUtils.clamp(this.camGoal.x + (-sinY * dy - cosY * dx) * scale, -clamp, clamp);
    this.camGoal.z = THREE.MathUtils.clamp(this.camGoal.z + (-cosY * dy + sinY * dx) * scale, -clamp, clamp);
  }

  private getSelectedFriendlyUnitIds(): number[] {
    return Array.from(this.selectedUnitIds).filter((id) => this.units.get(id)?.faction === this.localFaction);
  }

  private issueContextOrderAt(clientX: number, clientY: number): boolean {
    const friendlyIds = this.getSelectedFriendlyUnitIds();
    if (friendlyIds.length === 0) return false;

    const picked = this.pickEntity(clientX, clientY);
    if (picked) {
      if (picked.entityKind === 'unit') {
        const tu = this.units.get(picked.entityId);
        if (tu && tu.faction === this.enemyFaction) {
          this.dispatchLocalCommand({ kind: 'attack_unit', ids: friendlyIds, targetId: tu.id });
          this.spawnOrderRing(tu.x, tu.z, 0xef4444, UNITS[tu.type].radius * 1.6);
          this.sound.playOrder(true);
          return true;
        }
        if (tu && tu.faction === this.localFaction && tu.hp < tu.maxHp) {
          const tDef = UNITS[tu.type];
          const healerIds = friendlyIds.filter((id) => {
            if (id === tu.id) return false;
            const u = this.units.get(id);
            if (!u) return false;
            const uDef = UNITS[u.type];
            if (!uDef.healAmount || tDef.isAir) return false;
            if (tDef.category === 'vehicle' && (uDef.healVehiclesMult ?? 0) <= 0) return false;
            return true;
          });
          if (healerIds.length > 0) {
            this.dispatchLocalCommand({ kind: 'heal_unit', ids: healerIds, targetId: tu.id });
            this.spawnOrderRing(tu.x, tu.z, 0x22c55e, tDef.radius * 1.5);
            this.sound.playOrder(false);
            return true;
          }
        }
      } else if (picked.entityKind === 'building') {
        const tb = this.buildings.get(picked.entityId);
        if (tb) {
          if (tb.faction === this.enemyFaction) {
            this.dispatchLocalCommand({ kind: 'attack_building', ids: friendlyIds, targetId: tb.id });
            this.spawnOrderRing(tb.x, tb.z, 0xef4444, BUILDINGS[tb.type].footprint * 1.25);
            this.sound.playOrder(true);
            return true;
          }
          if (!tb.complete || tb.hp < tb.maxHp) {
            const engIds = friendlyIds.filter((id) => this.units.get(id)?.type === 'engineer');
            if (engIds.length > 0) {
              this.dispatchLocalCommand({ kind: 'build', ids: engIds, buildingId: tb.id });
              this.spawnOrderRing(tb.x, tb.z, 0x38bdf8, BUILDINGS[tb.type].footprint * 1.2);
              this.sound.playOrder(false);
              return true;
            }
          }
        }
      } else if (picked.entityKind === 'resource') {
        const rn = this.resources.get(picked.entityId);
        if (rn) {
          const engIds = friendlyIds.filter((id) => this.units.get(id)?.type === 'engineer');
          if (engIds.length > 0) {
            this.dispatchLocalCommand({ kind: 'gather', ids: engIds, resourceId: rn.id });
            this.spawnOrderRing(rn.x, rn.z, 0xf59e0b, 2.4);
            this.sound.playOrder(false);
            return true;
          }
        }
      }
    }

    const pt = this.getGroundPoint(clientX, clientY);
    if (pt) {
      this.dispatchLocalCommand({ kind: 'move', ids: friendlyIds, x: pt.x, z: pt.z, attackMove: false });
      this.spawnOrderRing(pt.x, pt.z, 0x22c55e, 1.55);
      this.sound.playOrder(false);
      return true;
    }
    return false;
  }

  private handleSingleSelect(clientX: number, clientY: number, shiftKey: boolean): void {
    const picked = this.pickEntity(clientX, clientY);
    if (!picked) {
      if (!shiftKey) this.clearSelection();
      this.emitHud(true);
      return;
    }

    if (picked.entityKind === 'unit') {
      const u = this.units.get(picked.entityId);
      if (!u) return;
      const now = performance.now();
      const isDouble = this.lastClickUnitId === u.id && now - this.lastClickTime < 340;
      this.lastClickUnitId = u.id;
      this.lastClickTime = now;

      if (u.faction === this.localFaction) {
        if (isDouble) {
          const rect = this.renderer.domElement.getBoundingClientRect();
          this.selectedBuildingId = null;
          this.selectedResourceId = null;
          for (const other of this.units.values()) {
            if (other.faction !== this.localFaction || other.type !== u.type) continue;
            _vec3.set(other.x, other.y + 0.8, other.z).project(this.camera);
            const sx = rect.left + ((_vec3.x + 1) * 0.5) * rect.width;
            const sy = rect.top + ((-_vec3.y + 1) * 0.5) * rect.height;
            if (sx >= 0 && sx <= rect.width && sy >= 0 && sy <= rect.height) {
              this.selectedUnitIds.add(other.id);
            }
          }
        } else if (shiftKey) {
          if (this.selectedUnitIds.has(u.id)) this.selectedUnitIds.delete(u.id);
          else this.selectedUnitIds.add(u.id);
          this.selectedBuildingId = null;
          this.selectedResourceId = null;
        } else {
          this.clearSelection();
          this.selectedUnitIds.add(u.id);
        }
      } else {
        this.clearSelection();
        this.selectedUnitIds.add(u.id);
      }
      this.syncSelectionRings();
      this.sound.playSelect();
      this.emitHud(true);
    } else if (picked.entityKind === 'building') {
      this.clearSelection();
      this.selectedBuildingId = picked.entityId;
      this.syncSelectionRings();
      this.sound.playSelect();
      this.emitHud(true);
    } else if (picked.entityKind === 'resource') {
      this.clearSelection();
      this.selectedResourceId = picked.entityId;
      this.syncSelectionRings();
      this.sound.playSelect();
      this.emitHud(true);
    }
  }

  private handleTouchTap(clientX: number, clientY: number): void {
    const friendlyIds = this.getSelectedFriendlyUnitIds();
    if (friendlyIds.length > 0) {
      const picked = this.pickEntity(clientX, clientY);
      if (!picked) {
        this.issueContextOrderAt(clientX, clientY);
        return;
      }
      if (picked.entityKind === 'unit') {
        const tu = this.units.get(picked.entityId);
        if (tu && tu.faction === this.enemyFaction) {
          this.issueContextOrderAt(clientX, clientY);
          return;
        }
        if (tu && tu.faction === this.localFaction && tu.hp < tu.maxHp) {
          const tDef = UNITS[tu.type];
          const canHeal = friendlyIds.some((id) => {
            if (id === tu.id) return false;
            const u = this.units.get(id);
            if (!u) return false;
            const uDef = UNITS[u.type];
            if (!uDef.healAmount || tDef.isAir) return false;
            return tDef.category !== 'vehicle' || (uDef.healVehiclesMult ?? 0) > 0;
          });
          if (canHeal) {
            this.issueContextOrderAt(clientX, clientY);
            return;
          }
        }
      } else if (picked.entityKind === 'building') {
        const tb = this.buildings.get(picked.entityId);
        const hasEng = friendlyIds.some((id) => this.units.get(id)?.type === 'engineer');
        if (tb && (tb.faction === this.enemyFaction || (hasEng && (!tb.complete || tb.hp < tb.maxHp)))) {
          this.issueContextOrderAt(clientX, clientY);
          return;
        }
      } else if (picked.entityKind === 'resource') {
        const hasEng = friendlyIds.some((id) => this.units.get(id)?.type === 'engineer');
        if (hasEng) {
          this.issueContextOrderAt(clientX, clientY);
          return;
        }
      }
    }
    this.handleSingleSelect(clientX, clientY, false);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    const canvas = this.renderer.domElement;

    if (e.pointerType === 'touch') {
      // Placement and attack-move act immediately on tap
      if (this.placingBuilding && this.ghostRig) {
        this.updateGhostPreview(e.clientX, e.clientY);
        if (this.ghostValid && this.ghostRig.root.visible) {
          const type = this.placingBuilding;
          const pos = this.ghostRig.root.position;
          const engineerIds = this.getSelectedFriendlyUnitIds().filter((id) => this.units.get(id)?.type === 'engineer');
          this.dispatchLocalCommand({ kind: 'place_building', buildingType: type, x: pos.x, z: pos.z, engineerIds });
          this.sound.playBuildPlace();
          this.spawnOrderRing(pos.x, pos.z, 0x38bdf8, BUILDINGS[type].footprint * 1.15);
          this.cancelPlacement();
          this.emitHud(true);
        } else {
          this.showToast('لا يمكن البناء في هذا الموقع.', 'warn');
          this.sound.playError();
        }
        return;
      }
      if (this.attackMoveMode) {
        const pt = this.getGroundPoint(e.clientX, e.clientY);
        if (pt) {
          this.dispatchLocalCommand({ kind: 'move', ids: this.getSelectedFriendlyUnitIds(), x: pt.x, z: pt.z, attackMove: true });
          this.spawnOrderRing(pt.x, pt.z, 0xef4444, 1.8);
          this.sound.playOrder(true);
        }
        this.attackMoveMode = false;
        this.emitHud(true);
        return;
      }

      this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activeTouches.size === 1) {
        this.touchMoved = false;
        this.touchStartX = e.clientX;
        this.touchStartY = e.clientY;
      } else if (this.activeTouches.size === 2) {
        const [a, b] = Array.from(this.activeTouches.values());
        this.touchMoved = true;
        this.lastPinchDist = Math.hypot(b.x - a.x, b.y - a.y);
        this.lastPinchMidX = (a.x + b.x) * 0.5;
        this.lastPinchMidY = (a.y + b.y) * 0.5;
      }
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    // Middle mouse or Alt+Left drag rotates camera
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      this.isRotating = true;
      this.lastRotateX = e.clientX;
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button === 0) {
      // Placement click
      if (this.placingBuilding && this.ghostRig) {
        this.updateGhostPreview(e.clientX, e.clientY);
        if (this.ghostValid && this.ghostRig.root.visible) {
          const type = this.placingBuilding;
          const pos = this.ghostRig.root.position;
          const engineerIds = Array.from(this.selectedUnitIds).filter((id) => {
            const u = this.units.get(id);
            return Boolean(u && u.faction === this.localFaction && u.type === 'engineer');
          });
          this.dispatchLocalCommand({
            kind: 'place_building',
            buildingType: type,
            x: pos.x,
            z: pos.z,
            engineerIds,
          });
          this.sound.playBuildPlace();
          this.spawnOrderRing(pos.x, pos.z, 0x38bdf8, BUILDINGS[type].footprint * 1.15);
          if (!e.shiftKey) this.cancelPlacement();
          this.emitHud(true);
        } else {
          this.showToast('لا يمكن البناء في هذا الموقع.', 'warn');
          this.sound.playError();
        }
        return;
      }

      // Attack-move target click
      if (this.attackMoveMode) {
        const pt = this.getGroundPoint(e.clientX, e.clientY);
        if (pt) {
          const ids = this.getSelectedFriendlyUnitIds();
          this.dispatchLocalCommand({ kind: 'move', ids, x: pt.x, z: pt.z, attackMove: true });
          this.spawnOrderRing(pt.x, pt.z, 0xef4444, 1.8);
          this.sound.playOrder(true);
        }
        this.attackMoveMode = false;
        this.emitHud(true);
        return;
      }

      this.isBoxDragging = true;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.pointerX = e.clientX;
      this.pointerY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    } else if (e.button === 2) {
      e.preventDefault();
      if (this.placingBuilding) {
        this.cancelPlacement();
        this.emitHud(true);
        return;
      }
      if (this.attackMoveMode) {
        this.attackMoveMode = false;
        this.emitHud(true);
        return;
      }

      // Set rally point when a friendly production building is selected
      if (this.selectedBuildingId) {
        const b = this.buildings.get(this.selectedBuildingId);
        if (b && b.faction === this.localFaction && BUILDINGS[b.type].canTrain) {
          const pt = this.getGroundPoint(e.clientX, e.clientY);
          if (pt) {
            this.dispatchLocalCommand({ kind: 'set_rally', buildingId: b.id, x: pt.x, z: pt.z });
            this.spawnOrderRing(pt.x, pt.z, 0x38bdf8, 1.4);
            this.sound.playOrder(false);
            this.emitHud(true);
          }
          return;
        }
      }

      this.issueContextOrderAt(e.clientX, e.clientY);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    if (this.phase !== 'playing') return;

    if (e.pointerType === 'touch') {
      const prev = this.activeTouches.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;

      if (this.activeTouches.size === 1) {
        if (!this.touchMoved && Math.hypot(e.clientX - this.touchStartX, e.clientY - this.touchStartY) > 10) {
          this.touchMoved = true;
        }
        if (this.touchMoved) {
          this.panCameraByScreenDelta(dx, dy);
        }
      } else if (this.activeTouches.size >= 2) {
        const [a, b] = Array.from(this.activeTouches.values());
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        const maxCamDist = this.currentMapId === 'earth' ? 145 : 112;
        if (this.lastPinchDist > 0) {
          this.camDistGoal = THREE.MathUtils.clamp(this.camDistGoal - (dist - this.lastPinchDist) * 0.22, 24, maxCamDist);
          this.panCameraByScreenDelta(midX - this.lastPinchMidX, midY - this.lastPinchMidY);
        }
        this.lastPinchDist = dist;
        this.lastPinchMidX = midX;
        this.lastPinchMidY = midY;
        this.touchMoved = true;
      }
      return;
    }

    if (this.isRotating) {
      const dx = e.clientX - this.lastRotateX;
      this.lastRotateX = e.clientX;
      this.camYawGoal -= dx * 0.0055;
      return;
    }

    if (this.placingBuilding) {
      const now = performance.now();
      if (now - this.lastGhostUpdate > 24) {
        this.lastGhostUpdate = now;
        this.updateGhostPreview(e.clientX, e.clientY);
      }
      return;
    }

    if (this.isBoxDragging) {
      const dx = Math.abs(e.clientX - this.dragStartX);
      const dy = Math.abs(e.clientY - this.dragStartY);
      if (dx > 6 || dy > 6) {
        this.callbacks.onSelectionBox({
          left: Math.min(this.dragStartX, e.clientX),
          top: Math.min(this.dragStartY, e.clientY),
          width: dx,
          height: dy,
          visible: true,
        });
      }
    }
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      this.activeTouches.delete(e.pointerId);
      if (this.activeTouches.size < 2) this.lastPinchDist = 0;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      const wasTracked = this.activeTouches.delete(e.pointerId);
      try {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (!wasTracked) return;
      if (this.activeTouches.size < 2) this.lastPinchDist = 0;
      if (this.activeTouches.size === 0 && !this.touchMoved && this.phase === 'playing') {
        this.handleTouchTap(e.clientX, e.clientY);
      }
      return;
    }

    if (this.isRotating) {
      this.isRotating = false;
      try {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    if (!this.isBoxDragging) return;
    this.isBoxDragging = false;
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    this.callbacks.onSelectionBox({ left: 0, top: 0, width: 0, height: 0, visible: false });

    const dx = Math.abs(e.clientX - this.dragStartX);
    const dy = Math.abs(e.clientY - this.dragStartY);

    if (dx > 6 || dy > 6) {
      // Marquee box selection of friendly units
      const rect = this.renderer.domElement.getBoundingClientRect();
      const xMin = Math.min(this.dragStartX, e.clientX);
      const xMax = Math.max(this.dragStartX, e.clientX);
      const yMin = Math.min(this.dragStartY, e.clientY);
      const yMax = Math.max(this.dragStartY, e.clientY);

      if (!e.shiftKey) this.clearSelection();
      this.selectedBuildingId = null;
      this.selectedResourceId = null;

      for (const u of this.units.values()) {
        if (u.faction !== this.localFaction) continue;
        _vec3.set(u.x, u.y + 0.9, u.z).project(this.camera);
        if (_vec3.z < -1 || _vec3.z > 1) continue;
        const sx = rect.left + ((_vec3.x + 1) * 0.5) * rect.width;
        const sy = rect.top + ((-_vec3.y + 1) * 0.5) * rect.height;
        if (sx >= xMin && sx <= xMax && sy >= yMin && sy <= yMax) {
          this.selectedUnitIds.add(u.id);
        }
      }
      this.syncSelectionRings();
      if (this.selectedUnitIds.size > 0) this.sound.playSelect();
      this.emitHud(true);
    } else {
      this.handleSingleSelect(e.clientX, e.clientY, e.shiftKey);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    e.preventDefault();
    const maxCamDist = this.currentMapId === 'earth' ? 145 : 112;
    this.camDistGoal = THREE.MathUtils.clamp(this.camDistGoal + Math.sign(e.deltaY) * 4.5, 24, maxCamDist);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys.add(e.code);

    if (e.code === 'Escape') {
      if (this.placingBuilding) {
        this.cancelPlacement();
        this.emitHud(true);
      } else if (this.attackMoveMode) {
        this.attackMoveMode = false;
        this.emitHud(true);
      } else if (this.selectedUnitIds.size > 0 || this.selectedBuildingId || this.selectedResourceId) {
        this.clearSelection();
        this.emitHud(true);
      } else if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (this.phase !== 'playing') return;
    if (e.repeat) return;

    if (e.code === 'Space') {
      e.preventDefault();
      this.centerOnHq();
      return;
    }
    if (e.code === 'Tab') {
      e.preventDefault();
      this.selectIdleEngineer();
      return;
    }
    if (e.code === 'KeyP') {
      this.togglePause();
      return;
    }
    if (e.code === 'KeyF' && this.selectedUnitIds.size > 0) {
      this.toggleAttackMoveMode();
      return;
    }
    if (e.code === 'KeyX' && this.selectedUnitIds.size > 0) {
      this.stopSelectedUnits();
      return;
    }

    // Control groups 1..3
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
      const slot = Number(e.code.slice(-1));
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const ids = Array.from(this.selectedUnitIds).filter((id) => this.units.get(id)?.faction === this.localFaction);
        if (ids.length > 0) {
          this.controlGroups.set(slot, ids);
          this.showToast(`تم حفظ المجموعة ${slot}.`, 'info');
        }
      } else {
        const ids = (this.controlGroups.get(slot) ?? []).filter((id) => this.units.has(id));
        if (ids.length > 0) {
          this.clearSelection();
          for (const id of ids) this.selectedUnitIds.add(id);
          this.syncSelectionRings();
          this.sound.playSelect();
          this.emitHud(true);
        }
      }
      return;
    }

    // Context hotkeys for training when a friendly building is selected
    if (this.selectedBuildingId) {
      const b = this.buildings.get(this.selectedBuildingId);
      if (b && b.faction === this.localFaction && b.complete) {
        const def = BUILDINGS[b.type];
        if (def.canTrain) {
          for (const ut of def.canTrain) {
            if (e.code === `Key${UNITS[ut].hotkey}`) {
              this.queuePlayerUnit(ut);
              return;
            }
          }
        }
        if (def.canResearch) {
          for (const up of def.canResearch) {
            if (e.code === `Key${UPGRADES[up].hotkey}`) {
              this.queuePlayerUpgrade(up);
              return;
            }
          }
        }
      }
    }

    // Quick-build hotkeys when engineer selected or nothing selected
    const buildMap: Record<string, BuildingType> = {
      KeyZ: 'housing',
      KeyV: 'power',
      KeyG: 'farm',
      KeyK: 'silo',
      KeyU: 'hospital',
      KeyB: 'barracks',
      KeyN: 'factory',
      KeyT: 'turret',
      KeyJ: 'bunker',
      KeyR: 'refinery',
      KeyL: 'lab',
      KeyO: 'radar',
      KeyY: 'airfield',
      KeyM: 'missile_tower',
    };
    const buildPick = buildMap[e.code];
    if (buildPick && !this.selectedBuildingId) {
      const hasEng =
        this.selectedUnitIds.size === 0 ||
        Array.from(this.selectedUnitIds).some((id) => this.units.get(id)?.type === 'engineer');
      if (hasEng) {
        this.startBuildingPlacement(buildPick);
        this.updateGhostPreview(this.pointerX, this.pointerY);
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);

    if (this.overlayCanvas) {
      const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      this.overlayCanvas.width = Math.max(1, Math.floor(width * dpr));
      this.overlayCanvas.height = Math.max(1, Math.floor(height * dpr));
    }
  };

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('resize', this.handleResize);
  }

  // Fog of war & multiplayer synchronization helpers
  private updateFog(instant = false): void {
    if (!this.fog.isEnabled()) return;
    this.fog.beginReveal();
    for (const u of this.units.values()) {
      if (u.faction === this.localFaction) {
        this.fog.revealCircle(u.x, u.z, getUnitVision(u.type));
      }
    }
    for (const b of this.buildings.values()) {
      if (b.faction === this.localFaction) {
        this.fog.revealCircle(b.x, b.z, getBuildingVision(b.type, b.complete));
      }
    }
    if (this.netMode === 'guest' && !this.guestHasSnapshot) {
      const eb = MAPS[this.currentMapId].enemyBase;
      this.fog.revealCircle(eb[0], eb[1], 38);
    }
    this.fog.commitReveal(instant);
    this.terrain.updateFoliageFog((x, z) => this.fog.getStateAt(x, z));

    let selChanged = false;
    for (const u of this.units.values()) {
      const vis = u.faction === this.localFaction || this.fog.isVisible(u.x, u.z);
      u.rig.root.visible = vis;
      if (!vis && this.selectedUnitIds.delete(u.id)) selChanged = true;
    }
    for (const b of this.buildings.values()) {
      const vis = b.faction === this.localFaction || this.fog.isVisible(b.x, b.z);
      b.rig.root.visible = vis;
      if (!vis && this.selectedBuildingId === b.id) {
        this.selectedBuildingId = null;
        selChanged = true;
      }
    }
    for (const r of this.resources.values()) {
      const vis = this.fog.isExplored(r.x, r.z);
      r.rig.root.visible = vis;
      if (!vis && this.selectedResourceId === r.id) {
        this.selectedResourceId = null;
        selChanged = true;
      }
    }
    if (selChanged) {
      this.syncSelectionRings();
      this.hudDirty = true;
    }
  }

  private dispatchLocalCommand(cmd: NetCommand): boolean {
    if (this.netMode === 'guest') {
      this.callbacks.onSendNetCommand?.(cmd);
      return true;
    }
    return this.executeFactionCommand(this.localFaction, cmd);
  }

  receiveNetCommand(cmd: NetCommand): void {
    if (this.netMode !== 'host') return;
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.executeFactionCommand('enemy', cmd);
  }

  setOpponentConnected(connected: boolean, name?: string): void {
    if (this.netMode === 'single') return;
    this.opponentConnected = connected;
    if (name) this.opponentName = name;
    this.showToast(
      connected ? `عاد ${this.opponentName ?? 'الخصم'} إلى المباراة.` : `انقطع اتصال ${this.opponentName ?? 'الخصم'}...`,
      connected ? 'success' : 'warn',
    );
    if (connected && this.netMode === 'host') {
      this.flushNetSnapshot();
    }
    this.emitHud(true);
  }

  private executeFactionCommand(faction: Faction, cmd: NetCommand): boolean {
    if (!cmd || typeof cmd !== 'object') return false;
    const clampCoord = (v: unknown): number | null => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return null;
      return THREE.MathUtils.clamp(v, -MAP_HALF_SIZE + 2, MAP_HALF_SIZE - 2);
    };
    const filterOwnUnitIds = (raw: unknown): number[] => {
      if (!Array.isArray(raw)) return [];
      const out: number[] = [];
      for (let i = 0; i < raw.length && out.length < 120; i++) {
        const id = raw[i];
        if (typeof id !== 'number' || !Number.isInteger(id)) continue;
        const u = this.units.get(id);
        if (u && u.faction === faction) out.push(id);
      }
      return out;
    };

    const st = this.factions[faction];
    switch (cmd.kind) {
      case 'move': {
        const x = clampCoord(cmd.x);
        const z = clampCoord(cmd.z);
        const ids = filterOwnUnitIds(cmd.ids);
        if (x === null || z === null || ids.length === 0) return false;
        this.orderMoveGroup(ids, x, z, Boolean(cmd.attackMove));
        return true;
      }
      case 'attack_unit': {
        const ids = filterOwnUnitIds(cmd.ids);
        if (ids.length === 0 || typeof cmd.targetId !== 'number' || !Number.isInteger(cmd.targetId)) return false;
        const tu = this.units.get(cmd.targetId);
        if (!tu || tu.faction === faction) return false;
        this.orderAttackUnit(ids, tu.id);
        return true;
      }
      case 'attack_building': {
        const ids = filterOwnUnitIds(cmd.ids);
        if (ids.length === 0 || typeof cmd.targetId !== 'number' || !Number.isInteger(cmd.targetId)) return false;
        const tb = this.buildings.get(cmd.targetId);
        if (!tb || tb.faction === faction) return false;
        this.orderAttackBuilding(ids, tb.id);
        return true;
      }
      case 'heal_unit': {
        const ids = filterOwnUnitIds(cmd.ids);
        if (ids.length === 0 || typeof cmd.targetId !== 'number' || !Number.isInteger(cmd.targetId)) return false;
        const tu = this.units.get(cmd.targetId);
        if (!tu || tu.faction !== faction || tu.hp >= tu.maxHp) return false;
        const tDef = UNITS[tu.type];
        if (tDef.isAir) return false;
        let any = false;
        for (const id of ids) {
          if (id === tu.id) continue;
          const u = this.units.get(id)!;
          const uDef = UNITS[u.type];
          if (!uDef.healAmount) continue;
          if (tDef.category === 'vehicle' && (uDef.healVehiclesMult ?? 0) <= 0) continue;
          u.state = 'heal';
          u.targetUnitId = tu.id;
          u.targetBuildingId = null;
          u.targetResourceId = null;
          u.waypoints = [];
          any = true;
        }
        return any;
      }
      case 'gather': {
        const ids = filterOwnUnitIds(cmd.ids);
        if (ids.length === 0 || typeof cmd.resourceId !== 'number' || !Number.isInteger(cmd.resourceId)) return false;
        const rn = this.resources.get(cmd.resourceId);
        if (!rn || rn.remaining <= 0) return false;
        let any = false;
        for (const id of ids) {
          const u = this.units.get(id)!;
          if (u.type === 'engineer') {
            this.orderGather(u, rn.id);
            any = true;
          }
        }
        return any;
      }
      case 'build': {
        const ids = filterOwnUnitIds(cmd.ids);
        if (ids.length === 0 || typeof cmd.buildingId !== 'number' || !Number.isInteger(cmd.buildingId)) return false;
        const tb = this.buildings.get(cmd.buildingId);
        if (!tb || tb.faction !== faction || (tb.complete && tb.hp >= tb.maxHp)) return false;
        let any = false;
        for (const id of ids) {
          const u = this.units.get(id)!;
          if (u.type === 'engineer') {
            this.orderBuild(u, tb.id);
            any = true;
          }
        }
        return any;
      }
      case 'place_building': {
        const bt = cmd.buildingType;
        if (typeof bt !== 'string' || !Object.prototype.hasOwnProperty.call(BUILDINGS, bt)) return false;
        if (bt === 'hq') return false;
        const rx = clampCoord(cmd.x);
        const rz = clampCoord(cmd.z);
        if (rx === null || rz === null) return false;
        const sx = Math.round(rx * 2) / 2;
        const sz = Math.round(rz * 2) / 2;
        const def = BUILDINGS[bt];
        if (st.era < def.era) return false;
        if (!canAfford(st.resources, def.cost)) return false;
        if (faction === this.localFaction && !this.fog.isExplored(sx, sz)) return false;
        if (!this.canPlaceBuildingClean(bt, sx, sz)) return false;

        this.spendResources(faction, def.cost);
        const bld = this.spawnBuilding(bt, faction, sx, sz, false);

        const engIds = filterOwnUnitIds(cmd.engineerIds);
        let dispatched = 0;
        for (const id of engIds) {
          const u = this.units.get(id)!;
          if (u.type === 'engineer') {
            this.orderBuild(u, bld.id);
            dispatched++;
          }
        }
        if (dispatched === 0) {
          let best: UnitEntity | null = null;
          let bestScore = Infinity;
          for (const u of this.units.values()) {
            if (u.faction !== faction || u.type !== 'engineer') continue;
            const d = Math.hypot(u.x - sx, u.z - sz) + (u.state === 'idle' ? 0 : 18);
            if (d < bestScore) {
              bestScore = d;
              best = u;
            }
          }
          if (best) this.orderBuild(best, bld.id);
        }
        if (faction === this.localFaction) this.hudDirty = true;
        return true;
      }
      case 'queue_unit': {
        if (typeof cmd.buildingId !== 'number' || !Number.isInteger(cmd.buildingId)) return false;
        const ut = cmd.unitType;
        if (typeof ut !== 'string' || !Object.prototype.hasOwnProperty.call(UNITS, ut)) return false;
        const b = this.buildings.get(cmd.buildingId);
        if (!b || b.faction !== faction || !b.complete) return false;
        if (!BUILDINGS[b.type].canTrain?.includes(ut)) return false;
        if (b.queue.length >= 6) return false;
        const def = UNITS[ut];
        if (st.era < def.era || st.popUsed + def.pop > st.popCap || !canAfford(st.resources, def.cost)) return false;
        this.spendResources(faction, def.cost);
        b.queue.push({ kind: 'unit', id: ut, remaining: def.trainTime, total: def.trainTime });
        this.recomputeFactionEconomy(faction);
        return true;
      }
      case 'queue_era': {
        if (st.era >= 3 || st.eraAdvancing) return false;
        const hq = Array.from(this.buildings.values()).find((b) => b.faction === faction && b.type === 'hq' && b.complete);
        if (!hq) return false;
        const nextEra = (st.era + 1) as 2 | 3;
        const def = ERAS[nextEra];
        if (!canAfford(st.resources, def.cost)) return false;
        this.spendResources(faction, def.cost);
        st.eraAdvancing = true;
        hq.queue.unshift({ kind: 'era', id: nextEra, remaining: def.researchTime, total: def.researchTime });
        if (faction === this.localFaction) this.hudDirty = true;
        return true;
      }
      case 'queue_upgrade': {
        if (typeof cmd.buildingId !== 'number' || !Number.isInteger(cmd.buildingId)) return false;
        const up = cmd.upgradeType;
        if (typeof up !== 'string' || !Object.prototype.hasOwnProperty.call(UPGRADES, up)) return false;
        const b = this.buildings.get(cmd.buildingId);
        if (!b || b.faction !== faction || !b.complete || b.type !== 'lab') return false;
        if (st.upgrades[up] || st.upgradesResearching[up]) return false;
        const def = UPGRADES[up];
        if (!canAfford(st.resources, def.cost)) return false;
        this.spendResources(faction, def.cost);
        st.upgradesResearching[up] = true;
        b.queue.push({ kind: 'upgrade', id: up, remaining: def.researchTime, total: def.researchTime });
        if (faction === this.localFaction) this.hudDirty = true;
        return true;
      }
      case 'cancel_queue': {
        if (typeof cmd.buildingId !== 'number' || !Number.isInteger(cmd.buildingId)) return false;
        if (typeof cmd.index !== 'number' || !Number.isInteger(cmd.index)) return false;
        const b = this.buildings.get(cmd.buildingId);
        if (!b || b.faction !== faction || cmd.index < 0 || cmd.index >= b.queue.length) return false;
        const [removed] = b.queue.splice(cmd.index, 1);
        if (removed.kind === 'unit') {
          const c = UNITS[removed.id as UnitType].cost;
          st.resources.steel += c.steel;
          st.resources.oil += c.oil;
          st.resources.supplies += c.supplies;
        } else if (removed.kind === 'era') {
          const c = ERAS[removed.id as EraId].cost;
          st.resources.steel += c.steel;
          st.resources.oil += c.oil;
          st.resources.supplies += c.supplies;
          st.eraAdvancing = false;
        } else if (removed.kind === 'upgrade') {
          const u = removed.id as UpgradeType;
          const c = UPGRADES[u].cost;
          st.resources.steel += c.steel;
          st.resources.oil += c.oil;
          st.resources.supplies += c.supplies;
          st.upgradesResearching[u] = false;
        }
        this.recomputeFactionEconomy(faction);
        return true;
      }
      case 'set_rally': {
        if (typeof cmd.buildingId !== 'number' || !Number.isInteger(cmd.buildingId)) return false;
        const x = clampCoord(cmd.x);
        const z = clampCoord(cmd.z);
        if (x === null || z === null) return false;
        const b = this.buildings.get(cmd.buildingId);
        if (!b || b.faction !== faction || !BUILDINGS[b.type].canTrain) return false;
        b.rallyX = x;
        b.rallyZ = z;
        if (faction === this.localFaction) this.hudDirty = true;
        return true;
      }
      case 'stop': {
        const ids = filterOwnUnitIds(cmd.ids);
        if (ids.length === 0) return false;
        for (const id of ids) {
          const u = this.units.get(id)!;
          u.state = 'idle';
          u.targetUnitId = null;
          u.targetBuildingId = null;
          u.targetResourceId = null;
        }
        return true;
      }
      case 'stance': {
        const ids = filterOwnUnitIds(cmd.ids);
        if (ids.length === 0) return false;
        if (cmd.stance !== 'aggressive' && cmd.stance !== 'defensive') return false;
        for (const id of ids) {
          this.units.get(id)!.stance = cmd.stance;
        }
        return true;
      }
      default:
        return false;
    }
  }

  private isNearGuest(x: number, z: number, extraMargin = 14): boolean {
    for (const u of this.units.values()) {
      if (u.faction !== 'enemy') continue;
      const r = getUnitVision(u.type) + extraMargin;
      if ((u.x - x) * (u.x - x) + (u.z - z) * (u.z - z) <= r * r) return true;
    }
    for (const b of this.buildings.values()) {
      if (b.faction !== 'enemy') continue;
      const r = getBuildingVision(b.type, b.complete) + extraMargin;
      if ((b.x - x) * (b.x - x) + (b.z - z) * (b.z - z) <= r * r) return true;
    }
    return false;
  }

  private flushNetSnapshot(): void {
    if (this.netMode !== 'host' || !this.callbacks.onSendNetSnapshot) return;
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const r2 = (n: number) => Math.round(n * 100) / 100;

    const units: NetUnitState[] = [];
    for (const u of this.units.values()) {
      if (u.faction === 'player' && !this.isNearGuest(u.x, u.z, 16)) continue;
      const item: NetUnitState = {
        id: u.id,
        t: u.type,
        f: u.faction,
        x: r1(u.x),
        z: r1(u.z),
        yw: r2(u.yaw),
        ty: r2(u.turretYaw),
        hp: Math.ceil(u.hp),
        mhp: u.maxHp,
        st: u.state,
        sn: u.stance,
      };
      if (u.carryType && u.carryAmount > 0) {
        item.ct = u.carryType;
        item.ca = u.carryAmount;
      }
      units.push(item);
    }

    let hostHqRatio = 0;
    const buildings: NetBuildingState[] = [];
    for (const b of this.buildings.values()) {
      if (b.faction === 'player' && b.type === 'hq') {
        hostHqRatio = Math.max(0, b.hp / b.maxHp);
      }
      if (b.faction === 'player' && !this.isNearGuest(b.x, b.z, 18)) continue;
      const item: NetBuildingState = {
        id: b.id,
        t: b.type,
        f: b.faction,
        x: r1(b.x),
        z: r1(b.z),
        hp: Math.ceil(b.hp),
        mhp: b.maxHp,
        bp: r2(b.buildProgress),
        c: b.complete,
        ty: r2(b.turretYaw),
        rx: r1(b.rallyX),
        rz: r1(b.rallyZ),
      };
      if (b.faction === 'enemy' && b.queue.length > 0) {
        item.q = b.queue.map((q) => ({ kind: q.kind, id: q.id, remaining: r1(q.remaining), total: q.total }));
      }
      buildings.push(item);
    }

    const resources = Array.from(this.resources.values()).map((r) => ({ id: r.id, rem: Math.ceil(r.remaining) }));
    const gs = this.factions.enemy;
    const events = this.pendingNetEvents;
    this.pendingNetEvents = [];

    const snapshot: NetSnapshot = {
      elapsed: r1(this.elapsed),
      guestState: {
        faction: 'enemy',
        resources: {
          steel: Math.floor(gs.resources.steel),
          oil: Math.floor(gs.resources.oil),
          supplies: Math.floor(gs.resources.supplies),
        },
        era: gs.era,
        eraAdvancing: gs.eraAdvancing,
        upgrades: { ...gs.upgrades },
        upgradesResearching: { ...gs.upgradesResearching },
        powerProduced: gs.powerProduced,
        powerUsed: gs.powerUsed,
        popUsed: gs.popUsed,
        popCap: gs.popCap,
        stats: { ...gs.stats, resourcesGathered: Math.floor(gs.stats.resourcesGathered) },
      },
      hostHqRatio: r2(hostHqRatio),
      units,
      buildings,
      resources,
      events,
    };
    this.callbacks.onSendNetSnapshot(snapshot);
  }

  applyNetSnapshot(snap: NetSnapshot): void {
    if (this.netMode !== 'guest') return;
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    if (!snap || typeof snap !== 'object') return;

    const isFirst = !this.guestHasSnapshot;
    this.guestHasSnapshot = true;

    if (typeof snap.elapsed === 'number' && Number.isFinite(snap.elapsed)) {
      this.elapsed = Math.max(0, snap.elapsed);
    }
    if (typeof snap.hostHqRatio === 'number' && Number.isFinite(snap.hostHqRatio)) {
      this.guestHostHqRatio = THREE.MathUtils.clamp(snap.hostHqRatio, 0, 1);
    }
    if (snap.guestState && typeof snap.guestState === 'object') {
      const gs = snap.guestState;
      const dst = this.factions.enemy;
      if (gs.resources) {
        dst.resources.steel = Number(gs.resources.steel) || 0;
        dst.resources.oil = Number(gs.resources.oil) || 0;
        dst.resources.supplies = Number(gs.resources.supplies) || 0;
      }
      if (gs.era === 1 || gs.era === 2 || gs.era === 3) dst.era = gs.era;
      dst.eraAdvancing = Boolean(gs.eraAdvancing);
      if (gs.upgrades) {
        dst.upgrades.weapons = Boolean(gs.upgrades.weapons);
        dst.upgrades.armor = Boolean(gs.upgrades.armor);
        dst.upgrades.economy = Boolean(gs.upgrades.economy);
      }
      if (gs.upgradesResearching) {
        dst.upgradesResearching.weapons = Boolean(gs.upgradesResearching.weapons);
        dst.upgradesResearching.armor = Boolean(gs.upgradesResearching.armor);
        dst.upgradesResearching.economy = Boolean(gs.upgradesResearching.economy);
      }
      dst.powerProduced = Number(gs.powerProduced) || 0;
      dst.powerUsed = Number(gs.powerUsed) || 0;
      dst.popUsed = Number(gs.popUsed) || 0;
      dst.popCap = Number(gs.popCap) || 0;
      if (gs.stats) {
        dst.stats.unitsTrained = Number(gs.stats.unitsTrained) || 0;
        dst.stats.unitsLost = Number(gs.stats.unitsLost) || 0;
        dst.stats.enemiesDestroyed = Number(gs.stats.enemiesDestroyed) || 0;
        dst.stats.buildingsBuilt = Number(gs.stats.buildingsBuilt) || 0;
        dst.stats.resourcesGathered = Number(gs.stats.resourcesGathered) || 0;
      }
    }

    // Reconcile units
    if (Array.isArray(snap.units)) {
      const seen = new Set<number>();
      for (const nu of snap.units) {
        if (!nu || typeof nu.id !== 'number' || !Number.isInteger(nu.id)) continue;
        if (typeof nu.t !== 'string' || !Object.prototype.hasOwnProperty.call(UNITS, nu.t)) continue;
        if (nu.f !== 'player' && nu.f !== 'enemy') continue;
        if (!Number.isFinite(nu.x) || !Number.isFinite(nu.z)) continue;
        seen.add(nu.id);
        let u = this.units.get(nu.id);
        if (!u) {
          u = this.spawnUnit(nu.t, nu.f, nu.x, nu.z, nu.id);
          u.yaw = Number.isFinite(nu.yw) ? nu.yw : u.yaw;
          u.turretYaw = Number.isFinite(nu.ty) ? nu.ty : 0;
        } else if (Math.hypot(u.x - nu.x, u.z - nu.z) > 18) {
          u.x = nu.x;
          u.z = nu.z;
          u.yaw = Number.isFinite(nu.yw) ? nu.yw : u.yaw;
        }
        u.netX = nu.x;
        u.netZ = nu.z;
        u.netYaw = Number.isFinite(nu.yw) ? nu.yw : u.yaw;
        u.netTurretYaw = Number.isFinite(nu.ty) ? nu.ty : u.turretYaw;
        u.hp = Math.max(0, Number(nu.hp) || 0);
        u.maxHp = Math.max(1, Number(nu.mhp) || u.maxHp);
        u.state = Object.prototype.hasOwnProperty.call(STATE_LABELS, nu.st) ? (nu.st as UnitOrderState) : 'idle';
        u.stance = nu.sn === 'defensive' ? 'defensive' : 'aggressive';
        if (nu.ct && (nu.ct === 'steel' || nu.ct === 'oil' || nu.ct === 'supplies') && (nu.ca ?? 0) > 0) {
          u.carryType = nu.ct;
          u.carryAmount = nu.ca ?? 0;
          if (u.rig.carryCrate) {
            u.rig.carryCrate.visible = true;
            u.rig.carryCrate.material =
              nu.ct === 'steel' ? this.mats.steel : nu.ct === 'oil' ? this.mats.scaffold : this.mats.crateOlive;
          }
        } else {
          u.carryAmount = 0;
          if (u.rig.carryCrate) u.rig.carryCrate.visible = false;
        }
      }
      for (const [id, u] of Array.from(this.units.entries())) {
        if (!seen.has(id)) {
          this.entityGroup.remove(u.rig.root);
          this.removeProxy(u.rig.hitProxy);
          disposeObjectGeometries(u.rig.root);
          this.units.delete(id);
          this.selectedUnitIds.delete(id);
        }
      }
    }

    // Reconcile buildings
    if (Array.isArray(snap.buildings)) {
      const seen = new Set<number>();
      for (const nb of snap.buildings) {
        if (!nb || typeof nb.id !== 'number' || !Number.isInteger(nb.id)) continue;
        if (typeof nb.t !== 'string' || !Object.prototype.hasOwnProperty.call(BUILDINGS, nb.t)) continue;
        if (nb.f !== 'player' && nb.f !== 'enemy') continue;
        if (!Number.isFinite(nb.x) || !Number.isFinite(nb.z)) continue;
        seen.add(nb.id);
        let b = this.buildings.get(nb.id);
        if (!b) {
          b = this.spawnBuilding(nb.t, nb.f, nb.x, nb.z, Boolean(nb.c), nb.id);
        }
        b.hp = Math.max(0, Number(nb.hp) || 0);
        b.maxHp = Math.max(1, Number(nb.mhp) || b.maxHp);
        b.buildProgress = THREE.MathUtils.clamp(Number(nb.bp) || 0, 0, 1);
        b.complete = Boolean(nb.c);
        b.rig.structure.scale.y = b.complete ? 1 : 0.16 + b.buildProgress * 0.84;
        b.rig.scaffold.visible = !b.complete;
        b.turretYaw = Number.isFinite(nb.ty) ? nb.ty : b.turretYaw;
        b.rallyX = Number.isFinite(nb.rx) ? nb.rx : b.rallyX;
        b.rallyZ = Number.isFinite(nb.rz) ? nb.rz : b.rallyZ;
        b.queue = Array.isArray(nb.q) ? nb.q : [];
      }
      for (const [id, b] of Array.from(this.buildings.entries())) {
        if (!seen.has(id)) {
          this.entityGroup.remove(b.rig.root);
          this.removeProxy(b.rig.hitProxy);
          disposeObjectGeometries(b.rig.root);
          this.buildings.delete(id);
          if (this.selectedBuildingId === id) this.selectedBuildingId = null;
        }
      }
    }

    // Reconcile resources
    if (Array.isArray(snap.resources)) {
      const seen = new Set<number>();
      for (const nr of snap.resources) {
        if (!nr || typeof nr.id !== 'number') continue;
        const r = this.resources.get(nr.id);
        if (!r) continue;
        seen.add(nr.id);
        if (typeof nr.rem === 'number' && Number.isFinite(nr.rem) && nr.rem !== r.remaining) {
          r.remaining = Math.max(0, nr.rem);
          this.syncResourceVisual(r);
        }
      }
      for (const [id, r] of Array.from(this.resources.entries())) {
        if (!seen.has(id) || r.remaining <= 0) {
          this.entityGroup.remove(r.rig.root);
          this.removeProxy(r.rig.hitProxy);
          disposeObjectGeometries(r.rig.root);
          this.resources.delete(id);
          if (this.selectedResourceId === id) this.selectedResourceId = null;
        }
      }
    }

    // Replay cosmetic events
    if (Array.isArray(snap.events)) {
      for (const ev of snap.events) {
        if (!ev || typeof ev !== 'object') continue;
        if (ev.k === 'shot') {
          this.spawnProjectile('player', ev.pk, ev.sx, ev.sy, ev.sz, ev.tx, ev.ty, ev.tz, null, null, 0, 0);
        } else if (ev.k === 'boom') {
          this.spawnExplosion(ev.x, ev.y, ev.z, Boolean(ev.big));
        } else if (ev.k === 'heal') {
          this.spawnHealVfx(ev.x, ev.y, ev.z, ev.amt, true);
        } else if (ev.k === 'toast' && typeof ev.text === 'string') {
          const tone = ev.tone === 'warn' || ev.tone === 'success' ? ev.tone : 'info';
          this.showToast(ev.text.slice(0, 120), tone);
          if (tone === 'success') this.sound.playComplete();
        } else if (ev.k === 'end' && (this.phase === 'playing' || this.phase === 'paused')) {
          const victory = ev.winner === this.localFaction;
          this.phase = victory ? 'victory' : 'defeat';
          if (typeof ev.elapsed === 'number' && Number.isFinite(ev.elapsed)) this.elapsed = ev.elapsed;
          this.cancelPlacement();
          this.sound.playFanfare(victory);
          this.callbacks.onMatchEnd(victory, this.elapsed, this.difficulty, this.netMode);
        }
      }
    }

    if (isFirst) {
      this.updateFog(true);
    }
    this.hudDirty = true;
  }

  private stepGuestVisuals(dt: number): void {
    this.elapsed += dt;

    for (const b of this.buildings.values()) {
      if (b.complete) {
        if (b.rig.radar) b.rig.radar.rotation.y += dt * 1.15;
        if (b.rig.flag) b.rig.flag.rotation.y = Math.sin(this.elapsed * 3.8 + b.id) * 0.22;
        if (b.rig.beacon) b.rig.beacon.rotation.y += dt * 4.5;
        if (b.rig.turret) b.rig.turret.rotation.y = dampAngle(b.rig.turret.rotation.y, b.turretYaw, 10, dt);
      }
    }

    for (const r of this.resources.values()) {
      if (r.rig.pumpBeam) r.rig.pumpBeam.rotation.z = Math.sin(this.elapsed * 2.2 + r.id) * 0.28;
      if (r.rig.pumpCrank) r.rig.pumpCrank.rotation.z += dt * 2.2;
    }

    for (const u of this.units.values()) {
      const def = UNITS[u.type];
      const prevX = u.x;
      const prevZ = u.z;
      if (u.netX !== undefined) u.x = THREE.MathUtils.damp(u.x, u.netX, 12, dt);
      if (u.netZ !== undefined) u.z = THREE.MathUtils.damp(u.z, u.netZ, 12, dt);
      if (u.netYaw !== undefined) u.yaw = dampAngle(u.yaw, u.netYaw, 12, dt);
      if (u.netTurretYaw !== undefined) u.turretYaw = dampAngle(u.turretYaw, u.netTurretYaw, 12, dt);

      const gy = this.terrain.heightAt(u.x, u.z);
      u.y = def.isAir ? Math.max(0, gy) + HELI_ALTITUDE + Math.sin(this.elapsed * 2.8 + u.id) * 0.22 : gy;
      const spd = Math.hypot(u.x - prevX, u.z - prevZ) / Math.max(0.001, dt);
      const moving = spd > 0.45;

      u.rig.root.position.set(u.x, gy, u.z);
      u.rig.body.rotation.y = u.yaw;
      if (u.rig.turret) u.rig.turret.rotation.y = u.turretYaw;
      if (def.isAir) {
        u.rig.body.position.y = u.y - gy;
        u.rig.body.rotation.x = THREE.MathUtils.damp(u.rig.body.rotation.x, moving ? 0.14 : 0, 5, dt);
      }
      if (u.rig.rotor) u.rig.rotor.rotation.y += dt * 22;
      if (u.rig.tailRotor) u.rig.tailRotor.rotation.x += dt * 28;
      if (u.rig.leftLeg && u.rig.rightLeg) {
        if (moving) {
          u.walkPhase += dt * 11.5;
          u.rig.leftLeg.rotation.x = Math.sin(u.walkPhase) * 0.55;
          u.rig.rightLeg.rotation.x = -Math.sin(u.walkPhase) * 0.55;
        } else {
          u.rig.leftLeg.rotation.x = THREE.MathUtils.damp(u.rig.leftLeg.rotation.x, 0, 10, dt);
          u.rig.rightLeg.rotation.x = THREE.MathUtils.damp(u.rig.rightLeg.rotation.x, 0, 10, dt);
        }
      }
      if (u.rig.lightbarL && u.rig.lightbarR) {
        const flash = Math.sin(this.elapsed * 11 + u.id * 1.7) > 0;
        u.rig.lightbarL.visible = flash;
        u.rig.lightbarR.visible = !flash;
      }
      if (this.fog.isEnabled() && u.faction !== this.localFaction) {
        u.rig.root.visible = this.fog.isVisible(u.x, u.z);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;
      const t = Math.min(1, p.progress);
      const prevX = p.mesh.position.x;
      const prevY = p.mesh.position.y;
      const prevZ = p.mesh.position.z;
      const nx = p.startX + (p.targetX - p.startX) * t;
      const nz = p.startZ + (p.targetZ - p.startZ) * t;
      const ny = p.startY + (p.targetY - p.startY) * t + Math.sin(t * Math.PI) * p.arcHeight;
      p.mesh.position.set(nx, ny, nz);
      p.mesh.visible = !this.fog.isEnabled() || this.fog.isVisible(nx, nz);
      if (t > 0.02) {
        _vec3.set(nx + (nx - prevX), ny + (ny - prevY), nz + (nz - prevZ));
        p.mesh.lookAt(_vec3);
      }
      if (p.progress >= 1) {
        this.vfxGroup.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.vfxGroup.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      const t = 1 - pt.life / pt.maxLife;
      pt.mesh.scale.setScalar(pt.startScale + (pt.endScale - pt.startScale) * t);
      (pt.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.88;
    }

    for (let i = this.orderRings.length - 1; i >= 0; i--) {
      const rg = this.orderRings[i];
      rg.life -= dt;
      if (rg.life <= 0) {
        this.vfxGroup.remove(rg.mesh);
        (rg.mesh.material as THREE.Material).dispose();
        this.orderRings.splice(i, 1);
        continue;
      }
      const t = 1 - rg.life / rg.maxLife;
      rg.mesh.scale.setScalar(0.35 + (rg.maxScale - 0.35) * t);
      (rg.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pp = this.popups[i];
      pp.life -= dt;
      pp.y += dt * 1.4;
      if (pp.life <= 0) this.popups.splice(i, 1);
    }

    if (this.alertBlip) {
      this.alertBlip.life -= dt;
      if (this.alertBlip.life <= 0) this.alertBlip = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    canvas.removeEventListener('wheel', this.handleWheel);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('resize', this.handleResize);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearWorld();
    this.fog.dispose();
    this.bulletGeo.dispose();
    this.shellGeo.dispose();
    this.rocketGeo.dispose();
    this.particleGeo.dispose();
    this.ringGeo.dispose();
    for (const m of this.vfxMats) m.dispose();
    this.terrain.dispose();
    this.models.dispose();
    this.mats.dispose();
    this.envRenderTarget.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
