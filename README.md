# Cleanup Manager Plugin for Mattermost

A production-quality Mattermost plugin for Team Edition 12.2.1 that provides channel and user cleanup, user attributes, badges, and badge automation.

## Modules

### Channel Cleanup
List, classify, and permanently delete channels. Channels are categorized as active, archived, inaccessible (private with zero members), or associated with an inactive user. Direct and group message channels are shown read-only and cannot be deleted.

### User Cleanup
List, filter, and permanently delete users. Filter by active, deactivated, or inactive for N days. Permanent deletion removes posts, files, reactions, memberships, sessions, tokens, webhooks, and slash commands.

### User Attributes
Create and manage custom attribute fields (text, select, date, boolean) for users. Edit attributes one user at a time. Visible only to system admins.

### Badges
Create, edit, and delete badges with custom colors and automatic WCAG AA contrast text color. Badges are descriptive labels only and never change roles or permissions. Manual badge assignment and removal happen one user at a time.

### Badge Automation
Create rules that automatically assign badges when all conditions are met. Rules are re-evaluated when attributes change or when rules are created, edited, enabled, disabled, or deleted. Manual badge sources are never touched by automation.

### Badge Display
Badges appear in post headers (up to 3 plus +N overflow) and profile popovers. No per-post or per-popover fetches - data is loaded once and updated via WebSocket events.

## Requirements

- Mattermost Team Edition 12.2.0 or later (tested on 12.2.1)
- Single replica Kubernetes deployment
- Persistent file storage
- Database-backed configuration (`MM_CONFIG` points to PostgreSQL)

## Required Mattermost Configuration

| Setting | Helm Environment Variable | Why | Without It |
|---------|--------------------------|-----|------------|
| `PluginSettings.EnableUploads` | `MM_PLUGINSETTINGS_ENABLEUPLOADS=true` | To upload the plugin | Plugin cannot be installed |
| `ServiceSettings.EnableAPIChannelDeletion` | `MM_SERVICESETTINGS_ENABLEAPICHANNELDELETION=true` | Permanent channel deletion | Channel delete buttons disabled |
| `ServiceSettings.EnableAPIUserDeletion` | `MM_SERVICESETTINGS_ENABLEAPIUSERDELETION=true` | Permanent user deletion | User delete buttons disabled |

Changing these Helm values restarts the pod.

## Installation

1. Build the plugin: `make dist`
2. Upload `dist/cleanup-manager-1.0.0.tar.gz` through System Console > Plugins > Management
3. Enable the plugin
4. Navigate to System Console > Plugins > Cleanup Manager

## Using the Admin UI

The admin UI lives at System Console > Plugins > Cleanup Manager with six tabs:

- **Channel Cleanup**: Search, filter, and permanently delete channels
- **User Cleanup**: Search, filter, and permanently delete users
- **User Attributes**: Manage attribute fields and edit per-user values
- **Badges**: Create, edit, and delete badge definitions
- **Badge Automation**: Create rules for automatic badge assignment
- **Settings**: Configure plugin defaults

All destructive actions require explicit confirmation. Bulk operations require typing `DELETE`.

## Badge Automation

Rules are evaluated:
- When a user's attributes are saved (for that user only)
- When a rule is created, edited, enabled, disabled, or deleted (all users)

Automatic badge sources are managed by rules. Manual badge sources are managed by admins. A badge appears on a user if either source remains.

## Logging

All administrative actions are logged to the Mattermost server log. Filter with:

```bash
kubectl logs <pod> | jq 'select(.plugin_id=="cleanup-manager")'
```

Log fields include: `plugin`, `action`, `correlation_id`, `admin_id`, `target_type`, `target_id`, `target_name`, `source`, `status`, `timestamp`, `error`.

## Security Model

- System admins only
- Server-side permission checks on every route
- Public badge endpoint (`GET /badges/display`) exposes only badge names, colors, and user-badge mappings - no emails or sensitive data
- No core files modified, no SQL run against Mattermost tables

## Upgrade and Rollback

Stored data carries a `schema_version`. Newer schemas than the code supports will refuse to write. Older schemas are migrated idempotently on activation.

## Troubleshooting

- **401/403 on delete**: Ensure `EnableAPIChannelDeletion` or `EnableAPIUserDeletion` is enabled in Helm values
- **Partly deleted user**: A 422 post-limit response means the user was partially deleted. Run the delete again to continue.
- **Plugin disabled after restart**: Check schema version compatibility
- **Badges not showing**: Verify WebSocket events are being received
- **WebSocket updates not working**: Check browser console for connection errors

## Known Limitations

- Direct and group message channels cannot be permanently deleted (Mattermost core limitation)
- No scheduled or background jobs (event-driven only)
- Manual badge assignment is one user at a time
- Plugin KV values must be under 64 KB each
- Mobile apps do not run web plugins (badges are web and desktop only)
