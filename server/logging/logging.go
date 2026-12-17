package logging

import (
	"time"

	"github.com/mattermost/mattermost/server/public/pluginapi"
)

// Fields are the mandatory key-value pairs for every log entry.
type Fields struct {
	Plugin      string `json:"plugin"`
	Action      string `json:"action"`
	CorrelationID string `json:"correlation_id"`
	AdminID     string `json:"admin_id"`
	TargetType  string `json:"target_type"`
	TargetID    string `json:"target_id"`
	TargetName  string `json:"target_name"`
	Source      string `json:"source"`
	Status      string `json:"status"`
	Timestamp   string `json:"timestamp"`
	Error       string `json:"error,omitempty"`
}

// LogInfo logs an info-level event.
func LogInfo(api *pluginapi.Client, action string, extraFields ...map[string]string) {
	fields := buildFields(action, "info", extraFields...)
	api.Log.Info("", fields...)
}

// LogWarn logs a warn-level event.
func LogWarn(api *pluginapi.Client, action string, extraFields ...map[string]string) {
	fields := buildFields(action, "warn", extraFields...)
	api.Log.Warn("", fields...)
}

// LogError logs an error-level event.
func LogError(api *pluginapi.Client, action string, extraFields ...map[string]string) {
	fields := buildFields(action, "error", extraFields...)
	api.Log.Error("", fields...)
}

func buildFields(action, level string, extraFields ...map[string]string) []interface{} {
	fields := []interface{}{
		"plugin", "cleanup-manager",
		"action", action,
		"correlation_id", "",
		"admin_id", "",
		"target_type", "",
		"target_id", "",
		"target_name", "",
		"source", "",
		"status", level,
		"timestamp", time.Now().UTC().Format(time.RFC3339),
	}
	for _, ef := range extraFields {
		for k, v := range ef {
			fields = append(fields, k, v)
		}
	}
	return fields
}

// WithCorrelation returns a Fields map with the given correlation ID set.
func WithCorrelation(correlationID string) map[string]string {
	return map[string]string{"correlation_id": correlationID}
}

// WithAdmin returns a Fields map with the given admin ID set.
func WithAdmin(adminID string) map[string]string {
	return map[string]string{"admin_id": adminID}
}

// WithTarget returns a Fields map with target info.
func WithTarget(targetType, targetID, targetName string) map[string]string {
	return map[string]string{
		"target_type": targetType,
		"target_id":   targetID,
		"target_name": targetName,
	}
}

// WithSource returns a Fields map with the source set.
func WithSource(source string) map[string]string {
	return map[string]string{"source": source}
}

// WithStatus returns a Fields map with the status set.
func WithStatus(status string) map[string]string {
	return map[string]string{"status": status}
}

// WithError returns a Fields map with the error set.
func WithError(err string) map[string]string {
	return map[string]string{"error": err}
}
