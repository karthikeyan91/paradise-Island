/**
 * PlayStation 5 DualSense & Standard Web Gamepad Controller Engine.
 * Supports USB-C & Bluetooth DualSense controllers via navigator.getGamepads(),
 * radial analog deadzones, non-linear look response curves, edge-triggered buttons,
 * and DualSense dual-rumble haptic feedback.
 */

export type DualSenseHapticPreset = 'chop' | 'bite' | 'catch' | 'fire' | 'pet' | 'throw' | 'ui';

export interface DualSenseFrameInput {
  connected: boolean;
  isDualSense: boolean;
  controllerName: string | null;
  moveX: number; // Left Stick X (-1..1, +right)
  moveY: number; // Left Stick Y (-1..1, -forward, +back)
  lookX: number; // Right Stick X (-1..1, +right)
  lookY: number; // Right Stick Y (-1..1, +down)
  sprintHeld: boolean;
  r2Held: boolean;
  l2Held: boolean;
  justPressed: {
    cross: boolean; // Button 0 (✕) - Jump / Confirm
    circle: boolean; // Button 1 (○) - Back / Close / Stand up
    square: boolean; // Button 2 (□) - Interact [E]
    triangle: boolean; // Button 3 (△) - Inventory [I]
    l1: boolean; // Button 4 - Prev Hotbar / Prev Station
    r1: boolean; // Button 5 - Next Hotbar / Next Station
    l2: boolean; // Button 6 - Secondary Action (RMB)
    r2: boolean; // Button 7 - Primary Action (LMB)
    share: boolean; // Button 8 - Create/Share
    options: boolean; // Button 9 - Pause / Menu
    l3: boolean; // Button 10 - Toggle Sprint
    dpadUp: boolean; // Button 12 - Call Bodie [C]
    dpadDown: boolean; // Button 13 - Radio Play/Pause or Mute
    dpadLeft: boolean; // Button 14 - Equip Tool / Prev Station
    dpadRight: boolean; // Button 15 - Patio Tamil Radio [R]
    touchpad: boolean; // Button 17 (DualSense Touchpad Click) - Inventory
  };
}

export interface DualSenseController {
  poll: () => DualSenseFrameInput;
  triggerHaptic: (preset: DualSenseHapticPreset) => void;
  getStatus: () => { connected: boolean; isDualSense: boolean; name: string | null };
  dispose: () => void;
}

/**
 * Pure radial deadzone + smooth response curve helper for analog thumbsticks.
 */
export function applyStickDeadzone(
  rawX: number,
  rawY: number,
  deadzone = 0.14,
  exponent = 1.65,
): { x: number; y: number } {
  const mag = Math.hypot(rawX, rawY);
  if (mag <= deadzone || !Number.isFinite(mag)) {
    return { x: 0, y: 0 };
  }
  const clampedMag = Math.min(1, mag);
  const norm = (clampedMag - deadzone) / (1 - deadzone);
  const curved = Math.pow(norm, exponent);
  return {
    x: (rawX / mag) * curved,
    y: (rawY / mag) * curved,
  };
}

export function isDualSenseId(id: string): boolean {
  return /dualsense|054c|0ce6|0df2|playstation|wireless controller|sony/i.test(id);
}

export function formatControllerLabel(id: string): string {
  if (/dualsense edge|0df2/i.test(id)) return 'PS5 DualSense Edge';
  if (/dualsense|0ce6/i.test(id)) return 'PS5 DualSense';
  if (/054c|playstation|wireless controller|sony/i.test(id)) return 'PlayStation Controller';
  return id.split('(')[0].trim() || 'Gamepad';
}

const HAPTIC_PROFILES: Record<
  DualSenseHapticPreset,
  { duration: number; strongMagnitude: number; weakMagnitude: number }
> = {
  chop: { duration: 115, strongMagnitude: 0.65, weakMagnitude: 0.38 },
  bite: { duration: 220, strongMagnitude: 0.28, weakMagnitude: 0.85 },
  catch: { duration: 260, strongMagnitude: 0.72, weakMagnitude: 0.55 },
  fire: { duration: 190, strongMagnitude: 0.45, weakMagnitude: 0.68 },
  pet: { duration: 140, strongMagnitude: 0.14, weakMagnitude: 0.32 },
  throw: { duration: 95, strongMagnitude: 0.42, weakMagnitude: 0.24 },
  ui: { duration: 45, strongMagnitude: 0.08, weakMagnitude: 0.18 },
};

const EMPTY_PRESSED = {
  cross: false,
  circle: false,
  square: false,
  triangle: false,
  l1: false,
  r1: false,
  l2: false,
  r2: false,
  share: false,
  options: false,
  l3: false,
  dpadUp: false,
  dpadDown: false,
  dpadLeft: false,
  dpadRight: false,
  touchpad: false,
};

