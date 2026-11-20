package service

import (
	"context"
	"errors"
	"fmt"
	"strconv"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/prowlarr"
)

type ProwlarrService struct {
	prowlarr      *prowlarr.Prowlarr
	prowlarrRepo  domain.ProwlarrRepository
	trackerFinder domain.TrackerFinder
}

func NewProwlarrService(
	prowlarrRepo domain.ProwlarrRepository,
	prowlarr *prowlarr.Prowlarr,
	trackerFinder domain.TrackerFinder,
) *ProwlarrService {
	return &ProwlarrService{
		prowlarrRepo:  prowlarrRepo,
		prowlarr:      prowlarr,
		trackerFinder: trackerFinder,
	}
}

func (s *ProwlarrService) NewCredentials(url, apiKey string) {
	s.prowlarr.NewCredentials(url, apiKey)
}

func (s *ProwlarrService) GetActionType() domain.ActionType {
	return domain.ProwlarrAction
}

func (s *ProwlarrService) Execute(ctx context.Context, action *domain.Action) error {
	if action.Type != domain.ProwlarrAction {
		return fmt.Errorf("incorrect automation passed")
	}

	switch action.Target {
	case domain.SetIndexerActive:
		trackerProwlarrIDStr := action.Payload["tracker_prowlarr_id"]
		trackerProwlarrID, err := strconv.ParseInt(trackerProwlarrIDStr, 10, 64)
		if err != nil {
			return err
		}
		isActive, err := strconv.ParseBool(action.Payload["set_active"])
		if err != nil {
			return err
		}
		reqBody := prowlarr.BulkRequestBody{
			IDs:    []int64{trackerProwlarrID},
			Enable: &isActive,
		}

		return s.prowlarr.SendBulkRequest(ctx, reqBody)
	case domain.SetSyncProfile:
		trackerProwlarrIDStr := action.Payload["tracker_prowlarr_id"]
		trackerProwlarrID, err := strconv.ParseInt(trackerProwlarrIDStr, 10, 64)
		if err != nil {
			return err
		}
		syncProfileIDStr := action.Payload["sync_profile_id"]
		syncProfileID, err := strconv.ParseInt(syncProfileIDStr, 10, 64)
		if err != nil {
			return err
		}
		reqBody := prowlarr.BulkRequestBody{
			IDs:          []int64{trackerProwlarrID},
			AppProfileID: &syncProfileID,
		}

		return s.prowlarr.SendBulkRequest(ctx, reqBody)
	case domain.SetTrackerActive:
		slug, ok := action.Payload["tracker_slug"]
		if !ok {
			return fmt.Errorf("missing tracker slug: %w", domain.ErrBadAction)
		}
		_, err := s.trackerFinder.GetTracker(ctx, slug)
		if err != nil {
			return err
		}
		indexers, err := s.GetTrackerIndexers(ctx, slug)
		if err != nil {
			return err
		}
		if len(indexers.ProwlarrIDs) < 1 {
			return fmt.Errorf("tracker has no linked prowlarr indexers: %w", domain.ErrBadRequest)
		}
		isActive, err := strconv.ParseBool(action.Payload["set_active"])
		if err != nil {
			return err
		}
		reqBody := prowlarr.BulkRequestBody{
			IDs:    indexers.ProwlarrIDs,
			Enable: &isActive,
		}
		return s.prowlarr.SendBulkRequest(ctx, reqBody)
	default:
		return fmt.Errorf("target unknown for prowlarr")
	}
}

func (s *ProwlarrService) Validate(ctx context.Context, action *domain.Action) error {
	if action.Type != domain.ProwlarrAction {
		return domain.ErrBadAction
	}
	switch action.Target {
	case domain.SetIndexerActive:
		active, ok := action.Payload["set_active"]
		if !ok {
			return fmt.Errorf("missing field: %w", domain.ErrBadAction)
		}
		if _, err := strconv.ParseBool(active); err != nil {
			return fmt.Errorf("incorrect active value: %w", domain.ErrBadAction)
		}
	case domain.SetSyncProfile:
		_, ok := action.Payload["tracker_prowlarr_id"]
		_, ok2 := action.Payload["sync_profile_id"]
		if !ok || !ok2 {
			return fmt.Errorf("missing field: %w", domain.ErrBadAction)
		}
	case domain.SetTrackerActive:
		active, ok := action.Payload["set_active"]
		if !ok {
			return fmt.Errorf("missing field: %w", domain.ErrBadAction)
		}
		if _, err := strconv.ParseBool(active); err != nil {
			return fmt.Errorf("incorrect active value: %w", domain.ErrBadAction)
		}
	default:
		return domain.ErrBadAction
	}
	return nil
}

func (s *ProwlarrService) GetTrackersIDs(ctx context.Context) ([]*domain.TrackerProwlarrIds, error) {
	pIDs, err := s.prowlarrRepo.Get(ctx)
	if err != nil {
		return nil, err
	}
	trackerProwlarrIDs := []*domain.TrackerProwlarrIds{}
	for _, pID := range pIDs {
		trackerProwlarrIDs = append(trackerProwlarrIDs, pID)
	}
	return trackerProwlarrIDs, nil
}

func (s *ProwlarrService) GetTrackerIndexers(ctx context.Context, trackerSlug string) (*domain.TrackerProwlarrIds, error) {
	pIDs, err := s.prowlarrRepo.GetByTrackerSlug(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}
	return pIDs, nil
}

func (s *ProwlarrService) AddTracker(ctx context.Context, trackerSlug string, prowlarrIDs []int64) error {
	return s.prowlarrRepo.Create(ctx, &domain.TrackerProwlarrIds{
		TrackerSlug: trackerSlug,
		ProwlarrIDs: prowlarrIDs,
	})
}

func (s *ProwlarrService) PutTracker(ctx context.Context, trackerSlug string, prowlarrIds []int64) error {
	err := s.RemoveTracker(ctx, trackerSlug)
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return err
	}

	return s.AddTracker(ctx, trackerSlug, prowlarrIds)

}

func (s *ProwlarrService) RemoveTracker(ctx context.Context, trackerSlug string) error {
	return s.prowlarrRepo.Delete(ctx, trackerSlug)
}

func (s *ProwlarrService) FetchTrackersWithCredentials(ctx context.Context) ([]*domain.Tracker, []*domain.Credentials, error) {
	return s.prowlarr.GetTrackers(ctx)
}

func (s *ProwlarrService) FetchSyncProfiles(ctx context.Context) ([]domain.SyncProfile, error) {
	return s.prowlarr.GetSyncProfiles(ctx)
}

func (s *ProwlarrService) FetchIndexers(ctx context.Context) ([]domain.Indexer, error) {
	return s.prowlarr.GetIndexers(ctx)
}

func (s *ProwlarrService) FetchIndexersFromTrackerID(ctx context.Context, indexerIDs []int64) (domain.IndexerWithFailedIDs, error) {
	return s.prowlarr.GetIndexersFromTrackerID(ctx, indexerIDs)
}
