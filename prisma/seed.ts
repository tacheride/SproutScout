import { PrismaClient } from '@prisma/client';
import {
  PlantCategory,
  PlantLifeCycle,
  SunExposure,
  WaterNeeds,
  BedShape,
  PlantingStatus,
  TaskCategory,
} from '../src/lib/domain-enums';
import { loadPlantCatalog } from './plant-catalog';

const prisma = new PrismaClient();

function addDays(base: Date, days: number): Date {
  const d = new Date(base.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

async function main() {
  console.log('Seeding SproutScout database...');

  const existingGarden = await prisma.garden.findFirst({
    where: { userId: 'demo-user-1' },
  });
  if (existingGarden) {
    console.log('Garden data already exists; preserving it.');
    return;
  }

  // 1. Seed Plant Repository (12 core crops)
  const plantData = [
    {
      slug: 'tomato',
      commonName: 'Heirloom Tomato',
      botanicalName: 'Solanum lycopersicum',
      emoji: '🍅',
      category: PlantCategory.WARM_SEASON,
      spacingCm: 61,
      rowSpacingCm: 91,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.MODERATE,
      daysToMaturity: 75,
      frostTolerant: false,
      sowIndoorWeeksBeforeFrost: 6,
      transplantWeeksFromFrost: 3,
      directSowWeeksFromFrost: null,
      companions: ['basil', 'marigold', 'carrot', 'onion'],
      antagonists: ['fennel', 'cabbage', 'potato'],
      colorHex: '#ef4444',
      notes: 'Stake or cage at transplant time; prune lower suckers for airflow.',
    },
    {
      slug: 'basil',
      commonName: 'Sweet Basil',
      botanicalName: 'Ocimum basilicum',
      emoji: '🌿',
      category: PlantCategory.HERB,
      spacingCm: 30,
      rowSpacingCm: 30,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.MODERATE,
      daysToMaturity: 60,
      frostTolerant: false,
      sowIndoorWeeksBeforeFrost: 4,
      transplantWeeksFromFrost: 4,
      directSowWeeksFromFrost: 4,
      companions: ['tomato', 'pepper'],
      antagonists: [],
      colorHex: '#22c55e',
      notes: 'Pinch flower buds to keep foliage tender.',
    },
    {
      slug: 'marigold',
      commonName: 'French Marigold',
      botanicalName: 'Tagetes patula',
      emoji: '🌼',
      category: PlantCategory.FLOWER,
      spacingCm: 25,
      rowSpacingCm: 25,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.LOW,
      daysToMaturity: 50,
      frostTolerant: false,
      sowIndoorWeeksBeforeFrost: 4,
      transplantWeeksFromFrost: 2,
      directSowWeeksFromFrost: 2,
      companions: ['tomato', 'pepper', 'zucchini', 'bean'],
      antagonists: [],
      colorHex: '#f59e0b',
      notes: 'Helps deter nematodes and attracts pollinators.',
    },
    {
      slug: 'pepper',
      commonName: 'Bell Pepper',
      botanicalName: 'Capsicum annuum',
      emoji: '🫑',
      category: PlantCategory.WARM_SEASON,
      spacingCm: 46,
      rowSpacingCm: 61,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.MODERATE,
      daysToMaturity: 70,
      frostTolerant: false,
      sowIndoorWeeksBeforeFrost: 8,
      transplantWeeksFromFrost: 4,
      directSowWeeksFromFrost: null,
      companions: ['basil', 'marigold', 'onion', 'carrot'],
      antagonists: ['bean', 'fennel'],
      colorHex: '#16a34a',
      notes: 'Needs warm soil (65°F+) before transplanting.',
    },
    {
      slug: 'zucchini',
      commonName: 'Zucchini Squash',
      botanicalName: 'Cucurbita pepo',
      emoji: '🥒',
      category: PlantCategory.WARM_SEASON,
      spacingCm: 76,
      rowSpacingCm: 91,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.HIGH,
      daysToMaturity: 55,
      frostTolerant: false,
      sowIndoorWeeksBeforeFrost: 3,
      transplantWeeksFromFrost: 4,
      directSowWeeksFromFrost: 3,
      companions: ['marigold', 'bean', 'radish'],
      antagonists: ['potato'],
      colorHex: '#65a30d',
      notes: 'Harvest young at 6–8 inches for continuous production.',
    },
    {
      slug: 'bean',
      commonName: 'Bush Bean',
      botanicalName: 'Phaseolus vulgaris',
      emoji: '🫛',
      category: PlantCategory.WARM_SEASON,
      spacingCm: 15,
      rowSpacingCm: 45,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.MODERATE,
      daysToMaturity: 55,
      frostTolerant: false,
      sowIndoorWeeksBeforeFrost: null,
      transplantWeeksFromFrost: null,
      directSowWeeksFromFrost: 3,
      companions: ['carrot', 'zucchini', 'marigold', 'radish'],
      antagonists: ['onion', 'pepper'],
      colorHex: '#84cc16',
      notes: 'Fixes atmospheric nitrogen; direct sow after frost.',
    },
    {
      slug: 'spinach',
      commonName: 'Baby Spinach',
      botanicalName: 'Spinacia oleracea',
      emoji: '🥬',
      category: PlantCategory.COOL_SEASON,
      spacingCm: 15,
      rowSpacingCm: 30,
      sunRequirement: SunExposure.PART_SUN,
      waterNeeds: WaterNeeds.MODERATE,
      daysToMaturity: 40,
      frostTolerant: true,
      sowIndoorWeeksBeforeFrost: null,
      transplantWeeksFromFrost: null,
      directSowWeeksFromFrost: -4,
      companions: ['pea', 'radish', 'lettuce'],
      antagonists: [],
      colorHex: '#10b981',
      notes: 'Bolts in summer heat; ideal for early spring and fall succession.',
    },
    {
      slug: 'pea',
      commonName: 'Sugar Snap Pea',
      botanicalName: 'Pisum sativum',
      emoji: '🌱',
      category: PlantCategory.COOL_SEASON,
      spacingCm: 15,
      rowSpacingCm: 45,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.MODERATE,
      daysToMaturity: 60,
      frostTolerant: true,
      sowIndoorWeeksBeforeFrost: null,
      transplantWeeksFromFrost: null,
      directSowWeeksFromFrost: -5,
      companions: ['spinach', 'carrot', 'radish', 'lettuce'],
      antagonists: ['onion'],
      colorHex: '#34d399',
      notes: 'Provide a low trellis; clears out in time for summer crops.',
    },
    {
      slug: 'lettuce',
      commonName: 'Butterhead Lettuce',
      botanicalName: 'Lactuca sativa',
      emoji: '🥗',
      category: PlantCategory.COOL_SEASON,
      spacingCm: 25,
      rowSpacingCm: 30,
      sunRequirement: SunExposure.PART_SUN,
      waterNeeds: WaterNeeds.HIGH,
      daysToMaturity: 45,
      frostTolerant: true,
      sowIndoorWeeksBeforeFrost: 4,
      transplantWeeksFromFrost: -2,
      directSowWeeksFromFrost: -3,
      companions: ['carrot', 'radish', 'onion', 'spinach'],
      antagonists: [],
      colorHex: '#4ade80',
      notes: 'Succession sow every 2–3 weeks in spring and fall.',
    },
    {
      slug: 'carrot',
      commonName: 'Nantes Carrot',
      botanicalName: 'Daucus carota',
      emoji: '🥕',
      category: PlantCategory.COOL_SEASON,
      spacingCm: 10,
      rowSpacingCm: 30,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.MODERATE,
      daysToMaturity: 65,
      frostTolerant: true,
      sowIndoorWeeksBeforeFrost: null,
      transplantWeeksFromFrost: null,
      directSowWeeksFromFrost: -2,
      companions: ['tomato', 'onion', 'lettuce', 'pea', 'bean'],
      antagonists: ['fennel'],
      colorHex: '#f97316',
      notes: 'Keep seedbed evenly moist until germination (10–14 days).',
    },
    {
      slug: 'onion',
      commonName: 'Yellow Onion',
      botanicalName: 'Allium cepa',
      emoji: '🧅',
      category: PlantCategory.COOL_SEASON,
      spacingCm: 15,
      rowSpacingCm: 30,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.MODERATE,
      daysToMaturity: 100,
      frostTolerant: true,
      sowIndoorWeeksBeforeFrost: 8,
      transplantWeeksFromFrost: -3,
      directSowWeeksFromFrost: null,
      companions: ['tomato', 'pepper', 'carrot', 'lettuce'],
      antagonists: ['bean', 'pea'],
      colorHex: '#eab308',
      notes: 'Harvest when tops fall over and dry.',
    },
    {
      slug: 'radish',
      commonName: 'Cherry Radish',
      botanicalName: 'Raphanus sativus',
      emoji: '🌺',
      category: PlantCategory.COOL_SEASON,
      spacingCm: 10,
      rowSpacingCm: 15,
      sunRequirement: SunExposure.FULL_SUN,
      waterNeeds: WaterNeeds.MODERATE,
      daysToMaturity: 28,
      frostTolerant: true,
      sowIndoorWeeksBeforeFrost: null,
      transplantWeeksFromFrost: null,
      directSowWeeksFromFrost: -4,
      companions: ['lettuce', 'spinach', 'carrot', 'pea', 'zucchini'],
      antagonists: [],
      colorHex: '#e11d48',
      notes: 'Fast 28-day filler crop for spring and fall gaps.',
    },
  ];

  const plantsBySlug: Record<string, { id: string; commonName: string }> = {};
  for (const p of plantData) {
    const plant = { ...p, lifeCycle: PlantLifeCycle.ANNUAL };
    const saved = await prisma.plant.upsert({
      where: { slug: plant.slug },
      update: plant,
      create: plant,
    });
    plantsBySlug[plant.slug] = { id: saved.id, commonName: saved.commonName };
  }

  const catalogPlants = loadPlantCatalog();
  for (let offset = 0; offset < catalogPlants.length; offset += 50) {
    const batch = catalogPlants.slice(offset, offset + 50);
    await prisma.$transaction(
      batch.map((plant) =>
        prisma.plant.upsert({
          where: { slug: plant.slug },
          update: plant,
          create: plant,
        })
      )
    );
  }

  // 2. Create Demo Garden (Zone 7a, Last Frost Apr 15, First Frost Oct 20)
  const lastFrost = new Date('2026-04-15T00:00:00Z');
  const firstFrost = new Date('2026-10-20T00:00:00Z');

  const garden = await prisma.garden.create({
    data: {
      userId: 'demo-user-1',
      name: 'Backyard Kitchen Garden',
      zipCode: '37188',
      hardinessZone: '7a',
      lastFrostDate: lastFrost,
      firstFrostDate: firstFrost,
    },
  });

  // 3. Create a 4' x 8' Raised Bed (122 cm x 244 cm)
  const mainBed = await prisma.gardenBed.create({
    data: {
      gardenId: garden.id,
      name: "4' × 8' Raised Bed",
      shapeType: BedShape.RECTANGLE,
      widthCm: 244,
      heightCm: 122,
      sunExposure: SunExposure.FULL_SUN,
      soilType: 'Loamy compost blend',
    },
  });

  // 4. Create Seasonal Succession Plantings
  const demoPlantings = [
    // Spring cool crops (Mar 11 – May 22)
    {
      slug: 'pea',
      xCm: 30,
      yCm: 23,
      status: PlantingStatus.DIRECT_SOWN,
      startOffset: -35, // Mar 11 relative to Apr 15
      endOffset: 37,    // May 22
    },
    {
      slug: 'spinach',
      xCm: 30,
      yCm: 53,
      status: PlantingStatus.DIRECT_SOWN,
      startOffset: -30, // Mar 16
      endOffset: 33,    // May 18
    },
    // Summer warm crops (May 8 – Oct 2)
    {
      slug: 'tomato',
      xCm: 61,
      yCm: 61,
      status: PlantingStatus.PLANNED,
      startOffset: 23, // May 8
      endOffset: 170,  // Oct 2
    },
    {
      slug: 'basil',
      xCm: 99,
      yCm: 46,
      status: PlantingStatus.PLANNED,
      startOffset: 27, // May 12
      endOffset: 160,  // Sep 22
    },
    {
      slug: 'marigold',
      xCm: 30,
      yCm: 91,
      status: PlantingStatus.PLANNED,
      startOffset: 20, // May 5
      endOffset: 180,  // Oct 12
    },
    // Fall succession radish (Sep 2 – Oct 27)
    {
      slug: 'radish',
      xCm: 38,
      yCm: 38,
      status: PlantingStatus.PLANNED,
      startOffset: 140, // Sep 2
      endOffset: 195,   // Oct 27
    },
  ];

  for (const item of demoPlantings) {
    const plantRef = plantsBySlug[item.slug];
    const startDate = addDays(lastFrost, item.startOffset);
    const harvestDate = addDays(lastFrost, item.endOffset);

    const planting = await prisma.planting.create({
      data: {
        bedId: mainBed.id,
        plantId: plantRef.id,
        seasonYear: 2026,
        xCm: item.xCm,
        yCm: item.yCm,
        quantity: 1,
        status: item.status,
        plannedStartDate: startDate,
        plannedHarvestDate: harvestDate,
      },
    });

    // Auto-generate Planting & Harvest tasks
    await prisma.task.createMany({
      data: [
        {
          gardenId: garden.id,
          plantingId: planting.id,
          title: `Plant ${plantRef.commonName}`,
          description: `Place in ${mainBed.name} at (${item.xCm}cm, ${item.yCm}cm).`,
          category: TaskCategory.PLANT,
          dueDate: startDate,
          isAutoGenerated: true,
        },
        {
          gardenId: garden.id,
          plantingId: planting.id,
          title: `Harvest / Clear ${plantRef.commonName}`,
          description: `Harvest mature crop and prep space for next succession.`,
          category: TaskCategory.HARVEST,
          dueDate: harvestDate,
          isAutoGenerated: true,
        },
      ],
    });
  }

  console.log(
    `Seeded ${plantData.length} core plants and ${catalogPlants.length} sourced varieties, ` +
    '1 garden, 1 bed, 6 plantings, and 12 tasks.'
  );
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
