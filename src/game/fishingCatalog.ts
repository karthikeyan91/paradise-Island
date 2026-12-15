import type { ItemId, TimePeriod, WeatherType } from './types';

export type FishingRodId =
  | 'basic_wooden'
  | 'standard_spinning'
  | 'advanced_carbon'
  | 'premium_ocean';

export type FishingBaitId =
  | 'earthworms'
  | 'small_shrimp'
  | 'small_baitfish'
  | 'artificial_lure'
  | 'surface_lure'
  | 'deep_water_lure';

export type FishingZoneId =
  | 'beach_shore'
  | 'dock'
  | 'rocky_coast'
  | 'freshwater'
  | 'shipwreck'
  | 'boat'
  | 'patio_chair';

export type FishRarity = 'common' | 'uncommon' | 'rare' | 'legendary';

export type FishResistanceTier = 'small' | 'medium' | 'large' | 'legendary';

export type FishSpeciesId =
  | 'sardine'
  | 'mackerel'
  | 'clownfish'
  | 'butterflyfish'
  | 'red_snapper'
  | 'silver_seabass'
  | 'coral_grouper'
  | 'barracuda'
  | 'reef_lionfish'
  | 'yellowfin_tuna'
  | 'moray_eel'
  | 'spotted_stingray';

export interface FishingRodSpec {
  id: FishingRodId;
  name: string;
  shortName: string;
  tier: 1 | 2 | 3 | 4;
  description: string;
  maxCastDist: number; // meters
  lineStrength: number; // multiplier on safe tension absorption
  reelSpeed: number; // multiplier on reel-in progress
  maxFishWeightKg: number;
  durability: number;
  hookLabel: string;
  lineLabel: string;
  bobberLabel: string;
  sinkerLabel: string;
  unlockRequirementText: string;
  unlockMinTotalCatches: number;
  unlockMinSpecies: number;
  accentHex: string;
}

export interface FishingBaitSpec {
  id: FishingBaitId;
  name: string;
  shortName: string;
  kind: 'bait' | 'lure';
  consumable: boolean;
  initialCount: number;
  biteSpeedMult: number; // < 1 means faster bites
  rareBonus: number; // multiplier on rare/legendary weights
  description: string;
  preferredZones: FishingZoneId[];
  targetSpecies: FishSpeciesId[];
  accentHex: string;
}

export interface FishSpeciesSpec {
  id: FishSpeciesId;
  name: string;
  scientificName: string;
  rarity: FishRarity;
  resistanceTier: FishResistanceTier;
  cookableItemId: ItemId;
  minLengthCm: number;
  maxLengthCm: number;
  minWeightKg: number;
  maxWeightKg: number;
  baseWeight: number;
  preferredZones: FishingZoneId[];
  preferredPeriods: TimePeriod[];
  weatherBonus: WeatherType[];
  preferredBaits: FishingBaitId[];
  minRodTier: 1 | 2 | 3 | 4;
  pullStrength: number; // 0.3 .. 1.65
  burstFrequency: number; // surges per second
  stamina: number; // seconds of vigorous fighting before tiring
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  habitatNote: string;
  flavorText: string;
}

export interface CaughtFishSpecimen {
  speciesId: FishSpeciesId;
  name: string;
  rarity: FishRarity;
  lengthCm: number;
  weightKg: number;
  isTrophy: boolean;
  zone: FishingZoneId;
  cookableItemId: ItemId;
  isNewSpecies?: boolean;
  isNewRecordLength?: boolean;
  isNewRecordWeight?: boolean;
}

export interface FishSpeciesRecord {
  speciesId: FishSpeciesId;
  discovered: boolean;
  caughtCount: number;
  releasedCount: number;
  bestLengthCm: number;
  bestWeightKg: number;
  trophyCount: number;
  firstCaughtAt: number | null;
}

export interface FishingAchievement {
  id: string;
  title: string;
  description: string;
}

export interface FishingJournalState {
  equippedRodId: FishingRodId;
  unlockedRodIds: FishingRodId[];
  rodDurability: Record<FishingRodId, number>;
  selectedBaitId: FishingBaitId;
  baitCounts: Record<FishingBaitId, number>;
  totalCaught: number;
  totalReleased: number;
  largestFishName: string | null;
  largestFishLengthCm: number;
  heaviestFishName: string | null;
  heaviestFishWeightKg: number;
  records: Record<FishSpeciesId, FishSpeciesRecord>;
  achievements: string[];
}

export const FISHING_ZONE_LABELS: Record<FishingZoneId, string> = {
  beach_shore: 'Beach Shoreline',
  dock: 'Wooden Boat Dock',
  rocky_coast: 'Rocky Coastal Reef',
  freshwater: 'Freshwater Lagoon',
  shipwreck: 'Shipwreck Shoals',
  boat: 'Open Ocean Boat',
  patio_chair: 'Ocean-View Patio',
};

