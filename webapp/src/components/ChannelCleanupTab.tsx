import React, { useState, useCallback, useEffect } from 'react';
import { useIntl, FormattedMessage } from 'react-intl';
import {
  SearchInput,
  Select,
  Chip,
  Checkbox,
  Button,
  Table,
  Spinner,
  EmptyState,
  ErrorMessage,
  ProgressBar,
  SectionNotice,
  Tag,
} from '@mattermost/compass-ui';
import { WithTooltip } from '@mattermost/shared/components/tooltip';
import { Icon } from '@mattermost/compass-ui/components/icon';

import { classifyChannels, getOrphanedDMs, prepareChannelDelete, ChannelInfo } from '../client';

import './ChannelCleanupTab.css';

const CATEGORIES = [
  { value: 'active', label: 'cleanup_manager.channel_cleanup.category.active' },
  { value: 'archived', label: 'cleanup_manager.channel_cleanup.category.archived' },
  { value: 'inaccessible', label: 'cleanup_manager.channel_cleanup.category.inaccessible' },
  { value: 'associated_with_inactive_user', label: 'cleanup_manager.channel_cleanup.category.associated_with_inactive_user' },
];

const TYPES = [
  { value: 'O', label: 'Public' },
  { value: 'P', label: 'Private' },
  { value: 'D', label: 'Direct Message' },
  { value: 'G', label: 'Group Message' },
];

interface ChannelCleanupTabProps {
  channelDeletionEnabled: boolean;
  showToast: (message: string, type: 'success' | 'error') => void;
}

