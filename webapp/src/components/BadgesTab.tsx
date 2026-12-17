import React, { useState, useCallback, useEffect } from 'react';
import { useIntl, FormattedMessage } from 'react-intl';
import {
  Button,
  Spinner,
  ErrorMessage,
  TextInput,
  TextArea,
  Switch,
  Select,
  Tag,
} from '@mattermost/compass-ui';

import {
  listBadges,
  createBadge,
  updateBadge,
  deleteBadge,
  assignBadge,
  removeBadge,
} from '../client';
import type { Badge } from '../client';

import './BadgesTab.css';

interface BadgesTabProps {
  showToast: (message: string, type: 'success' | 'error') => void;
}

export function BadgesTab({ showToast }: BadgesTabProps) {
  const intl = useIntl();
  const [badges, setBadges] = useState<Badge[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#0078d4');
  const [newDesc, setNewDesc] = useState('');
  const [newEnabled, setNewEnabled] = useState(true);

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

  const handleUpdateBadge = async (badge: Badge, field: keyof Badge, value: unknown) => {
    try {
      await updateBadge(badge.id, { ...badge, [field]: value } as any);
      await loadBadges();
      showToast('Badge updated', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to update badge');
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

  const handleAssignBadge = async (userId: string, badgeId: string) => {
    try {
      await assignBadge(userId, badgeId);
      showToast('Badge assigned', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to assign badge');
    }
  };

  const handleRemoveBadge = async (userId: string, badgeId: string) => {
    try {
      await removeBadge(userId, badgeId);
      showToast('Badge removed', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to remove badge');
    }
  };

  return (
    <div className="CleanupManager-Badges">
      <h2 className="CleanupManager-Badges__title">
        <FormattedMessage id="cleanup_manager.badges.title" defaultMessage="Badges" />
      </h2>

      {error && <ErrorMessage title="Error" message={error} />}

      <div className="CleanupManager-Badges__create">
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
          {badges.map((badge) => (
            <tr key={badge.id}>
              <td>
                <TextInput
                  value={badge.name}
                  onChange={(e) => handleUpdateBadge(badge, 'name', e.target.value)}
                />
              </td>
              <td>
                <div className="CleanupManager-Badges__color-swatch" style={{ backgroundColor: badge.color }} />
                <TextInput value={badge.color} onChange={(e) => handleUpdateBadge(badge, 'color', e.target.value)} />
              </td>
              <td>
                <TextInput
                  value={badge.description}
                  onChange={(e) => handleUpdateBadge(badge, 'description', e.target.value)}
                />
              </td>
              <td>
                <Switch checked={badge.enabled} onChange={(e) => handleUpdateBadge(badge, 'enabled', e.target.checked)} children="Enabled" />
              </td>
              <td>
                <Button destructive size="Small" onClick={() => handleDeleteBadge(badge.id)}>
                  <FormattedMessage id="cleanup_manager.common.delete" defaultMessage="Delete" />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default BadgesTab;
