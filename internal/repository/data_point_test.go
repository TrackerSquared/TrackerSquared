package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"slices"
	"strings"
	"testing"
	"time"
)

var baseTime = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

func ptr[T any](v T) *T { return &v }

// setupDataPoints returns a repo on a fresh migrated DB with two trackers.
func setupDataPoints(t *testing.T) (*DataPointRepository, *sql.DB, string, string) {
	t.Helper()
	db, err := database.NewDatabase(t.TempDir())
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { db.Close() })

	ids := make([]string, 2)
	for i := range ids {
		ids[i] = fmt.Sprintf("t%d", i)
		_, err := db.Exec(`INSERT INTO trackers (name, url, slug) VALUES (?, ?, ?)`,
			fmt.Sprintf("tracker%d", i), fmt.Sprintf("https://t%d.example", i), ids[i])
		if err != nil {
			t.Fatalf("insert tracker: %v", err)
		}
	}
	return NewDataPointRepository(db, NewTransactor(db)), db, ids[0], ids[1]
}

// fullPoint returns a point with every data field set.
func fullPoint(trackerSlug string, ts time.Time, source domain.DataSource) *domain.DataPoint {
	return &domain.DataPoint{
		TrackerSlug:   trackerSlug,
		Timestamp:     ts,
		DataSource:    source,
		Upload:        ptr(int64(1000)),
		Download:      ptr(int64(500)),
		BonusPoints:   ptr(12.5),
		Seeding:       ptr(3),
		Seedsize:      ptr(int64(2048)),
		Uploads:       ptr(4),
		Snatched:      ptr(5),
		Tokens:        ptr(6),
		RequiredRatio: ptr(0.6),
		AvgSeedtime:   ptr(int64(3600)),
	}
}

func mustCreate(t *testing.T, repo *DataPointRepository, dps ...*domain.DataPoint) {
	t.Helper()
	for _, dp := range dps {
		if err := repo.Create(context.Background(), dp); err != nil {
			t.Fatalf("create %+v: %v", dp, err)
		}
	}
}

func key(dp *domain.DataPoint) domain.DataPoint {
	return domain.DataPoint{TrackerSlug: dp.TrackerSlug, Timestamp: dp.Timestamp, DataSource: dp.DataSource}
}

