/**
 * Pure, deterministic canine head-tracking kinematics and reusable wildlife detection brain.
 * Kept free of WebGL/DOM dependencies so unit tests can verify every angle clamp, shortest-arc
 * wraparound, priority arbitration rule, and bark cooldown directly.
 */

export type WildlifeSpecies = 'crab' | 'crocodile' | 'dolphin' | 'bird' | 'fish' | (string & {});

export type WildlifeThreatLevel = 'danger' | 'curious' | 'exciting' | 'neutral';

export interface WildlifeEntity {
  id: string;
  species: WildlifeSpecies;
  threatLevel: WildlifeThreatLevel;
  label: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  active: boolean;
  /** False when e.g. a dolphin is deep underwater out of sight */
  visible: boolean;
}

export type DogVocalType =
  | 'acknowledge'
  | 'happy'
  | 'curious_crab'
  | 'warning_crocodile'
  | 'excited_dolphin'
  | 'alert_sound'
  | 'startled'
  | 'whine'
  | 'growl'
  | 'sniff'
  | 'pant';

export type DogPriorityMode =
  | 'danger_crocodile'
  | 'player_command'
  | 'curious_crab'
  | 'excited_dolphin'
  | 'normal';

export interface DogHeadTrackingInput {
  dogX: number;
  dogY: number;
  dogZ: number;
  dogYaw: number;
  target: { x: number; y: number; z: number } | null;
  allowLookAt: boolean;
  posture: 'standing' | 'sitting' | 'lying' | 'sleeping';
  currentLookYaw: number;
  currentLookPitch: number;
  dt: number;
  maxRange?: number;
}

export interface DogHeadTrackingResult {
  targetYaw: number;
  targetPitch: number;
  lookYaw: number;
  lookPitch: number;
  neck1Yaw: number;
  neck1Pitch: number;
  neck2Yaw: number;
  neck2Pitch: number;
  headYaw: number;
  headPitch: number;
  inViewCone: boolean;
}

export const DOG_HEAD_LIMITS = {
  /** Max total combined horizontal yaw across Neck1 + Neck2 + Head (~62 degrees) */
  maxTotalYaw: 1.08,
  /** Beyond ~112 degrees behind the dog, return smoothly to forward neutral rest */
  viewConeHalfAngle: 1.95,
  /** Upward look pitch (negative X in golden-retriever.glb skeleton, ~22 degrees) */
  minPitch: -0.38,
  /** Downward look pitch (positive X in golden-retriever.glb skeleton, ~20 degrees) */
  maxPitch: 0.35,
  /** Per-bone hard safety caps so no single joint ever twists past natural anatomy */
  maxNeck1Yaw: 0.36,
  maxNeck2Yaw: 0.34,
  maxHeadYaw: 0.44,
  /** Max head turn speed (rad/sec) to guarantee smooth transitions without snapping */
  maxTurnRate: 4.2,
} as const;

/**
 * Normalizes any angle in radians strictly into [-PI, +PI] using atan2(sin, cos).
 * Guaranteed finite and immune to huge accumulated rotations or while-loop hangs.
 */
