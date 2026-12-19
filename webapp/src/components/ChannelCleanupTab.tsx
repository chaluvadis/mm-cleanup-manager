import { useState, useCallback, useEffect } from 'react';
import { useIntl, FormattedMessage } from 'react-intl';
import {
  SearchInput,
  Select,
  Checkbox,
  Button,
  Spinner,
  ErrorMessage,
} from '@mattermost/compass-ui';

import { classifyChannels, prepareChannelDelete } from '../client';
import type { ChannelInfo } from '../client';
import { ConfirmDialog } from './common/ConfirmDialog';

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

type DeleteResult = { channel_id: string; channel_name?: string; status: 'deleted' | 'failed' | 'skipped'; reason: string; timestamp: number };

export function ChannelCleanupTab({ channelDeletionEnabled, showToast }: ChannelCleanupTabProps) {
  const intl = useIntl();
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('');
  const [perPage] = useState(50);
  const [page, setPage] = useState(0);
  const [selectedChannelIds, setSelectedChannelIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<DeleteResult[]>([]);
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
      setChannels(allChannels);
      setPage(0);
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

  const totalPages = Math.ceil(filteredChannels.length / perPage) || 1;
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
    if (selectedChannelIds.size === paginated.length && paginated.length > 0) {
      setSelectedChannelIds(new Set());
    } else {
      setSelectedChannelIds(new Set(paginated.map((ch) => ch.id)));
    }
  };

  const goToPage = (newPage: number) => {
    if (newPage < 0 || newPage >= totalPages) return;
    setPage(newPage);
    setSelectedChannelIds(new Set());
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
        setResults((prev) => [...prev, { channel_id: confirmChannelId, channel_name: result.channel_name, status: 'skipped', reason: 'Pending verification', timestamp: Date.now() }]);
        showToast('Channel delete prepared. Perform delete in browser.', 'success');
      }
    } catch (err: any) {
      setResults((prev) => [...prev, { channel_id: confirmChannelId, status: 'failed', reason: err.message, timestamp: Date.now() } as DeleteResult]);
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
      const mapped = results.map((r: any) => ({ channel_id: r.channel_id, channel_name: r.channel_name, status: (r.error ? 'failed' : 'skipped') as 'deleted' | 'failed' | 'skipped', reason: r.error || '', timestamp: Date.now() }));
      setResults((prev) => [...prev, ...mapped]);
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

      {error && <ErrorMessage message={error} />}

      <div className="CleanupManager-ChannelCleanup__search CleanupManager-CardSection">
        <SearchInput
          label={intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.search' })}
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setPage(0);
          }}
        />
      </div>

      <div className="CleanupManager-ChannelCleanup__filters CleanupManager-CardSection">
        <Select
          placeholder={intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.filter_category' })}
          value={filterCategory}
          onChange={(val) => {
            setFilterCategory(val || '');
            setPage(0);
          }}
          options={CATEGORIES.map((c) => ({ value: c.value, label: intl.formatMessage({ id: c.label }) }))}
        />
        <Select
          placeholder={intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.filter_type' })}
          value={filterType}
          onChange={(val) => {
            setFilterType(val || '');
            setPage(0);
          }}
          options={TYPES.map((t) => ({ value: t.value, label: t.label }))}
        />
        <Button emphasis="Secondary" onClick={loadChannels} disabled={loading}>
          <FormattedMessage id="cleanup_manager.common.refresh" defaultMessage="Refresh" />
        </Button>
      </div>

      {loading && <Spinner />}

      {filteredChannels.length === 0 && !loading && (
        <div className="CleanupManager-ChannelCleanup__empty">
          <p>
            <FormattedMessage id="cleanup_manager.channel_cleanup.empty" defaultMessage="No channels found matching your filters." />
          </p>
        </div>
      )}

      {filteredChannels.length > 0 && (
        <div className="CleanupManager-CardSection">
          <table className="CleanupManager-ChannelCleanup__table">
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
                      <span className="CleanupManager-ChannelCleanup__type-badge">{ch.type}</span>
                    </td>
                    <td>
                      <span className="CleanupManager-ChannelCleanup__category-badge">{categoryInfo ? intl.formatMessage({ id: categoryInfo.label }) : ch.category}</span>
                    </td>
                    <td>{ch.member_count}</td>
                    <td>
                      {!isDM && channelDeletionEnabled && (
                        <Button destructive size="Small" onClick={() => handleDelete(ch.id)} disabled={deleting.has(ch.id)}>
                          {deleting.has(ch.id) ? 'Deleting...' : <FormattedMessage id="cleanup_manager.channel_cleanup.button.delete" defaultMessage="Delete" />}
                        </Button>
                      )}
                      {!isDM && !channelDeletionEnabled && (
                        <Button emphasis="Secondary" disabled>
                          <FormattedMessage id="cleanup_manager.channel_cleanup.button.delete" defaultMessage="Delete" />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="CleanupManager-ChannelCleanup__pagination">
            <Button
              emphasis="Secondary"
              size="Small"
              onClick={() => goToPage(page - 1)}
              disabled={page === 0}
            >
              <FormattedMessage id="cleanup_manager.common.prev" defaultMessage="Prev" />
            </Button>
            <span className="CleanupManager-ChannelCleanup__pagination-info">
              {page + 1} of {totalPages}
            </span>
            <Button
              emphasis="Secondary"
              size="Small"
              onClick={() => goToPage(page + 1)}
              disabled={page >= totalPages - 1}
            >
              <FormattedMessage id="cleanup_manager.common.next" defaultMessage="Next" />
            </Button>
          </div>
        </div>
      )}

      {selectedChannelIds.size > 0 && channelDeletionEnabled && (
        <div className="CleanupManager-ChannelCleanup__bulk-actions CleanupManager-CardSection">
          <Button destructive onClick={handleBulkDelete} disabled={selectedChannelIds.size === 0}>
            {intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.button.delete_bulk' })} ({selectedChannelIds.size})
          </Button>
        </div>
      )}

      {results.length > 0 && (
        <div className="CleanupManager-ChannelCleanup__results CleanupManager-CardSection">
          <h3>Results</h3>
          <table className="CleanupManager-ChannelCleanup__results-table">
            <thead>
              <tr>
                <th>Channel</th>
                <th>Status</th>
                <th>Reason</th>
                <th>Time</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.channel_id}>
                  <td>{r.channel_name || r.channel_id}</td>
                  <td>{r.status}</td>
                  <td>{r.reason}</td>
                  <td>{new Date(r.timestamp).toLocaleString()}</td>
                  <td>
                    <Button emphasis="Secondary" size="Small" onClick={() => setResults((prev) => prev.filter((x) => x.channel_id !== r.channel_id))}>
                      <FormattedMessage id="cleanup_manager.common.dismiss" defaultMessage="Dismiss" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmOpen && confirmChannelId && (
        <ConfirmDialog
          isOpen={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={handleConfirmDelete}
          title={intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.dialog.title' })}
          warning={intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.dialog.warning' })}
          itemName={
            channels.find((ch) => ch.id === confirmChannelId)?.display_name || confirmChannelId
          }
          confirmText={confirmText}
          setConfirmText={setConfirmText}
          confirmDisabled={confirmText !== 'DELETE'}
          confirmLabel={intl.formatMessage({ id: 'cleanup_manager.channel_cleanup.dialog.danger' })}
          cancelLabel={intl.formatMessage({ id: 'cleanup_manager.common.cancel' })}
        />
      )}
    </div>
  );
}

export default ChannelCleanupTab;
