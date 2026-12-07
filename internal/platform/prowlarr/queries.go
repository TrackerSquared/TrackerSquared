package prowlarr

type BulkRequestBody struct {
	IDs []int64 `json:"ids"`

	Enable       *bool  `json:"enable,omitempty"`
	AppProfileID *int64 `json:"appProfileId,omitempty"`
	Priority     *int64 `json:"priority,omitempty"`
}
