package tracker

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"text/template"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"

	"github.com/tidwall/gjson"
)

func readResponse(jsonBody []byte, def domain.StepsDef) (*domain.TrackerData, []domain.ResponseWarning, error) {
	trackerData := domain.TrackerData{PolledAt: time.Now().UTC()}
	r := def.Response

	var warnings []domain.ResponseWarning
	var hardErr error
	sortErrors := func(field string, err error) {
		if err == nil {
			return
		}
		if errors.Is(err, domain.ErrTooManyPaths) || errors.Is(err, domain.ErrMetricNotSupported) {
			hardErr = errors.Join(hardErr, fmt.Errorf("field %s: %w", field, err))
			return
		}
		warnings = append(warnings, domain.ResponseWarning{Step: def.Name, Field: field, Err: err})
	}

	var err error
	trackerData.Upload, err = extractBytes(jsonBody, r.Uploaded)
	sortErrors("uploaded", err)
	trackerData.Download, err = extractBytes(jsonBody, r.Downloaded)
	sortErrors("downloaded", err)
	trackerData.BonusPoints, err = extractFloat(jsonBody, r.BonusPoints)
	sortErrors("bonusPoints", err)
	trackerData.Seeding, err = extractInt(jsonBody, r.Seeding)
	sortErrors("seeding", err)
	seedsize, err := extractBytes(jsonBody, r.Seedsize)
	trackerData.Seedsize = (*units.Seedsize)(seedsize)
	sortErrors("seedsize", err)
	trackerData.Uploads, err = extractInt(jsonBody, r.Uploads)
	sortErrors("uploads", err)
	trackerData.Snatched, err = extractInt(jsonBody, r.Snatched)
	sortErrors("snatched", err)
	trackerData.Tokens, err = extractInt(jsonBody, r.Tokens)
	sortErrors("tokens", err)
	trackerData.RequiredRatio, err = extractFloat(jsonBody, r.RequiredRatio)
	sortErrors("requiredRatio", err)
	avgSeedtime, err := extractDuration(jsonBody, r.AvgSeedtime)
	trackerData.AvgSeedtime = (*units.Duration)(avgSeedtime)
	sortErrors("averageSeedtime", err)
	trackerData.JoinDate, err = extractTime(jsonBody, r.JoinDate, "", "")
	sortErrors("joinDate", err)
	trackerData.UserGroup, err = extractString(jsonBody, r.UserGroup)
	sortErrors("userGroup", err)

	for _, custom := range r.CustomMetrics {
		val, err := extractCustom(jsonBody, custom)
		if err != nil {
			sortErrors("custom."+custom.Key, err)
			continue
		}
		if trackerData.CustomMetrics == nil {
			trackerData.CustomMetrics = make(map[string]any)
		}
		trackerData.CustomMetrics[custom.Key] = val
	}

	for kind, extractor := range r.TrackerEvents {
		observation, err := extractTrackerEvent(jsonBody, extractor, trackerData.PolledAt)
		if err != nil {
			sortErrors("trackerEvents."+string(kind), err)
			continue
		}
		if trackerData.TrackerEvents == nil {
			trackerData.TrackerEvents = make(map[domain.TrackerEventKind]domain.TrackerEventObservation)
		}
		trackerData.TrackerEvents[kind] = observation
	}

	if hardErr != nil {
		return nil, nil, hardErr
	}
	return &trackerData, warnings, nil
}

