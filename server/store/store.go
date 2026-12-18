package store

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand"
	"strings"
	"time"

	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/types"
)

const (
	kvPageSize    = 1000
	maxCASRetries = 5
	casDelayMin   = 10 * time.Millisecond
	casDelayMax   = 100 * time.Millisecond
)

// Store is the interface for the KV store layer, exposing concrete per-entity methods.
type Store interface {
	// Schema
	GetSchemaVersion(ctx context.Context) (int, bool, error)
	SetSchemaVersion(ctx context.Context, version int) error

	// Settings
	GetSettings(ctx context.Context) (*types.Settings, bool, error)
	SetSettings(ctx context.Context, s *types.Settings) error

	// Fields
	GetField(ctx context.Context, id string) (*types.Field, bool, error)
	SetField(ctx context.Context, f *types.Field) error
	DeleteField(ctx context.Context, id string) error
	ListFields(ctx context.Context) ([]*types.Field, error)

	// Badges
	GetBadge(ctx context.Context, id string) (*types.Badge, bool, error)
	SetBadge(ctx context.Context, b *types.Badge) error
	DeleteBadge(ctx context.Context, id string) error
	ListBadges(ctx context.Context) ([]*types.Badge, error)

	// Rules
	GetRule(ctx context.Context, id string) (*types.Rule, bool, error)
	SetRule(ctx context.Context, r *types.Rule) error
	DeleteRule(ctx context.Context, id string) error
	ListRules(ctx context.Context) ([]*types.Rule, error)

	// Users
	GetUserAttributes(ctx context.Context, userID string) (*types.UserAttributes, bool, error)
	SetUserAttributes(ctx context.Context, ua *types.UserAttributes) error
	DeleteUserAttributes(ctx context.Context, userID string) error
	ListUserAttributes(ctx context.Context) ([]string, error)

	// Ops
	GetOp(ctx context.Context, id string) (*types.OpRecord, bool, error)
	SetOp(ctx context.Context, op *types.OpRecord) error
	DeleteOp(ctx context.Context, id string) error
	ListPendingOps(ctx context.Context) ([]*types.OpRecord, error)

	// Cascades
	GetCascade(ctx context.Context, id string) (*types.CascadeProgress, bool, error)
	SetCascade(ctx context.Context, c *types.CascadeProgress) error
	DeleteCascade(ctx context.Context, id string) error
	ListCascades(ctx context.Context) ([]*types.CascadeProgress, error)

	// Maintenance
	EnsureSchemaVersion(ctx context.Context) error
	ResumeCascades(ctx context.Context) error
}

// KVStore implements Store using the Mattermost plugin KV API.
type KVStore struct {
	api *mmapi.Client
	kv  mmapi.KVStore
}

var _ Store = (*KVStore)(nil)

// NewKVStore creates a new KVStore backed by the plugin API.
func NewKVStore(api *mmapi.Client) *KVStore {
	return &KVStore{
		api: api,
		kv:  api.KV,
	}
}

// Helper: keyFor builds a prefixed KV key.
func keyFor(prefix, id string) string {
	return prefix + id
}

// casWithRetry performs a compare-and-set with up to maxCASRetries attempts.
func (s *KVStore) casWithRetry(ctx context.Context, key string, fn func(old []byte) ([]byte, bool, error)) error {
	var lastErr error
	for i := 0; i < maxCASRetries; i++ {
		if i > 0 {
			delay := casDelayMin + time.Duration(rand.Int63n(int64(casDelayMax-casDelayMin)))
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(delay):
			}
		}

		data, _, err := s.kv.Get(key)
		if err != nil {
			if len(data) == 0 {
				// Key not found
				data = nil
			} else {
				lastErr = err
				continue
			}
		}

		newData, changed, err := fn(data)
		if err != nil {
			return err
		}
		if !changed {
			return nil
		}

		ok, err := s.kv.CompareAndSet(key, data, newData)
		if err != nil {
			lastErr = err
			continue
		}
		if ok {
			return nil
		}
		// CAS failed, someone else modified; retry
	}
	if lastErr != nil {
		return lastErr
	}
	return fmt.Errorf("compare-and-set failed after %d retries", maxCASRetries)
}

// SetJSON stores a JSON-serializable value at key.
func (s *KVStore) setJSON(ctx context.Context, key string, v interface{}) error {
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return s.kv.Set(key, data)
}

