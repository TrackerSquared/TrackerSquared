package handler

import (
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

func newFrontendHandler(distFS fs.FS) (http.Handler, error) {
	etags, err := hashFiles(distFS)
	if err != nil {
		return nil, fmt.Errorf("hash frontend files: %w", err)
	}
	fileServer := http.FileServer(http.FS(distFS))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		etag, isFile := etags[name]
		if !isFile {
			name = "index.html"
			etag = etags[name]
			r.URL.Path = "/"
		}

		if strings.HasPrefix(name, "assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		if etag != "" {
			w.Header().Set("ETag", etag)
		}

		fileServer.ServeHTTP(w, r)
	}), nil
}

func hashFiles(fsys fs.FS) (map[string]string, error) {
	etags := make(map[string]string)
	err := fs.WalkDir(fsys, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(fsys, name)
		if err != nil {
			return err
		}
		sum := sha256.Sum256(data)
		etags[name] = `"` + base64.RawURLEncoding.EncodeToString(sum[:16]) + `"`
		return nil
	})
	return etags, err
}
