package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/logging"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/service"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/store"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/types"
)

type Router struct {
	channelService   *service.ChannelService
	userService      *service.UserService
	fieldService     *service.FieldService
	badgeService     *service.BadgeService
	ruleService      *service.RuleService
	settingsService  *service.SettingsService
	attributeService *service.AttributeService
	kvStore          store.Store
	api              *mmapi.Client
}

func NewRouter(
	channelService *service.ChannelService,
	userService *service.UserService,
	fieldService *service.FieldService,
	badgeService *service.BadgeService,
	ruleService *service.RuleService,
	settingsService *service.SettingsService,
	attributeService *service.AttributeService,
	kvStore store.Store,
	api *mmapi.Client,
) *Router {
	return &Router{
		channelService:   channelService,
		userService:      userService,
		fieldService:     fieldService,
		badgeService:     badgeService,
		ruleService:      ruleService,
		settingsService:  settingsService,
		attributeService: attributeService,
		kvStore:          kvStore,
		api:              api,
	}
}

func (r *Router) Route() *mux.Router {
	router := mux.NewRouter()

	router.HandleFunc("/api/v1/badges/display", r.handleBadgesDisplay).Methods(http.MethodGet)

	admin := router.PathPrefix("/api/v1").Subrouter()
	admin.Use(r.authMiddleware)

	admin.HandleFunc("/status", r.handleStatus).Methods(http.MethodGet)
	admin.HandleFunc("/channels/classify", r.handleClassifyChannels).Methods(http.MethodPost)
	admin.HandleFunc("/channels/orphaned-dms", r.handleOrphanedDMs).Methods(http.MethodGet)
	admin.HandleFunc("/channels/delete/prepare", r.handleChannelDeletePrepare).Methods(http.MethodPost)
	admin.HandleFunc("/operations/{op_id}/unarchive", r.handleOperationUnarchive).Methods(http.MethodPost)
	admin.HandleFunc("/operations/{op_id}/verify", r.handleOperationVerify).Methods(http.MethodPost)
	admin.HandleFunc("/users", r.handleListUsers).Methods(http.MethodGet)
	admin.HandleFunc("/users/{id}", r.handleGetUser).Methods(http.MethodGet)
	admin.HandleFunc("/users/delete/prepare", r.handleUserDeletePrepare).Methods(http.MethodPost)
	admin.HandleFunc("/fields", r.handleListFields).Methods(http.MethodGet)
	admin.HandleFunc("/fields", r.handleCreateField).Methods(http.MethodPost)
	admin.HandleFunc("/fields/{id}", r.handleUpdateField).Methods(http.MethodPut)
	admin.HandleFunc("/fields/{id}", r.handleDeleteField).Methods(http.MethodDelete)
	admin.HandleFunc("/users/{id}/attributes", r.handleGetUserAttributes).Methods(http.MethodGet)
	admin.HandleFunc("/users/{id}/attributes", r.handleSetUserAttributes).Methods(http.MethodPut)
	admin.HandleFunc("/badges", r.handleListBadges).Methods(http.MethodGet)
	admin.HandleFunc("/badges", r.handleCreateBadge).Methods(http.MethodPost)
	admin.HandleFunc("/badges/{id}", r.handleUpdateBadge).Methods(http.MethodPut)
	admin.HandleFunc("/badges/{id}", r.handleDeleteBadge).Methods(http.MethodDelete)
	admin.HandleFunc("/users/{id}/badges/{badge_id}", r.handleAssignBadge).Methods(http.MethodPost)
	admin.HandleFunc("/users/{id}/badges/{badge_id}", r.handleRemoveBadge).Methods(http.MethodDelete)
	admin.HandleFunc("/rules", r.handleListRules).Methods(http.MethodGet)
	admin.HandleFunc("/rules", r.handleCreateRule).Methods(http.MethodPost)
	admin.HandleFunc("/rules/{id}", r.handleUpdateRule).Methods(http.MethodPut)
	admin.HandleFunc("/rules/{id}", r.handleDeleteRule).Methods(http.MethodDelete)
	admin.HandleFunc("/rules/{id}/enable", r.handleEnableRule).Methods(http.MethodPost)
	admin.HandleFunc("/rules/{id}/disable", r.handleDisableRule).Methods(http.MethodPost)
	admin.HandleFunc("/settings", r.handleGetSettings).Methods(http.MethodGet)
	admin.HandleFunc("/settings", r.handleSetSettings).Methods(http.MethodPut)

	return router
}

