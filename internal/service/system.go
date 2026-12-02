package service

import (
	"context"

	trackersquared "github.com/TrackerSquared/TrackerSquared"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type SystemService struct {

}

func NewSystemService() *SystemService {
	return &SystemService{}
}

func (s *SystemService) GetVersion(ctx context.Context) (domain.Version, error) {
	return domain.Version{
		Version: config.Version,
		Commit:  config.Commit,
	}, nil
}

func (s *SystemService) GetChangelog(ctx context.Context) ([]byte, error) {
	return trackersquared.Changelog, nil
}
