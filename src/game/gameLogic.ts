import {
  CampfireData,
  CookingMethod,
  DogBehaviorState,
  DogStateData,
  InventorySlot,
  IslandSaveData,
  ItemDefinition,
  ItemId,
  TimePeriod,
  WeatherType,
} from './types';
import { FRESHWATER_SPOTS, HOUSE_CENTER } from './terrainMath';

export const SAVE_STORAGE_KEY = 'island_life_save_v1';

export const ITEM_CATALOG: Record<ItemId, ItemDefinition> = {
  stone_axe: {
    id: 'stone_axe',
    name: 'Stone Axe',
    category: 'tool',
    description: 'Hand-lashed basalt head on driftwood handle for chopping firewood.',
    roleClue: 'Chop drift logs & fallen palms',
    stackable: false,
    maxStack: 1,
    accentColor: '#9aa4ac',
  },
  small_knife: {
    id: 'small_knife',
    name: 'Small Knife',
    category: 'tool',
    description: 'Carving blade for preparing kindling, coconuts, and roasting skewers.',
    roleClue: 'Carve skewers & prepare fish',
    stackable: false,
    maxStack: 1,
    accentColor: '#c4cdd4',
  },
  fire_starter: {
    id: 'fire_starter',
    name: 'Fire Starter',
    category: 'tool',
    description: 'Flint stone and steel striker used to ignite kindled campfires.',
    roleClue: 'Ignite campfires',
    stackable: false,
    maxStack: 1,
    accentColor: '#f59e0b',
  },
  fishing_rod: {
    id: 'fishing_rod',
    name: 'Bamboo Fishing Rod',
    category: 'tool',
    description: 'Flexible tropical bamboo rod with cork grip and wooden spool.',
    roleClue: 'Cast into ocean waves',
    stackable: false,
    maxStack: 1,
    accentColor: '#d9a45b',
  },
  fetch_stick: {
    id: 'fetch_stick',
    name: 'Fetch Stick',
    category: 'gear',
    description: 'Smooth sun-bleached driftwood stick — Bodie’s favorite toy.',
    roleClue: 'Throw for dog fetch',
    stackable: false,
    maxStack: 1,
    accentColor: '#b88652',
  },
  branch: {
    id: 'branch',
    name: 'Small Branches',
    category: 'material',
    description: 'Dry fallen branches gathered along the shore and mountain trails.',
    roleClue: 'Kindling & craft skewers',
    stackable: true,
    maxStack: 30,
    accentColor: '#8d653e',
  },
  dry_leaves: {
    id: 'dry_leaves',
    name: 'Dry Palm Leaves',
    category: 'material',
    description: 'Crisp dried palm fronds that catch sparks quickly.',
    roleClue: 'Tinder for campfires',
    stackable: true,
    maxStack: 30,
    accentColor: '#c29947',
  },
  firewood: {
    id: 'firewood',
    name: 'Split Firewood',
    category: 'material',
    description: 'Dense seasoned timber logs that keep campfires warm into the night.',
    roleClue: 'Fuel lit campfires',
    stackable: true,
    maxStack: 20,
    accentColor: '#7a4d2b',
  },
  stone: {
    id: 'stone',
    name: 'Smooth Stones',
    category: 'material',
    description: 'Coastal basalt stones for building a circular campfire hearth.',
    roleClue: 'Build campfire ring',
    stackable: true,
    maxStack: 30,
    accentColor: '#7e878e',
  },
  fishing_line: {
    id: 'fishing_line',
    name: 'Braided Fishing Line',
    category: 'material',
    description: 'Spun coconut-husk twine for rigging a fishing rod.',
    roleClue: 'Attach to fishing rod',
    stackable: true,
    maxStack: 10,
    accentColor: '#d4cab2',
  },
  fish_hook: {
    id: 'fish_hook',
    name: 'Carved Bone Hook',
    category: 'material',
    description: 'Fine curved fishing hook tied to the end of the line.',
    roleClue: 'Attach to fishing rod',
    stackable: true,
    maxStack: 10,
    accentColor: '#e7e2d3',
  },
  cooking_grill: {
    id: 'cooking_grill',
    name: 'Campfire Grill Rack',
    category: 'gear',
    description: 'Simple tripod grate that sits over flames for even grilling.',
    roleClue: 'Place on lit campfire',
    stackable: true,
    maxStack: 5,
    accentColor: '#6d777e',
  },
  roasting_stick: {
    id: 'roasting_stick',
    name: 'Wooden Roasting Stick',
    category: 'gear',
    description: 'Whittled green-wood skewer for roasting fish directly over flames.',
    roleClue: 'Hold fish over campfire',
    stackable: true,
    maxStack: 10,
    accentColor: '#a67b4b',
  },
  coconut: {
    id: 'coconut',
    name: 'Fresh Coconut',
    category: 'food_cooked',
    description: 'Cool sweet coconut water and tender flesh.',
    roleClue: 'Eat (+22 Energy)',
    stackable: true,
    maxStack: 12,
    accentColor: '#78502e',
    energyRestore: 22,
  },
  raw_snapper: {
    id: 'raw_snapper',
    name: 'Raw Red Snapper',
    category: 'food_raw',
    description: 'Fresh coral-reef snapper glistening from the tide.',
    roleClue: 'Cook over campfire',
    stackable: true,
    maxStack: 10,
    accentColor: '#d95d4a',
    cookedId: 'cooked_snapper',
    fishColor: 0xd95d4a,
    fishLength: 0.42,
  },
  raw_trout: {
    id: 'raw_trout',
    name: 'Raw Coral Trout',
    category: 'food_raw',
    description: 'Spotted lagoon trout prized for its delicate flavor.',
    roleClue: 'Cook over campfire',
    stackable: true,
    maxStack: 10,
    accentColor: '#e07a5f',
    cookedId: 'cooked_trout',
    fishColor: 0xc95b42,
    fishLength: 0.46,
  },
  raw_mahi: {
    id: 'raw_mahi',
    name: 'Raw Golden Mahi-Mahi',
    category: 'food_raw',
    description: 'Iridescent turquoise-and-gold open-water catch.',
    roleClue: 'Cook over campfire',
    stackable: true,
    maxStack: 10,
    accentColor: '#d4a738',
    cookedId: 'cooked_mahi',
    fishColor: 0x4fb39b,
    fishLength: 0.56,
  },
  raw_trevally: {
    id: 'raw_trevally',
    name: 'Raw Bluefin Trevally',
    category: 'food_raw',
    description: 'Sleek silver-blue coastal swimmer.',
    roleClue: 'Cook over campfire',
    stackable: true,
    maxStack: 10,
    accentColor: '#5c94b8',
    cookedId: 'cooked_trevally',
    fishColor: 0x628fb0,
    fishLength: 0.48,
  },
  raw_seabass: {
    id: 'raw_seabass',
    name: 'Raw Silver Sea Bass',
    category: 'food_raw',
    description: 'Firm mild-flavored silver bass caught near rocky points.',
    roleClue: 'Cook over campfire',
    stackable: true,
    maxStack: 10,
    accentColor: '#9fb2be',
    cookedId: 'cooked_seabass',
    fishColor: 0x93a8b5,
    fishLength: 0.44,
  },
  raw_crab: {
    id: 'raw_crab',
    name: 'Fresh Beach Crab',
    category: 'food_raw',
    description: 'Lively coastal crab gathered along the warm sandy tide line.',
    roleClue: 'Cook over campfire',
    stackable: true,
    maxStack: 10,
    accentColor: '#c84b2c',
    cookedId: 'cooked_crab',
    fishColor: 0xc84b2c,
    fishLength: 0.28,
  },
  cooked_snapper: {
    id: 'cooked_snapper',
    name: 'Fire-Roasted Snapper',
    category: 'food_cooked',
    description: 'Crisp charred skin with smoky, flaky white meat.',
    roleClue: 'Eat (+38 Energy) or feed dog',
    stackable: true,
    maxStack: 10,
    accentColor: '#c97b36',
    fishColor: 0xb86b2b,
    fishLength: 0.42,
    energyRestore: 38,
  },
  cooked_trout: {
    id: 'cooked_trout',
    name: 'Grilled Coral Trout',
    category: 'food_cooked',
    description: 'Tender herb-scented lagoon trout seared over embers.',
    roleClue: 'Eat (+42 Energy) or feed dog',
    stackable: true,
    maxStack: 10,
    accentColor: '#c47230',
    fishColor: 0xb06227,
    fishLength: 0.46,
    energyRestore: 42,
  },
  cooked_mahi: {
    id: 'cooked_mahi',
    name: 'Seared Mahi-Mahi',
    category: 'food_cooked',
    description: 'Rich golden fillet roasted over tropical wood smoke.',
    roleClue: 'Eat (+52 Energy) or feed dog',
    stackable: true,
    maxStack: 10,
    accentColor: '#b9772a',
    fishColor: 0xae6e24,
    fishLength: 0.56,
    energyRestore: 52,
  },
  cooked_trevally: {
    id: 'cooked_trevally',
    name: 'Charred Bluefin Trevally',
    category: 'food_cooked',
    description: 'Hearty island meal with crisp golden edges.',
    roleClue: 'Eat (+45 Energy) or feed dog',
    stackable: true,
    maxStack: 10,
    accentColor: '#b36e2c',
    fishColor: 0xa66428,
    fishLength: 0.48,
    energyRestore: 45,
  },
  cooked_seabass: {
    id: 'cooked_seabass',
    name: 'Smoked Sea Bass',
    category: 'food_cooked',
    description: 'Delicate sea bass slowly roasted over glowing coals.',
    roleClue: 'Eat (+40 Energy) or feed dog',
    stackable: true,
    maxStack: 10,
    accentColor: '#ba7a36',
    fishColor: 0xa86f31,
    fishLength: 0.44,
    energyRestore: 40,
  },
  cooked_crab: {
    id: 'cooked_crab',
    name: 'Fire-Roasted Crab',
    category: 'food_cooked',
    description: 'Sweet, smoky island crab roasted over glowing driftwood embers.',
    roleClue: 'Eat (+36 Energy) or feed dog',
    stackable: true,
    maxStack: 10,
    accentColor: '#e05324',
    fishColor: 0xe04c1f,
    fishLength: 0.28,
    energyRestore: 36,
  },
  old_compass: {
    id: 'old_compass',
    name: 'Weathered Brass Compass',
    category: 'gear',
    description: 'Salt-tarnished maritime pocket compass recovered from the wrecked cargo hold.',
    roleClue: 'Shipwreck relic',
    stackable: false,
    maxStack: 1,
    accentColor: '#c9a04e',
  },
  ship_journal: {
    id: 'ship_journal',
    name: "Captain's Logbook",
    category: 'gear',
    description: 'Water-stained leather ship log detailing a tropical squall off the southwest shoals.',
    roleClue: 'Shipwreck discovery',
    stackable: false,
    maxStack: 1,
    accentColor: '#8f5434',
  },
  old_map: {
    id: 'old_map',
    name: 'Tattered Sea Chart',
    category: 'gear',
    description: 'Sun-faded nautical chart marking coastal currents and hidden coves around the island.',
    roleClue: 'Shipwreck discovery',
    stackable: false,
    maxStack: 1,
    accentColor: '#d9c08e',
  },
  tomato: {
    id: 'tomato',
    name: 'Vine Tomato',
    category: 'food_cooked',
    description: 'Juicy sun-ripened island tomatoes picked fresh from your garden bed.',
    roleClue: 'Eat (+20 Energy) or feed goats',
    stackable: true,
    maxStack: 16,
    accentColor: '#d93d2b',
    energyRestore: 20,
  },
  carrot: {
    id: 'carrot',
    name: 'Crisp Carrot',
    category: 'food_cooked',
    description: 'Sweet crunchy garden carrots pulled straight from rich dark island soil.',
    roleClue: 'Eat (+22 Energy) or treat goats',
    stackable: true,
    maxStack: 16,
    accentColor: '#e87a24',
    energyRestore: 22,
  },
  sweet_corn: {
    id: 'sweet_corn',
    name: 'Sweet Corn',
    category: 'food_cooked',
    description: 'Golden tropical sweet corn grown beside your wooden cabin.',
    roleClue: 'Eat (+28 Energy) or feed hens',
    stackable: true,
    maxStack: 16,
    accentColor: '#eab832',
    energyRestore: 28,
  },
  pineapple: {
    id: 'pineapple',
    name: 'Golden Pineapple',
    category: 'food_cooked',
    description: 'Fragrant tropical pineapple ripened in warm island sunshine.',
    roleClue: 'Eat (+34 Energy)',
    stackable: true,
    maxStack: 10,
    accentColor: '#e6a828',
    energyRestore: 34,
  },
  mango: {
    id: 'mango',
    name: 'Ripe Island Mango',
    category: 'food_cooked',
    description: 'Sweet golden-blushed mango picked from your backyard orchard tree.',
    roleClue: 'Eat (+30 Energy)',
    stackable: true,
    maxStack: 12,
    accentColor: '#f28b30',
    energyRestore: 30,
  },
  fresh_egg: {
    id: 'fresh_egg',
    name: 'Farm Fresh Egg',
    category: 'food_cooked',
    description: 'Warm speckled brown egg gathered straight from the wooden chicken coop.',
    roleClue: 'Eat (+24 Energy)',
    stackable: true,
    maxStack: 16,
    accentColor: '#e5caa4',
    energyRestore: 24,
  },
  goat_milk: {
    id: 'goat_milk',
    name: 'Fresh Goat Milk',
    category: 'food_cooked',
    description: 'Rich, creamy milk from your calm island dairy goats.',
    roleClue: 'Drink (+32 Energy)',
    stackable: true,
    maxStack: 10,
    accentColor: '#f5f1e6',
    energyRestore: 32,
  },
};

