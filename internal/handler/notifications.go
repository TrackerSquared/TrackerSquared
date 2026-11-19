package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
	"strconv"
	"time"
)

type NotificationsHandler struct {
	notificationsRepo  domain.NotificationRepository
	notificationBroker *service.NotificationBroker
}

func NewNotificationsHandler(
	notificationsRepo domain.NotificationRepository,
	notificationBroker *service.NotificationBroker,
) *NotificationsHandler {
	return &NotificationsHandler{
		notificationsRepo:  notificationsRepo,
		notificationBroker: notificationBroker,
	}
}

func (h *NotificationsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/notifications", domain.NotificationsReadScope, h.getNotifications)
	mux.HandleFunc("GET /api/notifications/stream", domain.NotificationsReadScope, h.streamNotifications)
	mux.HandleFunc("PUT /api/notifications/{id}/read", domain.NotificationsWriteScope, h.setIsRead)
	mux.HandleFunc("DELETE /api/notifications/{id}", domain.NotificationsWriteScope, h.deleteNotification)
}

func (h *NotificationsHandler) getNotifications(w http.ResponseWriter, r *http.Request) {
	unreadOnly := r.URL.Query().Get("unread_only")
	var notifications []*domain.Notification
	var err error
	if unreadOnly == "true" {
		notifications, err = h.notificationsRepo.GetUnread(r.Context())
	} else if unreadOnly == "false" || unreadOnly == "" {
		notifications, err = h.notificationsRepo.GetAll(r.Context())
	} else if unreadOnly != "" {
		http.Error(w, "unknown unread value", http.StatusBadRequest)
		return
	}

	if err != nil {
		http.Error(w, "failed to get notifications", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, notifications)
}

func (h *NotificationsHandler) setIsRead(w http.ResponseWriter, r *http.Request) {
	notificationID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		http.Error(w, "bad id", http.StatusBadRequest)
		return
	}

	var isReadRequest struct {
		IsRead *bool `json:"is_read"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err = dec.Decode(&isReadRequest); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if isReadRequest.IsRead == nil {
		http.Error(w, "is_read must be given", http.StatusBadRequest)
		return
	}

	err = h.notificationsRepo.SetIsRead(r.Context(), notificationID, *isReadRequest.IsRead)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "notification not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to set is read", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusAccepted)
}

func (h *NotificationsHandler) deleteNotification(w http.ResponseWriter, r *http.Request) {
	notificationID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		http.Error(w, "bad id", http.StatusBadRequest)
		return
	}

	err = h.notificationsRepo.Delete(r.Context(), notificationID)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "notification not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to delete notifications", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusAccepted)
}

func (h *NotificationsHandler) streamNotifications(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}

	rc := http.NewResponseController(w)
	_ = rc.SetWriteDeadline(time.Time{})

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	clientChan := h.notificationBroker.Subscribe()
	defer h.notificationBroker.Unsubscribe(clientChan)

	for {
		select {
		case <-r.Context().Done():
			return
		case n, ok := <-clientChan:
			if !ok {
				return
			}
			data, err := json.Marshal(n)
			if err != nil {
				continue
			}
			fmt.Fprintf(w, "data: %s\n\n", data)
			flusher.Flush()
		}
	}
}
