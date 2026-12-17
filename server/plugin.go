package server

import (
	"context"
	"net/http"
	"sync"

	"github.com/gorilla/mux"
	"github.com/mattermost/mattermost/server/public/plugin"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/api"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/service"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
)

// Plugin implements the Mattermost plugin interface.
type Plugin struct {
	plugin.MattermostPlugin

	// configuration
	router *mux.Router

	// services
	channelService *service.ChannelService
	userService    *service.UserService
	fieldService   *service.FieldService
	badgeService   *service.BadgeService
	ruleService    *service.RuleService
	settingsService *service.SettingsService
	attributeService *service.AttributeService

	// stores
	kvStore store.Store

	// lifecycle
	activated bool
	mu        sync.Mutex
}

// NewPlugin creates a new Cleanup Manager plugin instance.
func NewPlugin() *Plugin {
	return &Plugin{}
}

// OnActivate is called when the plugin is activated.
func (p *Plugin) OnActivate() error {
	p.mu.Lock()
	defer p.mu.Unlock()

	if p.activated {
		return nil
	}

	// Initialize KV store
	kvStore := store.NewKVStore(p.API)

	// Check schema version
	if err := kvStore.EnsureSchemaVersion(context.Background()); err != nil {
		logging.LogError(p.API, "schema_version_check_failed", "error", err.Error())
		return err
	}

	// Initialize services
	settingsService := service.NewSettingsService(kvStore, p.API)
	channelService := service.NewChannelService(kvStore, p.API)
	userService := service.NewUserService(kvStore, p.API)
	fieldService := service.NewFieldService(kvStore, p.API)
	badgeService := service.NewBadgeService(kvStore, p.API)
	ruleService := service.NewRuleService(kvStore, p.API)
	attributeService := service.NewAttributeService(kvStore, p.API)

	p.kvStore = kvStore
	p.settingsService = settingsService
	p.channelService = channelService
	p.userService = userService
	p.fieldService = fieldService
	p.badgeService = badgeService
	p.ruleService = ruleService
	p.attributeService = attributeService

	// Resume any unfinished cascades
	if err := kvStore.ResumeCascades(context.Background()); err != nil {
		logging.LogWarn(p.API, "cascade_resume_failed", "error", err.Error())
	}

	// Setup API routes
	p.router = api.NewRouter(
		channelService,
		userService,
		fieldService,
		badgeService,
		ruleService,
		settingsService,
		attributeService,
		p.API,
	)

	p.activated = true

	logging.LogInfo(p.API, "plugin_activated", "plugin", "cleanup-manager", "version", "1.0.0")
	return nil
}

// OnDeactivate is called when the plugin is deactivated.
func (p *Plugin) OnDeactivate() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.activated = false
}

// ServeHTTP registers the plugin's HTTP routes.
func (p *Plugin) ServeHTTP(c *plugin.Context, w http.ResponseWriter, r *http.Request) {
	if p.router != nil {
		p.router.ServeHTTP(w, r)
		return
	}
	http.NotFound(w, r)
}

// Ensure the plugin implements required interfaces.
var _ = plugin.MattermostPlugin{}
var _ = &Plugin{}
