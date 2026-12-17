import React, { useState, useEffect, useCallback } from 'react';
import { useIntl, FormattedMessage } from 'react-intl';
import {
  AdminConsoleHeader,
  AdminPanel,
  AdminPanelHeader,
  AdminPanelFooter,
  Tabs,
  Tab,
  SectionNotice,
  Spinner,
  ErrorMessage,
  Toast,
} from '@mattermost/compass-ui';
import { WithTooltip } from '@mattermost/shared/components/tooltip';
import { Button } from '@mattermost/compass-ui/components/button';
import { Icon } from '@mattermost/compass-ui/components/icon';

import { getStatus, StatusResponse } from '../client';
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
  const intl = useIntl();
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

  if (loading) {
    return (
      <AdminPanel className="CleanupManager-AdminPanel">
        <AdminPanelHeader>
          <AdminConsoleHeader title={intl.formatMessage({ id: 'cleanup_manager.admin_console_header' })} />
        </AdminPanelHeader>
        <Spinner />
      </AdminPanel>
    );
  }

  if (error) {
    return (
      <AdminPanel className="CleanupManager-AdminPanel">
        <AdminPanelHeader>
          <AdminConsoleHeader title={intl.formatMessage({ id: 'cleanup_manager.admin_console_header' })} />
        </AdminPanelHeader>
        <ErrorMessage title={intl.formatMessage({ id: 'cleanup_manager.common.error' })} message={error} />
      </AdminPanel>
    );
  }

  return (
    <AdminPanel className="CleanupManager-AdminPanel">
      <AdminPanelHeader>
        <AdminConsoleHeader title={intl.formatMessage({ id: 'cleanup_manager.admin_console_header' })} />
      </AdminPanelHeader>

      <SectionNotice type="info">
        <FormattedMessage
          id="cleanup_manager.status.strip.title"
          defaultMessage="Deletion Settings"
          values={{
            channel: isChannelDeletionEnabled ? intl.formatMessage({ id: 'cleanup_manager.status.enabled' }) : intl.formatMessage({ id: 'cleanup_manager.status.disabled' }),
            user: isUserDeletionEnabled ? intl.formatMessage({ id: 'cleanup_manager.status.enabled' }) : intl.formatMessage({ id: 'cleanup_manager.status.disabled' }),
          }}
        />
        {!isChannelDeletionEnabled && (
          <span>
            {intl.formatMessage({ id: 'cleanup_manager.status.channel_deletion' }): }
            <code>MM_SERVICESETTINGS_ENABLEAPICHANNELDELETION=true</code>
          </span>
        )}
        {!isUserDeletionEnabled && (
          <span>
            {intl.formatMessage({ id: 'cleanup_manager.status.user_deletion' }): }
            <code>MM_SERVICESETTINGS_ENABLEAPIUSERDELETION=true</code>
          </span>
        )}
      </SectionNotice>

      <Tabs activeTab={activeTab} onChange={setActiveTab}>
        <Tab tabID={TAB_CHANNELS} label={intl.formatMessage({ id: 'cleanup_manager.tab.channel_cleanup' })} />
        <Tab tabID={TAB_USERS} label={intl.formatMessage({ id: 'cleanup_manager.tab.user_cleanup' })} />
        <Tab tabID={TAB_ATTRIBUTES} label={intl.formatMessage({ id: 'cleanup_manager.tab.user_attributes' })} />
        <Tab tabID={TAB_BADGES} label={intl.formatMessage({ id: 'cleanup_manager.tab.badges' })} />
        <Tab tabID={TAB_AUTOMATION} label={intl.formatMessage({ id: 'cleanup_manager.tab.badge_automation' })} />
        <Tab tabID={TAB_SETTINGS} label={intl.formatMessage({ id: 'cleanup_manager.tab.settings' })} />
      </Tabs>

      {activeTab === TAB_CHANNELS && <ChannelCleanupTab channelDeletionEnabled={isChannelDeletionEnabled} showToast={showToast} />}
      {activeTab === TAB_USERS && <UserCleanupTab userDeletionEnabled={isUserDeletionEnabled} showToast={showToast} />}
      {activeTab === TAB_ATTRIBUTES && <UserAttributesTab showToast={showToast} />}
      {activeTab === TAB_BADGES && <BadgesTab showToast={showToast} />}
      {activeTab === TAB_AUTOMATION && <BadgeAutomationTab showToast={showToast} />}
      {activeTab === TAB_SETTINGS && <SettingsTab showToast={showToast} />}

      {toast && (
        <Toast
          type={toast.type === 'success' ? 'success' : 'error'}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      <AdminPanelFooter />
    </AdminPanel>
  );
}

export default AdminConsoleCustomSetting;
