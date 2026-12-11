// app/api/assistant/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';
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

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

const SYSTEM_PROMPT = `You are the SproutScout AI Garden Assistant. You help gardeners design 2D bed layouts, prevent spacing or companion-planting conflicts, and schedule spring-to-fall succession plantings.

Rules:
1. Always call get_garden_context first to ground recommendations in the user's actual hardiness zone, lastFrostDate, firstFrostDate, and bed dimensions.
2. Before suggesting any crop placement or succession slot, call get_bed_layout for the target date window and search_plants to verify spacing (spacingCm), daysToMaturity, and frost tolerance. Do not recommend placement when spacing or maturity data is unknown.
3. Always run check_placement_conflicts for every proposed (xCm, yCm) coordinate and [startDate, harvestDate] range before recommending it. Never recommend a coordinate that overlaps an active neighbor's spacing radius or sits within 66 cm of an antagonist.
4. Keep create_planting as a user-confirmed action: present the proposed crop, coordinates, dates, and companion benefits clearly, and only call create_planting after the user confirms.`;

const toolDeclarations: FunctionDeclaration[] = [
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
async function executeTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'get_garden_context': {
      const garden = await prisma.garden.findFirst({
        where: { id: String(args.gardenId), userId: DEMO_USER_ID },
        include: { beds: true },
      });
      if (!garden) return { error: 'Garden not found' };
      return {
        id: garden.id,
        name: garden.name,
        hardinessZone: garden.hardinessZone,
        lastFrostDate: garden.lastFrostDate.toISOString().slice(0, 10),
        firstFrostDate: garden.firstFrostDate.toISOString().slice(0, 10),
        beds: garden.beds.map((b) => ({
          id: b.id,
          name: b.name,
          widthCm: b.widthCm,
          heightCm: b.heightCm,
          sunExposure: b.sunExposure,
        })),
      };
    }

    case 'get_bed_layout': {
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
      const bed = await prisma.gardenBed.findUnique({
        where: { id: String(args.bedId) },
      });
      const plant = await prisma.plant.findUnique({
        where: { slug: String(args.plantSlug) },
      });
      if (!bed || !plant) return { error: 'Bed or plant not found' };
      if (bed.gardenId) {
        const ownedGarden = await prisma.garden.findFirst({
          where: { id: bed.gardenId, userId: DEMO_USER_ID },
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

      const overlappingActive = await prisma.planting.findMany({
        where: {
          bedId: bed.id,
          plannedStartDate: { lte: new Date(String(args.harvestDate)) },
          plannedHarvestDate: { gte: new Date(String(args.startDate)) },
        },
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

    case 'create_planting': {
      const bed = await prisma.gardenBed.findFirst({
        where: {
          id: String(args.bedId),
          garden: { userId: DEMO_USER_ID },
        },
      });
      const plant = await prisma.plant.findUnique({
        where: { slug: String(args.plantSlug) },
      });
      if (!bed || !plant) return { error: 'Bed or plant not found' };
      if (plant.spacingCm === null) {
        return { error: 'This plant has no verified spacing data and cannot be placed safely' };
      }
      if (plant.daysToMaturity === null) {
        return { error: 'This plant has no verified maturity data and cannot be scheduled safely' };
      }

      const startDate = parseDate(args.startDate);
      const harvestDate = parseDate(args.harvestDate);
      const xCm = Number(args.xCm);
      const yCm = Number(args.yCm);

      if (!startDate || !harvestDate) {
        return { error: 'Invalid planting dates' };
      }
      if (harvestDate < startDate) {
        return { error: 'Harvest date must not be before start date' };
      }
      if (!Number.isFinite(xCm) || !Number.isFinite(yCm) ||
          xCm < 0 || yCm < 0 ||
          xCm > bed.widthCm || yCm > bed.heightCm) {
        return { error: 'Planting coordinates are outside the bed' };
      }

      const conflictCheck = await prisma.planting.findMany({
        where: {
          bedId: bed.id,
          plannedStartDate: { lte: harvestDate },
          plannedHarvestDate: { gte: startDate },
        },
        include: { plant: true },
      });
      const radius = plant.spacingCm / 2;
      if (xCm < radius || xCm > bed.widthCm - radius ||
          yCm < radius || yCm > bed.heightCm - radius) {
        return { error: 'Planting exceeds the bed bounds' };
      }
      for (const other of conflictCheck) {
        const distance = Math.hypot(xCm - other.xCm, yCm - other.yCm);
        const minimumDistance =
          other.plant.spacingCm === null ? null : radius + other.plant.spacingCm / 2;
        if (minimumDistance !== null && distance < minimumDistance - 1) {
          return { error: `Too close to ${other.plant.commonName}` };
        }
        if (
          distance <= 66 &&
          (plantRelationMatches(jsonStringArray(plant.antagonists), other.plant) ||
            plantRelationMatches(jsonStringArray(other.plant.antagonists), plant))
        ) {
          return { error: `Incompatible companion planting with ${other.plant.commonName}` };
        }
      }

      const created = await prisma.$transaction(async (tx) => {
        const planting = await tx.planting.create({
          data: {
            bedId: bed.id,
            plantId: plant.id,
            seasonYear: startDate.getUTCFullYear(),
            xCm,
            yCm,
            status: PlantingStatus.PLANNED,
            plannedStartDate: startDate,
            plannedHarvestDate: harvestDate,
            notes: args.notes ? String(args.notes) : null,
          },
        });

        await tx.task.createMany({
          data: [
            {
              gardenId: bed.gardenId,
              plantingId: planting.id,
              title: `Plant ${plant.commonName}`,
              description: `Place in ${bed.name} at (${args.xCm}cm, ${args.yCm}cm).`,
              category: TaskCategory.PLANT,
              dueDate: startDate,
              isAutoGenerated: true,
            },
            {
              gardenId: bed.gardenId,
              plantingId: planting.id,
              title: `Harvest / Clear ${plant.commonName}`,
              description: `Harvest mature crop and prep bed space.`,
              category: TaskCategory.HARVEST,
              dueDate: harvestDate,
              isAutoGenerated: true,
            },
          ],
        });

        return planting;
      });

      return { created: true, plantingId: created.id };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

export async function POST(req: NextRequest) {
  try {
    const { gardenId, message, history = [] } = await req.json();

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

    const contents: Array<Record<string, unknown>> = [
      ...history,
      {
        role: 'user',
        parts: [{ text: `[Active gardenId: ${gardenId}]\n${message}` }],
      },
    ];

    // Multi-turn tool-calling loop (capped at 6 iterations)
    for (let step = 0; step < 6; step++) {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          tools: [{ functionDeclarations: toolDeclarations }],
        },
      });

      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        return NextResponse.json({
          reply: response.text ?? '',
        });
      }

      // Append model tool-call turn
      contents.push({
        role: 'model',
        parts: functionCalls.map((fc) => ({ functionCall: fc })),
      });

      // Execute all requested tools in parallel
      const toolResponses = await Promise.all(
        functionCalls.map(async (fc) => {
          const result = await executeTool(
            fc.name ?? '',
            (fc.args as Record<string, unknown>) ?? {}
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
