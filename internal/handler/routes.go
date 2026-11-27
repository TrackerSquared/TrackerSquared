package handler

import (
	"io/fs"
	"log/slog"
	"net/http"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type Routes interface {
	RegisterRoutes(mux *MuxWithScope)
}

func NewRouter(auth *service.AuthService, distFS fs.FS, routes ...Routes) (http.Handler, error) {
	mux := http.NewServeMux()

	cop := http.NewCrossOriginProtection()
	cop.SetDenyHandler(http.HandlerFunc(copDeny))
	for _, r := range routes {
		r.RegisterRoutes(&MuxWithScope{mux, RequireAuth(auth, cop), cop})
	}

	frontend, err := newFrontendHandler(distFS)
	if err != nil {
		return nil, err
	}

	mux.HandleFunc("GET /api/", func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "unknown endpoint", http.StatusNotFound)
	})
	mux.Handle("GET /", frontend)

	return compress(mux), nil
}

type MuxWithScope struct {
	mux         *http.ServeMux
	requireAuth func(http.Handler) http.Handler
	cop         *http.CrossOriginProtection
}

func (m *MuxWithScope) HandleFunc(route string, scope domain.KeyScope, handler func(w http.ResponseWriter, r *http.Request)) {
	m.mux.Handle(route, m.requireAuth((requireScope(scope, handler))))
}

func (m *MuxWithScope) HandleFuncSessionOnly(route string, handler func(w http.ResponseWriter, r *http.Request)) {
	m.mux.Handle(route, m.requireAuth(requireSession(handler)))
}

func (m *MuxWithScope) HandleFuncPublic(route string, handler func(w http.ResponseWriter, r *http.Request)) {
	m.mux.Handle(route, m.cop.Handler(http.HandlerFunc(handler)))
}

func copDeny(w http.ResponseWriter, r *http.Request) {
	slog.Warn("cross origin protection triggered", "method", r.Method, "path", r.URL.Path, "origin", r.Header.Get("Origin"))
	httpError(w, http.StatusForbidden)
}

func httpError(w http.ResponseWriter, code int) {
	http.Error(w, http.StatusText(code), code)
}

func serverError(w http.ResponseWriter, r *http.Request, msg string, err error) {
	slog.Error(msg, "method", r.Method, "path", r.URL.Path, "error", err)
	http.Error(w, msg, http.StatusInternalServerError)
}