export const FISH_VARIETIES: { id: ItemId; weight: number }[] = [
  { id: 'raw_snapper', weight: 30 },
  { id: 'raw_seabass', weight: 25 },
  { id: 'raw_trout', weight: 20 },
  { id: 'raw_trevally', weight: 15 },
  { id: 'raw_mahi', weight: 10 },
];

export const HOTBAR_ORDER: ItemId[] = [
  'stone_axe',
  'small_knife',
  'fire_starter',
  'fishing_rod',
  'fetch_stick',
  'roasting_stick',
  'cooking_grill',
  'coconut',
];

export function createInitialInventory(): InventorySlot[] {
  return [
    { id: 'stone_axe', count: 1 },
    { id: 'small_knife', count: 1 },
    { id: 'fire_starter', count: 1 },
    { id: 'fishing_rod', count: 1 },
    { id: 'fetch_stick', count: 1 },
    { id: 'roasting_stick', count: 1 },
    { id: 'fishing_line', count: 1 },
    { id: 'fish_hook', count: 2 },
    { id: 'stone', count: 4 },
    { id: 'branch', count: 3 },
    { id: 'dry_leaves', count: 2 },
    { id: 'firewood', count: 2 },
    { id: 'coconut', count: 2 },
  ];
}

export function getItemCount(inventory: InventorySlot[], id: ItemId): number {
  const slot = inventory.find((s) => s.id === id);
  return slot ? slot.count : 0;
}

