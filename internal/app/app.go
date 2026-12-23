// Package app is the composition root: it wires the repositories, services and
// handlers together into a runnable TrackerSquared instance.
package app

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/handler"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/icons"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/notification"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/prowlarr"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/qui"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/userscripts"
	"github.com/TrackerSquared/TrackerSquared/internal/repository"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

const (
	GitHubReleasesURL      = "https://api.github.com/repos/trackersquared/trackersquared/releases/latest"
	GitHubChangelogBaseURL = "https://raw.githubusercontent.com/TrackerSquared/TrackerSquared/refs/tags"
)

type Config struct {
	config.AppConfig

	BuiltinDefinitionsDir string
	BuiltinIconsDir       string
	UserscriptsDir        string

	ReleasesURL      string
	ChangelogBaseURL string

	BcryptCost    int
	HostRateLimit time.Duration
	Frontend      fs.FS
}

func (c Config) validate() error {
	var missing []string
	check := func(ok bool, name string) {
		if !ok {
			missing = append(missing, name)
		}
	}
	check(c.DatabaseDir != "", "DatabaseDir")
	check(c.RegistryDir != "", "RegistryDir")
	check(c.IconDir != "", "IconDir")
	check(len(c.SecretKey) != 0, "SecretKey")
	check(c.MinimumSyncFrequency != 0, "MinimumSyncFrequency")
	check(c.BuiltinDefinitionsDir != "", "BuiltinDefinitionsDir")
	check(c.BuiltinIconsDir != "", "BuiltinIconsDir")
	check(c.UserscriptsDir != "", "UserscriptsDir")
	check(c.ReleasesURL != "", "ReleasesURL")
	check(c.ChangelogBaseURL != "", "ChangelogBaseURL")
	check(c.BcryptCost != 0, "BcryptCost")
	check(c.HostRateLimit != 0, "HostRateLimit")
	check(c.Frontend != nil, "Frontend")
	if len(missing) > 0 {
		return fmt.Errorf("app config missing required fields: %v", missing)
	}
	return nil
}

type App struct {
	db      *sql.DB
	handler http.Handler

	Auth *service.AuthService

	registry        *tracker.Registry
	notifier        *notification.Notifier
	trackers        *service.TrackerService
	sources         *service.SourcesService
	jobs            *service.JobsService
	scheduler       *service.SchedulerService
	eventBroker     *service.EventBroker[domain.Event]
	system          *service.SystemService
	generalSettings *domain.GeneralSettings
}

func New(ctx context.Context, cfg Config) (*App, error) {
	return newApp(ctx, cfg, nil)
}

// newApp is New with the notification sender swappable, so tests can record what
// would have been sent. A nil sender uses the real webhook notifier.
func newApp(ctx context.Context, cfg Config, sender domain.Shoutrrr) (*App, error) {
	if err := cfg.validate(); err != nil {
		return nil, err
	}

	db, err := database.NewDatabase(cfg.DatabaseDir)
	if err != nil {
		return nil, fmt.Errorf("start database: %w", err)
	}
	a, err := build(ctx, cfg, db, sender)
	if err != nil {
		db.Close()
		return nil, err
	}
	return a, nil
}

