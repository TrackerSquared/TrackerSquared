package repository

import (
	"context"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"testing"
	"time"
)

func at(year int, month time.Month, day, hour, min, sec int) time.Time {
	return time.Date(year, month, day, hour, min, sec, 0, time.UTC)
}

// up is a point carrying only an upload value.
func up(trackerSlug string, ts time.Time, upload int64) *domain.DataPoint {
	return &domain.DataPoint{TrackerSlug: trackerSlug, Timestamp: ts, DataSource: domain.APISource, Upload: ptr(upload)}
}

func mustList(t *testing.T, repo *DataPointRepository, f domain.DataPointFilter) []*domain.DataPoint {
	t.Helper()
	if f.Order == "" {
		f.Order = "ASC"
	}
	got, err := repo.List(context.Background(), f)
	if err != nil {
		t.Fatalf("List(%+v): %v", f, err)
	}
	return got
}

func pkString(dp *domain.DataPoint) string {
	return fmt.Sprintf("%s/%s/%s", dp.TrackerSlug, dp.Timestamp.UTC().Format(time.DateTime), dp.DataSource)
}

func TestListFromToInclusive(t *testing.T) {
	repo, _, t1, _ := setupDataPoints(t)
	from, to := baseTime, baseTime.Add(time.Hour)
	mustCreate(t, repo,
		up(t1, from.Add(-time.Second), 1), up(t1, from, 2), up(t1, to, 3), up(t1, to.Add(time.Second), 4))

	got := mustList(t, repo, domain.DataPointFilter{From: from, To: to, Resolution: "raw"})
	if len(got) != 2 || *got[0].Upload != 2 || *got[1].Upload != 3 {
		t.Errorf("List = %v, want exactly the points at from and to", got)
	}
}

// Pages of a listing cover every row exactly once, even when timestamps tie across
// trackers and sources.
func TestListPagingHasNoOverlapOrGap(t *testing.T) {
	repo, _, t1, t2 := setupDataPoints(t)
	for i := range 5 {
		ts := baseTime.Add(time.Duration(i) * time.Hour)
		for _, tr := range []string{t1, t2} {
			for _, src := range []domain.DataSource{domain.APISource, domain.QuiSource} {
				mustCreate(t, repo, &domain.DataPoint{TrackerSlug: tr, Timestamp: ts, DataSource: src, Upload: ptr(int64(i))})
			}
		}
	}
	for _, order := range []string{"ASC", "DESC"} {
		for _, size := range []int{1, 3, 7} {
			t.Run(fmt.Sprintf("%s/page %d", order, size), func(t *testing.T) {
				seen := map[string]int{}
				for offset := 0; ; offset += size {
					page := mustList(t, repo, domain.DataPointFilter{Resolution: "raw", Order: order, Limit: size, Offset: offset})
					for _, dp := range page {
						seen[pkString(dp)]++
					}
					if len(page) < size {
						break
					}
				}
				if len(seen) != 20 {
					t.Errorf("pages covered %d distinct rows, want 20", len(seen))
				}
				for k, n := range seen {
					if n != 1 {
						t.Errorf("%s returned %d times", k, n)
					}
				}
			})
		}
	}
}

// Count honours the filter exactly as given, so it always equals len(List).
func TestCountEqualsListLength(t *testing.T) {
	ctx := context.Background()
	repo, _, t1, t2 := setupDataPoints(t)

	empty := domain.DataPointFilter{Resolution: "raw", Order: "DESC"}
	if n, err := repo.Count(ctx, empty); err != nil || n != 0 {
		t.Errorf("Count on empty db = %d, %v; want 0", n, err)
	}

	for i := range 30 {
		ts := baseTime.Add(time.Duration(i) * 3 * time.Hour)
		dp := fullPoint(t1, ts, domain.APISource)
		if i%3 == 0 {
			dp.Upload = nil
		}
		mustCreate(t, repo, dp, fullPoint(t2, ts, domain.QuiSource))
	}

	filters := map[string]domain.DataPointFilter{
		"raw":                {Resolution: "raw"},
		"raw source":         {Resolution: "raw", DataSource: domain.QuiSource},
		"raw tracker":        {Resolution: "raw", TrackerSlug: &t1},
		"raw contains":       {Resolution: "raw", ContainsField: []string{"upload"}},
		"raw missing":        {Resolution: "raw", MissingField: []string{"upload"}},
		"raw range":          {Resolution: "raw", From: baseTime.Add(10 * time.Hour), To: baseTime.Add(40 * time.Hour)},
		"raw limit offset":   {Resolution: "raw", Limit: 7, Offset: 50},
		"6h":                 {Resolution: "6h"},
		"1d":                 {Resolution: "1d"},
		"1d tracker":         {Resolution: "1d", TrackerSlug: &t2},
		"1w limit":           {Resolution: "1w", Limit: 1},
		"1d limit offset":    {Resolution: "1d", Limit: 3, Offset: 2},
		"all":                {Resolution: "all"},
		"1m contains source": {Resolution: "1m", ContainsField: []string{"upload"}, DataSource: domain.APISource},
	}
	for name, f := range filters {
		t.Run(name, func(t *testing.T) {
			f.Order = "DESC"
			list := mustList(t, repo, f)
			n, err := repo.Count(ctx, f)
			if err != nil {
				t.Fatalf("Count: %v", err)
			}
			if n != len(list) {
				t.Errorf("Count = %d, len(List) = %d", n, len(list))
			}
		})
	}
}

