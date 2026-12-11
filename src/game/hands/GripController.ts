import { ITEM_CATALOG } from '../gameLogic';
import type { ItemId } from '../types';
import { buildHandleWrapPose, solveFingerWrapIK, solveThumbOppositionIK } from './FingerController';
import type { GripCategory, HandFingerPose, ToolGripProfile } from './handTypes';

/** Natural relaxed human hand posture (anatomical flexion cascade: index least curled, pinky most curled) */
export const RELAXED_FINGER_POSE: HandFingerPose = {
  thumb: { cmcFlex: 0.14, cmcOppose: 0.22, mcpFlex: 0.16, ipFlex: 0.12 },
  index: { mcpFlex: 0.22, pipFlex: 0.28, dipFlex: 0.16, splay: -0.05 },
  middle: { mcpFlex: 0.30, pipFlex: 0.38, dipFlex: 0.22, splay: 0.0 },
  ring: { mcpFlex: 0.39, pipFlex: 0.48, dipFlex: 0.28, splay: 0.04 },
  pinky: { mcpFlex: 0.48, pipFlex: 0.58, dipFlex: 0.34, splay: 0.09 },
};

/** Open gentle petting hand posture */
export const PET_OPEN_FINGER_POSE: HandFingerPose = {
  thumb: { cmcFlex: 0.08, cmcOppose: 0.12, mcpFlex: 0.08, ipFlex: 0.06 },
  index: { mcpFlex: 0.10, pipFlex: 0.16, dipFlex: 0.10, splay: -0.06 },
  middle: { mcpFlex: 0.12, pipFlex: 0.18, dipFlex: 0.12, splay: 0.0 },
  ring: { mcpFlex: 0.15, pipFlex: 0.22, dipFlex: 0.14, splay: 0.04 },
  pinky: { mcpFlex: 0.20, pipFlex: 0.26, dipFlex: 0.16, splay: 0.08 },
};

/** Precision pinch grip for turning the fishing reel crank handle */
export const REEL_CRANK_PINCH_POSE: HandFingerPose = {
  thumb: { cmcFlex: 0.56, cmcOppose: 0.88, mcpFlex: 0.46, ipFlex: 0.42 },
  index: { mcpFlex: 0.82, pipFlex: 1.05, dipFlex: 0.68, splay: -0.04 },
  middle: { mcpFlex: 0.88, pipFlex: 1.08, dipFlex: 0.65, splay: 0.02 },
  ring: { mcpFlex: 0.72, pipFlex: 0.88, dipFlex: 0.52, splay: 0.06 },
  pinky: { mcpFlex: 0.62, pipFlex: 0.76, dipFlex: 0.45, splay: 0.10 },
};

/** Precision knife grip: all 4 fingers hug the contoured handle below the brass bolster, thumb presses firmly */
const KNIFE_RIGHT_FINGERS: HandFingerPose = {
  thumb: solveThumbOppositionIK(0.013, 0.84, 0.96),
  index: { mcpFlex: 0.78, pipFlex: 0.96, dipFlex: 0.62, splay: -0.04 },
  middle: solveFingerWrapIK('middle', 0.0135, 1.06, 0.0),
  ring: solveFingerWrapIK('ring', 0.013, 1.08, 0.03),
  pinky: solveFingerWrapIK('pinky', 0.012, 1.1, 0.07),
};

/** Fishing rod right-hand grip: cork handle wrap with sensitive index finger resting forward along rod blank */
const FISHING_ROD_RIGHT_FINGERS: HandFingerPose = {
  thumb: { cmcFlex: 0.42, cmcOppose: 0.72, mcpFlex: 0.34, ipFlex: 0.24 },
  index: { mcpFlex: 0.58, pipFlex: 0.66, dipFlex: 0.36, splay: -0.07 },
  middle: solveFingerWrapIK('middle', 0.017, 1.02, 0.0),
  ring: solveFingerWrapIK('ring', 0.017, 1.05, 0.03),
  pinky: solveFingerWrapIK('pinky', 0.016, 1.06, 0.06),
};

