package tracker

import (
	"bytes"
	"encoding/json"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"log/slog"
	"strconv"
	"strings"
	"text/template"
	"time"

	"github.com/tidwall/gjson"
)

func readResponse(jsonBody []byte, def domain.StepsDef) (*domain.TrackerData, error) {
	trackerData := domain.TrackerData{}

	trackerData.PolledAt = time.Now().UTC()

	uploaded, err := extractBytes(jsonBody, def.Response.Uploaded)
	if err != nil {
		return nil, err
	}
	trackerData.Upload = uploaded

	downloaded, err := extractBytes(jsonBody, def.Response.Downloaded)
	if err != nil {
		return nil, err
	}
	trackerData.Download = downloaded

	bonusPoints, err := extractFloat(jsonBody, def.Response.BonusPoints)
	if err != nil {
		return nil, err
	}
	trackerData.BonusPoints = bonusPoints

	seeding, err := extractInt(jsonBody, def.Response.Seeding)
	if err != nil {
		return nil, err
	}
	trackerData.Seeding = seeding

	seedsize, err := extractBytes(jsonBody, def.Response.Seedsize)
	if err != nil {
		return nil, err
	}
	trackerData.Seedsize = (*units.Seedsize)(seedsize)

	uploads, err := extractInt(jsonBody, def.Response.Uploads)
	if err != nil {
		return nil, err
	}
	trackerData.Uploads = uploads

	snatched, err := extractInt(jsonBody, def.Response.Snatched)
	if err != nil {
		return nil, err
	}
	trackerData.Snatched = snatched

	tokens, err := extractInt(jsonBody, def.Response.Tokens)
	if err != nil {
		return nil, err
	}
	trackerData.Tokens = tokens

	requiredRatio, err := extractFloat(jsonBody, def.Response.RequiredRatio)
	if err != nil {
		return nil, err
	}
	trackerData.RequiredRatio = requiredRatio

	avgSeedtime, err := extractDuration(jsonBody, def.Response.AvgSeedtime)
	if err != nil {
		return nil, err
	}
	trackerData.AvgSeedtime = (*units.Duration)(avgSeedtime)

	joinDate, err := extractTime(jsonBody, def.Response.JoinDate)
	if err != nil {
		return nil, err
	}
	trackerData.JoinDate = joinDate

	group, err := extractString(jsonBody, def.Response.UserGroup)
	if err != nil {
		return nil, err
	}
	trackerData.UserGroup = group

	for _, custom := range def.Response.CustomMetrics {
		val, err := extractCustom(jsonBody, custom)
		if err != nil {
			slog.Error("failed to extract custom metric", "custom metric type", custom.Type, "error", err)
			return nil, err
		}
		if trackerData.CustomMetrics == nil {
			trackerData.CustomMetrics = make(map[string]any)
		}
		trackerData.CustomMetrics[custom.Key] = val
	}

	return &trackerData, nil
}

func readExports(jsonBody []byte, def domain.StepsDef) (map[string]string, error) {
	exports := make(map[string]string)

	for export, path := range def.Exports {
		val := gjson.GetBytes(jsonBody, path)
		if !val.Exists() {
			return nil, domain.ErrFieldMissing
		}

		exports[export] = val.String()
	}

	return exports, nil
}

func extractCustom(jsonBody []byte, custom domain.CustomField) (any, error) {
	switch custom.Type {
	case domain.IntMT:
		i, err := extractInt(jsonBody, &custom.FieldExtractor)
		if i == nil {
			return nil, err
		}
		return *i, err
	case domain.FloatMT:
		f, err := extractFloat(jsonBody, &custom.FieldExtractor)
		if f == nil {
			return nil, err
		}
		return *f, err
	case domain.ByteMT:
		b, err := extractBytes(jsonBody, &custom.FieldExtractor)
		if b == nil {
			return nil, err
		}
		return *b, err
	default:
		return nil, domain.ErrMetricNotSupported
	}
}

func extractBytes(jsonBody []byte, extractor *domain.FieldExtractor) (*units.ByteSize, error) {
	if extractor == nil {
		return nil, nil
	}

	var bytes units.ByteSize

	for _, path := range extractor.Path {
		val := gjson.GetBytes(jsonBody, path)
		if !val.Exists() {
			return nil, fmt.Errorf("path not found: %s: %w", extractor.Path, domain.ErrResponseNotMatching)
		}

		if val.Type == gjson.Null {
			continue
		}

		var b units.ByteSize
		if err := json.Unmarshal([]byte(val.Raw), &b); err != nil {
			return nil, fmt.Errorf("failed to parse byte size at %s: %w", path, err)
		}
		bytes += b
	}
	return &bytes, nil
}

