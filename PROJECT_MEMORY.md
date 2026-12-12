# SproutScout / SeasonBed Planner — PROJECT MEMORY

> **Purpose:** Durable knowledge base so the assistant does NOT have to re-derive context after a session/context compaction. If you start a new chat about this project, ATTACH THIS FILE (or paste it) and say "read PROJECT_MEMORY.md first".

## 1. Project identity
- App: **SproutScout** ("SeasonBed planner") — garden layout + season timeline planner.
- Stack: Next.js app (`src/`, API routes under `src/app/api/...`) that serves a single self-contained SPA, **`public/garden-planner.html`** (Tailwind via CDN 3.4.17, Inter font). Nearly all UI work happens in this one HTML file.
- Backend: Prisma ORM on **SQLite** (migrated away from Postgres to keep it in ONE container). Schema in `prisma/schema.prisma`; seed at `prisma/seed.ts`.

## 2. Filesystem map (important — the repo is NOT under the sandbox cwd)
| What | Where |
|---|---|
| Repo root | C:/1/SeasonBed/seasonbed-planner/seasonbed-planner |
| Main UI file | .../public/garden-planner.html (~227 KB; single-file app, edit directly) |
| Database (live) | named Docker volume `sproutscout-data:/app/db` |
| Backups of prior edits | repo `.cleanup-backup/` (if still present) and `public/garden-planner.html.bak-mobilefix` |

## 3. Runtime & deployment (verified working procedure)
- **Docker Desktop** on this Windows machine; port mapping `0.0.0.0:3000:3000` → app reachable at `http://<LAN-IP>:3000/garden-planner.html`.
- **Docker and Docker Compose are on PATH** (server v29.10.1, compose v5.8.1, verified 2026-12-12) — no full-path prefix needed.
- The image is built with COPY (no live bind mount of source) → **source edits only take effect after a rebuild + container recreate.**
- Container name: `seasonbed-planner-sproutscout-1`. Startup cmd inside image:
  `sh -c "npx prisma db push --skip-generate && npm run prisma:seed && node server.js"`
- **Canonical deploy:** run the `sproutscout-deploy` OpenCode skill —
  `pwsh -NoProfile -File .opencode\skills\sproutscout-deploy\scripts\deploy.ps1`
  (preflight → rebuild → recreate → wait-for-health → SHA256-verify served bytes;
  handles orphan/stale containers and retries once on name conflict).
- Manual equivalent (rebuild → recreate, preserving the volume):
  1. Edit file(s) in the repo path above.
  2. `docker compose up -d --build` (from repo root). The Dockerfile sets `PORT`/`HOSTNAME`/`DATABASE_URL` defaults; compose passes `GEMINI_API_KEY` from `.env` and binds `${SPROUTSCOUT_BIND_ADDRESS}:${SPROUTSCOUT_PORT}` → `0.0.0.0:3000`.
  3. Verify: container up/healthy AND fetch `http://127.0.0.1:3000/garden-planner.html` (and the LAN IP) to confirm new content is actually served — compare served bytes vs repo file; mismatch means stale image.

## 4. Data policy
- **All data is demo/seed data only.** No need to preserve user-entered gardens between deploys — resetting/reseeding is fine and expected.

## 5. Features & decisions made so far (chronological highlights)
1. **Postgres→SQLite migration cleanup** — removed dead `"prisma:migrate"` script from `package.json` (setup uses `npx prisma db push`), deleted stale byte-identical duplicate `prototype/garden_planner.html`, removed stray `prisma/dev.db`. Renamed package → `sproutscout`.
2. **Plant life-cycle feature** — catalog now carries `lifeCycle` (`annual`/`perennial`/`biennial`). Perennial = no maintenance needed, which the planner reflects. Manual picker suppressed for catalog plants.
3. **Mobile UX overhaul** (all done): AI Assistant moved into the persistent bottom nav; slim season scrubber pinned above the nav with **inline** play/pause on bed/schedule views; settings-only sheet; plant-picker bottom sheet (`plant-picker-open`) with ghost/reticle placement (`#aim-ring`, `#aim-emoji`, `#cancel-placement-btn`); no HTML5 drag (touch-friendly tapping).
4. **AI-assistant actions fix** (2026-12-12): `sendAiPrompt` had a premature `return` before `applyAiActions(data.actions)`, so AI-suggested actions never reached the UI. Fixed and redeployed; backend protocol in `src/app/api/assistant/route.ts`. Also introduced the `sproutscout-deploy` OpenCode skill (see §3).

## 6. Known quirk — mobile CSS "dead block" (WORKAROUND IS IN PLACE)
- In `public/garden-planner.html` the big `@media (max-width:1023px)` style block (~line 134) is **not applied by Chrome** — it contains a selector typo (`body[data-mobile-view="schedule"] #mobile-scrubber` followed on a new line by `#category-filters {` with no comma) which breaks that rule's parsing. Root cause was never fully isolated, but it doesn't matter:
- **Fix in place:** `<style id="mobile-fix">` is injected immediately before `</head>` (currently ~line 368) and re-declares all mobile layout rules (persistent fixed `#mobile-bottom-nav`, sticky `#mobile-scrubber` with inline 26px `#mobile-scrubber-btn`, slider flex, main padding `calc(82px + safe-area)`).
- **Rule going forward:** treat the `mobile-fix` block as the source of truth for mobile layout CSS. Do NOT try to repair the old media block; add/adjust mobile rules inside `mobile-fix`.

## 7. Environment gotchas (win32 / Windows)
- **Windows PowerShell 5.1** (`pwsh`) is the working shell — run scripts with `pwsh -NoProfile -File ...`.
- **`node` is NOT on the local PATH.** Syntax-check JS via `docker run --rm node:20-alpine` (see the skill's `syntax-check.js`). In PowerShell strings use `${i}` instead of `$i:`.
- **Edit tool vs. the big HTML file:** multi-line `oldString` matches in `public/garden-planner.html` (~247 KB) can fail on encoding subtleties — for multi-line edits prefer PowerShell `[System.IO.File]::ReadAllText`/`.Replace`. Single-line edits work fine.
- **Docker quirks:** a container can carry compose labels yet be invisible to `docker compose` (incomplete `config-hash`/`container-number` labels) — that's why `deploy.ps1` checks compose visibility (`docker compose ps -a -q sproutscout`) and removes orphan containers, retrying once on name conflict.
- Any earlier compacted turn lives in the transcript file: `C:/Users/Matt/.unsloth/studio/sandbox/__LOCALID_03y6Yek/transcript-__LOCALID_03y6Yek.md` — grep it before assuming something was forgotten.

## 8. Standing user preferences
- **At the start of every context/session (and after any context compaction), READ THIS FILE FIRST before acting on this project.** The user explicitly requested it.

- **Docker is on PATH** (`docker` server v29.10.1, `docker compose` v5.8.1). Use the `sproutscout-deploy` skill (`.opencode/skills/sproutscout-deploy/`) — `deploy.ps1` is the canonical one-shot deploy+verify procedure.
- Verify changes by actually serving them (fetch the URL, confirm new bytes) — not just by editing files.
- Keep backups of edited files before touching them.
- User tests primarily on mobile; sanity-check layout assumptions at ~390 px width.
