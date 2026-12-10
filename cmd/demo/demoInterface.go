package main

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/rand"
	"net"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/app"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/handler"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"github.com/TrackerSquared/TrackerSquared/web"
	"golang.org/x/crypto/bcrypt"
)

const secret = "thisisasecret!!!thisisasecret!!!"

type Demo struct {
	server  *http.Server
	cancel  context.CancelFunc
	client  *http.Client
	session *http.Cookie
	app     *app.App
	port    string
}

func (d *Demo) addr() string {
	return "http://localhost:" + d.port
}

func StartDemo(ctx context.Context, port int) (*Demo, error) {
	appConfig, err := config.NewDemoConfig()
	if err != nil {
		slog.Error("failed to load config", "error", err)
		return nil, err
	}
	appConfig.SecretKey = []byte(secret)

	trackerSquared, err := app.New(ctx, app.Config{
		AppConfig:             *appConfig,
		BuiltinDefinitionsDir: "./definitions",
		BuiltinIconsDir:       "./icons",
		UserscriptsDir:        "./userscripts",
		ReleasesURL:           app.GitHubReleasesURL,
		ChangelogBaseURL:      app.GitHubChangelogBaseURL,
		BcryptCost:            bcrypt.MinCost,
		HostRateLimit:         5 * time.Second,
		Frontend:              web.DistFS(),
	})
	if err != nil {
		slog.Error("failed to build app", "error", err)
		return nil, err
	}

	server := http.Server{
		Addr:         ":" + strconv.Itoa(port),
		Handler:      trackerSquared.Handler(),
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 10 * time.Second,
		IdleTimeout:  120 * time.Second,
	}
	server.RegisterOnShutdown(trackerSquared.StopStreams)

	ln, err := net.Listen("tcp", server.Addr)
	if err != nil {
		return nil, err
	}

	go func() {
		slog.Info("server listening", "port", port)
		if err := server.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("failed to start http server", "error", err)
			panic(err)
		}
	}()

	serverCtx, cancel := context.WithCancel(context.Background())
	server.BaseContext = func(net.Listener) context.Context { return serverCtx }

	demo := &Demo{
		server: &server,
		cancel: cancel,
		client: &http.Client{},
		app:    trackerSquared,
		port:   strconv.Itoa(port),
	}
	err = demo.setupUser(ctx)
	if err != nil {
		demo.shutdown(ctx)
		return nil, err
	}
	return demo, nil
}

func (d *Demo) shutdown(ctx context.Context) error {
	d.cancel()
	if err := d.server.Shutdown(ctx); err != nil {
		slog.Error("http server forced to shutdown", "error", err)
		return err
	}
	return d.app.Close()
}

func (d *Demo) setupUser(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, d.addr()+"/api/auth/status", nil)
	if err != nil {
		return err
	}
	res, err := d.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	decoder := json.NewDecoder(res.Body)
	status := map[string]bool{}
	err = decoder.Decode(&status)
	if err != nil {
		return err
	}
	needsSetup, ok := status["setup_required"]
	if !ok {
		return fmt.Errorf("unknown status")
	}
	loginDetails := map[string]string{"username": "demo", "password": "demo"}
	loginBytes, err := json.Marshal(loginDetails)
	if err != nil {
		return err
	}
	if needsSetup {
		req, err = http.NewRequestWithContext(ctx, http.MethodPost, d.addr()+"/api/auth/users", bytes.NewReader(loginBytes))
		if err != nil {
			return err
		}
		res, err = d.client.Do(req)
		if err != nil {
			return err
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusNoContent {
			return fmt.Errorf("bad response code")
		}
	}
	req, err = http.NewRequestWithContext(ctx, http.MethodPost, d.addr()+"/api/auth/login", bytes.NewReader(loginBytes))
	if err != nil {
		return err
	}
	res, err = d.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	cookies := res.Cookies()
	for _, c := range cookies {
		if c.Name == "session" {
			d.session = c
		}
	}
	if d.session == nil {
		return fmt.Errorf("failed to get session cookie")
	}
	return nil
}

