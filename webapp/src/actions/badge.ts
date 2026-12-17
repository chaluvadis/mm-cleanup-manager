export const BADGES_CHANGED = 'cleanup_manager_badges_changed';
export const BADGE_DEFINITIONS_CHANGED = 'cleanup_manager_badge_definitions_changed';
export const STATUS_RECEIVED = 'cleanup_manager_status_received';

export function badgesChanged(userId: string, badgeIds: string[]) {
  return {
    type: BADGES_CHANGED,
    data: { user_id: userId, badge_ids: badgeIds },
  };
}

export function badgeDefinitionsChanged(data: unknown) {
  return {
    type: BADGE_DEFINITIONS_CHANGED,
    data,
  };
}

export function statusReceived(status: unknown) {
  return {
    type: STATUS_RECEIVED,
    data: status,
  };
}