export function addItem(inventory: InventorySlot[], id: ItemId, amount = 1): InventorySlot[] {
  const def = ITEM_CATALOG[id];
  const next = inventory.map((s) => ({ ...s }));
  const existing = next.find((s) => s.id === id);
  if (existing) {
    existing.count = Math.min(def.maxStack, existing.count + amount);
  } else {
    next.push({ id, count: Math.min(def.maxStack, amount) });
  }
  return next;
}

export function consumeItem(
  inventory: InventorySlot[],
  id: ItemId,
  amount = 1,
): { ok: boolean; inventory: InventorySlot[] } {
  const existing = inventory.find((s) => s.id === id);
  if (!existing || existing.count < amount) {
    return { ok: false, inventory };
  }
  const next = inventory
    .map((s) => (s.id === id ? { ...s, count: s.count - amount } : { ...s }))
    .filter((s) => s.count > 0);
  return { ok: true, inventory: next };
}

export function isRawFish(id: ItemId | null | undefined): boolean {
  if (!id) return false;
  return ITEM_CATALOG[id]?.category === 'food_raw';
}

export function isEdibleFood(id: ItemId | null | undefined): boolean {
  if (!id) return false;
  return ITEM_CATALOG[id]?.category === 'food_cooked';
}

export function getHotbarSlots(inventory: InventorySlot[]): (InventorySlot | null)[] {
  // First 5 fixed core tool slots, slots 6..8 dynamically prioritize raw/cooked fish, grill/roasting stick, coconut
  const slots: (InventorySlot | null)[] = [];
  const coreTools: ItemId[] = [
    'stone_axe',
    'small_knife',
    'fire_starter',
    'fishing_rod',
    'fetch_stick',
  ];
  for (const id of coreTools) {
    const found = inventory.find((s) => s.id === id);
    slots.push(found ? { ...found } : null);
  }

  // Slot 6: Raw fish if player has any, else roasting stick
  const rawFish = inventory.find((s) => ITEM_CATALOG[s.id].category === 'food_raw');
  const roastingStick = inventory.find((s) => s.id === 'roasting_stick');
  slots.push(rawFish ? { ...rawFish } : roastingStick ? { ...roastingStick } : null);

  // Slot 7: Cooked fish if player has any, else coconut
  const cookedFish = inventory.find(
    (s) => ITEM_CATALOG[s.id].category === 'food_cooked' && s.id !== 'coconut',
  );
  const coconut = inventory.find((s) => s.id === 'coconut');
  slots.push(cookedFish ? { ...cookedFish } : coconut ? { ...coconut } : null);

  // Slot 8: Cooking grill if owned, else stone (for campfire building)
  const grill = inventory.find((s) => s.id === 'cooking_grill');
  const stone = inventory.find((s) => s.id === 'stone');
  slots.push(grill ? { ...grill } : stone ? { ...stone } : null);

  return slots;
}

