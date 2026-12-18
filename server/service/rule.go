package service

import (
	"context"
	"fmt"
	"strings"

	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/types"
)

func NewRuleService(s store.Store, api *mmapi.Client) *RuleService {
	return &RuleService{store: s, api: api}
}

// RuleService manages badge automation rules and their evaluation.
type RuleService struct {
	store store.Store
	api   *mmapi.Client
}

func (s *RuleService) ListRules(ctx context.Context) ([]*types.Rule, error) {
	rules, err := s.store.ListRules(ctx)
	if err != nil {
		return nil, err
	}
	for i := 0; i < len(rules); i++ {
		for j := i + 1; j < len(rules); j++ {
			if rules[i].Name > rules[j].Name {
				rules[i], rules[j] = rules[j], rules[i]
			}
		}
	}
	return rules, nil
}

func (s *RuleService) CreateRule(ctx context.Context, r *types.Rule, adminID, correlationID string) error {
	if err := validateRule(r); err != nil {
		return err
	}
	now := types.Now()
	r.ID = types.NewID()
	r.CreatedAt = now
	r.UpdatedAt = now
	r.UpdatedBy = adminID

	if err := s.store.SetRule(ctx, r); err != nil {
		logging.LogError(s.api, "rule_created", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("rule", r.ID, r.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "rule_created",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("rule", r.ID, r.Name),
		logging.WithStatus("success"),
	)

	if err := s.reEvaluateRule(ctx, r, correlationID); err != nil {
		logging.LogWarn(s.api, "rule_evaluation_failed", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("rule", r.ID, r.Name), logging.WithError(err.Error()))
	}

	return nil
}

func (s *RuleService) UpdateRule(ctx context.Context, id string, r *types.Rule, adminID, correlationID string) error {
	existing, exists, err := s.store.GetRule(ctx, id)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("rule not found: %s", id)
	}

	if err := validateRule(r); err != nil {
		return err
	}

	r.ID = id
	r.CreatedAt = existing.CreatedAt
	r.UpdatedAt = types.Now()
	r.UpdatedBy = adminID

	if err := s.store.SetRule(ctx, r); err != nil {
		logging.LogError(s.api, "rule_updated", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("rule", id, r.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "rule_updated",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("rule", id, r.Name),
		logging.WithStatus("success"),
	)

	if err := s.reEvaluateRule(ctx, r, correlationID); err != nil {
		logging.LogWarn(s.api, "rule_evaluation_failed", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("rule", id, r.Name), logging.WithError(err.Error()))
	}

	return nil
}

func (s *RuleService) DeleteRule(ctx context.Context, id string, adminID, correlationID string) error {
	existing, exists, err := s.store.GetRule(ctx, id)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("rule not found: %s", id)
	}

	if err := s.store.DeleteRule(ctx, id); err != nil {
		logging.LogError(s.api, "rule_deleted", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("rule", id, existing.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "rule_deleted",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("rule", id, existing.Name),
		logging.WithStatus("success"),
	)
	return nil
}

func (s *RuleService) EnableRule(ctx context.Context, id string, adminID, correlationID string) error {
	r, exists, err := s.store.GetRule(ctx, id)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("rule not found: %s", id)
	}

	r.Enabled = true
	r.UpdatedAt = types.Now()
	r.UpdatedBy = adminID

	if err := s.store.SetRule(ctx, r); err != nil {
		logging.LogError(s.api, "rule_enabled", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("rule", id, r.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "rule_enabled",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("rule", id, r.Name),
		logging.WithStatus("success"),
	)

	if err := s.reEvaluateRule(ctx, r, correlationID); err != nil {
		logging.LogWarn(s.api, "rule_evaluation_failed", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("rule", id, r.Name), logging.WithError(err.Error()))
	}

	return nil
}

func (s *RuleService) DisableRule(ctx context.Context, id string, adminID, correlationID string) error {
	r, exists, err := s.store.GetRule(ctx, id)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("rule not found: %s", id)
	}

	r.Enabled = false
	r.UpdatedAt = types.Now()
	r.UpdatedBy = adminID

	if err := s.store.SetRule(ctx, r); err != nil {
		logging.LogError(s.api, "rule_disabled", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("rule", id, r.Name), logging.WithError(err.Error()))
		return err
	}

	logging.LogInfo(s.api, "rule_disabled",
		logging.WithAdmin(adminID),
		logging.WithCorrelation(correlationID),
		logging.WithTarget("rule", id, r.Name),
		logging.WithStatus("success"),
	)

	if err := s.reEvaluateRule(ctx, r, correlationID); err != nil {
		logging.LogWarn(s.api, "rule_evaluation_failed", logging.WithAdmin(adminID), logging.WithCorrelation(correlationID), logging.WithTarget("rule", id, r.Name), logging.WithError(err.Error()))
	}

	return nil
}

func (s *RuleService) reEvaluateRule(ctx context.Context, rule *types.Rule, correlationID string) error {
	users, err := s.listUsersWithAttributes(ctx)
	if err != nil {
		return err
	}

	for _, u := range users {
		ua, exists, err := s.store.GetUserAttributes(ctx, u)
		if err != nil {
			logging.LogWarn(s.api, "rule_evaluation_failed", logging.WithCorrelation(correlationID), logging.WithTarget("user", u, ""), logging.WithError(err.Error()))
			continue
		}
		if !exists {
			continue
		}

		updated, err := s.evaluateUserForRule(ctx, ua, rule, correlationID)
		if err != nil {
			logging.LogWarn(s.api, "rule_evaluation_failed", logging.WithCorrelation(correlationID), logging.WithTarget("user", u, ""), logging.WithError(err.Error()))
			continue
		}
		if updated {
			if err := s.store.SetUserAttributes(ctx, ua); err != nil {
				logging.LogWarn(s.api, "rule_evaluation_failed", logging.WithCorrelation(correlationID), logging.WithTarget("user", u, ""), logging.WithError(err.Error()))
			}
		}
	}

	return nil
}

func (s *RuleService) evaluateUserForRule(ctx context.Context, ua *types.UserAttributes, rule *types.Rule, correlationID string) (bool, error) {
	allMatch := true
	for _, cond := range rule.Conditions {
		value, ok := ua.Attributes[cond.FieldID]
		if !ok {
			allMatch = false
			break
		}
		match, err := evaluateCondition(cond, value)
		if err != nil {
			allMatch = false
			break
		}
		if !match {
			allMatch = false
			break
		}
	}

	changed := false

	if allMatch && rule.Enabled {
		found := false
		for _, a := range ua.Badges {
			if a.BadgeID == rule.BadgeID {
				if a.Source.Automatic != nil {
					for _, rid := range a.Source.Automatic.RuleIDs {
						if rid == rule.ID {
							found = true
							break
						}
					}
				}
				if !found && a.Source.Automatic != nil {
					a.Source.Automatic.RuleIDs = append(a.Source.Automatic.RuleIDs, rule.ID)
					changed = true
				}
				break
			}
		}
		if !found {
			ua.Badges = append(ua.Badges, types.BadgeAssignment{
				BadgeID: rule.BadgeID,
				Source: types.BadgeAssignmentSource{
					Automatic: &types.AutomaticSource{
						RuleIDs: []string{rule.ID},
						At:      types.Now(),
					},
				},
			})
			changed = true

			logging.LogInfo(s.api, "badge_automatic_assigned",
				logging.WithCorrelation(correlationID),
				logging.WithTarget("badge", rule.BadgeID, ""),
				logging.WithTarget("user", ua.Attributes["_user_id"], ""),
				logging.WithTarget("rule", rule.ID, rule.Name),
				logging.WithStatus("success"),
			)
		}
	} else if !allMatch || !rule.Enabled {
		for i, a := range ua.Badges {
			if a.BadgeID != rule.BadgeID || a.Source.Automatic == nil {
				continue
			}
			newRuleIDs := make([]string, 0, len(a.Source.Automatic.RuleIDs))
			for _, rid := range a.Source.Automatic.RuleIDs {
				if rid != rule.ID {
					newRuleIDs = append(newRuleIDs, rid)
				}
			}
			if len(newRuleIDs) != len(a.Source.Automatic.RuleIDs) {
				changed = true
				if len(newRuleIDs) == 0 {
					if a.Source.Manual == nil {
						ua.Badges = append(ua.Badges[:i], ua.Badges[i+1:]...)

						logging.LogInfo(s.api, "badge_automatic_removed",
							logging.WithCorrelation(correlationID),
							logging.WithTarget("badge", rule.BadgeID, ""),
							logging.WithTarget("user", ua.Attributes["_user_id"], ""),
							logging.WithTarget("rule", rule.ID, rule.Name),
							logging.WithStatus("success"),
						)
					}
				} else {
					ua.Badges[i].Source.Automatic.RuleIDs = newRuleIDs
				}
			}
			break
		}
	}

	ua.UpdatedAt = types.Now()
	return changed, nil
}

func evaluateCondition(cond types.Condition, value string) (bool, error) {
	switch cond.Operator {
	case types.OpEquals:
		return strings.EqualFold(value, cond.Value), nil
	case types.OpNotEquals:
		return !strings.EqualFold(value, cond.Value), nil
	case types.OpIs:
		return value == cond.Value, nil
	case types.OpIsNot:
		return value != cond.Value, nil
	case types.OpIsTrue:
		return value == "true", nil
	case types.OpIsFalse:
		return value == "false", nil
	case types.OpOn:
		return value == cond.Value, nil
	case types.OpBefore:
		return value < cond.Value, nil
	case types.OpAfter:
		return value > cond.Value, nil
	default:
		return false, fmt.Errorf("unknown operator: %s", cond.Operator)
	}
}

func validateRule(r *types.Rule) error {
	if r.Name == "" {
		return fmt.Errorf("rule name is required")
	}
	if r.BadgeID == "" {
		return fmt.Errorf("badge_id is required")
	}
	if len(r.Conditions) < 1 || len(r.Conditions) > 5 {
		return fmt.Errorf("rule must have 1 to 5 conditions")
	}
	for _, c := range r.Conditions {
		if c.FieldID == "" {
			return fmt.Errorf("condition field_id is required")
		}
		if c.Operator == "" {
			return fmt.Errorf("condition operator is required")
		}
	}
	return nil
}

func (s *RuleService) listUsersWithAttributes(ctx context.Context) ([]string, error) {
	return s.store.ListUserAttributes(ctx)
}
