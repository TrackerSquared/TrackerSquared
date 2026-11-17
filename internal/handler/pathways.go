package handler

import (
	"cmp"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type PathwaysHandler struct {
	pathways *service.PathwayService
}

func NewPathwaysHandler(
	pathways *service.PathwayService,
) *PathwaysHandler {
	return &PathwaysHandler{
		pathways: pathways,
	}
}

func (h *PathwaysHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/pathways/status", domain.PathwaysReadScope, h.getStatus)
	mux.HandleFunc("GET /api/pathways/routes", domain.PathwaysReadScope, h.getRoutes)
	mux.HandleFunc("GET /api/pathways/trackers", domain.PathwaysReadScope, h.getTrackers)
	mux.HandleFunc("GET /api/pathways/trackers/{name}", domain.PathwaysReadScope, h.getTracker)
	mux.HandleFunc("GET /api/pathways/joinable", domain.PathwaysReadScope, h.getJoinable)
}

func (h *PathwaysHandler) getStatus(w http.ResponseWriter, r *http.Request) {
	sendJSON(w, http.StatusOK, struct {
		GeneratedAt time.Time `json:"generated_at"`
	}{
		GeneratedAt: h.pathways.GeneratedAt(),
	})
}

func (h *PathwaysHandler) getRoutes(w http.ResponseWriter, r *http.Request) {
	dest := r.URL.Query().Get("to")
	if dest == "" {
		http.Error(w, "must include a destination", http.StatusBadRequest)
		return
	}
	filter, err := parseRouteFilter(r)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	route, err := h.pathways.GetRoutesTo(r.Context(), dest, filter)
	if err != nil {
		if errors.Is(err, domain.ErrRouteToTrackerAlreadyIn) {
			http.Error(w, "already in that tracker", http.StatusConflict)
			return
		}
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "dest does not exist", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to find route", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, route)
}

func (h *PathwaysHandler) getTrackers(w http.ResponseWriter, r *http.Request) {
	invites, err := h.pathways.GetTrackers(r.Context())
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusInternalServerError)
		return
	}
	slices.SortFunc(invites, func(a, b *domain.PathwayTracker) int {
		return cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	sendJSON(w, http.StatusOK, invites)
}

func (h *PathwaysHandler) getTracker(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	invites, err := h.pathways.GetTracker(r.Context(), name)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker not found", http.StatusNotFound)
			return
		}
		http.Error(w, "unable to get tracker", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, invites)
}

func (h *PathwaysHandler) getJoinable(w http.ResponseWriter, r *http.Request) {
	filter, err := parseRouteFilter(r)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if len(filter.ExcludeMetrics) > 0 {
		http.Error(w, "metric exclusion not available on joinable", http.StatusBadRequest)
		return
	}
	invites, err := h.pathways.GetJoinable(r.Context(), filter)
	if err != nil {
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to get tracker", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, invites)
}

func parseRouteFilter(r *http.Request) (domain.RouteFilter, error) {
	query := r.URL.Query()
	filter := domain.RouteFilter{}

	if exclude := query.Get("exclude"); exclude != "" {
		filter.ExcludeMetrics = strings.Split(exclude, ",")
	}
	for _, m := range filter.ExcludeMetrics {
		if !domain.IsMetricReqKey(m) {
			return domain.RouteFilter{}, fmt.Errorf("unknown metric %s:%w", m, domain.ErrBadRequest)
		}
	}

	if active := query.Get("active"); active != "" {
		switch active {
		case "true":
			filter.ActiveOnly = new(true)
		case "false":
			filter.ActiveOnly = new(false)
		default:
			return domain.RouteFilter{}, fmt.Errorf("bad active value %s:%w", active, domain.ErrBadRequest)
		}
	}

	if inviteOnly := query.Get("invite_forums_only"); inviteOnly != "" {
		switch inviteOnly {
		case "true":
			filter.InviteForumsOnly = new(true)
		case "false":
			filter.InviteForumsOnly = new(false)
		default:
			return domain.RouteFilter{}, fmt.Errorf("bad invite_forums_only value %s:%w", inviteOnly, domain.ErrBadRequest)
		}
	}

	if avoid := query.Get("avoid"); avoid != "" {
		filter.AvoidTrackers = strings.Split(avoid, ",")
	}

	return filter, nil
}
