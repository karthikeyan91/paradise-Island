import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { getIslandZoneName, mapNormToWorld, worldToMapNorm } from '../game/mapMath';
import {
  FRESHWATER_SPOTS,
  HOUSE_CENTER,
  MOUNTAIN_CENTER,
  WATER_LEVEL,
  groundHeightAt,
  trailFactorAt,
} from '../game/terrainMath';
import { getAnimalFarmBounds, getVeggieFarmBounds } from '../game/farmLayout';
import type { HudSnapshot } from '../game/types';

interface IslandMinimapProps {
  hud: HudSnapshot;
}

/**
 * Renders the true sculpted island topography (ocean bathymetry, shoreline foam,
 * sandy beaches, walking trails, meadow, dense forest hills, elevation contours,
 * and freshwater pools) once onto the map canvas for crisp zero-cost runtime updates.
 */
function drawIslandTerrainBase(canvas: HTMLCanvasElement) {
  const size = 240;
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
      const { x, z } = mapNormToWorld(u, v);
      const h = groundHeightAt(x, z);
      const idx = (py * size + px) * 4;

      // Freshwater pools (Mountain Spring & Palm Lagoon)
      let inFreshwater = false;
      for (const spot of FRESHWATER_SPOTS) {
        if (Math.hypot(x - spot.x, z - spot.z) <= spot.radius + 0.35) {
          inFreshwater = true;
          break;
        }
      }

      if (inFreshwater) {
        setPixel(idx, 62, 162, 184);
        continue;
      }

      if (h <= WATER_LEVEL) {
        // Bathymetric tropical ocean depth gradient
        const depth = Math.min(1, Math.max(0, -h / 3.8));
        const r = Math.round(32 - depth * 18);
        const g = Math.round(112 - depth * 64);
        const b = Math.round(134 - depth * 62);
        // Subtle foam crest along coastline
        if (h > -0.18) {
          setPixel(idx, 122, 184, 192);
        } else {
          setPixel(idx, r, g, b);
        }
        continue;
      }

      // Compute directional hillshade for genuine 3D topographic relief on the mountain!
      const hDx = groundHeightAt(x + 1.4, z) - h;
      const hDz = groundHeightAt(x, z + 1.4) - h;
      const shade = Math.max(0.74, Math.min(1.22, 1.0 - hDx * 0.22 - hDz * 0.22));

      let r = 212;
      let g = 192;
      let b = 148;

      const isMeadowGap = z > -38 && z < 10 && Math.abs(x) < 25 && h > 1.35;
      if (!isMeadowGap && h < 2.2) {
        // Warm tropical beach sand
        const t = h / 2.2;
        r = 188 + t * 28;
        g = 166 + t * 28;
        b = 124 + t * 22;
      } else {
        // Coastal meadow -> rainforest foothills -> lush mountain slopes
        const elevT = Math.min(1, Math.max(0, (h - 2.0) / 22.0));
        r = 86 - elevT * 36;
        g = 136 - elevT * 46;
        b = 68 - elevT * 24;

        // Subtle dirt walking trails
        const trail = trailFactorAt(x, z);
        if (trail > 0.25 && h < 13) {
          const blend = Math.min(0.65, trail * 0.65);
          r = r * (1 - blend) + 178 * blend;
          g = g * (1 - blend) + 150 * blend;
          b = b * (1 - blend) + 108 * blend;
        }

        // Crisp topographic elevation contour lines every 4.5m on the mountain!
        if (h > 4.2) {
          const mod = h % 4.5;
          if (mod < 0.28) {
            r *= 0.84;
            g *= 0.84;
            b *= 0.84;
          }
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
 * Top-right live cartographic island minimap displaying the sculpted island coastline,
 * trails, freshwater springs, cabin, Bodie the dog, solar scooter, campfires,
 * and the player's real-time location + facing direction.
 */
export function IslandMinimap({ hud }: IslandMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (canvasRef.current) {
      drawIslandTerrainBase(canvasRef.current);
    }
  }, []);

  const playerPos = worldToMapNorm(hud.playerX, hud.playerZ);
  const housePos = worldToMapNorm(HOUSE_CENTER.x, HOUSE_CENTER.z);
  const mountainPos = worldToMapNorm(MOUNTAIN_CENTER.x, MOUNTAIN_CENTER.z);
  const wreckPos = worldToMapNorm(-27.5, 47.8);
  const dogPos = worldToMapNorm(hud.dogX, hud.dogZ);
  const scooterPos = worldToMapNorm(hud.scooterX, hud.scooterZ);
  const vfBounds = getVeggieFarmBounds(0);
  const vfTL = worldToMapNorm(vfBounds.minX, vfBounds.minZ);
  const vfBR = worldToMapNorm(vfBounds.maxX, vfBounds.maxZ);
  const afBounds = getAnimalFarmBounds(0);
  const afTL = worldToMapNorm(afBounds.minX, afBounds.minZ);
  const afBR = worldToMapNorm(afBounds.maxX, afBounds.maxZ);
  const zoneName = getIslandZoneName(hud.playerX, hud.playerZ);

  const mapDimClass = expanded ? 'w-[252px] h-[252px]' : 'w-[172px] h-[172px]';

  return (
    <section
      aria-label="Island Map"
      data-testid="island-minimap"
      className="pointer-events-auto bg-[#0e1a21e0] border border-[#dfc392]/28 rounded-xl p-2 shadow-lg flex flex-col gap-1.5 select-none transition-all duration-200"
    >
      {/* Map Viewport */}
      <div
        className={`relative ${mapDimClass} rounded-lg overflow-hidden border border-[#dfc392]/22 bg-[#0f3644] transition-all duration-200`}
      >
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          aria-hidden="true"
        />

        {/* Crisp Vector Landmarks & Live Player Marker Overlay */}
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {/* Subtle cartographic north/east/south/west hairline ticks */}
          <line x1="50" y1="0" x2="50" y2="3.5" stroke="#f5e6c8" strokeOpacity="0.45" strokeWidth="0.7" />
          <line x1="50" y1="96.5" x2="50" y2="100" stroke="#f5e6c8" strokeOpacity="0.3" strokeWidth="0.7" />
          <line x1="0" y1="50" x2="3.5" y2="50" stroke="#f5e6c8" strokeOpacity="0.3" strokeWidth="0.7" />
          <line x1="96.5" y1="50" x2="100" y2="50" stroke="#f5e6c8" strokeOpacity="0.3" strokeWidth="0.7" />

          {/* Mountain Peak Triangle Landmark */}
          <g transform={`translate(${(mountainPos.u * 100).toFixed(2)}, ${(mountainPos.v * 100).toFixed(2)})`}>
            <polygon
              points="0,-2.8 2.6,2 -2.6,2"
              fill="#d5e2c4"
              fillOpacity="0.78"
              stroke="#122119"
              strokeWidth="0.55"
            />
          </g>

          {/* Veggie & Fruit Farm (Spike-Wire Garden) */}
          <rect
            x={(vfTL.u * 100).toFixed(2)}
            y={(vfTL.v * 100).toFixed(2)}
            width={Math.max(2.6, (vfBR.u - vfTL.u) * 100).toFixed(2)}
            height={Math.max(2.4, (vfBR.v - vfTL.v) * 100).toFixed(2)}
            rx="0.6"
            fill="#5fae4c"
            fillOpacity="0.82"
            stroke="#c6d0d8"
            strokeDasharray="0.9 0.55"
            strokeWidth="0.55"
          />

          {/* Chicken & Goat Livestock Farm */}
          <rect
            x={(afTL.u * 100).toFixed(2)}
            y={(afTL.v * 100).toFixed(2)}
            width={Math.max(2.8, (afBR.u - afTL.u) * 100).toFixed(2)}
            height={Math.max(2.5, (afBR.v - afTL.v) * 100).toFixed(2)}
            rx="0.6"
            fill="#c99c58"
            fillOpacity="0.8"
            stroke="#5a3c20"
            strokeWidth="0.6"
          />

          {/* Wooden Cabin Landmark */}
          <g transform={`translate(${(housePos.u * 100).toFixed(2)}, ${(housePos.v * 100).toFixed(2)})`}>
            <polygon
              points="0,-3.2 3.1,-0.5 2.3,-0.5 2.3,2.6 -2.3,2.6 -2.3,-0.5 -3.1,-0.5"
              fill="#f3d49c"
              stroke="#1b140d"
              strokeWidth="0.7"
            />
          </g>

          {/* Abandoned Shipwreck Landmark */}
          <g transform={`translate(${(wreckPos.u * 100).toFixed(2)}, ${(wreckPos.v * 100).toFixed(2)}) rotate(28)`}>
            <path
              d="M -3.1,0.2 L 3.1,0.2 L 2.1,2.2 L -2.2,2.2 Z"
              fill="#b8926a"
              stroke="#1a120b"
              strokeWidth="0.55"
            />
            <line x1="0" y1="0.2" x2="0" y2="-2.8" stroke="#e2cfaf" strokeWidth="0.7" />
            <polygon points="0,-2.6 2.1,-0.6 0,-0.6" fill="#dfd2b4" fillOpacity="0.82" />
          </g>

          {/* Placed / Lit Campfires */}
          {hud.mapCampfires.map((cf, i) => {
            const p = worldToMapNorm(cf.x, cf.z);
            return (
              <circle
                key={`cf-${i}`}
                cx={p.u * 100}
                cy={p.v * 100}
                r={cf.lit ? 2.1 : 1.5}
                fill={cf.lit ? '#ff9d3b' : '#b89f82'}
                stroke="#1c1108"
                strokeWidth="0.6"
              />
            );
          })}

          {/* Solar Scooter Marker */}
          <g transform={`translate(${(scooterPos.u * 100).toFixed(2)}, ${(scooterPos.v * 100).toFixed(2)})`}>
            <rect
              x="-1.7"
              y="-1.7"
              width="3.4"
              height="3.4"
              rx="0.8"
              fill="#56d4dc"
              stroke="#0a1f24"
              strokeWidth="0.6"
            />
          </g>

          {/* Companion Dog (Bodie) Live Marker */}
          <circle
            cx={dogPos.u * 100}
            cy={dogPos.v * 100}
            r="2.1"
            fill="#f2c46d"
            stroke="#241608"
            strokeWidth="0.65"
          />

          {/* Player Live Position + Facing View Cone + Directional Arrow */}
          <g
            transform={`translate(${(playerPos.u * 100).toFixed(2)}, ${(playerPos.v * 100).toFixed(2)}) rotate(${hud.playerHeadingDeg})`}
          >
            {/* Subtle forward field-of-view wedge pointing North (0 deg = -Y) */}
            <path
              d="M 0,0 L -6.5,-13.5 A 15,15 0 0,1 6.5,-13.5 Z"
              fill="#ffe49e"
              fillOpacity="0.26"
            />
            {/* Crisp high-contrast directional player arrow */}
            <polygon
              points="0,-5.2 3.4,3.4 0,1.6 -3.4,3.4"
              fill="#ff6b3d"
              stroke="#fff7e8"
              strokeWidth="0.95"
              strokeLinejoin="round"
            />
          </g>
        </svg>

        {/* Compass North Indicator */}
        <span className="absolute top-1 left-1/2 -translate-x-1/2 text-[9px] font-bold tracking-wider text-[#faf1de] bg-[#0c1820bf] px-1.5 py-0.2 rounded leading-tight">
          N
        </span>

        {/* Expand / Compact Toggle */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={expanded ? 'Compact island map' : 'Expand island map'}
          title={expanded ? 'Compact map' : 'Expand map'}
          onClick={(e) => {
            e.currentTarget.blur();
            setExpanded((prev) => !prev);
          }}
          className="absolute top-1.5 right-1.5 w-6 h-6 rounded bg-[#0c1820cc] hover:bg-[#182d3a] border border-[#dfc392]/25 flex items-center justify-center text-[#f0e6d5] transition-colors cursor-pointer"
        >
          {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
      </div>

      {/* Compact Footer: Current Island Zone + Minimal Legend */}
      <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] leading-none">
        <span className="font-medium text-[#f4ead7] truncate" data-testid="minimap-zone">
          {zoneName}
        </span>
        <div className="flex items-center gap-2 text-[10px] text-[#bfd0d8] shrink-0">
          <span className="flex items-center gap-1" title="Your location">
            <span className="w-2 h-2 rounded-full bg-[#ff6b3d] border border-[#fff7e8]/80 inline-block" />
            You
          </span>
          <span className="flex items-center gap-1" title="Bodie">
            <span className="w-2 h-2 rounded-full bg-[#f2c46d] inline-block" />
            Dog
          </span>
        </div>
      </div>
    </section>
  );
}
