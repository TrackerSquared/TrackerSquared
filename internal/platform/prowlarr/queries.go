package prowlarr

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type BulkRequestBody struct {
	IDs []int64 `json:"ids"`

	Enable       *bool  `json:"enable,omitempty"`
	AppProfileID *int64 `json:"appProfileId,omitempty"`
	Priority     *int64 `json:"priority,omitempty"`
}

type field struct {
	Name  string `json:"name"`
	Value any    `json:"value"`
}

type indexerResponse struct {
	Name   string   `json:"name"`
	Urls   []string `json:"indexerUrls"`
	Fields []field  `json:"fields"`
}

func parseTracker(response indexerResponse) (*domain.Tracker, *domain.Credentials) {
	var tracker domain.Tracker
	var creds domain.Credentials

	tracker.Name = response.Name
	if len(response.Urls) > 0 {
		tracker.URL = response.Urls[0]
	}

	for _, f := range response.Fields {
		if f.Name == "apikey" {
			creds.APIKey = fmt.Sprint(f.Value)
		}
	}

	return &tracker, &creds
}
