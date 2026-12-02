package pathways

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/fetch"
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

func FetchRemoteData(ctx context.Context, path string) (bool, error) {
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
	data, changed, err := fetch.FetchIfChanged(ctx, reqURL, r.Etag)
	if err != nil {
		return false, err
	}
	if !changed {
		return false, nil
	}

	tmpPath := filepath.Join(dir, noExt+"_tmp.json")

	err = os.WriteFile(tmpPath, data.Data, 0644)
	if err != nil {
		return false, err
	}

	r.Etag = data.ETag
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
		return false, err
	}

	return true, nil
}
