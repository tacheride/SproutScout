---
name: SproutScout Deploy
description: Build, recreate, and byte-verify the SproutScout Docker deployment (sproutscout:latest -> seasonbed-planner-sproutscout-1). Use after editing source (especially public/garden-planner.html) or when the running container serves stale content.
---

# SproutScout Deploy

Build the image, recreate the container, and prove the new code is actually being served.

## What this deploys

| Piece     | Value                                                                 |
|-----------|-----------------------------------------------------------------------|
| Image     | `sproutscout:latest` — multi-stage Next.js build; source is COPY'd in, so edits only go live after a rebuild |
| Container | `seasonbed-planner-sproutscout-1`, compose-managed, `restart: unless-stopped` |
| Ports     | `${SPROUTSCOUT_BIND_ADDRESS:-127.0.0.1}:${SPROUTSCOUT_PORT:-3000}:3000` — `.env` currently sets `0.0.0.0:3000` |
| Data      | named volume `sproutscout-data:/app/db` — container recreate preserves data; demo seed data re-seeds on startup |
| App       | `http://<host>:3000/garden-planner.html`; API routes under `/api/...` |

## Standing rules (never skip)

1. **Back up before editing.** Copy the edited file to `<name>.bak-<change>-<YYYY-MM-DD>` (e.g. `garden-planner.html.bak-deadcode-2026-12-12`).
2. **Verify by served bytes, not by edits.** SHA256 of the fetched HTML must match the repo file. A mismatch means a stale image.
3. **All data is demo/seed.** Reset/reseeding on deploy is expected and fine.
4. **Mobile first.** The user tests at ~390 px; flag anything that could affect mobile layout.

## Workflow

1. **Edit** source (see "Editing gotchas" below).
2. **Optional syntax check** — `node` is not installed locally, so run it in a container:
   ```powershell
   docker run --rm -v "${PWD}:/work" -v ".opencode/skills/sproutscout-deploy/scripts:/skill:ro" node:20-alpine node /skill/syntax-check.js
   ```
   Checks every inline `<script>` block in `public/garden-planner.html`.
3. **Deploy** (repo root auto-detected; safe to run from anywhere):
   ```powershell
   pwsh -NoProfile -File .opencode\skills\sproutscout-deploy\scripts\deploy.ps1
   ```
   This builds, recreates, waits for `healthy`, verifies served bytes (SHA256), and smoke-tests the app and assistant API routes.
4. **Verify standalone** if you only suspect staleness:
   ```powershell
   pwsh -NoProfile -File .opencode\skills\sproutscout-deploy\scripts\verify.ps1
   ```
5. **Report** to the user: hash match, container health, `app-build` meta value, smoke-test results.

## Manual deploy (if the script fails)

```powershell
docker compose up -d --build
# wait until: docker inspect seasonbed-planner-sproutscout-1 --format "{{.State.Health.Status}}"   # => healthy
pwsh -NoProfile -File .opencode\skills\sproutscout-deploy\scripts\verify.ps1
```

### Legacy container fallback

If `seasonbed-planner-sproutscout-1` exists as a plain `docker run` container (no compose labels), compose cannot remove it and `up -d --build` fails with a name conflict. Remove it first — the named volume `sproutscout-data` is preserved — then compose recreates it:

```powershell
docker stop seasonbed-planner-sproutscout-1
docker rm seasonbed-planner-sproutscout-1
docker compose up -d --build
```

(`deploy.ps1` detects and handles this case automatically.)

## Editing gotchas

- Prefer the edit tool; it handles most changes fine.
- **The edit tool can fail to match multi-line `oldString` in `public/garden-planner.html`** — fall back to PowerShell:
  ```powershell
  $t = [System.IO.File]::ReadAllText('public\garden-planner.html')
  $t = $t.Replace('<old>', '<new>')
  [System.IO.File]::WriteAllText('public\garden-planner.html', $t)   # UTF-8 without BOM in PowerShell 7 (verified)
  ```
- Diff the result against the backup (`Compare-Object`) and re-read the changed region in context before deploying.

## Cache busting (optional)

The served HTML carries `<meta name="app-build" content="rev-...">`. Bump it (one-line edit in `public/garden-planner.html`) before deploying if you want to defeat browser caching of the SPA shell.

## Smoke tests

```powershell
# Page: expect 200
(Invoke-WebRequest 'http://127.0.0.1:3000/garden-planner.html' -UseBasicParsing).StatusCode
# Assistant route: expect 400 {"error":"gardenId and message are required"} — proves the route is baked into the image
```

## Environment notes (verified 2026-12-12)

- Docker server v29.10.1, compose v5.8.1 — **on PATH** in the current environment. (PROJECT_MEMORY §8's old "full DockerDesktop path" note is stale.)
- `node` is NOT installed locally → always use the `node:20-alpine` container for JS checks.
- PowerShell 7 (`pwsh`) is available.
- PowerShell string interpolation: use `${i}` instead of `$i:` — a colon after a variable name breaks parsing.