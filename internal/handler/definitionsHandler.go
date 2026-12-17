package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"

	"gopkg.in/yaml.v3"
)

type definitionsHandler struct {
	definitionsService *service.DefinitionsService
}

func NewDefinitionsHandler(definitionsService *service.DefinitionsService) *definitionsHandler {
	return &definitionsHandler{
		definitionsService: definitionsService,
	}
}

func (h *definitionsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/definitions", domain.DefinitionsReadScope, h.getDefinitions)
	mux.HandleFunc("POST /api/definitions", domain.DefinitionsWriteScope, h.addDefinition)
	mux.HandleFunc("PUT /api/definitions/{slug}", domain.DefinitionsWriteScope, h.putDefinition)
	mux.HandleFunc("GET /api/definitions/{slug}", domain.DefinitionsReadScope, h.getDefinition)
	mux.HandleFunc("POST /api/definitions/preview/fetch", domain.DefinitionsExecuteScope, h.previewFetch)
	mux.HandleFunc("POST /api/definitions/preview/process", domain.DefinitionsReadScope, h.previewProcess)
	mux.HandleFunc("POST /api/definitions/convert", domain.DefinitionsReadScope, h.convertDefinition)
}

func (h *definitionsHandler) getDefinitions(w http.ResponseWriter, r *http.Request) {
	definitions := h.definitionsService.ListDefinitions()
	sendJSON(w, http.StatusOK, definitions)
}

func decodeDefinition(r *http.Request) (*domain.Definition, int, error) {
	var definition domain.Definition
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	switch mediaType {
	case "application/json":
		dec := json.NewDecoder(r.Body)
		dec.DisallowUnknownFields()
		if err := dec.Decode(&definition); err != nil {
			return nil, http.StatusBadRequest, err
		}
	case "application/yaml", "application/x-yaml", "text/yaml", "text/x-yaml":
		dec := yaml.NewDecoder(r.Body)
		dec.KnownFields(true)
		if err := dec.Decode(&definition); err != nil {
			return nil, http.StatusBadRequest, err
		}
	default:
		return nil, http.StatusUnsupportedMediaType, fmt.Errorf("unsupported content-type")
	}
	return &definition, 0, nil
}

func (h *definitionsHandler) decodeBody(r *http.Request) (*domain.Definition, int, error) {
	definition, statusCode, err := decodeDefinition(r)
	if err != nil {
		if statusCode == http.StatusBadRequest {
			slog.Debug("invalid request body", "error", err)
			return nil, statusCode, fmt.Errorf("invalid request body")
		}
		return nil, statusCode, err
	}

	if err := definition.Validate(); err != nil {
		return nil, http.StatusBadRequest, err
	}

	return definition, 0, nil
}

func (h *definitionsHandler) addDefinition(w http.ResponseWriter, r *http.Request) {
	definition, statusCode, err := h.decodeBody(r)
	if err != nil {
		http.Error(w, err.Error(), statusCode)
		return
	}
	_, doesExist := h.definitionsService.Find(definition.Slug)
	if doesExist {
		slog.Debug("tried to create definition that exists")
		http.Error(w, "def already exists", http.StatusConflict)
		return
	}
	err = h.definitionsService.AddDefinition(definition)
	if err != nil {
		slog.Debug("failed to add definition", "error", err)
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "bad definition", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "definition exists with same URLs", http.StatusConflict)
			return
		}
		serverError(w, r, "failed to add definition", err)
		return
	}

	sendJSON(w, http.StatusCreated, definition)
}

func (h *definitionsHandler) putDefinition(w http.ResponseWriter, r *http.Request) {
	definition, statusCode, err := h.decodeBody(r)
	if err != nil {
		http.Error(w, err.Error(), statusCode)
		return
	}
	slug := r.PathValue("slug")
	if definition.Slug != slug {
		http.Error(w, "definition slug in body does not match slug", http.StatusBadRequest)
		return
	}
	err = h.definitionsService.AddDefinition(definition)
	if err != nil {
		slog.Debug("failed to add definition", "error", err)
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "bad definition", http.StatusBadRequest)
			return
		}
		serverError(w, r, "failed to add definition", err)
		return
	}

	sendJSON(w, http.StatusOK, definition)
}

func (h *definitionsHandler) getDefinition(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	def, doesExist := h.definitionsService.Find(slug)
	if !doesExist {
		http.Error(w, "definition not found", http.StatusNotFound)
		return
	}

	format := r.URL.Query().Get("format")
	accept := r.Header.Get("Accept")

	if format == "yaml" || strings.Contains(accept, "yaml") {
		data, err := yaml.Marshal(def)
		if err != nil {
			serverError(w, r, "failed to marshal yaml", err)
			return
		}
		w.Header().Set("Content-Type", "application/yaml; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		w.Write(data)
		return
	}
	sendJSON(w, http.StatusOK, def)
}

func (h *definitionsHandler) previewFetch(w http.ResponseWriter, r *http.Request) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Time{})

	var req previewFetchRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&req); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}

	fetched, err := h.definitionsService.PreviewFetch(r.Context(), req.toTarget(), req.Steps)
	if err != nil {
		slog.Debug("failed to preview definition", "error", err)
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrNotConfigured) {
			http.Error(w, "tracker has no saved credentials", http.StatusBadRequest)
			return
		}
		serverError(w, r, "failed to preview definition", err)
		return
	}

	sendJSON(w, http.StatusOK, toPreviewFetchResponse(fetched))
}

func (h *definitionsHandler) previewProcess(w http.ResponseWriter, r *http.Request) {
	var req previewProcessRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&req); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}

	bodies := make([][]byte, len(req.Bodies))
	for i, b := range req.Bodies {
		bodies[i] = b
	}
	processed, err := h.definitionsService.PreviewProcess(req.Steps, bodies)
	if err != nil {
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		serverError(w, r, "failed to process definition preview", err)
		return
	}

	sendJSON(w, http.StatusOK, toPreviewProcessResponse(processed))
}

func (h *definitionsHandler) convertDefinition(w http.ResponseWriter, r *http.Request) {
	format := r.URL.Query().Get("format")
	if format != "json" && format != "yaml" {
		http.Error(w, "format must be json or yaml", http.StatusBadRequest)
		return
	}

	definition, statusCode, err := decodeDefinition(r)
	if err != nil {
		if errors.Is(err, io.EOF) {
			http.Error(w, "empty definition", http.StatusBadRequest)
			return
		}
		http.Error(w, err.Error(), statusCode)
		return
	}

	if format == "yaml" {
		data, err := yaml.Marshal(definition)
		if err != nil {
			serverError(w, r, "failed to marshal yaml", err)
			return
		}
		w.Header().Set("Content-Type", "application/yaml; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		w.Write(data)
		return
	}
	sendJSON(w, http.StatusOK, definition)
}