export const FISHING_RODS: Record<FishingRodId, FishingRodSpec> = {
  basic_wooden: {
    id: 'basic_wooden',
    name: 'Basic Bamboo Fishing Rod',
    shortName: 'Bamboo Rod',
    tier: 1,
    description: 'Hand-lashed island bamboo rod with brass guides and a wooden centerpin reel.',
    maxCastDist: 17,
    lineStrength: 1.0,
    reelSpeed: 0.96,
    maxFishWeightKg: 8,
    durability: 100,
    hookLabel: 'Carved Bone Hook #6',
    lineLabel: 'Braided Palm Fiber (8 lb)',
    bobberLabel: 'Painted Cork Float',
    sinkerLabel: 'Smooth Pebble Sinker',
    unlockRequirementText: 'Starter equipment',
    unlockMinTotalCatches: 0,
    unlockMinSpecies: 0,
    accentHex: '#d4a359',
  },
  standard_spinning: {
    id: 'standard_spinning',
    name: 'Standard Spinning Rod',
    shortName: 'Spinning Rod',
    tier: 2,
    description: 'Flexible fiberglass spinning blank with smooth aluminum bail reel and mono line.',
    maxCastDist: 23,
    lineStrength: 1.38,
    reelSpeed: 1.18,
    maxFishWeightKg: 18,
    durability: 140,
    hookLabel: 'Forged Steel J-Hook #4',
    lineLabel: 'Monofilament Line (18 lb)',
    bobberLabel: 'Weighted Slip Bobber',
    sinkerLabel: 'Split-Shot Lead Sinker',
    unlockRequirementText: 'Catch 3 fish or discover 3 species',
    unlockMinTotalCatches: 3,
    unlockMinSpecies: 3,
    accentHex: '#63b8c4',
  },
  advanced_carbon: {
    id: 'advanced_carbon',
    name: 'Advanced Carbon Reef Rod',
    shortName: 'Carbon Rod',
    tier: 3,
    description: 'Lightweight woven carbon-graphite blank engineered for long casts and fighting reef predators.',
    maxCastDist: 29,
    lineStrength: 1.78,
    reelSpeed: 1.42,
    maxFishWeightKg: 34,
    durability: 190,
    hookLabel: 'Barbed Circle Hook #2',
    lineLabel: 'Fluorocarbon Leader (35 lb)',
    bobberLabel: 'Hi-Vis Streamline Float',
    sinkerLabel: 'Teardrop Brass Sinker',
    unlockRequirementText: 'Catch 7 fish or discover 5 species',
    unlockMinTotalCatches: 7,
    unlockMinSpecies: 5,
    accentHex: '#e08b4f',
  },
  premium_ocean: {
    id: 'premium_ocean',
    name: 'Premium Ocean Master Rod',
    shortName: 'Ocean Master',
    tier: 4,
    description: 'Deep-sea tournament rod with anodized gold offshore reel, roller guides, and braided pelagic line.',
    maxCastDist: 36,
    lineStrength: 2.35,
    reelSpeed: 1.7,
    maxFishWeightKg: 65,
    durability: 250,
    hookLabel: 'Titanium Offshore Hook #1/0',
    lineLabel: '8-Strand Braided Spectra (65 lb)',
    bobberLabel: 'Deep-Water Glow Bobber',
    sinkerLabel: 'Hydrodynamic Deep Sinker',
    unlockRequirementText: 'Catch 12 fish or discover 8 species',
    unlockMinTotalCatches: 12,
    unlockMinSpecies: 8,
    accentHex: '#f0c45d',
  },
};

export const FISHING_ROD_ORDER: readonly FishingRodId[] = [
  'basic_wooden',
  'standard_spinning',
  'advanced_carbon',
  'premium_ocean',
];

export const FISHING_BAITS: Record<FishingBaitId, FishingBaitSpec> = {
  earthworms: {
    id: 'earthworms',
    name: 'Island Earthworms',
    shortName: 'Earthworms',
    kind: 'bait',
    consumable: true,
    initialCount: 14,
    biteSpeedMult: 0.85,
    rareBonus: 0.9,
    description: 'Classic natural bait beloved by freshwater fish, shoreline sardines, and reef snappers.',
    preferredZones: ['freshwater', 'beach_shore', 'dock', 'patio_chair'],
    targetSpecies: ['sardine', 'silver_seabass', 'clownfish', 'butterflyfish', 'red_snapper'],
    accentHex: '#c97b63',
  },
  small_shrimp: {
    id: 'small_shrimp',
    name: 'Coastal Glass Shrimp',
    shortName: 'Small Shrimp',
    kind: 'bait',
    consumable: true,
    initialCount: 10,
    biteSpeedMult: 0.82,
    rareBonus: 1.15,
    description: 'Sweet shoreline shrimp that draws snapper, grouper, clownfish, and coral reef species.',
    preferredZones: ['rocky_coast', 'dock', 'beach_shore', 'shipwreck'],
    targetSpecies: ['red_snapper', 'coral_grouper', 'clownfish', 'butterflyfish', 'reef_lionfish'],
    accentHex: '#f29572',
  },
  small_baitfish: {
    id: 'small_baitfish',
    name: 'Live Silver Baitfish',
    shortName: 'Baitfish',
    kind: 'bait',
    consumable: true,
    initialCount: 8,
    biteSpeedMult: 0.92,
    rareBonus: 1.55,
    description: 'Flashy live minnows irresistible to barracuda, yellowfin tuna, moray eels, and big groupers.',
    preferredZones: ['boat', 'shipwreck', 'rocky_coast', 'dock'],
    targetSpecies: ['barracuda', 'yellowfin_tuna', 'moray_eel', 'coral_grouper', 'spotted_stingray'],
    accentHex: '#8ecae6',
  },
  artificial_lure: {
    id: 'artificial_lure',
    name: 'Painted Minnow Spoon',
    shortName: 'Spoon Lure',
    kind: 'lure',
    consumable: false,
    initialCount: 1,
    biteSpeedMult: 0.96,
    rareBonus: 1.2,
    description: 'Reusable shimmering metal lure that mimics darting reef fish in any coastal water.',
    preferredZones: ['beach_shore', 'dock', 'rocky_coast', 'freshwater', 'patio_chair'],
    targetSpecies: ['mackerel', 'silver_seabass', 'red_snapper', 'barracuda'],
    accentHex: '#b8d8e0',
  },
  surface_lure: {
    id: 'surface_lure',
    name: 'Tropical Popper Lure',
    shortName: 'Surface Lure',
    kind: 'lure',
    consumable: false,
    initialCount: 1,
    biteSpeedMult: 0.94,
    rareBonus: 1.4,
    description: 'Floating surface popper that splashes enticingly for mackerel, barracuda, and tuna.',
    preferredZones: ['boat', 'dock', 'beach_shore', 'patio_chair'],
    targetSpecies: ['mackerel', 'barracuda', 'yellowfin_tuna', 'silver_seabass'],
    accentHex: '#f2b84b',
  },
  deep_water_lure: {
    id: 'deep_water_lure',
    name: 'Deep Reef Jig Lure',
    shortName: 'Deep Lure',
    kind: 'lure',
    consumable: false,
    initialCount: 1,
    biteSpeedMult: 1.0,
    rareBonus: 1.85,
    description: 'Weighted luminous jig built to entice lionfish, moray eels, groupers, and spotted stingrays.',
    preferredZones: ['shipwreck', 'boat', 'rocky_coast'],
    targetSpecies: ['reef_lionfish', 'moray_eel', 'spotted_stingray', 'coral_grouper', 'yellowfin_tuna'],
    accentHex: '#7d8ef0',
  },
};

export const FISHING_BAIT_ORDER: readonly FishingBaitId[] = [
  'earthworms',
  'small_shrimp',
  'small_baitfish',
  'artificial_lure',
  'surface_lure',
  'deep_water_lure',
];

