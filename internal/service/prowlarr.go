package service

import (
	"context"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/prowlarr"
	"strconv"
)

type ProwlarrService struct {
	prowlarr     *prowlarr.Prowlarr
	prowlarrRepo domain.ProwlarrRepository
}

func NewProwlarrService(
	prowlarrRepo domain.ProwlarrRepository,
	prowlarr *prowlarr.Prowlarr,
) *ProwlarrService {
	return &ProwlarrService{
		prowlarrRepo: prowlarrRepo,
		prowlarr:     prowlarr,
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
		{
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
		}
	case domain.SetSyncProfile:
		{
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
		}
	case domain.SetTrackerActive:
		{
			trackerID, err := strconv.ParseInt(action.Payload["tracker_id"], 10, 64)
			if err != nil {
				return err
			}
			indexers, err := s.GetTrackerIndexers(ctx, trackerID)
			if err != nil {
				return err
			}
			if len(indexers.ProwlarrIDs) < 1 {
				return fmt.Errorf("tracker has no linked prowlarr indexers")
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
		}
	default:
		{
			return fmt.Errorf("target unknown for prowlarr")
		}
	}
}

func (s *ProwlarrService) Validate(ctx context.Context, action *domain.Action) error {
	if action.Type != domain.ProwlarrAction {
		return domain.ErrBadAction
	}
	switch action.Target {
	case domain.SetIndexerActive:
		_, ok := action.Payload["tracker_prowlarr_id"]
		_, ok2 := action.Payload["set_active"]
		if !ok || !ok2 {
			return domain.ErrBadAction
		}
	case domain.SetSyncProfile:
		_, ok := action.Payload["tracker_prowlarr_id"]
		_, ok2 := action.Payload["sync_profile_id"]
		if !ok || !ok2 {
			return domain.ErrBadAction
		}
	case domain.SetTrackerActive:
		_, ok := action.Payload["tracker_prowlarr_id"]
		_, ok2 := action.Payload["set_active"]
		if !ok || !ok2 {
			return domain.ErrBadAction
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

func (s *ProwlarrService) GetTrackerIndexers(ctx context.Context, trackerID int64) (*domain.TrackerProwlarrIds, error) {
	pIDs, err := s.prowlarrRepo.GetByTrackerID(ctx, trackerID)
	if err != nil {
		return nil, err
	}
	return pIDs, nil
}

func (s *ProwlarrService) AddTracker(ctx context.Context, trackerID int64, prowlarrIDs []int64) error {
	return s.prowlarrRepo.Create(ctx, &domain.TrackerProwlarrIds{
		TrackerID:   trackerID,
		ProwlarrIDs: prowlarrIDs,
	})
}

func (s *ProwlarrService) PutTracker(ctx context.Context, trackerID int64, prowlarrIds []int64) error {
	err := s.RemoveTracker(ctx, trackerID)
	if err != nil {
		return err
	}

	return s.AddTracker(ctx, trackerID, prowlarrIds)

}

func (s *ProwlarrService) RemoveTracker(ctx context.Context, trackerID int64) error {
	return s.prowlarrRepo.Delete(ctx, trackerID)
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

func (s *ProwlarrService) FetchIndexersFromTrackerID(ctx context.Context, indexerIDs []int64) ([]*domain.Indexer, error) {
	return s.prowlarr.GetIndexersFromTrackerID(ctx, indexerIDs)
}
