import { useState, useCallback, useEffect } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  Button,
  TextInput,
  Select,
} from '@mattermost/compass-ui';

import { getSettings, setSettings } from '../client';
import type { Settings } from '../client';

import './SettingsTab.css';

interface SettingsTabProps {
  showToast: (message: string, type: 'success' | 'error') => void;
}

export function SettingsTab({ showToast }: SettingsTabProps) {
  const [settings, setSettingsState] = useState<Settings>({
    default_page_size: 50,
    inactivity_threshold_days: 90,
    max_badges_in_post_header: 3,
    bulk_confirm_threshold: 1,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getSettings();
      setSettingsState(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setLoading(true);
    try {
      await setSettings(settings);
      showToast('Settings saved', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to save settings');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="CleanupManager-Settings">
      <h2 className="CleanupManager-Settings__title">
        <FormattedMessage id="cleanup_manager.settings.title" defaultMessage="Settings" />
      </h2>

      {error && <div className="CleanupManager-Settings__error">{error}</div>}

      <div className="CleanupManager-Settings__form CleanupManager-CardSection" onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleSave();
        }
      }}>
        <div className="CleanupManager-Settings__field">
          <label>
            <FormattedMessage id="cleanup_manager.settings.default_page_size" defaultMessage="Default Page Size" />
          </label>
          <Select
            value={String(settings.default_page_size)}
            onChange={(val) => setSettingsState({ ...settings, default_page_size: parseInt(val || '50', 10) })}
            options={[
              { value: '25', label: '25' },
              { value: '50', label: '50' },
              { value: '100', label: '100' },
            ]}
          />
        </div>

        <div className="CleanupManager-Settings__field">
          <label>
            <FormattedMessage id="cleanup_manager.settings.inactivity_threshold_days" defaultMessage="No Recent Activity Threshold (Days)" />
          </label>
          <TextInput
            type="number"
            value={String(settings.inactivity_threshold_days)}
            onChange={(e) => setSettingsState({ ...settings, inactivity_threshold_days: parseInt(e.target.value || '90', 10) })}
          />
        </div>

        <div className="CleanupManager-Settings__field">
          <label>
            <FormattedMessage id="cleanup_manager.settings.max_badges_in_post_header" defaultMessage="Max Badges in Post Header" />
          </label>
          <Select
            value={String(settings.max_badges_in_post_header)}
            onChange={(val) => setSettingsState({ ...settings, max_badges_in_post_header: parseInt(val || '3', 10) })}
            options={[
              { value: '1', label: '1' },
              { value: '2', label: '2' },
              { value: '3', label: '3' },
              { value: '4', label: '4' },
              { value: '5', label: '5' },
            ]}
          />
        </div>

        <div className="CleanupManager-Settings__field">
          <label>
            <FormattedMessage id="cleanup_manager.settings.bulk_confirm_threshold" defaultMessage="Bulk Confirmation Threshold" />
          </label>
          <Select
            value={String(settings.bulk_confirm_threshold)}
            onChange={(val) => setSettingsState({ ...settings, bulk_confirm_threshold: parseInt(val || '1', 10) })}
            options={[
              { value: '1', label: '1' },
              { value: '5', label: '5' },
              { value: '10', label: '10' },
            ]}
          />
        </div>

        <Button emphasis="Primary" onClick={handleSave} disabled={loading}>
          <FormattedMessage id="cleanup_manager.common.save" defaultMessage="Save" />
        </Button>
      </div>
    </div>
  );
}

export default SettingsTab;
