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
		def, found := r.Find(slug)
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
		if _, found := r.Find(slug); found {
			t.Errorf("mismatched file registered under %q", slug)
		}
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
	got, found := reloaded.Find("my-tracker")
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
		if _, found := r.Find("my-tracker"); found {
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
		if _, found := r.Find("mixed"); found {
			t.Errorf("mixed-case custom definition was registered")
		}
	})
}

// FindURL matches on host, ignoring scheme, port, path, case and a leading
// "www.", so a URL
// copied from Prowlarr ("https://aither.cc/api/") still finds it.
func TestFindURL(t *testing.T) {
	base := t.TempDir()
	writeDef(t, base, "alpha.yaml", "name: Alpha\nslug: alpha\ndefaultUrls:\n  - https://alpha.example\n  - https://alpha-mirror.example/\n")
	r, err := NewRegistry(base, t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	for _, u := range []string{
		"https://alpha.example",
		"https://alpha.example/",
		"HTTPS://Alpha.Example",
		"https://alpha-mirror.example",
		"https://alpha-mirror.example/",
		"http://alpha.example",
		"https://alpha.example:8443",
		"https://alpha.example/api/torrents?x=1",
		"https://www.alpha.example/",
		"https://WWW.Alpha.Example",
	} {
		def, found := r.FindURL(u)
		if !found || def.Slug != "alpha" {
			t.Errorf("FindURL(%q) = %v (found %v), want alpha", u, def, found)
		}
	}
	for _, u := range []string{
		"https://beta.example",
		"",
		"https://alpha.example.evil",
		"https://sub.alpha.example",
		"alpha.example", // no scheme, so no host
		"https://evil.example/alpha.example",
		"https://www2.alpha.example",
		"https://wwwalpha.example",
	} {
		if def, found := r.FindURL(u); found {
			t.Errorf("FindURL(%q) found %q, want nothing", u, def.Slug)
		}
	}
}

// An added definition is findable by URL straight away, without a restart.
func TestFindURLAfterAdd(t *testing.T) {
	r, err := NewRegistry(t.TempDir(), t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	if err := r.Add(&domain.Definition{Slug: "my-tracker", Name: "My Tracker", DefaultURLs: []string{"https://my.example"}}); err != nil {
		t.Fatalf("Add: %v", err)
	}
	if def, found := r.FindURL("https://my.example/"); !found || def.Slug != "my-tracker" {
		t.Errorf("FindURL = %v (found %v), want my-tracker", def, found)
	}
}

// Replacing a definition (same slug) replaces its URLs: the old ones no longer match.
func TestFindURLAfterReplace(t *testing.T) {
	r, err := NewRegistry(t.TempDir(), t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	if err := r.Add(&domain.Definition{Slug: "my-tracker", Name: "My Tracker", DefaultURLs: []string{"https://old.example"}}); err != nil {
		t.Fatalf("Add: %v", err)
	}
	if err := r.Add(&domain.Definition{Slug: "my-tracker", Name: "My Tracker", DefaultURLs: []string{"https://new.example"}}); err != nil {
		t.Fatalf("Add (replace): %v", err)
	}
	if def, found := r.FindURL("https://old.example"); found {
		t.Errorf("old URL still matches %q", def.Slug)
	}
	if def, found := r.FindURL("https://new.example"); !found || def.Slug != "my-tracker" {
		t.Errorf("FindURL(new) = %v (found %v), want my-tracker", def, found)
	}
}

// Two definitions can't share a URL, or FindURL couldn't tell them apart.
func TestDuplicateURLRejected(t *testing.T) {
	t.Run("added", func(t *testing.T) {
		r, err := NewRegistry(t.TempDir(), t.TempDir())
		if err != nil {
			t.Fatalf("NewRegistry: %v", err)
		}
		if err := r.Add(&domain.Definition{Slug: "one", Name: "One", DefaultURLs: []string{"https://shared.example"}}); err != nil {
			t.Fatalf("Add(one): %v", err)
		}
		err = r.Add(&domain.Definition{Slug: "two", Name: "Two", DefaultURLs: []string{"https://SHARED.example/"}})
		if !errors.Is(err, domain.ErrConflict) {
			t.Errorf("Add(two) = %v, want ErrConflict", err)
		}
		if _, found := r.Find("two"); found {
			t.Errorf("conflicting definition was registered")
		}
		if def, _ := r.FindURL("https://shared.example"); def == nil || def.Slug != "one" {
			t.Errorf("FindURL now = %v, want one", def)
		}
	})
	t.Run("built-in files", func(t *testing.T) {
		base := t.TempDir()
		writeDef(t, base, "one.yaml", "name: One\nslug: one\ndefaultUrls:\n  - https://shared.example\n")
		writeDef(t, base, "two.yaml", "name: Two\nslug: two\ndefaultUrls:\n  - https://shared.example/\n")
		if _, err := NewRegistry(base, t.TempDir()); err == nil {
			t.Errorf("NewRegistry loaded two built-in definitions sharing a URL")
		}
	})
}

// Definitions on the same host conflict even when their paths differ.
func TestDuplicateHostRejected(t *testing.T) {
	r, err := NewRegistry(t.TempDir(), t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	if err := r.Add(&domain.Definition{Slug: "one", Name: "One", DefaultURLs: []string{"https://shared.example/one"}}); err != nil {
		t.Fatalf("Add(one): %v", err)
	}
	err = r.Add(&domain.Definition{Slug: "two", Name: "Two", DefaultURLs: []string{"http://shared.example:8080/two"}})
	if !errors.Is(err, domain.ErrConflict) {
		t.Errorf("Add(two) = %v, want ErrConflict", err)
	}
}

// A definition listing the www. host is found by the bare host, and the
// reverse, as Prowlarr and the definition may disagree (TorrentLeech does).
func TestFindURLWWW(t *testing.T) {
	r, err := NewRegistry(t.TempDir(), t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	if err := r.Add(&domain.Definition{Slug: "bare", Name: "Bare", DefaultURLs: []string{"https://bare.example"}}); err != nil {
		t.Fatalf("Add(bare): %v", err)
	}
	if err := r.Add(&domain.Definition{Slug: "dub", Name: "Dub", DefaultURLs: []string{"https://www.dub.example"}}); err != nil {
		t.Fatalf("Add(dub): %v", err)
	}
	for u, want := range map[string]string{
		"https://www.bare.example/": "bare",
		"https://dub.example/":      "dub",
	} {
		if def, found := r.FindURL(u); !found || def.Slug != want {
			t.Errorf("FindURL(%q) = %v (found %v), want %s", u, def, found, want)
		}
	}
	err = r.Add(&domain.Definition{Slug: "other", Name: "Other", DefaultURLs: []string{"https://www.bare.example"}})
	if !errors.Is(err, domain.ErrConflict) {
		t.Errorf("Add(other on www.bare.example) = %v, want ErrConflict", err)
	}
}

// One definition may list the same host more than once (http and https).
func TestSameHostWithinDefinition(t *testing.T) {
	r, err := NewRegistry(t.TempDir(), t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	if err := r.Add(&domain.Definition{Slug: "one", Name: "One", DefaultURLs: []string{"https://one.example", "http://one.example"}}); err != nil {
		t.Errorf("Add = %v, want nil", err)
	}
}

// A default URL without a scheme and host can never match, so it is refused.
func TestHostlessURLRejected(t *testing.T) {
	t.Run("added", func(t *testing.T) {
		r, err := NewRegistry(t.TempDir(), t.TempDir())
		if err != nil {
			t.Fatalf("NewRegistry: %v", err)
		}
		err = r.Add(&domain.Definition{Slug: "bare", Name: "Bare", DefaultURLs: []string{"bare.example"}})
		if !errors.Is(err, domain.ErrBadRequest) {
			t.Errorf("Add = %v, want ErrBadRequest", err)
		}
		if _, found := r.Find("bare"); found {
			t.Errorf("definition with hostless URL was registered")
		}
	})
	t.Run("built-in files", func(t *testing.T) {
		base := t.TempDir()
		writeDef(t, base, "bare.yaml", "name: Bare\nslug: bare\ndefaultUrls:\n  - bare.example\n")
		if _, err := NewRegistry(base, t.TempDir()); err == nil {
			t.Errorf("NewRegistry loaded a definition with a hostless URL")
		}
	})
}

// The shipped definitions don't share URLs with each other.
func TestShippedDefinitionsHaveUniqueURLs(t *testing.T) {
	r, err := NewRegistry("../../../definitions", t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	for _, def := range r.Get() {
		for _, u := range def.DefaultURLs {
			got, found := r.FindURL(u)
			if !found || got.Slug != def.Slug {
				t.Errorf("%s: FindURL(%q) = %v (found %v)", def.Slug, u, got, found)
			}
		}
	}
}
