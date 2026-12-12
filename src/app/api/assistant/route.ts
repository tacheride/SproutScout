// app/api/assistant/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { Type, type FunctionDeclaration } from '@google/genai';
import {
  PrismaClient,
  type Plant,
} from '@prisma/client';
import { DEMO_USER_ID, parseDate } from '@/lib/demo';
import { PlantCategory, PlantingStatus, TaskCategory } from '@/lib/domain-enums';
import { jsonStringArray } from '@/lib/json';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

// Raw REST helper — the installed @google/genai (v1.x) drops Gemini 3.x
// thought_signatures when parsing function calls, which breaks the
// multi-turn tool loop with "Function call is missing a thought_signature".
// We control request/response bytes ourselves and echo parts back verbatim.
async function geminiGenerate(
  contents: Array<Record<string, unknown>>,
): Promise<Array<Record<string, unknown>>> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY!}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents,
      // Top-level fields — the REST schema has no nested `config` object.
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      tools: [{ functionDeclarations: toolDeclarations }],
    }),
  });
  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}: ${raw.slice(0, 400)}`);
  }
  const parsed = JSON.parse(raw) as {
    candidates?: Array<{ content?: { parts?: Array<Record<string, unknown>> } }>;
  };
  return parsed.candidates?.[0]?.content?.parts ?? [];
}

const SYSTEM_PROMPT = `You are the SproutScout AI Garden Assistant. You help gardeners design 2D bed layouts, prevent spacing or companion-planting conflicts, and schedule spring-to-fall succession plantings.

Rules:
1. Always call get_garden_context first to ground recommendations in the user's actual hardiness zone, lastFrostDate, firstFrostDate, and bed dimensions.
2. Before suggesting any crop placement or succession slot, call get_bed_layout for the target date window and search_plants to verify spacing (spacingCm), daysToMaturity, and frost tolerance. Do not recommend placement when spacing or maturity data is unknown.
3. Always run check_placement_conflicts for every proposed (xCm, yCm) coordinate and [startDate, harvestDate] range before recommending it. Never recommend a coordinate that overlaps an active neighbor's spacing radius or sits within 66 cm of an antagonist.
4. Keep create_growing_space and create_planting as user-confirmed WRITE actions: present the proposal (crop or new space), its coordinates/dimensions, dates, and companion benefits clearly, and only call them once the gardener confirms.
5. If get_garden_context reports spacesSource 'live-app-layout' or a LOCAL_LAYOUT block is present in the conversation, those spaces are the ONLY ones that physically exist — never mention, count, or plan against any other bed. The database garden name may differ from the gardener's app; trust the layout data over anything else.

