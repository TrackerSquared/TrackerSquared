package service

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/qui"
)

type QuiService struct {
	qui     *qui.Qui
	quiRepo domain.QuiRepository
}

func NewQuiService(
	quiRepo domain.QuiRepository,
	qui *qui.Qui,
) *QuiService {
	return &QuiService{
		quiRepo: quiRepo,
		qui:     qui,
	}
}

func (s *QuiService) NewCredentials(url, apiKey string) {
	s.qui.NewCredentials(url, apiKey)
}

func (s *QuiService) GetQui() *qui.Qui {
	return s.qui
}

func (s *QuiService) GetTrackerQui(ctx context.Context, trackerID int64) (*domain.QuiTracker, error) {
	qui, err := s.quiRepo.GetByTrackerID(ctx, trackerID)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return nil, domain.ErrNotConfigured
		}
		return nil, err
	}
	return qui, nil
}

func (s *QuiService) AddTrackerQui(ctx context.Context, trackerID int64, quiTracker domain.QuiTracker) error {
	quiTracker.TrackerSlug = trackerID
	return s.quiRepo.Create(ctx, quiTracker)
}

func (s *QuiService) PutTrackerQui(ctx context.Context, trackerID int64, quiTracker domain.QuiTracker) error {
	quiTracker.TrackerSlug = trackerID
	_, err := s.quiRepo.GetByTrackerID(ctx, trackerID)
	if errors.Is(err, domain.ErrNotFound) {
		return s.quiRepo.Create(ctx, quiTracker)
	} else if err != nil {
		return err
	}
	return s.quiRepo.Update(ctx, quiTracker)
}

func (s *QuiService) RemoveTrackerQui(ctx context.Context, trackerID int64) error {
	return s.quiRepo.Delete(ctx, trackerID)
}

func (s *QuiService) TestCredentials(url, apiKey string) error {
	testQui := qui.NewQui(url, apiKey)
	return testQui.Test(context.Background())
}
