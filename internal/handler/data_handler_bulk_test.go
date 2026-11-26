package handler

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
	"github.com/TrackerSquared/TrackerSquared/internal/repository"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"
)

var bulkBase = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

type bulkEnv struct {
	mux  http.Handler
	db   *sql.DB
	repo *repository.DataPointRepository
	t1   string
}

func setupBulk(t *testing.T) *bulkEnv {
	t.Helper()
	db, err := database.NewDatabase(t.TempDir())
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { db.Close() })

	const t1 = "t"
	if _, err := db.Exec(`INSERT INTO trackers (name, url, slug) VALUES ('t', 'https://t.example', ?)`, t1); err != nil {
		t.Fatalf("insert tracker: %v", err)
	}

	registry, err := tracker.NewRegistry(t.TempDir(), t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	transactor := repository.NewTransactor(db)
	dpRepo := repository.NewDataPointRepository(db, transactor)
	trackerSvc := service.NewTrackerService(repository.NewTrackerRepository(db), nil, registry, nil, nil, nil, transactor)
	// no targets exist here, so the target check after each change has nothing to evaluate
	targetSvc := service.NewTargetService(repository.NewTargetRepository(db), nil, trackerSvc, nil)
	dpSvc := service.NewDataPointService(dpRepo, trackerSvc, nil, nil, nil, nil, transactor, targetSvc)

	mux := http.NewServeMux()
	NewDataHandler(dpSvc, nil, nil, service.NewEventBroker[domain.Event]()).RegisterRoutes(&MuxWithScope{mux, asSession, http.NewCrossOriginProtection()})
	return &bulkEnv{mux: mux, db: db, repo: dpRepo, t1: t1}
}

