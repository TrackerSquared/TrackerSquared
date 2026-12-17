package domain

type SystemInfo struct {
	HostRateLimitMS             int64 `json:"host_rate_limit_ms"`
	MinimumSyncFrequencySeconds int64 `json:"minimum_sync_frequency_seconds"`
}

type Version struct {
	Version         string  `json:"version"`
	LatestVersion   *string `json:"latest_version,omitempty"`
	UpdateAvailable *bool   `json:"update_available,omitempty"`
	Commit          string  `json:"commit"`
}
