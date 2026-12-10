package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

const gib = 1 << 30

type automationTemplate struct {
	name     string
	cooldown time.Duration
	needs    []domain.DataMetric
	trigger  domain.Trigger
	notif    domain.NotificationType
	title    string
	message  string
}

func leaf(metric domain.Metric, op domain.Operator, amount string) domain.Trigger {
	return domain.Trigger{Metric: metric, Operator: op, Amount: &amount}
}

func change(over string, t domain.Trigger) domain.Trigger {
	return domain.Trigger{Operator: domain.Change, Amount: &over, Triggers: domain.Triggers{t}}
}

func all(ts ...domain.Trigger) domain.Trigger {
	return domain.Trigger{Operator: domain.And, Triggers: ts}
}

func eventNode(op domain.Operator, kind domain.TrackerEventKind) domain.Trigger {
	return domain.Trigger{Operator: op, Kind: kind}
}

func bytesAmount(gibs int64) string {
	return strconv.FormatInt(gibs*gib, 10)
}

func automationTemplates(now time.Time) []automationTemplate {
	ratio := []domain.DataMetric{domain.UploadMetric, domain.DownloadMetric}

	friday := nextFriday(now)

	return []automationTemplate{
		{
			name:     "Ratio safety net",
			cooldown: 24 * time.Hour,
			needs:    ratio,
			trigger:  leaf(domain.Ratio, domain.Lt, "1.0"),
			notif:    domain.WarningNotif,
			title:    "Ratio below 1.0",
			message:  "Your ratio has dropped below 1.0. Hold off on new downloads and seed for a while.",
		},
		{
			name:     "Low buffer",
			cooldown: 12 * time.Hour,
			needs:    ratio,
			trigger:  leaf(domain.Buffer, domain.Lt, bytesAmount(20)),
			notif:    domain.AlertNotif,
			title:    "Buffer under 20 GiB",
			message:  "Your buffer is getting thin. Grab some freeleech or spend bonus points on upload.",
		},
		{
			name:     "Ratio slipping",
			cooldown: 7 * 24 * time.Hour,
			needs:    ratio,
			trigger:  change("1w", leaf(domain.Ratio, domain.Lt, "-0.05")),
			notif:    domain.WarningNotif,
			title:    "Ratio down this week",
			message:  "Your ratio has fallen by more than 0.05 over the last week.",
		},
		{
			name:     "Good seeding week",
			cooldown: 7 * 24 * time.Hour,
			needs:    ratio,
			trigger:  change("1w", leaf(domain.Buffer, domain.Gt, bytesAmount(50))),
			notif:    domain.InfoNotif,
			title:    "Great week!",
			message:  "Your buffer grew by over 50 GiB in the last seven days.",
		},
		{
			name:     "Healthy account",
			cooldown: 30 * 24 * time.Hour,
			needs:    ratio,
			trigger: all(
				leaf(domain.Ratio, domain.GtEq, "2.0"),
				leaf(domain.Buffer, domain.GtEq, bytesAmount(100)),
			),
			notif:   domain.InfoNotif,
			title:   "Account in great shape",
			message: "Ratio above 2.0 with over 100 GiB of buffer. Safe to grab that big pack.",
		},
		{
			name:     "Spend bonus points",
			cooldown: 3 * 24 * time.Hour,
			needs:    []domain.DataMetric{domain.BonusPointsMetric},
			trigger:  leaf(domain.BonusPoints, domain.GtEq, "25000"),
			notif:    domain.InfoNotif,
			title:    "Bonus points piling up",
			message:  "You have over 25,000 bonus points. Consider converting some to upload.",
		},
		{
			name:     "Freeleech tokens available",
			cooldown: 7 * 24 * time.Hour,
			needs:    []domain.DataMetric{domain.TokensMetric},
			trigger:  leaf(domain.Tokens, domain.GtEq, "5"),
			notif:    domain.InfoNotif,
			title:    "Tokens ready to use",
			message:  "You have 5 or more freeleech tokens saved up.",
		},
		{
			name:    "Freeleech weekend reminder",
			trigger: leaf(domain.TriggerTime, domain.GtEq, friday.Format(time.RFC3339)),
			notif:   domain.InfoNotif,
			title:   "Freeleech weekend",
			message: "Freeleech starts tonight. Queue up anything you've been waiting on.",
		},
		{
			name:     "Freeleech on a thin buffer",
			cooldown: 24 * time.Hour,
			needs:    ratio,
			trigger: all(
				eventNode(domain.EventStarted, domain.FreeleechEvent),
				leaf(domain.Buffer, domain.Lt, bytesAmount(50)),
			),
			notif:   domain.AlertNotif,
			title:   "Freeleech with a thin buffer",
			message: "Freeleech has started and your buffer is under 50 GiB. A good time to grab and seed.",
		},
		{
			name:    "Freeleech over",
			trigger: eventNode(domain.EventEnded, domain.AnyEventKind),
			notif:   domain.InfoNotif,
			title:   "Freeleech has ended",
			message: "Downloads count against your ratio again.",
		},
	}
}

