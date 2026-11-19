package domain

import (
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"
)

func TestDataPointError(t *testing.T) {
	ts := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	dp := DataPoint{TrackerSlug: "t7", Timestamp: ts, DataSource: QuiSource}

	tests := []struct {
		name  string
		inner error
		is    []error
		isNot []error
	}{
		{"not found", ErrNotFound, []error{ErrNotFound}, []error{ErrConflict, ErrBadRequest}},
		{"conflict", ErrConflict, []error{ErrConflict}, []error{ErrNotFound}},
		{"wrapped sentinel", fmt.Errorf("db: %w", ErrNotFound), []error{ErrNotFound}, []error{ErrConflict}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// wrap once more to check errors.As/Is work through outer layers too
			err := fmt.Errorf("service: %w", NewDataPointError(dp, tt.inner))

			for _, target := range tt.is {
				if !errors.Is(err, target) {
					t.Errorf("errors.Is(err, %v) = false", target)
				}
			}
			for _, target := range tt.isNot {
				if errors.Is(err, target) {
					t.Errorf("errors.Is(err, %v) = true", target)
				}
			}

			var dpErr *DataPointError
			if !errors.As(err, &dpErr) {
				t.Fatalf("errors.As failed for %v", err)
			}
			if dpErr.Point.TrackerSlug != dp.TrackerSlug || dpErr.Point.DataSource != dp.DataSource || !dpErr.Point.Timestamp.Equal(ts) {
				t.Errorf("Point = %+v, want %+v", dpErr.Point, dp)
			}
			if dpErr.Err != tt.inner {
				t.Errorf("Err = %v, want %v", dpErr.Err, tt.inner)
			}
			if msg := dpErr.Error(); !strings.Contains(msg, tt.inner.Error()) {
				t.Errorf("Error() = %q, want it to contain %q", msg, tt.inner.Error())
			}
		})
	}
}

func TestNewDataPointPKError(t *testing.T) {
	ts := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	pk := DataPK{TrackerSlug: "t9", Timestamp: ts, DataSource: APISource}

	err := fmt.Errorf("wrap: %w", NewDataPointPKError(pk, ErrConflict))
	if !errors.Is(err, ErrConflict) {
		t.Errorf("errors.Is(err, ErrConflict) = false")
	}
	var dpErr *DataPointError
	if !errors.As(err, &dpErr) {
		t.Fatalf("errors.As failed for %v", err)
	}
	if dpErr.Point != pk {
		t.Errorf("Point = %+v, want %+v", dpErr.Point, pk)
	}

	// both constructors produce the same error for the same key
	viaPoint := NewDataPointError(DataPoint{TrackerSlug: "t9", Timestamp: ts, DataSource: APISource}, ErrConflict)
	if viaPoint.Point != dpErr.Point || viaPoint.Error() != dpErr.Error() {
		t.Errorf("NewDataPointError = %+v, NewDataPointPKError = %+v", viaPoint, dpErr)
	}
}
