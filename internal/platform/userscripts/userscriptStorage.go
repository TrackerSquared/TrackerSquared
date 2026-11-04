// Package userscripts stores and serves the browser userscripts that collect
// tracker stats.
package userscripts

import (
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type UserscriptStorage struct {
	mu      sync.RWMutex
	scripts map[string]string
	slug    map[string]bool
	baseDir string
}

func NewUserscriptStorage(baseDir string) (*UserscriptStorage, error) {
	storage := &UserscriptStorage{
		scripts: make(map[string]string),
		slug:    make(map[string]bool),
		baseDir: baseDir,
	}
	err := storage.LoadDir(baseDir)
	if err != nil {
		slog.Error("failed to load base dir", "dir", baseDir, "error", err)
		return nil, err
	}
	return storage, nil
}

func (s *UserscriptStorage) LoadDir(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		slog.Error("failed to read directory", "dir", dir)
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	for _, entry := range entries {
		if entry.IsDir() || entry.Name() == "base.user.js" {
			continue
		}
		cut, isOk := strings.CutSuffix(entry.Name(), ".user.js")
		if !isOk {
			continue
		}
		s.slug[strings.ToLower(cut)] = true
		s.scripts[strings.ToLower(entry.Name())] = filepath.Join(dir, entry.Name())
	}
	slog.Debug("loaded files", "dir", dir, "count", len(s.scripts))
	return nil
}

func (s *UserscriptStorage) GetFile(fileName string) ([]byte, []byte, error) {
	cut, isOk := strings.CutSuffix(fileName, ".user.js")
	if !isOk {
		return nil, nil, domain.ErrBadRequest
	}
	if !domain.ValidSlugRegex.MatchString(cut) {
		return nil, nil, domain.ErrBadRequest
	}
	fileName = strings.ToLower(fileName)
	s.mu.Lock()
	defer s.mu.Unlock()

	path, isOk := s.scripts[fileName]
	if !isOk {
		return nil, nil, domain.ErrNotFound
	}

	baseScript, err := os.ReadFile(filepath.Join(s.baseDir, "base.user.js"))
	if err != nil {
		slog.Error("failed to read userscript file", "path", path, "error", err)
		return nil, nil, fmt.Errorf("failed to read %s: %w", path, err)
	}

	trackerScript, err := os.ReadFile(path)
	if err != nil {
		slog.Error("failed to read userscript file", "path", path, "error", err)
		return nil, nil, fmt.Errorf("failed to read %s: %w", path, err)
	}
	return baseScript, trackerScript, nil
}

func (s *UserscriptStorage) CheckFile(fileName string) (bool, error) {
	cut, isOk := strings.CutSuffix(fileName, ".user.js")
	if !isOk {
		return false, domain.ErrBadRequest
	}
	if !domain.ValidSlugRegex.MatchString(cut) {
		return false, domain.ErrBadRequest
	}
	fileName = strings.ToLower(fileName)
	s.mu.Lock()
	defer s.mu.Unlock()

	_, isOk = s.scripts[fileName]
	if !isOk {
		return false, domain.ErrNotFound
	}

	return isOk, nil
}

func (s *UserscriptStorage) GetUserscripts() []string {
	var slice []string
	s.mu.Lock()
	defer s.mu.Unlock()
	for k := range s.slug {
		slice = append(slice, k)
	}
	return slice
}
