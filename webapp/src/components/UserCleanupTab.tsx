import { useState, useCallback, useEffect } from 'react';
import { useIntl, FormattedMessage } from 'react-intl';
import {
  SearchInput,
  Select,
  Button,
  Spinner,
  ErrorMessage,
  Checkbox,
  Switch,
} from '@mattermost/compass-ui';

import {
  listUsers,
  prepareUserDelete,
} from '../client';
import type { UserInfo } from '../client';
import { ConfirmDialog } from './common/ConfirmDialog';

import './UserCleanupTab.css';

interface UserCleanupTabProps {
  userDeletionEnabled: boolean;
  showToast: (message: string, type: 'success' | 'error') => void;
}

type DeleteResult = { user_id: string; username: string; status: 'deleted' | 'failed' | 'skipped' | 'partial'; reason: string; timestamp: number };

export function UserCleanupTab({ userDeletionEnabled, showToast }: UserCleanupTabProps) {
  const intl = useIntl();
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<string>('');
  const [showBots, setShowBots] = useState(false);
  const [perPage] = useState(50);
  const [page, setPage] = useState(0);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<DeleteResult[]>([]);
  const [confirmText, setConfirmText] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmUserId, setConfirmUserId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await listUsers(filter, page, perPage, showBots);
      setUsers(response.users || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [filter, page, perPage, showBots]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filteredUsers = users.filter((u) => {
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      return (
        u.username.toLowerCase().includes(term) ||
        u.display_name.toLowerCase().includes(term) ||
        u.email.toLowerCase().includes(term)
      );
    }
    return true;
  });

  const totalPages = Math.ceil(filteredUsers.length / perPage) || 1;
  const paginated = filteredUsers.slice(page * perPage, (page + 1) * perPage);

  const isSelected = (id: string) => selectedUserIds.has(id);
  const toggleSelect = (id: string) => {
    setSelectedUserIds((prev) => {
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
    if (selectedUserIds.size === paginated.length && paginated.length > 0) {
      setSelectedUserIds(new Set());
    } else {
      setSelectedUserIds(new Set(paginated.map((u) => u.id)));
    }
  };

  const goToPage = (newPage: number) => {
    if (newPage < 0 || newPage >= totalPages) return;
    setPage(newPage);
    setSelectedUserIds(new Set());
  };

  const handleDelete = async (userId: string, _username: string) => {
    setConfirmUserId(userId);
    setConfirmText('');
    setConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!confirmUserId) return;
    setConfirmOpen(false);

    try {
      setDeleting((prev) => new Set([...prev, confirmUserId]));
      const response = await prepareUserDelete([confirmUserId]);
      const result = response.results?.[0];
      if (result?.error) {
        setResults((prev) => [...prev, { user_id: confirmUserId, username: '', status: 'failed', reason: result.error || '', timestamp: Date.now() }]);
        showToast(result.error, 'error');
      } else {
        setResults((prev) => [...prev, { user_id: confirmUserId, username: '', status: 'skipped', reason: 'Pending verification', timestamp: Date.now() }]);
        showToast('User delete prepared. Perform delete in browser.', 'success');
      }
    } catch (err: any) {
      setResults((prev) => [...prev, { user_id: confirmUserId, username: '', status: 'failed', reason: err.message || '', timestamp: Date.now() } as DeleteResult]);
      showToast(err.message || 'Delete failed', 'error');
    } finally {
      setDeleting((prev) => {
        const next = new Set(prev);
        next.delete(confirmUserId);
        return next;
      });
      setConfirmUserId(null);
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedUserIds);
    if (ids.length === 0) return;

    try {
      const response = await prepareUserDelete(ids);
      const results = response.results || [];
      const mapped = results.map((r: any) => ({ user_id: r.user_id, username: r.username || '', status: (r.error ? 'failed' : 'skipped') as 'deleted' | 'failed' | 'partial', reason: r.error || '', timestamp: Date.now() }));
      setResults((prev) => [...prev, ...mapped]);
      showToast(`Prepared ${results.length} users for deletion`, 'success');
      setSelectedUserIds(new Set());
    } catch (err: any) {
      showToast(err.message || 'Bulk delete failed', 'error');
    }
  };

  return (
    <div className="CleanupManager-UserCleanup">
      <h2 className="CleanupManager-UserCleanup__title">
        <FormattedMessage id="cleanup_manager.user_cleanup.title" defaultMessage="User Cleanup" />
      </h2>

      {error && <ErrorMessage message={error} />}

      <div className="CleanupManager-UserCleanup__search CleanupManager-CardSection">
        <SearchInput
          label={intl.formatMessage({ id: 'cleanup_manager.user_cleanup.search' })}
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setPage(0);
          }}
        />
      </div>

      <div className="CleanupManager-UserCleanup__filters CleanupManager-CardSection">
        <Select
          placeholder="Filter"
          value={filter}
          onChange={(val) => {
            setFilter(val || '');
            setPage(0);
          }}
          options={[
            { value: 'active', label: intl.formatMessage({ id: 'cleanup_manager.user_cleanup.filter_active' }) },
            { value: 'deactivated', label: intl.formatMessage({ id: 'cleanup_manager.user_cleanup.filter_deactivated' }) },
          ]}
        />
        <Switch checked={showBots} onChange={(e) => {
          setShowBots(e.target.checked);
          setPage(0);
        }} children={intl.formatMessage({ id: 'cleanup_manager.user_cleanup.button.show_bots' })} />
        <Button emphasis="Secondary" onClick={loadUsers} disabled={loading}>
          <FormattedMessage id="cleanup_manager.common.refresh" defaultMessage="Refresh" />
        </Button>
      </div>

      {loading && <Spinner />}

      {filteredUsers.length === 0 && !loading && (
        <div className="CleanupManager-UserCleanup__empty">
          <p>
            <FormattedMessage id="cleanup_manager.user_cleanup.empty" defaultMessage="No users found matching your filters." />
          </p>
        </div>
      )}

      {filteredUsers.length > 0 && (
        <div className="CleanupManager-CardSection">
          <table className="CleanupManager-UserCleanup__table">
            <thead>
              <tr>
                <th style={{ width: 40 }}>
                  <Checkbox
                    checked={selectedUserIds.size === paginated.length && paginated.length > 0}
                    onChange={toggleSelectAll}
                    aria-label="Select all"
                  />
                </th>
                <th>User</th>
                <th>Username</th>
                <th>Email</th>
                <th>State</th>
                <th>Roles</th>
                <th>Last Activity</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((u) => (
                <tr key={u.id} className={`CleanupManager-UserCleanup__row ${isSelected(u.id) ? 'CleanupManager-UserCleanup__row--selected' : ''}`}>
                  <td>
                    <Checkbox
                      checked={isSelected(u.id)}
                      onChange={() => toggleSelect(u.id)}
                      disabled={deleting.has(u.id)}
                      aria-label={`Select ${u.username}`}
                    />
                  </td>
                  <td>{u.display_name}</td>
                  <td>{u.username}</td>
                  <td>{u.email}</td>
                  <td>
                    <span className="CleanupManager-UserCleanup__state-badge">{u.state}</span>
                  </td>
                  <td>{u.roles}</td>
                  <td>{new Date(u.last_activity_at).toLocaleDateString()}</td>
                    <td>
                      {userDeletionEnabled && (
                        <Button destructive size="Small" onClick={() => handleDelete(u.id, u.username)} disabled={deleting.has(u.id)}>
                          {deleting.has(u.id) ? 'Deleting...' : <FormattedMessage id="cleanup_manager.user_cleanup.button.delete" defaultMessage="Delete" />}
                        </Button>
                      )}
                    {!userDeletionEnabled && (
                      <Button emphasis="Secondary" disabled>
                        <FormattedMessage id="cleanup_manager.user_cleanup.button.delete" defaultMessage="Delete" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="CleanupManager-UserCleanup__pagination">
            <Button
              emphasis="Secondary"
              size="Small"
              onClick={() => goToPage(page - 1)}
              disabled={page === 0}
            >
              <FormattedMessage id="cleanup_manager.common.prev" defaultMessage="Prev" />
            </Button>
            <span className="CleanupManager-UserCleanup__pagination-info">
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

      {selectedUserIds.size > 0 && userDeletionEnabled && (
        <div className="CleanupManager-UserCleanup__bulk-actions CleanupManager-CardSection">
          <Button destructive onClick={handleBulkDelete} disabled={selectedUserIds.size === 0}>
            {intl.formatMessage({ id: 'cleanup_manager.user_cleanup.button.delete' })} ({selectedUserIds.size})
          </Button>
        </div>
      )}

      {results.length > 0 && (
        <div className="CleanupManager-UserCleanup__results CleanupManager-CardSection">
          <h3>Results</h3>
          <table className="CleanupManager-UserCleanup__results-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Status</th>
                <th>Reason</th>
                <th>Time</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.user_id}>
                  <td>{r.username || r.user_id}</td>
                  <td>{r.status}</td>
                  <td>{r.reason || '-'}</td>
                  <td>{new Date(r.timestamp).toLocaleString()}</td>
                  <td>
                    <Button emphasis="Secondary" size="Small" onClick={() => setResults((prev) => prev.filter((x) => x.user_id !== r.user_id))}>
                      <FormattedMessage id="cleanup_manager.common.dismiss" defaultMessage="Dismiss" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmOpen && confirmUserId && (
        <ConfirmDialog
          isOpen={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={handleConfirmDelete}
          title={intl.formatMessage({ id: 'cleanup_manager.user_cleanup.dialog.title' })}
          warning={intl.formatMessage({ id: 'cleanup_manager.user_cleanup.dialog.warning' })}
          itemName={
            users.find((u) => u.id === confirmUserId)?.username || confirmUserId
          }
          confirmText={confirmText}
          setConfirmText={setConfirmText}
          confirmDisabled={confirmText !== 'DELETE'}
          confirmLabel={intl.formatMessage({ id: 'cleanup_manager.user_cleanup.dialog.danger' })}
          cancelLabel={intl.formatMessage({ id: 'cleanup_manager.common.cancel' })}
        />
      )}
    </div>
  );
}

export default UserCleanupTab;
