package domain

import (
	"errors"
	"fmt"
)

var (
	ErrNotFound            = errors.New("item not found")
	ErrTrackerNotFound     = fmt.Errorf("tracker not found: %w", ErrNotFound)
	ErrCredentialsNotFound = fmt.Errorf("creds not found: %w", ErrNotFound)
	ErrAutomationNotFound  = fmt.Errorf("automation not found: %w", ErrNotFound)
	ErrDefinitionNotFound  = fmt.Errorf("definition not found: %w", ErrNotFound)

	ErrBadRequest         = errors.New("bad request")
	ErrBadTrigger         = fmt.Errorf("bad trigger format: %w", ErrBadRequest)
	ErrBadAction          = fmt.Errorf("bad action format: %w", ErrBadRequest)
	ErrMetricNotSupported = fmt.Errorf("metric not supported: %w", ErrBadRequest)
	ErrBadDefinition      = fmt.Errorf("definition failed validation: %w", ErrBadRequest)

	ErrBadAutomation           = fmt.Errorf("automation failed to process: %w", ErrBadRequest)
	ErrIncorrectAutomationType = fmt.Errorf("type for automation does not match: %w", ErrBadAutomation)
	ErrMissingAutomationData   = fmt.Errorf("required data is missing: %w", ErrBadAutomation)
	ErrUnexpectedOperator      = fmt.Errorf("operator input was not an expected operator: %w", ErrBadAutomation)

	ErrNotConfigured = errors.New("action cannot be completed because its not configured")
	ErrDisabled      = errors.New("action cannot be completed its disabled")

	ErrUpstreamUnreachable  = errors.New("could not reach host")
	ErrActionRejected       = errors.New("action rejected by tracker")
	MakeErrActionRejected   = func(msg string) error { return fmt.Errorf("%s: %w", msg, ErrActionRejected) }
	ErrResponseUnrecognised = errors.New("tracker returned an unrecognised response")

	ErrConflict                = errors.New("key conflict")
	ErrDataPointConflict       = fmt.Errorf("data point: %w", ErrConflict)
	ErrConstraintConflict      = fmt.Errorf("constraint check failed: %w", ErrConflict)
	ErrRouteToTrackerAlreadyIn = fmt.Errorf("cannot get route to tracker already in: %w", ErrConflict)
	ErrTrackerEventOverlap     = fmt.Errorf("overlaps an existing tracker event: %w", ErrConflict)
	ErrNotificationDuplication = errors.New("notification already sent")

	ErrTrackerNotDefined    = errors.New("tracker has no definition yaml")
	ErrResponseNotMatching  = errors.New("response does not match definition")
	ErrMissingResponseField = fmt.Errorf("mapped field missing: %w", ErrResponseNotMatching)
	ErrNilResponseField     = errors.New("field is null")

	ErrInvalidCredentials = errors.New("invalid credentials")
	ErrMissingCredentials = errors.New("missing credentials")
	ErrSessionExpired     = errors.New("session expired")

	ErrNonMatchingMetric = errors.New("metric given doesnt match metric parsed")
	ErrTooManyPaths      = errors.New("type only supports one path")

	ErrExecutorNotRegistered = errors.New("executor not registered for action type")

	ErrIncorrectTriggerFormat = errors.New("trigger is not formatted correctly/use correct logic")

	ErrUnmodified = errors.New("resource is unmodified")

	ErrNoRoute = errors.New("no route found")

	ErrIntegrationFailed = errors.New("integration service failed")

	ErrBadVersion = errors.New("version does not meet requirements")
)

type DataPointError struct {
	Point DataPK
	Err   error
}

func NewDataPointPKError(dp DataPK, err error) *DataPointError {
	return &DataPointError{
		Point: dp,
		Err:   err,
	}
}

func NewDataPointError(dp DataPoint, err error) *DataPointError {
	return &DataPointError{
		Point: dp.PK(),
		Err:   err,
	}
}

func (e *DataPointError) Error() string {
	return fmt.Sprintf("datapoint %v: %v", e.Point.Timestamp, e.Err)
}

func (e *DataPointError) Unwrap() error {
	return e.Err
}

type ResponseWarning struct {
	Step  string
	Field string
	Err   error
}

func (w ResponseWarning) Error() string {
	return fmt.Sprintf("step %s: field %s: %v", w.Step, w.Field, w.Err)
}

func (w ResponseWarning) Unwrap() error { return w.Err }
