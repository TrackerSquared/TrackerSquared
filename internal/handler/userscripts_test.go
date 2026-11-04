package handler

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
	userscipts "github.com/TrackerSquared/TrackerSquared/internal/platform/userscripts"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

const userscriptBaseURL = "http://trackersquared.test"

// userscriptServer serves userscripts from a temp dir holding the real base.user.js plus
// the given tracker scripts, with definitions for the given ids (default url
// https://www.<id>.example).
func userscriptServer(t *testing.T, scripts map[string]string, slugs ...string) http.Handler {
	t.Helper()
	dir := t.TempDir()
	base, err := os.ReadFile("../../userscripts/base.user.js")
	if err != nil {
		t.Fatalf("read base.user.js: %v", err)
	}
	files := map[string]string{"base.user.js": string(base)}
	for name, body := range scripts {
		files[name] = body
	}
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatalf("write %s: %v", name, err)
		}
	}
	storage, err := userscipts.NewUserscriptStorage(dir)
	if err != nil {
		t.Fatalf("NewUserscriptStorage: %v", err)
	}
	registry, err := tracker.NewRegistry(t.TempDir(), t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	for _, slug := range slugs {
		def := &domain.Definition{Slug: slug, Name: "Tracker " + slug, DefaultURLs: []string{"https://www." + strings.ToLower(slug) + ".example"}}
		if err := registry.Add(def); err != nil {
			t.Fatalf("add definition %s: %v", slug, err)
		}
	}
	mux := http.NewServeMux()
	NewUserscriptsHandler(service.NewUserscriptService(storage, service.NewDefinitionService(registry), userscriptBaseURL)).RegisterRoutes(mux)
	return mux
}

func serve(h http.Handler, method, path string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, path, nil))
	return rec
}

const trackerScriptBody = "console.log('xyz tracker script')"

var userscriptFiles = map[string]string{
	"xyz.user.js":   "/// Version 2\n/// CooldownMinutes 45\n" + trackerScriptBody + "\n",
	"abc.user.js":   "/// Version 7\n" + trackerScriptBody + "\n",
	"nodef.user.js": "/// Version 1\n" + trackerScriptBody + "\n",
}

// jsVar finds `var <name> = Number("<value>")` in a rendered script.
func jsVar(t *testing.T, script, name string) string {
	t.Helper()
	m := regexp.MustCompile(`var ` + name + ` = Number\("([^"]*)"\)`).FindStringSubmatch(script)
	if m == nil {
		t.Fatalf("no %s in script", name)
	}
	return m[1]
}

// B52: the whole script is rendered: header, settings and tracker script, with no template
// left over.
func assertFullScript(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	assertStatus(t, rec, http.StatusOK)
	body := rec.Body.String()
	for _, want := range []string{"// ==/UserScript==", trackerScriptBody, "// End of Tracker Script"} {
		if !strings.Contains(body, want) {
			t.Fatalf("B52: rendered script is missing %q; got %d bytes: %.300s", want, len(body), body)
		}
	}
	if strings.Contains(body, "{{") || strings.Contains(body, "<no value>") {
		t.Errorf("B52: template left unrendered in script")
	}
	return body
}

func TestUserscriptDefaults(t *testing.T) {
	h := userscriptServer(t, userscriptFiles, "xyz", "abc")
	body := assertFullScript(t, serve(h, http.MethodGet, "/userscripts/xyz.user.js"))

	want := map[string]string{"cooldown_minutes": "45", "cooldown_notif": "5", "retry_count": "3", "backoff_minutes": "60"}
	for name, value := range want {
		if got := jsVar(t, body, name); got != value {
			t.Errorf("%s = %s, want %s", name, got, value)
		}
	}
	if !regexp.MustCompile(`@version\s+\d+\.2\n`).MatchString(body) {
		t.Errorf("version isn't <base>.2 from the tracker script's /// Version 2")
	}
	for _, match := range []string{"*://xyz.example/*", "*://*.xyz.example/*", userscriptBaseURL + "/*"} {
		if !strings.Contains(body, "@match        "+match) {
			t.Errorf("missing @match %s", match)
		}
	}
	if strings.Contains(body, "www.xyz.example") {
		t.Errorf("www. not stripped from match patterns")
	}
	if !strings.Contains(body, "@downloadURL  "+userscriptBaseURL+"/userscripts/xyz.user.js\n") {
		t.Errorf("downloadURL should be the plain script url when no settings are given")
	}

	// no /// CooldownMinutes line: the 30 minute default
	body = assertFullScript(t, serve(h, http.MethodGet, "/userscripts/abc.user.js"))
	if got := jsVar(t, body, "cooldown_minutes"); got != "30" {
		t.Errorf("abc cooldown_minutes = %s, want the default 30", got)
	}
}

