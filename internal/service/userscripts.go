package service

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"text/template"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	userscipts "github.com/TrackerSquared/TrackerSquared/internal/platform/userscripts"
)

type UserscriptService struct {
	userscriptStorage *userscipts.UserscriptStorage
	authService       *AuthService
	definitionService *DefinitionsService
	baseURL           string
}

func NewUserscriptService(
	userscriptStorage *userscipts.UserscriptStorage,
	authService *AuthService,
	definitionsService *DefinitionsService,
	baseURL string,
) *UserscriptService {
	return &UserscriptService{
		userscriptStorage: userscriptStorage,
		authService:       authService,
		definitionService: definitionsService,
		baseURL:           baseURL,
	}
}

func (s *UserscriptService) getMetadata(slug string) (*domain.UserscriptMetadata, []byte, error) {
	def, isOk := s.definitionService.Find(slug)
	if !isOk {
		return nil, nil, domain.ErrNotFound
	}

	baseScript, trackerScript, err := s.userscriptStorage.GetFile(slug + ".user.js")
	if err != nil {
		slog.Error("could not get file", "slug", slug, "error", err)
		return nil, nil, err
	}

	baseVersion := "0"
	baseVariables, baseScript := extractVariables(baseScript)
	if v, isOk := baseVariables["version"]; isOk {
		baseVersion = v
	}

	version := "0"
	variables, trackerScript := extractVariables(trackerScript)
	if v, isOk := variables["version"]; isOk {
		version = v
	}

	cooldownMinutes := 30
	if v, isOk := variables["cooldown_minutes"]; isOk {
		cm, err := strconv.Atoi(v)
		if err != nil {
			slog.Error("failed to parse cooldown minutes", "value", v, "err", err)
		} else {
			cooldownMinutes = cm
		}
	}

	cooldownNotifs := 5
	if v, isOk := variables["cooldown_notifs"]; isOk {
		cn, err := strconv.Atoi(v)
		if err != nil {
			slog.Error("failed to parse cooldown notifs", "value", v, "err", err)
		} else {
			cooldownNotifs = cn
		}
	}

	return &domain.UserscriptMetadata{
		Name:            def.Name,
		Version:         baseVersion + "." + version,
		Slug:            slug,
		BaseURL:         s.baseURL,
		Matches:         generateURLMatchPatterns(def.DefaultURLs),
		CooldownMinutes: cooldownMinutes,
		CooldownNotifs:  cooldownNotifs,
		RetryCount:      3,
		BackoffMinutes:  60,
		TrackerScript:   string(trackerScript),
	}, baseScript, nil
}

func (s *UserscriptService) WriteFile(ctx context.Context, w io.Writer, fileName string, queryData domain.UserscriptQuery, device string) error {
	slug, isOk := strings.CutSuffix(fileName, ".user.js")
	if !isOk {
		return domain.ErrBadRequest
	}

	userscriptData, baseScript, err := s.getMetadata(slug)
	if err != nil {
		return err
	}

	var key string
	if queryData.APIKey == nil {
		_, key, err = s.authService.CreateUserscriptKey(ctx, slug, device)
		if err != nil {
			return err
		}
	} else {
		key = *queryData.APIKey
	}

	if queryData.CooldownMinutes != nil {
		userscriptData.CooldownMinutes = *queryData.CooldownMinutes
	}
	if queryData.CooldownNotifs != nil {
		userscriptData.CooldownNotifs = *queryData.CooldownNotifs
	}
	if queryData.RetryCount != nil {
		userscriptData.RetryCount = *queryData.RetryCount
	}
	if queryData.BackoffMinutes != nil {
		userscriptData.BackoffMinutes = *queryData.BackoffMinutes
	}
	apiKey, err := s.authService.GetKey(ctx, key)
	if err != nil {
		return err
	}
	if _, ok := apiKey.Scopes[domain.IngestScope]; !ok {
		return fmt.Errorf("key not valid for ingestion: %w", domain.ErrInvalidCredentials)
	}
	if apiKey.TrackerSlug == nil || *apiKey.TrackerSlug != slug {
		return fmt.Errorf("key not valid for tracker: %w", domain.ErrInvalidCredentials)
	}
	userscriptData.APIKey = key
	queryData.APIKey = &key

	userscriptData.Queries = queryData.QueryString()

	indent(&userscriptData.TrackerScript, "    ")

	tmpl, err := template.New("tmpl").Parse(string(baseScript))
	if err != nil {
		return fmt.Errorf("failed to parse file for template")
	}

	return tmpl.Execute(w, userscriptData)
}

func (s *UserscriptService) CheckFile(fileName string) (bool, error) {
	return s.userscriptStorage.CheckFile(fileName)
}

func (s *UserscriptService) GetUserscripts() []domain.UserscriptMetadata {
	slugs := s.userscriptStorage.GetUserscripts()
	var userscripts []domain.UserscriptMetadata
	for _, slug := range slugs {
		data, _, err := s.getMetadata(slug)
		if err != nil {
			slog.Error("faild to get metadata", "error", err)
			continue
		}
		userscripts = append(userscripts, *data)
	}
	sort.Slice(userscripts, func(i, j int) bool {
		return strings.ToLower(userscripts[i].Name) < strings.ToLower(userscripts[j].Name)
	})
	return userscripts
}

func generateURLMatchPatterns(urls []string) []string {
	var patterns []string
	for _, raw := range urls {
		u, err := url.Parse(raw)
		if err != nil || u.Host == "" {
			continue
		}
		host := strings.TrimPrefix(u.Host, "www.")

		patterns = append(patterns, fmt.Sprintf("*://%s/*", host))
		patterns = append(patterns, fmt.Sprintf("*://*.%s/*", host))
	}
	return patterns
}

var variablesRegex = map[string]*regexp.Regexp{
	"version":          regexp.MustCompile(`^///\s*Version\s+(\d+)\s*$`),
	"cooldown_minutes": regexp.MustCompile(`^///\s*CooldownMinutes\s+(\d+)\s*$`),
	"cooldown_notifs":  regexp.MustCompile(`^///\s*CooldownNotifs\s+(\d+)\s*$`),
}

func extractVariables(data []byte) (version map[string]string, modified []byte) {
	variables := map[string]string{}
	remaining := data
	for {
		var line []byte
		var next []byte
		i := bytes.IndexByte(remaining, '\n')

		if i != -1 {
			line = remaining[:i]
			next = remaining[i+1:]
		} else {
			line = remaining
			next = nil
		}

		trimmed := bytes.TrimRight(line, "\r")
		if !bytes.HasPrefix(trimmed, []byte("///")) {
			break
		}

		for k, v := range variablesRegex {
			if matches := v.FindSubmatch(trimmed); matches != nil {
				variables[k] = string(matches[1])
			}
		}
		remaining = next
	}

	return variables, remaining
}

func indent(s *string, prefix string) {
	if s == nil {
		return
	}
	lines := strings.Split(*s, "\n")
	lines = append([]string{""}, lines...)
	for i, line := range lines {
		if strings.TrimSpace(line) != "" {
			lines[i] = prefix + line
		}
	}

	*s = strings.Join(lines, "\n")
}
