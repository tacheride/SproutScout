# SproutScout

A Next.js, Prisma, PostgreSQL, and Gemini-backed garden layout planner.

## Requirements

- Node.js 20 or newer
- PostgreSQL
- A Gemini API key for the assistant route

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and `GEMINI_API_KEY`.
3. Generate the Prisma client and create the database schema:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```
4. Start the app:
   ```bash
   npm run dev
   ```

Open `http://localhost:3000`.

## Docker test deployment

Build and start the app with PostgreSQL:

```bash
docker compose up --build
```

The app is then available at `http://localhost:3000`. On first start it creates
the Prisma schema and seeds the demo garden.

To include the Gemini assistant, set it before starting:

```bash
GEMINI_API_KEY=your-key docker compose up --build
```

Stop and remove containers while preserving the database:

```bash
docker compose down
```

To remove the test database too:

```bash
docker compose down -v
```

## Included

- The interactive planner prototype at the root route
- PostgreSQL models for gardens, beds, plants, plantings, and tasks
- Planting and task API routes
- A Gemini function-calling assistant route
- Demo data seeded under `demo-user-1`
- A searchable cultivar catalogue from the Wind River Greens Plant Variety Database

## Plant catalogue attribution and data quality

The seed imports 1,972 cultivar records and zone calendars from the
[Wind River Greens Plant Variety Database](https://github.com/bripatch/plant-variety-database),
pinned to commit `06c4ba1dab8dc3e65a4daf933da48da7dc1d1261`. The source is licensed
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); attribution and
the original license are included under `data/plant-variety-database/`.

The dataset is a broad cultivar catalog, not a measured popularity ranking.
Missing or unparseable spacing, maturity, and water values remain unknown; those
plants are still searchable, but cannot be placed when required spacing or
maturity data is unknown. Unspecified sun exposure also remains unknown.
Zone-specific planting windows are approximate month ranges from the source.