export const FISH_SPECIES: Record<FishSpeciesId, FishSpeciesSpec> = {
  sardine: {
    id: 'sardine',
    name: 'Silver Sardine',
    scientificName: 'Sardinella tropicalis',
    rarity: 'common',
    resistanceTier: 'small',
    cookableItemId: 'raw_seabass',
    minLengthCm: 13,
    maxLengthCm: 26,
    minWeightKg: 0.09,
    maxWeightKg: 0.34,
    baseWeight: 26,
    preferredZones: ['beach_shore', 'dock', 'patio_chair', 'freshwater'],
    preferredPeriods: ['Morning', 'Afternoon'],
    weatherBonus: ['sunny', 'cloudy'],
    preferredBaits: ['earthworms', 'artificial_lure'],
    minRodTier: 1,
    pullStrength: 0.34,
    burstFrequency: 0.45,
    stamina: 3.0,
    primaryHex: '#6a97b8',
    secondaryHex: '#dce8f0',
    accentHex: '#3f6e91',
    habitatNote: 'Shallow beaches & docks · Daytime',
    flavorText: 'Glittering schools patrol sun-warmed tropical shallows right off the beach.',
  },
  mackerel: {
    id: 'mackerel',
    name: 'Tropical Mackerel',
    scientificName: 'Scomberomorus regalis',
    rarity: 'common',
    resistanceTier: 'small',
    cookableItemId: 'raw_trevally',
    minLengthCm: 25,
    maxLengthCm: 48,
    minWeightKg: 0.45,
    maxWeightKg: 2.1,
    baseWeight: 23,
    preferredZones: ['beach_shore', 'dock', 'boat', 'patio_chair'],
    preferredPeriods: ['Morning', 'Afternoon', 'Evening'],
    weatherBonus: ['sunny', 'cloudy'],
    preferredBaits: ['artificial_lure', 'surface_lure', 'small_shrimp'],
    minRodTier: 1,
    pullStrength: 0.52,
    burstFrequency: 0.72,
    stamina: 4.5,
    primaryHex: '#2f728f',
    secondaryHex: '#d5e5ea',
    accentHex: '#184257',
    habitatNote: 'Open bays, beaches & docks · All day',
    flavorText: 'Fast-swimming coastal fish striped with dark teal tiger markings along its back.',
  },
  clownfish: {
    id: 'clownfish',
    name: 'Coral Clownfish',
    scientificName: 'Amphiprion ocellaris',
    rarity: 'common',
    resistanceTier: 'small',
    cookableItemId: 'raw_snapper',
    minLengthCm: 9,
    maxLengthCm: 17,
    minWeightKg: 0.06,
    maxWeightKg: 0.22,
    baseWeight: 20,
    preferredZones: ['rocky_coast', 'shipwreck', 'beach_shore', 'freshwater'],
    preferredPeriods: ['Morning', 'Afternoon'],
    weatherBonus: ['sunny'],
    preferredBaits: ['small_shrimp', 'earthworms'],
    minRodTier: 1,
    pullStrength: 0.3,
    burstFrequency: 0.55,
    stamina: 2.6,
    primaryHex: '#eb6c25',
    secondaryHex: '#faf7f2',
    accentHex: '#1e1917',
    habitatNote: 'Rocky shallows & reef edges · Sunny',
    flavorText: 'Vibrant tangerine reef dweller easily spotted by its crisp pearl-white bands.',
  },
  butterflyfish: {
    id: 'butterflyfish',
    name: 'Golden Butterflyfish',
    scientificName: 'Chaetodon auriga',
    rarity: 'common',
    resistanceTier: 'small',
    cookableItemId: 'raw_trout',
    minLengthCm: 14,
    maxLengthCm: 24,
    minWeightKg: 0.14,
    maxWeightKg: 0.48,
    baseWeight: 19,
    preferredZones: ['rocky_coast', 'dock', 'beach_shore', 'patio_chair'],
    preferredPeriods: ['Morning', 'Afternoon'],
    weatherBonus: ['sunny', 'cloudy'],
    preferredBaits: ['small_shrimp', 'earthworms', 'artificial_lure'],
    minRodTier: 1,
    pullStrength: 0.36,
    burstFrequency: 0.5,
    stamina: 3.1,
    primaryHex: '#f2c138',
    secondaryHex: '#faf6e8',
    accentHex: '#202226',
    habitatNote: 'Clear coastal reefs & docks · Morning',
    flavorText: 'Graceful sun-yellow reef fish with a bold dark eye mask and delicate fins.',
  },
  red_snapper: {
    id: 'red_snapper',
    name: 'Island Red Snapper',
    scientificName: 'Lutjanus campechanus',
    rarity: 'uncommon',
    resistanceTier: 'medium',
    cookableItemId: 'raw_snapper',
    minLengthCm: 34,
    maxLengthCm: 70,
    minWeightKg: 1.5,
    maxWeightKg: 7.4,
    baseWeight: 15,
    preferredZones: ['dock', 'beach_shore', 'shipwreck', 'patio_chair', 'rocky_coast'],
    preferredPeriods: ['Morning', 'Evening', 'Night'],
    weatherBonus: ['cloudy', 'rain'],
    preferredBaits: ['small_shrimp', 'earthworms', 'artificial_lure'],
    minRodTier: 1,
    pullStrength: 0.72,
    burstFrequency: 0.78,
    stamina: 6.2,
    primaryHex: '#cf483b',
    secondaryHex: '#f0c9bf',
    accentHex: '#962921',
    habitatNote: 'Docks, beaches & shipwreck · Dawn/Dusk',
    flavorText: 'A prized island table fish with rosy crimson scales and firm, sweet meat.',
  },
  silver_seabass: {
    id: 'silver_seabass',
    name: 'Silver Sea Bass',
    scientificName: 'Lates calcarifer',
    rarity: 'uncommon',
    resistanceTier: 'medium',
    cookableItemId: 'raw_seabass',
    minLengthCm: 36,
    maxLengthCm: 78,
    minWeightKg: 1.8,
    maxWeightKg: 8.6,
    baseWeight: 15,
    preferredZones: ['freshwater', 'dock', 'beach_shore', 'patio_chair'],
    preferredPeriods: ['Morning', 'Evening', 'Night'],
    weatherBonus: ['rain', 'cloudy'],
    preferredBaits: ['earthworms', 'artificial_lure', 'surface_lure'],
    minRodTier: 1,
    pullStrength: 0.78,
    burstFrequency: 0.82,
    stamina: 6.8,
    primaryHex: '#8ea3b0',
    secondaryHex: '#e6eef2',
    accentHex: '#4f6473',
    habitatNote: 'Freshwater lagoons & calm bays · Rain/Evening',
    flavorText: 'Adapts effortlessly between tranquil island lagoons and coastal surf.',
  },
  coral_grouper: {
    id: 'coral_grouper',
    name: 'Spotted Coral Grouper',
    scientificName: 'Cephalopholis miniata',
    rarity: 'uncommon',
    resistanceTier: 'medium',
    cookableItemId: 'raw_trout',
    minLengthCm: 40,
    maxLengthCm: 88,
    minWeightKg: 2.6,
    maxWeightKg: 12.8,
    baseWeight: 13,
    preferredZones: ['rocky_coast', 'shipwreck', 'freshwater', 'boat'],
    preferredPeriods: ['Afternoon', 'Evening'],
    weatherBonus: ['cloudy', 'rain'],
    preferredBaits: ['small_shrimp', 'small_baitfish', 'deep_water_lure'],
    minRodTier: 1,
    pullStrength: 0.92,
    burstFrequency: 0.65,
    stamina: 7.5,
    primaryHex: '#a84432',
    secondaryHex: '#e8b38c',
    accentHex: '#3fa9c4',
    habitatNote: 'Rocky outcrops & shipwreck · Afternoon',
    flavorText: 'Stout ambush predator speckled with jewel-like turquoise reef spots.',
  },
  barracuda: {
    id: 'barracuda',
    name: 'Great Barracuda',
    scientificName: 'Sphyraena barracuda',
    rarity: 'rare',
    resistanceTier: 'large',
    cookableItemId: 'raw_trevally',
    minLengthCm: 70,
    maxLengthCm: 145,
    minWeightKg: 5.5,
    maxWeightKg: 23.0,
    baseWeight: 8,
    preferredZones: ['boat', 'shipwreck', 'rocky_coast', 'dock'],
    preferredPeriods: ['Morning', 'Evening'],
    weatherBonus: ['sunny', 'cloudy'],
    preferredBaits: ['small_baitfish', 'surface_lure', 'artificial_lure'],
    minRodTier: 1,
    pullStrength: 1.18,
    burstFrequency: 1.05,
    stamina: 8.8,
    primaryHex: '#6c8596',
    secondaryHex: '#dde7ed',
    accentHex: '#2f414d',
    habitatNote: 'Boat channels & shipwreck · Dawn/Dusk',
    flavorText: 'Lightning-fast silver torpedo capable of explosive runs when hooked.',
  },
  reef_lionfish: {
    id: 'reef_lionfish',
    name: 'Crimson Lionfish',
    scientificName: 'Pterois volitans',
    rarity: 'rare',
    resistanceTier: 'medium',
    cookableItemId: 'raw_snapper',
    minLengthCm: 22,
    maxLengthCm: 40,
    minWeightKg: 0.55,
    maxWeightKg: 2.1,
    baseWeight: 8,
    preferredZones: ['shipwreck', 'rocky_coast'],
    preferredPeriods: ['Evening', 'Night'],
    weatherBonus: ['cloudy', 'rain'],
    preferredBaits: ['deep_water_lure', 'small_shrimp'],
    minRodTier: 1,
    pullStrength: 0.85,
    burstFrequency: 0.9,
    stamina: 6.4,
    primaryHex: '#9c2c2c',
    secondaryHex: '#f5ead6',
    accentHex: '#591616',
    habitatNote: 'Shipwreck hull & coral rocks · Dusk/Night',
    flavorText: 'An ornate twilight hunter fanned with dramatic zebra-striped spines.',
  },
  yellowfin_tuna: {
    id: 'yellowfin_tuna',
    name: 'Yellowfin Tuna',
    scientificName: 'Thunnus albacares',
    rarity: 'rare',
    resistanceTier: 'large',
    cookableItemId: 'raw_mahi',
    minLengthCm: 84,
    maxLengthCm: 168,
    minWeightKg: 13.0,
    maxWeightKg: 46.0,
    baseWeight: 7,
    preferredZones: ['boat', 'dock', 'rocky_coast'],
    preferredPeriods: ['Morning', 'Afternoon'],
    weatherBonus: ['rain', 'thunderstorm', 'cloudy'],
    preferredBaits: ['small_baitfish', 'surface_lure', 'deep_water_lure'],
    minRodTier: 2,
    pullStrength: 1.38,
    burstFrequency: 0.95,
    stamina: 10.5,
    primaryHex: '#244b7a',
    secondaryHex: '#d9e5ee',
    accentHex: '#f2c738',
    habitatNote: 'Deep boat waters & storms · Spinning Rod+',
    flavorText: 'Relentless blue-water powerhouse crowned with radiant golden sickle fins.',
  },
  moray_eel: {
    id: 'moray_eel',
    name: 'Emerald Moray Eel',
    scientificName: 'Gymnothorax funebris',
    rarity: 'legendary',
    resistanceTier: 'legendary',
    cookableItemId: 'raw_seabass',
    minLengthCm: 98,
    maxLengthCm: 192,
    minWeightKg: 6.5,
    maxWeightKg: 21.0,
    baseWeight: 4,
    preferredZones: ['shipwreck', 'rocky_coast'],
    preferredPeriods: ['Evening', 'Night'],
    weatherBonus: ['rain', 'thunderstorm'],
    preferredBaits: ['deep_water_lure', 'small_baitfish'],
    minRodTier: 2,
    pullStrength: 1.48,
    burstFrequency: 1.0,
    stamina: 11.2,
    primaryHex: '#3f7349',
    secondaryHex: '#99b86c',
    accentHex: '#1f4028',
    habitatNote: 'Shipwreck shadows & rocky crevices · Night',
    flavorText: 'Elusive sinuous giant that emerges from sunken timbers after sundown.',
  },
  spotted_stingray: {
    id: 'spotted_stingray',
    name: 'Spotted Eagle Stingray',
    scientificName: 'Aetobatus narinari',
    rarity: 'legendary',
    resistanceTier: 'legendary',
    cookableItemId: 'raw_mahi',
    minLengthCm: 92,
    maxLengthCm: 184,
    minWeightKg: 15.0,
    maxWeightKg: 54.0,
    baseWeight: 3.5,
    preferredZones: ['boat', 'shipwreck', 'beach_shore'],
    preferredPeriods: ['Evening', 'Night', 'Morning'],
    weatherBonus: ['thunderstorm', 'rain', 'sunny'],
    preferredBaits: ['deep_water_lure', 'small_baitfish', 'small_shrimp'],
    minRodTier: 2,
    pullStrength: 1.56,
    burstFrequency: 0.78,
    stamina: 12.0,
    primaryHex: '#2f455c',
    secondaryHex: '#ebf0f5',
    accentHex: '#cfe0eb',
    habitatNote: 'Deep open ocean & sunset shoals · Spinning Rod+',
    flavorText: 'Majestic wing-gliding ocean legend patterned in starry pearl spots.',
  },
};