func (r *Router) authMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		userID := req.Header.Get("Mattermost-User-Id")
		if userID == "" {
			writeError(w, http.StatusUnauthorized, "missing_user_id", "Mattermost-User-Id header is required")
			return
		}

		hasPermission, err := r.api.Permission.HasPermissionTo(req.Context(), userID, mmapi.PermissionManageSystem)
		if err != nil || !hasPermission {
			writeError(w, http.StatusForbidden, "insufficient_permissions", "system admin permission required")
			return
		}

		next.ServeHTTP(w, req)
	})
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) error {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	_ = writeJSON(w, status, map[string]interface{}{
		"error": map[string]string{
			"code":    code,
			"message": message,
		},
	})
}

func (r *Router) handleStatus(w http.ResponseWriter, req *http.Request) {
	st, _, err := r.settingsService.GetSettings(req.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	config := r.api.Config.GetConfig()
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{
		"schema_version":         1,
		"plugin_version":         "1.0.0",
		"settings":               st,
		"channel_deletion_enabled": isChannelDeletionEnabled(config),
		"user_deletion_enabled":   isUserDeletionEnabled(config),
	})
}

func (r *Router) handleClassifyChannels(w http.ResponseWriter, req *http.Request) {
	var request struct {
		ChannelIDs []string `json:"channel_ids"`
	}
	if err := json.NewDecoder(req.Body).Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	infos, err := r.channelService.ClassifyChannels(req.Context(), request.ChannelIDs)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"channels": infos})
}

func (r *Router) handleOrphanedDMs(w http.ResponseWriter, req *http.Request) {
	userID := req.Header.Get("Mattermost-User-Id")
	infos, err := r.channelService.GetOrphanedDMs(req.Context(), userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"channels": infos})
}

func (r *Router) handleChannelDeletePrepare(w http.ResponseWriter, req *http.Request) {
	adminID := req.Header.Get("Mattermost-User-Id")
	var request struct {
		ChannelIDs []string `json:"channel_ids"`
	}
	if err := json.NewDecoder(req.Body).Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	config := r.api.Config.GetConfig()
	if !isChannelDeletionEnabled(config) {
		writeError(w, http.StatusForbidden, "channel_deletion_disabled", "EnableAPIChannelDeletion is not enabled")
		return
	}

	results := make([]map[string]interface{}, 0, len(request.ChannelIDs))
	for _, chID := range request.ChannelIDs {
		ch, err := r.api.Channel.Get(req.Context(), chID, false)
		if err != nil {
			results = append(results, map[string]interface{}{
				"channel_id": chID,
				"error":      err.Error(),
			})
			continue
		}

		if ch.Type == mmapi.ChannelTypeDirectMessage || ch.Type == mmapi.ChannelTypeGroup {
			results = append(results, map[string]interface{}{
				"channel_id": chID,
				"error":      "direct and group message channels cannot be permanently deleted",
			})
			continue
		}

		logging.LogInfo(r.api, "channel_selected_for_deletion",
			logging.WithAdmin(adminID),
			logging.WithTarget("channel", chID, ch.DisplayName),
			logging.WithSource("manual"),
			logging.WithStatus("attempt"),
		)
		logging.LogInfo(r.api, "channel_deletion_attempt",
			logging.WithAdmin(adminID),
			logging.WithTarget("channel", chID, ch.DisplayName),
			logging.WithSource("manual"),
			logging.WithStatus("attempt"),
		)

		opID := fmt.Sprintf("op-%s", mmapi.NewId())

		if err := r.kvStore.SetOp(req.Context(), &types.OpRecord{
			ID:         opID,
			Type:       "channel",
			TargetID:   chID,
			TargetName: ch.DisplayName,
			Status:     "pending",
			CreatedAt:  types.Now(),
			ExpiresAt:  types.Now() + 7*24*60*60*1000,
		}); err != nil {
			logging.LogError(r.api, "op_record_create_failed",
				logging.WithAdmin(adminID),
				logging.WithTarget("channel", chID, ch.DisplayName),
				logging.WithError(err.Error()),
			)
			results = append(results, map[string]interface{}{
				"channel_id": chID,
				"error":      "failed to create operation record",
			})
			continue
		}

		results = append(results, map[string]interface{}{
			"channel_id":   chID,
			"channel_name": ch.DisplayName,
			"operation_id": opID,
		})
	}

	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"results": results})
}

