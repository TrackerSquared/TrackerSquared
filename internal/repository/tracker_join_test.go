package repository

import (
	"context"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func joinString(j domain.Join) string {
	s := func(p *string) string {
		if p == nil {
			return "<nil>"
		}
		return *p
	}
	m := "<nil>"
	if j.Method != nil {
		m = string(*j.Method)
	}
	return m + "|" + s(j.From) + "|" + s(j.Note)
}

// Every read path returns the join as it was written, and an update writes all three fields.
func TestTrackerJoinRoundTrips(t *testing.T) {
	ctx := context.Background()
	db := newTestDB(t)
	repo := NewTrackerRepository(db)

	tr := &domain.Tracker{Slug: "abc", Name: "ABC", URL: "https://abc.example", Join: domain.Join{
		Method: new(domain.InviteJoin), From: new("red"), Note: new("from a friend"),
	}}
	if err := repo.Create(ctx, tr); err != nil {
		t.Fatalf("Create: %v", err)
	}
	const want = "invite|red|from a friend"

	got, err := repo.GetBySlug(ctx, "abc")
	if err != nil {
		t.Fatalf("GetBySlug: %v", err)
	}
	if j := joinString(got.Join); j != want {
		t.Errorf("GetBySlug join = %s, want %s", j, want)
	}
	list, err := repo.List(ctx)
	if err != nil || len(list) != 1 {
		t.Fatalf("List = %v, %v", list, err)
	}
	if j := joinString(list[0].Join); j != want {
		t.Errorf("List join = %s, want %s", j, want)
	}
	some, err := repo.ListBySlugs(ctx, []string{"abc"})
	if err != nil || len(some) != 1 {
		t.Fatalf("ListBySlugs = %v, %v", some, err)
	}
	if j := joinString(some[0].Join); j != want {
		t.Errorf("ListBySlugs join = %s, want %s", j, want)
	}

	got.Join = domain.Join{Method: new(domain.RecruitmentJoin), From: new("ops")}
	if err := repo.Update(ctx, got); err != nil {
		t.Fatalf("Update: %v", err)
	}
	got, _ = repo.GetBySlug(ctx, "abc")
	if j, want := joinString(got.Join), "recruitment|ops|<nil>"; j != want {
		t.Errorf("join after update = %s, want %s (the old note must not survive)", j, want)
	}

	got.Join = domain.Join{}
	if err := repo.Update(ctx, got); err != nil {
		t.Fatalf("Update: %v", err)
	}
	got, _ = repo.GetBySlug(ctx, "abc")
	if j, want := joinString(got.Join), "<nil>|<nil>|<nil>"; j != want {
		t.Errorf("join after clearing = %s, want %s", j, want)
	}
	if n := rowCount(t, db, "trackers", "join_method IS NULL AND joined_from IS NULL AND join_note IS NULL"); n != 1 {
		t.Errorf("cleared join is not stored as NULLs")
	}
}

// A tracker added without a join reads back as unknown, not as empty strings.
func TestTrackerWithoutJoinIsUnknown(t *testing.T) {
	ctx := context.Background()
	db := newTestDB(t)
	repo := NewTrackerRepository(db)
	seedTracker(t, db, "raw", true)
	if err := repo.Create(ctx, &domain.Tracker{Slug: "made", Name: "Made", URL: "https://made.example"}); err != nil {
		t.Fatalf("Create: %v", err)
	}
	list, err := repo.List(ctx)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	for _, tr := range list {
		if j := joinString(tr.Join); j != "<nil>|<nil>|<nil>" {
			t.Errorf("%s join = %s, want all nil", tr.Slug, j)
		}
	}
}

// joined_from is history, not a reference: deleting the tracker it names leaves it as it was.
func TestTrackerDeleteKeepsChildrensJoinedFrom(t *testing.T) {
	ctx := context.Background()
	db := newTestDB(t)
	repo := NewTrackerRepository(db)
	seedTracker(t, db, "parent", true)
	child := &domain.Tracker{Slug: "child", Name: "Child", URL: "https://child.example", Join: domain.Join{
		Method: new(domain.InviteJoin), From: new("parent"),
	}}
	if err := repo.Create(ctx, child); err != nil {
		t.Fatalf("Create: %v", err)
	}

	if err := repo.Delete(ctx, "parent"); err != nil {
		t.Fatalf("Delete: %v", err)
	}

	got, err := repo.GetBySlug(ctx, "child")
	if err != nil {
		t.Fatalf("GetBySlug: %v", err)
	}
	if j, want := joinString(got.Join), "invite|parent|<nil>"; j != want {
		t.Errorf("child join after deleting its parent = %s, want %s", j, want)
	}
}

// The database refuses a method outside the enum even when the domain check is bypassed.
func TestTrackerJoinMethodIsCheckedByTheDatabase(t *testing.T) {
	ctx := context.Background()
	db := newTestDB(t)
	repo := NewTrackerRepository(db)
	bad := domain.JoinMethod("seedbox")
	err := repo.Create(ctx, &domain.Tracker{Slug: "abc", Name: "ABC", URL: "https://abc.example", Join: domain.Join{Method: &bad}})
	if err == nil {
		t.Errorf("Create with an unknown join method succeeded, want the CHECK constraint to reject it")
	}
	if n := rowCount(t, db, "trackers", "slug = ?", "abc"); n != 0 {
		t.Errorf("tracker with an unknown join method was stored")
	}
}
