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
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var capturedMethod, capturedPath, capturedApiKey, capturedContentType string
			var capturedBody struct {
				IDs          []int64 `json:"ids"`
				Enable       *bool   `json:"enable"`
				AppProfileID *int64  `json:"appProfileId"`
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

func TestProwlarr_GetTrackers_Mock(t *testing.T) {
	mockResponseJSON := `[
		{
			"name": "AlphaTracker",
			"indexerUrls": ["https://alphatracker.example.com"],
			"fields": [
				{"name": "apikey", "value": "alpha-secret-key"}
			]
		},
		{
			"name": "BetaTracker",
			"indexerUrls": ["https://betatracker.example.com"],
			"fields": [
				{"name": "apikey", "value": "beta-secret-key"}
			]
		},
		{
			"name": "IncompleteTrackerMissingKey",
			"indexerUrls": ["https://incomplete.example.com"],
			"fields": []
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
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(mockResponseJSON))
	}))
	defer server.Close()

	t.Run("successful fetch and parsing", func(t *testing.T) {
		p := prowlarr.NewProwlarr(server.URL, "valid-test-key")
		trackers, creds, err := p.GetTrackers(t.Context())
		if err != nil {
			t.Fatalf("GetTrackers() returned error: %v", err)
		}

		// 3rd item in mockResponseJSON is missing apikey, so parseTracker skips it
		if len(trackers) != 2 || len(creds) != 2 {
			t.Fatalf("expected 2 parsed trackers, got %d trackers, %d creds", len(trackers), len(creds))
		}

		if trackers[0].Name != "AlphaTracker" || trackers[0].URL != "https://alphatracker.example.com" {
			t.Errorf("unexpected tracker[0]: %+v", trackers[0])
		}
		if creds[0].APIKey != "alpha-secret-key" {
			t.Errorf("unexpected creds[0]: %+v", creds[0])
		}
	})

	t.Run("unauthorized status code maps to ErrInvalidCredentials", func(t *testing.T) {
		p := prowlarr.NewProwlarr(server.URL, "wrong-key")
		_, _, err := p.GetTrackers(t.Context())
		if err != domain.ErrInvalidCredentials {
			t.Errorf("expected domain.ErrInvalidCredentials, got: %v", err)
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
