// Package notification sends notifications to external services using shoutrrr
// URLs.
package notification

import (
	"errors"
	"log/slog"
	"sync"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/redact"

	"github.com/containrrr/shoutrrr"
	"github.com/containrrr/shoutrrr/pkg/router"
	"github.com/containrrr/shoutrrr/pkg/types"
)

type Notifier struct {
	sender *router.ServiceRouter
	urls   map[string]bool
	mu     sync.RWMutex
}

func NewNotifier(urls ...string) (*Notifier, error) {
	sender, err := shoutrrr.CreateSender(urls...)
	if err != nil {
		return nil, err
	}
	urlMap := make(map[string]bool, len(urls))
	for _, url := range urls {
		urlMap[url] = true
	}
	return &Notifier{
		sender: sender,
		urls:   urlMap,
	}, nil
}

func (n *Notifier) Send(notification *domain.Notification) {
	colours := map[domain.NotificationType]string{
		domain.TargetMet:    "0x16A34A",
		domain.TargetLost:   "0xEA580C",
		domain.InfoNotif:    "0x0088FF",
		domain.WarningNotif: "0xD97706",
		domain.AlertNotif:   "0xDC2626",
	}
	colour, isOk := colours[notification.Type]
	if !isOk {
		colour = colours[domain.InfoNotif]
	}
	params := &types.Params{
		"title": notification.Title,
		"color": colour,
	}
	n.mu.RLock()
	errs := n.sender.Send(notification.Message, params)
	n.mu.RUnlock()
	for _, err := range errs {
		if err != nil {
			slog.Warn("failed to send webhook", "title", notification.Title, "error", redact.URLs(err))
		}
	}
}

func (n *Notifier) TestClient(url string) error {
	if err := shoutrrr.Send(url, "This is a test!"); err != nil {
		return errors.New(redact.URLs(err))
	}
	return nil
}

func (n *Notifier) AddClient(url string) error {
	n.mu.Lock()
	err := n.sender.AddService(url)
	n.mu.Unlock()
	if err != nil {
		return err
	}
	n.mu.Lock()
	n.urls[url] = true
	n.mu.Unlock()
	return nil
}

func (n *Notifier) RemoveClient(url string) error {
	urls := make([]string, 0, len(n.urls))
	for k := range n.urls {
		if k == url {
			continue
		}
		urls = append(urls, k)
	}
	newSender, err := shoutrrr.CreateSender(urls...)
	if err != nil {
		return err
	}
	n.mu.Lock()
	defer n.mu.Unlock()
	n.sender = newSender
	delete(n.urls, url)
	return nil
}
