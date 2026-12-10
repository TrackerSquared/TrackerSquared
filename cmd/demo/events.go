package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/handler"
)

const day = 24 * time.Hour

func nextFriday(now time.Time) time.Time {
	friday := now.AddDate(0, 0, (int(time.Friday)-int(now.Weekday())+6)%7+1)
	return time.Date(friday.Year(), friday.Month(), friday.Day(), 18, 0, 0, 0, time.UTC)
}

func planEvents(r *rand.Rand, trackers []domain.Tracker, starts map[string]time.Time, now time.Time) map[string][]handler.TrackerEventRequest {
	lengths := []time.Duration{day, 2 * day, 2 * day, 3 * day, 3 * day, 7 * day}
	historyEnd := now.Add(-3 * day)
	planned := map[string][]handler.TrackerEventRequest{}

	for _, t := range trackers {
		at := starts[t.Slug]
		for {
			at = at.Add(time.Duration(LogNormal{Mean: float64(14 * day), SD: float64(7 * day)}.Sample(r))).Truncate(time.Hour)
			end := at.Add(lengths[r.Intn(len(lengths))])
			if end.After(historyEnd) {
				break
			}
			planned[t.Slug] = append(planned[t.Slug], handler.TrackerEventRequest{Kind: domain.FreeleechEvent, StartsAt: at, EndsAt: end})
			at = end
		}
	}

	if len(trackers) > 0 {
		start := now.Add(-day).Truncate(time.Hour)
		planned[trackers[0].Slug] = append(planned[trackers[0].Slug], handler.TrackerEventRequest{
			Kind: domain.FreeleechEvent, StartsAt: start, EndsAt: start.Add(3 * day),
		})
	}
	if len(trackers) > 1 {
		start := nextFriday(now)
		planned[trackers[1].Slug] = append(planned[trackers[1].Slug], handler.TrackerEventRequest{
			Kind: domain.FreeleechEvent, StartsAt: start, EndsAt: start.Add(3 * day),
		})
	}

	for range 1 + r.Intn(2) {
		if len(trackers) == 0 {
			break
		}
		t := trackers[r.Intn(len(trackers))]
		if !starts[t.Slug].Before(historyEnd) {
			continue
		}
		start := randate(r, starts[t.Slug], historyEnd).UTC().Truncate(time.Hour)
		planned[t.Slug] = append(planned[t.Slug], handler.TrackerEventRequest{
			Kind: domain.PersonalFreeleechEvent, StartsAt: start, EndsAt: start.Add(day),
		})
	}
	return planned
}

func siteFreeleechAt(events []handler.TrackerEventRequest, at time.Time) bool {
	for _, e := range events {
		if e.Kind == domain.FreeleechEvent && !at.Before(e.StartsAt) && at.Before(e.EndsAt) {
			return true
		}
	}
	return false
}

func (d *Demo) postEvents(ctx context.Context, slug string, events []handler.TrackerEventRequest) error {
	for _, e := range events {
		b, err := json.Marshal(e)
		if err != nil {
			return err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.addr()+"/api/trackers/"+slug+"/tracker-events?trigger_events=true", bytes.NewReader(b))
		if err != nil {
			return err
		}
		res, err := d.sendRequest(req)
		if err != nil {
			return err
		}
		msg, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if res.StatusCode != http.StatusCreated {
			return fmt.Errorf("create %s event on %s: status %d: %s", e.Kind, slug, res.StatusCode, strings.TrimSpace(string(msg)))
		}
	}
	return nil
}
