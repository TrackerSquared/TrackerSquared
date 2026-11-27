package pathways

import (
	"encoding/json"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

const (
	day = 24 * time.Hour
	tib = int64(1) << 40
	tb  = int64(1000000000000)
	gb  = int64(1000000000)
)

func dur(d time.Duration) *units.Duration { return new(units.GetDuration(d)) }
func size(n int64) *units.ByteSize        { return new(units.ByteSize(n)) }
func num(f float64) *float64              { return new(f) }
func count(n int) *int                    { return new(n) }

// manual builds the Custom map expected for requirement text that can't be checked
// automatically: each fragment is kept verbatim under a "manual:" key.
func manual(fragments ...string) map[string]any {
	m := map[string]any{}
	for _, f := range fragments {
		m["manual:"+f] = true
	}
	return m
}

func mustJSON(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	return string(b)
}

func assertRequirements(t *testing.T, input string, got, want domain.Requirements) {
	t.Helper()
	if g, w := mustJSON(t, got), mustJSON(t, want); g != w {
		t.Errorf("requirements for %q\n got: %s\nwant: %s", input, g, w)
	}
}

// Every recognised metric fragment parses into its field, with nothing left over.
func TestParseRequirements_Metrics(t *testing.T) {
	tests := []struct {
		input string
		want  domain.Requirements
	}{
		// account age
		{"3 months", domain.Requirements{AccountAge: dur(90 * day)}},
		{"2 weeks", domain.Requirements{AccountAge: dur(14 * day)}},
		{"1 year", domain.Requirements{AccountAge: dur(365 * day)}},
		{"2 years", domain.Requirements{AccountAge: dur(730 * day)}},

		// upload
		{"1TiB upload", domain.Requirements{Upload: size(tib)}},
		{"2 TiB upload", domain.Requirements{Upload: size(2 * tib)}},
		{"3.2TB upload", domain.Requirements{Upload: size(32 * tb / 10)}},
		{"1 TB Upload", domain.Requirements{Upload: size(tb)}},

		// seedsize and average seedtime
		{"10TiB seedsize", domain.Requirements{Seedsize: size(10 * tib)}},
		{"avg seedtime>=1 month", domain.Requirements{AvgSeedtime: dur(30 * day)}},
		{"avg seedtime>=1 month 2 weeks 1 day", domain.Requirements{AvgSeedtime: dur(45 * day)}},

		// ratio: the evaluator enforces Requirements.Ratio as the minimum ratio
		{"ratio>=1.5", domain.Requirements{Ratio: num(1.5)}},
		{"ratio>1.05", domain.Requirements{Ratio: num(1.05)}},
		{"ratio >= 1.0", domain.Requirements{Ratio: num(1.0)}},
		{"Ratio>1.0", domain.Requirements{Ratio: num(1.0)}},

		// download
		{"50GB download", domain.Requirements{Download: size(50 * gb)}},
		{"1.5 TiB download", domain.Requirements{Download: size(3 * tib / 2)}},

		// uploaded torrents
		{"5 uploads", domain.Requirements{Uploads: count(5)}},
		{"10 torrents", domain.Requirements{Uploads: count(10)}},
		{"1 upload", domain.Requirements{Uploads: count(1)}},
		{"1 torrent", domain.Requirements{Uploads: count(1)}},

		// torrents being seeded
		{"seeding 5 torrents", domain.Requirements{Seeding: count(5)}},

		// bonus points
		{"25k BP", domain.Requirements{BonusPoints: num(25000)}},
		{"10k bp", domain.Requirements{BonusPoints: num(10000)}},
		{"1.44m BP", domain.Requirements{BonusPoints: num(1440000)}},
	}
	for _, tt := range tests {
		t.Run(tt.input, func(t *testing.T) {
			// comparing the whole struct also catches leftovers (they'd show up in Custom)
			// and stray user groups
			assertRequirements(t, tt.input, *parseRequirements(tt.input), tt.want)
		})
	}
}

func TestParseRequirements_CommaSeparatedFragments(t *testing.T) {
	in := "8 months, 5 uploads, ratio>=1.0, 25k BP"
	got := *parseRequirements(in)
	assertRequirements(t, in, got, domain.Requirements{
		AccountAge:  dur(240 * day),
		Uploads:     count(5),
		Ratio:       num(1.0),
		BonusPoints: num(25000),
	})
}

// Text that can't be checked automatically is kept verbatim under a "manual:" key.
// It is never dropped. (Fragments with a leading number are picked up by the
// catch-all custom metric in exceptions.yaml instead.)
func TestParseRequirements_UnparsedBecomesManual(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  domain.Requirements
	}{
		{
			"single fragment",
			"Backstory",
			domain.Requirements{Custom: manual("Backstory")},
		},
		{
			"every unparsed fragment is kept, not just one",
			"Backstory, active IRC user",
			domain.Requirements{Custom: manual("Backstory", "active IRC user")},
		},
		{
			"fragments after an unparsed one are still parsed",
			"Backstory, 6 months, active IRC user, 5 uploads",
			domain.Requirements{AccountAge: dur(180 * day), Uploads: count(5), Custom: manual("Backstory", "active IRC user")},
		},
		{
			"fragments are trimmed and mixed with parsed metrics",
			"6 months,   active IRC user  ",
			domain.Requirements{AccountAge: dur(180 * day), Custom: manual("active IRC user")},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := *parseRequirements(tt.input)
			assertRequirements(t, tt.input, got, tt.want)
		})
	}
}

