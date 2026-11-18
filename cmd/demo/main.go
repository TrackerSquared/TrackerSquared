package main

import (
	"context"
	"errors"
	"log"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/app"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/web"
	"github.com/spf13/cobra"
	"golang.org/x/crypto/bcrypt"
)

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

	generateCmd := &cobra.Command{
		Use:   "generate",
		Short: "generates sample data",
		Run:   func(cmd *cobra.Command, args []string) { GenerateData(ctx) },
	}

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

func StartDemoServer(ctx context.Context, addr string) (*http.Server, error) {
	appConfig, err := config.NewConfig()
	if err != nil {
		slog.Error("failed to load config", "error", err)
		return nil, err
	}

	trackerSquared, err := app.New(ctx, app.Config{
		AppConfig:             *appConfig,
		BuiltinDefinitionsDir: "./definitions",
		BuiltinIconsDir:       "./icons",
		UserscriptsDir:        "./userscripts",
		BcryptCost:            bcrypt.MinCost,
		HostRateLimit:         5 * time.Second,
		Frontend:              web.DistFS(),
	})
	if err != nil {
		slog.Error("failed to build app", "error", err)
		return nil, err
	}
	defer trackerSquared.Close()

	if err := trackerSquared.Start(ctx); err != nil {
		slog.Error("failed to start background jobs", "error", err)
		return nil, err
	}

	cop := http.NewCrossOriginProtection()

	server := http.Server{
		Addr:         addr,
		Handler:      cop.Handler(trackerSquared.Handler()),
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 10 * time.Second,
		IdleTimeout:  120 * time.Second,
	}

	go func() {
		slog.Info("server listening", "address", addr)
		if err := server.ListenAndServe(); errors.Is(err, http.ErrServerClosed) {
			slog.Error("failed to start http server", "error", err)
			panic(err)
		}
	}()
	return &server, nil
}

func GenerateData(ctx context.Context) {
	server, err := StartDemoServer(ctx, "0.0.0.0:8080")
	if err != nil {
		slog.Error("failed to start demo server", "error", err)
		return
	}

	<-ctx.Done()
	log.Println("Shut down signal received")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		slog.Error("http server forced to shutdown", "error", err)
		panic(err)
	}

	slog.Info("application exited")
}

func StartServer(ctx context.Context) {
	server, err := StartDemoServer(ctx, ":8080")
	if err != nil {
		slog.Error("failed to start demo server", "error", err)
		panic(err)
	}

	<-ctx.Done()
	log.Println("Shut down signal received")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		slog.Error("http server forced to shutdown", "error", err)
		panic(err)
	}

	slog.Info("application exited")
}
