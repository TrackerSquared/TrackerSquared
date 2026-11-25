package service

import (
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"strconv"
	"testing"
	"time"
)

func (a *testApp) storedNotifications() []*domain.Notification {
	a.t.Helper()
	n, err := a.notificationRepo.GetAll(a.ctx)
	if err != nil {
		a.t.Fatalf("get notifications: %v", err)
	}
	return n
}

// A dispatched notification is stored, sent to the webhooks and pushed to every listener.
func TestDispatchNotification(t *testing.T) {
	a := newTestApp(t)
	listener := a.events.Subscribe()
	defer a.events.Unsubscribe(listener)

	n := &domain.Notification{Type: domain.InfoNotif, Title: "hello", Message: "world"}
	if err := a.notif.DispatchNotification(a.ctx, n); err != nil {
		t.Fatalf("DispatchNotification: %v", err)
	}
	stored := a.storedNotifications()
	if len(stored) != 1 || stored[0].Title != "hello" || stored[0].Message != "world" || stored[0].IsRead {
		t.Errorf("stored = %+v, want one unread hello/world", stored)
	}
	if sent := a.shoutrrr.Sent(); len(sent) != 1 || sent[0].Title != "hello" {
		t.Errorf("webhook sends = %+v, want one", sent)
	}
	select {
	case ev := <-listener:
		got := ev.Notification
		if got == nil || got.Title != "hello" || got.ID != stored[0].ID || len(ev.Trackers) != 0 {
			t.Errorf("broadcast = %+v, want an event carrying only the stored notification", ev)
		}
	case <-time.After(time.Second):
		t.Errorf("nothing broadcast")
	}
}

// A notification with a duplication key that was already used is dropped quietly: not
// stored, sent or broadcast again.
func TestDispatchNotificationDeduplicates(t *testing.T) {
	a := newTestApp(t)
	key := "session-1"
	if err := a.notif.DispatchNotification(a.ctx, &domain.Notification{Type: domain.AlertNotif, Title: "first", DuplicationKey: &key}); err != nil {
		t.Fatalf("first dispatch: %v", err)
	}
	listener := a.events.Subscribe()
	defer a.events.Unsubscribe(listener)

	if err := a.notif.DispatchNotification(a.ctx, &domain.Notification{Type: domain.AlertNotif, Title: "again", DuplicationKey: &key}); err != nil {
		t.Errorf("duplicate dispatch = %v, want nil", err)
	}
	if n := len(a.storedNotifications()); n != 1 {
		t.Errorf("stored %d notifications, want 1", n)
	}
	if n := len(a.shoutrrr.Sent()); n != 1 {
		t.Errorf("sent %d webhooks, want 1", n)
	}
	select {
	case got := <-listener:
		t.Errorf("duplicate broadcast: %+v", got)
	default:
	}
}

func TestNotificationActions(t *testing.T) {
	send := func(payload map[string]string) *domain.Action {
		return &domain.Action{Type: domain.NotifAction, Target: domain.SendNotif, Payload: payload}
	}
	t.Run("send", func(t *testing.T) {
		a := newTestApp(t)
		if err := a.notif.Execute(a.ctx, send(map[string]string{"type": "info", "title": "t", "message": "m"})); err != nil {
			t.Fatalf("Execute: %v", err)
		}
		if n := a.storedNotifications(); len(n) != 1 || n[0].Type != domain.InfoNotif || n[0].Title != "t" || n[0].Message != "m" {
			t.Errorf("stored = %+v", n)
		}
	})
	for name, payload := range map[string]map[string]string{
		"no type":    {"title": "t", "message": "m"},
		"no title":   {"type": "info", "message": "m"},
		"no message": {"type": "info", "title": "t"},
		"no payload": nil,
	} {
		t.Run("send with "+name, func(t *testing.T) {
			a := newTestApp(t)
			if err := a.notif.Execute(a.ctx, send(payload)); !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("Execute = %v, want ErrBadRequest", err)
			}
			if n := len(a.storedNotifications()); n != 0 {
				t.Errorf("stored %d notifications, want 0", n)
			}
		})
	}
	t.Run("delete", func(t *testing.T) {
		a := newTestApp(t)
		keep := &domain.Notification{Type: domain.InfoNotif, Title: "keep"}
		drop := &domain.Notification{Type: domain.InfoNotif, Title: "drop"}
		for _, n := range []*domain.Notification{keep, drop} {
			if err := a.notif.DispatchNotification(a.ctx, n); err != nil {
				t.Fatalf("DispatchNotification: %v", err)
			}
		}
		del := func(id string) error {
			return a.notif.Execute(a.ctx, &domain.Action{Type: domain.NotifAction, Target: domain.DeleteNotif, Payload: map[string]string{"notification_id": id}})
		}
		if err := del(strconv.FormatInt(drop.ID, 10)); err != nil {
			t.Fatalf("delete: %v", err)
		}
		if n := a.storedNotifications(); len(n) != 1 || n[0].ID != keep.ID {
			t.Errorf("left = %+v, want only %d", n, keep.ID)
		}
		if err := del("999"); !errors.Is(err, domain.ErrNotFound) {
			t.Errorf("delete unknown = %v, want ErrNotFound", err)
		}
		if err := del("abc"); !errors.Is(err, domain.ErrBadRequest) {
			t.Errorf("delete bad id = %v, want ErrBadRequest", err)
		}
	})
}
