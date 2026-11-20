package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"sync"
)

type NotificationBroker struct {
	mu      sync.RWMutex
	clients map[chan *domain.Notification]struct{}
	closed  bool
}

func NewNotificationBroker() *NotificationBroker {
	return &NotificationBroker{
		clients: map[chan *domain.Notification]struct{}{},
	}
}

func (b *NotificationBroker) Subscribe() chan *domain.Notification {
	b.mu.Lock()
	defer b.mu.Unlock()
	ch := make(chan *domain.Notification, 10)
	if b.closed {
		close(ch)
		return ch
	}
	b.clients[ch] = struct{}{}
	return ch
}

func (b *NotificationBroker) Unsubscribe(ch chan *domain.Notification) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if _, ok := b.clients[ch]; !ok {
		return
	}
	delete(b.clients, ch)
	close(ch)
}

func (b *NotificationBroker) Broadcast(n *domain.Notification) {
	b.mu.RLock()
	defer b.mu.RUnlock()
	for ch := range b.clients {
		select {
		case ch <- n:
		default:
		}
	}
}

func (b *NotificationBroker) Close() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.closed = true
	for c := range b.clients {
		close(c)
	}
	b.clients = map[chan *domain.Notification]struct{}{}
}
