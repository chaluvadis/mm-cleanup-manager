import { useState, useCallback, useEffect, useRef } from 'react';
import { useIntl, FormattedMessage } from 'react-intl';
import {
  Select,
  Button,
  Spinner,
  ErrorMessage,
  TextInput,
  TextArea,
  SearchInput,
} from '@mattermost/compass-ui';

import {
  listFields,
  createField,
  deleteField,
  getUserAttributes,
  listUsers,
  setUserAttributes as apiSetUserAttributes,
  type Field as FieldType,
  type UserInfo,
} from '../client';

import './UserAttributesTab.css';

interface UserAttributesTabProps {
  showToast: (message: string, type: 'success' | 'error') => void;
}

export function UserAttributesTab({ showToast }: UserAttributesTabProps) {
  const intl = useIntl();
  const [fields, setFields] = useState<FieldType[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedUser, setSelectedUser] = useState<UserInfo | null>(null);
  const [userAttributes, setUserAttributesState] = useState<{ attributes: Record<string, string>; badges: any[] }>({ attributes: {}, badges: [] });
  const [attrLoading, setAttrLoading] = useState(false);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldDesc, setNewFieldDesc] = useState('');
  const [newFieldType, setNewFieldType] = useState('text');
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<UserInfo[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadFields = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await listFields();
      setFields(response.fields || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load fields');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFields();
  }, [loadFields]);

  const searchUsers = useCallback(async (term: string) => {
    if (!term || term.length < 2) {
      setSearchResults([]);
      setSearchOpen(false);
      return;
    }
    setSearchLoading(true);
    try {
      const response = await listUsers(term, 0, 10, false);
      setSearchResults(response.users || []);
      setSearchOpen(true);
    } catch (err: any) {
      setSearchResults([]);
      setSearchOpen(false);
    } finally {
      setSearchLoading(false);
    }
  }, []);

  const handleUserSelect = (user: UserInfo) => {
    setSelectedUserId(user.id);
    setSelectedUser(user);
    setUserSearchTerm(`${user.display_name} (${user.username})`);
    setSearchResults([]);
    setSearchOpen(false);
    if (searchInputRef.current) {
      searchInputRef.current.blur();
    }
  };

  const clearUserSelection = () => {
    setSelectedUserId('');
    setSelectedUser(null);
    setUserSearchTerm('');
    setSearchResults([]);
    setSearchOpen(false);
    setUserAttributesState({ attributes: {}, badges: [] });
  };

  const handleCreateField = async () => {
    if (!newFieldName) return;
    try {
      await createField({ name: newFieldName, description: newFieldDesc, type: newFieldType });
      setNewFieldName('');
      setNewFieldDesc('');
      await loadFields();
      showToast('Field created', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to create field');
    }
  };

  const handleLoadUser = async () => {
    if (!selectedUserId) return;
    setAttrLoading(true);
    try {
      const response = await getUserAttributes(selectedUserId);
      setUserAttributesState(response || { attributes: {}, badges: [] });
    } catch (err: any) {
      setError(err.message || 'Failed to load user attributes');
    } finally {
      setAttrLoading(false);
    }
  };

  const handleSaveAttributes = async () => {
    if (!selectedUserId) return;
    try {
      await apiSetUserAttributes(selectedUserId, userAttributes.attributes);
      showToast('Attributes saved', 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to save attributes');
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchInputRef.current && !searchInputRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="CleanupManager-UserAttributes">
      <h2 className="CleanupManager-UserAttributes__title">
        <FormattedMessage id="cleanup_manager.user_attributes.title" defaultMessage="User Attributes" />
      </h2>

      {error && <ErrorMessage message={error} />}

      <div className="CleanupManager-UserAttributes__section">
        <h3>Fields</h3>
        <div className="CleanupManager-UserAttributes__field-form CleanupManager-CardSection" onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleCreateField();
          }
        }}>
          <TextInput
            label="Name"
            value={newFieldName}
            onChange={(e) => setNewFieldName(e.target.value)}
            placeholder="Field name"
          />
          <TextArea
            label="Description"
            value={newFieldDesc}
            onChange={(e) => setNewFieldDesc(e.target.value)}
          />
          <Select
            label="Type"
            value={newFieldType}
            onChange={(val) => setNewFieldType(val || 'text')}
            options={[
              { value: 'text', label: intl.formatMessage({ id: 'cleanup_manager.user_attributes.field.text' }) },
              { value: 'select', label: intl.formatMessage({ id: 'cleanup_manager.user_attributes.field.select' }) },
              { value: 'date', label: intl.formatMessage({ id: 'cleanup_manager.user_attributes.field.date' }) },
              { value: 'boolean', label: intl.formatMessage({ id: 'cleanup_manager.user_attributes.field.boolean' }) },
            ]}
          />
          <Button emphasis="Primary" onClick={handleCreateField} disabled={!newFieldName || loading}>
            <FormattedMessage id="cleanup_manager.user_attributes.button.create" defaultMessage="Create Field" />
          </Button>
        </div>

        {fields.length === 0 && !loading && (
          <div className="CleanupManager-UserAttributes__empty">
            <p>
              <FormattedMessage id="cleanup_manager.user_attributes.empty_fields" defaultMessage="No fields found. Create your first field below." />
            </p>
          </div>
        )}

        {fields.length > 0 && (
          <table className="CleanupManager-UserAttributes__table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Description</th>
                <th>Type</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.id}>
                  <td>{f.name}</td>
                  <td>{f.description}</td>
                  <td>{f.type}</td>
                  <td>
                    <Button destructive size="Small" onClick={() => deleteField(f.id)}>
                      <FormattedMessage id="cleanup_manager.common.delete" defaultMessage="Delete" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="CleanupManager-UserAttributes__section">
        <h3>Edit User Attributes</h3>
        <div className="CleanupManager-UserAttributes__user-picker CleanupManager-CardSection">
          <SearchInput
            ref={searchInputRef}
            label="User"
            value={userSearchTerm}
            onChange={(e) => {
              setUserSearchTerm(e.target.value);
              setSelectedUserId('');
              setSelectedUser(null);
              searchUsers(e.target.value);
            }}
            placeholder="Search users by name or username"
          />
          {searchLoading && <Spinner />}
          {searchOpen && searchResults.length > 0 && (
            <div className="CleanupManager-UserAttributes__search-results">
              {searchResults.map((user) => (
                <div
                  key={user.id}
                  className="CleanupManager-UserAttributes__search-result"
                  onClick={() => handleUserSelect(user)}
                >
                  <div className="CleanupManager-UserAttributes__search-result-name">{user.display_name}</div>
                  <div className="CleanupManager-UserAttributes__search-result-meta">{user.username} {user.email ? `• ${user.email}` : ''}</div>
                </div>
              ))}
            </div>
          )}
          {searchOpen && searchResults.length === 0 && !searchLoading && userSearchTerm.length >= 2 && (
            <div className="CleanupManager-UserAttributes__search-results">
              <div className="CleanupManager-UserAttributes__search-result-empty">
                <FormattedMessage id="cleanup_manager.user_attributes.search_no_results" defaultMessage="No users found" />
              </div>
            </div>
          )}
        </div>

        {selectedUser && (
          <div className="CleanupManager-UserAttributes__user-selected">
            <span className="CleanupManager-UserAttributes__user-selected-name">{selectedUser.display_name}</span>
            <span className="CleanupManager-UserAttributes__user-selected-id">{selectedUser.username}</span>
            <Button emphasis="Secondary" size="Small" onClick={clearUserSelection}>
              <FormattedMessage id="cleanup_manager.common.cancel" defaultMessage="Cancel" />
            </Button>
          </div>
        )}

        {!selectedUserId && (
          <Button emphasis="Secondary" onClick={handleLoadUser} disabled={attrLoading}>
            Load User
          </Button>
        )}
        {selectedUserId && !selectedUser && (
          <Button emphasis="Secondary" onClick={handleLoadUser} disabled={attrLoading}>
            Load User
          </Button>
        )}
        {attrLoading && <Spinner />}

        {selectedUserId && (
          <div className="CleanupManager-UserAttributes__editor CleanupManager-CardSection" onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSaveAttributes();
            }
          }}>
            <table className="CleanupManager-UserAttributes__table">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(userAttributes.attributes).filter(([k]) => k !== '_user_id').length === 0 && (
                  <tr>
                    <td colSpan={2}>
                      <FormattedMessage id="cleanup_manager.user_attributes.empty_attributes" defaultMessage="No attributes found for this user." />
                    </td>
                  </tr>
                )}
                {Object.entries(userAttributes.attributes).filter(([k]) => k !== '_user_id').map(([key, value]) => (
                  <tr key={key}>
                    <td>{key}</td>
                    <td>
                      <TextInput
                        value={value}
                        onChange={(e) => {
                          setUserAttributesState((prev) => ({
                            ...prev,
                            attributes: { ...prev.attributes, [key]: e.target.value },
                          }));
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Button emphasis="Primary" onClick={handleSaveAttributes} disabled={Object.keys(userAttributes.attributes).length <= 1 || attrLoading}>
              <FormattedMessage id="cleanup_manager.common.save" defaultMessage="Save" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default UserAttributesTab;
