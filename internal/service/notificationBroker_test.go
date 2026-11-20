package service

import (
	"sync"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// waitClosed fails unless ch is closed (drained of any buffered values) within a short wait.
func waitClosed(t *testing.T, ch chan *domain.Notification) {
	t.Helper()
	deadline := time.After(time.Second)
	for {
		select {
		case _, ok := <-ch:
			if !ok {
				return
			}
		case <-deadline:
			t.Fatal("channel still open: a stream reading it would never end")
		}
	}
}

// waitReceive fails unless ch delivers n within a short wait.
func waitReceive(t *testing.T, ch chan *domain.Notification, want *domain.Notification) {
	t.Helper()
	select {
	case got, ok := <-ch:
		if !ok {
			t.Fatal("channel closed, want a notification")
		}
		if got != want {
			t.Fatalf("received %+v, want %+v", got, want)
		}
	case <-time.After(time.Second):
		t.Fatal("no notification received")
	}
}

func assertNothingReceived(t *testing.T, ch chan *domain.Notification) {
	t.Helper()
	select {
	case n, ok := <-ch:
		t.Fatalf("received (%+v, open=%v), want nothing", n, ok)
	default:
	}
}

func TestBroker_BroadcastReachesEverySubscriber(t *testing.T) {
	b := NewNotificationBroker()
	a, c := b.Subscribe(), b.Subscribe()
	n := &domain.Notification{Title: "hello"}

	b.Broadcast(n)

	waitReceive(t, a, n)
	waitReceive(t, c, n)
}

func TestBroker_UnsubscribeClosesAndStopsDelivery(t *testing.T) {
	b := NewNotificationBroker()
	gone, kept := b.Subscribe(), b.Subscribe()

	b.Unsubscribe(gone)
	waitClosed(t, gone)

	n := &domain.Notification{Title: "after"}
	b.Broadcast(n)
	waitReceive(t, kept, n)
}

func TestBroker_UnsubscribeTwiceIsHarmless(t *testing.T) {
	b := NewNotificationBroker()
	ch := b.Subscribe()
	b.Unsubscribe(ch)
	b.Unsubscribe(ch)
}

// A subscriber whose buffer is full is skipped, so one slow client can't hold up the others.
func TestBroker_FullSubscriberDoesNotBlockBroadcast(t *testing.T) {
	b := NewNotificationBroker()
	slow, fast := b.Subscribe(), b.Subscribe()

	done := make(chan struct{})
	go func() {
		defer close(done)
		for range 100 {
			b.Broadcast(&domain.Notification{})
			<-fast
		}
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Broadcast blocked on a subscriber that isn't reading")
	}
	if len(slow) != cap(slow) {
		t.Errorf("slow subscriber holds %d notifications, want its buffer (%d) filled", len(slow), cap(slow))
	}
}

func TestBroker_CloseClosesEverySubscriber(t *testing.T) {
	b := NewNotificationBroker()
	a, c := b.Subscribe(), b.Subscribe()

	b.Close()

	waitClosed(t, a)
	waitClosed(t, c)
}

// The stream handler defers Unsubscribe, so it runs after Close has already closed the channel.
func TestBroker_UnsubscribeAfterCloseIsHarmless(t *testing.T) {
	b := NewNotificationBroker()
	ch := b.Subscribe()
	b.Close()
	b.Unsubscribe(ch)
}

func TestBroker_CloseTwiceIsHarmless(t *testing.T) {
	b := NewNotificationBroker()
	b.Subscribe()
	b.Close()
	b.Close()
}

// A request accepted just before shutdown can subscribe after Close. It must get a channel
// that is already closed, or its stream holds the server open.
func TestBroker_SubscribeAfterCloseIsClosed(t *testing.T) {
	b := NewNotificationBroker()
	b.Close()

	ch := b.Subscribe()

	waitClosed(t, ch)
}

func TestBroker_BroadcastAfterCloseIsHarmless(t *testing.T) {
	b := NewNotificationBroker()
	ch := b.Subscribe()
	b.Close()
	waitClosed(t, ch)

	b.Broadcast(&domain.Notification{})

	late := b.Subscribe()
	b.Broadcast(&domain.Notification{})
	waitClosed(t, late)
}

// Streams come and go while notifications are sent and the server shuts down. Run with -race:
// nothing may panic (send on or close of a closed channel) and every channel must end closed.
func TestBroker_ConcurrentUseWithClose(t *testing.T) {
	b := NewNotificationBroker()

	var wg sync.WaitGroup
	for range 20 {
		wg.Go(func() {
			for range 50 {
				ch := b.Subscribe()
				b.Broadcast(&domain.Notification{})
				b.Unsubscribe(ch)
			}
		})
	}
	held := make([]chan *domain.Notification, 20)
	for i := range held {
		held[i] = b.Subscribe()
	}
	wg.Go(func() {
		time.Sleep(time.Millisecond)
		b.Close()
	})
	wg.Wait()

	for _, ch := range held {
		waitClosed(t, ch)
	}
}