// snapshot dumps the whole data_points table so tests can assert "no changes".
func snapshot(t *testing.T, db *sql.DB) []string {
	t.Helper()
	rows, err := db.Query(`SELECT quote(tracker_slug), quote(timestamp), quote(source), quote(upload), quote(download),
		quote(bonus_points), quote(seeding), quote(seedsize), quote(uploads), quote(snatched), quote(tokens),
		quote(required_ratio), quote(average_seedtime)
		FROM data_points ORDER BY tracker_slug, timestamp, source`)
	if err != nil {
		t.Fatalf("snapshot: %v", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		cols := make([]string, 13)
		dest := make([]any, len(cols))
		for i := range cols {
			dest[i] = &cols[i]
		}
		if err := rows.Scan(dest...); err != nil {
			t.Fatalf("snapshot scan: %v", err)
		}
		out = append(out, strings.Join(cols, "|"))
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("snapshot rows: %v", err)
	}
	return out
}

func assertUnchanged(t *testing.T, db *sql.DB, before []string) {
	t.Helper()
	if after := snapshot(t, db); !slices.Equal(before, after) {
		t.Errorf("table changed\nbefore: %v\nafter:  %v", before, after)
	}
}

func exists(t *testing.T, repo *DataPointRepository, trackerSlug string, ts time.Time, source domain.DataSource) bool {
	t.Helper()
	_, err := repo.GetByPK(context.Background(), trackerSlug, ts, source)
	if errors.Is(err, domain.ErrNotFound) {
		return false
	}
	if err != nil {
		t.Fatalf("GetByPK: %v", err)
	}
	return true
}

func mustGet(t *testing.T, repo *DataPointRepository, trackerSlug string, ts time.Time, source domain.DataSource) *domain.DataPoint {
	t.Helper()
	dp, err := repo.GetByPK(context.Background(), trackerSlug, ts, source)
	if err != nil {
		t.Fatalf("GetByPK(%s, %v, %s): %v", trackerSlug, ts, source, err)
	}
	return dp
}

func assertCount(t *testing.T, got, want int) {
	t.Helper()
	if got != want {
		t.Errorf("count = %d, want %d", got, want)
	}
}

// assertPointErr checks err is a *domain.DataPointError for exactly the key the
// caller passed in, and that it still unwraps to target.
func assertPointErr(t *testing.T, err error, want domain.DataPoint, target error) {
	t.Helper()
	if !errors.Is(err, target) {
		t.Fatalf("want errors.Is(err, %v), got %v", target, err)
	}
	var dpErr *domain.DataPointError
	if !errors.As(err, &dpErr) {
		t.Fatalf("want *domain.DataPointError, got %T: %v", err, err)
	}
	if p, w := dpErr.Point, want.PK(); p.TrackerSlug != w.TrackerSlug || p.DataSource != w.DataSource || !p.Timestamp.Equal(w.Timestamp) {
		t.Errorf("failed point = %+v, want %+v", p, w)
	}
}

func TestBulkDelete(t *testing.T) {
	ctx := context.Background()

	t.Run("deletes multiple keys across trackers", func(t *testing.T) {
		repo, _, t1, t2 := setupDataPoints(t)
		a := fullPoint(t1, baseTime, domain.APISource)
		b := fullPoint(t1, baseTime.Add(time.Hour), domain.QuiSource)
		c := fullPoint(t2, baseTime, domain.UserscriptSource)
		keep := fullPoint(t2, baseTime.Add(time.Hour), domain.APISource)
		mustCreate(t, repo, a, b, c, keep)

		n, err := repo.BulkDelete(ctx, []domain.DataPoint{key(a), key(b), key(c)})
		if err != nil {
			t.Fatalf("BulkDelete: %v", err)
		}
		assertCount(t, n, 3)
		for _, dp := range []*domain.DataPoint{a, b, c} {
			if exists(t, repo, dp.TrackerSlug, dp.Timestamp, dp.DataSource) {
				t.Errorf("point %v still exists", key(dp))
			}
		}
		if !exists(t, repo, keep.TrackerSlug, keep.Timestamp, keep.DataSource) {
			t.Errorf("unrelated point was deleted")
		}
	})

	t.Run("missing key rolls back and reports the failing point", func(t *testing.T) {
		repo, db, t1, _ := setupDataPoints(t)
		a := fullPoint(t1, baseTime, domain.APISource)
		b := fullPoint(t1, baseTime.Add(time.Hour), domain.APISource)
		mustCreate(t, repo, a, b)
		before := snapshot(t, db)

		// missing key sits in the middle so the reported point can't just be first/last
		missing := domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime.Add(2 * time.Hour), DataSource: domain.APISource}
		n, err := repo.BulkDelete(ctx, []domain.DataPoint{key(a), missing, key(b)})
		assertPointErr(t, err, missing, domain.ErrNotFound)
		assertCount(t, n, 0)
		assertUnchanged(t, db, before)
	})

	t.Run("empty slice", func(t *testing.T) {
		repo, db, t1, _ := setupDataPoints(t)
		mustCreate(t, repo, fullPoint(t1, baseTime, domain.APISource))
		before := snapshot(t, db)
		for _, pts := range [][]domain.DataPoint{nil, {}} {
			n, err := repo.BulkDelete(ctx, pts)
			if err != nil {
				t.Fatalf("BulkDelete(%#v): %v", pts, err)
			}
			assertCount(t, n, 0)
		}
		assertUnchanged(t, db, before)
	})
}