// Each bucket reports, per field, the latest non-null value inside the bucket, stamped
// with the bucket's latest timestamp.
func TestDownsampleTakesLatestNonNullPerField(t *testing.T) {
	repo, _, t1, _ := setupDataPoints(t)
	mustCreate(t, repo,
		&domain.DataPoint{TrackerSlug: t1, Timestamp: at(2026, 1, 1, 12, 5, 0), DataSource: domain.APISource, Upload: ptr(int64(1)), Download: ptr(int64(10))},
		&domain.DataPoint{TrackerSlug: t1, Timestamp: at(2026, 1, 1, 12, 30, 0), DataSource: domain.QuiSource, Upload: ptr(int64(2))},
		&domain.DataPoint{TrackerSlug: t1, Timestamp: at(2026, 1, 1, 12, 50, 0), DataSource: domain.UserscriptSource, BonusPoints: ptr(5.0)},
		&domain.DataPoint{TrackerSlug: t1, Timestamp: at(2026, 1, 1, 13, 10, 0), DataSource: domain.APISource, Upload: ptr(int64(3))},
	)

	got := mustList(t, repo, domain.DataPointFilter{Resolution: "1h"})
	if len(got) != 2 {
		t.Fatalf("buckets = %d, want 2", len(got))
	}
	b := got[0]
	if !b.Timestamp.Equal(at(2026, 1, 1, 12, 50, 0)) {
		t.Errorf("bucket timestamp = %v, want the bucket's latest 12:50", b.Timestamp)
	}
	if b.Upload == nil || *b.Upload != 2 || b.Download == nil || *b.Download != 10 || b.BonusPoints == nil || *b.BonusPoints != 5 {
		t.Errorf("bucket = upload %v download %v bonus %v, want 2 / 10 / 5", b.Upload, b.Download, b.BonusPoints)
	}
	if got[1].Upload == nil || *got[1].Upload != 3 || got[1].Download != nil {
		t.Errorf("second bucket = upload %v download %v, want 3 / nil (no carry-over between buckets)", got[1].Upload, got[1].Download)
	}
}

func TestDownsampleDoesNotMixTrackers(t *testing.T) {
	repo, _, t1, t2 := setupDataPoints(t)
	mustCreate(t, repo, up(t1, at(2026, 1, 1, 12, 10, 0), 1), up(t2, at(2026, 1, 1, 12, 20, 0), 2))

	got := mustList(t, repo, domain.DataPointFilter{Resolution: "1d"})
	if len(got) != 2 {
		t.Fatalf("buckets = %d, want one per tracker", len(got))
	}
	for _, b := range got {
		want := map[string]int64{t1: 1, t2: 2}[b.TrackerSlug]
		if b.Upload == nil || *b.Upload != want {
			t.Errorf("tracker %s bucket upload = %v, want %d", b.TrackerSlug, b.Upload, want)
		}
	}
}

// Only points inside from/to feed the buckets.
func TestDownsampleRespectsRange(t *testing.T) {
	repo, _, t1, _ := setupDataPoints(t)
	mustCreate(t, repo,
		&domain.DataPoint{TrackerSlug: t1, Timestamp: at(2026, 1, 1, 12, 5, 0), DataSource: domain.APISource, Download: ptr(int64(10))},
		up(t1, at(2026, 1, 1, 12, 30, 0), 2),
	)
	got := mustList(t, repo, domain.DataPointFilter{Resolution: "1h", From: at(2026, 1, 1, 12, 10, 0)})
	if len(got) != 1 || got[0].Download != nil {
		t.Errorf("buckets = %v, want one bucket without the out-of-range download", got)
	}
}