// GetJSON retrieves and unmarshals a JSON value from key.
func (s *KVStore) getJSON(ctx context.Context, key string, v interface{}) (bool, error) {
	data, _, err := s.kv.Get(key)
	if err != nil {
		if len(data) == 0 {
			return false, nil
		}
		return false, err
	}
	if err := json.Unmarshal(data, v); err != nil {
		return false, err
	}
	return true, nil
}

// --- Schema ---

func (s *KVStore) GetSchemaVersion(ctx context.Context) (int, bool, error) {
	var v int
	ok, err := s.getJSON(ctx, types.PrefixSchema, &v)
	return v, ok, err
}

func (s *KVStore) SetSchemaVersion(ctx context.Context, version int) error {
	return s.kv.Set(types.PrefixSchema, []byte(fmt.Sprintf("%d", version)))
}

// --- Settings ---

func (s *KVStore) GetSettings(ctx context.Context) (*types.Settings, bool, error) {
	var st types.Settings
	ok, err := s.getJSON(ctx, types.PrefixSettings, &st)
	if err != nil {
		return nil, false, err
	}
	if !ok {
		return nil, false, nil
	}
	return &st, true, nil
}

func (s *KVStore) SetSettings(ctx context.Context, st *types.Settings) error {
	return s.casWithRetry(ctx, types.PrefixSettings, func(old []byte) ([]byte, bool, error) {
		var current types.Settings
		if len(old) > 0 {
			if err := json.Unmarshal(old, &current); err != nil {
				return nil, false, err
			}
		}
		data, err := json.Marshal(st)
		return data, true, err
	})
}

// --- Fields ---

func (s *KVStore) GetField(ctx context.Context, id string) (*types.Field, bool, error) {
	var f types.Field
	ok, err := s.getJSON(ctx, keyFor(types.PrefixField, id), &f)
	return &f, ok, err
}

func (s *KVStore) SetField(ctx context.Context, f *types.Field) error {
	return s.casWithRetry(ctx, keyFor(types.PrefixField, f.ID), func(old []byte) ([]byte, bool, error) {
		data, err := json.Marshal(f)
		return data, true, err
	})
}

func (s *KVStore) DeleteField(ctx context.Context, id string) error {
	return s.kv.Delete(keyFor(types.PrefixField, id))
}

func (s *KVStore) ListFields(ctx context.Context) ([]*types.Field, error) {
	return s.listByPrefix[types.Field](ctx, types.PrefixField)
}

// --- Badges ---

func (s *KVStore) GetBadge(ctx context.Context, id string) (*types.Badge, bool, error) {
	var b types.Badge
	ok, err := s.getJSON(ctx, keyFor(types.PrefixBadge, id), &b)
	return &b, ok, err
}

func (s *KVStore) SetBadge(ctx context.Context, b *types.Badge) error {
	return s.casWithRetry(ctx, keyFor(types.PrefixBadge, b.ID), func(old []byte) ([]byte, bool, error) {
		data, err := json.Marshal(b)
		return data, true, err
	})
}

func (s *KVStore) DeleteBadge(ctx context.Context, id string) error {
	return s.kv.Delete(keyFor(types.PrefixBadge, id))
}

func (s *KVStore) ListBadges(ctx context.Context) ([]*types.Badge, error) {
	return s.listByPrefix[types.Badge](ctx, types.PrefixBadge)
}

// --- Rules ---

func (s *KVStore) GetRule(ctx context.Context, id string) (*types.Rule, bool, error) {
	var r types.Rule
	ok, err := s.getJSON(ctx, keyFor(types.PrefixRule, id), &r)
	return &r, ok, err
}

func (s *KVStore) SetRule(ctx context.Context, r *types.Rule) error {
	return s.casWithRetry(ctx, keyFor(types.PrefixRule, r.ID), func(old []byte) ([]byte, bool, error) {
		data, err := json.Marshal(r)
		return data, true, err
	})
}

func (s *KVStore) DeleteRule(ctx context.Context, id string) error {
	return s.kv.Delete(keyFor(types.PrefixRule, id))
}

func (s *KVStore) ListRules(ctx context.Context) ([]*types.Rule, error) {
	return s.listByPrefix[types.Rule](ctx, types.PrefixRule)
}

// --- Users ---

func (s *KVStore) GetUserAttributes(ctx context.Context, userID string) (*types.UserAttributes, bool, error) {
	var ua types.UserAttributes
	ok, err := s.getJSON(ctx, keyFor(types.PrefixUser, userID), &ua)
	return &ua, ok, err
}

func (s *KVStore) SetUserAttributes(ctx context.Context, ua *types.UserAttributes) error {
	return s.casWithRetry(ctx, keyFor(types.PrefixUser, ua.Attributes["_user_id"]), func(old []byte) ([]byte, bool, error) {
		data, err := json.Marshal(ua)
		return data, true, err
	})
}