export const FISH_SPECIES_ORDER: readonly FishSpeciesId[] = [
  'sardine',
  'mackerel',
  'clownfish',
  'butterflyfish',
  'red_snapper',
  'silver_seabass',
  'coral_grouper',
  'barracuda',
  'reef_lionfish',
  'yellowfin_tuna',
  'moray_eel',
  'spotted_stingray',
];

export const FISHING_ACHIEVEMENTS: readonly FishingAchievement[] = [
  { id: 'first_catch', title: 'First Island Catch', description: 'Land your very first fish on the island.' },
  { id: 'catch_and_release', title: 'Gentle Angler', description: 'Release a caught fish back into the water.' },
  { id: 'five_species', title: 'Reef Naturalist', description: 'Discover 5 distinct fish species.' },
  { id: 'trophy_hunter', title: 'Trophy Catch', description: 'Land a trophy-sized specimen.' },
  { id: 'rare_catch', title: 'Deep Water Prize', description: 'Catch a Rare or Legendary fish species.' },
  { id: 'master_angler', title: 'Island Master Angler', description: 'Discover all 12 fish species in your journal.' },
];

export function createInitialFishingJournal(): FishingJournalState {
  const records = {} as Record<FishSpeciesId, FishSpeciesRecord>;
  for (const id of FISH_SPECIES_ORDER) {
    records[id] = {
      speciesId: id,
      discovered: false,
      caughtCount: 0,
      releasedCount: 0,
      bestLengthCm: 0,
      bestWeightKg: 0,
      trophyCount: 0,
      firstCaughtAt: null,
    };
  }

  const baitCounts = {} as Record<FishingBaitId, number>;
  for (const bid of FISHING_BAIT_ORDER) {
    baitCounts[bid] = FISHING_BAITS[bid].initialCount;
  }

  const rodDurability = {} as Record<FishingRodId, number>;
  for (const rid of FISHING_ROD_ORDER) {
    rodDurability[rid] = FISHING_RODS[rid].durability;
  }

  return {
    equippedRodId: 'basic_wooden',
    unlockedRodIds: ['basic_wooden'],
    rodDurability,
    selectedBaitId: 'earthworms',
    baitCounts,
    totalCaught: 0,
    totalReleased: 0,
    largestFishName: null,
    largestFishLengthCm: 0,
    heaviestFishName: null,
    heaviestFishWeightKg: 0,
    records,
    achievements: [],
  };
}

