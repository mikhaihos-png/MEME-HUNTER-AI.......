export type Faction = 'player' | 'enemy';

export type ResourceType = 'steel' | 'oil' | 'supplies';

export type EraId = 1 | 2 | 3;

export type Difficulty = 'easy' | 'normal' | 'hard';

export type MapId = 'earth' | 'mediterranean' | 'desert' | 'tundra' | 'coastal';

export type StartingResources = 'standard' | 'high';

export type ShowcaseAngle = 'base' | 'frontline' | 'overview';

export interface MatchConfig {
  mapId: MapId;
  difficulty: Difficulty;
  startingResources: StartingResources;
  startingEra: 1 | 2;
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type UnitType =
  | 'engineer'
  | 'rifleman'
  | 'rocket'
  | 'sniper'
  | 'medic'
  | 'buggy'
  | 'ambulance'
  | 'ifv'
  | 'tank'
  | 'artillery'
  | 'heavy_tank'
  | 'helicopter';

export type BuildingType =
  | 'hq'
  | 'housing'
  | 'power'
  | 'farm'
  | 'silo'
  | 'hospital'
  | 'barracks'
  | 'factory'
  | 'turret'
  | 'bunker'
  | 'refinery'
  | 'lab'
  | 'radar'
  | 'airfield'
  | 'missile_tower';

export type UpgradeType = 'weapons' | 'armor' | 'economy';

export type UnitCategory = 'worker' | 'infantry' | 'vehicle' | 'air';

export type Stance = 'aggressive' | 'defensive';

export interface ResourceCost {
  steel: number;
  oil: number;
  supplies: number;
}

export interface UnitDefinition {
  id: UnitType;
  name: string;
  shortName: string;
  role: string;
  category: UnitCategory;
  era: EraId;
  cost: ResourceCost;
  pop: number;
  trainTime: number;
  hp: number;
  speed: number;
  damage: number;
  range: number;
  aggroRange: number;
  cooldown: number;
  armor: number;
  radius: number;
  splashRadius?: number;
  bonusVs?: UnitCategory | 'building';
  bonusMult?: number;
  canHitAir?: boolean;
  isAir?: boolean;
  healAmount?: number;
  healRange?: number;
  healCooldown?: number;
  healVehiclesMult?: number;
  projectile: 'bullet' | 'shell' | 'rocket' | 'none';
  hotkey: string;
}

export interface BuildingDefinition {
  id: BuildingType;
  name: string;
  shortName: string;
  description: string;
  era: EraId;
  cost: ResourceCost;
  buildTime: number;
  hp: number;
  armor: number;
  footprint: number; // radius for collision & placement
  powerDelta: number; // positive produces, negative consumes
  popBonus: number;
  passiveIncome?: Partial<ResourceCost>; // per second when powered & complete
  isDropoff?: boolean;
  canTrain?: UnitType[];
  canResearch?: UpgradeType[];
  damage?: number;
  range?: number;
  cooldown?: number;
  canHitAir?: boolean;
  splashRadius?: number;
  healAmount?: number;
  healRange?: number;
  damageAuraMult?: number;
  projectile?: 'bullet' | 'rocket';
  hotkey: string;
}

export interface UpgradeDefinition {
  id: UpgradeType;
  name: string;
  shortName: string;
  description: string;
  era: EraId;
  cost: ResourceCost;
  researchTime: number;
  hotkey: string;
}

export interface EraDefinition {
  id: EraId;
  name: string;
  shortName: string;
  description: string;
  cost: ResourceCost;
  researchTime: number;
}

export interface ResourcePool {
  steel: number;
  oil: number;
  supplies: number;
}

export interface ProductionItem {
  kind: 'unit' | 'era' | 'upgrade';
  id: UnitType | EraId | UpgradeType;
  remaining: number;
  total: number;
}

export interface FactionState {
  faction: Faction;
  resources: ResourcePool;
  era: EraId;
  eraAdvancing: boolean;
  upgrades: Record<UpgradeType, boolean>;
  upgradesResearching: Record<UpgradeType, boolean>;
  powerProduced: number;
  powerUsed: number;
  popUsed: number;
  popCap: number;
  stats: MatchStats;
}

export interface MatchStats {
  unitsTrained: number;
  unitsLost: number;
  enemiesDestroyed: number;
  buildingsBuilt: number;
  resourcesGathered: number;
}

export interface SelectionUnitSummary {
  id: number;
  type: UnitType;
  hp: number;
  maxHp: number;
  stateLabel: string;
  faction: Faction;
  stance: Stance;
  carrying?: { type: ResourceType; amount: number };
}

export interface SelectionBuildingSummary {
  id: number;
  type: BuildingType;
  hp: number;
  maxHp: number;
  buildProgress: number; // 0..1
  complete: boolean;
  faction: Faction;
  queue: ProductionItem[];
  rallyPoint: { x: number; z: number } | null;
}

export interface SelectionResourceSummary {
  id: number;
  type: ResourceType;
  remaining: number;
  maxAmount: number;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'success';
}

export interface HudSnapshot {
  phase: GamePhase;
  mapId: MapId;
  difficulty: Difficulty;
  elapsed: number;
  gameSpeed: number;
  muted: boolean;
  resources: ResourcePool;
  incomePerSec: ResourcePool;
  powerProduced: number;
  powerUsed: number;
  popUsed: number;
  popCap: number;
  era: EraId;
  eraAdvancing: boolean;
  upgrades: Record<UpgradeType, boolean>;
  upgradesResearching: Record<UpgradeType, boolean>;
  idleEngineers: number;
  placingBuilding: BuildingType | null;
  attackMoveMode: boolean;
  selectedUnits: SelectionUnitSummary[];
  selectedBuilding: SelectionBuildingSummary | null;
  selectedResource: SelectionResourceSummary | null;
  enemyHqHpRatio: number;
  playerHqHpRatio: number;
  localFaction: Faction;
  netMode: NetMode;
  opponentName?: string;
  roomCode?: string;
  opponentConnected?: boolean;
  exploredPercent: number;
  stats: MatchStats;
  toast: ToastMessage | null;
}

export interface SelectionBoxRect {
  left: number;
  top: number;
  width: number;
  height: number;
  visible: boolean;
}

export type NetMode = 'single' | 'host' | 'guest';

export interface MatchLaunchOptions {
  netMode?: NetMode;
  localFaction?: Faction;
  opponentName?: string;
  roomCode?: string;
}

export interface RoomMatchConfig {
  mapId: MapId;
  startingResources: StartingResources;
  startingEra: 1 | 2;
}

export interface LobbyRoomSummary {
  code: string;
  hostName: string;
  mapId: MapId;
  startingResources: StartingResources;
  startingEra: 1 | 2;
  players: number;
}

export interface LobbyPlayerInfo {
  name: string;
  ready: boolean;
  connected: boolean;
}

export interface LobbyRoomState {
  code: string;
  role: 'host' | 'guest';
  faction: Faction;
  started: boolean;
  config: RoomMatchConfig;
  token?: string;
  host: LobbyPlayerInfo;
  guest: LobbyPlayerInfo | null;
}

export type NetCommand =
  | { kind: 'move'; ids: number[]; x: number; z: number; attackMove: boolean }
  | { kind: 'attack_unit'; ids: number[]; targetId: number }
  | { kind: 'attack_building'; ids: number[]; targetId: number }
  | { kind: 'heal_unit'; ids: number[]; targetId: number }
  | { kind: 'gather'; ids: number[]; resourceId: number }
  | { kind: 'build'; ids: number[]; buildingId: number }
  | { kind: 'place_building'; buildingType: BuildingType; x: number; z: number; engineerIds: number[] }
  | { kind: 'queue_unit'; buildingId: number; unitType: UnitType }
  | { kind: 'queue_era' }
  | { kind: 'queue_upgrade'; buildingId: number; upgradeType: UpgradeType }
  | { kind: 'cancel_queue'; buildingId: number; index: number }
  | { kind: 'set_rally'; buildingId: number; x: number; z: number }
  | { kind: 'stop'; ids: number[] }
  | { kind: 'stance'; ids: number[]; stance: Stance };

export interface NetUnitState {
  id: number;
  t: UnitType;
  f: Faction;
  x: number;
  z: number;
  yw: number;
  ty: number;
  hp: number;
  mhp: number;
  st: string;
  sn: Stance;
  ct?: ResourceType;
  ca?: number;
}

export interface NetBuildingState {
  id: number;
  t: BuildingType;
  f: Faction;
  x: number;
  z: number;
  hp: number;
  mhp: number;
  bp: number;
  c: boolean;
  ty: number;
  rx: number;
  rz: number;
  q?: ProductionItem[];
}

export interface NetResourceState {
  id: number;
  rem: number;
}

export type NetEvent =
  | { k: 'shot'; pk: 'bullet' | 'shell' | 'rocket'; sx: number; sy: number; sz: number; tx: number; ty: number; tz: number }
  | { k: 'boom'; x: number; y: number; z: number; big: boolean }
  | { k: 'heal'; x: number; y: number; z: number; amt: number }
  | { k: 'toast'; text: string; tone: 'info' | 'warn' | 'success' }
  | { k: 'end'; winner: Faction; elapsed: number };

export interface NetSnapshot {
  elapsed: number;
  guestState: FactionState;
  hostHqRatio: number;
  units: NetUnitState[];
  buildings: NetBuildingState[];
  resources: NetResourceState[];
  events: NetEvent[];
}
