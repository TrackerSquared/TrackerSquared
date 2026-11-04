package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"strconv"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type AutomationsRepository struct {
	db         *sql.DB
	transactor domain.Transactor
}

func NewAutomationsRepository(
	db *sql.DB,
	transactor domain.Transactor,
) *AutomationsRepository {
	return &AutomationsRepository{
		db:         db,
		transactor: transactor,
	}
}

func (r *AutomationsRepository) GetByTrackerID(ctx context.Context, trackerID int64) ([]*domain.Automation, error) {
	query := `
		SELECT id, name, enabled, cooldown_seconds, triggers, actions
		FROM automations
		WHERE id IN (SELECT automation_id FROM automations_trackers WHERE tracker_id = ?)
	`

	rows, err := r.db.QueryContext(ctx, query, trackerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	automationsMap := make(map[int64]*domain.Automation)
	automations := []*domain.Automation{}
	for rows.Next() {
		automation := &domain.Automation{}
		var trigger domain.Trigger
		err = rows.Scan(
			&automation.ID,
			&automation.Name,
			&automation.IsEnabled,
			&automation.CooldownSeconds,
			&trigger,
			&automation.Actions,
		)
		if err != nil {
			return nil, err
		}
		automation.Trigger, err = trigger.ToNode()
		if err != nil {
			return nil, err
		}
		automations = append(automations, automation)
		automationsMap[automation.ID] = automation
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}

	query = `
		SELECT tracker_id, automation_id, last_triggered
		FROM automations_trackers
		WHERE tracker_id = ?
	`

	rows, err = r.db.QueryContext(ctx, query, trackerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		ta := domain.TrackerAutomations{}
		if err := rows.Scan(&ta.TrackerID, &ta.AutomationID, &ta.LastTriggered); err != nil {
			return nil, err
		}
		if a, ok := automationsMap[ta.AutomationID]; ok {
			a.Trackers = append(a.Trackers, ta)
		}
	}

	return automations, nil
}

func (r *AutomationsRepository) GetByAutomationID(ctx context.Context, automationID int64) (*domain.Automation, error) {
	query := `
		SELECT id, name, enabled, cooldown_seconds, triggers, actions
		FROM automations
		WHERE id = ?
	`

	automation := &domain.Automation{}
	var trigger domain.Trigger
	err := r.db.QueryRowContext(ctx, query, automationID).Scan(
		&automation.ID,
		&automation.Name,
		&automation.IsEnabled,
		&automation.CooldownSeconds,
		&trigger,
		&automation.Actions,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrAutomationNotFound
		}
		return nil, err
	}

	automation.Trigger, err = trigger.ToNode()
	if err != nil {
		return nil, err
	}

	query = `
		SELECT tracker_id, automation_id, last_triggered
		FROM automations_trackers
		WHERE automation_id = ?
	`

	rows, err := r.db.QueryContext(ctx, query, automationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	if err = rows.Err(); err != nil {
		return nil, err
	}

	automation.Trackers = []domain.TrackerAutomations{}
	for rows.Next() {
		ta := domain.TrackerAutomations{}
		if err := rows.Scan(&ta.TrackerID, &ta.AutomationID, &ta.LastTriggered); err != nil {
			return nil, err
		}
		automation.Trackers = append(automation.Trackers, ta)
	}

	return automation, nil
}

func (r *AutomationsRepository) Get(ctx context.Context) ([]*domain.Automation, error) {
	query := `
		SELECT id, name, enabled, cooldown_seconds, triggers, actions
		FROM automations
	`

	rows, err := r.db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	automationsMap := make(map[int64]*domain.Automation)
	automations := []*domain.Automation{}
	for rows.Next() {
		automation := &domain.Automation{}
		var trigger domain.Trigger
		err = rows.Scan(
			&automation.ID,
			&automation.Name,
			&automation.IsEnabled,
			&automation.CooldownSeconds,
			&trigger,
			&automation.Actions,
		)
		if err != nil {
			return nil, err
		}
		automation.Trigger, err = trigger.ToNode()
		if err != nil {
			return nil, err
		}
		automationsMap[automation.ID] = automation
		automations = append(automations, automation)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}

	query = `
		SELECT automation_id, tracker_id, last_triggered
		FROM automations_trackers
	`

	rows, err = r.db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		ta := domain.TrackerAutomations{}
		if err := rows.Scan(&ta.AutomationID, &ta.TrackerID, &ta.LastTriggered); err != nil {
			return nil, err
		}
		if a, ok := automationsMap[ta.AutomationID]; ok {
			a.Trackers = append(a.Trackers, ta)
		}
	}

	return automations, nil
}