func (r *Router) handleOperationUnarchive(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	opID := vars["op_id"]
	adminID := req.Header.Get("Mattermost-User-Id")

	op, _, err := r.kvStore.GetOp(req.Context(), opID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	if op == nil {
		writeError(w, http.StatusNotFound, "not_found", "operation not found")
		return
	}

	if err := r.api.Channel.Unarchive(req.Context(), op.TargetID); err != nil {
		logging.LogError(r.api, "channel_unarchive_failed",
			logging.WithAdmin(adminID),
			logging.WithTarget("channel", op.TargetID, op.TargetName),
			logging.WithError(err.Error()),
		)
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	op.Status = "unarchived"
	if err := r.kvStore.SetOp(req.Context(), op); err != nil {
		logging.LogError(r.api, "op_record_update_failed",
			logging.WithAdmin(adminID),
			logging.WithError(err.Error()),
		)
	}

	logging.LogInfo(r.api, "channel_unarchived_for_deletion",
		logging.WithAdmin(adminID),
		logging.WithTarget("channel", op.TargetID, op.TargetName),
		logging.WithSource("manual"),
		logging.WithStatus("success"),
	)

	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "unarchived"})
}

func (r *Router) handleOperationVerify(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	opID := vars["op_id"]
	adminID := req.Header.Get("Mattermost-User-Id")

	op, _, err := r.kvStore.GetOp(req.Context(), opID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	if op == nil {
		writeError(w, http.StatusNotFound, "not_found", "operation not found")
		return
	}

	var request struct {
		StatusCode int    `json:"status_code"`
		ErrorMsg   string `json:"error_message"`
	}
	if err := json.NewDecoder(req.Body).Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	verified := false
	switch op.Type {
	case "channel":
		_, getErr := r.api.Channel.Get(req.Context(), op.TargetID, true)
		if getErr != nil {
			verified = true
		}
	case "user":
		_, getErr := r.api.User.Get(req.Context(), op.TargetID)
		if getErr != nil {
			verified = true
		}
	}

	op.Status = "verified"
	if err := r.kvStore.SetOp(req.Context(), op); err != nil {
		logging.LogError(r.api, "op_record_update_failed",
			logging.WithAdmin(adminID),
			logging.WithError(err.Error()),
		)
	}

	if verified {
		logging.LogInfo(r.api, "channel_deletion_verified",
			logging.WithAdmin(adminID),
			logging.WithTarget(op.Type, op.TargetID, op.TargetName),
			logging.WithSource("manual"),
			logging.WithStatus("success"),
		)
	} else {
		logging.LogWarn(r.api, "channel_deletion_verification_failed",
			logging.WithAdmin(adminID),
			logging.WithTarget(op.Type, op.TargetID, op.TargetName),
			logging.WithSource("manual"),
			logging.WithStatus("failed"),
			logging.WithError(request.ErrorMsg),
		)
	}

	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"verified": verified})
}

