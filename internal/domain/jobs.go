package domain

import (
	"context"
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"
)

type JobsRepository interface {
	GetJobs(ctx context.Context) ([]*Job, error)
	GetJobsByCategory(ctx context.Context, category Category) ([]*Job, error)
	Create(ctx context.Context, job *Job) error
	Delete(ctx context.Context, id int64) error
	DeleteByCategory(ctx context.Context, category Category) error
	UpdateRunTimes(ctx context.Context, id int64, lastRun time.Time, nextRun time.Time) error
	UpdateNextRun(ctx context.Context, id int64, nextRun time.Time) error
	Update(ctx context.Context, job *Job) error
}

type Category string
type JobPayload map[string]string

const (
	TrackerSync           Category = "tracker_sync"
	AutomationJob         Category = "automation_job"
	TargetJob             Category = "target_job"
	VersionJob            Category = "version"
	TrackerEventJob       Category = "tracker_event_check"
	AutomationEvaluateJob Category = "automation_evaluate"
)

type Job struct {
	ID              int64      `json:"id"`
	Category        Category   `json:"category"`
	Payload         JobPayload `json:"payload"`
	LastRun         time.Time  `json:"last_run"`
	NextRun         time.Time  `json:"next_run"`
	CooldownSeconds int64      `json:"cooldown_seconds"`
}

func (j JobPayload) Value() (driver.Value, error) {
	bytes, err := json.Marshal(j)
	if err != nil {
		return nil, err
	}
	return string(bytes), nil
}

func (j *JobPayload) Scan(src any) error {
	if src == nil {
		*j = JobPayload{}
		return nil
	}
	var data []byte
	switch v := src.(type) {
	case []byte:
		data = v
	case string:
		data = []byte(v)
	default:
		return fmt.Errorf("unsupported type for Job: %T", src)
	}

	return json.Unmarshal(data, j)
}
