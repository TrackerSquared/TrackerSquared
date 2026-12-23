package service

import (
	"context"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"slices"
	"time"
)

type IngestionService struct {
	trackerService   *TrackerService
	dataPointservice *DataPointService
	evaluatorService *EvaluatorService
	groupService     *GroupService
	eventService     *TrackerEventService
	customService    *CustomMetricService
	targetService    *TargetService
	notifier         domain.Notifier
	sourcesRepo      domain.SourcesRepository
	sourcesService   *SourcesService
	recentIDs        *RecentIDs
	transactor       domain.Transactor
	events           *EventBroker[domain.Event]
}

func NewIngestionService(
	trackerService *TrackerService,
	dataPointservice *DataPointService,
	evaluatorService *EvaluatorService,
	groupService *GroupService,
	eventService *TrackerEventService,
	customService *CustomMetricService,
	targetService *TargetService,
	notifier domain.Notifier,
	sourcesRepo domain.SourcesRepository,
	sourcesService *SourcesService,
	transactor domain.Transactor,
	events *EventBroker[domain.Event],
) *IngestionService {
	return &IngestionService{
		trackerService:   trackerService,
		dataPointservice: dataPointservice,
		evaluatorService: evaluatorService,
		groupService:     groupService,
		eventService:     eventService,
		customService:    customService,
		targetService:    targetService,
		notifier:         notifier,
		sourcesRepo:      sourcesRepo,
		sourcesService:   sourcesService,
		recentIDs:        NewRecentIDs(),
		transactor:       transactor,
		events:           events,
	}
}

