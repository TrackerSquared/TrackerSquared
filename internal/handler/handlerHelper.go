package handler

import (
	"context"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"net/url"
	"time"
)

func parseTime(timestamp string) (time.Time, error) {
	parsedTime, err := time.Parse(time.RFC3339, timestamp)
	if err == nil {
		return parsedTime, nil
	}
	parsedTime, err = time.Parse(time.RFC3339Nano, timestamp)
	if err == nil {
		return parsedTime, nil
	}

	return time.Time{}, fmt.Errorf("bad time string")
}

func getFilterTimesFromQuery(query url.Values) (*domain.DataPointFilter, error) {
	now := time.Now().UTC()
	filter := domain.NewDataPointFilter()
	if rawFrom := query.Get("from"); rawFrom != "" {
		parseFrom, err := parseTime(rawFrom)
		if err != nil {
			return nil, domain.ErrBadRequest
		}
		filter.From = parseFrom
	}
	if rawTo := query.Get("to"); rawTo != "" {
		parseTo, err := parseTime(rawTo)
		if err != nil {
			return nil, domain.ErrBadRequest
		}
		filter.To = parseTo
	}

	queryRange := defaultValue(query.Get("range"), "1w")
	if queryRange == "all" {
		return &filter, nil
	}
	if !filter.From.IsZero() && !filter.To.IsZero() {
		if !filter.From.Before(filter.To) {
			return nil, domain.ErrBadRequest
		}
		return &filter, nil
	}
	if !filter.From.IsZero() && filter.To.IsZero() {
		filter.To = now
		if !filter.From.Before(filter.To) {
			return nil, domain.ErrBadRequest
		}
		return &filter, nil
	}
	if !(filter.From.IsZero() && !filter.To.IsZero()) {
		filter.To = now
	}
	duration, err := units.ParseDuration(queryRange)
	if err != nil {
		return nil, domain.ErrBadRequest
	}
	filter.From = filter.To.Add(-duration)
	return &filter, nil
}

func existingSlug(ctx context.Context, trackers domain.TrackerFinder, slug string) (string, error) {
	if _, err := trackers.GetTracker(ctx, slug); err != nil {
		return "", err
	}
	return slug, nil
}