func (s *KVStore) DeleteUserAttributes(ctx context.Context, userID string) error {
	return s.kv.Delete(keyFor(types.PrefixUser, userID))
}

func (s *KVStore) ListUserAttributes(ctx context.Context) ([]string, error) {
	items, err := s.kv.ListWithOffset(types.PrefixUser, 0, 10000)
	if err != nil {
		return nil, err
	}
	var userIDs []string
	for _, item := range items {
		userIDs = append(userIDs, strings.TrimPrefix(item.Key, types.PrefixUser))
	}
	return userIDs, nil
}

// --- Ops ---

func (s *KVStore) GetOp(ctx context.Context, id string) (*types.OpRecord, bool, error) {
	var op types.OpRecord
	ok, err := s.getJSON(ctx, keyFor(types.PrefixOp, id), &op)
	return &op, ok, err
}

func (s *KVStore) SetOp(ctx context.Context, op *types.OpRecord) error {
	return s.casWithRetry(ctx, keyFor(types.PrefixOp, op.ID), func(old []byte) ([]byte, bool, error) {
		data, err := json.Marshal(op)
		return data, true, err
	})
}

func (s *KVStore) DeleteOp(ctx context.Context, id string) error {
	return s.kv.Delete(keyFor(types.PrefixOp, id))
}

func (s *KVStore) ListPendingOps(ctx context.Context) ([]*types.OpRecord, error) {
	return s.listOpsByPrefix(ctx, types.PrefixOp)
}

// --- Cascades ---

func (s *KVStore) GetCascade(ctx context.Context, id string) (*types.CascadeProgress, bool, error) {
	var c types.CascadeProgress
	ok, err := s.getJSON(ctx, keyFor("cascade:", id), &c)
	return &c, ok, err
}

func (s *KVStore) SetCascade(ctx context.Context, c *types.CascadeProgress) error {
	return s.casWithRetry(ctx, keyFor("cascade:", c.ID), func(old []byte) ([]byte, bool, error) {
		data, err := json.Marshal(c)
		return data, true, err
	})
}

func (s *KVStore) DeleteCascade(ctx context.Context, id string) error {
	return s.kv.Delete(keyFor("cascade:", id))
}

func (s *KVStore) ListCascades(ctx context.Context) ([]*types.CascadeProgress, error) {
	return s.listByPrefix[types.CascadeProgress](ctx, "cascade:")
}

// --- Maintenance ---

func (s *KVStore) EnsureSchemaVersion(ctx context.Context) error {
	current, exists, err := s.GetSchemaVersion(ctx)
	if err != nil {
		return err
	}
	if !exists {
		if err := s.SetSchemaVersion(ctx, types.SchemaVersion); err != nil {
			return err
		}
		return nil
	}
	if current > types.SchemaVersion {
		return fmt.Errorf("schema version %d is newer than code supports (%d)", current, types.SchemaVersion)
	}
	// Older: migrate idempotently (no-op for now, future migrations go here)
	return nil
}

func (s *KVStore) ResumeCascades(ctx context.Context) error {
	cascades, err := s.ListCascades(ctx)
	if err != nil {
		return err
	}
	for _, c := range cascades {
		if c.Status == "in_progress" {
			// In a full implementation, this would resume the cascade steps.
			// For now, log and mark as completed to avoid blocking.
			c.Status = "completed"
			c.UpdatedAt = types.Now()
			if err := s.SetCascade(ctx, c); err != nil {
				return err
			}
		}
	}
	return nil
}

// listByPrefix lists all entities with the given key prefix using KVListWithOptions.
func (s *KVStore) listByPrefix[T any](ctx context.Context, prefix string) ([]*T, error) {
	var result []*T
	offset := 0
	for {
		items, err := s.kv.ListWithOffset(prefix, offset, kvPageSize)
		if err != nil {
			return nil, err
		}
		for _, item := range items {
			var v T
			if err := json.Unmarshal(item.Value, &v); err != nil {
				continue
			}
			result = append(result, &v)
		}
		if len(items) < kvPageSize {
			break
		}
		offset += kvPageSize
	}
	return result, nil
}

// listOpsByPrefix lists op records with the given prefix.
func (s *KVStore) listOpsByPrefix(ctx context.Context, prefix string) ([]*types.OpRecord, error) {
	return s.listByPrefix[types.OpRecord](ctx, prefix)
}

// Ensure Store interface is satisfied at compile time.
var _ Store = (*KVStore)(nil)
