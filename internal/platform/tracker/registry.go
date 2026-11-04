package tracker

import (
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"

	"gopkg.in/yaml.v3"
)

type Registry struct {
	mu        sync.RWMutex
	bySlug    map[string]*domain.Definition
	byHost    map[string]*domain.Definition
	customDir string
}

func NewRegistry(baseDir, customDir string) (*Registry, error) {
	customDirBase, err := filepath.Abs(customDir)
	if err != nil {
		return nil, err
	}
	registry := &Registry{
		bySlug:    make(map[string]*domain.Definition),
		byHost:    make(map[string]*domain.Definition),
		customDir: customDirBase,
	}

	err = registry.LoadDir(baseDir)
	if err != nil {
		slog.Error("failed to load base dir", "dir", baseDir, "error", err)
		return nil, err
	}
	trackerCount := len(registry.bySlug)
	slog.Debug("loaded initial tracker definitions", "trackers loaded", trackerCount)
	err = registry.LoadDir(customDir)
	if err != nil {
		slog.Error("failed to load custom dir", "custom dir", customDir, "error", err)
		return nil, err
	}
	customTrackerCount := len(registry.bySlug) - trackerCount
	slog.Debug("loaded custom tracker definitions", "custom trackers loaded", customTrackerCount)

	return registry, nil
}

func (r *Registry) getFileName(def *domain.Definition) (string, error) {
	if !domain.ValidSlugRegex.MatchString(def.Slug) {
		return "", fmt.Errorf("slug contains invalid characters: %w", domain.ErrBadRequest)
	}
	fileName := filepath.Join(r.customDir, def.Slug+".yaml")
	rel, err := filepath.Rel(r.customDir, fileName)
	if err != nil || strings.HasPrefix(rel, "..") || rel == "." {
		return "", fmt.Errorf("invalid path")
	}
	return fileName, nil
}

func (r *Registry) Add(def *domain.Definition) error {
	defMarshalled, err := yaml.Marshal(def)
	if err != nil {
		return err
	}
	fileName, err := r.getFileName(def)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(r.customDir, 0755); err != nil {
		return err
	}
	err = os.WriteFile(fileName, defMarshalled, 0600)
	if err != nil {
		return err
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	r.addDefToReg(def)
	return nil
}

func (r *Registry) addDefToReg(def *domain.Definition) {
	if existing, isOk := r.bySlug[strings.ToLower(def.Slug)]; isOk {
		for _, rawURL := range existing.DefaultURLs {
			if u, err := url.Parse(rawURL); err == nil && u.Host != "" {
				delete(r.byHost, u.Host)
			}
		}
	}
	r.bySlug[strings.ToLower(def.Slug)] = def
	for _, rawURL := range def.DefaultURLs {
		if u, err := url.Parse(rawURL); err == nil && u.Host != "" {
			r.byHost[u.Host] = def
		}
	}
}

func (r *Registry) LoadDir(dirPath string) error {
	entries, err := os.ReadDir(dirPath)
	if err != nil {
		return err
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	for _, entry := range entries {
		if entry.IsDir() || (!strings.HasSuffix(entry.Name(), ".yaml") && !strings.HasSuffix(entry.Name(), ".yml")) {
			continue
		}

		data, err := os.ReadFile(filepath.Join(dirPath, entry.Name()))
		if err != nil {
			slog.Error("failed to read definition file", "entry", entry.Name(), "error", err)
			return fmt.Errorf("failed to read %s: %w", entry.Name(), err)
		}

		var def domain.Definition
		if err := yaml.Unmarshal(data, &def); err != nil {
			slog.Error("failed to parse", "entry", entry.Name(), "error", err)
			return fmt.Errorf("failed to parse %s: %w", entry.Name(), err)
		}
		slug, ok := strings.CutSuffix(entry.Name(), filepath.Ext(entry.Name()))
		if !ok {
			slog.Error("failed to get tracker slug, skipping", "entry", entry.Name())
			continue
		}
		if def.Slug == "" {
			slog.Error("empty slug", "filename", slug)
			return fmt.Errorf("no slug provided in definition")
		}
		if slug != def.Slug {
			slog.Error("slug does not match filename", "slug", def.Slug, "filename", slug)
			return fmt.Errorf("slug in definition does not match filename")
		}
		if !domain.ValidSlugRegex.MatchString(def.Slug) {
			slog.Error("bad slug", "slug", def.Slug)
			return fmt.Errorf("slug in definition is malformed")
		}
		r.addDefToReg(&def)
	}
	slog.Debug("loaded tracker definitions", "entries", entries)
	return nil
}

func (r *Registry) Find(trackerURL, abbr string) (*domain.Definition, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	if u, err := url.Parse(trackerURL); err == nil && u.Host != "" {
		if def, ok := r.byHost[u.Host]; ok {
			return def, true
		}
	}

	if def, ok := r.bySlug[strings.ToLower(abbr)]; ok {
		return def, true
	}

	return nil, false
}

func (r *Registry) GetName(name string) (*domain.Definition, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	lower := strings.ToLower(name)

	for _, d := range r.byHost {
		if strings.ToLower(d.Name) == lower {
			return d, true
		}
	}
	return nil, false
}

func (r *Registry) Get() []*domain.Definition {
	r.mu.Lock()
	defer r.mu.Unlock()

	var values []*domain.Definition
	for _, v := range r.bySlug {
		values = append(values, v)
	}

	return values
}