export interface CraftRecipe {
  id: string;
  name: string;
  description: string;
  outputId: ItemId | 'rig_rod';
  outputCount: number;
  ingredients: { id: ItemId; count: number }[];
}

export const CRAFT_RECIPES: CraftRecipe[] = [
  {
    id: 'craft_grill',
    name: 'Campfire Grill Rack',
    description: 'Lash green branches and flat stones into a simple grill rack for a lit campfire.',
    outputId: 'cooking_grill',
    outputCount: 1,
    ingredients: [
      { id: 'branch', count: 2 },
      { id: 'stone', count: 2 },
    ],
  },
  {
    id: 'craft_skewer',
    name: 'Wooden Roasting Stick',
    description: 'Whittle a smooth roasting stick to hold fish over flames by hand.',
    outputId: 'roasting_stick',
    outputCount: 1,
    ingredients: [{ id: 'branch', count: 1 }],
  },
  {
    id: 'craft_firewood',
    name: 'Bundle Firewood',
    description: 'Trim and bind fallen branches into burning firewood.',
    outputId: 'firewood',
    outputCount: 2,
    ingredients: [{ id: 'branch', count: 3 }],
  },
  {
    id: 'craft_line',
    name: 'Braided Fishing Line',
    description: 'Twist dry palm fibers into strong fishing line.',
    outputId: 'fishing_line',
    outputCount: 1,
    ingredients: [{ id: 'dry_leaves', count: 2 }],
  },
  {
    id: 'rig_rod',
    name: 'Attach Line & Hook to Rod',
    description: 'Rig your bamboo fishing rod with braided line and a carved hook.',
    outputId: 'rig_rod',
    outputCount: 1,
    ingredients: [
      { id: 'fishing_line', count: 1 },
      { id: 'fish_hook', count: 1 },
    ],
  },
];

