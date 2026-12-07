package prowlarr_test

import (
	"encoding/json"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/prowlarr"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestProwlarr_SendBulkRequest_Mock(t *testing.T) {
	boolPtr := func(b bool) *bool { return &b }
	int64Ptr := func(i int64) *int64 { return &i }

	tests := []struct {
		name                 string
		requestBody          prowlarr.BulkRequestBody
		expectedIDs          []int64
		expectedEnable       *bool
		expectedAppProfileID *int64
		expectedPriority     *int64
	}{
		{
			name: "disable indexer",
			requestBody: prowlarr.BulkRequestBody{
				IDs:    []int64{35},
				Enable: boolPtr(false),
			},
			expectedIDs:    []int64{35},
			expectedEnable: boolPtr(false),
		},
		{
			name: "enable indexer",
			requestBody: prowlarr.BulkRequestBody{
				IDs:    []int64{42},
				Enable: boolPtr(true),
			},
			expectedIDs:    []int64{42},
			expectedEnable: boolPtr(true),
		},
		{
			name: "set sync profile",
			requestBody: prowlarr.BulkRequestBody{
				IDs:          []int64{42},
				AppProfileID: int64Ptr(2),
			},
			expectedIDs:          []int64{42},
			expectedAppProfileID: int64Ptr(2),
		},
		{
			name: "set priority",
			requestBody: prowlarr.BulkRequestBody{
				IDs:      []int64{42, 43},
				Priority: int64Ptr(10),
			},
			expectedIDs:      []int64{42, 43},
			expectedPriority: int64Ptr(10),
		},
		{
			// zero is a value the caller chose, so it is sent rather than dropped
			name: "set priority to zero",
			requestBody: prowlarr.BulkRequestBody{
				IDs:      []int64{42},
				Priority: int64Ptr(0),
			},
			expectedIDs:      []int64{42},
			expectedPriority: int64Ptr(0),
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var capturedMethod, capturedPath, capturedApiKey, capturedContentType string
			var capturedBody struct {
				IDs          []int64 `json:"ids"`
				Enable       *bool   `json:"enable"`
				AppProfileID *int64  `json:"appProfileId"`
				Priority     *int64  `json:"priority"`
			}

			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				capturedMethod = r.Method
				capturedPath = r.URL.Path
				capturedApiKey = r.Header.Get("X-Api-Key")
				capturedContentType = r.Header.Get("Content-Type")

				body, _ := io.ReadAll(r.Body)
				_ = json.Unmarshal(body, &capturedBody)

				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusOK)
				w.Write([]byte(`{}`))
			}))
			defer server.Close()

			p := prowlarr.NewProwlarr(server.URL, "mock-api-key")

			err := p.SendBulkRequest(t.Context(), tt.requestBody)
			if err != nil {
				t.Fatalf("SendBulkRequest() returned error: %v", err)
			}

			if capturedMethod != http.MethodPut {
				t.Errorf("expected HTTP method PUT, got %s", capturedMethod)
			}
			if capturedPath != "/api/v1/indexer/bulk" {
				t.Errorf("expected path /api/v1/indexer/bulk, got %s", capturedPath)
			}
			if capturedApiKey != "mock-api-key" {
				t.Errorf("expected X-Api-Key 'mock-api-key', got '%s'", capturedApiKey)
			}
			if capturedContentType != "application/json" {
				t.Errorf("expected Content-Type 'application/json', got '%s'", capturedContentType)
			}
			if len(capturedBody.IDs) != len(tt.expectedIDs) {
				t.Fatalf("expected %d IDs in request body, got %d", len(tt.expectedIDs), len(capturedBody.IDs))
			}
			for i, id := range tt.expectedIDs {
				if capturedBody.IDs[i] != id {
					t.Errorf("expected ID %d, got %d", id, capturedBody.IDs[i])
				}
			}
			if tt.expectedEnable != nil {
				if capturedBody.Enable == nil || *capturedBody.Enable != *tt.expectedEnable {
					t.Errorf("expected enable=%v, got %v", *tt.expectedEnable, capturedBody.Enable)
				}
			}
			if tt.expectedAppProfileID != nil {
				if capturedBody.AppProfileID == nil || *capturedBody.AppProfileID != *tt.expectedAppProfileID {
					t.Errorf("expected appProfileId=%v, got %v", *tt.expectedAppProfileID, capturedBody.AppProfileID)
				}
			}
			if tt.expectedPriority != nil {
				if capturedBody.Priority == nil || *capturedBody.Priority != *tt.expectedPriority {
					t.Errorf("expected priority=%v, got %v", *tt.expectedPriority, capturedBody.Priority)
				}
			} else if capturedBody.Priority != nil {
				t.Errorf("priority = %v, want it left out when not asked for", *capturedBody.Priority)
			}
		})
	}

	t.Run("server error returns error", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusInternalServerError)
		}))
		defer server.Close()

		p := prowlarr.NewProwlarr(server.URL, "mock-api-key")
		err := p.SendBulkRequest(t.Context(), prowlarr.BulkRequestBody{IDs: []int64{1}})
		if !errors.Is(err, domain.ErrUpstreamUnreachable) {
			t.Fatalf("err = %v, want ErrUpstreamUnreachable", err)
		}
		if errors.Is(err, domain.ErrBadRequest) {
			t.Errorf("err = %v, a 500 is not a bad request", err)
		}
	})

	t.Run("refusal is a bad request with prowlarr's message", func(t *testing.T) {
		cases := []struct {
			name, body, want string
		}{
			{"validation failures", `[{"errorMessage":"first problem"},{"errorMessage":"second problem"}]`, "first problem; second problem"},
			{"error object", `{"message":"no such profile","description":"stack trace"}`, "no such profile"},
			{"plain text", "  nope  ", "nope"},
			{"empty body", "", "400 Bad Request"},
		}
		for _, c := range cases {
			t.Run(c.name, func(t *testing.T) {
				server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					w.WriteHeader(http.StatusBadRequest)
					io.WriteString(w, c.body)
				}))
				defer server.Close()

				p := prowlarr.NewProwlarr(server.URL, "mock-api-key")
				err := p.SendBulkRequest(t.Context(), prowlarr.BulkRequestBody{IDs: []int64{1}})
				if !errors.Is(err, domain.ErrBadRequest) {
					t.Fatalf("err = %v, want ErrBadRequest", err)
				}
				if errors.Is(err, domain.ErrUpstreamUnreachable) {
					t.Errorf("err = %v, prowlarr was reached", err)
				}
				if !strings.Contains(err.Error(), c.want) {
					t.Errorf("err = %q, want it to contain %q", err, c.want)
				}
			})
		}
	})
}

