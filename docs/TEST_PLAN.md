# Test Plan

## Environment

- Mattermost Team Edition 12.2.1, single replica Kubernetes
- Disposable users and channels only
- Database-backed configuration

## Prerequisites

1. `EnableAPIChannelDeletion=true` set in Helm values
2. `EnableAPIUserDeletion=true` set in Helm values
3. Plugin uploaded and enabled

## Test Cases

### 1. Installation and Activation
- [ ] Plugin installs without errors
- [ ] Plugin activates successfully
- [ ] System Console > Plugins > Cleanup Manager is reachable
- [ ] All six tabs load: Channel Cleanup, User Cleanup, User Attributes, Badges, Badge Automation, Settings

### 2. Status Strip
- [ ] Shows channel deletion enabled/disabled
- [ ] Shows user deletion enabled/disabled
- [ ] Tooltip shows correct Helm environment variable when disabled

### 3. Channel Cleanup
- [ ] Channel list loads with classification
- [ ] Search by name and display name works
- [ ] Filter by category works
- [ ] Filter by type works
- [ ] Pagination (25/50/100) works
- [ ] Channel details shown before deletion
- [ ] Single channel delete with confirmation works
- [ ] Bulk channel delete with typed `DELETE` confirmation works
- [ ] Archived channel 403 fallback (unarchive + retry) works
- [ ] Orphaned DMs shown as read-only
- [ ] Results table shows deleted/failed/skipped per channel
- [ ] Logs contain `channel_selected_for_deletion`, `channel_deletion_attempt`, `channel_deletion_success/failure`

### 4. User Cleanup
- [ ] User list loads with filtering (active, deactivated, inactive N days)
- [ ] Search by username, email, display name works
- [ ] Show bots toggle works
- [ ] User details shown (teams, channels, last activity)
- [ ] Guard rails: cannot delete self, cannot delete last system admin
- [ ] Single user delete with typed `DELETE` confirmation works
- [ ] 422 partial delete recorded and shown
- [ ] Plugin data cleaned up on user deletion (`user_plugin_data_removed`)
- [ ] Logs contain `user_selected_for_deletion`, `user_deletion_attempt`, `user_deletion_success/failure/partial`

### 5. User Attributes
- [ ] Create field (text, select, date, boolean)
- [ ] Edit field (rename, re-describe, reorder)
- [ ] Delete field removes values from all users
- [ ] Add/remove select options
- [ ] Remove option clears value from users
- [ ] Edit one user's attributes
- [ ] Invalid values rejected by server
- [ ] Attributes not visible to non-admins
- [ ] Logs contain `attribute_field_created/updated/deleted`, `user_attributes_updated` (field names only, never values)

### 6. Badges
- [ ] Create badge with name, color, description
- [ ] Edit badge
- [ ] Delete badge removes all assignments
- [ ] Disable badge hides it everywhere
- [ ] Text color auto-selected for WCAG AA contrast
- [ ] Palette of 8 preset colors plus hex input
- [ ] Max 24 character badge name
- [ ] Manual assign one user at a time
- [ ] Manual remove removes only manual source
- [ ] Logs contain `badge_created/updated/deleted`, `badge_manual_assigned/removed`

### 7. Badge Automation
- [ ] Create rule with conditions
- [ ] Rule assigns badge when conditions met
- [ ] Rule removes badge when conditions no longer met
- [ ] Creating/editing rule re-evaluates all users
- [ ] Disabling rule removes automatic assignments
- [ ] Manual badges not touched by automation
- [ ] Invalid rule (references deleted field) is disabled with `invalid_reason`
- [ ] Logs contain `rule_created/updated/enabled/disabled/deleted`, `badge_automatic_assigned/removed`

### 8. Badge Display
- [ ] Badges appear in post header (max 3 + overflow)
- [ ] Badges appear in profile popover
- [ ] No per-post or per-popover fetches
- [ ] WebSocket `badges_changed` updates display
- [ ] Null rendered when user has no badges

### 9. Settings
- [ ] Default page size saved and applied
- [ ] Inactivity threshold saved
- [ ] Max badges in post header saved
- [ ] Bulk confirmation threshold saved
- [ ] Changes logged with old and new values

### 10. Persistence
- [ ] Data persists across `kubectl rollout restart`
- [ ] Schema version checked on activation

### 11. Security
- [ ] Non-admin users cannot access admin API routes
- [ ] All routes check `Mattermost-User-Id` and `PermissionManageSystem`
- [ ] Public `/badges/display` accessible to any logged-in user
- [ ] No passwords, tokens, or emails in logs

### 12. Logs
- [ ] `kubectl logs ... | jq 'select(.plugin_id=="cleanup-manager")'` shows plugin logs
- [ ] All required action fields present
- [ ] Correlation IDs match across related actions

## Record

- Archived channel path used: direct delete / 403 fallback
- Deleted users' DM channels appear in read-only list: yes / no
