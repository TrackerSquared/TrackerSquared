package handler

import (
	"context"
	"database/sql"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
	userscipts "github.com/TrackerSquared/TrackerSquared/internal/platform/userscripts"
	"github.com/TrackerSquared/TrackerSquared/internal/repository"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"golang.org/x/crypto/bcrypt"
)

const userscriptBaseURL = "http://trackersquared.test"

// userscriptServer serves userscripts from a temp dir holding the real base.user.js plus
// the given tracker scripts, with definitions and trackers for the given slugs (default
// url https://www.<slug>.example). It sits behind the auth middleware, with the auth
// handler mounted too. A script download that carries no key of its own gets one the
// way the app's install button does: a signed-in POST /api/auth/keys/userscripts for
// the script's tracker, then the download with ?api_key=. Use raw to send a request
// exactly as given.
type userscriptEnv struct {
	t       *testing.T
	auth    *service.AuthService
	db      *sql.DB
	server  http.Handler
	session *http.Cookie
	slugs   []string
}

func newUserscriptEnv(t *testing.T, scripts map[string]string, slugs ...string) *userscriptEnv {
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
	db, err := database.NewDatabase(t.TempDir())
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	trackers := repository.NewTrackerRepository(db)
	for _, slug := range slugs {
		url := "https://www." + strings.ToLower(slug) + ".example"
		def := &domain.Definition{Slug: slug, Name: "Tracker " + slug, DefaultURLs: []string{url}}
		if err := registry.Add(def); err != nil {
			t.Fatalf("add definition %s: %v", slug, err)
		}
		if err := trackers.Create(context.Background(), &domain.Tracker{Name: "Tracker " + slug, URL: url, Slug: slug, IsActive: true}); err != nil {
			t.Fatalf("seed tracker %s: %v", slug, err)
		}
	}
	auth, err := service.NewAuthService(
		repository.NewUsersRepository(db),
		repository.NewSessionsRepository(db),
		repository.NewAPIKeysRepository(db),
		repository.NewTransactor(db),
		bcrypt.MinCost,
	)
	if err != nil {
		t.Fatalf("NewAuthService: %v", err)
	}
	ctx := context.Background()
	if err := auth.CreateUser(ctx, domain.UserWithPassword{Username: authTestUser, Password: authTestPass}); err != nil {
		t.Fatalf("CreateUser: %v", err)
	}
	token, err := auth.Login(ctx, domain.UserWithPassword{Username: authTestUser, Password: authTestPass})
	if err != nil {
		t.Fatalf("Login: %v", err)
	}
	mux := http.NewServeMux()
	cop := http.NewCrossOriginProtection()
	scoped := &MuxWithScope{mux, RequireAuth(auth, cop), cop}
	NewUserscriptsHandler(service.NewUserscriptService(storage, auth, service.NewDefinitionService(registry, nil, nil, nil), userscriptBaseURL)).RegisterRoutes(scoped)
	NewAuthHandler(auth, true).RegisterRoutes(scoped)
	return &userscriptEnv{t: t, auth: auth, db: db, server: mux, session: &http.Cookie{Name: "session", Value: token}, slugs: slugs}
}

// ServeHTTP sends a script download with a freshly made install key, and anything
// else with the session, unless the request already has credentials.
func (e *userscriptEnv) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "" || r.URL.Query().Has("api_key") {
		e.server.ServeHTTP(w, r)
		return
	}
	if file, ok := strings.CutPrefix(r.URL.Path, "/userscripts/"); ok {
		q := r.URL.Query()
		q.Set("api_key", e.installKey(file))
		r.URL.RawQuery = q.Encode()
		e.server.ServeHTTP(w, r)
		return
	}
	if _, err := r.Cookie("session"); err != nil {
		r.AddCookie(e.session)
	}
	e.server.ServeHTTP(w, r)
}

