package service

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"

	trackersquared "github.com/TrackerSquared/TrackerSquared"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/fetch"
	"golang.org/x/mod/semver"
)

type SystemService struct {
	versionCache      fetch.Fetcher[domain.Version]
	changelog         []byte
	changelogVer      string
	changelogMu       sync.RWMutex
	changelogURL      string
	willUpdateVersion *atomic.Bool
	hostRateLimit     time.Duration
	minSyncFrequency  time.Duration
}

func NewSystemService(willUpdateVersion bool, releasesURL, changelogURL string, hostRateLimit, minSyncFrequency time.Duration) *SystemService {
	version := domain.Version{
		Version: config.Version,
		Commit:  config.Commit,
	}
	willUpdate := atomic.Bool{}
	willUpdate.Store(willUpdateVersion)
	return &SystemService{
		changelogURL: changelogURL,
		versionCache: fetch.NewCacher(
			releasesURL,
			time.Hour*12,
			version,
			updateVersion,
		),
		changelog:         trackersquared.Changelog,
		changelogVer:      config.Version,
		willUpdateVersion: &willUpdate,
		hostRateLimit:     hostRateLimit,
		minSyncFrequency:  minSyncFrequency,
	}
}

func (s *SystemService) GetInfo() domain.SystemInfo {
	return domain.SystemInfo{
		HostRateLimitMS:             s.hostRateLimit.Milliseconds(),
		MinimumSyncFrequencySeconds: int64(s.minSyncFrequency.Seconds()),
	}
}

func (s *SystemService) GetVersion(ctx context.Context) (domain.Version, error) {
	v, err := s.versionCache.Get(ctx)
	if err != nil {
		return domain.Version{}, err
	}
	return v, nil
}

func (s *SystemService) CheckForUpdate(ctx context.Context) error {
	if !s.willUpdateVersion.Load() {
		return nil
	}
	return s.updateLatestVersion(ctx, false)
}

func (s *SystemService) UpdateLatestVersion(ctx context.Context) error {
	return s.updateLatestVersion(ctx, true)
}

func (s *SystemService) updateLatestVersion(ctx context.Context, forced bool) error {
	var err error
	if forced {
		_, err = s.versionCache.ForceFetch(ctx)
	} else {
		_, err = s.versionCache.Fetch(ctx)
	}
	if err != nil {
		return fmt.Errorf("fetch latest release: %w", err)
	}
	v, err := s.versionCache.Get(ctx)
	if err != nil {
		return err
	}
	s.changelogMu.RLock()
	changelogVer := s.changelogVer
	s.changelogMu.RUnlock()

	if v.LatestVersion != nil && semver.Compare(*v.LatestVersion, changelogVer) > 0 {
		data, _, err := fetch.FetchIfChanged(ctx, fmt.Sprintf("%s/%s/CHANGELOG.md", s.changelogURL, *v.LatestVersion), "")
		if err != nil {
			return fmt.Errorf("fetch changelog for %s: %w", *v.LatestVersion, err)
		}
		s.changelogMu.Lock()
		s.changelog = data.Data
		s.changelogVer = *v.LatestVersion
		s.changelogMu.Unlock()
	}
	return nil
}

func (s *SystemService) GetChangelog(ctx context.Context) []byte {
	s.changelogMu.RLock()
	defer s.changelogMu.RUnlock()
	return s.changelog
}

func (s *SystemService) OnSettingChange(ctx context.Context, oldSetting, newSetting *domain.GeneralSettings) {
	if oldSetting.CheckForUpdates != newSetting.CheckForUpdates {
		s.willUpdateVersion.Store(newSetting.CheckForUpdates)
	}
	go func() {
		ctxWithTimeout, cancel := context.WithTimeout(context.Background(), time.Second*60)
		defer cancel()
		err := s.CheckForUpdate(ctxWithTimeout)
		if err != nil {
			slog.Error("failed to update version")
		}
	}()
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
	if !semver.IsValid(v.Version) || semver.Prerelease(v.Version) != "" {
	} else if latest < 0 {
		v.UpdateAvailable = new(true)
	} else {
		v.UpdateAvailable = new(false)
	}
	return v, nil
}
