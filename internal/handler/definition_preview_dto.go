package handler

import (
	"encoding/json"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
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
