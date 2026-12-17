# Architecture

## Components

```
+---------------------+      +---------------------+
|   Mattermost Server |      |   Admin Browser     |
+---------------------+      +---------------------+
|                     |      |                     |
|  Plugin (Go)        |      |  Webapp (React)     |
|  - HTTP API         |----->|  - Admin UI         |
|  - KV Store         |      |  - Post Header      |
|  - Logging          |      |  - Popover          |
|  - Auth Middleware  |      |                     |
+---------------------+      +---------------------+
         |                           |
         | REST API (permanent delete)|
         |                           |
         v                           v
+---------------------+      +---------------------+
|   Core REST API     |      |   Plugin WebSocket  |
|   DELETE /channels  |      |   badges_changed    |
|   DELETE /users     |      |                     |
+---------------------+      +---------------------+
```

## Data Model (Plugin KV Store)

| Key | Value | Description |
|-----|-------|-------------|
| `meta:schema_version` | integer | Schema version checked on activation |
| `settings` | plugin settings object | Default page size, thresholds, etc. |
| `field:<id>` | attribute field definition | Text, select, date, boolean fields |
| `badge:<id>` | badge definition | Name, color, description, enabled |
| `rule:<id>` | automation rule | Conditions, badge_id, enabled |
| `user:<user_id>` | per-user attributes + badges | One key per user, CAS-protected |
| `op:<op_id>` | pending delete operation | 7-day expiry |
| `cascade:<id>` | cascade progress | Idempotent, resumable cascades |

## Request Flows

### Channel Deletion
1. Admin selects channels in the UI
2. Browser calls `POST /channels/delete/prepare` (server validates, logs, creates op records)
3. Browser calls core `DELETE /api/v4/channels/{id}?permanent=true`
4. If 403 and archived, browser calls `POST /operations/{op_id}/unarchive`, retries delete
5. Browser calls `POST /operations/{op_id}/verify` (server verifies with `GetChannel`)
6. Results shown per channel

### User Deletion
Same pattern as channel deletion using `DELETE /api/v4/users/{id}?permanent=true`

### Badge Automation
1. Admin saves user attributes
2. Server evaluates enabled, valid rules referencing changed fields
3. Automatic badge assignments added/removed via CAS
4. WebSocket `badges_changed` event pushed to browsers
5. Badge display updates without refetch

### Rule Change
1. Admin creates/edits/enables/disables/deletes a rule
2. Server re-evaluates all users for that rule
3. Changes pushed via WebSocket

## Module Communication

- All modules share the plugin KV store
- Services communicate through direct method calls
- WebSocket events push badge changes to browsers
- Redux reducer keeps badge display state in sync
