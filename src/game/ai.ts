import { BUILDINGS, ERAS, MAX_POP_CAP, UPGRADES, canAfford } from './config';
import type { BuildingType, Difficulty, FactionState, ResourceType, UnitType, UpgradeType } from './types';

export interface AiUnitView {
  id: number;
  type: UnitType;
  x: number;
  z: number;
  idle: boolean;
  isCombat: boolean;
}

export interface AiBuildingView {
  id: number;
  type: BuildingType;
  x: number;
  z: number;
  complete: boolean;
  queueLen: number;
}

export interface AiWorldAdapter {
  getState: () => FactionState;
  getEnemyUnits: () => AiUnitView[];
  getEnemyBuildings: () => AiBuildingView[];
  getPlayerBuildings: () => Array<{ id: number; type: BuildingType; x: number; z: number }>;
  getPlayerUnitsNear: (x: number, z: number, radius: number) => Array<{ id: number; x: number; z: number }>;
  findNearestResource: (x: number, z: number, type?: ResourceType) => { id: number; x: number; z: number } | null;
  placeAiBuilding: (type: BuildingType, nearX: number, nearZ: number) => boolean;
  queueAiUnit: (buildingId: number, type: UnitType) => boolean;
  queueAiEra: (hqId: number) => boolean;
  queueAiUpgrade: (labId: number, type: UpgradeType) => boolean;
  assignGather: (unitId: number, resourceId: number) => void;
  assignBuild: (unitId: number, buildingId: number) => void;
  orderAttackMove: (unitIds: number[], x: number, z: number) => void;
  grantBonus: (steel: number, oil: number, supplies: number) => void;
}

const DIFF_CONFIG: Record<
  Difficulty,
  {
    thinkInterval: number;
    targetWorkers: number;
    minWaveSize: number;
    waveCooldown: number;
    maxArmyPop: number;
    incomeBoost: number;
    firstAttackAt: number;
  }
> = {
  easy: {
    thinkInterval: 3.0,
    targetWorkers: 4,
    minWaveSize: 4,
    waveCooldown: 55,
    maxArmyPop: 24,
    incomeBoost: 0,
    firstAttackAt: 105,
  },
  normal: {
    thinkInterval: 2.0,
    targetWorkers: 6,
    minWaveSize: 6,
    waveCooldown: 42,
    maxArmyPop: 36,
    incomeBoost: 3,
    firstAttackAt: 80,
  },
  hard: {
    thinkInterval: 1.35,
    targetWorkers: 8,
    minWaveSize: 8,
    waveCooldown: 32,
    maxArmyPop: 48,
    incomeBoost: 7,
    firstAttackAt: 60,
  },
};

export class AiCommander {
  private timer = 1.5;
  private attackTimer = 0;
  private waveCount = 0;
  private defenseCooldown = 0;

  constructor(private difficulty: Difficulty) {
    this.attackTimer = DIFF_CONFIG[difficulty].firstAttackAt;
  }

  reset(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.timer = 1.5;
    this.attackTimer = DIFF_CONFIG[difficulty].firstAttackAt;
    this.waveCount = 0;
    this.defenseCooldown = 0;
  }

