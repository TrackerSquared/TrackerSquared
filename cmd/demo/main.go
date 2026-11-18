package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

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
	generateCmd.Flags().IntVarP(&params.NumDays, "days", "d", 31, "numbers of days to simulate")
	generateCmd.Flags().StringVarP(&params.Interval, "interval", "i", "6h", "time between each datapoint")
	generateCmd.Flags().Int64VarP(&params.Seed, "seed", "s", 1, "seed used for generation")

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
	demo, err := StartDemo(ctx, ":8080")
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
	demo, err := StartDemo(ctx, "0.0.0.0:8080")
	if err != nil {
		slog.Error("failed to start demo server", "error", err)
		return
	}

	demo.generateTrackers(ctx, params.NumTrackers)

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	err = demo.shutdown(shutdownCtx)
	if err != nil {
		panic(err)
	}

	slog.Info("application exited")
}
