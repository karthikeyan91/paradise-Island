import { BookOpen, Fish, RefreshCw, Sparkles, Trophy, Waves } from 'lucide-react';
import {
  FISHING_BAITS,
  FISHING_RODS,
  FISHING_ZONE_LABELS,
  FISH_SPECIES,
  type FishRarity,
} from '../game/fishingCatalog';
import type { IslandEngineApi } from '../game/IslandEngine';
import type { HudSnapshot } from '../game/types';

interface FishingHudProps {
  hud: HudSnapshot;
  api: IslandEngineApi | null;
  isMobileUi: boolean;
}

const RARITY_STYLES: Record<
  FishRarity,
  { label: string; bg: string; text: string; border: string }
> = {
  common: {
    label: 'Common',
    bg: 'bg-[#1c323d]',
    text: 'text-[#cce0e8]',
    border: 'border-[#7ba5b5]/40',
  },
  uncommon: {
    label: 'Uncommon',
    bg: 'bg-[#183831]',
    text: 'text-[#8ce5c5]',
    border: 'border-[#52c9a0]/45',
  },
  rare: {
    label: 'Rare',
    bg: 'bg-[#1b2d47]',
    text: 'text-[#90c7ff]',
    border: 'border-[#5ca2f2]/50',
  },
  legendary: {
    label: 'Legendary',
    bg: 'bg-[#3b2c15]',
    text: 'text-[#ffd87a]',
    border: 'border-[#f0bd4f]/65',
  },
};