export function canCraftRecipe(inventory: InventorySlot[], recipe: CraftRecipe): boolean {
  return recipe.ingredients.every((ing) => getItemCount(inventory, ing.id) >= ing.count);
}

export function applyCraftRecipe(
  inventory: InventorySlot[],
  recipe: CraftRecipe,
): { ok: boolean; inventory: InventorySlot[]; riggedRod: boolean } {
  if (!canCraftRecipe(inventory, recipe)) {
    return { ok: false, inventory, riggedRod: false };
  }
  let next = inventory;
  for (const ing of recipe.ingredients) {
    const res = consumeItem(next, ing.id, ing.count);
    if (!res.ok) return { ok: false, inventory, riggedRod: false };
    next = res.inventory;
  }
  if (recipe.outputId === 'rig_rod') {
    return { ok: true, inventory: next, riggedRod: true };
  }
  next = addItem(next, recipe.outputId, recipe.outputCount);
  return { ok: true, inventory: next, riggedRod: false };
}

/**
 * Campfire construction state machine:
 * 1. Start stone ring (4 stones) -> stage = 'stones'
 * 2. Place branches (3) & dry leaves (2) -> stage = 'kindling'
 * 3. Ignite with Fire Starter -> stage = 'lit', fuel = 75
 */
export function advanceCampfireConstruction(
  campfire: CampfireData,
  inventory: InventorySlot[],
  equippedId: ItemId | null,
): {
  changed: boolean;
  campfire: CampfireData;
  inventory: InventorySlot[];
  message: string;
} {
  if (campfire.stage === 'stones') {
    if (getItemCount(inventory, 'branch') < 3 || getItemCount(inventory, 'dry_leaves') < 2) {
      return {
        changed: false,
        campfire,
        inventory,
        message: 'Need 3 Small Branches and 2 Dry Leaves to lay kindling.',
      };
    }
    let nextInv = consumeItem(inventory, 'branch', 3).inventory;
    nextInv = consumeItem(nextInv, 'dry_leaves', 2).inventory;
    return {
      changed: true,
      campfire: { ...campfire, stage: 'kindling' },
      inventory: nextInv,
      message: 'Arranged branches and dry leaves inside the stone ring. Use Fire Starter to ignite.',
    };
  }

  if (campfire.stage === 'kindling') {
    if (equippedId !== 'fire_starter' && getItemCount(inventory, 'fire_starter') < 1) {
      return {
        changed: false,
        campfire,
        inventory,
        message: 'Equip your Fire Starter to spark the kindling.',
      };
    }
    return {
      changed: true,
      campfire: { ...campfire, stage: 'lit', fuel: 80 },
      inventory,
      message: 'Campfire ignited! Warm flames crackle into life.',
    };
  }

  // Already lit -> add firewood if available
  if (getItemCount(inventory, 'firewood') >= 1 && campfire.fuel < 95) {
    const nextInv = consumeItem(inventory, 'firewood', 1).inventory;
    return {
      changed: true,
      campfire: { ...campfire, fuel: Math.min(100, campfire.fuel + 35) },
      inventory: nextInv,
      message: 'Added split firewood to the campfire.',
    };
  }

  return {
    changed: false,
    campfire,
    inventory,
    message: 'Campfire is burning warmly.',
  };
}

