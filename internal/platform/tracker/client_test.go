package tracker

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// A tracker URL may end in a slash (Prowlarr's always do: "https://aither.cc/"),
// and a step's path starts with one. The request must go to /api/user, not //api/user.
func TestClientJoinsBaseURLAndPath(t *testing.T) {
	for _, suffix := range []string{"", "/"} {
		t.Run("base url ending "+map[string]string{"": "bare", "/": "in a slash"}[suffix], func(t *testing.T) {
			var gotPath string
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				gotPath = r.URL.Path
				io.WriteString(w, `{"uploaded": 1}`)
			}))
			defer srv.Close()

			def := &domain.Definition{
				Slug: "alpha",
				Name: "Alpha",
				Steps: []domain.StepsDef{{
					Name:    "stats",
					Request: domain.RequestDef{Path: "/api/user"},
					Response: domain.ResponseDef{
						Uploaded: &domain.FieldExtractor{Path: domain.StringList{"uploaded"}},
					},
				}},
			}
			c := NewClient(srv.Client(), srv.URL+suffix, def, &domain.Credentials{APIKey: "k"})
			if _, _, err := c.FetchStats(t.Context()); err != nil {
				t.Fatalf("FetchStats: %v", err)
			}
			if gotPath != "/api/user" {
				t.Errorf("request path = %q, want /api/user", gotPath)
			}
		})
	}
}

// A step's path may carry a query string (Redacted's "/ajax.php?action=index"); it
// must reach the tracker as a query, not be escaped into the path.
func TestClientKeepsQueryInPath(t *testing.T) {
	var gotPath, gotQuery string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath, gotQuery = r.URL.Path, r.URL.RawQuery
		io.WriteString(w, `{"uploaded": 1}`)
	}))
	defer srv.Close()

	def := &domain.Definition{
		Slug: "alpha",
		Name: "Alpha",
		Steps: []domain.StepsDef{{
			Name:    "stats",
			Request: domain.RequestDef{Path: "/ajax.php?action=index"},
			Response: domain.ResponseDef{
				Uploaded: &domain.FieldExtractor{Path: domain.StringList{"uploaded"}},
			},
		}},
	}
	c := NewClient(srv.Client(), srv.URL+"/", def, &domain.Credentials{APIKey: "k"})
	if _, _, err := c.FetchStats(t.Context()); err != nil {
		t.Fatalf("FetchStats: %v", err)
	}
	if gotPath != "/ajax.php" || gotQuery != "action=index" {
		t.Errorf("request = %q ? %q, want /ajax.php ? action=index", gotPath, gotQuery)
	}
}
