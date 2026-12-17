import { WORLD_SCALE } from './config';
import type { MapId, ResourceType } from './types';

export const EMBLEM_IMAGE = '/src/assets/images/emblem_sovereignty_1797522705344.jpg';

export interface MapResourceSpot {
  x: number;
  z: number;
  type: ResourceType;
  amount: number;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  biome: string;
  shortTag: string;
  description: string;
  previewImage: string;
  fallbackGradient: string;
  playerBase: [number, number];
  enemyBase: [number, number];
  objectiveDir: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunColorHex: string;
  fogColor: number;
  fogDensity: number;
  sunLightColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
  foliage: 'pine' | 'palm' | 'spruce' | 'coastal' | 'earth';
  hasWater: boolean;
  waterColor: number;
  waterLevel: number;
  resources: MapResourceSpot[];
}

export interface BridgeSpan {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
}

const S = WORLD_SCALE;
const sc = (v: number): number => Math.round(v * S * 10) / 10;

const RAW_EARTH_BRIDGES: BridgeSpan[] = [
  // North Atlantic (North America -> Europe)
  { x1: -29, z1: -25, x2: -11, z2: -25, width: 11 },
  // South Atlantic (South America -> Africa)
  { x1: -24, z1: 28, x2: -7, z2: 20, width: 10 },
  // Gibraltar (Europe -> Africa)
  { x1: -4, z1: -14, x2: -3, z2: 5, width: 10 },
  // Suez / Sinai (Eurasia -> Africa)
  { x1: 24, z1: -9, x2: 20, z2: 9, width: 10 },
  // Indo-Australia (SE Asia -> Australia)
  { x1: 59, z1: 6, x2: 61, z2: 28, width: 10 },
];

export const EARTH_BRIDGES: BridgeSpan[] = RAW_EARTH_BRIDGES.map((b) => ({
  x1: sc(b.x1),
  z1: sc(b.z1),
  x2: sc(b.x2),
  z2: sc(b.z2),
  width: Math.round(b.width * 1.25 * 10) / 10,
}));