/** Supporting open-cupped grip for holding a fish naturally without crushing or penetrating its body */
const FISH_RIGHT_SUPPORT_FINGERS: HandFingerPose = {
  thumb: solveThumbOppositionIK(0.033, 0.72, 0.74),
  index: solveFingerWrapIK('index', 0.034, 0.88, -0.09),
  middle: solveFingerWrapIK('middle', 0.035, 0.92, -0.02),
  ring: solveFingerWrapIK('ring', 0.033, 0.94, 0.05),
  pinky: solveFingerWrapIK('pinky', 0.030, 0.90, 0.11),
};

const FISH_LEFT_STEADY_FINGERS: HandFingerPose = {
  thumb: solveThumbOppositionIK(0.028, 0.65, 0.62),
  index: solveFingerWrapIK('index', 0.030, 0.78, -0.08),
  middle: solveFingerWrapIK('middle', 0.031, 0.82, 0.0),
  ring: solveFingerWrapIK('ring', 0.029, 0.80, 0.05),
  pinky: solveFingerWrapIK('pinky', 0.026, 0.76, 0.10),
};

/** Spherical palm-cupped grip for smooth stones & whole coconuts */
const SPHERICAL_FINGERS: HandFingerPose = {
  thumb: solveThumbOppositionIK(0.044, 0.74, 0.78),
  index: solveFingerWrapIK('index', 0.046, 0.86, -0.14),
  middle: solveFingerWrapIK('middle', 0.048, 0.88, -0.02),
  ring: solveFingerWrapIK('ring', 0.046, 0.88, 0.08),
  pinky: solveFingerWrapIK('pinky', 0.042, 0.84, 0.16),
};

/**
 * Distinct, anatomically calibrated Tool-Specific Grip Registry.
 * Every tool has its own handle radius, mass, wrist orientation, socket offset,
 * finger wrap IK configuration, and two-handed coordination rules.
 */
