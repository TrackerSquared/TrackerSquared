package fetch

import (
	"context"
)

type StaticData[T any] struct {
	data T
}

func NewStaticData[T any](initialVal T) *StaticData[T] {
	return &StaticData[T]{
		data: initialVal,
	}
}

func (c *StaticData[T]) Get(ctx context.Context) (T, error) {
	return c.data, nil
}

func (c *StaticData[T]) Fetch(ctx context.Context) (bool, error) {
	return false, nil
}

func (c *StaticData[T]) ForceFetch(ctx context.Context) (bool, error) {
	return false, nil
}
