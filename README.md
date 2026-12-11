# SproutScout

A Next.js and Prisma garden layout planner with an embedded SQLite database and
an optional Gemini-backed assistant.

## Requirements

- Node.js 20 or newer
- A Gemini API key for the assistant route (optional)

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env`. The SQLite database is created locally; set
   `GEMINI_API_KEY` if you want to use the assistant.
3. Generate the Prisma client, create the database schema, and load demo data:
   ```bash
   npm run prisma:generate
   npx prisma db push
   npm run prisma:seed
   ```
4. Start the app:
   ```bash
   npm run dev
   ```

Open `http://localhost:3000`.

## Docker test deployment

Run these commands from the repository root. Compose builds the
`sproutscout:latest` image and starts one container with a persistent SQLite
database:

```bash
docker compose up --build --detach
docker compose logs --follow sproutscout
```

Open `http://localhost:3000`. The app and SQLite database run in the same
container. The database file is stored in the named `sproutscout-data` volume,
and existing garden data is preserved when the container restarts.

The repo's `docker-compose.yml`:

```yaml
services:
  sproutscout:
    image: sproutscout:latest
    build:
      context: .
      dockerfile: Dockerfile
    restart: unless-stopped
    environment:
      GEMINI_API_KEY: ${GEMINI_API_KEY:-}
    ports:
      - "${SPROUTSCOUT_BIND_ADDRESS:-127.0.0.1}:${SPROUTSCOUT_PORT:-3000}:3000"
    volumes:
      - sproutscout-data:/app/db

volumes:
  sproutscout-data:
```

To enable the Gemini assistant, create a `.env` file in the repository root
with your key:

```env
GEMINI_API_KEY=your-key
```

Compose reads `.env` automatically. You can also set `SPROUTSCOUT_PORT` there
to use a different host port. The default binding is local-only; to make the
app reachable from other machines, set `SPROUTSCOUT_BIND_ADDRESS=0.0.0.0` and
configure your firewall appropriately.

Stop and remove the container while preserving the database:

```bash
docker compose down
```

To remove the container and permanently delete its database:

```bash
docker compose down -v
```

The PostgreSQL data from earlier versions is not automatically transferred to
the new SQLite database.

## Included

- The interactive planner prototype at the root route
- SQLite database for gardens, beds, plants, plantings, and tasks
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