func TestBulkClearFields(t *testing.T) {
	ctx := context.Background()

	t.Run("clears only requested fields", func(t *testing.T) {
		repo, _, t1, _ := setupDataPoints(t)
		a := fullPoint(t1, baseTime, domain.APISource)
		mustCreate(t, repo, a)

		n, err := repo.BulkClearFields(ctx, []domain.DataPoint{key(a)}, []string{"upload", "tokens"})
		if err != nil {
			t.Fatalf("BulkClearFields: %v", err)
		}
		assertCount(t, n, 1)
		got := mustGet(t, repo, a.TrackerSlug, a.Timestamp, a.DataSource)
		if got.Upload != nil || got.Tokens != nil {
			t.Errorf("upload/tokens not cleared: upload=%v tokens=%v", got.Upload, got.Tokens)
		}
		want := *a
		want.Upload, want.Tokens = nil, nil
		assertSameValues(t, &want, got)
	})

	t.Run("already NULL field still counts as found", func(t *testing.T) {
		repo, _, t1, _ := setupDataPoints(t)
		a := fullPoint(t1, baseTime, domain.APISource)
		a.Tokens = nil
		mustCreate(t, repo, a)

		n, err := repo.BulkClearFields(ctx, []domain.DataPoint{key(a)}, []string{"tokens"})
		if err != nil {
			t.Fatalf("BulkClearFields: %v", err)
		}
		assertCount(t, n, 1)
		got := mustGet(t, repo, a.TrackerSlug, a.Timestamp, a.DataSource)
		assertSameValues(t, a, got)
	})

	t.Run("rows emptied by clearing are deleted, others kept", func(t *testing.T) {
		repo, _, t1, t2 := setupDataPoints(t)
		emptied := &domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime, DataSource: domain.APISource,
			Upload: ptr(int64(1)), Download: ptr(int64(2))}
		kept := &domain.DataPoint{TrackerSlug: t2, Timestamp: baseTime, DataSource: domain.APISource,
			Upload: ptr(int64(1)), Download: ptr(int64(2)), Seeding: ptr(7)}
		// all-NULL row that is not part of the request must survive
		unrelated := &domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource}
		mustCreate(t, repo, emptied, kept, unrelated)

		n, err := repo.BulkClearFields(ctx, []domain.DataPoint{key(emptied), key(kept)}, []string{"upload", "download"})
		if err != nil {
			t.Fatalf("BulkClearFields: %v", err)
		}
		// rows deleted because they became empty still count as affected
		assertCount(t, n, 2)
		if exists(t, repo, emptied.TrackerSlug, emptied.Timestamp, emptied.DataSource) {
			t.Errorf("all-NULL row was not deleted")
		}
		got := mustGet(t, repo, kept.TrackerSlug, kept.Timestamp, kept.DataSource)
		if got.Upload != nil || got.Download != nil || got.Seeding == nil || *got.Seeding != 7 {
			t.Errorf("kept row wrong: %+v", got)
		}
		if !exists(t, repo, unrelated.TrackerSlug, unrelated.Timestamp, unrelated.DataSource) {
			t.Errorf("unrelated all-NULL row was deleted")
		}
	})

	t.Run("missing key rolls back and reports the failing point", func(t *testing.T) {
		repo, db, t1, _ := setupDataPoints(t)
		a := &domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime, DataSource: domain.APISource, Upload: ptr(int64(1))}
		b := fullPoint(t1, baseTime.Add(time.Hour), domain.APISource)
		mustCreate(t, repo, a, b)
		before := snapshot(t, db)

		// same tracker+timestamp as a, different source
		missing := domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime, DataSource: domain.QuiSource}
		n, err := repo.BulkClearFields(ctx, []domain.DataPoint{key(a), missing, key(b)}, []string{"upload"})
		assertPointErr(t, err, missing, domain.ErrNotFound)
		assertCount(t, n, 0)
		assertUnchanged(t, db, before)
	})

	t.Run("invalid field names", func(t *testing.T) {
		for _, field := range []string{"source", "tracker_slug", "timestamp", "x; DROP TABLE data_points", "", "UPLOAD"} {
			t.Run(field, func(t *testing.T) {
				repo, db, t1, _ := setupDataPoints(t)
				a := fullPoint(t1, baseTime, domain.APISource)
				mustCreate(t, repo, a)
				before := snapshot(t, db)

				n, err := repo.BulkClearFields(ctx, []domain.DataPoint{key(a)}, []string{"upload", field})
				if !errors.Is(err, domain.ErrBadRequest) {
					t.Fatalf("want ErrBadRequest, got %v", err)
				}
				// a bad field is a request-level error, not tied to any point
				var dpErr *domain.DataPointError
				if errors.As(err, &dpErr) {
					t.Errorf("bad field should not be a DataPointError, got point %+v", dpErr.Point)
				}
				assertCount(t, n, 0)
				assertUnchanged(t, db, before)
			})
		}
	})

	t.Run("fields slice not mutated", func(t *testing.T) {
		repo, _, t1, _ := setupDataPoints(t)
		a := fullPoint(t1, baseTime, domain.APISource)
		mustCreate(t, repo, a)

		fields := make([]string, 2, 8) // spare capacity so an append would be observable
		fields[0], fields[1] = "upload", "seeding"
		orig := slices.Clone(fields)
		if _, err := repo.BulkClearFields(ctx, []domain.DataPoint{key(a)}, fields); err != nil {
			t.Fatalf("BulkClearFields: %v", err)
		}
		if !slices.Equal(fields, orig) {
			t.Errorf("fields mutated: got %v, want %v", fields, orig)
		}
		if extra := fields[2:cap(fields)]; slices.ContainsFunc(extra, func(s string) bool { return s != "" }) {
			t.Errorf("backing array written past len: %v", extra)
		}
	})

	t.Run("empty slice", func(t *testing.T) {
		repo, db, t1, _ := setupDataPoints(t)
		mustCreate(t, repo, fullPoint(t1, baseTime, domain.APISource))
		before := snapshot(t, db)
		n, err := repo.BulkClearFields(ctx, nil, []string{"upload"})
		if err != nil {
			t.Fatalf("BulkClearFields: %v", err)
		}
		assertCount(t, n, 0)
		assertUnchanged(t, db, before)
	})
}

