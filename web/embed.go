// Package web embeds the built frontend so it can be served by the server.
package web

import (
	"embed"
	"fmt"
	"io/fs"
)

//go:embed all:dist
var Dist embed.FS

//go:embed src/assets/metric-icons/*.svg
var MetricIcons embed.FS

func DistFS() fs.FS {
	sub, err := fs.Sub(Dist, "dist")
	if err != nil {
		panic(fmt.Errorf("failed to create subfilesystem for dist: %w", err))
	}
	return sub
}
