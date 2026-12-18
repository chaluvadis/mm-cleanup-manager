package service

import (
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/types"
)

func (i FieldOptionInput) ToTypes() types.FieldOption {
	return types.FieldOption{
		ID:    i.ID,
		Label: i.Label,
	}
}

func (i ConditionInput) ToTypes() types.Condition {
	return types.Condition{
		FieldID: i.FieldID,
		Operator: types.Operator(i.Operator),
		Value:   i.Value,
	}
}

type FieldInput struct {
	Name        string             `json:"name"`
	Description string             `json:"description"`
	Type        string             `json:"type"`
	Options     []FieldOptionInput `json:"options,omitempty"`
	SortOrder   int                `json:"sort_order"`
}

type FieldOptionInput struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

type BadgeInput struct {
	Name        string `json:"name"`
	Color       string `json:"color"`
	Description string `json:"description"`
	Enabled     bool   `json:"enabled"`
}

type RuleInput struct {
	Name      string             `json:"name"`
	Enabled   bool               `json:"enabled"`
	BadgeID   string             `json:"badge_id"`
	Conditions []ConditionInput `json:"conditions"`
}

type ConditionInput struct {
	FieldID  string `json:"field_id"`
	Operator string `json:"operator"`
	Value    string `json:"value"`
}

type SettingsInput struct {
	DefaultPageSize         int `json:"default_page_size"`
	InactivityThresholdDays int `json:"inactivity_threshold_days"`
	MaxBadgesInPostHeader   int `json:"max_badges_in_post_header"`
	BulkConfirmThreshold    int `json:"bulk_confirm_threshold"`
}

type UserAttributesInput struct {
	UserID     string                   `json:"user_id"`
	Attributes map[string]string        `json:"attributes"`
	Badges     []types.BadgeAssignment  `json:"badges"`
	UpdatedAt  int64                    `json:"updated_at"`
}