func TestProwlarr_GetIndexersWithCredentials_Mock(t *testing.T) {
	// The shape Prowlarr's GET /api/v1/indexer returns: the indexer's own fields at the
	// top level, settings (including secrets) in "fields". An unset setting has no value.
	mockResponseJSON := `[
		{
			"id": 3,
			"name": "AlphaTracker",
			"enable": true,
			"appProfileId": 1,
			"priority": 10,
			"indexerUrls": ["https://alphatracker.example.com/"],
			"fields": [
				{"name": "baseUrl", "value": "https://alphatracker.example.com/"},
				{"name": "apikey", "value": "alpha-secret-key"}
			]
		},
		{
			"id": 7,
			"name": "BetaTracker",
			"enable": false,
			"appProfileId": 2,
			"indexerUrls": ["https://betatracker.example.com/", "https://beta-mirror.example.com/"],
			"fields": [
				{"name": "apikey", "value": "beta-secret-key"}
			]
		},
		{
			"id": 9,
			"name": "NoKeyTracker",
			"indexerUrls": ["https://nokey.example.com/"],
			"fields": [
				{"name": "baseUrl"},
				{"name": "apikey"},
				{"name": "username", "value": null}
			]
		}
	]`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			t.Errorf("expected GET, got %s", r.Method)
		}
		if r.URL.Path != "/api/v1/indexer" {
			t.Errorf("expected /api/v1/indexer, got %s", r.URL.Path)
		}
		if r.Header.Get("X-Api-Key") != "valid-test-key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(mockResponseJSON))
	}))
	defer server.Close()

	t.Run("parses every indexer with its credentials", func(t *testing.T) {
		p := prowlarr.NewProwlarr(server.URL, "valid-test-key")
		indexers, err := p.GetIndexersWithCredentials(t.Context())
		if err != nil {
			t.Fatalf("GetIndexersWithCredentials() returned error: %v", err)
		}
		if len(indexers) != 3 {
			t.Fatalf("got %d indexers, want 3 (indexers without credentials are still returned)", len(indexers))
		}

		alpha := indexers[0]
		if alpha.ID != 3 || alpha.Name != "AlphaTracker" || !alpha.Enable || alpha.AppProfileID != 1 {
			t.Errorf("indexer[0] = %+v, want id 3, name AlphaTracker, enabled, profile 1", alpha.Indexer)
		}
		if alpha.Priority != 10 {
			t.Errorf("indexer[0] priority = %d, want 10", alpha.Priority)
		}
		if len(alpha.URLs) != 1 || alpha.URLs[0] != "https://alphatracker.example.com/" {
			t.Errorf("indexer[0] urls = %v", alpha.URLs)
		}
		if alpha.BaseURL != "https://alphatracker.example.com/" {
			t.Errorf("indexer[0] base url = %q, want the baseUrl setting", alpha.BaseURL)
		}
		if alpha.Credentials.APIKey != "alpha-secret-key" {
			t.Errorf("indexer[0] api key = %q, want alpha-secret-key", alpha.Credentials.APIKey)
		}

		beta := indexers[1]
		if beta.ID != 7 || beta.Enable || len(beta.URLs) != 2 || beta.Credentials.APIKey != "beta-secret-key" {
			t.Errorf("indexer[1] = %+v, creds api key %q", beta.Indexer, beta.Credentials.APIKey)
		}
	})

	t.Run("an unset setting is not a credential", func(t *testing.T) {
		p := prowlarr.NewProwlarr(server.URL, "valid-test-key")
		indexers, err := p.GetIndexersWithCredentials(t.Context())
		if err != nil {
			t.Fatalf("GetIndexersWithCredentials() returned error: %v", err)
		}
		if len(indexers) != 3 {
			t.Fatalf("got %d indexers, want 3", len(indexers))
		}
		if indexers[2].BaseURL != "" {
			t.Errorf("unset baseUrl read as %q, want empty", indexers[2].BaseURL)
		}
		c := indexers[2].Credentials
		if c.APIKey != "" || c.Username != "" {
			t.Errorf("unset fields read as api key %q, username %q; want both empty", c.APIKey, c.Username)
		}
	})

	t.Run("credentials never appear in JSON", func(t *testing.T) {
		p := prowlarr.NewProwlarr(server.URL, "valid-test-key")
		indexers, err := p.GetIndexersWithCredentials(t.Context())
		if err != nil {
			t.Fatalf("GetIndexersWithCredentials() returned error: %v", err)
		}
		out, err := json.Marshal(indexers)
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		if strings.Contains(string(out), "secret-key") {
			t.Errorf("marshalled indexers contain an api key: %s", out)
		}
	})

	t.Run("unauthorized status code maps to ErrInvalidCredentials", func(t *testing.T) {
		p := prowlarr.NewProwlarr(server.URL, "wrong-key")
		_, err := p.GetIndexersWithCredentials(t.Context())
		if !errors.Is(err, domain.ErrInvalidCredentials) {
			t.Errorf("expected domain.ErrInvalidCredentials, got: %v", err)
		}
	})

	t.Run("unconfigured client returns ErrNotConfigured", func(t *testing.T) {
		p := prowlarr.NewProwlarr("", "")
		_, err := p.GetIndexersWithCredentials(t.Context())
		if !errors.Is(err, domain.ErrNotConfigured) {
			t.Errorf("expected domain.ErrNotConfigured, got: %v", err)
		}
	})
}

