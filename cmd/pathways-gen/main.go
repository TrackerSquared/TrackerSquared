package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/TrackerSquared/TrackerSquared/internal/platform/pathways"
)

func main() {
	slogHandler := slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelDebug,
	})
	slog.SetDefault(slog.New(slogHandler))

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	path := "./pathways/trackers.json"

	changed, err := pathways.FetchRemoteData(ctx, path)
	if err != nil {
		slog.Error("error when fetching file", "error", err)
		return
	}
	if !changed {
		slog.Info("file unchanged")
	}

	getter := pathways.NewFilePathway(path)
	pathways, report, err := getter.Get(ctx)
	if err != nil {
		slog.Error("error parsing file", "error", err)
		return
	}

	pathwaysRaw, err := json.MarshalIndent(pathways, "", "  ")
	if err != nil {
		slog.Error("failed to marshal pathways", "error", err)
		return
	}

	reportRaw, err := json.MarshalIndent(report, "", "  ")
	if err != nil {
		slog.Error("failed to marshal report", "error", err)
		return
	}

	f, err := os.Create("pathways/report.json")
	if err != nil {
		slog.Error("failed to create report file", "error", err)
		return
	}
	defer f.Close()

	f.Write(reportRaw)

	f, err = os.Create("pathways/pathways.json")
	if err != nil {
		slog.Error("failed to create pathways file", "error", err)
		return
	}
	defer f.Close()

	f.Write(pathwaysRaw)
}
