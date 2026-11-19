package service

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type CredentialService struct {
	credRepo domain.CredentialRepository
	trackers domain.TrackerFinder
	factory  *ClientFactory
}

func NewCredentialService(
	repo domain.CredentialRepository,
	trackers domain.TrackerFinder,
	factory *ClientFactory,
) *CredentialService {
	return &CredentialService{
		credRepo: repo,
		trackers: trackers,
		factory:  factory,
	}
}

func (s *CredentialService) GetCredentials(ctx context.Context, trackerSlug string) (*domain.Credentials, error) {
	credentials, err := s.credRepo.GetByTrackerSlug(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}
	return credentials, nil
}

func (s *CredentialService) UpdateCredentials(ctx context.Context, trackerSlug string, credsParams domain.UpdateCredsParams) error {
	creds, err := s.credRepo.GetByTrackerSlug(ctx, trackerSlug)
	if errors.Is(err, domain.ErrNotFound) {
		creds = &domain.Credentials{TrackerSlug: trackerSlug}
		credsParams.ApplyTo(creds)
		if err := s.testCredentials(ctx, trackerSlug, creds); err != nil {
			return err
		}
		return s.credRepo.Create(ctx, creds)
	} else if err != nil {
		return err
	}

	credsParams.ApplyTo(creds)
	if err := s.testCredentials(ctx, trackerSlug, creds); err != nil {
		return err
	}
	err = s.credRepo.Update(ctx, creds)
	return err
}

func (s *CredentialService) TestCredentials(ctx context.Context, trackerSlug string, credsParams domain.UpdateCredsParams) error {
	creds, err := s.credRepo.GetByTrackerSlug(ctx, trackerSlug)
	if errors.Is(err, domain.ErrNotFound) {
		creds = &domain.Credentials{TrackerSlug: trackerSlug}
		credsParams.ApplyTo(creds)
	} else if err != nil {
		return err
	} else {
		credsParams.ApplyTo(creds)
	}

	return s.testCredentials(ctx, trackerSlug, creds)
}

func (s *CredentialService) testCredentials(ctx context.Context, trackerSlug string, creds *domain.Credentials) error {
	if err := creds.Validate(); err != nil {
		return err
	}
	tracker, err := s.trackers.GetTracker(ctx, trackerSlug)
	if err != nil {
		return err
	}
	client, err := s.factory.GetTrackerClient(tracker, creds)
	if err != nil {
		return err
	}
	_, err = client.FetchStats(ctx)
	return err
}
