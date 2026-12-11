import { HOUSE_CENTER, groundHeightAt } from './terrainMath';
import type { ItemId } from './types';

/**
 * Spatial specifications for the two nearby island farms:
 * 1. Veggie & Fruit Farm: West side of the wooden cabin, guarded by spike-wire (barbed-wire) perimeter fencing
 *    with an interactive wooden swing gate facing the cabin.
 * 2. Chicken & Goat Farm: Northeast grassy meadow just behind the cabin, enclosed by rustic split-rail timber
 *    fencing with a chicken coop, goat shelter, water/hay troughs, and interactive pasture gate.
 */
export const VEGGIE_FARM_SPEC = {
  centerX: HOUSE_CENTER.x - 11.8, // -11.8 (3.0m west of cabin wall)
  centerZ: HOUSE_CENTER.z - 1.2, // 12.8 (aligned right alongside the cabin)
  width: 9.2, // X span: [-16.4, -7.2]
  depth: 8.4, // Z span: [8.6, 17.0]
  gateSide: 'east' as const, // Faces directly toward wooden cabin
  gateWidth: 1.55,
  fenceHeight: 1.48,
} as const;

export const ANIMAL_FARM_SPEC = {
  centerX: HOUSE_CENTER.x + 9.2, // +9.2 (northeast grassy meadow behind cabin & scooter shed)
  centerZ: HOUSE_CENTER.z - 10.8, // +3.2 (2.6m north of cabin back wall)
  width: 11.4, // X span: [3.5, 14.9]
  depth: 9.6, // Z span: [-1.6, 8.0]
  gateSide: 'south' as const, // Faces directly toward cabin backyard
  gateWidth: 1.75,
  fenceHeight: 1.18,
} as const;

export interface FarmBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function getVeggieFarmBounds(margin = 0): FarmBounds {
  return {
    minX: VEGGIE_FARM_SPEC.centerX - VEGGIE_FARM_SPEC.width * 0.5 - margin,
    maxX: VEGGIE_FARM_SPEC.centerX + VEGGIE_FARM_SPEC.width * 0.5 + margin,
    minZ: VEGGIE_FARM_SPEC.centerZ - VEGGIE_FARM_SPEC.depth * 0.5 - margin,
    maxZ: VEGGIE_FARM_SPEC.centerZ + VEGGIE_FARM_SPEC.depth * 0.5 + margin,
  };
}

export function getAnimalFarmBounds(margin = 0): FarmBounds {
  return {
    minX: ANIMAL_FARM_SPEC.centerX - ANIMAL_FARM_SPEC.width * 0.5 - margin,
    maxX: ANIMAL_FARM_SPEC.centerX + ANIMAL_FARM_SPEC.width * 0.5 + margin,
    minZ: ANIMAL_FARM_SPEC.centerZ - ANIMAL_FARM_SPEC.depth * 0.5 - margin,
    maxZ: ANIMAL_FARM_SPEC.centerZ + ANIMAL_FARM_SPEC.depth * 0.5 + margin,
  };
}

/**
 * Pure footprint exclusion check used by vegetation & rock generators so no wild trees,
 * shrubs, wild grass, or boulders ever clip inside either farm.
 */
export function isInsideAnyFarmFootprint(x: number, z: number, margin = 0): boolean {
  const vf = getVeggieFarmBounds(margin);
  if (x >= vf.minX && x <= vf.maxX && z >= vf.minZ && z <= vf.maxZ) return true;
  const af = getAnimalFarmBounds(margin);
  if (x >= af.minX && x <= af.maxX && z >= af.minZ && z <= af.maxZ) return true;
  return false;
}

export type CropSpecies = 'tomato' | 'carrot' | 'sweet_corn' | 'pineapple' | 'mango';

export interface CropPlotState {
  id: string;
  species: CropSpecies;
  itemId: ItemId;
  label: string;
  yieldCount: number;
  x: number;
  y: number;
  z: number;
  /** Growth progress 0..1 (1 = fully ripe and ready to harvest!) */
  growth: number;
  regrowSeconds: number;
}

/**
 * Pure crop regrowth integrator: advances unripe crops toward 1.0 over time (faster during rain/daylight).
 */
