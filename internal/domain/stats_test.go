package domain

import (
	"testing"
	"time"
)

// B18: negative limit/offset are rejected, not silently ignored.
func TestDataPointFilterValidateRejectsNegativePaging(t *testing.T) {
	for name, f := range map[string]DataPointFilter{
		"negative limit":  {Resolution: "raw", Order: "DESC", Limit: -1},
		"negative offset": {Resolution: "raw", Order: "DESC", Limit: 10, Offset: -1},
	} {
		if err := f.Validate(); err == nil {
			t.Errorf("B18: %s: Validate() = nil, want an error", name)
		}
	}
}

func TestResolutionAutoToPeriod(t *testing.T) {
	from := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	cases := []struct {
		span time.Duration
		want string
	}{
		{time.Hour, "raw"},
		{24 * time.Hour, "raw"},
		{3 * 24 * time.Hour, "6h"},
		{7 * 24 * time.Hour, "6h"},
		{8 * 24 * time.Hour, "1d"},
		{30 * 24 * time.Hour, "1d"},
		{90 * 24 * time.Hour, "1w"},
		{365 * 24 * time.Hour, "1m"},
		{5 * 365 * 24 * time.Hour, "1m"},
	}
	for _, c := range cases {
		if got := ResolutionAutoToPeriod(from, from.Add(c.span)); got != c.want {
			t.Errorf("span %v: got %q, want %q", c.span, got, c.want)
		}
		if err := CheckValidTimePeriod(ResolutionAutoToPeriod(from, from.Add(c.span))); err != nil {
			t.Errorf("span %v: auto picked an invalid resolution: %v", c.span, err)
		}
	}
}

// A nil field on either side has no meaningful delta.
func TestDeltaNil(t *testing.T) {
	cur := DataPoint{Upload: new(int64(100)), Download: new(int64(50)), BonusPoints: new(2.5), Tokens: new(3)}
	prev := DataPoint{Upload: new(int64(40)), Download: nil, BonusPoints: new(1.0), Seeding: new(4)}
	d := cur.DeltaNil(prev)
	if d.Upload == nil || *d.Upload != 60 {
		t.Errorf("upload delta = %v, want 60", d.Upload)
	}
	if d.BonusPoints == nil || *d.BonusPoints != 1.5 {
		t.Errorf("bonus delta = %v, want 1.5", d.BonusPoints)
	}
	if d.Download != nil {
		t.Errorf("download delta = %v, want nil (previous missing)", *d.Download)
	}
	if d.Seeding != nil {
		t.Errorf("seeding delta = %v, want nil (current missing)", *d.Seeding)
	}
	if d.Tokens != nil {
		t.Errorf("tokens delta = %v, want nil (previous missing)", *d.Tokens)
	}
}

func TestToStats(t *testing.T) {
	t0 := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	cur := &DataPoint{TrackerID: 7, Timestamp: t0.Add(time.Hour), Upload: new(int64(100))}
	prev := &DataPoint{TrackerID: 7, Timestamp: t0, Upload: new(int64(40))}

	s := ToStats(cur, prev, time.Hour)
	if s.TrackerID != 7 || !s.PeriodStart.Equal(t0) || !s.PeriodEnd.Equal(t0.Add(time.Hour)) || s.Duration != time.Hour {
		t.Errorf("stats header = %+v", s)
	}
	if s.Delta.Upload == nil || *s.Delta.Upload != 60 || *s.Current.Upload != 100 || *s.Previous.Upload != 40 {
		t.Errorf("upload current/previous/delta = %v/%v/%v, want 100/40/60", s.Current.Upload, s.Previous.Upload, s.Delta.Upload)
	}

	// no previous point: delta against itself is zero
	single := ToStats(cur, nil, 0)
	if single.Delta.Upload == nil || *single.Delta.Upload != 0 || !single.PeriodStart.Equal(single.PeriodEnd) {
		t.Errorf("single point stats = %+v, want zero delta over an empty period", single)
	}
}