/**
 * Safely hydrates a saved fishing journal (including legacy saves that lack fishingJournal).
 */
export function sanitizeFishingJournal(raw?: Partial<FishingJournalState> | null): FishingJournalState {
  const base = createInitialFishingJournal();
  if (!raw || typeof raw !== 'object') return base;

  const unlockedSet = new Set<FishingRodId>(['basic_wooden']);
  if (Array.isArray(raw.unlockedRodIds)) {
    for (const id of raw.unlockedRodIds) {
      if (id in FISHING_RODS) unlockedSet.add(id as FishingRodId);
    }
  }
  const unlockedRodIds = FISHING_ROD_ORDER.filter((id) => unlockedSet.has(id));
  const equippedRodId =
    raw.equippedRodId && unlockedSet.has(raw.equippedRodId) ? raw.equippedRodId : 'basic_wooden';

  const selectedBaitId =
    raw.selectedBaitId && raw.selectedBaitId in FISHING_BAITS ? raw.selectedBaitId : 'earthworms';

  const baitCounts = { ...base.baitCounts };
  if (raw.baitCounts && typeof raw.baitCounts === 'object') {
    for (const bid of FISHING_BAIT_ORDER) {
      const val = raw.baitCounts[bid];
      if (typeof val === 'number' && Number.isFinite(val)) {
        baitCounts[bid] = FISHING_BAITS[bid].consumable ? Math.max(0, Math.round(val)) : 1;
      }
    }
  }

  const rodDurability = { ...base.rodDurability };
  if (raw.rodDurability && typeof raw.rodDurability === 'object') {
    for (const rid of FISHING_ROD_ORDER) {
      const val = raw.rodDurability[rid];
      if (typeof val === 'number' && Number.isFinite(val)) {
        rodDurability[rid] = Math.max(0, Math.min(FISHING_RODS[rid].durability, Math.round(val)));
      }
    }
  }

  const records = { ...base.records };
  if (raw.records && typeof raw.records === 'object') {
    for (const sid of FISH_SPECIES_ORDER) {
      const r = raw.records[sid];
      if (r && typeof r === 'object') {
        records[sid] = {
          speciesId: sid,
          discovered: Boolean(r.discovered),
          caughtCount: Math.max(0, Number(r.caughtCount) || 0),
          releasedCount: Math.max(0, Number(r.releasedCount) || 0),
          bestLengthCm: Math.max(0, Number(r.bestLengthCm) || 0),
          bestWeightKg: Math.max(0, Number(r.bestWeightKg) || 0),
          trophyCount: Math.max(0, Number(r.trophyCount) || 0),
          firstCaughtAt: typeof r.firstCaughtAt === 'number' ? r.firstCaughtAt : null,
        };
      }
    }
  }

  return {
    equippedRodId,
    unlockedRodIds,
    rodDurability,
    selectedBaitId,
    baitCounts,
    totalCaught: Math.max(0, Number(raw.totalCaught) || 0),
    totalReleased: Math.max(0, Number(raw.totalReleased) || 0),
    largestFishName: typeof raw.largestFishName === 'string' ? raw.largestFishName : null,
    largestFishLengthCm: Math.max(0, Number(raw.largestFishLengthCm) || 0),
    heaviestFishName: typeof raw.heaviestFishName === 'string' ? raw.heaviestFishName : null,
    heaviestFishWeightKg: Math.max(0, Number(raw.heaviestFishWeightKg) || 0),
    records,
    achievements: Array.isArray(raw.achievements)
      ? raw.achievements.filter((a): a is string => typeof a === 'string')
      : [],
  };
}

export function getDiscoveredSpeciesCount(journal: FishingJournalState): number {
  let count = 0;
  for (const sid of FISH_SPECIES_ORDER) {
    if (journal.records[sid]?.discovered) count += 1;
  }
  return count;
}

export function getJournalCompletionPercent(journal: FishingJournalState): number {
  return Math.round((getDiscoveredSpeciesCount(journal) / FISH_SPECIES_ORDER.length) * 100);
}

export interface FreshwaterSpotLike {
  x: number;
  z: number;
  radius: number;
  waterY: number;
}