export function createDualSenseController(
  onConnectionChange?: (connected: boolean, label: string | null, isDualSense: boolean) => void,
): DualSenseController {
  let activeIndex: number | null = null;
  let activeName: string | null = null;
  let activeDualSense = false;
  let sprintLatched = false;
  const prevButtons = new Array<boolean>(20).fill(false);

  const findActiveGamepad = (): Gamepad | null => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    const pads = navigator.getGamepads();
    if (activeIndex !== null && pads[activeIndex]?.connected) {
      return pads[activeIndex];
    }
    // Prefer a connected PlayStation DualSense first, then any standard gamepad
    let fallback: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || !p.connected) continue;
      if (isDualSenseId(p.id)) {
        activeIndex = p.index;
        return p;
      }
      if (!fallback) fallback = p;
    }
    if (fallback) {
      activeIndex = fallback.index;
      return fallback;
    }
    activeIndex = null;
    return null;
  };

  const syncConnectionMeta = (pad: Gamepad | null) => {
    const nextConnected = Boolean(pad);
    const nextName = pad ? formatControllerLabel(pad.id) : null;
    const nextDs = pad ? isDualSenseId(pad.id) : false;
    if (nextConnected !== (activeName !== null) || nextName !== activeName) {
      activeName = nextName;
      activeDualSense = nextDs;
      if (!nextConnected) {
        sprintLatched = false;
        prevButtons.fill(false);
      }
      onConnectionChange?.(nextConnected, activeName, activeDualSense);
    }
  };

  const onConnected = (e: GamepadEvent) => {
    activeIndex = e.gamepad.index;
    syncConnectionMeta(e.gamepad);
  };

  const onDisconnected = (e: GamepadEvent) => {
    if (activeIndex === e.gamepad.index) {
      activeIndex = null;
    }
    syncConnectionMeta(findActiveGamepad());
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);
  }

  const readBtn = (pad: Gamepad, idx: number, threshold = 0.45): boolean => {
    const b = pad.buttons[idx];
    if (!b) return false;
    return b.pressed || b.value > threshold;
  };

  const poll = (): DualSenseFrameInput => {
    const pad = findActiveGamepad();
    syncConnectionMeta(pad);

    if (!pad) {
      return {
        connected: false,
        isDualSense: false,
        controllerName: null,
        moveX: 0,
        moveY: 0,
        lookX: 0,
        lookY: 0,
        sprintHeld: false,
        r2Held: false,
        l2Held: false,
        justPressed: { ...EMPTY_PRESSED },
      };
    }

    const leftStick = applyStickDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, 0.14, 1.35);
    const rightStick = applyStickDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0, 0.14, 1.9);

    const cur = [
      readBtn(pad, 0), // 0: Cross (✕)
      readBtn(pad, 1), // 1: Circle (○)
      readBtn(pad, 2), // 2: Square (□)
      readBtn(pad, 3), // 3: Triangle (△)
      readBtn(pad, 4), // 4: L1
      readBtn(pad, 5), // 5: R1
      readBtn(pad, 6, 0.35), // 6: L2
      readBtn(pad, 7, 0.35), // 7: R2
      readBtn(pad, 8), // 8: Create/Share
      readBtn(pad, 9), // 9: Options
      readBtn(pad, 10), // 10: L3
      readBtn(pad, 11), // 11: R3
      readBtn(pad, 12), // 12: D-Pad Up
      readBtn(pad, 13), // 13: D-Pad Down
      readBtn(pad, 14), // 14: D-Pad Left
      readBtn(pad, 15), // 15: D-Pad Right
      readBtn(pad, 16), // 16: PS
      readBtn(pad, 17), // 17: DualSense Touchpad Click
    ];

    const edge = (idx: number) => cur[idx] && !prevButtons[idx];

    const l3Edge = edge(10);
    if (l3Edge) {
      sprintLatched = !sprintLatched;
    }
    // Auto-unlatch sprint when player releases left stick to stop moving
    if (Math.hypot(leftStick.x, leftStick.y) < 0.08) {
      sprintLatched = false;
    }

    const justPressed = {
      cross: edge(0),
      circle: edge(1),
      square: edge(2),
      triangle: edge(3),
      l1: edge(4),
      r1: edge(5),
      l2: edge(6),
      r2: edge(7),
      share: edge(8),
      options: edge(9),
      l3: l3Edge,
      dpadUp: edge(12),
      dpadDown: edge(13),
      dpadLeft: edge(14),
      dpadRight: edge(15),
      touchpad: edge(17),
    };

    for (let i = 0; i < cur.length; i++) {
      prevButtons[i] = cur[i];
    }

    return {
      connected: true,
      isDualSense: activeDualSense,
      controllerName: activeName,
      moveX: leftStick.x,
      moveY: leftStick.y,
      lookX: rightStick.x,
      lookY: rightStick.y,
      sprintHeld: sprintLatched || cur[10],
      r2Held: cur[7],
      l2Held: cur[6],
      justPressed,
    };
  };

  const triggerHaptic = (preset: DualSenseHapticPreset) => {
    const pad = findActiveGamepad();
    if (!pad) return;
    const actuator = (pad as Gamepad & {
      vibrationActuator?: {
        playEffect?: (
          type: string,
          params: { startDelay: number; duration: number; strongMagnitude: number; weakMagnitude: number },
        ) => Promise<string>;
      };
    }).vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return;
    const prof = HAPTIC_PROFILES[preset];
    try {
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: prof.duration,
        strongMagnitude: prof.strongMagnitude,
        weakMagnitude: prof.weakMagnitude,
      });
    } catch {
      // Ignore browsers that block rumble before user gesture
    }
  };

  return {
    poll,
    triggerHaptic,
    getStatus: () => ({
      connected: activeName !== null,
      isDualSense: activeDualSense,
      name: activeName,
    }),
    dispose: () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('gamepadconnected', onConnected);
        window.removeEventListener('gamepaddisconnected', onDisconnected);
      }
    },
  };
}