export const TOOL_GRIP_PROFILES: Record<GripCategory, ToolGripProfile> = {
  relaxed: {
    category: 'relaxed',
    handleRadius: 0.02,
    massKg: 0.0,
    twoHanded: false,
    rightHand: {
      position: [0.225, -0.215, -0.405],
      rotation: [0.16, 0.28, 0.44],
      wristBend: [0.05, 0.04, 0.0],
    },
    leftHand: {
      position: [-0.225, -0.215, -0.405],
      rotation: [0.16, -0.28, -0.44],
      wristBend: [0.05, -0.04, 0.0],
    },
    rightFingers: RELAXED_FINGER_POSE,
    leftFingers: RELAXED_FINGER_POSE,
    toolSocketOffset: [0, 0, 0],
    toolSocketRotation: [0, 0, 0],
  },

  // STONE AXE: Right hand tightly grips upper leather wrap; Left hand visibly supports lower leather wrap above hotbar!
  // Tool shaft runs along hand -X (exiting out thumb/index side) so all 10 fingers wrap cylindrically around shaft.
  axe: {
    category: 'axe',
    handleRadius: 0.0145,
    massKg: 2.1,
    twoHanded: true,
    rightHand: {
      position: [0.172, -0.072, -0.46],
      rotation: [0.16, 0.36, -1.92],
      wristBend: [-0.08, -0.08, 0.04],
    },
    leftHand: {
      position: [0.035, -0.178, -0.46],
      rotation: [0.18, -0.34, 1.24],
      wristBend: [-0.06, 0.08, -0.04],
    },
    rightFingers: buildHandleWrapPose(0.0145, {
      tightness: 1.08,
      thumbOpposition: 0.94,
      thumbPress: 1.04,
      cascade: 0.05,
    }),
    leftFingers: buildHandleWrapPose(0.0155, {
      tightness: 1.02,
      thumbOpposition: 0.9,
      thumbPress: 0.96,
      cascade: 0.04,
    }),
    toolSocketOffset: [0.0, -0.015, -0.022],
    toolSocketRotation: [0.06, 0.0, Math.PI / 2],
    leftSupportPointOnTool: [0, -0.108, 0],
    leftSupportWeight: 0.9,
  },

  // HAMMER / CAMP MALLET: Firm upright power grip with straight neutral wrist for driving strikes
  hammer: {
    category: 'hammer',
    handleRadius: 0.015,
    massKg: 1.45,
    twoHanded: false,
    rightHand: {
      position: [0.195, -0.135, -0.43],
      rotation: [0.14, 0.24, -1.52],
      wristBend: [-0.06, -0.08, 0.04],
    },
    leftHand: {
      position: [-0.225, -0.245, -0.41],
      rotation: [0.18, -0.32, -0.42],
      wristBend: [0.04, -0.05, 0],
    },
    rightFingers: buildHandleWrapPose(0.015, {
      tightness: 1.08,
      thumbOpposition: 0.96,
      thumbPress: 1.05,
      indexTightness: 1.02,
      cascade: 0.04,
    }),
    leftFingers: RELAXED_FINGER_POSE,
    toolSocketOffset: [0.0, -0.015, -0.022],
    toolSocketRotation: [0.04, 0.0, Math.PI / 2],
  },

  // SMALL KNIFE: Precision ergonomic carving/saber grip — steel drop-point blade rises cleanly above thumb & index
  knife: {
    category: 'knife',
    handleRadius: 0.013,
    massKg: 0.35,
    twoHanded: false,
    rightHand: {
      position: [0.166, -0.132, -0.412],
      rotation: [0.14, 0.38, -1.44],
      wristBend: [0.06, -0.1, 0.08],
    },
    leftHand: {
      position: [-0.228, -0.248, -0.41],
      rotation: [0.18, -0.34, -0.38],
      wristBend: [0.06, -0.04, 0.0],
    },
    rightFingers: KNIFE_RIGHT_FINGERS,
    leftFingers: RELAXED_FINGER_POSE,
    toolSocketOffset: [0.003, -0.014, -0.022],
    toolSocketRotation: [0.0, 0.16, 1.48],
  },

  // FISHING ROD: Right hand grips cork handle with sensitive index; Left hand operates the spinning reel crank!
  fishing_rod: {
    category: 'fishing_rod',
    handleRadius: 0.017,
    massKg: 0.85,
    twoHanded: true,
    rightHand: {
      position: [0.182, -0.155, -0.41],
      rotation: [0.14, 0.12, 0.52],
      wristBend: [0.08, -0.06, 0.04],
    },
    leftHand: {
      position: [0.015, -0.175, -0.48],
      rotation: [0.16, -0.66, -0.32],
      wristBend: [0.1, 0.08, -0.12],
    },
    rightFingers: FISHING_ROD_RIGHT_FINGERS,
    leftFingers: REEL_CRANK_PINCH_POSE,
    toolSocketOffset: [0.002, -0.02, -0.045],
    toolSocketRotation: [0.04, 0.02, 0.0],
    leftSupportPointOnTool: [-0.045, -0.022, -0.155],
    leftSupportWeight: 0.9,
  },

  // FISH (Raw & Cooked): Natural two-hand cradling/supporting grip clearly cradling the fish body!
  fish: {
    category: 'fish',
    handleRadius: 0.034,
    massKg: 0.95,
    twoHanded: true,
    rightHand: {
      position: [0.125, -0.155, -0.42],
      rotation: [0.16, 0.42, 0.08],
      wristBend: [0.14, 0.06, -0.22],
    },
    leftHand: {
      position: [-0.075, -0.165, -0.445],
      rotation: [0.16, -0.46, -0.08],
      wristBend: [0.14, -0.05, 0.22],
    },
    rightFingers: FISH_RIGHT_SUPPORT_FINGERS,
    leftFingers: FISH_LEFT_STEADY_FINGERS,
    toolSocketOffset: [-0.025, 0.026, -0.048],
    toolSocketRotation: [0.06, 0.85, 0.12],
    leftSupportPointOnTool: [0, -0.01, -0.065],
    leftSupportWeight: 0.62,
  },

  // WOODEN STICK / FETCH STICK / BRANCH / FIREWOOD: Open-handed cylindrical grip matching exact stick thickness
  stick: {
    category: 'stick',
    handleRadius: 0.0185,
    massKg: 0.65,
    twoHanded: false,
    rightHand: {
      position: [0.195, -0.138, -0.42],
      rotation: [0.16, 0.28, -1.48],
      wristBend: [0.04, -0.08, 0.04],
    },
    leftHand: {
      position: [-0.228, -0.245, -0.41],
      rotation: [0.16, -0.3, -0.42],
      wristBend: [0.05, -0.04, 0],
    },
    rightFingers: buildHandleWrapPose(0.0185, {
      tightness: 0.96,
      thumbOpposition: 0.86,
      thumbPress: 0.92,
      splayScale: 1.12,
      cascade: 0.06,
    }),
    leftFingers: RELAXED_FINGER_POSE,
    toolSocketOffset: [0.0, -0.018, -0.024],
    toolSocketRotation: [0.08, 0.0, Math.PI / 2],
  },

  // ROASTING STICK / COOKING OVER FIRE: Right hand turns wooden skewer; left hand steadies shaft above hotbar!
  roasting_stick: {
    category: 'roasting_stick',
    handleRadius: 0.0115,
    massKg: 0.55,
    twoHanded: true,
    rightHand: {
      position: [0.175, -0.162, -0.425],
      rotation: [0.06, 0.26, 0.48],
      wristBend: [0.06, 0.04, 0.08],
    },
    leftHand: {
      position: [-0.055, -0.182, -0.475],
      rotation: [0.14, -0.44, -0.32],
      wristBend: [0.08, -0.04, -0.08],
    },
    rightFingers: buildHandleWrapPose(0.0115, {
      tightness: 1.0,
      thumbOpposition: 0.84,
      thumbPress: 0.92,
      indexTightness: 0.9,
      cascade: 0.05,
    }),
    leftFingers: buildHandleWrapPose(0.0115, {
      tightness: 0.76,
      thumbOpposition: 0.78,
      thumbPress: 0.68,
      cascade: 0.05,
    }),
    toolSocketOffset: [0.002, -0.016, -0.042],
    toolSocketRotation: [0.02, 0.02, 0.0],
    leftSupportPointOnTool: [0, 0, -0.18],
    leftSupportWeight: 0.72,
  },

  // FIRE STARTER: Coordinated two-hand flint (left) & steel striker (right) grip clearly framed above hotbar!
  fire_starter: {
    category: 'fire_starter',
    handleRadius: 0.024,
    massKg: 0.45,
    twoHanded: true,
    rightHand: {
      position: [0.135, -0.155, -0.415],
      rotation: [0.22, 0.58, 0.28],
      wristBend: [0.08, -0.1, 0.08],
    },
    leftHand: {
      position: [-0.135, -0.155, -0.415],
      rotation: [0.22, -0.58, -0.28],
      wristBend: [0.08, 0.1, -0.08],
    },
    rightFingers: buildHandleWrapPose(0.018, {
      tightness: 0.96,
      thumbOpposition: 0.88,
      thumbPress: 0.94,
    }),
    leftFingers: SPHERICAL_FINGERS,
    toolSocketOffset: [0, -0.018, -0.044],
    toolSocketRotation: [0, 0, 0],
  },

  // SPHERICAL (Smooth Stone / Fresh Coconut): Palm-cupped grip with splayed fingers matching curvature
  spherical: {
    category: 'spherical',
    handleRadius: 0.044,
    massKg: 0.9,
    twoHanded: false,
    rightHand: {
      position: [0.185, -0.172, -0.415],
      rotation: [0.22, 0.34, 0.08],
      wristBend: [0.14, 0.04, -0.18],
    },
    leftHand: {
      position: [-0.225, -0.235, -0.405],
      rotation: [0.16, -0.3, -0.42],
      wristBend: [0.05, -0.04, 0],
    },
    rightFingers: SPHERICAL_FINGERS,
    leftFingers: RELAXED_FINGER_POSE,
    toolSocketOffset: [-0.008, 0.008, -0.058],
    toolSocketRotation: [0, 0, 0],
  },

  // CAMPFIRE GRILL RACK: Wide balanced two-hand rim grip
  grill: {
    category: 'grill',
    handleRadius: 0.012,
    massKg: 1.6,
    twoHanded: true,
    rightHand: {
      position: [0.14, -0.23, -0.42],
      rotation: [0.14, 0.42, 0.22],
      wristBend: [0.08, 0.0, 0.0],
    },
    leftHand: {
      position: [-0.12, -0.23, -0.42],
      rotation: [0.14, -0.42, -0.22],
      wristBend: [0.08, 0.0, 0.0],
    },
    rightFingers: buildHandleWrapPose(0.013, { tightness: 0.92, thumbOpposition: 0.8 }),
    leftFingers: buildHandleWrapPose(0.013, { tightness: 0.92, thumbOpposition: 0.8 }),
    toolSocketOffset: [-0.08, 0.01, -0.07],
    toolSocketRotation: [0.1, 0, 0],
    leftSupportPointOnTool: [-0.11, 0, 0],
    leftSupportWeight: 0.65,
  },

  // SOLAR SCOOTER HANDLEBARS: Dual-hand firm handlebar grip
  scooter: {
    category: 'scooter',
    handleRadius: 0.016,
    massKg: 0.5,
    twoHanded: true,
    rightHand: {
      position: [0.245, -0.255, -0.455],
      rotation: [0.06, 0.06, 0.16],
      wristBend: [-0.08, 0, 0],
    },
    leftHand: {
      position: [-0.245, -0.255, -0.455],
      rotation: [0.06, -0.06, -0.16],
      wristBend: [-0.08, 0, 0],
    },
    rightFingers: buildHandleWrapPose(0.016, { tightness: 1.0, thumbOpposition: 0.88 }),
    leftFingers: buildHandleWrapPose(0.016, { tightness: 1.0, thumbOpposition: 0.88 }),
    toolSocketOffset: [0, 0, 0],
    toolSocketRotation: [0, 0, 0],
  },
};

