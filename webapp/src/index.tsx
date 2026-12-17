import { registerAdminConsoleCustomSetting, registerPostHeaderComponent, registerPopoverUserAttributesComponent, registerReducer, registerWebSocketEventHandler, registerTranslations } from '@mattermost/mattermost/react-redux';
import en from './i18n/en.json';

import { AdminConsoleCustomSetting } from './components/AdminConsoleCustomSetting';
import { PostHeaderBadgeComponent } from './components/badge/PostHeaderBadgeComponent';
import { PopoverUserAttributesComponent } from './components/badge/PopoverUserAttributesComponent';
import { rootReducer } from './reducers';
import { badgeDefinitionsChanged, badgesChanged } from './actions/badge';

registerTranslations('en', en);

registerAdminConsoleCustomSetting('cleanup_manager_settings', AdminConsoleCustomSetting, { showTitle: false });

registerPostHeaderComponent(PostHeaderBadgeComponent);

registerPopoverUserAttributesComponent(PopoverUserAttributesComponent);

registerReducer('cleanup_manager', rootReducer);

registerWebSocketEventHandler('custom_cleanup-manager_badges_changed', (event) => {
  const { user_id, badge_ids } = event.data || {};
  if (user_id && badge_ids) {
    badgesChanged(user_id, badge_ids);
  }
});

registerWebSocketEventHandler('custom_cleanup-manager_badge_definitions_changed', (event) => {
  badgeDefinitionsChanged(event.data || {});
});

export { AdminConsoleCustomSetting };
export { PostHeaderBadgeComponent };
export { PopoverUserAttributesComponent };