func TestBulkSetSource(t *testing.T) {
	ctx := context.Background()

	t.Run("moves points to new source", func(t *testing.T) {
		repo, _, t1, t2 := setupDataPoints(t)
		a := fullPoint(t1, baseTime, domain.APISource)
		b := fullPoint(t2, baseTime.Add(time.Hour), domain.QuiSource)
		b.Upload = ptr(int64(42))
		mustCreate(t, repo, a, b)

		n, err := repo.BulkSetSource(ctx, []domain.DataPoint{key(a), key(b)}, domain.UserscriptSource)
		if err != nil {
			t.Fatalf("BulkSetSource: %v", err)
		}
		assertCount(t, n, 2)
		for _, dp := range []*domain.DataPoint{a, b} {
			if exists(t, repo, dp.TrackerSlug, dp.Timestamp, dp.DataSource) {
				t.Errorf("old key %v still present", key(dp))
			}
			got := mustGet(t, repo, dp.TrackerSlug, dp.Timestamp, domain.UserscriptSource)
			want := *dp
			want.DataSource = domain.UserscriptSource
			assertSameValues(t, &want, got)
		}
	})

	t.Run("collision returns conflict for the colliding point and rolls back", func(t *testing.T) {
		repo, db, t1, _ := setupDataPoints(t)
		first := fullPoint(t1, baseTime, domain.APISource)
		clash := fullPoint(t1, baseTime.Add(time.Hour), domain.APISource)
		existing := fullPoint(t1, baseTime.Add(time.Hour), domain.QuiSource)
		mustCreate(t, repo, first, clash, existing)
		before := snapshot(t, db)

		n, err := repo.BulkSetSource(ctx, []domain.DataPoint{key(first), key(clash)}, domain.QuiSource)
		// the reported point is the requested key (old source), not the row it collided with
		assertPointErr(t, err, key(clash), domain.ErrConflict)
		assertCount(t, n, 0)
		assertUnchanged(t, db, before)
	})

	t.Run("missing key rolls back and reports the failing point", func(t *testing.T) {
		repo, db, t1, _ := setupDataPoints(t)
		a := fullPoint(t1, baseTime, domain.APISource)
		mustCreate(t, repo, a)
		before := snapshot(t, db)

		missing := domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource}
		n, err := repo.BulkSetSource(ctx, []domain.DataPoint{key(a), missing}, domain.QuiSource)
		assertPointErr(t, err, missing, domain.ErrNotFound)
		assertCount(t, n, 0)
		assertUnchanged(t, db, before)
	})

	t.Run("aggregated source key is not found", func(t *testing.T) {
		repo, db, t1, _ := setupDataPoints(t)
		a := fullPoint(t1, baseTime, domain.APISource)
		mustCreate(t, repo, a)
		before := snapshot(t, db)

		agg := domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime, DataSource: "aggregated"}
		n, err := repo.BulkSetSource(ctx, []domain.DataPoint{agg}, domain.QuiSource)
		assertPointErr(t, err, agg, domain.ErrNotFound)
		assertCount(t, n, 0)
		assertUnchanged(t, db, before)
	})

	t.Run("empty slice", func(t *testing.T) {
		repo, db, t1, _ := setupDataPoints(t)
		mustCreate(t, repo, fullPoint(t1, baseTime, domain.APISource))
		before := snapshot(t, db)
		n, err := repo.BulkSetSource(ctx, nil, domain.QuiSource)
		if err != nil {
			t.Fatalf("BulkSetSource: %v", err)
		}
		assertCount(t, n, 0)
		assertUnchanged(t, db, before)
	})
}

