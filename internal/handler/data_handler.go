package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type DataHandler struct {
	dataPointService *service.DataPointService
	trackerFinder    domain.TrackerFinder
	ingestionService *service.IngestionService
	dataEvents       *service.EventBroker[domain.DataEvent]
}

func NewDataHandler(
	dataPointService *service.DataPointService,
	trackerFinder domain.TrackerFinder,
	ingestionService *service.IngestionService,
	dataEvents *service.EventBroker[domain.DataEvent],
) *DataHandler {
	return &DataHandler{
		dataPointService: dataPointService,
		trackerFinder:    trackerFinder,
		ingestionService: ingestionService,
		dataEvents:       dataEvents,
	}
}

func (h *DataHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/trackers/{slug}/data", domain.DataReadScope, h.getTrackerDataPoints)
	mux.HandleFunc("POST /api/trackers/{slug}/data", domain.DataWriteScope, h.addTrackerDataPoint)
	mux.HandleFunc("PUT /api/trackers/{slug}/data", domain.DataWriteScope, h.updateDataPoint)
	mux.HandleFunc("DELETE /api/trackers/{slug}/data", domain.DataWriteScope, h.deleteDataPoint)
	mux.HandleFunc("POST /api/trackers/{slug}/ingest", domain.IngestScope, requireSlug("slug", h.ingestDataPoint))

	mux.HandleFunc("GET /api/data", domain.DataReadScope, h.getDataPoints)
	mux.HandleFunc("GET /api/data/count", domain.DataReadScope, h.getCount)
	mux.HandleFunc("POST /api/data/bulk", domain.DataWriteScope, h.bulkDataUpdate)

	mux.HandleFunc("GET /api/data/events", domain.DataReadScope, h.streamDataEvents)
}

func (h *DataHandler) parseFilter(w http.ResponseWriter, r *http.Request) (*domain.DataPointFilter, error) {
	query := r.URL.Query()

	filter := domain.NewDataPointFilter()

	if rawFrom := query.Get("from"); rawFrom != "" {
		parseFrom, err := parseTime(rawFrom)
		if err != nil {
			http.Error(w, "bad timestamp", http.StatusBadRequest)
			return nil, err
		}
		filter.From = parseFrom
	}

	if rawTo := query.Get("to"); rawTo != "" {
		parseTo, err := parseTime(rawTo)
		if err != nil {
			http.Error(w, "bad timestamp", http.StatusBadRequest)
			return nil, err
		}
		filter.To = parseTo
	}

	if resolution := query.Get("resolution"); resolution != "auto" && resolution != "" {
		filter.Resolution = resolution
	} else if resolution == "auto" && !filter.From.IsZero() {
		filter.Resolution = domain.ResolutionAutoToPeriod(filter.From, filter.To)
	} else {
		filter.Resolution = "raw"
	}

	if rawLimit := query.Get("limit"); rawLimit != "" {
		limit, err := strconv.Atoi(rawLimit)
		if err != nil {
			http.Error(w, "invalid limit", http.StatusBadRequest)
			return nil, err
		}
		if limit < 0 {
			http.Error(w, "limit must be >= 0", http.StatusBadRequest)
			return nil, domain.ErrBadRequest
		}
		filter.Limit = limit
	}

	if rawOffset := query.Get("offset"); rawOffset != "" {
		offset, err := strconv.Atoi(rawOffset)
		if err != nil {
			http.Error(w, "invalid offset", http.StatusBadRequest)
			return nil, err
		}
		if offset < 0 {
			http.Error(w, "offset must be >= 0", http.StatusBadRequest)
			return nil, domain.ErrBadRequest
		}
		filter.Offset = offset
	}

	if source := domain.DataSource(query.Get("source")); source != "" {
		if !source.Validate() {
			http.Error(w, "invalid source", http.StatusBadRequest)
			return nil, domain.ErrBadRequest
		}
		filter.DataSource = domain.DataSource(source)
	}

	if trackerSlug := query.Get("tracker_slug"); trackerSlug != "" {
		if _, err := existingSlug(r.Context(), h.trackerFinder, trackerSlug); err != nil {
			http.Error(w, "invalid tracker slug", http.StatusBadRequest)
			return nil, err
		}
		filter.TrackerSlug = &trackerSlug
	}

	if contains := query.Get("contains"); contains != "" {
		filter.ContainsField = strings.Split(contains, ",")
	}

	if missing := query.Get("missing"); missing != "" {
		filter.MissingField = strings.Split(missing, ",")
	}

	if order := query.Get("order"); order != "" {
		filter.Order = order
	}

	if err := filter.Validate(); err != nil {
		http.Error(w, "bad filter", http.StatusBadRequest)
		slog.Warn("bad filter given", "filter", filter, "error", err)
		return nil, err
	}

	return &filter, nil
}

