package handler

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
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
	mux.HandleFunc("POST /api/jobs/{id}/run", domain.JobsWriteScope, h.queueJob)
}

func (h *JobsHandler) getJobs(w http.ResponseWriter, r *http.Request) {
	jobs, err := h.jobsService.GetJobs(r.Context())
	if err != nil {
		serverError(w, r, "failed to get jobs", err)
		return
	}

	sendJSON(w, http.StatusOK, jobs)
}

func (h *JobsHandler) queueJob(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		http.Error(w, "id must be an integer", http.StatusBadRequest)
		return
	}

	err = h.jobsService.QueueJob(r.Context(), id)
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrNotFound):
			http.Error(w, "job not found", http.StatusNotFound)
		default:
			httpError(w, http.StatusInternalServerError)
		}
		return
	}
	w.WriteHeader(http.StatusAccepted)
}
