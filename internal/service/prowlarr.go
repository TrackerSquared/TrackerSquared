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
	prowlarr        *prowlarr.Prowlarr
	prowlarrRepo    domain.ProwlarrRepository
	trackerFinder   domain.TrackerFinder
	trackerRegistry domain.DefinitionRegistry
	transactor      domain.Transactor
}

func NewProwlarrService(
	prowlarrRepo domain.ProwlarrRepository,
	prowlarr *prowlarr.Prowlarr,
	trackerFinder domain.TrackerFinder,
	trackerRegistry domain.DefinitionRegistry,
	transactor domain.Transactor,
) *ProwlarrService {
	return &ProwlarrService{
		prowlarrRepo:    prowlarrRepo,
		prowlarr:        prowlarr,
		trackerFinder:   trackerFinder,
		trackerRegistry: trackerRegistry,
		transactor:      transactor,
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
		indexerIDs, err := parseIndexerIDs(action.Payload)
		if err != nil {
			return err
		}
		isActive, err := strconv.ParseBool(action.Payload["set_active"])
		if err != nil {
			return err
		}
		reqBody := prowlarr.BulkRequestBody{
			IDs:    indexerIDs,
			Enable: &isActive,
		}

		return s.prowlarr.SendBulkRequest(ctx, reqBody)
	case domain.SetSyncProfile:
		indexerIDs, err := parseIndexerIDs(action.Payload)
		if err != nil {
			return err
		}
		syncProfileID, err := parseSyncProfileID(action.Payload)
		if err != nil {
			return err
		}
		reqBody := prowlarr.BulkRequestBody{
			IDs:          indexerIDs,
			AppProfileID: &syncProfileID,
		}

		return s.prowlarr.SendBulkRequest(ctx, reqBody)
	case domain.SetTrackerActive:
		slugs, err := trackersToSwitch(action.Payload)
		if err != nil {
			return err
		}
		var indexerIDs []int64
		for _, slug := range slugs {
			if _, err := s.trackerFinder.GetTracker(ctx, slug); err != nil {
				return err
			}
			indexers, err := s.GetTrackerIndexers(ctx, slug)
			if err != nil {
				return err
			}
			if len(indexers.ProwlarrIDs) < 1 {
				return fmt.Errorf("tracker %s has no linked prowlarr indexers: %w", slug, domain.ErrBadRequest)
			}
			indexerIDs = append(indexerIDs, indexers.ProwlarrIDs...)
		}
		isActive, err := strconv.ParseBool(action.Payload["set_active"])
		if err != nil {
			return err
		}
		reqBody := prowlarr.BulkRequestBody{
			IDs:    indexerIDs,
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
		if _, err := parseIndexerIDs(action.Payload); err != nil {
			return err
		}
		active, ok := action.Payload["set_active"]
		if !ok {
			return fmt.Errorf("missing field: %w", domain.ErrBadAction)
		}
		if _, err := strconv.ParseBool(active); err != nil {
			return fmt.Errorf("incorrect active value: %w", domain.ErrBadAction)
		}
	case domain.SetSyncProfile:
		if _, err := parseIndexerIDs(action.Payload); err != nil {
			return err
		}
		if _, err := parseSyncProfileID(action.Payload); err != nil {
			return err
		}
	case domain.SetTrackerActive:
		active, ok := action.Payload["set_active"]
		if !ok {
			return fmt.Errorf("missing field: %w", domain.ErrBadAction)
		}
		if _, err := strconv.ParseBool(active); err != nil {
			return fmt.Errorf("incorrect active value: %w", domain.ErrBadAction)
		}
		if _, ok := action.Payload["tracker_slug"]; ok {
			return fmt.Errorf("tracker_slug is set to the triggering tracker, name trackers in tracker_slugs: %w", domain.ErrBadAction)
		}
		raw, ok := action.Payload["tracker_slugs"]
		if !ok {
			break
		}
		slugs, err := domain.SplitPayloadList(raw)
		if err != nil {
			return err
		}
		for _, slug := range slugs {
			if _, err := s.trackerFinder.GetTracker(ctx, slug); err != nil {
				return err
			}
		}
	default:
		return domain.ErrBadAction
	}
	return nil
}

func parseIndexerIDs(payload map[string]string) ([]int64, error) {
	raw, ok := payload["indexer_ids"]
	if !ok {
		return nil, fmt.Errorf("missing field indexer_ids: %w", domain.ErrBadAction)
	}
	items, err := domain.SplitPayloadList(raw)
	if err != nil {
		return nil, err
	}
	ids := make([]int64, 0, len(items))
	for _, item := range items {
		id, err := strconv.ParseInt(item, 10, 64)
		if err != nil {
			return nil, fmt.Errorf("incorrect indexer id %q: %w", item, domain.ErrBadAction)
		}
		ids = append(ids, id)
	}
	return ids, nil
}

func parseSyncProfileID(payload map[string]string) (int64, error) {
	raw, ok := payload["sync_profile_id"]
	if !ok {
		return 0, fmt.Errorf("missing field sync_profile_id: %w", domain.ErrBadAction)
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("incorrect sync profile id %q: %w", raw, domain.ErrBadAction)
	}
	return id, nil
}

func trackersToSwitch(payload map[string]string) ([]string, error) {
	if raw, ok := payload["tracker_slugs"]; ok {
		return domain.SplitPayloadList(raw)
	}
	slug, ok := payload["tracker_slug"]
	if !ok {
		return nil, fmt.Errorf("missing field tracker_slugs: %w", domain.ErrBadAction)
	}
	return []string{slug}, nil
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
	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		err := s.RemoveTracker(ctx, trackerSlug)
		if err != nil && !errors.Is(err, domain.ErrNotFound) {
			return err
		}

		return s.AddTracker(ctx, trackerSlug, prowlarrIds)
	})
	return err
}

func (s *ProwlarrService) RemoveTracker(ctx context.Context, trackerSlug string) error {
	return s.prowlarrRepo.Delete(ctx, trackerSlug)
}

func (s *ProwlarrService) GetImportCandidates(ctx context.Context) ([]*domain.ImportCandidate, error) {
	indexers, err := s.prowlarr.GetIndexersWithCredentials(ctx)
	if err != nil {
		return nil, err
	}

	importCandidates := []*domain.ImportCandidate{}
	for _, indexer := range indexers {
		if len(indexer.URLs) < 1 {
			continue
		}
		d, ok := s.trackerRegistry.FindURL(indexer.BaseURL)
		var slug *string
		if ok {
			slug = &d.Slug
		}
		importCandidates = append(importCandidates, &domain.ImportCandidate{
			ProwlarrID:  indexer.ID,
			Name:        indexer.Name,
			URL:         indexer.BaseURL,
			Slug:        slug,
			Credentials: indexer.Credentials.Present(),
		})
	}
	return importCandidates, nil
}

func (s *ProwlarrService) ImportIndexer(ctx context.Context) ([]*domain.Tracker, []*domain.Credentials, error) {
	return nil, nil, nil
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