export interface GripController {
  resolveCategoryForItem: (itemId: ItemId | null, isRidingScooter?: boolean) => GripCategory;
  getProfile: (category: GripCategory) => ToolGripProfile;
  getProfileForItem: (itemId: ItemId | null, isRidingScooter?: boolean) => ToolGripProfile;
}

/**
 * Modular GripController: resolves the exact anatomical ToolGripProfile for any equipped item or interaction.
 */
export function createGripController(): GripController {
  const resolveCategoryForItem = (
    itemId: ItemId | null,
    isRidingScooter = false,
  ): GripCategory => {
    if (isRidingScooter) return 'scooter';
    if (!itemId) return 'relaxed';
    if (itemId === 'stone_axe') return 'axe';
    if (itemId === 'small_knife') return 'knife';
    if (itemId === 'fishing_rod') return 'fishing_rod';
    if (itemId === 'roasting_stick') return 'roasting_stick';
    if (itemId === 'fire_starter') return 'fire_starter';
    if (itemId === 'fetch_stick' || itemId === 'branch' || itemId === 'firewood') return 'stick';
    if (itemId === 'cooking_grill') return 'grill';
    if (itemId === 'stone' || itemId === 'coconut' || itemId === 'raw_crab' || itemId === 'cooked_crab') {
      return 'spherical';
    }
    if (ITEM_CATALOG[itemId]?.fishColor !== undefined) return 'fish';
    return 'relaxed';
  };

  const getProfile = (category: GripCategory): ToolGripProfile => TOOL_GRIP_PROFILES[category];

  const getProfileForItem = (itemId: ItemId | null, isRidingScooter = false): ToolGripProfile =>
    TOOL_GRIP_PROFILES[resolveCategoryForItem(itemId, isRidingScooter)];

  return {
    resolveCategoryForItem,
    getProfile,
    getProfileForItem,
  };
}
