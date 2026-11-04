package pathways

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"gopkg.in/yaml.v3"
)

// These tests rely on the trackerAliases in exceptions.yaml:
//   RetroFlix -> Retroflix
//   seedpool  -> Seedpool

// A tracker upstream names differently is published under the alias, and the
// upstream name is gone.
func TestTrackerAlias_SourceRenamed(t *testing.T) {
	inv := convert("RetroFlix", "LST", "", "Elite, 3 months", "Yes")
	route(t, inv, "Retroflix", "LST")
	if _, ok := inv.Trackers["RetroFlix"]; ok {
		t.Errorf("upstream name RetroFlix still has an entry, want only Retroflix")
	}
}

// A route's destination uses the alias too, so it points at the renamed entry.
func TestTrackerAlias_DestinationRenamed(t *testing.T) {
	r := response{
		TrackerInfo: map[string]domain.Info{
			"LST":      {Abbr: "LST"},
			"seedpool": {Abbr: "SP"},
		},
		RouteInfo: map[string]map[string]routeInfo{
			"LST": {"seedpool": {Requirements: "Elite, 3 months", Active: "Yes"}},
		},
	}
	inv := r.ToInvites()
	route(t, inv, "LST", "Seedpool")
	if _, ok := inv.Trackers["LST"].Invites["seedpool"]; ok {
		t.Errorf("route LST -> seedpool still uses the upstream name")
	}
	if _, ok := inv.Trackers["Seedpool"]; !ok {
		t.Errorf("destination Seedpool has no entry")
	}
	if _, ok := inv.Trackers["seedpool"]; ok {
		t.Errorf("upstream name seedpool still has an entry")
	}
}

// A destination that upstream only lists in routes (no tracker info) is aliased too.
func TestTrackerAlias_DestinationWithoutInfoRenamed(t *testing.T) {
	inv := convert("LST", "seedpool", "", "Elite, 3 months", "Yes")
	route(t, inv, "LST", "Seedpool")
	if _, ok := inv.Trackers["Seedpool"]; !ok {
		t.Errorf("destination Seedpool has no entry")
	}
	if _, ok := inv.Trackers["seedpool"]; ok {
		t.Errorf("upstream name seedpool still has an entry")
	}
}

// The invite class is attached to the aliased tracker, not dropped as "no tracker info".
func TestTrackerAlias_InviteClassRenamed(t *testing.T) {
	inv := convert("RetroFlix", "LST", "Elite: 3 months, ratio 1.0", "Invite forum access", "Yes")
	tracker, ok := inv.Trackers["Retroflix"]
	if !ok {
		t.Fatalf("tracker Retroflix missing from output")
	}
	if got := groupNames(tracker.InviteGroups); len(got) != 1 || got[0] != "Elite" {
		t.Errorf("invite groups = %q, want [Elite]", got)
	}
}

// Every tracker definition is published under its exact name, so the service can
// look trackers up without guessing. A failure here means an alias is missing or
// wrong in exceptions.yaml (or upstream renamed a tracker).
func TestFullDataset_EveryDefinitionHasExactEntry(t *testing.T) {
	inv, _, err := NewFilePathway("../../../pathways/trackers.json").Get(context.Background())
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	files, err := filepath.Glob("../../../definitions/*.yaml")
	if err != nil || len(files) == 0 {
		t.Fatalf("no definitions found: %v", err)
	}
	var missing []string
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatalf("read %s: %v", f, err)
		}
		var def struct {
			Name string `yaml:"name"`
		}
		if err := yaml.Unmarshal(raw, &def); err != nil {
			t.Fatalf("parse %s: %v", f, err)
		}
		if _, ok := inv.Trackers[def.Name]; !ok {
			missing = append(missing, def.Name+" ("+filepath.Base(f)+")")
		}
	}
	sort.Strings(missing)
	if len(missing) > 0 {
		t.Errorf("%d definitions have no exact pathways entry:\n%s", len(missing), strings.Join(missing, "\n"))
	}
}