func build(ctx context.Context, cfg Config, db *sql.DB, sender domain.Shoutrrr) (*App, error) {
	iconStorage, err := icons.NewIconStorage(cfg.BuiltinIconsDir, cfg.IconDir)
	if err != nil {
		return nil, fmt.Errorf("load icon storage: %w", err)
	}
	userscriptStorage, err := userscripts.NewUserscriptStorage(cfg.UserscriptsDir)
	if err != nil {
		return nil, fmt.Errorf("load userscripts: %w", err)
	}
	defRegistry, err := tracker.NewRegistry(cfg.BuiltinDefinitionsDir, cfg.RegistryDir)
	if err != nil {
		return nil, fmt.Errorf("load registry: %w", err)
	}

	transactor := repository.NewTransactor(db)
	settingsRepo, err := repository.NewSettingsRepository(db, cfg.SecretKey)
	if err != nil {
		return nil, fmt.Errorf("create settings repository: %w", err)
	}
	credRepo, err := repository.NewCredentialRepository(db, cfg.SecretKey)
	if err != nil {
		return nil, fmt.Errorf("create credential repository: %w", err)
	}
	trackerRepo := repository.NewTrackerRepository(db)
	groupsRepo := repository.NewUserGroupRepository(db)
	targetRepo := repository.NewTargetRepository(db)
	trackerEventRepo := repository.NewTrackerEventRepository(db)
	notificationRepo := repository.NewNotificationRepository(db)
	customRepo := repository.NewCustomMetricRepository(db)
	dataPointRepo := repository.NewDataPointRepository(db, transactor)
	sourcesRepo := repository.NewSourcesRepository(db)
	prowlarrRepo := repository.NewProwlarrRepository(db, transactor)
	quiRepo := repository.NewQuiRepository(db)
	automationRepo := repository.NewAutomationsRepository(db, transactor)
	jobsRepo := repository.NewJobsRepository(db)
	userRepo := repository.NewUsersRepository(db)
	sessionRepo := repository.NewSessionsRepository(db)
	apiKeyRepo := repository.NewAPIKeysRepository(db)

	settingService := service.NewSettingService(settingsRepo)
	generalSettings, err := settingService.GetGeneralSettings(ctx)
	if err != nil {
		return nil, err
	}

	notifier, err := newNotifier(ctx, settingService)
	if err != nil {
		return nil, err
	}
	if sender == nil {
		sender = notifier
	}

	prowlarrClient := prowlarr.NewProwlarr("", "")
	prowlarrURL, errURL := settingService.Get(ctx, "prowlarr_url")
	prowlarrAPIKey, errKey := settingService.Get(ctx, "prowlarr_api_key")
	if errURL == nil && errKey == nil && prowlarrURL.Value != "" && prowlarrAPIKey.Value != "" {
		prowlarrClient = prowlarr.NewProwlarr(prowlarrURL.Value, prowlarrAPIKey.Value)
	}

	quiClient := qui.NewQui("", "")
	quiURL, errURL := settingService.Get(ctx, "qui_url")
	quiAPIKey, errKey := settingService.Get(ctx, "qui_api_key")
	if errURL == nil && errKey == nil && quiURL.Value != "" && quiAPIKey.Value != "" {
		quiClient = qui.NewQui(quiURL.Value, quiAPIKey.Value)
	}

	auth, err := service.NewAuthService(userRepo, sessionRepo, apiKeyRepo, transactor, cfg.BcryptCost)
	if err != nil {
		return nil, fmt.Errorf("start auth service: %w", err)
	}

	eventBroker := service.NewEventBroker[domain.Event]()

	jobsService := service.NewJobsService(jobsRepo, cfg.MinimumSyncFrequency)
	settingService.AddListener(jobsService)
	quiService := service.NewQuiService(quiRepo, quiClient)
	notifService := service.NewNotificationService(notificationRepo, sender, eventBroker)
	customMetricService := service.NewCustomMetricService(customRepo)
	trackerService := service.NewTrackerService(trackerRepo, credRepo, defRegistry, jobsService, sourcesRepo, automationRepo, transactor)
	sourcesService := service.NewSourcesService(sourcesRepo, dataPointRepo, settingService, jobsService, trackerService, cfg.MinimumSyncFrequency)
	groupService := service.NewGroupService(groupsRepo)
	clientFactory := service.NewClientFactory(defRegistry, cfg.HostRateLimit, quiService)
	credsService := service.NewCredentialService(credRepo, trackerService, clientFactory)
	progressionService := service.NewProgressionService(trackerService, dataPointRepo, customMetricService)
	definitionsService := service.NewDefinitionService(defRegistry, trackerService, credRepo, clientFactory)
	userscriptService := service.NewUserscriptService(userscriptStorage, auth, definitionsService, cfg.BaseURL)
	iconsService := service.NewIconsService(iconStorage, definitionsService)
	actionService := service.NewTrackerActionService(trackerService, credRepo, clientFactory, defRegistry)
	prowlarrService := service.NewProwlarrService(prowlarrRepo, prowlarrClient, trackerService, credsService, defRegistry, transactor)
	actionDispatcher := service.NewActionDispatcher(prowlarrService, actionService, notifService)
	automationService := service.NewAutomationService(automationRepo, actionDispatcher, jobsService, transactor)
	actionDispatcher.Register(automationService)
	evaluator := service.NewEvaluatorService(automationService, actionDispatcher, dataPointRepo, trackerEventRepo, trackerService)
	trackerEventService := service.NewTrackerEventService(trackerEventRepo, trackerService, transactor, eventBroker, evaluator)
	actionDispatcher.Register(trackerEventService)
	targetService := service.NewTargetService(targetRepo, progressionService, trackerService, notifService)
	dataPointService := service.NewDataPointService(dataPointRepo, trackerService, evaluator, customMetricService, settingService, sourcesService, transactor, targetService)
	ingestionService := service.NewIngestionService(trackerService, dataPointService, evaluator, groupService, trackerEventService, customMetricService, targetService, notifService, sourcesRepo, sourcesService, transactor, eventBroker)
	syncService := service.NewSyncService(trackerService, dataPointService, clientFactory, ingestionService, sourcesRepo, credsService)
	systemService := service.NewSystemService(
		generalSettings.CheckForUpdates,
		cfg.ReleasesURL,
		cfg.ChangelogBaseURL,
		cfg.HostRateLimit,
		cfg.MinimumSyncFrequency,
	)
	settingService.AddListener(systemService)
	schedulerService := service.NewSchedulerService(jobsService, syncService, evaluator, targetService, automationService, systemService, trackerEventService)
	pathwaysService, err := service.NewPathwayService(defRegistry, progressionService)
	if err != nil {
		return nil, fmt.Errorf("start pathways service: %w", err)
	}

	router, err := handler.NewRouter(auth,
		cfg.Frontend,
		handler.NewTrackerHandler(trackerService, dataPointService),
		handler.NewCredentialHandler(credsService, trackerService),
		handler.NewDataHandler(dataPointService, trackerService, ingestionService, eventBroker),
		handler.NewDefinitionsHandler(definitionsService),
		handler.NewIconsHandler(iconsService),
		handler.NewActionHandler(actionService, actionDispatcher),
		handler.NewProwlarrHandler(prowlarrService, trackerService, settingService),
		handler.NewAutomationHandler(automationService, trackerService, actionDispatcher),
		handler.NewJobsHandler(jobsService),
		handler.NewUserscriptsHandler(userscriptService),
		handler.NewSettingHandler(settingService, notifier),
		handler.NewQuiHandler(quiService, trackerService, settingService),
		handler.NewSystemHandler(systemService),
		handler.NewGroupsHandler(groupsRepo, trackerService, progressionService),
		handler.NewTargetsHandler(targetRepo, targetService, trackerService),
		handler.NewTrackerEventsHandler(trackerEventService, trackerService),
		handler.NewNotificationsHandler(notificationRepo),
		handler.NewSourcesHandler(sourcesService, trackerService, syncService),
		handler.NewPathwaysHandler(pathwaysService),
		handler.NewAuthHandler(auth, cfg.AllowInsecureCookies),
		handler.NewEventHandler(eventBroker),
	)
	if err != nil {
		return nil, fmt.Errorf("build router: %w", err)
	}

	return &App{
		db:              db,
		handler:         router,
		Auth:            auth,
		registry:        defRegistry,
		notifier:        notifier,
		trackers:        trackerService,
		sources:         sourcesService,
		jobs:            jobsService,
		scheduler:       schedulerService,
		eventBroker:     eventBroker,
		system:          systemService,
		generalSettings: generalSettings,
	}, nil
}

