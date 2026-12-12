import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  PlantCategory,
  PlantLifeCycle,
  SunExposure,
  WaterNeeds,
} from '../src/lib/domain-enums';
import {
  PlantCategory as PlantCategoryValue,
  PlantLifeCycle as PlantLifeCycleValue,
  SunExposure as SunExposureValue,
  WaterNeeds as WaterNeedsValue,
} from '../src/lib/domain-enums';

const catalogDirectory = join(process.cwd(), 'data', 'plant-variety-database');

export type CatalogRow = Record<string, string>;

export function readCatalogCsv(fileName: string): CatalogRow[] {
  const contents = readFileSync(join(catalogDirectory, fileName), 'utf8').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < contents.length; index += 1) {
    const character = contents[index];
    if (quoted) {
      if (character === '"' && contents[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && contents[index + 1] === '\n') index += 1;
      row.push(field);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const [headers, ...records] = rows;
  if (!headers) throw new Error(`Catalog CSV has no header: ${fileName}`);

  return records.map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']))
  );
}

export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function averageNumber(value: string): number | null {
  const matches = value.replace(/[–—]/g, '-').match(/\d+(?:\.\d+)?/g);
  if (!matches?.length) return null;
  const numbers = matches.slice(0, 2).map(Number);
  return Math.round(numbers.reduce((sum, number) => sum + number, 0) / numbers.length);
}

function spacingInCentimeters(value: string): number | null {
  const inches = averageNumber(value);
  if (inches === null) return null;
  if (/\b(cm|centimeters?)\b/i.test(value)) return Math.max(1, inches);
  if (/\b(feet|foot|ft)\b/i.test(value)) return Math.max(1, Math.round(inches * 30.48));
  if (/\b(inches|inch|in)\b|["″]/i.test(value)) return Math.max(1, Math.round(inches * 2.54));
  return null;
}

function parseCategory(row: CatalogRow): PlantCategory {
  const category = row.category.toLowerCase();
  if (category === 'herb') return PlantCategoryValue.HERB;
  if (category === 'flower' || category === 'native-wildflower') return PlantCategoryValue.FLOWER;

  const season = row.growing_season.toLowerCase();
  if (season.includes('warm')) return PlantCategoryValue.WARM_SEASON;
  if (season.includes('cool') || category === 'microgreen') return PlantCategoryValue.COOL_SEASON;
  if (['tomato', 'pepper', 'bean', 'squash', 'melon', 'corn', 'cucumber', 'eggplant'].includes(category)) {
    return PlantCategoryValue.WARM_SEASON;
  }
  if (['lettuce', 'brassica', 'root-vegetable', 'allium', 'pea'].includes(category)) {
    return PlantCategoryValue.COOL_SEASON;
  }
  return PlantCategoryValue.PERENNIAL;
}

function parseLifeCycle(row: CatalogRow): PlantLifeCycle {
  // Explicit per-variety life cycle from varieties.csv; fall back to
  // growing-season text / category heuristics when it is missing.
  const explicitLifeCycle = (row.life_cycle ?? '').trim().toLowerCase();
  const explicit: Record<string, PlantLifeCycle> = {
    annual: PlantLifeCycleValue.ANNUAL,
    biennial: PlantLifeCycleValue.BIENNIAL,
    perennial: PlantLifeCycleValue.PERENNIAL
  };
  if (explicit[explicitLifeCycle]) return explicit[explicitLifeCycle];

  const season = row.growing_season.toLowerCase();
  if (/\bbiennial\b/.test(season)) return PlantLifeCycleValue.BIENNIAL;
  if (/\bperennial\b/.test(season)) return PlantLifeCycleValue.PERENNIAL;
  if (/\bannual\b/.test(season)) return PlantLifeCycleValue.ANNUAL;
  if (['berry', 'fruit-tree', 'nut-tree', 'ornamental-tree', 'shade-tree', 'rose', 'shrub'].includes(row.category.toLowerCase())) {
    return PlantLifeCycleValue.PERENNIAL;
  }
  return PlantLifeCycleValue.UNKNOWN;
}

function parseSunExposure(value: string): SunExposure | null {
  const normalized = value.toLowerCase().replace(/[_-]+/g, ' ');
  if (normalized.includes('full sun')) return SunExposureValue.FULL_SUN;
  if (normalized.includes('full shade')) return SunExposureValue.FULL_SHADE;
  if (normalized.includes('partial shade') || normalized.includes('part shade')) {
    return SunExposureValue.PART_SHADE;
  }
  if (normalized.includes('partial sun') || normalized.includes('part sun')) {
    return SunExposureValue.PART_SUN;
  }
  return null;
}

function parseWaterNeeds(value: string): WaterNeeds | null {
  const normalized = value.toLowerCase();
  if (normalized.includes('high')) return WaterNeedsValue.HIGH;
  if (
    normalized.includes('low') ||
    normalized.includes('drought tolerant') ||
    (normalized.includes('dry') && !normalized.includes('moist'))
  ) {
    return WaterNeedsValue.LOW;
  }
  if (
    (normalized.includes('moist') && normalized.includes('dry')) ||
    normalized.includes('moderate') ||
    normalized.includes('medium') ||
    normalized.includes('regular') ||
    normalized.includes('consistent moisture') ||
    normalized.includes('moist')
  ) {
    return WaterNeedsValue.MODERATE;
  }
  return null;
}

function soilPhFromText(value: string): string | null {
  const normalized = value.replace(/[–—�]/g, '-');
  const match = normalized.match(
    /\bpH\s*(?:[:=]\s*)?(\d{1,2}(?:\.\d+)?)(?:\s*-\s*(\d{1,2}(?:\.\d+)?))?/i
  );
  if (!match) return null;

  const minimum = Number(match[1]);
  const maximum = Number(match[2] ?? match[1]);
  if (minimum < 0 || maximum > 14 || minimum > maximum) return null;
  return match[2] ? `${match[1]}-${match[2]}` : match[1];
}

export function loadPlantCatalog() {
  const varieties = readCatalogCsv('varieties.csv');
  const calendars = readCatalogCsv('planting_calendar.csv');
  const companions = readCatalogCsv('companion_plants.csv');
  const sources = readCatalogCsv('sources.csv');
  const careOverrides = readCatalogCsv('care-overrides.csv');

  const calendarsById = new Map<string, Record<string, CatalogRow>>();
  for (const calendar of calendars) {
    const zones = calendarsById.get(calendar.variety_id) ?? {};
    zones[calendar.usda_zone] = calendar;
    calendarsById.set(calendar.variety_id, zones);
  }

  const companionsById = new Map<string, { companions: Set<string>; antagonists: Set<string> }>();
  for (const relation of companions) {
    const terms = companionsById.get(relation.variety_id) ?? {
      companions: new Set<string>(),
      antagonists: new Set<string>(),
    };
    const term = slugify(relation.companion_name);
    if (term) {
      if (relation.relationship.toLowerCase() === 'beneficial') terms.companions.add(term);
      else if (relation.relationship.toLowerCase() === 'harmful') terms.antagonists.add(term);
    }
    companionsById.set(relation.variety_id, terms);
  }

  const sourcesById = new Map<string, CatalogRow[]>();
  for (const source of sources) {
    const entries = sourcesById.get(source.variety_id) ?? [];
    entries.push(source);
    sourcesById.set(source.variety_id, entries);
  }

  const careOverridesById = new Map(
    careOverrides.map((override) => [override.variety_id, override])
  );

  return varieties.map((row) => {
    const sourceId = row.id;
    const slug = `windriver-${slugify(row.slug)}-${sourceId}`;
    const relation = companionsById.get(sourceId);
    const catalogSources = sourcesById.get(sourceId) ?? [];
    const careOverride = careOverridesById.get(sourceId);
    const catalogMetadata = {
      ...row,
      soil_type: row.soil_type.trim() || careOverride?.soil_type || '',
      soil_ph:
        row.soil_ph.trim() ||
        careOverride?.soil_ph ||
        soilPhFromText(row.soil_type) ||
        '',
      water_requirement:
        row.water_requirement.trim() || careOverride?.water_requirement || '',
    };

    return {
      slug,
      commonName: row.name,
      botanicalName: row.scientific_name || null,
      emoji: '🌱',
      category: parseCategory(row),
      lifeCycle: parseLifeCycle(row),
      spacingCm: spacingInCentimeters(row.plant_spacing),
      rowSpacingCm: null,
      sunRequirement: parseSunExposure(row.sun_requirement),
      waterNeeds: parseWaterNeeds(catalogMetadata.water_requirement),
      daysToMaturity: averageNumber(row.days_to_harvest),
      frostTolerant: null,
      sowIndoorWeeksBeforeFrost: averageNumber(
        row.sowing_method
          .replace(/[–—]/g, '-')
          .match(/(?:indoors?|inside)[^.;]{0,80}?(\d+(?:-\d+)?)[ -]?weeks?\s+before/i)?.[1] ?? ''
      ),
      transplantWeeksFromFrost: null,
      directSowWeeksFromFrost: null,
      companions: [...(relation?.companions ?? [])],
      antagonists: [...(relation?.antagonists ?? [])],
      colorHex: '#22c55e',
      notes: null,
      catalogDescription: row.description || null,
      catalogCategory: row.category || null,
      catalogSource: 'Wind River Greens Plant Variety Database',
      catalogSourceUrl: row.url || null,
      catalogLicense: 'CC BY 4.0',
      catalogSources: catalogSources.map(({ label, url, type }) => ({ label, url, type })),
      catalogMetadata,
      zoneCalendars: calendarsById.get(sourceId) ?? {},
      usdaZoneMin: Number(row.usda_zone_min) || null,
      usdaZoneMax: Number(row.usda_zone_max) || null,
    };
  });
}
