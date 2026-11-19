// Package config loads the application configuration from the environment.
package config

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

type AppConfig struct {
	DataDir              string
	DatabaseDir          string
	RegistryDir          string
	IconDir              string
	SecretKey            []byte
	MinimumSyncFrequency time.Duration
	BaseURL              string
	AllowInsecureCookies bool
	LogLevel             slog.Level
}

func New() (*AppConfig, error) {
	appConfig := &AppConfig{
		MinimumSyncFrequency: time.Hour,
	}

	rawKey := os.Getenv("SECRET_KEY")
	keyBytes, err := hex.DecodeString(rawKey)
	if err != nil {
		return nil, fmt.Errorf("invalid hex encryption key: %w", err)
	}

	if len(keyBytes) != 32 {
		slog.Error("encryption key must decode to 32 bytes")
		return nil, fmt.Errorf("encryption key must decode to exactly 32 bytes")
	}
	appConfig.SecretKey = keyBytes

	syncFrequencyString := os.Getenv("MINIMUM_SYNC_FREQUENCY")
	if syncFrequencyString != "" {
		appConfig.MinimumSyncFrequency, err = units.ParseDuration(os.Getenv("MINIMUM_SYNC_FREQUENCY"))
		if err != nil {
			return nil, err
		}
	}

	dataDir := os.Getenv("DATA_DIR")
	if dataDir == "" {
		dataDir = "./data"
	}
	appConfig.DataDir = dataDir
	if err = os.MkdirAll(appConfig.DataDir, 0755); err != nil {
		return nil, err
	}
	appConfig.DatabaseDir = filepath.Join(dataDir, "db")
	if err = os.MkdirAll(appConfig.DatabaseDir, 0755); err != nil {
		return nil, err
	}
	appConfig.RegistryDir = filepath.Join(dataDir, "definitions")
	if err = os.MkdirAll(appConfig.RegistryDir, 0755); err != nil {
		return nil, err
	}
	appConfig.IconDir = filepath.Join(dataDir, "icons")
	if err = os.MkdirAll(appConfig.IconDir, 0755); err != nil {
		return nil, err
	}

	url, err := normaliseURL(os.Getenv("BASE_URL"))
	if err != nil {
		return nil, err
	}
	appConfig.BaseURL = url

	allowInsecure := os.Getenv("ALLOW_INSECURE_COOKIES")
	switch allowInsecure {
	case "true":
		appConfig.AllowInsecureCookies = true
	case "false":
		appConfig.AllowInsecureCookies = false
	case "":
		appConfig.AllowInsecureCookies = false
	default:
		return nil, fmt.Errorf("bad ALLOW_INSECURE_COOKIES value: %s", allowInsecure)
	}

	level := os.Getenv("LOG_LEVEL")
	if level == "" {
		level = "INFO"
	}
	var logLevel slog.Level
	if err := logLevel.UnmarshalText([]byte(level)); err != nil {
		return nil, fmt.Errorf("unknown log level %s", level)
	}
	appConfig.LogLevel = logLevel

	return appConfig, nil
}

func NewDemoConfig() (*AppConfig, error) {
	appConfig := &AppConfig{
		MinimumSyncFrequency: 365 * 24 * time.Hour,
	}

	key := make([]byte, 32)
	_, err := rand.Read(key)
	if err != nil {
		return nil, fmt.Errorf("failed to generate key: %w", err)
	}

	if len(key) != 32 {
		return nil, fmt.Errorf("encryption key must decode to exactly 32 bytes")
	}
	appConfig.SecretKey = key

	dataDir := "./demo"
	appConfig.DataDir = dataDir
	if err = os.MkdirAll(appConfig.DataDir, 0755); err != nil {
		return nil, err
	}
	appConfig.DatabaseDir = filepath.Join(dataDir, "db")
	if err = os.MkdirAll(appConfig.DatabaseDir, 0755); err != nil {
		return nil, err
	}
	appConfig.RegistryDir = filepath.Join(dataDir, "definitions")
	if err = os.MkdirAll(appConfig.RegistryDir, 0755); err != nil {
		return nil, err
	}
	appConfig.IconDir = filepath.Join(dataDir, "icons")
	if err = os.MkdirAll(appConfig.IconDir, 0755); err != nil {
		return nil, err
	}

	url, err := normaliseURL("http://localhost:8080")
	if err != nil {
		return nil, err
	}
	appConfig.BaseURL = url

	appConfig.AllowInsecureCookies = false
	return appConfig, nil
}

func normaliseURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", fmt.Errorf("url cannot be empty")
	}

	u, err := url.Parse(raw)
	if err != nil {
		return "", err
	}

	scheme := strings.ToLower(u.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", fmt.Errorf("invlaid scheme %q", u.Scheme)
	}

	if u.Host == "" {
		return "", fmt.Errorf("host is empty")
	}

	return fmt.Sprintf("%s://%s", scheme, strings.ToLower(u.Host)), nil
}
