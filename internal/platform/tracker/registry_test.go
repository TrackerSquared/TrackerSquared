package tracker

import (
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Every shipped definition loads, under the slug its file is named after.
func TestShippedDefinitionsLoad(t *testing.T) {
	const dir = "../../../definitions"
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatalf("read definitions: %v", err)
	}
	r, err := NewRegistry(dir, t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	for _, e := range entries {
		slug, ok := strings.CutSuffix(e.Name(), filepath.Ext(e.Name()))
		if e.IsDir() || !ok {
			continue
		}
		def, found := r.Find("", slug)
		if !found {
			t.Errorf("%s: no definition registered under slug %q", e.Name(), slug)
			continue
		}
		if def.Slug != slug {
			t.Errorf("%s: slug = %q, want %q", e.Name(), def.Slug, slug)
		}
	}
}

// A definition's slug is the one in its file; a file whose slug doesn't match its name
// must not be registered under either.
func TestMismatchedSlugNotRegistered(t *testing.T) {
	dir := t.TempDir()
	body := "name: Mismatch\nslug: other\ndefaultUrls:\n  - https://mismatch.example\n"
	if err := os.WriteFile(filepath.Join(dir, "mismatch.yaml"), []byte(body), 0o644); err != nil {
		t.Fatalf("write: %v", err)
	}
	r, err := NewRegistry(t.TempDir(), dir)
	if err != nil {
		return // refusing to start is also acceptable
	}
	for _, slug := range []string{"mismatch", "other"} {
		if _, found := r.Find("", slug); found {
			t.Errorf("mismatched file registered under %q", slug)
		}
	}
	if _, found := r.Find("https://mismatch.example", ""); found {
		t.Errorf("mismatched file registered under its host")
	}
}

// Files written by Add carry their slug, so they load back unchanged.
func TestAddedDefinitionReloads(t *testing.T) {
	custom := t.TempDir()
	r, err := NewRegistry(t.TempDir(), custom)
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	def := &domain.Definition{Slug: "my-tracker", Name: "My Tracker", DefaultURLs: []string{"https://my.example"}}
	if err = r.Add(def); err != nil {
		t.Fatalf("Add: %v", err)
	}
	reloaded, err := NewRegistry(t.TempDir(), custom)
	if err != nil {
		t.Fatalf("reload: %v", err)
	}
	got, found := reloaded.Find("", "my-tracker")
	if !found || got.Slug != "my-tracker" || got.Name != def.Name {
		t.Errorf("reloaded = %+v (found %v), want slug my-tracker", got, found)
	}
}

func writeDef(t *testing.T, dir, file, body string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, file), []byte(body), 0o644); err != nil {
		t.Fatalf("write %s: %v", file, err)
	}
}

// A broken built-in definition is a packaging mistake, so it stops startup like a YAML
// parse error does, rather than being skipped with a log line.
func TestBrokenBuiltInDefinitionStopsStartup(t *testing.T) {
	cases := []struct {
		name, file, body string
	}{
		{"missing slug", "nos.yaml", "name: No Slug\ndefaultUrls:\n  - https://nos.example\n"},
		{"mismatched slug", "mismatch.yaml", "name: Mismatch\nslug: other\ndefaultUrls:\n  - https://mismatch.example\n"},
		{"mixed-case slug", "Mixed.yaml", "name: Mixed\nslug: Mixed\ndefaultUrls:\n  - https://mixed.example\n"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			base := t.TempDir()
			writeDef(t, base, c.file, c.body)
			if _, err := NewRegistry(base, t.TempDir()); err == nil {
				t.Errorf("NewRegistry loaded a built-in definition with a %s", c.name)
			}
		})
	}
}

// Slugs are lowercase only, so the URL, the file name and the slug always look the same.
func TestMixedCaseSlugRejected(t *testing.T) {
	t.Run("added", func(t *testing.T) {
		r, err := NewRegistry(t.TempDir(), t.TempDir())
		if err != nil {
			t.Fatalf("NewRegistry: %v", err)
		}
		err = r.Add(&domain.Definition{Slug: "My-Tracker", Name: "My Tracker", DefaultURLs: []string{"https://my.example"}})
		if !errors.Is(err, domain.ErrBadRequest) {
			t.Errorf("Add(My-Tracker) = %v, want ErrBadRequest", err)
		}
		if _, found := r.Find("", "my-tracker"); found {
			t.Errorf("mixed-case definition was registered")
		}
	})
	t.Run("custom file", func(t *testing.T) {
		custom := t.TempDir()
		writeDef(t, custom, "Mixed.yaml", "name: Mixed\nslug: Mixed\ndefaultUrls:\n  - https://mixed.example\n")
		r, err := NewRegistry(t.TempDir(), custom)
		if err != nil {
			return // refusing to start is also acceptable
		}
		if _, found := r.Find("", "mixed"); found {
			t.Errorf("mixed-case custom definition was registered")
		}
	})
}