func (d *Demo) sendRequest(req *http.Request) (*http.Response, error) {
	req.AddCookie(d.session)
	res, err := d.client.Do(req)
	if err != nil {
		return nil, err
	}
	return res, nil
}

func (d *Demo) generateTrackers(ctx context.Context, r *rand.Rand, num int, startDate time.Time) ([]domain.Tracker, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, d.addr()+"/api/definitions", nil)
	if err != nil {
		return nil, err
	}
	res, err := d.sendRequest(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()

	decoder := json.NewDecoder(res.Body)
	defs := []domain.Definition{}
	err = decoder.Decode(&defs)
	if err != nil {
		return nil, err
	}
	if len(defs) < num {
		return nil, fmt.Errorf("not enough trackers")
	}
	slices.SortFunc(defs, func(a, b domain.Definition) int {
		return cmp.Compare(a.Name, b.Name)
	})
	r.Shuffle(len(defs), func(i, j int) {
		defs[i], defs[j] = defs[j], defs[i]
	})
	defs = defs[0:num]
	trackers := make([]domain.Tracker, 0, len(defs))
	endDate := startDate.Add(time.Now().UTC().Sub(startDate) / 2)
	for _, def := range defs {
		create := handler.CreateTrackerRequest{
			Name:     def.Name,
			URL:      def.DefaultURLs[0],
			Slug:     def.Slug,
			JoinDate: new(randate(r, startDate, endDate)),
			IsActive: true,
		}
		createBytes, err := json.Marshal(create)
		if err != nil {
			return nil, err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.addr()+"/api/trackers", bytes.NewReader(createBytes))
		if err != nil {
			return nil, err
		}
		res, err := d.sendRequest(req)
		if err != nil {
			return nil, err
		}
		decoder := json.NewDecoder(res.Body)
		tracker := domain.Tracker{}
		err = decoder.Decode(&tracker)
		res.Body.Close()
		if err != nil {
			return nil, err
		}
		trackers = append(trackers, tracker)

		freq := map[string]int64{"frequency_seconds": 60 * 60 * 6}
		freqBytes, err := json.Marshal(freq)
		if err != nil {
			return nil, err
		}
		req, err = http.NewRequestWithContext(ctx, http.MethodPost, d.addr()+"/api/trackers/"+tracker.Slug+"/sources/api", bytes.NewReader(freqBytes))
		if err != nil {
			return nil, err
		}
		res, err = d.sendRequest(req)
		if err != nil {
			return nil, err
		}
		if res.StatusCode != http.StatusCreated {
			return nil, fmt.Errorf("bad status code, wanted %v, got %v", http.StatusCreated, res.StatusCode)
		}
	}
	return trackers, nil
}