func (h *DataHandler) getTrackerDataPoints(w http.ResponseWriter, r *http.Request) {
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	filter, err := h.parseFilter(w, r)
	if err != nil {
		return
	}

	if filter.TrackerSlug != nil && *filter.TrackerSlug != trackerSlug {
		http.Error(w, "tracker slug does not match", http.StatusBadRequest)
		return
	}

	timestampQuery := r.URL.Query().Get("timestamp")
	if timestampQuery != "" {
		timestamp, err := parseTime(timestampQuery)
		if err != nil {
			http.Error(w, "bad timestamp", http.StatusBadRequest)
			return
		}

		if filter.DataSource == "" {
			http.Error(w, "missing source", http.StatusBadRequest)
			return
		}

		dp, err := h.dataPointService.GetDataPoint(r.Context(), trackerSlug, timestamp, filter.DataSource)
		if err != nil {
			if errors.Is(err, domain.ErrNotFound) {
				http.Error(w, "could not find item", http.StatusNotFound)
				return
			}
			http.Error(w, "couldn't get datapoint", http.StatusInternalServerError)
			return
		}
		sendJSON(w, http.StatusOK, dp)
		return
	}

	dataPoints, err := h.dataPointService.ListTrackerDataPoints(r.Context(), trackerSlug, *filter)
	if err != nil {
		http.Error(w, "failed to list datapoints", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusOK, dataPoints)
}

func (h *DataHandler) addTrackerDataPoint(w http.ResponseWriter, r *http.Request) {
	tracker, err := h.trackerFinder.GetTracker(r.Context(), r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	if !tracker.IsActive {
		http.Error(w, "tracker inactive", http.StatusConflict)
		return
	}

	var dataPointDTO DataPointDTO
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&dataPointDTO); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if !dataPointDTO.DataSource.Validate() {
		http.Error(w, "bad source", http.StatusBadRequest)
		return
	}

	dp := dataPointDTO.ToDataPoint()
	dp.TrackerSlug = tracker.Slug

	err = h.dataPointService.AddDataPoint(r.Context(), &dp)
	if err != nil {
		slog.Debug("error adding datapoint", "error", err)
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "datapoint conflict", http.StatusConflict)
			return
		}
		http.Error(w, "could not add datapoint", http.StatusInternalServerError)
		return
	}

	h.dataEvents.Broadcast(domain.NewDataEvent(tracker.Slug))

	w.WriteHeader(http.StatusNoContent)
}

