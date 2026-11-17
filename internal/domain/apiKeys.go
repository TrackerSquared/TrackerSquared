package domain

import (
	"context"
	"slices"
	"strings"
	"time"
)

type KeyScope string

func (s KeyScope) Scopes() KeyScopes {
	return map[KeyScope]struct{}{s: {}}
}

const (
	IngestScope KeyScope = "ingest:write"
	OtherScope  KeyScope = "other"
)

type KeyScopes map[KeyScope]struct{}

func NewKeyScopes(scopes []string) KeyScopes {
	keyScopes := KeyScopes(make(map[KeyScope]struct{}, len(scopes)))
	for _, s := range scopes {
		keyScopes[KeyScope(s)] = struct{}{}
	}
	return keyScopes
}

func (s *KeyScopes) String() string {
	if s == nil {
		return ""
	}
	keys := make([]string, 0, len(*s))
	for k := range *s {
		keys = append(keys, string(k))
	}
	slices.Sort(keys)
	return strings.Join(keys, ",")
}

func AllScopes() KeyScopes {
	return map[KeyScope]struct{}{
		IngestScope: {},
		OtherScope:  {},
	}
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
	TrackerID   *int64     `json:"trakcer_id,omitempty"`
	Name        string     `json:"name"`
	Hash        string     `json:"hash"`
	Prefix      string     `json:"prefix"`
	Scopes      KeyScopes  `json:"scopes"`
	TrackerSlug *string    `json:"tracker_slug,omitempty"`
	Device      *string    `json:"device,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
	LastUsed    *time.Time `json:"last_used"`
	UsedCount   int        `json:"used_count"`
}
