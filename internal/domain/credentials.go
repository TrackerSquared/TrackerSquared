package domain

import (
	"context"
	"fmt"
	"log/slog"
)

type Credentials struct {
	TrackerSlug string
	Username    string
	APIKey      string
	// TODO: BREAKING remove password and cookies
	Password string
	Cookies  string
}

func (c *Credentials) Validate() error {
	if c.Password == "" && c.APIKey == "" && c.Cookies == "" {
		return fmt.Errorf("missing credentials: %w", ErrBadRequest)
	}
	return nil
}

func (c *Credentials) String() string {
	return fmt.Sprintf("Credentials{Username: %q}", c.Username)
}

func (c *Credentials) IsZero() bool {
	return c.Username == "" && c.Password == "" && c.APIKey == "" && c.Cookies == ""
}

func (c *Credentials) GoString() string {
	return c.String()
}

func (c Credentials) LogValue() slog.Value {
	fields := []slog.Attr{slog.String("username", c.Username)}
	if c.Password != "" {
		fields = append(fields, slog.String("password", "[REDACTED]"))
	}
	if c.APIKey != "" {
		fields = append(fields, slog.String("api_key", "[REDACTED]"))
	}
	if c.Cookies != "" {
		fields = append(fields, slog.String("cookies", "[REDACTED]"))
	}
	return slog.GroupValue(fields...)
}

func (c Credentials) Present() CredentialsPresent {
	return CredentialsPresent{
		TrackerSlug: c.TrackerSlug,
		Username:    c.Username != "",
		Password:    c.Password != "",
		APIKey:      c.APIKey != "",
		Cookies:     c.Cookies != "",
	}
}

type CredentialsPresent struct {
	TrackerSlug string `json:"tracker_slug,omitempty"`
	Username    bool   `json:"has_username"`
	Password    bool   `json:"has_password"`
	APIKey      bool   `json:"has_api_key"`
	Cookies     bool   `json:"has_cookies"`
}

type UpdateCredsParams struct {
	Username *string
	Password *string
	APIKey   *string
	Cookies  *string
}

func (c *UpdateCredsParams) ApplyTo(creds *Credentials) {
	if c.Username != nil {
		creds.Username = *c.Username
	}
	if c.Password != nil {
		creds.Password = *c.Password
	}
	if c.APIKey != nil {
		creds.APIKey = *c.APIKey
	}
	if c.Cookies != nil {
		creds.Cookies = *c.Cookies
	}
}

type CredentialRepository interface {
	GetByTrackerSlug(ctx context.Context, slug string) (*Credentials, error)
	Create(ctx context.Context, credentials *Credentials) error
	Update(ctx context.Context, credentials *Credentials) error
	Delete(ctx context.Context, trackerSlug string) error
}

type CredentialStatus string

const (
	SavedCreds       CredentialStatus = "saved"
	MissingCreds     CredentialStatus = "missing"
	NotNeededCreds   CredentialStatus = "not_needed"
	RejectedCreds    CredentialStatus = "rejected"
	UnreachableCreds CredentialStatus = "unreachable"
	UnexpectedCreds  CredentialStatus = "unexpected"
	FailedCreds      CredentialStatus = "failed"
)
