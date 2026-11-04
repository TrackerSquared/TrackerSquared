package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"sync"
)

type NotificationBroker struct {
	mu      sync.RWMutex
	clients map[chan *domain.Notification]struct{}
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
	b.clients[ch] = struct{}{}
	return ch
}

func (b *NotificationBroker) Unsubscribe(ch chan *domain.Notification) {
	b.mu.Lock()
	defer b.mu.Unlock()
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