export function pickRandomFish(randVal: number): ItemId {
  const total = FISH_VARIETIES.reduce((acc, f) => acc + f.weight, 0);
  let r = Math.max(0, Math.min(0.9999, randVal)) * total;
  for (const fish of FISH_VARIETIES) {
    r -= fish.weight;
    if (r <= 0) return fish.id;
  }
  return 'raw_snapper';
}

export function stepCookingProgress(
  campfire: CampfireData,
  dt: number,
): { campfire: CampfireData; justFinished: boolean } {
  if (campfire.stage !== 'lit' || !campfire.cooking || campfire.cooking.done) {
    return { campfire, justFinished: false };
  }
  const rate =
    campfire.cooking.method === 'grill'
      ? 0.14
      : campfire.cooking.method === 'stick'
        ? 0.16
        : 0.12;
  const nextProgress = Math.min(1, campfire.cooking.progress + dt * rate);
  const done = nextProgress >= 1;
  return {
    campfire: {
      ...campfire,
      cooking: {
        ...campfire.cooking,
        progress: nextProgress,
        done,
      },
    },
    justFinished: done && !campfire.cooking.done,
  };
}

export function startCookingOnCampfire(
  campfire: CampfireData,
  fishId: ItemId,
  method: CookingMethod,
): { ok: boolean; campfire: CampfireData; reason?: string } {
  if (campfire.stage !== 'lit') {
    return { ok: false, campfire, reason: 'Light the campfire first.' };
  }
  if (campfire.cooking) {
    return { ok: false, campfire, reason: 'Something is already cooking over this fire.' };
  }
  if (!isRawFish(fishId)) {
    return { ok: false, campfire, reason: 'Hold a raw fish to cook it.' };
  }
  return {
    ok: true,
    campfire: {
      ...campfire,
      cooking: {
        fishId,
        method: campfire.hasGrill && method === 'direct' ? 'grill' : method,
        progress: 0,
        done: false,
      },
    },
  };
}

