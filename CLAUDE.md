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
npm run dist         # build + package installers into release/ (see docs/release.md)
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
  appended with `max + 1`. Use `applySubsetOrder` (`src/shared/ordering.ts`) to reorder;
  `renumber` in `services/tasks.ts` applies it to a day or the backlog, so callers may
  send just the visible (filtered) subset. `tasks.move` = reschedule + position in one
  transaction (used by every cross-list drag).

### Drag and drop

- Single sortable list: `components/SortableTaskList.tsx` (Unscheduled page, grip handle).
- Several lists with cross-list moves: `components/Board.tsx` (`Board` + `BoardList`),
  used by Today and Week. It keeps the dropped layout in local state until the
  `onMove` promise settles, so return the `mutateAsync` promise from `onMove`.
  Containers listed in `sourceOnly` can be dragged out of but not into.
- Pure date arithmetic lives in `src/shared/dates.ts` (UTC-based, DST-safe); renderer
  display formatting in `renderer/src/lib/date.ts`.

### Visibility rules already implemented

- Tasks of deleted projects never appear anywhere.
- Unscheduled = `todo`, no date, not recurring, project is null or active (§4.4).
- Today / Week day lists (`listScheduled`) = `todo` + `done`, not recurring, project null
  or active. Overdue (`isOverdue` in `src/shared/tasks.ts`, `listOverdue`) = `todo`, not
  recurring, date before today. "Today" comes from the renderer (`useToday()`), never
  from the main process.
- A subtask's `project_id` follows its parent; changing the parent's project cascades.
- Subtasks are shown standalone (with a "Parent ›" prefix) everywhere except the project
  page, which nests them under the parent (`subtasksByParent` in `views/TaskGroups.tsx`).

### Subtasks and sequences (M3)

- One level only; enforced in `createTask`. Sibling order = creation order
  (`created_at`, then `backlog_order`); there is no subtask sort column.
- Parent/child rule (design §7.1) is the pure `syncedParentStatus` in
  `src/shared/tasks.ts`; `syncParentStatus` in `services/tasks.ts` applies it after a
  subtask is created, changes status or is deleted. Completing a parent with open
  subtasks requires `completeSubtasks: true`; the renderer asks first via
  `useToggleDone` (`lib/tasks.ts`) + `CompleteParentModal`. Use `useToggleDone` for
  every task checkbox.
- `Task` carries computed `parentTitle`, `subtaskCount`, `openSubtaskCount` (filled in
  `hydrate`); service functions must return hydrated tasks.
- Sequence naming / scheduling are pure functions in `src/shared/sequence.ts`, shared by
  `createSequence` and the dialog's live preview (`components/SequenceModal.tsx`,
  opened with `useUi().openSequenceDialog(defaults)`).

### Recurrence and progress (M4)

- A recurring task is one row; `isRecurring` is derived from `recurrenceRule` (the API
  only takes `recurrenceRule`: a rule turns recurrence on and clears the date, `null`
  turns it off and appends the task to Unscheduled). Recurring tasks never have a date.
- Rule logic is pure in `src/shared/recurrence.ts` (`normalizeRule`, `occursOn`,
  `occurrencesBetween`, `recurringDayState`). `tasks.listRecurring(from, to)` expands
  rules into per-day `RecurringItem`s with that day's log count / amount (open tasks
  on every rule day; done ones only on days with records).
- ProgressLog CRUD + daily check-ins live in `services/progress.ts` (`progress.*` API).
  `Task.progressTotal` is filled in `hydrate`. Writes return `reachedTarget`; the
  renderer's `useAddProgress` / `useUpdateProgress` (`lib/progress.ts`) then open
  `MarkDoneModal`. Estimated completion is the pure `estimateCompletion` in
  `src/shared/progress.ts`.
