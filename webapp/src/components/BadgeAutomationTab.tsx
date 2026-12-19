import { useState, useCallback, useEffect } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  Button,
  ErrorMessage,
  TextInput,
  Select,
  Switch,
} from '@mattermost/compass-ui';

import {
  listRules,
  createRule,
  deleteRule,
  enableRule,
  disableRule,
  listBadges,
  listFields,
} from '../client';
import type { Rule, Badge, Field } from '../client';

import './BadgeAutomationTab.css';

interface BadgeAutomationTabProps {
  showToast: (message: string, type: 'success' | 'error') => void;
}

export function BadgeAutomationTab({ showToast }: BadgeAutomationTabProps) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [badges, setBadges] = useState<Badge[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newBadgeId, setNewBadgeId] = useState('');
  const [newEnabled, setNewEnabled] = useState(true);
  const [newConditions, setNewConditions] = useState<{ field_id: string; operator: string; value: string }[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rulesResp, badgesResp, fieldsResp] = await Promise.all([
        listRules(),
        listBadges(),
        listFields(),
      ]);
      setRules(rulesResp.rules || []);
      setBadges(badgesResp.badges || []);
      setFields(fieldsResp.fields || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const OPERATORS: Record<string, string[]> = {
    text: ['equals', 'not_equals'],
    select: ['is', 'is_not'],
    boolean: ['is_true', 'is_false'],
    date: ['on', 'before', 'after'],
  };

  const OPERATOR_LABELS: Record<string, string> = {
    equals: 'equals',
    not_equals: 'does not equal',
    is: 'is',
    is_not: 'is not',
    is_true: 'is true',
    is_false: 'is false',
    on: 'is on',
    before: 'is before',
    after: 'is after',
  };

  const handleAddCondition = () => {
    setNewConditions([...newConditions, { field_id: '', operator: '', value: '' }]);
  };

  const handleRemoveCondition = (index: number) => {
    setNewConditions(newConditions.filter((_, i) => i !== index));
  };

  const handleCreateRule = async () => {
    if (!newName || !newBadgeId || newConditions.length === 0) return;
    try {
      await createRule({ name: newName, enabled: newEnabled, badge_id: newBadgeId, conditions: newConditions });
      setNewName('');
      setNewBadgeId('');
      setNewEnabled(true);
      setNewConditions([]);
      await loadData();
      showToast('Rule created', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to create rule');
    }
  };

  const handleToggleRule = async (rule: Rule) => {
    try {
      if (rule.enabled) {
        await disableRule(rule.id);
      } else {
        await enableRule(rule.id);
      }
      await loadData();
      showToast(`Rule ${rule.enabled ? 'disabled' : 'enabled'}`, 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to toggle rule');
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await deleteRule(id);
      await loadData();
      showToast('Rule deleted', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to delete rule');
    }
  };  return (
    <div className="CleanupManager-BadgeAutomation">
      <h2 className="CleanupManager-BadgeAutomation__title">
        <FormattedMessage id="cleanup_manager.badge_automation.title" defaultMessage="Badge Automation" />
      </h2>

      {error && <ErrorMessage message={error} />}

      {badges.length === 0 && (
        <div className="CleanupManager-BadgeAutomation__empty">
          <p>
            <FormattedMessage id="cleanup_manager.badge_automation.empty_badges" defaultMessage="No badges available. Create a badge in the Badges tab first." />
          </p>
        </div>
      )}

      {fields.length === 0 && (
        <div className="CleanupManager-BadgeAutomation__empty">
          <p>
            <FormattedMessage id="cleanup_manager.badge_automation.empty_fields" defaultMessage="No attribute fields available. Create a field in the User Attributes tab first." />
          </p>
        </div>
      )}

      <div className="CleanupManager-BadgeAutomation__create CleanupManager-CardSection" onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleCreateRule();
        }
      }}>
        <TextInput
          label="Rule Name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Rule name"
        />
        <Select
          label="Badge"
          value={newBadgeId}
          onChange={(val) => setNewBadgeId(val || '')}
          options={badges.map((b) => ({ value: b.id, label: b.name }))}
        />
        <Switch checked={newEnabled} onChange={(e) => setNewEnabled(e.target.checked)} children="Enabled" />

        <h4>Conditions</h4>
        {newConditions.map((cond, index) => {
          const field = fields.find((f) => f.id === cond.field_id);
          const fieldType = field?.type || 'text';
          const availableOperators = OPERATORS[fieldType] || [];
          return (
            <div key={index} className="CleanupManager-BadgeAutomation__condition">
              <Select
                value={cond.field_id}
                onChange={(val) => {
                  const next = [...newConditions];
                  next[index] = { ...next[index], field_id: val || '', operator: '', value: '' };
                  setNewConditions(next);
                }}
                options={fields.map((f) => ({ value: f.id, label: f.name }))}
                placeholder="Field"
              />
              <Select
                value={cond.operator}
                onChange={(val) => {
                  const next = [...newConditions];
                  next[index] = { ...next[index], operator: val || '' };
                  setNewConditions(next);
                }}
                options={availableOperators.map((op) => ({ value: op, label: op }))}
                placeholder="Operator"
              />
              <TextInput
                value={cond.value}
                onChange={(e) => {
                  const next = [...newConditions];
                  next[index] = { ...next[index], value: e.target.value };
                  setNewConditions(next);
                }}
                placeholder="Value"
              />
              <Button destructive size="Small" onClick={() => handleRemoveCondition(index)}>
                Remove
              </Button>
            </div>
          );
        })}
        <Button emphasis="Secondary" size="Small" onClick={handleAddCondition}>
          Add Condition
        </Button>

        <Button emphasis="Primary" onClick={handleCreateRule} disabled={!newName || !newBadgeId || newConditions.length === 0 || loading}>
          <FormattedMessage id="cleanup_manager.badge_automation.button.create" defaultMessage="Create Rule" />
        </Button>
      </div>

      {rules.length === 0 && !loading && (
        <div className="CleanupManager-BadgeAutomation__empty">
          <p>
            <FormattedMessage id="cleanup_manager.badge_automation.empty_rules" defaultMessage="No automation rules found. Create your first rule below." />
          </p>
        </div>
      )}

      {rules.length > 0 && (
        <div className="CleanupManager-CardSection">
          <table className="CleanupManager-BadgeAutomation__table">
          <thead>
            <tr>
              <th>Rule</th>
              <th>Badge</th>
              <th>Conditions</th>
              <th>Enabled</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => (
              <tr key={rule.id}>
                <td>{rule.name}</td>
                <td>{badges.find((b) => b.id === rule.badge_id)?.name || rule.badge_id}</td>
                <td>
                  {rule.conditions.map((c, i) => {
                    const field = fields.find((f) => f.id === c.field_id);
                    const fieldName = field?.name || c.field_id;
                    const operatorLabel = OPERATOR_LABELS[c.operator] || c.operator;
                    return (
                      <span key={i} className="CleanupManager-BadgeAutomation__condition-badge">
                        {fieldName} {operatorLabel} {c.value}
                      </span>
                    );
                  })}
                </td>
                <td>
                  <Switch checked={rule.enabled} onChange={() => handleToggleRule(rule)} />
                </td>
                <td>
                  <Button destructive size="Small" onClick={() => handleDeleteRule(rule.id)}>
                    <FormattedMessage id="cleanup_manager.common.delete" defaultMessage="Delete" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}

export default BadgeAutomationTab;
