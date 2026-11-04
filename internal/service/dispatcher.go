package service

import (
	"context"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type ActionDispatcher struct {
	executors map[domain.ActionType]domain.ActionExecutor
}

func NewActionDispatcher(execs ...domain.ActionExecutor) *ActionDispatcher {
	executors := make(map[domain.ActionType]domain.ActionExecutor)
	for _, e := range execs {
		executors[e.GetActionType()] = e
	}
	return &ActionDispatcher{
		executors: executors,
	}
}

func (d *ActionDispatcher) Validate(ctx context.Context, action *domain.Action) error {
	executor, ok := d.executors[action.Type]
	if !ok {
		return domain.ErrBadAction
	}
	return executor.Validate(ctx, action)
}

func (d *ActionDispatcher) Register(exec domain.ActionExecutor) {
	d.executors[exec.GetActionType()] = exec
}

func (d *ActionDispatcher) Dispatch(ctx context.Context, action *domain.Action) error {
	executor, exists := d.executors[action.Type]
	if !exists || executor == nil {
		return domain.ErrExecutorNotRegistered
	}
	return executor.Execute(ctx, action)
}
