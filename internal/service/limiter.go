package service

import (
	"net/http"
	"sync"
	"time"

	"golang.org/x/time/rate"
)

type LimitRegistry struct {
	mu       sync.Mutex
	limiters map[string]*rate.Limiter
	duration time.Duration
}

func NewLimitRegistry(limit time.Duration) *LimitRegistry {
	return &LimitRegistry{
		duration: limit,
		limiters: make(map[string]*rate.Limiter),
	}
}

func (r *LimitRegistry) Get(host string) *rate.Limiter {
	r.mu.Lock()
	defer r.mu.Unlock()

	if l, exists := r.limiters[host]; exists {
		return l
	}
	l := rate.NewLimiter(rate.Every(r.duration), 1)
	r.limiters[host] = l
	return l
}

type RateLimitedTransport struct {
	base     http.RoundTripper
	registry *LimitRegistry
}

func NewRateLimitedTransport(limit time.Duration) *RateLimitedTransport {
	limitRegistry := NewLimitRegistry(limit)
	return &RateLimitedTransport{
		base:     http.DefaultTransport,
		registry: limitRegistry,
	}
}

func (t *RateLimitedTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	host := req.URL.Hostname()
	if host == "" {
		host = req.Host
	}
	limiter := t.registry.Get(host)
	if err := limiter.Wait(req.Context()); err != nil {
		return nil, err
	}
	return t.base.RoundTrip(req)
}