const RAW_MAPS: Record<MapId, MapDefinition> = {
  earth: {
    id: 'earth',
    name: 'كوكب الأرض',
    biome: 'قارات ومحيطات وجسور عالمية',
    shortTag: 'موارد وفيرة · عالمي',
    description: 'خريطة قارات العالم بسهول خضراء وصحراء كبرى وقمم ثلجية ومحيطات فيروزية، غنية بالموارد والغابات وتربطها جسور استراتيجية عابرة للبحار.',
    previewImage: '/src/assets/images/map_earth_world_1797523650991.jpg',
    fallbackGradient: 'linear-gradient(135deg, #0d3b66 0%, #2a9d8f 38%, #588157 65%, #dda15e 100%)',
    playerBase: [-52, -24],
    enemyBase: [54, -22],
    objectiveDir: 'الشرق (قارة آسيا)',
    skyTop: '#2366ad',
    skyMid: '#73b3e0',
    skyHorizon: '#e8e4cf',
    sunColorHex: '#fff3cc',
    fogColor: 0xd4e2e8,
    fogDensity: 0.0024,
    sunLightColor: 0xfff0cf,
    sunIntensity: 2.45,
    hemiSky: 0xaad9ff,
    hemiGround: 0x5c573f,
    hemiIntensity: 1.0,
    rimColor: 0x8cc6eb,
    rimIntensity: 0.58,
    exposure: 1.09,
    foliage: 'earth',
    hasWater: true,
    waterColor: 0x1578a3,
    waterLevel: -0.42,
    resources: [
      // North America (Player abundant starter + expansion)
      { x: -66, z: -32, type: 'steel', amount: 2600 },
      { x: -62, z: -39, type: 'steel', amount: 2400 },
      { x: -70, z: -22, type: 'steel', amount: 2200 },
      { x: -45, z: -38, type: 'supplies', amount: 2400 },
      { x: -39, z: -35, type: 'supplies', amount: 2200 },
      { x: -58, z: -11, type: 'supplies', amount: 2200 },
      { x: -66, z: -13, type: 'oil', amount: 2600 },
      { x: -52, z: -42, type: 'oil', amount: 2500 },
      { x: -68, z: -46, type: 'steel', amount: 2800 },

      // South America (Lush expansion)
      { x: -46, z: 28, type: 'supplies', amount: 2800 },
      { x: -36, z: 32, type: 'supplies', amount: 2600 },
      { x: -48, z: 42, type: 'steel', amount: 3000 },
      { x: -38, z: 46, type: 'oil', amount: 3000 },
      { x: -36, z: 58, type: 'steel', amount: 2600 },
      { x: -42, z: 18, type: 'oil', amount: 2400 },

      // Europe (Rich verdant heartland)
      { x: -2, z: -34, type: 'supplies', amount: 3000 },
      { x: 6, z: -38, type: 'steel', amount: 3200 },
      { x: 14, z: -30, type: 'supplies', amount: 2800 },
      { x: 16, z: -46, type: 'steel', amount: 3000 },
      { x: 4, z: -22, type: 'oil', amount: 2800 },

      // Africa (Oil-rich Sahara + abundant central/south)
      { x: 6, z: 12, type: 'oil', amount: 3600 },
      { x: 14, z: 14, type: 'oil', amount: 3600 },
      { x: -2, z: 16, type: 'oil', amount: 3200 },
      { x: 8, z: 26, type: 'supplies', amount: 3000 },
      { x: 16, z: 30, type: 'steel', amount: 3200 },
      { x: 10, z: 42, type: 'steel', amount: 3400 },
      { x: 14, z: 52, type: 'supplies', amount: 2800 },
      { x: 22, z: 20, type: 'oil', amount: 3000 },

      // Asia (Enemy abundant starter + expansion)
      { x: 68, z: -30, type: 'steel', amount: 2600 },
      { x: 64, z: -38, type: 'steel', amount: 2400 },
      { x: 72, z: -18, type: 'steel', amount: 2200 },
      { x: 46, z: -36, type: 'supplies', amount: 2400 },
      { x: 40, z: -32, type: 'supplies', amount: 2200 },
      { x: 60, z: -8, type: 'supplies', amount: 2200 },
      { x: 68, z: -10, type: 'oil', amount: 2600 },
      { x: 54, z: -40, type: 'oil', amount: 2500 },
      { x: 34, z: -44, type: 'steel', amount: 2800 },
      { x: 32, z: -18, type: 'oil', amount: 3000 },
      { x: 44, z: -6, type: 'supplies', amount: 2600 },

      // Australia (SE treasure island)
      { x: 62, z: 40, type: 'steel', amount: 3400 },
      { x: 70, z: 44, type: 'oil', amount: 3200 },
      { x: 58, z: 50, type: 'supplies', amount: 3000 },
      { x: 66, z: 34, type: 'steel', amount: 2800 },

      // Frontier expansion deposits rewarding deep exploration
      { x: -74, z: -48, type: 'oil', amount: 3200 },
      { x: -40, z: -50, type: 'steel', amount: 3000 },
      { x: -34, z: -18, type: 'supplies', amount: 2600 },
      { x: -44, z: 62, type: 'oil', amount: 3400 },
      { x: -32, z: 24, type: 'steel', amount: 2800 },
      { x: -18, z: -62, type: 'steel', amount: 3600 },
      { x: 24, z: -48, type: 'oil', amount: 3200 },
      { x: 4, z: 6, type: 'steel', amount: 2800 },
      { x: 18, z: 46, type: 'oil', amount: 3400 },
      { x: 26, z: 28, type: 'supplies', amount: 2800 },
      { x: 72, z: -46, type: 'steel', amount: 3400 },
      { x: 76, z: -26, type: 'oil', amount: 3000 },
      { x: 54, z: 0, type: 'steel', amount: 3000 },
      { x: 68, z: -2, type: 'supplies', amount: 2800 },
    ],
  },
  mediterranean: {
    id: 'mediterranean',
    name: 'وادي المتوسط',
    biome: 'سهول وجبال كلسية',
    shortTag: 'متوازن · مفتوح',
    description: 'وادي واسع مشمس تتوسطه طرق معبدة وموارد متكافئة وتحيط به سلاسل جبلية كلسية وغابات صنوبر.',
    previewImage: '/src/assets/images/map_mediterranean_1797522707139.jpg',
    fallbackGradient: 'linear-gradient(135deg, #4b6043 0%, #9b885e 55%, #8fb1c9 100%)',
    playerBase: [-48, 48],
    enemyBase: [48, -48],
    objectiveDir: 'الشمال الشرقي',
    skyTop: '#3e7cb8',
    skyMid: '#86b7de',
    skyHorizon: '#d7e6f0',
    sunColorHex: '#fff5d6',
    fogColor: 0xcde0ec,
    fogDensity: 0.0034,
    sunLightColor: 0xfff0d4,
    sunIntensity: 2.3,
    hemiSky: 0x9cd2ff,
    hemiGround: 0x62533e,
    hemiIntensity: 0.95,
    rimColor: 0x8bb6e8,
    rimIntensity: 0.55,
    exposure: 1.08,
    foliage: 'pine',
    hasWater: false,
    waterColor: 0x2b82a6,
    waterLevel: -4,
    resources: [
      { x: -60, z: 42, type: 'steel', amount: 1600 },
      { x: -56, z: 36, type: 'steel', amount: 1400 },
      { x: -37, z: 58, type: 'supplies', amount: 1400 },
      { x: -43, z: 61, type: 'supplies', amount: 1200 },
      { x: -61, z: 56, type: 'oil', amount: 1500 },

      { x: 60, z: -42, type: 'steel', amount: 1600 },
      { x: 56, z: -36, type: 'steel', amount: 1400 },
      { x: 37, z: -58, type: 'supplies', amount: 1400 },
      { x: 43, z: -61, type: 'supplies', amount: 1200 },
      { x: 61, z: -56, type: 'oil', amount: 1500 },

      { x: -11, z: -9, type: 'steel', amount: 2200 },
      { x: 11, z: 9, type: 'steel', amount: 2200 },
      { x: 0, z: -13, type: 'oil', amount: 2400 },
      { x: 0, z: 13, type: 'oil', amount: 2400 },

      { x: -36, z: -30, type: 'steel', amount: 2000 },
      { x: -30, z: -37, type: 'oil', amount: 2000 },
      { x: -40, z: -38, type: 'supplies', amount: 1600 },

      { x: 36, z: 30, type: 'steel', amount: 2000 },
      { x: 30, z: 37, type: 'oil', amount: 2000 },
      { x: 40, z: 38, type: 'supplies', amount: 1600 },

      { x: -62, z: 16, type: 'steel', amount: 1800 },
      { x: 62, z: -16, type: 'steel', amount: 1800 },
      { x: -16, z: 62, type: 'oil', amount: 1800 },
      { x: 16, z: -62, type: 'oil', amount: 1800 },

      // Frontier expansion deposits
      { x: -72, z: 0, type: 'supplies', amount: 2400 },
      { x: 72, z: 0, type: 'supplies', amount: 2400 },
      { x: 0, z: 72, type: 'steel', amount: 2600 },
      { x: 0, z: -72, type: 'steel', amount: 2600 },
    ],
  },

  desert: {
    id: 'desert',
    name: 'رمال العاصفة',
    biome: 'صحراء وهضاب رملية',
    shortTag: 'نفط وفير · واحة',
    description: 'حوض صحراوي ذهبي محاط بهضاب حجرية حمراء، تتوسطه واحة نخيل غنية بآبار النفط تحت شمس الغروب.',
    previewImage: '/src/assets/images/map_desert_canyon_1797522708920.jpg',
    fallbackGradient: 'linear-gradient(135deg, #a65c32 0%, #d49b54 55%, #f0c987 100%)',
    playerBase: [-50, 44],
    enemyBase: [50, -44],
    objectiveDir: 'الشمال الشرقي',
    skyTop: '#5d7ca0',
    skyMid: '#d5a87a',
    skyHorizon: '#f2d3a8',
    sunColorHex: '#ffe1a8',
    fogColor: 0xe6c79c,
    fogDensity: 0.0038,
    sunLightColor: 0xffd9a0,
    sunIntensity: 2.55,
    hemiSky: 0xffe4be,
    hemiGround: 0x7d4c2c,
    hemiIntensity: 0.92,
    rimColor: 0x8faac7,
    rimIntensity: 0.45,
    exposure: 1.05,
    foliage: 'palm',
    hasWater: true,
    waterColor: 0x1e9aa8,
    waterLevel: -0.35,
    resources: [
      { x: -62, z: 38, type: 'steel', amount: 1500 },
      { x: -58, z: 32, type: 'steel', amount: 1400 },
      { x: -39, z: 54, type: 'supplies', amount: 1400 },
      { x: -46, z: 58, type: 'oil', amount: 1800 },
      { x: -63, z: 52, type: 'oil', amount: 1800 },

      { x: 62, z: -38, type: 'steel', amount: 1500 },
      { x: 58, z: -32, type: 'steel', amount: 1400 },
      { x: 39, z: -54, type: 'supplies', amount: 1400 },
      { x: 46, z: -58, type: 'oil', amount: 1800 },
      { x: 63, z: -52, type: 'oil', amount: 1800 },

      // Rich oil ring around the central oasis (radius 10.5 water)
      { x: -17, z: -4, type: 'oil', amount: 2800 },
      { x: 17, z: 4, type: 'oil', amount: 2800 },
      { x: 4, z: -17, type: 'oil', amount: 2800 },
      { x: -4, z: 17, type: 'oil', amount: 2800 },

      { x: -34, z: -36, type: 'steel', amount: 2400 },
      { x: -28, z: -42, type: 'supplies', amount: 1800 },
      { x: 34, z: 36, type: 'steel', amount: 2400 },
      { x: 28, z: 42, type: 'supplies', amount: 1800 },

      { x: -62, z: 10, type: 'steel', amount: 1900 },
      { x: 62, z: -10, type: 'steel', amount: 1900 },

      // Frontier expansion deposits
      { x: -10, z: 68, type: 'oil', amount: 2800 },
      { x: 10, z: -68, type: 'oil', amount: 2800 },
      { x: -70, z: -18, type: 'steel', amount: 2600 },
      { x: 70, z: 18, type: 'steel', amount: 2600 },
    ],
  },

  tundra: {
    id: 'tundra',
    name: 'القطب المتجمد',
    biome: 'ثلوج وبحيرة جليدية',
    shortTag: 'فولاذ وفير · سريع',
    description: 'سهول جليدية ناصعة تحدها قمم صخرية داكنة وغابات تنوب مكسوة بالثلج، تتوسطها بحيرة متجمدة صالحة لعبور المدرعات.',
    previewImage: '/src/assets/images/map_frozen_tundra_1797522710430.jpg',
    fallbackGradient: 'linear-gradient(135deg, #4b6175 0%, #9ab4c9 55%, #dceaf5 100%)',
    playerBase: [-48, -48],
    enemyBase: [48, 48],
    objectiveDir: 'الجنوب الشرقي',
    skyTop: '#4c7ba3',
    skyMid: '#9ac0dc',
    skyHorizon: '#dceaf2',
    sunColorHex: '#f5fbff',
    fogColor: 0xd4e5f0,
    fogDensity: 0.0036,
    sunLightColor: 0xf4f8ff,
    sunIntensity: 2.1,
    hemiSky: 0xc2e2ff,
    hemiGround: 0x5c6d7e,
    hemiIntensity: 1.05,
    rimColor: 0xa8d0f0,
    rimIntensity: 0.6,
    exposure: 1.02,
    foliage: 'spruce',
    hasWater: false,
    waterColor: 0x7cb8d6,
    waterLevel: -4,
    resources: [
      { x: -60, z: -42, type: 'steel', amount: 2000 },
      { x: -56, z: -36, type: 'steel', amount: 1800 },
      { x: -37, z: -58, type: 'supplies', amount: 1400 },
      { x: -43, z: -61, type: 'supplies', amount: 1200 },
      { x: -61, z: -56, type: 'oil', amount: 1500 },

      { x: 60, z: 42, type: 'steel', amount: 2000 },
      { x: 56, z: 36, type: 'steel', amount: 1800 },
      { x: 37, z: 58, type: 'supplies', amount: 1400 },
      { x: 43, z: 61, type: 'supplies', amount: 1200 },
      { x: 61, z: 56, type: 'oil', amount: 1500 },

      // Center frozen lake edge high-yield steel
      { x: -16, z: 12, type: 'steel', amount: 2800 },
      { x: 16, z: -12, type: 'steel', amount: 2800 },
      { x: -10, z: -15, type: 'oil', amount: 2200 },
      { x: 10, z: 15, type: 'oil', amount: 2200 },

      { x: -38, z: 32, type: 'steel', amount: 2400 },
      { x: -32, z: 38, type: 'oil', amount: 2200 },
      { x: 38, z: -32, type: 'steel', amount: 2400 },
      { x: 32, z: -38, type: 'oil', amount: 2200 },

      { x: -16, z: -62, type: 'oil', amount: 1800 },
      { x: 16, z: 62, type: 'oil', amount: 1800 },

      // Frontier expansion deposits
      { x: -70, z: 0, type: 'steel', amount: 2800 },
      { x: 70, z: 0, type: 'steel', amount: 2800 },
      { x: 0, z: 70, type: 'supplies', amount: 2400 },
      { x: 0, z: -70, type: 'supplies', amount: 2400 },
    ],
  },

  coastal: {
    id: 'coastal',
    name: 'المضيق الساحلي',
    biome: 'مضيق مائي و3 جسور',
    shortTag: 'تكتيكي · معابر',
    description: 'شبه جزيرة خضراء يشطرها مضيق فيروزي عريض وتربط بين ضفتيها ثلاثة جسور خرسانية واسعة مثالية للكمائن والدفاع.',
    previewImage: '/src/assets/images/map_coastal_strait_1797522709723.jpg',
    fallbackGradient: 'linear-gradient(135deg, #2d6b4f 0%, #248ea6 52%, #7fc2d6 100%)',
    playerBase: [-50, 46],
    enemyBase: [50, -46],
    objectiveDir: 'الشمال الشرقي',
    skyTop: '#2a75b8',
    skyMid: '#76b5e0',
    skyHorizon: '#d0e8f2',
    sunColorHex: '#fff8e2',
    fogColor: 0xc8e3ef,
    fogDensity: 0.0032,
    sunLightColor: 0xfff5dc,
    sunIntensity: 2.35,
    hemiSky: 0x99d6ff,
    hemiGround: 0x4b6344,
    hemiIntensity: 1.0,
    rimColor: 0x7bc2e8,
    rimIntensity: 0.55,
    exposure: 1.08,
    foliage: 'coastal',
    hasWater: true,
    waterColor: 0x1889a8,
    waterLevel: -0.4,
    resources: [
      { x: -62, z: 40, type: 'steel', amount: 1700 },
      { x: -58, z: 34, type: 'steel', amount: 1500 },
      { x: -39, z: 58, type: 'supplies', amount: 1500 },
      { x: -45, z: 62, type: 'supplies', amount: 1300 },
      { x: -62, z: 55, type: 'oil', amount: 1600 },

      { x: 62, z: -40, type: 'steel', amount: 1700 },
      { x: 58, z: -34, type: 'steel', amount: 1500 },
      { x: 39, z: -58, type: 'supplies', amount: 1500 },
      { x: 45, z: -62, type: 'supplies', amount: 1300 },
      { x: 62, z: -55, type: 'oil', amount: 1600 },

      // Near-shore expansions on each bank (well clear of water strait)
      { x: -56, z: 4, type: 'steel', amount: 2200 },
      { x: -48, z: -4, type: 'oil', amount: 2200 },
      { x: -4, z: 48, type: 'steel', amount: 2200 },
      { x: 4, z: 56, type: 'oil', amount: 2200 },

      { x: 56, z: -4, type: 'steel', amount: 2200 },
      { x: 48, z: 4, type: 'oil', amount: 2200 },
      { x: 4, z: -48, type: 'steel', amount: 2200 },
      { x: -4, z: -56, type: 'oil', amount: 2200 },

      { x: -24, z: 22, type: 'supplies', amount: 1800 },
      { x: 24, z: -22, type: 'supplies', amount: 1800 },

      // Frontier expansion deposits
      { x: -70, z: 22, type: 'oil', amount: 2600 },
      { x: 70, z: -22, type: 'oil', amount: 2600 },
      { x: -22, z: 70, type: 'steel', amount: 2600 },
      { x: 22, z: -70, type: 'steel', amount: 2600 },
    ],
  },
};

function scaleMap(m: MapDefinition): MapDefinition {
  return {
    ...m,
    playerBase: [sc(m.playerBase[0]), sc(m.playerBase[1])],
    enemyBase: [sc(m.enemyBase[0]), sc(m.enemyBase[1])],
    fogDensity: Number((m.fogDensity * 0.62).toFixed(5)),
    resources: m.resources.map((r) => ({ ...r, x: sc(r.x), z: sc(r.z) })),
  };
}

export const MAPS: Record<MapId, MapDefinition> = {
  earth: scaleMap(RAW_MAPS.earth),
  mediterranean: scaleMap(RAW_MAPS.mediterranean),
  desert: scaleMap(RAW_MAPS.desert),
  tundra: scaleMap(RAW_MAPS.tundra),
  coastal: scaleMap(RAW_MAPS.coastal),
};

export const MAP_ORDER: MapId[] = ['earth', 'mediterranean', 'desert', 'tundra', 'coastal'];

export const COASTAL_BRIDGES: Array<[number, number]> = [
  [sc(-42), sc(-42)],
  [0, 0],
  [sc(42), sc(42)],
];