func readExports(jsonBody []byte, def domain.StepsDef) (map[string]string, error) {
	exports := make(map[string]string)

	for export, path := range def.Exports {
		val := gjson.GetBytes(jsonBody, path)
		if !val.Exists() {
			return nil, fmt.Errorf("export %s: path not found: %s: %w", export, path, domain.ErrMissingResponseField)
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

func extractTrackerEvent(jsonBody []byte, extractor domain.TrackerEventExtractor, polledAt time.Time) (domain.TrackerEventObservation, error) {
	none := domain.TrackerEventObservation{State: domain.NoneObserved}
	if extractor.Active != nil {
		active, err := extractBool(jsonBody, extractor.Active)
		if err != nil {
			return domain.TrackerEventObservation{}, fmt.Errorf("active: %w", err)
		}
		if !*active {
			return none, nil
		}
	}
	if extractor.EndsAt == nil {
		if extractor.Active == nil {
			return domain.TrackerEventObservation{}, fmt.Errorf("endsAt: required without an active flag: %w", domain.ErrBadDefinition)
		}
		return domain.TrackerEventObservation{State: domain.ActiveObserved}, nil
	}

	endsAt, err := extractTime(jsonBody, &extractor.EndsAt.FieldExtractor, extractor.EndsAt.Format, extractor.EndsAt.Location)
	if extractor.Active == nil && errors.Is(err, domain.ErrNilResponseField) {
		return none, nil
	}
	if err != nil {
		return domain.TrackerEventObservation{}, fmt.Errorf("endsAt: %w", err)
	}

	t := endsAt.Truncate(time.Second)
	if t.After(polledAt) {
		return domain.TrackerEventObservation{State: domain.ActiveObserved, EndsAt: &t}, nil
	}
	if extractor.Active != nil {
		return domain.TrackerEventObservation{}, fmt.Errorf("endsAt: reported active but ends at %s, which has passed", t.Format(time.RFC3339))
	}
	return none, nil
}

func extractBytes(jsonBody []byte, extractor *domain.FieldExtractor) (*units.ByteSize, error) {
	if extractor == nil {
		return nil, nil
	}

	var bytes *units.ByteSize
	var err, nullErr error

	for _, path := range extractor.Path {
		val := gjson.GetBytes(jsonBody, path)
		if !val.Exists() {
			err = errors.Join(err, fmt.Errorf("path not found: %s: %w", path, domain.ErrMissingResponseField))
			continue
		}

		if val.Type == gjson.Null {
			nullErr = errors.Join(nullErr, fmt.Errorf("null field at %s: %w", path, domain.ErrNilResponseField))
			continue
		}

		var b units.ByteSize
		if bErr := json.Unmarshal([]byte(val.Raw), &b); bErr != nil {
			err = errors.Join(err, fmt.Errorf("failed to parse byte size at %s: %w", path, bErr))
			continue
		}
		if bytes == nil {
			bytes = &b
		} else {
			*bytes += b
		}
	}
	if err != nil {
		return nil, err
	}
	if bytes == nil {
		return nil, nullErr
	}
	return bytes, nil
}

func extractFloat(jsonBody []byte, extractor *domain.FieldExtractor) (*float64, error) {
	if extractor == nil {
		return nil, nil
	}

	var float *float64
	var err, nullErr error

	for _, path := range extractor.Path {
		val := gjson.GetBytes(jsonBody, path)
		if !val.Exists() {
			err = errors.Join(err, fmt.Errorf("path not found: %s: %w", path, domain.ErrMissingResponseField))
			continue
		}

		if val.Type == gjson.Null {
			nullErr = errors.Join(nullErr, fmt.Errorf("null field at %s: %w", path, domain.ErrNilResponseField))
			continue
		}

		var v float64
		if val.Type == gjson.Number {
			v = val.Float()
		} else {
			var vErr error
			v, vErr = strconv.ParseFloat(val.String(), 64)
			if vErr != nil {
				err = errors.Join(err, fmt.Errorf("failed to parse float from %s: %w", path, vErr))
				continue
			}
		}
		if float == nil {
			float = &v
		} else {
			*float += v
		}
	}
	if err != nil {
		return nil, err
	}
	if float == nil {
		return nil, nullErr
	}
	return float, nil
}

func extractInt(jsonBody []byte, extractor *domain.FieldExtractor) (*int, error) {
	if extractor == nil {
		return nil, nil
	}
	var intVal *int
	var err, nullErr error

	for _, path := range extractor.Path {
		val := gjson.GetBytes(jsonBody, path)
		if !val.Exists() {
			err = errors.Join(err, fmt.Errorf("path not found: %s: %w", path, domain.ErrMissingResponseField))
			continue
		}

		if val.Type == gjson.Null {
			nullErr = errors.Join(nullErr, fmt.Errorf("null field at %s: %w", path, domain.ErrNilResponseField))
			continue
		}

		var v int
		if val.Type == gjson.Number {
			v = int(val.Int())
		} else {
			var vErr error
			v, vErr = strconv.Atoi(val.String())
			if vErr != nil {
				err = errors.Join(err, fmt.Errorf("failed to parse int from %s: %w", path, vErr))
				continue
			}
		}
		if intVal == nil {
			intVal = &v
		} else {
			*intVal += v
		}
	}
	if err != nil {
		return nil, err
	}
	if intVal == nil {
		return nil, nullErr
	}
	return intVal, nil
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
		return nil, fmt.Errorf("path not found: %s: %w", extractor.Path[0], domain.ErrMissingResponseField)
	}
	if val.Type == gjson.Null {
		return nil, fmt.Errorf("null field at %s: %w", extractor.Path[0], domain.ErrNilResponseField)
	}
	return new(string(val.String())), nil
}

func extractBool(jsonBody []byte, extractor *domain.FieldExtractor) (*bool, error) {
	if extractor == nil {
		return nil, nil
	}
	if len(extractor.Path) != 1 {
		return nil, domain.ErrTooManyPaths
	}
	val := gjson.GetBytes(jsonBody, extractor.Path[0])
	if !val.Exists() {
		return nil, fmt.Errorf("path not found: %s: %w", extractor.Path[0], domain.ErrMissingResponseField)
	}
	if val.Type == gjson.Null {
		return nil, fmt.Errorf("null field at %s: %w", extractor.Path[0], domain.ErrNilResponseField)
	}
	if val.Type != gjson.True && val.Type != gjson.False {
		return nil, fmt.Errorf("expected a boolean at %s, got %s", extractor.Path[0], val.Raw)
	}
	return new(val.Bool()), nil
}

func extractDuration(jsonBody []byte, extractor *domain.FieldExtractor) (*int64, error) {
	if extractor == nil {
		return nil, nil
	}

	if len(extractor.Path) != 1 {
		return nil, domain.ErrTooManyPaths
	}

	val := gjson.GetBytes(jsonBody, extractor.Path[0])
	if !val.Exists() {
		return nil, fmt.Errorf("path not found: %s: %w", extractor.Path[0], domain.ErrMissingResponseField)
	}

	if val.Type == gjson.Null {
		return nil, fmt.Errorf("null field at %s: %w", extractor.Path[0], domain.ErrNilResponseField)
	}
	if val.Type == gjson.Number {
		return new(val.Int()), nil
	}
	strConv, err := units.ParseDuration(val.String())
	if err != nil {
		return nil, fmt.Errorf("failed to parse duration %q at %s: %w", val.String(), extractor.Path[0], err)
	}
	return new(int64(strConv / time.Second)), nil
}

func extractTime(jsonBody []byte, extractor *domain.FieldExtractor, format string, location string) (*time.Time, error) {
	if extractor == nil {
		return nil, nil
	}

	if len(extractor.Path) != 1 {
		return nil, domain.ErrTooManyPaths
	}

	val := gjson.GetBytes(jsonBody, extractor.Path[0])
	if !val.Exists() {
		return nil, fmt.Errorf("path not found: %s: %w", extractor.Path[0], domain.ErrMissingResponseField)
	}

	if val.Type == gjson.Null {
		return nil, fmt.Errorf("null field at %s: %w", extractor.Path[0], domain.ErrNilResponseField)
	}
	if val.Type == gjson.Number {
		sec := val.Int()
		if sec > 1e11 {
			return new(time.UnixMilli(sec).UTC()), nil
		}
		return new(time.Unix(sec, 0).UTC()), nil
	}

	loc, err := time.LoadLocation(location)
	if err != nil {
		return nil, err
	}
	formats := []string{
		time.RFC3339,
		time.RFC3339Nano,
		time.DateTime,
		time.DateOnly,
	}
	if format != "" {
		formats = []string{format}
	}

	str := strings.TrimSpace(val.String())
	for _, format := range formats {
		if t, err := time.ParseInLocation(format, str, loc); err == nil {
			return new(t.UTC()), nil
		}
	}
	return nil, fmt.Errorf("unknown time format %q at %s", str, extractor.Path[0])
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