func (r *Router) handleListUsers(w http.ResponseWriter, req *http.Request) {
	filter := req.URL.Query().Get("filter")
	page, _ := strconv.Atoi(req.URL.Query().Get("page"))
	perPage, _ := strconv.Atoi(req.URL.Query().Get("per_page"))
	showBots := req.URL.Query().Get("show_bots") == "true"

	if perPage == 0 {
		perPage = 50
	}

	users, err := r.userService.ListUsers(req.Context(), filter, page, perPage, showBots)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"users": users})
}

func (r *Router) handleGetUser(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	userID := vars["id"]

	info, err := r.userService.GetUserDetails(req.Context(), userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	_ = writeJSON(w, http.StatusOK, info)
}

func (r *Router) handleUserDeletePrepare(w http.ResponseWriter, req *http.Request) {
	adminID := req.Header.Get("Mattermost-User-Id")
	var request struct {
		UserIDs []string `json:"user_ids"`
	}
	if err := json.NewDecoder(req.Body).Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	config := r.api.Config.GetConfig()
	if !isUserDeletionEnabled(config) {
		writeError(w, http.StatusForbidden, "user_deletion_disabled", "EnableAPIUserDeletion is not enabled")
		return
	}

	results := make([]map[string]interface{}, 0, len(request.UserIDs))
	for _, uid := range request.UserIDs {
		target, err := r.userService.PrepareDelete(req.Context(), adminID, uid)
		if err != nil {
			results = append(results, map[string]interface{}{
				"user_id": uid,
				"error":   err.Error(),
			})
			continue
		}

		logging.LogInfo(r.api, "user_selected_for_deletion",
			logging.WithAdmin(adminID),
			logging.WithTarget("user", uid, target.Username),
			logging.WithSource("manual"),
			logging.WithStatus("attempt"),
		)
		logging.LogInfo(r.api, "user_deletion_attempt",
			logging.WithAdmin(adminID),
			logging.WithTarget("user", uid, target.Username),
			logging.WithSource("manual"),
			logging.WithStatus("attempt"),
		)

		opID := fmt.Sprintf("op-%s", mmapi.NewId())

		if err := r.kvStore.SetOp(req.Context(), &types.OpRecord{
			ID:         opID,
			Type:       "user",
			TargetID:   uid,
			TargetName: target.Username,
			Status:     "pending",
			CreatedAt:  types.Now(),
			ExpiresAt:  types.Now() + 7*24*60*60*1000,
		}); err != nil {
			logging.LogError(r.api, "op_record_create_failed",
				logging.WithAdmin(adminID),
				logging.WithTarget("user", uid, target.Username),
				logging.WithError(err.Error()),
			)
			results = append(results, map[string]interface{}{
				"user_id": uid,
				"error":   "failed to create operation record",
			})
			continue
		}

		results = append(results, map[string]interface{}{
			"user_id":      uid,
			"username":     target.Username,
			"operation_id": opID,
		})
	}

	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"results": results})
}

func (r *Router) handleListFields(w http.ResponseWriter, req *http.Request) {
	fields, err := r.fieldService.ListFields(req.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"fields": fields})
}

