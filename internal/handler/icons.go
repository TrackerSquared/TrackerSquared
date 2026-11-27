package handler

import (
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"net/http"
)

type IconsHandler struct {
	iconService *service.IconsService
}

func NewIconsHandler(
	iconService *service.IconsService,
) *IconsHandler {
	return &IconsHandler{
		iconService: iconService,
	}
}

func (h *IconsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/definitions/{slug}/icon", domain.DefinitionsReadScope, h.getIcon)
	mux.HandleFunc("PUT /api/definitions/{slug}/icon", domain.DefinitionsWriteScope, h.putIcon)
	mux.HandleFunc("DELETE /api/definitions/{slug}/icon", domain.DefinitionsWriteScope, h.deleteIcon)
}

func (h *IconsHandler) getIcon(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")

	iconPath, err := h.iconService.GetIcon(slug)
	if err != nil {
		http.Error(w, "failed to get icon path", http.StatusNotFound)
		return
	}

	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Header().Set("Content-Security-Policy", "sandbox")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeFile(w, r, iconPath)
}

func (h *IconsHandler) putIcon(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")

	maxUploadSize := 5 * 1024 * 1024
	r.Body = http.MaxBytesReader(w, r.Body, int64(maxUploadSize))
	if err := r.ParseMultipartForm(int64(maxUploadSize)); err != nil {
		http.Error(w, "file too large", http.StatusBadRequest)
		return
	}

	file, header, err := r.FormFile("icon")
	if err != nil {
		http.Error(w, "invlaid form key, expected 'icon'", http.StatusBadRequest)
		return
	}
	defer file.Close()

	err = h.iconService.SaveIcon(slug, file, header.Filename)
	if err != nil {
		serverError(w, r, "failed to save icon", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *IconsHandler) deleteIcon(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")

	err := h.iconService.DeleteIcon(slug)
	if errors.Is(err, domain.ErrNotFound) {
		http.Error(w, "definition not found", http.StatusNotFound)
		return
	}
	w.WriteHeader(http.StatusOK)
}
