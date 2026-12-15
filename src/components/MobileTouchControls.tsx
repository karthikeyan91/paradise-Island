import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Hand, Sparkles, ArrowDown, LogOut } from 'lucide-react';
import { computeJoystickVector } from '../game/mobileControls';
import type { IslandEngineApi } from '../game/IslandEngine';
import type { HudSnapshot } from '../game/types';

interface MobileTouchControlsProps {
  hud: HudSnapshot;
  api: IslandEngineApi | null;
}

const JOYSTICK_RADIUS = 44;

export function MobileTouchControls({ hud, api }: MobileTouchControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [puck, setPuck] = useState({ x: 0, y: 0, sprinting: false, active: false });
  const [primaryPressed, setPrimaryPressed] = useState(false);

  // Always clear virtual stick & held action when leaving active first-person gameplay
  useEffect(() => {
    if (
      hud.phase !== 'playing' ||
      hud.inventoryOpen ||
      hud.radioOpen ||
      hud.birdEyeActive ||
      hud.fishingPhase === 'caught'
    ) {
      activePointerId.current = null;
      setPuck({ x: 0, y: 0, sprinting: false, active: false });
      setPrimaryPressed(false);
      api?.setTouchMove(0, 0, false);
      api?.setPrimaryActionHeld(false);
    }
  }, [hud.phase, hud.inventoryOpen, hud.radioOpen, hud.birdEyeActive, hud.fishingPhase, api]);

  if (
    hud.phase !== 'playing' ||
    hud.inventoryOpen ||
    hud.radioOpen ||
    hud.birdEyeActive ||
    hud.fishingPhase === 'caught'
  ) {
    return null;
  }

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const sample = computeJoystickVector(clientX - cx, clientY - cy, JOYSTICK_RADIUS);
    setPuck({ x: sample.puckX, y: sample.puckY, sprinting: sample.isSprint, active: true });
    api?.setTouchMove(sample.x, sample.y, sample.isSprint);
  };

  const resetStick = () => {
    activePointerId.current = null;
    setPuck({ x: 0, y: 0, sprinting: false, active: false });
    api?.setTouchMove(0, 0, false);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerId.current = e.pointerId;
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    resetStick();
  };

  const inVehicle = hud.isRidingScooter || hud.isDrivingBoat || hud.activeBikeIsland !== null;
  const holdingRod = hud.hotbar[hud.equippedSlot]?.id === 'fishing_rod';
  const primaryActionLabel =
    hud.fishingPhase === 'biting'
      ? 'HOOK'
      : hud.fishingPhase === 'reeling'
        ? 'REEL'
        : holdingRod
          ? 'CAST'
          : 'USE';
  const vehicleExitLabel = hud.isDrivingBoat ? 'Dock & Exit' : 'Dismount';
  const interactActive = Boolean(hud.prompt) || hud.isSeated || inVehicle;
  const interactShortLabel = inVehicle
    ? vehicleExitLabel
    : hud.isSeated
      ? 'Stand'
      : hud.prompt
        ? hud.prompt.label.split(' ').slice(0, 2).join(' ')
        : 'Interact';

  return (
    <div
      data-testid="mobile-touch-controls"
      className="fixed inset-0 pointer-events-none z-20 select-none"
    >
      {/* Bottom-Left Virtual Analog Thumbstick (Walk / Auto-Sprint / Steer Vehicle) */}
      <div
        ref={padRef}
        role="group"
        aria-label="Movement Joystick"
        data-testid="mobile-joystick"
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        className={`pointer-events-auto touch-none fixed left-4 bottom-[86px] w-[112px] h-[112px] rounded-full border-2 flex items-center justify-center transition-colors ${
          puck.sprinting
            ? 'bg-[#172830c4] border-[#f0be74]'
            : 'bg-[#0e1a21b8] border-[#dfc392]/38'
        }`}
      >
        {/* Subtle cardinal direction ticks */}
        <span className="absolute top-2 text-[9px] font-bold text-[#dfc392]/55 pointer-events-none">
          {inVehicle ? 'GAS' : '▲'}
        </span>
        <span className="absolute bottom-2 text-[9px] font-bold text-[#dfc392]/45 pointer-events-none">
          ▼
        </span>
        <span className="absolute left-2.5 text-[9px] font-bold text-[#dfc392]/45 pointer-events-none">
          ◀
        </span>
        <span className="absolute right-2.5 text-[9px] font-bold text-[#dfc392]/45 pointer-events-none">
          ▶
        </span>

        {/* Draggable Thumb Puck */}
        <div
          className={`w-11 h-11 rounded-full border shadow-lg pointer-events-none transition-colors ${
            puck.active
              ? 'bg-[#d98c3ee6] border-[#fff1d6]'
              : 'bg-[#d98c3eb8] border-[#f4d7a4]/75'
          }`}
          style={{
            transform: `translate3d(${puck.x.toFixed(1)}px, ${puck.y.toFixed(1)}px, 0)`,
          }}
        />
      </div>

      {/* Bottom-Right Ergonomic Action Controls */}
      <div className="fixed right-4 bottom-[86px] flex flex-col items-end gap-2.5 pointer-events-none">
        {inVehicle ? (
          <>
            <button
              type="button"
              tabIndex={-1}
              aria-label={vehicleExitLabel}
              onPointerDown={(e) => {
                e.stopPropagation();
                api?.triggerInteract();
              }}
              className="pointer-events-auto touch-none h-11 px-3.5 rounded-full bg-[#d98c3ee8] active:scale-95 border border-[#f8d7a1] text-[#17110a] font-semibold text-xs shadow-lg flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{vehicleExitLabel}</span>
            </button>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                tabIndex={-1}
                aria-label="Reverse vehicle"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  api?.setTouchMove(0, -1, false);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  api?.setTouchMove(0, 0, false);
                }}
                onPointerCancel={() => api?.setTouchMove(0, 0, false)}
                className="pointer-events-auto touch-none w-13 h-13 rounded-full bg-[#0e1a21cc] active:bg-[#1e3542] border border-[#dfc392]/40 text-[#f2e8d8] flex flex-col items-center justify-center shadow-lg cursor-pointer"
              >
                <ArrowDown className="w-4 h-4" />
                <span className="text-[9px] font-semibold leading-none mt-0.5">REV</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Accelerate vehicle"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  api?.setTouchMove(0, 1, false);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  api?.setTouchMove(0, 0, false);
                }}
                onPointerCancel={() => api?.setTouchMove(0, 0, false)}
                className="pointer-events-auto touch-none w-15 h-15 rounded-full bg-[#246672e0] active:bg-[#2f808f] border-2 border-[#7ec9d1] text-[#f4fcfd] flex flex-col items-center justify-center shadow-lg cursor-pointer"
              >
                <ArrowUp className="w-5 h-5" />
                <span className="text-[10px] font-bold leading-none mt-0.5">GO</span>
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Contextual Interact Button (highlights brightly when looking at crops, gates, dog, chair, scooter, etc.) */}
            <button
              type="button"
              tabIndex={-1}
              aria-label={interactShortLabel}
              data-testid="mobile-interact-btn"
              onPointerDown={(e) => {
                e.stopPropagation();
                api?.triggerInteract();
              }}
              className={`pointer-events-auto touch-none min-w-[92px] h-11 px-3.5 rounded-full border font-semibold text-xs shadow-lg flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer ${
                interactActive
                  ? 'bg-[#d98c3ef2] border-[#ffdfb0] text-[#17110a]'
                  : 'bg-[#0e1a21bf] border-[#dfc392]/30 text-[#d4c8b4]'
              }`}
            >
              <Hand className="w-4 h-4 shrink-0" />
              <span className="max-w-[96px] truncate">{interactShortLabel}</span>
            </button>

            <div className="flex items-end gap-2.5">
              {/* Jump / Stand Button */}
              <button
                type="button"
                tabIndex={-1}
                aria-label="Jump"
                data-testid="mobile-jump-btn"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  api?.triggerJump();
                }}
                className="pointer-events-auto touch-none w-12 h-12 rounded-full bg-[#0e1a21cc] active:bg-[#1e3542] active:scale-95 border border-[#dfc392]/38 text-[#f4ead9] flex flex-col items-center justify-center shadow-lg cursor-pointer"
              >
                <ArrowUp className="w-4 h-4" />
                <span className="text-[9px] font-semibold leading-none mt-0.5">JUMP</span>
              </button>

              {/* Primary Tool Use / Cast / Reel / Toss Button (Holdable!) */}
              <button
                type="button"
                tabIndex={-1}
                aria-label="Use tool"
                data-testid="mobile-use-btn"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setPrimaryPressed(true);
                  api?.setPrimaryActionHeld(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  setPrimaryPressed(false);
                  api?.setPrimaryActionHeld(false);
                }}
                onPointerCancel={() => {
                  setPrimaryPressed(false);
                  api?.setPrimaryActionHeld(false);
                }}
                className={`pointer-events-auto touch-none w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center shadow-lg transition-transform cursor-pointer ${
                  primaryPressed
                    ? 'bg-[#d98c3ef2] border-[#fff0d4] text-[#17110a] scale-95'
                    : 'bg-[#17303ad9] border-[#7ec9d1]/75 text-[#eef9fb]'
                }`}
              >
                <Sparkles className="w-5 h-5" />
                <span className="text-[10px] font-bold leading-none mt-0.5">{primaryActionLabel}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
