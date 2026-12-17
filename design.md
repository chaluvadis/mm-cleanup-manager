# Build brief: Cleanup Manager plugin for Mattermost Team Edition 12.2.1

You are building a production-quality Mattermost plugin. This brief is the full specification. It already includes a verified technical assessment of Mattermost 12.2.1 (section 3), so do not repeat that research, but do confirm any API you use against the source before relying on it.

Work conservatively. Prioritise data integrity, security, maintainability and compatibility over speed. Never invent API methods. If something in this brief cannot be done with supported APIs, stop and explain it with a proposed alternative before changing course. Never silently replace requested behaviour with something different.

---

## 1. Target environment

| Item | Value |
| --- | --- |
| Mattermost | Team Edition 12.2.1, open-source build, no licence of any kind |
| Source of truth | `github.com/mattermost/mattermost`, tag `v12.2.1` (commit `24c611dff9a87901fda7f07051095b51b4dfe1da`) |
| Deployment | Kubernetes with the Helm chart, image `mattermost/mattermost-team-edition:12.2.1` |
| Pods | Exactly one replica, deployment strategy `Recreate`. No clustering. |
| Mattermost configuration | Stored in the database (`MM_CONFIG` points to PostgreSQL). Settings are set as `MM_*` environment variables in the Helm values and are read-only in the System Console. |
| File storage | Persistent (volume or S3). Uploaded plugins survive restarts. |
| Logs | JSON console output at Info level, collected from the pod's standard output |
| Size | Fewer than 500 users. Choose simplicity and reliability over scalability. |
| Go | Go 1.27, latest 1.27.x patch and at least 1.27.5, because Mattermost's `server/public` module at `v12.2.1` declares `go 1.27.5`. See section 4, "Go 1.27". |
| Webapp toolchain | Node.js 26 (LTS), pnpm 12, TypeScript 7. See section 7.2, "UI toolchain". |

Plugin manifest:

- `id`: `cleanup-manager`
- `min_server_version`: `12.2.0`, because `KVListWithOptions` and the post-header slot need it
- Both a server part (Go) and a webapp part (React + TypeScript)

## 2. Non-negotiable constraints

1. Do not modify Mattermost core code, core frontend code or core database tables.
2. Do not run any SQL against Mattermost tables. No direct deletes, no direct reads. Use the plugin API and the core REST API only.
3. Do not use, copy or adapt any code from Mattermost's Enterprise directories. Do not check, fake or work around licences. Use only APIs that work on Team Edition.
4. Do not bypass Mattermost permission checks. In particular, never use `GetSession`, `CreateSession` or any other means to act as a user.
5. Every destructive action needs explicit confirmation in the UI.
6. Do not add scheduled or background jobs for badge processing. Evaluation is event-driven only.
7. Do not add bulk *manual* badge assignment. Manual assignment is one user at a time.
8. Do not add external services, a separate database or a separate audit store.
9. Never silently ignore a failed operation. Every failure is shown to the admin and logged.
10. Do not deploy to or change the production server. Testing happens on a separate live test server, and only with explicit approval.

## 3. Verified platform facts (Mattermost 12.2.1)

These were confirmed by reading the `v12.2.1` source. Design around them.

**Permanent deletion is REST-only.**
- The plugin API's `DeleteChannel` only archives. `DeleteUser` only deactivates. `RestoreChannel` (11.10+) unarchives. There is no permanent delete in the plugin API.
- Permanent channel delete: `DELETE /api/v4/channels/{id}?permanent=true`. It checks `delete_public_channel` / `delete_private_channel` for the calling session, then requires `ServiceSettings.EnableAPIChannelDeletion` (401 if off). It always rejects direct and group message channels with 400, for every role.
- Permanent user delete: `DELETE /api/v4/users/{id}?permanent=true`. It requires permission over the target user (`manage_system` if the target is a system admin), then `ServiceSettings.EnableAPIUserDeletion` (401 if off). Core deactivates first, then deletes data in a repeat-safe order with the user record last. One pass deletes at most 10,000 posts and then returns 422 (`app.user.permanent_delete.post_limit.app_error`); calling it again continues. Core does **not** block deleting the last system admin or yourself.
- A permanent user delete removes sessions, tokens, webhooks, slash commands, preferences, channel and group memberships, files, posts, reactions, drafts, scheduled posts, statuses, property values and the user's audit records. It does **not** remove direct or group message channels, and it does not touch plugin KV data.

**The admin's session cannot reach the plugin.**
The server strips the session cookie, the `Authorization` header and the `access_token` query parameter before a request reaches the plugin. The plugin receives only a verified `Mattermost-User-Id` header, which is set only when the session is valid, MFA is satisfied and the CSRF check passed. That's why permanent deletes run in the admin's browser (section 6.1).

