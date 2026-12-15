package fetch

import (
	"context"
	"sync"
	"time"
)

type Cacher[T any] struct {
	reqURL     string
	cacheTime  time.Duration
	dataParser func(T, []byte) (T, error)

	mu sync.RWMutex

	eTag        string
	data        T
	lastChecked time.Time
}

func NewCacher[T any](reqURL string, cacheTime time.Duration, initialVal T, dataParser func(T, []byte) (T, error)) *Cacher[T] {
	return &Cacher[T]{
		reqURL:     reqURL,
		cacheTime:  cacheTime,
		dataParser: dataParser,
		data:       initialVal,
	}
}

func (c *Cacher[T]) Get(ctx context.Context) (T, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.data, nil
}

func (c *Cacher[T]) Fetch(ctx context.Context) (bool, error) {
	return c.fetch(ctx, false)
}

func (c *Cacher[T]) ForceFetch(ctx context.Context) (bool, error) {
	return c.fetch(ctx, true)
}

func (c *Cacher[T]) fetch(ctx context.Context, forced bool) (bool, error) {
	c.mu.RLock()
	lastChecked := c.lastChecked
	reqURL := c.reqURL
	eTag := c.eTag
	c.mu.RUnlock()

	if !forced && lastChecked.After(time.Now().UTC().Add(-c.cacheTime)) {
		return false, nil
	}

	data, changed, err := FetchIfChanged(ctx, reqURL, eTag)
	if err != nil {
		return false, err
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	c.lastChecked = time.Now().UTC()
	if changed {
		d, err := c.dataParser(c.data, data.Data)
		if err != nil {
			return false, err
		}
		c.data = d
		c.eTag = data.ETag
	}
	return changed, nil
}
