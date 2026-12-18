package server

import (
	"context"
	"net/http"
	"sync"

	"github.com/gorilla/mux"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/api"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/service"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
)

// Plugin implements the Mattermost plugin interface.
type Plugin struct {
	mmapi.Plugin

	// configuration
	router *mux.Router

	// services
	channelService   *service.ChannelService
	userService      *service.UserService
	fieldService     *service.FieldService
	badgeService     *service.BadgeService
	ruleService      *service.RuleService
	settingsService  *service.SettingsService
	attributeService *service.AttributeService

	// API client
	api *mmapi.Client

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
	kvStore := store.NewKVStore(p.api)

	// Check schema version
	if err := kvStore.EnsureSchemaVersion(context.Background()); err != nil {
		logging.LogError(p.api, "schema_version_check_failed", map[string]string{"error": err.Error()})
		return err
	}

	// Initialize services
	settingsService := service.NewSettingsService(kvStore, p.api)
	channelService := service.NewChannelService(kvStore, p.api)
	userService := service.NewUserService(kvStore, p.api)
	fieldService := service.NewFieldService(kvStore, p.api)
	badgeService := service.NewBadgeService(kvStore, p.api)
	ruleService := service.NewRuleService(kvStore, p.api)
	attributeService := service.NewAttributeService(kvStore, p.api)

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
		logging.LogWarn(p.api, "cascade_resume_failed", map[string]string{"error": err.Error()})
	}

	// Setup API routes
	router := api.NewRouter(
		channelService,
		userService,
		fieldService,
		badgeService,
		ruleService,
		settingsService,
		attributeService,
		kvStore,
		p.api,
	)
	p.router = router.Route()

	p.activated = true

	logging.LogInfo(p.api, "plugin_activated", map[string]string{"plugin": "cleanup-manager", "version": "1.0.0"})
	return nil
}

// OnDeactivate is called when the plugin is deactivated.
func (p *Plugin) OnDeactivate() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.activated = false
}

// ServeHTTP registers the plugin's HTTP routes.
func (p *Plugin) ServeHTTP(c *mmapi.Context, w http.ResponseWriter, r *http.Request) {
	if p.router != nil {
		p.router.ServeHTTP(w, r)
		return
	}
	http.NotFound(w, r)
}
