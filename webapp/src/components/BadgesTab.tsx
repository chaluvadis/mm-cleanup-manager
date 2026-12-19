import { useState, useCallback, useEffect } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  Button,
  ErrorMessage,
  TextInput,
  TextArea,
  Switch,
} from '@mattermost/compass-ui';

import {
  listBadges,
  createBadge,
  updateBadge,
  deleteBadge,
} from '../client';
import type { Badge } from '../client';

import './BadgesTab.css';

interface BadgesTabProps {
  showToast: (message: string, type: 'success' | 'error') => void;
}

interface DraftBadge {
  name: string;
  color: string;
  description: string;
  enabled: boolean;
}

export function BadgesTab({ showToast }: BadgesTabProps) {
  const [badges, setBadges] = useState<Badge[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#0078d4');
  const [newDesc, setNewDesc] = useState('');
  const [newEnabled, setNewEnabled] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DraftBadge>>({});
  const [saving, setSaving] = useState<Set<string>>(new Set());

  const loadBadges = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await listBadges();
      setBadges(response.badges || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load badges');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBadges();
  }, [loadBadges]);

  const startEdit = (badge: Badge) => {
    setEditingId(badge.id);
    setDrafts((prev) => ({
      ...prev,
      [badge.id]: {
        name: badge.name,
        color: badge.color,
        description: badge.description,
        enabled: badge.enabled,
      },
    }));
  };

  const cancelEdit = (id: string) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (editingId === id) {
      setEditingId(null);
    }
  };

  const handleDraftChange = (id: string, field: keyof DraftBadge, value: unknown) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...prev[id], [field]: value as any },
    }));
  };

  const handleSaveBadge = async (badge: Badge) => {
    const draft = drafts[badge.id];
    if (!draft) return;

    setSaving((prev) => new Set([...prev, badge.id]));
    try {
      await updateBadge(badge.id, {
        name: draft.name,
        color: draft.color,
        description: draft.description,
        enabled: draft.enabled,
      });
      cancelEdit(badge.id);
      await loadBadges();
      showToast('Badge updated', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to update badge');
    } finally {
      setSaving((prev) => {
        const next = new Set(prev);
        next.delete(badge.id);
        return next;
      });
    }
  };

  const handleCreateBadge = async () => {
    if (!newName) return;
    try {
      await createBadge({ name: newName, color: newColor, description: newDesc, enabled: newEnabled });
      setNewName('');
      setNewDesc('');
      setNewColor('#0078d4');
      setNewEnabled(true);
      await loadBadges();
      showToast('Badge created', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to create badge');
    }
  };

  const handleDeleteBadge = async (id: string) => {
    try {
      await deleteBadge(id);
      await loadBadges();
      showToast('Badge deleted', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to delete badge');
    }
  };

  return (
    <div className="CleanupManager-Badges">
      <h2 className="CleanupManager-Badges__title">
        <FormattedMessage id="cleanup_manager.badges.title" defaultMessage="Badges" />
      </h2>

      {error && <ErrorMessage message={error} />}

      {badges.length === 0 && !loading && (
        <div className="CleanupManager-Badges__empty">
          <p>
            <FormattedMessage id="cleanup_manager.badges.empty" defaultMessage="No badges found. Create your first badge below." />
          </p>
        </div>
      )}

      <div className="CleanupManager-Badges__create CleanupManager-CardSection" onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleCreateBadge();
        }
      }}>
        <TextInput
          label="Name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Badge name (max 24 chars)"
          maxLength={24}
        />
        <div className="CleanupManager-Badges__color-picker">
          <label>Color</label>
          <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} />
          <TextInput value={newColor} onChange={(e) => setNewColor(e.target.value)} />
        </div>
        <TextArea
          label="Description"
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
        />
        <Switch checked={newEnabled} onChange={(e) => setNewEnabled(e.target.checked)} children="Enabled" />
        <Button emphasis="Primary" onClick={handleCreateBadge} disabled={!newName || loading}>
          <FormattedMessage id="cleanup_manager.badges.button.create" defaultMessage="Create Badge" />
        </Button>
      </div>

      <div className="CleanupManager-Badges__list CleanupManager-CardSection">
        {badges.length === 0 && !loading && (
          <div className="CleanupManager-Badges__empty">
            <p>
              <FormattedMessage id="cleanup_manager.badges.empty" defaultMessage="No badges found. Create your first badge below." />
            </p>
          </div>
        )}
        <table className="CleanupManager-Badges__table">
          <thead>
            <tr>
              <th>Badge</th>
              <th>Color</th>
              <th>Description</th>
              <th>Enabled</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {badges.map((badge) => {
              const isEditing = editingId === badge.id;
              const draft = drafts[badge.id];
              return (
                <tr key={badge.id} className={`CleanupManager-Badges__row ${isEditing ? 'CleanupManager-Badges__row--editing' : ''}`}>
                  {isEditing && draft ? (
                    <>
                      <td>
                        <TextInput
                          value={draft.name}
                          onChange={(e) => handleDraftChange(badge.id, 'name', e.target.value)}
                          maxLength={24}
                        />
                      </td>
                      <td>
                        <div className="CleanupManager-Badges__color-picker">
                          <input type="color" value={draft.color} onChange={(e) => handleDraftChange(badge.id, 'color', e.target.value)} />
                          <TextInput value={draft.color} onChange={(e) => handleDraftChange(badge.id, 'color', e.target.value)} />
                        </div>
                      </td>
                      <td>
                        <TextArea
                          value={draft.description}
                          onChange={(e) => handleDraftChange(badge.id, 'description', e.target.value)}
                        />
                      </td>
                      <td>
                        <Switch checked={draft.enabled} onChange={(e) => handleDraftChange(badge.id, 'enabled', e.target.checked)} children="Enabled" />
                      </td>
                      <td>
                        <div className="CleanupManager-Badges__row-actions">
                          <Button emphasis="Primary" size="Small" onClick={() => handleSaveBadge(badge)} disabled={saving.has(badge.id) || loading}>
                            <FormattedMessage id="cleanup_manager.common.save" defaultMessage="Save" />
                          </Button>
                          <Button emphasis="Secondary" size="Small" onClick={() => cancelEdit(badge.id)}>
                            <FormattedMessage id="cleanup_manager.common.cancel" defaultMessage="Cancel" />
                          </Button>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td>{badge.name}</td>
                      <td>
                        <div className="CleanupManager-Badges__color-swatch" style={{ backgroundColor: badge.color }} />
                        {badge.color}
                      </td>
                      <td>{badge.description}</td>
                      <td>{badge.enabled ? <FormattedMessage id="cleanup_manager.badges.enabled" defaultMessage="Enabled" /> : <FormattedMessage id="cleanup_manager.badges.disabled" defaultMessage="Disabled" />}</td>
                      <td>
                        <div className="CleanupManager-Badges__row-actions">
                          <Button emphasis="Secondary" size="Small" onClick={() => startEdit(badge)} disabled={loading}>
                            <FormattedMessage id="cleanup_manager.common.edit" defaultMessage="Edit" />
                          </Button>
                          <Button destructive size="Small" onClick={() => handleDeleteBadge(badge.id)} disabled={loading}>
                            <FormattedMessage id="cleanup_manager.common.delete" defaultMessage="Delete" />
                          </Button>
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default BadgesTab;