**Archived channels.** The `ExperimentalViewArchivedChannels` setting no longer exists in 12.2.1, and a session with `manage_system` passes every channel permission check. Direct permanent deletion of archived channels is therefore expected to work. Implement the fallback in 6.1 anyway, because it has not been confirmed on a live server.

**Discovery.**
- No plugin API call lists all channels. Core `GET /api/v4/channels?include_deleted=true` returns all public and private channels (never direct or group messages) to a system admin session, as `ChannelListWithTeamData`.
- `GetChannelsForTeamForUser(teamID, userID, includeDeleted)` with `teamID = ""` returns all of a user's channels, including direct and group messages. Deactivated users keep their memberships.
- Users: `GetUsers(UserGetOptions)` (active/inactive filters, paging) and `SearchUsers(UserSearch)`.

**Storage.** Use the plugin KV store with `KVSetWithOptions` (`Atomic` + `OldValue`) or `KVCompareAndSet`. There are no multi-key transactions. Use `KVListWithOptions` with `Prefix` (12.2+) for listing, and page until a page is shorter than the page size. Keep each value well under 64 KB.

**Hooks.** `UserHasBeenDeactivated` exists. There is no hook for permanent user deletion. Configuration hooks don't identify which admin made a change.

**Logging.** `LogInfo`, `LogWarn` and `LogError` go to the server logger, which adds `plugin_id`. Each key-value pair becomes a JSON field.

**Webapp slots.**
- `registerPostHeaderComponent(component)`: renders in each post header, in the username row, after the timestamp, and receives `post`. It is hidden on consecutive posts by the same author unless compact display is on.
- `registerPopoverUserAttributesComponent(component)`: renders below the profile popover's attributes and receives `user`, `hide`, `status`.
- `registerAdminConsoleCustomSetting(key, component, {showTitle})` for the System Console page. Do not use `registerAdminConsolePlugin`; it is low-level with no stability guarantee.
- `registerReducer`, `registerWebSocketEventHandler` (server events arrive as `custom_cleanup-manager_<event>`).
- Host-provided libraries (webpack `externals`; never bundle a second copy): React, ReactDOM, react-intl, Redux, react-redux, react-router-dom, prop-types. Mattermost 12.2.1 runs React 19.3.1, so the dev-only React versions and types must match it. Shared components load from the host through `window.loadSharedDependency`: `@mattermost/shared/components/button`, `emoji`, `shortcut_key`, `tooltip` (`WithTooltip`). Do not use `window.Components` or `window.ProductApi`; they change without notice. Do not add react-bootstrap, MUI, Emotion or Sass.
- Mobile apps do not run web plugins, so badges are web and desktop only.

## 4. Mattermost best practices to follow

