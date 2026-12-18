import { useState, useEffect, useCallback } from 'react';
import { useIntl, FormattedMessage } from 'react-intl';
import {
  AdminConsoleHeader,
  AdminPanel,
  AdminPanelHeader,
  AdminPanelFooter,
  Tabs,
  SectionNotice,
  Spinner,
  ErrorMessage,
  Toast,
  Button,
} from '@mattermost/compass-ui';

import { getStatus } from '../client';
import type { StatusResponse } from '../client';
import { ChannelCleanupTab } from './ChannelCleanupTab';
import { UserCleanupTab } from './UserCleanupTab';
import { UserAttributesTab } from './UserAttributesTab';
import { BadgesTab } from './BadgesTab';
import { BadgeAutomationTab } from './BadgeAutomationTab';
import { SettingsTab } from './SettingsTab';

import './AdminConsoleCustomSetting.css';

const TAB_CHANNELS = 'channels';
const TAB_USERS = 'users';
const TAB_ATTRIBUTES = 'attributes';
const TAB_BADGES = 'badges';
const TAB_AUTOMATION = 'automation';
const TAB_SETTINGS = 'settings';

export interface AdminConsoleCustomSettingProps {
  onPluginStatusChange?: (status: StatusResponse) => void;
}

export function AdminConsoleCustomSetting({ onPluginStatusChange }: AdminConsoleCustomSettingProps = {}) {
  const [activeTab, setActiveTab] = useState(TAB_CHANNELS);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getStatus();
      setStatus(data);
      if (onPluginStatusChange) {
        onPluginStatusChange(data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load status');
    } finally {
      setLoading(false);
    }
  }, [onPluginStatusChange]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const showToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  };

  const isChannelDeletionEnabled = status?.channel_deletion_enabled || false;
  const isUserDeletionEnabled = status?.user_deletion_enabled || false;

  const intl = useIntl();

  if (loading) {
    return (
      <AdminPanel title="Cleanup Manager">
        <AdminPanelHeader titleId="cleanup_manager.admin_console_header" title="Cleanup Manager" />
        <Spinner />
      </AdminPanel>
    );
  }

  if (error) {
    return (
      <AdminPanel title="Cleanup Manager">
        <AdminPanelHeader titleId="cleanup_manager.admin_console_header" title="Cleanup Manager" />
        <ErrorMessage message={error} />
      </AdminPanel>
    );
  }

  return (
    <AdminPanel title="Cleanup Manager">
      <AdminPanelHeader titleId="cleanup_manager.admin_console_header" title="Cleanup Manager" />

      <SectionNotice
        type="Info"
        title={intl.formatMessage({ id: 'cleanup_manager.status.strip.title', defaultMessage: 'Deletion Settings' })}
        description={
          <>
            {!isChannelDeletionEnabled && (
              <span>
                {intl.formatMessage({ id: 'cleanup_manager.status.channel_deletion' })}
                <code>MM_SERVICESETTINGS_ENABLEAPICHANNELDELETION=true</code>
              </span>
            )}
            {!isUserDeletionEnabled && (
              <span>
                {intl.formatMessage({ id: 'cleanup_manager.status.user_deletion' })}
                <code>MM_SERVICESETTINGS_ENABLEAPIUSERDELETION=true</code>
              </span>
            )}
          </>
        }
      />

      <Tabs
        tabs={[
          { key: TAB_CHANNELS, label: intl.formatMessage({ id: 'cleanup_manager.tab.channel_cleanup' }) },
          { key: TAB_USERS, label: intl.formatMessage({ id: 'cleanup_manager.tab.user_cleanup' }) },
          { key: TAB_ATTRIBUTES, label: intl.formatMessage({ id: 'cleanup_manager.tab.user_attributes' }) },
          { key: TAB_BADGES, label: intl.formatMessage({ id: 'cleanup_manager.tab.badges' }) },
          { key: TAB_AUTOMATION, label: intl.formatMessage({ id: 'cleanup_manager.tab.badge_automation' }) },
          { key: TAB_SETTINGS, label: intl.formatMessage({ id: 'cleanup_manager.tab.settings' }) },
        ]}
        activeKey={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === TAB_CHANNELS && <ChannelCleanupTab channelDeletionEnabled={isChannelDeletionEnabled} showToast={showToast} />}
      {activeTab === TAB_USERS && <UserCleanupTab userDeletionEnabled={isUserDeletionEnabled} showToast={showToast} />}
      {activeTab === TAB_ATTRIBUTES && <UserAttributesTab showToast={showToast} />}
      {activeTab === TAB_BADGES && <BadgesTab showToast={showToast} />}
      {activeTab === TAB_AUTOMATION && <BadgeAutomationTab showToast={showToast} />}
      {activeTab === TAB_SETTINGS && <SettingsTab showToast={showToast} />}

      {toast && (
        <Toast
          type={toast.type === 'success' ? 'Success' : 'Danger'}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      )}

      <AdminPanelFooter />
    </AdminPanel>
  );
}

export default AdminConsoleCustomSetting;