func extractFloat(jsonBody []byte, extractor *domain.FieldExtractor) (*float64, error) {
	if extractor == nil {
		return nil, nil
	}

	var float float64

	for _, path := range extractor.Path {
		val := gjson.GetBytes(jsonBody, path)
		if !val.Exists() {
			return nil, fmt.Errorf("path not found: %s: %w", extractor.Path, domain.ErrResponseNotMatching)
		}

		if val.Type == gjson.Number {
			float = float + val.Float()
			continue
		}
		strConv, err := strconv.ParseFloat(val.String(), 64)
		if err != nil {
			return nil, err
		}
		float = float + strConv
	}
	return &float, nil
}

func extractInt(jsonBody []byte, extractor *domain.FieldExtractor) (*int, error) {
	if extractor == nil {
		return nil, nil
	}
	var intVal int

	for _, path := range extractor.Path {
		val := gjson.GetBytes(jsonBody, path)
		if !val.Exists() {
			return nil, fmt.Errorf("path not found: %s: %w", extractor.Path, domain.ErrResponseNotMatching)
		}

		if val.Type == gjson.Number {
			intVal = intVal + int(val.Int())
			continue
		}
		strConv, err := strconv.Atoi(val.String())
		if err != nil {
			return nil, err
		}
		intVal = intVal + strConv
	}
	return &intVal, nil
}

func extractString(jsonBody []byte, extractor *domain.FieldExtractor) (*string, error) {
	if extractor == nil {
		return nil, nil
	}
	if len(extractor.Path) != 1 {
		return nil, domain.ErrTooManyPaths
	}
	val := gjson.GetBytes(jsonBody, extractor.Path[0])
	if !val.Exists() {
		return nil, nil
	}
	return new(string(val.String())), nil
}

func extractDuration(jsonBody []byte, extractor *domain.FieldExtractor) (*int64, error) {
	if extractor == nil {
		return nil, nil
	}

	if len(extractor.Path) != 1 {
		slog.Warn("failed to extract duration, incorrect path cound", "num of paths", len(extractor.Path))
		return nil, domain.ErrTooManyPaths
	}

	val := gjson.GetBytes(jsonBody, extractor.Path[0])
	if !val.Exists() {
		slog.Warn("failed to extract duration, could not find path in response", "path", extractor.Path[0])
		return nil, fmt.Errorf("path not found: %s: %w", extractor.Path, domain.ErrResponseNotMatching)
	}

	if val.Type == gjson.Number {
		return new(val.Int()), nil
	}
	strConv, err := units.ParseDuration(val.String())
	if err != nil {
		slog.Warn("failed to extract duration, parsing failed of string", "string", val.String())
		return nil, err
	}
	return new(int64(strConv / time.Second)), nil
}

func extractTime(jsonBody []byte, extractor *domain.FieldExtractor) (*time.Time, error) {
	if extractor == nil {
		return nil, nil
	}

	if len(extractor.Path) != 1 {
		slog.Warn("failed to extract time, incorrect path count", "num of paths", len(extractor.Path))
		return nil, domain.ErrTooManyPaths
	}

	val := gjson.GetBytes(jsonBody, extractor.Path[0])
	if !val.Exists() {
		slog.Warn("failed to extract time, could not find path in response", "path", extractor.Path[0])
		return nil, fmt.Errorf("path not found: %s: %w", extractor.Path, domain.ErrResponseNotMatching)
	}

	if val.Type == gjson.Number {
		sec := val.Int()
		if sec > 1e11 {
			return new(time.UnixMilli(sec).UTC()), nil
		}
		return new(time.Unix(sec, 0).UTC()), nil
	}

	formats := []string{
		time.RFC3339,
		time.RFC3339Nano,
		time.DateTime,
		time.DateOnly,
	}

	str := strings.TrimSpace(val.String())
	for _, format := range formats {
		if t, err := time.Parse(format, str); err == nil {
			return new(t.UTC()), nil
		}
	}
	slog.Error("failed to parse time", "string", str)
	return nil, fmt.Errorf("unknown format")
}

func renderTemplate(tmplStr string, data any) (string, error) {
	tmpl, err := template.New("tmpl").Parse(tmplStr)
	if err != nil {
		return "", err
	}
	var buf bytes.Buffer
	if err := tmpl.Execute(&buf, data); err != nil {
		return "", err
	}
	return buf.String(), nil
}
