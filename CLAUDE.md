# CLAUDE.md

Stride is a single-user, local-first desktop task manager (Electron) meant to replace
Super Productivity. Focus areas: week view, recurring tasks, sequence tasks, progress logs.

**The design doc is the source of truth: `docs/app-design.md`** (written in Chinese).
Read the relevant section before implementing a feature; section numbers below refer to it.
If an implementation decision deviates from or extends the doc, record it in the doc's
decision log (section 10).

## Language rules (design §0)

- All UI text is **English** (menus, buttons, dialogs, empty states, error messages).
  The doc's Chinese view names map to the English names in parentheses.
- Code comments, commit messages and README are English. No i18n framework in v1.
- Chat with the user may be in Chinese.

## Commands

```bash
npm run dev          # electron-vite dev server + Electron (HMR for renderer)
npm run build        # typecheck + production build into out/
npm start            # run the production build (electron-vite preview)
npm test             # vitest (service + pure-function tests)
npm run typecheck    # tsc for node (main/preload/shared) and web (renderer) projects
npm run db:generate  # drizzle-kit: create a migration after editing src/main/db/schema.ts
```

Before calling work done: `npm run typecheck && npm test`, and `npm run build` if build
config, preload, or main changed.

## Stack

Electron 45 · electron-vite 6 (Vite 8) · React 19 + TypeScript 7 · Mantine 9 (UI) ·
TanStack Query (server state) · Zustand (UI state) · dnd-kit (drag & drop) ·
SQLite via better-sqlite3 + Drizzle ORM · Vitest. Package manager: **npm**.

## Architecture

```
src/
  shared/        types.ts (domain types), api.ts (StrideApi + API_METHODS), pure helpers
  main/          Electron main process — the ONLY place that touches the database
    index.ts     app lifecycle, window, userData path, opens DB
    ipc.ts       createHandlers(db): StrideApi -> ipcMain.handle("<ns>:<method>")
    db/          schema.ts (Drizzle), client.ts (openDb + migrations)
    services/    business logic, one file per entity; functions take `db` as first arg
  preload/       builds window.api from API_METHODS via contextBridge (sandboxed)
  renderer/src/  React app: App.tsx, components/, views/, lib/ (api hooks), store/ (zustand)
drizzle/         generated SQL migrations (committed; applied on startup)
```

- Security: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The
  renderer only talks to main through `window.api`. Keep it that way.
- Preload is sandboxed, so it must stay self-contained (bundled); don't import Node
  modules or externalized packages there.
- Business rules (project completion/deletion, subtask cascade, recurrence dates,
  sequence naming) live in `src/main/services` or as pure functions in `src/shared`,
  with unit tests (design §2.1).

### Adding an API method (4 places)

1. Types in `src/shared/types.ts` (if new inputs/outputs).
2. Method signature in `StrideApi` **and** its name in `API_METHODS` (`src/shared/api.ts`).
   A compile-time check fails if they drift apart.
3. Service function in `src/main/services/<entity>.ts` + tests.
4. Wire it in `createHandlers` in `src/main/ipc.ts` (typed against `StrideApi`).

Renderer: call via `api.<ns>.<method>` from `src/renderer/src/lib/api.ts`. Reads use
`useQuery` hooks there; writes use `useApiMutation`, which invalidates **all** queries
on settle (data set is small and local; keep it simple unless it becomes a problem).

### Database

- File: `<userData>/stride.db`. userData is `~/.config/Stride` when packaged and
  `~/.config/Stride-dev` in dev. `STRIDE_USER_DATA=/some/dir` overrides both (useful for
  throwaway test runs).
- Schema changes: edit `src/main/db/schema.ts` → `npm run db:generate` → commit the new
  file in `drizzle/`. Never edit a migration that has been committed; add a new one.
- Dates are `TEXT` `"YYYY-MM-DD"` (local calendar day); datetimes are ISO-8601 UTC
  strings. Booleans are integer-mode columns. `recurrence_rule` is JSON text.
- `PRAGMA foreign_keys = ON`: deleting a task cascades to subtasks, `task_tags` and
  `progress_logs`. Projects are **soft-deleted** (`deleted_at`).
- Services use synchronous better-sqlite3 calls; use `db.transaction((tx) => ...)` for
  multi-step writes. The `Db` type accepts both a db and a transaction.
- Ordering columns (`sort_order`, `day_order`, `backlog_order`) are REAL; new items are
  appended with `max + 1`. Use `applySubsetOrder` (`src/shared/ordering.ts`) to reorder.

### Visibility rules already implemented

- Tasks of deleted projects never appear anywhere.
- Unscheduled = `todo`, no date, not recurring, project is null or active (§4.4).
- A subtask's `project_id` follows its parent; changing the parent's project cascades.

## Testing

- `src/**/*.test.ts`, run under plain Node. better-sqlite3 13 ships N-API prebuilds that
  load in both Node and Electron, so **no native rebuild** is needed for either.
- Service tests use `memoryDb()` from `src/main/test/db.ts` (in-memory DB + real
  migrations). Test business rules at the service level, not through IPC.
- Design-mandated tests: `occursOn`/`occurrencesBetween` (§5.1), sequence naming and
  scheduling (§7.2), every branch of project complete/delete (§7.3, §7.4).

## Gotchas

- **Linux sandbox**: on Ubuntu 24+ (`kernel.apparmor_restrict_unprivileged_userns=1`)
  Electron aborts with "SUID sandbox helper binary ... not configured correctly". Fix
  once per Electron install:
  `sudo chown root:root node_modules/electron/dist/chrome-sandbox && sudo chmod 4755 node_modules/electron/dist/chrome-sandbox`,
  or for a quick local run use `npx electron-vite dev --noSandbox`.
- **npm allowScripts**: `package.json` has an `allowScripts` allowlist (npm 11). If a new
  dependency needs an install script, approve it explicitly (`npm approve-scripts <pkg>
  --no-allow-scripts-pin`). If `node_modules/electron/dist` is missing after install,
  run `node node_modules/electron/install.js`.
- Only main-process runtime deps belong in `dependencies` (currently better-sqlite3,
  drizzle-orm); everything bundled into the renderer goes in `devDependencies`, so
  packaging doesn't ship it twice.
- `drizzle-kit` loads `schema.ts` without the Vite alias, so the schema uses relative
  imports (not `@shared/...`).
- Mantine 9 API differs from older docs, e.g. `<Collapse expanded>` (not `in`). Check
  the `.d.ts` in node_modules when unsure.

## Milestones (design §9)

| | Scope | Status |
|---|---|---|
| M1 | Skeleton, DB/migrations, IPC, sidebar, project/tag/task CRUD, Unscheduled | ✅ done |
| M2 | Today & Week views, drag scheduling/reordering, overdue | todo |
| M3 | Subtasks (one level), parent/child rules, sequence dialog | todo |
| M4 | ProgressLog, progress panel, recurrence rules + Today/Week display | todo |
| M5 | Matrix view, project complete/delete flows | todo |
| M6 | Import/export, auto-backup, shortcuts, settings, packaging | todo |

Deliberate M1 limitations (to be replaced later):
- Today / Week / Matrix are placeholders (`views/PlaceholderView.tsx`).
- Deleting a project with open tasks is refused (`{ ok: false, openTaskCount }`); the
  archive/complete-remaining flow is M5. Project completion UI is M5.
- No subtask UI yet; project/tag pages list top-level tasks only.
- `electron-builder.yml` exists but packaging hasn't been exercised (M6).
