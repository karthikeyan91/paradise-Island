import { useEffect, useState } from 'react';
import {
  Compass,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Save,
  Volume2,
  VolumeX,
  Backpack,
  Dog,
  Sun,
  Cloud,
  CloudRain,
  CloudLightning,
  X,
  Radio,
  SkipBack,
  SkipForward,
  Search,
  Loader2,
  Gamepad2,
  Zap,
  Globe,
  Settings,
  ArrowLeft,
  Anchor,
  Bike,
  MapPin,
  Fish,
} from 'lucide-react';
import { FISHING_RODS } from '../game/fishingCatalog';
import { CRAFT_RECIPES, ITEM_CATALOG, canCraftRecipe, getItemCount, isEdibleFood } from '../game/gameLogic';
import type { IslandEngineApi } from '../game/IslandEngine';
import { ALL_ISLAND_IDS, ISLANDS_META, type PlayableIslandId } from '../game/islandsConfig';
import { detectMobileTouchUi } from '../game/mobileControls';
import type { HudSnapshot, WeatherType } from '../game/types';
import { FishingHud } from './FishingHud';
import { FishingJournalModal } from './FishingJournalModal';
import { IslandLogoEmblem, ItemSvgIcon } from './ItemIcons';
import { IslandMinimap } from './IslandMinimap';
import { MobileTouchControls } from './MobileTouchControls';

interface GameHudProps {
  hud: HudSnapshot;
  api: IslandEngineApi | null;
}

