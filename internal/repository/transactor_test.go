package repository

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"testing"
	"time"
)

var errAbort = errors.New("abort")

type txFixture struct {
	tx       *Transactor
	points   *DataPointRepository
	trackers *TrackerRepository
	t1       string
}

func newTxFixture(t *testing.T) (*txFixture, func() map[string][]string) {
	t.Helper()
	db := newTestDB(t)
	tx := NewTransactor(db)
	f := &txFixture{
		tx:       tx,
		points:   NewDataPointRepository(db, tx),
		trackers: NewTrackerRepository(db),
		t1:       seedTracker(t, db, "tx", true),
	}
	snap := func() map[string][]string { return snapshotTables(t, db, "data_points", "trackers") }
	return f, snap
}

// writeBoth makes one write through each of two tx-aware repositories.
func (f *txFixture) writeBoth(ctx context.Context) error {
	if err := f.points.Create(ctx, fullPoint(f.t1, baseTime, domain.APISource)); err != nil {
		return err
	}
	return f.trackers.UpdateLastSync(ctx, f.t1, baseTime)
}

func TestTransactorCommitsOnSuccess(t *testing.T) {
	f, _ := newTxFixture(t)
	ctx := context.Background()

	if err := f.tx.WithinTx(ctx, f.writeBoth); err != nil {
		t.Fatalf("WithinTx: %v", err)
	}
	if !exists(t, f.points, f.t1, baseTime, domain.APISource) {
		t.Errorf("point written in a committed transaction is missing")
	}
	tr, err := f.trackers.GetBySlug(ctx, f.t1)
	if err != nil || !tr.LastSync.Equal(baseTime) {
		t.Errorf("last_sync = %v, %v; want %v", tr, err, baseTime)
	}
}

func TestTransactorRollsBackOnError(t *testing.T) {
	f, snap := newTxFixture(t)
	before := snap()

	err := f.tx.WithinTx(context.Background(), func(ctx context.Context) error {
		if err := f.writeBoth(ctx); err != nil {
			return err
		}
		return errAbort
	})
	if !errors.Is(err, errAbort) {
		t.Errorf("WithinTx = %v, want the callback's error", err)
	}
	if after := snap(); !equalSnapshots(before, after) {
		t.Errorf("rolled back transaction left changes\nbefore: %v\nafter:  %v", before, after)
	}
}

// Writes inside the transaction are visible to reads inside it (same connection).
func TestTransactorReadsSeeOwnWrites(t *testing.T) {
	f, _ := newTxFixture(t)
	err := f.tx.WithinTx(context.Background(), func(ctx context.Context) error {
		if err := f.writeBoth(ctx); err != nil {
			return err
		}
		if _, err := f.points.GetByPK(ctx, f.t1, baseTime, domain.APISource); err != nil {
			t.Errorf("point not visible inside its own transaction: %v", err)
		}
		tr, err := f.trackers.GetBySlug(ctx, f.t1)
		if err != nil || !tr.LastSync.Equal(baseTime) {
			t.Errorf("last_sync inside transaction = %v, %v; want %v", tr, err, baseTime)
		}
		return nil
	})
	if err != nil {
		t.Fatalf("WithinTx: %v", err)
	}
}

// A nested WithinTx joins the outer transaction: nothing is committed until the outer
// one finishes, and an outer failure undoes the inner work too.
func TestTransactorNestedJoinsOuter(t *testing.T) {
	t.Run("outer error undoes successful inner", func(t *testing.T) {
		f, snap := newTxFixture(t)
		before := snap()
		err := f.tx.WithinTx(context.Background(), func(ctx context.Context) error {
			if err := f.tx.WithinTx(ctx, f.writeBoth); err != nil {
				return err
			}
			return errAbort
		})
		if !errors.Is(err, errAbort) {
			t.Errorf("WithinTx = %v, want errAbort", err)
		}
		if after := snap(); !equalSnapshots(before, after) {
			t.Errorf("inner work survived the outer rollback\nafter: %v", after)
		}
	})

	t.Run("inner error propagates and undoes everything", func(t *testing.T) {
		f, snap := newTxFixture(t)
		before := snap()
		err := f.tx.WithinTx(context.Background(), func(ctx context.Context) error {
			if err := f.trackers.UpdateLastSync(ctx, f.t1, baseTime); err != nil {
				return err
			}
			return f.tx.WithinTx(ctx, func(ctx context.Context) error { return errAbort })
		})
		if !errors.Is(err, errAbort) {
			t.Errorf("WithinTx = %v, want errAbort", err)
		}
		if after := snap(); !equalSnapshots(before, after) {
			t.Errorf("outer work survived an inner failure\nafter: %v", after)
		}
	})
}

// Bulk operations run their own transaction, but inside a caller's transaction they
// must join it, so a later failure in the caller undoes the bulk change too.
func TestBulkOperationsJoinCallerTransaction(t *testing.T) {
	ops := map[string]func(f *txFixture, ctx context.Context, pts []domain.DataPoint) error{
		"delete": func(f *txFixture, ctx context.Context, pts []domain.DataPoint) error {
			_, err := f.points.BulkDelete(ctx, pts)
			return err
		},
		"clear_fields": func(f *txFixture, ctx context.Context, pts []domain.DataPoint) error {
			_, err := f.points.BulkClearFields(ctx, pts, []string{"upload"})
			return err
		},
		"change_source": func(f *txFixture, ctx context.Context, pts []domain.DataPoint) error {
			_, err := f.points.BulkSetSource(ctx, pts, domain.QuiSource)
			return err
		},
	}
	for name, op := range ops {
		t.Run(name, func(t *testing.T) {
			f, snap := newTxFixture(t)
			a := fullPoint(f.t1, baseTime, domain.APISource)
			b := fullPoint(f.t1, baseTime.Add(time.Hour), domain.APISource)
			mustCreate(t, f.points, a, b)
			before := snap()

			err := f.tx.WithinTx(context.Background(), func(ctx context.Context) error {
				if err := op(f, ctx, []domain.DataPoint{key(a), key(b)}); err != nil {
					return err
				}
				return errAbort
			})
			if !errors.Is(err, errAbort) {
				t.Errorf("WithinTx = %v, want errAbort", err)
			}
			if after := snap(); !equalSnapshots(before, after) {
				t.Errorf("bulk %s survived the caller's rollback\nbefore: %v\nafter:  %v", name, before, after)
			}
		})
	}
}

func equalSnapshots(a, b map[string][]string) bool {
	if len(a) != len(b) {
		return false
	}
	for k, rows := range a {
		other := b[k]
		if len(rows) != len(other) {
			return false
		}
		for i := range rows {
			if rows[i] != other[i] {
				return false
			}
		}
	}
	return true
}