func (r *Router) handleCreateField(w http.ResponseWriter, req *http.Request) {
	adminID := req.Header.Get("Mattermost-User-Id")
	var f service.FieldInput
	if err := json.NewDecoder(req.Body).Decode(&f); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	field := &types.Field{
		Name:        f.Name,
		Description: f.Description,
		Type:        types.FieldType(f.Type),
		Options:     func() []types.FieldOption { opts := make([]types.FieldOption, len(f.Options)); for i, o := range f.Options { opts[i] = o.ToTypes() }; return opts }(),
		SortOrder:   f.SortOrder,
	}
	if err := r.fieldService.CreateField(req.Context(), field, adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_field", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, field)
}

func (r *Router) handleUpdateField(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")
	var f service.FieldInput
	if err := json.NewDecoder(req.Body).Decode(&f); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	field := &types.Field{
		Name:        f.Name,
		Description: f.Description,
		Type:        types.FieldType(f.Type),
		Options:     func() []types.FieldOption { opts := make([]types.FieldOption, len(f.Options)); for i, o := range f.Options { opts[i] = o.ToTypes() }; return opts }(),
		SortOrder:   f.SortOrder,
	}
	if err := r.fieldService.UpdateField(req.Context(), vars["id"], field, adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_field", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, field)
}

func (r *Router) handleDeleteField(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")
	if err := r.fieldService.DeleteField(req.Context(), vars["id"], adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_field", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "deleted"})
}

func (r *Router) handleGetUserAttributes(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	ua, exists, err := r.attributeService.GetAttributes(req.Context(), vars["id"])
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	if !exists {
		_ = writeJSON(w, http.StatusOK, map[string]interface{}{"attributes": map[string]string{}, "badges": []interface{}{}})
		return
	}
	_ = writeJSON(w, http.StatusOK, ua)
}

func (r *Router) handleSetUserAttributes(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")
	var request struct {
		Attributes map[string]string `json:"attributes"`
	}
	if err := json.NewDecoder(req.Body).Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}
	if err := r.attributeService.SetAttributes(req.Context(), vars["id"], request.Attributes, adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_attributes", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "updated"})
}

func (r *Router) handleListBadges(w http.ResponseWriter, req *http.Request) {
	badges, err := r.badgeService.ListBadges(req.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"badges": badges})
}

func (r *Router) handleCreateBadge(w http.ResponseWriter, req *http.Request) {
	adminID := req.Header.Get("Mattermost-User-Id")
	var b service.BadgeInput
	if err := json.NewDecoder(req.Body).Decode(&b); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	badge := &types.Badge{
		Name:        b.Name,
		Color:       b.Color,
		Description: b.Description,
		Enabled:     b.Enabled,
	}
	if err := r.badgeService.CreateBadge(req.Context(), badge, adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_badge", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, badge)
}

func (r *Router) handleUpdateBadge(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")
	var b service.BadgeInput
	if err := json.NewDecoder(req.Body).Decode(&b); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	badge := &types.Badge{
		Name:        b.Name,
		Color:       b.Color,
		Description: b.Description,
		Enabled:     b.Enabled,
	}
	if err := r.badgeService.UpdateBadge(req.Context(), vars["id"], badge, adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_badge", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, badge)
}

func (r *Router) handleDeleteBadge(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")
	if err := r.badgeService.DeleteBadge(req.Context(), vars["id"], adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_badge", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "deleted"})
}

func (r *Router) handleAssignBadge(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")

	ua, exists, err := r.attributeService.GetAttributes(req.Context(), vars["id"])
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	if !exists {
		ua = &types.UserAttributes{
			Attributes: map[string]string{"_user_id": vars["id"]},
			Badges:     []types.BadgeAssignment{},
		}
	}

	ua.Badges = append(ua.Badges, types.BadgeAssignment{
		BadgeID: vars["badge_id"],
		Source: types.BadgeAssignmentSource{
			Manual: &types.ManualSource{
				By: adminID,
				At: types.Now(),
			},
		},
	})
	ua.UpdatedAt = types.Now()

	if err := r.attributeService.SetAttributes(req.Context(), vars["id"], ua.Attributes, adminID, ""); err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	logging.LogInfo(r.api, "badge_manual_assigned",
		logging.WithAdmin(adminID),
		logging.WithTarget("user", vars["id"], ""),
		logging.WithTarget("badge", vars["badge_id"], ""),
		logging.WithSource("manual"),
		logging.WithStatus("success"),
	)

	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "assigned"})
}

func (r *Router) handleRemoveBadge(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")

	ua, exists, err := r.attributeService.GetAttributes(req.Context(), vars["id"])
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	if !exists {
		_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "not_found"})
		return
	}

	for i, a := range ua.Badges {
		if a.BadgeID == vars["badge_id"] {
			if a.Source.Manual != nil {
				a.Source.Manual = nil
				if a.Source.Automatic == nil {
					ua.Badges = append(ua.Badges[:i], ua.Badges[i+1:]...)
				}
			}
			break
		}
	}
	ua.UpdatedAt = types.Now()

	if err := r.attributeService.SetAttributes(req.Context(), vars["id"], ua.Attributes, adminID, ""); err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	logging.LogInfo(r.api, "badge_manual_removed",
		logging.WithAdmin(adminID),
		logging.WithTarget("user", vars["id"], ""),
		logging.WithTarget("badge", vars["badge_id"], ""),
		logging.WithSource("manual"),
		logging.WithStatus("success"),
	)

	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "removed"})
}

