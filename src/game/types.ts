import type {
  CaughtFishSpecimen,
  FishingBaitId,
  FishingJournalState,
  FishingRodId,
  FishingZoneId,
  FishSpeciesId,
} from './fishingCatalog';

export type GamePhase = 'title' | 'explore' | 'playing' | 'paused';

export type WeatherType = 'sunny' | 'cloudy' | 'rain' | 'thunderstorm';

export type TimePeriod = 'Morning' | 'Afternoon' | 'Evening' | 'Night';

export type SurfaceType = 'ocean' | 'beach' | 'grass' | 'trail' | 'mountain' | 'freshwater' | 'wood';

export type ItemId =
  | 'stone_axe'
  | 'small_knife'
  | 'fire_starter'
  | 'fishing_rod'
  | 'fetch_stick'
  | 'branch'
  | 'dry_leaves'
  | 'firewood'
  | 'stone'
  | 'fishing_line'
  | 'fish_hook'
  | 'cooking_grill'
  | 'roasting_stick'
  | 'coconut'
  | 'raw_snapper'
  | 'raw_trout'
  | 'raw_mahi'
  | 'raw_trevally'
  | 'raw_seabass'
  | 'raw_crab'
  | 'cooked_snapper'
  | 'cooked_trout'
  | 'cooked_mahi'
  | 'cooked_trevally'
  | 'cooked_seabass'
  | 'cooked_crab'
  | 'old_compass'
  | 'ship_journal'
  | 'old_map'
  | 'tomato'
  | 'carrot'
  | 'sweet_corn'
  | 'pineapple'
  | 'mango'
  | 'fresh_egg'
  | 'goat_milk';

export interface ItemDefinition {
  id: ItemId;
  name: string;
  category: 'tool' | 'material' | 'food_raw' | 'food_cooked' | 'gear';
  description: string;
  roleClue: string;
  stackable: boolean;
  maxStack: number;
  accentColor: string;
  cookedId?: ItemId;
  fishColor?: number;
  fishLength?: number;
  energyRestore?: number;
}

export interface InventorySlot {
  id: ItemId;
  count: number;
}

export type CampfireStage = 'stones' | 'kindling' | 'lit';

export type CookingMethod = 'direct' | 'grill' | 'stick';

export interface CookingSlotState {
  fishId: ItemId;
  method: CookingMethod;
  progress: number; // 0 to 1
  done: boolean;
}

export interface CampfireData {
  id: string;
  x: number;
  y: number;
  z: number;
  stage: CampfireStage;
  fuel: number; // 0 to 100
  hasGrill: boolean;
  cooking: CookingSlotState | null;
}

export type DogBehaviorState =
  | 'FOLLOW'
  | 'SIT_CAMPFIRE'
  | 'LIE_DOWN'
  | 'SLEEP_HOUSE'
  | 'DRINK_WATER'
  | 'EAT_FOOD'
  | 'SNIFF'
  | 'PLAY_ROAM'
  | 'FETCH'
  | 'GREET_PET';

export interface DogStateData {
  x: number;
  y: number;
  z: number;
  yaw: number;
  behavior: DogBehaviorState;
  happiness: number; // 0 to 100
  thirst: number; // 0 to 100
  hunger: number; // 0 to 100
  stateTimer: number;
  hasBallInMouth: boolean;
}

export type FishingPhase =
  | 'idle'
  | 'charging'
  | 'casting'
  | 'waiting'
  | 'biting'
  | 'reeling'
  | 'caught';

export interface FishingStateData {
  phase: FishingPhase;
  rodRigged: boolean;
  timer: number;
  biteTimer: number;
  castPower: number; // 0..1 while charging
  castTargetValid: boolean;
  castTargetX: number;
  castTargetY: number;
  castTargetZ: number;
  castOriginX: number;
  castOriginY: number;
  castOriginZ: number;
  castFlightT: number; // 0..1 parabolic flight
  reelProgress: number; // 0..1
  lineTension: number; // 0..1
  fishStamina: number; // 0..1
  fishBehavior: 'resting' | 'pulling' | 'darting';
  fishDartDir: number;
  zone: FishingZoneId;
  waterDepth: number;
  isFreshwater: boolean;
  hookedFish: ItemId | null;
  hookedSpeciesId: FishSpeciesId | null;
  hookedSpecimen: CaughtFishSpecimen | null;
  bobberX: number;
  bobberY: number;
  bobberZ: number;
}

export interface HouseStateData {
  doorOpen: boolean;
  interiorLampOn: boolean;
  porchLampOn: boolean;
}