// installKey makes a key for the script's tracker as the install button does. A file
// that isn't a seeded tracker's script gets a key for the first seeded tracker, so the
// request still gets past the middleware to be judged by the handler.
func (e *userscriptEnv) installKey(file string) string {
	e.t.Helper()
	slug, _ := strings.CutSuffix(file, ".user.js")
	if !slices.Contains(e.slugs, slug) {
		if len(e.slugs) == 0 {
			e.t.Fatal("no seeded tracker to make an install key for")
		}
		slug = e.slugs[0]
	}
	return e.newInstallKey(slug, "")
}

// newInstallKey is POST /api/auth/keys/userscripts as the signed-in user.
func (e *userscriptEnv) newInstallKey(slug, userAgent string) string {
	e.t.Helper()
	rec := e.postInstallKey(slug, userAgent)
	assertStatus(e.t, rec, http.StatusCreated)
	return decodeJSON[createdKey](e.t, rec).Key
}

func (e *userscriptEnv) postInstallKey(slug, userAgent string) *httptest.ResponseRecorder {
	e.t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/auth/keys/userscripts", strings.NewReader(`{"slug":"`+slug+`"}`))
	req.Header.Set("Content-Type", "application/json")
	if userAgent != "" {
		req.Header.Set("User-Agent", userAgent)
	}
	req.AddCookie(e.session)
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, req)
	return rec
}

// download fetches a script with the given key and no session.
func (e *userscriptEnv) download(slug, key string) *httptest.ResponseRecorder {
	return e.raw(http.MethodGet, "/userscripts/"+slug+".user.js?api_key="+url.QueryEscape(key))
}

// raw sends the request with no session added.
func (e *userscriptEnv) raw(method, path string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, httptest.NewRequest(method, path, nil))
	return rec
}

func (e *userscriptEnv) keyCount() int {
	e.t.Helper()
	var n int
	if err := e.db.QueryRow(`SELECT COUNT(*) FROM api_keys`).Scan(&n); err != nil {
		e.t.Fatalf("count keys: %v", err)
	}
	return n
}

func userscriptServer(t *testing.T, scripts map[string]string, slugs ...string) http.Handler {
	t.Helper()
	return newUserscriptEnv(t, scripts, slugs...)
}

func serve(h http.Handler, method, path string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, path, nil))
	return rec
}

// embeddedKey is the API key a rendered script sends on ingest.
func embeddedKey(t *testing.T, script string) string {
	t.Helper()
	m := regexp.MustCompile(`"Authorization":\s*"Bearer ([^"]*)"`).FindStringSubmatch(script)
	if m == nil || m[1] == "" {
		t.Fatalf("no API key in the script's Authorization header")
	}
	return m[1]
}

// scriptURL is the @downloadURL or @updateURL of a rendered script.
func scriptURL(t *testing.T, script, field string) string {
	t.Helper()
	m := regexp.MustCompile(field + `\s+(\S+)`).FindStringSubmatch(script)
	if m == nil {
		t.Fatalf("no %s in script", field)
	}
	return m[1]
}

// settingsParams are a script url's query params, minus the one holding the key.
func settingsParams(t *testing.T, rawURL, key string) []string {
	t.Helper()
	_, q, _ := strings.Cut(rawURL, "?")
	var params []string
	keyParams := 0
	for _, p := range strings.Split(q, "&") {
		if p == "" {
			continue
		}
		if _, v, _ := strings.Cut(p, "="); v == key {
			keyParams++
			continue
		}
		params = append(params, p)
	}
	if keyParams != 1 {
		t.Errorf("%s carries the key %d times, want once", rawURL, keyParams)
	}
	slices.Sort(params)
	return params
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
	// A template error part way through still sends a 200 with a cut-off script.
	if !strings.HasSuffix(strings.TrimSpace(body), "})();") {
		t.Fatalf("B52: rendered script is cut short: ...%s", body[max(0, len(body)-200):])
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
	// D3: no settings given, so the update url carries only the key.
	for _, field := range []string{"@downloadURL", "@updateURL"} {
		u := scriptURL(t, body, field)
		if !strings.HasPrefix(u, userscriptBaseURL+"/userscripts/xyz.user.js?") {
			t.Errorf("%s = %s, want the script url", field, u)
		}
		if params := settingsParams(t, u, embeddedKey(t, body)); len(params) != 0 {
			t.Errorf("%s has settings %v, want none", field, params)
		}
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
		u := scriptURL(t, body, field)
		if !strings.HasPrefix(u, userscriptBaseURL+"/userscripts/xyz.user.js?") {
			t.Errorf("%s = %s, want the script url with the settings", field, u)
			continue
		}
		params := settingsParams(t, u, embeddedKey(t, body))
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
			if !strings.Contains(body, "// End of Tracker Script") || strings.Contains(body, "{{") || !strings.HasSuffix(strings.TrimSpace(body), "})();") {
				t.Errorf("B52: %s didn't render completely (%d bytes)", name, len(body))
			}
		})
	}
}

