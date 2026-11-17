package handler

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"net/http"
)

type JobsHandler struct {
	jobsService *service.JobsService
}

func NewJobsHandler(
	jobsService *service.JobsService,
) *JobsHandler {
	return &JobsHandler{
		jobsService: jobsService,
	}
}

func (h *JobsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/jobs", domain.JobsReadScope, h.getJobs)
}

func (h *JobsHandler) getJobs(w http.ResponseWriter, r *http.Request) {
	jobs, err := h.jobsService.GetJobs(r.Context())
	if err != nil {
		http.Error(w, "failed to get jobs", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusOK, jobs)
}