func TestDownsampleBucketEdges(t *testing.T) {
	cases := []struct {
		name       string
		resolution string
		a, b       time.Time
		same       bool
	}{
		{"1h across the hour", "1h", at(2026, 1, 1, 12, 59, 59), at(2026, 1, 1, 13, 0, 0), false},
		{"1h within the hour", "1h", at(2026, 1, 1, 12, 0, 0), at(2026, 1, 1, 12, 59, 59), true},
		{"6h across 06:00", "6h", at(2026, 1, 1, 5, 59, 59), at(2026, 1, 1, 6, 0, 0), false},
		{"6h within 06:00-12:00", "6h", at(2026, 1, 1, 6, 0, 0), at(2026, 1, 1, 11, 59, 59), true},
		{"1d across midnight", "1d", at(2026, 1, 1, 23, 59, 59), at(2026, 1, 2, 0, 0, 0), false},
		{"1d within the day", "1d", at(2026, 1, 2, 0, 0, 0), at(2026, 1, 2, 23, 59, 59), true},
		{"1w across sunday/monday", "1w", at(2026, 1, 11, 23, 59, 59), at(2026, 1, 12, 0, 0, 0), false},
		{"1w monday to sunday", "1w", at(2026, 1, 12, 0, 0, 0), at(2026, 1, 18, 23, 59, 59), true},
		{"1m across month end", "1m", at(2026, 1, 31, 23, 59, 59), at(2026, 2, 1, 0, 0, 0), false},
		{"1m within the month", "1m", at(2026, 2, 1, 0, 0, 0), at(2026, 2, 28, 23, 59, 59), true},
		{"1m across year end", "1m", at(2025, 12, 31, 23, 59, 59), at(2026, 1, 1, 0, 0, 0), false},
		{"all", "all", at(2020, 1, 1, 0, 0, 0), at(2026, 6, 1, 0, 0, 0), true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			repo, _, t1, _ := setupDataPoints(t)
			mustCreate(t, repo, up(t1, c.a, 1), up(t1, c.b, 2))
			got := mustList(t, repo, domain.DataPointFilter{Resolution: c.resolution})
			want := 2
			if c.same {
				want = 1
			}
			if len(got) != want {
				t.Errorf("%v and %v gave %d buckets, want %d", c.a, c.b, len(got), want)
			}
			if c.same && len(got) == 1 && (got[0].Upload == nil || *got[0].Upload != 2) {
				t.Errorf("merged bucket upload = %v, want the later point's 2", got[0].Upload)
			}
		})
	}
}

// --- backfill -------------------------------------------------------------------------

func backfillFixture(t *testing.T) (*DataPointRepository, string, string) {
	repo, _, t1, t2 := setupDataPoints(t)
	mustCreate(t, repo,
		&domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime, DataSource: domain.APISource, Upload: ptr(int64(1)), Download: ptr(int64(10)), Tokens: ptr(7)},
		&domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime.Add(time.Hour), DataSource: domain.QuiSource, Upload: ptr(int64(2))},
		&domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime.Add(2 * time.Hour), DataSource: domain.UserscriptSource, Download: ptr(int64(30))},
		// another tracker must never leak in
		&domain.DataPoint{TrackerSlug: t2, Timestamp: baseTime.Add(3 * time.Hour), DataSource: domain.APISource, Upload: ptr(int64(99)), Tokens: ptr(99)},
	)
	return repo, t1, t2
}

