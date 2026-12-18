package service

import (
	"context"
	"fmt"

	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/types"
)

func NewFieldService(s store.Store, api *mmapi.Client) *FieldService {
	return &FieldService{store: s, api: api}
}

// FieldService manages user attribute fields.
type FieldService struct {
	store store.Store
	api   *mmapi.Client
}

func (s *FieldService) ListFields(ctx context.Context) ([]*types.Field, error) {
	fields, err := s.store.ListFields(ctx)
	if err != nil {
		return nil, err
	}
	for i := 0; i < len(fields); i++ {
		for j := i + 1; j < len(fields); j++ {
			if fields[i].SortOrder > fields[j].SortOrder {
				fields[i], fields[j] = fields[j], fields[i]
			}
		}
	}
	return fields, nil
}

func (s *FieldService) CreateField(ctx context.Context, f *types.Field, adminID, correlationID string) error {
	if f.Name == "" {
		return fmt.Errorf("name is required")
	}
	if f.Type != types.FieldTypeText && f.Type != types.FieldTypeSelect && f.Type != types.FieldTypeDate && f.Type != types.FieldTypeBoolean {
		return fmt.Errorf("invalid field type: %s", f.Type)
	}
	now := types.Now()
	f.ID = types.NewID()
	f.CreatedAt = now
	f.UpdatedAt = now
	f.UpdatedBy = adminID

	if err := s.store.SetField(ctx, f); err != nil {
		logging.LogError(s.api, "attribute_field_created", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "attribute_field_created",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("field", f.ID, f.Name),
		logging.WithStatus("success"),
	)
	return nil
}

func (s *FieldService) UpdateField(ctx context.Context, id string, f *types.Field, adminID, correlationID string) error {
	existing, exists, err := s.store.GetField(ctx, id)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("field not found: %s", id)
	}

	f.ID = id
	f.CreatedAt = existing.CreatedAt
	f.UpdatedAt = types.Now()
	f.UpdatedBy = adminID

	if err := s.store.SetField(ctx, f); err != nil {
		logging.LogError(s.api, "attribute_field_updated", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("field", id, f.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "attribute_field_updated",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("field", id, f.Name),
		logging.WithStatus("success"),
	)
	return nil
}

func (s *FieldService) DeleteField(ctx context.Context, id string, adminID, correlationID string) error {
	existing, exists, err := s.store.GetField(ctx, id)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("field not found: %s", id)
	}

	if err := s.store.DeleteField(ctx, id); err != nil {
		logging.LogError(s.api, "attribute_field_deleted", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("field", id, existing.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "attribute_field_deleted",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("field", id, existing.Name),
		logging.WithStatus("success"),
	)
	return nil
}

func (s *FieldService) ValidateField(f *types.Field) error {
	switch f.Type {
	case types.FieldTypeText:
		if len(f.Name) > 256 {
			return fmt.Errorf("text field name exceeds 256 characters")
		}
	case types.FieldTypeSelect:
		if len(f.Options) == 0 {
			return fmt.Errorf("select field must have at least one option")
		}
	}
	return nil
}