// ---- API keys (D2, D3) ----

var keySlugs = []string{"xyz", "abc"}

// D2: installing makes a new ingest-only key for that tracker, recorded against the
// browser's User-Agent, and the download embeds exactly that key.
func TestUserscriptInstallKeyIsEmbeddedInTheDownload(t *testing.T) {
	e := newUserscriptEnv(t, userscriptFiles, keySlugs...)
	key := e.newInstallKey("xyz", "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0")
	body := assertFullScript(t, e.download("xyz", key))

	if got := embeddedKey(t, body); got != key {
		t.Errorf("embedded key = %q, want the install key %q", got, key)
	}
	scopes, slug, err := e.auth.ValidateKey(context.Background(), key)
	if err != nil {
		t.Fatalf("install key doesn't validate: %v", err)
	}
	if _, ok := scopes[domain.IngestScope]; !ok || len(scopes) != 1 {
		t.Errorf("install key scopes = %v, want only %s", scopes.String(), domain.IngestScope)
	}
	if slug == nil || *slug != "xyz" {
		t.Errorf("install key slug = %v, want xyz", slug)
	}

	keys, err := e.auth.GetKeys(context.Background())
	if err != nil || len(keys) != 1 {
		t.Fatalf("keys = %v, %v; want the one new key", keys, err)
	}
	if keys[0].Device == nil || *keys[0].Device == "" {
		t.Errorf("device = %v, want something from the User-Agent", keys[0].Device)
	}
}

// D2: every install is its own key, so each device can be revoked alone; downloading
// is idempotent and never makes a key.
func TestUserscriptEachInstallGetsItsOwnKey(t *testing.T) {
	e := newUserscriptEnv(t, userscriptFiles, keySlugs...)
	first := e.newInstallKey("xyz", "")
	second := e.newInstallKey("xyz", "")
	if first == second {
		t.Error("two installs made the same key")
	}
	for range 2 {
		assertFullScript(t, e.download("xyz", first))
	}
	if n := e.keyCount(); n != 2 {
		t.Errorf("keys = %d, want 2: downloads mustn't make keys", n)
	}
}

// A signed-in download with no key is refused: the key has to be made first.
func TestUserscriptSessionDownloadWithoutKeyIsRefused(t *testing.T) {
	e := newUserscriptEnv(t, userscriptFiles, keySlugs...)
	req := httptest.NewRequest(http.MethodGet, "/userscripts/xyz.user.js", nil)
	req.AddCookie(e.session)
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, req)
	assertStatus(t, rec, http.StatusBadRequest)
	if n := e.keyCount(); n != 0 {
		t.Errorf("keys = %d, want 0", n)
	}
}