export function FishingHud({ hud, api, isMobileUi }: FishingHudProps) {
  if (hud.phase !== 'playing' || hud.inventoryOpen || hud.radioOpen) {
    return null;
  }

  const equippedSlot = hud.hotbar[hud.equippedSlot];
  const holdingRod = equippedSlot?.id === 'fishing_rod';
  const isActivelyFishing = hud.fishingPhase !== 'idle';
  const rod = FISHING_RODS[hud.equippedRodId];
  const bait = FISHING_BAITS[hud.selectedBaitId];
  const baitCount = hud.fishingJournal.baitCounts[hud.selectedBaitId] ?? 0;
  const rodDurability = hud.fishingJournal.rodDurability[hud.equippedRodId] ?? rod.durability;
  const durabilityPct = Math.max(0, Math.min(100, Math.round((rodDurability / Math.max(1, rod.durability)) * 100)));
  const zoneLabel = FISHING_ZONE_LABELS[hud.fishingZone];

  const tensionPct = Math.round(Math.max(0, Math.min(1, hud.fishingLineTension)) * 100);
  const castPct = Math.round(Math.max(0, Math.min(1, hud.fishingCastPower)) * 100);

  const pending = hud.fishingPendingCatch;
  const pendingSpecies = pending ? FISH_SPECIES[pending.speciesId] : null;
  const pendingRarity = pending ? RARITY_STYLES[pending.rarity] : null;

  const showTackleStrip =
    (holdingRod || isActivelyFishing) &&
    hud.fishingPhase !== 'caught' &&
    !hud.birdEyeActive;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* 1. Discreet Equipped Fishing Rod & Tackle Box Strip (Bottom-Left on Desktop, Slim Top-Center on Mobile) */}
      {showTackleStrip && (
        <div
          data-testid="fishing-tackle-hud"
          className="fixed bottom-4 left-4 hidden sm:flex flex-col gap-1.5 pointer-events-auto max-w-[276px]"
        >
          <div className="bg-[#0d1920e6] border border-[#dfc392]/28 rounded-xl px-3.5 py-2.5 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: rod.accentHex }}
                />
                <span className="text-xs font-semibold text-[#faf3e6] truncate">
                  {rod.shortName}
                </span>
              </div>
              <span className="font-mono-tabular text-[10px] text-[#9eb6c2] shrink-0">
                {durabilityPct}% Cond
              </span>
            </div>

            <div className="text-[10px] text-[#a7bec9] mt-0.5 truncate">
              {rod.lineLabel} · {rod.bobberLabel}
            </div>

            <div className="flex items-center gap-1.5 mt-2 pt-2 border-t border-white/10">
              <button
                type="button"
                tabIndex={-1}
                data-testid="fishing-cycle-bait-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  api?.cycleFishingBait();
                }}
                className="flex-1 px-2 py-1 rounded-md bg-[#162933] hover:bg-[#1f3946] border border-white/10 text-left flex items-center justify-between gap-1.5 cursor-pointer transition-colors"
                title="Cycle bait or lure [B]"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: bait.accentHex }}
                  />
                  <span className="text-[11px] font-medium text-[#eef4f6] truncate">
                    {bait.shortName}
                  </span>
                </span>
                <span className="font-mono-tabular text-[10px] text-[#e4c288] shrink-0">
                  {bait.consumable ? `x${baitCount}` : 'Lure'}
                </span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="fishing-open-journal-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  api?.openFishingJournal();
                }}
                className="px-2 py-1 rounded-md bg-[#172c36] hover:bg-[#23404e] border border-[#e4c288]/28 text-[11px] font-medium text-[#f2dfb9] flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                title="Open Fishing Journal & Tackle Box [J]"
              >
                <BookOpen className="w-3 h-3" />
                <span>[J]</span>
              </button>
            </div>

            <div className="flex items-center justify-between text-[10px] text-[#9eb6c2] mt-1.5">
              <span>[B] Bait · Hold LMB Cast</span>
              <span className="text-[#7ec9d1] font-medium truncate ml-2">{zoneLabel}</span>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Compact Tackle Pill (top-center below corner bars, never colliding with thumbstick) */}
      {showTackleStrip && isMobileUi && (
        <div className="fixed top-[168px] left-2.5 sm:hidden flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              api?.cycleFishingBait();
            }}
            className="bg-[#0d1920e6] border border-[#dfc392]/30 rounded-lg px-2.5 py-1 text-[11px] text-[#f5efe4] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3 text-[#7ec9d1]" />
            <span>{bait.shortName}</span>
            <span className="font-mono-tabular text-[#e4c288]">
              {bait.consumable ? `x${baitCount}` : 'Lure'}
            </span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              api?.openFishingJournal();
            }}
            className="bg-[#0d1920e6] border border-[#dfc392]/30 rounded-lg px-2 py-1 text-[11px] text-[#f0d8ab] flex items-center gap-1 cursor-pointer"
          >
            <BookOpen className="w-3 h-3" />
            <span>Log</span>
          </button>
        </div>
      )}

      {/* 2. Cast Power Charge Bar (Charging Cast) */}
      {hud.fishingPhase === 'charging' && !hud.birdEyeActive && (
        <div
          data-testid="fishing-cast-meter"
          className="fixed left-1/2 top-[56%] -translate-x-1/2 bg-[#0d1920eb] border border-[#7ec9d1]/45 rounded-xl px-4 py-2.5 min-w-[238px] shadow-xl"
        >
          <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
            <span className={hud.fishingCastValid ? 'text-[#dff6f8]' : 'text-[#f6b199]'}>
              {hud.fishingCastValid ? 'Release to Cast' : 'Aim at Open Water'}
            </span>
            <span className="font-mono-tabular text-[#e6c58b]">{castPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-black/55 overflow-hidden">
            <div
              className={`h-full transition-all duration-75 ${
                hud.fishingCastValid ? 'bg-[#5ec8d4]' : 'bg-[#d97459]'
              }`}
              style={{ width: `${Math.max(6, castPct)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-[#a9c1cc] mt-1.5">
            <span>{zoneLabel}</span>
            <span>{rod.shortName}</span>
          </div>
        </div>
      )}

      {/* 3. Peaceful Waiting Cue (Bobber Floating on Water) */}
      {hud.fishingPhase === 'waiting' && (
        <div
          data-testid="fishing-waiting-cue"
          className={`fixed left-1/2 -translate-x-1/2 bg-[#0d1920de] border border-[#7ec9d1]/30 rounded-full px-4 py-1.5 text-xs text-[#e3f2f5] shadow-lg flex items-center gap-2 whitespace-nowrap ${
            hud.birdEyeActive ? 'top-[72px] sm:top-[64px]' : 'bottom-[104px] sm:bottom-[112px]'
          }`}
        >
          <Waves className="w-3.5 h-3.5 text-[#5ec8d4] shrink-0" />
          <span>Waiting for a bite · {zoneLabel}</span>
          {!isMobileUi && <span className="text-[#9cb4bf] hidden sm:inline">· RMB reel in</span>}
        </div>
      )}

      {/* 4. Bite Alert Banner ("Fish on the line!") */}
      {hud.fishingPhase === 'biting' && (
        <div
          data-testid="fishing-bite-banner"
          className={`fixed left-1/2 -translate-x-1/2 bg-[#16252cf0] border-2 border-[#f2be6b] rounded-xl px-5 py-2.5 shadow-2xl text-center ${
            hud.birdEyeActive ? 'top-[72px] sm:top-[64px]' : 'top-[56%]'
          }`}
        >
          <div className="flex items-center justify-center gap-2 text-sm font-bold text-[#ffdf99]">
            <Fish className="w-4 h-4 text-[#f2be6b]" />
            <span>Fish on the line!</span>
          </div>
          <div className="text-[11px] text-[#e7f3f7] mt-0.5">
            {isMobileUi
              ? 'Tap HOOK now!'
              : hud.gamepadConnected
                ? 'Press R2 to set the hook!'
                : 'Click LMB now to hook and reel!'}
          </div>
        </div>
      )}

      {/* 5. Tension-Based Reeling Instrument */}
      {hud.fishingPhase === 'reeling' && (
        <div
          data-testid="fishing-reel-meter"
          className={`fixed left-1/2 -translate-x-1/2 bg-[#0d1920ef] border rounded-xl px-4 py-3 min-w-[264px] sm:min-w-[308px] shadow-2xl ${
            tensionPct >= 80
              ? 'border-[#e86a58]'
              : tensionPct >= 62
                ? 'border-[#f0b44c]'
                : 'border-[#7ec9d1]/50'
          }`}
          style={{ top: hud.birdEyeActive ? '72px' : '58%' }}
        >
          <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
            <span
              className={
                hud.fishingFishBehavior === 'darting'
                  ? 'text-[#f8b37c]'
                  : hud.fishingFishBehavior === 'resting'
                    ? 'text-[#7be3b3]'
                    : 'text-[#d8f3f7]'
              }
            >
              {hud.fishingFishBehavior === 'darting'
                ? 'Fish surging — ease off!'
                : hud.fishingFishBehavior === 'resting'
                  ? 'Fish resting — reel in!'
                  : 'Steady pull — reel smoothly'}
            </span>
            <span className="font-mono-tabular text-[#faf3e6]">{hud.fishingReelProgress}%</span>
          </div>

          {/* Reel Progress Bar */}
          <div className="h-2 rounded-full bg-black/55 overflow-hidden mb-2.5">
            <div
              className="h-full bg-[#5ec8d4] transition-all duration-75"
              style={{ width: `${Math.max(4, hud.fishingReelProgress)}%` }}
            />
          </div>

          {/* Line Tension Bar */}
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-[#c5d6de]">Line Tension</span>
            <span
              className={`font-mono-tabular font-semibold ${
                tensionPct >= 80
                  ? 'text-[#f27868]'
                  : tensionPct >= 62
                    ? 'text-[#f3bd63]'
                    : 'text-[#7fe0b2]'
              }`}
            >
              {tensionPct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-black/55 overflow-hidden">
            <div
              className={`h-full transition-all duration-75 ${
                tensionPct >= 80
                  ? 'bg-[#e65e4c]'
                  : tensionPct >= 62
                    ? 'bg-[#eda942]'
                    : 'bg-[#54cf96]'
              }`}
              style={{ width: `${Math.max(3, tensionPct)}%` }}
            />
          </div>

          <div className="text-[10px] text-[#9eb6c2] mt-1.5 text-center">
            {isMobileUi
              ? 'Hold REEL · Release briefly if tension turns red'
              : hud.gamepadConnected
                ? 'Hold R2 to reel · Release briefly when tension peaks'
                : 'Hold LMB to reel · Release briefly when tension peaks'}
          </div>
        </div>
      )}

      {/* 6. Caught Fish Showcase Card (Anchored Bottom-Right so 3D Fish in Center is Completely Unobstructed!) */}
      {hud.fishingPhase === 'caught' && pending && pendingSpecies && pendingRarity && (
        <div
          data-testid="fishing-catch-card"
          className="fixed bottom-4 right-3 left-3 sm:left-auto sm:bottom-8 sm:right-8 sm:w-[352px] bg-[#0e1b22f2] border border-[#e4c288]/45 rounded-2xl p-4 sm:p-5 shadow-2xl pointer-events-auto"
        >
          {/* Rarity + Discovery Badges */}
          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider border ${pendingRarity.bg} ${pendingRarity.text} ${pendingRarity.border}`}
            >
              {pendingRarity.label}
            </span>
            {pending.isNewSpecies && (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-[#d98c3e] text-[#17110a] flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                New Discovery
              </span>
            )}
            {pending.isTrophy && (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-[#3f3016] text-[#ffd97d] border border-[#f0bd4f]/55 flex items-center gap-1">
                <Trophy className="w-3 h-3" />
                Trophy Size
              </span>
            )}
            {!pending.isNewSpecies && (pending.isNewRecordLength || pending.isNewRecordWeight) && (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-[#1a3a35] text-[#8be8c7] border border-[#52c9a0]/45">
                Personal Best
              </span>
            )}
          </div>

          <h3 className="font-display text-xl sm:text-2xl font-bold text-[#faf3e6] leading-tight">
            {pending.name}
          </h3>
          <div className="text-[11px] italic text-[#9eb6c2] mt-0.5">
            {pendingSpecies.scientificName} · {FISHING_ZONE_LABELS[pending.zone]}
          </div>

          {/* Length & Weight Readout */}
          <div className="grid grid-cols-2 gap-2.5 my-3.5">
            <div className="bg-[#152630] border border-white/8 rounded-xl px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-[#9db4c0]">Length</div>
              <div className="font-mono-tabular text-lg font-bold text-[#faf3e6] mt-0.5">
                {pending.lengthCm.toFixed(1)} <span className="text-xs font-normal text-[#c2d3dc]">cm</span>
              </div>
            </div>
            <div className="bg-[#152630] border border-white/8 rounded-xl px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-[#9db4c0]">Weight</div>
              <div className="font-mono-tabular text-lg font-bold text-[#faf3e6] mt-0.5">
                {pending.weightKg.toFixed(2)} <span className="text-xs font-normal text-[#c2d3dc]">kg</span>
              </div>
            </div>
          </div>

          <p className="text-xs text-[#c5d6de] leading-relaxed mb-4">
            {pendingSpecies.flavorText}
          </p>

          {/* Keep vs Release Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="catch-keep-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                api?.resolvePendingCatch('keep');
              }}
              className="py-2.5 px-3 rounded-xl bg-[#d98c3e] hover:bg-[#e59b4c] active:scale-[0.99] text-[#17110a] font-semibold text-xs flex flex-col items-center justify-center cursor-pointer transition-all shadow-md"
            >
              <span>Keep Fish {!isMobileUi && '[E]'}</span>
              <span className="text-[10px] font-medium opacity-80">Cook at campfire</span>
            </button>
            <button
              type="button"
              data-testid="catch-release-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                api?.resolvePendingCatch('release');
              }}
              className="py-2.5 px-3 rounded-xl bg-[#16303a] hover:bg-[#1e4250] active:scale-[0.99] border border-[#6cc4cf]/45 text-[#e6f7f9] font-semibold text-xs flex flex-col items-center justify-center cursor-pointer transition-all"
            >
              <span>Release {!isMobileUi && '[X]'}</span>
              <span className="text-[10px] font-normal text-[#9ad3dc]">Return to water</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
