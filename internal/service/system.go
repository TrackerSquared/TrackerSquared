package service

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"sync"
	"time"

	trackersquared "github.com/TrackerSquared/TrackerSquared"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/fetch"
	"golang.org/x/mod/semver"
)

type SystemService struct {
	versionETag        string
	version            *domain.Version
	versionLastChecked time.Time
	verMutex           sync.RWMutex
}

func NewSystemService() *SystemService {
	return &SystemService{
		version: &domain.Version{
			Version: config.Version,
			Commit:  config.Commit,
		},
	}
}

func (s *SystemService) GetVersion(ctx context.Context) (domain.Version, error) {
	err := s.UpdateLatestVersion(ctx)
	if err != nil {
		slog.Error("failed to fetch latest version from github", "error", err)
	}

	s.verMutex.RLock()
	defer s.verMutex.RUnlock()
	if s.version == nil {
		return domain.Version{}, fmt.Errorf("version is nil")
	}
	return *s.version, nil
}

func (s *SystemService) UpdateLatestVersion(ctx context.Context) error {
	s.verMutex.Lock()
	defer s.verMutex.Unlock()

	if s.versionLastChecked.After(time.Now().UTC().Add(-time.Hour * 24)) {
		return nil
	}

	reqURL := "https://api.github.com/repos/trackersquared/trackersquared/releases/latest"
	data, changed, err := fetch.FetchIfChanged(ctx, reqURL, s.versionETag)
	if err != nil {
		return err
	}
	if changed {
		s.versionETag = data.ETag
		var releases struct {
			TagName string `json:"tag_name"`
		}
		err := json.Unmarshal(data.Data, &releases)
		if err != nil {
			return err
		}
		s.version.LatestVersion = &releases.TagName
		latest := semver.Compare(s.version.Version, releases.TagName)
		if s.version.Version == "dev" {
		} else if latest < 0 {
			s.version.UpdateAvailable = new(true)
		} else {
			s.version.UpdateAvailable = new(false)
		}
	}
	s.versionLastChecked = time.Now().UTC()
	return nil
}

func (s *SystemService) GetChangelog(ctx context.Context) ([]byte, error) {
	return trackersquared.Changelog, nil
}
