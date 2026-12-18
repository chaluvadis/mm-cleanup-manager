package service

import (
	"context"
	"fmt"

	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/types"
)

func NewSettingsService(s store.Store, api *mmapi.Client) *SettingsService {
	return &SettingsService{store: s, api: api}
}

// SettingsService manages plugin settings stored in KV.
type SettingsService struct {
	store store.Store
	api   *mmapi.Client
}

func (s *SettingsService) GetSettings(ctx context.Context) (*types.Settings, bool, error) {
	st, exists, err := s.store.GetSettings(ctx)
	if err != nil {
		return nil, false, err
	}
	if !exists {
		st = &types.Settings{
			DefaultPageSize:         50,
			InactivityThresholdDays: 90,
			MaxBadgesInPostHeader:   3,
			BulkConfirmThreshold:    1,
		}
	}
	return st, true, nil
}

func (s *SettingsService) SetSettings(ctx context.Context, st *types.Settings, adminID, correlationID string) error {
	if err := s.store.SetSettings(ctx, st); err != nil {
		logging.LogError(s.api, "settings_updated", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithError(err.Error()))
		return err
	}
	logging.LogInfo(s.api, "settings_updated",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		map[string]string{
			"default_page_size":         fmt.Sprintf("%d", st.DefaultPageSize),
			"inactivity_threshold_days": fmt.Sprintf("%d", st.InactivityThresholdDays),
			"max_badges_in_post_header": fmt.Sprintf("%d", st.MaxBadgesInPostHeader),
			"bulk_confirm_threshold":    fmt.Sprintf("%d", st.BulkConfirmThreshold),
		},
	)
	return nil
}

func ValidateSettings(st *types.Settings) error {
	if st.DefaultPageSize < 1 || st.DefaultPageSize > 1000 {
		return fmt.Errorf("default_page_size must be between 1 and 1000")
	}
	if st.InactivityThresholdDays < 1 || st.InactivityThresholdDays > 3650 {
		return fmt.Errorf("inactivity_threshold_days must be between 1 and 3650")
	}
	if st.MaxBadgesInPostHeader < 1 || st.MaxBadgesInPostHeader > 5 {
		return fmt.Errorf("max_badges_in_post_header must be between 1 and 5")
	}
	if st.BulkConfirmThreshold < 1 {
		return fmt.Errorf("bulk_confirm_threshold must be at least 1")
	}
	return nil
}