/**
 * Pure Dog Companion AI decision rule.
 */
export function chooseNextDogBehavior(params: {
  dog: DogStateData;
  playerPos: { x: number; z: number };
  litCampfire: { x: number; z: number } | null;
  timeOfDay: number;
  hasActiveFetchTarget: boolean;
  playerCalled: boolean;
  randVal: number;
  playerIsSeated?: boolean;
  playerIdleTime?: number;
}): DogBehaviorState {
  const {
    dog,
    playerPos,
    litCampfire,
    timeOfDay,
    hasActiveFetchTarget,
    playerCalled,
    randVal,
    playerIsSeated = false,
    playerIdleTime = 0,
  } = params;

  if (hasActiveFetchTarget) return 'FETCH';
  if (playerCalled) return 'GREET_PET';

  const distToPlayer = Math.hypot(dog.x - playerPos.x, dog.z - playerPos.z);
  const isNight = timeOfDay >= 21.0 || timeOfDay < 5.5;

  // If player wandered far, always follow companion
  if (distToPlayer > 18) return 'FOLLOW';

  // If thirsty and freshwater exists nearby
  if (dog.thirst > 72) return 'DRINK_WATER';

  // If player is relaxed near a lit campfire, sit or lie beside the fire
  if (litCampfire) {
    const playerToFire = Math.hypot(playerPos.x - litCampfire.x, playerPos.z - litCampfire.z);
    if (playerToFire < 11) {
      return 'SIT_CAMPFIRE';
    }
  }

  // At night near the wooden house, sleep on the porch/beside the cabin
  const playerToHouse = Math.hypot(playerPos.x - HOUSE_CENTER.x, playerPos.z - HOUSE_CENTER.z);
  if (isNight && playerToHouse < 13) {
    return 'SLEEP_HOUSE';
  }

  // Sit or lie comfortably when the player is seated or resting nearby
  if (playerIsSeated && distToPlayer < 8) {
    return randVal > 0.45 ? 'GREET_PET' : 'LIE_DOWN';
  }

  // When the player stands still / idle nearby, naturally sniff, wander gently, or lie down
  if (playerIdleTime > 4.5 && distToPlayer < 9) {
    if (randVal < 0.34) return 'SNIFF';
    if (randVal < 0.62) return 'LIE_DOWN';
    if (randVal < 0.84) return 'PLAY_ROAM';
    return 'GREET_PET';
  }

  // Happy playful bursts when player is exploring outside
  if (dog.happiness > 60 && distToPlayer < 10 && randVal > 0.72) {
    return 'PLAY_ROAM';
  }

  return 'FOLLOW';
}

export interface ObstacleCircle {
  x: number;
  z: number;
  radius: number;
}

export interface ObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isDoor?: boolean;
}

/**
 * Pure collision-avoidance steering & resolution for the dog companion against trees, rocks, and walls.
 */
