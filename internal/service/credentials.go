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

func (s *CredentialService) GetCredentialsByID(ctx context.Context, trackerID int64) (*domain.Credentials, error) {
	credentials, err := s.credRepo.GetByTrackerID(ctx, trackerID)
	if err != nil {
		return nil, err
	}
	return credentials, nil
}

func (s *CredentialService) UpdateCredentials(ctx context.Context, trackerID int64, credsParams domain.UpdateCredsParams) error {
	creds, err := s.credRepo.GetByTrackerID(ctx, trackerID)
	if errors.Is(err, domain.ErrNotFound) {
		creds = &domain.Credentials{TrackerID: trackerID}
		credsParams.ApplyTo(creds)
		if err := s.testCredentials(ctx, trackerID, creds); err != nil {
			return err
		}
		return s.credRepo.Create(ctx, creds)
	} else if err != nil {
		return err
	}

	credsParams.ApplyTo(creds)
	if err := s.testCredentials(ctx, trackerID, creds); err != nil {
		return err
	}
	err = s.credRepo.Update(ctx, creds)
	return err
}

func (s *CredentialService) TestCredentials(ctx context.Context, trackerID int64, credsParams domain.UpdateCredsParams) error {
	creds, err := s.credRepo.GetByTrackerID(ctx, trackerID)
	if errors.Is(err, domain.ErrNotFound) {
		creds = &domain.Credentials{TrackerID: trackerID}
		credsParams.ApplyTo(creds)
	} else if err != nil {
		return err
	} else {
		credsParams.ApplyTo(creds)
	}

	return s.testCredentials(ctx, trackerID, creds)
}

func (s *CredentialService) testCredentials(ctx context.Context, trackerID int64, creds *domain.Credentials) error {
	if err := creds.Validate(); err != nil {
		return err
	}
	tracker, err := s.trackers.GetTrackerByID(ctx, trackerID)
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
