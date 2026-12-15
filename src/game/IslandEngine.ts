import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createIslandAudioEngine } from './audioEngine';
import { createBirdEyeCameraController } from './birdEyeCamera';
import { createCampfireVisualSystem } from './campfireSystem';
import { createDogCompanion } from './dogCompanion';
import { createDualSenseController } from './dualSenseController';
import { createFirstPersonHands } from './firstPersonHands';
import { createUnderwaterFishSystem } from './fishModels3D';
import {
  computeBiteWaitSeconds,
  createInitialFishingFight,
  createInitialFishingJournal,
  FISHING_BAIT_ORDER,
  FISHING_BAITS,
  FISHING_RODS,
  FISHING_ZONE_LABELS,
  generateFishSpecimen,
  recordFishCatch,
  rollFishSpecies,
  sanitizeFishingJournal,
  stepFishingFight,
  validateWaterCastTarget,
  type FishingBaitId,
  type FishingFightState,
  type FishingJournalState,
  type FishingRodId,
} from './fishingCatalog';
import { createFishingVisuals } from './fishingVisuals';
import { createSandFootprintSystem } from './sandFootprints';
import { getHouseRainShelterVolume, isPointUnderRainShelter } from './rainShelter';
import { createShipwreck, SHIPWRECK_POS } from './shipwreck';
import {
  createSolarScooter,
  SCOOTER_SHED_SPEC,
  type HandlebarGripWorldTransforms,
} from './solarScooter';
import { createIslandFarms } from './islandFarms';
import { ANIMAL_FARM_SPEC, VEGGIE_FARM_SPEC } from './farmLayout';
import {
  createElectricBike,
  type ElectricBikeId,
  type ElectricBikeRig,
} from './electricBike';
import { createElectricBoat } from './electricBoat';
import {
  getIslandIdForCoord,
  getNearestIslandMeta,
  ISLANDS_META,
  RAINFOREST_WATERFALL,
  type PlayableIslandId,
} from './islandsConfig';
import { computePinchPanGesture, detectMobileTouchUi } from './mobileControls';
import { createNewIslandsWildlife } from './newIslandsWildlife';
import { buildNewIslandsWorld } from './newIslandsWorld';
import { createVolleyballCompanion } from './volleyballCompanion';
import { createWildlifeSystem } from './wildlifeSystem';
import {
  addItem,
  advanceCampfireConstruction,
  applyCraftRecipe,
  consumeItem,
  CRAFT_RECIPES,
  createInitialInventory,
  formatTimeOfDay,
  getHotbarSlots,
  getItemCount,
  getTimePeriod,
  getWeatherProfile,
  isEdibleFood,
  isRawFish,
  ITEM_CATALOG,
  parseSaveData,
  SAVE_STORAGE_KEY,
  serializeSaveData,
  startCookingOnCampfire,
  stepCookingProgress,
} from './gameLogic';
import { buildCosyWoodenHouse } from './houseBuilder';
import { createAtmosphereAndOcean } from './oceanAndSky';
import { createPatioRadioPlayer } from './radioPlayer';
import {
  ALL_FRESHWATER_SPOTS,
  groundHeightAt,
  HOUSE_CENTER,
  HOUSE_FLOOR_Y,
  HOUSE_HALF_D,
  HOUSE_HALF_W,
  isInsideHouseFootprint,
  isSuitableForCampfire,
  surfaceTypeAt,
  WATER_LEVEL,
} from './terrainMath';
import { createProceduralTextures } from './textures';
import type {
  CampfireData,
  FishingStateData,
  GamePhase,
  HouseStateData,
  HudSnapshot,
  InteractionPrompt,
  InventorySlot,
  IslandSaveData,
  ItemId,
  RadioStation,
  WeatherType,
} from './types';
import { buildIslandWorld } from './worldBuilder';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _scooterGripWorld: HandlebarGripWorldTransforms = {
  leftPos: new THREE.Vector3(),
  leftQuat: new THREE.Quaternion(),
  rightPos: new THREE.Vector3(),
  rightQuat: new THREE.Quaternion(),
};
const _scooterGripTargets = {
  leftPos: _scooterGripWorld.leftPos,
  leftQuat: _scooterGripWorld.leftQuat,
  rightPos: _scooterGripWorld.rightPos,
  rightQuat: _scooterGripWorld.rightQuat,
  throttleInput: 0,
  speed: 0,
};
const _move = new THREE.Vector3();
const _rodTip = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _tempPos = new THREE.Vector3();
const _fpCamPos = new THREE.Vector3();
const _fpCamQuat = new THREE.Quaternion();
const _ballPos = new THREE.Vector3();

const EYE_HEIGHT = 1.66;
const WALK_SPEED = 4.6;
const RUN_SPEED = 7.4;
const JUMP_SPEED = 5.8;
const GRAVITY = 15.5;

export interface IslandEngineApi {
  startGame: (loadSaved?: boolean) => void;
  enterExploreWorld: () => void;
  exitExploreWorld: () => void;
  selectExploreIsland: (islandId: PlayableIslandId | null) => void;
  resumeGame: () => void;
  pauseGame: () => void;
  returnToTitle: () => void;
  toggleInventory: () => void;
  openFishingJournal: () => void;
  setInventoryTab: (tab: 'pouch' | 'fishing') => void;
  equipFishingRod: (rodId: FishingRodId) => void;
  selectFishingBait: (baitId: FishingBaitId) => void;
  cycleFishingBait: () => void;
  restockBait: () => void;
  resolvePendingCatch: (action: 'keep' | 'release') => void;
  toggleBoatFishing: () => void;
  toggleRadio: () => void;
  toggleBirdEye: () => void;
  resetBirdEye: () => void;
  radioPlayStation: (station: RadioStation) => void;
  radioTogglePlay: () => void;
  radioNext: () => void;
  radioPrev: () => void;
  radioSetVolume: (vol: number) => void;
  radioLoadStations: (query?: string, category?: string) => void;
  selectHotbarSlot: (index: number) => void;
  craftRecipe: (recipeId: string) => void;
  useInventoryItem: (itemId: ItemId) => void;
  setWeather: (weather: WeatherType) => void;
  setTimeOfDay: (hour: number) => void;
  toggleMute: () => void;
  saveProgress: () => void;
  resetSave: () => void;
  callDog: () => void;
  buildCampfireAtFeet: () => void;
  setTouchMove: (x: number, y: number, sprint: boolean) => void;
  touchLookDelta: (dx: number, dy: number) => void;
  triggerJump: () => void;
  triggerInteract: () => void;
  setPrimaryActionHeld: (held: boolean) => void;
  triggerSecondaryAction: () => void;
  dispose: () => void;
}

