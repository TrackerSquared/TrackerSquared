// Trackersquared is a self-hosted server that collects and analyses statistics
// from private BitTorrent trackers. It serves the JSON API and the web frontend.
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/app"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"github.com/TrackerSquared/TrackerSquared/web"
	"github.com/joho/godotenv"
)

func main() {
	os.Exit(run())
}

func run() int {
	envErr := godotenv.Load()
	if envErr != nil && !errors.Is(envErr, fs.ErrNotExist) {
		slog.Error("failed to load .env", "error", envErr)
		return 1
	}

	appConfig, err := config.New()
	if err != nil {
		slog.Error("failed to load config", "error", err)
		return 1
	}

	slogHandler := slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		Level: appConfig.LogLevel,
	})
	slog.SetDefault(slog.New(slogHandler))
	if envErr != nil {
		slog.Debug("no .env found")
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var resetUsername string
	if len(os.Args) > 1 {
		if os.Args[1] != "reset-password" {
			slog.Error("unknown command", "command", os.Args[1])
			return 1
		}
		if len(os.Args) != 3 {
			slog.Error("reset-password must be formatted as: reset-password <username>")
			return 1
		}
		resetUsername = os.Args[2]
	} else {
		slog.Info("starting server", "version", config.Version)
	}

	trackerSquared, err := app.New(ctx, app.Config{
		AppConfig:             *appConfig,
		BuiltinDefinitionsDir: "./definitions",
		BuiltinIconsDir:       "./icons",
		UserscriptsDir:        "./userscripts",
		ReleasesURL:           app.GitHubReleasesURL,
		ChangelogBaseURL:      app.GitHubChangelogBaseURL,
		BcryptCost:            12,
		HostRateLimit:         5 * time.Second,
		Frontend:              web.DistFS(),
	})
	if err != nil {
		slog.Error("failed to build app", "error", err)
		return 1
	}
	defer trackerSquared.Close()

	if resetUsername != "" {
		return resetPassword(ctx, trackerSquared.Auth, resetUsername)
	}

	if err := trackerSquared.Start(ctx); err != nil {
		slog.Error("failed to start background jobs", "error", err)
		return 1
	}

	port := ":8080"
	server := http.Server{
		Addr:         port,
		Handler:      trackerSquared.Handler(),
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 10 * time.Second,
		IdleTimeout:  120 * time.Second,
		ErrorLog:     slog.NewLogLogger(slogHandler, slog.LevelError),
	}
	server.RegisterOnShutdown(trackerSquared.StopStreams)

	serverErr := make(chan error, 1)
	go func() {
		slog.Info("server activated", "port", port)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serverErr <- err
		}
	}()

	select {
	case <-ctx.Done():
		slog.Info("shut down signal received")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		if err := server.Shutdown(shutdownCtx); err != nil {
			slog.Error("server forced to shutdown", "error", err)
			return 1
		}

		slog.Info("exited")
		return 0
	case err := <-serverErr:
		slog.Error("http server failed", "error", err)
		return 1
	}
}

func resetPassword(ctx context.Context, auth *service.AuthService, username string) int {
	user, err := auth.GetUser(ctx)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			slog.Error("unknown user", "username", username)
			return 1
		}
		slog.Error("failed to get user", "username", username, "error", err)
		return 1
	}
	if user.Username != username {
		slog.Error("incorrect username", "username", username)
		return 1
	}
	newPassword := rand.Text()
	err = auth.SetPassword(ctx, user.ID, username, newPassword)
	if err != nil {
		slog.Error("failed to set new password", "error", err)
		return 1
	}
	slog.Info("password reset", "username", username)
	fmt.Printf("password updated, new password: %s\n", newPassword)
	return 0
}