func (d *Demo) generateTargets(ctx context.Context, trackers []domain.Tracker) error {
	for _, t := range trackers {
		groups := domain.FindGroupsWithUnlock(domain.InviteForumsUnlock, t.Definition.UserGroups)
		var target domain.Target
		if len(groups) != 0 {
			target = domain.Target{
				TrackerSlug: t.Slug,
				TargetType:  domain.UnlockTarget,
				TargetRef:   string(domain.InviteForumsUnlock),
			}
		} else {
			target = domain.Target{
				TrackerSlug: t.Slug,
				TargetType:  domain.UserGroupTarget,
				TargetRef:   t.Definition.UserGroups[len(t.Definition.UserGroups)-1].Name,
			}
		}
		targetBytes, err := json.Marshal(target)
		if err != nil {
			return err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.addr()+"/api/trackers/"+t.Slug+"/targets", bytes.NewReader(targetBytes))
		if err != nil {
			return err
		}
		res, err := d.sendRequest(req)
		if err != nil {
			return err
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusCreated {
			slog.Error("server did not add target", "status_code", res.StatusCode)
		}
	}
	return nil
}

func (d *Demo) generateTrackerData(ctx context.Context, r *rand.Rand, startDate time.Time, interval time.Duration, tracker domain.Tracker, events []handler.TrackerEventRequest) error {
	currentTime := startDate
	now := time.Now().UTC()
	data := getInitialDP(currentTime, tracker.Definition.Metrics)
	bonus := 1000.0
	if b := tracker.Definition.BonusConversion; b != nil {
		if b.Tokens != nil {
			t := b.Tokens.GetBestTier()
			if t != nil {
				bonus = float64(t.Points) / (float64(t.Value) / 1.0)
			}
		}
		if b.Upload != nil {
			t := b.Upload.GetBestTier()
			if t != nil {
				bonus = float64(t.Points) / (float64(t.Value) / 1073741824.0)
			}
		}
	}
	rate := NewTrackerRates(r, interval, bonus)
	for currentTime.Before(now) {
		ingested := handler.IngestedData{
			Status:      handler.IngestedSuccess,
			DataSource:  domain.APISource,
			TrackerData: &data,
		}
		dataBytes, err := json.Marshal(ingested)
		if err != nil {
			return err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.addr()+"/api/trackers/"+tracker.Slug+"/ingest", bytes.NewReader(dataBytes))
		if err != nil {
			return err
		}
		res, err := d.sendRequest(req)
		if err != nil {
			return err
		}
		if res.StatusCode != 204 {
			slog.Warn("datapoint rejected", "status_code", res.StatusCode)
		}
		freeleech := siteFreeleechAt(events, currentTime)
		currentTime = currentTime.Add(interval)
		data.PolledAt = currentTime
		simulateInterval(r, rate, &data, interval, freeleech)
		res.Body.Close()
		err = d.setHighestMetGroup(ctx, tracker, &data)
		if err != nil {
			slog.Error("failed to set highest met group", "error", err)
		}
	}
	return nil
}

func getInitialDP(time time.Time, metrics domain.DataMetrics) domain.TrackerData {
	dp := domain.TrackerData{DataSource: domain.APISource, PolledAt: time}
	for _, m := range metrics {
		switch m {
		case domain.UploadMetric:
			dp.Upload = new(units.ByteSize(0))
		case domain.DownloadMetric:
			dp.Download = new(units.ByteSize(0))
		case domain.BonusPointsMetric:
			dp.BonusPoints = new(0.0)
		case domain.SeedingMetric:
			dp.Seeding = new(0)
		case domain.SeedsizeMetric:
			dp.Seedsize = new(units.Seedsize(0))
		case domain.UploadsMetric:
			dp.Uploads = new(0)
		case domain.SnatchedMetric:
			dp.Snatched = new(0)
		case domain.TokensMetric:
			dp.Tokens = new(0)
		case domain.RequiredRatioMetric:
			dp.RequiredRatio = new(0.0)
		case domain.AvgSeedtime:
			dp.AvgSeedtime = new(units.Duration(0))
		default:
			slog.Info("unknown metric", "metric", m)
		}
	}
	return dp
}

func simulateInterval(r *rand.Rand, rate *trackerRates, data *domain.TrackerData, interval time.Duration, freeleech bool) {
	for range rate.uploadEventRate.Sample(r) {
		uploadSize := randSize(r)
		addIfPresent(data.Seedsize, units.Seedsize(uploadSize))
		addIfPresent(data.Seeding, 1)
		addIfPresent(data.Uploads, 1)
		addIfPresent(data.Upload, units.ByteSize(uploadSize*int64(LogNormal{Mean: 0.001, SD: 0.1}.Sample(r)+1)))
	}
	snatches := rate.snatchEventRate.Sample(r)
	if freeleech {
		snatches += rate.snatchEventRate.Sample(r) + rate.snatchEventRate.Sample(r)
	}
	for range snatches {
		downloadSize := randSize(r)
		if !freeleech {
			addIfPresent(data.Download, units.ByteSize(downloadSize))
		}
		addIfPresent(data.Seedsize, units.Seedsize(downloadSize))
		addIfPresent(data.Snatched, 1)
	}
	for range rate.tokenEventRate.Sample(r) {
		addIfPresent(data.Tokens, 1)
	}
	for range rate.seedingEventRate.Sample(r) {
		v := Normal{Mean: 0, SD: 1}.Sample(r)
		positiveSeeding := 1
		if v <= 0 {
			positiveSeeding = -1
		}
		size := randSize(r)
		addIfPresent(data.Seeding, positiveSeeding)
		addIfPresent(data.Seedsize, units.Seedsize(int64(positiveSeeding)*size))
	}

	bonus := rate.bonusRate.Sample(r)
	if data.Seedsize != nil {
		upload := rate.uploadRate.Sample(r)
		addIfPresent(data.Upload, units.ByteSize(float64(*data.Seedsize)*upload))
		addIfPresent(data.BonusPoints, (float64(*data.Seedsize)/1099511627776)*bonus)
	} else {
		addIfPresent(data.Upload, units.ByteSize(randSize(r)))
		addIfPresent(data.BonusPoints, bonus)
	}

	addIfPresent(data.AvgSeedtime, units.GetDuration(interval*time.Duration(0.9+0.1*r.Float64())))
}

func addIfPresent[T domain.Number](dst *T, v T) {
	if dst != nil {
		*dst += v
	}
}

type trackerRates struct {
	uploadEventRate  Count
	snatchEventRate  Count
	tokenEventRate   Count
	uploadRate       Amount
	bonusRate        Amount
	seedingEventRate Count
}

func NewTrackerRates(r *rand.Rand, interval time.Duration, bonus float64) *trackerRates {
	ir := interval.Hours() / 24
	return &trackerRates{
		uploadEventRate: Events{
			Mean: LogNormal{Mean: 1, SD: 1}.Sample(r) * ir,
			SD:   LogNormal{Mean: 1, SD: 0.2}.Sample(r) * ir,
		},
		snatchEventRate: Events{
			Mean: LogNormal{Mean: 1, SD: 0.1}.Sample(r) * ir,
			SD:   LogNormal{Mean: 0.5, SD: 0.1}.Sample(r) * ir,
		},
		tokenEventRate: Events{
			Mean: LogNormal{Mean: 0.5, SD: 0.1}.Sample(r) * ir,
			SD:   LogNormal{Mean: 0.5, SD: 1}.Sample(r) * ir,
		},
		uploadRate: LogNormal{
			Mean: LogNormal{Mean: 0.03, SD: 0.02}.Sample(r) * ir,
			SD:   LogNormal{Mean: 0.01, SD: 0.01}.Sample(r) * ir,
		},
		bonusRate: Normal{
			Mean: LogNormal{Mean: bonus, SD: bonus * 0.1}.Sample(r) * ir,
			SD:   LogNormal{Mean: bonus * 0.01, SD: bonus * 0.01}.Sample(r) * ir,
		},
		seedingEventRate: Events{
			Mean: LogNormal{Mean: 5, SD: 1}.Sample(r) * ir,
			SD:   LogNormal{Mean: 2, SD: 1}.Sample(r) * ir,
		},
	}
}

func (d *Demo) setHighestMetGroup(ctx context.Context, tracker domain.Tracker, data *domain.TrackerData) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, d.addr()+"/api/trackers/"+tracker.Slug+"/progression", nil)
	if err != nil {
		return err
	}
	res, err := d.sendRequest(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	var groupProgression []domain.GroupProgression
	decoder := json.NewDecoder(res.Body)
	err = decoder.Decode(&groupProgression)
	if err != nil {
		return err
	}
	var highestGroup *domain.GroupProgression
	for _, g := range groupProgression {
		if g.IsMet {
			if highestGroup == nil {
				highestGroup = &g
				continue
			}
			if g.Tier > highestGroup.Tier {
				highestGroup = &g
			}
		}
	}
	if highestGroup != nil {
		data.UserGroup = &highestGroup.Name
	}
	return nil
}

func randate(r *rand.Rand, start time.Time, end time.Time) time.Time {
	min := start.Unix()
	max := end.Unix()
	delta := max - min

	sec := r.Int63n(delta) + min
	return time.Unix(sec, 0)
}

func randSize(r *rand.Rand) int64 {
	return int64(LogNormal{Mean: 10737418240, SD: 1073741824}.Sample(r))
}