// D3: the update url works with no session, embeds the same key and makes no new one.
func TestUserscriptUpdateURLReusesKey(t *testing.T) {
	e := newUserscriptEnv(t, userscriptFiles, keySlugs...)
	body := assertFullScript(t, serve(e, http.MethodGet, "/userscripts/xyz.user.js?cooldown=10"))
	key := embeddedKey(t, body)

	for _, field := range []string{"@updateURL", "@downloadURL"} {
		path := strings.TrimPrefix(scriptURL(t, body, field), userscriptBaseURL)
		updated := assertFullScript(t, e.raw(http.MethodGet, path))
		if got := embeddedKey(t, updated); got != key {
			t.Errorf("%s embedded %q, want the same key %q", field, got, key)
		}
		if got := jsVar(t, updated, "cooldown_minutes"); got != "10" {
			t.Errorf("%s lost the settings: cooldown_minutes = %s", field, got)
		}
	}
	if n := e.keyCount(); n != 1 {
		t.Errorf("keys = %d, want 1: updates mustn't make new keys", n)
	}
}

// A key belongs to a tracker the user has added. With a definition but no tracker
// there's nothing for the script to send data to, so the tracker isn't found (89e88b8).
func TestUserscriptInstallKeyForTrackerNotAddedIsNotFound(t *testing.T) {
	e := newUserscriptEnv(t, userscriptFiles, keySlugs...)
	if _, err := e.db.Exec(`DELETE FROM trackers WHERE slug = 'xyz'`); err != nil {
		t.Fatalf("delete tracker: %v", err)
	}
	assertStatus(t, e.postInstallKey("xyz", ""), http.StatusNotFound)
	if n := e.keyCount(); n != 0 {
		t.Errorf("keys = %d, want 0", n)
	}
}

// Slugs are case-insensitive, so an install key asked for as "XYZ" belongs to tracker
// xyz and must download xyz's script. Either that, or the request is refused.
func TestUserscriptInstallKeyIgnoresSlugCase(t *testing.T) {
	e := newUserscriptEnv(t, userscriptFiles, keySlugs...)
	rec := e.postInstallKey("XYZ", "")
	if rec.Code != http.StatusCreated {
		return // refusing a non-canonical slug is fine too
	}
	key := decodeJSON[createdKey](t, rec).Key
	assertFullScript(t, e.download("xyz", key))
}

func TestUserscriptDownloadNeedsCredentials(t *testing.T) {
	e := newUserscriptEnv(t, userscriptFiles, keySlugs...)
	assertStatus(t, e.raw(http.MethodGet, "/userscripts/xyz.user.js"), http.StatusUnauthorized)
	if n := e.keyCount(); n != 0 {
		t.Errorf("keys = %d, want 0", n)
	}
}

func TestUserscriptDownloadRejectsBadKeys(t *testing.T) {
	e := newUserscriptEnv(t, userscriptFiles, keySlugs...)
	ctx := context.Background()
	abcKey := embeddedKey(t, assertFullScript(t, serve(e, http.MethodGet, "/userscripts/abc.user.js")))
	_, fullKey, err := e.auth.CreateKey(ctx, "script", []string{string(domain.TrackersReadScope)})
	if err != nil {
		t.Fatalf("CreateKey: %v", err)
	}
	revokedID, revoked, err := e.auth.CreateUserscriptKey(ctx, "xyz", "old laptop")
	if err != nil {
		t.Fatalf("CreateUserscriptKey: %v", err)
	}
	if err := e.auth.DeleteKey(ctx, revokedID); err != nil {
		t.Fatalf("DeleteKey: %v", err)
	}
	before := e.keyCount()

	cases := []struct {
		name string
		key  string
		want int
	}{
		{"garbage", "nope", http.StatusUnauthorized},
		{"revoked", revoked, http.StatusUnauthorized},
		{"another tracker's key", abcKey, http.StatusForbidden},
		{"key without ingest scope", fullKey, http.StatusForbidden},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			rec := e.raw(http.MethodGet, "/userscripts/xyz.user.js?api_key="+url.QueryEscape(c.key))
			assertStatus(t, rec, c.want)
			if strings.Contains(rec.Body.String(), "Bearer") {
				t.Error("a refused download still returned a script")
			}
		})
	}
	if n := e.keyCount(); n != before {
		t.Errorf("keys = %d, want %d: refused downloads mustn't make keys", n, before)
	}
}