func TestBulkKeyMatchingNormalisesTimestamp(t *testing.T) {
	ctx := context.Background()
	zone := time.FixedZone("UTC+5", 5*60*60)
	// same instant as baseTime, expressed in another zone with sub-second noise
	fuzzy := baseTime.In(zone).Add(789 * time.Millisecond)

	tests := []struct {
		name string
		run  func(repo *DataPointRepository, pts []domain.DataPoint) (int, error)
		gone bool
	}{
		{"BulkDelete", func(r *DataPointRepository, pts []domain.DataPoint) (int, error) {
			return r.BulkDelete(ctx, pts)
		}, true},
		{"BulkClearFields", func(r *DataPointRepository, pts []domain.DataPoint) (int, error) {
			return r.BulkClearFields(ctx, pts, []string{"upload"})
		}, false},
		{"BulkSetSource", func(r *DataPointRepository, pts []domain.DataPoint) (int, error) {
			return r.BulkSetSource(ctx, pts, domain.QuiSource)
		}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo, _, t1, _ := setupDataPoints(t)
			a := fullPoint(t1, baseTime, domain.APISource)
			mustCreate(t, repo, a)

			k := domain.DataPoint{TrackerSlug: t1, Timestamp: fuzzy, DataSource: domain.APISource}
			n, err := tt.run(repo, []domain.DataPoint{k})
			if err != nil {
				t.Fatalf("%s: %v", tt.name, err)
			}
			assertCount(t, n, 1)
			if got := exists(t, repo, t1, baseTime, domain.APISource); got == tt.gone {
				t.Errorf("row exists=%v after %s, want %v", got, tt.name, !tt.gone)
			}
		})

		t.Run(tt.name+" error echoes caller's key", func(t *testing.T) {
			repo, _, t1, _ := setupDataPoints(t)
			missing := domain.DataPoint{TrackerSlug: t1, Timestamp: fuzzy, DataSource: domain.APISource}
			_, err := tt.run(repo, []domain.DataPoint{missing})
			assertPointErr(t, err, missing, domain.ErrNotFound)
			var dpErr *domain.DataPointError
			errors.As(err, &dpErr)
			// the point is returned exactly as given, not normalised to stored form
			if dpErr != nil && dpErr.Point.Timestamp != fuzzy {
				t.Errorf("failed point timestamp = %v, want %v", dpErr.Point.Timestamp, fuzzy)
			}
		})
	}
}