func (r *AutomationsRepository) Create(ctx context.Context, automation *domain.Automation) error {
	query := `
	INSERT INTO automations(name, enabled, cooldown_seconds, triggers, actions)
	VALUES (?, ?, ?, ?, ?)
	`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		automation.Name,
		automation.IsEnabled,
		automation.CooldownSeconds,
		automation.Trigger.ToTrigger(),
		automation.Actions,
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				slog.Error("primary key conflict when creating automation", "error", domain.ErrConflict, "sqlite_error", err)
				return fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		slog.Error("error when creating automation", "sqlite_error", err)
		return fmt.Errorf("failed to save item %v: %w", automation, err)
	}

	automationID, err := result.LastInsertId()
	if err != nil {
		return err
	}
	automation.ID = automationID

	return nil
}

func (r *AutomationsRepository) Update(ctx context.Context, automation *domain.Automation) error {
	query := `
	UPDATE automations 
	set name = ?, enabled = ?, cooldown_seconds = ?, triggers = ?, actions = ?
	WHERE id = ?
	`

	result, err := r.db.ExecContext(ctx, query,
		automation.Name,
		automation.IsEnabled,
		automation.CooldownSeconds,
		automation.Trigger.ToTrigger(),
		automation.Actions,
		automation.ID,
	)
	if err != nil {
		return err
	}

	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return err
	}

	if rowsAffected == 0 {
		return domain.ErrNotFound
	}

	return nil
}

func (r *AutomationsRepository) Delete(ctx context.Context, automationID int64) error {
	query := `DELETE FROM automations WHERE id = ?`

	result, err := r.db.ExecContext(ctx, query, automationID)
	if err != nil {
		return err
	}

	c, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if c == 0 {
		return domain.ErrAutomationNotFound
	}

	return nil
}

func (r *AutomationsRepository) LinkTrackerToAutomation(ctx context.Context, automationID int64, trackerIDs []int64) error {
	query := `
	INSERT OR IGNORE INTO automations_trackers(tracker_id, automation_id, last_triggered)
	VALUES (?, ?, ?)
	`

	err := r.transactor.WithinTx(ctx, func(ctx context.Context) error {
		db := conn(ctx, r.db)
		for _, tID := range trackerIDs {
			_, err := db.ExecContext(ctx, query,
				tID,
				automationID,
				time.Time{}.Format(time.DateTime),
			)
			if err != nil {
				if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
					if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
						slog.Error("primary key conflict when creating automation", "error", domain.ErrConflict, "sqlite_error", err)
						return fmt.Errorf("%w: %w", domain.ErrConflict, err)
					}
					if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_FOREIGNKEY {
						return fmt.Errorf("foreign key error: %w", domain.ErrNotFound)
					}
				}
				slog.Error("error when creating automation", "sqlite_error", err)
				return fmt.Errorf("failed to save item %v, %v: %w", tID, automationID, err)
			}
		}
		return nil
	})

	return err
}

func (r *AutomationsRepository) UpdateTrackerLastTriggered(ctx context.Context, automationID int64, trackerID int64, lastTriggered time.Time) error {
	query := `
	UPDATE automations_trackers SET last_triggered = ? WHERE automation_id = ? AND tracker_id = ?
	`

	_, err := r.db.ExecContext(ctx, query,
		lastTriggered.Format(time.DateTime),
		automationID,
		trackerID,
	)
	if err != nil {
		return err
	}
	return nil
}

func (r *AutomationsRepository) UnlinkTrackerAndAutomation(ctx context.Context, automationID int64, trackerID int64) error {
	query := `DELETE FROM automations_trackers WHERE tracker_id = ? AND automation_id = ?`

	_, err := r.db.ExecContext(ctx, query, trackerID, automationID)
	if err != nil {
		return err
	}

	return nil
}

func (r *AutomationsRepository) UpdateAutomationLinks(ctx context.Context, automationID int64, trackerIDs []int64) error {
	trackerIDsStr := make([]string, len(trackerIDs))
	for i := range trackerIDs {
		trackerIDsStr[i] = strconv.FormatInt(trackerIDs[i], 10)
	}
	tIDsQuery := strings.Join(trackerIDsStr, ", ")
	err := r.transactor.WithinTx(ctx, func(ctx context.Context) error {

		query := fmt.Sprintf(`
		DELETE FROM automations_trackers WHERE automation_id = ? AND tracker_id NOT IN (%s)
	`, tIDsQuery)

		db := conn(ctx, r.db)
		_, err := db.ExecContext(ctx, query,
			automationID,
		)
		if err != nil {
			return err
		}

		err = r.LinkTrackerToAutomation(ctx, automationID, trackerIDs)
		if err != nil && !errors.Is(err, domain.ErrConflict) {
			return err
		}

		return nil
	})
	if err != nil {
		return err
	}
	return nil
}
