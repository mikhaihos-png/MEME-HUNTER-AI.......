import * as THREE from 'three';
import { BUILDINGS, UNITS } from './config';
import type { MaterialLibrary } from './materials';
import type { BuildingType, Faction, ResourceType, UnitType } from './types';

export interface UnitRig {
  root: THREE.Group;
  body: THREE.Group;
  turret?: THREE.Object3D;
  barrel?: THREE.Object3D;
  barrelBaseZ?: number;
  rotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  carryCrate?: THREE.Mesh;
  lightbarL?: THREE.Mesh;
  lightbarR?: THREE.Mesh;
  selectRing: THREE.Mesh;
  shadow: THREE.Mesh;
  hitProxy: THREE.Mesh;
}

export interface BuildingRig {
  root: THREE.Group;
  structure: THREE.Group;
  scaffold: THREE.Group;
  turret?: THREE.Object3D;
  radar?: THREE.Object3D;
  flag?: THREE.Object3D;
  beacon?: THREE.Object3D;
  selectRing: THREE.Mesh;
  shadow: THREE.Mesh;
  hitProxy: THREE.Mesh;
}

export interface ResourceRig {
  root: THREE.Group;
  visual: THREE.Group;
  pumpBeam?: THREE.Object3D;
  pumpCrank?: THREE.Object3D;
  crates?: THREE.Object3D[];
  hitProxy: THREE.Mesh;
  selectRing: THREE.Mesh;
}

function markShared<T extends THREE.BufferGeometry>(geo: T): T {
  geo.userData.shared = true;
  return geo;
}

function makeMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
  receive = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

function makeSelectionRing(radius: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.RingGeometry(radius * 0.89, radius * 1.07, 32);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.08;
  m.visible = false;
  m.renderOrder = 2;
  return m;
}

function makeContactShadow(radius: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2.5, radius * 2.5);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.04;
  m.renderOrder = 1;
  return m;
}

/** Realistic M1 Abrams / modern MBT stepped sloped hull */
function makeAbramsHullGeo(w: number, h: number, l: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const hl = l / 2;
  s.moveTo(-hl, 0.04);
  s.lineTo(hl * 0.88, 0.04);
  s.lineTo(hl, h * 0.34); // crisp lower glacis
  s.lineTo(hl * 0.56, h * 0.78); // long sloped upper glacis
  s.lineTo(hl * 0.25, h * 0.86);
  s.lineTo(-hl * 0.32, h * 0.86);
  s.lineTo(-hl * 0.48, h * 1.0); // raised engine deck
  s.lineTo(-hl * 0.94, h * 0.96);
  s.lineTo(-hl, h * 0.42);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: w,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.055,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -w / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Iconic faceted wedge-shaped composite MBT turret */
function makeAbramsTurretGeo(w: number, h: number, l: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const hl = l / 2;
  s.moveTo(-hl, 0);
  s.lineTo(hl * 0.86, 0);
  s.lineTo(hl, h * 0.38);
  s.lineTo(hl * 0.58, h);
  s.lineTo(-hl * 0.76, h);
  s.lineTo(-hl, h * 0.62);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: w,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -w / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Realistic lathe-turned 120mm smoothbore cannon barrel with thermal sleeve & bore evacuator */
function makeTankBarrelGeo(length: number, scale = 1): THREE.LatheGeometry {
  const r = 0.095 * scale;
  const pts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(r * 1.65, 0),
    new THREE.Vector2(r * 1.5, length * 0.16),
    new THREE.Vector2(r * 1.25, length * 0.18),
    new THREE.Vector2(r * 1.18, length * 0.42),
    new THREE.Vector2(r * 1.78, length * 0.46), // bore evacuator
    new THREE.Vector2(r * 1.78, length * 0.62),
    new THREE.Vector2(r * 1.05, length * 0.66),
    new THREE.Vector2(r * 0.92, length * 0.95),
    new THREE.Vector2(r * 1.16, length * 0.97), // muzzle collar
    new THREE.Vector2(r * 1.16, length),
    new THREE.Vector2(r * 0.55, length),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.rotateX(Math.PI / 2);
  return geo;
}

/** Sculpted AH-64 Apache fuselage side silhouette */
function makeApacheFuselageGeo(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-2.1, 0.32);
  s.lineTo(1.15, 0.18);
  s.lineTo(2.35, 0.46); // pointed sensor nose
  s.lineTo(2.45, 0.72);
  s.lineTo(1.55, 1.02); // front gunner cockpit step
  s.lineTo(0.82, 1.15);
  s.lineTo(0.45, 1.52); // rear pilot cockpit step
  s.lineTo(-0.45, 1.64); // rotor mast fairing
  s.lineTo(-1.35, 1.54);
  s.lineTo(-2.15, 1.08);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 1.08,
    bevelEnabled: true,
    bevelThickness: 0.16,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.54);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Sculpted JLTV/Humvee armored body silhouette */
function makeJltvBodyGeo(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.55, 0.42);
  s.lineTo(1.58, 0.42);
  s.lineTo(1.66, 0.74);
  s.lineTo(1.54, 1.04); // armored hood
  s.lineTo(0.64, 1.1);
  s.lineTo(0.32, 1.68); // angled windshield
  s.lineTo(-1.05, 1.68); // roof
  s.lineTo(-1.46, 1.24); // fastback slant
  s.lineTo(-1.58, 0.92);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.78);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Sculpted 8x8 Stryker/Boxer sloped armored IFV hull */
function makeIfvHullGeo(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-2.05, 0.36);
  s.lineTo(1.78, 0.36);
  s.lineTo(2.14, 0.72); // lower glacis
  s.lineTo(1.52, 1.28); // steep sloped nose
  s.lineTo(-1.86, 1.32); // flat armored roof deck
  s.lineTo(-2.12, 0.96); // angled rear troop ramp
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 1.98,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.99);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Sculpted ballistic FAST helmet */
function makeHelmetGeo(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.01, 0.25),
    new THREE.Vector2(0.14, 0.24),
    new THREE.Vector2(0.22, 0.18),
    new THREE.Vector2(0.25, 0.08),
    new THREE.Vector2(0.26, -0.02),
    new THREE.Vector2(0.23, -0.08),
  ];
  return new THREE.LatheGeometry(pts, 12);
}

/** Hyperbolic concrete cooling tower */
function makeCoolingTowerGeo(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const y = t * 4.5;
    const r = 1.38 - Math.sin(t * Math.PI * 0.86) * 0.48 + t * 0.08;
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, 20);
}

function makeRadarDishGeo(radius = 1.0): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push(new THREE.Vector2(t * radius, t * t * radius * 0.4));
  }
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.rotateX(Math.PI * 0.36);
  return geo;
}

/** Curved pumpjack horsehead */
function makeHorseheadGeo(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.62);
  s.lineTo(0.32, -0.42);
  s.lineTo(0.42, 0.48);
  s.lineTo(0.02, 0.62);
  s.quadraticCurveTo(-0.34, 0.02, 0, -0.62);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02 });
  geo.translate(0, 0, -0.14);
  return geo;
}

