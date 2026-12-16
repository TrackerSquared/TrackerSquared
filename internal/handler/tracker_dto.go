package handler

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"time"
)

type CreateTrackerRequest struct {
	Name     string      `json:"name"`
	URL      string      `json:"url"`
	Slug     string      `json:"slug"`
	JoinDate *time.Time  `json:"join_date"`
	IsActive bool        `json:"is_active"`
	Join     domain.Join `json:"join"`
}

func (req *CreateTrackerRequest) toTracker() *domain.Tracker {
	return &domain.Tracker{
		Name:     req.Name,
		URL:      req.URL,
		Slug:     req.Slug,
		JoinDate: req.JoinDate,
		IsActive: req.IsActive,
		Join:     req.Join,
	}
}

type UpdateTrackerRequest struct {
	Name     *string      `json:"name"`
	URL      *string      `json:"url"`
	JoinDate *time.Time   `json:"join_date"`
	IsActive *bool        `json:"is_active"`
	Join     *domain.Join `json:"join"`
}

func (req *UpdateTrackerRequest) applyTo(tracker *domain.Tracker) {
	if req.Name != nil {
		tracker.Name = *req.Name
	}
	if req.URL != nil {
		tracker.URL = *req.URL
	}
	if req.JoinDate != nil {
		tracker.JoinDate = req.JoinDate
	}
	if req.IsActive != nil {
		tracker.IsActive = *req.IsActive
	}
	if req.Join != nil {
		tracker.Join = *req.Join
	}
}