func (e *bulkEnv) create(t *testing.T, ts time.Time, source domain.DataSource) {
	t.Helper()
	up := int64(100)
	err := e.repo.Create(context.Background(), &domain.DataPoint{
		TrackerSlug: e.t1, Timestamp: ts, DataSource: source, Upload: &up,
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
}

func (e *bulkEnv) rowCount(t *testing.T) int {
	t.Helper()
	var n int
	if err := e.db.QueryRow(`SELECT COUNT(*) FROM data_points`).Scan(&n); err != nil {
		t.Fatalf("count: %v", err)
	}
	return n
}

func (e *bulkEnv) post(t *testing.T, body any) *httptest.ResponseRecorder {
	t.Helper()
	b, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/data/bulk", bytes.NewReader(b))
	rec := httptest.NewRecorder()
	e.mux.ServeHTTP(rec, req)
	return rec
}

func pk(trackerSlug string, ts time.Time, source domain.DataSource) domain.DataPK {
	return domain.DataPK{TrackerSlug: trackerSlug, Timestamp: ts, DataSource: source}
}

func TestBulkDataUpdateSuccessReturnsCount(t *testing.T) {
	qui := domain.QuiSource
	tests := []struct {
		name      string
		body      func(e *bulkEnv) BulkUpdateReqest
		wantCount int
		wantRows  int // rows left in data_points afterwards (3 seeded)
	}{
		{"delete", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: Delete, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.APISource), pk(e.t1, bulkBase.Add(time.Hour), domain.APISource),
			}}
		}, 2, 1},
		{"clear_fields", func(e *bulkEnv) BulkUpdateReqest {
			// clearing the only populated field empties the rows, so they're deleted too
			return BulkUpdateReqest{Action: ClearFields, Fields: []string{"upload"}, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.APISource), pk(e.t1, bulkBase.Add(time.Hour), domain.APISource),
				pk(e.t1, bulkBase.Add(2*time.Hour), domain.APISource),
			}}
		}, 3, 0},
		{"change_source", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: ChangeSource, Source: &qui, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.APISource),
			}}
		}, 1, 3},
		{"empty points", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: Delete, Points: []domain.DataPK{}}
		}, 0, 3},
		{"empty points clear_fields", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: ClearFields, Fields: []string{"upload"}, Points: []domain.DataPK{}}
		}, 0, 3},
		{"empty points change_source", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: ChangeSource, Source: &qui, Points: []domain.DataPK{}}
		}, 0, 3},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			e := setupBulk(t)
			for i := range 3 {
				e.create(t, bulkBase.Add(time.Duration(i)*time.Hour), domain.APISource)
			}

			rec := e.post(t, tt.body(e))
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
				t.Errorf("Content-Type = %q", ct)
			}
			var resp struct {
				Count *int `json:"count"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
				t.Fatalf("decode %s: %v", rec.Body, err)
			}
			if resp.Count == nil {
				t.Fatalf("response missing count: %s", rec.Body)
			}
			if *resp.Count != tt.wantCount {
				t.Errorf("count = %d, want %d", *resp.Count, tt.wantCount)
			}
			if got := e.rowCount(t); got != tt.wantRows {
				t.Errorf("rows left = %d, want %d", got, tt.wantRows)
			}
		})
	}
}

// rows dumps the key and upload of every data point, so a test can tell a source change
// or cleared field apart from "nothing happened".
func (e *bulkEnv) rows(t *testing.T) []string {
	t.Helper()
	rows, err := e.db.Query(`SELECT tracker_slug, timestamp, source, quote(upload) FROM data_points ORDER BY 1, 2, 3`)
	if err != nil {
		t.Fatalf("rows: %v", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var id, ts, source, upload string
		if err := rows.Scan(&id, &ts, &source, &upload); err != nil {
			t.Fatalf("rows scan: %v", err)
		}
		out = append(out, fmt.Sprintf("%s|%s|%s|%s", id, ts, source, upload))
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("rows: %v", err)
	}
	return out
}

// The same point twice in one request is a malformed request, whatever the action: it is
// rejected up front and nothing is changed.
func TestBulkDataUpdateRejectsDuplicatePoints(t *testing.T) {
	qui := domain.QuiSource
	// the same instant written in another zone is still the same point
	sameInstant := bulkBase.In(time.FixedZone("UTC+2", 2*60*60))
	tests := []struct {
		name string
		body func(e *bulkEnv) BulkUpdateReqest
	}{
		{"delete", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: Delete, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.APISource), pk(e.t1, bulkBase.Add(time.Hour), domain.APISource), pk(e.t1, bulkBase, domain.APISource),
			}}
		}},
		{"delete same instant other zone", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: Delete, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.APISource), pk(e.t1, sameInstant, domain.APISource),
			}}
		}},
		{"clear_fields", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: ClearFields, Fields: []string{"upload"}, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.APISource), pk(e.t1, bulkBase, domain.APISource),
			}}
		}},
		{"change_source", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: ChangeSource, Source: &qui, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.APISource), pk(e.t1, bulkBase, domain.APISource),
			}}
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			e := setupBulk(t)
			e.create(t, bulkBase, domain.APISource)
			e.create(t, bulkBase.Add(time.Hour), domain.APISource)
			before := e.rows(t)

			rec := e.post(t, tt.body(e))
			if rec.Code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400; body: %s", rec.Code, rec.Body)
			}
			if after := e.rows(t); !slices.Equal(before, after) {
				t.Errorf("rows changed on rejected request\nbefore: %v\nafter:  %v", before, after)
			}
		})
	}
}

type bulkFailure struct {
	FailedPoint *domain.DataPK `json:"failed_point"`
	Error       *string        `json:"error"`
}

func TestBulkDataUpdateFailureReturnsFailedPoint(t *testing.T) {
	qui := domain.QuiSource
	tests := []struct {
		name       string
		body       func(e *bulkEnv) BulkUpdateReqest
		wantPoint  func(e *bulkEnv) domain.DataPK
		wantErr    error
		wantStatus int
	}{
		{"delete missing", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: Delete, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.APISource), pk(e.t1, bulkBase.Add(5*time.Hour), domain.APISource),
			}}
		}, func(e *bulkEnv) domain.DataPK { return pk(e.t1, bulkBase.Add(5*time.Hour), domain.APISource) }, domain.ErrNotFound, http.StatusNotFound},
		{"clear_fields missing", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: ClearFields, Fields: []string{"upload"}, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.UserscriptSource), pk(e.t1, bulkBase, domain.APISource),
			}}
		}, func(e *bulkEnv) domain.DataPK { return pk(e.t1, bulkBase, domain.UserscriptSource) }, domain.ErrNotFound, http.StatusNotFound},
		{"change_source conflict", func(e *bulkEnv) BulkUpdateReqest {
			return BulkUpdateReqest{Action: ChangeSource, Source: &qui, Points: []domain.DataPK{
				pk(e.t1, bulkBase, domain.APISource), pk(e.t1, bulkBase.Add(time.Hour), domain.APISource),
			}}
		}, func(e *bulkEnv) domain.DataPK { return pk(e.t1, bulkBase.Add(time.Hour), domain.APISource) }, domain.ErrConflict, http.StatusConflict},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			e := setupBulk(t)
			e.create(t, bulkBase, domain.APISource)
			e.create(t, bulkBase.Add(time.Hour), domain.APISource)
			e.create(t, bulkBase.Add(time.Hour), domain.QuiSource) // conflict target
			before := e.rowCount(t)

			rec := e.post(t, tt.body(e))
			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d; body: %s", rec.Code, tt.wantStatus, rec.Body)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
				t.Errorf("Content-Type = %q", ct)
			}
			var resp bulkFailure
			if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
				t.Fatalf("decode %s: %v", rec.Body, err)
			}

			want := tt.wantPoint(e)
			if resp.FailedPoint == nil {
				t.Errorf("response missing failed_point: %s", rec.Body)
			} else if fp := resp.FailedPoint; fp.TrackerSlug != want.TrackerSlug || fp.DataSource != want.DataSource || !fp.Timestamp.Equal(want.Timestamp) {
				t.Errorf("failed_point = %+v, want %+v", *fp, want)
			}
			assertFailedPointIsKeyOnly(t, rec.Body.Bytes())
			if resp.Error == nil {
				t.Errorf(`response missing "error" key: %s`, rec.Body)
			} else if *resp.Error != tt.wantErr.Error() {
				t.Errorf("error = %q, want %q", *resp.Error, tt.wantErr.Error())
			}

			if got := e.rowCount(t); got != before {
				t.Errorf("rows changed on failure: %d -> %d", before, got)
			}
		})
	}
}

// failed_point should carry only the primary key, not a full data point with null fields.
func assertFailedPointIsKeyOnly(t *testing.T, body []byte) {
	t.Helper()
	var raw struct {
		FailedPoint map[string]json.RawMessage `json:"failed_point"`
	}
	if err := json.Unmarshal(body, &raw); err != nil {
		t.Fatalf("decode %s: %v", body, err)
	}
	keys := slices.Sorted(maps.Keys(raw.FailedPoint))
	if want := []string{"source", "timestamp", "tracker_slug"}; !slices.Equal(keys, want) {
		t.Errorf("failed_point keys = %v, want %v", keys, want)
	}
}

func TestBulkDataUpdateValidation(t *testing.T) {
	bad := domain.DataSource("aggregated")
	tests := []struct {
		name string
		body string
	}{
		{"unknown action", `{"action":"nuke","points":[]}`},
		{"unknown json field", `{"action":"delete","points":[],"extra":1}`},
		{"clear_fields without fields", `{"action":"clear_fields","points":[]}`},
		{"clear_fields bad field", `{"action":"clear_fields","fields":["source"],"points":[]}`},
		{"change_source without source", `{"action":"change_source","points":[]}`},
		{"change_source bad source", fmt.Sprintf(`{"action":"change_source","source":%q,"points":[]}`, bad)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			e := setupBulk(t)
			req := httptest.NewRequest(http.MethodPost, "/api/data/bulk", bytes.NewBufferString(tt.body))
			rec := httptest.NewRecorder()
			e.mux.ServeHTTP(rec, req)
			if rec.Code != http.StatusBadRequest {
				t.Errorf("status = %d, want 400; body: %s", rec.Code, rec.Body)
			}
		})
	}
}

func TestDataCountOffsetRequiresLimit(t *testing.T) {
	e := setupBulk(t)
	for i := range 5 {
		e.create(t, bulkBase.Add(time.Duration(i)*time.Hour), domain.APISource)
	}
	from := bulkBase.Add(-time.Hour).Format(time.RFC3339)
	to := bulkBase.Add(10 * time.Hour).Format(time.RFC3339)

	tests := []struct {
		name       string
		query      string
		wantStatus int
		wantCount  int
	}{
		{"offset without limit", "offset=2", http.StatusBadRequest, 0},
		{"limit and offset", "limit=2&offset=4", http.StatusOK, 1},
		{"limit only", "limit=3", http.StatusOK, 3},
		{"neither", "", http.StatusOK, 5},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			url := fmt.Sprintf("/api/data/count?resolution=raw&from=%s&to=%s&%s", from, to, tt.query)
			rec := httptest.NewRecorder()
			e.mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, url, nil))
			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d; body: %s", rec.Code, tt.wantStatus, rec.Body)
			}
			if tt.wantStatus != http.StatusOK {
				return
			}
			var resp struct {
				Count int `json:"count"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
				t.Fatalf("decode %s: %v", rec.Body, err)
			}
			if resp.Count != tt.wantCount {
				t.Errorf("count = %d, want %d", resp.Count, tt.wantCount)
			}
		})
	}
}
