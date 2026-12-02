package service

import (
	"bytes"
	"context"
	"testing"

	trackersquared "github.com/TrackerSquared/TrackerSquared"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// setBuildInfo stands in for the -ldflags a release build sets, restoring the
// originals when the test ends.
func setBuildInfo(t *testing.T, version, commit string) {
	t.Helper()
	oldVersion, oldCommit := config.Version, config.Commit
	config.Version, config.Commit = version, commit
	t.Cleanup(func() { config.Version, config.Commit = oldVersion, oldCommit })
}

func TestSystemGetVersionReportsBuildInfo(t *testing.T) {
	setBuildInfo(t, "1.2.3", "abc1234")

	got, err := NewSystemService().GetVersion(context.Background())
	if err != nil {
		t.Fatalf("GetVersion: %v", err)
	}
	want := domain.Version{Version: "1.2.3", Commit: "abc1234"}
	if got != want {
		t.Errorf("GetVersion = %+v, want %+v", got, want)
	}
}

func TestSystemGetChangelogIsTheEmbeddedChangelog(t *testing.T) {
	got, err := NewSystemService().GetChangelog(context.Background())
	if err != nil {
		t.Fatalf("GetChangelog: %v", err)
	}
	if len(got) == 0 {
		t.Fatal("GetChangelog returned an empty changelog")
	}
	if !bytes.Equal(got, trackersquared.Changelog) {
		t.Error("GetChangelog does not match the embedded CHANGELOG.md")
	}
}
