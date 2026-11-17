package domain

import (
	"net/url"
	"strconv"
)

type UserscriptMetadata struct {
	Name            string   `json:"name"`
	Version         string   `json:"version"`
	Slug            string   `json:"slug"`
	BaseURL         string   `json:"base_url"`
	Matches         []string `json:"matches"`
	CooldownMinutes int      `json:"cooldown_minutes"`
	RetryCount      int      `json:"retry_count"`
	BackoffMinutes  int      `json:"backoff_minutes"`
	CooldownNotifs  int      `json:"-"`
	APIKey          string   `json:"-"`
	TrackerScript   string   `json:"-"`
	Queries         string   `json:"-"`
}

type UserscriptQuery struct {
	CooldownMinutes *int
	CooldownNotifs  *int
	RetryCount      *int
	BackoffMinutes  *int
	APIKey          *string
}

func (q UserscriptQuery) QueryString() string {
	vals := url.Values{}
	if q.CooldownMinutes != nil {
		vals.Set("cooldown", strconv.Itoa(*q.CooldownMinutes))
	}
	if q.CooldownNotifs != nil {
		vals.Set("notifs", strconv.Itoa(*q.CooldownNotifs))
	}
	if q.RetryCount != nil {
		vals.Set("retries", strconv.Itoa(*q.RetryCount))
	}
	if q.BackoffMinutes != nil {
		vals.Set("backoff", strconv.Itoa(*q.BackoffMinutes))
	}
	if q.APIKey != nil {
		vals.Set("api_key", *q.APIKey)
	}

	encoded := vals.Encode()
	if encoded == "" {
		return ""
	}
	return "?" + encoded
}