func newNotifier(ctx context.Context, settings *service.SettingService) (*notification.Notifier, error) {
	webhooks, err := settings.GetCategory(ctx, domain.WebhookCategory)
	if err != nil {
		return nil, fmt.Errorf("get webhooks: %w", err)
	}
	var webhookUrls []string
	for _, w := range webhooks {
		webhookUrls = append(webhookUrls, w.Value)
	}

	notifier, err := notification.NewNotifier(webhookUrls...)
	if err == nil {
		return notifier, nil
	}
	slog.Warn("failed to start notification client, starting with no webhooks", "error", err)
	notifier, err = notification.NewNotifier()
	if err != nil {
		return nil, fmt.Errorf("start notifier with no webhooks: %w", err)
	}
	return notifier, nil
}

func (a *App) Handler() http.Handler {
	return a.handler
}

func (a *App) Start(ctx context.Context) error {
	trackers, err := a.trackers.ListTrackers(ctx)
	if err != nil {
		return fmt.Errorf("list trackers: %w", err)
	}
	allSources, err := a.sources.ListTrackersSources(ctx)
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return fmt.Errorf("list tracker sources: %w", err)
	}
	for _, t := range trackers {
		if !t.IsActive {
			delete(allSources, t.Slug)
		}
	}
	err = a.jobs.SetupSyncJobs(ctx, allSources)
	if err != nil {
		return err
	}
	err = a.jobs.SetupTargetJob(ctx)
	if err != nil {
		return err
	}
	err = a.jobs.SetupSystemJobs(ctx, a.generalSettings.CheckForUpdates)
	if err != nil {
		return err
	}
	if a.generalSettings.CheckForUpdates {
		go func() {
			if err := a.system.CheckForUpdate(ctx); err != nil {
				slog.Error("failed to update latest version", "error", err)
			}
		}()
	}

	go a.scheduler.Start(ctx)
	slog.Info("scheduler started")
	return nil
}

func (a *App) StopStreams() {
	a.eventBroker.Close()
}

func (a *App) Close() error {
	return a.db.Close()
}
