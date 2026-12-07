package tracker

import (
	"bytes"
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
	byURL     map[string]*domain.Definition
	customDir string
}

func NewRegistry(baseDir, customDir string) (*Registry, error) {
	customDirBase, err := filepath.Abs(customDir)
	if err != nil {
		return nil, err
	}
	registry := &Registry{
		bySlug:    make(map[string]*domain.Definition),
		byURL:     make(map[string]*domain.Definition),
		customDir: customDirBase,
	}

	err = registry.LoadDir(baseDir)
	if err != nil {
		return nil, fmt.Errorf("load built-in definitions: %w", err)
	}
	trackerCount := len(registry.bySlug)
	err = registry.LoadDir(customDir)
	if err != nil {
		return nil, fmt.Errorf("load custom definitions: %w", err)
	}
	slog.Info("loaded tracker definitions", "built_in", trackerCount, "custom", len(registry.bySlug)-trackerCount)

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
	r.mu.Lock()
	defer r.mu.Unlock()

	if err := r.checkURLs(def); err != nil {
		return err
	}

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

	r.addDefToReg(def)
	return nil
}

func urlKey(raw string) (key string, ok bool) {
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" {
		return "", false
	}
	return strings.TrimPrefix(strings.ToLower(u.Hostname()), "www."), true
}

func (r *Registry) checkURLs(def *domain.Definition) error {
	for _, u := range def.DefaultURLs {
		key, ok := urlKey(u)
		if !ok {
			return fmt.Errorf("url %q needs a scheme and host: %w", u, domain.ErrBadRequest)
		}
		if existing, ok := r.byURL[key]; ok && !strings.EqualFold(existing.Slug, def.Slug) {
			return fmt.Errorf("url %q already used by definition %q: %w", u, existing.Slug, domain.ErrConflict)
		}
	}
	return nil
}

func (r *Registry) addDefToReg(def *domain.Definition) {
	slug := strings.ToLower(def.Slug)
	if old, ok := r.bySlug[slug]; ok {
		for _, u := range old.DefaultURLs {
			if key, ok := urlKey(u); ok {
				delete(r.byURL, key)
			}
		}
	}
	r.bySlug[slug] = def
	for _, u := range def.DefaultURLs {
		if key, ok := urlKey(u); ok {
			r.byURL[key] = def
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
			return fmt.Errorf("failed to read %s: %w", entry.Name(), err)
		}

		var def domain.Definition
		dec := yaml.NewDecoder(bytes.NewReader(data))
		dec.KnownFields(true)
		if err := dec.Decode(&def); err != nil {
			return fmt.Errorf("failed to parse %s: %w", entry.Name(), err)
		}
		slug, ok := strings.CutSuffix(entry.Name(), filepath.Ext(entry.Name()))
		if !ok {
			slog.Warn("skipping definition, could not get slug from filename", "filename", entry.Name())
			continue
		}
		if def.Slug == "" {
			return fmt.Errorf("%s: no slug provided in definition", entry.Name())
		}
		if slug != def.Slug {
			return fmt.Errorf("%s: slug %q in definition does not match filename", entry.Name(), def.Slug)
		}
		if err := def.Validate(); err != nil {
			return fmt.Errorf("%s: %w", entry.Name(), err)
		}
		if err := r.checkURLs(&def); err != nil {
			return fmt.Errorf("%s: %w", entry.Name(), err)
		}
		r.addDefToReg(&def)
	}
	return nil
}

func (r *Registry) Find(slug string) (*domain.Definition, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	if def, ok := r.bySlug[strings.ToLower(slug)]; ok {
		return def, true
	}

	return nil, false
}

func (r *Registry) FindURL(rawURL string) (*domain.Definition, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	key, ok := urlKey(rawURL)
	if !ok {
		return nil, false
	}
	def, ok := r.byURL[key]
	return def, ok
}

func (r *Registry) GetName(name string) (*domain.Definition, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	lower := strings.ToLower(name)

	for _, d := range r.bySlug {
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
