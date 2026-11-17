package handler

import (
	"errors"
	"io/fs"
	"net/http"
	"path"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type Routes interface {
	RegisterRoutes(mux *MuxWithScope)
}

func NewRouter(auth *service.AuthService, distFS fs.FS, routes ...Routes) http.Handler {
	mux := http.NewServeMux()

	for _, r := range routes {
		r.RegisterRoutes(&MuxWithScope{mux, RequireAuth(auth)})
	}

	fileServer := http.FileServer(http.FS(distFS))

	mux.HandleFunc("GET /api/", func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "unknown endpoint", http.StatusNotFound)
	})

	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		reqPath := path.Clean(r.URL.Path)
		if reqPath == "/" {
			reqPath = "index.html"
		} else {
			reqPath = strings.TrimPrefix(reqPath, "/")
		}

		f, err := distFS.Open(reqPath)
		if err != nil {
			if errors.Is(err, fs.ErrNotExist) {
				r.URL.Path = "/"
				fileServer.ServeHTTP(w, r)
				return
			}
			http.Error(w, "internal server error", http.StatusInternalServerError)
			return
		}
		err = f.Close()
		if err != nil {
			http.Error(w, "internal server error", http.StatusInternalServerError)
			return
		}

		fileServer.ServeHTTP(w, r)
	})

	return mux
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