export function stepCropGrowth(
  plot: CropPlotState,
  dt: number,
  isRaining: boolean,
): CropPlotState {
  if (plot.growth >= 1) return plot;
  const rainBoost = isRaining ? 1.45 : 1.0;
  const nextGrowth = Math.min(1, plot.growth + (dt / Math.max(10, plot.regrowSeconds)) * rainBoost);
  return { ...plot, growth: nextGrowth };
}

/**
 * Pure crop harvest action: returns yield if ripe (>= 0.99) and resets growth to sprouted state (0.14).
 */
export function harvestCropPlot(plot: CropPlotState): {
  harvested: boolean;
  nextPlot: CropPlotState;
  itemId: ItemId;
  amount: number;
} {
  if (plot.growth < 0.99) {
    return { harvested: false, nextPlot: plot, itemId: plot.itemId, amount: 0 };
  }
  return {
    harvested: true,
    nextPlot: { ...plot, growth: 0.14 },
    itemId: plot.itemId,
    amount: plot.yieldCount,
  };
}

/**
 * Pure containment solver keeping chickens and goats comfortably inside the pasture fence
 * (and outside the coop/shelter solid back corners) while roaming freely.
 */
export function clampAnimalToPasture(
  x: number,
  z: number,
  padding = 0.72,
): { x: number; z: number; hitBoundary: boolean } {
  const b = getAnimalFarmBounds(-padding);
  const cx = Math.max(b.minX, Math.min(b.maxX, x));
  const cz = Math.max(b.minZ, Math.min(b.maxZ, z));
  return {
    x: cx,
    z: cz,
    hitBoundary: cx !== x || cz !== z,
  };
}

/**
 * Returns default world-space crop plot descriptors inside the spike-wire Veggie & Fruit Farm.
 */
export function createInitialCropPlots(): CropPlotState[] {
  const cx = VEGGIE_FARM_SPEC.centerX;
  const cz = VEGGIE_FARM_SPEC.centerZ;
  const raw: Array<{
    id: string;
    species: CropSpecies;
    itemId: ItemId;
    label: string;
    yieldCount: number;
    dx: number;
    dz: number;
    regrowSeconds: number;
  }> = [
    // Front-south raised timber bed (Tomatoes & Carrots)
    { id: 'crop_tomato_1', species: 'tomato', itemId: 'tomato', label: 'Vine Tomatoes', yieldCount: 2, dx: -2.0, dz: 1.95, regrowSeconds: 55 },
    { id: 'crop_carrot_1', species: 'carrot', itemId: 'carrot', label: 'Crisp Carrots', yieldCount: 2, dx: 0.55, dz: 1.95, regrowSeconds: 50 },
    // Middle raised timber bed (Sweet Corn & Tropical Pineapples)
    { id: 'crop_corn_1', species: 'sweet_corn', itemId: 'sweet_corn', label: 'Sweet Corn', yieldCount: 2, dx: -2.0, dz: -0.25, regrowSeconds: 60 },
    { id: 'crop_pineapple_1', species: 'pineapple', itemId: 'pineapple', label: 'Golden Pineapple', yieldCount: 1, dx: 0.55, dz: -0.25, regrowSeconds: 65 },
    // North orchard fruit row (Two dwarf tropical mango trees)
    { id: 'crop_mango_1', species: 'mango', itemId: 'mango', label: 'Ripe Island Mangoes', yieldCount: 2, dx: -2.2, dz: -2.45, regrowSeconds: 70 },
    { id: 'crop_mango_2', species: 'mango', itemId: 'mango', label: 'Sun-Sweet Mangoes', yieldCount: 2, dx: 1.15, dz: -2.45, regrowSeconds: 70 },
  ];

  return raw.map((r) => {
    const x = cx + r.dx;
    const z = cz + r.dz;
    return {
      id: r.id,
      species: r.species,
      itemId: r.itemId,
      label: r.label,
      yieldCount: r.yieldCount,
      x,
      y: groundHeightAt(x, z),
      z,
      growth: 1.0,
      regrowSeconds: r.regrowSeconds,
    };
  });
}