- Start from `mattermost/mattermost-plugin-starter-template` (latest main): its Makefile, `plugin.json` layout, Go module layout, webapp build and lint config. Use `make dist`, `make check-style`, `make test`.
- Server: use the `pluginapi` client (`github.com/mattermost/mattermost/server/public/pluginapi`), pinned to the `v12.2.1` tag of `server/public`. Keep a thin HTTP layer (gorilla/mux, as in the template) over a service layer over a store layer, so services are unit-testable with mocks.
- Authenticate every route with the `Mattermost-User-Id` header and reject blank values (Mattermost's documented practice). Pass `r.Context()` into long-running work and stop when it is cancelled.
- Webapp: follow the starter template's `webapp/AGENTS.md` in full. It is Mattermost's own rulebook for plugin UIs, adapted from the core webapp's style guide, and it takes precedence over anything in this brief that conflicts with it. Report any such conflict at the next checkpoint.
- Webapp: build every plugin route from the server's configured `SiteURL` (path only, no trailing slash) plus `/plugins/cleanup-manager`. Wrap every `fetch` in `Client4.getOptions(...)` so the CSRF token is sent. Use `Client4` from `mattermost-redux` for core REST calls.
- Put static files in `public/`. Translations go in the template's `webapp/i18n/en.json` and load through `registerTranslations`. All UI strings go through `react-intl`, preferring `<FormattedMessage>` and using `useIntl` only for string props.
- Version the plugin with semantic versioning. Stored data carries a `schema_version` so upgrades and rollbacks are safe (section 5).

### Go 1.27

Write all server code in idiomatic, modern Go 1.27, using new language and library features wherever they make the code clearer or safer. Do not use them where they would add cleverness without benefit.

**Toolchain and module**
- `go.mod`: `go 1.27.5` or later, plus a `toolchain` line for the latest 1.27.x patch release. Update the starter template's `go.mod`, CI and Makefile accordingly.
- Use a `golangci-lint` release that supports Go 1.27. Don't use any `GOEXPERIMENT` features, such as `simd`.
- `go vet ./...` must be clean. This includes the 1.27 printf check for `%w` with pointer-to-error values, and the `stdversion` check that `go test` now runs by default.
- Run `go fix ./...`, including the 1.27 modernizers (`atomictypes`, `embedlit`, `slicesbackward`, `unsafefuncs`, `waitgroupgo`), and commit the result. CI fails if `go fix` would change anything.

**Go 1.27 language features to use**
- **Generic methods** (new in 1.27). Use them for typed KV access on the store, for example `func (s *Store) GetJSON[T any](key string) (T, bool, error)` and `func (s *Store) UpdateJSON[T any](key string, fn func(*T) error) error` for the compare-and-set retry loop. Go doesn't allow a generic method to satisfy an interface method, so the store interface used for mocking exposes concrete per-entity methods (`GetBadge`, `UpdateUser`, and so on), each implemented with the generic helpers.
- **Struct literal keys for promoted fields** (new in 1.27). Use them where log and response structs embed shared parts, such as a common `logFields` embedded in action-specific entries.
- **Wider function type inference** (new in 1.27). Pass generic functions directly where a concrete function type is expected, such as validators per field type in a `map[FieldType]func(string) error`, without explicit instantiation.

**Standard library to use**
- `encoding/json/v2` (new in 1.27) for the plugin's own HTTP request and response bodies and for KV values. It rejects duplicate keys and invalid UTF-8 by default, which strengthens input validation. Its defaults differ from `encoding/json`, for example for nil slices and maps and for `omitempty`. Choose options explicitly, keep stored JSON stable across versions, and add round-trip tests for every stored type. Mattermost `model` types keep the encoding Mattermost uses.
- `uuid` (new in 1.27) for `correlation_id` values. Entity IDs and operation IDs that pass through the API use `model.NewId()`, so `model.IsValidId` can validate them.
- `strings.CutLast` (new in 1.27) where parsing needs it, for example DM channel names `<id>__<id>`.
- From earlier releases, use where natural:
  - range-over-func iterators (`iter.Seq2`) for paging through KV keys and users
  - `slices` and `maps` helpers, `min`/`max`, `range` over integers
  - `errors.AsType` for typed error checks
  - `sync.WaitGroup.Go`
  - `context` cancellation from `r.Context()`
- **Tests:** table-driven tests. Use `testing/synctest`, including the new 1.27 `synctest.Sleep`, for retry and back-off logic and deferred verification timing. Use `net/http/httptest` (including the new in-memory `NewTestServer` where it helps) for HTTP handler tests.

Logging still goes only through the plugin API logger (section 9), not `log/slog` directly, because only the plugin API logger writes into Mattermost's server log.

## 5. Data model (plugin KV store)

| Key | Value | Notes |
| --- | --- | --- |
| `meta:schema_version` | integer | Checked in `OnActivate`. Newer than the code knows → refuse to write, log an error, and show a read-only banner in the UI. Older → migrate idempotently. |
| `settings` | plugin settings object | See 7.6 |
| `field:<id>` | `{id, name, description, type, options[], sort_order, created_at, updated_at, updated_by}` | `type`: `text`, `select`, `date`, `boolean`. `options`: `[{id, label}]` for `select`. |
| `badge:<id>` | `{id, name, color, description, enabled, created_at, updated_at, updated_by}` | `name` unique (case-insensitive), max 24 characters. `color` is `#RRGGBB`. |
| `rule:<id>` | `{id, name, enabled, conditions[], badge_id, invalid_reason?, created_at, updated_at, updated_by}` | `conditions` combine with AND. 1 to 5 conditions. |
| `user:<user_id>` | `{attributes: {field_id: value}, badges: [assignment], updated_at}` | One key per user, always written with compare-and-set |
| `op:<op_id>` | pending delete operation (6.1) | Written with a 7-day expiry |

Assignment shape: `{badge_id, manual?: {by, at}, automatic?: {rule_ids: [...], at}}`. A badge appears in a user's list once, whatever its sources. It is removed only when neither source remains.

Every read-modify-write of a key uses compare-and-set with up to 5 retries and a short random delay. Each changed value is computed in full before a single write, so a failure leaves the old value intact.

Cascades (deleting a field, an option or a badge) touch many keys. They must be idempotent and resumable: record the cascade's progress, and on the next `OnActivate` or admin request finish any unfinished cascade.

## 6. Modules

### 6.1 Channel Cleanup

**Listing.** The browser pages through core `GET /api/v4/channels?include_deleted=true` with the admin's session. It sends the channel IDs to the plugin's classify endpoint, which returns per channel:
- member count
- whether the creator is deactivated or missing
- a category: `active`, `archived`, `inaccessible` (private, zero members), or `associated_with_inactive_user` (creator deactivated or deleted)

A separate plugin endpoint returns direct and group message channels where every other member is deactivated or missing. It loops over deactivated users and calls `GetChannelsForTeamForUser("", userID, true)`. These channels are shown **read-only**, with a clear note that Mattermost cannot delete them.

Search by name and display name. Filter by category, team and type (public/private). Paginate with 50 per page by default. Never delete anything based on inactivity alone.

**Details.** Before deletion, show for each channel: display name, name, team, type, category, archived date, member count, creator, and created date.

**Permanent delete flow.** The browser runs the delete; the plugin logs and verifies on the server.
1. The admin selects channels (one or many) and confirms in a dialog (7.3). The plugin endpoint `POST /api/v1/channels/delete/prepare` re-checks permissions and the `EnableAPIChannelDeletion` setting. It rejects direct and group message channels. It logs `channel_selected_for_deletion` per channel and `channel_deletion_attempt`, writes an `op:` record per channel, and returns an operation ID per channel.
2. For each channel, the browser calls core `DELETE /api/v4/channels/{id}?permanent=true` through `Client4`.
3. If that returns 403 and the channel is archived, the browser asks the plugin to unarchive it (`POST /api/v1/operations/{op_id}/unarchive`, which runs `RestoreChannel` and is logged), then retries the delete once.
4. The browser calls `POST /api/v1/operations/{op_id}/verify` with the HTTP status and error message it received. The plugin checks with `GetChannel` on its own:
   - Not found → log `channel_deletion_success`.
   - Still exists → log `channel_deletion_failure`, including the browser's reported error, labelled as reported by the client. If the plugin had unarchived the channel, it re-archives it with `DeleteChannel` and logs `channel_rearchived`.
5. Results appear per channel in a results table: deleted, failed (with reason), or skipped.
6. An `op:` record that was never verified (for example, the browser was closed) is verified the next time any admin calls the plugin, and the result is logged with `"source":"deferred_verification"`.

Bulk delete runs channel by channel, never stopping at the first failure. Show progress (`n of m`) and allow cancelling channels not yet started.

### 6.2 User Cleanup

**Listing.** All on the plugin server: `GetUsers` / `SearchUsers` with paging. Filters:
- `active`
- `deactivated`
- `inactive for N days`: active accounts with no activity for N days, using the status `LastActivityAt`. Label this clearly as "no recent activity", not as an account state.

Search by username, email and display name. Bots are excluded unless a "Show bots" filter is on.

**Details.** Before deletion, show for each user: username, display name, email, account state, roles, last activity, created date, their teams, and their channel count and channel list (`GetChannelsForTeamForUser("", id, false)`, paged).

**Server-side guard rails.** The prepare step refuses: the calling admin themself, the last active system admin, and any user the caller lacks permission for.

**Warning dialog.** State plainly that permanent deletion is irreversible and removes the user's posts, files, reactions, memberships, sessions, tokens, webhooks and slash commands. State also that direct and group message channels and other people's replies remain. Typed confirmation is required (7.3).

**Delete flow.** Same pattern as 6.1: plugin prepare, browser `DELETE /api/v4/users/{id}?permanent=true`, plugin verify with `GetUser`.
- A 422 post-limit response is recorded as `partial`, shown as "Partly deleted: continue", and logged with `status: partial`. The admin can run the next pass.
- When the plugin confirms a user is gone, it deletes that user's `user:` key and logs `user_plugin_data_removed`.
- If plugin data is found for a user who no longer exists (for example, deleted with `mmctl`), it is skipped on read and cleaned up when found, with a log line.

### 6.3 User Attributes

- Field types: text (max 256 characters, trimmed), select (single choice from options), date (`YYYY-MM-DD`), boolean.
- Admins create, rename, re-describe, reorder and delete fields, and add, rename, reorder and remove select options.
- Removing an option clears that value from users who had it. Deleting a field removes its values from all users. Either one marks rules that use it as invalid: the rule is disabled, its `invalid_reason` is set, its automatic assignments are removed, and everything is logged.
- Admins edit one user's attributes from a user picker. Each save validates on the server, writes the `user:` key atomically, logs the change, then runs automation (6.5).
- Attribute values are visible only to system admins. No endpoint for non-admins returns them.

### 6.4 Badges

- Fields: name, colour, optional description, enabled. Admins create, edit and delete badges.
- The text colour on a badge is chosen automatically, black or white, for WCAG AA contrast against the badge colour. Offer a palette of 8 preset colours plus a hex input.
- A user can hold many badges. Manual assign and remove happen one user at a time. Removing a badge manually removes only its manual source; an automatic source stays.
- Disabling a badge hides it everywhere and keeps its assignments. Deleting a badge removes all its assignments and disables rules that target it, with `invalid_reason` set.
- Badges are descriptive labels only. They never change roles or permissions.

### 6.5 Badge automation

- A rule says: IF all conditions are true THEN assign badge X.
- Operators by field type:
  - text: `equals`, `not_equals` (case-insensitive, trimmed)
  - select: `is`, `is_not`
  - boolean: `is_true`, `is_false`
  - date: `on`, `before`, `after`
- After a user's attributes are saved, evaluate only enabled, valid rules that reference a changed field, for that user. Compute the user's new automatic badge set:
  - add assignments whose rules now match
  - remove the rule ID from assignments whose rules no longer match, and remove the assignment when no source is left
  - never touch the manual source
- Creating, editing, enabling, disabling or deleting a rule re-evaluates all users for that rule. This is an approved exception and the only bulk badge operation. It runs synchronously with progress, user by user, and a failure on one user is logged and does not stop the others.
- Duplicates are impossible by construction (one entry per badge per user). Every write is a single compare-and-set of the full user record.
- A failed evaluation leaves the previous assignments untouched and logs `rule_evaluation_failed`.
- Each change is pushed to browsers with `PublishWebSocketEvent("badges_changed", {user_id, badge_ids})`. Badge definition changes send `badge_definitions_changed`.

### 6.6 Badge display

- On load, the webapp makes one request to `GET /api/v1/badges/display`, which any logged-in user may call. It returns `{badges: {id: {name, color, text_color}}, users: {user_id: [badge_id]}}` for enabled badges only, and nothing else. This is kept in a plugin Redux reducer and updated from WebSocket events. Neither slot may fetch per post or per popover.
- **Post header** (`registerPostHeaderComponent`): compact pills built on Compass `tag` styling, using Compass type tokens and `var(--radius-pill)`, showing up to 3 badges plus a `+N` pill. Each pill has a tooltip (`WithTooltip`) with the badge description. Render `null` when the user has no badges.
- **Profile popover** (`registerPopoverUserAttributesComponent`): a "Badges" label and all of the user's badges as wrapped pills with descriptions in tooltips. Render `null` when there are none.
- Do not change how messages themselves render.

## 7. Administration UI

### 7.1 Placement

The whole admin UI lives on the plugin's settings page: **System Console > Plugins > Cleanup Manager**. Use one `custom` setting in `settings_schema`, registered with `registerAdminConsoleCustomSetting(..., {showTitle: false})` and rendered full width. It must not mark Mattermost's config form as dirty: the app saves through its own API, never through the config Save button. There is no user-facing app, no channel header button and no main-menu item.

Sections, shown as tabs in this order: **Channel Cleanup · User Cleanup · User Attributes · Badges · Badge Automation · Settings**.

At the top, a status strip shows whether `EnableAPIChannelDeletion` and `EnableAPIUserDeletion` are on (read via `GetConfig` on the server). When one is off, the matching delete buttons are disabled. Their tooltip names the setting and the exact Helm environment variable to set: `MM_SERVICESETTINGS_ENABLEAPICHANNELDELETION=true` or `MM_SERVICESETTINGS_ENABLEAPIUSERDELETION=true`.

### 7.2 Follow Mattermost's design language

Before writing UI code, study the 12.2.1 webapp source for the System Console (`webapp/channels/src/components/admin_console/`), especially the user and channel list pages. Match their layout, spacing, typography, table, search, filter and pagination patterns.

**UI toolchain.** Use the starter template's webapp setup as it stands, with these changes:
- **Node.js 26** (LTS), latest 26.x patch. Set `.nvmrc` to `26` and `"engines": {"node": ">=26 <27"}` in `webapp/package.json`. The template pins Node 24, so confirm that webpack, Babel, Jest and ESLint all run cleanly on Node 26, and report any that don't.
- **pnpm 12** as the only package manager:
  - Install it from the `latest-12` dist-tag (`pnpm self-update latest-12`). npm's `latest` tag still points to pnpm 11.
  - Set `"packageManager": "pnpm@12.<x>.<y>"` (exact version) in `webapp/package.json`.
  - Replace `package-lock.json` with a committed `pnpm-lock.yaml`.
  - Change every `npm` call in the template's `Makefile` and `build/*.mk` (including the `npm` availability check in `build/setup.mk`) and in CI to the pnpm equivalent. Use `pnpm install --frozen-lockfile` in CI and `make dist`.
  - Declare every package the code imports in `package.json`. pnpm's strict `node_modules` layout exposes undeclared dependencies, so don't paper over that with `shamefully-hoist` or `public-hoist-pattern`; fix the declarations instead.
  - `pnpm audit --prod` must report 0 advisories for the shipped bundle.
- **TypeScript 7** for type-checking, in strict mode:
  - TypeScript 7.0 has no programmatic API yet, which is expected in 7.1, so tools that use the API can't run on it. In this template that's the `@typescript-eslint` parser and plugin.
  - Follow Microsoft's side-by-side setup. In `devDependencies`, set `"typescript": "npm:@typescript/typescript6@^6.0.2"` for API consumers such as typescript-eslint, and add `"@typescript/native": "npm:typescript@^7.0.x"` so `pnpm exec tsc` runs TypeScript 7. Mattermost's own 12.2.1 webapp also uses the `@typescript/typescript6` package.
  - Upgrade `@typescript-eslint/*` to a version that supports TypeScript 6.
  - `check-types` runs TypeScript 7's `tsc --noEmit` and must be clean.
  - Bundling stays on webpack 5 with Babel's `@babel/preset-typescript`, and tests on Jest via Babel. Neither uses the TypeScript compiler, so neither is affected.
  - When TypeScript 7.1 ships its API, drop the TypeScript 6 alias. Note this in `CHANGELOG.md` as follow-up work.
- React, ReactDOM and their `@types` as dev-only dependencies matching the host's React 19.x, because `min_server_version` is 12.2.0. Keep the template's `jsx_runtime` alias.
- `@mattermost/types`, `@mattermost/client` and `mattermost-redux` at the newest published versions compatible with 12.2. Use the template's pins if no 12.x versions are published.
- **Compass, Mattermost's design system:**
  - `@mattermost/compass-ui` for components, imported by subpath (for example `@mattermost/compass-ui/components/button`). `src/index.tsx` imports `@mattermost/compass-ui/styles` once. Never import `styles/standalone`, which overrides the user's theme, and never use `@mattermost/compass-proto`.
  - `@mattermost/compass-icons/components` for icons. Inside a Compass slot, wrap them in Compass `Icon` with no `size`.
  - Compass UI is an alpha package: pin an exact version and check its exports before use.
- Plain co-located CSS files, no CSS-in-JS. Jest + React Testing Library, ESLint with `@mattermost/eslint-plugin`.

**Components.** Before building any control, check what `@mattermost/compass-ui` exports, and use the Compass component when one exists. Do not recreate one. For this plugin that means:
- `admin-console-header`, `admin-panel`, `admin-panel-header`, `admin-panel-footer` and `admin-console-footer` for page structure
- `tabs` for the six sections
- `search-input`, `select`, `combobox`, `chip` and `checkbox` for search, filters and selection
- `text-input`, `text-area`, `field`, `field-message`, `switch`, `radio` and `date-range-picker` for forms
- `button` and `icon-button` for actions
- `tag` for category and status labels
- `empty-state`, `spinner`, `progress-bar`, `section-notice`, `error-message` and `toast` for states and feedback
- `tooltip`: use `WithTooltip` from `@mattermost/shared/components/tooltip`, as the template directs for 12.0+
- `user-avatar` in user lists

Compass has no data-table component: build tables with semantic `<table>` markup styled with Compass tokens. They follow the layout of the System Console's own user and channel lists in the 12.2.1 source (`webapp/channels/src/components/admin_console/`). Study those pages before writing UI code.

**Dialogs.** The template notes that Compass modals are not yet adopted in the host, and no published host modal fits a delete confirmation. Use Compass `modal`, `modal-header` and `modal-footer` for the confirmation dialogs in 7.3. Raise this choice at the first UI checkpoint so the user can approve it or ask for an alternative.

**Styling rules (from the template):**
- Co-locate `component.css` with `component.tsx`. Each component's root class is the plugin prefix plus the component name in PascalCase, for example `.CleanupManager-ChannelTable`, with BEM children (`.CleanupManager-ChannelTable__row`) and modifiers as separate classes.
- No `!important`, no inline `style` and no element selectors. The one allowed exception is setting two CSS custom properties on a badge pill, `--cm-badge-bg` and `--cm-badge-fg`, for admin-chosen colours.
- Colours come only from host theme variables, for example `--center-channel-color`, `--button-bg` and `--error-text`, with `rgba(var(--center-channel-color-rgb), 0.72)` for transparency.
- Spacing, radius, elevation, type sizes and motion come only from Compass tokens, for example `--spacing-m`, `--font-size-100`, `--line-height-100` and `--font-weight-semibold`. Pills use `var(--radius-pill)`. Never hard-code these values.
- Test in the default light theme and in "Mattermost Dark".

**Formatting values.** Times use Luxon, shown in the admin's locale and timezone.
- **States:** every list has loading (skeleton rows), empty (icon, one line, primary action), error (message and retry) and no-results (with "clear filters") states.
- **Feedback:** short success messages for routine saves, and a persistent results panel for any destructive or bulk operation.
- **Accessibility:** WCAG 2.1 AA. Everything is keyboard-reachable with visible focus. Dialogs trap focus and close with Esc (except while an operation runs). Controls have labels and `aria-*` attributes. Results announce through `aria-live`. Colour is never the only signal.

### 7.3 Confirmation for destructive actions

- **Single delete:** a dialog that names the item and lists the consequences, with "Delete permanently" as a danger button. Cancel is focused by default.
- **Bulk delete, or any user delete:** the admin also types `DELETE` to enable the button. The dialog lists the first 10 items and "+N more".
- Deleting a field, option, badge or rule shows how many users or rules are affected before confirming.

### 7.4 Pagination, search and filters

Server-side paging everywhere (default 50, choice of 25/50/100). Search is debounced by 300 ms. Filters show as removable chips. List state (page, filters) is kept when switching tabs.

### 7.5 Concurrency in the UI

If a compare-and-set conflict persists after retries, the API returns 409. The UI then shows "This was changed by another admin" and reloads the item.

### 7.6 Settings tab

These are stored in plugin KV and saved through the plugin API, so every change is logged with the admin's ID:
- default page size
- the "no recent activity" threshold in days (default 90)
- maximum badges shown in post headers (1 to 5, default 3)
- the bulk confirmation threshold (default 1, so all bulk operations require typed confirmation)

## 8. Server API

All routes live under `/plugins/cleanup-manager/api/v1`, with JSON bodies and responses. Every route except `GET /badges/display` requires `Mattermost-User-Id` **and** `HasPermissionTo(userID, model.PermissionManageSystem)`, checked on the server for every request (401 or 403 otherwise). Validate every input: IDs with `model.IsValidId`, lengths, enums and colour format. Return errors as `{error: {code, message}}` with correct HTTP status codes.

| Method and path | Purpose |
| --- | --- |
| `GET /status` | Deletion settings, schema version, plugin version |
| `POST /channels/classify` | Categories and details for a list of channel IDs |
| `GET /channels/orphaned-dms` | Direct and group message channels with no active other member (read-only) |
| `POST /channels/delete/prepare` | Validate, log selection and attempt, create operation records |
| `POST /operations/{op_id}/unarchive` | Fallback unarchive (6.1 step 3) |
| `POST /operations/{op_id}/verify` | Verify the outcome on the server and log it |
| `GET /users`, `GET /users/{id}` | List, search, filter, details and channels |
| `POST /users/delete/prepare` | Guard rails, log selection and attempt, create operation records |
| `GET/POST /fields`, `PUT/DELETE /fields/{id}` | Attribute fields and options |
| `GET/PUT /users/{id}/attributes` | One user's attribute values |
| `GET/POST /badges`, `PUT/DELETE /badges/{id}` | Badge definitions |
| `POST/DELETE /users/{id}/badges/{badge_id}` | Manual assign and remove |
| `GET/POST /rules`, `PUT/DELETE /rules/{id}` | Rules. Writes trigger re-evaluation. |
| `GET/PUT /settings` | Plugin settings |
| `GET /badges/display` | Any logged-in user: badge names and colours per user ID only |

## 9. Logging (mandatory)

Every administrative and automatic action is logged through `LogInfo`, `LogWarn` or `LogError`, never only in the browser. Use one helper that always writes these key-value fields:

`plugin` (`cleanup-manager`), `action`, `correlation_id` (one per admin request, reused by everything that request causes, including automation), `admin_id` (empty for deferred verification), `target_type`, `target_id`, `target_name` (where known), `source` (`manual`, `automatic` or `deferred_verification`), `status` (`attempt`, `success`, `failure` or `partial`), `timestamp` (ISO-8601 UTC), and `error` (on failure). Add action-specific fields such as `badge_id`, `badge`, `rule_id`, `field_id` and `op_id`.

Levels: Info for attempt and success, Warn for partial results, fallbacks and deferred verification, Error for failures.

Actions to log at least:
- **Channels:** `channel_selected_for_deletion`, `channel_deletion_attempt`, `channel_unarchived_for_deletion`, `channel_deletion_success`, `channel_deletion_failure`, `channel_rearchived`
- **Users:** `user_selected_for_deletion`, `user_deletion_attempt`, `user_deletion_success`, `user_deletion_partial`, `user_deletion_failure`, `user_plugin_data_removed`
- **Attributes:** `attribute_field_created`, `attribute_field_updated`, `attribute_field_deleted`, `attribute_option_removed`, `user_attributes_updated` (names of changed fields, never values)
- **Badges:** `badge_created`, `badge_updated`, `badge_deleted`, `badge_manual_assigned`, `badge_manual_removed`
- **Automation:** `rule_created`, `rule_updated`, `rule_enabled`, `rule_disabled`, `rule_deleted`, `rule_invalidated`, `badge_automatic_assigned`, `badge_automatic_removed`, `rule_evaluation_failed`
- **Plugin:** `settings_updated` (keys changed, old and new values), `plugin_activated`, `schema_migrated`, `cascade_resumed`

Never log passwords, tokens, session IDs, email addresses, or attribute values. Usernames and channel names as `target_name` are fine.

## 10. Testing

- **Go unit tests** for services, using `plugintest.API` mocks: authorization on every route, input validation, compare-and-set conflicts and retries, cascades resuming after interruption, rule evaluation (all operators, multiple rules on one badge, manual + automatic on one badge, field and badge deletion), the delete prepare guard rails, verify outcomes (deleted, still there, partial), and that every action emits its log line with the required fields.
- **Webapp tests** (Jest + React Testing Library): the confirmation dialogs, typed confirmation, disabled delete states, the bulk results panel, and the badge components (null when empty, `+N` overflow).
- `make check-style` and `make test` must pass with no lint errors.
- **Manual test plan** in `docs/TEST_PLAN.md`, to be run on the live test server only (disposable users and channels). It covers install, activation, every module, restart persistence (`kubectl rollout restart`), upgrade and downgrade, and logs. It explicitly records which archived-channel path ran (direct delete or the 403 fallback) and whether deleted users' direct-message channels appear in the read-only list.

## 11. README.md (required)

The README is for Mattermost administrators. It must cover:

1. What the plugin does, module by module, and what it deliberately does not do (no permission changes, no scheduled jobs, no bulk manual badges, no deletion of direct or group message channels).
2. Requirements: Team Edition 12.2.0 or later (tested on 12.2.1), single replica, persistent file storage, database-backed configuration.
3. **Required Mattermost configuration**, as a table of setting, Helm environment variable, why it's needed and what happens without it:
   - `PluginSettings.EnableUploads` → `MM_PLUGINSETTINGS_ENABLEUPLOADS=true` (to upload the plugin)
   - `ServiceSettings.EnableAPIChannelDeletion` → `MM_SERVICESETTINGS_ENABLEAPICHANNELDELETION=true`
   - `ServiceSettings.EnableAPIUserDeletion` → `MM_SERVICESETTINGS_ENABLEAPIUSERDELETION=true`
   - plugin signature settings, if the plugin is unsigned
   - logging: JSON console output at Info level

   Explain that changing these Helm values restarts the pod.
4. Installation on Kubernetes/Helm, step by step, and enabling the plugin.
5. Using each section of the admin UI, with what each delete removes and keeps.
6. How badge automation behaves: when it runs, manual vs automatic sources, what happens on rule, field and badge changes.
7. Logging: the field list, the action list, and example `kubectl logs ... | jq 'select(.plugin_id=="cleanup-manager")'` queries.
8. Security model: system admins only, server-side checks, what the public badge endpoint exposes.
9. Upgrade, rollback (including schema version behaviour) and backup advice.
10. Troubleshooting: 401 or 403 on delete, the "partly deleted" user, the plugin disabled after restart, badges not showing, WebSocket updates.
11. Known limitations.

Also provide `docs/ARCHITECTURE.md` (components, data model, request flows for delete and automation, how modules communicate) and `CHANGELOG.md`.

## 12. Order of work and checkpoints

Build incrementally. After each step, run the tests and summarise what was done before moving on.

1. Scaffold from the starter template, manifest, System Console page with an empty tab shell, auth middleware, logging helper, KV store layer with compare-and-set and schema version.
2. Channel Cleanup.
3. User Cleanup.
4. User Attributes.
5. Badges.
6. Badge display (post header and popover).
7. Badge automation.
8. README, architecture doc, test plan, changelog, final `make dist`.

Stop and ask the user before continuing if:
- an API in this brief behaves differently from section 3
- a requirement can't be met with supported APIs
- you would need to change anything in sections 2 or 9

## 13. Deliverables and definition of done

**Deliverables:**
- the complete source repository
- `dist/cleanup-manager-<version>.tar.gz`
- `README.md`, `docs/ARCHITECTURE.md`, `docs/TEST_PLAN.md`, `CHANGELOG.md`
- a short list of anything not done, and why

**Done means:**
- the plugin builds cleanly and installs on Team Edition 12.2.1
- the plugin is reachable at System Console > Plugins > Cleanup Manager, and all six tabs work
- permanent channel and user deletion work through core APIs with confirmation, per-item results and server-side verification
- attributes, badges and rules persist across a pod restart
- badges appear in post headers and profile popovers without a request per post
- automation assigns and removes on attribute changes and on rule changes, and never touches manual badges
- every action in section 9 is in the server logs with the required fields
- every admin route rejects non-admins on the server
- no core files were changed and no SQL was run against Mattermost tables
- `make check-style` and `make test` pass
- the webapp installs with `pnpm install --frozen-lockfile` on Node 26, type-checks cleanly with TypeScript 7, and `pnpm audit --prod` reports 0 advisories
- the server builds with Go 1.27.x, and `go vet ./...` and `go fix ./...` leave nothing to report or change