func TestProwlarr_GetSyncProfiles_Mock(t *testing.T) {
	mockResponseJSON := `[
		{
			"name": "Standard",
			"enableRss": true,
			"enableAutomaticSearch": true,
			"enableInteractiveSearch": true,
			"minimumSeeders": 1,
			"id": 1
		},
		{
			"name": "Interactive Only",
			"enableRss": false,
			"enableAutomaticSearch": false,
			"enableInteractiveSearch": true,
			"minimumSeeders": 1,
			"id": 2
		},
		{
			"name": "Searches Only",
			"enableRss": false,
			"enableAutomaticSearch": true,
			"enableInteractiveSearch": true,
			"minimumSeeders": 1,
			"id": 4
		},
		{
			"name": "Auto Search Only",
			"enableRss": false,
			"enableAutomaticSearch": true,
			"enableInteractiveSearch": false,
			"minimumSeeders": 1,
			"id": 5
		}
	]`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			t.Errorf("expected GET, got %s", r.Method)
		}
		if r.URL.Path != "/api/v1/appprofile" {
			t.Errorf("expected /api/v1/appprofile, got %s", r.URL.Path)
		}
		if r.Header.Get("X-Api-Key") != "valid-test-key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(mockResponseJSON))
	}))
	defer server.Close()

	t.Run("successful fetch and parsing of sync profiles", func(t *testing.T) {
		p := prowlarr.NewProwlarr(server.URL, "valid-test-key")
		profiles, err := p.GetSyncProfiles(t.Context())
		if err != nil {
			t.Fatalf("GetSyncProfiles() returned error: %v", err)
		}

		if len(profiles) != 4 {
			t.Fatalf("expected 4 profiles, got %d", len(profiles))
		}

		expected := []domain.SyncProfile{
			{
				ID:                      1,
				Name:                    "Standard",
				EnableRSS:               true,
				EnableAutomaticSearch:   true,
				EnableInteractiveSearch: true,
				MinimumSeeders:          1,
			},
			{
				ID:                      2,
				Name:                    "Interactive Only",
				EnableRSS:               false,
				EnableAutomaticSearch:   false,
				EnableInteractiveSearch: true,
				MinimumSeeders:          1,
			},
			{
				ID:                      4,
				Name:                    "Searches Only",
				EnableRSS:               false,
				EnableAutomaticSearch:   true,
				EnableInteractiveSearch: true,
				MinimumSeeders:          1,
			},
			{
				ID:                      5,
				Name:                    "Auto Search Only",
				EnableRSS:               false,
				EnableAutomaticSearch:   true,
				EnableInteractiveSearch: false,
				MinimumSeeders:          1,
			},
		}

		for i, exp := range expected {
			if profiles[i] != exp {
				t.Errorf("profile[%d]: expected %+v, got %+v", i, exp, profiles[i])
			}
		}
	})

	t.Run("unauthorized status code maps to ErrInvalidCredentials", func(t *testing.T) {
		p := prowlarr.NewProwlarr(server.URL, "wrong-key")
		_, err := p.GetSyncProfiles(t.Context())
		if err != domain.ErrInvalidCredentials {
			t.Errorf("expected domain.ErrInvalidCredentials, got: %v", err)
		}
	})
}

