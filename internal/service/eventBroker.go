package service

import (
	"sync"
)

type EventBroker[T any] struct {
	mu      sync.RWMutex
	clients map[chan *T]struct{}
	closed  bool
}

func NewEventBroker[T any]() *EventBroker[T] {
	return &EventBroker[T]{
		clients: map[chan *T]struct{}{},
	}
}

func (b *EventBroker[T]) Subscribe() chan *T {
	b.mu.Lock()
	defer b.mu.Unlock()
	ch := make(chan *T, 20)
	if b.closed {
		close(ch)
		return ch
	}
	b.clients[ch] = struct{}{}
	return ch
}

func (b *EventBroker[T]) Unsubscribe(ch chan *T) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if _, ok := b.clients[ch]; !ok {
		return
	}
	delete(b.clients, ch)
	close(ch)
}

func (b *EventBroker[T]) Broadcast(d *T) {
	b.mu.RLock()
	defer b.mu.RUnlock()
	for ch := range b.clients {
		select {
		case ch <- d:
		default:
		}
	}
}

func (b *EventBroker[T]) Close() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.closed = true
	for c := range b.clients {
		close(c)
	}
	b.clients = map[chan *T]struct{}{}
}