func TestParseRequirements_SimpleOr(t *testing.T) {
	in := "10TiB upload or 10TiB seedsize"
	got := *parseRequirements(in)
	assertRequirements(t, in, got, domain.Requirements{AnyOf: []domain.Requirements{
		{Upload: size(10 * tib)},
		{Seedsize: size(10 * tib)},
	}})
}

// An "or" alternative that can't be parsed stays as a manual item. An empty
// alternative would make the whole AnyOf evaluate as met.
func TestParseRequirements_OrAlternativeNeverEmpty(t *testing.T) {
	in := "25 uploads or active IRC user"
	got := *parseRequirements(in)
	assertRequirements(t, in, got, domain.Requirements{AnyOf: []domain.Requirements{
		{Uploads: count(25)},
		{Custom: manual("active IRC user")},
	}})
}

// Commas inside brackets belong to that bracket: each bracketed side of an "or" is one
// alternative whose fragments are all required (Bibliotik's invite class).
func TestParseRequirements_BracketedOrSides(t *testing.T) {
	in := "2 weeks, ratio>1.05, (10GB upload, 10 torrents) or (1GB upload, 100 torrents)"
	got := *parseRequirements(in)
	assertRequirements(t, in, got, domain.Requirements{
		Ratio:      num(1.05),
		AccountAge: dur(14 * day),
		AnyOf: []domain.Requirements{
			{Upload: size(10 * gb), Uploads: count(10)},
			{Upload: size(gb), Uploads: count(100)},
		},
	})
}

// Only one side of the "or" needs brackets for its commas to stay together.
func TestParseRequirements_OneSideBracketed(t *testing.T) {
	in := "100 uploads or (200 adoptions, 10 uploads), 5 TiB upload"
	got := *parseRequirements(in)
	assertRequirements(t, in, got, domain.Requirements{
		Upload: size(5 * tib),
		AnyOf: []domain.Requirements{
			{Uploads: count(100)},
			{Uploads: count(10), Custom: map[string]any{"adoptions": "200"}},
		},
	})
}

// A mapped custom metric (exceptions.yaml) keeps its name as the key and its value as
// the raw text. Typing it is left to definition injection, since the definition knows
// the metric's type.
func TestParseRequirements_CustomMetricKeepsRawValue(t *testing.T) {
	in := "10 adoptions"
	got := *parseRequirements(in)
	if v, ok := got.Custom["adoptions"]; !ok || v != "10" {
		t.Errorf("parseRequirements(%q) custom = %#v, want adoptions: \"10\"", in, got.Custom)
	}
}

// Mixing "or" with "and" has ambiguous precedence. MAM's route to Blutopia is resolved
// by a preprocessing rewrite in exceptions.yaml, so it goes through the full route
// pipeline: 9 months, or 6 months with 10 uploads.
func TestRoute_AmbiguousOrResolvedByException(t *testing.T) {
	in := "9 months or 6 months and 10+ uploads"
	inv, _ := getJSON(t, `{
		"trackerInfo": {"MyAnonamouse": {"abbr": "MAM"}},
		"unlockInviteClass": {},
		"routeInfo": {"MyAnonamouse": {"Blutopia": {"days": 180, "reqs": "`+in+`", "active": "Yes", "updated": "Aug 2026"}}}
	}`)
	// Upstream's "MyAnonamouse" is published under the definition's name.
	got := route(t, inv, "MyAnonaMouse", "Blutopia").Metrics
	assertRequirements(t, in, got, domain.Requirements{AnyOf: []domain.Requirements{
		{AccountAge: dur(270 * day)},
		{AccountAge: dur(180 * day), Uploads: count(10)},
	}})
}

