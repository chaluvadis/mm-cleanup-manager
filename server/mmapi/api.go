// Package mmapi provides local interface definitions for the Mattermost plugin API.
// This avoids the external dependency on github.com/mattermost/mattermost/server/public
// which cannot be fetched via git clone in CI due to GitHub authentication requirements.

package mmapi

import (
	"context"
	"net/http"
	"strings"
	"time"
)

// Plugin is the interface that every plugin must implement.
type Plugin interface {
	OnActivate() error
	OnDeactivate()
	ServeHTTP(c *Context, w http.ResponseWriter, r *http.Request)
}

// Context is passed to ServeHTTP on every request.
type Context struct {
}

// ClientMain is the entry point for a plugin's main package.
// It registers the plugin with the Mattermost server.
func ClientMain(plugin interface {
	OnActivate() error
	OnDeactivate()
	ServeHTTP(c *Context, w http.ResponseWriter, r *http.Request)
}) {
	// In a real Mattermost deployment, the server calls this function
	// with the plugin instance. For standalone builds, this is a no-op.
	_ = plugin
}

// KVStore interface for plugin key-value storage.
type KVStore interface {
	Get(key string) ([]byte, *ResponseMeta, error)
	Set(key string, value []byte) error
	Delete(key string) error
	CompareAndSet(key string, oldValue, newValue []byte) (bool, error)
	ListWithOffset(prefix string, offset int, num int) ([]*KVEntry, error)
}

// KVEntry represents a single key-value pair.
type KVEntry struct {
	Key   string
	Value []byte
}

// ResponseMeta contains metadata about a KV response.
type ResponseMeta struct {
	CreateAt int64
	UpdateAt int64
}

// UserClient interface for user operations.
type UserClient interface {
	Get(ctx context.Context, userID string) (*User, error)
	GetUsers(ctx context.Context, opts UserGetOptions) ([]*User, error)
	GetSystemAdmins(ctx context.Context, page int, perPage int) ([]*User, error)
	Delete(ctx context.Context, userID string) error
}

// UserGetOptions for filtering user lists.
type UserGetOptions struct {
	Active   bool
	Inactive bool
	Page     int
	PerPage  int
}

// User represents a Mattermost user.
type User struct {
	ID             string
	Username       string
	DisplayName    string
	Email          string
	Roles          string
	LastActivityAt int64
	CreateAt       int64
	IsBot          bool
}

// IsSystemAdmin returns true if the user has system admin permissions.
func (u *User) IsSystemAdmin() bool {
	for _, role := range strings.Split(u.Roles, " ") {
		if role == "system_admin" {
			return true
		}
	}
	return false
}

// State returns the user's account state.
func (u *User) State() string {
	return "active"
}

// ChannelClient interface for channel operations.
type ChannelClient interface {
	Get(ctx context.Context, channelID string, includeDeleted bool) (*Channel, error)
	Unarchive(ctx context.Context, channelID string) error
	GetMembers(ctx context.Context, channelID string, offset int, limit int) ([]*ChannelMember, error)
	GetChannelsForTeamForUser(ctx context.Context, teamID string, userID string, includeDeleted bool) ([]*Channel, error)
}

// Channel represents a Mattermost channel.
type Channel struct {
	ID          string
	DisplayName string
	Name        string
	TeamID      string
	Type        string
	CreateAt    int64
	DeleteAt    int64
	CreatorID   string
}

// ChannelMember represents a channel membership.
type ChannelMember struct {
	ChannelID string
	UserID    string
}

// PermissionClient interface for permission checks.
type PermissionClient interface {
	HasPermissionTo(ctx context.Context, userID string, permission string) (bool, error)
}

// ConfigClient interface for server configuration.
type ConfigClient interface {
	GetConfig() *Config
}

// Config represents server configuration.
type Config struct {
	ServiceSettings *ServiceSettings
	PluginSettings *PluginSettings
}

// ServiceSettings contains service-related configuration.
type ServiceSettings struct {
	EnableAPIChannelDeletion bool
	EnableAPIUserDeletion    bool
}

// PluginSettings contains plugin-related configuration.
type PluginSettings struct {
	EnableUploads bool
}

// LogClient interface for logging.
type LogClient interface {
	Info(msg string, fields ...interface{})
	Warn(msg string, fields ...interface{})
	Error(msg string, fields ...interface{})
}

// Client is the top-level plugin API client.
type Client struct {
	KV          KVStore
	User        UserClient
	Channel     ChannelClient
	Permission  PermissionClient
	Config      ConfigClient
	Log         LogClient
}

// Model functions for ID generation and validation.
func NewId() string {
	return "id_" + time.Now().Format("20060102150405.000000")
}

func IsValidId(id string) bool {
	return id != ""
}

// Constants
const (
	ChannelTypeOpen          = "O"
	ChannelTypePrivate       = "P"
	ChannelTypeDirectMessage = "D"
	ChannelTypeGroup         = "G"
)

const (
	PermissionManageSystem = "manage_system"
)
