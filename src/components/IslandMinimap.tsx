import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { getAnimalFarmBounds, getVeggieFarmBounds } from '../game/farmLayout';
import {
  ALL_ISLAND_IDS,
  ISLANDS_META,
  type IslandId,
} from '../game/islandsConfig';
import {
  getIslandZoneName,
  getRadarBoundsForIsland,
  getRadarNorthPosition,
  mapNormToWorldInBounds,
  projectWorldToRadarInBounds,
  unwrapAngleDeg,
  worldToMapNormInBounds,
  type MapBoundsRect,
} from '../game/mapMath';
import {
  ALL_FRESHWATER_SPOTS,
  HOUSE_CENTER,
  MOUNTAIN_CENTER,
  WATER_LEVEL,
  groundHeightAt,
  trailFactorAt,
} from '../game/terrainMath';
import type { HudSnapshot } from '../game/types';

interface IslandMinimapProps {
  hud: HudSnapshot;
}

/**
 * Renders the true sculpted topography for whichever island (or open three-island ocean)
 * the player is currently exploring onto the radar canvas. Re-bakes only when `islandId` changes.
 */
function drawIslandTerrainBase(canvas: HTMLCanvasElement, islandId: IslandId, bounds: MapBoundsRect) {
  const size = 280;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const img = ctx.createImageData(size, size);
  const data = img.data;

  const setPixel = (idx: number, r: number, g: number, b: number) => {
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = 255;
  };

  for (let py = 0; py < size; py++) {
    const v = py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1);
      const { x, z } = mapNormToWorldInBounds(u, v, bounds);
      const h = groundHeightAt(x, z);
      const idx = (py * size + px) * 4;

      let inFreshwater = false;
      for (const spot of ALL_FRESHWATER_SPOTS) {
        if (Math.hypot(x - spot.x, z - spot.z) <= spot.radius + 0.5) {
          inFreshwater = true;
          break;
        }
      }
      if (inFreshwater) {
        setPixel(idx, 62, 162, 184);
        continue;
      }

      if (h <= WATER_LEVEL) {
        const depth = Math.min(1, Math.max(0, -h / 3.8));
        const r = Math.round(32 - depth * 18);
        const g = Math.round(112 - depth * 64);
        const b = Math.round(134 - depth * 62);
        if (h > -0.22) {
          setPixel(idx, 122, 184, 192);
        } else {
          setPixel(idx, r, g, b);
        }
        continue;
      }

      const hDx = groundHeightAt(x + 1.5, z) - h;
      const hDz = groundHeightAt(x, z + 1.5) - h;
      const shade = Math.max(0.74, Math.min(1.22, 1.0 - hDx * 0.22 - hDz * 0.22));

      // Color each island by its signature biome palette!
      const isGrassland = x > 140;
      const isRainforest = x < -140;

      let r = 212;
      let g = 192;
      let b = 148;

      const isHomeMeadow = !isGrassland && !isRainforest && z > -38 && z < 10 && Math.abs(x) < 25 && h > 1.35;
      if (!isHomeMeadow && h < 1.95) {
        const t = h / 1.95;
        r = 188 + t * 28;
        g = 166 + t * 28;
        b = 124 + t * 22;
      } else if (isGrassland) {
        // Golden savannah hills & acacia woodland
        const elevT = Math.min(1, Math.max(0, (h - 1.8) / 14.0));
        r = 182 - elevT * 24;
        g = 152 - elevT * 26;
        b = 76 - elevT * 16;
      } else if (isRainforest) {
        // Deep lush humid emerald rainforest
        const elevT = Math.min(1, Math.max(0, (h - 1.8) / 18.0));
        r = 46 - elevT * 14;
        g = 114 - elevT * 28;
        b = 52 - elevT * 14;
      } else {
        // Home Island coastal meadow & mountain slopes
        const elevT = Math.min(1, Math.max(0, (h - 2.0) / 22.0));
        r = 86 - elevT * 36;
        g = 136 - elevT * 46;
        b = 68 - elevT * 24;
      }

      const trail = trailFactorAt(x, z);
      if (trail > 0.28 && h < 13 && islandId !== 'ocean') {
        const blend = Math.min(0.62, trail * 0.62);
        r = r * (1 - blend) + 178 * blend;
        g = g * (1 - blend) + 150 * blend;
        b = b * (1 - blend) + 108 * blend;
      }

      if (h > 4.2 && islandId !== 'ocean') {
        const mod = h % 4.5;
        if (mod < 0.28) {
          r *= 0.85;
          g *= 0.85;
          b *= 0.85;
        }
      }

      setPixel(
        idx,
        Math.min(255, Math.max(0, Math.round(r * shade))),
        Math.min(255, Math.max(0, Math.round(g * shade))),
        Math.min(255, Math.max(0, Math.round(b * shade))),
      );
    }
  }

  ctx.putImageData(img, 0, 0);
}

