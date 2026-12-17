package service

import (
	"context"
	"fmt"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/pluginapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/types"
)

// UserService handles user listing and cleanup operations.
type UserService struct {
	store store.Store
	api   *pluginapi.Client
}

func NewUserService(s store.Store, api *pluginapi.Client) *UserService {
	return &UserService{store: s, api: api}
}

// UserInfo holds details for a user in the cleanup list.
type UserInfo struct {
	ID             string   `json:"id"`
	Username       string   `json:"username"`
	DisplayName    string   `json:"display_name"`
	Email          string   `json:"email"`
	State          string   `json:"state"`
	Roles          string   `json:"roles"`
	LastActivityAt int64    `json:"last_activity_at"`
	CreateAt       int64    `json:"create_at"`
	Teams          []string `json:"teams"`
	ChannelCount   int      `json:"channel_count"`
	Channels       []string `json:"channels"`
	IsBot          bool     `json:"is_bot"`
}

func (s *UserService) ListUsers(ctx context.Context, filter string, page, perPage int, showBots bool) ([]*UserInfo, error) {
	var users []*pluginapi.User
	var err error

	switch filter {
	case "active":
		users, err = s.api.User.GetUsers(ctx, pluginapi.UserGetOptions{Active: true, Page: page, PerPage: perPage})
	case "deactivated":
		users, err = s.api.User.GetUsers(ctx, pluginapi.UserGetOptions{Inactive: true, Page: page, PerPage: perPage})
	case "":
		users, err = s.api.User.GetUsers(ctx, pluginapi.UserGetOptions{Page: page, PerPage: perPage})
	default:
		return nil, fmt.Errorf("unknown filter: %s", filter)
	}
	if err != nil {
		return nil, err
	}

	result := make([]*UserInfo, 0, len(users))
	for _, u := range users {
		if u.IsBot && !showBots {
			continue
		}
		result = append(result, &UserInfo{
			ID:             u.ID,
			Username:       u.Username,
			DisplayName:    u.DisplayName,
			Email:          u.Email,
			State:          u.State(),
			Roles:          u.Roles,
			LastActivityAt: u.LastActivityAt,
			CreateAt:       u.CreateAt,
			IsBot:          u.IsBot,
		})
	}
	return result, nil
}

func (s *UserService) GetUserDetails(ctx context.Context, userID string) (*UserInfo, error) {
	u, err := s.api.User.Get(ctx, userID)
	if err != nil {
		return nil, err
	}

	channels, err := s.api.Channel.GetChannelsForTeamForUser(ctx, "", userID, false)
	if err != nil {
		logging.LogWarn(s.api, "user_channels_fetch_failed",
			logging.WithTarget("user", userID, u.Username),
			logging.WithError(err.Error()),
		)
	}

	return &UserInfo{
		ID:             u.ID,
		Username:       u.Username,
		DisplayName:    u.DisplayName,
		Email:          u.Email,
		State:          u.State(),
		Roles:          u.Roles,
		LastActivityAt: u.LastActivityAt,
		CreateAt:       u.CreateAt,
		ChannelCount:   len(channels),
		IsBot:          u.IsBot,
	}, nil
}

func (s *UserService) PrepareDelete(ctx context.Context, callerID, targetID string) (*pluginapi.User, error) {
	caller, err := s.api.User.Get(ctx, callerID)
	if err != nil {
		return nil, err
	}

	target, err := s.api.User.Get(ctx, targetID)
	if err != nil {
		return nil, err
	}

	if callerID == targetID {
		return nil, fmt.Errorf("cannot delete yourself")
	}

	hasPermission, err := s.api.Permission.HasPermissionTo(ctx, callerID, model.PermissionManageSystem)
	if err != nil || !hasPermission {
		return nil, fmt.Errorf("insufficient permissions")
	}

	if target.IsSystemAdmin() {
		admins, err := s.api.User.GetSystemAdmins(ctx, 0, 100)
		if err == nil && len(admins) <= 1 {
			return nil, fmt.Errorf("cannot delete the last system admin")
		}
	}

	logging.LogInfo(s.api, "user_selected_for_deletion",
		logging.WithAdmin(callerID),
		logging.WithTarget("user", targetID, target.Username),
		logging.WithSource("manual"),
		logging.WithStatus("attempt"),
	)

	return target, nil
}