export function wrapAngleRad(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Computes anatomically clamped, shortest-arc damped local head & neck angles for the dog.
 * Guarantees the head NEVER wraps 360 degrees or twists unnaturally backward.
 */
export function computeClampedDogHeadTracking(input: DogHeadTrackingInput): DogHeadTrackingResult {
  const {
    dogX,
    dogY,
    dogZ,
    dogYaw,
    target,
    allowLookAt,
    posture,
    currentLookYaw,
    currentLookPitch,
    dt,
    maxRange = 24,
  } = input;

  let targetYaw = 0;
  let targetPitch = 0;
  let inViewCone = false;

  if (allowLookAt && posture !== 'sleeping' && target) {
    const dx = target.x - dogX;
    const dz = target.z - dogZ;
    const hDist = Math.hypot(dx, dz);

    if (hDist > 0.35 && hDist <= maxRange) {
      const worldTargetYaw = Math.atan2(dx, dz);
      const relYaw = wrapAngleRad(worldTargetYaw - wrapAngleRad(dogYaw));

      if (Math.abs(relYaw) <= DOG_HEAD_LIMITS.viewConeHalfAngle) {
        inViewCone = true;
        targetYaw = clamp(relYaw, -DOG_HEAD_LIMITS.maxTotalYaw, DOG_HEAD_LIMITS.maxTotalYaw);

        const headHeightOffset = posture === 'sitting' ? 0.62 : posture === 'lying' ? 0.36 : 0.72;
        const dy = target.y - (dogY + headHeightOffset);
        // Negative X pitches snout upward in golden-retriever.glb
        const rawPitch = -Math.atan2(dy, Math.max(0.75, hDist));
        targetPitch = clamp(rawPitch, DOG_HEAD_LIMITS.minPitch, DOG_HEAD_LIMITS.maxPitch);
      }
    }
  }

  const safeDt = clamp(dt, 0.001, 0.1);
  const safeCurYaw = clamp(
    Number.isFinite(currentLookYaw) ? currentLookYaw : 0,
    -DOG_HEAD_LIMITS.maxTotalYaw,
    DOG_HEAD_LIMITS.maxTotalYaw,
  );
  const safeCurPitch = clamp(
    Number.isFinite(currentLookPitch) ? currentLookPitch : 0,
    DOG_HEAD_LIMITS.minPitch,
    DOG_HEAD_LIMITS.maxPitch,
  );

  // Exponential smooth damping + angular velocity rate limit (zero snapping!)
  const alpha = 1 - Math.exp(-6.2 * safeDt);
  const maxStep = DOG_HEAD_LIMITS.maxTurnRate * safeDt;
  const rawYawStep = (targetYaw - safeCurYaw) * alpha;
  const rawPitchStep = (targetPitch - safeCurPitch) * alpha;

  const lookYaw = clamp(
    safeCurYaw + clamp(rawYawStep, -maxStep, maxStep),
    -DOG_HEAD_LIMITS.maxTotalYaw,
    DOG_HEAD_LIMITS.maxTotalYaw,
  );
  const lookPitch = clamp(
    safeCurPitch + clamp(rawPitchStep, -maxStep, maxStep),
    DOG_HEAD_LIMITS.minPitch,
    DOG_HEAD_LIMITS.maxPitch,
  );

  return {
    targetYaw,
    targetPitch,
    lookYaw,
    lookPitch,
    neck1Yaw: clamp(lookYaw * 0.3, -DOG_HEAD_LIMITS.maxNeck1Yaw, DOG_HEAD_LIMITS.maxNeck1Yaw),
    neck1Pitch: clamp(lookPitch * 0.3, -0.18, 0.16),
    neck2Yaw: clamp(lookYaw * 0.3, -DOG_HEAD_LIMITS.maxNeck2Yaw, DOG_HEAD_LIMITS.maxNeck2Yaw),
    neck2Pitch: clamp(lookPitch * 0.3, -0.18, 0.16),
    headYaw: clamp(lookYaw * 0.4, -DOG_HEAD_LIMITS.maxHeadYaw, DOG_HEAD_LIMITS.maxHeadYaw),
    headPitch: clamp(lookPitch * 0.4, -0.22, 0.2),
    inViewCone,
  };
}

export interface DogDetectionMemory {
  lastAlertEntityId: string | null;
  lastAlertSpecies: WildlifeSpecies | null;
  /** Cooldown timers per vocal category (seconds remaining) */
  barkCooldowns: Record<string, number>;
  /** How long the dog has been locked onto the current wildlife target */
  focusDuration: number;
}

export function createDogDetectionMemory(): DogDetectionMemory {
  return {
    lastAlertEntityId: null,
    lastAlertSpecies: null,
    barkCooldowns: {},
    focusDuration: 0,
  };
}

export interface DogWildlifeEvalInput {
  dogX: number;
  dogZ: number;
  dogYaw: number;
  playerX: number;
  playerZ: number;
  hasActivePlayerCommand: boolean;
  isSleeping: boolean;
  entities: readonly WildlifeEntity[];
  memory: DogDetectionMemory;
  dt: number;
}

export interface DogWildlifeEvalResult {
  priorityMode: DogPriorityMode;
  targetEntity: WildlifeEntity | null;
  targetDistance: number;
  /** Non-null when the dog should emit a contextual vocalisation right now */
  triggeredVocal: DogVocalType | null;
  /** True when the dog should wake up immediately (e.g., danger nearby) */
  shouldWake: boolean;
}

/**
 * Evaluates all active island wildlife against the dog's senses (distance + FOV cone)
 * and enforces strict companion behavior priority:
 *   1. Immediate danger (Crocodile)
 *   2. Player commands (Call, Fetch, Feed, Pet)
 *   3. Interesting wildlife (Crabs, Leaping Dolphins)
 *   4. Normal exploration / follow / rest
 */
export function evaluateDogWildlifeDetection(input: DogWildlifeEvalInput): DogWildlifeEvalResult {
  const {
    dogX,
    dogZ,
    dogYaw,
    hasActivePlayerCommand,
    isSleeping,
    entities,
    memory,
    dt,
  } = input;

  // Tick down all species/context vocal cooldowns
  for (const key of Object.keys(memory.barkCooldowns)) {
    memory.barkCooldowns[key] = Math.max(0, memory.barkCooldowns[key] - dt);
  }

  let nearestDanger: { entity: WildlifeEntity; dist: number } | null = null;
  let nearestCrab: { entity: WildlifeEntity; dist: number } | null = null;
  let nearestDolphin: { entity: WildlifeEntity; dist: number } | null = null;

  const normYaw = wrapAngleRad(dogYaw);

  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];
    if (!ent.active || !ent.visible) continue;

    const dx = ent.x - dogX;
    const dz = ent.z - dogZ;
    const dist = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    const relAngle = Math.abs(wrapAngleRad(bearing - normYaw));

    if (ent.species === 'crocodile' || ent.threatLevel === 'danger') {
      // Strong danger awareness: senses crocodile within 12.5m any direction, or 20m in forward cone
      const detected = dist < 12.5 || (dist < 20.0 && relAngle < 1.35);
      if (detected && (!nearestDanger || dist < nearestDanger.dist)) {
        nearestDanger = { entity: ent, dist };
      }
    } else if (ent.species === 'crab') {
      // Curious beach crab: noticed within 7.5m in forward cone, or 4.0m close-by
      const detected = !isSleeping && (dist < 4.0 || (dist < 7.8 && relAngle < 1.25));
      if (detected && (!nearestCrab || dist < nearestCrab.dist)) {
        nearestCrab = { entity: ent, dist };
      }
    } else if (ent.species === 'dolphin') {
      // Offshore breaching/leaping dolphins visible from beach up to 44m away
      const detected = !isSleeping && ent.y > -0.1 && dist < 44.0 && (relAngle < 1.55 || dist < 24);
      if (detected && (!nearestDolphin || dist < nearestDolphin.dist)) {
        nearestDolphin = { entity: ent, dist };
      }
    }
  }

  // PRIORITY 1: Immediate Danger (Crocodile) — overrides EVERYTHING, wakes dog if sleeping!
  if (nearestDanger) {
    const isNewTarget = memory.lastAlertEntityId !== nearestDanger.entity.id;
    memory.lastAlertEntityId = nearestDanger.entity.id;
    memory.lastAlertSpecies = nearestDanger.entity.species;
    memory.focusDuration = isNewTarget ? 0 : memory.focusDuration + dt;

    let triggeredVocal: DogVocalType | null = null;
    if ((memory.barkCooldowns.crocodile ?? 0) <= 0) {
      triggeredVocal = 'warning_crocodile';
      // Sharp repeated warning barks every 2.4–3.2s while danger persists
      memory.barkCooldowns.crocodile = nearestDanger.dist < 10 ? 2.2 : 3.2;
    }

    return {
      priorityMode: 'danger_crocodile',
      targetEntity: nearestDanger.entity,
      targetDistance: nearestDanger.dist,
      triggeredVocal,
      shouldWake: true,
    };
  }

  // PRIORITY 2: Active Player Commands (Call / Fetch / Feed / Pet)
  if (hasActivePlayerCommand) {
    if (memory.lastAlertSpecies !== null) {
      memory.lastAlertEntityId = null;
      memory.lastAlertSpecies = null;
      memory.focusDuration = 0;
    }
    return {
      priorityMode: 'player_command',
      targetEntity: null,
      targetDistance: Infinity,
      triggeredVocal: null,
      shouldWake: false,
    };
  }

  // PRIORITY 3A: Curious Beach Crab
  if (nearestCrab) {
    const isNewTarget = memory.lastAlertEntityId !== nearestCrab.entity.id;
    memory.lastAlertEntityId = nearestCrab.entity.id;
    memory.lastAlertSpecies = 'crab';
    memory.focusDuration = isNewTarget ? 0 : memory.focusDuration + dt;

    let triggeredVocal: DogVocalType | null = null;
    if ((memory.barkCooldowns.crab ?? 0) <= 0) {
      triggeredVocal = isNewTarget || nearestCrab.dist < 3.4 ? 'curious_crab' : 'sniff';
      memory.barkCooldowns.crab = 4.8;
    }

    return {
      priorityMode: 'curious_crab',
      targetEntity: nearestCrab.entity,
      targetDistance: nearestCrab.dist,
      triggeredVocal,
      shouldWake: false,
    };
  }

  // PRIORITY 3B: Leaping Ocean Dolphins
  if (nearestDolphin) {
    const isNewTarget = memory.lastAlertEntityId !== nearestDolphin.entity.id;
    memory.lastAlertEntityId = nearestDolphin.entity.id;
    memory.lastAlertSpecies = 'dolphin';
    memory.focusDuration = isNewTarget ? 0 : memory.focusDuration + dt;

    let triggeredVocal: DogVocalType | null = null;
    if ((memory.barkCooldowns.dolphin ?? 0) <= 0) {
      triggeredVocal = 'excited_dolphin';
      memory.barkCooldowns.dolphin = 4.6;
    }

    return {
      priorityMode: 'excited_dolphin',
      targetEntity: nearestDolphin.entity,
      targetDistance: nearestDolphin.dist,
      triggeredVocal,
      shouldWake: false,
    };
  }

  // PRIORITY 4/5: No wildlife in range -> cleanly reset alert state
  if (memory.lastAlertEntityId !== null) {
    memory.lastAlertEntityId = null;
    memory.lastAlertSpecies = null;
    memory.focusDuration = 0;
  }

  return {
    priorityMode: 'normal',
    targetEntity: null,
    targetDistance: Infinity,
    triggeredVocal: null,
    shouldWake: false,
  };
}
