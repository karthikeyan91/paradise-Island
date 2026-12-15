import { Award, Check, Lock, RefreshCw, Sparkles, Trophy } from 'lucide-react';
import {
  FISHING_ACHIEVEMENTS,
  FISHING_BAIT_ORDER,
  FISHING_BAITS,
  FISHING_ROD_ORDER,
  FISHING_RODS,
  FISH_SPECIES,
  FISH_SPECIES_ORDER,
  getDiscoveredSpeciesCount,
  getJournalCompletionPercent,
  type FishRarity,
  type FishSpeciesId,
} from '../game/fishingCatalog';
import type { IslandEngineApi } from '../game/IslandEngine';
import type { HudSnapshot } from '../game/types';

interface FishingJournalModalProps {
  hud: HudSnapshot;
  api: IslandEngineApi | null;
}

const RARITY_BADGE: Record<FishRarity, string> = {
  common: 'bg-[#1c323d] text-[#cce0e8] border-[#7ba5b5]/40',
  uncommon: 'bg-[#183831] text-[#8ce5c5] border-[#52c9a0]/45',
  rare: 'bg-[#1b2d47] text-[#90c7ff] border-[#5ca2f2]/50',
  legendary: 'bg-[#3b2c15] text-[#ffd87a] border-[#f0bd4f]/65',
};

function FishSpeciesSvg({
  speciesId,
  discovered,
}: {
  speciesId: FishSpeciesId;
  discovered: boolean;
}) {
  const sp = FISH_SPECIES[speciesId];
  const bodyColor = discovered ? sp.primaryHex : '#1b2e37';
  const bellyColor = discovered ? sp.secondaryHex : '#14232a';
  const accentColor = discovered ? sp.accentHex : '#233a45';

  if (speciesId === 'spotted_stingray') {
    return (
      <svg viewBox="0 0 80 48" className="w-16 h-10 shrink-0" aria-hidden="true">
        <path
          d="M12 24 L36 6 L56 24 L36 42 Z"
          fill={bodyColor}
          stroke={accentColor}
          strokeWidth="1.5"
        />
        <path d="M54 24 Q67 24 76 20" stroke={bodyColor} strokeWidth="2.4" fill="none" strokeLinecap="round" />
        {discovered && (
          <>
            <circle cx="30" cy="18" r="1.8" fill={bellyColor} />
            <circle cx="38" cy="15" r="1.6" fill={bellyColor} />
            <circle cx="42" cy="24" r="1.8" fill={bellyColor} />
            <circle cx="35" cy="31" r="1.7" fill={bellyColor} />
            <circle cx="25" cy="25" r="1.5" fill={bellyColor} />
            <circle cx="20" cy="21" r="1.3" fill="#0b1318" />
          </>
        )}
      </svg>
    );
  }

  if (speciesId === 'moray_eel') {
    return (
      <svg viewBox="0 0 80 48" className="w-16 h-10 shrink-0" aria-hidden="true">
        <path
          d="M10 26 C20 14, 34 34, 48 22 C58 14, 66 26, 74 22"
          stroke={bodyColor}
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M14 23 C24 12, 36 28, 49 18 C59 11, 66 21, 72 19"
          stroke={bellyColor}
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
          opacity={discovered ? 0.85 : 0.35}
        />
        {discovered && <circle cx="13" cy="24" r="1.6" fill="#ffd966" />}
      </svg>
    );
  }

  if (speciesId === 'reef_lionfish') {
    return (
      <svg viewBox="0 0 80 48" className="w-16 h-10 shrink-0" aria-hidden="true">
        <path d="M24 18 L18 5 M30 16 L28 4 M36 16 L40 4 M42 18 L51 6 M32 30 L26 42 M40 30 L46 42" stroke={accentColor} strokeWidth="2.2" strokeLinecap="round" />
        <ellipse cx="34" cy="24" rx="18" ry="11" fill={bodyColor} />
        <polygon points="50,24 66,14 63,24 66,34" fill={bellyColor} opacity={discovered ? 0.9 : 0.4} />
        {discovered && (
          <>
            <path d="M27 14 L27 34 M34 13 L34 35 M41 15 L41 33" stroke={bellyColor} strokeWidth="2.3" />
            <circle cx="22" cy="22" r="1.8" fill="#10181f" />
          </>
        )}
      </svg>
    );
  }

  const elongated = speciesId === 'barracuda' || speciesId === 'sardine' || speciesId === 'mackerel';
  const rx = elongated ? 24 : 19;
  const ry = elongated ? 7.5 : 11.5;

  return (
    <svg viewBox="0 0 80 48" className="w-16 h-10 shrink-0" aria-hidden="true">
      {/* Dorsal & ventral fins */}
      <path
        d={`M26 ${24 - ry + 1} Q37 ${12 - (elongated ? 0 : 4)} 47 ${24 - ry + 2} Z`}
        fill={accentColor}
      />
      <path
        d={`M32 ${24 + ry - 1} Q40 ${38} 46 ${24 + ry - 2} Z`}
        fill={accentColor}
      />
      {/* Tail fin */}
      <polygon
        points={`${34 + rx - 2},24 ${34 + rx + 15},${24 - ry} ${34 + rx + 10},24 ${34 + rx + 15},${24 + ry}`}
        fill={accentColor}
      />
      {/* Sculpted body */}
      <ellipse cx="34" cy="24" rx={rx} ry={ry} fill={bodyColor} />
      {/* Lower belly sheen */}
      <path
        d={`M${34 - rx + 4} 25 Q34 ${24 + ry + 2} ${34 + rx - 4} 25 Q34 ${24 + ry - 4} ${34 - rx + 4} 25 Z`}
        fill={bellyColor}
        opacity={discovered ? 0.78 : 0.3}
      />
      {discovered && (speciesId === 'clownfish' || speciesId === 'butterflyfish') && (
        <path
          d="M28 14 L28 34 M40 14 L40 34"
          stroke={bellyColor}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      )}
      {discovered && <circle cx={34 - rx + 7} cy={22} r="1.9" fill="#0f171d" />}
    </svg>
  );
}

