package handler

import (
	"errors"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

type Routes interface {
	RegisterRoutes(mux *http.ServeMux)
}

func NewRouter(distFS fs.FS, routes ...Routes) http.Handler {
	mux := http.NewServeMux()

	for _, r := range routes {
		r.RegisterRoutes(mux)
	}

	fileServer := http.FileServer(http.FS(distFS))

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
