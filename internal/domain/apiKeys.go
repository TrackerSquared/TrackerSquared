package domain

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
)

type KeyScope string

func (s KeyScope) Scopes() KeyScopes {
	return map[KeyScope]struct{}{s: {}}
}

const (
	ActionsReadScope        KeyScope = "actions:read"
	ActionsExecuteScope     KeyScope = "actions:execute"
	AutomationReadScope     KeyScope = "automations:read"
	AutomationWriteScope    KeyScope = "automations:write"
	CredentialsReadScope    KeyScope = "credentials:read"
	CredentialsWriteScope   KeyScope = "credentials:write"
	DataReadScope           KeyScope = "data:read"
	DataWriteScope          KeyScope = "data:write"
	DefinitionsReadScope    KeyScope = "definitions:read"
	DefinitionsWriteScope   KeyScope = "definitions:write"
	DefinitionsExecuteScope KeyScope = "definitions:execute"
	EventsReadScope         KeyScope = "events:read"
	GroupsReadScope         KeyScope = "groups:read"
	GroupsWriteScope        KeyScope = "groups:write"
	IngestScope             KeyScope = "ingest:write"
	IntegrationsReadScope   KeyScope = "integrations:read"
	IntegrationsWriteScope  KeyScope = "integrations:write"
	JobsReadScope           KeyScope = "jobs:read"
	JobsWriteScope          KeyScope = "jobs:write"
	NotificationsReadScope  KeyScope = "notifications:read"
	NotificationsWriteScope KeyScope = "notifications:write"
	PathwaysReadScope       KeyScope = "pathways:read"
	SettingsReadScope       KeyScope = "settings:read"
	SettingsWriteScope      KeyScope = "settings:write"
	SourcesReadScope        KeyScope = "sources:read"
	SourcesWriteScope       KeyScope = "sources:write"
	SystemReadScope         KeyScope = "system:read"
	SystemWriteScope        KeyScope = "system:write"
	TargetsReadScope        KeyScope = "targets:read"
	TargetsWriteScope       KeyScope = "targets:write"
	TrackerEventsReadScope  KeyScope = "tracker-events:read"
	TrackerEventsWriteScope KeyScope = "tracker-events:write"
	TrackersReadScope       KeyScope = "trackers:read"
	TrackersWriteScope      KeyScope = "trackers:write"
	UserscriptsReadScope    KeyScope = "userscripts:read"
)

type KeyScopes map[KeyScope]struct{}

func AllScopes() KeyScopes {
	return map[KeyScope]struct{}{
		ActionsReadScope:        {},
		ActionsExecuteScope:     {},
		AutomationReadScope:     {},
		AutomationWriteScope:    {},
		CredentialsReadScope:    {},
		CredentialsWriteScope:   {},
		DataReadScope:           {},
		DataWriteScope:          {},
		DefinitionsReadScope:    {},
		DefinitionsWriteScope:   {},
		DefinitionsExecuteScope: {},
		EventsReadScope:         {},
		GroupsReadScope:         {},
		GroupsWriteScope:        {},
		IngestScope:             {},
		IntegrationsReadScope:   {},
		IntegrationsWriteScope:  {},
		JobsReadScope:           {},
		JobsWriteScope:          {},
		NotificationsReadScope:  {},
		NotificationsWriteScope: {},
		PathwaysReadScope:       {},
		SettingsReadScope:       {},
		SettingsWriteScope:      {},
		SourcesReadScope:        {},
		SourcesWriteScope:       {},
		SystemReadScope:         {},
		SystemWriteScope:        {},
		TargetsReadScope:        {},
		TargetsWriteScope:       {},
		TrackerEventsReadScope:  {},
		TrackerEventsWriteScope: {},
		TrackersReadScope:       {},
		TrackersWriteScope:      {},
		UserscriptsReadScope:    {},
	}
}

func NewKeyScopes(scopes []string) (KeyScopes, error) {
	if len(scopes) == 0 {
		return nil, fmt.Errorf("must specify scope(s): %w", ErrBadRequest)
	}

	allScopes := AllScopes()
	keyScopes := KeyScopes(make(map[KeyScope]struct{}, len(scopes)))
	for _, s := range scopes {
		scope := KeyScope(s)
		if _, ok := allScopes[scope]; !ok {
			return nil, fmt.Errorf("unknown scope %v: %w", scope, ErrBadRequest)
		}
		keyScopes[scope] = struct{}{}
	}
	return keyScopes, nil
}

func (s KeyScopes) String() string {
	keys := make([]string, 0, len(s))
	for k := range s {
		keys = append(keys, string(k))
	}
	slices.Sort(keys)
	return strings.Join(keys, ",")
}

func (s KeyScopes) MarshalJSON() ([]byte, error) {
	keys := make([]string, 0, len(s))
	for k := range s {
		keys = append(keys, string(k))
	}
	slices.Sort(keys)
	return json.Marshal(keys)
}

type APIKeyRepository interface {
	Create(ctx context.Context, key APIKey) (int64, error)
	UpdateUsed(ctx context.Context, hash string) error
	List(ctx context.Context) ([]APIKey, error)
	GetFromHash(ctx context.Context, hash string) (APIKey, error)
	DeleteKey(ctx context.Context, id int64) error
}

type APIKey struct {
	ID          int64      `json:"id"`
	Name        string     `json:"name"`
	Hash        string     `json:"-"`
	Prefix      string     `json:"prefix"`
	Scopes      KeyScopes  `json:"scopes"`
	TrackerSlug *string    `json:"tracker_slug,omitempty"`
	Device      *string    `json:"device,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
	LastUsed    *time.Time `json:"last_used"`
	UsedCount   int        `json:"used_count"`
}
