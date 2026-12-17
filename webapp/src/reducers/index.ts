import { BADGES_CHANGED, BADGE_DEFINITIONS_CHANGED, STATUS_RECEIVED } from '../actions/badge';

export interface BadgeState {
  badges: Record<string, { id: string; name: string; color: string; text_color: string }>;
  users: Record<string, string[]>;
  status: unknown;
  loading: boolean;
  error: string | null;
}

const initialState: BadgeState = {
  badges: {},
  users: {},
  status: null,
  loading: false,
  error: null,
};

export function rootReducer(state = initialState, action: { type: string; data?: unknown }): BadgeState {
  switch (action.type) {
    case BADGES_CHANGED: {
      const { user_id, badge_ids } = (action.data || {}) as { user_id?: string; badge_ids?: string[] };
      if (!user_id || !badge_ids) {
        return state;
      }
      return {
        ...state,
        users: {
          ...state.users,
          [user_id]: badge_ids,
        },
      };
    }
    case BADGE_DEFINITIONS_CHANGED: {
      return {
        ...state,
        badges: (action.data as Record<string, { id: string; name: string; color: string; text_color: string }>) || {},
      };
    }
    case STATUS_RECEIVED: {
      return {
        ...state,
        status: action.data,
      };
    }
    default:
      return state;
  }
}