func TestProwlarr_GetIndexersFromTrackerID_Mock(t *testing.T) {
	const allIndexersJSON = `[
		{"id": 1, "name": "Alpha", "enable": true, "priority": 25},
		{"id": 2, "name": "Bravo", "enable": false, "priority": 10},
		{"id": 3, "name": "Charlie", "enable": true, "priority": 50}
	]`

	newServer := func(t *testing.T, status int, body string) (*httptest.Server, *int) {
		t.Helper()
		requests := 0
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			requests++
			if r.Method != http.MethodGet {
				t.Errorf("expected GET, got %s", r.Method)
			}
			if r.URL.Path != "/api/v1/indexer" {
				t.Errorf("expected /api/v1/indexer, got %s", r.URL.Path)
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			w.Write([]byte(body))
		}))
		t.Cleanup(server.Close)
		return server, &requests
	}

	t.Run("one request finds every linked indexer, in link order", func(t *testing.T) {
		server, requests := newServer(t, http.StatusOK, allIndexersJSON)
		p := prowlarr.NewProwlarr(server.URL, "key")

		got, err := p.GetIndexersFromTrackerID(t.Context(), []int64{3, 1})
		if err != nil {
			t.Fatalf("GetIndexersFromTrackerID() returned error: %v", err)
		}
		if *requests != 1 {
			t.Errorf("expected 1 request to Prowlarr, got %d", *requests)
		}
		if len(got.Indexers) != 2 || got.Indexers[0].ID != 3 || got.Indexers[1].ID != 1 {
			t.Fatalf("expected indexers [3 1], got %+v", got.Indexers)
		}
		if got.Indexers[0].Name != "Charlie" || got.Indexers[0].Priority != 50 {
			t.Errorf("expected Charlie with priority 50, got %+v", got.Indexers[0])
		}
		if len(got.MissingIDs) != 0 {
			t.Errorf("expected no missing IDs, got %v", got.MissingIDs)
		}
	})

	t.Run("linked IDs Prowlarr no longer has are reported missing", func(t *testing.T) {
		server, requests := newServer(t, http.StatusOK, allIndexersJSON)
		p := prowlarr.NewProwlarr(server.URL, "key")

		got, err := p.GetIndexersFromTrackerID(t.Context(), []int64{99, 2, 42})
		if err != nil {
			t.Fatalf("GetIndexersFromTrackerID() returned error: %v", err)
		}
		if *requests != 1 {
			t.Errorf("expected 1 request to Prowlarr, got %d", *requests)
		}
		if len(got.Indexers) != 1 || got.Indexers[0].ID != 2 {
			t.Errorf("expected indexers [2], got %+v", got.Indexers)
		}
		if len(got.MissingIDs) != 2 || got.MissingIDs[0] != 99 || got.MissingIDs[1] != 42 {
			t.Errorf("expected missing IDs [99 42], got %v", got.MissingIDs)
		}
	})

	t.Run("no linked IDs makes no request and returns empty lists", func(t *testing.T) {
		server, requests := newServer(t, http.StatusOK, allIndexersJSON)
		p := prowlarr.NewProwlarr(server.URL, "key")

		got, err := p.GetIndexersFromTrackerID(t.Context(), nil)
		if err != nil {
			t.Fatalf("GetIndexersFromTrackerID() returned error: %v", err)
		}
		if *requests != 0 {
			t.Errorf("expected no requests to Prowlarr, got %d", *requests)
		}
		if got.Indexers == nil || got.MissingIDs == nil || len(got.Indexers) != 0 || len(got.MissingIDs) != 0 {
			t.Errorf("expected empty non-nil lists, got %+v", got)
		}
	})

	t.Run("upstream error is an integration failure", func(t *testing.T) {
		server, _ := newServer(t, http.StatusInternalServerError, "")
		p := prowlarr.NewProwlarr(server.URL, "key")

		_, err := p.GetIndexersFromTrackerID(t.Context(), []int64{1})
		if !errors.Is(err, domain.ErrIntegrationFailed) {
			t.Errorf("expected ErrIntegrationFailed, got %v", err)
		}
	})

	t.Run("unconfigured with links is not configured", func(t *testing.T) {
		p := prowlarr.NewProwlarr("", "")

		_, err := p.GetIndexersFromTrackerID(t.Context(), []int64{1})
		if !errors.Is(err, domain.ErrNotConfigured) {
			t.Errorf("expected ErrNotConfigured, got %v", err)
		}
	})
}