- UI: `RecurringEntry` (Today group / top of Week columns, not draggable), `QuickLog`
  popover (stops pointer/click propagation so cards don't drag or open), and the
  `RecurrenceEditor` / `ProgressPanel` sections of `TaskDetail`.

### Matrix and project lifecycle (M5)

- Quadrant logic is pure in `src/shared/matrix.ts` (`quadrantOf`, `quadrantFlags`).
  `tasks.listMatrix()` = open tasks (incl. subtasks and recurring), project null or
  active; quadrants have no manual order (decision 36). `views/MatrixView.tsx` uses
  plain dnd-kit draggables/droppables (not `Board`) and keeps a dropped task in its new
  quadrant until the `tasks.update` settles.
- Week and Matrix share the project/tag filter: `lib/filter.ts` (`matchesFilter`,
  `filterDefaults`) + `components/TaskFilters.tsx`; each view keeps its own filter in
  `useUi`. `components/InlineQuickAdd.tsx` is the small add box of columns/quadrants.
- `projects.complete(id, { remaining })` / `projects.delete(id, { remaining })` return
  `{ ok: false, openTaskCount }` while `todo` tasks remain and no action is given
  (design 7.3 / 7.4); `projects.reopen`. "Move remaining" moves whole subtask families
  (decision 38). Tasks can't be put into a completed project (`assertProjectAssignable`).
  Dialogs: `components/ProjectLifecycleModals.tsx`, opened from `ProjectView`.

### Settings, data and shortcuts (M6)

- Settings: `settings` table (key -> JSON), `services/settings.ts` (`getSettings` falls
  back to defaults, `updateSettings` validates). Renderer reads them with `useSettings()`;
  week start via `useWeekStart()` (not in `useUi`). Page: `views/SettingsView.tsx`.
- Export / import: pure DB logic in `services/data.ts` (`exportData`, `parseExport`
  validation, `importData` = replace everything in one transaction with deferred FKs).
  Native dialogs and files live in `src/main/dataFiles.ts`, shared by the app menu
  (`src/main/menu.ts`) and the `data.*` API. `ipc.ts` takes these Electron-bound parts as
  `HostApi` from `index.ts`. After a successful import the renderer reloads the window.
  If you add a table or column, update `ExportData` / `SHAPES` in `services/data.ts`
  (and bump `EXPORT_FORMAT` if old files can no longer be imported as-is).
- Backups: `src/main/backup.ts` (`VACUUM INTO`, newest 10 kept), run from `openDb`'s
  `beforeMigrate` hook at startup and before each import. Folder: `<userData>/backups`.
- Shortcuts: `lib/shortcuts.ts` (`SHORTCUT_GROUPS` is the displayed list — keep it in
  sync), global bindings in `lib/hotkeys.ts`, view-specific ones (Week arrows / T / N,
  Matrix N) in the views. Wrap single-key handlers in `outsideDialogs`. The page's main
  add box is marked with `data-quick-add`.

## Testing

- `src/**/*.test.ts`, run under plain Node. better-sqlite3 13 ships N-API prebuilds that
  load in both Node and Electron, so **no native rebuild** is needed for either.
- Service tests use `memoryDb()` from `src/main/test/db.ts` (in-memory DB + real
  migrations). Test business rules at the service level, not through IPC.
- Design-mandated tests: `occursOn`/`occurrencesBetween` (§5.1,
  `shared/recurrence.test.ts`), sequence naming and scheduling (§7.2), every branch of
  project complete/delete (§7.3, §7.4; `services/projects.test.ts`).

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
| M2 | Today & Week views, drag scheduling/reordering, overdue | ✅ done |
| M3 | Subtasks (one level), parent/child rules, sequence dialog | ✅ done |
| M4 | ProgressLog, progress panel, recurrence rules + Today/Week display | ✅ done |
| M5 | Matrix view, project complete/delete flows | ✅ done |
| M6 | Import/export, auto-backup, shortcuts, settings, packaging | ✅ done |

Packaging: `npm run dist` → `release/` (AppImage verified on Linux; Windows / macOS
untested). Release steps: `docs/release.md`.
