package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"mime"
	"net/http"
	"strings"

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
}

func (h *definitionsHandler) getDefinitions(w http.ResponseWriter, r *http.Request) {
	definitions := h.definitionsService.ListDefinitions()
	sendJSON(w, http.StatusOK, definitions)
}

func (h *definitionsHandler) decodeBody(r *http.Request) (*domain.Definition, int, error) {
	var definition domain.Definition
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	switch mediaType {
	case "application/json":
		dec := json.NewDecoder(r.Body)
		dec.DisallowUnknownFields()
		if err := dec.Decode(&definition); err != nil {
			slog.Debug("invalid request body", "error", err)
			return nil, http.StatusBadRequest, fmt.Errorf("invalid request body")
		}
	case "application/yaml", "application/x-yaml", "text/yaml", "text/x-yaml":
		dec := yaml.NewDecoder(r.Body)
		dec.KnownFields(true)
		if err := dec.Decode(&definition); err != nil {
			slog.Debug("invalid request body", "error", err)
			return nil, http.StatusBadRequest, fmt.Errorf("invalid request body")
		}
	default:
		return nil, http.StatusUnsupportedMediaType, fmt.Errorf("unsupported content-type")
	}

	for _, reqDef := range definition.Steps {
		if err := reqDef.Request.Validate(); err != nil {
			return nil, http.StatusBadRequest, err
		}
	}

	return &definition, 0, nil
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
		http.Error(w, "failed to add definition", http.StatusInternalServerError)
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
	if definition.Slug == "" {
		definition.Slug = slug
	} else if definition.Slug != slug {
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
		http.Error(w, "failed to add definition", http.StatusInternalServerError)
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
			slog.Debug("failed to marshall definition", "error", err)
			http.Error(w, "failed to marshal yaml", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/yaml; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		w.Write(data)
		return
	}
	sendJSON(w, http.StatusOK, def)
}
