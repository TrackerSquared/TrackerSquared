package main

import (
	"context"
	"log/slog"
	"math/rand"
	"os"
	"os/signal"
	"syscall"
	"time"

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
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	defer demo.shutdown(shutdownCtx)

	interval, err := units.ParseDuration(params.Interval)
	if err != nil {
		slog.Error("failed to convert interval", "error", err)
		return
	}
	startDate := time.Now().UTC().Add(-time.Hour * 24 * time.Duration(params.NumDays))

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

	for _, t := range trackers {
		if t.JoinDate == nil {
			slog.Error("tracker has no join date", "tracker", t.Name)
		}
		trackerStart := startDate
		if trackerStart.Before(*t.JoinDate) {
			trackerStart = *t.JoinDate
		}
		demo.generateTrackerData(ctx, r, trackerStart, interval, t)
	}

	slog.Info("application exited")
}