export function ChannelCleanupTab({ channelDeletionEnabled, showToast }: ChannelCleanupTabProps) {
  const intl = useIntl();
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [orphanedDMs, setOrphanedDMs] = useState<ChannelInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [classified, setClassified] = useState<Record<string, ChannelInfo>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterTeam, setFilterTeam] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('');
  const [page, setPage] = useState(0);
  const [perPage] = useState(50);
  const [selectedChannelIds, setSelectedChannelIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Array<{ channel_id: string; status: 'deleted' | 'failed' | 'skipped'; reason?: string }>>([]);
  const [confirmText, setConfirmText] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmChannelId, setConfirmChannelId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadChannels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await classifyChannels([]);
      const allChannels = response.channels || [];

      const orphanedResponse = await getOrphanedDMs();
      const orphaned = orphanedResponse.channels || [];
      setOrphanedDMs(orphaned);

      const classifiedMap: Record<string, ChannelInfo> = {};
      allChannels.forEach((ch) => {
        classifiedMap[ch.id] = ch;
      });
      setClassified(classifiedMap);
      setChannels(allChannels);
    } catch (err: any) {
      setError(err.message || 'Failed to load channels');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  const filteredChannels = channels.filter((ch) => {
    if (searchTerm && !ch.display_name.toLowerCase().includes(searchTerm.toLowerCase()) && !ch.name.toLowerCase().includes(searchTerm.toLowerCase())) {
      return false;
    }
    if (filterCategory && ch.category !== filterCategory) {
      return false;
    }
    if (filterType && ch.type !== filterType) {
      return false;
    }
    return true;
  });

  const totalPages = Math.ceil(filteredChannels.length / perPage);
  const paginated = filteredChannels.slice(page * perPage, (page + 1) * perPage);

  const isSelected = (id: string) => selectedChannelIds.has(id);
  const toggleSelect = (id: string) => {
    setSelectedChannelIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedChannelIds.size === paginated.length) {
      setSelectedChannelIds(new Set());
    } else {
      setSelectedChannelIds(new Set(paginated.map((ch) => ch.id)));
    }
  };

  const handleDelete = async (channelId: string) => {
    setConfirmChannelId(channelId);
    setConfirmText('');
    setConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!confirmChannelId) return;
    setConfirmOpen(false);

    try {
      setDeleting((prev) => new Set([...prev, confirmChannelId]));
      const response = await prepareChannelDelete([confirmChannelId]);
      const result = response.results?.[0];
      if (result?.operation_id) {
        // Browser performs the actual delete via core API
        // For now, mark as pending verification
        setResults((prev) => [...prev, { channel_id: confirmChannelId, status: 'skipped', reason: 'Pending verification' }]);
        showToast('Channel delete prepared. Perform delete in browser.', 'success');
      }
    } catch (err: any) {
      setResults((prev) => [...prev, { channel_id: confirmChannelId, status: 'failed', reason: err.message }]);
      showToast(err.message || 'Delete failed', 'error');
    } finally {
      setDeleting((prev) => {
        const next = new Set(prev);
        next.delete(confirmChannelId);
        return next;
      });
      setConfirmChannelId(null);
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedChannelIds);
    if (ids.length === 0) return;

    try {
      const response = await prepareChannelDelete(ids);
      const results = response.results || [];
      setResults((prev) => [...prev, ...results.map((r: any) => ({ channel_id: r.channel_id, status: r.error ? 'failed' : 'skipped', reason: r.error }))]);
      showToast(`Prepared ${results.length} channels for deletion`, 'success');
      setSelectedChannelIds(new Set());
    } catch (err: any) {
      showToast(err.message || 'Bulk delete failed', 'error');
    }
  };

  return (
    <div className="CleanupManager-ChannelCleanup">
      <h2 className="CleanupManager-ChannelCleanup__title">
        <FormattedMessage id="cleanup_manager.channel_cleanup.title" defaultMessage="Channel Cleanup" />
      </h2>

      {error && <ErrorMessage title="Error" message={error} />}

      <div className="CleanupManager-ChannelCleanup__search">
        <SearchInput
          placeholder={intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.search' })}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          clearable
        />
      </div>

      <div className="CleanupManager-ChannelCleanup__filters">
        <Select
          placeholder={intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.filter_category' })}
          value={filterCategory}
          onChange={(val) => setFilterCategory(val || '')}
          options={CATEGORIES.map((c) => ({ value: c.value, text: intl.formatMessage({ id: c.label }) }))}
        />
        <Select
          placeholder={intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.filter_type' })}
          value={filterType}
          onChange={(val) => setFilterType(val || '')}
          options={TYPES.map((t) => ({ value: t.value, text: t.label }))}
        />
        <Button onClick={loadChannels} disabled={loading}>
          <FormattedMessage id="cleanup_manager.common.refresh" defaultMessage="Refresh" />
        </Button>
      </div>

      {loading && <Spinner />}

      <Table className="CleanupManager-ChannelCleanup__table">
        <thead>
          <tr>
            <th style={{ width: 40 }}>
              <Checkbox
                checked={selectedChannelIds.size === paginated.length && paginated.length > 0}
                onChange={toggleSelectAll}
                aria-label="Select all"
              />
            </th>
            <th>Channel</th>
            <th>Type</th>
            <th>Category</th>
            <th>Members</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {paginated.map((ch) => {
            const categoryInfo = CATEGORIES.find((c) => c.value === ch.category);
            const isDM = ch.type === 'D' || ch.type === 'G';
            return (
              <tr key={ch.id} className={`CleanupManager-ChannelCleanup__row ${isSelected(ch.id) ? 'CleanupManager-ChannelCleanup__row--selected' : ''}`}>
                <td>
                  <Checkbox
                    checked={isSelected(ch.id)}
                    onChange={() => toggleSelect(ch.id)}
                    disabled={isDM || deleting.has(ch.id)}
                    aria-label={`Select ${ch.display_name}`}
                  />
                </td>
                <td>
                  <div className="CleanupManager-ChannelCleanup__channel-name">{ch.display_name}</div>
                  <div className="CleanupManager-ChannelCleanup__channel-meta">{ch.name}</div>
                </td>
                <td>
                  <Tag>{ch.type}</Tag>
                </td>
                <td>
                  <Tag>{categoryInfo ? intl.formatMessage({ id: categoryInfo.label }) : ch.category}</Tag>
                </td>
                <td>{ch.member_count}</td>
                <td>
                  {isDM && (
                    <WithTooltip content="Direct and group message channels cannot be permanently deleted">
                      <Button variant="secondary" disabled>
                        <FormattedMessage id="cleanup_manager.channel_cleanup.button.delete" defaultMessage="Delete" />
                      </Button>
                    </WithTooltip>
                  )}
                  {!isDM && channelDeletionEnabled && !deleting.has(ch.id) && (
                    <Button variant="danger" size="small" onClick={() => handleDelete(ch.id)}>
                      <FormattedMessage id="cleanup_manager.channel_cleanup.button.delete" defaultMessage="Delete" />
                    </Button>
                  )}
                  {!isDM && !channelDeletionEnabled && (
                    <Button variant="secondary" disabled>
                      <FormattedMessage id="cleanup_manager.channel_cleanup.button.delete" defaultMessage="Delete" />
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>

      {selectedChannelIds.size > 0 && channelDeletionEnabled && (
        <div className="CleanupManager-ChannelCleanup__bulk-actions">
          <Button variant="danger" onClick={handleBulkDelete} disabled={selectedChannelIds.size === 0}>
            {intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.button.delete_bulk' })} ({selectedChannelIds.size})
          </Button>
        </div>
      )}

      {orphanedDMs.length > 0 && (
        <SectionNotice type="info">
          <FormattedMessage
            id="cleanup_manager.channel_cleanup.orphaned_dms"
            defaultMessage="{count} direct/group message channels have no active members and cannot be deleted through this plugin."
            values={{ count: orphanedDMs.length }}
          />
        </SectionNotice>
      )}

      {results.length > 0 && (
        <div className="CleanupManager-ChannelCleanup__results">
          <h3>Results</h3>
          <Table>
            <thead>
              <tr>
                <th>Channel</th>
                <th>Status</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.channel_id}>
                  <td>{r.channel_id}</td>
                  <td>{r.status}</td>
                  <td>{r.reason || '-'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      {confirmOpen && confirmChannelId && (
        <div className="CleanupManager-ConfirmDialog">
          <h3>
            <FormattedMessage id="cleanup_manager.channel_cleanup.dialog.title" defaultMessage="Delete Channel" />
          </h3>
          <p>
            <FormattedMessage id="cleanup_manager.channel_cleanup.dialog.warning" defaultMessage="Permanent deletion is irreversible." />
          </p>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="Type DELETE to confirm"
          />
          <div className="CleanupManager-ConfirmDialog__actions">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              <FormattedMessage id="cleanup_manager.common.cancel" defaultMessage="Cancel" />
            </Button>
            <Button variant="danger" disabled={confirmText !== 'DELETE'} onClick={handleConfirmDelete}>
              <FormattedMessage id="cleanup_manager.channel_cleanup.dialog.danger" defaultMessage="Delete Permanently" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default ChannelCleanupTab;
