// Package migrations embeds the SQL migrations for the application database.
package migrations

import "embed"

//go:embed sqlite/*.sql
var FS embed.FS