func (d *Demo) generateAutomations(ctx context.Context, r *rand.Rand, trackers []domain.Tracker) error {
	templates := automationTemplates(time.Now().UTC())
	r.Shuffle(len(templates), func(i, j int) { templates[i], templates[j] = templates[j], templates[i] })
	count := min(3+r.Intn(3), len(templates))

	for _, t := range templates[:count] {
		var eligible []string
		for _, tr := range trackers {
			if reportsAll(tr, t.needs) {
				eligible = append(eligible, tr.Slug)
			}
		}
		if len(eligible) == 0 {
			continue
		}
		r.Shuffle(len(eligible), func(i, j int) { eligible[i], eligible[j] = eligible[j], eligible[i] })
		linked := eligible[:1+r.Intn(len(eligible))]

		if err := d.createAutomation(ctx, t, linked, r.Float64() > 0.15); err != nil {
			return fmt.Errorf("create automation %q: %w", t.name, err)
		}
	}

	slugs := make([]string, 0, len(trackers))
	for _, tr := range trackers {
		slugs = append(slugs, tr.Slug)
	}
	started := automationTemplate{
		name:    "Freeleech started",
		trigger: eventNode(domain.EventStarted, domain.AnyEventKind),
		notif:   domain.InfoNotif,
		title:   "Freeleech is live",
		message: "Freeleech is live on this tracker.",
	}
	if err := d.createAutomation(ctx, started, slugs, true); err != nil {
		return fmt.Errorf("create automation %q: %w", started.name, err)
	}
	return nil
}

func reportsAll(tr domain.Tracker, needs []domain.DataMetric) bool {
	for _, m := range needs {
		if !slices.Contains(tr.Definition.Metrics, m) {
			return false
		}
	}
	return true
}

func (d *Demo) createAutomation(ctx context.Context, t automationTemplate, trackerSlugs []string, enabled bool) error {
	body := struct {
		Name            string          `json:"name"`
		IsEnabled       bool            `json:"is_enabled"`
		CooldownSeconds int             `json:"cooldown_seconds"`
		Trigger         domain.Trigger  `json:"trigger"`
		Actions         []domain.Action `json:"actions"`
		TrackerSlugs    []string        `json:"tracker_slugs"`
	}{
		Name:            t.name,
		IsEnabled:       enabled,
		CooldownSeconds: int(t.cooldown.Seconds()),
		Trigger:         t.trigger,
		Actions: []domain.Action{{
			Type:   domain.NotifAction,
			Target: domain.SendNotif,
			Payload: map[string]string{
				"type":    string(t.notif),
				"title":   t.title,
				"message": t.message,
			},
		}},
		TrackerSlugs: trackerSlugs,
	}
	b, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.addr()+"/api/automations", bytes.NewReader(b))
	if err != nil {
		return err
	}
	res, err := d.sendRequest(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusCreated {
		msg, _ := io.ReadAll(res.Body)
		return fmt.Errorf("status %d: %s", res.StatusCode, strings.TrimSpace(string(msg)))
	}
	return nil
}
