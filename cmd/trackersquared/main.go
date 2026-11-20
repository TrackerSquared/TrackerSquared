// Trackersquared is a self-hosted server that collects and analyses statistics
// from private BitTorrent trackers. It serves the JSON API and the web frontend.
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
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
	if err := godotenv.Load(); err != nil {
		slog.Debug("No .env found")
	}

	appConfig, err := config.New()
	if err != nil {
		slog.Error("Failed to load config", "error", err)
		return
	}

	slogHandler := slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		Level: appConfig.LogLevel,
	})
	slog.SetDefault(slog.New(slogHandler))
	slog.Info("starting server", "version", config.Version)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var resetUsername string
	if len(os.Args) > 1 {
		if os.Args[1] != "reset-password" {
			slog.Error("unknown command", "command", os.Args[1])
			return
		}
		if len(os.Args) != 3 {
			slog.Error("reset-password must be formatted as: reset-password <username>")
			return
		}
		resetUsername = os.Args[2]
	}

	trackerSquared, err := app.New(ctx, app.Config{
		AppConfig:             *appConfig,
		BuiltinDefinitionsDir: "./definitions",
		BuiltinIconsDir:       "./icons",
		UserscriptsDir:        "./userscripts",
		BcryptCost:            12,
		HostRateLimit:         5 * time.Second,
		Frontend:              web.DistFS(),
	})
	if err != nil {
		slog.Error("failed to build app", "error", err)
		return
	}
	defer trackerSquared.Close()

	if resetUsername != "" {
		resetPassword(ctx, trackerSquared.Auth, resetUsername)
		return
	}

	if err := trackerSquared.Start(ctx); err != nil {
		slog.Error("failed to start background jobs", "error", err)
		return
	}

	port := ":8080"
	server := http.Server{
		Addr:         port,
		Handler:      trackerSquared.Handler(),
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 10 * time.Second,
		IdleTimeout:  120 * time.Second,
	}
	server.RegisterOnShutdown(trackerSquared.StopStreams)

	serverErr := make(chan error, 1)
	go func() {
		slog.Info("server activated", "port", port)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server failed", "error", err)
			serverErr <- err
		}
	}()

	select {
	case <-ctx.Done():
		slog.Info("Shut down signal received")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		if err := server.Shutdown(shutdownCtx); err != nil {
			slog.Error("server forced to shutdown", "error", err)
			return
		}

		slog.Info("exited")
		return
	case err := <-serverErr:
		slog.Error("http server failed", "error", err)
		return
	}
}

func resetPassword(ctx context.Context, auth *service.AuthService, username string) {
	user, err := auth.GetUser(ctx)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			slog.Error("unknown user", "username", username)
			return
		}
		slog.Error("failed to get user", "username", username, "error", err)
		return
	}
	if user.Username != username {
		slog.Error("incorrect username", "username", username)
		return
	}
	newPassword := rand.Text()
	err = auth.SetPassword(ctx, user.ID, username, newPassword)
	if err != nil {
		slog.Error("failed to set new password", "error", err)
		return
	}
	fmt.Printf("password updated, new password: %s", newPassword)
}
