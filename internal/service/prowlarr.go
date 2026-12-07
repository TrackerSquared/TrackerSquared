package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strconv"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/prowlarr"
)

type ProwlarrService struct {
	prowlarr        *prowlarr.Prowlarr
	prowlarrRepo    domain.ProwlarrRepository
	trackers        *TrackerService
	creds           *CredentialService
	trackerRegistry domain.DefinitionRegistry
	transactor      domain.Transactor
}

func NewProwlarrService(
	prowlarrRepo domain.ProwlarrRepository,
	prowlarr *prowlarr.Prowlarr,
	trackers *TrackerService,
	creds *CredentialService,
	trackerRegistry domain.DefinitionRegistry,
	transactor domain.Transactor,
) *ProwlarrService {
	return &ProwlarrService{
		prowlarrRepo:    prowlarrRepo,
		prowlarr:        prowlarr,
		trackers:        trackers,
		creds:           creds,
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
	case domain.SetPriority:
		indexerIDs, err := parseIndexerIDs(action.Payload)
		if err != nil {
			return err
		}
		priority, err := parsePriority(action.Payload)
		if err != nil {
			return err
		}
		reqBody := prowlarr.BulkRequestBody{
			IDs:      indexerIDs,
			Priority: &priority,
		}
		return s.prowlarr.SendBulkRequest(ctx, reqBody)
	case domain.SetTrackerActive:
		slugs, err := trackersToSwitch(action.Payload)
		if err != nil {
			return err
		}
		var indexerIDs []int64
		for _, slug := range slugs {
			if _, err := s.trackers.GetTracker(ctx, slug); err != nil {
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
	case domain.SetPriority:
		if _, err := parseIndexerIDs(action.Payload); err != nil {
			return err
		}
		if _, err := parsePriority(action.Payload); err != nil {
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
			if _, err := s.trackers.GetTracker(ctx, slug); err != nil {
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

func parsePriority(payload map[string]string) (int64, error) {
	raw, ok := payload["priority"]
	if !ok {
		return 0, fmt.Errorf("missing field priority: %w", domain.ErrBadAction)
	}
	p, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("incorrect priority %q: %w", raw, domain.ErrBadAction)
	}
	return p, nil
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
			Enabled:     indexer.Enable,
			Credentials: indexer.Credentials.Present(),
		})
	}
	return importCandidates, nil
}

func (s *ProwlarrService) ImportIndexer(ctx context.Context, slug string, prowlarrIDs []int64) (*domain.Tracker, domain.CredentialStatus, error) {
	indexers, err := s.prowlarr.GetIndexersWithCredentials(ctx)
	if err != nil {
		return nil, "", err
	}

	indexerIDsToImport := []int64{}
	var mainDef domain.Definition
	var indexerSlug, baseURL string
	var creds domain.Credentials

	for _, indexer := range indexers {
		if !slices.Contains(prowlarrIDs, indexer.ID) {
			continue
		}
		if len(indexer.URLs) < 1 {
			continue
		}
		if baseURL == "" {
			baseURL = indexer.BaseURL
		}
		if creds.APIKey == "" {
			creds = indexer.Credentials
		}
		d, ok := s.trackerRegistry.FindURL(indexer.BaseURL)
		if !ok {
			return nil, "", fmt.Errorf("indexer has no matching definition %d: %w", indexer.ID, domain.ErrBadRequest)
		}
		if indexerSlug == "" {
			indexerSlug = d.Slug
			mainDef = *d
		} else if indexerSlug != d.Slug {
			return nil, "", fmt.Errorf("indexer slugs do not match, slug wanted %s, slug got %s: %w", indexerSlug, d.Slug, domain.ErrBadRequest)
		}
		indexerIDsToImport = append(indexerIDsToImport, indexer.ID)
	}
	slices.Sort(prowlarrIDs)
	if len(indexerIDsToImport) < len(slices.Compact(prowlarrIDs)) {
		return nil, "", fmt.Errorf("ID not found, IDs found %v: %w", indexerIDsToImport, domain.ErrNotFound)
	}
	if len(indexerIDsToImport) == 0 {
		return nil, "", fmt.Errorf("no matching indexers found: %w", domain.ErrBadRequest)
	}
	if slug != indexerSlug {
		return nil, "", fmt.Errorf("slug does not match matched slug: %w", domain.ErrBadRequest)
	}

	tracker := domain.Tracker{
		Slug:     slug,
		Name:     mainDef.Name,
		URL:      baseURL,
		IsActive: false,
	}

	err = s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		txErr := s.trackers.AddTracker(ctx, &tracker)
		if txErr != nil {
			return txErr
		}

		txErr = s.AddTracker(ctx, slug, indexerIDsToImport)
		if txErr != nil {
			return txErr
		}
		return nil
	})
	if err != nil {
		return nil, "", err
	}

	return &tracker, s.importCredentials(ctx, &mainDef, creds), nil
}

func (s *ProwlarrService) importCredentials(ctx context.Context, def *domain.Definition, creds domain.Credentials) domain.CredentialStatus {
	if len(def.GetSteps()) == 0 {
		return domain.NotNeededCreds
	}
	if creds.APIKey == "" {
		return domain.MissingCreds
	}

	params := domain.UpdateCredsParams{APIKey: &creds.APIKey}
	if creds.Username != "" {
		params.Username = &creds.Username
	}
	err := s.creds.UpdateCredentials(ctx, def.Slug, params)
	if err == nil {
		return domain.SavedCreds
	}

	slog.Warn("prowlarr import: credentials not saved", "tracker_slug", def.Slug, "error", err)
	switch {
	case errors.Is(err, domain.ErrInvalidCredentials):
		return domain.RejectedCreds
	case errors.Is(err, domain.ErrUpstreamUnreachable):
		return domain.UnreachableCreds
	case errors.Is(err, domain.ErrResponseNotMatching):
		return domain.UnexpectedCreds
	default:
		return domain.FailedCreds
	}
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

func (s *ProwlarrService) TestCredentials(ctx context.Context, url, apiKey string) error {
	_, err := s.prowlarr.Version(ctx, url, apiKey)
	if err != nil {
		return err
	}
	return nil
}
