export const SunExposure = {
  FULL_SUN: 'FULL_SUN',
  PART_SUN: 'PART_SUN',
  PART_SHADE: 'PART_SHADE',
  FULL_SHADE: 'FULL_SHADE',
} as const;
export type SunExposure = (typeof SunExposure)[keyof typeof SunExposure];

export const BedShape = {
  RECTANGLE: 'RECTANGLE',
  L_SHAPE: 'L_SHAPE',
  CUSTOM: 'CUSTOM',
} as const;
export type BedShape = (typeof BedShape)[keyof typeof BedShape];

export const PlantCategory = {
  WARM_SEASON: 'WARM_SEASON',
  COOL_SEASON: 'COOL_SEASON',
  HERB: 'HERB',
  FLOWER: 'FLOWER',
  PERENNIAL: 'PERENNIAL',
} as const;
export type PlantCategory = (typeof PlantCategory)[keyof typeof PlantCategory];

export const PlantLifeCycle = {
  ANNUAL: 'ANNUAL',
  BIENNIAL: 'BIENNIAL',
  PERENNIAL: 'PERENNIAL',
  UNKNOWN: 'UNKNOWN',
} as const;
export type PlantLifeCycle = (typeof PlantLifeCycle)[keyof typeof PlantLifeCycle];

export const WaterNeeds = {
  LOW: 'LOW',
  MODERATE: 'MODERATE',
  HIGH: 'HIGH',
} as const;
export type WaterNeeds = (typeof WaterNeeds)[keyof typeof WaterNeeds];

export const PlantingStatus = {
  PLANNED: 'PLANNED',
  STARTED_INDOORS: 'STARTED_INDOORS',
  TRANSPLANTED: 'TRANSPLANTED',
  DIRECT_SOWN: 'DIRECT_SOWN',
  HARVESTING: 'HARVESTING',
  COMPLETED: 'COMPLETED',
} as const;
export type PlantingStatus = (typeof PlantingStatus)[keyof typeof PlantingStatus];

export const TaskCategory = {
  SEED_START: 'SEED_START',
  HARDEN_OFF: 'HARDEN_OFF',
  PLANT: 'PLANT',
  WATER: 'WATER',
  FERTILIZE: 'FERTILIZE',
  PRUNE: 'PRUNE',
  HARVEST: 'HARVEST',
  BED_PREP: 'BED_PREP',
} as const;
export type TaskCategory = (typeof TaskCategory)[keyof typeof TaskCategory];
