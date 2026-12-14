export type IslandId = 'home' | 'rainforest' | 'grassland' | 'ocean';
export type PlayableIslandId = Exclude<IslandId, 'ocean'>;

export interface IslandDockSpec {
  islandId: PlayableIslandId;
  /** Land-side start of wooden jetty */
  shoreX: number;
  shoreZ: number;
  /** Water-side end of wooden jetty (navigable deep water) */
  tipX: number;
  tipZ: number;
  /** Safe mooring / boat docking point alongside jetty */
  moorX: number;
  moorZ: number;
  /** Direction jetty extends from shore into water (radians, 0 = +Z) */
  yaw: number;
}

export interface IslandMeta {
  id: PlayableIslandId;
  name: string;
  subtitle: string;
  centerX: number;
  centerZ: number;
  radius: number;
  description: string;
  wildlife: string[];
  dockingNote: string;
  dock: IslandDockSpec;
  bikeSpawn?: { x: number; z: number; yaw: number };
  overviewOrbit: {
    targetX: number;
    targetZ: number;
    yaw: number;
    pitch: number;
    distance: number;
  };
  accentHex: string;
}

export const HOME_ISLAND_CENTER = { x: 0, z: 0 } as const;
export const RAINFOREST_ISLAND_CENTER = { x: -265, z: 205 } as const;
export const GRASSLAND_ISLAND_CENTER = { x: 275, z: 200 } as const;

export const RAINFOREST_LAGOONS = [
  {
    id: 'rf_waterfall_pool',
    name: 'Emerald Cascade Pool',
    x: RAINFOREST_ISLAND_CENTER.x - 10,
    z: RAINFOREST_ISLAND_CENTER.z - 22,
    radius: 7.5,
    waterY: 2.15,
  },
  {
    id: 'rf_hippo_wetland',
    name: 'Hippo Wetland Lagoon',
    x: RAINFOREST_ISLAND_CENTER.x + 12,
    z: RAINFOREST_ISLAND_CENTER.z + 10,
    radius: 13.5,
    waterY: 1.05,
  },
  {
    id: 'rf_west_marsh',
    name: 'Fern Marsh Pond',
    x: RAINFOREST_ISLAND_CENTER.x - 24,
    z: RAINFOREST_ISLAND_CENTER.z + 18,
    radius: 9.0,
    waterY: 1.12,
  },
] as const;

export const RAINFOREST_WATERFALL = {
  x: RAINFOREST_ISLAND_CENTER.x - 12,
  z: RAINFOREST_ISLAND_CENTER.z - 31,
  topY: 10.6,
  poolY: 2.15,
} as const;

export const GRASSLAND_WATERHOLES = [
  {
    id: 'gl_acacia_waterhole',
    name: 'Acacia Waterhole',
    x: GRASSLAND_ISLAND_CENTER.x - 12,
    z: GRASSLAND_ISLAND_CENTER.z + 8,
    radius: 11.5,
    waterY: 1.65,
  },
  {
    id: 'gl_kopje_pond',
    name: 'Savannah Ridge Pond',
    x: GRASSLAND_ISLAND_CENTER.x + 22,
    z: GRASSLAND_ISLAND_CENTER.z - 16,
    radius: 8.5,
    waterY: 2.25,
  },
] as const;