export function resolveDogObstacles(
  x: number,
  z: number,
  dogRadius: number,
  circles: readonly ObstacleCircle[],
  boxes: readonly ObstacleBox[],
  doorOpen: boolean,
): { x: number; z: number } {
  let outX = x;
  let outZ = z;

  for (const box of boxes) {
    if (box.isDoor && doorOpen) continue;
    const cx = Math.max(box.minX, Math.min(outX, box.maxX));
    const cz = Math.max(box.minZ, Math.min(outZ, box.maxZ));
    const dx = outX - cx;
    const dz = outZ - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < dogRadius * dogRadius) {
      const d = Math.sqrt(dSq);
      if (d > 0.0001) {
        const push = dogRadius - d;
        outX += (dx / d) * push;
        outZ += (dz / d) * push;
      } else {
        // Inside AABB: push out along nearest face
        const dLeft = Math.abs(outX - box.minX);
        const dRight = Math.abs(box.maxX - outX);
        const dTop = Math.abs(outZ - box.minZ);
        const dBot = Math.abs(box.maxZ - outZ);
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) outX = box.minX - dogRadius;
        else if (m === dRight) outX = box.maxX + dogRadius;
        else if (m === dTop) outZ = box.minZ - dogRadius;
        else outZ = box.maxZ + dogRadius;
      }
    }
  }

  for (const obs of circles) {
    const minDist = obs.radius + dogRadius;
    const dx = outX - obs.x;
    const dz = outZ - obs.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDist * minDist && dSq > 0.00001) {
      const d = Math.sqrt(dSq);
      const push = minDist - d;
      outX += (dx / d) * push;
      outZ += (dz / d) * push;
    }
  }

  return { x: outX, z: outZ };
}

export function getNearestFreshwaterTarget(x: number, z: number): { x: number; z: number } {
  let best: (typeof FRESHWATER_SPOTS)[number] = FRESHWATER_SPOTS[0];
  let bestD = Infinity;
  for (const spot of FRESHWATER_SPOTS) {
    const d = Math.hypot(x - spot.x, z - spot.z);
    if (d < bestD) {
      bestD = d;
      best = spot;
    }
  }
  // Stand at water edge
  const dx = x - best.x;
  const dz = z - best.z;
  const len = Math.hypot(dx, dz) || 1;
  return {
    x: best.x + (dx / len) * (best.radius + 0.4),
    z: best.z + (dz / len) * (best.radius + 0.4),
  };
}

export function getTimePeriod(timeOfDay: number): TimePeriod {
  const h = ((timeOfDay % 24) + 24) % 24;
  if (h >= 5.5 && h < 10.5) return 'Morning';
  if (h >= 10.5 && h < 16.5) return 'Afternoon';
  if (h >= 16.5 && h < 19.75) return 'Evening';
  return 'Night';
}

export function formatTimeOfDay(timeOfDay: number): string {
  const wrapped = ((timeOfDay % 24) + 24) % 24;
  const hours = Math.floor(wrapped);
  const mins = Math.floor((wrapped - hours) * 60);
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  const suffix = hours < 12 ? 'AM' : 'PM';
  return `${h12}:${mins.toString().padStart(2, '0')} ${suffix}`;
}

export interface WeatherProfile {
  windStrength: number;
  rainIntensity: number;
  cloudCover: number;
  fogDensity: number;
  lightningChance: number;
}

export function getWeatherProfile(weather: WeatherType): WeatherProfile {
  switch (weather) {
    case 'sunny':
      return {
        windStrength: 0.35,
        rainIntensity: 0,
        cloudCover: 0.15,
        fogDensity: 0.0028,
        lightningChance: 0,
      };
    case 'cloudy':
      return {
        windStrength: 0.58,
        rainIntensity: 0,
        cloudCover: 0.72,
        fogDensity: 0.0045,
        lightningChance: 0,
      };
    case 'rain':
      return {
        windStrength: 0.85,
        rainIntensity: 0.72,
        cloudCover: 0.9,
        fogDensity: 0.0068,
        lightningChance: 0,
      };
    case 'thunderstorm':
      return {
        windStrength: 1.35,
        rainIntensity: 1.0,
        cloudCover: 1.0,
        fogDensity: 0.0092,
        lightningChance: 0.14,
      };
  }
}

export function serializeSaveData(data: IslandSaveData): string {
  return JSON.stringify(data);
}

export function parseSaveData(raw: string | null): IslandSaveData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<IslandSaveData>;
    if (
      parsed.version !== 1 ||
      !parsed.player ||
      typeof parsed.player.x !== 'number' ||
      !Array.isArray(parsed.inventory)
    ) {
      return null;
    }
    return parsed as IslandSaveData;
  } catch {
    return null;
  }
}