func TestBackfilledDataPoint(t *testing.T) {
	ctx := context.Background()
	cases := []struct {
		name                     string
		filter                   domain.DataPointFilter
		ts                       time.Time
		upload, download, tokens *int64
	}{
		{"latest", domain.DataPointFilter{Order: "DESC"}, baseTime.Add(2 * time.Hour), ptr(int64(2)), ptr(int64(30)), ptr(int64(7))},
		{"earliest", domain.DataPointFilter{Order: "ASC"}, baseTime, ptr(int64(1)), ptr(int64(10)), ptr(int64(7))},
		{"latest up to to", domain.DataPointFilter{Order: "DESC", To: baseTime.Add(time.Hour)}, baseTime.Add(time.Hour), ptr(int64(2)), ptr(int64(10)), ptr(int64(7))},
		// From only bounds which point is returned; gaps are filled from the last value known
		// before it, even when that value was recorded before From.
		{"latest from from", domain.DataPointFilter{Order: "DESC", From: baseTime.Add(time.Hour)}, baseTime.Add(2 * time.Hour), ptr(int64(2)), ptr(int64(30)), ptr(int64(7))},
		// The earliest point fills its gaps from the next value recorded after it.
		{"earliest from from", domain.DataPointFilter{Order: "ASC", From: baseTime.Add(time.Hour)}, baseTime.Add(time.Hour), ptr(int64(2)), ptr(int64(30)), nil},
		// Nothing recorded after To is used, even when filling forwards.
		{"earliest up to to", domain.DataPointFilter{Order: "ASC", From: baseTime.Add(time.Hour), To: baseTime.Add(90 * time.Minute)}, baseTime.Add(time.Hour), ptr(int64(2)), nil, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			repo, t1, _ := backfillFixture(t)
			dp, err := repo.GetBackfilledDataPoint(ctx, t1, c.filter)
			if err != nil {
				t.Fatalf("GetBackfilledDataPoint: %v", err)
			}
			if dp.TrackerSlug != t1 || !dp.Timestamp.Equal(c.ts) {
				t.Errorf("point = tracker %s at %v, want tracker %s at %v", dp.TrackerSlug, dp.Timestamp, t1, c.ts)
			}
			check := func(name string, got *int64, want *int64) {
				if (got == nil) != (want == nil) || (got != nil && *got != *want) {
					t.Errorf("%s = %v, want %v", name, deref(got), deref(want))
				}
			}
			check("upload", dp.Upload, c.upload)
			check("download", dp.Download, c.download)
			var tokens *int64
			if dp.Tokens != nil {
				tokens = ptr(int64(*dp.Tokens))
			}
			check("tokens", tokens, c.tokens)
		})
	}
}

// Gaps are filled from the nearest value in the fill direction, not the furthest.
func TestBackfilledDataPointUsesNearestValue(t *testing.T) {
	ctx := context.Background()
	repo, _, t1, _ := setupDataPoints(t)
	mustCreate(t, repo,
		&domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime, DataSource: domain.APISource, Upload: ptr(int64(1))},
		&domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource, Download: ptr(int64(10))},
		&domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime.Add(2 * time.Hour), DataSource: domain.APISource, Download: ptr(int64(20))},
		&domain.DataPoint{TrackerSlug: t1, Timestamp: baseTime.Add(3 * time.Hour), DataSource: domain.APISource, Upload: ptr(int64(2))},
	)
	for order, want := range map[string]int64{"DESC": 20, "ASC": 10} {
		dp, err := repo.GetBackfilledDataPoint(ctx, t1, domain.DataPointFilter{Order: order})
		if err != nil {
			t.Fatalf("%s: GetBackfilledDataPoint: %v", order, err)
		}
		if dp.Download == nil || *dp.Download != want {
			t.Errorf("%s: download = %v, want %d", order, deref(dp.Download), want)
		}
	}
}

// Filter fields the backfill cannot honour are rejected rather than ignored.
func TestBackfilledDataPointBadRequest(t *testing.T) {
	ctx := context.Background()
	repo, t1, _ := backfillFixture(t)
	for name, f := range map[string]domain.DataPointFilter{
		"source filter": {Order: "DESC", DataSource: domain.APISource},
		"no order":      {},
		"unknown order": {Order: "sideways"},
	} {
		if _, err := repo.GetBackfilledDataPoint(ctx, t1, f); !errors.Is(err, domain.ErrBadRequest) {
			t.Errorf("%s: err = %v, want ErrBadRequest", name, err)
		}
	}
}

func TestBackfilledDataPointNotFound(t *testing.T) {
	ctx := context.Background()
	repo, t1, _ := backfillFixture(t)
	for name, f := range map[string]domain.DataPointFilter{
		"range with no points": {Order: "DESC", From: baseTime.Add(10 * time.Hour)},
	} {
		if _, err := repo.GetBackfilledDataPoint(ctx, t1, f); !errors.Is(err, domain.ErrNotFound) {
			t.Errorf("%s: err = %v, want ErrNotFound", name, err)
		}
	}
	if _, err := repo.GetBackfilledDataPoint(ctx, "missing", domain.DataPointFilter{Order: "DESC"}); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("unknown tracker: err = %v, want ErrNotFound", err)
	}
}
