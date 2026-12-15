import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { createInitialFishingJournal } from './game/fishingCatalog';
import { createInitialInventory, formatTimeOfDay, getHotbarSlots, getTimePeriod } from './game/gameLogic';
import { createIslandEngine, type IslandEngineApi } from './game/IslandEngine';
import type { HudSnapshot } from './game/types';

function createInitialHud(): HudSnapshot {
  const inv = createInitialInventory();
  return {
    phase: 'title',
    pointerLocked: false,
    day: 1,
    timeOfDay: 8.0,
    timeLabel: formatTimeOfDay(8.0),
    period: getTimePeriod(8.0),
    weather: 'sunny',
    energy: 94,
    comfort: 96,
    equippedSlot: 0,
    hotbar: getHotbarSlots(inv),
    inventory: inv,
    prompt: null,
    dogBehavior: 'FOLLOW',
    dogHappiness: 80,
    dogDistance: 9,
    fishingPhase: 'idle',
    fishingReelProgress: 0,
    fishingCastPower: 0,
    fishingCastValid: false,
    fishingLineTension: 0,
    fishingFishBehavior: 'resting',
    fishingZone: 'beach_shore',
    fishingPendingCatch: null,
    fishingJournal: createInitialFishingJournal(),
    equippedRodId: 'basic_wooden',
    selectedBaitId: 'earthworms',
    boatStationaryCanFish: false,
    rodRigged: true,
    isSeated: false,
    isSeatedOnPatio: false,
    birdEyeActive: false,
    selectedExploreIsland: null,
    currentIsland: 'home',
    carryingVolleyball: false,
    roastingProgress: null,
    toast: null,
    fishCaughtCount: 0,
    campfiresLitCount: 0,
    muted: false,
    inventoryOpen: false,
    inventoryTab: 'pouch',
    radioOpen: false,
    radio: {
      isPlaying: false,
      isLoadingStream: false,
      isFetchingList: false,
      currentStation: null,
      stations: [],
      volume: 0.72,
      activeCategory: 'tamil',
      error: null,
    },
    gamepadConnected: false,
    gamepadName: null,
    isRidingScooter: false,
    scooterSpeedKmh: 0,
    scooterBattery: 88,
    scooterCharging: true,
    scooterAtDock: true,
    isDrivingBoat: false,
    boatSpeedKmh: 0,
    boatBattery: 94,
    boatCharging: true,
    boatX: 21.5,
    boatZ: 53.5,
    activeBikeIsland: null,
    bikeSpeedKmh: 0,
    bikeBattery: 92,
    bikeCharging: true,
    rainforestBikeX: -231,
    rainforestBikeZ: 171,
    grasslandBikeX: 239,
    grasslandBikeZ: 165,
    playerHeadingDeg: 180,
    playerX: 0,
    playerZ: 15,
    dogX: 3,
    dogZ: 21,
    scooterX: -5.4,
    scooterZ: 14,
    mapCampfires: [],
    hasSavedGame: false,
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<IslandEngineApi | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(createInitialHud);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const api = createIslandEngine(container, (snapshot) => {
        setHud(snapshot);
      });
      engineRef.current = api;

      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' && !params.get('scene')) {
        api.startGame(false);
      }

      return () => {
        api.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to initialize 3D WebGL view.');
      return undefined;
    }
  }, []);

  if (webglError) {
    return (
      <main className="w-screen h-screen bg-[#0c1820] text-[#f4efe6] flex items-center justify-center p-6">
        <div className="max-w-md bg-[#12222c] border border-[#e4c288]/30 rounded-xl p-6 text-center">
          <h1 className="font-display text-2xl font-semibold">ISLAND LIFE</h1>
          <p className="text-sm text-[#c4d3db] mt-2">
            WebGL 3D rendering is required to explore the island. {webglError}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#0b161c]">
      <div ref={mountRef} className="fixed inset-0 w-full h-full touch-none" />
      <GameHud hud={hud} api={engineRef.current} />
    </main>
  );
}