func TestListCountFieldFilters(t *testing.T) {
	ctx := context.Background()
	repo, db, t1, t2 := setupDataPoints(t)

	// p0: all fields; p1: no upload; p2: no tokens; p3: no upload or tokens; p4 (t2): all fields
	pts := []*domain.DataPoint{
		fullPoint(t1, baseTime, domain.APISource),
		fullPoint(t1, baseTime.Add(1*time.Hour), domain.APISource),
		fullPoint(t1, baseTime.Add(2*time.Hour), domain.QuiSource),
		fullPoint(t1, baseTime.Add(3*time.Hour), domain.UserscriptSource),
		fullPoint(t2, baseTime.Add(4*time.Hour), domain.APISource),
	}
	pts[1].Upload = nil
	pts[2].Tokens = nil
	pts[3].Upload, pts[3].Tokens = nil, nil
	mustCreate(t, repo, pts...)

	raw := func(f domain.DataPointFilter) domain.DataPointFilter {
		f.Resolution = "raw"
		f.Order = "ASC"
		return f
	}

	tests := []struct {
		name   string
		filter domain.DataPointFilter
		want   []int // indexes into pts, ascending by timestamp
	}{
		{"no field filter", raw(domain.DataPointFilter{}), []int{0, 1, 2, 3, 4}},
		{"contains upload", raw(domain.DataPointFilter{ContainsField: []string{"upload"}}), []int{0, 2, 4}},
		{"missing upload", raw(domain.DataPointFilter{MissingField: []string{"upload"}}), []int{1, 3}},
		{"contains upload AND tokens", raw(domain.DataPointFilter{ContainsField: []string{"upload", "tokens"}}), []int{0, 4}},
		{"missing upload AND tokens", raw(domain.DataPointFilter{MissingField: []string{"upload", "tokens"}}), []int{3}},
		{"contains tokens, missing upload", raw(domain.DataPointFilter{ContainsField: []string{"tokens"}, MissingField: []string{"upload"}}), []int{1}},
		{"contains upload, tracker t1", raw(domain.DataPointFilter{ContainsField: []string{"upload"}, TrackerSlug: &t1}), []int{0, 2}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := repo.List(ctx, tt.filter)
			if err != nil {
				t.Fatalf("List: %v", err)
			}
			if len(got) != len(tt.want) {
				t.Fatalf("List returned %d rows, want %d", len(got), len(tt.want))
			}
			for i, idx := range tt.want {
				w := pts[idx]
				if got[i].TrackerSlug != w.TrackerSlug || !got[i].Timestamp.Equal(w.Timestamp) || got[i].DataSource != w.DataSource {
					t.Errorf("row %d = %v, want %v", i, key(got[i]), key(w))
				}
			}
			count, err := repo.Count(ctx, tt.filter)
			if err != nil {
				t.Fatalf("Count: %v", err)
			}
			if count != len(got) {
				t.Errorf("Count = %d, len(List) = %d", count, len(got))
			}
		})
	}

	t.Run("Count mirrors List with Limit/Offset", func(t *testing.T) {
		cases := []struct {
			resolution    string
			limit, offset int
		}{
			{"raw", 2, 0}, {"raw", 2, 4}, {"raw", 10, 0}, {"raw", 3, 10},
			{"1h", 2, 1}, {"1h", 2, 0},
		}
		for _, c := range cases {
			t.Run(fmt.Sprintf("%s,limit=%d,offset=%d", c.resolution, c.limit, c.offset), func(t *testing.T) {
				f := domain.DataPointFilter{Resolution: c.resolution, Order: "ASC", Limit: c.limit, Offset: c.offset}
				list, err := repo.List(ctx, f)
				if err != nil {
					t.Fatalf("List: %v", err)
				}
				count, err := repo.Count(ctx, f)
				if err != nil {
					t.Fatalf("Count: %v", err)
				}
				if count != len(list) {
					t.Errorf("Count = %d, len(List) = %d", count, len(list))
				}
			})
		}
	})

	// An offset can't be honoured without a limit, so it must be refused rather than
	// silently dropped (returning every row as if no offset had been asked for).
	t.Run("offset without limit is rejected", func(t *testing.T) {
		for _, res := range []string{"raw", "1h"} {
			f := domain.DataPointFilter{Resolution: res, Order: "ASC", Offset: 2}
			if list, err := repo.List(ctx, f); !errors.Is(err, domain.ErrBadRequest) || list != nil {
				t.Errorf("%s List = %d rows, %v; want nil, ErrBadRequest", res, len(list), err)
			}
			if count, err := repo.Count(ctx, f); !errors.Is(err, domain.ErrBadRequest) || count != 0 {
				t.Errorf("%s Count = %d, %v; want 0, ErrBadRequest", res, count, err)
			}
		}
	})

	t.Run("invalid field rejected before query", func(t *testing.T) {
		before := snapshot(t, db)
		bad := []domain.DataPointFilter{
			raw(domain.DataPointFilter{ContainsField: []string{"upload", "1=1 OR 1"}}),
			raw(domain.DataPointFilter{MissingField: []string{"source"}}),
			{Resolution: "1d", Order: "ASC", ContainsField: []string{"x; DROP TABLE data_points"}},
		}
		for _, f := range bad {
			if got, err := repo.List(ctx, f); !errors.Is(err, domain.ErrBadRequest) || got != nil {
				t.Errorf("List(%+v) = %v, %v; want nil, ErrBadRequest", f, got, err)
			}
			if got, err := repo.Count(ctx, f); !errors.Is(err, domain.ErrBadRequest) || got != 0 {
				t.Errorf("Count(%+v) = %v, %v; want 0, ErrBadRequest", f, got, err)
			}
		}
		assertUnchanged(t, db, before)
	})
}

