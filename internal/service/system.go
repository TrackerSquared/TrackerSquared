package service

import (
	"context"
	"encoding/json"
	"time"

	trackersquared "github.com/TrackerSquared/TrackerSquared"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/fetch"
	"golang.org/x/mod/semver"
)

type SystemService struct {
	versionCache *fetch.Cacher[domain.Version]
}

func NewSystemService() *SystemService {
	return &SystemService{
		versionCache: fetch.NewCacher(
			"https://api.github.com/repos/trackersquared/trackersquared/releases/latest",
			time.Hour*24,
			domain.Version{
				Version: config.Version,
				Commit:  config.Commit,
			},
			updateVersion,
		),
	}
}

func (s *SystemService) GetVersion(ctx context.Context) (domain.Version, error) {
	v, err := s.versionCache.Get(ctx)
	if err != nil {
		return domain.Version{}, err
	}
	return v, nil
}

func (s *SystemService) UpdateLatestVersion(ctx context.Context) error {
	err := s.versionCache.Fetch(ctx)
	if err != nil {
		return err
	}
	return nil
}

func (s *SystemService) GetChangelog(ctx context.Context) ([]byte, error) {
	return trackersquared.Changelog, nil
}

func updateVersion(v domain.Version, data []byte) (domain.Version, error) {
	var releases struct {
		TagName string `json:"tag_name"`
	}
	err := json.Unmarshal(data, &releases)
	if err != nil {
		return domain.Version{}, err
	}
	v.LatestVersion = &releases.TagName
	latest := semver.Compare(v.Version, releases.TagName)
	if v.Version == "dev" {
	} else if latest < 0 {
		v.UpdateAvailable = new(true)
	} else {
		v.UpdateAvailable = new(false)
	}
	return v, nil
}