func (h *DataHandler) ingestDataPoint(w http.ResponseWriter, r *http.Request) {
	tracker, err := h.trackerFinder.GetTracker(r.Context(), r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	var ingestedData IngestedData
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&ingestedData); err != nil {
		h.ingestionService.IngestError(r.Context(), tracker, domain.IngestionFailure{
			Stage:   "decode",
			Message: fmt.Sprintf("failed to decode request, error: %s", err),
		})
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if !ingestedData.DataSource.Validate() {
		http.Error(w, "bad source", http.StatusBadRequest)
		return
	}

	if ingestedData.Status == IngestedSuccess && ingestedData.TrackerData != nil {
		ingestedData.TrackerData.DataSource = ingestedData.DataSource
		err = h.ingestionService.IngestData(r.Context(), ingestedData.TrackerData, tracker)
		if err != nil {
			if errors.Is(err, domain.ErrConflict) {
				http.Error(w, "conflict when adding datapoint", http.StatusConflict)
				return
			}
			if errors.Is(err, domain.ErrDisabled) {
				http.Error(w, "ingestion point disabled", http.StatusConflict)
				return
			}
			if errors.Is(err, domain.ErrNonMatchingMetric) {
				http.Error(w, "bad metric", http.StatusBadRequest)
				return
			}
			if errors.Is(err, domain.ErrMetricNotSupported) {
				http.Error(w, "unknown metric", http.StatusBadRequest)
				return
			}
			slog.Warn("error ingesting datapoint", "error", err)
			http.Error(w, "could not ingest datapoint", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	} else if ingestedData.Status == IngestedError && ingestedData.Failure != nil {
		h.ingestionService.IngestError(r.Context(), tracker, *ingestedData.Failure)
		w.WriteHeader(http.StatusOK)
	} else {
		slog.Warn("incorrect ingestion data sent", "ingested_data", ingestedData)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
}

func (h *DataHandler) deleteDataPoint(w http.ResponseWriter, r *http.Request) {
	tracker, err := h.trackerFinder.GetTracker(r.Context(), r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	query := r.URL.Query()
	queryTimestamp := query.Get("timestamp")
	if queryTimestamp == "" {
		http.Error(w, "empty timestamp", http.StatusBadRequest)
		return
	}

	dpTime, err := parseTime(queryTimestamp)
	if err != nil {
		http.Error(w, "bad timestamp", http.StatusBadRequest)
		return
	}

	source := domain.DataSource(query.Get("source"))
	if source == "" {
		http.Error(w, "missing source", http.StatusBadRequest)
		return
	}
	if !source.Validate() {
		http.Error(w, "bad source", http.StatusBadRequest)
		return
	}

	err = h.dataPointService.DeleteDataPointByTime(r.Context(), tracker, dpTime, source)
	if err != nil {
		slog.Error("failed to delete datapoint", "query_timestamp", queryTimestamp)
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "datapoint not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to delete datapoint", http.StatusInternalServerError)
		return
	}

	h.dataEvents.Broadcast(domain.NewDataEvent(tracker.Slug))

	w.WriteHeader(http.StatusNoContent)
}

func (h *DataHandler) getDataPoints(w http.ResponseWriter, r *http.Request) {
	filter, err := h.parseFilter(w, r)
	if err != nil {
		return
	}

	dataPoints, err := h.dataPointService.ListDataPoints(r.Context(), *filter)
	if err != nil {
		http.Error(w, "failed to list datapoints", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusOK, dataPoints)
}

func (h *DataHandler) updateDataPoint(w http.ResponseWriter, r *http.Request) {
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	query := r.URL.Query()
	timestampQuery := query.Get("timestamp")
	timestamp, err := parseTime(timestampQuery)
	if err != nil {
		http.Error(w, "bad timestamp", http.StatusBadRequest)
		return
	}

	source := domain.DataSource(query.Get("source"))
	if source == "" {
		http.Error(w, "missing source", http.StatusBadRequest)
		return
	}
	if !source.Validate() {
		http.Error(w, "bad source", http.StatusBadRequest)
		return
	}

	var dataPoint domain.DataPoint
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&dataPoint); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if (dataPoint.TrackerSlug != "" && trackerSlug != dataPoint.TrackerSlug) ||
		(!dataPoint.Timestamp.IsZero() && !timestamp.Equal(dataPoint.Timestamp)) ||
		(dataPoint.DataSource != "" && source != dataPoint.DataSource) {
		slog.Info("query and data do not match", "tracker_slug_query", trackerSlug, "tracker_slug_data", dataPoint.TrackerSlug, "timestamp_query", timestamp.Format(time.DateTime), "timestamp_data", dataPoint.Timestamp.Format(time.DateTime), "source_query", source, "source_data", dataPoint.DataSource)
		http.Error(w, "query and data do not match", http.StatusBadRequest)
		return
	}

	err = h.dataPointService.UpdateDataPoint(r.Context(), &dataPoint, trackerSlug, timestamp, source)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "could not find item", http.StatusNotFound)
			return
		}
		slog.Debug("error updating datapoint", "error", err)
		http.Error(w, "could not update datapoint", http.StatusInternalServerError)
		return
	}

	h.dataEvents.Broadcast(domain.NewDataEvent(trackerSlug))

	w.WriteHeader(http.StatusNoContent)
}

func (h *DataHandler) getCount(w http.ResponseWriter, r *http.Request) {
	filter, err := h.parseFilter(w, r)
	if err != nil {
		return
	}
	count, err := h.dataPointService.CountDataPoints(r.Context(), *filter)
	if err != nil {
		http.Error(w, "failed to get count", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, struct {
		Count int `json:"count"`
	}{Count: count})
}

func (h *DataHandler) bulkDataUpdate(w http.ResponseWriter, r *http.Request) {
	var bulkRequest BulkUpdateReqest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&bulkRequest); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if !bulkRequest.Action.IsValidAction() {
		http.Error(w, "unknown action", http.StatusBadRequest)
		return
	}

	points := domain.ToDataPoints(bulkRequest.Points)

	var err error
	var count int
	switch bulkRequest.Action {
	case ClearFields:
		if len(bulkRequest.Fields) == 0 {
			http.Error(w, "missing fields", http.StatusBadRequest)
			return
		}
		if err = domain.CheckFieldValid(bulkRequest.Fields); err != nil {
			http.Error(w, "bad fields", http.StatusBadRequest)
			return
		}
		count, err = h.dataPointService.BulkClearFields(r.Context(), points, bulkRequest.Fields)
	case Delete:
		count, err = h.dataPointService.BulkDelete(r.Context(), points)
	case ChangeSource:
		if bulkRequest.Source == nil {
			http.Error(w, "missing source", http.StatusBadRequest)
			return
		}
		if !bulkRequest.Source.Validate() {
			http.Error(w, "bad source", http.StatusBadRequest)
			return
		}
		count, err = h.dataPointService.BulkChangeSource(r.Context(), points, *bulkRequest.Source)
	}
	if err != nil {
		if dpErr, ok := errors.AsType[*domain.DataPointError](err); ok {
			code := 500
			if errors.Is(err, domain.ErrNotFound) {
				code = http.StatusNotFound
			}
			if errors.Is(err, domain.ErrBadRequest) {
				code = http.StatusBadRequest
			}
			if errors.Is(err, domain.ErrConflict) {
				code = http.StatusConflict
			}
			sendJSON(w, code, map[string]any{
				"failed_point": dpErr.Point,
				"error":        dpErr.Err.Error(),
			})
			return
		}
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "datapoint already exists", http.StatusConflict)
			return
		}
		http.Error(w, "failed bulk request", http.StatusInternalServerError)
		return
	}
	trackerSlugs := map[string]struct{}{}
	for _, p := range points {
		trackerSlugs[p.TrackerSlug] = struct{}{}
	}
	h.dataEvents.Broadcast(&domain.DataEvent{Trackers: slices.Collect(maps.Keys(trackerSlugs))})
	sendJSON(w, http.StatusOK, struct {
		Count int `json:"count"`
	}{Count: count})
}

func (h *DataHandler) streamDataEvents(w http.ResponseWriter, r *http.Request) {
	dataEventChan := h.dataEvents.Subscribe()
	defer h.dataEvents.Unsubscribe(dataEventChan)

	stream(r.Context().Done(), w, dataEventChan)
}
