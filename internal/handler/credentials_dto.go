package handler

import (
	"errors"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type credentialsResponse struct {
	TrackerSlug string `json:"tracker_slug"`
	Username    string `json:"username"`
	Password    string `json:"password"`
	APIKey      string `json:"api_key"`
	Cookies     string `json:"cookies"`
}

func maskSecret(s string) string {
	if len(s) == 0 {
		return ""
	}
	if len(s) <= 4 {
		return "****"
	}
	return "****" + s[len(s)-4:]
}

func toCredentialsResponse(c *domain.Credentials) credentialsResponse {
	return credentialsResponse{
		TrackerSlug: c.TrackerSlug,
		Username:    c.Username,
		Password:    maskSecret(c.Password),
		APIKey:      maskSecret(c.APIKey),
		Cookies:     maskSecret(c.Cookies),
	}
}

type UpdateCredentialRequest struct {
	Username *string `json:"username"`
	Password *string `json:"password"`
	APIKey   *string `json:"api_key"`
	Cookies  *string `json:"cookies"`
}

func (req *UpdateCredentialRequest) toParams() domain.UpdateCredsParams {
	return domain.UpdateCredsParams{
		Username: req.Username,
		Password: req.Password,
		APIKey:   req.APIKey,
		Cookies:  req.Cookies,
	}
}

type credentialsTestResponse struct {
	Warnings []responseWarningDTO `json:"warnings"`
}

type responseWarningDTO struct {
	Step    string `json:"step"`
	Field   string `json:"field"`
	Kind    string `json:"kind"`
	Message string `json:"message"`
}

func toCredentialsTestResponse(warnings []domain.ResponseWarning) credentialsTestResponse {
	return credentialsTestResponse{Warnings: toResponseWarnings(warnings)}
}

func toResponseWarnings(warnings []domain.ResponseWarning) []responseWarningDTO {
	dtos := make([]responseWarningDTO, 0, len(warnings))
	for _, w := range warnings {
		kind := "invalid"
		switch {
		case errors.Is(w, domain.ErrMissingResponseField):
			kind = "missing"
		case errors.Is(w, domain.ErrNilResponseField):
			kind = "null"
		}
		dtos = append(dtos, responseWarningDTO{
			Step:    w.Step,
			Field:   w.Field,
			Kind:    kind,
			Message: w.Err.Error(),
		})
	}
	return dtos
}
