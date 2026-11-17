package domain

import (
	"context"
	"time"
)

type KeyScope string

const (
	FullScope   KeyScope = "full"
	IngestScope KeyScope = "ingest"
)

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
	Scope       KeyScope   `json:"scope"`
	TrackerSlug *string    `json:"tracker_slug,omitempty"`
	Device      *string    `json:"device,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
	LastUsed    *time.Time `json:"last_used"`
	UsedCount   int        `json:"used_count"`
}
