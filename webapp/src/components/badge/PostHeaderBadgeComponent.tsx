import React from 'react';
import { useIntl } from 'react-intl';
import { WithTooltip } from '@mattermost/shared/components/tooltip';
import { Tag } from '@mattermost/compass-ui/components/tag';

import { getBadgeDisplay } from '../client';

import './PostHeaderBadgeComponent.css';

interface PostHeaderBadgeComponentProps {
  post: { user_id: string; [key: string]: unknown };
}

export function PostHeaderBadgeComponent({ post }: PostHeaderBadgeComponentProps) {
  const intl = useIntl();

  if (!post?.user_id) {
    return null;
  }

  return (
    <BadgeDisplay userId={post.user_id} maxBadges={3} />
  );
}

interface BadgeDisplayProps {
  userId: string;
  maxBadges?: number;
}

function BadgeDisplay({ userId, maxBadges = 3 }: BadgeDisplayProps) {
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

  const visibleBadges = userBadgeIds.slice(0, maxBadges);
  const overflowCount = userBadgeIds.length - maxBadges;

  return (
    <div className="CleanupManager-PostHeaderBadges">
      {visibleBadges.map((badgeId) => {
        const badge = badges[badgeId];
        if (!badge) return null;
        return (
          <WithTooltip
            key={badgeId}
            content={badge.description || badge.name}
          >
            <Tag
              className="CleanupManager-PostHeaderBadges__pill"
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
      {overflowCount > 0 && (
        <Tag className="CleanupManager-PostHeaderBadges__pill">
          +{overflowCount}
        </Tag>
      )}
    </div>
  );
}

export default PostHeaderBadgeComponent;
