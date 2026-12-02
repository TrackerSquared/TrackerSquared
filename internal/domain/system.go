package domain

type Version struct {
	Version         string  `json:"version"`
	LatestVersion   *string `json:"latest_version,omitempty"`
	UpdateAvailable *bool   `json:"update_available,omitempty"`
	Commit          string  `json:"commit"`
}