export const ISLANDS_META: Record<PlayableIslandId, IslandMeta> = {
  home: {
    id: 'home',
    name: 'Island 1: Home Island',
    subtitle: 'Tropical Beach & Sanctuary',
    centerX: HOME_ISLAND_CENTER.x,
    centerZ: HOME_ISLAND_CENTER.z,
    radius: 92,
    description:
      'Your sunny home sanctuary featuring the timber cabin, ocean-view patio, mountain forest, solar scooter shed, farms, and sandy coves.',
    wildlife: ['Bodie (Companion Dog)', 'Saltwater Crocodiles', 'Beach Crabs', 'Dolphins', 'Farm Chickens & Goats'],
    dockingNote: 'Southeast Beach Jetty — Electric Motorboat Home Berth',
    dock: {
      islandId: 'home',
      shoreX: 14,
      shoreZ: 36,
      tipX: 16,
      tipZ: 51,
      moorX: 21.5,
      moorZ: 53.5,
      yaw: Math.atan2(2, 15),
    },
    overviewOrbit: {
      targetX: 0,
      targetZ: 4,
      yaw: 0.28,
      pitch: 0.84,
      distance: 116,
    },
    accentHex: '#e6a95c',
  },
  rainforest: {
    id: 'rainforest',
    name: 'Island 2: Rainforest Island',
    subtitle: 'Dense Jungle & Wetlands',
    centerX: RAINFOREST_ISLAND_CENTER.x,
    centerZ: RAINFOREST_ISLAND_CENTER.z,
    radius: 86,
    description:
      'A humid, biologically rich rainforest island laced with cascading waterfalls, muddy wetland lagoons, hanging vines, and towering canopy giants.',
    wildlife: ['Tree-Climbing Monkeys', 'Ring-Tailed Lemurs', 'Wetland Hippopotamuses'],
    dockingNote: 'Northeast Cove Jetty — Trail Electric Bike Parked Ashore',
    dock: {
      islandId: 'rainforest',
      shoreX: RAINFOREST_ISLAND_CENTER.x + 42,
      shoreZ: RAINFOREST_ISLAND_CENTER.z - 42,
      tipX: RAINFOREST_ISLAND_CENTER.x + 53,
      tipZ: RAINFOREST_ISLAND_CENTER.z - 53,
      moorX: RAINFOREST_ISLAND_CENTER.x + 58,
      moorZ: RAINFOREST_ISLAND_CENTER.z - 56,
      yaw: Math.atan2(11, -11),
    },
    bikeSpawn: {
      x: RAINFOREST_ISLAND_CENTER.x + 34,
      z: RAINFOREST_ISLAND_CENTER.z - 34,
      yaw: Math.PI * 0.75,
    },
    overviewOrbit: {
      targetX: RAINFOREST_ISLAND_CENTER.x,
      targetZ: RAINFOREST_ISLAND_CENTER.z,
      yaw: 0.55,
      pitch: 0.82,
      distance: 132,
    },
    accentHex: '#5ec98c',
  },
  grassland: {
    id: 'grassland',
    name: 'Island 3: Grassland Island',
    subtitle: 'Open Savannah & Woodland',
    centerX: GRASSLAND_ISLAND_CENTER.x,
    centerZ: GRASSLAND_ISLAND_CENTER.z,
    radius: 90,
    description:
      'Sun-drenched golden rolling hills, scattered umbrella acacias, rocky sandstone outcrops, and open waterholes alive with roaming herds.',
    wildlife: ['Reticulated Giraffes', 'Savannah Tigers', 'Plains Zebra Herds'],
    dockingNote: 'Northwest Bay Jetty — Savannah Electric Bike Parked Ashore',
    dock: {
      islandId: 'grassland',
      shoreX: GRASSLAND_ISLAND_CENTER.x - 45,
      shoreZ: GRASSLAND_ISLAND_CENTER.z - 44,
      tipX: GRASSLAND_ISLAND_CENTER.x - 56,
      tipZ: GRASSLAND_ISLAND_CENTER.z - 55,
      moorX: GRASSLAND_ISLAND_CENTER.x - 61,
      moorZ: GRASSLAND_ISLAND_CENTER.z - 58,
      yaw: Math.atan2(-11, -11),
    },
    bikeSpawn: {
      x: GRASSLAND_ISLAND_CENTER.x - 36,
      z: GRASSLAND_ISLAND_CENTER.z - 35,
      yaw: -Math.PI * 0.75,
    },
    overviewOrbit: {
      targetX: GRASSLAND_ISLAND_CENTER.x,
      targetZ: GRASSLAND_ISLAND_CENTER.z,
      yaw: -0.52,
      pitch: 0.8,
      distance: 138,
    },
    accentHex: '#e8b959',
  },
};

export const ALL_ISLAND_IDS: readonly PlayableIslandId[] = ['home', 'rainforest', 'grassland'];

export const THREE_ISLAND_OVERVIEW_ORBIT = {
  targetX: 4,
  targetZ: 122,
  yaw: 0.04,
  pitch: 0.76,
  distance: 465,
} as const;

export function getNearestIslandMeta(x: number, z: number): IslandMeta {
  let best = ISLANDS_META.home;
  let bestD = Infinity;
  for (const id of ALL_ISLAND_IDS) {
    const meta = ISLANDS_META[id];
    const d = Math.hypot(x - meta.centerX, z - meta.centerZ);
    if (d < bestD) {
      bestD = d;
      best = meta;
    }
  }
  return best;
}

export function getIslandIdForCoord(x: number, z: number): IslandId {
  // Check Home Island (extended northern mountain headland reaches z = -125)
  const dHome = Math.hypot(x - HOME_ISLAND_CENTER.x, (z + 18) * 0.82);
  if (dHome < 118) return 'home';

  const dRain = Math.hypot(x - RAINFOREST_ISLAND_CENTER.x, z - RAINFOREST_ISLAND_CENTER.z);
  if (dRain < 105) return 'rainforest';

  const dGrass = Math.hypot(x - GRASSLAND_ISLAND_CENTER.x, z - GRASSLAND_ISLAND_CENTER.z);
  if (dGrass < 112) return 'grassland';

  return 'ocean';
}