export function FishingJournalModal({ hud, api }: FishingJournalModalProps) {
  const journal = hud.fishingJournal;
  const discoveredCount = getDiscoveredSpeciesCount(journal);
  const completionPct = getJournalCompletionPercent(journal);

  return (
    <div data-testid="fishing-journal-panel" className="p-5 sm:p-6 overflow-y-auto island-scroll space-y-6">
      {/* 1. Top Angler Stats & Journal Completion Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#152630] border border-[#e4c288]/22 rounded-xl p-3">
          <div className="flex items-center justify-between text-[11px] text-[#b4c8d2]">
            <span>Species Log</span>
            <span className="font-mono-tabular font-semibold text-[#f3ce85]">{completionPct}%</span>
          </div>
          <div className="font-mono-tabular text-xl font-bold text-[#faf3e6] mt-0.5">
            {discoveredCount} <span className="text-xs font-normal text-[#9eb6c2]">/ {FISH_SPECIES_ORDER.length}</span>
          </div>
          <div className="h-1.5 rounded-full bg-black/45 overflow-hidden mt-2">
            <div
              className="h-full bg-[#e39b48] transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>

        <div className="bg-[#152630] border border-white/8 rounded-xl p-3">
          <div className="text-[11px] text-[#b4c8d2]">Total Caught</div>
          <div className="font-mono-tabular text-xl font-bold text-[#faf3e6] mt-0.5">
            {journal.totalCaught}
          </div>
          <div className="text-[11px] text-[#7ec9d1] mt-1">
            {journal.totalReleased} released gently
          </div>
        </div>

        <div className="bg-[#152630] border border-white/8 rounded-xl p-3">
          <div className="text-[11px] text-[#b4c8d2]">Longest Catch</div>
          <div className="font-mono-tabular text-xl font-bold text-[#faf3e6] mt-0.5">
            {journal.largestFishLengthCm > 0 ? `${journal.largestFishLengthCm.toFixed(1)} cm` : '—'}
          </div>
          <div className="text-[11px] text-[#cbbca3] truncate mt-1">
            {journal.largestFishName ?? 'No record yet'}
          </div>
        </div>

        <div className="bg-[#152630] border border-white/8 rounded-xl p-3">
          <div className="text-[11px] text-[#b4c8d2]">Heaviest Catch</div>
          <div className="font-mono-tabular text-xl font-bold text-[#faf3e6] mt-0.5">
            {journal.heaviestFishWeightKg > 0 ? `${journal.heaviestFishWeightKg.toFixed(2)} kg` : '—'}
          </div>
          <div className="text-[11px] text-[#cbbca3] truncate mt-1">
            {journal.heaviestFishName ?? 'No record yet'}
          </div>
        </div>
      </div>

      {/* 2. Fishing Rods & Tackle Box Equipment */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#e6cca0]">Fishing Rods &amp; Tackle Box</h3>
            <p className="text-xs text-[#9fb5c0]">
              Unlock stronger rods by catching fish and discovering new species around all three islands.
            </p>
          </div>
          <button
            type="button"
            data-testid="journal-restock-bait-btn"
            onClick={() => api?.restockBait()}
            className="px-3 py-1.5 rounded-lg bg-[#19303b] hover:bg-[#234352] border border-[#7ec9d1]/35 text-xs font-medium text-[#d8f3f6] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#7ec9d1]" />
            <span>Gather Natural Bait</span>
          </button>
        </div>

        {/* 4 Rods Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {FISHING_ROD_ORDER.map((rid) => {
            const rod = FISHING_RODS[rid];
            const unlocked = journal.unlockedRodIds.includes(rid);
            const equipped = journal.equippedRodId === rid;
            const dur = journal.rodDurability[rid] ?? rod.durability;
            return (
              <div
                key={rid}
                data-testid={`rod-card-${rid}`}
                className={`rounded-xl p-3.5 border transition-colors ${
                  equipped
                    ? 'bg-[#1a3038] border-[#e4c288]/65'
                    : unlocked
                      ? 'bg-[#14242d] border-white/10'
                      : 'bg-[#101c23] border-white/6 opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: rod.accentHex }}
                      />
                      <span className="text-sm font-semibold text-[#faf3e6] truncate">
                        {rod.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#a7bcc6] mt-0.5">
                      {rod.hookLabel} · {rod.lineLabel}
                    </div>
                  </div>
                  {equipped ? (
                    <span className="px-2.5 py-1 rounded-md bg-[#d98c3e] text-[#17110a] text-[11px] font-semibold flex items-center gap-1 shrink-0">
                      <Check className="w-3 h-3" />
                      Equipped
                    </span>
                  ) : unlocked ? (
                    <button
                      type="button"
                      onClick={() => api?.equipFishingRod(rid)}
                      className="px-2.5 py-1 rounded-md bg-[#203845] hover:bg-[#2c4c5d] text-[#f5efe4] text-[11px] font-semibold cursor-pointer shrink-0 transition-colors"
                    >
                      Equip
                    </button>
                  ) : (
                    <span className="px-2 py-1 rounded-md bg-white/6 text-[#9ab0bc] text-[10px] font-medium flex items-center gap-1 shrink-0">
                      <Lock className="w-3 h-3" />
                      Locked
                    </span>
                  )}
                </div>

                {/* Stats Bars */}
                <div className="grid grid-cols-3 gap-2 mt-3 text-[10px]">
                  <div>
                    <div className="flex justify-between text-[#a6bcc6] mb-0.5">
                      <span>Cast</span>
                      <span className="font-mono-tabular">{rod.maxCastDist}m</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/45 overflow-hidden">
                      <div
                        className="h-full bg-[#5ec8d4]"
                        style={{ width: `${Math.min(100, Math.round((rod.maxCastDist / 38) * 100))}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[#a6bcc6] mb-0.5">
                      <span>Strength</span>
                      <span className="font-mono-tabular">{rod.maxFishWeightKg}kg</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/45 overflow-hidden">
                      <div
                        className="h-full bg-[#e39b48]"
                        style={{ width: `${Math.min(100, Math.round((rod.lineStrength / 2.4) * 100))}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[#a6bcc6] mb-0.5">
                      <span>Reel</span>
                      <span className="font-mono-tabular">{Math.round(rod.reelSpeed * 100)}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/45 overflow-hidden">
                      <div
                        className="h-full bg-[#68d4a2]"
                        style={{ width: `${Math.min(100, Math.round((rod.reelSpeed / 1.8) * 100))}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-[#8fa7b3] mt-2 pt-1.5 border-t border-white/6">
                  <span>{unlocked ? `${rod.bobberLabel} · ${rod.sinkerLabel}` : `Unlock: ${rod.unlockRequirementText}`}</span>
                  {unlocked && (
                    <span className="font-mono-tabular text-[#c6d6de]">
                      Dur {dur}/{rod.durability}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 6 Baits & Lures Selector */}
        <div>
          <div className="text-xs font-medium text-[#d8c6a6] mb-2">Bait &amp; Lure Tackle Box</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {FISHING_BAIT_ORDER.map((bid) => {
              const b = FISHING_BAITS[bid];
              const count = journal.baitCounts[bid] ?? 0;
              const selected = journal.selectedBaitId === bid;
              const empty = b.consumable && count <= 0;
              return (
                <button
                  key={bid}
                  type="button"
                  disabled={empty}
                  data-testid={`bait-btn-${bid}`}
                  onClick={() => api?.selectFishingBait(bid)}
                  className={`p-2.5 rounded-lg border text-left transition-colors ${
                    selected
                      ? 'bg-[#1d343d] border-[#7ec9d1] text-[#faf3e6]'
                      : empty
                        ? 'bg-[#101c22] border-white/5 text-[#6f8590] cursor-not-allowed'
                        : 'bg-[#15252e] hover:bg-[#1c323e] border-white/10 text-[#e7e0d3] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: b.accentHex }}
                      />
                      <span className="text-xs font-semibold truncate">{b.shortName}</span>
                    </span>
                    <span className="font-mono-tabular text-[10px] text-[#e5be7e] shrink-0">
                      {b.consumable ? `x${count}` : 'Lure'}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#9eb5c0] mt-1 line-clamp-2 leading-snug">
                    {b.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. 12-Species Island Fish Collection Grid */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-sm font-semibold text-[#e6cca0]">Island Fish Species ({discoveredCount}/12)</h3>
          <span className="text-[11px] text-[#9ab0bc]">Silhouettes show undiscovered waters</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {FISH_SPECIES_ORDER.map((sid) => {
            const sp = FISH_SPECIES[sid];
            const rec = journal.records[sid];
            const discovered = Boolean(rec?.discovered);
            return (
              <div
                key={sid}
                data-testid={`species-card-${sid}`}
                className={`rounded-xl p-3 border flex flex-col justify-between gap-2 ${
                  discovered
                    ? 'bg-[#152630] border-white/12'
                    : 'bg-[#101b22] border-white/6'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <FishSpeciesSvg speciesId={sid} discovered={discovered} />
                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider border ${RARITY_BADGE[sp.rarity]}`}
                    >
                      {sp.rarity}
                    </span>
                    {discovered && rec.trophyCount > 0 && (
                      <span className="text-[10px] text-[#ffd87a] flex items-center gap-0.5">
                        <Trophy className="w-3 h-3" />
                        {rec.trophyCount}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-sm font-semibold text-[#faf3e6] leading-tight">
                    {discovered ? sp.name : 'Undiscovered Species'}
                  </div>
                  <div className="text-[10px] text-[#9eb5c0] mt-0.5">
                    {discovered ? sp.scientificName : sp.habitatNote}
                  </div>
                </div>

                {discovered ? (
                  <div className="pt-2 border-t border-white/8 flex items-center justify-between text-[10px] text-[#c7d7df]">
                    <span className="font-mono-tabular">
                      Best: {rec.bestLengthCm.toFixed(1)}cm · {rec.bestWeightKg.toFixed(2)}kg
                    </span>
                    <span className="font-mono-tabular text-[#e4c288]">x{rec.caughtCount}</span>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-white/6 flex items-center justify-between text-[10px] text-[#7c94a0]">
                    <span>Preferred: {sp.preferredPeriods.slice(0, 2).join(' / ')}</span>
                    <Sparkles className="w-3 h-3 opacity-45" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Angler Milestones / Achievements */}
      <div>
        <h3 className="text-sm font-semibold text-[#e6cca0] mb-2">Angler Milestones</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {FISHING_ACHIEVEMENTS.map((ach) => {
            const earned = journal.achievements.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`rounded-lg px-3 py-2 border flex items-start gap-2 ${
                  earned
                    ? 'bg-[#1a2f29] border-[#59c99e]/45'
                    : 'bg-[#101c22] border-white/6 opacity-65'
                }`}
              >
                <Award
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    earned ? 'text-[#f2c461]' : 'text-[#6c828d]'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#f5efe4] truncate">{ach.title}</div>
                  <div className="text-[10px] text-[#a7bcc6] leading-snug">{ach.description}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