export function createIslandEngine(
  container: HTMLElement,
  onHudUpdate: (snapshot: HudSnapshot) => void,
): IslandEngineApi {
  // 1. Software WebGL Detection (renderer string only)
  const isSoftwareGl = (() => {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  })();

  // 2. Renderer, Scene, Camera, RoomEnvironment
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const isMobileLike = detectMobileTouchUi();
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isMobileLike ? 1.5 : 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.setAttribute('data-testid', 'island-canvas');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    68,
    (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
    0.06,
    2400,
  );
  scene.add(camera);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.52;
  pmrem.dispose();

  // 3. Build World, Ocean, Sky, Cosy House, Hands, Dog, Campfires, Fishing, Audio
  const textures = createProceduralTextures(renderer);
  const atmosphere = createAtmosphereAndOcean(scene, isSoftwareGl);
  const world = buildIslandWorld(scene, textures);
  const newWorld = buildNewIslandsWorld(scene, textures);
  const footprints = createSandFootprintSystem(scene, textures);
  const house = buildCosyWoodenHouse(scene, textures, isSoftwareGl);
  const hands = createFirstPersonHands(camera, textures, {
    onLoadError: (errMsg) => {
      showToast(`Hand model load error: ${errMsg}`, 8.0);
    },
  });
  const dog = createDogCompanion(scene, textures, { x: 0.75, z: 19.3 });
  const scooter = createSolarScooter(scene, textures);
  const boat = createElectricBoat(scene, textures);
  const rfBikeSpawn = ISLANDS_META.rainforest.bikeSpawn!;
  const glBikeSpawn = ISLANDS_META.grassland.bikeSpawn!;
  const rainforestBike: ElectricBikeRig = createElectricBike(scene, textures, {
    id: 'rainforest',
    label: 'Rainforest Trail E-Bike',
    spawnX: rfBikeSpawn.x,
    spawnZ: rfBikeSpawn.z,
    spawnYaw: rfBikeSpawn.yaw,
    frameHex: 0x386144,
    accentHex: 0xd9963c,
    tireWidth: 0.068,
  });
  const grasslandBike: ElectricBikeRig = createElectricBike(scene, textures, {
    id: 'grassland',
    label: 'Grassland Cruiser E-Bike',
    spawnX: glBikeSpawn.x,
    spawnZ: glBikeSpawn.z,
    spawnYaw: glBikeSpawn.yaw,
    frameHex: 0xbf5a32,
    accentHex: 0xe6bf65,
    tireWidth: 0.056,
  });
  const wildlife = createWildlifeSystem(scene, textures);
  const newWildlife = createNewIslandsWildlife(
    scene,
    textures,
    newWorld.climbTrees,
    newWorld.acaciaTrees,
  );
  const shipwreck = createShipwreck(scene, textures);
  const farms = createIslandFarms(scene, textures);
  const birdEye = createBirdEyeCameraController(scene);
  const volleyball = createVolleyballCompanion(scene, textures, isSoftwareGl ? 1 : 4);
  const allWallColliders = [...house.colliders, ...scooter.shedColliders];
  const allWorldObstacles = [...world.obstacles, ...newWorld.obstacles];
  const rainShelters = [getHouseRainShelterVolume(), scooter.shedRainShelter];
  const campfireVis = createCampfireVisualSystem(scene, textures);
  const fishingVis = createFishingVisuals(scene);
  const underwaterFish = createUnderwaterFishSystem(scene, groundHeightAt);
  const audio = createIslandAudioEngine();
  let radioLoadedOnce = false;
  const radio = createPatioRadioPlayer(() => {
    pushHud();
  });
  const dualSense = createDualSenseController((connected, label) => {
    if (connected) {
      showToast(`${label || 'Controller'} connected — ready to play with haptics!`, 3.6);
    } else {
      showToast('Controller disconnected. Keyboard & mouse active.', 2.6);
    }
    pushHud();
  });

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // 4. Core Simulation State
  let phase: GamePhase = 'title';
  let inventoryOpen = false;
  let inventoryTab: 'pouch' | 'fishing' = 'pouch';
  let radioOpen = false;
  let pointerLocked = false;
  let day = 1;
  let timeOfDay = 8.0; // Warm golden morning sunrise!
  let weather: WeatherType = 'sunny';
  let weatherTimer = 180;

  // Player wakes up inside the cozy wooden house facing directly toward the wooden front door & ocean!
  const playerPos = new THREE.Vector3(0.0, HOUSE_FLOOR_Y, HOUSE_CENTER.z + 0.05);
  let playerVelY = 0;
  let playerYaw = Math.PI; // Facing straight South (+Z) toward front door & sparkling ocean
  let playerPitch = -0.04;
  let isGrounded = true;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let stepDistAccum = 0;
  let leftFootNext = true;
  let headBobPhase = 0;
  let headBobY = 0;
  let headBobX = 0;
  let currentFov = 68;
  let scooterThrottleIn = 0;
  let isDrivingBoat = false;
  let ridingEBikeId: ElectricBikeId | null = null;
  let selectedExploreIsland: PlayableIslandId | null = null;
  let energy = 92;
  let comfort = 95;
  let isSeated = false;
  let seatedMode: 'none' | 'campfire' | 'house_chair' | 'patio_chair' = 'none';
  let seatReturnPos = new THREE.Vector3();
  const seatTargetEyePos = new THREE.Vector3();
  const seatCamPos = new THREE.Vector3();
  let seatBaseYaw = Math.PI;
  let isRidingScooter = false;

  let inventory: InventorySlot[] = createInitialInventory();
  let equippedSlot = 0; // 0..7
  let houseState: HouseStateData = {
    doorOpen: false,
    interiorLampOn: true,
    porchLampOn: true,
  };

  // Starter unlit stone-ring hearth spot or clean beach? Let's start with 0 campfires OR 1 cozy beach firepit already waiting for kindling?
  // Let's keep the beach natural and pristine, AND give the player starter stones/branches/leaves in their pouch (plus scattered nearby on the sand) so they can build a campfire anywhere right away!
  let campfires: CampfireData[] = [];
  let fishCaughtCount = 0;
  let campfiresLitCount = 0;

  let fishingJournal: FishingJournalState = createInitialFishingJournal();
  let fishingFight: FishingFightState | null = null;
  let boatFishingMode = false;
  let lastTensionSoundTime = 0;
  let lastStruggleSplashTime = 0;
  let prevPadR2Held = false;

  const ROCKY_COAST_ZONES = [
    { x: 42, z: 34, radius: 18 },
    { x: -38, z: 22, radius: 16 },
    { x: -46, z: -20, radius: 18 },
    { x: 48, z: -18, radius: 18 },
  ] as const;

  const fishing: FishingStateData = {
    phase: 'idle',
    rodRigged: true,
    timer: 0,
    biteTimer: 0,
    castPower: 0,
    castTargetValid: false,
    castTargetX: 0,
    castTargetY: WATER_LEVEL,
    castTargetZ: 0,
    castOriginX: 0,
    castOriginY: 0,
    castOriginZ: 0,
    castFlightT: 0,
    reelProgress: 0,
    lineTension: 0,
    fishStamina: 1,
    fishBehavior: 'resting',
    fishDartDir: 1,
    zone: 'beach_shore',
    waterDepth: 1.5,
    isFreshwater: false,
    hookedFish: null,
    hookedSpeciesId: null,
    hookedSpecimen: null,
    bobberX: 0,
    bobberY: WATER_LEVEL,
    bobberZ: 0,
  };

  const resetFishingToIdle = () => {
    fishing.phase = 'idle';
    fishing.timer = 0;
    fishing.castPower = 0;
    fishing.castFlightT = 0;
    fishing.reelProgress = 0;
    fishing.lineTension = 0;
    fishing.fishStamina = 1;
    fishing.fishBehavior = 'resting';
    fishing.hookedFish = null;
    fishing.hookedSpeciesId = null;
    fishing.hookedSpecimen = null;
    fishingFight = null;
  };

  // Hand roasting state when holding roasting_stick near lit campfire
  let handRoastFish: ItemId | null = null;
  let handRoastProgress = 0;

  let activePrompt: InteractionPrompt | null = null;
  let activeInteractFn: (() => void) | null = null;
  let toastText: string | null = null;
  let toastTimer = 0;

  const showToast = (msg: string, duration = 3.2) => {
    toastText = msg;
    toastTimer = duration;
    pushHud();
  };

  const getEquippedItem = (): ItemId | null => {
    const hotbar = getHotbarSlots(inventory);
    return hotbar[equippedSlot]?.id ?? null;
  };

  const getActiveEBike = (): ElectricBikeRig | null =>
    ridingEBikeId === 'rainforest'
      ? rainforestBike
      : ridingEBikeId === 'grassland'
        ? grasslandBike
        : null;

  const isInAnyVehicle = () => isRidingScooter || isDrivingBoat || ridingEBikeId !== null;
  const isBoatStationary = () => isDrivingBoat && Math.abs(boat.state.speed) < 0.85;
  const isFishingRodActive = () =>
    (boatFishingMode && isDrivingBoat) || (!isInAnyVehicle() && getEquippedItem() === 'fishing_rod');

  const syncHandsEquipped = () => {
    hands.setFishingRodTier(fishingJournal.equippedRodId);
    if (boatFishingMode && isDrivingBoat) {
      hands.setEquippedItem('fishing_rod');
      return;
    }
    if (isInAnyVehicle()) {
      hands.setEquippedItem(null);
      return;
    }
    const eq = getEquippedItem();
    hands.setEquippedItem(eq, handRoastFish, handRoastProgress);
  };
  syncHandsEquipped();

  const standUpFromSeat = () => {
    if (!isSeated) return;
    if (fishing.phase !== 'idle') {
      resetFishingToIdle();
    }
    isSeated = false;
    seatedMode = 'none';
    const safe = resolvePlayerPosition(seatReturnPos.x, seatReturnPos.z);
    playerPos.set(safe.x, getWalkableFloorY(safe.x, safe.z), safe.z);
    playerVelY = 0;
    isGrounded = true;
    pushHud();
  };

  const mountScooter = () => {
    if (isInAnyVehicle()) return;
    isSeated = false;
    seatedMode = 'none';
    fishing.phase = 'idle';
    fishing.hookedFish = null;
    isRidingScooter = true;
    playerYaw = scooter.state.yaw + Math.PI;
    playerPitch = -0.06;
    playerPos.set(scooter.state.x, scooter.state.y, scooter.state.z);
    syncHandsEquipped();
    dualSense.triggerHaptic('ui');
    showToast('Mounted Solar Mini Scooter! Drive with W/S or R2/L2 · Press E or ○ to dismount.', 3.8);
    pushHud();
  };

  const dismountScooter = () => {
    if (!isRidingScooter) return;
    isRidingScooter = false;
    scooter.getDismountPos(_tempPos);
    const safe = resolvePlayerPosition(_tempPos.x, _tempPos.z);
    playerPos.set(safe.x, getWalkableFloorY(safe.x, safe.z), safe.z);
    playerVelY = 0;
    isGrounded = true;
    syncHandsEquipped();
    dualSense.triggerHaptic('ui');
    showToast('Parked Solar Scooter. Sunlight recharges it automatically.', 3.2);
    pushHud();
  };

  const boardBoat = () => {
    if (isInAnyVehicle()) return;
    isSeated = false;
    seatedMode = 'none';
    resetFishingToIdle();
    boatFishingMode = false;
    isDrivingBoat = true;
    playerYaw = boat.state.yaw + Math.PI;
    playerPitch = -0.04;
    playerPos.set(boat.state.x, boat.state.y, boat.state.z);
    syncHandsEquipped();
    dualSense.triggerHaptic('ui');
    showToast('Boarded Solar Motorboat! W/S/A/D to sail · Stop & press [4] to fish from the boat · [E] to dock.', 4.4);
    pushHud();
  };

  const disembarkBoat = () => {
    if (!isDrivingBoat) return;
    resetFishingToIdle();
    boatFishingMode = false;
    isDrivingBoat = false;
    boat.getDismountPos(_tempPos);
    const dockY = newWorld.getDockFloorY(_tempPos.x, _tempPos.z);
    if (dockY !== null) {
      playerPos.set(_tempPos.x, dockY, _tempPos.z);
    } else {
      const safe = resolvePlayerPosition(_tempPos.x, _tempPos.z);
      playerPos.set(safe.x, getWalkableFloorY(safe.x, safe.z), safe.z);
    }
    playerVelY = 0;
    isGrounded = true;
    syncHandsEquipped();
    dualSense.triggerHaptic('ui');
    saveProgress(true);
    showToast('Docked Solar Electric Motorboat. Solar roof panels recharge automatically.', 3.4);
    pushHud();
  };

  const mountEBike = (id: ElectricBikeId) => {
    if (isInAnyVehicle()) return;
    const bike = id === 'rainforest' ? rainforestBike : grasslandBike;
    isSeated = false;
    seatedMode = 'none';
    fishing.phase = 'idle';
    fishing.hookedFish = null;
    ridingEBikeId = id;
    playerYaw = bike.state.yaw + Math.PI;
    playerPitch = -0.05;
    playerPos.set(bike.state.x, bike.state.y, bike.state.z);
    syncHandsEquipped();
    dualSense.triggerHaptic('ui');
    showToast(`Mounted ${bike.state.label}! Ride with W/S/A/D · Press E to park & dismount.`, 3.8);
    pushHud();
  };

  const dismountEBike = () => {
    const bike = getActiveEBike();
    if (!bike) return;
    ridingEBikeId = null;
    bike.getDismountPos(_tempPos);
    const safe = resolvePlayerPosition(_tempPos.x, _tempPos.z);
    playerPos.set(safe.x, getWalkableFloorY(safe.x, safe.z), safe.z);
    playerVelY = 0;
    isGrounded = true;
    syncHandsEquipped();
    dualSense.triggerHaptic('ui');
    saveProgress(true);
    showToast(`Parked ${bike.state.label}.`, 2.8);
    pushHud();
  };

  const dismountActiveVehicle = () => {
    if (isRidingScooter) dismountScooter();
    else if (isDrivingBoat) disembarkBoat();
    else if (ridingEBikeId) dismountEBike();
  };

  const checkHasSavedGame = (): boolean => {
    try {
      return parseSaveData(window.localStorage.getItem(SAVE_STORAGE_KEY)) !== null;
    } catch {
      return false;
    }
  };

  const saveProgress = (silent = false) => {
    try {
      const payload: IslandSaveData = {
        version: 1,
        savedAt: Date.now(),
        day,
        timeOfDay,
        weather,
        currentIsland: getIslandIdForCoord(playerPos.x, playerPos.z),
        player: {
          x: playerPos.x,
          y: playerPos.y,
          z: playerPos.z,
          yaw: playerYaw,
          pitch: playerPitch,
          energy,
          comfort,
        },
        inventory,
        equippedSlot,
        rodRigged: fishing.rodRigged,
        fishingJournal,
        campfires,
        house: { ...houseState },
        dog: {
          x: dog.state.x,
          z: dog.state.z,
          happiness: dog.state.happiness,
          hunger: dog.state.hunger,
          thirst: dog.state.thirst,
        },
        stats: {
          fishCaughtCount,
          campfiresLitCount,
        },
        volleyball: volleyball.getSaveState(),
        boat: boat.getSaveState(),
        rainforestBike: rainforestBike.getSaveState(),
        grasslandBike: grasslandBike.getSaveState(),
      };
      window.localStorage.setItem(SAVE_STORAGE_KEY, serializeSaveData(payload));
      if (!silent) showToast('Island progress saved.');
    } catch {
      // Ignore storage quota errors
    }
  };

  const loadSavedGame = (): boolean => {
    try {
      const parsed = parseSaveData(window.localStorage.getItem(SAVE_STORAGE_KEY));
      if (!parsed) return false;
      day = parsed.day;
      timeOfDay = parsed.timeOfDay;
      weather = parsed.weather;
      playerPos.set(parsed.player.x, parsed.player.y, parsed.player.z);
      playerYaw = parsed.player.yaw;
      playerPitch = parsed.player.pitch;
      energy = parsed.player.energy;
      comfort = parsed.player.comfort;
      inventory = parsed.inventory;
      equippedSlot = parsed.equippedSlot;
      fishing.rodRigged = parsed.rodRigged;
      fishingJournal = sanitizeFishingJournal(parsed.fishingJournal);
      resetFishingToIdle();
      boatFishingMode = false;
      campfires = parsed.campfires || [];
      houseState = parsed.house || houseState;
      dog.state.x = parsed.dog.x;
      dog.state.z = parsed.dog.z;
      dog.state.happiness = parsed.dog.happiness;
      dog.state.hunger = parsed.dog.hunger;
      dog.state.thirst = parsed.dog.thirst;
      fishCaughtCount = Math.max(parsed.stats?.fishCaughtCount ?? 0, fishingJournal.totalCaught);
      campfiresLitCount = parsed.stats?.campfiresLitCount ?? 0;
      volleyball.restoreSaveState(parsed.volleyball ?? null);
      boat.restoreSaveState(parsed.boat);
      rainforestBike.restoreSaveState(parsed.rainforestBike);
      grasslandBike.restoreSaveState(parsed.grasslandBike);
      campfireVis.sync(campfires);
      syncHandsEquipped();
      return true;
    } catch {
      return false;
    }
  };

  // 5. Input Handling (Unified held + edge triggers, Pointer Lock + drag look fallback)
  const keys = new Set<string>();
  let mouseDownLeft = false;
  let mouseDownRight = false;
  let isDraggingLook = false;
  let birdEyeDragMode: 'none' | 'rotate' | 'pan' = 'none';
  let birdEyeLastClientX = 0;
  let birdEyeLastClientY = 0;
  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchSprint = false;
  let touchPrimaryHeld = false;
  const activeCanvasTouches = new Map<number, { x: number; y: number }>();
  let lookDeltaX = 0;
  let lookDeltaY = 0;
  let lastReelSoundTime = 0;

  const setBodyState = (s: GamePhase) => {
    document.body.dataset.state = s;
  };
  setBodyState('title');

  const clearInputs = () => {
    keys.clear();
    mouseDownLeft = false;
    mouseDownRight = false;
    isDraggingLook = false;
    birdEyeDragMode = 'none';
    touchMoveX = 0;
    touchMoveY = 0;
    touchSprint = false;
    touchPrimaryHeld = false;
    activeCanvasTouches.clear();
    renderer.domElement.style.cursor = '';
  };

  const requestLock = () => {
    if (
      phase === 'playing' &&
      !inventoryOpen &&
      !radioOpen &&
      !birdEye.isActive() &&
      document.pointerLockElement !== renderer.domElement
    ) {
      renderer.domElement.requestPointerLock?.();
    }
  };

  const releaseLock = () => {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  };

  // --- Gameplay Actions ---
  const buildCampfireAtFeet = () => {
    camera.getWorldDirection(_camDir);
    const px = playerPos.x + _camDir.x * 2.4;
    const pz = playerPos.z + _camDir.z * 2.4;

    // First check if standing right next to an existing unfinished campfire
    const nearFire = campfires.find((c) => Math.hypot(c.x - px, c.z - pz) < 2.8);
    if (nearFire) {
      const res = advanceCampfireConstruction(nearFire, inventory, getEquippedItem());
      if (res.changed) {
        const wasLit = nearFire.stage === 'lit';
        campfires = campfires.map((c) => (c.id === nearFire.id ? res.campfire : c));
        inventory = res.inventory;
        campfireVis.sync(campfires);
        if (!wasLit && res.campfire.stage === 'lit') {
          campfiresLitCount++;
          hands.triggerAction('strike_fire');
          audio.playSparkFire();
          dualSense.triggerHaptic('fire');
        } else {
          hands.triggerAction('build');
          audio.playStoneClink();
          dualSense.triggerHaptic('ui');
        }
        saveProgress(true);
      }
      showToast(res.message);
      syncHandsEquipped();
      pushHud();
      return;
    }

    const check = isSuitableForCampfire(px, pz);
    if (!check.ok) {
      showToast(check.reason || 'Cannot place campfire here.');
      return;
    }
    if (getItemCount(inventory, 'stone') < 4) {
      showToast('Gather 4 Smooth Stones to arrange a campfire ring.');
      return;
    }
    const consumed = consumeItem(inventory, 'stone', 4);
    inventory = consumed.inventory;
    const newFire: CampfireData = {
      id: `cf_${Date.now()}`,
      x: px,
      y: groundHeightAt(px, pz),
      z: pz,
      stage: 'stones',
      fuel: 0,
      hasGrill: false,
      cooking: null,
    };
    campfires = [...campfires, newFire];
    campfireVis.sync(campfires);
    hands.triggerAction('hammer');
    audio.playStoneClink();
    showToast('Arranged stones in a circle! Press E to add 3 Branches & 2 Dry Leaves.');
    syncHandsEquipped();
    saveProgress(true);
    pushHud();
  };

  const evaluateCastTarget = (power: number) => {
    camera.getWorldDirection(_camDir);
    const rodSpec = FISHING_RODS[fishingJournal.equippedRodId];
    return validateWaterCastTarget({
      originX: playerPos.x,
      originZ: playerPos.z,
      dirX: _camDir.x,
      dirZ: _camDir.z,
      power,
      maxCastDist: rodSpec.maxCastDist,
      waterLevel: WATER_LEVEL,
      groundHeightAt,
      freshwaterSpots: ALL_FRESHWATER_SPOTS,
      isSeatedOnPatio: isSeated && seatedMode === 'patio_chair',
      isOnDock: newWorld.getDockFloorY(playerPos.x, playerPos.z) !== null,
      isOnStationaryBoat: boatFishingMode && isDrivingBoat,
      shipwreckPos: SHIPWRECK_POS,
      rockyZones: ROCKY_COAST_ZONES,
      blockingBoxes: allWallColliders,
    });
  };

  const releaseChargedCast = () => {
    if (fishing.phase !== 'charging') return;
    const res = evaluateCastTarget(Math.max(0.2, fishing.castPower));
    if (!res.valid) {
      resetFishingToIdle();
      showToast(res.reason || 'Aim at open water, a dock, or a freshwater pond to cast.');
      pushHud();
      return;
    }
    hands.triggerAction('cast');
    audio.playFishingCast();
    hands.getRodTipWorldPos(_rodTip);
    fishing.phase = 'casting';
    fishing.timer = 0.56;
    fishing.castFlightT = 0;
    fishing.castOriginX = _rodTip.x;
    fishing.castOriginY = _rodTip.y;
    fishing.castOriginZ = _rodTip.z;
    fishing.castTargetValid = true;
    fishing.castTargetX = res.landingX;
    fishing.castTargetY = res.landingY;
    fishing.castTargetZ = res.landingZ;
    fishing.bobberX = _rodTip.x;
    fishing.bobberY = _rodTip.y;
    fishing.bobberZ = _rodTip.z;
    fishing.zone = res.zone;
    fishing.waterDepth = res.waterDepth;
    fishing.isFreshwater = res.isFreshwater;
    fishing.reelProgress = 0;
    fishing.lineTension = 0;
    fishing.hookedFish = null;
    fishing.hookedSpeciesId = null;
    fishing.hookedSpecimen = null;
    fishingFight = null;
    showToast(`Cast into ${FISHING_ZONE_LABELS[res.zone]}... relax and wait for a bite.`, 2.6);
    pushHud();
  };

  const handlePrimaryAction = () => {
    const canFishFromBoat = boatFishingMode && isDrivingBoat;
    if (phase !== 'playing' || inventoryOpen || radioOpen || birdEye.isActive()) return;
    if (isInAnyVehicle() && !canFishFromBoat) return;
    if (fishing.phase === 'caught') return; // Wait for Keep / Release choice!
    audio.unlock();

    if (volleyball.isCarried()) {
      camera.getWorldDirection(_camDir);
      volleyball.toss(camera.position, _camDir, 6.2);
      hands.triggerAction('throw');
      audio.playBallContact();
      saveProgress(true);
      pushHud();
      return;
    }

    const eq = canFishFromBoat ? 'fishing_rod' : getEquippedItem();

    // Seated patio chair: allow seamless first-person fishing when holding the fishing rod!
    if (isSeated) {
      if (seatedMode === 'patio_chair') {
        if (eq !== 'fishing_rod') return;
      } else {
        standUpFromSeat();
        showToast('Stood up.');
        return;
      }
    }

    camera.getWorldDirection(_camDir);

    // 1. Stone Axe: Chop nearby driftwood log
    if (eq === 'stone_axe') {
      hands.triggerAction('chop');
      const target = world.choppables.find(
        (c) => c.hp > 0 && c.pos.distanceTo(playerPos) < 3.4,
      );
      if (target) {
        target.hp -= 1;
        audio.playChopWood();
        dualSense.triggerHaptic('chop');
        inventory = addItem(inventory, 'firewood', 1);
        if (target.hp <= 0) {
          target.mesh.visible = false;
          target.respawnTimer = 180;
          inventory = addItem(inventory, 'branch', 2);
          showToast('Chopped driftwood log into Split Firewood & Small Branches!');
        } else {
          showToast(`Chopped Split Firewood (+1).`);
        }
        syncHandsEquipped();
        pushHud();
      } else {
        audio.playFishingCast();
      }
      return;
    }

    // 2. Small Knife: Carve roasting stick or prepare coconut
    if (eq === 'small_knife') {
      hands.triggerAction('carve');
      if (getItemCount(inventory, 'branch') >= 1) {
        inventory = consumeItem(inventory, 'branch', 1).inventory;
        inventory = addItem(inventory, 'roasting_stick', 1);
        audio.playPickup();
        showToast('Carved a Wooden Roasting Stick from a branch.');
        syncHandsEquipped();
        pushHud();
      } else {
        showToast('Collect a Small Branch to carve a roasting stick.');
      }
      return;
    }

    // 3. Fire Starter: Spark nearest campfire
    if (eq === 'fire_starter') {
      hands.triggerAction('strike_fire');
      audio.playSparkFire();
      const nearFire = campfires.find(
        (c) => Math.hypot(c.x - playerPos.x, c.z - playerPos.z) < 3.8,
      );
      if (nearFire) {
        if (nearFire.stage === 'kindling') {
          const res = advanceCampfireConstruction(nearFire, inventory, 'fire_starter');
          campfires = campfires.map((c) => (c.id === nearFire.id ? res.campfire : c));
          campfireVis.sync(campfires);
          campfiresLitCount++;
          dualSense.triggerHaptic('fire');
          saveProgress(true);
          showToast(res.message);
          pushHud();
        } else if (nearFire.stage === 'stones') {
          showToast('Add 3 Branches & 2 Dry Leaves first (press E on stone ring).');
        } else {
          showToast('Campfire is already glowing brightly.');
        }
      } else {
        showToast('Move close to a kindled campfire to strike sparks.');
      }
      return;
    }

    // 4. Complete Relaxing Fishing Rod: Hold to Charge -> Release to Cast -> Hook -> Tension Reel!
    if (eq === 'fishing_rod') {
      if (!fishing.rodRigged) {
        showToast('Open Pouch [I] -> Craft to attach Fishing Line & Hook.');
        return;
      }
      if (fishing.phase === 'idle') {
        // Begin charging cast power (releasing LMB / USE / R2 casts!)
        fishing.phase = 'charging';
        fishing.castPower = 0.16;
        const preview = evaluateCastTarget(fishing.castPower);
        fishing.castTargetValid = preview.valid;
        fishing.castTargetX = preview.landingX;
        fishing.castTargetY = preview.landingY;
        fishing.castTargetZ = preview.landingZ;
        fishing.zone = preview.zone;
        pushHud();
      } else if (fishing.phase === 'waiting') {
        resetFishingToIdle();
        showToast('Reeled line back in.', 1.8);
        pushHud();
      } else if (fishing.phase === 'biting') {
        // Set the hook and begin tension-based fish fight!
        const baitSpec = FISHING_BAITS[fishingJournal.selectedBaitId];
        if (baitSpec.consumable && fishingJournal.baitCounts[baitSpec.id] > 0) {
          fishingJournal = {
            ...fishingJournal,
            baitCounts: {
              ...fishingJournal.baitCounts,
              [baitSpec.id]: Math.max(0, fishingJournal.baitCounts[baitSpec.id] - 1),
            },
          };
          if (fishingJournal.baitCounts[baitSpec.id] === 0) {
            fishingJournal = { ...fishingJournal, selectedBaitId: 'artificial_lure' };
          }
        }
        const speciesId =
          fishing.hookedSpeciesId ??
          rollFishSpecies({
            zone: fishing.zone,
            waterDepth: fishing.waterDepth,
            period: getTimePeriod(timeOfDay),
            weather,
            rodId: fishingJournal.equippedRodId,
            baitId: fishingJournal.selectedBaitId,
            randVal: Math.random(),
          });
        const specimen =
          fishing.hookedSpecimen ??
          generateFishSpecimen(speciesId, fishing.zone, Math.random(), Math.random());

        fishing.hookedSpeciesId = speciesId;
        fishing.hookedSpecimen = specimen;
        fishing.hookedFish = specimen.cookableItemId;
        fishing.phase = 'reeling';
        fishingFight = createInitialFishingFight(speciesId);
        fishing.reelProgress = fishingFight.reelProgress;
        fishing.lineTension = fishingFight.lineTension;
        fishing.fishStamina = fishingFight.fishStamina;
        fishing.fishBehavior = fishingFight.fishBehavior;
        fishing.fishDartDir = fishingFight.dartDir;
        audio.playWaterSplash(true, { x: fishing.bobberX, y: fishing.bobberY, z: fishing.bobberZ });
        fishingVis.triggerSplash(fishing.bobberX, fishing.bobberY, fishing.bobberZ, 1.25);
        showToast('Hooked! Hold Left Click to reel — release to ease line tension.', 2.8);
        pushHud();
      } else if (fishing.phase === 'reeling') {
        audio.playReelClick();
      }
      return;
    }

    // 5. Fetch Stick: Throw for Bodie!
    if (eq === 'fetch_stick') {
      hands.triggerAction('throw');
      audio.playFishingCast();
      dualSense.triggerHaptic('throw');
      _tempPos.copy(playerPos);
      _tempPos.y += EYE_HEIGHT - 0.15;
      dog.throwFetchStick(_tempPos, _camDir);
      showToast('Threw stick — Bodie is bounding after it!');
      pushHud();
      return;
    }

    // 6. Stone: Place circular ring for campfire
    if (eq === 'stone') {
      buildCampfireAtFeet();
      return;
    }

    // 7. Cooking Grill: Place on nearest lit campfire
    if (eq === 'cooking_grill') {
      const nearFire = campfires.find(
        (c) => Math.hypot(c.x - playerPos.x, c.z - playerPos.z) < 3.6,
      );
      if (nearFire && !nearFire.hasGrill) {
        inventory = consumeItem(inventory, 'cooking_grill', 1).inventory;
        campfires = campfires.map((c) => (c.id === nearFire.id ? { ...c, hasGrill: true } : c));
        campfireVis.sync(campfires);
        hands.triggerAction('build');
        audio.playStoneClink();
        showToast('Set up the Campfire Grill Rack over the flames!');
        syncHandsEquipped();
        saveProgress(true);
        pushHud();
      } else {
        showToast('Stand near a campfire to set up the Grill Rack.');
      }
      return;
    }

    // 8. Roasting Stick: Skewer a raw fish & hold over flames!
    if (eq === 'roasting_stick') {
      const nearLit = campfires.find(
        (c) => c.stage === 'lit' && Math.hypot(c.x - playerPos.x, c.z - playerPos.z) < 3.6,
      );
      if (!handRoastFish) {
        const rawSlot = inventory.find((s) => isRawFish(s.id));
        if (!rawSlot) {
          showToast('Catch a fish or beach crab first to roast on your wooden stick.');
          return;
        }
        inventory = consumeItem(inventory, rawSlot.id, 1).inventory;
        handRoastFish = rawSlot.id;
        handRoastProgress = 0;
        syncHandsEquipped();
        showToast(
          nearLit
            ? `Skewered ${ITEM_CATALOG[rawSlot.id].name} — hold steady over the flames!`
            : `Skewered ${ITEM_CATALOG[rawSlot.id].name}. Stand beside a lit campfire to roast it.`,
        );
        pushHud();
      } else if (handRoastProgress >= 1) {
        const cookedId = ITEM_CATALOG[handRoastFish].cookedId!;
        inventory = addItem(inventory, cookedId, 1);
        handRoastFish = null;
        handRoastProgress = 0;
        audio.playPickup();
        syncHandsEquipped();
        showToast(`Collected ${ITEM_CATALOG[cookedId].name}!`);
        pushHud();
      } else {
        showToast('Keep holding the stick near the campfire flames until golden brown.');
      }
      return;
    }

    // 9. Holding Raw Fish or Crab -> Place directly on nearby lit campfire / grill
    if (eq && isRawFish(eq)) {
      const nearLit = campfires.find(
        (c) => c.stage === 'lit' && Math.hypot(c.x - playerPos.x, c.z - playerPos.z) < 3.6,
      );
      if (!nearLit) {
        showToast('Bring raw fish or crab to a lit campfire to cook it.');
        return;
      }
      const res = startCookingOnCampfire(nearLit, eq, nearLit.hasGrill ? 'grill' : 'direct');
      if (!res.ok) {
        showToast(res.reason || 'Cannot cook right now.');
        return;
      }
      inventory = consumeItem(inventory, eq, 1).inventory;
      campfires = campfires.map((c) => (c.id === nearLit.id ? res.campfire : c));
      campfireVis.sync(campfires);
      hands.triggerAction('putdown');
      showToast(`Placed ${ITEM_CATALOG[eq].name} over the campfire!`);
      syncHandsEquipped();
      pushHud();
      return;
    }

    // 10. Holding Edible Food (Cooked Fish or Coconut) -> Eat!
    if (eq && isEdibleFood(eq)) {
      const def = ITEM_CATALOG[eq];
      inventory = consumeItem(inventory, eq, 1).inventory;
      energy = Math.min(100, energy + (def.energyRestore ?? 25));
      comfort = Math.min(100, comfort + 12);
      hands.triggerAction('eat');
      audio.playEatCrunch();
      showToast(`Ate ${def.name} (+${def.energyRestore ?? 25} Energy).`);
      syncHandsEquipped();
      pushHud();
      return;
    }
  };

  const handleSecondaryAction = () => {
    if (phase !== 'playing' || inventoryOpen || radioOpen || isInAnyVehicle() || birdEye.isActive()) return;
    audio.unlock();

    if (volleyball.isCarried()) {
      camera.getWorldDirection(_camDir);
      volleyball.putDown(playerPos, _camDir, getWalkableFloorY);
      hands.triggerAction('putdown');
      audio.playBallContact();
      saveProgress(true);
      pushHud();
      return;
    }

    if (isSeated) {
      if (seatedMode === 'patio_chair') return;
      standUpFromSeat();
      showToast('Stood up.');
      return;
    }

    // If fishing, cancel / reel line back in (works from patio chair & boat too!)
    if (fishing.phase !== 'idle' && fishing.phase !== 'caught') {
      resetFishingToIdle();
      showToast('Reeled line back in.', 1.8);
      pushHud();
      return;
    }

    // If looking near dog with food, feed dog!
    const dogDist = Math.hypot(dog.state.x - playerPos.x, dog.state.z - playerPos.z);
    if (dogDist < 3.4) {
      const foodSlot = inventory.find((s) => isEdibleFood(s.id) || isRawFish(s.id));
      if (foodSlot) {
        inventory = consumeItem(inventory, foodSlot.id, 1).inventory;
        dog.feedDog(playerPos);
        hands.triggerAction('pet');
        audio.playDogBark(1);
        audio.playEatCrunch();
        showToast(`Fed ${ITEM_CATALOG[foodSlot.id].name} to Bodie! He loves it.`);
        syncHandsEquipped();
        pushHud();
        return;
      }
    }

    // Otherwise right-click quick-builds or advances campfire at feet!
    buildCampfireAtFeet();
  };

  // --- Context Interaction Scanner (populates [E] prompt cleanly!) ---
  const computeContextInteraction = () => {
    activePrompt = null;
    activeInteractFn = null;
    if (phase !== 'playing' || inventoryOpen || radioOpen || birdEye.isActive()) return;

    if (isInAnyVehicle()) {
      return;
    }

    if (volleyball.isCarried()) {
      activePrompt = {
        key: 'E',
        label: 'Put Down Volleyball',
        sublabel: 'Left-Click to gently toss',
        targetType: 'pickup',
      };
      activeInteractFn = () => {
        camera.getWorldDirection(_camDir);
        volleyball.putDown(playerPos, _camDir, getWalkableFloorY);
        hands.triggerAction('putdown');
        audio.playBallContact();
        saveProgress(true);
        pushHud();
      };
      return;
    }

    if (isSeated) {
      activePrompt = {
        key: 'E',
        label: 'Stand Up',
        sublabel: seatedMode === 'patio_chair' ? 'Leave patio lounge chair' : undefined,
        targetType: 'chair',
      };
      activeInteractFn = () => {
        standUpFromSeat();
      };
      return;
    }

    camera.getWorldDirection(_camDir);
    const eyeY = playerPos.y + EYE_HEIGHT;
    let bestScore = Infinity;

    const consider = (
      pos: THREE.Vector3,
      maxDist: number,
      prompt: InteractionPrompt,
      fn: () => void,
      minDot = 0.42,
      scoreBias = 0,
    ) => {
      const dx = pos.x - playerPos.x;
      const dy = pos.y - eyeY;
      const dz = pos.z - playerPos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > maxDist) return;
      const dot = (dx * _camDir.x + dy * _camDir.y + dz * _camDir.z) / Math.max(0.001, d);
      if (dot < minDot && d > 1.35) return;
      const score = d - dot * 1.65 + scoreBias;
      if (score < bestScore) {
        bestScore = score;
        activePrompt = prompt;
        activeInteractFn = fn;
      }
    };

    // 1. Dog Companion (Pet or Feed)
    const dogPos = _tempPos.set(dog.state.x, dog.state.y + 0.65, dog.state.z);
    const eq = getEquippedItem();
    const canFeedEquipped = eq && (isEdibleFood(eq) || isRawFish(eq));
    consider(
      dogPos.clone(),
      3.3,
      {
        key: 'E',
        label: canFeedEquipped ? `Feed Bodie (${ITEM_CATALOG[eq!].name})` : 'Pet Bodie',
        sublabel: 'Right-Click to feed fish · [C] Call',
        targetType: 'dog',
      },
      () => {
        if (canFeedEquipped && eq) {
          inventory = consumeItem(inventory, eq, 1).inventory;
          dog.feedDog(playerPos);
          hands.triggerAction('pet');
          dualSense.triggerHaptic('pet');
          audio.playDogBark(1);
          audio.playEatCrunch();
          showToast(`Fed ${ITEM_CATALOG[eq].name} to Bodie!`);
          syncHandsEquipped();
        } else {
          dog.petDog(playerPos);
          hands.triggerAction('pet');
          dualSense.triggerHaptic('pet');
          audio.playDogBark(1);
          comfort = Math.min(100, comfort + 8);
          showToast('Bodie leans into your hand and wags his tail happily.');
        }
        pushHud();
      },
    );

    // 1B. Solar-Powered Mini Scooter (Ride around the island!)
    const scooterPos = scooter.getInteractPos(new THREE.Vector3());
    const batPct = Math.round(scooter.state.battery);
    const chargeStatus = scooter.state.chargingAtDock
      ? 'Charging fast on Solar Dock'
      : scooter.state.isCharging
        ? 'Trickle charging in sunlight'
        : batPct >= 99
          ? 'Fully charged'
          : 'Park in sunlight to recharge';
    consider(
      scooterPos,
      3.5,
      {
        key: 'E',
        label: 'Ride Solar Mini Scooter',
        sublabel: `Battery ${batPct}% · ${chargeStatus}`,
        targetType: 'scooter',
      },
      () => {
        mountScooter();
      },
      0.38,
      -0.35,
    );

    // 1C. Solar-Powered Electric Motorboat (Travel across all 3 islands!)
    const boatInteractPos = boat.getInteractPos(new THREE.Vector3());
    const boatBat = Math.round(boat.state.battery);
    consider(
      boatInteractPos,
      8.8,
      {
        key: 'E',
        label: 'Board Solar Electric Motorboat',
        sublabel: `Solar Battery ${boatBat}% · Sail between all 3 islands`,
        targetType: 'boat',
      },
      () => {
        boardBoat();
      },
      0.22,
      -0.55,
    );

    // 1D. Individual Island Electric Bikes (Rainforest Trail E-Bike & Grassland Cruiser E-Bike)
    for (const bike of [rainforestBike, grasslandBike]) {
      const bikePos = bike.getInteractPos(new THREE.Vector3());
      const bBat = Math.round(bike.state.battery);
      consider(
        bikePos,
        3.8,
        {
          key: 'E',
          label: `Ride ${bike.state.label}`,
          sublabel: `Battery ${bBat}% · ${bike.state.isCharging ? 'Recharging in sunlight' : 'Ready to ride'}`,
          targetType: 'ebike',
        },
        () => {
          mountEBike(bike.state.id);
        },
        0.34,
        -0.4,
      );
    }

    // 2. Campfires (Advance Stage / Cook Fish / Collect Cooked Fish / Sit beside fire)
    for (const cf of campfires) {
      const cfPos = new THREE.Vector3(cf.x, cf.y + 0.45, cf.z);
      let label = 'Tend Campfire';
      let sublabel: string | undefined;

      const rawToCook =
        eq && isRawFish(eq)
          ? eq
          : eq !== 'cooking_grill'
            ? (inventory.find((s) => isRawFish(s.id))?.id ?? null)
            : null;

      if (cf.stage === 'stones') {
        label = 'Place Branches & Dry Leaves';
        sublabel = 'Needs 3 Branches + 2 Dry Leaves';
      } else if (cf.stage === 'kindling') {
        label = 'Ignite Campfire';
        sublabel = 'Uses Fire Starter';
      } else if (cf.cooking?.done) {
        const cookedId = ITEM_CATALOG[cf.cooking.fishId].cookedId!;
        label = `Collect ${ITEM_CATALOG[cookedId].name}`;
        sublabel = 'Ready to eat!';
      } else if (cf.cooking) {
        label = `Cooking ${ITEM_CATALOG[cf.cooking.fishId].name} (${Math.round(cf.cooking.progress * 100)}%)`;
        sublabel = 'Press E to sit by the fire';
      } else if (rawToCook) {
        label = `Cook ${ITEM_CATALOG[rawToCook].name}`;
        sublabel = cf.hasGrill ? 'On Campfire Grill' : 'Over Open Flames';
      } else if (eq === 'cooking_grill' && !cf.hasGrill) {
        label = 'Set Up Campfire Grill Rack';
      } else {
        label = 'Sit Beside Campfire';
        sublabel = getItemCount(inventory, 'firewood') > 0 ? 'Right-Click to add Firewood' : 'Watch the waves & warmth';
      }

      consider(cfPos, 3.6, { key: 'E', label, sublabel, targetType: 'campfire' }, () => {
        if (cf.stage === 'stones' || cf.stage === 'kindling') {
          const res = advanceCampfireConstruction(cf, inventory, getEquippedItem());
          if (res.changed) {
            campfires = campfires.map((c) => (c.id === cf.id ? res.campfire : c));
            inventory = res.inventory;
            campfireVis.sync(campfires);
            if (res.campfire.stage === 'lit') {
              campfiresLitCount++;
              hands.triggerAction('strike_fire');
              audio.playSparkFire();
            } else {
              hands.triggerAction('place_firewood');
              audio.playStoneClink();
            }
            saveProgress(true);
          }
          showToast(res.message);
          syncHandsEquipped();
          pushHud();
          return;
        }

        if (cf.cooking?.done) {
          const cookedId = ITEM_CATALOG[cf.cooking.fishId].cookedId!;
          inventory = addItem(inventory, cookedId, 1);
          campfires = campfires.map((c) => (c.id === cf.id ? { ...c, cooking: null } : c));
          campfireVis.sync(campfires);
          hands.triggerAction('pickup');
          audio.playPickup();
          showToast(`Collected ${ITEM_CATALOG[cookedId].name}!`);
          syncHandsEquipped();
          pushHud();
          return;
        }

        if (!cf.cooking && rawToCook) {
          const res = startCookingOnCampfire(cf, rawToCook, cf.hasGrill ? 'grill' : 'direct');
          if (res.ok) {
            inventory = consumeItem(inventory, rawToCook, 1).inventory;
            campfires = campfires.map((c) => (c.id === cf.id ? res.campfire : c));
            campfireVis.sync(campfires);
            hands.triggerAction('putdown');
            showToast(`Cooking ${ITEM_CATALOG[rawToCook].name} over the flames.`);
            syncHandsEquipped();
            pushHud();
            return;
          }
        }

        if (eq === 'cooking_grill' && !cf.hasGrill) {
          inventory = consumeItem(inventory, 'cooking_grill', 1).inventory;
          campfires = campfires.map((c) => (c.id === cf.id ? { ...c, hasGrill: true } : c));
          campfireVis.sync(campfires);
          hands.triggerAction('build');
          audio.playStoneClink();
          showToast('Placed Campfire Grill Rack over the fire.');
          syncHandsEquipped();
          pushHud();
          return;
        }

        // Sit beside the crackling campfire facing the flames & sunset!
        const seat = campfireVis.getSeatPos(cf.id);
        if (seat) {
          seatReturnPos.copy(playerPos);
          playerPos.set(seat.x, seat.y - EYE_HEIGHT + 0.55, seat.z);
          playerYaw = Math.atan2(cf.x - seat.x, cf.z - seat.z);
          playerPitch = -0.06;
          isSeated = true;
          seatedMode = 'campfire';
          comfort = Math.min(100, comfort + 18);
          showToast('Sitting warmly beside the campfire. Press E to stand.');
          pushHud();
        }
      });
    }

    // 3. Cosy Wooden House Interactables (Door, Lamps, Bed, Storage, Interior Chair, Patio Lounge Chair, Radio)
    for (const hi of house.interactables) {
      let label = hi.label;
      let sublabel: string | undefined;
      if (hi.id === 'house_door') {
        label = houseState.doorOpen ? 'Close Wooden Door' : 'Open Wooden Door';
      } else if (hi.id === 'house_lamp') {
        label = houseState.interiorLampOn ? 'Turn Off Oil Lamp' : 'Light Interior Oil Lamp';
      } else if (hi.id === 'porch_lamp') {
        label = houseState.porchLampOn ? 'Turn Off Porch Lantern' : 'Light Porch Lantern';
      } else if (hi.id === 'house_bed') {
        label = 'Rest in Bed Until Sunrise';
        sublabel = 'Restores Energy & advances to Day ' + (day + 1);
      } else if (hi.id === 'house_storage') {
        label = 'Open Storage & Crafting';
      } else if (hi.id === 'house_chair') {
        label = 'Sit by the Ocean Window';
      } else if (hi.id === 'patio_chair') {
        label = 'Press E to Sit';
        sublabel = 'Ocean-view patio lounge';
      } else if (hi.id === 'patio_radio') {
        const rs = radio.getSnapshot();
        label = rs.isPlaying ? 'Tune Patio Tamil Radio' : 'Play Patio Tamil Radio';
        sublabel = rs.isPlaying && rs.currentStation ? `Playing: ${rs.currentStation.name}` : 'Real live Tamil & world music';
      }

      const maxDist =
        hi.id === 'house_door'
          ? 4.2
          : hi.id === 'house_chair'
            ? 2.15
            : hi.id === 'patio_chair'
              ? 3.1
              : hi.id === 'patio_radio'
                ? 3.4
                : 3.0;
      const minDot =
        hi.id === 'house_chair'
          ? 0.78
          : hi.id === 'house_door'
            ? 0.52
            : hi.id === 'patio_chair'
              ? 0.42
              : 0.48;
      const scoreBias =
        hi.id === 'house_door'
          ? -0.9
          : hi.id === 'patio_radio'
            ? -0.45
            : hi.id === 'patio_chair'
              ? -0.35
              : hi.id === 'house_chair'
                ? 0.65
                : 0;

      consider(hi.worldPos, maxDist, { key: 'E', label, sublabel, targetType: hi.type }, () => {
        if (hi.id === 'house_door') {
          houseState.doorOpen = !houseState.doorOpen;
          hands.triggerAction('open_door');
          audio.playDoorToggle();
          dog.notifySound(playerPos);
          saveProgress(true);
        } else if (hi.id === 'house_lamp') {
          houseState.interiorLampOn = !houseState.interiorLampOn;
          hands.triggerAction('pickup');
          audio.playPickup();
          saveProgress(true);
        } else if (hi.id === 'porch_lamp') {
          houseState.porchLampOn = !houseState.porchLampOn;
          hands.triggerAction('pickup');
          audio.playPickup();
          saveProgress(true);
        } else if (hi.id === 'house_bed') {
          day += 1;
          timeOfDay = 6.75; // Golden morning sunrise!
          energy = 100;
          comfort = 100;
          weather = Math.random() < 0.72 ? 'sunny' : 'cloudy';
          saveProgress(true);
          showToast(`Good morning — Day ${day} begins with a warm sunrise.`);
        } else if (hi.id === 'house_storage') {
          toggleInventory();
        } else if (hi.id === 'house_chair') {
          seatReturnPos.copy(playerPos);
          playerPos.set(house.chairSeatPos.x, HOUSE_FLOOR_Y - 0.48, house.chairSeatPos.z);
          playerYaw = Math.PI; // Facing South (+Z) straight out the ocean window!
          playerPitch = -0.02;
          isSeated = true;
          seatedMode = 'house_chair';
          comfort = Math.min(100, comfort + 15);
          showToast('Relaxing by the ocean window. Press E or move to stand.');
        } else if (hi.id === 'patio_chair') {
          seatReturnPos.copy(house.patioChairStandPos);
          seatTargetEyePos.copy(house.patioChairSeatPos);
          seatCamPos.copy(camera.position);
          seatBaseYaw = house.patioChairYaw;
          playerPos.set(house.patioChairSeatPos.x, HOUSE_FLOOR_Y, house.patioChairSeatPos.z);
          playerYaw = house.patioChairYaw;
          playerPitch = -0.04;
          isSeated = true;
          seatedMode = 'patio_chair';
          comfort = Math.min(100, comfort + 18);
          showToast('Relaxing on the ocean-view patio. Press E to stand.');
        } else if (hi.id === 'patio_radio') {
          hands.triggerAction('pickup');
          toggleRadio();
        }
        pushHud();
      }, minDot, scoreBias);
    }

    // 3B. Weathered Island Volleyball Companion (Pick Up / Put Down / Gentle Toss)
    volleyball.getWorldPosition(_ballPos);
    consider(
      _ballPos,
      2.9,
      {
        key: 'E',
        label: 'Pick Up Volleyball',
        sublabel: 'Island companion · Left-Click to toss',
        targetType: 'pickup',
      },
      () => {
        volleyball.pickUp();
        hands.triggerAction('pickup');
        audio.playBallContact();
        showToast('Picked up your island companion. Press E to put down or Left-Click to toss.');
        pushHud();
      },
      0.32,
      -0.45,
    );

    // 3C. Island Farms (Spike-Wire Veggie & Fruit Garden + Chicken & Goat Livestock Pasture)
    for (const fi of farms.getInteractables(eq)) {
      consider(
        fi.pos,
        fi.maxDist,
        {
          key: 'E',
          label: fi.label,
          sublabel: fi.sublabel,
          targetType: 'farm',
        },
        () => {
          const res = fi.onInteract(eq);
          if (!res) return;
          if (res.consumeEquipped && eq) {
            inventory = consumeItem(inventory, eq, 1).inventory;
            syncHandsEquipped();
          }
          if (res.awardItem) {
            inventory = addItem(inventory, res.awardItem.itemId, res.awardItem.amount);
            syncHandsEquipped();
          }
          if (res.comfortBoost) {
            comfort = Math.min(100, comfort + res.comfortBoost);
          }
          if (res.sound === 'door') {
            audio.playDoorToggle();
            hands.triggerAction('open_door');
          } else if (res.sound === 'harvest') {
            audio.playHarvest();
            hands.triggerAction('pickup');
          } else if (res.sound === 'chicken') {
            audio.playChickenCluck(1.2, false);
            hands.triggerAction('pet');
          } else if (res.sound === 'goat') {
            audio.playGoatBleat(1.2);
            hands.triggerAction('pet');
          } else {
            audio.playPickup();
            hands.triggerAction('pickup');
          }
          dualSense.triggerHaptic(res.sound === 'goat' || res.sound === 'chicken' ? 'pet' : 'ui');
          showToast(res.toast);
          saveProgress(true);
          pushHud();
        },
        0.34,
        fi.kind === 'gate' ? -0.35 : -0.2,
      );
    }

    // 4. World Ground Pickups (Branches, Dry Leaves, Stones, Firewood, Coconuts)
    for (const p of world.pickups) {
      if (p.collected) continue;
      consider(
        p.pos,
        2.9,
        { key: 'E', label: `Collect ${p.label}`, targetType: 'pickup' },
        () => {
          p.collected = true;
          p.mesh.visible = false;
          p.respawnTimer = 160;
          inventory = addItem(inventory, p.itemId, p.itemId === 'stone' || p.itemId === 'branch' ? 2 : 1);
          hands.triggerAction('pickup');
          audio.playPickup();
          syncHandsEquipped();
          showToast(`Collected ${p.label}.`);
          pushHud();
        },
      );
    }

    // 4B. Explorable Shipwreck Collectibles & Salvage
    for (const item of shipwreck.collectibles) {
      if (item.collected) continue;
      consider(
        item.worldPos,
        2.85,
        {
          key: 'E',
          label: item.label,
          sublabel: 'Shipwreck Discovery',
          targetType: 'pickup',
        },
        () => {
          item.collected = true;
          item.mesh.visible = false;
          inventory = addItem(inventory, item.itemId, item.amount);
          hands.triggerAction('pickup');
          audio.playPickup();
          dualSense.triggerHaptic('ui');
          syncHandsEquipped();
          showToast(`Discovered ${ITEM_CATALOG[item.itemId].name}! Added to your pouch.`, 4.0);
          saveProgress(true);
          pushHud();
        },
        0.38,
        -0.25,
      );
    }

    // 4C. Live Beach Crabs (Catch to cook over campfire & eat)
    for (const crab of wildlife.getCollectibleCrabs()) {
      consider(
        new THREE.Vector3(crab.x, crab.y + 0.14, crab.z),
        3.1,
        {
          key: 'E',
          label: 'Catch Beach Crab',
          sublabel: 'Cook over campfire & eat',
          targetType: 'pickup',
        },
        () => {
          if (!wildlife.collectCrab(crab.id)) return;
          inventory = addItem(inventory, 'raw_crab', 1);
          hands.triggerAction('pickup');
          audio.playPickup();
          dualSense.triggerHaptic('ui');
          syncHandsEquipped();
          showToast('Caught a Fresh Beach Crab! Cook it over a campfire to eat.', 3.6);
          saveProgress(true);
          pushHud();
        },
        0.3,
        -0.4,
      );
    }

    // 5. Choppable Driftwood hint
    for (const ch of world.choppables) {
      if (ch.hp <= 0) continue;
      consider(
        ch.pos,
        3.2,
        {
          key: 'LMB',
          label: eq === 'stone_axe' ? 'Chop Driftwood for Firewood' : 'Driftwood Log (Equip Stone Axe [1])',
          targetType: 'tree',
        },
        () => {
          if (eq === 'stone_axe') handlePrimaryAction();
          else {
            equippedSlot = 0;
            syncHandsEquipped();
            handlePrimaryAction();
          }
        },
      );
    }

    // 6. Freshwater Spring / Pool Refresh
    for (const spot of ALL_FRESHWATER_SPOTS) {
      const d = Math.hypot(playerPos.x - spot.x, playerPos.z - spot.z);
      if (d < spot.radius + 2.2) {
        consider(
          new THREE.Vector3(spot.x, spot.waterY, spot.z),
          spot.radius + 2.5,
          { key: 'E', label: `Drink Cool Water (${spot.name})`, targetType: 'freshwater' },
          () => {
            energy = Math.min(100, energy + 15);
            comfort = Math.min(100, comfort + 10);
            hands.triggerAction('eat');
            audio.playWaterSplash(false);
            showToast(`Drank cool freshwater from ${spot.name}.`);
            pushHud();
          },
        );
      }
    }
  };

  // --- Event Listeners ---
  const onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    const isTyping =
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

    if (phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        startGame(false);
      }
      return;
    }

    if (code === 'Escape') {
      e.preventDefault();
      if (phase === 'explore') {
        exitExploreWorld();
      } else if (birdEye.isActive()) {
        toggleBirdEye();
      } else if (radioOpen) {
        toggleRadio();
      } else if (inventoryOpen) {
        toggleInventory();
      } else if (phase === 'playing') {
        pauseGame();
      } else if (phase === 'paused') {
        resumeGame();
      }
      return;
    }

    if (isTyping) return;

    if (phase === 'explore') {
      if (code === 'KeyR') {
        e.preventDefault();
        resetBirdEye();
        selectedExploreIsland = null;
        pushHud();
        return;
      }
      if (code === 'Digit1') {
        selectExploreIsland('home');
        return;
      }
      if (code === 'Digit2') {
        selectExploreIsland('rainforest');
        return;
      }
      if (code === 'Digit3') {
        selectExploreIsland('grassland');
        return;
      }
      if (code === 'Digit0') {
        selectExploreIsland(null);
        return;
      }
      keys.add(code);
      return;
    }

    if (code === 'KeyP') {
      if (phase === 'playing' && !inventoryOpen && !radioOpen) pauseGame();
      else if (phase === 'paused') resumeGame();
      return;
    }

    if (code === 'KeyN') {
      toggleMute();
      return;
    }

    if (phase !== 'playing') return;

    if (code === 'KeyM') {
      e.preventDefault();
      toggleBirdEye();
      return;
    }

    if (birdEye.isActive()) {
      if (code === 'KeyR') {
        e.preventDefault();
        resetBirdEye();
        return;
      }
      keys.add(code);
      return;
    }

    if (code === 'KeyI') {
      e.preventDefault();
      inventoryTab = 'pouch';
      toggleInventory();
      return;
    }

    if (code === 'KeyJ') {
      e.preventDefault();
      openFishingJournal();
      return;
    }

    if (code === 'KeyR') {
      e.preventDefault();
      toggleRadio();
      return;
    }

    if (inventoryOpen || radioOpen) return;

    // Quick Keep [E] / Release [X] keyboard shortcuts during catch showcase!
    if (fishing.phase === 'caught') {
      if (code === 'KeyE' || code === 'Enter') {
        e.preventDefault();
        resolvePendingCatch('keep');
      } else if (code === 'KeyX' || code === 'Backspace') {
        e.preventDefault();
        resolvePendingCatch('release');
      }
      return;
    }

    if (!keys.has(code)) {
      if (code === 'Space') {
        e.preventDefault();
        if (isSeated) {
          standUpFromSeat();
        } else if (!isInAnyVehicle()) {
          jumpBufferTimer = 0.14;
        }
      } else if (code === 'KeyE') {
        audio.unlock();
        if (isInAnyVehicle()) {
          dismountActiveVehicle();
        } else if (activeInteractFn) {
          activeInteractFn();
        }
      } else if (code === 'KeyB') {
        if (isFishingRodActive()) {
          cycleFishingBait();
        }
      } else if (code === 'KeyF') {
        if (!isInAnyVehicle()) {
          if (fishing.phase !== 'idle') resetFishingToIdle();
          equippedSlot = (equippedSlot + 1) % 8;
          syncHandsEquipped();
          pushHud();
        }
      } else if (code === 'KeyC') {
        callDog();
      } else if (code.startsWith('Digit')) {
        const num = parseInt(code.slice(5), 10);
        if (num >= 1 && num <= 8) {
          if (isDrivingBoat && num === 4) {
            toggleBoatFishing();
          } else if (!isInAnyVehicle()) {
            if (fishing.phase !== 'idle' && num !== 4) resetFishingToIdle();
            equippedSlot = num - 1;
            syncHandsEquipped();
            pushHud();
          }
        }
      }
    }
    keys.add(code);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
    // Variable jump height cut on early Space release
    if (e.code === 'Space' && playerVelY > 1.8 && !birdEye.isActive()) {
      playerVelY *= 0.55;
    }
  };

  const clampSeatedLook = () => {
    if (isSeated && seatedMode === 'patio_chair') {
      const diff = Math.atan2(Math.sin(playerYaw - seatBaseYaw), Math.cos(playerYaw - seatBaseYaw));
      playerYaw = seatBaseYaw + THREE.MathUtils.clamp(diff, -1.38, 1.38);
      playerPitch = THREE.MathUtils.clamp(playerPitch, -0.42, 0.52);
    }
  };

  const onMouseMove = (e: MouseEvent) => {
    if ((phase !== 'playing' && phase !== 'explore') || inventoryOpen || radioOpen) return;
    if (birdEye.isActive()) {
      if (birdEyeDragMode !== 'none') {
        const dx = e.clientX - birdEyeLastClientX;
        const dy = e.clientY - birdEyeLastClientY;
        birdEyeLastClientX = e.clientX;
        birdEyeLastClientY = e.clientY;
        if (Math.abs(dx) > 260 || Math.abs(dy) > 260) return;
        if (birdEyeDragMode === 'pan') {
          const rect = renderer.domElement.getBoundingClientRect();
          birdEye.panByScreenDelta(dx, dy, Math.max(1, rect.height), camera.fov);
        } else {
          birdEye.rotateBy(dx, dy);
        }
      }
      return;
    }
    if (pointerLocked || isDraggingLook) {
      if (Math.abs(e.movementX) > 220 || Math.abs(e.movementY) > 220) return;
      const mx = THREE.MathUtils.clamp(e.movementX, -85, 85);
      const my = THREE.MathUtils.clamp(e.movementY, -85, 85);
      const sens = 0.0022;
      playerYaw -= mx * sens;
      playerPitch = THREE.MathUtils.clamp(playerPitch - my * sens, -1.32, 1.32);
      clampSeatedLook();
      lookDeltaX += mx;
      lookDeltaY += my;
    }
  };

  const onMouseDown = (e: MouseEvent) => {
    if ((phase !== 'playing' && phase !== 'explore') || inventoryOpen || radioOpen) return;
    if (e.target !== renderer.domElement) return;
    audio.unlock();

    if (birdEye.isActive()) {
      if (e.button === 0) {
        birdEyeDragMode = 'rotate';
        birdEyeLastClientX = e.clientX;
        birdEyeLastClientY = e.clientY;
        renderer.domElement.style.cursor = 'grabbing';
      } else if (e.button === 2 || e.button === 1) {
        e.preventDefault();
        birdEyeDragMode = 'pan';
        birdEyeLastClientX = e.clientX;
        birdEyeLastClientY = e.clientY;
        renderer.domElement.style.cursor = 'grabbing';
      }
      return;
    }

    if (!pointerLocked) {
      requestLock();
      isDraggingLook = true;
    }

    if (e.button === 0) {
      mouseDownLeft = true;
      handlePrimaryAction();
    } else if (e.button === 2) {
      mouseDownRight = true;
      handleSecondaryAction();
    }
  };

  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      mouseDownLeft = false;
      if (fishing.phase === 'charging') {
        releaseChargedCast();
      }
    }
    if (e.button === 2) mouseDownRight = false;
    isDraggingLook = false;
    if (
      (e.button === 0 && birdEyeDragMode === 'rotate') ||
      ((e.button === 2 || e.button === 1) && birdEyeDragMode === 'pan')
    ) {
      birdEyeDragMode = 'none';
      renderer.domElement.style.cursor = '';
    }
  };

  const onContextMenu = (e: MouseEvent) => {
    if (phase === 'playing' || phase === 'explore') e.preventDefault();
  };

  const onWheel = (e: WheelEvent) => {
    if ((phase !== 'playing' && phase !== 'explore') || inventoryOpen || radioOpen) return;
    if (birdEye.isActive()) {
      e.preventDefault();
      const rect = renderer.domElement.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      birdEye.zoomBy(e.deltaY, ndcX, ndcY, camera);
      return;
    }
    equippedSlot = (equippedSlot + (e.deltaY > 0 ? 1 : 7)) % 8;
    syncHandsEquipped();
    pushHud();
  };

  const onPointerLockChange = () => {
    pointerLocked = document.pointerLockElement === renderer.domElement;
    pushHud();
  };

  const onWindowBlur = () => {
    clearInputs();
  };

  const onVisibilityChange = () => {
    if (document.hidden) clearInputs();
  };

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
  };

  const applyTouchLook = (dx: number, dy: number) => {
    const mx = THREE.MathUtils.clamp(dx, -95, 95);
    const my = THREE.MathUtils.clamp(dy, -95, 95);
    const sens = 0.0044;
    playerYaw -= mx * sens;
    playerPitch = THREE.MathUtils.clamp(playerPitch - my * sens, -1.32, 1.32);
    clampSeatedLook();
    lookDeltaX += mx;
    lookDeltaY += my;
  };

  const onCanvasTouchStart = (e: TouchEvent) => {
    if ((phase !== 'playing' && phase !== 'explore') || inventoryOpen || radioOpen) return;
    if (e.target !== renderer.domElement) return;
    e.preventDefault();
    audio.unlock();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      activeCanvasTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
  };

  const onCanvasTouchMove = (e: TouchEvent) => {
    if ((phase !== 'playing' && phase !== 'explore') || inventoryOpen || radioOpen) return;
    if (activeCanvasTouches.size === 0) return;
    e.preventDefault();

    if (birdEye.isActive() && activeCanvasTouches.size >= 2) {
      const entries = Array.from(activeCanvasTouches.entries());
      const [id1, prev1] = entries[0];
      const [id2, prev2] = entries[1];
      let next1 = prev1;
      let next2 = prev2;
      for (let i = 0; i < e.touches.length; i++) {
        const t = e.touches[i];
        if (t.identifier === id1) next1 = { x: t.clientX, y: t.clientY };
        else if (t.identifier === id2) next2 = { x: t.clientX, y: t.clientY };
      }
      const gesture = computePinchPanGesture(prev1, prev2, next1, next2);
      const rect = renderer.domElement.getBoundingClientRect();
      if (Math.abs(gesture.panDeltaX) > 0.15 || Math.abs(gesture.panDeltaY) > 0.15) {
        birdEye.panByScreenDelta(gesture.panDeltaX, gesture.panDeltaY, Math.max(1, rect.height), camera.fov);
      }
      if (Math.abs(gesture.zoomDeltaY) > 0.15) {
        const ndcX = ((gesture.midX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ndcY = -(((gesture.midY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
        birdEye.zoomBy(gesture.zoomDeltaY, ndcX, ndcY, camera);
      }
      activeCanvasTouches.set(id1, next1);
      activeCanvasTouches.set(id2, next2);
      return;
    }

    // Single-finger drag: rotate Bird's-Eye camera OR smooth First-Person look!
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const prev = activeCanvasTouches.get(t.identifier);
      if (!prev) continue;
      const dx = t.clientX - prev.x;
      const dy = t.clientY - prev.y;
      activeCanvasTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (Math.abs(dx) > 220 || Math.abs(dy) > 220) continue;
      if (birdEye.isActive()) {
        birdEye.rotateBy(dx * 1.15, dy * 1.15);
      } else {
        applyTouchLook(dx, dy);
      }
    }
  };

  const onCanvasTouchEnd = (e: TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      activeCanvasTouches.delete(e.changedTouches[i].identifier);
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('wheel', onWheel, { passive: false });
  renderer.domElement.addEventListener('touchstart', onCanvasTouchStart, { passive: false });
  renderer.domElement.addEventListener('touchmove', onCanvasTouchMove, { passive: false });
  renderer.domElement.addEventListener('touchend', onCanvasTouchEnd);
  renderer.domElement.addEventListener('touchcancel', onCanvasTouchEnd);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  // --- HUD Snapshot Emitter (throttled outside 60Hz loop!) ---
  let lastHudPush = 0;
  const pushHud = () => {
    const hotbar = getHotbarSlots(inventory);
    // yaw = 0 faces -Z (North / Mountain), yaw = PI faces +Z (South / Ocean)
    const heading = (((-THREE.MathUtils.radToDeg(playerYaw)) % 360) + 360) % 360;
    const padStatus = dualSense.getStatus();
    onHudUpdate({
      phase,
      pointerLocked,
      day,
      timeOfDay,
      timeLabel: formatTimeOfDay(timeOfDay),
      period: getTimePeriod(timeOfDay),
      weather,
      energy: Math.round(energy),
      comfort: Math.round(comfort),
      equippedSlot,
      hotbar,
      inventory,
      prompt: activePrompt,
      dogBehavior: dog.state.behavior,
      dogHappiness: Math.round(dog.state.happiness),
      dogDistance: Math.round(Math.hypot(dog.state.x - playerPos.x, dog.state.z - playerPos.z)),
      fishingPhase: fishing.phase,
      fishingReelProgress: Math.round(fishing.reelProgress * 100),
      fishingCastPower: Math.round(fishing.castPower * 100),
      fishingCastValid: fishing.castTargetValid,
      fishingLineTension: Math.round(fishing.lineTension * 100),
      fishingFishBehavior: fishing.fishBehavior,
      fishingZone: fishing.zone,
      fishingPendingCatch: fishing.phase === 'caught' ? fishing.hookedSpecimen : null,
      fishingJournal,
      equippedRodId: fishingJournal.equippedRodId,
      selectedBaitId: fishingJournal.selectedBaitId,
      boatStationaryCanFish: isBoatStationary() && !boatFishingMode,
      rodRigged: fishing.rodRigged,
      isSeated,
      isSeatedOnPatio: isSeated && seatedMode === 'patio_chair',
      birdEyeActive: birdEye.isActive(),
      carryingVolleyball: volleyball.isCarried(),
      roastingProgress: handRoastFish ? Math.round(handRoastProgress * 100) : null,
      toast: toastText,
      fishCaughtCount,
      campfiresLitCount,
      muted: audio.isMuted(),
      inventoryOpen,
      inventoryTab,
      radioOpen,
      radio: radio.getSnapshot(),
      playerHeadingDeg: Math.round(heading * 10) / 10,
      playerX: playerPos.x,
      playerZ: playerPos.z,
      dogX: dog.state.x,
      dogZ: dog.state.z,
      scooterX: scooter.state.x,
      scooterZ: scooter.state.z,
      mapCampfires: campfires.map((c) => ({ x: c.x, z: c.z, lit: c.stage === 'lit' })),
      hasSavedGame: checkHasSavedGame(),
      gamepadConnected: padStatus.connected,
      gamepadName: padStatus.name,
      isRidingScooter,
      scooterSpeedKmh: Math.round(Math.abs(scooter.state.speed) * 3.6),
      scooterBattery: Math.round(scooter.state.battery),
      scooterCharging: scooter.state.isCharging,
      scooterAtDock: scooter.state.chargingAtDock,
      currentIsland: getIslandIdForCoord(playerPos.x, playerPos.z),
      selectedExploreIsland,
      isDrivingBoat,
      boatSpeedKmh: Math.round(Math.abs(boat.state.speed) * 3.6),
      boatBattery: Math.round(boat.state.battery),
      boatCharging: boat.state.isCharging,
      boatX: boat.state.x,
      boatZ: boat.state.z,
      activeBikeIsland: ridingEBikeId,
      bikeSpeedKmh: Math.round(Math.abs(getActiveEBike()?.state.speed ?? 0) * 3.6),
      bikeBattery: Math.round(getActiveEBike()?.state.battery ?? 0),
      bikeCharging: getActiveEBike()?.state.isCharging ?? false,
      rainforestBikeX: rainforestBike.state.x,
      rainforestBikeZ: rainforestBike.state.z,
      grasslandBikeX: grasslandBike.state.x,
      grasslandBikeZ: grasslandBike.state.z,
    });
  };

  // --- Collision & Floor Elevation Resolver ---
  const resolvePlayerPosition = (nextX: number, nextZ: number) => {
    const playerRad = 0.4;

    // 1. House & Scooter Shed Structural Colliders (respecting open/closed front door!)
    for (const box of allWallColliders) {
      if ('isDoor' in box && box.isDoor && houseState.doorOpen) continue;
      const closestX = Math.max(box.minX, Math.min(nextX, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(nextZ, box.maxZ));
      const dx = nextX - closestX;
      const dz = nextZ - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < playerRad * playerRad) {
        const d = Math.sqrt(distSq) || 0.001;
        nextX = closestX + (dx / d) * playerRad;
        nextZ = closestZ + (dz / d) * playerRad;
      }
    }

    // 1B. Abandoned Shipwreck Hull Bulkhead Colliders (keeps boarding ramp & hull breach wide open!)
    const wreckResolved = shipwreck.resolveCollision(nextX, nextZ, playerRad);
    nextX = wreckResolved.x;
    nextZ = wreckResolved.z;

    // 1C. Island Farm Perimeter Fences, Gates, Chicken Coop & Goat Shelter Colliders
    const farmResolved = farms.resolveCollision(nextX, nextZ, playerRad);
    nextX = farmResolved.x;
    nextZ = farmResolved.z;

    // 2. Tree & Large Boulder Obstacles across all 3 islands
    for (const obs of allWorldObstacles) {
      const dx = nextX - obs.x;
      const dz = nextZ - obs.z;
      const minD = obs.radius + playerRad;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq) || 0.001;
        nextX = obs.x + (dx / d) * minD;
        nextZ = obs.z + (dz / d) * minD;
      }
    }

    // 3. Keep player out of deep swim-off ocean on ALL 3 islands (while allowing walking on wooden jetties & shipwreck!)
    const h = groundHeightAt(nextX, nextZ);
    const onWreckFloor = shipwreck.getWalkableFloorY(nextX, nextZ) !== null;
    const onDockFloor = newWorld.getDockFloorY(nextX, nextZ) !== null;
    if (h < -0.55 && !onWreckFloor && !onDockFloor) {
      const nearest = getNearestIslandMeta(nextX, nextZ);
      const dx = nextX - nearest.centerX;
      const dz = nextZ - nearest.centerZ;
      const dist = Math.hypot(dx, dz) || 1;
      nextX -= (dx / dist) * 0.28;
      nextZ -= (dz / dist) * 0.28;
    }

    return { x: nextX, z: nextZ };
  };

  const getWalkableFloorY = (x: number, z: number): number => {
    // Inside wooden house & elevated front porch
    if (
      Math.abs(x - HOUSE_CENTER.x) <= HOUSE_HALF_W + 0.1 &&
      z >= HOUSE_CENTER.z - HOUSE_HALF_D - 0.1 &&
      z <= HOUSE_CENTER.z + HOUSE_HALF_D + 2.45
    ) {
      return HOUSE_FLOOR_Y;
    }
    // Front porch wooden stairs ramp smoothly down to sandy trail
    if (
      Math.abs(x - HOUSE_CENTER.x) <= 1.35 &&
      z > HOUSE_CENTER.z + HOUSE_HALF_D + 2.45 &&
      z <= HOUSE_CENTER.z + HOUSE_HALF_D + 4.1
    ) {
      const t = (z - (HOUSE_CENTER.z + HOUSE_HALF_D + 2.45)) / 1.65;
      const gY = groundHeightAt(x, z);
      return THREE.MathUtils.lerp(HOUSE_FLOOR_Y, gY, t);
    }
    // Raised timber parking deck inside the Solar Scooter Shed
    if (
      Math.abs(x - SCOOTER_SHED_SPEC.centerX) <= SCOOTER_SHED_SPEC.width * 0.52 &&
      Math.abs(z - SCOOTER_SHED_SPEC.centerZ) <= SCOOTER_SHED_SPEC.depth * 0.54
    ) {
      return groundHeightAt(SCOOTER_SHED_SPEC.centerX, SCOOTER_SHED_SPEC.centerZ) + 0.08;
    }
    // Walkable wooden boat jetties on Home, Rainforest, and Grassland islands
    const dockFloor = newWorld.getDockFloorY(x, z);
    if (dockFloor !== null) {
      return dockFloor;
    }
    // Explorable Abandoned Shipwreck boarding ramp, tilted deck, stern cabin & breached cargo hold
    const wreckFloor = shipwreck.getWalkableFloorY(x, z);
    if (wreckFloor !== null) {
      return wreckFloor;
    }
    return Math.max(-0.45, groundHeightAt(x, z));
  };

  // --- Main Simulation Tick ---
  let simTime = 0;
  let lastWallTime = performance.now();
  let frameId = 0;
  let disposed = false;

  const afterDraw = (cb: () => void) => {
    if (disposed) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const tick = () => {
    if (disposed) return;
    const now = performance.now();
    const rawDt = (now - lastWallTime) / 1000;
    lastWallTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (phase !== 'paused') {
      simTime += dt;
    }

    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) {
        toastText = null;
      }
    }

    // Continuous 24-hour clock (~12 minutes per full 24h day when playing)
    if (phase === 'playing') {
      timeOfDay += dt * (24 / 720);
      if (timeOfDay >= 24) {
        timeOfDay -= 24;
        day += 1;
      }
      // Natural gradual weather shifts
      weatherTimer -= dt;
      if (weatherTimer <= 0) {
        weatherTimer = 140 + Math.random() * 140;
        const r = Math.random();
        weather = r < 0.55 ? 'sunny' : r < 0.78 ? 'cloudy' : r < 0.92 ? 'rain' : 'thunderstorm';
      }
    }

    const isNight = timeOfDay >= 19.5 || timeOfDay < 5.75;
    const period = getTimePeriod(timeOfDay);
    const weatherProfile = getWeatherProfile(weather);

    // Poll PS5 DualSense / Standard Gamepad every frame across title, pause, modals & active play
    const pad = dualSense.poll();
    if (pad.connected) {
      if (phase === 'title') {
        if (pad.justPressed.cross || pad.justPressed.options) {
          startGame(false);
        }
      } else if (phase === 'paused') {
        if (pad.justPressed.options || pad.justPressed.circle || pad.justPressed.cross) {
          resumeGame();
        }
      } else if (phase === 'playing') {
        if (radioOpen) {
          if (pad.justPressed.circle || pad.justPressed.dpadRight || pad.justPressed.options) {
            toggleRadio();
          } else if (pad.justPressed.l1) {
            audio.unlock();
            radio.prevStation();
          } else if (pad.justPressed.r1) {
            audio.unlock();
            radio.nextStation();
          } else if (pad.justPressed.cross || pad.justPressed.r2) {
            audio.unlock();
            radio.togglePlay();
          }
        } else if (inventoryOpen) {
          if (
            pad.justPressed.circle ||
            pad.justPressed.triangle ||
            pad.justPressed.touchpad ||
            pad.justPressed.options
          ) {
            toggleInventory();
          }
        } else {
          if (pad.justPressed.options) {
            pauseGame();
          } else if (pad.justPressed.triangle || pad.justPressed.touchpad) {
            toggleInventory();
          } else if (pad.justPressed.dpadRight) {
            toggleRadio();
          } else if (pad.justPressed.dpadUp) {
            callDog();
          } else if (pad.justPressed.dpadDown) {
            if (radio.getSnapshot().isPlaying) {
              radio.togglePlay();
            } else {
              toggleMute();
            }
          } else if (pad.justPressed.l1 && !isInAnyVehicle()) {
            equippedSlot = (equippedSlot + 7) % 8;
            syncHandsEquipped();
            pushHud();
          } else if (pad.justPressed.r1 && !isInAnyVehicle()) {
            equippedSlot = (equippedSlot + 1) % 8;
            syncHandsEquipped();
            pushHud();
          } else if (pad.justPressed.square) {
            audio.unlock();
            if (isInAnyVehicle()) {
              dismountActiveVehicle();
            } else if (activeInteractFn) {
              activeInteractFn();
            }
          } else if (pad.justPressed.circle) {
            if (isInAnyVehicle()) {
              dismountActiveVehicle();
            } else if (isSeated) {
              standUpFromSeat();
            }
          } else if (pad.justPressed.cross && !isInAnyVehicle()) {
            if (isSeated) {
              standUpFromSeat();
            } else {
              jumpBufferTimer = 0.14;
            }
          } else if (pad.justPressed.r2 && !isInAnyVehicle()) {
            handlePrimaryAction();
          } else if (pad.justPressed.l2 && !isInAnyVehicle()) {
            handleSecondaryAction();
          }
        }
      }
    }

    // Update Camera & Player Simulation
    let moveSpeed = 0;
    let isRunning = false;

    const updateParkedBoatAndBikes = (skipBoat = false, skipBike: ElectricBikeId | null = null) => {
      if (!skipBoat) {
        boat.update({
          dt,
          time: simTime,
          isDriving: false,
          throttleInput: 0,
          steerInput: 0,
          timeOfDay,
          weather,
          windStrength: weatherProfile.windStrength,
          isNight,
        });
      }
      if (skipBike !== 'rainforest') {
        rainforestBike.update({
          dt,
          time: simTime,
          isRiding: false,
          throttleInput: 0,
          steerInput: 0,
          timeOfDay,
          weather,
          isNight,
          obstacles: allWorldObstacles,
        });
      }
      if (skipBike !== 'grassland') {
        grasslandBike.update({
          dt,
          time: simTime,
          isRiding: false,
          throttleInput: 0,
          steerInput: 0,
          timeOfDay,
          weather,
          isNight,
          obstacles: allWorldObstacles,
        });
      }
    };

    if (phase === 'title') {
      // Live World Panoramic Flyover showing sparkling ocean shoreline, cosy cottage, solar scooter & far green mountain!
      hands.root.visible = false;
      const sweep = simTime * 0.12;
      const camX = Math.sin(sweep) * 26 + 22;
      const camZ = 48 + Math.cos(sweep * 0.7) * 8;
      const camY = 13.5 + Math.sin(sweep * 0.5) * 1.8;
      camera.position.set(camX, camY, camZ);
      camera.lookAt(HOUSE_CENTER.x + 1, HOUSE_FLOOR_Y + 3.4, HOUSE_CENTER.z - 8);

      scooter.update({
        dt,
        time: simTime,
        isRiding: false,
        throttleInput: 0,
        steerInput: 0,
        timeOfDay,
        weather,
        isNight,
        obstacles: world.obstacles,
        wallColliders: allWallColliders,
      });
      updateParkedBoatAndBikes();
    } else if (phase === 'explore') {
      // Title Screen Explore World Mode: aerial 3-island camera without starting gameplay or altering save state
      hands.root.visible = false;
      const keyFwd =
        (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const keySide =
        (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
        (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const panFwd = THREE.MathUtils.clamp(keyFwd + touchMoveY - (pad.connected ? pad.moveY : 0), -1, 1);
      const panSide = THREE.MathUtils.clamp(keySide + touchMoveX + (pad.connected ? pad.moveX : 0), -1, 1);
      birdEye.panByInput(panFwd, panSide, dt);
      if (pad.connected && (Math.abs(pad.lookX) > 0.01 || Math.abs(pad.lookY) > 0.01)) {
        birdEye.rotateBy(pad.lookX * dt * 240, pad.lookY * dt * 180);
      }

      scooter.update({
        dt,
        time: simTime,
        isRiding: false,
        throttleInput: 0,
        steerInput: 0,
        timeOfDay,
        weather,
        isNight,
        obstacles: world.obstacles,
        wallColliders: allWallColliders,
      });
      updateParkedBoatAndBikes();

      if (Math.abs(currentFov - 56.0) > 0.02) {
        currentFov = THREE.MathUtils.damp(currentFov, 56.0, 8, dt);
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }
      birdEye.update({
        dt,
        time: simTime,
        fpCamPos: _fpCamPos,
        fpCamQuat: _fpCamQuat,
        playerPos,
        playerYaw,
        camera,
        showPlayerMarker: false,
      });
      audio.updateAmbience({
        dt,
        distToOcean: 12,
        windStrength: weatherProfile.windStrength,
        rainIntensity: weatherProfile.rainIntensity,
        nearestFireDist: 99,
        isCookingNearFire: false,
        period,
        paused: true,
      });
    } else {
      hands.root.visible = true;

      if (phase === 'playing' && !inventoryOpen && !radioOpen) {
        const keyFwd =
          (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
          (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        const keySide =
          (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
          (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);

        if (birdEye.isActive()) {
          // Bird's-Eye Aerial Exploration controls — player state & exact position remain preserved!
          const panFwd = THREE.MathUtils.clamp(keyFwd + touchMoveY - (pad.connected ? pad.moveY : 0), -1, 1);
          const panSide = THREE.MathUtils.clamp(keySide + touchMoveX + (pad.connected ? pad.moveX : 0), -1, 1);
          birdEye.panByInput(panFwd, panSide, dt);
          if (pad.connected && (Math.abs(pad.lookX) > 0.01 || Math.abs(pad.lookY) > 0.01)) {
            birdEye.rotateBy(pad.lookX * dt * 240, pad.lookY * dt * 180);
          }
          scooter.update({
            dt,
            time: simTime,
            isRiding: false,
            throttleInput: 0,
            steerInput: 0,
            timeOfDay,
            weather,
            isNight,
            obstacles: world.obstacles,
            wallColliders: allWallColliders,
          });
          updateParkedBoatAndBikes();
        } else {
          // Right Analog Stick smooth first-person camera look
          if (pad.connected && (Math.abs(pad.lookX) > 0.001 || Math.abs(pad.lookY) > 0.001)) {
            const dyaw = pad.lookX * dt * 2.35;
            const dpitch = pad.lookY * dt * 1.75;
            playerYaw -= dyaw;
            playerPitch = THREE.MathUtils.clamp(playerPitch - dpitch, -1.32, 1.32);
            clampSeatedLook();
            lookDeltaX += dyaw * 320;
            lookDeltaY += dpitch * 320;
          }

          if (isRidingScooter) {
            // --- Solar Mini Scooter First-Person Driving ---
            const throttleIn = THREE.MathUtils.clamp(
              keyFwd + touchMoveY + (pad.r2Held ? 1 : 0) - (pad.l2Held ? 1 : 0) - (pad.connected ? pad.moveY : 0),
              -1,
              1,
            );
            scooterThrottleIn = throttleIn;
            const steerIn = THREE.MathUtils.clamp(
              keySide + touchMoveX + (pad.connected ? pad.moveX : 0),
              -1,
              1,
            );

            const prevScooterYaw = scooter.state.yaw;
            scooter.update({
              dt,
              time: simTime,
              isRiding: true,
              throttleInput: throttleIn,
              steerInput: steerIn,
              timeOfDay,
              weather,
              isNight,
              obstacles: world.obstacles,
              wallColliders: allWallColliders,
            });
            updateParkedBoatAndBikes();

            // Rotate first-person view smoothly along with scooter steering while allowing free look
            playerYaw += scooter.state.yaw - prevScooterYaw;
            playerPos.set(scooter.state.x, scooter.state.y, scooter.state.z);
            moveSpeed = Math.abs(scooter.state.speed);
            isGrounded = true;
          } else if (isDrivingBoat) {
            // --- Solar Electric Motorboat First-Person Navigation ---
            scooter.update({
              dt,
              time: simTime,
              isRiding: false,
              throttleInput: 0,
              steerInput: 0,
              timeOfDay,
              weather,
              isNight,
              obstacles: world.obstacles,
              wallColliders: allWallColliders,
            });

            const rawThrottleIn = THREE.MathUtils.clamp(
              keyFwd + touchMoveY + (pad.r2Held && !boatFishingMode ? 1 : 0) - (pad.l2Held ? 1 : 0) - (pad.connected ? pad.moveY : 0),
              -1,
              1,
            );
            // Pressing throttle smoothly stows fishing rod and resumes sailing!
            if (boatFishingMode && Math.abs(rawThrottleIn) > 0.15) {
              boatFishingMode = false;
              if (fishing.phase !== 'idle') resetFishingToIdle();
              syncHandsEquipped();
              pushHud();
            }
            const throttleIn = boatFishingMode ? 0 : rawThrottleIn;
            scooterThrottleIn = throttleIn;
            const steerIn = boatFishingMode
              ? 0
              : THREE.MathUtils.clamp(
                  keySide + touchMoveX + (pad.connected ? pad.moveX : 0),
                  -1,
                  1,
                );

            const prevBoatYaw = boat.state.yaw;
            boat.update({
              dt,
              time: simTime,
              isDriving: !boatFishingMode,
              throttleInput: throttleIn,
              steerInput: steerIn,
              timeOfDay,
              weather,
              windStrength: weatherProfile.windStrength,
              isNight,
            });
            updateParkedBoatAndBikes(true, null);

            playerYaw += boat.state.yaw - prevBoatYaw;
            playerPos.set(boat.state.x, boat.state.y, boat.state.z);
            moveSpeed = Math.abs(boat.state.speed);
            isGrounded = true;
          } else if (ridingEBikeId) {
            // --- Rainforest / Grassland Electric Bike First-Person Riding ---
            scooter.update({
              dt,
              time: simTime,
              isRiding: false,
              throttleInput: 0,
              steerInput: 0,
              timeOfDay,
              weather,
              isNight,
              obstacles: world.obstacles,
              wallColliders: allWallColliders,
            });

            const activeBike = getActiveEBike()!;
            const throttleIn = THREE.MathUtils.clamp(
              keyFwd + touchMoveY + (pad.r2Held ? 1 : 0) - (pad.l2Held ? 1 : 0) - (pad.connected ? pad.moveY : 0),
              -1,
              1,
            );
            scooterThrottleIn = throttleIn;
            const steerIn = THREE.MathUtils.clamp(
              keySide + touchMoveX + (pad.connected ? pad.moveX : 0),
              -1,
              1,
            );

            const prevBikeYaw = activeBike.state.yaw;
            activeBike.update({
              dt,
              time: simTime,
              isRiding: true,
              throttleInput: throttleIn,
              steerInput: steerIn,
              timeOfDay,
              weather,
              isNight,
              obstacles: allWorldObstacles,
            });
            updateParkedBoatAndBikes(false, ridingEBikeId);

            playerYaw += activeBike.state.yaw - prevBikeYaw;
            playerPos.set(activeBike.state.x, activeBike.state.y, activeBike.state.z);
            moveSpeed = Math.abs(activeBike.state.speed);
            isGrounded = true;
          } else {
            scooterThrottleIn = 0;
            // Vehicles parked & solar charging while on foot
            scooter.update({
              dt,
              time: simTime,
              isRiding: false,
              throttleInput: 0,
              steerInput: 0,
              timeOfDay,
              weather,
              isNight,
              obstacles: world.obstacles,
              wallColliders: allWallColliders,
            });
            updateParkedBoatAndBikes();

            const fwdIn = THREE.MathUtils.clamp(keyFwd + touchMoveY - (pad.connected ? pad.moveY : 0), -1, 1);
            const sideIn = THREE.MathUtils.clamp(keySide + touchMoveX + (pad.connected ? pad.moveX : 0), -1, 1);

            // Stand up smoothly if player begins walking while seated (patio lounge stays seated until E/Space!)
            if (isSeated && seatedMode !== 'patio_chair' && (Math.abs(fwdIn) > 0.1 || Math.abs(sideIn) > 0.1)) {
              standUpFromSeat();
            }

            // First-Person Movement (WASD / Arrows / Touch Joystick / DualSense Left Stick)
            if (!isSeated) {
            // Cancel fishing if player walks away (but keep catch showcase or charging intact if stationary)
            if ((Math.abs(fwdIn) > 0.14 || Math.abs(sideIn) > 0.14) && fishing.phase !== 'idle' && fishing.phase !== 'caught') {
              resetFishingToIdle();
            }

            _forward.set(-Math.sin(playerYaw), 0, -Math.cos(playerYaw));
            _right.set(Math.cos(playerYaw), 0, -Math.sin(playerYaw));
            _move.set(0, 0, 0).addScaledVector(_forward, fwdIn).addScaledVector(_right, sideIn);

            isRunning =
              (keys.has('ShiftLeft') ||
                keys.has('ShiftRight') ||
                touchSprint ||
                (pad.connected && pad.sprintHeld)) &&
              energy > 6;
            const moveMag = _move.length();
            if (moveMag > 0.01) {
              if (moveMag > 1) _move.divideScalar(moveMag);
              const speed = isRunning ? RUN_SPEED : WALK_SPEED;
              const resolved = resolvePlayerPosition(
                playerPos.x + _move.x * speed * dt,
                playerPos.z + _move.z * speed * dt,
              );
              const moved = Math.hypot(resolved.x - playerPos.x, resolved.z - playerPos.z);
              playerPos.x = resolved.x;
              playerPos.z = resolved.z;
              moveSpeed = moved / dt;

              if (isRunning) {
                energy = Math.max(4, energy - dt * 1.4);
              }

              // Distance-synced human footsteps, beach sand footprints & shallow water wading ripples!
              if (isGrounded) {
                stepDistAccum += moved;
                const strideLen = isRunning ? 1.55 : 1.15;
                if (stepDistAccum >= strideLen) {
                  stepDistAccum = 0;
                  const surf = surfaceTypeAt(playerPos.x, playerPos.z);
                  if (surf === 'beach') {
                    const { isWetSand } = footprints.addFootprint({
                      x: playerPos.x,
                      z: playerPos.z,
                      yaw: playerYaw,
                      isLeft: leftFootNext,
                      isRunning,
                      time: simTime,
                      windStrength: weatherProfile.windStrength,
                    });
                    leftFootNext = !leftFootNext;
                    audio.playFootstep('beach', isWetSand);
                  } else if (surf === 'ocean' || surf === 'freshwater') {
                    footprints.addWaterRipple({
                      x: playerPos.x,
                      y: surf === 'ocean' ? WATER_LEVEL : playerPos.y,
                      z: playerPos.z,
                      heavy: isRunning,
                    });
                    audio.playFootstep(surf, true);
                  } else {
                    audio.playFootstep(surf, false);
                  }
                }
              }
            }

            // Jump with Coyote Time & Input Buffering
            if (isGrounded) coyoteTimer = 0.1;
            else coyoteTimer = Math.max(0, coyoteTimer - dt);
            jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);

            if (jumpBufferTimer > 0 && coyoteTimer > 0) {
              playerVelY = JUMP_SPEED;
              isGrounded = false;
              coyoteTimer = 0;
              jumpBufferTimer = 0;
              audio.playFootstep(surfaceTypeAt(playerPos.x, playerPos.z));
            }

            // Vertical physics & walkable floor clamping
            const floorY = getWalkableFloorY(playerPos.x, playerPos.z);
            playerVelY -= GRAVITY * dt;
            playerPos.y += playerVelY * dt;
            if (playerPos.y <= floorY) {
              playerPos.y = floorY;
              playerVelY = 0;
              isGrounded = true;
            } else {
              isGrounded = false;
            }
          }
          }

          // Keyboard fallback look (Q / brackets when not using mouse) - kept subtle
          if (keys.has('BracketLeft')) {
            playerYaw += dt * 1.6;
            clampSeatedLook();
          }
          if (keys.has('BracketRight')) {
            playerYaw -= dt * 1.6;
            clampSeatedLook();
          }
        }
      } else if (phase !== 'paused') {
        scooter.update({
          dt,
          time: simTime,
          isRiding: false,
          throttleInput: 0,
          steerInput: 0,
          timeOfDay,
          weather,
          isNight,
          obstacles: world.obstacles,
          wallColliders: allWallColliders,
        });
        updateParkedBoatAndBikes();
      }

      // First-Person Camera Transform (ALWAYS first-person — smoothly transitions to Bird's-Eye when toggled!)
      if (isRidingScooter) {
        scooter.getRiderEyePos(camera.position);
        const rideBob = Math.sin(simTime * 19.0) * 0.004 * Math.min(1, Math.abs(scooter.state.speed) / 7);
        camera.position.y += rideBob;
        headBobY = THREE.MathUtils.damp(headBobY, 0, 12, dt);
        headBobX = THREE.MathUtils.damp(headBobX, 0, 12, dt);
      } else if (isDrivingBoat) {
        boat.getDriverEyePos(camera.position);
        headBobY = THREE.MathUtils.damp(headBobY, 0, 12, dt);
        headBobX = THREE.MathUtils.damp(headBobX, 0, 12, dt);
      } else if (ridingEBikeId) {
        const activeBike = getActiveEBike()!;
        activeBike.getRiderEyePos(camera.position);
        const bikeBob = Math.sin(simTime * 16.0) * 0.005 * Math.min(1, Math.abs(activeBike.state.speed) / 8);
        camera.position.y += bikeBob;
        headBobY = THREE.MathUtils.damp(headBobY, 0, 12, dt);
        headBobX = THREE.MathUtils.damp(headBobX, 0, 12, dt);
      } else if (isSeated && seatedMode === 'patio_chair') {
        // Smooth transition into ocean-view teak patio lounge chair + gentle calm breathing motion
        seatCamPos.x = THREE.MathUtils.damp(seatCamPos.x, seatTargetEyePos.x, 7.5, dt);
        seatCamPos.y = THREE.MathUtils.damp(seatCamPos.y, seatTargetEyePos.y, 7.5, dt);
        seatCamPos.z = THREE.MathUtils.damp(seatCamPos.z, seatTargetEyePos.z, 7.5, dt);
        const calmBreath = Math.sin(simTime * 1.45) * 0.008;
        camera.position.set(seatCamPos.x, seatCamPos.y + calmBreath, seatCamPos.z);
        headBobY = THREE.MathUtils.damp(headBobY, 0, 12, dt);
        headBobX = THREE.MathUtils.damp(headBobX, 0, 12, dt);
      } else {
        // Subtle natural human walking/running head stride rhythm (gentle, zero motion sickness)
        if (phase === 'playing' && isGrounded && !isSeated && moveSpeed > 0.25) {
          headBobPhase += dt * (isRunning ? 10.6 : 6.8);
          const strideNorm = Math.min(1, moveSpeed / (isRunning ? RUN_SPEED : WALK_SPEED));
          const targetBobY = Math.abs(Math.sin(headBobPhase)) * (isRunning ? 0.042 : 0.022) * strideNorm;
          const targetBobX = Math.cos(headBobPhase) * (isRunning ? 0.014 : 0.008) * strideNorm;
          headBobY = THREE.MathUtils.damp(headBobY, targetBobY, 14, dt);
          headBobX = THREE.MathUtils.damp(headBobX, targetBobX, 14, dt);
        } else {
          headBobY = THREE.MathUtils.damp(headBobY, 0, 10, dt);
          headBobX = THREE.MathUtils.damp(headBobX, 0, 10, dt);
        }
        const sideX = Math.cos(playerYaw) * headBobX;
        const sideZ = -Math.sin(playerYaw) * headBobX;
        camera.position.set(playerPos.x + sideX, playerPos.y + EYE_HEIGHT + headBobY, playerPos.z + sideZ);
      }
      camera.rotation.order = 'YXZ';
      camera.rotation.y = playerYaw;
      camera.rotation.x = playerPitch;
      camera.rotation.z = 0;

      // Subtle dynamic FOV sense of speed when sprinting or cruising vehicles
      const activeBike = getActiveEBike();
      const targetFov = birdEye.isActive()
        ? 58.0
        : isRidingScooter
          ? 68 + Math.min(1, Math.abs(scooter.state.speed) / 11) * 4.2
          : isDrivingBoat
            ? 68 + Math.min(1, Math.abs(boat.state.speed) / 16) * 5.2
            : activeBike
              ? 68 + Math.min(1, Math.abs(activeBike.state.speed) / 12) * 4.6
              : isRunning && moveSpeed > 4.5
                ? 71.2
                : 68.0;
      if (Math.abs(currentFov - targetFov) > 0.02) {
        currentFov = THREE.MathUtils.damp(currentFov, targetFov, 7, dt);
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }
      // Update camera world matrix BEFORE hand handlebar IK & Bird's-Eye camera blending
      camera.updateMatrixWorld(true);
      _fpCamPos.copy(camera.position);
      _fpCamQuat.copy(camera.quaternion);
      const aerialOverride = birdEye.update({
        dt,
        time: simTime,
        fpCamPos: _fpCamPos,
        fpCamQuat: _fpCamQuat,
        playerPos,
        playerYaw,
        camera,
      });
      // Keep Bird's-Eye unobstructed; on patio chair show hands ONLY when fishing rod is equipped!
      const patioHoldingRod = isSeated && seatedMode === 'patio_chair' && getEquippedItem() === 'fishing_rod';
      const hideHandsForRelaxOrAerial =
        (aerialOverride && birdEye.getBlendAlpha() >= 0.12) ||
        (isSeated && seatedMode === 'patio_chair' && !patioHoldingRod);
      hands.root.visible = !hideHandsForRelaxOrAerial;

      // Update Complete Relaxing Fishing Mechanics (never cancelled when switching to Bird's-Eye View!)
      if (phase === 'playing') {
        // Release charged cast on DualSense R2 release as well
        if (prevPadR2Held && !pad.r2Held && fishing.phase === 'charging') {
          releaseChargedCast();
        }
        prevPadR2Held = pad.r2Held;

        const rodActiveNow = isFishingRodActive();
        const reelHeldNow = mouseDownLeft || pad.r2Held;

        if (fishing.phase === 'idle' && rodActiveNow && !birdEye.isActive() && !inventoryOpen && !radioOpen) {
          // Subtle live water preview so target reticle highlights valid fishing spots
          const preview = evaluateCastTarget(0.55);
          fishing.castTargetValid = preview.valid;
          fishing.castTargetX = preview.landingX;
          fishing.castTargetY = preview.landingY;
          fishing.castTargetZ = preview.landingZ;
          fishing.zone = preview.zone;
        } else if (fishing.phase === 'charging') {
          if (!rodActiveNow) {
            resetFishingToIdle();
          } else {
            fishing.castPower = Math.min(1, fishing.castPower + dt * 0.85);
            const preview = evaluateCastTarget(fishing.castPower);
            fishing.castTargetValid = preview.valid;
            fishing.castTargetX = preview.landingX;
            fishing.castTargetY = preview.landingY;
            fishing.castTargetZ = preview.landingZ;
            fishing.zone = preview.zone;
            if (!mouseDownLeft && !pad.r2Held && !touchPrimaryHeld) {
              releaseChargedCast();
            }
          }
        } else if (fishing.phase === 'casting') {
          fishing.timer -= dt;
          fishing.castFlightT = THREE.MathUtils.clamp(1 - fishing.timer / 0.56, 0, 1);
          const ft = fishing.castFlightT;
          const arcH = Math.sin(ft * Math.PI) * (1.8 + fishing.castPower * 2.6);
          fishing.bobberX = THREE.MathUtils.lerp(fishing.castOriginX, fishing.castTargetX, ft);
          fishing.bobberZ = THREE.MathUtils.lerp(fishing.castOriginZ, fishing.castTargetZ, ft);
          fishing.bobberY = THREE.MathUtils.lerp(fishing.castOriginY, fishing.castTargetY, ft) + arcH;

          if (fishing.timer <= 0) {
            fishing.phase = 'waiting';
            fishing.bobberX = fishing.castTargetX;
            fishing.bobberY = fishing.castTargetY;
            fishing.bobberZ = fishing.castTargetZ;
            fishing.biteTimer = computeBiteWaitSeconds({
              zone: fishing.zone,
              baitId: fishingJournal.selectedBaitId,
              period: getTimePeriod(timeOfDay),
              weather,
              randVal: Math.random(),
            });
            audio.playWaterSplash(false, { x: fishing.bobberX, y: fishing.bobberY, z: fishing.bobberZ });
            fishingVis.triggerSplash(fishing.bobberX, fishing.bobberY, fishing.bobberZ, 1.0);
          }
        } else if (fishing.phase === 'waiting') {
          // Gentle natural wind drift on bobber
          fishing.bobberX += Math.sin(simTime * 0.55) * 0.045 * dt;
          fishing.bobberZ += Math.cos(simTime * 0.45) * 0.045 * dt;
          fishing.biteTimer -= dt;
          if (fishing.biteTimer <= 0) {
            const speciesId = rollFishSpecies({
              zone: fishing.zone,
              waterDepth: fishing.waterDepth,
              period: getTimePeriod(timeOfDay),
              weather,
              rodId: fishingJournal.equippedRodId,
              baitId: fishingJournal.selectedBaitId,
              randVal: Math.random(),
            });
            const specimen = generateFishSpecimen(speciesId, fishing.zone, Math.random(), Math.random());
            fishing.hookedSpeciesId = speciesId;
            fishing.hookedSpecimen = specimen;
            fishing.hookedFish = specimen.cookableItemId;
            fishing.phase = 'biting';
            fishing.timer = 4.2; // Generous relaxing window to hook the fish!
            audio.playFishBite({ x: fishing.bobberX, y: fishing.bobberY, z: fishing.bobberZ });
            fishingVis.triggerSplash(fishing.bobberX, fishing.bobberY, fishing.bobberZ, 1.2);
            dualSense.triggerHaptic('bite');
            showToast('Fish on the line! Click & hold Left Mouse to reel it in!', 3.6);
            pushHud();
          }
        } else if (fishing.phase === 'biting') {
          fishing.timer -= dt;
          if (fishing.timer <= 0) {
            fishing.phase = 'waiting';
            fishing.hookedFish = null;
            fishing.hookedSpeciesId = null;
            fishing.hookedSpecimen = null;
            fishing.biteTimer = computeBiteWaitSeconds({
              zone: fishing.zone,
              baitId: fishingJournal.selectedBaitId,
              period: getTimePeriod(timeOfDay),
              weather,
              randVal: Math.random(),
            });
            showToast('The fish nibbled and swam off — stay patient!', 2.4);
          }
        } else if (fishing.phase === 'reeling' && fishingFight && fishing.hookedSpeciesId && fishing.hookedSpecimen) {
          const step = stepFishingFight(fishingFight, {
            dt,
            reelingInput: reelHeldNow,
            rodId: fishingJournal.equippedRodId,
            speciesId: fishing.hookedSpeciesId,
            specimenWeightKg: fishing.hookedSpecimen.weightKg,
            randVal: Math.random(),
          });
          fishingFight = step.next;
          fishing.reelProgress = step.next.reelProgress;
          fishing.lineTension = step.next.lineTension;
          fishing.fishStamina = step.next.fishStamina;
          fishing.fishBehavior = step.next.fishBehavior;
          fishing.fishDartDir = step.next.dartDir;

          // Pull bobber realistically toward player while fish darts laterally across the waves
          const toPlayerX = playerPos.x - fishing.bobberX;
          const toPlayerZ = playerPos.z - fishing.bobberZ;
          const distNow = Math.hypot(toPlayerX, toPlayerZ) || 1;
          const perpX = -toPlayerZ / distNow;
          const perpZ = toPlayerX / distNow;
          const pullRate = reelHeldNow ? 0.55 : -0.14;
          const lateralAmp =
            step.next.fishBehavior === 'darting' ? 2.4 : step.next.fishBehavior === 'pulling' ? 1.1 : 0.25;
          if (distNow > 2.2 || pullRate < 0) {
            fishing.bobberX += (toPlayerX / distNow) * pullRate * dt * 2.8 + perpX * step.next.dartDir * lateralAmp * dt;
            fishing.bobberZ += (toPlayerZ / distNow) * pullRate * dt * 2.8 + perpZ * step.next.dartDir * lateralAmp * dt;
          }

          if (reelHeldNow && simTime - lastReelSoundTime > 0.13) {
            lastReelSoundTime = simTime;
            audio.playReelClick();
          }
          if (step.next.lineTension > 0.72 && simTime - lastTensionSoundTime > 0.26) {
            lastTensionSoundTime = simTime;
            audio.playLineTensionCreak(step.next.lineTension);
          }
          if (step.next.fishBehavior === 'darting' && simTime - lastStruggleSplashTime > 0.65) {
            lastStruggleSplashTime = simTime;
            audio.playFishStruggleSplash({ x: fishing.bobberX, y: fishing.bobberY, z: fishing.bobberZ });
          }

          if (step.outcome === 'caught') {
            // Showcase sculpted 3D caught fish and let player Keep or Release!
            const prevRec = fishingJournal.records[fishing.hookedSpecimen.speciesId];
            fishing.hookedSpecimen = {
              ...fishing.hookedSpecimen,
              isNewSpecies: !prevRec.discovered,
              isNewRecordLength: fishing.hookedSpecimen.lengthCm > prevRec.bestLengthCm,
              isNewRecordWeight: fishing.hookedSpecimen.weightKg > prevRec.bestWeightKg,
            };
            fishing.phase = 'caught';
            fishing.lineTension = 0;
            mouseDownLeft = false;
            touchPrimaryHeld = false;
            releaseLock();
            audio.playCatchChime();
            dualSense.triggerHaptic('catch');
            pushHud();
          } else if (step.outcome === 'line_snapped') {
            audio.playLineSnap();
            resetFishingToIdle();
            showToast('Line snapped! Release reeling briefly whenever tension turns red.', 3.4);
            pushHud();
          } else if (step.outcome === 'escaped_slack') {
            resetFishingToIdle();
            showToast('The fish slipped free on a slack line — keep gentle tension!', 3.2);
            pushHud();
          }
        }

        // Update Campfires & Cooking Progression
        let campfiresChanged = false;
        let anyCookingNear = false;
        let nearestLitDist = Infinity;
        let nearestLitPos: THREE.Vector3 | null = null;

        for (let i = 0; i < campfires.length; i++) {
          let cf = campfires[i];
          if (cf.stage === 'lit') {
            const d = Math.hypot(cf.x - playerPos.x, cf.z - playerPos.z);
            if (d < nearestLitDist) {
              nearestLitDist = d;
              nearestLitPos = new THREE.Vector3(cf.x, cf.y, cf.z);
            }
            // Gentle slow fuel burn
            cf = { ...cf, fuel: Math.max(12, cf.fuel - dt * 0.08) };
            if (cf.cooking) {
              anyCookingNear = true;
              const stepped = stepCookingProgress(cf, dt);
              cf = stepped.campfire;
              if (stepped.justFinished) {
                const cookedId = ITEM_CATALOG[cf.cooking!.fishId].cookedId!;
                showToast(`${ITEM_CATALOG[cookedId].name} is done cooking! Press E to collect.`);
                audio.playCatchChime();
              }
            }
            campfires[i] = cf;
            campfiresChanged = true;
          }
        }
        if (campfiresChanged) {
          campfireVis.sync(campfires);
        }

        // Hand-held Roasting Stick Cooking Progression when standing near lit campfire!
        const roastingOverFire =
          !isInAnyVehicle() &&
          getEquippedItem() === 'roasting_stick' &&
          handRoastFish !== null &&
          nearestLitDist < 3.6;
        if (roastingOverFire && handRoastProgress < 1) {
          anyCookingNear = true;
          handRoastProgress = Math.min(1, handRoastProgress + dt * 0.16);
          if (handRoastProgress >= 1) {
            const cookedId = ITEM_CATALOG[handRoastFish!].cookedId!;
            audio.playCatchChime();
            showToast(`${ITEM_CATALOG[cookedId].name} is roasted! Left-click to collect.`);
          }
          syncHandsEquipped();
        }

        // Update First-Person 5-Fingered Hands (locked directly to handlebar / steering wheel grips in any vehicle!)
        let activeVehicleTargets: typeof _scooterGripTargets | null = null;
        let activeVehicleSteer = 0;
        if (isRidingScooter) {
          scooter.getHandlebarGripWorldTransforms(_scooterGripWorld);
          _scooterGripTargets.throttleInput = scooterThrottleIn;
          _scooterGripTargets.speed = scooter.state.speed;
          activeVehicleTargets = _scooterGripTargets;
          activeVehicleSteer = scooter.state.steerAngle;
        } else if (isDrivingBoat) {
          boat.getHandlebarGripWorldTransforms(_scooterGripWorld);
          _scooterGripTargets.throttleInput = scooterThrottleIn;
          _scooterGripTargets.speed = boat.state.speed;
          activeVehicleTargets = _scooterGripTargets;
          activeVehicleSteer = -boat.state.steerAngle * 0.55;
        } else if (ridingEBikeId) {
          const activeBike = getActiveEBike()!;
          activeBike.getHandlebarGripWorldTransforms(_scooterGripWorld);
          _scooterGripTargets.throttleInput = scooterThrottleIn;
          _scooterGripTargets.speed = activeBike.state.speed;
          activeVehicleTargets = _scooterGripTargets;
          activeVehicleSteer = activeBike.state.steerAngle;
        }
        hands.update({
          dt,
          time: simTime,
          moveSpeed,
          isRunning,
          isGrounded,
          fishingPhase: fishing.phase,
          fishingCastPower: fishing.castPower,
          fishingLineTension: fishing.lineTension,
          fishingFishDartDir: fishing.fishDartDir,
          isReelingInput: mouseDownLeft || pad.r2Held,
          roastingOverFire,
          roastProgress: handRoastProgress,
          lookDeltaX,
          lookDeltaY,
          isRidingScooter: isInAnyVehicle() && !boatFishingMode,
          scooterSteer: activeVehicleSteer,
          scooterGripTargets: boatFishingMode ? null : activeVehicleTargets,
        });
        lookDeltaX = 0;
        lookDeltaY = 0;

        // Update 3D Fishing Line, Bobber, Ripples, Underwater Shadow & Caught 3D Fish Showcase
        if (hands.root.visible) {
          hands.getRodTipWorldPos(_rodTip);
        } else {
          // Anchor line gracefully to player's outstretched rod tip during Bird's-Eye View!
          _rodTip.set(
            playerPos.x - Math.sin(playerYaw) * 1.45,
            playerPos.y + EYE_HEIGHT + 0.35,
            playerPos.z - Math.cos(playerYaw) * 1.45,
          );
        }
        fishingVis.update({
          fishing,
          rodEquipped: isFishingRodActive(),
          rodTipPos: _rodTip,
          camera,
          birdEyeActive: birdEye.isActive(),
          time: simTime,
          dt,
        });
        underwaterFish.update(dt, simTime, playerPos);

        // Update Context [E] Interaction Prompt
        computeContextInteraction();

        // Sync 3D AudioListener to player camera for spatial dog vocals, dolphin splashes & shipwreck creaks
        camera.getWorldDirection(_camDir);
        audio.updateListener(camera.position, _camDir, camera.up);

        // Update Dog Companion AI (keeps Bodie safely at Home Island when the player sails to outer islands!)
        const currentIslandId = getIslandIdForCoord(playerPos.x, playerPos.z);
        const dogTargetPos =
          currentIslandId === 'home'
            ? playerPos
            : _tempPos.set(HOUSE_CENTER.x, HOUSE_FLOOR_Y, HOUSE_CENTER.z + 5.2);
        dog.update({
          dt,
          time: simTime,
          playerPos: dogTargetPos,
          playerCameraPos: camera.position,
          playerSpeed: currentIslandId === 'home' ? moveSpeed : 0,
          playerIsSeated: currentIslandId === 'home' ? isSeated : true,
          litCampfirePos: nearestLitPos,
          porchSleepPos: house.porchSleepPos,
          timeOfDay,
          obstacles: world.obstacles,
          wallColliders: allWallColliders,
          doorOpen: houseState.doorOpen,
          wildlifeEntities: wildlife.getEntities(),
          onBark: (dist) => {
            if (currentIslandId === 'home') audio.playDogBark(dist);
          },
          onVocal: (type, worldPos, dist) => {
            if (currentIslandId !== 'home') return;
            const dogOutdoors = !isInsideHouseFootprint(worldPos.x, worldPos.z, -0.2);
            audio.playDogVocalisation(type, worldPos, dist, dogOutdoors);
          },
          onFootstep: (dist) => {
            if (currentIslandId === 'home') audio.playDogFootstep(dist);
          },
          onFetchReturned: () => {
            audio.playDogVocalisation(
              'happy',
              { x: dog.state.x, y: dog.state.y + 0.55, z: dog.state.z },
              Math.hypot(dog.state.x - playerPos.x, dog.state.z - playerPos.z),
              !isInsideHouseFootprint(dog.state.x, dog.state.z, -0.2),
            );
            showToast('Bodie proudly dropped the stick at your feet!');
          },
        });

        // Update Positional Environmental Audio across all 3 Islands & Open Ocean!
        const nearestMeta = getNearestIslandMeta(playerPos.x, playerPos.z);
        const distFromNearestCenter = Math.hypot(
          playerPos.x - nearestMeta.centerX,
          playerPos.z - nearestMeta.centerZ,
        );
        const distToOcean =
          currentIslandId === 'ocean'
            ? 0
            : Math.max(0, nearestMeta.radius * 0.62 - distFromNearestCenter);
        const playerIndoors =
          currentIslandId === 'home' &&
          !isInAnyVehicle() &&
          isInsideHouseFootprint(playerPos.x, playerPos.z, -0.35);
        const distToShipwreck = Math.hypot(playerPos.x - SHIPWRECK_POS.x, playerPos.z - SHIPWRECK_POS.z);
        const insideShipwreck =
          currentIslandId === 'home' &&
          !isInAnyVehicle() &&
          shipwreck.isPlayerInsideWreck(playerPos.x, playerPos.z);
        const waterfallDist = Math.hypot(
          playerPos.x - RAINFOREST_WATERFALL.x,
          playerPos.z - RAINFOREST_WATERFALL.z,
        );
        audio.updateAmbience({
          dt,
          distToOcean,
          windStrength: weatherProfile.windStrength,
          rainIntensity: weatherProfile.rainIntensity,
          nearestFireDist: nearestLitDist,
          isCookingNearFire: anyCookingNear,
          period,
          paused: false,
          isIndoors: playerIndoors,
          doorOpen: houseState.doorOpen,
          shipwreckDist: distToShipwreck,
          shipwreckPos: shipwreck.worldPos,
          isInsideShipwreck: insideShipwreck,
          islandId: currentIslandId,
          waterfallDist,
          boatSpeed: isDrivingBoat ? boat.state.speed : 0,
          ebikeSpeed: getActiveEBike()?.state.speed ?? 0,
        });
        // Spatial volume attenuation for live Patio Radio based on player distance from porch radio!
        const distToRadio = playerPos.distanceTo(house.radioWorldPos);
        radio.updateSpatialDistance(distToRadio);
      } else {
        audio.updateAmbience({
          dt,
          distToOcean: 20,
          windStrength: weatherProfile.windStrength,
          rainIntensity: weatherProfile.rainIntensity,
          nearestFireDist: 99,
          isCookingNearFire: false,
          period,
          paused: true,
        });
      }
    }

    // Always animate atmosphere, ocean waves, palm wind, wildlife, shipwreck, footprints, house & campfires
    if (phase !== 'paused') {
      const atm = atmosphere.update({
        time: simTime,
        dt,
        timeOfDay,
        weather,
        cameraPos: camera.position,
        shelters: rainShelters,
        onThunder: () => audio.playThunder(),
      });
      world.updateWind(
        simTime,
        atm.windStrength,
        dt,
        camera.position,
        atmosphere.sunLight.position,
        atmosphere.sunLight.color,
        atm.rainWetness,
      );
      wildlife.update({
        dt,
        time: simTime,
        playerPos,
        dogPos: _tempPos.set(dog.state.x, dog.state.y, dog.state.z),
        onDolphinSplash: (x, z) => {
          if (phase === 'playing') {
            audio.playWaterSplash(true, { x, y: WATER_LEVEL, z });
          }
        },
        onCrocRipple: (x, y, z, heavy) => {
          footprints.addWaterRipple({ x, y, z, heavy });
        },
        onCrabTrack: (x, _y, z, yaw) => {
          footprints.addFootprint({
            x,
            z,
            yaw,
            isLeft: true,
            isRunning: false,
            time: simTime,
            windStrength: atm.windStrength,
          });
        },
      });
      shipwreck.update(dt, simTime, atm.windStrength);
      footprints.update(dt, simTime, atm.windStrength);
      const isRainingNow = weather === 'rain' || weather === 'thunderstorm';
      newWorld.update(simTime, dt, isNight);
      newWildlife.update(dt, simTime, playerPos, isRainingNow, {
        onMonkeyCall: (d) => {
          if (phase === 'playing') audio.playMonkeyCall(d);
        },
        onLemurCall: (d) => {
          if (phase === 'playing') audio.playLemurCall(d);
        },
        onHippoGrunt: (d) => {
          if (phase === 'playing') audio.playHippoGrunt(d);
        },
        onTigerGrowl: (d) => {
          if (phase === 'playing') audio.playTigerGrowl(d);
        },
        onZebraSnort: (d) => {
          if (phase === 'playing') audio.playZebraSnort(d);
        },
        onHippoPushPlayer: (px, pz) => {
          if (phase === 'playing' && !isInAnyVehicle() && !birdEye.isActive() && !isSeated) {
            const resolved = resolvePlayerPosition(playerPos.x + px * dt * 6, playerPos.z + pz * dt * 6);
            playerPos.x = resolved.x;
            playerPos.z = resolved.z;
          }
        },
      });
      farms.update({
        dt,
        time: simTime,
        isRaining: isRainingNow,
        playerPos,
        onChickenSound: (dist, isRooster) => {
          if (phase === 'playing') audio.playChickenCluck(dist, isRooster);
        },
        onGoatSound: (dist) => {
          if (phase === 'playing') audio.playGoatBleat(dist);
        },
      });
      if (phase === 'playing' && !isSeated && !isInAnyVehicle() && !birdEye.isActive() && !volleyball.isCarried()) {
        if (volleyball.nudgeFromPlayer(playerPos, moveSpeed, dt)) {
          audio.playBallContact();
        }
      }
      const ballShelter = isPointUnderRainShelter(
        volleyball.state.x,
        volleyball.state.y,
        volleyball.state.z,
        rainShelters,
      );
      volleyball.update({
        dt,
        time: simTime,
        isRaining: isRainingNow,
        isSheltered: ballShelter.sheltered,
        camera,
        floorYFn: getWalkableFloorY,
        wallColliders: allWallColliders,
        doorOpen: houseState.doorOpen,
        obstacles: world.obstacles,
        onBounce: (spd, surf) => {
          if (phase === 'playing') audio.playBallBounce(spd, surf);
        },
        onRoll: (spd, surf) => {
          if (phase === 'playing') audio.playBallRoll(spd, surf);
        },
      });
      const daylightFactor = Math.max(0, Math.min(1, Math.sin(((timeOfDay - 5.5) / 13.5) * Math.PI)));
      house.updateState(
        houseState,
        dt,
        isNight,
        radio.getSnapshot().isPlaying,
        isRainingNow,
        daylightFactor,
        timeOfDay,
        scooter.state.shedBatteryBank > 10,
      );
      campfireVis.update(simTime, dt, isNight);
      if (phase === 'title' || phase === 'explore') {
        dog.update({
          dt,
          time: simTime,
          playerPos: new THREE.Vector3(0, 2, 24),
          litCampfirePos: null,
          porchSleepPos: house.porchSleepPos,
          timeOfDay,
          obstacles: world.obstacles,
          wallColliders: allWallColliders,
          doorOpen: houseState.doorOpen,
          wildlifeEntities: wildlife.getEntities(),
          onBark: () => {},
          onFootstep: () => {},
          onFetchReturned: () => {},
        });
      }
    }

    renderer.render(scene, camera);

    // Throttled HUD sync (~13 Hz) for silky GTA rotating radar without 60Hz React churn
    if (now - lastHudPush > 75) {
      lastHudPush = now;
      pushHud();
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  // --- Public Engine API ---
  const startGame = (loadSaved = false) => {
    audio.unlock();
    if (loadSaved) {
      loadSavedGame();
    } else {
      // Fresh peaceful morning awakening inside the cozy wooden house!
      day = 1;
      timeOfDay = 8.0;
      weather = 'sunny';
      playerPos.set(0.0, HOUSE_FLOOR_Y, HOUSE_CENTER.z + 0.05);
      playerYaw = Math.PI;
      playerPitch = -0.04;
      energy = 94;
      comfort = 96;
      isSeated = false;
      seatedMode = 'none';
      isRidingScooter = false;
      isDrivingBoat = false;
      ridingEBikeId = null;
      selectedExploreIsland = null;
      birdEye.setSelectedIslandHighlight(null);
      birdEye.exit();
      volleyball.restoreSaveState(null);
      boat.restoreSaveState(undefined);
      rainforestBike.restoreSaveState(undefined);
      grasslandBike.restoreSaveState(undefined);
      inventory = createInitialInventory();
      equippedSlot = 0;
      houseState = { doorOpen: false, interiorLampOn: true, porchLampOn: true };
      campfires = [];
      campfireVis.sync(campfires);
      syncHandsEquipped();
    }
    isRidingScooter = false;
    isDrivingBoat = false;
    ridingEBikeId = null;
    selectedExploreIsland = null;
    birdEye.setSelectedIslandHighlight(null);
    birdEye.exit();
    phase = 'playing';
    inventoryOpen = false;
    clearInputs();
    setBodyState('playing');
    (document.activeElement as HTMLElement | null)?.blur?.();
    showToast('Welcome to Island Life. Walk to the front door [E] to step onto the beach.', 4.5);
    pushHud();
  };

  const enterExploreWorld = () => {
    audio.unlock();
    selectedExploreIsland = null;
    birdEye.setSelectedIslandHighlight(null);
    birdEye.enterOverview(true);
    phase = 'explore';
    inventoryOpen = false;
    radioOpen = false;
    clearInputs();
    releaseLock();
    setBodyState('explore');
    (document.activeElement as HTMLElement | null)?.blur?.();
    pushHud();
  };

  const exitExploreWorld = () => {
    if (phase !== 'explore') return;
    selectedExploreIsland = null;
    birdEye.setSelectedIslandHighlight(null);
    birdEye.exit();
    phase = 'title';
    clearInputs();
    releaseLock();
    setBodyState('title');
    pushHud();
  };

  const selectExploreIsland = (islandId: PlayableIslandId | null) => {
    if (phase !== 'explore' && !birdEye.isActive()) return;
    selectedExploreIsland = islandId;
    birdEye.setSelectedIslandHighlight(islandId);
    birdEye.focusIsland(islandId ?? 'overview');
    pushHud();
  };

  const pauseGame = () => {
    if (phase !== 'playing') return;
    phase = 'paused';
    inventoryOpen = false;
    radioOpen = false;
    clearInputs();
    releaseLock();
    setBodyState('paused');
    pushHud();
  };

  const resumeGame = () => {
    if (phase !== 'paused') return;
    phase = 'playing';
    clearInputs();
    setBodyState('playing');
    (document.activeElement as HTMLElement | null)?.blur?.();
    pushHud();
  };

  const returnToTitle = () => {
    if (phase === 'playing' || phase === 'paused') {
      saveProgress(true);
    }
    isRidingScooter = false;
    isDrivingBoat = false;
    ridingEBikeId = null;
    selectedExploreIsland = null;
    birdEye.setSelectedIslandHighlight(null);
    birdEye.exit();
    phase = 'title';
    inventoryOpen = false;
    radioOpen = false;
    clearInputs();
    releaseLock();
    setBodyState('title');
    pushHud();
  };

  const toggleInventory = () => {
    if (phase !== 'playing') return;
    if (birdEye.isActive()) birdEye.exit();
    inventoryOpen = !inventoryOpen;
    if (inventoryOpen) radioOpen = false;
    clearInputs();
    if (inventoryOpen) {
      releaseLock();
    }
    pushHud();
  };

  const openFishingJournal = () => {
    if (phase !== 'playing') return;
    if (birdEye.isActive()) birdEye.exit();
    if (inventoryOpen && inventoryTab === 'fishing') {
      inventoryOpen = false;
    } else {
      inventoryTab = 'fishing';
      inventoryOpen = true;
      radioOpen = false;
      releaseLock();
    }
    clearInputs();
    pushHud();
  };

  const setInventoryTab = (tab: 'pouch' | 'fishing') => {
    inventoryTab = tab;
    pushHud();
  };

  const equipFishingRod = (rodId: FishingRodId) => {
    if (!fishingJournal.unlockedRodIds.includes(rodId)) {
      showToast(`Unlock ${FISHING_RODS[rodId].name}: ${FISHING_RODS[rodId].unlockRequirementText}.`, 3.2);
      return;
    }
    fishingJournal = { ...fishingJournal, equippedRodId: rodId };
    hands.setFishingRodTier(rodId);
    // Automatically select hotbar fishing rod slot (slot 3 = Key 4) if on foot
    if (!isInAnyVehicle()) {
      const hotbar = getHotbarSlots(inventory);
      const rodIdx = hotbar.findIndex((s) => s?.id === 'fishing_rod');
      if (rodIdx !== -1) equippedSlot = rodIdx;
    }
    syncHandsEquipped();
    audio.playPickup();
    saveProgress(true);
    showToast(`Equipped ${FISHING_RODS[rodId].name}!`, 2.4);
    pushHud();
  };

  const selectFishingBait = (baitId: FishingBaitId) => {
    const spec = FISHING_BAITS[baitId];
    if (spec.consumable && (fishingJournal.baitCounts[baitId] ?? 0) <= 0) {
      showToast(`Out of ${spec.name} — restock fresh bait in Tackle Box.`, 2.6);
      return;
    }
    fishingJournal = { ...fishingJournal, selectedBaitId: baitId };
    audio.playPickup();
    saveProgress(true);
    showToast(`Baited hook with ${spec.name}.`, 2.0);
    pushHud();
  };

  const cycleFishingBait = () => {
    const curIdx = FISHING_BAIT_ORDER.indexOf(fishingJournal.selectedBaitId);
    for (let step = 1; step <= FISHING_BAIT_ORDER.length; step++) {
      const candidate = FISHING_BAIT_ORDER[(curIdx + step) % FISHING_BAIT_ORDER.length];
      const spec = FISHING_BAITS[candidate];
      if (!spec.consumable || (fishingJournal.baitCounts[candidate] ?? 0) > 0) {
        selectFishingBait(candidate);
        return;
      }
    }
  };

  const restockBait = () => {
    fishingJournal = {
      ...fishingJournal,
      baitCounts: {
        ...fishingJournal.baitCounts,
        earthworms: Math.max(fishingJournal.baitCounts.earthworms, 14),
        small_shrimp: Math.max(fishingJournal.baitCounts.small_shrimp, 10),
        small_baitfish: Math.max(fishingJournal.baitCounts.small_baitfish, 8),
      },
    };
    audio.playPickup();
    saveProgress(true);
    showToast('Restocked your tackle box with fresh Earthworms, Shrimp & Baitfish!', 2.8);
    pushHud();
  };

  const resolvePendingCatch = (action: 'keep' | 'release') => {
    if (fishing.phase !== 'caught' || !fishing.hookedSpecimen) return;
    const specimen = fishing.hookedSpecimen;
    const result = recordFishCatch(fishingJournal, specimen, action);
    fishingJournal = result.journal;
    fishCaughtCount = Math.max(fishCaughtCount + 1, fishingJournal.totalCaught);

    if (action === 'keep') {
      inventory = addItem(inventory, specimen.cookableItemId, 1);
      audio.playPickup();
    } else {
      camera.getWorldDirection(_camDir);
      const waterSpot = new THREE.Vector3(
        fishing.bobberX || playerPos.x + _camDir.x * 5,
        fishing.bobberY,
        fishing.bobberZ || playerPos.z + _camDir.z * 5,
      );
      fishingVis.triggerReleaseSwimAway(specimen.speciesId, waterSpot, _camDir);
      audio.playFishReleaseSplash({ x: waterSpot.x, y: waterSpot.y, z: waterSpot.z });
    }

    resetFishingToIdle();
    syncHandsEquipped();
    saveProgress(true);

    if (result.newlyUnlockedRods.length > 0) {
      const unlockedName = FISHING_RODS[result.newlyUnlockedRods[0]].name;
      showToast(`Unlocked ${unlockedName}! Open Fishing Journal [J] to equip.`, 4.5);
    } else if (result.newAchievements.length > 0) {
      showToast(`Achievement Unlocked: ${result.newAchievements[0].title}!`, 4.0);
    } else if (action === 'keep') {
      showToast(`Kept ${specimen.name} (${specimen.lengthCm} cm · ${specimen.weightKg} kg) — ready to cook!`, 3.2);
    } else {
      showToast(`Released ${specimen.name} safely back into the water.`, 2.8);
    }
    pushHud();
  };

  const toggleBoatFishing = () => {
    if (!isDrivingBoat) return;
    if (!boatFishingMode && !isBoatStationary()) {
      showToast('Slow the boat down to a stop before casting your rod.', 2.6);
      return;
    }
    boatFishingMode = !boatFishingMode;
    if (!boatFishingMode && fishing.phase !== 'idle') {
      resetFishingToIdle();
    }
    syncHandsEquipped();
    showToast(
      boatFishingMode
        ? 'Boat Fishing Mode — Hold Left Click to cast into deep water! Press W to sail again.'
        : 'Returned to boat helm.',
      3.0,
    );
    pushHud();
  };

  const toggleRadio = () => {
    if (phase !== 'playing') return;
    if (birdEye.isActive()) birdEye.exit();
    radioOpen = !radioOpen;
    if (radioOpen) {
      inventoryOpen = false;
      releaseLock();
      if (!radioLoadedOnce) {
        radioLoadedOnce = true;
        void radio.loadStations('', 'tamil');
      }
    }
    clearInputs();
    pushHud();
  };

  const toggleBirdEye = () => {
    if (phase !== 'playing') return;
    if (birdEye.isActive()) {
      selectedExploreIsland = null;
      birdEye.setSelectedIslandHighlight(null);
      birdEye.exit();
      clearInputs();
      showToast('Returned to First-Person View.', 1.8);
    } else {
      inventoryOpen = false;
      radioOpen = false;
      clearInputs();
      releaseLock();
      const curIsland = getIslandIdForCoord(playerPos.x, playerPos.z);
      if (curIsland === 'ocean') {
        birdEye.enterOverview(false);
      } else {
        birdEye.enter(false, curIsland);
      }
      showToast("Bird's-Eye View — Left-drag rotate, right-drag pan, scroll zoom, or pick an island.", 3.2);
    }
    pushHud();
  };

  const resetBirdEye = () => {
    if (!birdEye.isActive()) return;
    selectedExploreIsland = null;
    birdEye.setSelectedIslandHighlight(null);
    birdEye.resetView();
    showToast(phase === 'explore' ? 'Reset view to all three islands.' : "Reset Bird's-Eye View.", 1.8);
    pushHud();
  };

  const selectHotbarSlot = (index: number) => {
    if (index < 0 || index > 7) return;
    equippedSlot = index;
    syncHandsEquipped();
    pushHud();
  };

  const craftRecipe = (recipeId: string) => {
    const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;
    const res = applyCraftRecipe(inventory, recipe);
    if (!res.ok) {
      showToast('Gather more island materials first.');
      return;
    }
    inventory = res.inventory;
    if (res.riggedRod) {
      fishing.rodRigged = true;
      showToast('Attached Braided Line & Hook to your Bamboo Fishing Rod!');
    } else {
      showToast(`Crafted ${recipe.name}!`);
    }
    audio.playPickup();
    syncHandsEquipped();
    saveProgress(true);
    pushHud();
  };

  const useInventoryItem = (itemId: ItemId) => {
    if (isEdibleFood(itemId)) {
      const def = ITEM_CATALOG[itemId];
      const res = consumeItem(inventory, itemId, 1);
      if (!res.ok) return;
      inventory = res.inventory;
      energy = Math.min(100, energy + (def.energyRestore ?? 24));
      comfort = Math.min(100, comfort + 10);
      hands.triggerAction('eat');
      audio.playEatCrunch();
      showToast(`Ate ${def.name} (+${def.energyRestore ?? 24} Energy).`);
      syncHandsEquipped();
      pushHud();
      return;
    }

    // Equip slot containing this item if in hotbar
    const hotbar = getHotbarSlots(inventory);
    const idx = hotbar.findIndex((s) => s?.id === itemId);
    if (idx !== -1) {
      equippedSlot = idx;
      inventoryOpen = false;
      syncHandsEquipped();
      showToast(`Equipped ${ITEM_CATALOG[itemId].name}.`);
      pushHud();
    }
  };

  const setWeather = (w: WeatherType) => {
    weather = w;
    weatherTimer = 180;
    pushHud();
  };

  const setTimeOfDay = (hour: number) => {
    timeOfDay = ((hour % 24) + 24) % 24;
    pushHud();
  };

  const toggleMute = () => {
    audio.unlock();
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    radio.setMuted(nextMuted);
    pushHud();
  };

  const resetSave = () => {
    try {
      window.localStorage.removeItem(SAVE_STORAGE_KEY);
    } catch {
      // ignore
    }
    startGame(false);
    showToast('Started a fresh morning on the island.');
  };

  const callDog = () => {
    audio.unlock();
    const shouldBark = dog.callDog(playerPos);
    if (shouldBark) {
      const dist = Math.hypot(dog.state.x - playerPos.x, dog.state.z - playerPos.z);
      audio.playDogVocalisation(
        'acknowledge',
        { x: dog.state.x, y: dog.state.y + 0.55, z: dog.state.z },
        dist,
        !isInsideHouseFootprint(dog.state.x, dog.state.z, -0.2),
      );
    }
    showToast('Called Bodie — he is trotting over!');
    pushHud();
  };

  // Optional URL scene presets for automated Playwright verification (zero user-facing debug UI)
  if (typeof window !== 'undefined') {
    const urlParams = new URLSearchParams(window.location.search);
    const scenePreset = urlParams.get('scene');
    if (urlParams.get('autostart') === '1' && scenePreset === 'beach') {
      startGame(false);
      // Place player on the south sandy beach overlooking freshly stamped footprints & turquoise surf
      for (let i = 0; i < 8; i++) {
        footprints.addFootprint({
          x: -0.6 + i * 0.14,
          z: 30.8 + i * 0.85,
          yaw: Math.PI,
          isLeft: i % 2 === 0,
          isRunning: false,
          time: 1.0,
          windStrength: 0.35,
        });
      }
      const bx = -0.2;
      const bz = 30.2;
      playerPos.set(bx, groundHeightAt(bx, bz), bz);
      playerYaw = Math.PI - 0.08;
      playerPitch = -0.34;
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'scooter') {
      startGame(false);
      isRidingScooter = true;
      playerPos.set(scooter.state.x, scooter.state.y, scooter.state.z);
      playerYaw = scooter.state.yaw + Math.PI;
      playerPitch = -0.14;
      syncHandsEquipped();
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'shed') {
      startGame(false);
      // View the handcrafted Solar Scooter Parking Shed, roof solar panels, conduit & parked scooter
      const sx = SCOOTER_SHED_SPEC.centerX + 2.8;
      const sz = SCOOTER_SHED_SPEC.centerZ + 6.4;
      playerPos.set(sx, groundHeightAt(sx, sz), sz);
      playerYaw = Math.atan2(-(SCOOTER_SHED_SPEC.centerX - sx), -(SCOOTER_SHED_SPEC.centerZ - sz));
      playerPitch = -0.06;
      timeOfDay = 10.2;
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'cabin_rain') {
      startGame(false);
      // Inside upgraded wooden cabin during tropical rain with door ajar to verify ZERO indoor rain & visible outdoor rain!
      houseState = { doorOpen: true, interiorLampOn: true, porchLampOn: true };
      weather = 'rain';
      timeOfDay = 14.5;
      playerPos.set(-1.35, HOUSE_FLOOR_Y, HOUSE_CENTER.z + 1.45);
      playerYaw = -0.58; // Angled across living area showing wall clock, pendant lantern, galley utensils, potted plant & windows!
      playerPitch = -0.05;
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'dog_wildlife') {
      startGame(false);
      // South beach looking toward Bodie, scuttling beach crabs & offshore leaping dolphins
      const wx = 0.0;
      const wz = 32.2;
      playerPos.set(wx, groundHeightAt(wx, wz), wz);
      playerYaw = Math.PI - 0.14;
      playerPitch = -0.12;
      dog.state.x = 1.4;
      dog.state.z = 35.6;
      dog.state.y = groundHeightAt(1.4, 35.6);
      dog.state.yaw = Math.PI - 0.3;
      timeOfDay = 10.5;
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'shipwreck') {
      startGame(false);
      // Southwest sandy beach cove overlooking the abandoned ribbed wooden shipwreck & boarding ramp
      const sx = SHIPWRECK_POS.x - 10.2;
      const sz = SHIPWRECK_POS.z - 5.2;
      playerPos.set(sx, groundHeightAt(sx, sz), sz);
      playerYaw = Math.atan2(-(SHIPWRECK_POS.x - sx), -(SHIPWRECK_POS.z - sz));
      playerPitch = -0.06;
      timeOfDay = 16.2; // Warm golden late-afternoon tropical sunlight across the wreck!
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'crab_catch') {
      startGame(false);
      // Stand facing a live beach crab with a lit beach campfire 3.4m to the right
      const cx = -6.5;
      const cz = 35.1;
      playerPos.set(cx, groundHeightAt(cx, cz), cz);
      playerYaw = Math.PI; // Facing +Z straight at crab at (-6.5, 36.8)
      playerPitch = -0.34;
      const fireX = -4.2;
      const fireZ = 34.4;
      campfires = [
        {
          id: 'cf_crab_demo',
          x: fireX,
          y: groundHeightAt(fireX, fireZ),
          z: fireZ,
          stage: 'lit',
          fuel: 90,
          hasGrill: true,
          cooking: null,
        },
      ];
      campfireVis.sync(campfires);
      timeOfDay = 11.2;
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'patio_relax') {
      startGame(false);
      toastText = null;
      houseState = { doorOpen: true, interiorLampOn: true, porchLampOn: true };
      // Stand in front of house facing patio lounge chair, Tamil radio, front steps & weathered volleyball!
      const px = HOUSE_CENTER.x - 0.15;
      const pz = HOUSE_CENTER.z + HOUSE_HALF_D + 5.65;
      playerPos.set(px, groundHeightAt(px, pz), pz);
      playerYaw = 0.24; // Angled slightly West-North toward teak patio lounge chair & volleyball beside front steps
      playerPitch = -0.14;
      timeOfDay = 10.6;
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'patio_seated') {
      startGame(false);
      toastText = null;
      houseState = { doorOpen: true, interiorLampOn: true, porchLampOn: true };
      seatReturnPos.copy(house.patioChairStandPos);
      seatTargetEyePos.copy(house.patioChairSeatPos);
      seatCamPos.copy(house.patioChairSeatPos);
      seatBaseYaw = house.patioChairYaw;
      playerPos.set(house.patioChairSeatPos.x, HOUSE_FLOOR_Y, house.patioChairSeatPos.z);
      playerYaw = house.patioChairYaw;
      playerPitch = -0.04;
      isSeated = true;
      seatedMode = 'patio_chair';
      timeOfDay = 17.55; // Golden ocean sunset relaxation!
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'croc_close') {
      startGame(false);
      toastText = null;
      // Close shoreline view of the realistic 3.7m saltwater crocodile basking at east-south cove (27.8, 44.6)
      const cx = 24.4;
      const cz = 40.8;
      playerPos.set(cx, groundHeightAt(cx, cz), cz);
      playerYaw = Math.atan2(-(27.8 - cx), -(44.6 - cz));
      playerPitch = -0.24;
      timeOfDay = 10.8;
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'birdeye') {
      startGame(false);
      toastText = null;
      const px = 0.0;
      const pz = HOUSE_CENTER.z + HOUSE_HALF_D + 5.2;
      playerPos.set(px, groundHeightAt(px, pz), pz);
      playerYaw = Math.PI;
      timeOfDay = 10.8;
      weather = 'sunny';
      birdEye.enter(true);
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'veggie_farm') {
      startGame(false);
      toastText = null;
      farms.setGatesOpen(false, false);
      const px = VEGGIE_FARM_SPEC.centerX + VEGGIE_FARM_SPEC.width * 0.5 + 2.8;
      const pz = VEGGIE_FARM_SPEC.centerZ + 1.35;
      playerPos.set(px, groundHeightAt(px, pz), pz);
      playerYaw = Math.atan2(-(VEGGIE_FARM_SPEC.centerX - 0.5 - px), -(VEGGIE_FARM_SPEC.centerZ - 0.35 - pz));
      playerPitch = -0.2;
      timeOfDay = 10.6;
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'animal_farm') {
      startGame(false);
      toastText = null;
      farms.setGatesOpen(false, true);
      selectHotbarSlot(7);
      const px = ANIMAL_FARM_SPEC.centerX + 0.3;
      const pz = ANIMAL_FARM_SPEC.centerZ + ANIMAL_FARM_SPEC.depth * 0.5 + 2.65;
      playerPos.set(px, groundHeightAt(px, pz), pz);
      playerYaw = Math.atan2(-(ANIMAL_FARM_SPEC.centerX - px), -(ANIMAL_FARM_SPEC.centerZ - 0.8 - pz));
      playerPitch = -0.15;
      timeOfDay = 10.8;
      weather = 'sunny';
      pushHud();
    } else if (scenePreset === 'explore') {
      timeOfDay = 10.8;
      weather = 'sunny';
      enterExploreWorld();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'boat') {
      startGame(false);
      toastText = null;
      const dock = ISLANDS_META.home.dock;
      const px = dock.shoreX + (dock.tipX - dock.shoreX) * 0.55;
      const pz = dock.shoreZ + (dock.tipZ - dock.shoreZ) * 0.55;
      const dy = newWorld.getDockFloorY(px, pz) ?? groundHeightAt(px, pz);
      playerPos.set(px, dy, pz);
      playerYaw = Math.atan2(-(boat.state.x - px), -(boat.state.z - pz));
      playerPitch = -0.12;
      timeOfDay = 10.8;
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'sailing') {
      startGame(false);
      toastText = null;
      boat.state.x = -35;
      boat.state.z = 115;
      boat.state.yaw = Math.atan2(-200, 75);
      boat.state.speed = 9.5;
      isDrivingBoat = true;
      playerPos.set(boat.state.x, boat.state.y, boat.state.z);
      playerYaw = boat.state.yaw + Math.PI;
      playerPitch = -0.08;
      timeOfDay = 10.8;
      weather = 'sunny';
      syncHandsEquipped();
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'rainforest') {
      startGame(false);
      toastText = null;
      const rf = ISLANDS_META.rainforest;
      const px = rf.centerX + 24;
      const pz = rf.centerZ - 14;
      playerPos.set(px, groundHeightAt(px, pz), pz);
      // Look across the lush wetland lagoon, hippos, canopy trees & emerald waterfall!
      playerYaw = Math.atan2(-(rf.centerX + 4 - px), -(rf.centerZ + 6 - pz));
      playerPitch = -0.07;
      timeOfDay = 10.8;
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'grassland') {
      startGame(false);
      toastText = null;
      const gl = ISLANDS_META.grassland;
      const px = gl.centerX - 32;
      const pz = gl.centerZ - 26;
      playerPos.set(px, groundHeightAt(px, pz), pz);
      // Look across golden savannah hills, umbrella acacias, giraffes, zebras & waterhole!
      playerYaw = Math.atan2(-(gl.centerX - 8 - px), -(gl.centerZ + 6 - pz));
      playerPitch = -0.06;
      timeOfDay = 15.6;
      weather = 'sunny';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'fishing_dock') {
      startGame(false);
      toastText = null;
      const dock = ISLANDS_META.home.dock;
      const px = dock.tipX - 0.2;
      const pz = dock.tipZ - 0.8;
      const dy = newWorld.getDockFloorY(px, pz) ?? groundHeightAt(px, pz);
      playerPos.set(px, dy, pz);
      playerYaw = Math.PI - 0.12; // Facing out over sparkling ocean water
      playerPitch = -0.18;
      equippedSlot = 3; // Fishing rod
      fishingJournal = {
        ...fishingJournal,
        unlockedRodIds: ['basic_wooden', 'standard_spinning', 'advanced_carbon'],
        equippedRodId: 'standard_spinning',
      };
      timeOfDay = 10.6;
      weather = 'sunny';
      syncHandsEquipped();
      const preview = evaluateCastTarget(0.6);
      fishing.castTargetValid = preview.valid;
      fishing.castTargetX = preview.landingX;
      fishing.castTargetY = preview.landingY;
      fishing.castTargetZ = preview.landingZ;
      fishing.zone = 'dock';
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'fishing_bite') {
      startGame(false);
      toastText = null;
      const dock = ISLANDS_META.home.dock;
      const px = dock.tipX - 0.2;
      const pz = dock.tipZ - 0.8;
      const dy = newWorld.getDockFloorY(px, pz) ?? groundHeightAt(px, pz);
      playerPos.set(px, dy, pz);
      playerYaw = Math.PI - 0.08;
      playerPitch = -0.22;
      equippedSlot = 3;
      fishingJournal = {
        ...fishingJournal,
        unlockedRodIds: ['basic_wooden', 'standard_spinning', 'advanced_carbon'],
        equippedRodId: 'advanced_carbon',
      };
      const spec = generateFishSpecimen('yellowfin_tuna', 'dock', 0.78, 0.6);
      fishing.phase = 'reeling';
      fishing.zone = 'dock';
      fishing.bobberX = px + 1.2;
      fishing.bobberY = WATER_LEVEL;
      fishing.bobberZ = pz + 11.5;
      fishing.hookedSpeciesId = 'yellowfin_tuna';
      fishing.hookedSpecimen = spec;
      fishing.hookedFish = spec.cookableItemId;
      fishingFight = {
        reelProgress: 0.62,
        lineTension: 0.64,
        fishStamina: 0.52,
        fishBehavior: 'darting',
        behaviorTimer: 2.0,
        slackTimer: 0,
        dartDir: 1,
      };
      fishing.reelProgress = 0.62;
      fishing.lineTension = 0.64;
      fishing.fishBehavior = 'darting';
      timeOfDay = 16.4;
      weather = 'sunny';
      syncHandsEquipped();
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'fishing_catch') {
      startGame(false);
      toastText = null;
      const dock = ISLANDS_META.home.dock;
      const px = dock.tipX - 0.2;
      const pz = dock.tipZ - 0.8;
      const dy = newWorld.getDockFloorY(px, pz) ?? groundHeightAt(px, pz);
      playerPos.set(px, dy, pz);
      playerYaw = Math.PI - 0.08;
      playerPitch = -0.05;
      equippedSlot = 3;
      fishingJournal = {
        ...fishingJournal,
        unlockedRodIds: ['basic_wooden', 'standard_spinning', 'advanced_carbon', 'premium_ocean'],
        equippedRodId: 'premium_ocean',
      };
      const spec = {
        ...generateFishSpecimen('yellowfin_tuna', 'dock', 0.91, 0.65),
        isNewSpecies: true,
        isNewRecordLength: true,
        isNewRecordWeight: true,
      };
      fishing.phase = 'caught';
      fishing.zone = 'dock';
      fishing.bobberX = px + 0.5;
      fishing.bobberY = WATER_LEVEL;
      fishing.bobberZ = pz + 4.5;
      fishing.hookedSpeciesId = 'yellowfin_tuna';
      fishing.hookedSpecimen = spec;
      fishing.hookedFish = spec.cookableItemId;
      timeOfDay = 16.5;
      weather = 'sunny';
      syncHandsEquipped();
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'fishing_patio') {
      startGame(false);
      toastText = null;
      houseState = { doorOpen: true, interiorLampOn: true, porchLampOn: true };
      seatReturnPos.copy(house.patioChairStandPos);
      seatTargetEyePos.copy(house.patioChairSeatPos);
      seatCamPos.copy(house.patioChairSeatPos);
      seatBaseYaw = house.patioChairYaw;
      playerPos.set(house.patioChairSeatPos.x, HOUSE_FLOOR_Y, house.patioChairSeatPos.z);
      playerYaw = house.patioChairYaw;
      playerPitch = -0.08;
      isSeated = true;
      seatedMode = 'patio_chair';
      equippedSlot = 3;
      fishing.phase = 'waiting';
      fishing.zone = 'patio_chair';
      fishing.biteTimer = 25;
      fishing.bobberX = house.patioChairSeatPos.x + 1.2;
      fishing.bobberY = WATER_LEVEL;
      fishing.bobberZ = 45.5;
      timeOfDay = 17.55;
      weather = 'sunny';
      syncHandsEquipped();
      pushHud();
    } else if (urlParams.get('autostart') === '1' && scenePreset === 'fishing_journal') {
      startGame(false);
      toastText = null;
      let j = createInitialFishingJournal();
      const samples = [
        generateFishSpecimen('sardine', 'beach_shore', 0.55, 0.5),
        generateFishSpecimen('clownfish', 'rocky_coast', 0.7, 0.6),
        generateFishSpecimen('red_snapper', 'dock', 0.88, 0.7),
        generateFishSpecimen('barracuda', 'shipwreck', 0.74, 0.6),
        generateFishSpecimen('yellowfin_tuna', 'boat', 0.92, 0.75),
      ];
      for (const s of samples) {
        j = recordFishCatch(j, s, 'keep').journal;
      }
      j = recordFishCatch(j, generateFishSpecimen('butterflyfish', 'dock', 0.62, 0.5), 'release').journal;
      fishingJournal = j;
      fishCaughtCount = j.totalCaught;
      inventoryTab = 'fishing';
      inventoryOpen = true;
      timeOfDay = 10.8;
      weather = 'sunny';
      syncHandsEquipped();
      pushHud();
    }
  }

  // Emit initial HUD state & start render loop
  pushHud();
  tick();

  return {
    startGame,
    enterExploreWorld,
    exitExploreWorld,
    selectExploreIsland,
    resumeGame,
    pauseGame,
    returnToTitle,
    toggleInventory,
    openFishingJournal,
    setInventoryTab,
    equipFishingRod,
    selectFishingBait,
    cycleFishingBait,
    restockBait,
    resolvePendingCatch,
    toggleBoatFishing,
    toggleRadio,
    toggleBirdEye,
    resetBirdEye,
    radioPlayStation: (station) => {
      audio.unlock();
      radio.playStation(station);
      showToast(`Patio Radio: ${station.name}`);
    },
    radioTogglePlay: () => {
      audio.unlock();
      radio.togglePlay();
    },
    radioNext: () => {
      audio.unlock();
      radio.nextStation();
    },
    radioPrev: () => {
      audio.unlock();
      radio.prevStation();
    },
    radioSetVolume: (v) => radio.setVolume(v),
    radioLoadStations: (q, cat) => {
      void radio.loadStations(q, cat);
    },
    selectHotbarSlot,
    craftRecipe,
    useInventoryItem,
    setWeather,
    setTimeOfDay,
    toggleMute,
    saveProgress: () => saveProgress(false),
    resetSave,
    callDog,
    buildCampfireAtFeet,
    setTouchMove: (x: number, y: number, sprint: boolean) => {
      touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
      touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
      touchSprint = sprint;
    },
    touchLookDelta: (dx: number, dy: number) => {
      if ((phase !== 'playing' && phase !== 'explore') || inventoryOpen || radioOpen) return;
      if (birdEye.isActive()) {
        birdEye.rotateBy(dx, dy);
      } else {
        applyTouchLook(dx, dy);
      }
    },
    triggerJump: () => {
      if (phase !== 'playing' || inventoryOpen || radioOpen || birdEye.isActive()) return;
      audio.unlock();
      if (isInAnyVehicle()) return;
      if (isSeated) {
        standUpFromSeat();
      } else {
        jumpBufferTimer = 0.14;
      }
    },
    triggerInteract: () => {
      if (phase !== 'playing' || inventoryOpen || radioOpen || birdEye.isActive()) return;
      audio.unlock();
      if (isInAnyVehicle()) {
        dismountActiveVehicle();
        return;
      }
      if (activeInteractFn) {
        activeInteractFn();
      }
    },
    setPrimaryActionHeld: (held: boolean) => {
      if (phase !== 'playing' || inventoryOpen || radioOpen || birdEye.isActive()) {
        mouseDownLeft = false;
        touchPrimaryHeld = false;
        return;
      }
      audio.unlock();
      mouseDownLeft = held;
      if (held && !touchPrimaryHeld) {
        handlePrimaryAction();
      } else if (!held && touchPrimaryHeld && fishing.phase === 'charging') {
        releaseChargedCast();
      }
      touchPrimaryHeld = held;
    },
    triggerSecondaryAction: () => {
      if (phase !== 'playing' || inventoryOpen || radioOpen || birdEye.isActive()) return;
      audio.unlock();
      handleSecondaryAction();
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      releaseLock();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('touchstart', onCanvasTouchStart);
      renderer.domElement.removeEventListener('touchmove', onCanvasTouchMove);
      renderer.domElement.removeEventListener('touchend', onCanvasTouchEnd);
      renderer.domElement.removeEventListener('touchcancel', onCanvasTouchEnd);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      envTex.dispose();
      textures.dispose();
      atmosphere.dispose();
      world.dispose();
      newWorld.dispose();
      newWildlife.dispose();
      boat.dispose();
      rainforestBike.dispose();
      grasslandBike.dispose();
      footprints.dispose();
      house.dispose();
      hands.dispose();
      dog.dispose();
      scooter.dispose();
      wildlife.dispose();
      shipwreck.dispose();
      farms.dispose();
      birdEye.dispose();
      volleyball.dispose();
      dualSense.dispose();
      campfireVis.dispose();
      fishingVis.dispose();
      underwaterFish.dispose();
      audio.dispose();
      radio.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