/**
 * GTA-style heading-up rotating circular radar that seamlessly adapts across
 * all three islands and the open tropical sea, displaying vehicles, docks, and islands.
 */
export function IslandMinimap({ hud }: IslandMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [expanded, setExpanded] = useState(false);

  const continuousHeadingRef = useRef(hud.playerHeadingDeg);
  const continuousHeadingDeg = unwrapAngleDeg(continuousHeadingRef.current, hud.playerHeadingDeg);
  continuousHeadingRef.current = continuousHeadingDeg;

  const activeMapMode: IslandId = hud.isDrivingBoat && hud.currentIsland === 'ocean' ? 'ocean' : hud.currentIsland;
  const bounds = getRadarBoundsForIsland(activeMapMode);

  useEffect(() => {
    if (canvasRef.current) {
      drawIslandTerrainBase(canvasRef.current, activeMapMode, bounds);
    }
    // Re-bake only when switching islands or entering open ocean
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMapMode]);

  const radarZoom =
    activeMapMode === 'ocean'
      ? expanded
        ? 1.0
        : 1.25
      : expanded
        ? 1.12
        : hud.isRidingScooter || hud.activeBikeIsland !== null || hud.isDrivingBoat
          ? 1.42
          : 1.85;

  const playerRaw = worldToMapNormInBounds(hud.playerX, hud.playerZ, bounds);
  const vfBounds = getVeggieFarmBounds(0);
  const vfTL = worldToMapNormInBounds(vfBounds.minX, vfBounds.minZ, bounds);
  const vfBR = worldToMapNormInBounds(vfBounds.maxX, vfBounds.maxZ, bounds);
  const afBounds = getAnimalFarmBounds(0);
  const afTL = worldToMapNormInBounds(afBounds.minX, afBounds.minZ, bounds);
  const afBR = worldToMapNormInBounds(afBounds.maxX, afBounds.maxZ, bounds);

  const rimClamp = 43.5;
  const proj = (wx: number, wz: number, clamp?: number) =>
    projectWorldToRadarInBounds(
      wx,
      wz,
      hud.playerX,
      hud.playerZ,
      hud.playerHeadingDeg,
      radarZoom,
      bounds,
      clamp,
    );

  const houseRadar = proj(HOUSE_CENTER.x, HOUSE_CENTER.z, activeMapMode === 'home' ? rimClamp : undefined);
  const mountainRadar = proj(MOUNTAIN_CENTER.x, MOUNTAIN_CENTER.z);
  const wreckRadar = proj(-27.5, 47.8);
  const scooterRadar = proj(hud.scooterX, hud.scooterZ, activeMapMode === 'home' ? rimClamp : undefined);
  const dogRadar = proj(hud.dogX, hud.dogZ, activeMapMode === 'home' ? rimClamp : undefined);
  const boatRadar = proj(hud.boatX, hud.boatZ, rimClamp);
  const rfBikeRadar = proj(hud.rainforestBikeX, hud.rainforestBikeZ, activeMapMode === 'rainforest' ? rimClamp : undefined);
  const glBikeRadar = proj(hud.grasslandBikeX, hud.grasslandBikeZ, activeMapMode === 'grassland' ? rimClamp : undefined);

  const northPos = getRadarNorthPosition(hud.playerHeadingDeg, 47.5);
  const zoneName = getIslandZoneName(hud.playerX, hud.playerZ);

  const mapDimClass = expanded
    ? 'w-[184px] h-[184px] sm:w-[244px] sm:h-[244px]'
    : 'w-[106px] h-[106px] sm:w-[168px] sm:h-[168px]';

  const worldTransform = `rotate(${(-continuousHeadingDeg).toFixed(2)}deg) scale(${radarZoom}) translate(${((0.5 - playerRaw.u) * 100).toFixed(3)}%, ${((0.5 - playerRaw.v) * 100).toFixed(3)}%)`;

  return (
    <section
      aria-label="Island Map"
      data-testid="island-minimap"
      data-heading-deg={hud.playerHeadingDeg.toFixed(1)}
      data-radar-rotation={(-continuousHeadingDeg).toFixed(1)}
      className="pointer-events-auto flex flex-col items-center gap-1 select-none"
    >
      <div className="relative">
        <div
          className={`relative ${mapDimClass} rounded-full overflow-hidden border-2 border-[#dfc392]/45 ring-2 ring-[#071117]/85 bg-[#0e303e] shadow-[0_8px_24px_rgba(0,0,0,0.5)] transition-[width,height] duration-200`}
        >
          <div
            data-testid="radar-world-layer"
            className="absolute inset-0 w-full h-full will-change-transform"
            style={{
              transformOrigin: '50% 50%',
              transform: worldTransform,
              transition: 'transform 85ms linear',
            }}
          >
            <canvas ref={canvasRef} className="w-full h-full block" aria-hidden="true" />

            {activeMapMode === 'home' && (
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <rect
                  x={(vfTL.u * 100).toFixed(2)}
                  y={(vfTL.v * 100).toFixed(2)}
                  width={Math.max(2.4, (vfBR.u - vfTL.u) * 100).toFixed(2)}
                  height={Math.max(2.2, (vfBR.v - vfTL.v) * 100).toFixed(2)}
                  rx="0.6"
                  fill="#5fae4c"
                  fillOpacity="0.86"
                  stroke="#d8e3eb"
                  strokeDasharray="0.9 0.5"
                  strokeWidth="0.5"
                />
                <rect
                  x={(afTL.u * 100).toFixed(2)}
                  y={(afTL.v * 100).toFixed(2)}
                  width={Math.max(2.6, (afBR.u - afTL.u) * 100).toFixed(2)}
                  height={Math.max(2.4, (afBR.v - afTL.v) * 100).toFixed(2)}
                  rx="0.6"
                  fill="#c99c58"
                  fillOpacity="0.84"
                  stroke="#5a3c20"
                  strokeWidth="0.55"
                />
              </svg>
            )}
          </div>

          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <circle
              cx="50"
              cy="50"
              r="24"
              fill="none"
              stroke="#f5e6c8"
              strokeOpacity="0.16"
              strokeWidth="0.6"
              strokeDasharray="1.8 2.2"
            />
            <circle
              cx="50"
              cy="50"
              r="49"
              fill="none"
              stroke="#071117"
              strokeOpacity="0.45"
              strokeWidth="2.4"
            />

            {/* Distant Island Directional Rim Beacons when on ocean or sailing */}
            {(activeMapMode === 'ocean' || hud.isDrivingBoat) &&
              ALL_ISLAND_IDS.map((id) => {
                const meta = ISLANDS_META[id];
                const p = proj(meta.dock.tipX, meta.dock.tipZ, rimClamp);
                return (
                  <g key={id} transform={`translate(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`}>
                    <circle
                      r="3.2"
                      fill={meta.accentHex}
                      stroke="#0a141b"
                      strokeWidth="0.85"
                    />
                  </g>
                );
              })}

            {activeMapMode === 'home' && (
              <>
                <g transform={`translate(${mountainRadar.x.toFixed(2)}, ${mountainRadar.y.toFixed(2)})`}>
                  <polygon
                    points="0,-3.2 2.9,2.2 -2.9,2.2"
                    fill="#dce8cb"
                    fillOpacity="0.88"
                    stroke="#122119"
                    strokeWidth="0.65"
                  />
                </g>

                <g transform={`translate(${wreckRadar.x.toFixed(2)}, ${wreckRadar.y.toFixed(2)})`}>
                  <path
                    d="M -3.1,0.4 L 3.1,0.4 L 2.1,2.4 L -2.2,2.4 Z"
                    fill="#b8926a"
                    stroke="#1a120b"
                    strokeWidth="0.6"
                  />
                  <line x1="0" y1="0.4" x2="0" y2="-2.8" stroke="#e2cfaf" strokeWidth="0.75" />
                  <polygon points="0,-2.6 2.2,-0.5 0,-0.5" fill="#dfd2b4" fillOpacity="0.88" />
                </g>

                <g
                  transform={`translate(${houseRadar.x.toFixed(2)}, ${houseRadar.y.toFixed(2)})`}
                  opacity={houseRadar.clamped ? 0.92 : 1}
                >
                  <polygon
                    points="0,-3.6 3.5,-0.5 2.6,-0.5 2.6,3 -2.6,3 -2.6,-0.5 -3.5,-0.5"
                    fill="#f5d79c"
                    stroke="#18120c"
                    strokeWidth="0.8"
                  />
                </g>

                <g transform={`translate(${scooterRadar.x.toFixed(2)}, ${scooterRadar.y.toFixed(2)})`}>
                  <rect
                    x="-2"
                    y="-2"
                    width="4"
                    height="4"
                    rx="0.9"
                    fill="#56d4dc"
                    stroke="#0a1f24"
                    strokeWidth="0.7"
                  />
                </g>

                <circle
                  cx={dogRadar.x}
                  cy={dogRadar.y}
                  r="2.4"
                  fill="#f2c46d"
                  stroke="#241608"
                  strokeWidth="0.75"
                />
              </>
            )}

            {/* Rainforest Trail E-Bike Blip */}
            {activeMapMode === 'rainforest' && (
              <g transform={`translate(${rfBikeRadar.x.toFixed(2)}, ${rfBikeRadar.y.toFixed(2)})`}>
                <rect
                  x="-2.2"
                  y="-2.2"
                  width="4.4"
                  height="4.4"
                  rx="1"
                  fill="#6ee7a0"
                  stroke="#0b2416"
                  strokeWidth="0.75"
                />
              </g>
            )}

            {/* Grassland Cruiser E-Bike Blip */}
            {activeMapMode === 'grassland' && (
              <g transform={`translate(${glBikeRadar.x.toFixed(2)}, ${glBikeRadar.y.toFixed(2)})`}>
                <rect
                  x="-2.2"
                  y="-2.2"
                  width="4.4"
                  height="4.4"
                  rx="1"
                  fill="#f3b664"
                  stroke="#291708"
                  strokeWidth="0.75"
                />
              </g>
            )}

            {/* Placed / Lit Campfires */}
            {hud.mapCampfires.map((cf, i) => {
              const p = proj(cf.x, cf.z);
              return (
                <circle
                  key={`cf-${i}`}
                  cx={p.x}
                  cy={p.y}
                  r={cf.lit ? 2.4 : 1.7}
                  fill={cf.lit ? '#ff9d3b' : '#b89f82'}
                  stroke="#1c1108"
                  strokeWidth="0.65"
                />
              );
            })}

            {/* Electric Motorboat Live Blip (always visible / edge-clamped so you never lose your boat!) */}
            {!hud.isDrivingBoat && (
              <g transform={`translate(${boatRadar.x.toFixed(2)}, ${boatRadar.y.toFixed(2)})`}>
                <polygon
                  points="0,-3.4 2.7,2.4 0,1.4 -2.7,2.4"
                  fill="#63d8ff"
                  stroke="#072230"
                  strokeWidth="0.8"
                />
              </g>
            )}

            {/* Fixed Center GTA Player Blip — Always Pointing Straight UP (Forward) */}
            <g transform="translate(50, 50)">
              <path
                d="M 0,0 L -9.5,-20 A 22,22 0 0,1 9.5,-20 Z"
                fill="#ffe9b0"
                fillOpacity="0.22"
              />
              <polygon
                points="0,-6.2 4.1,4.1 0,1.9 -4.1,4.1"
                fill="#ff6b3d"
                stroke="#fff8eb"
                strokeWidth="1.05"
                strokeLinejoin="round"
              />
            </g>
          </svg>
        </div>

        <span
          data-testid="radar-north-blip"
          aria-hidden="true"
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-[18px] h-[18px] sm:w-5 sm:h-5 rounded-full bg-[#0a141be8] border border-[#f2d39c]/75 text-[#fff6e2] text-[9px] sm:text-[10px] font-bold flex items-center justify-center shadow-md"
          style={{
            left: `${northPos.x.toFixed(2)}%`,
            top: `${northPos.y.toFixed(2)}%`,
          }}
        >
          N
        </span>

        <button
          type="button"
          tabIndex={-1}
          aria-label={expanded ? 'Compact island map' : 'Expand island map'}
          title={expanded ? 'Compact radar' : 'Expand radar'}
          onClick={(e) => {
            e.currentTarget.blur();
            setExpanded((prev) => !prev);
          }}
          className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#0c1820eb] hover:bg-[#182d3a] border border-[#dfc392]/40 flex items-center justify-center text-[#f0e6d5] shadow-md transition-colors cursor-pointer"
        >
          {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
      </div>

      <div className="bg-[#0e1a21dc] border border-[#dfc392]/24 rounded-md px-2 py-0.5 shadow-md flex items-center gap-1.5 text-[10px] sm:text-[11px] leading-tight max-w-[128px] sm:max-w-[186px]">
        <span className="font-medium text-[#f4ead7] truncate" data-testid="minimap-zone">
          {zoneName}
        </span>
      </div>
    </section>
  );
}