WRITE TOOLS: create_growing_space and create_planting permanently add a growing space or planting to the gardener's app. Call them as soon as the gardener confirms your proposal; the returned actions make the new item appear immediately everywhere in the app (garden map, bed planner, task list, gantt chart). Never tell the gardener they have to add anything manually.
`;


const toolDeclarations: FunctionDeclaration[] = [  {
    name: 'create_growing_space',
    description: "Creates a NEW growing space (raised bed or pot) in the gardener's app immediately after the user confirms. The new space appears instantly on the garden map and becomes a plantable area.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        type: { type: Type.STRING, enum: ['raised-bed', 'pot'], description: "'raised-bed' = rectangular bed; 'pot' = round container." },
        widthInches: { type: Type.NUMBER },
        heightInches: { type: Type.NUMBER }
      },
      required: ['name', 'type']
    },
  },

  {
    name: 'get_garden_context',
    description:
      'Retrieves the garden climate anchors (hardinessZone, lastFrostDate, firstFrostDate) and all garden beds.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        gardenId: { type: Type.STRING, description: 'The ID of the garden.' },
      },
      required: ['gardenId'],
    },
  },
  {
    name: 'get_bed_layout',
    description:
      'Returns all plantings on a specific bed, optionally filtered to crops active within a date window.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        bedId: { type: Type.STRING, description: 'The ID of the garden bed.' },
        windowStart: { type: Type.STRING, description: 'Optional ISO date YYYY-MM-DD.' },
        windowEnd: { type: Type.STRING, description: 'Optional ISO date YYYY-MM-DD.' },
      },
      required: ['bedId'],
    },
  },
  {
    name: 'search_plants',
    description:
      'Searches the plant and cultivar repository by common or botanical name, catalog category, season, frost tolerance, or max days to maturity.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        category: {
          type: Type.STRING,
          enum: ['WARM_SEASON', 'COOL_SEASON', 'HERB', 'FLOWER', 'PERENNIAL'],
        },
        frostTolerant: { type: Type.BOOLEAN },
        maxDaysToMaturity: { type: Type.INTEGER },
      },
    },
  },
  {
    name: 'check_placement_conflicts',
    description:
      'Validates bed bounds, spacing-circle overlaps, and companion/antagonist neighbors during [startDate, harvestDate].',
    parameters: {
      type: Type.OBJECT,
      properties: {
        bedId: { type: Type.STRING },
        plantSlug: { type: Type.STRING },
        xCm: { type: Type.NUMBER },
        yCm: { type: Type.NUMBER },
        startDate: { type: Type.STRING },
        harvestDate: { type: Type.STRING },
      },
      required: ['bedId', 'plantSlug', 'xCm', 'yCm', 'startDate', 'harvestDate'],
    },
  },
  {
    name: 'create_planting',
    description:
      'Creates a new planting on a garden bed and auto-generates PLANT and HARVEST tasks after user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        bedId: { type: Type.STRING },
        plantSlug: { type: Type.STRING },
        xCm: { type: Type.NUMBER },
        yCm: { type: Type.NUMBER },
        startDate: { type: Type.STRING },
        harvestDate: { type: Type.STRING },
        notes: { type: Type.STRING },
      },
      required: ['bedId', 'plantSlug', 'xCm', 'yCm', 'startDate', 'harvestDate'],
    },
  },
];

function normalizeRelationTerm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function plantRelationMatches(
  terms: string[],
  target: Pick<Plant, 'slug' | 'commonName' | 'botanicalName' | 'catalogCategory'>,
): boolean {
  const targetFields = [
    target.slug,
    target.commonName,
    target.botanicalName ?? '',
    target.catalogCategory ?? '',
  ].map(normalizeRelationTerm);

  return terms.some((term) => {
    const normalized = normalizeRelationTerm(term);
    if (!normalized) return false;
    return targetFields.some((field) => ` ${field} `.includes(` ${normalized} `));
  });
}

// --- Prisma Tool Executors ---
// The SPA keeps the gardener's real layout (beds/pots + placements) in
// localStorage and never syncs it to the DB. POST forwards a snapshot as
// `localState`; when present, its spaces are authoritative over seeded beds.
const IN_TO_CM = 2.54;

interface LocalPlacement { id?: string | number; plantId: string; x: number; y: number; startDay?: number; endDay?: number }
interface LocalSpace { id: string; name: string; type: string; widthInches: number; heightInches: number; xInches?: number; yInches?: number; placements?: LocalPlacement[] }

function parseLocalState(raw: unknown): LocalSpace[] {
  const s = (raw as { spaces?: unknown } | null)?.spaces;
  return Array.isArray(s) ? (s as LocalSpace[]) : [];
}

type AiAddPlantingAction = { kind: 'add_planting'; bedId: string; plantSlug: string; commonName: string; xInches: number; yInches: number; startDay: number; endDay: number }
type AiCreateSpaceAction = { kind: 'create_growing_space'; id: string; name: string; type: 'raised-bed' | 'pot'; widthInches: number; heightInches: number }
type AiAction = AiAddPlantingAction | AiCreateSpaceAction

async function executeTool(name: string, args: Record<string, unknown>, localState: unknown = null, actions?: AiAction[]) {
  const spaces = parseLocalState(localState);
  const pushAction = (action: AiAction) => { if (actions) actions.push(action); };
  switch (name) {

    case 'get_garden_context': {
      const garden = await prisma.garden.findFirst({
        where: { id: String(args.gardenId), userId: DEMO_USER_ID },
        include: { beds: true },
      });
      if (!garden) return { error: 'Garden not found' };
      // Live layout from localStorage supersedes seeded demo beds.
      const liveSpaces = spaces.map((s) => ({
        id: String(s.id),
        name: s.name,
        widthCm: Math.round(Number(s.widthInches ?? 0) * IN_TO_CM),
        heightCm: Math.round(Number(s.heightInches ?? 0) * IN_TO_CM),
        xCm: Math.round(Number(s.xInches ?? 0) * IN_TO_CM),
        yCm: Math.round(Number(s.yInches ?? 0) * IN_TO_CM),
        sunExposure: null,
      }));
      return {
        id: garden.id,
        name: garden.name,
        hardinessZone: garden.hardinessZone,
        lastFrostDate: garden.lastFrostDate.toISOString().slice(0, 10),
        firstFrostDate: garden.firstFrostDate.toISOString().slice(0, 10),
        spacesSource: liveSpaces.length > 0 ? 'live-app-layout' : 'seeded-db',
        beds:
          liveSpaces.length > 0 ? liveSpaces : garden.beds.map((b) => ({
            id: b.id,
            name: b.name,
            widthCm: b.widthCm,
            heightCm: b.heightCm,
            sunExposure: b.sunExposure,
          })),
      };
    }

    case 'get_bed_layout': {
      // Serve the user's live layout straight from localStorage when the
      // requested bedId matches a space in the snapshot, not only seeded beds.
      const localSpace = spaces.find((s) => String(s.id) === String(args.bedId));
      if (localSpace) {
        const placements = Array.isArray(localSpace.placements) ? localSpace.placements : [];
        const slugs = [...new Set(placements.map((p) => String(p.plantId)))];
        const plants = await prisma.plant.findMany({ where: { slug: { in: slugs } } });
        const bySlug = new Map(plants.map((pl) => [pl.slug, pl]));
        return placements.map((p) => {
          const known = bySlug.get(String(p.plantId));
          return {
            id: String(p.id ?? p.plantId),
            plantSlug: String(p.plantId),
            commonName: known?.commonName ?? String(p.plantId),
            xCm: Math.round(Number(p.x ?? 0) * IN_TO_CM),
            yCm: Math.round(Number(p.y ?? 0) * IN_TO_CM),
            spacingCm: known?.spacingCm ?? null,
            startDate: p.startDay != null ? `season-day ${p.startDay}` : 'unknown',
            harvestDate: p.endDay != null ? `season-day ${p.endDay}` : 'unknown',
            status: 'active',
          };
        });
      }
      const where: Record<string, unknown> = { bedId: String(args.bedId) };
      const bed = await prisma.gardenBed.findFirst({
        where: {
          id: String(args.bedId),
          garden: { userId: DEMO_USER_ID },
        },
      });
      if (!bed) return { error: 'Bed not found' };
      if (args.windowStart && args.windowEnd) {
        where.plannedStartDate = { lte: new Date(String(args.windowEnd)) };
        where.plannedHarvestDate = { gte: new Date(String(args.windowStart)) };
      }
      const plantings = await prisma.planting.findMany({
        where,
        include: { plant: true },
        orderBy: { plannedStartDate: 'asc' },
      });
      return plantings.map((p) => ({
        id: p.id,
        plantSlug: p.plant.slug,
        commonName: p.plant.commonName,
        xCm: p.xCm,
        yCm: p.yCm,
        spacingCm: p.plant.spacingCm,
        startDate: p.plannedStartDate.toISOString().slice(0, 10),
        harvestDate: p.plannedHarvestDate.toISOString().slice(0, 10),
        status: p.status,
      }));
    }

    case 'search_plants': {
      const q = args.query ? String(args.query) : undefined;
      const plants = await prisma.plant.findMany({
        where: {
          ...(q
            ? {
                OR: [
                  { commonName: { contains: q } },
                  { botanicalName: { contains: q } },
                  { slug: { contains: q } },
                  { catalogCategory: { contains: q } },
                ],
              }
            : {}),
          ...(args.category ? { category: args.category as PlantCategory } : {}),
          ...(typeof args.frostTolerant === 'boolean'
            ? { frostTolerant: args.frostTolerant }
            : {}),
          ...(typeof args.maxDaysToMaturity === 'number'
            ? { daysToMaturity: { lte: args.maxDaysToMaturity } }
            : {}),
        },
        take: 25,
        select: {
          slug: true,
          commonName: true,
          botanicalName: true,
          category: true,
          spacingCm: true,
          rowSpacingCm: true,
          sunRequirement: true,
          waterNeeds: true,
          daysToMaturity: true,
          frostTolerant: true,
          companions: true,
          antagonists: true,
          catalogCategory: true,
          catalogDescription: true,
          usdaZoneMin: true,
          usdaZoneMax: true,
        },
      });
      return plants;
    }

    case 'check_placement_conflicts': {
      // If this bedId belongs to the live layout, resolve dimensions and
      // neighbors from the localStorage snapshot instead of seeded beds.
      const localSpace = spaces.find((s) => String(s.id) === String(args.bedId));
      const bed: { id: string; widthCm: number; heightCm: number } | null =
        localSpace
          ? { id: String(localSpace.id), widthCm: Math.round(Number(localSpace.widthInches ?? 0) * IN_TO_CM), heightCm: Math.round(Number(localSpace.heightInches ?? 0) * IN_TO_CM) }
          : await prisma.gardenBed.findUnique({ where: { id: String(args.bedId) } });
      const plant = await prisma.plant.findUnique({
        where: { slug: String(args.plantSlug) },
      });
      if (!bed || !plant) return { error: 'Bed or plant not found' };
      const bedOwnership = (bed as unknown as { gardenId?: string | null }).gardenId;
      if (bedOwnership) {
        const ownedGarden = await prisma.garden.findFirst({
          where: { id: bedOwnership as string, userId: DEMO_USER_ID },
        });
        if (!ownedGarden) return { error: 'Bed not found' };
      }

      const xCm = Number(args.xCm);
      const yCm = Number(args.yCm);
      const startDate = parseDate(args.startDate);
      const harvestDate = parseDate(args.harvestDate);
      if (!startDate || !harvestDate) {
        return { error: 'Invalid planting dates' };
      }
      if (harvestDate < startDate) {
        return { error: 'Harvest date must not be before start date' };
      }
      if (!Number.isFinite(xCm) || !Number.isFinite(yCm)) {
        return { error: 'Coordinates must be finite numbers' };
      }
      if (plant.spacingCm === null) {
        return { error: 'This plant has no verified spacing data and cannot be placed safely' };
      }
      if (plant.daysToMaturity === null) {
        return { error: 'This plant has no verified maturity data and cannot be scheduled safely' };
      }
      const r1 = plant.spacingCm / 2;
      const outOfBounds =
        xCm < r1 || xCm > bed.widthCm - r1 || yCm < r1 || yCm > bed.heightCm - r1;

      const overlappingActive: Array<{ xCm: number; yCm: number; plant: Plant }> =
        localSpace
          ? await (async () => {
              const placements = Array.isArray(localSpace.placements) ? localSpace.placements : [];
              if (!placements.length) return [] as typeof overlappingActive;
              const slugs = [...new Set(placements.map((p) => String(p.plantId)))];
              const plants = await prisma.plant.findMany({ where: { slug: { in: slugs } } });
              const bySlug = new Map(plants.map((pl) => [pl.slug, pl]));
              return placements
                .map((p) => {
                  const known = bySlug.get(String(p.plantId));
                  return known ? { xCm: Math.round(Number(p.x ?? 0) * IN_TO_CM), yCm: Math.round(Number(p.y ?? 0) * IN_TO_CM), plant: known } : null;
                })
                .filter((e): e is { xCm: number; yCm: number; plant: Plant } => e !== null);
            })()
          : await prisma.planting.findMany({
              where: { bedId: bed.id, plannedStartDate: { lte: new Date(String(args.harvestDate)) }, plannedHarvestDate: { gte: new Date(String(args.startDate)) } },
              include: { plant: true },
            });

      const spacingOverlaps: string[] = [];
      const antagonists: string[] = [];
      const companions: string[] = [];

      for (const other of overlappingActive) {
        const dist = Math.hypot(xCm - other.xCm, yCm - other.yCm);
        const minSpacing =
          other.plant.spacingCm === null ? null : r1 + other.plant.spacingCm / 2;
        if (minSpacing !== null && dist < minSpacing - 1) {
          spacingOverlaps.push(other.plant.commonName);
        }
        if (dist <= 66) {
          if (
            plantRelationMatches(jsonStringArray(plant.antagonists), other.plant) ||
            plantRelationMatches(jsonStringArray(other.plant.antagonists), plant)
          ) {
            antagonists.push(other.plant.commonName);
          } else if (
            plantRelationMatches(jsonStringArray(plant.companions), other.plant) ||
            plantRelationMatches(jsonStringArray(other.plant.companions), plant)
          ) {
            companions.push(other.plant.commonName);
          }
        }
      }

      return {
        valid: !outOfBounds && spacingOverlaps.length === 0 && antagonists.length === 0,
        outOfBounds,
        spacingOverlaps,
        antagonists,
        companions,
      };
    }

    case 'create_growing_space': {
      const type = String(args.type ?? '');
      if (type !== 'raised-bed' && type !== 'pot') {
        return { error: "Space type must be 'raised-bed' or 'pot'." };
      }
      const name = String(args.name ?? '').trim();
      if (!name) return { error: 'A new growing space needs a name.' };
      const widthInches = Number(args.widthInches);
      const isPot = type === 'pot';
      const maxW = isPot ? 240 : 1200;
      if (!Number.isFinite(widthInches) || widthInches <= 0 || widthInches > maxW) {
        return { error: `Width must be a positive number of inches (max ${maxW}).` };
      }
      const heightInches = isPot ? Math.round(widthInches) : Number(args.heightInches);
      if (!isPot && (!Number.isFinite(heightInches) || heightInches <= 0)) {
        return { error: 'Raised beds need a positive height in inches.' };
      }
      const id = `ai-${type}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      pushAction({ kind: 'create_growing_space', id, name, type: type as 'raised-bed' | 'pot', widthInches: Math.round(widthInches), heightInches: isPot ? Math.round(widthInches) : Math.round(heightInches) });
      return { created: true };
    }

    case 'create_planting': {
      const plant = await prisma.plant.findUnique({ where: { slug: String(args.plantSlug) } });
      if (!plant) return { error: 'Bed or plant not found' };
      if (plant.spacingCm === null || plant.daysToMaturity === null) {
        return { error: 'This plant has no verified spacing/maturity data and cannot be placed safely.' };
      }

      const startDate = parseDate(args.startDate);
      const harvestDate = parseDate(args.harvestDate);
      const xCm = Number(args.xCm);
      const yCm = Number(args.yCm);
      if (!startDate || !harvestDate) return { error: 'Invalid planting dates' };
      if (harvestDate < startDate) return { error: 'Harvest date must not be before start date' };
      if (!Number.isFinite(xCm) || !Number.isFinite(yCm)) return { error: 'Coordinates must be finite numbers' };

      // The requested bed may exist only in the gardener's localStorage layout.
      const localSpace = spaces.find((sp2) => String(sp2.id) === String(args.bedId));
      let dimsCm: { widthCm: number; heightCm: number };
      let conflictEntries: Array<{ xCm: number; yCm: number; plant: Plant }> = [];

      if (localSpace) {
        dimsCm = {
          widthCm: Math.round(Number(localSpace.widthInches ?? 0) * IN_TO_CM),
          heightCm: Math.round(Number(localSpace.heightInches ?? 0) * IN_TO_CM)
        };
        const placements = Array.isArray(localSpace.placements) ? localSpace.placements : [];
        if (placements.length) {
          const slugs = [...new Set(placements.map((p2) => String(p2.plantId)))];
          const knownPlants = await prisma.plant.findMany({ where: { slug: { in: slugs } } });
          const bySlug = new Map<string, Plant>(knownPlants.map((kp) => [kp.slug, kp]));
          for (const p2 of placements) {
            const found = bySlug.get(String(p2.plantId));
            if (!found) continue;
            conflictEntries.push({ xCm: Math.round(Number(p2.x ?? 0) * IN_TO_CM), yCm: Math.round(Number(p2.y ?? 0) * IN_TO_CM), plant: found });
          }
        }
      } else {
        const dbBed = await prisma.gardenBed.findFirst({ where: { id: String(args.bedId), garden: { userId: DEMO_USER_ID } }, include: { garden: true } });
        if (!dbBed) return { error: 'Bed or plant not found' };
        dimsCm = { widthCm: dbBed.widthCm, heightCm: dbBed.heightCm };
        conflictEntries = (await prisma.planting.findMany({
          where: { bedId: dbBed.id, plannedStartDate: { lte: harvestDate }, plannedHarvestDate: { gte: startDate } },
          include: { plant: true }
        })).map((row) => ({ xCm: row.xCm, yCm: row.yCm, plant: row.plant }));
      }

      const radius = (plant.spacingCm ?? 0) / 2;
      if (xCm < radius || xCm > dimsCm.widthCm - radius || yCm < radius || yCm > dimsCm.heightCm - radius) {
        return { error: 'Planting coordinates are outside the bed' };
      }

      for (const other of conflictEntries) {
        const distance = Math.hypot(xCm - other.xCm, yCm - other.yCm);
        const minimumDistance = other.plant.spacingCm === null ? null : radius + other.plant.spacingCm / 2;
        if (minimumDistance !== null && distance < minimumDistance - 1) {
          return { error: `Too close to ${other.plant.commonName}` };
        }
        if (distance <= 66 && (plantRelationMatches(jsonStringArray(plant.antagonists), other.plant) || plantRelationMatches(jsonStringArray(other.plant.antagonists), plant))) {
          return { error: `Incompatible companion planting with ${other.plant.commonName}` };
        }
      }

      // Mirror into the database (best-effort) so API surfaces stay in sync...
      const seasonStartDay = (d2: Date) => Math.round((Date.UTC(d2.getUTCFullYear(), d2.getUTCMonth(), d2.getUTCDate()) - Date.UTC(d2.getUTCFullYear(), 2, 1)) / 86400000);
      const startDay = Math.max(0, seasonStartDay(startDate));
      const endDay = Math.max(startDay + 1, seasonStartDay(harvestDate));
      let plantingId: string | null = null;
      const dbBedMirror = await prisma.gardenBed.findFirst({ where: { id: String(args.bedId), garden: { userId: DEMO_USER_ID } }, include: { garden: true } });
      if (dbBedMirror) {
        try {
          plantingId = (await prisma.$transaction(async (tx) => {
            const planting = await tx.planting.create({
              data: { bedId: dbBedMirror.id, plantId: plant.id, seasonYear: startDate.getUTCFullYear(), xCm, yCm, status: PlantingStatus.PLANNED, plannedStartDate: startDate, plannedHarvestDate: harvestDate, notes: args.notes ? String(args.notes) : null }
            });
            await tx.task.createMany({
              data: [
                { gardenId: dbBedMirror.gardenId, plantingId: planting.id, title: `Plant ${plant.commonName}`, description: `Place in ${dbBedMirror.name} at (${args.xCm}cm, ${args.yCm}cm).`, category: TaskCategory.PLANT, dueDate: startDate, isAutoGenerated: true },
                { gardenId: dbBedMirror.gardenId, plantingId: planting.id, title: `Harvest / Clear ${plant.commonName}`, description: 'Harvest mature crop and prep the bed for succession.', category: TaskCategory.HARVEST, dueDate: harvestDate, isAutoGenerated: true }
              ]
            });
            return planting.id;
          })) ?? null;
        } catch (err) { console.warn('create_planting DB mirror failed:', err); }
      }

      // ...and emit a client action so the SPA reflects it immediately.
      if (localSpace) {
        pushAction({ kind: 'add_planting', bedId: String(args.bedId), plantSlug: plant.slug, commonName: plant.commonName, xInches: Math.round(xCm / IN_TO_CM), yInches: Math.round(yCm / IN_TO_CM), startDay, endDay });
      }
      return plantingId ? { created: true, plantingId } : { created: true };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

export async function POST(req: NextRequest) {
  try {
    const { gardenId, message, history = [], localState = null } = await req.json();

    if (typeof gardenId !== 'string' || typeof message !== 'string' ||
        !message.trim()) {
      return NextResponse.json(
        { error: 'gardenId and message are required' },
        { status: 400 }
      );
    }
    const ownedGarden = await prisma.garden.findFirst({
      where: { id: gardenId, userId: DEMO_USER_ID },
    });
    if (!ownedGarden) {
      return NextResponse.json({ error: 'Garden not found' }, { status: 404 });
    }

    // If the SPA sent its live layout, surface it to the model as a compact
    // ground-truth block so answers never reference beds that no longer exist.
    const actions: AiAction[] = [];
    const localSpaces = parseLocalState(localState);
    const layoutNote = localSpaces.length > 0
      ? `\n\nLOCAL_LAYOUT (authoritative — the gardener's actual live app state; ignore any other beds): ${JSON.stringify(localSpaces.map((s) => ({ id: s.id, name: s.name, type: s.type, widthCm: Math.round(Number(s.widthInches ?? 0) * IN_TO_CM), heightCm: Math.round(Number(s.heightInches ?? 0) * IN_TO_CM), xCm: Math.round(Number(s.xInches ?? 0) * IN_TO_CM), yCm: Math.round(Number(s.yInches ?? 0) * IN_TO_CM) })))}`
      : '';

    const contents: Array<Record<string, unknown>> = [
      ...history,
      { role: 'user', parts: [{ text: `[Active gardenId: ${gardenId}]\n${message}${layoutNote}` }] },
    ];

    // Multi-turn tool-calling loop (capped at 6 iterations)
    for (let step = 0; step < 6; step++) {
      const parts = await geminiGenerate(contents);
      const functionCallParts = parts.filter((p) => p.functionCall);

      if (functionCallParts.length === 0) {
        const text = parts
          .filter((p) => typeof p.text === 'string')
          .map((p) => String(p.text))
          .join('');
        return NextResponse.json({ reply: text, actions });
      }

      // Echo the model's tool-call turn back VERBATIM. thoughtSignature must
      // be a sibling of functionCall within the part; nesting it inside
      // functionCall or dropping it makes Gemini 3.x reject with HTTP 400.
      contents.push({
        role: 'model',
        parts: functionCallParts.map((p) => ({
          functionCall: p.functionCall,
          thoughtSignature: p.thoughtSignature,
        })),
      });

      // Execute all requested tools in parallel
      const toolResponses = await Promise.all(
        functionCallParts.map(async (fcPart) => {
          const fc = fcPart.functionCall as {
            name?: string;
            args?: Record<string, unknown>;
          };
          const result = await executeTool(
            fc.name ?? '',
            (fc.args ?? {}) as Record<string, unknown>,
            localState,
            actions
          );
          return {
            functionResponse: {
              name: fc.name,
              response: { result },
            },
          };
        })
      );

      contents.push({
        role: 'user',
        parts: toolResponses,
      });
    }

    return NextResponse.json(
      { error: 'Assistant exceeded maximum tool-call steps.' },
      { status: 500 }
    );
  } catch (err) {
    console.error('Assistant API error:', err);
    return NextResponse.json(
      { error: 'Failed to process garden assistant request.' },
      { status: 500 }
    );
  }
}
