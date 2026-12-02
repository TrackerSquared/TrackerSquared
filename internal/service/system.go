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
	versionCache   fetch.Fetcher[domain.Version]
	changelogCache fetch.Fetcher[[]byte]
}

func NewSystemService(willUpdateVersion bool, releasesURL, changelogURL string) *SystemService {
	version := domain.Version{
		Version: config.Version,
		Commit:  config.Commit,
	}
	if willUpdateVersion {
		return &SystemService{
			versionCache: fetch.NewCacher(
				releasesURL,
				time.Hour*12,
				version,
				updateVersion,
			),
			changelogCache: fetch.NewCacher(
				changelogURL,
				time.Hour*1, // only updates when version does, so as long as its less than version cache time
				trackersquared.Changelog,
				func(_, b2 []byte) ([]byte, error) {
					return b2, nil
				},
			),
		}
	}
	return &SystemService{
		versionCache: fetch.NewStaticData(version),
		changelogCache: fetch.NewStaticData(trackersquared.Changelog),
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
	changed, err := s.versionCache.Fetch(ctx)
	if err != nil {
		return err
	}
	if changed {
		_, err := s.changelogCache.Fetch(ctx)
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *SystemService) GetChangelog(ctx context.Context) ([]byte, error) {
	c, err := s.changelogCache.Get(ctx)
	if err != nil {
		return nil, err
	}
	return c, nil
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