func assertSameValues(t *testing.T, want, got *domain.DataPoint) {
	t.Helper()
	if want.TrackerSlug != got.TrackerSlug || !want.Timestamp.Equal(got.Timestamp) || want.DataSource != got.DataSource {
		t.Errorf("key mismatch: want %v, got %v", key(want), key(got))
	}
	check := func(name string, w, g any) {
		if fmt.Sprint(deref(w)) != fmt.Sprint(deref(g)) {
			t.Errorf("%s: want %v, got %v", name, deref(w), deref(g))
		}
	}
	check("upload", want.Upload, got.Upload)
	check("download", want.Download, got.Download)
	check("bonus_points", want.BonusPoints, got.BonusPoints)
	check("seeding", want.Seeding, got.Seeding)
	check("seedsize", want.Seedsize, got.Seedsize)
	check("uploads", want.Uploads, got.Uploads)
	check("snatched", want.Snatched, got.Snatched)
	check("tokens", want.Tokens, got.Tokens)
	check("required_ratio", want.RequiredRatio, got.RequiredRatio)
	check("average_seedtime", want.AvgSeedtime, got.AvgSeedtime)
}

func deref(v any) any {
	switch p := v.(type) {
	case *int64:
		if p != nil {
			return *p
		}
	case *int:
		if p != nil {
			return *p
		}
	case *float64:
		if p != nil {
			return *p
		}
	}
	return "<nil>"
}
