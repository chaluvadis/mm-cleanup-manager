import React from 'react';
import { useIntl } from 'react-intl';
import { WithTooltip } from '@mattermost/shared/components/tooltip';
import { Tag } from '@mattermost/compass-ui/components/tag';

import { getBadgeDisplay } from '../client';

interface PopoverUserAttributesComponentProps {
  user: { id: string; [key: string]: unknown };
  hide: () => void;
  status: string;
}

export function PopoverUserAttributesComponent({ user }: PopoverUserAttributesComponentProps) {
  const intl = useIntl();

  if (!user?.id) {
    return null;
  }

  return <BadgeDisplay userId={user.id} />;
}

interface BadgeDisplayProps {
  userId: string;
}

function BadgeDisplay({ userId }: BadgeDisplayProps) {
  const [badgeData, setBadgeData] = React.useState<{ badges: Record<string, any>; users: Record<string, string[]> }>({ badges: {}, users: {} });
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    getBadgeDisplay().then((data: any) => {
      setBadgeData(data || { badges: {}, users: {} });
      setLoading(false);
    }).catch(() => {
      setLoading(false);
    });
  }, [userId]);

  if (loading) {
    return null;
  }

  const userBadgeIds = badgeData.users?.[userId] || [];
  const badges = badgeData.badges || {};

  if (userBadgeIds.length === 0) {
    return null;
  }

  return (
    <div className="CleanupManager-PopoverBadges">
      <div className="CleanupManager-PopoverBadges__label">
        <strong>Badges:</strong>
      </div>
      <div className="CleanupManager-PopoverBadges__pills">
        {userBadgeIds.map((badgeId) => {
          const badge = badges[badgeId];
          if (!badge) return null;
          return (
            <WithTooltip
              key={badgeId}
              content={badge.description || badge.name}
            >
              <Tag
                className="CleanupManager-PopoverBadges__pill"
                style={{
                  backgroundColor: badge.color,
                  color: badge.text_color,
                }}
              >
                {badge.name}
              </Tag>
            </WithTooltip>
          );
        })}
      </div>
    </div>
  );
}

export default PopoverUserAttributesComponent;