export interface CastValidationContext {
  originX: number;
  originZ: number;
  dirX: number;
  dirZ: number;
  power: number; // 0..1
  maxCastDist: number;
  waterLevel: number;
  groundHeightAt: (x: number, z: number) => number;
  freshwaterSpots: readonly FreshwaterSpotLike[];
  isSeatedOnPatio: boolean;
  isOnDock: boolean;
  isOnStationaryBoat: boolean;
  shipwreckPos: { x: number; z: number };
  rockyZones?: readonly { x: number; z: number; radius: number }[];
  blockingBoxes?: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[];
}

export interface CastValidationResult {
  valid: boolean;
  landingX: number;
  landingY: number;
  landingZ: number;
  waterDepth: number;
  isFreshwater: boolean;
  zone: FishingZoneId;
  reason?: string;
}

export function detectFishingZone(params: {
  playerX: number;
  playerZ: number;
  landingX: number;
  landingZ: number;
  isFreshwater: boolean;
  isSeatedOnPatio: boolean;
  isOnDock: boolean;
  isOnStationaryBoat: boolean;
  shipwreckPos: { x: number; z: number };
  rockyZones?: readonly { x: number; z: number; radius: number }[];
}): FishingZoneId {
  if (params.isOnStationaryBoat) return 'boat';
  if (params.isSeatedOnPatio) return 'patio_chair';
  if (params.isFreshwater) return 'freshwater';
  if (params.isOnDock) return 'dock';

  const distWreck = Math.hypot(
    params.landingX - params.shipwreckPos.x,
    params.landingZ - params.shipwreckPos.z,
  );
  const playerWreck = Math.hypot(
    params.playerX - params.shipwreckPos.x,
    params.playerZ - params.shipwreckPos.z,
  );
  if (distWreck < 26 || playerWreck < 24) return 'shipwreck';

  if (params.rockyZones) {
    for (const rz of params.rockyZones) {
      if (
        Math.hypot(params.landingX - rz.x, params.landingZ - rz.z) < rz.radius ||
        Math.hypot(params.playerX - rz.x, params.playerZ - rz.z) < rz.radius + 4
      ) {
        return 'rocky_coast';
      }
    }
  }

  return 'beach_shore';
}

function segmentHitsBox2D(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
): boolean {
  const steps = 10;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) {
      return true;
    }
  }
  return false;
}

/**
 * Validates that a cast lands cleanly on open ocean or freshwater (never dry land or through solid walls).
 */