// Two independent "or" clauses in one string mean (A or B) AND (C or D). No alternative
// may be lost, and meeting only one clause must not count as meeting both. A single
// flat AnyOf of all four alternatives fails the second check.
func TestParseRequirements_TwoOrClausesBothApply(t *testing.T) {
	in := "5 uploads or 10 adoptions, 10TiB upload or 10TiB seedsize"
	got := *parseRequirements(in)

	uploads := "uploads=5"
	adoptions := "adoptions" // mapped custom metric in exceptions.yaml
	upload := "upload=" + strconv.FormatInt(10*tib, 10)
	seedsize := "seedsize=" + strconv.FormatInt(10*tib, 10)

	// An alternative is kept if it was parsed, or if its text survives in a manual item.
	leaves := collectLeaves(got)
	for want, text := range map[string]string{
		uploads:   "5 uploads",
		adoptions: "10 adoptions",
		upload:    "10TiB upload",
		seedsize:  "10TiB seedsize",
	} {
		if leaves[want] {
			continue
		}
		kept := false
		for leaf := range leaves {
			if strings.HasPrefix(leaf, "manual:") && strings.Contains(leaf, text) {
				kept = true
			}
		}
		if !kept {
			t.Errorf("parseRequirements(%q) lost alternative %q; got %s", in, text, mustJSON(t, got))
		}
	}

	for _, only := range [][]string{{uploads}, {adoptions}, {upload, seedsize}} {
		if satisfiedBy(got, only...) {
			t.Errorf("parseRequirements(%q) is met by %q alone; both clauses should apply. got %s", in, only, mustJSON(t, got))
		}
	}
}

// satisfiedBy evaluates a requirement tree against a set of met leaves (named as in
// collectLeaves): fields are ANDed, AnyOf alternatives are ORed, AllOf entries are ANDed.
func satisfiedBy(r domain.Requirements, met ...string) bool {
	have := map[string]bool{}
	for _, m := range met {
		have[m] = true
	}
	var eval func(domain.Requirements) bool
	eval = func(r domain.Requirements) bool {
		own := domain.Requirements{Upload: r.Upload, Seedsize: r.Seedsize, Uploads: r.Uploads, Custom: r.Custom}
		for leaf := range collectLeaves(own) {
			if !have[leaf] {
				return false
			}
		}
		for _, all := range r.AllOf {
			if !eval(all) {
				return false
			}
		}
		if len(r.AnyOf) == 0 {
			return true
		}
		return slices.ContainsFunc(r.AnyOf, eval)
	}
	return eval(r)
}

// The generator output gets diffed between runs, so the same input must always give the
// same result, whatever order the fragments are visited in.
func TestParseRequirements_Deterministic(t *testing.T) {
	for _, in := range []string{
		"No HNRs, active IRC user, 1 year, No warnings ever",
		// which "or" clause ends up in AnyOf and which in AllOf must not vary between runs
		"5 uploads or 10 adoptions, 10TiB upload or 10TiB seedsize",
	} {
		firstJSON := mustJSON(t, parseRequirements(in))
		for range 50 {
			got := parseRequirements(in)
			if g := mustJSON(t, got); g != firstJSON {
				t.Fatalf("parseRequirements(%q) is not deterministic:\n%s\n%s", in, firstJSON, g)
			}
		}
	}
}

// collectLeaves flattens a requirement tree (including AnyOf and AllOf) into "field=value" and
// custom keys, so a test can check nothing was dropped without fixing the tree shape.
func collectLeaves(r domain.Requirements) map[string]bool {
	out := map[string]bool{}
	var walk func(domain.Requirements)
	walk = func(r domain.Requirements) {
		if r.Upload != nil {
			out["upload="+strconv.FormatInt(int64(*r.Upload), 10)] = true
		}
		if r.Seedsize != nil {
			out["seedsize="+strconv.FormatInt(int64(*r.Seedsize), 10)] = true
		}
		if r.Uploads != nil {
			out["uploads="+strconv.Itoa(*r.Uploads)] = true
		}
		for k := range r.Custom {
			out[k] = true
		}
		for _, sub := range r.AnyOf {
			walk(sub)
		}
		for _, sub := range r.AllOf {
			walk(sub)
		}
	}
	walk(r)
	return out
}
