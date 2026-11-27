// Package tracker fetches stats from private BitTorrent trackers and performs
// actions on them, as described by each tracker's definition.
package tracker

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"net/http"
	"net/url"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"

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

	reqURL := c.baseURL + request.Path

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

func (c *Client) makeRequest(req *http.Request) ([]byte, error) {
	resp, err := c.httpClient.Do(req)
	if err != nil {
		slog.Error("could not query main server", "error", err)
		return nil, domain.ErrUpstreamUnreachable
	}

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by tracker")
		return nil, domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "status code", resp.StatusCode)
		return nil, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	rawBody, err := io.ReadAll(resp.Body)
	resp.Body.Close()
	if err != nil {
		slog.Error("failed to read response", "error", err)
		return nil, err
	}
	return rawBody, nil
}

func (c *Client) FetchStats(ctx context.Context) (*domain.TrackerData, error) {
	var data domain.TrackerData
	templateData := &domain.TemplateData{
		Credentials: *c.creds,
		Vars:        make(map[string]string),
	}
	for _, step := range c.def.GetSteps() {
		req, err := c.newRequest(ctx, step.Request, templateData)
		if err != nil {
			return nil, err
		}
		slog.Info("making a request to tracker", "host", req.Host)
		rawBody, err := c.makeRequest(req)
		if err != nil {
			return nil, err
		}

		trackerData, err := readResponse(rawBody, step)
		if err != nil {
			slog.Error("failed to read tracker response", "error", err)
			return nil, err
		}

		e, err := readExports(rawBody, step)
		if err != nil {
			return nil, err
		}
		maps.Copy(templateData.Vars, e)

		data.Merge(*trackerData)
	}

	data.DataSource = domain.APISource
	return &data, nil
}

func (c *Client) GetActionType() domain.ActionType {
	return domain.TrackerAction
}

func (c *Client) PerformAction(ctx context.Context, action *domain.ActionDef, creds *domain.Credentials) error {
	req, err := c.newRequest(ctx, action.Request, &domain.TemplateData{Credentials: *creds})
	if err != nil {
		return err
	}

	slog.Info("performing action", "name", action.Name)
	rawBody, err := c.makeRequest(req)
	slog.Info("action response", "resp", rawBody)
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
