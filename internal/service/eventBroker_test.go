package service

import (
	"sync"
	"testing"
	"time"
)

// testEvent stands in for any payload: the broker must not care what it carries.
type testEvent struct{ Name string }

// waitClosed fails unless ch is closed (drained of any buffered values) within a short wait.
func waitClosed[T any](t *testing.T, ch chan *T) {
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

// waitReceive fails unless ch delivers want within a short wait.
func waitReceive[T any](t *testing.T, ch chan *T, want *T) {
	t.Helper()
	select {
	case got, ok := <-ch:
		if !ok {
			t.Fatal("channel closed, want an event")
		}
		if got != want {
			t.Fatalf("received %+v, want %+v", got, want)
		}
	case <-time.After(time.Second):
		t.Fatal("no event received")
	}
}

func assertNothingReceived[T any](t *testing.T, ch chan *T) {
	t.Helper()
	select {
	case n, ok := <-ch:
		t.Fatalf("received (%+v, open=%v), want nothing", n, ok)
	default:
	}
}

func TestEventBroker_BroadcastReachesEverySubscriber(t *testing.T) {
	b := NewEventBroker[testEvent]()
	a, c := b.Subscribe(), b.Subscribe()
	n := &testEvent{Name: "hello"}

	b.Broadcast(n)

	waitReceive(t, a, n)
	waitReceive(t, c, n)
}

func TestEventBroker_UnsubscribeClosesAndStopsDelivery(t *testing.T) {
	b := NewEventBroker[testEvent]()
	gone, kept := b.Subscribe(), b.Subscribe()

	b.Unsubscribe(gone)
	waitClosed(t, gone)

	n := &testEvent{Name: "after"}
	b.Broadcast(n)
	waitReceive(t, kept, n)
}

func TestEventBroker_UnsubscribeTwiceIsHarmless(t *testing.T) {
	b := NewEventBroker[testEvent]()
	ch := b.Subscribe()
	b.Unsubscribe(ch)
	b.Unsubscribe(ch)
}

// A subscriber whose buffer is full is skipped, so one slow client can't hold up the others.
func TestEventBroker_FullSubscriberDoesNotBlockBroadcast(t *testing.T) {
	b := NewEventBroker[testEvent]()
	slow, fast := b.Subscribe(), b.Subscribe()

	done := make(chan struct{})
	go func() {
		defer close(done)
		for range 100 {
			b.Broadcast(&testEvent{})
			<-fast
		}
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Broadcast blocked on a subscriber that isn't reading")
	}
	if len(slow) != cap(slow) {
		t.Errorf("slow subscriber holds %d events, want its buffer (%d) filled", len(slow), cap(slow))
	}
}

func TestEventBroker_CloseClosesEverySubscriber(t *testing.T) {
	b := NewEventBroker[testEvent]()
	a, c := b.Subscribe(), b.Subscribe()

	b.Close()

	waitClosed(t, a)
	waitClosed(t, c)
}

// The stream handler defers Unsubscribe, so it runs after Close has already closed the channel.
func TestEventBroker_UnsubscribeAfterCloseIsHarmless(t *testing.T) {
	b := NewEventBroker[testEvent]()
	ch := b.Subscribe()
	b.Close()
	b.Unsubscribe(ch)
}

func TestEventBroker_CloseTwiceIsHarmless(t *testing.T) {
	b := NewEventBroker[testEvent]()
	b.Subscribe()
	b.Close()
	b.Close()
}

// A request accepted just before shutdown can subscribe after Close. It must get a channel
// that is already closed, or its stream holds the server open.
func TestEventBroker_SubscribeAfterCloseIsClosed(t *testing.T) {
	b := NewEventBroker[testEvent]()
	b.Close()

	ch := b.Subscribe()

	waitClosed(t, ch)
}

func TestEventBroker_BroadcastAfterCloseIsHarmless(t *testing.T) {
	b := NewEventBroker[testEvent]()
	ch := b.Subscribe()
	b.Close()
	waitClosed(t, ch)

	b.Broadcast(&testEvent{})

	late := b.Subscribe()
	b.Broadcast(&testEvent{})
	waitClosed(t, late)
}

// Streams come and go while events are sent and the server shuts down. Run with -race:
// nothing may panic (send on or close of a closed channel) and every channel must end closed.
func TestEventBroker_ConcurrentUseWithClose(t *testing.T) {
	b := NewEventBroker[testEvent]()

	var wg sync.WaitGroup
	for range 20 {
		wg.Go(func() {
			for range 50 {
				ch := b.Subscribe()
				b.Broadcast(&testEvent{})
				b.Unsubscribe(ch)
			}
		})
	}
	held := make([]chan *testEvent, 20)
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
