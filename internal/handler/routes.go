package handler

import (
	"io/fs"
	"net/http"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type Routes interface {
	RegisterRoutes(mux *MuxWithScope)
}

func NewRouter(auth *service.AuthService, distFS fs.FS, routes ...Routes) (http.Handler, error) {
	mux := http.NewServeMux()

	for _, r := range routes {
		r.RegisterRoutes(&MuxWithScope{mux, RequireAuth(auth)})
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
}

func (m *MuxWithScope) HandleFunc(route string, scope domain.KeyScope, handler func(w http.ResponseWriter, r *http.Request)) {
	m.mux.Handle(route, m.requireAuth((requireScope(scope, handler))))
}

func (m *MuxWithScope) HandleFuncSessionOnly(route string, handler func(w http.ResponseWriter, r *http.Request)) {
	m.mux.Handle(route, m.requireAuth(requireSession(handler)))
}

func (m *MuxWithScope) HandleFuncPublic(route string, handler func(w http.ResponseWriter, r *http.Request)) {
	m.mux.HandleFunc(route, handler)
}
