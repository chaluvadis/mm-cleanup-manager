package types

import (
	"encoding/json"
	"time"

	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
)

// SchemaVersion is the current plugin data schema version.
const SchemaVersion = 1

// KeyPrefixes for plugin KV store keys.
const (
	PrefixSettings    = "settings"
	PrefixField       = "field:"
	PrefixBadge       = "badge:"
	PrefixRule        = "rule:"
	PrefixUser        = "user:"
	PrefixOp          = "op:"
	PrefixSchema      = "meta:schema_version"
)

// FieldType represents the type of a user attribute field.
type FieldType string

const (
	FieldTypeText    FieldType = "text"
	FieldTypeSelect  FieldType = "select"
	FieldTypeDate    FieldType = "date"
	FieldTypeBoolean FieldType = "boolean"
)

// Operator represents a condition operator for a rule.
type Operator string

const (
	OpEquals       Operator = "equals"
	OpNotEquals    Operator = "not_equals"
	OpIs           Operator = "is"
	OpIsNot        Operator = "is_not"
	OpIsTrue       Operator = "is_true"
	OpIsFalse      Operator = "is_false"
	OpOn           Operator = "on"
	OpBefore       Operator = "before"
	OpAfter        Operator = "after"
)

// BadgeAssignmentSource represents the source of a badge assignment.
type BadgeAssignmentSource struct {
	Manual    *ManualSource    `json:"manual,omitempty"`
	Automatic *AutomaticSource `json:"automatic,omitempty"`
}

type ManualSource struct {
	By  string `json:"by"`
	At  int64  `json:"at"`
}

type AutomaticSource struct {
	RuleIDs []string `json:"rule_ids"`
	At      int64    `json:"at"`
}

// BadgeAssignment represents a badge assignment on a user.
type BadgeAssignment struct {
	BadgeID string                 `json:"badge_id"`
	Source  BadgeAssignmentSource  `json:"source"`
}

// UserAttributes represents the attributes for a single user.
type UserAttributes struct {
	Attributes map[string]string `json:"attributes"` // field_id -> value
	Badges     []BadgeAssignment `json:"badges"`
	UpdatedAt  int64             `json:"updated_at"`
}

// Field represents a user attribute field definition.
type Field struct {
	ID          string     `json:"id"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	Type        FieldType  `json:"type"`
	Options     []FieldOption `json:"options,omitempty"`
	SortOrder   int        `json:"sort_order"`
	CreatedAt   int64      `json:"created_at"`
	UpdatedAt   int64      `json:"updated_at"`
	UpdatedBy   string     `json:"updated_by"`
}

// FieldOption represents a select option for a field.
type FieldOption struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// Badge represents a badge definition.
type Badge struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Color       string    `json:"color"`
	Description string    `json:"description"`
	Enabled     bool      `json:"enabled"`
	CreatedAt   int64     `json:"created_at"`
	UpdatedAt   int64     `json:"updated_at"`
	UpdatedBy   string    `json:"updated_by"`
}

// BadgeDisplay is the public badge info returned to any logged-in user.
type BadgeDisplay struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Color       string `json:"color"`
	TextColor   string `json:"text_color"`
}

// Rule represents a badge automation rule.
type Rule struct {
	ID           string     `json:"id"`
	Name         string     `json:"name"`
	Enabled      bool       `json:"enabled"`
	Conditions   []Condition `json:"conditions"`
	BadgeID      string     `json:"badge_id"`
	InvalidReason string    `json:"invalid_reason,omitempty"`
	CreatedAt    int64      `json:"created_at"`
	UpdatedAt    int64      `json:"updated_at"`
	UpdatedBy    string     `json:"updated_by"`
}

// Condition represents a single condition in a rule.
type Condition struct {
	FieldID string     `json:"field_id"`
	Operator Operator  `json:"operator"`
	Value   string     `json:"value"`
}

// Settings represents plugin settings stored in KV.
type Settings struct {
	DefaultPageSize         int    `json:"default_page_size"`
	InactivityThresholdDays int    `json:"inactivity_threshold_days"`
	MaxBadgesInPostHeader   int    `json:"max_badges_in_post_header"`
	BulkConfirmThreshold    int    `json:"bulk_confirm_threshold"`
}

// OpRecord represents a pending delete operation.
type OpRecord struct {
	ID         string    `json:"id"`
	Type       string    `json:"type"` // "channel" or "user"
	TargetID   string    `json:"target_id"`
	TargetName string    `json:"target_name"`
	Status     string    `json:"status"` // "pending", "verified"
	CreatedAt  int64     `json:"created_at"`
	ExpiresAt  int64     `json:"expires_at"`
}

// CascadeProgress tracks the progress of a cascading delete.
type CascadeProgress struct {
	ID        string `json:"id"`
	Type      string `json:"type"` // "field", "badge", "rule"
	TargetID  string `json:"target_id"`
	Status    string `json:"status"` // "in_progress", "completed"
	CreatedAt int64  `json:"created_at"`
	UpdatedAt int64  `json:"updated_at"`
}

// Now returns the current time in milliseconds.
func Now() int64 {
	return time.Now().UnixMilli()
}

// NewID generates a new Mattermost-compatible ID.
func NewID() string {
	return mmapi.NewId()
}

// IsValidID validates a Mattermost ID.
func IsValidID(id string) bool {
	return mmapi.IsValidId(id)
}

// ToJSON marshals a value to JSON with stable encoding.
func ToJSON(v interface{}) ([]byte, error) {
	return json.Marshal(v)
}

// FromJSON unmarshals JSON into a value.
func FromJSON(data []byte, v interface{}) error {
	return json.Unmarshal(data, v)
}