/** Jersey concrete perimeter barrier */
function makeJerseyBarrierGeo(len: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.32, 0);
  s.lineTo(0.32, 0);
  s.lineTo(0.24, 0.16);
  s.lineTo(0.11, 0.56);
  s.lineTo(-0.11, 0.56);
  s.lineTo(-0.24, 0.16);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  geo.translate(0, 0, -len / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

export class ModelFactory {
  private sharedGeos: THREE.BufferGeometry[] = [];
  private abramsHull: THREE.ExtrudeGeometry;
  private abramsTurret: THREE.ExtrudeGeometry;
  private tankBarrel: THREE.LatheGeometry;
  private heavyBarrel: THREE.LatheGeometry;
  private apacheBody: THREE.ExtrudeGeometry;
  private jltvBody: THREE.ExtrudeGeometry;
  private ifvHull: THREE.ExtrudeGeometry;
  private helmetGeo: THREE.LatheGeometry;
  private coolingTower: THREE.LatheGeometry;
  private radarDish: THREE.LatheGeometry;
  private horsehead: THREE.ExtrudeGeometry;
  private jerseyBarrier: THREE.ExtrudeGeometry;
  private wheelGeo: THREE.CylinderGeometry;
  private wheelRimGeo: THREE.CylinderGeometry;
  private roadWheelGeo: THREE.CylinderGeometry;
  private infantryLimbGeo: THREE.CapsuleGeometry;
  private eraBrickGeo: THREE.BoxGeometry;

  constructor(private mats: MaterialLibrary) {
    const reg = <T extends THREE.BufferGeometry>(g: T): T => {
      markShared(g);
      this.sharedGeos.push(g);
      return g;
    };
    this.abramsHull = reg(makeAbramsHullGeo(1.78, 0.88, 3.85));
    this.abramsTurret = reg(makeAbramsTurretGeo(1.72, 0.72, 2.38));
    this.tankBarrel = reg(makeTankBarrelGeo(2.85, 1.0));
    this.heavyBarrel = reg(makeTankBarrelGeo(3.2, 1.18));
    this.apacheBody = reg(makeApacheFuselageGeo());
    this.jltvBody = reg(makeJltvBodyGeo());
    this.ifvHull = reg(makeIfvHullGeo());
    this.helmetGeo = reg(makeHelmetGeo());
    this.coolingTower = reg(makeCoolingTowerGeo());
    this.radarDish = reg(makeRadarDishGeo(1.0));
    this.horsehead = reg(makeHorseheadGeo());
    this.jerseyBarrier = reg(makeJerseyBarrierGeo(1.75));
    this.wheelGeo = reg(new THREE.CylinderGeometry(0.45, 0.45, 0.34, 14).rotateZ(Math.PI / 2));
    this.wheelRimGeo = reg(new THREE.CylinderGeometry(0.24, 0.24, 0.37, 10).rotateZ(Math.PI / 2));
    this.roadWheelGeo = reg(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 10).rotateZ(Math.PI / 2));
    this.infantryLimbGeo = reg(new THREE.CapsuleGeometry(0.11, 0.44, 4, 8));
    this.eraBrickGeo = reg(new THREE.BoxGeometry(0.42, 0.22, 0.46));
  }

  private addWheel(parent: THREE.Object3D, x: number, y: number, z: number, scale = 1): void {
    const tire = makeMesh(this.wheelGeo, this.mats.rubber, x, y, z);
    const rim = makeMesh(this.wheelRimGeo, this.mats.steel, x, y, z);
    if (scale !== 1) {
      tire.scale.setScalar(scale);
      rim.scale.setScalar(scale);
    }
    parent.add(tire, rim);
  }

  createUnit(type: UnitType, faction: Faction, entityId: number): UnitRig {
    const def = UNITS[type];
    const fm = this.mats.faction[faction];
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const shadow = makeContactShadow(def.radius * 1.18, this.mats.contactShadow);
    root.add(shadow);

    const selectRing = makeSelectionRing(def.radius * 1.24, fm.selectRing);
    root.add(selectRing);

    const proxyH = def.isAir ? 2.5 : type === 'heavy_tank' ? 2.9 : def.category === 'vehicle' ? 2.2 : 2.2;
    const hitProxy = new THREE.Mesh(
      new THREE.CylinderGeometry(def.radius * 1.16, def.radius * 1.16, proxyH, 10),
      this.mats.hitProxy,
    );
    hitProxy.position.y = proxyH / 2;
    hitProxy.userData = { entityKind: 'unit', entityId };
    body.add(hitProxy);

    let turret: THREE.Object3D | undefined;
    let barrel: THREE.Object3D | undefined;
    let barrelBaseZ: number | undefined;
    let rotor: THREE.Object3D | undefined;
    let tailRotor: THREE.Object3D | undefined;
    let leftLeg: THREE.Object3D | undefined;
    let rightLeg: THREE.Object3D | undefined;
    let carryCrate: THREE.Mesh | undefined;
    let lightbarL: THREE.Mesh | undefined;
    let lightbarR: THREE.Mesh | undefined;

    if (type === 'engineer' || type === 'rifleman' || type === 'rocket' || type === 'sniper' || type === 'medic') {
      const uniformMat =
        type === 'sniper'
          ? this.mats.ghillie
          : type === 'engineer'
            ? fm.hullDark
            : faction === 'player'
              ? this.mats.oliveDrab
              : fm.hullDark;
      // Articulated legs with kneepads & combat boots
      leftLeg = new THREE.Group();
      leftLeg.position.set(-0.15, 0.78, 0);
      leftLeg.add(makeMesh(this.infantryLimbGeo, uniformMat, 0, -0.34, 0));
      leftLeg.add(makeMesh(new THREE.BoxGeometry(0.18, 0.14, 0.1), this.mats.rubber, 0, -0.34, 0.09, false, false));
      leftLeg.add(makeMesh(new THREE.BoxGeometry(0.22, 0.18, 0.34), this.mats.rubber, 0, -0.68, 0.06));

      rightLeg = new THREE.Group();
      rightLeg.position.set(0.15, 0.78, 0);
      rightLeg.add(makeMesh(this.infantryLimbGeo, uniformMat, 0, -0.34, 0));
      rightLeg.add(makeMesh(new THREE.BoxGeometry(0.18, 0.14, 0.1), this.mats.rubber, 0, -0.34, 0.09, false, false));
      rightLeg.add(makeMesh(new THREE.BoxGeometry(0.22, 0.18, 0.34), this.mats.rubber, 0, -0.68, 0.06));
      body.add(leftLeg, rightLeg);

      // Pelvis / tactical belt + sculpted torso + plate carrier
      body.add(makeMesh(new THREE.BoxGeometry(0.5, 0.2, 0.32), this.mats.rubber, 0, 0.82, 0));
      body.add(makeMesh(new THREE.CapsuleGeometry(0.24, 0.36, 4, 8), uniformMat, 0, 1.15, 0));
      body.add(makeMesh(new THREE.BoxGeometry(0.54, 0.5, 0.38), type === 'engineer' ? fm.primary : fm.era, 0, 1.18, 0.01));
      // Faction shoulder pauldrons & chest pouches
      body.add(makeMesh(new THREE.SphereGeometry(0.15, 8, 6), fm.primary, -0.34, 1.36, 0));
      body.add(makeMesh(new THREE.SphereGeometry(0.15, 8, 6), fm.primary, 0.34, 1.36, 0));
      body.add(makeMesh(new THREE.BoxGeometry(0.42, 0.16, 0.1), fm.primary, 0, 1.05, 0.22, false, false));
      // Field backpack
      body.add(makeMesh(new THREE.BoxGeometry(0.38, 0.5, 0.22), this.mats.khaki, 0, 1.18, -0.26));
      body.add(makeMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 5), this.mats.steel, -0.14, 1.56, -0.3, false, false));

      // Arms angled forward gripping weapon/tool
      const rArm = makeMesh(this.infantryLimbGeo, uniformMat, 0.32, 1.18, 0.16);
      rArm.scale.set(0.76, 0.78, 0.76);
      rArm.rotation.x = -0.95;
      const lArm = makeMesh(this.infantryLimbGeo, uniformMat, -0.22, 1.14, 0.26);
      lArm.scale.set(0.76, 0.78, 0.76);
      lArm.rotation.set(-1.15, 0.55, 0);
      body.add(rArm, lArm);

      // Head + sculpted FAST ballistic helmet + NVG mount + reflective visor
      body.add(makeMesh(new THREE.SphereGeometry(0.19, 10, 8), this.mats.skin, 0, 1.62, 0.02));
      const helmetMat = type === 'engineer' ? this.mats.scaffold : fm.hullDark;
      body.add(makeMesh(this.helmetGeo, helmetMat, 0, 1.63, 0));
      body.add(makeMesh(new THREE.BoxGeometry(0.28, 0.1, 0.1), this.mats.aviatorGlass, 0, 1.61, 0.19));
      if (type === 'engineer') {
        body.add(makeMesh(new THREE.BoxGeometry(0.34, 0.05, 0.18), this.mats.scaffold, 0, 1.66, 0.22));
        body.add(makeMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 6).rotateX(Math.PI / 2), this.mats.headlight, 0, 1.76, 0.22, false, false));
        // Welding torch & carried supply crate
        body.add(makeMesh(new THREE.BoxGeometry(0.12, 0.14, 0.56), this.mats.steel, 0.3, 1.06, 0.36));
        body.add(makeMesh(new THREE.CylinderGeometry(0.04, 0.02, 0.22, 6).rotateX(Math.PI / 2), this.mats.amberLight, 0.3, 1.06, 0.68));
        carryCrate = makeMesh(new THREE.BoxGeometry(0.48, 0.36, 0.4), this.mats.crateTan, 0, 1.12, 0.5);
        carryCrate.visible = false;
        body.add(carryCrate);
      } else if (type === 'rifleman') {
        // Detailed assault rifle (stock, receiver, scope, mag, barrel, suppressor)
        const gun = new THREE.Group();
        gun.position.set(0.18, 1.12, 0.28);
        gun.add(makeMesh(new THREE.BoxGeometry(0.09, 0.14, 0.68), this.mats.gunmetal, 0, 0, 0.15));
        gun.add(makeMesh(new THREE.BoxGeometry(0.07, 0.18, 0.26), this.mats.rubber, 0, -0.02, -0.26)); // stock
        gun.add(makeMesh(new THREE.BoxGeometry(0.06, 0.22, 0.1), this.mats.steelDark, 0, -0.15, 0.2)); // magazine
        gun.add(makeMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 6).rotateX(Math.PI / 2), this.mats.steel, 0, 0.11, 0.12)); // optic
        gun.add(makeMesh(new THREE.CylinderGeometry(0.028, 0.032, 0.56, 6).rotateX(Math.PI / 2), this.mats.gunmetal, 0, 0.02, 0.68)); // barrel
        body.add(gun);
        barrel = gun;
        barrelBaseZ = 0.28;
      } else if (type === 'medic') {
        // Combat Field Medic: crisp white medical helmet stripe, cross badge, trauma pack & first-aid kit
        body.add(makeMesh(new THREE.BoxGeometry(0.18, 0.16, 0.04), this.mats.medicalCrossMat, 0, 1.75, 0.24, false, false));
        body.add(makeMesh(new THREE.BoxGeometry(0.22, 0.22, 0.04), this.mats.medicalCrossMat, 0, 1.24, 0.22, false, false));
        body.add(makeMesh(new THREE.BoxGeometry(0.46, 0.56, 0.28), this.mats.medicalWhite, 0, 1.18, -0.3));
        body.add(makeMesh(new THREE.BoxGeometry(0.32, 0.32, 0.04), this.mats.medicalCrossMat, 0, 1.2, -0.45, false, false));
        // Compact white trauma case carried in hand
        const kit = new THREE.Group();
        kit.position.set(0.28, 0.98, 0.34);
        kit.add(makeMesh(new THREE.BoxGeometry(0.3, 0.24, 0.16), this.mats.medicalWhite, 0, 0, 0));
        kit.add(makeMesh(new THREE.BoxGeometry(0.14, 0.14, 0.03), this.mats.medicalCrossMat, 0, 0, 0.09, false, false));
        kit.add(makeMesh(new THREE.BoxGeometry(0.14, 0.05, 0.05), this.mats.medicalRed, 0, 0.14, 0, false, false));
        body.add(kit);
      } else if (type === 'sniper') {
        // Ghillie camouflage hood/cloak + helmet foliage tufts
        const cloak = makeMesh(new THREE.BoxGeometry(0.68, 0.84, 0.14), this.mats.ghillie, 0, 1.16, -0.32);
        cloak.rotation.x = 0.16;
        body.add(cloak);
        body.add(makeMesh(new THREE.BoxGeometry(0.76, 0.22, 0.44), this.mats.ghillie, 0, 1.48, -0.04));
        for (const [tx, ty, tz] of [
          [-0.14, 1.84, -0.04],
          [0.14, 1.82, 0.02],
          [0, 1.88, -0.1],
        ]) {
          body.add(makeMesh(new THREE.DodecahedronGeometry(0.11, 0), this.mats.ghillie, tx, ty, tz, false, false));
        }
        // Long precision anti-materiel sniper rifle with scope, suppressor & bipod
        const rifle = new THREE.Group();
        rifle.position.set(0.18, 1.14, 0.26);
        rifle.add(makeMesh(new THREE.BoxGeometry(0.09, 0.14, 0.72), this.mats.gunmetal, 0, 0, 0.14));
        rifle.add(makeMesh(new THREE.BoxGeometry(0.07, 0.18, 0.3), this.mats.rubber, 0, -0.02, -0.28));
        rifle.add(makeMesh(new THREE.CylinderGeometry(0.048, 0.048, 0.36, 8).rotateX(Math.PI / 2), this.mats.steelDark, 0, 0.12, 0.14)); // telescopic scope
        rifle.add(makeMesh(new THREE.CylinderGeometry(0.024, 0.028, 0.92, 6).rotateX(Math.PI / 2), this.mats.gunmetal, 0, 0.02, 0.88)); // long barrel
        rifle.add(makeMesh(new THREE.CylinderGeometry(0.042, 0.042, 0.28, 6).rotateX(Math.PI / 2), this.mats.rubber, 0, 0.02, 1.42)); // suppressor
        rifle.add(makeMesh(new THREE.BoxGeometry(0.24, 0.04, 0.05), this.mats.steelDark, 0, -0.09, 0.68, false, false)); // bipod
        body.add(rifle);
        barrel = rifle;
        barrelBaseZ = 0.26;
      } else {
        // Javelin-style AT missile launcher
        const tube = new THREE.Group();
        tube.position.set(0.32, 1.38, 0.12);
        tube.add(makeMesh(new THREE.CylinderGeometry(0.115, 0.115, 1.38, 10).rotateX(Math.PI / 2), this.mats.crateOlive, 0, 0, 0.06));
        tube.add(makeMesh(new THREE.CylinderGeometry(0.15, 0.12, 0.24, 10).rotateX(Math.PI / 2), this.mats.steelDark, 0, 0, 0.72)); // front endcap
        tube.add(makeMesh(new THREE.CylinderGeometry(0.14, 0.11, 0.24, 10).rotateX(Math.PI / 2), this.mats.steelDark, 0, 0, -0.62)); // blast cone
        tube.add(makeMesh(new THREE.BoxGeometry(0.18, 0.22, 0.28), this.mats.gunmetal, -0.16, -0.04, 0.28)); // CLU optic unit
        tube.add(makeMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 8).rotateX(Math.PI / 2), this.mats.amberLight, -0.16, -0.02, 0.43, false, false));
        body.add(tube);
        barrel = tube;
        barrelBaseZ = 0.12;
      }
      body.scale.setScalar(1.08);
    } else if (type === 'buggy') {
      // Realistic JLTV / Armored Humvee
      body.add(makeMesh(this.jltvBody, fm.hull, 0, 0, 0));
      // Flared armored wheel arches & side steps
      body.add(makeMesh(new THREE.BoxGeometry(1.94, 0.24, 0.92), fm.hullDark, 0, 0.82, 0.98));
      body.add(makeMesh(new THREE.BoxGeometry(1.94, 0.24, 0.92), fm.hullDark, 0, 0.82, -0.94));
      body.add(makeMesh(new THREE.BoxGeometry(1.88, 0.12, 1.05), this.mats.steelDark, 0, 0.46, 0.02));
      // Faction identification door stripe
      body.add(makeMesh(new THREE.BoxGeometry(1.76, 0.14, 1.5), fm.primary, 0, 0.98, -0.12));
      // Heavy bull-bar front bumper + grille + winch
      body.add(makeMesh(new THREE.BoxGeometry(1.82, 0.22, 0.26), this.mats.steelDark, 0, 0.56, 1.72));
      body.add(makeMesh(new THREE.BoxGeometry(1.18, 0.36, 0.1), this.mats.gunmetal, 0, 0.84, 1.66));
      body.add(makeMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 8).rotateZ(Math.PI / 2), this.mats.steel, 0, 0.62, 1.84));
      // Headlights & taillights
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.13, 0.08), this.mats.headlight, -0.62, 0.88, 1.66, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.13, 0.08), this.mats.headlight, 0.62, 0.88, 1.66, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), this.mats.taillight, -0.62, 0.86, -1.62, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), this.mats.taillight, 0.62, 0.86, -1.62, false, false));
      // Split armored windshield + side windows
      const ws = makeMesh(new THREE.BoxGeometry(1.32, 0.42, 0.08), this.mats.aviatorGlass, 0, 1.38, 0.49);
      ws.rotation.x = -0.46;
      body.add(ws);
      body.add(makeMesh(new THREE.BoxGeometry(0.08, 0.46, 0.12), fm.hullDark, 0, 1.38, 0.51));
      body.add(makeMesh(new THREE.BoxGeometry(1.76, 0.34, 0.92), this.mats.aviatorGlass, 0, 1.4, -0.28));
      // Rear spare tire & whip antenna
      const spare = makeMesh(this.wheelGeo, this.mats.rubber, -0.32, 1.24, -1.48);
      spare.rotation.y = Math.PI / 2;
      spare.rotation.x = 0.5;
      spare.scale.setScalar(0.8);
      body.add(spare);
      body.add(makeMesh(new THREE.CylinderGeometry(0.02, 0.03, 1.4, 5), this.mats.steel, 0.72, 2.0, -1.25, false, false));
      // 4 deep-tread off-road wheels
      this.addWheel(body, -0.94, 0.45, 0.98);
      this.addWheel(body, 0.94, 0.45, 0.98);
      this.addWheel(body, -0.94, 0.45, -0.94);
      this.addWheel(body, 0.94, 0.45, -0.94);
      // Armored CROWS / Gunner shield turret with M2 .50-cal
      turret = new THREE.Group();
      turret.position.set(0, 1.72, -0.26);
      turret.add(makeMesh(new THREE.CylinderGeometry(0.42, 0.46, 0.22, 12), this.mats.steelDark, 0, 0.08, 0));
      turret.add(makeMesh(new THREE.BoxGeometry(0.72, 0.42, 0.08), fm.hullDark, 0, 0.34, 0.36)); // front gun shield
      turret.add(makeMesh(new THREE.BoxGeometry(0.08, 0.38, 0.44), fm.hullDark, -0.36, 0.32, 0.14));
      turret.add(makeMesh(new THREE.BoxGeometry(0.08, 0.38, 0.44), fm.hullDark, 0.36, 0.32, 0.14));
      const mg = makeMesh(new THREE.CylinderGeometry(0.055, 0.07, 1.35, 8).rotateX(Math.PI / 2), this.mats.gunmetal, 0, 0.42, 0.68);
      turret.add(mg);
      barrel = mg;
      barrelBaseZ = 0.68;
      body.add(turret);
    } else if (type === 'ambulance') {
      // Realistic M997 HMMWV / Unimog Armored Tactical Military Ambulance
      const cabMat = faction === 'player' ? this.mats.oliveDrab : fm.hullDark;
      // Heavy steel chassis rails & wheel arches
      body.add(makeMesh(new THREE.BoxGeometry(1.9, 0.34, 3.85), this.mats.steelDark, 0, 0.56, 0.02));
      body.add(makeMesh(new THREE.BoxGeometry(2.14, 0.2, 0.96), cabMat, 0, 0.88, 1.28));
      body.add(makeMesh(new THREE.BoxGeometry(2.18, 0.22, 1.02), cabMat, 0, 0.88, -1.2));
      // Armored forward hood & cab
      body.add(makeMesh(new THREE.BoxGeometry(1.88, 0.58, 1.18), cabMat, 0, 1.02, 1.38));
      body.add(makeMesh(new THREE.BoxGeometry(1.9, 1.12, 0.82), cabMat, 0, 1.34, 0.68));
      // Faction stripe along cab doors & hood side
      body.add(makeMesh(new THREE.BoxGeometry(1.96, 0.15, 0.86), fm.primary, 0, 1.02, 0.68));
      // Bull-bar front bumper, recessed grille, winch & headlights
      body.add(makeMesh(new THREE.BoxGeometry(2.02, 0.24, 0.26), this.mats.steelDark, 0, 0.62, 2.02));
      body.add(makeMesh(new THREE.BoxGeometry(1.26, 0.38, 0.1), this.mats.gunmetal, 0, 1.0, 1.98));
      body.add(makeMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 8).rotateZ(Math.PI / 2), this.mats.steel, 0, 0.68, 2.14));
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), this.mats.headlight, -0.7, 1.06, 1.99, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), this.mats.headlight, 0.7, 1.06, 1.99, false, false));
      // Split tinted armored windshield & cab side windows
      const ws = makeMesh(new THREE.BoxGeometry(1.56, 0.44, 0.08), this.mats.aviatorGlass, 0, 1.58, 1.07);
      ws.rotation.x = -0.22;
      body.add(ws);
      body.add(makeMesh(new THREE.BoxGeometry(0.08, 0.48, 0.12), cabMat, 0, 1.58, 1.09));
      body.add(makeMesh(new THREE.BoxGeometry(1.94, 0.38, 0.56), this.mats.aviatorGlass, 0, 1.58, 0.68));
      // Extended high-roof crisp white armored medical shelter box
      body.add(makeMesh(new THREE.BoxGeometry(2.18, 1.62, 2.26), this.mats.medicalWhite, 0, 1.56, -0.76));
      body.add(makeMesh(new THREE.BoxGeometry(2.22, 0.32, 2.28), cabMat, 0, 0.9, -0.76)); // armored lower skirt
      body.add(makeMesh(new THREE.BoxGeometry(2.24, 0.1, 2.3), this.mats.medicalRed, 0, 1.12, -0.76)); // crimson medical stripe
      // Crisp international Red Cross emblem panels (left, right, rear doors, AND roof!)
      body.add(makeMesh(new THREE.BoxGeometry(0.05, 1.08, 1.08), this.mats.medicalCrossMat, -1.1, 1.72, -0.76, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.05, 1.08, 1.08), this.mats.medicalCrossMat, 1.1, 1.72, -0.76, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(1.06, 1.06, 0.05), this.mats.medicalCrossMat, 0, 1.68, -1.9, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(1.38, 0.05, 1.38), this.mats.medicalCrossMat, 0, 2.38, -0.76, false, false));
      // Rear double-door vertical seam, chrome handles, fold-down step & taillights
      body.add(makeMesh(new THREE.BoxGeometry(0.04, 1.48, 0.06), this.mats.steelDark, 0, 1.56, -1.91, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.06, 0.18, 0.06), this.mats.chrome, -0.14, 1.42, -1.92, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.06, 0.18, 0.06), this.mats.chrome, 0.14, 1.42, -1.92, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(1.56, 0.12, 0.34), this.mats.steel, 0, 0.62, -2.02));
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), this.mats.taillight, -0.82, 0.92, -1.91, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), this.mats.taillight, 0.82, 0.92, -1.91, false, false));
      // Rooftop HVAC chiller & whip comms antenna
      body.add(makeMesh(new THREE.BoxGeometry(0.95, 0.24, 0.56), this.mats.siloWhite, 0, 2.48, -1.58));
      body.add(makeMesh(new THREE.CylinderGeometry(0.02, 0.03, 1.55, 5), this.mats.steel, 0.96, 2.95, -1.68, false, false));
      // Rooftop flashing red/blue emergency lightbar
      body.add(makeMesh(new THREE.BoxGeometry(1.42, 0.1, 0.26), this.mats.steelDark, 0, 2.4, 0.18));
      body.add(makeMesh(new THREE.BoxGeometry(0.36, 0.18, 0.24), this.mats.medicalWhite, 0, 2.5, 0.18, false, false));
      lightbarL = makeMesh(new THREE.BoxGeometry(0.46, 0.18, 0.24), this.mats.redBeacon, -0.44, 2.5, 0.18, false, false);
      lightbarR = makeMesh(new THREE.BoxGeometry(0.46, 0.18, 0.24), this.mats.blueBeacon, 0.44, 2.5, 0.18, false, false);
      body.add(lightbarL, lightbarR);
      // 4 heavy deep-tread off-road wheels
      this.addWheel(body, -1.06, 0.48, 1.28, 1.08);
      this.addWheel(body, 1.06, 0.48, 1.28, 1.08);
      this.addWheel(body, -1.06, 0.48, -1.2, 1.08);
      this.addWheel(body, 1.06, 0.48, -1.2, 1.08);
    } else if (type === 'ifv') {
      // Realistic 8x8 Stryker/Boxer Armored Infantry Fighting Vehicle
      body.add(makeMesh(this.ifvHull, fm.hull, 0, 0.16, 0));
      // Armored reactive side skirts & faction ID stripe
      body.add(makeMesh(new THREE.BoxGeometry(0.16, 0.56, 3.85), fm.hullDark, -1.16, 0.96, -0.05));
      body.add(makeMesh(new THREE.BoxGeometry(0.16, 0.56, 3.85), fm.hullDark, 1.16, 0.96, -0.05));
      body.add(makeMesh(new THREE.BoxGeometry(0.18, 0.14, 2.85), fm.primary, -1.18, 1.08, -0.05));
      body.add(makeMesh(new THREE.BoxGeometry(0.18, 0.14, 2.85), fm.primary, 1.18, 1.08, -0.05));
      // Driver periscope hatch, headlights & rear troop ramp detail
      body.add(makeMesh(new THREE.BoxGeometry(0.56, 0.16, 0.42), this.mats.steelDark, -0.44, 1.54, 1.15));
      body.add(makeMesh(new THREE.BoxGeometry(0.46, 0.08, 0.08), this.mats.aviatorGlass, -0.44, 1.56, 1.38, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), this.mats.headlight, -0.78, 1.02, 2.08, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), this.mats.headlight, 0.78, 1.02, 2.08, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(1.42, 0.78, 0.12), this.mats.gunmetal, 0, 0.96, -2.06));
      body.add(makeMesh(new THREE.CylinderGeometry(0.02, 0.03, 1.65, 5), this.mats.steel, -0.82, 2.2, -1.68, false, false));
      body.add(makeMesh(new THREE.CylinderGeometry(0.02, 0.03, 1.45, 5), this.mats.steel, 0.82, 2.1, -1.68, false, false));
      // 8 off-road armored wheels (4 per side)
      for (const wz of [-1.42, -0.48, 0.46, 1.4]) {
        this.addWheel(body, -1.1, 0.42, wz, 0.92);
        this.addWheel(body, 1.1, 0.42, wz, 0.92);
      }
      // Unmanned 30mm autocannon turret + side ATGM twin launcher pod
      turret = new THREE.Group();
      turret.position.set(0, 1.54, 0.12);
      turret.add(makeMesh(new THREE.BoxGeometry(1.38, 0.62, 1.56), fm.hull, 0, 0.3, -0.08));
      turret.add(makeMesh(new THREE.BoxGeometry(0.92, 0.08, 1.02), fm.primary, 0, 0.64, -0.1));
      turret.add(makeMesh(new THREE.BoxGeometry(0.36, 0.28, 0.34), this.mats.gunmetal, -0.36, 0.72, 0.26));
      turret.add(makeMesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), fm.accent, -0.36, 0.74, 0.44, false, false));
      // Twin side ATGM pod
      turret.add(makeMesh(new THREE.BoxGeometry(0.42, 0.34, 0.96), fm.hullDark, 0.88, 0.38, -0.02));
      turret.add(makeMesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 6).rotateX(Math.PI / 2), this.mats.amberLight, 0.78, 0.38, 0.48, false, false));
      turret.add(makeMesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 6).rotateX(Math.PI / 2), this.mats.amberLight, 0.98, 0.38, 0.48, false, false));
      const ac = makeMesh(new THREE.CylinderGeometry(0.068, 0.095, 2.25, 8).rotateX(Math.PI / 2), this.mats.gunmetal, 0, 0.32, 1.38);
      turret.add(ac);
      barrel = ac;
      barrelBaseZ = 1.38;
      body.add(turret);
    } else if (type === 'tank' || type === 'heavy_tank') {
      const heavy = type === 'heavy_tank';
      const s = heavy ? 1.24 : 1.0;

      // Tracked armored sponsons with segmented track-link texture
      const trackGeo = new THREE.BoxGeometry(0.74 * s, 0.78 * s, 4.05 * s);
      body.add(makeMesh(trackGeo, this.mats.track, -1.16 * s, 0.4 * s, 0));
      body.add(makeMesh(trackGeo, this.mats.track, 1.16 * s, 0.4 * s, 0));

      // Heavy sloped ballistic side skirts + faction tactical stripe
      const skirtGeo = new THREE.BoxGeometry(0.16 * s, 0.54 * s, 3.85 * s);
      body.add(makeMesh(skirtGeo, fm.hullDark, -1.56 * s, 0.64 * s, 0));
      body.add(makeMesh(skirtGeo, fm.hullDark, 1.56 * s, 0.64 * s, 0));
      body.add(makeMesh(new THREE.BoxGeometry(0.19 * s, 0.12 * s, 2.55 * s), fm.primary, -1.57 * s, 0.76 * s, 0));
      body.add(makeMesh(new THREE.BoxGeometry(0.19 * s, 0.12 * s, 2.55 * s), fm.primary, 1.57 * s, 0.76 * s, 0));

      // 6 realistic road wheels + front idler & rear sprocket per side
      for (const zOff of [-1.58, -0.96, -0.34, 0.28, 0.9, 1.52]) {
        const lw = makeMesh(this.roadWheelGeo, this.mats.steel, -1.16 * s, 0.28 * s, zOff * s, false, false);
        const rw = makeMesh(this.roadWheelGeo, this.mats.steel, 1.16 * s, 0.28 * s, zOff * s, false, false);
        if (s !== 1) {
          lw.scale.setScalar(s);
          rw.scale.setScalar(s);
        }
        body.add(lw, rw);
      }

      // Main sculpted Abrams beveled composite hull
      const hull = makeMesh(this.abramsHull, fm.hull, 0, 0.42 * s, 0);
      if (s !== 1) hull.scale.setScalar(s);
      body.add(hull);

      // Front ERA reactive armor tiles on glacis
      for (const ex of [-0.52, 0, 0.52]) {
        const brick = makeMesh(this.eraBrickGeo, fm.era, ex * s, 0.94 * s, 1.48 * s);
        brick.rotation.x = 0.46;
        if (s !== 1) brick.scale.setScalar(s);
        body.add(brick);
      }

      // Rear louvered engine deck + exhaust grilles + headlights
      body.add(makeMesh(new THREE.BoxGeometry(1.38 * s, 0.14 * s, 0.95 * s), this.mats.gunmetal, 0, 1.32 * s, -1.32 * s));
      body.add(makeMesh(new THREE.BoxGeometry(1.42 * s, 0.34 * s, 0.14 * s), this.mats.steelDark, 0, 0.88 * s, -1.94 * s));
      body.add(makeMesh(new THREE.BoxGeometry(0.24 * s, 0.11 * s, 0.1), this.mats.headlight, -0.78 * s, 0.88 * s, 1.82 * s, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.24 * s, 0.11 * s, 0.1), this.mats.headlight, 0.78 * s, 0.88 * s, 1.82 * s, false, false));

      if (heavy) {
        // Armored front dozer bumper & twin exhaust stacks
        body.add(makeMesh(new THREE.BoxGeometry(3.4 * s, 0.36 * s, 0.24 * s), this.mats.steelDark, 0, 0.42 * s, 2.08 * s));
        body.add(makeMesh(new THREE.CylinderGeometry(0.14 * s, 0.16 * s, 0.88 * s, 8), this.mats.gunmetal, -0.68 * s, 1.56 * s, -1.78 * s));
        body.add(makeMesh(new THREE.CylinderGeometry(0.14 * s, 0.16 * s, 0.88 * s, 8), this.mats.gunmetal, 0.68 * s, 1.56 * s, -1.78 * s));
      }

      // Rotating faceted composite wedge turret
      turret = new THREE.Group();
      turret.position.set(0, 1.24 * s, 0.12 * s);
      const tMesh = makeMesh(this.abramsTurret, fm.hull, 0, 0, -0.14 * s);
      if (s !== 1) tMesh.scale.set(s * 1.12, s, s);
      turret.add(tMesh);

      // Faction rooftop IFF recognition panel
      turret.add(makeMesh(new THREE.BoxGeometry((heavy ? 1.55 : 1.18) * s, 0.1 * s, 1.28 * s), fm.primary, 0, 0.78 * s, -0.18 * s));
      // Rear bustle rack & stowed gear rolls
      turret.add(makeMesh(new THREE.BoxGeometry((heavy ? 1.9 : 1.56) * s, 0.42 * s, 0.48 * s), this.mats.steelDark, 0, 0.48 * s, -1.48 * s));
      turret.add(makeMesh(new THREE.CylinderGeometry(0.16 * s, 0.16 * s, 1.18 * s, 8).rotateZ(Math.PI / 2), this.mats.tarp, 0, 0.74 * s, -1.48 * s));
      // Commander CITV thermal sight + hatches + smoke grenade launchers + twin whip antennas
      turret.add(makeMesh(new THREE.CylinderGeometry(0.26 * s, 0.3 * s, 0.16 * s, 10), this.mats.steelDark, 0.42 * s, 0.84 * s, -0.32 * s));
      turret.add(makeMesh(new THREE.CylinderGeometry(0.22 * s, 0.24 * s, 0.24 * s, 10), this.mats.gunmetal, -0.38 * s, 0.88 * s, 0.18 * s));
      turret.add(makeMesh(new THREE.BoxGeometry(0.22 * s, 0.12 * s, 0.12 * s), fm.accent, -0.38 * s, 0.92 * s, 0.32 * s, false, false));
      // Cheek smoke discharger pods
      for (const sx of [-1, 1]) {
        const pod = makeMesh(new THREE.BoxGeometry(0.18 * s, 0.22 * s, 0.36 * s), this.mats.gunmetal, sx * (heavy ? 1.16 : 0.98) * s, 0.52 * s, 0.35 * s);
        pod.rotation.set(-0.35, sx * 0.28, 0);
        turret.add(pod);
      }
      turret.add(makeMesh(new THREE.CylinderGeometry(0.02, 0.028, 1.65 * s, 5), this.mats.steel, -0.78 * s, 1.52 * s, -1.15 * s, false, false));
      turret.add(makeMesh(new THREE.CylinderGeometry(0.02, 0.028, 1.35 * s, 5), this.mats.steel, 0.78 * s, 1.38 * s, -1.15 * s, false, false));

      // Recoiling main gun barrel(s)
      const barrelGroup = new THREE.Group();
      barrelGroup.position.set(0, 0.38 * s, 0.86 * s);
      if (heavy) {
        barrelGroup.add(makeMesh(new THREE.BoxGeometry(1.38 * s, 0.42 * s, 0.42 * s), this.mats.steelDark, 0, 0, 0.1 * s));
        barrelGroup.add(makeMesh(this.heavyBarrel, this.mats.gunmetal, -0.38 * s, 0, 0));
        barrelGroup.add(makeMesh(this.heavyBarrel, this.mats.gunmetal, 0.38 * s, 0, 0));
        // Heavy ERA turret cheek armor + top quad auxiliary missile pod
        turret.add(makeMesh(new THREE.BoxGeometry(0.28 * s, 0.52 * s, 1.35 * s), fm.era, -1.24 * s, 0.36 * s, 0.05 * s));
        turret.add(makeMesh(new THREE.BoxGeometry(0.28 * s, 0.52 * s, 1.35 * s), fm.era, 1.24 * s, 0.36 * s, 0.05 * s));
        const auxPod = makeMesh(new THREE.BoxGeometry(0.74 * s, 0.42 * s, 0.96 * s), fm.hullDark, 0.72 * s, 1.04 * s, -0.52 * s);
        auxPod.rotation.x = -0.22;
        turret.add(auxPod);
      } else {
        barrelGroup.add(makeMesh(new THREE.BoxGeometry(0.68 * s, 0.4 * s, 0.42 * s), this.mats.steelDark, 0, 0, 0.12 * s));
        barrelGroup.add(makeMesh(this.tankBarrel, this.mats.gunmetal, 0, 0, 0));
      }
      turret.add(barrelGroup);
      barrel = barrelGroup;
      barrelBaseZ = 0.86 * s;
      body.add(turret);
    } else if (type === 'artillery') {
      // Realistic Oshkosh HIMARS 6x6 Armored Rocket Artillery
      body.add(makeMesh(new THREE.BoxGeometry(1.96, 0.5, 4.4), fm.hullDark, 0, 0.72, 0));
      // Armored forward cab with split windshield & grille
      body.add(makeMesh(new THREE.BoxGeometry(2.02, 1.18, 1.56), fm.hull, 0, 1.48, 1.38));
      body.add(makeMesh(new THREE.BoxGeometry(1.72, 0.48, 0.1), this.mats.aviatorGlass, 0, 1.62, 2.16));
      body.add(makeMesh(new THREE.BoxGeometry(0.08, 0.5, 0.12), fm.hullDark, 0, 1.62, 2.18));
      body.add(makeMesh(new THREE.BoxGeometry(1.48, 0.36, 0.12), this.mats.gunmetal, 0, 1.08, 2.18));
      body.add(makeMesh(new THREE.BoxGeometry(2.12, 0.24, 0.28), this.mats.steelDark, 0, 0.74, 2.28)); // heavy bumper
      body.add(makeMesh(new THREE.BoxGeometry(2.12, 0.16, 1.48), fm.primary, 0, 1.18, 1.38));
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), this.mats.headlight, -0.78, 1.08, 2.22, false, false));
      body.add(makeMesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), this.mats.headlight, 0.78, 1.08, 2.22, false, false));
      // Side fuel tanks & snorkel pipe
      body.add(makeMesh(new THREE.CylinderGeometry(0.28, 0.28, 1.05, 10).rotateX(Math.PI / 2), this.mats.steelDark, -1.06, 0.76, 0.05));
      body.add(makeMesh(new THREE.CylinderGeometry(0.28, 0.28, 1.05, 10).rotateX(Math.PI / 2), this.mats.steelDark, 1.06, 0.76, 0.05));
      body.add(makeMesh(new THREE.CylinderGeometry(0.08, 0.08, 1.45, 6), this.mats.rubber, 1.08, 1.56, 0.68));
      // 6 large off-road wheels
      for (const wz of [-1.52, -0.18, 1.42]) {
        this.addWheel(body, -1.08, 0.52, wz, 1.15);
        this.addWheel(body, 1.08, 0.52, wz, 1.15);
      }
      // Rotating turntable & elevating twin-pack 12-tube HIMARS/MLRS pod
      turret = new THREE.Group();
      turret.position.set(0, 1.06, -0.92);
      turret.add(makeMesh(new THREE.CylinderGeometry(0.76, 0.86, 0.34, 12), this.mats.steelDark, 0, 0.14, 0));
      // Hydraulic elevation pistons
      const ramGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.15, 8);
      for (const rx of [-0.55, 0.55]) {
        const ram = makeMesh(ramGeo, this.mats.chrome, rx, 0.68, 0.25);
        ram.rotation.x = 0.22;
        turret.add(ram);
      }
      const pod = new THREE.Group();
      pod.position.set(0, 0.92, -0.16);
      pod.rotation.x = -0.48;
      pod.add(makeMesh(new THREE.BoxGeometry(1.78, 1.08, 2.55), fm.hull, 0, 0, 0));
      pod.add(makeMesh(new THREE.BoxGeometry(1.86, 0.18, 1.9), fm.primary, 0, 0.58, 0));
      pod.add(makeMesh(new THREE.BoxGeometry(1.62, 0.92, 0.12), this.mats.steelDark, 0, 0, 1.24));
      const cellGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.18, 8).rotateX(Math.PI / 2);
      for (const cx of [-0.54, -0.18, 0.18, 0.54]) {
        for (const cy of [-0.22, 0.02, 0.26]) {
          pod.add(makeMesh(cellGeo, this.mats.amberLight, cx, cy, 1.32, false, false));
        }
      }
      turret.add(pod);
      barrel = pod;
      barrelBaseZ = -0.16;
      body.add(turret);
    } else if (type === 'helicopter') {
      // Sculpted AH-64D Apache Longbow Attack Helicopter
      body.add(makeMesh(this.apacheBody, fm.hull, 0, 0, 0));
      // Stepped tandem aviator glass canopy
      const cFront = makeMesh(new THREE.BoxGeometry(0.92, 0.42, 1.05), this.mats.aviatorGlass, 0, 1.05, 1.12);
      cFront.rotation.x = 0.34;
      const cRear = makeMesh(new THREE.BoxGeometry(0.96, 0.52, 0.98), this.mats.aviatorGlass, 0, 1.38, 0.26);
      cRear.rotation.x = 0.18;
      body.add(cFront, cRear);
      // Twin side-mounted turboshaft engine nacelles + IR exhaust shrouds
      const engGeo = new THREE.CylinderGeometry(0.32, 0.36, 2.05, 10).rotateX(Math.PI / 2);
      for (const sx of [-1, 1]) {
        body.add(makeMesh(engGeo, fm.hullDark, sx * 0.78, 1.16, -0.62));
        body.add(makeMesh(new THREE.CylinderGeometry(0.24, 0.28, 0.35, 10).rotateX(Math.PI / 2), this.mats.gunmetal, sx * 0.78, 1.16, 0.44));
        body.add(makeMesh(new THREE.BoxGeometry(0.34, 0.26, 0.55), this.mats.steelDark, sx * 0.82, 1.12, -1.68));
      }
      // Stub wings with faction accent stripes, navigation lights, 2 Hydra rocket pods & 4 Hellfire missiles
      body.add(makeMesh(new THREE.BoxGeometry(3.85, 0.16, 0.88), fm.hull, 0, 0.78, 0.05));
      body.add(makeMesh(new THREE.BoxGeometry(3.92, 0.09, 0.26), fm.primary, 0, 0.86, 0.05));
      body.add(makeMesh(new THREE.SphereGeometry(0.08, 6, 6), this.mats.redBeacon, -1.94, 0.82, 0.15, false, false));
      body.add(makeMesh(new THREE.SphereGeometry(0.08, 6, 6), this.mats.greenBeacon, 1.94, 0.82, 0.15, false, false));
      const podGeo = new THREE.CylinderGeometry(0.23, 0.23, 1.15, 10).rotateX(Math.PI / 2);
      const missileGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.12, 6).rotateX(Math.PI / 2);
      for (const sx of [-1, 1]) {
        body.add(makeMesh(podGeo, this.mats.gunmetal, sx * 1.15, 0.5, 0.18));
        body.add(makeMesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 8).rotateX(Math.PI / 2), this.mats.amberLight, sx * 1.15, 0.5, 0.76, false, false));
        body.add(makeMesh(missileGeo, this.mats.siloWhite, sx * 1.58, 0.52, 0.22));
        body.add(makeMesh(missileGeo, this.mats.siloWhite, sx * 1.78, 0.52, 0.22));
      }
      // Chin TADS/PNVS targeting sensor ball & M230 30mm chain gun
      body.add(makeMesh(new THREE.SphereGeometry(0.24, 10, 8), this.mats.gunmetal, 0, 0.62, 2.48));
      body.add(makeMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.22, 8), this.mats.steelDark, 0, 0.18, 1.38));
      body.add(makeMesh(new THREE.CylinderGeometry(0.04, 0.05, 0.92, 6).rotateX(Math.PI / 2), this.mats.gunmetal, 0, 0.14, 1.88));
      // Wheeled landing struts
      for (const sx of [-1, 1]) {
        const strut = makeMesh(new THREE.BoxGeometry(0.1, 0.52, 0.18), this.mats.steelDark, sx * 0.78, 0.16, 0.68);
        strut.rotation.z = sx * 0.35;
        body.add(strut);
        this.addWheel(body, sx * 0.92, -0.06, 0.68, 0.52);
      }
      // Tapered tail boom, vertical fin, stabilator & radar warning pod
      const boom = makeMesh(new THREE.CylinderGeometry(0.16, 0.34, 3.65, 6).rotateX(Math.PI / 2), fm.hullDark, 0, 0.96, -3.55);
      body.add(boom);
      const fin = makeMesh(new THREE.BoxGeometry(0.14, 1.38, 0.78), fm.primary, 0, 1.48, -5.22);
      fin.rotation.x = -0.22;
      body.add(fin);
      body.add(makeMesh(new THREE.BoxGeometry(1.78, 0.1, 0.44), fm.hull, 0, 1.02, -4.95));
      // Main 4-blade swept rotor + Longbow millimeter-wave radar dome
      rotor = new THREE.Group();
      rotor.position.set(0, 1.98, -0.18);
      rotor.add(makeMesh(new THREE.CylinderGeometry(0.2, 0.24, 0.52, 10), this.mats.gunmetal, 0, -0.12, 0));
      rotor.add(makeMesh(new THREE.BoxGeometry(7.6, 0.045, 0.28), this.mats.rubber, 0, 0.12, 0, false, false));
      rotor.add(makeMesh(new THREE.BoxGeometry(0.28, 0.045, 7.6), this.mats.rubber, 0, 0.12, 0, false, false));
      // Iconic Longbow cheese-wheel radar dome atop rotor mast
      rotor.add(makeMesh(new THREE.CylinderGeometry(0.62, 0.56, 0.36, 14), fm.hullDark, 0, 0.36, 0));
      rotor.add(makeMesh(new THREE.CylinderGeometry(0.58, 0.62, 0.08, 14), fm.primary, 0, 0.56, 0));
      body.add(rotor);
      // 4-blade scissored tail rotor
      tailRotor = new THREE.Group();
      tailRotor.position.set(0.2, 1.84, -5.32);
      tailRotor.add(makeMesh(new THREE.BoxGeometry(0.05, 1.52, 0.14), this.mats.rubber, 0, 0, 0, false, false));
      const b2 = makeMesh(new THREE.BoxGeometry(0.05, 1.52, 0.14), this.mats.rubber, 0.04, 0, 0, false, false);
      b2.rotation.x = 1.05;
      tailRotor.add(b2);
      body.add(tailRotor);
    }

    return {
      root,
      body,
      turret,
      barrel,
      barrelBaseZ,
      rotor,
      tailRotor,
      leftLeg,
      rightLeg,
      carryCrate,
      lightbarL,
      lightbarR,
      selectRing,
      shadow,
      hitProxy,
    };
  }

  createBuilding(type: BuildingType, faction: Faction, entityId: number, asGhost = false): BuildingRig {
    const def = BUILDINGS[type];
    const fm = this.mats.faction[faction];
    const root = new THREE.Group();
    const structure = new THREE.Group();
    root.add(structure);

    const fp = def.footprint;
    const shadow = makeContactShadow(fp * 1.2, this.mats.contactShadow);
    const selectRing = makeSelectionRing(fp * 1.15, fm.selectRing);
    if (!asGhost) root.add(shadow, selectRing);

    const scaffold = new THREE.Group();
    if (!asGhost) {
      const pillarGeo = new THREE.BoxGeometry(0.22, 4.0, 0.22);
      const beamGeo = new THREE.BoxGeometry(fp * 1.68, 0.16, 0.16);
      const d = fp * 0.82;
      for (const [px, pz] of [
        [-d, -d],
        [d, -d],
        [-d, d],
        [d, d],
      ]) {
        scaffold.add(makeMesh(pillarGeo, this.mats.scaffold, px, 2.0, pz, false, false));
      }
      scaffold.add(makeMesh(beamGeo, this.mats.scaffold, 0, 3.65, -d, false, false));
      scaffold.add(makeMesh(beamGeo, this.mats.scaffold, 0, 3.65, d, false, false));
      const b1 = makeMesh(beamGeo, this.mats.scaffold, -d, 3.65, 0, false, false);
      b1.rotation.y = Math.PI / 2;
      const b2 = makeMesh(beamGeo, this.mats.scaffold, d, 3.65, 0, false, false);
      b2.rotation.y = Math.PI / 2;
      scaffold.add(b1, b2);
      scaffold.visible = false;
      root.add(scaffold);
    }

    const padSize = fp * 1.72;
    const pad = makeMesh(new THREE.BoxGeometry(padSize, 0.3, padSize), this.mats.concrete, 0, 0.15, 0, true, true);
    structure.add(pad);

    let turret: THREE.Object3D | undefined;
    let radar: THREE.Object3D | undefined;
    let flag: THREE.Object3D | undefined;
    let beacon: THREE.Object3D | undefined;

    if (type === 'hq') {
      // Fortified Modern Command Citadel
      structure.add(makeMesh(new THREE.BoxGeometry(7.2, 2.0, 6.4), this.mats.facadeDark, 0, 1.3, -0.1));
      structure.add(makeMesh(new THREE.BoxGeometry(5.5, 1.85, 4.7), this.mats.facadeLight, -0.2, 3.22, -0.25));
      structure.add(makeMesh(new THREE.BoxGeometry(3.4, 0.95, 2.9), this.mats.facadeDark, -0.3, 4.62, -0.45));
      // Panoramic command bridge glass with vertical mullions
      structure.add(makeMesh(new THREE.BoxGeometry(4.7, 0.72, 0.16), this.mats.aviatorGlass, -0.2, 3.4, 2.12));
      structure.add(makeMesh(new THREE.BoxGeometry(0.16, 0.72, 3.6), this.mats.aviatorGlass, 2.56, 3.4, -0.25));
      for (const mx of [-1.8, -0.6, 0.6, 1.8]) {
        structure.add(makeMesh(new THREE.BoxGeometry(0.08, 0.76, 0.2), this.mats.steelDark, mx - 0.2, 3.4, 2.14, false, false));
      }
      // Faction architectural accent stripes
      structure.add(makeMesh(new THREE.BoxGeometry(7.4, 0.26, 6.6), fm.primary, 0, 2.34, -0.1));
      structure.add(makeMesh(new THREE.BoxGeometry(5.7, 0.2, 4.9), fm.primary, -0.2, 4.18, -0.25));
      // Armored blast-door bunker & hazard apron
      structure.add(makeMesh(new THREE.BoxGeometry(2.7, 1.45, 1.4), this.mats.steelDark, 0.15, 1.02, 3.18));
      structure.add(makeMesh(new THREE.BoxGeometry(2.0, 1.15, 0.16), this.mats.gunmetal, 0.15, 0.92, 3.88));
      structure.add(makeMesh(new THREE.BoxGeometry(2.9, 0.1, 0.45), this.mats.hazard, 0.15, 0.34, 4.02));
      // Jersey perimeter barriers flanking entrance
      structure.add(makeMesh(this.jerseyBarrier, this.mats.concrete, -2.55, 0.3, 3.75));
      structure.add(makeMesh(this.jerseyBarrier, this.mats.concrete, 2.75, 0.3, 3.75));
      // Angled ballistic corner buttresses
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          structure.add(makeMesh(new THREE.BoxGeometry(0.85, 2.25, 0.85), this.mats.concreteDark, sx * 3.55, 1.42, sz * 2.95 - 0.1));
        }
      }
      // Rooftop HVAC & solar array
      structure.add(makeMesh(new THREE.BoxGeometry(1.2, 0.48, 0.85), this.mats.steel, 1.65, 4.44, -1.25));
      const sp = makeMesh(new THREE.BoxGeometry(1.6, 0.08, 1.1), this.mats.solar, -0.2, 5.22, -0.45);
      sp.rotation.x = 0.2;
      structure.add(sp);
      // Rotating radar dish & tall lattice spire with aviation beacon
      structure.add(makeMesh(new THREE.CylinderGeometry(0.18, 0.34, 1.9, 8), this.mats.steel, -1.85, 5.1, -1.25));
      radar = new THREE.Group();
      radar.position.set(-1.85, 6.08, -1.25);
      radar.add(makeMesh(this.radarDish, this.mats.siloWhite, 0, 0.12, 0.22));
      radar.add(makeMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.78, 6), this.mats.amberLight, 0, 0.38, 0.64));
      structure.add(radar);
      structure.add(makeMesh(new THREE.CylinderGeometry(0.05, 0.18, 3.6, 4), this.mats.steelDark, 1.1, 6.85, -1.25, false, false));
      structure.add(makeMesh(new THREE.SphereGeometry(0.14, 8, 8), this.mats.redBeacon, 1.1, 8.72, -1.25, false, false));
      // Faction flagpole
      structure.add(makeMesh(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 6), this.mats.chrome, 2.05, 5.8, 1.25, false, false));
      const flagGeo = new THREE.PlaneGeometry(1.7, 0.96, 4, 1);
      flagGeo.translate(0.85, 0, 0);
      flag = makeMesh(flagGeo, fm.flag, 2.05, 6.9, 1.25, false, false);
      structure.add(flag);
    } else if (type === 'housing') {
      // Sleek Modern Modular Barracks Block
      structure.add(makeMesh(new THREE.BoxGeometry(3.95, 1.45, 3.2), this.mats.facadeLight, 0, 1.02, 0));
      structure.add(makeMesh(new THREE.BoxGeometry(3.35, 1.35, 2.7), this.mats.facadeDark, 0.22, 2.42, -0.08));
      structure.add(makeMesh(new THREE.BoxGeometry(4.08, 0.18, 3.32), fm.primary, 0, 1.76, 0));
      // External stairwell core & balconies
      structure.add(makeMesh(new THREE.BoxGeometry(0.72, 2.85, 1.25), this.mats.concreteDark, -1.92, 1.72, 0.1));
      structure.add(makeMesh(new THREE.BoxGeometry(2.6, 0.12, 0.42), this.mats.steel, 0.25, 1.82, 1.52));
      for (const wx of [-1.05, 0, 1.05]) {
        structure.add(makeMesh(new THREE.BoxGeometry(0.64, 0.5, 0.1), this.mats.glass, wx, 1.08, 1.62, false, false));
      }
      structure.add(makeMesh(new THREE.BoxGeometry(2.3, 0.48, 0.1), this.mats.glass, 0.22, 2.48, 1.28, false, false));
      const sp = makeMesh(new THREE.BoxGeometry(1.75, 0.08, 1.15), this.mats.solar, -0.2, 3.28, -0.15);
      sp.rotation.x = 0.22;
      structure.add(sp);
      structure.add(makeMesh(new THREE.BoxGeometry(0.68, 0.44, 0.58), this.mats.steel, 1.15, 3.32, -0.35));
    } else if (type === 'power') {
      // Twin Hyperbolic Cooling Tower Power Station
      const t1 = makeMesh(this.coolingTower, this.mats.facadeLight, -1.32, 0.3, -0.62);
      const t2 = makeMesh(this.coolingTower, this.mats.facadeLight, 1.32, 0.3, -0.62);
      t2.scale.setScalar(0.84);
      structure.add(t1, t2);
      // Dark throat rims & faction bands
      structure.add(makeMesh(new THREE.CylinderGeometry(1.06, 1.06, 0.12, 18), this.mats.rubber, -1.32, 4.78, -0.62, false, false));
      structure.add(makeMesh(new THREE.CylinderGeometry(0.89, 0.89, 0.12, 18), this.mats.rubber, 1.32, 4.06, -0.62, false, false));
      structure.add(makeMesh(new THREE.CylinderGeometry(1.02, 1.06, 0.36, 18), fm.primary, -1.32, 3.45, -0.62));
      structure.add(makeMesh(new THREE.CylinderGeometry(0.86, 0.9, 0.32, 18), fm.primary, 1.32, 3.0, -0.62));
      // Corrugated turbine hall + substation transformers
      structure.add(makeMesh(new THREE.BoxGeometry(4.4, 1.55, 1.95), this.mats.corrugated, 0, 1.08, 1.48));
      structure.add(makeMesh(new THREE.BoxGeometry(1.9, 0.14, 0.35), this.mats.steelDark, 0.9, 1.92, 1.48));
      for (const cx of [-1.55, -0.95, -0.35]) {
        structure.add(makeMesh(new THREE.CylinderGeometry(0.24, 0.24, 1.1, 10), this.mats.copper, cx, 0.95, 2.62));
        structure.add(makeMesh(new THREE.CylinderGeometry(0.08, 0.12, 0.42, 8), this.mats.siloWhite, cx, 1.65, 2.62));
      }
      structure.add(makeMesh(new THREE.BoxGeometry(4.5, 0.12, 0.38), this.mats.hazard, 0, 0.34, 2.65));
    } else if (type === 'farm') {
      // Sunlit Dawn of Man / AoE Golden Wheat Field + Hydroponic Glasshouse Dome
      // Left: furrowed soil bed with dense golden wheat rows & wooden fence posts
      structure.add(makeMesh(new THREE.BoxGeometry(2.35, 0.2, 4.3), this.mats.soilDark, -1.22, 0.38, 0.15));
      for (const wx of [-2.0, -1.61, -1.22, -0.83, -0.44]) {
        structure.add(makeMesh(new THREE.BoxGeometry(0.28, 0.56, 3.95), this.mats.wheatGold, wx, 0.72, 0.15));
      }
      for (const [fx, fz] of [
        [-2.42, -1.95],
        [-2.42, 0.15],
        [-2.42, 2.25],
        [-0.02, 2.25],
        [-1.22, 2.25],
      ]) {
        structure.add(makeMesh(new THREE.CylinderGeometry(0.06, 0.07, 0.78, 5), this.mats.timberBark, fx, 0.66, fz, false, false));
      }
      structure.add(makeMesh(new THREE.BoxGeometry(0.06, 0.08, 4.25), this.mats.timberBark, -2.42, 0.84, 0.15, false, false));
      // Right: rib-framed hydroponic glasshouse dome
      const gx = 1.32;
      structure.add(makeMesh(new THREE.BoxGeometry(1.5, 0.42, 3.75), this.mats.cropGreen, gx, 0.56, 0.1));
      structure.add(makeMesh(new THREE.BoxGeometry(2.08, 0.42, 4.08), this.mats.facadeLight, gx, 0.5, 0.1));
      const arch = new THREE.CylinderGeometry(1.04, 1.04, 4.02, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2);
      const dome = makeMesh(arch, this.mats.greenhouse, gx, 0.68, 0.1, false, false);
      dome.renderOrder = 3;
      structure.add(dome);
      for (const rz of [-1.6, -0.5, 0.6, 1.7]) {
        structure.add(makeMesh(new THREE.TorusGeometry(1.06, 0.045, 6, 14, Math.PI), this.mats.steelDark, gx, 0.68, rz, false, false));
      }
      // Back grain silo & stacked golden hay bale
      structure.add(makeMesh(new THREE.CylinderGeometry(0.72, 0.72, 2.45, 14), this.mats.siloWhite, 0, 1.52, -2.18));
      structure.add(makeMesh(new THREE.ConeGeometry(0.78, 0.65, 14), this.mats.steel, 0, 3.04, -2.18));
      structure.add(makeMesh(new THREE.CylinderGeometry(0.76, 0.76, 0.24, 14), fm.primary, 0, 2.18, -2.18));
      structure.add(makeMesh(new THREE.CylinderGeometry(0.38, 0.38, 0.62, 10).rotateZ(Math.PI / 2), this.mats.wheatGold, -1.65, 0.62, -2.28));
    } else if (type === 'silo') {
      // Twin Galvanized Grain Silos + Brick Supply Barn + Hay Bales & Sacks
      for (const [sx, sz, h] of [
        [-1.65, -1.05, 4.3],
        [-1.65, 1.35, 3.7],
      ]) {
        structure.add(makeMesh(new THREE.CylinderGeometry(1.12, 1.16, h, 16), this.mats.siloWhite, sx, 0.3 + h / 2, sz));
        structure.add(makeMesh(new THREE.ConeGeometry(1.2, 0.92, 16), this.mats.steel, sx, 0.3 + h + 0.44, sz));
        structure.add(makeMesh(new THREE.CylinderGeometry(1.18, 1.18, 0.26, 16), fm.primary, sx, 0.3 + h * 0.74, sz));
      }
      // Elevated steel catwalk linking the twin silos
      structure.add(makeMesh(new THREE.BoxGeometry(0.62, 0.14, 2.5), this.mats.steelDark, -1.65, 3.85, 0.15));
      // Warm brick supply barn with pitched timber gable roof
      structure.add(makeMesh(new THREE.BoxGeometry(2.95, 1.85, 3.45), this.mats.brickWarm, 1.32, 1.22, -0.55));
      const barnRoof = makeMesh(new THREE.ConeGeometry(2.65, 1.15, 4), this.mats.timberBark, 1.32, 2.72, -0.55);
      barnRoof.rotation.y = Math.PI / 4;
      barnRoof.scale.set(0.88, 1, 1.04);
      structure.add(barnRoof);
      structure.add(makeMesh(new THREE.BoxGeometry(3.05, 0.2, 3.55), fm.primary, 1.32, 2.02, -0.55));
      structure.add(makeMesh(new THREE.BoxGeometry(1.45, 1.35, 0.18), this.mats.woodPallet, 1.32, 0.98, 1.2));
      // Diagonal auger chute from barn to rear silo
      const auger = makeMesh(new THREE.CylinderGeometry(0.14, 0.14, 3.1, 8), this.mats.steel, -0.15, 3.15, -0.95);
      auger.rotation.z = 0.82;
      structure.add(auger);
      // Stacked golden hay bales, burlap grain sacks & crates in front yard
      structure.add(makeMesh(new THREE.CylinderGeometry(0.42, 0.42, 0.78, 10).rotateZ(Math.PI / 2), this.mats.wheatGold, 0.55, 0.72, 2.15));
      structure.add(makeMesh(new THREE.CylinderGeometry(0.42, 0.42, 0.78, 10).rotateZ(Math.PI / 2), this.mats.wheatGold, 1.48, 0.72, 2.15));
      structure.add(makeMesh(new THREE.CylinderGeometry(0.4, 0.4, 0.74, 10).rotateZ(Math.PI / 2), this.mats.wheatGold, 1.02, 1.32, 2.15));
      structure.add(makeMesh(new THREE.BoxGeometry(0.68, 0.48, 0.56), this.mats.burlap, 2.28, 0.54, 1.88));
      structure.add(makeMesh(new THREE.BoxGeometry(0.58, 0.44, 0.52), this.mats.crateTan, 2.25, 0.52, 2.52));
    } else if (type === 'hospital') {
      // Modern Military Field Hospital with Ambulance Bay & Triage Tent
      // Main 2-story crisp white wing
      structure.add(makeMesh(new THREE.BoxGeometry(5.1, 3.15, 3.95), this.mats.medicalWhite, -0.68, 1.88, -0.68));
      structure.add(makeMesh(new THREE.BoxGeometry(5.26, 0.28, 4.1), this.mats.medicalTeal, -0.68, 2.15, -0.68));
      structure.add(makeMesh(new THREE.BoxGeometry(5.26, 0.2, 4.1), fm.primary, -0.68, 3.38, -0.68));
      // East clinical wing
      structure.add(makeMesh(new THREE.BoxGeometry(2.15, 1.95, 3.05), this.mats.medicalWhite, 2.38, 1.28, 0.35));
      structure.add(makeMesh(new THREE.BoxGeometry(2.26, 0.2, 3.16), this.mats.medicalTeal, 2.38, 2.12, 0.35));
      // Reflective tinted hospital windows
      for (const wx of [-2.15, -0.95, 0.25, 1.25]) {
        structure.add(makeMesh(new THREE.BoxGeometry(0.76, 0.58, 0.1), this.mats.glass, wx, 2.75, 1.32, false, false));
      }
      structure.add(makeMesh(new THREE.BoxGeometry(0.1, 0.58, 2.1), this.mats.glass, 3.46, 1.35, 0.35, false, false));
      // Large iconic rooftop Red Cross emblem pad
      structure.add(makeMesh(new THREE.BoxGeometry(3.15, 0.08, 3.15), this.mats.medicalCrossMat, -0.68, 3.5, -0.68, false, true));
      // Wide recessed ambulance arrival bay & canopy overhang
      structure.add(makeMesh(new THREE.BoxGeometry(3.1, 1.72, 0.28), this.mats.rubber, -0.68, 1.16, 1.26));
      structure.add(makeMesh(new THREE.BoxGeometry(3.75, 0.26, 1.95), this.mats.medicalWhite, -0.68, 2.08, 2.15));
      structure.add(makeMesh(new THREE.BoxGeometry(3.85, 0.14, 2.02), this.mats.medicalRed, -0.68, 2.24, 2.15));
      structure.add(makeMesh(new THREE.BoxGeometry(0.72, 0.72, 0.06), this.mats.medicalCrossMat, -0.68, 2.66, 3.15, false, false));
      for (const cx of [-2.35, 0.98]) {
        structure.add(makeMesh(new THREE.CylinderGeometry(0.14, 0.16, 1.82, 8), this.mats.medicalWhite, cx, 1.2, 2.95));
      }
      structure.add(makeMesh(new THREE.BoxGeometry(3.2, 0.1, 0.65), this.mats.hazard, -0.68, 0.34, 3.05));
      // Side olive-drab curved field triage tent
      const tent = makeMesh(new THREE.CylinderGeometry(1.15, 1.15, 2.35, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), this.mats.oliveDrab, 2.45, 0.32, -2.18);
      tent.scale.set(1, 0.9, 1);
      structure.add(tent);
      structure.add(makeMesh(new THREE.BoxGeometry(0.65, 0.05, 0.65), this.mats.medicalCrossMat, 2.45, 1.38, -2.18, false, false));
      // Rooftop HVAC & glowing beacon + flagpole
      structure.add(makeMesh(new THREE.BoxGeometry(1.15, 0.44, 0.8), this.mats.steel, 2.38, 2.48, 0.35));
      beacon = makeMesh(new THREE.SphereGeometry(0.22, 8, 8), this.mats.greenBeacon, 1.55, 3.72, 0.85, false, false);
      structure.add(beacon);
      structure.add(makeMesh(new THREE.CylinderGeometry(0.05, 0.08, 2.9, 6), this.mats.chrome, -2.95, 4.9, 0.95, false, false));
      const hFlagGeo = new THREE.PlaneGeometry(1.3, 0.76);
      hFlagGeo.translate(0.65, 0, 0);
      flag = makeMesh(hFlagGeo, fm.flag, -2.95, 5.88, 0.95, false, false);
      structure.add(flag);
    } else if (type === 'barracks') {
      // Modern Corrugated Quonset/Steel Deployment Barracks
      structure.add(makeMesh(new THREE.BoxGeometry(5.5, 2.0, 4.0), this.mats.corrugatedKhaki, 0, 1.3, -0.35));
      const roof = makeMesh(new THREE.CylinderGeometry(2.15, 2.15, 5.55, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), this.mats.corrugated, 0, 2.25, -0.35);
      roof.scale.set(1, 0.52, 0.98);
      structure.add(roof);
      structure.add(makeMesh(new THREE.BoxGeometry(5.65, 0.3, 4.12), fm.primary, 0, 1.98, -0.35));
      // Twin blast doors + awning + hazard line
      structure.add(makeMesh(new THREE.BoxGeometry(1.6, 1.6, 0.22), this.mats.gunmetal, -1.25, 1.1, 1.68));
      structure.add(makeMesh(new THREE.BoxGeometry(1.6, 1.6, 0.22), this.mats.gunmetal, 1.25, 1.1, 1.68));
      structure.add(makeMesh(new THREE.BoxGeometry(4.6, 0.14, 0.65), this.mats.steelDark, 0, 2.02, 1.98));
      structure.add(makeMesh(new THREE.BoxGeometry(4.2, 0.1, 0.42), this.mats.hazard, 0, 0.34, 2.12));
      // Jersey barriers & stacked crates
      structure.add(makeMesh(this.jerseyBarrier, this.mats.sandbag, -1.9, 0.3, 2.75));
      structure.add(makeMesh(new THREE.BoxGeometry(0.75, 0.58, 0.68), this.mats.crateOlive, 2.15, 0.58, 2.55));
      structure.add(makeMesh(new THREE.CylinderGeometry(0.05, 0.08, 2.8, 6), this.mats.steel, 2.35, 3.8, -1.65));
      const flagGeo = new THREE.PlaneGeometry(1.25, 0.72);
      flagGeo.translate(0.62, 0, 0);
      flag = makeMesh(flagGeo, fm.flag, 2.35, 4.75, -1.65, false, false);
      structure.add(flag);
    } else if (type === 'factory') {
      // Heavy-Armor Assembly Hangar with Overhead Gantry Crane
      structure.add(makeMesh(new THREE.BoxGeometry(6.8, 3.0, 5.4), this.mats.corrugated, 0, 1.8, -0.45));
      structure.add(makeMesh(new THREE.BoxGeometry(7.0, 0.32, 5.6), fm.primary, 0, 3.08, -0.45));
      // Clerestory roof monitor with skylight windows
      structure.add(makeMesh(new THREE.BoxGeometry(5.9, 0.9, 2.2), this.mats.facadeDark, 0, 3.72, -0.85));
      structure.add(makeMesh(new THREE.BoxGeometry(5.4, 0.48, 0.12), this.mats.glass, 0, 3.72, 0.28));
      // Recessed dark vehicle exit bay + interior overhead yellow gantry bridge
      structure.add(makeMesh(new THREE.BoxGeometry(3.8, 2.45, 0.4), this.mats.rubber, 0, 1.52, 2.22));
      structure.add(makeMesh(new THREE.BoxGeometry(4.2, 0.28, 0.65), this.mats.scaffold, 0, 2.72, 2.42));
      structure.add(makeMesh(new THREE.BoxGeometry(0.32, 2.55, 0.42), this.mats.scaffold, -2.05, 1.55, 2.42));
      structure.add(makeMesh(new THREE.BoxGeometry(0.32, 2.55, 0.42), this.mats.scaffold, 2.05, 1.55, 2.42));
      structure.add(makeMesh(new THREE.BoxGeometry(4.0, 0.12, 1.25), this.mats.hazard, 0, 0.34, 2.88));
      // Twin tall exhaust stacks + catwalk collar
      structure.add(makeMesh(new THREE.CylinderGeometry(0.34, 0.44, 5.0, 12), this.mats.gunmetal, -2.65, 2.8, -2.45));
      structure.add(makeMesh(new THREE.CylinderGeometry(0.34, 0.44, 5.0, 12), this.mats.gunmetal, -1.72, 2.8, -2.45));
      structure.add(makeMesh(new THREE.BoxGeometry(1.85, 0.16, 0.95), this.mats.steel, -2.18, 4.15, -2.45));
      // Side storage fuel drum
      structure.add(makeMesh(new THREE.CylinderGeometry(0.55, 0.55, 2.1, 12).rotateX(Math.PI / 2), this.mats.siloWhite, 2.95, 1.0, 0.2));
      beacon = makeMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.38, 8), this.mats.amberLight, 0, 4.38, -0.85);
      structure.add(beacon);
    } else if (type === 'refinery') {
      // Industrial Petrochemical Refinery
      for (const tz of [-1.15, 1.4]) {
        structure.add(makeMesh(new THREE.CylinderGeometry(1.26, 1.26, 2.35, 16), this.mats.siloWhite, -1.8, 1.48, tz));
        structure.add(makeMesh(new THREE.SphereGeometry(1.26, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.35), this.mats.siloWhite, -1.8, 2.08, tz));
        structure.add(makeMesh(new THREE.CylinderGeometry(1.3, 1.3, 0.28, 16), fm.primary, -1.8, 2.1, tz));
      }
      // Tall multi-tiered distillation column + catwalk rings
      structure.add(makeMesh(new THREE.CylinderGeometry(0.62, 0.82, 5.1, 14), this.mats.steel, 1.15, 2.85, -0.85));
      for (const ry of [2.4, 3.8, 4.9]) {
        structure.add(makeMesh(new THREE.TorusGeometry(0.84, 0.06, 6, 14).rotateX(Math.PI / 2), this.mats.steelDark, 1.15, ry, -0.85));
      }
      // Connecting manifold pipes
      structure.add(makeMesh(new THREE.CylinderGeometry(0.18, 0.18, 3.1, 8).rotateZ(Math.PI / 2), this.mats.gunmetal, -0.3, 2.25, -0.95));
      structure.add(makeMesh(new THREE.CylinderGeometry(0.14, 0.14, 2.8, 8).rotateZ(Math.PI / 2), this.mats.gunmetal, -0.3, 1.75, 1.15));
      structure.add(makeMesh(new THREE.BoxGeometry(2.5, 1.45, 2.0), this.mats.facadeDark, 1.38, 1.02, 1.48));
      // Elevated flare boom with glowing flame
      structure.add(makeMesh(new THREE.CylinderGeometry(0.1, 0.2, 5.8, 8), this.mats.steelDark, 2.65, 3.18, -2.05));
      structure.add(makeMesh(new THREE.ConeGeometry(0.32, 0.88, 8), this.mats.ember, 2.65, 6.42, -2.05, false, false));
    } else if (type === 'lab') {
      // Aerospace Research & Tech Pavilion
      structure.add(makeMesh(new THREE.BoxGeometry(5.5, 1.75, 5.0), this.mats.facadeLight, 0, 1.18, 0));
      structure.add(makeMesh(new THREE.BoxGeometry(5.65, 0.24, 5.15), fm.primary, 0, 2.08, 0));
      structure.add(makeMesh(new THREE.BoxGeometry(4.7, 1.05, 0.16), this.mats.aviatorGlass, 0, 1.2, 2.52));
      // Geodesic-style faceted white dome
      structure.add(makeMesh(new THREE.IcosahedronGeometry(1.85, 1), this.mats.siloWhite, -0.45, 2.15, -0.2));
      structure.add(makeMesh(new THREE.BoxGeometry(0.55, 1.35, 2.0), this.mats.aviatorGlass, -0.45, 3.05, -0.2));
      radar = new THREE.Group();
      radar.position.set(1.85, 3.05, -1.1);
      radar.add(makeMesh(this.radarDish, this.mats.chrome, 0, 0.12, 0.22));
      structure.add(radar);
      structure.add(makeMesh(new THREE.CylinderGeometry(0.22, 0.32, 0.95, 8), this.mats.steel, 1.85, 2.55, -1.1));
    } else if (type === 'radar') {
      // Strategic Communications & Phased-Array Radar Center
      structure.add(makeMesh(new THREE.CylinderGeometry(2.55, 2.85, 1.55, 8), this.mats.facadeDark, 0, 1.08, 0));
      structure.add(makeMesh(new THREE.CylinderGeometry(2.68, 2.74, 0.24, 8), fm.primary, 0, 1.88, 0));
      structure.add(makeMesh(new THREE.BoxGeometry(2.6, 0.56, 0.16), this.mats.aviatorGlass, 0, 1.15, 2.55));
      // Geodesic white radome sphere on pedestal
      structure.add(makeMesh(new THREE.CylinderGeometry(1.05, 1.25, 0.85, 12), this.mats.concreteDark, -1.08, 2.22, 0.25));
      structure.add(makeMesh(new THREE.IcosahedronGeometry(1.42, 1), this.mats.siloWhite, -1.08, 3.38, 0.25));
      // Tall rotating phased-array radar tower
      structure.add(makeMesh(new THREE.CylinderGeometry(0.24, 0.42, 3.1, 6), this.mats.steel, 1.18, 3.4, -0.78));
      radar = new THREE.Group();
      radar.position.set(1.18, 5.05, -0.78);
      radar.add(makeMesh(this.radarDish, this.mats.chrome, 0, 0.1, 0.22));
      radar.add(makeMesh(new THREE.BoxGeometry(2.85, 0.44, 0.18), this.mats.siloWhite, 0, 0.35, -0.18));
      radar.add(makeMesh(new THREE.BoxGeometry(2.45, 0.12, 0.22), fm.accent, 0, 0.35, -0.06, false, false));
      structure.add(radar);
      beacon = makeMesh(new THREE.SphereGeometry(0.18, 8, 8), this.mats.redBeacon, 1.18, 5.95, -0.78, false, false);
      structure.add(beacon);
    } else if (type === 'airfield') {
      // Tactical Helicopter Airfield
      pad.material = this.mats.helipad;
      // Sleek flared ATC control tower
      structure.add(makeMesh(new THREE.CylinderGeometry(0.85, 1.25, 3.4, 8), this.mats.facadeDark, -2.75, 2.0, -2.65));
      structure.add(makeMesh(new THREE.CylinderGeometry(1.62, 1.18, 1.18, 10), this.mats.aviatorGlass, -2.75, 4.25, -2.65));
      structure.add(makeMesh(new THREE.CylinderGeometry(1.74, 1.74, 0.22, 10), fm.primary, -2.75, 4.92, -2.65));
      structure.add(makeMesh(new THREE.SphereGeometry(0.12, 6, 6), this.mats.redBeacon, -2.75, 6.0, -2.65, false, false));
      radar = new THREE.Group();
      radar.position.set(-2.75, 5.45, -2.65);
      radar.add(makeMesh(new THREE.BoxGeometry(1.85, 0.3, 0.24), this.mats.siloWhite, 0, 0, 0));
      structure.add(radar);
      // Twin horizontal cylindrical aviation fuel tanks on cradles
      for (const fz of [-2.95, -1.75]) {
        structure.add(makeMesh(new THREE.CylinderGeometry(0.56, 0.56, 2.45, 12).rotateZ(Math.PI / 2), this.mats.siloWhite, 2.15, 0.98, fz));
        structure.add(makeMesh(new THREE.BoxGeometry(0.24, 0.72, 0.95), this.mats.steelDark, 1.45, 0.62, fz));
        structure.add(makeMesh(new THREE.BoxGeometry(0.24, 0.72, 0.95), this.mats.steelDark, 2.85, 0.62, fz));
      }
      // Corner perimeter amber/green landing lights
      for (const [lx, lz] of [
        [-3.45, 3.45],
        [3.45, 3.45],
        [3.45, 0.4],
      ]) {
        structure.add(makeMesh(new THREE.SphereGeometry(0.16, 6, 6), this.mats.greenBeacon, lx, 0.46, lz, false, false));
      }
      beacon = makeMesh(new THREE.SphereGeometry(0.18, 8, 8), this.mats.amberLight, -3.45, 0.46, 0.4, false, false);
      structure.add(beacon);
    } else if (type === 'turret') {
      // Fortified Twin-Autocannon Remote Defense Turret
      structure.add(makeMesh(new THREE.CylinderGeometry(1.32, 1.72, 1.28, 8), this.mats.facadeDark, 0, 0.92, 0));
      structure.add(makeMesh(new THREE.TorusGeometry(1.66, 0.24, 6, 12).rotateX(Math.PI / 2), this.mats.sandbag, 0, 0.48, 0));
      structure.add(makeMesh(new THREE.CylinderGeometry(1.38, 1.44, 0.22, 8), fm.primary, 0, 1.54, 0));
      turret = new THREE.Group();
      turret.position.set(0, 1.7, 0);
      turret.add(makeMesh(new THREE.BoxGeometry(1.55, 0.92, 1.78), fm.hull, 0, 0.44, -0.06));
      turret.add(makeMesh(new THREE.BoxGeometry(0.56, 0.28, 0.34), this.mats.gunmetal, 0, 0.98, 0.28));
      turret.add(makeMesh(new THREE.BoxGeometry(0.42, 0.16, 0.12), fm.accent, 0, 0.98, 0.48, false, false));
      const bGeo = new THREE.CylinderGeometry(0.085, 0.11, 2.05, 8).rotateX(Math.PI / 2);
      turret.add(makeMesh(bGeo, this.mats.gunmetal, -0.36, 0.44, 1.38));
      turret.add(makeMesh(bGeo, this.mats.gunmetal, 0.36, 0.44, 1.38));
      structure.add(turret);
    } else if (type === 'bunker') {
      // Heavy Octagonal Reinforced Bastion Bunker with Sandbags & Twin Autocannon
      structure.add(makeMesh(new THREE.CylinderGeometry(2.1, 2.7, 1.72, 8), this.mats.concreteDark, 0, 1.16, 0));
      structure.add(makeMesh(new THREE.CylinderGeometry(2.2, 2.28, 0.26, 8), fm.primary, 0, 1.98, 0));
      // Recessed armored firing slits around perimeter
      for (const ang of [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2]) {
        const slit = makeMesh(new THREE.BoxGeometry(1.15, 0.22, 0.16), this.mats.rubber, Math.sin(ang) * 2.28, 1.28, Math.cos(ang) * 2.28);
        slit.rotation.y = ang;
        structure.add(slit);
      }
      // Double stacked sandbag ring & corner Jersey perimeter barriers
      structure.add(makeMesh(new THREE.TorusGeometry(2.68, 0.28, 6, 14).rotateX(Math.PI / 2), this.mats.sandbag, 0, 0.48, 0));
      structure.add(makeMesh(new THREE.TorusGeometry(2.58, 0.24, 6, 14).rotateX(Math.PI / 2), this.mats.sandbag, 0, 0.82, 0));
      for (const [jx, jz, ry] of [
        [0, 2.75, 0],
        [0, -2.75, 0],
        [2.75, 0, Math.PI / 2],
        [-2.75, 0, Math.PI / 2],
      ]) {
        const jb = makeMesh(this.jerseyBarrier, this.mats.concrete, jx, 0.3, jz);
        jb.rotation.y = ry;
        structure.add(jb);
      }
      // Heavy twin-autocannon turret on top
      turret = new THREE.Group();
      turret.position.set(0, 2.15, 0);
      turret.add(makeMesh(new THREE.BoxGeometry(1.92, 1.02, 2.15), fm.hull, 0, 0.48, -0.06));
      turret.add(makeMesh(new THREE.BoxGeometry(1.25, 0.14, 1.35), fm.primary, 0, 1.04, -0.1));
      turret.add(makeMesh(new THREE.BoxGeometry(0.62, 0.32, 0.38), this.mats.gunmetal, -0.35, 1.18, 0.32));
      turret.add(makeMesh(new THREE.BoxGeometry(0.46, 0.14, 0.1), fm.accent, -0.35, 1.18, 0.52, false, false));
      const bGeo = new THREE.CylinderGeometry(0.11, 0.14, 2.55, 8).rotateX(Math.PI / 2);
      turret.add(makeMesh(bGeo, this.mats.gunmetal, -0.44, 0.5, 1.65));
      turret.add(makeMesh(bGeo, this.mats.gunmetal, 0.44, 0.5, 1.65));
      structure.add(turret);
    } else if (type === 'missile_tower') {
      // Patriot / Pantsir-Style Heavy SAM/SSM Missile Tower
      structure.add(makeMesh(new THREE.CylinderGeometry(1.22, 1.82, 2.45, 8), this.mats.facadeDark, 0, 1.5, 0));
      structure.add(makeMesh(new THREE.TorusGeometry(1.78, 0.24, 6, 12).rotateX(Math.PI / 2), this.mats.sandbag, 0, 0.48, 0));
      structure.add(makeMesh(new THREE.CylinderGeometry(1.32, 1.4, 0.28, 8), fm.primary, 0, 2.55, 0));
      turret = new THREE.Group();
      turret.position.set(0, 2.86, 0);
      turret.add(makeMesh(new THREE.CylinderGeometry(0.76, 0.92, 0.5, 10), this.mats.steelDark, 0, 0.24, 0));
      // 4 heavy individual armored launch canisters
      const canGeo = new THREE.BoxGeometry(0.68, 0.56, 2.45);
      for (const cx of [-0.52, 0.52]) {
        for (const cy of [-0.34, 0.32]) {
          const can = makeMesh(canGeo, fm.hull, cx, 1.08 + cy, 0);
          can.rotation.x = -0.26;
          turret.add(can);
          const cap = makeMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 8).rotateX(Math.PI / 2), this.mats.ember, cx, 1.38 + cy, 1.18, false, false);
          turret.add(cap);
        }
      }
      // Top flat-panel tracking radar plate
      const plate = makeMesh(new THREE.BoxGeometry(1.35, 0.52, 0.16), this.mats.siloWhite, 0, 2.08, -0.35);
      plate.rotation.x = -0.18;
      turret.add(plate);
      structure.add(turret);
    }

    if (asGhost) {
      structure.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.material = this.mats.ghostValid;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
      });
    }

    const hitProxy = new THREE.Mesh(
      new THREE.CylinderGeometry(fp * 1.04, fp * 1.08, 4.5, 12),
      this.mats.hitProxy,
    );
    hitProxy.position.y = 2.25;
    hitProxy.userData = { entityKind: 'building', entityId };
    if (!asGhost) root.add(hitProxy);

    return {
      root,
      structure,
      scaffold,
      turret,
      radar,
      flag,
      beacon,
      selectRing,
      shadow,
      hitProxy,
    };
  }

  createResourceNode(type: ResourceType, entityId: number): ResourceRig {
    const root = new THREE.Group();
    const visual = new THREE.Group();
    root.add(visual);

    root.add(makeContactShadow(2.55, this.mats.contactShadow));
    const selectRing = makeSelectionRing(2.65, this.mats.selectHover);
    root.add(selectRing);

    let pumpBeam: THREE.Object3D | undefined;
    let pumpCrank: THREE.Object3D | undefined;
    let crates: THREE.Object3D[] | undefined;

    if (type === 'steel') {
      // Layered dark basalt rock bed + gleaming metallic iron/steel ore veins
      visual.add(makeMesh(new THREE.CylinderGeometry(2.15, 2.55, 0.28, 12), this.mats.oreRock, 0, 0.14, 0, false, true));
      const layouts = [
        { x: 0, z: 0, r: 1.42, sy: 1.18, mat: this.mats.oreMetal },
        { x: -1.18, z: 0.68, r: 0.92, sy: 0.9, mat: this.mats.oreRock },
        { x: 1.12, z: 0.58, r: 0.98, sy: 1.1, mat: this.mats.oreMetal },
        { x: 0.28, z: -1.15, r: 0.96, sy: 0.85, mat: this.mats.steel },
        { x: -0.98, z: -0.88, r: 0.78, sy: 0.98, mat: this.mats.oreMetal },
        { x: 0.55, z: 0.95, r: 0.65, sy: 1.25, mat: this.mats.chrome },
      ];
      for (const l of layouts) {
        const m = makeMesh(new THREE.DodecahedronGeometry(l.r, 0), l.mat, l.x, l.r * l.sy * 0.45 + 0.1, l.z);
        m.scale.set(1, l.sy, 0.9);
        m.rotation.set(0.35, l.x * 1.9, 0.25);
        visual.add(m);
      }
      // Dawn of Man / AoE weathered timber quarry shoring frame & hazard stake
      visual.add(makeMesh(new THREE.CylinderGeometry(0.1, 0.12, 2.25, 6), this.mats.timberBark, -1.68, 1.12, -1.05));
      visual.add(makeMesh(new THREE.CylinderGeometry(0.1, 0.12, 2.25, 6), this.mats.timberBark, 0.05, 1.12, -1.68));
      const beam = makeMesh(new THREE.BoxGeometry(2.15, 0.18, 0.18), this.mats.timberBark, -0.82, 2.2, -1.36);
      beam.rotation.y = 0.35;
      visual.add(beam);
      visual.add(makeMesh(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 6), this.mats.scaffold, 2.05, 0.7, 1.45, false, false));
    } else if (type === 'oil') {
      // Realistic Oil Wellhead with Articulated Nodding Pumpjack
      visual.add(makeMesh(new THREE.CylinderGeometry(2.25, 2.4, 0.14, 20), this.mats.oilPool, 0, 0.08, 0, false, true));
      visual.add(makeMesh(new THREE.TorusGeometry(2.28, 0.3, 8, 20).rotateX(Math.PI / 2), this.mats.concreteDark, 0, 0.16, 0));
      visual.add(makeMesh(new THREE.BoxGeometry(3.4, 0.26, 1.25), this.mats.concrete, 0.1, 0.18, 0));
      // A-frame Sampson post legs
      for (const sx of [-0.36, 0.36]) {
        const leg = makeMesh(new THREE.BoxGeometry(0.14, 2.65, 0.14), this.mats.steelDark, 0.45 + sx, 1.45, 0);
        leg.rotation.z = sx * 0.28;
        visual.add(leg);
      }
      // Wellhead pipe & gearbox
      visual.add(makeMesh(new THREE.CylinderGeometry(0.24, 0.3, 1.05, 10), this.mats.gunmetal, -1.25, 0.65, 0));
      visual.add(makeMesh(new THREE.BoxGeometry(0.72, 0.78, 0.68), this.mats.steelDark, 1.35, 0.68, 0));
      // Rotating counterweight crank
      pumpCrank = new THREE.Group();
      pumpCrank.position.set(1.35, 0.85, 0.44);
      pumpCrank.add(makeMesh(new THREE.BoxGeometry(0.95, 0.34, 0.18), this.mats.scaffold, 0.28, 0, 0));
      visual.add(pumpCrank);
      // Walking beam with curved horsehead arc
      pumpBeam = new THREE.Group();
      pumpBeam.position.set(0.45, 2.72, 0);
      pumpBeam.add(makeMesh(new THREE.BoxGeometry(3.05, 0.26, 0.28), this.mats.scaffold, -0.25, 0, 0));
      pumpBeam.add(makeMesh(this.horsehead, this.mats.steelDark, -1.78, -0.04, 0));
      visual.add(pumpBeam);
    } else {
      // Abundant Harvest & Supply Depot (crates, barrels, golden hay bales, burlap sacks & timber logs)
      crates = [];
      visual.add(makeMesh(new THREE.BoxGeometry(3.8, 0.18, 3.15), this.mats.woodPallet, 0, 0.1, 0));
      const positions: Array<[number, number, number, THREE.Material, 'box' | 'barrel' | 'bale' | 'log']> = [
        [-0.95, 0.64, -0.62, this.mats.crateOlive, 'box'],
        [0.35, 0.64, -0.62, this.mats.crateTan, 'box'],
        [1.26, 0.64, 0.44, this.mats.crateBlue, 'barrel'],
        [1.26, 0.64, -0.44, this.mats.crateBlue, 'barrel'],
        [-0.88, 0.6, 0.62, this.mats.wheatGold, 'bale'],
        [0.12, 0.52, 0.68, this.mats.burlap, 'box'],
        [-0.25, 1.42, -0.24, this.mats.wheatGold, 'bale'],
        [0.48, 1.36, 0.25, this.mats.tarp, 'box'],
        [-1.35, 0.38, 1.25, this.mats.timberBark, 'log'],
        [-1.35, 0.38, 0.92, this.mats.timberBark, 'log'],
      ];
      for (const [cx, cy, cz, mat, kind] of positions) {
        const m =
          kind === 'barrel'
            ? makeMesh(new THREE.CylinderGeometry(0.36, 0.36, 0.92, 12), mat, cx, cy, cz)
            : kind === 'bale'
              ? makeMesh(new THREE.CylinderGeometry(0.42, 0.42, 0.84, 10).rotateZ(Math.PI / 2), mat, cx, cy, cz)
              : kind === 'log'
                ? makeMesh(new THREE.CylinderGeometry(0.16, 0.18, 1.35, 7).rotateZ(Math.PI / 2), mat, cx, cy, cz)
                : makeMesh(new THREE.BoxGeometry(0.92, 0.78, 0.84), mat, cx, cy, cz);
        if (kind === 'box') m.rotation.y = (cx + cz) * 0.15;
        visual.add(m);
        crates.push(m);
      }
    }

    const hitProxy = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.6, 3.0, 10), this.mats.hitProxy);
    hitProxy.position.y = 1.5;
    hitProxy.userData = { entityKind: 'resource', entityId };
    root.add(hitProxy);

    return { root, visual, pumpBeam, pumpCrank, crates, hitProxy, selectRing };
  }

  dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
  }
}