export function validateWaterCastTarget(ctx: CastValidationContext): CastValidationResult {
  const len = Math.hypot(ctx.dirX, ctx.dirZ);
  const nx = len > 0.0001 ? ctx.dirX / len : 0;
  const nz = len > 0.0001 ? ctx.dirZ / len : 1;

  const clampedPower = Math.max(0.15, Math.min(1, ctx.power));
  // Sitting on the ocean-facing patio gives a long arc out to the south surf when facing south
  const minDist = ctx.isSeatedOnPatio ? 22 : 4.5;
  const effectiveMax = ctx.isSeatedOnPatio ? Math.max(30, ctx.maxCastDist + 14) : ctx.maxCastDist;
  const desiredDist = minDist + clampedPower * (effectiveMax - minDist);

  // Sample desired point first, then scan outward/inward slightly for clean water surface
  const candidateOffsets = [0, 2.2, -2.0, 4.4, -4.0, 7.0];
  for (const offset of candidateOffsets) {
    const dist = Math.max(3.5, Math.min(effectiveMax + 4, desiredDist + offset));
    const lx = ctx.originX + nx * dist;
    const lz = ctx.originZ + nz * dist;

    // Prevent casting through solid cabin walls (unless seated on the open front patio casting outward)
    if (!ctx.isSeatedOnPatio && ctx.blockingBoxes) {
      let blocked = false;
      for (const box of ctx.blockingBoxes) {
        if (segmentHitsBox2D(ctx.originX, ctx.originZ, lx, lz, box)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
    }

    // 1. Check freshwater ponds / lagoons / waterholes
    for (const spot of ctx.freshwaterSpots) {
      const fd = Math.hypot(lx - spot.x, lz - spot.z);
      if (fd <= spot.radius * 0.96) {
        const bedY = ctx.groundHeightAt(lx, lz);
        const depth = Math.max(0.45, spot.waterY - bedY);
        const zone = detectFishingZone({
          playerX: ctx.originX,
          playerZ: ctx.originZ,
          landingX: lx,
          landingZ: lz,
          isFreshwater: true,
          isSeatedOnPatio: ctx.isSeatedOnPatio,
          isOnDock: ctx.isOnDock,
          isOnStationaryBoat: ctx.isOnStationaryBoat,
          shipwreckPos: ctx.shipwreckPos,
          rockyZones: ctx.rockyZones,
        });
        return {
          valid: true,
          landingX: lx,
          landingY: spot.waterY,
          landingZ: lz,
          waterDepth: depth,
          isFreshwater: true,
          zone,
        };
      }
    }

    // 2. Check open ocean surface
    const bedY = ctx.groundHeightAt(lx, lz);
    if (bedY < ctx.waterLevel - 0.14) {
      const depth = ctx.waterLevel - bedY;
      const zone = detectFishingZone({
        playerX: ctx.originX,
        playerZ: ctx.originZ,
        landingX: lx,
        landingZ: lz,
        isFreshwater: false,
        isSeatedOnPatio: ctx.isSeatedOnPatio,
        isOnDock: ctx.isOnDock,
        isOnStationaryBoat: ctx.isOnStationaryBoat,
        shipwreckPos: ctx.shipwreckPos,
        rockyZones: ctx.rockyZones,
      });
      return {
        valid: true,
        landingX: lx,
        landingY: ctx.waterLevel,
        landingZ: lz,
        waterDepth: depth,
        isFreshwater: false,
        zone,
      };
    }
  }

  return {
    valid: false,
    landingX: ctx.originX + nx * desiredDist,
    landingY: ctx.groundHeightAt(ctx.originX + nx * desiredDist, ctx.originZ + nz * desiredDist),
    landingZ: ctx.originZ + nz * desiredDist,
    waterDepth: 0,
    isFreshwater: false,
    zone: 'beach_shore',
    reason: ctx.isSeatedOnPatio
      ? 'Aim south toward the open ocean bay to cast from the patio.'
      : 'Aim toward open ocean, a wooden dock, or a freshwater pond to cast.',
  };
}

export function computeBiteWaitSeconds(params: {
  zone: FishingZoneId;
  baitId: FishingBaitId;
  period: TimePeriod;
  weather: WeatherType;
  randVal: number;
}): number {
  const bait = FISHING_BAITS[params.baitId];
  let base = 4.2 + Math.max(0, Math.min(1, params.randVal)) * 5.6; // Relaxed 4.2–9.8s range
  base *= bait.biteSpeedMult;
  if (bait.preferredZones.includes(params.zone)) {
    base *= 0.86;
  }
  if (params.period === 'Morning' || params.period === 'Evening') {
    base *= 0.88; // Golden-hour fish are more active
  }
  if (params.weather === 'rain') {
    base *= 0.9; // Gentle tropical rain brings fish to the surface
  }
  return Math.max(2.6, Math.min(11.5, base));
}

export function rollFishSpecies(params: {
  zone: FishingZoneId;
  waterDepth: number;
  period: TimePeriod;
  weather: WeatherType;
  rodId: FishingRodId;
  baitId: FishingBaitId;
  randVal: number;
}): FishSpeciesId {
  const rod = FISHING_RODS[params.rodId];
  const bait = FISHING_BAITS[params.baitId];
  const entries: { id: FishSpeciesId; weight: number }[] = [];

  for (const sid of FISH_SPECIES_ORDER) {
    const sp = FISH_SPECIES[sid];
    if (sp.minRodTier > rod.tier) continue;

    let w = sp.baseWeight;
    const zoneMatch = sp.preferredZones.includes(params.zone);
    w *= zoneMatch ? 2.6 : 0.25;

    if (sp.preferredPeriods.includes(params.period)) w *= 1.45;
    if (sp.weatherBonus.includes(params.weather)) w *= 1.35;
    if (sp.preferredBaits.includes(params.baitId) || bait.targetSpecies.includes(sid)) {
      w *= 1.85;
    }

    // Deep water favors larger/rarer species; shallow favors reef/small species
    if (params.waterDepth >= 2.1 && (sp.rarity === 'rare' || sp.rarity === 'legendary')) {
      w *= 1.5;
    } else if (params.waterDepth < 1.1 && sp.resistanceTier === 'small') {
      w *= 1.35;
    }

    if (sp.rarity === 'rare' || sp.rarity === 'legendary') {
      w *= bait.rareBonus * (1 + (rod.tier - 1) * 0.22);
    }

    entries.push({ id: sid, weight: Math.max(0.2, w) });
  }

  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.max(0, Math.min(0.9999, params.randVal)) * total;
  for (const e of entries) {
    r -= e.weight;
    if (r <= 0) return e.id;
  }
  return entries[0]?.id ?? 'red_snapper';
}

export function generateFishSpecimen(
  speciesId: FishSpeciesId,
  zone: FishingZoneId,
  randLen: number,
  randWtNoise = 0.5,
): CaughtFishSpecimen {
  const sp = FISH_SPECIES[speciesId];
  // Bell-skewed realistic size distribution (mostly mid-size, occasional huge trophy!)
  const u = Math.max(0, Math.min(1, randLen));
  const skewed = u < 0.82 ? Math.pow(u / 0.82, 1.15) * 0.78 : 0.78 + ((u - 0.82) / 0.18) * 0.22;
  const lengthCm = Math.round((sp.minLengthCm + skewed * (sp.maxLengthCm - sp.minLengthCm)) * 10) / 10;

  // Weight correlates nonlinearly with length + subtle natural variation
  const wtFactor = Math.max(0, Math.min(1, Math.pow(skewed, 1.35) + (randWtNoise - 0.5) * 0.12));
  const weightKg =
    Math.round((sp.minWeightKg + wtFactor * (sp.maxWeightKg - sp.minWeightKg)) * 100) / 100;

  const isTrophy = skewed >= 0.84;

  return {
    speciesId,
    name: sp.name,
    rarity: sp.rarity,
    lengthCm,
    weightKg,
    isTrophy,
    zone,
    cookableItemId: sp.cookableItemId,
  };
}

export interface FishingFightState {
  reelProgress: number; // 0..1
  lineTension: number; // 0..1 (>= 1 snaps line)
  fishStamina: number; // 0..1 (depletes over fight, making surges gentler)
  fishBehavior: 'resting' | 'pulling' | 'darting';
  behaviorTimer: number;
  slackTimer: number;
  dartDir: number; // -1..+1 lateral movement
}

export function createInitialFishingFight(speciesId: FishSpeciesId): FishingFightState {
  const sp = FISH_SPECIES[speciesId];
  return {
    reelProgress: 0.16,
    lineTension: 0.24,
    fishStamina: 1.0,
    fishBehavior: sp.resistanceTier === 'small' ? 'pulling' : 'darting',
    behaviorTimer: 1.1,
    slackTimer: 0,
    dartDir: 1,
  };
}

export function stepFishingFight(
  state: FishingFightState,
  params: {
    dt: number;
    reelingInput: boolean;
    rodId: FishingRodId;
    speciesId: FishSpeciesId;
    specimenWeightKg: number;
    randVal: number;
  },
): {
  next: FishingFightState;
  outcome: 'fighting' | 'caught' | 'line_snapped' | 'escaped_slack';
} {
  const dt = Math.max(0.001, Math.min(0.05, params.dt));
  const rod = FISHING_RODS[params.rodId];
  const sp = FISH_SPECIES[params.speciesId];

  let behavior = state.fishBehavior;
  let behaviorTimer = state.behaviorTimer - dt;
  let dartDir = state.dartDir;

  // Transition fish between surging, pulling, and resting windows
  if (behaviorTimer <= 0) {
    const tiredBias = 1 - state.fishStamina;
    if (params.randVal < 0.34 + tiredBias * 0.34) {
      behavior = 'resting';
      behaviorTimer = 1.1 + params.randVal * 1.1;
    } else if (params.randVal < 0.72) {
      behavior = 'pulling';
      behaviorTimer = 0.9 + params.randVal * 0.9;
    } else {
      behavior = 'darting';
      behaviorTimer = 0.75 + params.randVal * 0.75;
      dartDir = state.dartDir >= 0 ? -1 : 1;
    }
  }

  // Weight & strength relative to rod capacity (always fair, relaxing, never unfair)
  const weightOverload = Math.max(1, params.specimenWeightKg / Math.max(4, rod.maxFishWeightKg));
  const staminaFactor = 0.45 + state.fishStamina * 0.55;
  const behaviorPull =
    behavior === 'darting' ? 1.38 : behavior === 'pulling' ? 0.96 : 0.32;
  const effectivePull = (sp.pullStrength * behaviorPull * staminaFactor * weightOverload) / rod.lineStrength;

  let lineTension = state.lineTension;
  let reelProgress = state.reelProgress;
  let slackTimer = state.slackTimer;
  let fishStamina = state.fishStamina;

  if (params.reelingInput) {
    slackTimer = Math.max(0, slackTimer - dt * 2.5);
    // Tension rises faster if reeling hard during a darting surge, gently during rest
    const tensionGain = (0.28 + effectivePull * 0.46) * dt;
    lineTension = Math.min(1.05, lineTension + tensionGain);

    // Reel speed feels brisk during rest, steady during pull, slower during dart
    const resistanceDrag = behavior === 'darting' ? 0.55 : behavior === 'pulling' ? 0.85 : 1.35;
    const progressGain = (0.24 * rod.reelSpeed * resistanceDrag) / (0.65 + sp.pullStrength * 0.35);
    reelProgress = Math.min(1, reelProgress + progressGain * dt);
    fishStamina = Math.max(0.12, fishStamina - (dt / Math.max(2.5, sp.stamina)) * 1.15);
  } else {
    // Releasing eases tension smoothly while keeping relaxing margin before slack escape
    const bleedRate = 0.62 * (behavior === 'resting' ? 1.2 : 0.88);
    lineTension = Math.max(0, lineTension - bleedRate * dt);
    const pullBack = behavior === 'darting' ? 0.095 : behavior === 'pulling' ? 0.045 : 0.008;
    reelProgress = Math.max(0.04, reelProgress - pullBack * effectivePull * dt);
    fishStamina = Math.max(0.12, fishStamina - (dt / Math.max(2.5, sp.stamina)) * 0.35);

    if (lineTension < 0.04) {
      slackTimer += dt;
    } else {
      slackTimer = Math.max(0, slackTimer - dt);
    }
  }

  const next: FishingFightState = {
    reelProgress,
    lineTension,
    fishStamina,
    fishBehavior: behavior,
    behaviorTimer,
    slackTimer,
    dartDir,
  };

  if (reelProgress >= 1) {
    return { next, outcome: 'caught' };
  }
  if (lineTension >= 1.0) {
    return { next, outcome: 'line_snapped' };
  }
  if (slackTimer >= 4.2) {
    return { next, outcome: 'escaped_slack' };
  }
  return { next, outcome: 'fighting' };
}

export function recordFishCatch(
  journal: FishingJournalState,
  specimen: CaughtFishSpecimen,
  action: 'keep' | 'release',
  nowMs = Date.now(),
): {
  journal: FishingJournalState;
  specimen: CaughtFishSpecimen;
  newlyUnlockedRods: FishingRodId[];
  newAchievements: FishingAchievement[];
} {
  const prevRec = journal.records[specimen.speciesId];
  const isNewSpecies = !prevRec.discovered;
  const isNewRecordLength = specimen.lengthCm > prevRec.bestLengthCm;
  const isNewRecordWeight = specimen.weightKg > prevRec.bestWeightKg;

  const updatedRecord: FishSpeciesRecord = {
    ...prevRec,
    discovered: true,
    caughtCount: prevRec.caughtCount + 1,
    releasedCount: prevRec.releasedCount + (action === 'release' ? 1 : 0),
    bestLengthCm: Math.max(prevRec.bestLengthCm, specimen.lengthCm),
    bestWeightKg: Math.max(prevRec.bestWeightKg, specimen.weightKg),
    trophyCount: prevRec.trophyCount + (specimen.isTrophy ? 1 : 0),
    firstCaughtAt: prevRec.firstCaughtAt ?? nowMs,
  };

  const nextRecords: Record<FishSpeciesId, FishSpeciesRecord> = {
    ...journal.records,
    [specimen.speciesId]: updatedRecord,
  };

  const totalCaught = journal.totalCaught + 1;
  const totalReleased = journal.totalReleased + (action === 'release' ? 1 : 0);

  let largestFishName = journal.largestFishName;
  let largestFishLengthCm = journal.largestFishLengthCm;
  if (specimen.lengthCm > largestFishLengthCm) {
    largestFishLengthCm = specimen.lengthCm;
    largestFishName = specimen.name;
  }

  let heaviestFishName = journal.heaviestFishName;
  let heaviestFishWeightKg = journal.heaviestFishWeightKg;
  if (specimen.weightKg > heaviestFishWeightKg) {
    heaviestFishWeightKg = specimen.weightKg;
    heaviestFishName = specimen.name;
  }

  // Count discovered species after this catch
  let discoveredCount = 0;
  for (const sid of FISH_SPECIES_ORDER) {
    if (nextRecords[sid].discovered) discoveredCount += 1;
  }

  // Check rod unlocks
  const unlockedSet = new Set<FishingRodId>(journal.unlockedRodIds);
  const newlyUnlockedRods: FishingRodId[] = [];
  for (const rid of FISHING_ROD_ORDER) {
    if (unlockedSet.has(rid)) continue;
    const spec = FISHING_RODS[rid];
    if (totalCaught >= spec.unlockMinTotalCatches || discoveredCount >= spec.unlockMinSpecies) {
      unlockedSet.add(rid);
      newlyUnlockedRods.push(rid);
    }
  }

  // Check fishing achievements
  const achSet = new Set<string>(journal.achievements);
  const newAchievements: FishingAchievement[] = [];
  const grantAch = (id: string) => {
    if (achSet.has(id)) return;
    const found = FISHING_ACHIEVEMENTS.find((a) => a.id === id);
    if (found) {
      achSet.add(id);
      newAchievements.push(found);
    }
  };

  if (totalCaught >= 1) grantAch('first_catch');
  if (action === 'release') grantAch('catch_and_release');
  if (discoveredCount >= 5) grantAch('five_species');
  if (specimen.isTrophy) grantAch('trophy_hunter');
  if (specimen.rarity === 'rare' || specimen.rarity === 'legendary') grantAch('rare_catch');
  if (discoveredCount >= FISH_SPECIES_ORDER.length) grantAch('master_angler');

  const nextJournal: FishingJournalState = {
    ...journal,
    unlockedRodIds: FISHING_ROD_ORDER.filter((id) => unlockedSet.has(id)),
    totalCaught,
    totalReleased,
    largestFishName,
    largestFishLengthCm,
    heaviestFishName,
    heaviestFishWeightKg,
    records: nextRecords,
    achievements: Array.from(achSet),
  };

  return {
    journal: nextJournal,
    specimen: {
      ...specimen,
      isNewSpecies,
      isNewRecordLength,
      isNewRecordWeight,
    },
    newlyUnlockedRods,
    newAchievements,
  };
}
