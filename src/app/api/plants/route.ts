import { NextRequest, NextResponse } from 'next/server';
import { Prisma, PrismaClient } from '@prisma/client';
import { DEMO_USER_ID } from '@/lib/demo';
import { PlantCategory } from '@/lib/domain-enums';
import { jsonStringArray } from '@/lib/json';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

const categories = new Set(Object.values(PlantCategory));

function monthNumber(value: Prisma.JsonValue | undefined): number | null {
  if (typeof value !== 'string') return null;
  const index = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december',
  ].indexOf(value.toLowerCase());
  return index < 0 ? null : index + 1;
}

function seasonDay(month: number | null): number | null {
  if (month === null) return null;
  const start = Date.UTC(2026, 2, 1);
  const middleOfMonth = Date.UTC(2026, month - 1, 15);
  return Math.max(0, Math.min(260, Math.round((middleOfMonth - start) / 86_400_000)));
}

export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const query = params.get('q')?.trim().slice(0, 100);
    const category = params.get('category');
    const page = Math.max(1, Number(params.get('page') ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(params.get('pageSize') ?? 100)));

    if (!Number.isInteger(page) || !Number.isInteger(pageSize)) {
      return NextResponse.json({ error: 'page and pageSize must be integers' }, { status: 400 });
    }
    if (category && category !== 'all' && !categories.has(category as PlantCategory)) {
      return NextResponse.json({ error: 'Invalid plant category' }, { status: 400 });
    }

    let zone = 7;
    const gardenId = params.get('gardenId');
    if (gardenId) {
      const garden = await prisma.garden.findFirst({
        where: { id: gardenId, userId: DEMO_USER_ID },
        select: { hardinessZone: true },
      });
      if (!garden) {
        return NextResponse.json({ error: 'Garden not found' }, { status: 404 });
      }
      const parsedZone = Number(garden.hardinessZone.match(/\d+/)?.[0]);
      if (Number.isInteger(parsedZone) && parsedZone >= 1 && parsedZone <= 13) {
        zone = parsedZone;
      }
    } else {
      const requestedZone = Number(params.get('zone') ?? 7);
      if (!Number.isInteger(requestedZone) || requestedZone < 1 || requestedZone > 13) {
        return NextResponse.json({ error: 'zone must be an integer from 1 to 13' }, { status: 400 });
      }
      zone = requestedZone;
    }

    const where: Prisma.PlantWhereInput = {
      ...(category && category !== 'all'
        ? { category: category as PlantCategory }
        : {}),
      ...(query
        ? {
            OR: [
              { commonName: { contains: query } },
              { botanicalName: { contains: query } },
              { slug: { contains: query } },
              { catalogCategory: { contains: query } },
            ],
          }
        : {}),
    };

    const [total, plants] = await Promise.all([
      prisma.plant.count({ where }),
      prisma.plant.findMany({
        where,
        orderBy: [{ commonName: 'asc' }, { slug: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          slug: true,
          commonName: true,
          botanicalName: true,
          category: true,
          lifeCycle: true,
          spacingCm: true,
          sunRequirement: true,
          waterNeeds: true,
          daysToMaturity: true,
          frostTolerant: true,
          companions: true,
          antagonists: true,
          colorHex: true,
          catalogDescription: true,
          catalogCategory: true,
          catalogSource: true,
          catalogSourceUrl: true,
          catalogLicense: true,
          catalogSources: true,
          catalogMetadata: true,
          zoneCalendars: true,
          usdaZoneMin: true,
          usdaZoneMax: true,
        },
      }),
    ]);

    const results = plants.map((plant) => {
      const calendars = plant.zoneCalendars;
      const zoneData =
        calendars && typeof calendars === 'object' && !Array.isArray(calendars)
          ? calendars[String(zone)]
          : undefined;
      const calendar =
        zoneData && typeof zoneData === 'object' && !Array.isArray(zoneData)
          ? zoneData
          : undefined;
      const transplantStart = seasonDay(monthNumber(calendar?.outdoor_transplant_start));
      const directSowStart = seasonDay(monthNumber(calendar?.direct_sow_start));
      const indoorSowStart = seasonDay(monthNumber(calendar?.indoor_sow_start));
      const startDay = transplantStart ?? directSowStart ?? indoorSowStart;
      const harvestMonth =
        monthNumber(calendar?.harvest_end) ?? monthNumber(calendar?.harvest_start);
      let endDay = seasonDay(harvestMonth);
      if (startDay !== null && endDay !== null && endDay <= startDay) {
        endDay =
          plant.daysToMaturity === null
            ? null
            : Math.min(260, startDay + plant.daysToMaturity);
      }
      if (startDay !== null && endDay === null) {
        endDay =
          plant.daysToMaturity === null
            ? null
            : Math.min(260, startDay + plant.daysToMaturity);
      }

      const metadata =
        plant.catalogMetadata &&
        typeof plant.catalogMetadata === 'object' &&
        !Array.isArray(plant.catalogMetadata)
          ? plant.catalogMetadata
          : undefined;

      return {
        id: plant.slug,
        databaseId: plant.id,
        name: plant.commonName,
        botanicalName: plant.botanicalName,
        category: plant.category.toLowerCase(),
        lifeCycle: plant.lifeCycle.toLowerCase(),
        sourceCategory: plant.catalogCategory,
        spacingCm: plant.spacingCm,
        spacing: plant.spacingCm === null ? null : Math.max(1, Math.round(plant.spacingCm / 2.54)),
        sunRequirement: plant.sunRequirement?.toLowerCase() ?? null,
        waterRequirement: plant.waterNeeds?.toLowerCase() ?? null,
        sunDetails: metadata?.sun_requirement ?? null,
        waterDetails: metadata?.water_requirement ?? null,
        maturityDays: plant.daysToMaturity,
        frostTolerant: plant.frostTolerant,
        companions: jsonStringArray(plant.companions),
        antagonists: jsonStringArray(plant.antagonists),
        color: plant.colorHex,
        defaultStartDay: startDay,
        defaultEndDay: endDay,
        description: plant.catalogDescription,
        source: plant.catalogSource,
        sourceUrl: plant.catalogSourceUrl,
        sourceLicense: plant.catalogLicense,
        sources: plant.catalogSources,
        zoneRange: [plant.usdaZoneMin, plant.usdaZoneMax],
        zoneCalendar: calendar ?? null,
        soilType: metadata?.soil_type ?? null,
        soilPh: metadata?.soil_ph ?? null,
        plantingMethod: metadata?.sowing_method ?? null,
      };
    });

    return NextResponse.json({
      plants: results,
      pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) },
      zone,
      attribution: {
        name: 'Wind River Greens Plant Variety Database',
        url: 'https://github.com/bripatch/plant-variety-database',
        license: 'CC BY 4.0',
      },
    });
  } catch (err) {
    console.error('GET /api/plants error:', err);
    return NextResponse.json({ error: 'Failed to load plants' }, { status: 500 });
  }
}
