import { useState } from 'react';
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
} from 'lucide-react';
import { CRAFT_RECIPES, ITEM_CATALOG, canCraftRecipe, getItemCount, isEdibleFood } from '../game/gameLogic';
import type { IslandEngineApi } from '../game/IslandEngine';
import type { HudSnapshot, WeatherType } from '../game/types';
import { IslandLogoEmblem, ItemSvgIcon } from './ItemIcons';
import { IslandMinimap } from './IslandMinimap';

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

export function GameHud({ hud, api }: GameHudProps) {
  const [radioSearch, setRadioSearch] = useState('');
  const equipped = hud.hotbar[hud.equippedSlot];
  const equippedDef = equipped ? ITEM_CATALOG[equipped.id] : null;

  // --- 1. TITLE SCREEN OVERLAY (Negative-space composition over Live 3D Island Flyover) ---
  if (hud.phase === 'title') {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-8 md:p-12">
        {/* Top-left subtle scrim only behind brand lockup so 70%+ of live 3D island remains unobstructed */}
        <div className="max-w-md pointer-events-auto">
          <div className="flex items-center gap-4 mb-5">
            <IslandLogoEmblem className="w-14 h-14 shrink-0" />
            <div>
              <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight text-[#faf4e8] hud-text-shadow leading-none">
                ISLAND LIFE
              </h1>
              <p className="text-sm text-[#e7d9bf] hud-text-shadow mt-1.5">
                First-person tropical island living &amp; companion retreat
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 mt-7">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                api?.startGame(false);
              }}
              className="px-6 py-3 rounded-lg bg-[#d98c3e] hover:bg-[#e59b4c] active:scale-[0.99] text-[#17110a] font-semibold text-sm tracking-wide shadow-lg transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5d093]"
            >
              <Play className="w-4 h-4 fill-current" />
              Begin Morning
            </button>

            {hud.hasSavedGame && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  api?.startGame(true);
                }}
                className="px-5 py-3 rounded-lg bg-[#14232be6] hover:bg-[#1d323de6] text-[#f4efe6] border border-[#e4c288]/30 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e4c288]"
              >
                Continue Saved Day
              </button>
            )}
          </div>
        </div>

        {/* Single clean flat control hint line in bottom safe margin */}
        <div className="flex items-center justify-between text-xs text-[#ece3d2] hud-text-shadow gap-4">
          <span>
            {hud.gamepadConnected
              ? `${hud.gamepadName || 'PS5 DualSense'} · L-Stick Move · R-Stick Look · □ Interact · ✕ Jump · △ Pouch · R2 Action · L1/R1 Gear`
              : "WASD Move · Mouse Look · Shift Run · Space Jump · E Interact · M Bird's-Eye · I Pouch · R Radio · C Call Dog"}
          </span>
          <span className="hidden sm:inline opacity-80 whitespace-nowrap">
            {hud.gamepadConnected ? 'Press ✕ to wake up' : 'Press Enter or Space to wake up'}
          </span>
        </div>
      </div>
    );
  }

  // --- 2. PLAYING HUD + PAUSE / INVENTORY MODALS ---
  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Top-Left Cluster: World Time, Weather, Compass, Vitality & Dog Companion Status */}
      <div className="fixed top-4 left-4 flex flex-col gap-2">
        <div className="bg-[#0e1a21d9] border border-[#dfc392]/22 rounded-lg px-3.5 py-2.5 shadow-md">
          <div className="flex items-baseline gap-3">
            <span className="font-mono-tabular text-lg font-semibold text-[#faf3e6] leading-none">
              {hud.timeLabel}
            </span>
            <span className="text-xs text-[#d9c8aa]">
              Day {hud.day} · {hud.period}
            </span>
          </div>
          <div className="flex items-center gap-3 mt-1.5 text-xs text-[#c7d5dc]">
            <span className="flex items-center gap-1 capitalize">
              <WeatherIcon weather={hud.weather} className="w-3.5 h-3.5 text-[#f2be6b]" />
              {hud.weather}
            </span>
            <span aria-hidden="true">·</span>
            <span className="flex items-center gap-1 font-mono-tabular">
              <Compass className="w-3.5 h-3.5 text-[#7ec9d1]" />
              {compassDirection(hud.playerHeadingDeg)}
            </span>
          </div>

          {/* Slim Energy & Calm bars */}
          <div className="grid grid-cols-2 gap-2.5 mt-2.5 pt-2 border-t border-white/10 min-w-[200px]">
            <div>
              <div className="flex justify-between text-[11px] text-[#cbbca3] mb-1">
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
              <div className="flex justify-between text-[11px] text-[#cbbca3] mb-1">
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
        <div className="bg-[#0e1a21cc] border border-[#dfc392]/18 rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs text-[#e8decb]">
          <Dog className="w-3.5 h-3.5 text-[#e6ad5e] shrink-0" />
          <span className="font-medium">Bodie</span>
          <span aria-hidden="true" className="opacity-50">·</span>
          <span className="text-[#c8d4da]">{formatDogActivity(hud.dogBehavior)}</span>
          <span className="font-mono-tabular text-[11px] text-[#a7b9c2] ml-auto">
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
            className="pointer-events-auto bg-[#162118d9] hover:bg-[#1e2d21e6] border border-[#e6ad5e]/35 rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs text-[#f6e6c8] transition-colors cursor-pointer max-w-[260px]"
          >
            <Radio className="w-3.5 h-3.5 text-[#f0ae53] shrink-0" />
            <span className="truncate font-medium">{hud.radio.currentStation.name}</span>
          </button>
        )}

        {/* Active PS5 DualSense Controller Badge */}
        {hud.gamepadConnected && (
          <div className="bg-[#0e1a21cc] border border-[#7ec9d1]/30 rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs text-[#d6edf0]">
            <Gamepad2 className="w-3.5 h-3.5 text-[#7ec9d1] shrink-0" />
            <span className="font-medium truncate">{hud.gamepadName || 'PS5 DualSense'}</span>
          </div>
        )}
      </div>

      {/* Top-Right Compact Square Utility Icon Buttons + Live Island Minimap */}
      <div className="fixed top-4 right-4 flex flex-col items-end gap-2.5 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Call dog Bodie [C]"
          title="Call Bodie [C]"
          onClick={(e) => {
            e.currentTarget.blur();
            api?.callDog();
          }}
          className="w-10 h-10 rounded-lg bg-[#0e1a21d9] hover:bg-[#192d38] border border-[#dfc392]/25 flex items-center justify-center text-[#f0e6d5] transition-colors cursor-pointer"
        >
          <Dog className="w-4 h-4" />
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
          className="w-10 h-10 rounded-lg bg-[#0e1a21d9] hover:bg-[#192d38] border border-[#dfc392]/25 flex items-center justify-center text-[#f2a852] transition-colors cursor-pointer"
        >
          <Flame className="w-4 h-4" />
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
          className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            hud.radioOpen || hud.radio.isPlaying
              ? 'bg-[#d98c3e] text-[#17110a] border-[#f4c686]'
              : 'bg-[#0e1a21d9] hover:bg-[#192d38] text-[#f0e6d5] border-[#dfc392]/25'
          }`}
        >
          <Radio className="w-4 h-4" />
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
          className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            hud.inventoryOpen
              ? 'bg-[#d98c3e] text-[#17110a] border-[#f4c686]'
              : 'bg-[#0e1a21d9] hover:bg-[#192d38] text-[#f0e6d5] border-[#dfc392]/25'
          }`}
        >
          <Backpack className="w-4 h-4" />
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
          className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            hud.birdEyeActive
              ? 'bg-[#d98c3e] text-[#17110a] border-[#f4c686]'
              : 'bg-[#0e1a21d9] hover:bg-[#192d38] text-[#7ec9d1] border-[#dfc392]/25'
          }`}
        >
          <Globe className="w-4 h-4" />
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
          className="w-10 h-10 rounded-lg bg-[#0e1a21d9] hover:bg-[#192d38] border border-[#dfc392]/25 flex items-center justify-center text-[#f0e6d5] transition-colors cursor-pointer"
        >
          {hud.muted ? <VolumeX className="w-4 h-4 text-[#e07a5f]" /> : <Volume2 className="w-4 h-4" />}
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
          className="w-10 h-10 rounded-lg bg-[#0e1a21d9] hover:bg-[#192d38] border border-[#dfc392]/25 flex items-center justify-center text-[#f0e6d5] transition-colors cursor-pointer"
        >
          <Pause className="w-4 h-4" />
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

          {/* Context Prompt right below crosshair */}
          {hud.prompt && (
            <div className="mt-4 bg-[#0d1920e6] border border-[#e4c288]/30 rounded-lg px-3.5 py-2 text-center shadow-lg">
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-[#faf3e6] whitespace-nowrap">
                <span className="font-mono-tabular px-1.5 py-0.5 rounded bg-[#d98c3e] text-[#17110a] font-bold text-[11px]">
                  {hud.gamepadConnected && hud.prompt.key === 'E'
                    ? '□'
                    : hud.gamepadConnected && hud.prompt.key === 'LMB'
                      ? 'R2'
                      : hud.prompt.key}
                </span>
                <span>{hud.prompt.label}</span>
              </div>
              {hud.prompt.sublabel && (
                <div className="text-[11px] text-[#c7d3d9] mt-0.5">{hud.prompt.sublabel}</div>
              )}
            </div>
          )}

          {/* Active Fishing Reel Meter or Hand-Roasting Gauge */}
          {(hud.fishingPhase === 'biting' || hud.fishingPhase === 'reeling') && (
            <div className="mt-3 bg-[#0d1920eb] border border-[#7ec9d1]/45 rounded-lg px-4 py-2.5 min-w-[210px]">
              <div className="flex justify-between text-xs font-semibold text-[#eaf8fa] mb-1.5">
                <span>{hud.fishingPhase === 'biting' ? 'Fish Bite! Click LMB' : 'Reeling In... Hold LMB'}</span>
                <span className="font-mono-tabular">{hud.fishingReelProgress}%</span>
              </div>
              <div className="h-2 rounded-full bg-black/50 overflow-hidden">
                <div
                  className="h-full bg-[#5ec8d4] transition-all duration-100"
                  style={{ width: `${Math.max(8, hud.fishingReelProgress)}%` }}
                />
              </div>
            </div>
          )}

          {hud.roastingProgress !== null && (
            <div className="mt-3 bg-[#0d1920eb] border border-[#f2a852]/45 rounded-lg px-4 py-2 min-w-[190px]">
              <div className="flex justify-between text-xs font-medium text-[#fae8cf] mb-1">
                <span>{hud.roastingProgress >= 100 ? 'Roasted! Click LMB' : 'Roasting Over Fire'}</span>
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

      {/* Subtle Toast Feedback Banner (top-center) */}
      {hud.toast && hud.phase === 'playing' && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 bg-[#0e1a21eb] border border-[#e4c288]/30 rounded-lg px-4 py-2 text-xs text-[#f6efe2] shadow-lg max-w-md text-center"
        >
          {hud.toast}
        </div>
      )}

      {/* Bird's-Eye Island Exploration Compact Control Guide */}
      {hud.phase === 'playing' && hud.birdEyeActive && !hud.inventoryOpen && !hud.radioOpen && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-auto">
          <div className="bg-[#0d181feb] border border-[#e4c288]/35 rounded-xl px-4 py-2.5 shadow-xl flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-[#f2e8d8]">
            <span className="font-semibold text-[#f0be74] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              Bird&apos;s-Eye View
            </span>
            <span className="text-[#c8d6dd]">Drag Rotate · Scroll Zoom · WASD Pan</span>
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
                Reset [R]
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
                First-Person [M]
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Calm Patio Relaxation Hint when seated on Front Patio Lounge Chair */}
      {hud.phase === 'playing' && !hud.inventoryOpen && !hud.radioOpen && !hud.birdEyeActive && hud.isSeatedOnPatio && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 bg-[#0e1a21d9] border border-[#e4c288]/25 rounded-lg px-4 py-1.5 text-xs text-[#f3e9d8] whitespace-nowrap">
          Ocean-View Patio Lounge · Press E to stand · Press R for Patio Radio · Press M for Bird&apos;s-Eye View
        </div>
      )}

      {/* Subtle Pointer-Lock Click Hint when unlocked & playing (cleanly separated above hotbar) */}
      {hud.phase === 'playing' &&
        !hud.pointerLocked &&
        !hud.inventoryOpen &&
        !hud.radioOpen &&
        !hud.isRidingScooter &&
        !hud.birdEyeActive &&
        !hud.isSeatedOnPatio &&
        !hud.gamepadConnected && (
          <div className="fixed bottom-28 left-1/2 -translate-x-1/2 text-xs text-[#efe5d4] hud-text-shadow whitespace-nowrap">
            Click view to look around · Press M for Bird&apos;s-Eye View · Press R for Patio Radio · Press I for Pouch
          </div>
        )}

      {/* Solar Mini Scooter Dashboard Strip when Riding */}
      {hud.phase === 'playing' && !hud.inventoryOpen && !hud.radioOpen && !hud.birdEyeActive && hud.isRidingScooter && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
          <div className="bg-[#0d181feb] border border-[#7ec9d1]/35 rounded-xl px-5 py-2.5 shadow-xl flex items-center gap-5">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono-tabular text-2xl font-bold text-[#faf3e6] leading-none">
                {hud.scooterSpeedKmh}
              </span>
              <span className="text-[11px] text-[#9eb8c2] uppercase tracking-wider">km/h</span>
            </div>

            <div className="h-7 w-px bg-white/12" />

            <div className="min-w-[148px]">
              <div className="flex items-center justify-between text-[11px] text-[#d6e4e8] mb-1">
                <span className="flex items-center gap-1">
                  {hud.scooterCharging ? (
                    <Sun className="w-3.5 h-3.5 text-[#f2be6b]" />
                  ) : (
                    <Zap className="w-3.5 h-3.5 text-[#66db93]" />
                  )}
                  <span>{hud.scooterCharging ? 'Solar Trickle' : 'Solar Charge'}</span>
                </span>
                <span className="font-mono-tabular font-semibold">{hud.scooterBattery}%</span>
              </div>
              <div className="h-2 rounded-full bg-black/50 overflow-hidden">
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

          <div className="text-xs text-[#f0e7d6] hud-text-shadow whitespace-nowrap">
            {hud.gamepadConnected
              ? 'R2 Accelerate · L2 Reverse · Left Stick Steer · Right Stick Look · ○ or □ Dismount'
              : 'W/S Drive · A/D Steer · Mouse Look · E Dismount'}
          </div>
        </div>
      )}

      {/* Unified Bottom Hotbar Strip (Compact, world-matched, pointer-events-auto) */}
      {hud.phase === 'playing' && !hud.inventoryOpen && !hud.radioOpen && !hud.isRidingScooter && !hud.birdEyeActive && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-auto">
          {equippedDef && (
            <div className="text-xs text-[#f5ecdc] hud-text-shadow flex items-center gap-2">
              <span className="font-semibold">{equippedDef.name}</span>
              <span aria-hidden="true" className="opacity-60">·</span>
              <span className="text-[#dcd0bb]">{equippedDef.roleClue}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 bg-[#0d181fe6] border border-[#dfc392]/25 rounded-xl p-1.5 shadow-xl">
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
                  className={`relative w-12 h-12 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#d98c3e]/28 border-2 border-[#e6a95c]'
                      : 'bg-[#16252e]/80 border border-white/10 hover:bg-[#1e313d]'
                  }`}
                >
                  <span className="absolute top-0.5 left-1.5 text-[10px] font-mono-tabular text-[#c6b79f]">
                    {idx + 1}
                  </span>
                  {slot && <ItemSvgIcon id={slot.id} className="w-6 h-6" />}
                  {slot && slot.count > 1 && (
                    <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-tabular font-semibold text-[#faf3e6]">
                      {slot.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* --- 3. INVENTORY, STORAGE & CRAFTING MODAL ([I]) --- */}
      {hud.phase === 'playing' && hud.inventoryOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Island Pouch and Crafting"
          className="fixed inset-0 bg-[#081116b8] flex items-center justify-center p-4 pointer-events-auto"
        >
          <div className="w-full max-w-3xl max-h-[82vh] bg-[#101e26] border border-[#e4c288]/30 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#faf3e6]">
                  Island Pouch &amp; Craft Bench
                </h2>
                <p className="text-xs text-[#b9c7cf] mt-0.5">
                  Fish caught: {hud.fishCaughtCount} · Campfires lit: {hud.campfiresLitCount} · Click food to eat or tools to equip
                </p>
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
          <div className="w-full max-w-md bg-[#101e26] border border-[#e4c288]/30 rounded-xl p-6 shadow-2xl">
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
