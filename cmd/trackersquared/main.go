// Trackersquared is a self-hosted server that collects and analyses statistics
// from private BitTorrent trackers. It serves the JSON API and the web frontend.
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"log"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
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
	"github.com/TrackerSquared/TrackerSquared/web"
)

func main() {
	slogHandler := slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelDebug,
	})
	slog.SetDefault(slog.New(slogHandler))
	slog.Info("starting server", "version", config.Version)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	config, err := config.New()
	if err != nil {
		slog.Error("Failed to load config", "error", err)
		return
	}

	db, err := database.NewDatabase(config.DatabaseDir)
	if err != nil {
		slog.Error("failed to start database", "error", err)
		return
	}
	defer db.Close()
	slog.Info("Database successfully setup")

	log.Printf("Database configured successfully")

	iconStorage, err := icons.NewIconStorage("./icons", config.IconDir)
	if err != nil {
		slog.Error("failed to load icon storage")
		return
	}

	userscriptStorage, err := userscripts.NewUserscriptStorage("./userscripts")
	if err != nil {
		slog.Error("failed to load userscripts", "error", err)
		return
	}

	transactor := repository.NewTransactor(db)

	settingsRepo, err := repository.NewSettingsRepository(db, []byte(config.SecretKey))
	if err != nil {
		slog.Error("failed to create settings repo", "error", err)
		return
	}
	trackerRepo := repository.NewTrackerRepository(db)
	groupsRepo := repository.NewUserGroupRepository(db)
	targetRepo := repository.NewTargetRepository(db)
	notificationRepo := repository.NewNotificationRepository(db)
	customRepo := repository.NewCustomMetricRepository(db)
	dataPointRepo := repository.NewDataPointRepository(db, transactor)
	sourcesRepo := repository.NewSourcesRepository(db)
	prowlarrRepo := repository.NewProwlarrRepository(db, transactor)
	quiRepo := repository.NewQuiRepository(db)
	automationRepo := repository.NewAutomationsRepository(db, transactor)
	jobsRepo := repository.NewJobsRepository(db)
	credRepo, err := repository.NewCredentialRepository(db, []byte(config.SecretKey))
	if err != nil {
		log.Fatal(err)
	}
	userRepo := repository.NewUsersRepository(db)
	sessionRepo := repository.NewSessionsRepository(db)
	apiKeyRepo := repository.NewAPIKeysRepository(db)

	defRegistry, err := tracker.NewRegistry("./definitions", config.RegistryDir)
	if err != nil {
		slog.Error("failed to load registry", "error", err)
		return
	}

	settingService := service.NewSettingService(settingsRepo)

	webhooks, err := settingService.GetCategory(ctx, domain.WebhookCategory)
	if err != nil {
		slog.Error("error when getting webhooks", "error", err)
		return
	}
	var webhookUrls []string
	for _, w := range webhooks {
		webhookUrls = append(webhookUrls, w.Value)
	}

	notifier, err := notification.NewNotifier(webhookUrls...)
	if err != nil {
		slog.Warn("failed to start notification client, starting with no webhooks")
		notifier, err = notification.NewNotifier()
		if err != nil {
			slog.Error("failed to start with no webhooks")
			panic(err)
		}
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

	auth, err := service.NewAuthService(userRepo, sessionRepo, apiKeyRepo, transactor, 12)
	if err != nil {
		slog.Error("failed to start auth service", "error", err)
		return
	}
	notificationBroker := service.NewNotificationBroker()
	jobsService := service.NewJobsService(jobsRepo, config.MinimumSyncFrequency)
	quiService := service.NewQuiService(quiRepo, quiClient)
	notifService := service.NewNotificationService(notificationRepo, notifier, notificationBroker)
	customMetricService := service.NewCustomMetricService(customRepo)
	trackerService := service.NewTrackerService(trackerRepo, credRepo, defRegistry, jobsService, sourcesRepo)
	sourcesService := service.NewSourcesService(sourcesRepo, dataPointRepo, settingService, jobsService, trackerService, config.MinimumSyncFrequency)
	groupService := service.NewGroupService(groupsRepo)
	clientFactory := service.NewClientFactory(defRegistry, time.Second*5, quiService)
	credsService := service.NewCredentialService(credRepo, trackerService, clientFactory)
	progressionService := service.NewProgressionService(trackerService, dataPointRepo, customMetricService)
	definitionsService := service.NewDefinitionService(defRegistry)
	userscriptService := service.NewUserscriptService(userscriptStorage, auth, definitionsService, config.BaseURL)
	iconsService := service.NewIconsService(iconStorage, definitionsService)
	actionService := service.NewTrackerActionService(trackerService, credRepo, clientFactory, defRegistry)
	prowlarrService := service.NewProwlarrService(prowlarrRepo, prowlarrClient)
	actionDispatcher := service.NewActionDispatcher(prowlarrService, actionService, notifService)
	automationService := service.NewAutomationService(automationRepo, actionDispatcher, jobsService, transactor)
	actionDispatcher.Register(automationService)
	evaluator := service.NewEvaluatorService(automationService, actionDispatcher, dataPointRepo)
	dataPointService := service.NewDataPointService(dataPointRepo, trackerService, evaluator, customMetricService, settingService, sourcesService, transactor)
	targetService := service.NewTargetService(targetRepo, progressionService, trackerService, notifService)
	ingestionService := service.NewIngestionService(trackerService, dataPointService, evaluator, groupService, customMetricService, targetService, notifService, sourcesRepo, transactor)
	syncService := service.NewSyncService(trackerService, dataPointService, clientFactory, ingestionService, sourcesRepo, credsService)

	pathwaysService, err := service.NewPathwayService(defRegistry, progressionService)
	if err != nil {
		slog.Error("failed to start pathways service", "error", err)
		return
	}

	if len(os.Args) > 1 {
		if os.Args[1] != "reset-password" {
			slog.Error("known command", "command", os.Args[1])
			return
		}
		if len(os.Args) != 3 {
			slog.Error("reset-password must be formatted as: reset-password <username>")
			return
		}
		username := os.Args[2]
		resetPassword(ctx, auth, username)
		return
	}

	distFS := web.DistFS()

	settingHandler := handler.NewSettingHandler(settingService, notifier)
	trackerHandler := handler.NewTrackerHandler(trackerService, dataPointService)
	dataHandler := handler.NewDataHandler(dataPointService, trackerService, ingestionService)
	credsHandler := handler.NewCredentialHandler(credsService, trackerService)
	definitionHandler := handler.NewDefinitionsHandler(definitionsService)
	iconsHandler := handler.NewIconsHandler(iconsService)
	actionHandler := handler.NewActionHandler(actionService, actionDispatcher)
	prowlarrHandler := handler.NewProwlarrHandler(prowlarrService, trackerService, settingService)
	automationHandler := handler.NewAutomationHandler(automationService, trackerService, actionDispatcher)
	jobsHandler := handler.NewJobsHandler(jobsService)
	userscriptHandler := handler.NewUserscriptsHandler(userscriptService)
	quiHandler := handler.NewQuiHandler(quiService, trackerService, settingService)
	systemHandler := handler.NewSystemHandler()
	groupHandler := handler.NewGroupsHandler(groupsRepo, trackerService, progressionService)
	targetHandler := handler.NewTargetsHandler(targetRepo, targetService, trackerService)
	notificationHandler := handler.NewNotificationsHandler(notificationRepo, notificationBroker)
	sourceHandler := handler.NewSourcesHandler(sourcesService, trackerService, syncService)
	pathwaysHandler := handler.NewPathwaysHandler(pathwaysService)
	authHandler := handler.NewAuthHandler(auth, config.AllowInsecureCookies)

	trackers, err := trackerService.ListTrackers(ctx)
	if err != nil {
		slog.Error("failed to list trackers", "error", err)
		return
	}
	allSources, err := sourcesService.ListTrackersSources(ctx)
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		slog.Error("failed to get initial trackers", "error", err)
		return
	}
	for _, t := range trackers {
		if !t.IsActive {
			delete(allSources, t.ID)
		}
	}
	jobsService.SetupSyncJobs(ctx, allSources)

	schedulerService := service.NewSchedulerService(jobsService, syncService, evaluator, targetService, automationService)
	go schedulerService.Start(ctx)
	slog.Info("scheduler started")

	router := handler.NewRouter(auth,
		distFS,
		trackerHandler,
		credsHandler,
		dataHandler,
		definitionHandler,
		iconsHandler,
		actionHandler,
		prowlarrHandler,
		automationHandler,
		jobsHandler,
		userscriptHandler,
		settingHandler,
		quiHandler,
		systemHandler,
		groupHandler,
		targetHandler,
		notificationHandler,
		sourceHandler,
		pathwaysHandler,
		authHandler,
	)

	cop := http.NewCrossOriginProtection()

	port := ":8080"
	server := http.Server{
		Addr:         port,
		Handler:      cop.Handler((router)),
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 10 * time.Second,
		IdleTimeout:  120 * time.Second,
	}

	go func() {
		log.Printf("Server listening on %s", port)
		if err := server.ListenAndServe(); err == nil && errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("HTTP Server failure: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("Shut down signal received")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Fatalf("HTTP server forced to shutdown: %v", err)
	}

	log.Println("Application exited cleanly")
}

func resetPassword(ctx context.Context, auth *service.AuthService, username string) {
	user, err := auth.GetUser(ctx)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			slog.Error("unknown user", "username", username)
			return
		}
		slog.Error("failed to get user", "username", username, "error", err)
		return
	}
	if user.Username != username {
		slog.Error("incorrect username", "username", username)
		return
	}
	newPassword := rand.Text()
	err = auth.SetPassword(ctx, user.ID, username, newPassword)
	if err != nil {
		slog.Error("failed to set new password", "error", err)
		return
	}
	slog.Info("password updated", "new_password", newPassword)
}