export interface RadioStation {
  id: string;
  name: string;
  url: string;
  tags: string;
  country: string;
  language: string;
  bitrate: number;
}

export interface RadioStateSnapshot {
  isPlaying: boolean;
  isLoadingStream: boolean;
  isFetchingList: boolean;
  currentStation: RadioStation | null;
  stations: RadioStation[];
  volume: number;
  activeCategory: string;
  error: string | null;
}

export interface InteractionPrompt {
  key: string;
  label: string;
  sublabel?: string;
  targetType:
    | 'pickup'
    | 'door'
    | 'lamp'
    | 'bed'
    | 'storage'
    | 'chair'
    | 'radio'
    | 'scooter'
    | 'boat'
    | 'ebike'
    | 'dog'
    | 'campfire'
    | 'tree'
    | 'freshwater'
    | 'ocean'
    | 'farm';
}

export interface HudSnapshot {
  phase: GamePhase;
  pointerLocked: boolean;
  day: number;
  timeOfDay: number; // 0..24 hours
  timeLabel: string;
  period: TimePeriod;
  weather: WeatherType;
  energy: number; // 0..100
  comfort: number; // 0..100
  equippedSlot: number; // 0..7
  hotbar: (InventorySlot | null)[];
  inventory: InventorySlot[];
  prompt: InteractionPrompt | null;
  dogBehavior: DogBehaviorState;
  dogHappiness: number;
  dogDistance: number;
  fishingPhase: FishingPhase;
  fishingReelProgress: number;
  fishingCastPower: number;
  fishingCastValid: boolean;
  fishingLineTension: number;
  fishingFishBehavior: 'resting' | 'pulling' | 'darting';
  fishingZone: FishingZoneId;
  fishingPendingCatch: CaughtFishSpecimen | null;
  fishingJournal: FishingJournalState;
  equippedRodId: FishingRodId;
  selectedBaitId: FishingBaitId;
  boatStationaryCanFish: boolean;
  rodRigged: boolean;
  isSeated: boolean;
  isSeatedOnPatio: boolean;
  birdEyeActive: boolean;
  selectedExploreIsland: 'home' | 'rainforest' | 'grassland' | null;
  currentIsland: 'home' | 'rainforest' | 'grassland' | 'ocean';
  carryingVolleyball: boolean;
  roastingProgress: number | null;
  toast: string | null;
  fishCaughtCount: number;
  campfiresLitCount: number;
  muted: boolean;
  inventoryOpen: boolean;
  inventoryTab: 'pouch' | 'fishing';
  radioOpen: boolean;
  radio: RadioStateSnapshot;
  gamepadConnected: boolean;
  gamepadName: string | null;
  isRidingScooter: boolean;
  scooterSpeedKmh: number;
  scooterBattery: number;
  scooterCharging: boolean;
  scooterAtDock: boolean;
  isDrivingBoat: boolean;
  boatSpeedKmh: number;
  boatBattery: number;
  boatCharging: boolean;
  boatX: number;
  boatZ: number;
  activeBikeIsland: 'rainforest' | 'grassland' | null;
  bikeSpeedKmh: number;
  bikeBattery: number;
  bikeCharging: boolean;
  rainforestBikeX: number;
  rainforestBikeZ: number;
  grasslandBikeX: number;
  grasslandBikeZ: number;
  playerHeadingDeg: number;
  playerX: number;
  playerZ: number;
  dogX: number;
  dogZ: number;
  scooterX: number;
  scooterZ: number;
  mapCampfires: { x: number; z: number; lit: boolean }[];
  hasSavedGame: boolean;
}

export interface VehicleSaveTransform {
  x: number;
  z: number;
  yaw: number;
  battery: number;
}

export interface IslandSaveData {
  version: number;
  savedAt: number;
  day: number;
  timeOfDay: number;
  weather: WeatherType;
  currentIsland?: 'home' | 'rainforest' | 'grassland' | 'ocean';
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    energy: number;
    comfort: number;
  };
  inventory: InventorySlot[];
  equippedSlot: number;
  rodRigged: boolean;
  fishingJournal?: FishingJournalState;
  campfires: CampfireData[];
  house: HouseStateData;
  dog: {
    x: number;
    z: number;
    happiness: number;
    hunger: number;
    thirst: number;
  };
  volleyball?: {
    x: number;
    y: number;
    z: number;
    yaw: number;
  };
  boat?: VehicleSaveTransform;
  rainforestBike?: VehicleSaveTransform;
  grasslandBike?: VehicleSaveTransform;
  stats: {
    fishCaughtCount: number;
    campfiresLitCount: number;
  };
}