  update(dt: number, elapsed: number, world: AiWorldAdapter): void {
    const cfg = DIFF_CONFIG[this.difficulty];
    if (cfg.incomeBoost > 0) {
      world.grantBonus(cfg.incomeBoost * dt, cfg.incomeBoost * 0.65 * dt, cfg.incomeBoost * 0.75 * dt);
    }

    this.attackTimer -= dt;
    this.defenseCooldown = Math.max(0, this.defenseCooldown - dt);
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = cfg.thinkInterval;

    const state = world.getState();
    const buildings = world.getEnemyBuildings();
    const units = world.getEnemyUnits();
    const hq = buildings.find((b) => b.type === 'hq' && b.complete);
    if (!hq) return;

    const countB = (t: BuildingType) => buildings.filter((b) => b.type === t).length;
    const workers = units.filter((u) => u.type === 'engineer');
    const combat = units.filter((u) => u.isCombat);

    // 1. Assign idle engineers to unfinished buildings or balanced resources
    const unfinished = buildings.find((b) => !b.complete);
    const resCycle: ResourceType[] = ['steel', 'supplies', 'oil', 'steel', 'oil', 'supplies'];
    let assignedIdx = 0;
    for (const w of workers) {
      if (!w.idle) {
        assignedIdx++;
        continue;
      }
      if (unfinished) {
        world.assignBuild(w.id, unfinished.id);
        continue;
      }
      const preferred = resCycle[assignedIdx % resCycle.length];
      assignedIdx++;
      const node = world.findNearestResource(hq.x, hq.z, preferred) ?? world.findNearestResource(hq.x, hq.z);
      if (node) {
        world.assignGather(w.id, node.id);
      }
    }

    // 2. Defend base if player units enter perimeter
    if (this.defenseCooldown <= 0 && combat.length > 0) {
      const intruders = world.getPlayerUnitsNear(hq.x, hq.z, 34);
      if (intruders.length > 0) {
        const target = intruders[0];
        const defenders = combat.filter((c) => Math.hypot(c.x - hq.x, c.z - hq.z) < 58).map((c) => c.id);
        if (defenders.length > 0) {
          world.orderAttackMove(defenders, target.x, target.z);
          this.defenseCooldown = 7;
        }
      }
    }

    // 3. Base building priorities (only place 1 new unfinished building at a time to keep workers focused)
    if (!unfinished) {
      const qx = hq.x >= 0 ? 1 : -1;
      const qz = hq.z >= 0 ? -1 : 1;
      const tryBuild = (type: BuildingType, ox = 0, oz = 0): boolean => {
        const def = BUILDINGS[type];
        if (state.era < def.era || !canAfford(state.resources, def.cost)) return false;
        return world.placeAiBuilding(type, hq.x + ox * qx, hq.z + oz * qz);
      };

      const needPower = state.powerProduced - state.powerUsed < 6;
      const needPop = state.popCap < MAX_POP_CAP && state.popCap - state.popUsed <= 4;

      if (needPower && tryBuild('power', 8, -6)) {
        // placed
      } else if (needPop && tryBuild('housing', 10, 6)) {
        // placed
      } else if (countB('barracks') === 0 && tryBuild('barracks', -11, 8)) {
        // placed
      } else if (countB('farm') === 0 && tryBuild('farm', 4, -12)) {
        // placed
      } else if (countB('silo') === 0 && tryBuild('silo', 12, -10)) {
        // placed
      } else if (countB('hospital') === 0 && tryBuild('hospital', 12, 0)) {
        // placed
      } else if (countB('factory') === 0 && tryBuild('factory', -12, -4)) {
        // placed
      } else if (countB('turret') < (this.difficulty === 'easy' ? 1 : 2) && tryBuild('turret', -16, 14)) {
        // placed
      } else if (state.era >= 2 && countB('refinery') === 0 && tryBuild('refinery', -4, -14)) {
        // placed
      } else if (state.era >= 2 && countB('lab') === 0 && tryBuild('lab', 14, -2)) {
        // placed
      } else if (state.era >= 2 && countB('radar') === 0 && tryBuild('radar', 16, 10)) {
        // placed
      } else if (state.era >= 2 && countB('bunker') < (this.difficulty === 'hard' ? 2 : 1) && tryBuild('bunker', -19, 4)) {
        // placed
      } else if (countB('farm') < 2 && elapsed > 120 && tryBuild('farm', 8, -14)) {
        // placed
      } else if (state.era >= 3 && countB('airfield') === 0 && tryBuild('airfield', -10, -14)) {
        // placed
      } else if (state.era >= 3 && countB('missile_tower') < 2 && tryBuild('missile_tower', -18, 12)) {
        // placed
      }
    }

    // 4. Advance Era when economy is established
    if (state.era < 3 && !state.eraAdvancing && countB('barracks') >= 1 && countB('factory') >= 1) {
      const nextEra = (state.era + 1) as 2 | 3;
      const minTime = nextEra === 2 ? 95 : 210;
      if (elapsed > minTime && canAfford(state.resources, ERAS[nextEra].cost)) {
        world.queueAiEra(hq.id);
      }
    }

    // 5. Train engineers
    if (workers.length < cfg.targetWorkers && hq.queueLen === 0 && state.popUsed < state.popCap) {
      world.queueAiUnit(hq.id, 'engineer');
    }

    // 6. Research upgrades in Tech Lab
    const lab = buildings.find((b) => b.type === 'lab' && b.complete && b.queueLen === 0);
    if (lab) {
      const order: UpgradeType[] = ['economy', 'weapons', 'armor'];
      for (const u of order) {
        if (!state.upgrades[u] && !state.upgradesResearching[u] && canAfford(state.resources, UPGRADES[u].cost)) {
          world.queueAiUpgrade(lab.id, u);
          break;
        }
      }
    }

    // 7. Train mixed military forces
    const armyPop = state.popUsed - workers.length;
    if (armyPop < cfg.maxArmyPop && state.popUsed < state.popCap) {
      for (const b of buildings) {
        if (!b.complete || b.queueLen >= 2) continue;
        if (b.type === 'barracks') {
          const rifleCount = units.filter((u) => u.type === 'rifleman').length;
          const rocketCount = units.filter((u) => u.type === 'rocket').length;
          const sniperCount = units.filter((u) => u.type === 'sniper').length;
          const pick: UnitType =
            state.era >= 2 && sniperCount < 2 && Math.random() < 0.25
              ? 'sniper'
              : rocketCount * 2 < rifleCount
                ? 'rocket'
                : 'rifleman';
          world.queueAiUnit(b.id, pick);
        } else if (b.type === 'hospital') {
          const ambCount = units.filter((u) => u.type === 'ambulance').length;
          const medCount = units.filter((u) => u.type === 'medic').length;
          if (ambCount < (this.difficulty === 'hard' ? 3 : 2)) {
            world.queueAiUnit(b.id, 'ambulance');
          } else if (medCount < 2) {
            world.queueAiUnit(b.id, 'medic');
          }
        } else if (b.type === 'factory') {
          let pick: UnitType = 'buggy';
          if (state.era >= 3 && Math.random() < 0.34) {
            pick = 'heavy_tank';
          } else if (state.era >= 2) {
            const r = Math.random();
            pick = r < 0.42 ? 'tank' : r < 0.66 ? 'ifv' : r < 0.86 ? 'artillery' : 'buggy';
          }
          world.queueAiUnit(b.id, pick);
        } else if (b.type === 'airfield') {
          world.queueAiUnit(b.id, 'helicopter');
        }
      }
    }

    // 8. Launch escalating coordinated attack waves
    const desiredWave = Math.min(18, cfg.minWaveSize + this.waveCount * 2);
    const idleCombat = combat.filter((c) => c.idle);
    if (this.attackTimer <= 0 && idleCombat.length >= desiredWave) {
      const targets = world.getPlayerBuildings();
      if (targets.length > 0) {
        // Pick nearest forward building first, or HQ on later waves
        const pHq = targets.find((t) => t.type === 'hq') ?? targets[0];
        let dest = pHq;
        if (this.waveCount < 2) {
          let bestD = Infinity;
          for (const t of targets) {
            const d = Math.hypot(t.x - hq.x, t.z - hq.z);
            if (d < bestD) {
              bestD = d;
              dest = t;
            }
          }
        }
        world.orderAttackMove(
          idleCombat.map((c) => c.id),
          dest.x,
          dest.z,
        );
        this.waveCount++;
        this.attackTimer = cfg.waveCooldown;
      }
    }
  }
}
