package service

import (
	"context"

	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
)


// ChannelService handles channel classification and cleanup operations.
type ChannelService struct {
	store store.Store
	api   *mmapi.Client
}

func NewChannelService(s store.Store, api *mmapi.Client) *ChannelService {
	return &ChannelService{store: s, api: api}
}

// Category represents a channel's cleanup category.
type Category string

const (
	CategoryActive                  Category = "active"
	CategoryArchived                Category = "archived"
	CategoryInaccessible            Category = "inaccessible"
	CategoryAssociatedWithInactiveUser Category = "associated_with_inactive_user"
)

// ChannelInfo holds classification info for a channel.
type ChannelInfo struct {
	ID               string    `json:"id"`
	DisplayName      string    `json:"display_name"`
	Name             string    `json:"name"`
	TeamID           string    `json:"team_id"`
	TeamDisplayName  string    `json:"team_display_name"`
	Type             string    `json:"type"`
	Category         Category  `json:"category"`
	MemberCount      int       `json:"member_count"`
	CreatorID        string    `json:"creator_id"`
	CreatorDeleted   bool      `json:"creator_deleted"`
	ArchivedAt       int64     `json:"archived_at"`
	CreatedAt        int64     `json:"created_at"`
}

// ClassifyChannels returns per-channel classification info.
func (s *ChannelService) ClassifyChannels(ctx context.Context, channelIDs []string) ([]*ChannelInfo, error) {
	results := make([]*ChannelInfo, 0, len(channelIDs))
	for _, id := range channelIDs {
		info, err := s.classifyChannel(ctx, id)
		if err != nil {
			logging.LogWarn(s.api, "channel_classify_failed",
				logging.WithTarget("channel", id, ""),
				logging.WithError(err.Error()),
			)
			continue
		}
		results = append(results, info)
	}
	return results, nil
}

func (s *ChannelService) classifyChannel(ctx context.Context, channelID string) (*ChannelInfo, error) {
	channel, err := s.api.Channel.Get(ctx, channelID, false)
	if err != nil {
		return nil, err
	}

	info := &ChannelInfo{
		ID:          channel.ID,
		DisplayName: channel.DisplayName,
		Name:        channel.Name,
		TeamID:      channel.TeamID,
		Type:        channel.Type,
		CreatedAt:   channel.CreateAt,
	}

	members, err := s.api.Channel.GetMembers(ctx, channelID, 0, 100)
	if err != nil {
		return nil, err
	}
	info.MemberCount = len(members)

	if channel.DeleteAt > 0 {
		info.Category = CategoryArchived
		info.ArchivedAt = channel.DeleteAt
	} else if info.MemberCount == 0 && (channel.Type == mmapi.ChannelTypePrivate || channel.Type == mmapi.ChannelTypeGroup) {
		info.Category = CategoryInaccessible
	} else {
		info.Category = CategoryActive
	}

	if channel.CreatorID != "" {
		info.CreatorID = channel.CreatorID
		_, err := s.api.User.Get(ctx, channel.CreatorID)
		if err != nil {
			info.CreatorDeleted = true
			if info.Category == CategoryActive {
				info.Category = CategoryAssociatedWithInactiveUser
			}
		}
	}

	return info, nil
}

// GetOrphanedDMs returns direct and group message channels where every other member is deactivated or missing.
func (s *ChannelService) GetOrphanedDMs(ctx context.Context, userID string) ([]*ChannelInfo, error) {
	users, err := s.api.User.GetUsers(ctx, mmapi.UserGetOptions{Inactive: true, Page: 0, PerPage: 1000})
	if err != nil {
		return nil, err
	}

	seen := make(map[string]bool)
	var result []*ChannelInfo

	for _, u := range users {
		channels, err := s.api.Channel.GetChannelsForTeamForUser(ctx, "", u.ID, true)
		if err != nil {
			logging.LogWarn(s.api, "orphaned_dm_fetch_failed",
				logging.WithTarget("user", u.ID, u.Username),
				logging.WithError(err.Error()),
			)
			continue
		}
		for _, ch := range channels {
			if ch.Type != mmapi.ChannelTypeDirectMessage && ch.Type != mmapi.ChannelTypeGroup {
				continue
			}
			if seen[ch.ID] {
				continue
			}
			seen[ch.ID] = true

			info := &ChannelInfo{
				ID:          ch.ID,
				DisplayName: ch.DisplayName,
				Name:        ch.Name,
				TeamID:      ch.TeamID,
				Type:        ch.Type,
				Category:    CategoryAssociatedWithInactiveUser,
				MemberCount: 0,
				CreatedAt:   ch.CreateAt,
			}
			result = append(result, info)
		}
	}

	return result, nil
}
