package domain

type PreviewTarget struct {
	TrackerSlug string
	BaseURL     string
	Credentials *Credentials
}

type StepFetch struct {
	Name        string
	Status      int
	ContentType string
	Body        []byte
	Exports     map[string]string
	Err         error
}

type StepProcess struct {
	Data     *TrackerData
	Exports  map[string]string
	Warnings []ResponseWarning
	Err      error
}
