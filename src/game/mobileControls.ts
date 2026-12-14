export interface JoystickSample {
  /** Normalized horizontal axis (-1 = left, +1 = right) */
  x: number;
  /** Normalized vertical axis (-1 = backward/down, +1 = forward/up) */
  y: number;
  /** Magnitude 0..1 after deadzone */
  magnitude: number;
  /** Clamped visual puck offset in pixels */
  puckX: number;
  puckY: number;
  /** Auto-sprint when pushed firmly near the outer rim */
  isSprint: boolean;
}

export interface TouchPoint2D {
  x: number;
  y: number;
}

export interface PinchPanGesture {
  /** Equivalent wheel deltaY (< 0 = zoom in / pinch out, > 0 = zoom out / pinch in) */
  zoomDeltaY: number;
  /** Screen-space pan delta in CSS pixels */
  panDeltaX: number;
  panDeltaY: number;
  /** Midpoint of the two fingers in viewport CSS pixels */
  midX: number;
  midY: number;
}

/**
 * Pure virtual joystick solver with radial clamping, deadzone filtering,
 * smooth nonlinear response curve, and outer-rim auto-sprint detection.
 */
export function computeJoystickVector(
  dx: number,
  dy: number,
  maxRadius: number,
  deadzone = 0.14,
): JoystickSample {
  const safeR = Math.max(1, maxRadius);
  const dist = Math.hypot(dx, dy);
  const clampedDist = Math.min(dist, safeR);
  const angle = Math.atan2(dy, dx);
  const puckX = Math.cos(angle) * clampedDist;
  const puckY = Math.sin(angle) * clampedDist;

  const normMag = clampedDist / safeR;
  if (normMag <= deadzone) {
    return {
      x: 0,
      y: 0,
      magnitude: 0,
      puckX,
      puckY,
      isSprint: false,
    };
  }

  const rescaled = Math.min(1, (normMag - deadzone) / (1 - deadzone));
  // Gentle quadratic blend keeps fine walking control near center and full speed near rim
  const curved = rescaled * (0.45 + 0.55 * rescaled);
  const nx = Math.cos(angle) * curved;
  // Invert screen Y so pushing thumb UP produces positive forward (+1)
  const ny = -Math.sin(angle) * curved;

  return {
    x: nx,
    y: ny,
    magnitude: curved,
    puckX,
    puckY,
    isSprint: normMag >= 0.88 && ny > 0.45,
  };
}

/**
 * Pure 2-finger Bird's-Eye touch gesture solver computing simultaneous pinch-to-zoom
 * (anchored at the two-finger midpoint) and 2-finger screen drag panning.
 */
export function computePinchPanGesture(
  prevP1: TouchPoint2D,
  prevP2: TouchPoint2D,
  nextP1: TouchPoint2D,
  nextP2: TouchPoint2D,
): PinchPanGesture {
  const prevDist = Math.hypot(prevP2.x - prevP1.x, prevP2.y - prevP1.y);
  const nextDist = Math.hypot(nextP2.x - nextP1.x, nextP2.y - nextP1.y);
  const prevMidX = (prevP1.x + prevP2.x) * 0.5;
  const prevMidY = (prevP1.y + prevP2.y) * 0.5;
  const nextMidX = (nextP1.x + nextP2.x) * 0.5;
  const nextMidY = (nextP1.y + nextP2.y) * 0.5;

  // Spreading fingers apart (nextDist > prevDist) zooms IN (negative wheel deltaY)
  const distDelta = nextDist - prevDist;
  const zoomDeltaY = Math.abs(distDelta) > 0.35 ? -distDelta * 2.2 : 0;

  return {
    zoomDeltaY,
    panDeltaX: nextMidX - prevMidX,
    panDeltaY: nextMidY - prevMidY,
    midX: nextMidX,
    midY: nextMidY,
  };
}

/**
 * Detects touch / mobile devices cleanly (coarse pointer, touchpoints, narrow phone/tablet
 * viewport, or explicit `?mobile=1` override for testing).
 */
export function detectMobileTouchUi(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mobile') === '1') return true;
    if (params.get('mobile') === '0') return false;
  } catch {
    // ignore URL parse issues
  }
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  const narrowViewport = window.innerWidth <= 900;
  return coarse || narrowViewport || (hasTouch && window.innerWidth <= 1180);
}
