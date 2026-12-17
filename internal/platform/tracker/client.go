// Package tracker fetches stats from private BitTorrent trackers and performs
// actions on them, as described by each tracker's definition.
package tracker

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"net/http"
	"net/url"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/redact"

	"github.com/tidwall/gjson"
)

type Client struct {
	baseURL    string
	def        *domain.Definition
	httpClient *http.Client
	creds      *domain.Credentials
}

func NewClient(client *http.Client, baseURL string, def *domain.Definition, creds *domain.Credentials) *Client {
	return &Client{
		baseURL:    baseURL,
		def:        def,
		httpClient: client,
		creds:      creds,
	}
}

func (c *Client) newRequest(ctx context.Context, request domain.RequestDef, templateData *domain.TemplateData) (*http.Request, error) {
	baseURL, err := url.Parse(c.baseURL)
	if err != nil {
		return nil, err
	}

	reqURL, err := url.JoinPath(c.baseURL + request.Path)
	if err != nil {
		return nil, err
	}

	method := request.Method
	if method == "" {
		method = http.MethodGet
	}

	var body io.Reader
	if request.Body != "" {
		rendered, err := renderTemplate(request.Body, templateData)
		if err != nil {
			return nil, fmt.Errorf("failed to render header %s: %w", request.Body, err)
		}
		body = strings.NewReader(rendered)
	}

	req, err := http.NewRequestWithContext(ctx, method, reqURL, body)
	if err != nil {
		return nil, fmt.Errorf("faild to createa request: %w", err)
	}

	if req.URL.Host != baseURL.Host {
		return nil, fmt.Errorf("request url host does not match base url")
	}

	if len(request.QueryParams) > 0 {
		q := req.URL.Query()
		for k, v := range request.QueryParams {
			rendered, err := renderTemplate(v, templateData)
			if err != nil {
				return nil, fmt.Errorf("failed to render query param %s: %w", k, err)
			}
			q.Set(k, rendered)
		}
		req.URL.RawQuery = q.Encode()
	}

	for k, v := range request.Headers {
		rendered, err := renderTemplate(v, templateData)

		if err != nil {
			return nil, fmt.Errorf("failed to render header %s: %w", k, err)
		}
		req.Header.Set(k, rendered)
	}

	return req, nil
}

func (c *Client) doRequest(req *http.Request) (*http.Response, []byte, error) {
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, nil, fmt.Errorf("%w: %s", domain.ErrUpstreamUnreachable, redact.URLs(err))
	}

	rawBody, err := io.ReadAll(resp.Body)
	resp.Body.Close()
	if err != nil {
		return nil, nil, err
	}
	return resp, rawBody, nil
}

func (c *Client) makeRequest(req *http.Request) ([]byte, error) {
	resp, rawBody, err := c.doRequest(req)
	if err != nil {
		return nil, err
	}

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return nil, domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}
	return rawBody, nil
}

func (c *Client) FetchStats(ctx context.Context) (*domain.TrackerData, []domain.ResponseWarning, error) {
	var data domain.TrackerData
	var warnings []domain.ResponseWarning
	templateData := &domain.TemplateData{
		Credentials: *c.creds,
		Vars:        make(map[string]string),
	}
	for _, step := range c.def.GetSteps() {
		req, err := c.newRequest(ctx, step.Request, templateData)
		if err != nil {
			return nil, nil, err
		}
		rawBody, err := c.makeRequest(req)
		if err != nil {
			return nil, nil, err
		}

		trackerData, responseWarnings, err := readResponse(rawBody, step)
		if err != nil {
			return nil, nil, err
		}
		warnings = append(warnings, responseWarnings...)

		e, err := readExports(rawBody, step)
		if err != nil {
			return nil, nil, err
		}
		maps.Copy(templateData.Vars, e)

		data.Merge(*trackerData)
	}

	for _, w := range warnings {
		level := slog.LevelWarn
		if errors.Is(w, domain.ErrNilResponseField) {
			level = slog.LevelDebug
		}
		slog.Log(ctx, level, "could not read tracker field", "tracker_slug", c.def.Slug, "step", w.Step, "field", w.Field, "error", w.Err)
	}
	if data.IsEmpty() {
		return nil, nil, fmt.Errorf("no fields were read: %w", errors.Join(domain.ErrResponseNotMatching, warningsErr(warnings)))
	}

	data.DataSource = domain.APISource
	return &data, warnings, nil
}

func (c *Client) FetchSteps(ctx context.Context) []domain.StepFetch {
	var fetched []domain.StepFetch
	templateData := &domain.TemplateData{
		Credentials: *c.creds,
		Vars:        make(map[string]string),
	}
	for _, step := range c.def.GetSteps() {
		f := domain.StepFetch{Name: step.Name}
		req, err := c.newRequest(ctx, step.Request, templateData)
		if err != nil {
			f.Err = err
			return append(fetched, f)
		}
		resp, rawBody, err := c.doRequest(req)
		if err != nil {
			f.Err = err
			return append(fetched, f)
		}
		f.Status = resp.StatusCode
		f.ContentType = resp.Header.Get("Content-Type")
		f.Body = rawBody
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			f.Err = fmt.Errorf("tracker answered with status %d", resp.StatusCode)
			return append(fetched, f)
		}

		f.Exports, f.Err = readExports(rawBody, step)
		fetched = append(fetched, f)
		if f.Err != nil {
			return fetched
		}
		maps.Copy(templateData.Vars, f.Exports)
	}
	return fetched
}

func ProcessStep(body []byte, step domain.StepsDef) domain.StepProcess {
	data, warnings, err := readResponse(body, step)
	if err != nil {
		return domain.StepProcess{Err: err}
	}
	exports, err := readExports(body, step)
	return domain.StepProcess{Data: data, Exports: exports, Warnings: warnings, Err: err}
}

func warningsErr(warnings []domain.ResponseWarning) error {
	errs := make([]error, len(warnings))
	for i, w := range warnings {
		errs[i] = w
	}
	return errors.Join(errs...)
}

func (c *Client) GetActionType() domain.ActionType {
	return domain.TrackerAction
}

func (c *Client) PerformAction(ctx context.Context, action *domain.ActionDef, creds *domain.Credentials) error {
	req, err := c.newRequest(ctx, action.Request, &domain.TemplateData{Credentials: *creds})
	if err != nil {
		return err
	}

	rawBody, err := c.makeRequest(req)
	if err != nil {
		return err
	}

	if val := gjson.GetBytes(rawBody, "success"); val.Exists() && !val.Bool() {
		msg := gjson.GetBytes(rawBody, "error").String()
		if msg == "" {
			msg = gjson.GetBytes(rawBody, "message").String()
		}
		return domain.MakeErrActionRejected(msg)
	}

	return nil
}
