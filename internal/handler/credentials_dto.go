package handler

import "github.com/TrackerSquared/TrackerSquared/internal/domain"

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