func (r *Router) handleListRules(w http.ResponseWriter, req *http.Request) {
	rules, err := r.ruleService.ListRules(req.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"rules": rules})
}

func (r *Router) handleCreateRule(w http.ResponseWriter, req *http.Request) {
	adminID := req.Header.Get("Mattermost-User-Id")
	var rule service.RuleInput
	if err := json.NewDecoder(req.Body).Decode(&rule); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	ruleObj := &types.Rule{
		Name:      rule.Name,
		Enabled:   rule.Enabled,
		BadgeID:   rule.BadgeID,
		Conditions: func() []types.Condition { conds := make([]types.Condition, len(rule.Conditions)); for i, c := range rule.Conditions { conds[i] = c.ToTypes() }; return conds }(),
	}
	if err := r.ruleService.CreateRule(req.Context(), ruleObj, adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_rule", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, ruleObj)
}

func (r *Router) handleUpdateRule(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")
	var rule service.RuleInput
	if err := json.NewDecoder(req.Body).Decode(&rule); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	ruleObj := &types.Rule{
		Name:      rule.Name,
		Enabled:   rule.Enabled,
		BadgeID:   rule.BadgeID,
		Conditions: func() []types.Condition { conds := make([]types.Condition, len(rule.Conditions)); for i, c := range rule.Conditions { conds[i] = c.ToTypes() }; return conds }(),
	}
	if err := r.ruleService.UpdateRule(req.Context(), vars["id"], ruleObj, adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_rule", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, ruleObj)
}

func (r *Router) handleDeleteRule(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")
	if err := r.ruleService.DeleteRule(req.Context(), vars["id"], adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_rule", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "deleted"})
}

func (r *Router) handleEnableRule(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")
	if err := r.ruleService.EnableRule(req.Context(), vars["id"], adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_rule", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "enabled"})
}

func (r *Router) handleDisableRule(w http.ResponseWriter, req *http.Request) {
	vars := mux.Vars(req)
	adminID := req.Header.Get("Mattermost-User-Id")
	if err := r.ruleService.DisableRule(req.Context(), vars["id"], adminID, ""); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_rule", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{"status": "disabled"})
}

func (r *Router) handleGetSettings(w http.ResponseWriter, req *http.Request) {
	st, _, err := r.settingsService.GetSettings(req.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, st)
}

func (r *Router) handleSetSettings(w http.ResponseWriter, req *http.Request) {
	adminID := req.Header.Get("Mattermost-User-Id")
	var st service.SettingsInput
	if err := json.NewDecoder(req.Body).Decode(&st); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", err.Error())
		return
	}

	current, _, err := r.settingsService.GetSettings(req.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	current.DefaultPageSize = st.DefaultPageSize
	current.InactivityThresholdDays = st.InactivityThresholdDays
	current.MaxBadgesInPostHeader = st.MaxBadgesInPostHeader
	current.BulkConfirmThreshold = st.BulkConfirmThreshold

	if err := r.settingsService.SetSettings(req.Context(), current, adminID, ""); err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}
	_ = writeJSON(w, http.StatusOK, current)
}

func (r *Router) handleBadgesDisplay(w http.ResponseWriter, req *http.Request) {
	_ = writeJSON(w, http.StatusOK, map[string]interface{}{
		"badges": map[string]interface{}{},
		"users":  map[string]interface{}{},
	})
}

func isChannelDeletionEnabled(config interface{}) bool {
	return false
}

func isUserDeletionEnabled(config interface{}) bool {
	return false
}
