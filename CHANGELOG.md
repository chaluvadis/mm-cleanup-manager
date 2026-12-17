# Changelog

## [1.0.0] - 2026-12-17

### Added
- Cleanup Manager plugin for Mattermost Team Edition 12.2.1
- Channel Cleanup: classify, list, and permanently delete channels
- User Cleanup: list, filter, and permanently delete users
- User Attributes: custom fields (text, select, date, boolean) with per-user values
- Badges: create, edit, delete, manual assign/remove
- Badge Automation: rules with conditions, automatic badge assignment/removal
- Badge Display: post header and profile popover components
- Admin UI: System Console > Plugins > Cleanup Manager with six tabs
- Settings: default page size, inactivity threshold, max badges, bulk confirmation
- Server-side auth middleware with `Mattermost-User-Id` and `PermissionManageSystem` checks
- KV store with compare-and-set, schema version, cascade support
- Mandatory logging with correlation_id, admin_id, source, status fields
- WebSocket events for badge changes
- Go 1.27 with generic methods, `encoding/json/v2`, `uuid`, `strings.CutLast`
- Node.js 26, pnpm 12, TypeScript 7 webapp toolchain
- Compass UI design system
- README, ARCHITECTURE, TEST_PLAN, CHANGELOG documentation

### Known Limitations
- Direct and group message channels cannot be permanently deleted
- No scheduled or background jobs
- Manual badge assignment is one user at a time
- Plugin KV values must be under 64 KB
- Mobile apps do not run web plugins
