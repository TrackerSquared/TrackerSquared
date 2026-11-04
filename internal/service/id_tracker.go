package service

import "sync"

type RecentIDs struct {
	mu      sync.Mutex
	ids     []string
	maxSize int
}

func NewRecentIDs() *RecentIDs {
	return &RecentIDs{
		maxSize: 20,
		ids:     make([]string, 0, 20),
	}
}

func (r *RecentIDs) AddAndCheck(newID string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()

	for _, id := range r.ids {
		if newID == id {
			return true
		}
	}

	r.ids = append(r.ids, newID)
	if len(r.ids) > r.maxSize {
		r.ids = r.ids[1:]
	}

	return false
}
