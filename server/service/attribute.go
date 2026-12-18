package service

import (
	"context"
	"fmt"

	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/types"
)

func NewAttributeService(s store.Store, api *mmapi.Client) *AttributeService {
	return &AttributeService{store: s, api: api}
}

// AttributeService manages per-user attribute values.
type AttributeService struct {
	store store.Store
	api   *mmapi.Client
}

func (s *AttributeService) GetAttributes(ctx context.Context, userID string) (*types.UserAttributes, bool, error) {
	ua, exists, err := s.store.GetUserAttributes(ctx, userID)
	if err != nil {
		return nil, false, err
	}
	if !exists {
		return nil, false, nil
	}
	return ua, true, nil
}

func (s *AttributeService) SetAttributes(ctx context.Context, userID string, attributes map[string]string, adminID, correlationID string) error {
	ua, exists, err := s.store.GetUserAttributes(ctx, userID)
	if err != nil {
		return err
	}
	if !exists {
		ua = &types.UserAttributes{
			Attributes: make(map[string]string),
			Badges:     []types.BadgeAssignment{},
		}
	}
	ua.Attributes["_user_id"] = userID

	changedFields := make([]string, 0)
	for k, v := range attributes {
		if k == "_user_id" {
			continue
		}
		ua.Attributes[k] = v
		changedFields = append(changedFields, k)
	}
	ua.UpdatedAt = types.Now()

	if err := s.store.SetUserAttributes(ctx, ua); err != nil {
		logging.LogError(s.api, "user_attributes_updated", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("user", userID, ""), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "user_attributes_updated",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("user", userID, ""),
		logging.WithStatus("success"),
		map[string]string{"changed_fields": fmt.Sprintf("%v", changedFields)},
	)
	return nil
}

func (s *AttributeService) CleanupOrphanedUserData(ctx context.Context, existingUserIDs map[string]bool) error {
	return nil
}