// Query settings override the defaults and stay in the update url, so an update keeps them.
func TestUserscriptQueryOverrides(t *testing.T) {
	h := userscriptServer(t, userscriptFiles, "xyz")
	body := assertFullScript(t, serve(h, http.MethodGet, "/userscripts/xyz.user.js?cooldown=10&notifs=2&retries=0&backoff=15"))
	want := map[string]string{"cooldown_minutes": "10", "cooldown_notif": "2", "retry_count": "0", "backoff_minutes": "15"}
	for name, value := range want {
		if got := jsVar(t, body, name); got != value {
			t.Errorf("%s = %s, want %s", name, got, value)
		}
	}
	for _, field := range []string{"@downloadURL", "@updateURL"} {
		m := regexp.MustCompile(field + `\s+(\S+)`).FindStringSubmatch(body)
		if m == nil || !strings.HasPrefix(m[1], userscriptBaseURL+"/userscripts/xyz.user.js?") {
			t.Errorf("%s = %v, want the script url with the settings", field, m)
			continue
		}
		q := strings.SplitN(m[1], "?", 2)[1]
		params := strings.Split(q, "&")
		slices.Sort(params)
		if !slices.Equal(params, []string{"backoff=15", "cooldown=10", "notifs=2", "retries=0"}) {
			t.Errorf("%s settings = %v", field, params)
		}
	}
}

func TestUserscriptRejectsBadRequests(t *testing.T) {
	h := userscriptServer(t, userscriptFiles, "xyz", "abc")
	cases := []struct {
		path string
		want int
	}{
		{"/userscripts/xyz.user.js?cooldown=-1", http.StatusBadRequest},
		{"/userscripts/xyz.user.js?cooldown=abc", http.StatusBadRequest},
		{"/userscripts/xyz.user.js?notifs=1.5", http.StatusBadRequest},
		{"/userscripts/xyz.user.js?retries=-2", http.StatusBadRequest},
		{"/userscripts/xyz.user.js?backoff=soon", http.StatusBadRequest},
		{"/userscripts/xyz.js", http.StatusBadRequest},
		{"/userscripts/nope.user.js", http.StatusNotFound},
		{"/userscripts/nodef.user.js", http.StatusNotFound},
		{"/userscripts/base.user.js", http.StatusNotFound},
	}
	for _, c := range cases {
		t.Run(c.path, func(t *testing.T) {
			if rec := serve(h, http.MethodGet, c.path); rec.Code != c.want {
				t.Errorf("GET status = %d, want %d", rec.Code, c.want)
			}
		})
	}
	for path, want := range map[string]int{
		"/userscripts/xyz.user.js":  http.StatusOK,
		"/userscripts/nope.user.js": http.StatusNotFound,
		"/userscripts/xyz.js":       http.StatusBadRequest,
	} {
		if rec := serve(h, http.MethodHead, path); rec.Code != want {
			t.Errorf("HEAD %s = %d, want %d", path, rec.Code, want)
		}
	}
}

// The listing has every script that has a definition, sorted by name.
func TestListUserscripts(t *testing.T) {
	h := userscriptServer(t, userscriptFiles, "xyz", "abc")
	rec := serve(h, http.MethodGet, "/api/userscripts")
	assertStatus(t, rec, http.StatusOK)
	list := decodeJSON[[]domain.UserscriptMetadata](t, rec)
	var names []string
	for _, s := range list {
		names = append(names, s.Name)
	}
	if !slices.Equal(names, []string{"Tracker abc", "Tracker xyz"}) {
		t.Fatalf("listed %v, want [Tracker abc Tracker xyz]", names)
	}
	if list[1].CooldownMinutes != 45 || list[0].CooldownMinutes != 30 || list[1].BaseURL != userscriptBaseURL {
		t.Errorf("listing = %+v", list)
	}
}

// B52: every shipped userscript renders completely.
func TestShippedUserscriptsRender(t *testing.T) {
	entries, err := os.ReadDir("../../userscripts")
	if err != nil {
		t.Fatalf("read userscripts: %v", err)
	}
	scripts := map[string]string{}
	var slugs []string
	for _, e := range entries {
		slug, ok := strings.CutSuffix(e.Name(), ".user.js")
		if !ok || slug == "base" {
			continue
		}
		body, err := os.ReadFile(filepath.Join("../../userscripts", e.Name()))
		if err != nil {
			t.Fatalf("read %s: %v", e.Name(), err)
		}
		scripts[e.Name()] = string(body)
		slugs = append(slugs, slug)
	}
	h := userscriptServer(t, scripts, slugs...)
	for name := range scripts {
		t.Run(name, func(t *testing.T) {
			rec := serve(h, http.MethodGet, "/userscripts/"+name)
			assertStatus(t, rec, http.StatusOK)
			body := rec.Body.String()
			if !strings.Contains(body, "// End of Tracker Script") || strings.Contains(body, "{{") {
				t.Errorf("B52: %s didn't render completely (%d bytes)", name, len(body))
			}
		})
	}
}
