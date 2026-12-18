package service

import (
	"context"
	"fmt"

	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/types"
)

func NewBadgeService(s store.Store, api *mmapi.Client) *BadgeService {
	return &BadgeService{store: s, api: api}
}

// BadgeService manages badge definitions and assignments.
type BadgeService struct {
	store store.Store
	api   *mmapi.Client
}

func (s *BadgeService) ListBadges(ctx context.Context) ([]*types.Badge, error) {
	badges, err := s.store.ListBadges(ctx)
	if err != nil {
		return nil, err
	}
	for i := 0; i < len(badges); i++ {
		for j := i + 1; j < len(badges); j++ {
			if badges[i].Name > badges[j].Name {
				badges[i], badges[j] = badges[j], badges[i]
			}
		}
	}
	return badges, nil
}

func (s *BadgeService) CreateBadge(ctx context.Context, b *types.Badge, adminID, correlationID string) error {
	if err := validateBadgeName(b.Name); err != nil {
		return err
	}
	if b.Color == "" {
		b.Color = "#0078d4"
	}
	now := types.Now()
	b.ID = types.NewID()
	b.CreatedAt = now
	b.UpdatedAt = now
	b.UpdatedBy = adminID

	if err := s.store.SetBadge(ctx, b); err != nil {
		logging.LogError(s.api, "badge_created", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("badge", b.ID, b.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "badge_created",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("badge", b.ID, b.Name),
		logging.WithStatus("success"),
	)
	return nil
}

func (s *BadgeService) UpdateBadge(ctx context.Context, id string, b *types.Badge, adminID, correlationID string) error {
	existing, exists, err := s.store.GetBadge(ctx, id)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("badge not found: %s", id)
	}

	b.ID = id
	b.CreatedAt = existing.CreatedAt
	b.UpdatedAt = types.Now()
	b.UpdatedBy = adminID

	if err := s.store.SetBadge(ctx, b); err != nil {
		logging.LogError(s.api, "badge_updated", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("badge", id, b.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "badge_updated",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("badge", id, b.Name),
		logging.WithStatus("success"),
	)
	return nil
}

func (s *BadgeService) DeleteBadge(ctx context.Context, id string, adminID, correlationID string) error {
	existing, exists, err := s.store.GetBadge(ctx, id)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("badge not found: %s", id)
	}

	if err := s.store.DeleteBadge(ctx, id); err != nil {
		logging.LogError(s.api, "badge_deleted", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("badge", id, existing.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "badge_deleted",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("badge", id, existing.Name),
		logging.WithStatus("success"),
	)
	return nil
}

func (s *BadgeService) GetTextColor(bgColor string) string {
	r, g, b := 0, 0, 0
	fmt.Sscanf(bgColor, "#%02x%02x%02x", &r, &g, &b)
	luminance := (0.299*float64(r) + 0.587*float64(g) + 0.114*float64(b)) / 255.0
	if luminance > 0.5 {
		return "#000000"
	}
	return "#ffffff"
}

func validateBadgeName(name string) error {
	if name == "" {
		return fmt.Errorf("badge name is required")
	}
	if len(name) > 24 {
		return fmt.Errorf("badge name must be at most 24 characters")
	}
	return nil
}
