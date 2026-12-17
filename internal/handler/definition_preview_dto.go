package handler

import (
	"encoding/json"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

type previewFetchRequest struct {
	TrackerSlug string                   `json:"tracker_slug"`
	BaseURL     string                   `json:"base_url"`
	Credentials *UpdateCredentialRequest `json:"credentials"`
	Steps       []domain.StepsDef        `json:"steps"`
}

func (req *previewFetchRequest) toTarget() domain.PreviewTarget {
	target := domain.PreviewTarget{TrackerSlug: req.TrackerSlug, BaseURL: req.BaseURL}
	if req.Credentials != nil {
		target.Credentials = &domain.Credentials{}
		params := req.Credentials.toParams()
		params.ApplyTo(target.Credentials)
	}
	return target
}

type previewFetchResponse struct {
	Steps []previewFetchStepDTO `json:"steps"`
}

type previewFetchStepDTO struct {
	Name        string            `json:"name"`
	Status      int               `json:"status,omitempty"`
	ContentType string            `json:"content_type,omitempty"`
	JSON        json.RawMessage   `json:"json,omitempty"`
	Text        *string           `json:"text,omitempty"`
	Exports     map[string]string `json:"exports,omitempty"`
	Error       string            `json:"error,omitempty"`
}

func toPreviewFetchResponse(fetched []domain.StepFetch) previewFetchResponse {
	resp := previewFetchResponse{Steps: make([]previewFetchStepDTO, 0, len(fetched))}
	for _, f := range fetched {
		step := previewFetchStepDTO{
			Name:        f.Name,
			Status:      f.Status,
			ContentType: f.ContentType,
			Exports:     f.Exports,
		}
		if f.Body != nil {
			if json.Valid(f.Body) {
				step.JSON = f.Body
			} else {
				text := string(f.Body)
				step.Text = &text
			}
		}
		if f.Err != nil {
			step.Error = f.Err.Error()
		}
		resp.Steps = append(resp.Steps, step)
	}
	return resp
}

type previewProcessRequest struct {
	Steps  []domain.StepsDef `json:"steps"`
	Bodies []json.RawMessage `json:"bodies"`
}

type previewProcessResponse struct {
	Steps []previewProcessStepDTO `json:"steps"`
}

type previewProcessStepDTO struct {
	Extracted *previewExtractedDTO `json:"extracted,omitempty"`
	Exports   map[string]string    `json:"exports,omitempty"`
	Warnings  []responseWarningDTO `json:"warnings"`
	Error     string               `json:"error,omitempty"`
}

type previewExtractedDTO struct {
	Uploaded        *units.ByteSize                                            `json:"uploaded,omitempty"`
	Downloaded      *units.ByteSize                                            `json:"downloaded,omitempty"`
	BonusPoints     *float64                                                   `json:"bonus_points,omitempty"`
	UserGroup       *string                                                    `json:"user_group,omitempty"`
	Seeding         *int                                                       `json:"seeding,omitempty"`
	Seedsize        *units.Seedsize                                            `json:"seedsize,omitempty"`
	Uploads         *int                                                       `json:"uploads,omitempty"`
	Snatched        *int                                                       `json:"snatched,omitempty"`
	Tokens          *int                                                       `json:"tokens,omitempty"`
	RequiredRatio   *float64                                                   `json:"required_ratio,omitempty"`
	AverageSeedtime *units.Duration                                            `json:"average_seedtime,omitempty"`
	JoinDate        *time.Time                                                 `json:"join_date,omitempty"`
	Custom          map[string]any                                             `json:"custom,omitempty"`
	TrackerEvents   map[domain.TrackerEventKind]domain.TrackerEventObservation `json:"tracker_events,omitempty"`
}

func toPreviewProcessResponse(processed []domain.StepProcess) previewProcessResponse {
	resp := previewProcessResponse{Steps: make([]previewProcessStepDTO, 0, len(processed))}
	for _, p := range processed {
		step := previewProcessStepDTO{
			Exports:  p.Exports,
			Warnings: toResponseWarnings(p.Warnings),
		}
		if p.Data != nil {
			step.Extracted = &previewExtractedDTO{
				Uploaded:        p.Data.Upload,
				Downloaded:      p.Data.Download,
				BonusPoints:     p.Data.BonusPoints,
				UserGroup:       p.Data.UserGroup,
				Seeding:         p.Data.Seeding,
				Seedsize:        p.Data.Seedsize,
				Uploads:         p.Data.Uploads,
				Snatched:        p.Data.Snatched,
				Tokens:          p.Data.Tokens,
				RequiredRatio:   p.Data.RequiredRatio,
				AverageSeedtime: p.Data.AvgSeedtime,
				JoinDate:        p.Data.JoinDate,
				Custom:          p.Data.CustomMetrics,
				TrackerEvents:   p.Data.TrackerEvents,
			}
		}
		if p.Err != nil {
			step.Error = p.Err.Error()
		}
		resp.Steps = append(resp.Steps, step)
	}
	return resp
}
