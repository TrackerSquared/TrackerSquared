// Package icons stores the built-in and user-uploaded tracker icons.
package icons

import (
	"fmt"
	"io"
	"log/slog"
	"maps"
	"mime/multipart"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
)

var AcceptedFileTypes = map[string]bool{
	".png":  true,
	".ico":  true,
	".svg":  true,
	".webp": true,
	".jpg":  true,
	".jpeg": true,
}

var validSlugRegex = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

type IconStorage struct {
	mu        sync.RWMutex
	slug      map[string]string
	builtIn   map[string]string
	customDir string
}

func NewIconStorage(baseDir, customDir string) (*IconStorage, error) {
	storage := &IconStorage{
		slug:      make(map[string]string),
		builtIn:   make(map[string]string),
		customDir: customDir,
	}
	err := storage.LoadDir(baseDir)
	if err != nil {
		slog.Error("failed to load base dir", "dir", baseDir, "error", err)
		return nil, err
	}
	maps.Copy(storage.builtIn, storage.slug)
	err = storage.LoadDir(customDir)
	if err != nil {
		slog.Error("failed to load custom dir", "dir", customDir, "error", err)
		return nil, err
	}

	return storage, nil
}

func checkAndRemoveFileType(file string) (string, bool) {
	ext := filepath.Ext(file)
	_, isOk := AcceptedFileTypes[ext]
	if !isOk {
		return "", false
	}
	return strings.CutSuffix(file, ext)
}

func (s *IconStorage) LoadDir(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		slog.Error("failed to read directory", "dir", dir)
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		fileName, hasSuffix := checkAndRemoveFileType(entry.Name())
		if !hasSuffix {
			continue
		}

		absPath, err := filepath.Abs(filepath.Join(dir, entry.Name()))
		if err != nil {
			return err
		}
		s.slug[fileName] = absPath
	}
	slog.Debug("loaded files", "dir", dir, "count", len(s.slug))
	return nil
}

func (s *IconStorage) Get(slug string) (string, bool) {
	if !validSlugRegex.MatchString(slug) {
		return "", false
	}
	slug = strings.ToLower(slug)
	s.mu.Lock()
	defer s.mu.Unlock()

	path, isOk := s.slug[slug]
	return path, isOk
}

func (s *IconStorage) saveFile(path string, file multipart.File) error {
	dst, err := os.Create(path)
	if err != nil {
		return err
	}
	defer dst.Close()

	if _, err := io.Copy(dst, file); err != nil {
		return fmt.Errorf("failed to write file")
	}
	return nil
}

func (s *IconStorage) deleteFileBySlug(slug string) {
	for ext := range AcceptedFileTypes {
		os.Remove(filepath.Join(s.customDir, slug+ext))
	}
}

func (s *IconStorage) Add(slug string, file multipart.File, ext string) error {
	_, isOk := AcceptedFileTypes[ext]
	if !isOk {
		return fmt.Errorf("unsupported file type")
	}

	slug = strings.ToLower(slug)
	s.deleteFileBySlug(slug)

	path := filepath.Join(s.customDir, slug+ext)

	err := s.saveFile(path, file)
	if err != nil {
		return err
	}

	absPath, err := filepath.Abs(path)
	if err != nil {
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	s.slug[slug] = absPath
	return nil
}

func (s *IconStorage) Remove(slug string) {
	slug = strings.ToLower(slug)
	s.mu.Lock()
	defer s.mu.Unlock()

	delete(s.slug, slug)
	if p, isOk := s.builtIn[slug]; isOk {
		s.slug[slug] = p
	}
	s.deleteFileBySlug(slug)
}