func (s *IngestionService) IngestData(ctx context.Context, data *domain.TrackerData, tracker *domain.Tracker) error {
	if !tracker.IsActive {
		return domain.ErrConflict
	}
	if data.PolledAt.IsZero() {
		data.PolledAt = time.Now().UTC()
		slog.Warn("ingested data point without stamp", "tracker_slug", tracker.Slug, "source", data.DataSource)
	}

	if err := data.ValidateTrackerEvents(); err != nil {
		return err
	}

	sources, err := s.sourcesRepo.ListByTracker(ctx, tracker.Slug)
	if err != nil {
		return fmt.Errorf("list sources for %s: %w", tracker.Slug, err)
	}
	sourceIndex := slices.IndexFunc(sources, func(source *domain.Source) bool {
		return source.Source == data.DataSource
	})
	if sourceIndex == -1 {
		return domain.ErrDisabled
	}
	eventEndWindow, err := s.sourcesService.EventEndWindow(ctx, sources[sourceIndex])
	if err != nil {
		return fmt.Errorf("get event end window for %s: %w", tracker.Slug, err)
	}

	dp, err := data.ToDataPoint()
	if err != nil {
		s.notifier.DispatchNotification(ctx, s.getErrNotification(tracker, data.DataSource, "failed to format data input"))
		return err
	}
	notifications := []*domain.Notification{}
	eventChanges := []*domain.TrackerEventChange{}
	err = s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		dp.TrackerSlug = tracker.Slug
		err = s.dataPointservice.addDataPoint(ctx, dp)
		if err != nil {
			if errors.Is(err, domain.ErrConflict) && data.DataSource == domain.QuiSource {
				return domain.ErrDataPointConflict
			}
			notifications = append(notifications, s.getErrNotification(tracker, data.DataSource, "failed to add datapoint"))
			return err
		}
		for k, v := range data.CustomMetrics {
			err := s.customService.Upsert(ctx, tracker.Slug, k, v, tracker.Definition.CustomMetrics)
			if err != nil {
				return err
			}
		}
		if (tracker.JoinDate == nil || tracker.JoinDate.IsZero()) && data.JoinDate != nil && !data.JoinDate.IsZero() {
			if tracker.LastSync.Before(dp.Timestamp) {
				tracker.LastSync = dp.Timestamp
			}
			tracker.JoinDate = data.JoinDate
			err = s.trackerService.UpdateTracker(ctx, tracker)
			if err != nil {
				notifications = append(notifications, s.getErrNotification(tracker, data.DataSource, "failed to add join date"))
				return err
			}
		}
		if tracker.JoinDate != nil && data.JoinDate != nil && !tracker.JoinDate.Equal(*data.JoinDate) {
			slog.Debug("data join date", "date", data.JoinDate.Format(time.RFC3339))
			notifications = append(notifications,
				&domain.Notification{
					TrackerSlug: &tracker.Slug,
					Type:        domain.InfoNotif,
					Title:       fmt.Sprintf("Incorrect join date for %s", tracker.Name),
					Message:     fmt.Sprintf("Join date was detected as %s, saved join date is %s", data.JoinDate.Format(time.DateTime), tracker.JoinDate.Format(time.DateTime)),
					Actions: []domain.NotificationAction{
						{
							Label:  "Update Join Date",
							Style:  domain.PrimaryStyle,
							Action: domain.NewSetJoinDateFunction(tracker.Slug, *data.JoinDate),
						},
					},
					DuplicationKey: new("joindate:" + tracker.Slug + ":" + data.JoinDate.Format(time.DateTime)),
				})
		}
		if data.UserGroup != nil && *data.UserGroup != "" {
			notif, err := s.groupService.IngestGroup(ctx, *data.UserGroup, tracker, data.PolledAt)
			if err != nil {
				notifications = append(notifications, s.getErrNotification(tracker, data.DataSource, "failed to add usergroup event"))
				return err
			}
			if notif != nil {
				notifications = append(notifications, notif)
			}
		}
		for kind, observation := range data.TrackerEvents {
			change, notif, err := s.eventService.ApplyObservation(ctx, tracker, kind, observation, data.PolledAt, eventEndWindow)
			if err != nil {
				notifications = append(notifications, s.getErrNotification(tracker, data.DataSource, "failed to apply tracker event"))
				return err
			}
			if notif != nil {
				notifications = append(notifications, notif)
			}
			if change != nil {
				eventChanges = append(eventChanges, change)
			}
		}
		return nil
	})
	for _, notif := range notifications {
		s.notifier.DispatchNotification(ctx, notif)
	}
	if err != nil {
		if errors.Is(err, domain.ErrDataPointConflict) && data.DataSource == domain.QuiSource {
			slog.Debug("qui duplicate datapoint dropped", "data", data)
			return nil
		}
		return err
	}
	err = s.evaluatorService.EvaluateDataPoint(ctx, dp, tracker)
	if err != nil {
		slog.Warn("automation evaluation failed to run during ingestion", "tracker_slug", tracker.Slug, "error", err)
		s.notifier.DispatchNotification(ctx, s.getErrNotification(tracker, data.DataSource, "failed to run automation evaluation"))
	}

	_, err = s.targetService.CheckTrackerTargets(ctx, dp.TrackerSlug)
	if err != nil {
		slog.Warn("target evaluation failed to run during ingestion", "tracker_slug", tracker.Slug, "error", err)
		s.notifier.DispatchNotification(ctx, s.getErrNotification(tracker, data.DataSource, "failed to run target evaluation"))
	}

	s.events.Broadcast(domain.NewDataEvent(dp.TrackerSlug))
	extended := false
	for _, change := range eventChanges {
		if change.From == change.Event.State {
			extended = true
			continue
		}
		s.eventService.afterStateChange(ctx, &change.Event, change.From, true)
	}
	if extended {
		s.events.Broadcast(domain.NewTrackerEventEvent(dp.TrackerSlug))
	}
	return nil
}

func (s *IngestionService) IngestError(ctx context.Context, tracker *domain.Tracker, failure domain.IngestionFailure) {
	if failure.SessionID == "" || !s.recentIDs.AddAndCheck(failure.SessionID) {
		s.notifier.DispatchNotification(ctx, &domain.Notification{
			TrackerSlug: &tracker.Slug,
			Type:        domain.WarningNotif,
			Title:       fmt.Sprintf("Userscript error for %s", tracker.Name),
			Message:     fmt.Sprintf("Error during %s stage, message: %s", failure.Stage, failure.Message),
		})
	}
	slog.Warn("ingestion error",
		"failure_session_id", failure.SessionID,
		"failure_stage", failure.Stage,
		"failure_message", failure.Message)
}

func (s *IngestionService) getErrNotification(tracker *domain.Tracker, source domain.DataSource, message string) *domain.Notification {
	return &domain.Notification{
		TrackerSlug: &tracker.Slug,
		Type:        domain.WarningNotif,
		Title:       fmt.Sprintf("Ingestion pipeline failed for %s", tracker.Name),
		Message:     fmt.Sprintf("Datapoint source: %s, Datapoint message: %s", source, message),
	}
}