function compassDirection(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function formatDogActivity(behavior: HudSnapshot['dogBehavior']): string {
  switch (behavior) {
    case 'FOLLOW':
      return 'Walking with you';
    case 'SIT_CAMPFIRE':
      return 'Resting by fire';
    case 'LIE_DOWN':
      return 'Lying down nearby';
    case 'SLEEP_HOUSE':
      return 'Sleeping on porch';
    case 'DRINK_WATER':
      return 'Drinking freshwater';
    case 'EAT_FOOD':
      return 'Eating treat';
    case 'SNIFF':
      return 'Sniffing around';
    case 'PLAY_ROAM':
      return 'Exploring nearby';
    case 'FETCH':
      return 'Chasing stick';
    case 'GREET_PET':
      return 'Wagging happily';
  }
}

function WeatherIcon({ weather, className = 'w-4 h-4' }: { weather: WeatherType; className?: string }) {
  if (weather === 'sunny') return <Sun className={className} />;
  if (weather === 'cloudy') return <Cloud className={className} />;
  if (weather === 'rain') return <CloudRain className={className} />;
  return <CloudLightning className={className} />;
}

function bearingToTarget(fromX: number, fromZ: number, toX: number, toZ: number): { distM: number; cardinal: string } {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const distM = Math.round(Math.hypot(dx, dz));
  // 0 deg = North (-Z), 90 deg = East (+X), 180 deg = South (+Z), 270 deg = West (-X)
  const rad = Math.atan2(dx, -dz);
  const deg = ((rad * 180) / Math.PI + 360) % 360;
  return { distM, cardinal: compassDirection(deg) };
}

export function GameHud({ hud, api }: GameHudProps) {
  const [radioSearch, setRadioSearch] = useState('');
  const [titleSettingsOpen, setTitleSettingsOpen] = useState(false);
  const [isMobileUi, setIsMobileUi] = useState(() => detectMobileTouchUi());
  const equipped = hud.hotbar[hud.equippedSlot];
  const equippedDef = equipped ? ITEM_CATALOG[equipped.id] : null;
  const inVehicle = hud.isRidingScooter || hud.isDrivingBoat || hud.activeBikeIsland !== null;

  useEffect(() => {
    const onResize = () => setIsMobileUi(detectMobileTouchUi());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // --- 1. TITLE SCREEN OVERLAY (Negative-space composition over Live 3D Island Flyover) ---
  if (hud.phase === 'title') {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-8 md:p-12">
        {/* Top-left subtle scrim only behind brand lockup so 70%+ of live 3D island remains unobstructed */}
        <div className="max-w-lg pointer-events-auto">
          <div className="flex items-center gap-3.5 sm:gap-4 mb-4 sm:mb-5">
            <IslandLogoEmblem className="w-12 h-12 sm:w-14 sm:h-14 shrink-0" />
            <div>
              <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-[#faf4e8] hud-text-shadow leading-none">
                ISLAND LIFE
              </h1>
              <p className="text-xs sm:text-sm text-[#e7d9bf] hud-text-shadow mt-1.5">
                Three-island tropical archipelago living, sailing &amp; wildlife exploration
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 mt-5 sm:mt-7">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                setTitleSettingsOpen(false);
                api?.startGame(false);
              }}
              className="px-5 sm:px-6 py-2.5 sm:py-3 rounded-lg bg-[#d98c3e] hover:bg-[#e59b4c] active:scale-[0.99] text-[#17110a] font-semibold text-sm tracking-wide shadow-lg transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5d093]"
            >
              <Play className="w-4 h-4 fill-current" />
              Begin Morning
            </button>

            {hud.hasSavedGame && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setTitleSettingsOpen(false);
                  api?.startGame(true);
                }}
                className="px-4 sm:px-5 py-2.5 sm:py-3 rounded-lg bg-[#14232be6] hover:bg-[#1d323de6] text-[#f4efe6] border border-[#e4c288]/30 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e4c288]"
              >
                Continue Saved Day
              </button>
            )}

            <button
              type="button"
              data-testid="title-explore-world-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                setTitleSettingsOpen(false);
                api?.enterExploreWorld();
              }}
              className="px-4 sm:px-5 py-2.5 sm:py-3 rounded-lg bg-[#142a32e6] hover:bg-[#1c3b46eb] text-[#dff4f6] border border-[#7ec9d1]/40 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7ec9d1]"
            >
              <Globe className="w-4 h-4 text-[#7ec9d1]" />
              Explore World
            </button>

            <button
              type="button"
              data-testid="title-settings-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                setTitleSettingsOpen((v) => !v);
              }}
              className="px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-lg bg-[#101e26de] hover:bg-[#1a2f3be6] text-[#ece2d1] border border-[#dfc392]/25 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e4c288]"
            >
              <Settings className="w-4 h-4 text-[#e5be7e]" />
              Settings
            </button>
          </div>
        </div>

        {/* Title Settings Modal */}
        {titleSettingsOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Island Settings"
            className="fixed inset-0 bg-[#071015b8] flex items-center justify-center p-4 pointer-events-auto z-30"
          >
            <div className="w-full max-w-md bg-[#101e26] border border-[#e4c288]/30 rounded-xl p-5 sm:p-6 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-xl font-semibold text-[#faf3e6]">World Settings</h2>
                <button
                  type="button"
                  aria-label="Close settings"
                  onClick={() => setTitleSettingsOpen(false)}
                  className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/12 flex items-center justify-center text-[#f4efe6] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between bg-[#162832] rounded-lg px-3.5 py-2.5 border border-white/8">
                  <span className="text-xs font-medium text-[#efe6d6]">Island Audio &amp; Ambience</span>
                  <button
                    type="button"
                    onClick={() => api?.toggleMute()}
                    className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      hud.muted
                        ? 'bg-[#3c231c] text-[#f5b7a5] border border-[#e07a5f]/40'
                        : 'bg-[#d98c3e] text-[#17110a]'
                    }`}
                  >
                    {hud.muted ? 'Muted' : 'Sound On'}
                  </button>
                </div>

                <div>
                  <div className="text-xs font-medium text-[#d8c6a6] mb-1.5">Preview Time of Day</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { label: 'Morning', h: 8.0 },
                      { label: 'Noon', h: 12.5 },
                      { label: 'Sunset', h: 17.8 },
                      { label: 'Night', h: 22.4 },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => api?.setTimeOfDay(opt.h)}
                        className="py-1.5 rounded-md bg-[#172a34] hover:bg-[#223d4b] text-xs text-[#ebe3d4] cursor-pointer transition-colors"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-[#d8c6a6] mb-1.5">Preview Weather</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['sunny', 'cloudy', 'rain', 'thunderstorm'] as WeatherType[]).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => api?.setWeather(w)}
                        className={`py-1.5 rounded-md text-xs capitalize cursor-pointer transition-colors ${
                          hud.weather === w
                            ? 'bg-[#d98c3e] text-[#17110a] font-semibold'
                            : 'bg-[#172a34] hover:bg-[#223d4b] text-[#ebe3d4]'
                        }`}
                      >
                        {w === 'thunderstorm' ? 'Storm' : w}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="text-[11px] text-[#b4c5ce] leading-relaxed bg-[#14232c] rounded-lg p-3 border border-white/6">
                  Sail between Home, Rainforest, and Grassland islands using the Solar Electric Motorboat moored at the Southeast Jetty. Each outer island has its own Electric Bike waiting near the landing dock.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Single clean flat control hint line in bottom safe margin */}
        <div className="flex items-center justify-between text-[11px] sm:text-xs text-[#ece3d2] hud-text-shadow gap-4">
          <span>
            {hud.gamepadConnected
              ? `${hud.gamepadName || 'PS5 DualSense'} · L-Stick Move · R-Stick Look · □ Interact · ✕ Jump · △ Pouch · R2 Action · L1/R1 Gear`
              : isMobileUi
                ? "Thumbstick Move · Drag Screen Look · Tap Actions · Pinch & Drag Bird's-Eye"
                : "WASD Move · Mouse Look · Shift Run · Space Jump · E Interact/Board · M Bird's-Eye · I Pouch · R Radio · C Call Dog"}
          </span>
          <span className="hidden sm:inline opacity-80 whitespace-nowrap">
            {hud.gamepadConnected ? 'Press ✕ to wake up' : 'Press Enter or Space to wake up'}
          </span>
        </div>
      </div>
    );
  }

  // --- 1B. TITLE SCREEN EXPLORE WORLD MODE (Aerial Three-Island Overview) ---
  if (hud.phase === 'explore') {
    const selectedMeta = hud.selectedExploreIsland ? ISLANDS_META[hud.selectedExploreIsland] : null;
    return (
      <div
        data-testid="explore-world-overlay"
        className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3.5 sm:p-6"
      >
        {/* Top Row: Title + Controls Hint & Back/Reset Actions */}
        <div className="flex items-start justify-between gap-3">
          <div className="bg-[#0d181fe6] border border-[#e4c288]/30 rounded-xl px-3.5 py-2.5 shadow-lg max-w-md">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#7ec9d1] shrink-0" />
              <h2 className="font-display text-base sm:text-lg font-semibold text-[#faf3e6] leading-tight">
                Explore the Three-Island World
              </h2>
            </div>
            <p className="text-[11px] text-[#c4d4dc] mt-1">
              {isMobileUi
                ? '1-Finger Rotate · 2-Finger Pan · Pinch Zoom · Tap an island below'
                : 'Left-Drag Rotate · Right-Drag Pan · Scroll Zoom · WASD Pan · R Reset · Esc Back'}
            </p>
          </div>

          <div className="flex items-center gap-2 pointer-events-auto shrink-0">
            <button
              type="button"
              data-testid="explore-reset-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                api?.resetBirdEye();
              }}
              className="px-3 py-2 rounded-lg bg-[#0d181fe6] hover:bg-[#192d38] border border-[#dfc392]/30 text-xs font-medium text-[#f2e8d8] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset View</span>
            </button>
            <button
              type="button"
              data-testid="explore-back-title-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                api?.exitExploreWorld();
              }}
              className="px-3.5 py-2 rounded-lg bg-[#d98c3e] hover:bg-[#e59b4c] text-[#17110a] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shadow-lg"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Title</span>
            </button>
          </div>
        </div>

        {/* Bottom Dock: Selected Island Info Card + Clickable 3-Island Selector */}
        <div className="flex flex-col items-center gap-2.5">
          {selectedMeta && (
            <div
              data-testid="explore-island-info"
              className="pointer-events-auto w-full max-w-xl bg-[#0d181ff0] border border-[#e4c288]/35 rounded-xl p-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: selectedMeta.accentHex }}
                    />
                    <h3 className="font-display text-base sm:text-lg font-semibold text-[#faf3e6]">
                      {selectedMeta.name}
                    </h3>
                  </div>
                  <div className="text-xs text-[#d9c4a1] mt-0.5">{selectedMeta.subtitle}</div>
                </div>
                <button
                  type="button"
                  aria-label="Return to three-island overview"
                  onClick={() => api?.selectExploreIsland(null)}
                  className="w-7 h-7 rounded-md bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#e6dfd2] cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-[#cad7de] leading-relaxed mt-2">{selectedMeta.description}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 pt-2.5 border-t border-white/10 text-[11px]">
                <div className="text-[#e7decb]">
                  <span className="text-[#9cb2bd] mr-1.5">Wildlife:</span>
                  {selectedMeta.wildlife.join(' · ')}
                </div>
                <div className="text-[#8ed4dc] flex items-center gap-1">
                  <Anchor className="w-3 h-3 shrink-0" />
                  <span>{selectedMeta.dockingNote}</span>
                </div>
              </div>
            </div>
          )}

          <div className="pointer-events-auto bg-[#0d181feb] border border-[#e4c288]/30 rounded-xl p-1.5 shadow-xl flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              data-testid="explore-island-overview"
              onClick={(e) => {
                e.currentTarget.blur();
                api?.selectExploreIsland(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                hud.selectedExploreIsland === null
                  ? 'bg-[#d98c3e] text-[#17110a] font-semibold'
                  : 'bg-[#162731] hover:bg-[#1f3644] text-[#ebe2d2]'
              }`}
            >
              All 3 Islands
            </button>
            {ALL_ISLAND_IDS.map((id: PlayableIslandId) => {
              const meta = ISLANDS_META[id];
              const active = hud.selectedExploreIsland === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`explore-island-${id}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    api?.selectExploreIsland(id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#d98c3e] text-[#17110a] font-semibold'
                      : 'bg-[#162731] hover:bg-[#1f3644] text-[#ebe2d2]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: active ? '#17110a' : meta.accentHex }}
                  />
                  <span>{id === 'home' ? 'Home Island' : id === 'rainforest' ? 'Rainforest Island' : 'Grassland Island'}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // --- 2. PLAYING HUD + PAUSE / INVENTORY MODALS ---
  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Top-Left Cluster: World Time, Weather, Compass, Vitality & Dog Companion Status */}
      <div className="fixed top-2.5 left-2.5 sm:top-4 sm:left-4 flex flex-col gap-1.5 sm:gap-2">
        <div className="bg-[#0e1a21d9] border border-[#dfc392]/22 rounded-lg px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 shadow-md">
          <div className="flex items-baseline gap-2 sm:gap-3">
            <span className="font-mono-tabular text-sm sm:text-lg font-semibold text-[#faf3e6] leading-none">
              {hud.timeLabel}
            </span>
            <span className="text-[11px] sm:text-xs text-[#d9c8aa]">
              Day {hud.day} <span className="hidden sm:inline">· {hud.period}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-[#c7d5dc]">
            <span className="flex items-center gap-1 capitalize">
              <WeatherIcon weather={hud.weather} className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#f2be6b]" />
              {hud.weather === 'thunderstorm' ? 'Storm' : hud.weather}
            </span>
            <span aria-hidden="true">·</span>
            <span className="flex items-center gap-1 font-mono-tabular">
              <Compass className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#7ec9d1]" />
              {compassDirection(hud.playerHeadingDeg)}
            </span>
          </div>

          {/* Active Island Indicator when sailing or visiting Rainforest / Grassland */}
          {hud.currentIsland !== 'home' && (
            <div className="flex items-center gap-1.5 mt-1 text-[10px] sm:text-[11px] text-[#8ed4dc] font-medium">
              <MapPin className="w-3 h-3 shrink-0" />
              <span>
                {hud.currentIsland === 'rainforest'
                  ? 'Rainforest Island'
                  : hud.currentIsland === 'grassland'
                    ? 'Grassland Island'
                    : 'Open Archipelago Sea'}
              </span>
            </div>
          )}

          {/* Slim Energy & Calm bars */}
          <div className="grid grid-cols-2 gap-2 sm:gap-2.5 mt-1.5 sm:mt-2.5 pt-1.5 sm:pt-2 border-t border-white/10 min-w-[136px] sm:min-w-[200px]">
            <div>
              <div className="flex justify-between text-[10px] sm:text-[11px] text-[#cbbca3] mb-0.5 sm:mb-1">
                <span>Energy</span>
                <span className="font-mono-tabular">{hud.energy}</span>
              </div>
              <div className="h-1.5 rounded-full bg-black/45 overflow-hidden">
                <div
                  className="h-full bg-[#e39b48] transition-all duration-200"
                  style={{ width: `${hud.energy}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[10px] sm:text-[11px] text-[#cbbca3] mb-0.5 sm:mb-1">
                <span>Warmth</span>
                <span className="font-mono-tabular">{hud.comfort}</span>
              </div>
              <div className="h-1.5 rounded-full bg-black/45 overflow-hidden">
                <div
                  className="h-full bg-[#5cb8b2] transition-all duration-200"
                  style={{ width: `${hud.comfort}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Companion Cue */}
        <div className="bg-[#0e1a21cc] border border-[#dfc392]/18 rounded-lg px-2.5 py-1 sm:px-3 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-[#e8decb]">
          <Dog className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#e6ad5e] shrink-0" />
          <span className="font-medium">Bodie</span>
          <span aria-hidden="true" className="hidden sm:inline opacity-50">·</span>
          <span className="hidden sm:inline text-[#c8d4da]">
            {hud.currentIsland === 'home' ? formatDogActivity(hud.dogBehavior) : 'Waiting on Home Island'}
          </span>
          <span className="font-mono-tabular text-[10px] sm:text-[11px] text-[#a7b9c2] ml-auto">
            {hud.dogDistance}m
          </span>
        </div>

        {/* Subtle Patio Radio Now Playing Indicator */}
        {hud.radio.isPlaying && hud.radio.currentStation && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              api?.toggleRadio();
            }}
            className="pointer-events-auto bg-[#162118d9] hover:bg-[#1e2d21e6] border border-[#e6ad5e]/35 rounded-lg px-2.5 py-1 sm:px-3 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-[#f6e6c8] transition-colors cursor-pointer max-w-[162px] sm:max-w-[260px]"
          >
            <Radio className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#f0ae53] shrink-0" />
            <span className="truncate font-medium">{hud.radio.currentStation.name}</span>
          </button>
        )}

        {/* Active PS5 DualSense Controller Badge */}
        {hud.gamepadConnected && (
          <div className="bg-[#0e1a21cc] border border-[#7ec9d1]/30 rounded-lg px-2.5 py-1 sm:px-3 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-[#d6edf0] max-w-[162px] sm:max-w-none">
            <Gamepad2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#7ec9d1] shrink-0" />
            <span className="font-medium truncate">{hud.gamepadName || 'PS5 DualSense'}</span>
          </div>
        )}
      </div>

      {/* Top-Right Compact Square Utility Icon Buttons + Live Island Minimap */}
      <div className="fixed top-2.5 right-2.5 sm:top-4 sm:right-4 flex flex-col items-end gap-2 sm:gap-2.5 pointer-events-none">
        <div className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center sm:gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Call dog Bodie [C]"
          title="Call Bodie [C]"
          onClick={(e) => {
            e.currentTarget.blur();
            api?.callDog();
          }}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-[#0e1a21d9] hover:bg-[#192d38] border border-[#dfc392]/25 flex items-center justify-center text-[#f0e6d5] transition-colors cursor-pointer"
        >
          <Dog className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Build campfire [Right Click]"
          title="Place Campfire Ring [RMB]"
          onClick={(e) => {
            e.currentTarget.blur();
            api?.buildCampfireAtFeet();
          }}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-[#0e1a21d9] hover:bg-[#192d38] border border-[#dfc392]/25 flex items-center justify-center text-[#f2a852] transition-colors cursor-pointer"
        >
          <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Open Patio Tamil Radio [R]"
          title="Patio Tamil Radio [R]"
          onClick={(e) => {
            e.currentTarget.blur();
            api?.toggleRadio();
          }}
          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            hud.radioOpen || hud.radio.isPlaying
              ? 'bg-[#d98c3e] text-[#17110a] border-[#f4c686]'
              : 'bg-[#0e1a21d9] hover:bg-[#192d38] text-[#f0e6d5] border-[#dfc392]/25'
          }`}
        >
          <Radio className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Open inventory and crafting [I]"
          title="Inventory & Craft [I]"
          onClick={(e) => {
            e.currentTarget.blur();
            api?.toggleInventory();
          }}
          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            hud.inventoryOpen && hud.inventoryTab === 'pouch'
              ? 'bg-[#d98c3e] text-[#17110a] border-[#f4c686]'
              : 'bg-[#0e1a21d9] hover:bg-[#192d38] text-[#f0e6d5] border-[#dfc392]/25'
          }`}
        >
          <Backpack className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          data-testid="top-fishing-journal-btn"
          aria-label="Open Fishing Journal & Tackle Box [J]"
          title="Fishing Journal & Tackle [J]"
          onClick={(e) => {
            e.currentTarget.blur();
            api?.openFishingJournal();
          }}
          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            hud.inventoryOpen && hud.inventoryTab === 'fishing'
              ? 'bg-[#d98c3e] text-[#17110a] border-[#f4c686]'
              : 'bg-[#0e1a21d9] hover:bg-[#192d38] text-[#7ec9d1] border-[#dfc392]/25'
          }`}
        >
          <Fish className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.birdEyeActive ? "Exit Bird's-Eye View [M]" : "Bird's-Eye Island View [M]"}
          title={hud.birdEyeActive ? "Return to First-Person [M]" : "Bird's-Eye View [M]"}
          onClick={(e) => {
            e.currentTarget.blur();
            api?.toggleBirdEye();
          }}
          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            hud.birdEyeActive
              ? 'bg-[#d98c3e] text-[#17110a] border-[#f4c686]'
              : 'bg-[#0e1a21d9] hover:bg-[#192d38] text-[#7ec9d1] border-[#dfc392]/25'
          }`}
        >
          <Globe className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.muted ? 'Unmute audio [N]' : 'Mute audio [N]'}
          title={hud.muted ? 'Unmute [N]' : 'Mute [N]'}
          onClick={(e) => {
            e.currentTarget.blur();
            api?.toggleMute();
          }}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-[#0e1a21d9] hover:bg-[#192d38] border border-[#dfc392]/25 flex items-center justify-center text-[#f0e6d5] transition-colors cursor-pointer"
        >
          {hud.muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#e07a5f]" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause game [Esc]"
          title="Pause [Esc]"
          onClick={(e) => {
            e.currentTarget.blur();
            api?.pauseGame();
          }}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-[#0e1a21d9] hover:bg-[#192d38] border border-[#dfc392]/25 flex items-center justify-center text-[#f0e6d5] transition-colors cursor-pointer"
        >
          <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
        </div>

        {/* Live Island Map with Player Location */}
        <IslandMinimap hud={hud} />
      </div>

      {/* Center Reticle & Contextual World Interaction Prompt (hidden during Bird's-Eye Aerial View) */}
      {hud.phase === 'playing' && !hud.inventoryOpen && !hud.radioOpen && !hud.birdEyeActive && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
          {/* Minimal crisp center dot */}
          <div
            className={`w-2 h-2 rounded-full border border-black/70 transition-transform ${
              hud.prompt ? 'bg-[#f4c372] scale-125' : 'bg-white/85'
            }`}
          />

          {/* Context Prompt right below crosshair (hidden during active fishing to keep water & catch unobstructed) */}
          {hud.prompt && hud.fishingPhase === 'idle' && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                if (hud.prompt?.key === 'LMB') {
                  api?.setPrimaryActionHeld(true);
                  window.setTimeout(() => api?.setPrimaryActionHeld(false), 120);
                } else {
                  api?.triggerInteract();
                }
              }}
              className="pointer-events-auto mt-4 bg-[#0d1920e6] active:bg-[#192e3a] border border-[#e4c288]/30 rounded-lg px-3.5 py-2 text-center shadow-lg cursor-pointer max-w-[85vw]"
            >
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-[#faf3e6] whitespace-nowrap">
                <span className="font-mono-tabular px-1.5 py-0.5 rounded bg-[#d98c3e] text-[#17110a] font-bold text-[11px]">
                  {isMobileUi
                    ? 'Tap'
                    : hud.gamepadConnected && hud.prompt.key === 'E'
                      ? '□'
                      : hud.gamepadConnected && hud.prompt.key === 'LMB'
                        ? 'R2'
                        : hud.prompt.key}
                </span>
                <span className="truncate">{hud.prompt.label}</span>
              </div>
              {hud.prompt.sublabel && (
                <div className="text-[11px] text-[#c7d3d9] mt-0.5">{hud.prompt.sublabel}</div>
              )}
            </button>
          )}

          {/* Hand-Roasting Gauge (Fishing HUD is rendered by <FishingHud /> below) */}

          {hud.roastingProgress !== null && (
            <div className="mt-3 bg-[#0d1920eb] border border-[#f2a852]/45 rounded-lg px-4 py-2 min-w-[190px]">
              <div className="flex justify-between text-xs font-medium text-[#fae8cf] mb-1">
                <span>
                  {hud.roastingProgress >= 100
                    ? isMobileUi
                      ? 'Roasted! Tap Use'
                      : 'Roasted! Click LMB'
                    : 'Roasting Over Fire'}
                </span>
                <span className="font-mono-tabular">{hud.roastingProgress}%</span>
              </div>
              <div className="h-2 rounded-full bg-black/50 overflow-hidden">
                <div
                  className="h-full bg-[#e88a35] transition-all duration-150"
                  style={{ width: `${hud.roastingProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Subtle Toast Feedback Banner (top-center, safely below mobile corner bars & radar) */}
      {hud.toast && hud.phase === 'playing' && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[224px] sm:top-4 left-1/2 -translate-x-1/2 bg-[#0e1a21eb] border border-[#e4c288]/30 rounded-lg px-3.5 py-2 text-xs text-[#f6efe2] shadow-lg max-w-[calc(100vw-24px)] sm:max-w-md text-center z-30"
        >
          {hud.toast}
        </div>
      )}

      {/* Bird's-Eye Island Exploration Compact Control Guide with 3-Island Quick Focus */}
      {hud.phase === 'playing' && hud.birdEyeActive && !hud.inventoryOpen && !hud.radioOpen && (
        <div className="fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-auto max-w-[calc(100vw-20px)]">
          <div className="bg-[#0d181feb] border border-[#e4c288]/30 rounded-xl p-1 flex flex-wrap items-center justify-center gap-1 shadow-lg">
            {(['overview', 'home', 'rainforest', 'grassland'] as const).map((target) => {
              const isSelected =
                target === 'overview'
                  ? hud.selectedExploreIsland === null
                  : hud.selectedExploreIsland === target;
              return (
                <button
                  key={target}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    api?.selectExploreIsland(target === 'overview' ? null : target);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#d98c3e] text-[#17110a] font-semibold'
                      : 'bg-[#162731] hover:bg-[#1f3644] text-[#e6ddd0]'
                  }`}
                >
                  {target === 'overview'
                    ? 'All 3 Islands'
                    : target === 'home'
                      ? 'Home'
                      : target === 'rainforest'
                        ? 'Rainforest'
                        : 'Grassland'}
                </button>
              );
            })}
          </div>
          <div className="bg-[#0d181feb] border border-[#e4c288]/35 rounded-xl px-3 py-2 sm:px-4 sm:py-2.5 shadow-xl flex flex-wrap items-center justify-center gap-x-3 sm:gap-x-4 gap-y-1.5 text-[11px] sm:text-xs text-[#f2e8d8]">
            <span className="font-semibold text-[#f0be74] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              Bird&apos;s-Eye View
            </span>
            <span className="text-[#c8d6dd]">
              {isMobileUi
                ? '1-Finger Rotate · 2-Finger Pan · Pinch Zoom'
                : 'Left-Drag Rotate · Right-Drag Pan · Scroll Zoom'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  api?.resetBirdEye();
                }}
                className="px-2.5 py-1 rounded-md bg-[#182c36] hover:bg-[#223d4b] border border-white/12 text-[11px] font-medium text-[#f4ead9] cursor-pointer transition-colors"
              >
                {isMobileUi ? 'Reset' : 'Reset [R]'}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  api?.toggleBirdEye();
                }}
                className="px-2.5 py-1 rounded-md bg-[#d98c3e] hover:bg-[#e59b4c] text-[#17110a] text-[11px] font-semibold cursor-pointer transition-colors"
              >
                {isMobileUi ? 'First-Person' : 'First-Person [M]'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Minimal Cast n Chill Fishing HUD (Tackle Strip, Charge Meter, Bite Alert, Tension Reel & Catch Card) */}
      <FishingHud hud={hud} api={api} isMobileUi={isMobileUi} />

      {/* Calm Patio Relaxation Hint when seated on Front Patio Lounge Chair */}
      {hud.phase === 'playing' &&
        !hud.inventoryOpen &&
        !hud.radioOpen &&
        !hud.birdEyeActive &&
        hud.isSeatedOnPatio &&
        hud.fishingPhase === 'idle' && (
          <div className="fixed bottom-24 sm:bottom-28 left-1/2 -translate-x-1/2 bg-[#0e1a21d9] border border-[#e4c288]/25 rounded-lg px-3.5 py-1.5 text-[11px] sm:text-xs text-[#f3e9d8] text-center max-w-[calc(100vw-24px)]">
            {isMobileUi
              ? 'Ocean-View Patio Lounge · Select Rod to Fish · Drag to look · Tap Stand'
              : "Ocean-View Patio Lounge · [4] Fish from Patio · [E] Stand · [R] Patio Radio · [M] Bird's-Eye"}
          </div>
        )}

      {/* Subtle Pointer-Lock Click Hint when unlocked & playing (desktop only) */}
      {hud.phase === 'playing' &&
        !isMobileUi &&
        !hud.pointerLocked &&
        !hud.inventoryOpen &&
        !hud.radioOpen &&
        !inVehicle &&
        !hud.birdEyeActive &&
        !hud.isSeatedOnPatio &&
        hud.fishingPhase === 'idle' &&
        !hud.gamepadConnected && (
          <div className="fixed bottom-28 left-1/2 -translate-x-1/2 text-xs text-[#efe5d4] hud-text-shadow whitespace-nowrap">
            Click view to look around · Press M for Bird&apos;s-Eye View · Press R for Patio Radio · Press I for Pouch
          </div>
        )}

      {/* Solar Mini Scooter Dashboard Strip when Riding */}
      {hud.phase === 'playing' && !hud.inventoryOpen && !hud.radioOpen && !hud.birdEyeActive && hud.isRidingScooter && (
        <div className="fixed bottom-2.5 sm:bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[calc(100vw-20px)]">
          <div className="bg-[#0d181feb] border border-[#7ec9d1]/35 rounded-xl px-3.5 py-2 sm:px-5 sm:py-2.5 shadow-xl flex items-center gap-3.5 sm:gap-5">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#faf3e6] leading-none">
                {hud.scooterSpeedKmh}
              </span>
              <span className="text-[10px] sm:text-[11px] text-[#9eb8c2] uppercase tracking-wider">km/h</span>
            </div>

            <div className="h-6 sm:h-7 w-px bg-white/12" />

            <div className="min-w-[126px] sm:min-w-[148px]">
              <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-[#d6e4e8] mb-1">
                <span className="flex items-center gap-1">
                  {hud.scooterCharging ? (
                    <Sun className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#f2be6b]" />
                  ) : (
                    <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#66db93]" />
                  )}
                  <span>{hud.scooterCharging ? 'Solar Trickle' : 'Solar Charge'}</span>
                </span>
                <span className="font-mono-tabular font-semibold">{hud.scooterBattery}%</span>
              </div>
              <div className="h-1.5 sm:h-2 rounded-full bg-black/50 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    hud.scooterBattery > 30
                      ? 'bg-[#52e088]'
                      : hud.scooterBattery > 12
                        ? 'bg-[#f0b44c]'
                        : 'bg-[#e35b4b]'
                  }`}
                  style={{ width: `${hud.scooterBattery}%` }}
                />
              </div>
            </div>
          </div>

          {!isMobileUi && (
            <div className="text-xs text-[#f0e7d6] hud-text-shadow whitespace-nowrap">
              {hud.gamepadConnected
                ? 'R2 Accelerate · L2 Reverse · Left Stick Steer · Right Stick Look · ○ or □ Dismount'
                : 'W/S Drive · A/D Steer · Mouse Look · E Dismount'}
            </div>
          )}
        </div>
      )}

      {/* Solar Electric Motorboat Dashboard + 3-Island Dock Navigation Strip */}
      {hud.phase === 'playing' && !hud.inventoryOpen && !hud.radioOpen && !hud.birdEyeActive && hud.isDrivingBoat && (
        <div
          data-testid="boat-dashboard"
          className="fixed bottom-2.5 sm:bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[calc(100vw-20px)]"
        >
          {/* Live Dock Navigation Bearings */}
          <div className="bg-[#0d181fe0] border border-[#7ec9d1]/28 rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-[11px] text-[#d9ebf0]">
            {ALL_ISLAND_IDS.map((id) => {
              const meta = ISLANDS_META[id];
              const nav = bearingToTarget(hud.boatX, hud.boatZ, meta.dock.moorX, meta.dock.moorZ);
              return (
                <span key={id} className="flex items-center gap-1 whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: meta.accentHex }} />
                  <span className="font-medium text-[#f2eadb]">
                    {id === 'home' ? 'Home' : id === 'rainforest' ? 'Rainforest' : 'Grassland'}
                  </span>
                  <span className="font-mono-tabular text-[#8ed4dc]">
                    {nav.distM}m {nav.cardinal}
                  </span>
                </span>
              );
            })}
          </div>

          <div className="bg-[#0d181feb] border border-[#7ec9d1]/40 rounded-xl px-3.5 py-2 sm:px-5 sm:py-2.5 shadow-xl flex items-center gap-3.5 sm:gap-5">
            <div className="flex items-center gap-2">
              <Anchor className="w-4 h-4 text-[#7ec9d1] shrink-0" />
              <div className="flex items-baseline gap-1">
                <span className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#faf3e6] leading-none">
                  {hud.boatSpeedKmh}
                </span>
                <span className="text-[10px] sm:text-[11px] text-[#9eb8c2] uppercase tracking-wider">km/h</span>
              </div>
            </div>

            <div className="h-6 sm:h-7 w-px bg-white/12" />

            <div className="min-w-[136px] sm:min-w-[162px]">
              <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-[#d6e4e8] mb-1">
                <span className="flex items-center gap-1">
                  {hud.boatCharging ? (
                    <Sun className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#f2be6b]" />
                  ) : (
                    <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#66db93]" />
                  )}
                  <span>{hud.boatCharging ? 'Solar Roof Charging' : 'Boat Battery'}</span>
                </span>
                <span className="font-mono-tabular font-semibold">{hud.boatBattery}%</span>
              </div>
              <div className="h-1.5 sm:h-2 rounded-full bg-black/50 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    hud.boatBattery > 30
                      ? 'bg-[#52e088]'
                      : hud.boatBattery > 12
                        ? 'bg-[#f0b44c]'
                        : 'bg-[#e35b4b]'
                  }`}
                  style={{ width: `${hud.boatBattery}%` }}
                />
              </div>
            </div>
          </div>

          {hud.boatStationaryCanFish && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="boat-fish-toggle-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                api?.toggleBoatFishing();
              }}
              className="pointer-events-auto px-3.5 py-1.5 rounded-lg bg-[#16313c] hover:bg-[#1f4452] border border-[#7ec9d1]/50 text-xs font-semibold text-[#dff7fa] flex items-center gap-1.5 cursor-pointer transition-colors shadow-lg"
            >
              <Fish className="w-3.5 h-3.5 text-[#7ec9d1]" />
              <span>Fish from Boat [4]</span>
            </button>
          )}

          {!isMobileUi && (
            <div className="text-xs text-[#f0e7d6] hud-text-shadow whitespace-nowrap">
              W/S Throttle · A/D Steer Helm · {hud.boatStationaryCanFish ? '4 Fish from Boat · ' : ''}E Dock &amp; Disembark
            </div>
          )}
        </div>
      )}

      {/* Island Electric Bike Dashboard Strip when Riding */}
      {hud.phase === 'playing' && !hud.inventoryOpen && !hud.radioOpen && !hud.birdEyeActive && hud.activeBikeIsland !== null && (
        <div
          data-testid="ebike-dashboard"
          className="fixed bottom-2.5 sm:bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[calc(100vw-20px)]"
        >
          <div className="bg-[#0d181feb] border border-[#e4c288]/35 rounded-xl px-3.5 py-2 sm:px-5 sm:py-2.5 shadow-xl flex items-center gap-3.5 sm:gap-5">
            <div className="flex items-center gap-2">
              <Bike className="w-4 h-4 text-[#f0be74] shrink-0" />
              <div className="flex items-baseline gap-1">
                <span className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#faf3e6] leading-none">
                  {hud.bikeSpeedKmh}
                </span>
                <span className="text-[10px] sm:text-[11px] text-[#9eb8c2] uppercase tracking-wider">km/h</span>
              </div>
            </div>

            <div className="h-6 sm:h-7 w-px bg-white/12" />

            <div className="min-w-[132px] sm:min-w-[158px]">
              <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-[#d6e4e8] mb-1">
                <span className="flex items-center gap-1">
                  <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#66db93]" />
                  <span>{hud.activeBikeIsland === 'rainforest' ? 'Trail E-Bike' : 'Savannah E-Bike'}</span>
                </span>
                <span className="font-mono-tabular font-semibold">{hud.bikeBattery}%</span>
              </div>
              <div className="h-1.5 sm:h-2 rounded-full bg-black/50 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    hud.bikeBattery > 30
                      ? 'bg-[#52e088]'
                      : hud.bikeBattery > 12
                        ? 'bg-[#f0b44c]'
                        : 'bg-[#e35b4b]'
                  }`}
                  style={{ width: `${hud.bikeBattery}%` }}
                />
              </div>
            </div>
          </div>

          {!isMobileUi && (
            <div className="text-xs text-[#f0e7d6] hud-text-shadow whitespace-nowrap">
              W/S Pedal Assist · A/D Steer · Mouse Look · E Park &amp; Dismount
            </div>
          )}
        </div>
      )}

      {/* Mobile Touch Thumbstick & Action Buttons (shown on touch/narrow viewports) */}
      {isMobileUi && <MobileTouchControls hud={hud} api={api} />}

      {/* Unified Bottom Hotbar Strip (Compact, world-matched, pointer-events-auto) */}
      {hud.phase === 'playing' && !hud.inventoryOpen && !hud.radioOpen && !inVehicle && !hud.birdEyeActive && (
        <div className="fixed bottom-2.5 sm:bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 sm:gap-1.5 pointer-events-auto max-w-[calc(100vw-16px)]">
          {equippedDef && (
            <div className="text-[11px] sm:text-xs text-[#f5ecdc] hud-text-shadow flex items-center gap-1.5 sm:gap-2">
              <span className="font-semibold">
                {equipped?.id === 'fishing_rod' ? FISHING_RODS[hud.equippedRodId].name : equippedDef.name}
              </span>
              <span aria-hidden="true" className="hidden sm:inline opacity-60">·</span>
              <span className="hidden sm:inline text-[#dcd0bb]">{equippedDef.roleClue}</span>
            </div>
          )}
          <div className="flex items-center gap-1 sm:gap-1.5 bg-[#0d181fe6] border border-[#dfc392]/25 rounded-xl p-1 sm:p-1.5 shadow-xl">
            {hud.hotbar.map((slot, idx) => {
              const active = idx === hud.equippedSlot;
              const def = slot ? ITEM_CATALOG[slot.id] : null;
              return (
                <button
                  key={idx}
                  type="button"
                  tabIndex={-1}
                  aria-label={def ? `Slot ${idx + 1}: ${def.name}` : `Empty Slot ${idx + 1}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    api?.selectHotbarSlot(idx);
                  }}
                  className={`relative w-9 h-9 sm:w-12 sm:h-12 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#d98c3e]/28 border-2 border-[#e6a95c]'
                      : 'bg-[#16252e]/80 border border-white/10 hover:bg-[#1e313d]'
                  }`}
                >
                  <span className="hidden sm:inline absolute top-0.5 left-1.5 text-[10px] font-mono-tabular text-[#c6b79f]">
                    {idx + 1}
                  </span>
                  {slot && <ItemSvgIcon id={slot.id} className="w-5 h-5 sm:w-6 sm:h-6" />}
                  {slot && slot.count > 1 && (
                    <span className="absolute bottom-0.5 right-1 text-[9px] sm:text-[10px] font-mono-tabular font-semibold text-[#faf3e6]">
                      {slot.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* --- 3. INVENTORY, CRAFTING & FISHING JOURNAL MODAL ([I] / [J]) --- */}
      {hud.phase === 'playing' && hud.inventoryOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Island Pouch and Fishing Journal"
          className="fixed inset-0 bg-[#081116b8] flex items-center justify-center p-4 pointer-events-auto"
        >
          <div className="w-full max-w-4xl max-h-[85vh] bg-[#101e26] border border-[#e4c288]/30 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-white/10">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#faf3e6]">
                    {hud.inventoryTab === 'fishing'
                      ? 'Fishing Journal & Tackle Box'
                      : 'Island Pouch & Craft Bench'}
                  </h2>
                  <p className="text-xs text-[#b9c7cf] mt-0.5">
                    Fish caught: {hud.fishCaughtCount} · Campfires lit: {hud.campfiresLitCount} ·{' '}
                    {hud.inventoryTab === 'fishing'
                      ? 'Equip rods, select bait & track all 12 island species'
                      : 'Click food to eat or tools to equip'}
                  </p>
                </div>

                <div className="flex items-center gap-1 bg-[#0b151b] border border-white/10 rounded-lg p-1">
                  <button
                    type="button"
                    data-testid="modal-tab-pouch"
                    onClick={() => api?.setInventoryTab('pouch')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      hud.inventoryTab === 'pouch'
                        ? 'bg-[#d98c3e] text-[#17110a]'
                        : 'text-[#cad8df] hover:bg-white/6'
                    }`}
                  >
                    <Backpack className="w-3.5 h-3.5" />
                    <span>Supplies &amp; Craft</span>
                  </button>
                  <button
                    type="button"
                    data-testid="modal-tab-fishing"
                    onClick={() => api?.setInventoryTab('fishing')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      hud.inventoryTab === 'fishing'
                        ? 'bg-[#d98c3e] text-[#17110a]'
                        : 'text-[#cad8df] hover:bg-white/6'
                    }`}
                  >
                    <Fish className="w-3.5 h-3.5" />
                    <span>Fishing Journal</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close inventory"
                onClick={() => api?.toggleInventory()}
                className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/12 flex items-center justify-center text-[#f4efe6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {hud.inventoryTab === 'fishing' ? (
              <FishingJournalModal hud={hud} api={api} />
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6 overflow-y-auto island-scroll">
              {/* Left Column: Collected Items & Tools */}
              <div>
                <h3 className="text-sm font-semibold text-[#e6cca0] mb-3">Your Supplies</h3>
                {hud.inventory.length === 0 ? (
                  <p className="text-xs text-[#9cb0ba]">Your pouch is empty. Gather branches, stones, and coconuts outside.</p>
                ) : (
                  <div className="space-y-2">
                    {hud.inventory.map((slot) => {
                      const def = ITEM_CATALOG[slot.id];
                      const edible = isEdibleFood(slot.id);
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => api?.useInventoryItem(slot.id)}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg bg-[#162832] hover:bg-[#1d3440] border border-white/8 text-left transition-colors cursor-pointer"
                        >
                          <div className="w-9 h-9 rounded-md bg-[#0e1a21] flex items-center justify-center shrink-0">
                            <ItemSvgIcon id={slot.id} className="w-6 h-6" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium text-[#f5efe4] truncate">
                                {def.name}
                              </span>
                              <span className="font-mono-tabular text-xs text-[#e5be7e] shrink-0">
                                x{slot.count}
                              </span>
                            </div>
                            <div className="text-xs text-[#a9bcc6] truncate">
                              {edible ? `Click to eat · ${def.roleClue}` : def.roleClue}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right Column: Campfire Guide & Crafting Recipes */}
              <div className="flex flex-col gap-5">
                <div>
                  <h3 className="text-sm font-semibold text-[#e6cca0] mb-3">Hand Crafting</h3>
                  <div className="space-y-2.5">
                    {CRAFT_RECIPES.map((recipe) => {
                      const craftable = canCraftRecipe(hud.inventory, recipe);
                      return (
                        <div
                          key={recipe.id}
                          className="p-3 rounded-lg bg-[#162832] border border-white/8 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#f5efe4]">{recipe.name}</div>
                            <div className="text-xs text-[#a9bcc6] mt-0.5">
                              {recipe.ingredients
                                .map(
                                  (ing) =>
                                    `${ITEM_CATALOG[ing.id].name} (${getItemCount(hud.inventory, ing.id)}/${ing.count})`,
                                )
                                .join(' · ')}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!craftable}
                            onClick={() => api?.craftRecipe(recipe.id)}
                            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                              craftable
                                ? 'bg-[#d98c3e] hover:bg-[#e59b4c] text-[#17110a] cursor-pointer'
                                : 'bg-white/8 text-white/35 cursor-not-allowed'
                            }`}
                          >
                            Craft
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Campfire Action */}
                <div className="p-4 rounded-lg bg-[#18272e] border border-[#e4c288]/25">
                  <div className="text-sm font-semibold text-[#f3ca82] mb-1">
                    Campfire Construction
                  </div>
                  <p className="text-xs text-[#c1d0d8] leading-relaxed mb-3">
                    1. Arrange 4 Stones in a circle (Right-Click sand or button below). 2. Place 3 Branches &amp; 2 Dry Leaves [E]. 3. Spark with Fire Starter [E/LMB].
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      api?.toggleInventory();
                      api?.buildCampfireAtFeet();
                    }}
                    className="w-full py-2 rounded-md bg-[#d98c3e] hover:bg-[#e59b4c] text-[#17110a] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Place Campfire Stone Ring Ahead
                  </button>
                </div>
              </div>
            </div>
            )}
          </div>
        </div>
      )}

      {/* --- 3B. PATIO TAMIL & WORLD LIVE RADIO TUNER MODAL ([R] or [E] on Patio Radio) --- */}
      {hud.phase === 'playing' && hud.radioOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Patio Tamil Radio Tuner"
          className="fixed inset-0 bg-[#081116b8] flex items-center justify-center p-4 pointer-events-auto"
        >
          <div className="w-full max-w-2xl max-h-[84vh] bg-[#121c22] border border-[#e4c288]/35 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#17232a]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-[#d98c3e]/20 border border-[#e6ad5e]/40 flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5 text-[#f0ae53]" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-xl font-semibold text-[#faf3e6] truncate">
                    Patio Radio · Live Tamil &amp; World FM
                  </h2>
                  <p className="text-xs text-[#b9c7cf] mt-0.5 truncate">
                    Real-world live stations streaming from your front porch radio
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close patio radio"
                onClick={() => api?.toggleRadio()}
                className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/12 flex items-center justify-center text-[#f4efe6] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Now Playing Deck */}
            <div className="px-6 py-4 bg-[#18262e] border-b border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] uppercase tracking-wider text-[#e2b874] font-semibold">
                    {hud.radio.isLoadingStream
                      ? 'Tuning Live Stream...'
                      : hud.radio.isPlaying
                        ? 'On Air · Front Porch Speaker'
                        : 'Radio Standby'}
                  </div>
                  <div className="text-base font-semibold text-[#faf3e6] truncate mt-0.5">
                    {hud.radio.currentStation ? hud.radio.currentStation.name : 'Select a Tamil FM Station'}
                  </div>
                  {hud.radio.currentStation && (
                    <div className="text-xs text-[#adc0ca] truncate mt-0.5">
                      {[
                        hud.radio.currentStation.country,
                        hud.radio.currentStation.language,
                        hud.radio.currentStation.bitrate ? `${hud.radio.currentStation.bitrate} kbps` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>

                {/* Transport Controls */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label="Previous station"
                    onClick={() => api?.radioPrev()}
                    className="w-9 h-9 rounded-lg bg-[#101c23] hover:bg-[#203542] border border-white/10 flex items-center justify-center text-[#f0e6d5] cursor-pointer transition-colors"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={hud.radio.isPlaying ? 'Pause radio' : 'Play radio'}
                    onClick={() => api?.radioTogglePlay()}
                    className="px-4 h-9 rounded-lg bg-[#d98c3e] hover:bg-[#e59b4c] text-[#17110a] font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {hud.radio.isLoadingStream ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : hud.radio.isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                    <span>{hud.radio.isPlaying ? 'Stop' : 'Play Live'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Next station"
                    onClick={() => api?.radioNext()}
                    className="w-9 h-9 rounded-lg bg-[#101c23] hover:bg-[#203542] border border-white/10 flex items-center justify-center text-[#f0e6d5] cursor-pointer transition-colors"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Volume Slider */}
              <div className="flex items-center gap-3 mt-3.5 pt-3 border-t border-white/8">
                <Volume2 className="w-4 h-4 text-[#d8b882] shrink-0" />
                <input
                  type="range"
                  aria-label="Radio Volume"
                  min={0}
                  max={100}
                  value={Math.round(hud.radio.volume * 100)}
                  onChange={(e) => api?.radioSetVolume(Number(e.target.value) / 100)}
                  className="flex-1 accent-[#d98c3e] cursor-pointer h-1.5"
                />
                <span className="font-mono-tabular text-xs text-[#cbbca3] w-9 text-right">
                  {Math.round(hud.radio.volume * 100)}%
                </span>
              </div>

              {hud.radio.error && (
                <div className="mt-2.5 px-3 py-1.5 rounded-md bg-[#3c231c] border border-[#e07a5f]/40 text-xs text-[#f6c4b6]">
                  {hud.radio.error}
                </div>
              )}
            </div>

            {/* Category Presets & Live Station Search */}
            <div className="px-6 pt-4 pb-3 space-y-3 border-b border-white/8">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'tamil', label: 'Tamil Hits' },
                  { id: 'tamil_melody', label: 'Tamil Melody' },
                  { id: 'tamil_classics', label: 'Ilayaraja' },
                  { id: 'world_chill', label: 'Tropical Chill' },
                ].map((cat) => {
                  const active = hud.radio.activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setRadioSearch('');
                        api?.radioLoadStations('', cat.id);
                      }}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#d98c3e] text-[#17110a] font-semibold'
                          : 'bg-[#1a2b35] hover:bg-[#233a47] text-[#e6dfd2]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  api?.radioLoadStations(radioSearch, 'search');
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[#9eb2bd] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={radioSearch}
                    onChange={(e) => setRadioSearch(e.target.value)}
                    placeholder="Search live Tamil or world stations (e.g. Rahman, Chennai, FM)..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0d161b] border border-white/12 text-xs text-[#f5efe4] placeholder:text-[#7f95a1] focus:outline-none focus:border-[#d98c3e]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-[#1d313d] hover:bg-[#284252] border border-[#e4c288]/25 text-xs font-medium text-[#f4ead9] cursor-pointer shrink-0 transition-colors"
                >
                  Search
                </button>
              </form>
            </div>

            {/* Live Stations Directory */}
            <div className="flex-1 overflow-y-auto island-scroll px-6 py-3 space-y-1.5">
              {hud.radio.isFetchingList ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#b5c7d0]">
                  <Loader2 className="w-5 h-5 animate-spin text-[#e5a858]" />
                  <span>Scanning live Tamil FM frequencies...</span>
                </div>
              ) : hud.radio.stations.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#9eb2bd]">
                  No stations found. Click Tamil Hits above to restore popular live Tamil channels.
                </div>
              ) : (
                hud.radio.stations.map((station) => {
                  const isCurrent = hud.radio.currentStation?.id === station.id;
                  const isActivePlaying = isCurrent && hud.radio.isPlaying;
                  return (
                    <button
                      key={station.id}
                      type="button"
                      onClick={() => api?.radioPlayStation(station)}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[#263529] border-[#e6ad5e]/60'
                          : 'bg-[#16252e] hover:bg-[#1e323e] border-white/8'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[#faf3e6] truncate">
                            {station.name}
                          </span>
                          {isActivePlaying && (
                            <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#d98c3e] text-[#17110a] shrink-0">
                              Live
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#a6bac4] truncate mt-0.5">
                          {[station.country, station.tags || station.language].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[#e5be7e] shrink-0">
                        {isActivePlaying ? 'Playing' : 'Tune'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- 4. PAUSE MODAL ([Esc] / [P]) --- */}
      {hud.phase === 'paused' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Game Paused"
          className="fixed inset-0 bg-[#071015cc] flex items-center justify-center p-4 pointer-events-auto"
        >
          <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto island-scroll bg-[#101e26] border border-[#e4c288]/30 rounded-xl p-5 sm:p-6 shadow-2xl">
            <h2 className="font-display text-2xl font-semibold text-[#faf3e6]">Island Paused</h2>
            <p className="text-xs text-[#b5c6cf] mt-1">
              Day {hud.day} · {hud.timeLabel} · {hud.period}
            </p>

            {/* Stat Summary Row */}
            <div className="grid grid-cols-3 gap-2.5 my-5">
              <div className="bg-[#162731] rounded-lg p-3 text-center">
                <div className="font-mono-tabular text-lg font-semibold text-[#f5efe4]">
                  {hud.fishCaughtCount}
                </div>
                <div className="text-[11px] text-[#a9bcc6]">Fish Caught</div>
              </div>
              <div className="bg-[#162731] rounded-lg p-3 text-center">
                <div className="font-mono-tabular text-lg font-semibold text-[#f5efe4]">
                  {hud.campfiresLitCount}
                </div>
                <div className="text-[11px] text-[#a9bcc6]">Fires Lit</div>
              </div>
              <div className="bg-[#162731] rounded-lg p-3 text-center">
                <div className="font-mono-tabular text-lg font-semibold text-[#f5efe4]">
                  {hud.dogHappiness}%
                </div>
                <div className="text-[11px] text-[#a9bcc6]">Dog Bond</div>
              </div>
            </div>

            {/* Peaceful Time & Weather Selector (so player can enjoy Sunrise, Sunset, Starry Night, Rain, Storm anytime!) */}
            <div className="space-y-3 mb-5 pb-5 border-b border-white/10">
              <div>
                <div className="text-xs font-medium text-[#d8c6a6] mb-1.5">Time of Day</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: 'Morning', h: 7.5 },
                    { label: 'Afternoon', h: 13.0 },
                    { label: 'Sunset', h: 17.85 },
                    { label: 'Night', h: 22.5 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => api?.setTimeOfDay(opt.h)}
                      className="py-1.5 rounded-md bg-[#172a34] hover:bg-[#223d4b] text-xs text-[#ebe3d4] cursor-pointer transition-colors"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-[#d8c6a6] mb-1.5">Island Weather</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['sunny', 'cloudy', 'rain', 'thunderstorm'] as WeatherType[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => api?.setWeather(w)}
                      className={`py-1.5 rounded-md text-xs capitalize cursor-pointer transition-colors ${
                        hud.weather === w
                          ? 'bg-[#d98c3e] text-[#17110a] font-semibold'
                          : 'bg-[#172a34] hover:bg-[#223d4b] text-[#ebe3d4]'
                      }`}
                    >
                      {w === 'thunderstorm' ? 'Storm' : w}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Primary & Secondary Actions */}
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => api?.resumeGame()}
                className="w-full py-2.5 rounded-lg bg-[#d98c3e] hover:bg-[#e59b4c] text-[#17110a] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume Island Life
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => api?.saveProgress()}
                  className="py-2 rounded-lg bg-[#172a34] hover:bg-[#203845] text-[#f0e6d5] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Progress
                </button>
                <button
                  type="button"
                  onClick={() => api?.resetSave()}
                  className="py-2 rounded-lg bg-[#172a34] hover:bg-[#203845] text-[#f0e6d5] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restart Day 1
                </button>
              </div>
              <button
                type="button"
                onClick={() => api?.returnToTitle()}
                className="w-full py-2 rounded-lg bg-transparent hover:bg-white/6 text-[#b9c7cf] text-xs font-medium cursor-pointer transition-colors"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
