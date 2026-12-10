package main

import (
	"context"
	"log/slog"
	"math/rand"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"github.com/spf13/cobra"
)

type generationParams struct {
	NumTrackers int
	NumDays     int
	Interval    string
	Seed        int64
}

func main() {
	slogHandler := slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelDebug,
	})
	slog.SetDefault(slog.New(slogHandler))

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	rootCmd := &cobra.Command{
		Use:   "demo",
		Short: "used to generate and run demo data on a server",
	}

	params := generationParams{}
	generateCmd := &cobra.Command{
		Use:   "generate",
		Short: "generates sample data",
		Run:   func(cmd *cobra.Command, args []string) { GenerateData(ctx, params) },
	}
	generateCmd.Flags().IntVarP(&params.NumTrackers, "trackers", "t", 3, "number of trackers to simulate")
	generateCmd.Flags().IntVarP(&params.NumDays, "days", "d", 60, "numbers of days to simulate")
	generateCmd.Flags().StringVarP(&params.Interval, "interval", "i", "6h", "time between each datapoint")
	generateCmd.Flags().Int64VarP(&params.Seed, "seed", "s", 6, "seed for generation")

	startCmd := &cobra.Command{
		Use:   "start",
		Short: "starts the demo server",
		Run:   func(cmd *cobra.Command, args []string) { StartServer(ctx) },
	}

	rootCmd.AddCommand(generateCmd, startCmd)
	if err := rootCmd.Execute(); err != nil {
		panic(err)
	}
}

func StartServer(ctx context.Context) {
	demo, err := StartDemo(ctx, 50005)
	if err != nil {
		slog.Error("failed to start demo server", "error", err)
		panic(err)
	}

	<-ctx.Done()
	slog.Info("Shut down signal received")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	err = demo.shutdown(shutdownCtx)
	if err != nil {
		panic(err)
	}

	slog.Info("application exited")
}

func GenerateData(ctx context.Context, params generationParams) {
	os.RemoveAll("./demo")
	demo, err := StartDemo(ctx, 50005)
	if err != nil {
		slog.Error("failed to start demo server", "error", err)
		return
	}

	starts := generate(ctx, demo, params)

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := demo.shutdown(shutdownCtx); err != nil {
		slog.Error("failed to shut down demo server", "error", err)
		return
	}

	if err := backdateTrackers(starts); err != nil {
		slog.Error("failed to backdate trackers", "error", err)
	}

	slog.Info("application exited")
}

func generate(ctx context.Context, demo *Demo, params generationParams) map[string]time.Time {
	interval, err := units.ParseDuration(params.Interval)
	if err != nil {
		slog.Error("failed to convert interval", "error", err)
		return nil
	}
	now := time.Now().UTC()
	startDate := now.Add(-time.Hour * 24 * time.Duration(params.NumDays))

	r := rand.New(rand.NewSource(params.Seed))

	trackers, err := demo.generateTrackers(ctx, r, params.NumTrackers, startDate)
	if err != nil {
		slog.Error("failed to generate trackers", "error", err)
	}
	err = demo.generateTargets(ctx, trackers)
	if err != nil {
		slog.Error("failed to generate trackers", "error", err)
	}
	err = demo.generateAutomations(ctx, r, trackers)
	if err != nil {
		slog.Error("failed to generate automations", "error", err)
	}

	starts := map[string]time.Time{}
	for _, t := range trackers {
		if t.JoinDate == nil {
			slog.Error("tracker has no join date", "tracker", t.Name)
		}
		trackerStart := startDate
		if trackerStart.Before(*t.JoinDate) {
			trackerStart = t.JoinDate.UTC()
		}
		starts[t.Slug] = trackerStart
	}
	events := planEvents(r, trackers, starts, now)

	for _, t := range trackers {
		demo.generateTrackerData(ctx, r, starts[t.Slug], interval, t, events[t.Slug])
	}
	for _, t := range trackers {
		if err := demo.postEvents(ctx, t.Slug, events[t.Slug]); err != nil {
			slog.Error("failed to create tracker events", "error", err)
		}
	}
	return starts
}

func backdateTrackers(starts map[string]time.Time) error {
	db, err := database.NewDatabase("./demo/db")
	if err != nil {
		return err
	}
	defer db.Close()
	for slug, start := range starts {
		_, err := db.Exec("UPDATE trackers SET created_at = ? WHERE slug = ?", start.UTC().Format(time.DateTime), slug)
		if err != nil {
			return err
		}
	}
	return nil
}
