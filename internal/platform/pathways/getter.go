package pathways

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type PathwaysGetter interface {
	Get(ctx context.Context) (domain.Invites, Report, error)
}

type fileGetter struct {
	path string
}

func NewFilePathway(path string) PathwaysGetter {
	return &fileGetter{path: path}
}

func (f *fileGetter) Get(ctx context.Context) (domain.Invites, Report, error) {
	file, err := os.Open(f.path)
	if err != nil {
		return domain.Invites{}, report, err
	}
	defer file.Close()

	r := response{}
	jsonParser := json.NewDecoder(file)
	if err = jsonParser.Decode(&r); err != nil {
		return domain.Invites{}, report, err
	}
	return r.ToInvites(), report, nil
}

func FetchRemoteData(path string) (bool, error) {
	dir, file := filepath.Split(path)
	noExt, found := strings.CutSuffix(file, ".json")
	if !found {
		return false, fmt.Errorf("bad file format")
	}
	metaPath := filepath.Join(dir, noExt+".meta.json")

	m, err := os.Open(metaPath)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return false, err
	}
	defer m.Close()

	r := struct {
		Etag string `json:"etag"`
	}{}

	if err == nil {
		jsonParser := json.NewDecoder(m)
		if err = jsonParser.Decode(&r); err != nil {
			return false, err
		}
	}

	reqURL := "https://raw.githubusercontent.com/handokota/trackerpathways/refs/heads/main/src/data/trackers.json"

	req, err := http.NewRequest(http.MethodGet, reqURL, nil)
	if err != nil {
		slog.Error("failed to create request", "error", err)
		return false, err
	}

	req.Header.Add("If-None-Match", r.Etag)

	c := http.Client{}

	resp, err := c.Do(req)
	if err != nil {
		slog.Error("failed to make request", "error", err)
		return false, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("response rejected by github")
		return false, fmt.Errorf("response rejected by github")
	}
	if resp.StatusCode == http.StatusNotModified {
		slog.Info("data unmodified")
		return false, nil
	} else if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "error", err)
		return false, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	tmpPath := filepath.Join(dir, noExt+"_tmp.json")
	f, err := os.Create(tmpPath)
	if err != nil {
		slog.Error("failed to create file", "path", path, "error", err)
		return false, err
	}
	defer f.Close()

	_, err = io.Copy(f, resp.Body)
	if err != nil {
		return false, err
	}

	r.Etag = resp.Header.Get("etag")
	bytes, err := json.Marshal(r)
	if err != nil {
		return false, err
	}
	m, err = os.Create(metaPath)
	if err != nil {
		return false, err
	}
	defer m.Close()

	_, err = m.Write(bytes)
	if err != nil {
		return false, err
	}

	err = os.Rename(tmpPath, path)
	if err != nil {
		slog.Error("rename failed, file stored at tmp location", "path", tmpPath)
		return false, err
	}

	return true, nil
}
