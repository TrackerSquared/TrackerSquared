package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"strings"
	"time"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

var (
	allFields = `tracker_slug, timestamp, upload, download, bonus_points, seeding, seedsize, uploads, snatched, tokens, required_ratio, average_seedtime, source`
)

type rowScanner interface {
	Scan(dest ...any) error
}

func scanRow(row rowScanner, dp *domain.DataPoint) error {
	return row.Scan(
		&dp.TrackerSlug,
		&dp.Timestamp,
		&dp.Upload,
		&dp.Download,
		&dp.BonusPoints,
		&dp.Seeding,
		&dp.Seedsize,
		&dp.Uploads,
		&dp.Snatched,
		&dp.Tokens,
		&dp.RequiredRatio,
		&dp.AvgSeedtime,
		&dp.DataSource,
	)
}

func getWhere(filter domain.DataPointFilter) (string, []any, error) {
	if err := domain.CheckFieldValid(filter.ContainsField); err != nil {
		return "", nil, err
	}
	if err := domain.CheckFieldValid(filter.MissingField); err != nil {
		return "", nil, err
	}
	conditions := []string{}
	args := []any{}
	if filter.TrackerSlug != nil {
		conditions = append(conditions, "tracker_slug = ?")
		args = append(args, filter.TrackerSlug)
	}

	if !filter.From.IsZero() {
		conditions = append(conditions, "timestamp >= ?")
		args = append(args, filter.From.UTC().Format(time.DateTime))
	}

	if !filter.To.IsZero() {
		conditions = append(conditions, "timestamp <= ?")
		args = append(args, filter.To.UTC().Format(time.DateTime))
	}

	if filter.DataSource != "" {
		conditions = append(conditions, "source = ?")
		args = append(args, filter.DataSource)
	}

	for _, field := range filter.ContainsField {
		conditions = append(conditions, fmt.Sprintf("%s IS NOT NULL", field))
	}
	for _, field := range filter.MissingField {
		conditions = append(conditions, fmt.Sprintf("%s IS NULL", field))
	}
	var where string
	if len(conditions) > 0 {
		where = "WHERE "
		where += strings.Join(conditions, " AND ")
	}
	return where, args, nil
}

type DataPointRepository struct {
	db         DBTX
	transactor domain.Transactor
}

func NewDataPointRepository(
	db *sql.DB,
	transactor domain.Transactor,
) *DataPointRepository {
	return &DataPointRepository{db: db, transactor: transactor}
}

func (r *DataPointRepository) GetByPK(ctx context.Context, trackerSlug string, timestamp time.Time, source domain.DataSource) (*domain.DataPoint, error) {
	query := fmt.Sprintf(`
	SELECT %v
	FROM data_points
	WHERE tracker_slug = ? AND timestamp = ? AND source = ?
	`, allFields)

	dataPoint := &domain.DataPoint{}
	db := conn(ctx, r.db)
	err := scanRow(db.QueryRowContext(ctx, query, trackerSlug, timestamp.UTC().Format(time.DateTime), source), dataPoint)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	return dataPoint, nil
}

func (r *DataPointRepository) getRawQuery(filter domain.DataPointFilter) (string, []any, error) {
	query := fmt.Sprintf(`
	SELECT %v
	FROM data_points
	`, allFields)
	conditions, args, err := getWhere(filter)
	if err != nil {
		return "", nil, err
	}
	query += conditions

	query = query + " ORDER BY timestamp " + filter.Order

	if filter.Limit > 0 {
		query = query + " LIMIT ?"
		args = append(args, filter.Limit)
	}

	if filter.Offset > 0 {
		if filter.Limit > 0 {
			query = query + " OFFSET ?"
			args = append(args, filter.Offset)
		} else {
			return "", nil, domain.ErrBadRequest
		}
	}

	return query, args, nil
}

func (r *DataPointRepository) getDownsampledQuery(filter domain.DataPointFilter) (string, []any, error) {
	partitionBy := "tracker_slug"
	switch filter.Resolution {
	case "1h":
		partitionBy += ", (unixepoch(timestamp) / 3600)"
	case "6h":
		partitionBy += ", (unixepoch(timestamp) / 21600)"
	case "1d":
		partitionBy += ", strftime('%Y-%m-%d', timestamp)"
	case "1w":
		partitionBy += ", strftime('%Y-%W', timestamp)"
	case "1m":
		partitionBy += ", strftime('%Y-%m', timestamp)"
	}
	innerQuery := fmt.Sprintf(`
		SELECT 
			tracker_slug,
			timestamp,
		FIRST_VALUE(upload) OVER (
			PARTITION BY %[1]s
			ORDER BY (upload IS NULL), timestamp DESC
		) AS upload,
		FIRST_VALUE(download) OVER (
			PARTITION BY %[1]s
			ORDER BY (download IS NULL), timestamp DESC
		) AS download,
		FIRST_VALUE(bonus_points) OVER (
			PARTITION BY %[1]s
			ORDER BY (bonus_points IS NULL), timestamp DESC
		) AS bonus_points,
		FIRST_VALUE(seeding) OVER (
			PARTITION BY %[1]s
			ORDER BY (seeding IS NULL), timestamp DESC
		) AS seeding,
		FIRST_VALUE(seedsize) OVER (
			PARTITION BY %[1]s
			ORDER BY (seedsize IS NULL), timestamp DESC
		) AS seedsize,
		FIRST_VALUE(uploads) OVER (
			PARTITION BY %[1]s
			ORDER BY (uploads IS NULL), timestamp DESC
		) AS uploads,
		FIRST_VALUE(snatched) OVER (
			PARTITION BY %[1]s
			ORDER BY (snatched IS NULL), timestamp DESC
		) AS snatched,
		FIRST_VALUE(tokens) OVER (
			PARTITION BY %[1]s
			ORDER BY (tokens IS NULL), timestamp DESC
		) AS tokens,
		FIRST_VALUE(required_ratio) OVER (
			PARTITION BY %[1]s
			ORDER BY (required_ratio IS NULL), timestamp DESC
		) AS required_ratio,
		FIRST_VALUE(average_seedtime) OVER (
			PARTITION BY %[1]s
			ORDER BY (average_seedtime IS NULL), timestamp DESC
		) AS average_seedtime,
		'aggregated' AS source,
		ROW_NUMBER() OVER (
			PARTITION BY %[1]s
			ORDER BY timestamp DESC
		) AS rn
	FROM data_points
	`, partitionBy)

	conditions, args, err := getWhere(filter)
	if err != nil {
		return "", nil, err
	}
	innerQuery += conditions

	query := fmt.Sprintf(`WITH ranked_points AS (
		%s
	)
	SELECT %v
	FROM ranked_points
	WHERE rn = 1
	ORDER BY timestamp %s
	`, innerQuery, allFields, filter.Order)

	if filter.Limit > 0 {
		query = query + " LIMIT ?"
		args = append(args, filter.Limit)
	}

	if filter.Offset > 0 {
		if filter.Limit > 0 {
			query = query + " OFFSET ?"
			args = append(args, filter.Offset)
		} else {
			return "", nil, domain.ErrBadRequest
		}
	}

	return query, args, nil
}

func (r *DataPointRepository) List(ctx context.Context, filter domain.DataPointFilter) ([]*domain.DataPoint, error) {
	var query string
	var args []any
	var err error
	if filter.Resolution == "raw" {
		query, args, err = r.getRawQuery(filter)
	} else {
		query, args, err = r.getDownsampledQuery(filter)
	}
	if err != nil {
		return nil, err
	}
	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		slog.Error("failed to query db", "error", err, "args", args)
		return nil, err
	}
	defer rows.Close()

	dataPoints := []*domain.DataPoint{}
	for rows.Next() {
		dataPoint := &domain.DataPoint{}
		err := scanRow(rows, dataPoint)
		if err != nil {
			return nil, err
		}
		dataPoints = append(dataPoints, dataPoint)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return dataPoints, nil
}

func (r *DataPointRepository) GetBackfilledDataPoint(ctx context.Context, trackerSlug string, filter domain.DataPointFilter) (*domain.DataPoint, error) {
	var timestampComp string
	switch filter.Order {
	case "ASC":
		timestampComp = ">"
	case "DESC":
		timestampComp = "<"
	default:
		return nil, fmt.Errorf("bad order query value '%s': %w", filter.Order, domain.ErrBadRequest)
	}

	args := []any{sql.Named("slug", trackerSlug)}
	queryAddition := ""
	toCheck := ""

	if !filter.From.IsZero() {
		queryAddition = queryAddition + " AND x.timestamp >= :from"
		args = append(args, sql.Named("from", filter.From.UTC().Format(time.DateTime)))
	}

	if !filter.To.IsZero() {
		queryAddition = queryAddition + " AND x.timestamp <= :to"
		toCheck = " AND d.timestamp <= :to"
		args = append(args, sql.Named("to", filter.To.UTC().Format(time.DateTime)))
	}

	if filter.DataSource != "" {
		return nil, fmt.Errorf("data source not accepted as filter on backfilled datapoints: %w", domain.ErrBadRequest)
	}

	queryAddition = queryAddition + " ORDER BY x.timestamp " + filter.Order

	queryAddition += " LIMIT 1"

	innerQuery := func(field string) string {
		return fmt.Sprintf(`
		(SELECT d.%[1]s FROM data_points d
		WHERE d.tracker_slug = x.tracker_slug
			AND d.timestamp %[2]s= x.timestamp
			AND d.%[1]s IS NOT NULL
			%[3]s
		ORDER BY d.timestamp %[4]s LIMIT 1) as %[1]s,`, field, timestampComp, toCheck, filter.Order)
	}
	query := `
	SELECT 
		x.tracker_slug, 
		x.timestamp,` +
		innerQuery("upload") +
		innerQuery("download") +
		innerQuery("bonus_points") +
		innerQuery("seeding") +
		innerQuery("seedsize") +
		innerQuery("uploads") +
		innerQuery("snatched") +
		innerQuery("tokens") +
		innerQuery("required_ratio") +
		innerQuery("average_seedtime") +
		` 'aggregated' AS source
    FROM data_points x
	WHERE x.tracker_slug = :slug
	`
	query += queryAddition

	dataPoint := &domain.DataPoint{}
	db := conn(ctx, r.db)
	row := db.QueryRowContext(ctx, query, args...)
	err := scanRow(row, dataPoint)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	return dataPoint, nil
}

func (r *DataPointRepository) Create(ctx context.Context, dataPoint *domain.DataPoint) error {
	query := fmt.Sprintf(`
	INSERT INTO data_points(%v)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, allFields)
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		dataPoint.TrackerSlug,
		dataPoint.Timestamp.UTC().Format(time.DateTime),
		dataPoint.Upload,
		dataPoint.Download,
		dataPoint.BonusPoints,
		dataPoint.Seeding,
		dataPoint.Seedsize,
		dataPoint.Uploads,
		dataPoint.Snatched,
		dataPoint.Tokens,
		dataPoint.RequiredRatio,
		dataPoint.AvgSeedtime,
		dataPoint.DataSource,
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				slog.Warn("datapoint already exists at timestamp with that source", "error", domain.ErrConflict, "sqlite_error", err)
				return domain.ErrConflict
			}
		}
		return fmt.Errorf("failed to save item for tracker %v: %w", dataPoint.TrackerSlug, err)
	}

	_, err = result.LastInsertId()
	if err != nil {
		return err
	}

	return nil
}

func (r *DataPointRepository) Delete(ctx context.Context, trackerSlug string, timestamp time.Time, source domain.DataSource) error {
	query := `DELETE FROM data_points WHERE tracker_slug = ? AND timestamp = ? AND source = ?`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		trackerSlug,
		timestamp.UTC().Format(time.DateTime),
		source,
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

func (r *DataPointRepository) Update(ctx context.Context, dp *domain.DataPoint) error {
	query := `
	UPDATE data_points
	SET upload = ?, download = ?, bonus_points = ?, seeding = ?, seedsize = ?, uploads = ?, snatched = ?, tokens = ?, required_ratio = ?, average_seedtime = ?
	WHERE tracker_slug = ? AND timestamp = ? AND source = ?
	`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		dp.Upload,
		dp.Download,
		dp.BonusPoints,
		dp.Seeding,
		dp.Seedsize,
		dp.Uploads,
		dp.Snatched,
		dp.Tokens,
		dp.RequiredRatio,
		dp.AvgSeedtime,
		dp.TrackerSlug,
		dp.Timestamp.UTC().Format(time.DateTime),
		dp.DataSource,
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

func (r *DataPointRepository) Count(ctx context.Context, filter domain.DataPointFilter) (int, error) {
	var innerQuery string
	var args []any
	var err error
	if filter.Resolution == "raw" {
		innerQuery, args, err = r.getRawQuery(filter)
	} else {
		innerQuery, args, err = r.getDownsampledQuery(filter)
	}
	if err != nil {
		return 0, err
	}
	query := fmt.Sprintf(`
	SELECT COUNT(*)
	FROM (%s)
	`, innerQuery)

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		slog.Error("failed to query datapoints db", "query", query, "args", args, "error", err)
		return 0, err
	}
	defer rows.Close()

	var count int
	for rows.Next() {
		if err := rows.Scan(&count); err != nil {
			return 0, err
		}
	}
	return count, nil
}

func (r *DataPointRepository) GetTrackerLastSync(ctx context.Context, trackerSlug string) (map[domain.DataSource]time.Time, error) {
	query := `
	SELECT source, MAX(timestamp)
	FROM data_points
	WHERE tracker_slug = ?
	GROUP BY source
	`

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query, trackerSlug)
	if err != nil {
		slog.Error("failed to query datapoints db", "query", query, "tracker_slug", trackerSlug, "error", err)
		return nil, err
	}
	defer rows.Close()

	channels := map[domain.DataSource]time.Time{}
	for rows.Next() {
		var channel domain.DataSource
		var timestampStr string
		err := rows.Scan(
			&channel,
			&timestampStr,
		)
		if err != nil {
			return nil, err
		}
		timestamp, err := time.Parse(time.DateTime, timestampStr)
		if err != nil {
			return nil, err
		}
		channels[channel] = timestamp
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return channels, nil
}

func (r *DataPointRepository) GetTrackersLastSync(ctx context.Context) (map[string]map[domain.DataSource]time.Time, error) {
	query := `
	SELECT tracker_slug, source, MAX(timestamp)
	FROM data_points
	GROUP BY tracker_slug, source
	`

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		slog.Error("failed to query datapoints db", "query", query, "error", err)
		return nil, err
	}
	defer rows.Close()

	allSources := make(map[string]map[domain.DataSource]time.Time)
	for rows.Next() {
		var trackerSlug string
		var source domain.DataSource
		var timestampStr string
		err := rows.Scan(
			&trackerSlug,
			&source,
			&timestampStr,
		)
		if err != nil {
			return nil, err
		}
		timestamp, err := time.Parse(time.DateTime, timestampStr)
		if err != nil {
			return nil, err
		}
		trackerSources, isOk := allSources[trackerSlug]
		if !isOk {
			trackerSources = make(map[domain.DataSource]time.Time)
			allSources[trackerSlug] = trackerSources
		}
		trackerSources[source] = timestamp
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return allSources, nil
}

func (r *DataPointRepository) BulkClearFields(ctx context.Context, points []domain.DataPoint, fields []string) (int, error) {
	err := r.transactor.WithinTx(ctx, func(ctx context.Context) error {
		if err := domain.CheckFieldValid(fields); err != nil {
			return err
		}

		db := conn(ctx, r.db)
		fieldsSet := make([]string, len(fields))
		for i := range fields {
			fieldsSet[i] = fields[i] + " = NULL"
		}

		seenDataPoints := make(map[string]bool, len(points))

		query := fmt.Sprintf(`
	UPDATE data_points
	SET %s
	WHERE tracker_slug = ? AND timestamp = ? AND source = ?
	`, strings.Join(fieldsSet, ", "))
		for _, p := range points {
			uniqueStr := p.ToUniqueStr()
			if seenDataPoints[uniqueStr] {
				return domain.NewDataPointError(p, domain.ErrBadRequest)
			}
			result, err := db.ExecContext(ctx, query,
				p.TrackerSlug,
				p.Timestamp.UTC().Format(time.DateTime),
				p.DataSource,
			)
			if err != nil {
				return err
			}
			res, err := result.RowsAffected()
			if err != nil {
				return err
			}
			if res != 1 {
				return domain.NewDataPointError(p, domain.ErrNotFound)
			}
			seenDataPoints[uniqueStr] = true
		}

		emptyFields := []string{}
		for k := range domain.DataFields {
			emptyFields = append(emptyFields, k+" IS NULL")
		}

		query = fmt.Sprintf(`
	DELETE FROM data_points
	WHERE tracker_slug = ? AND timestamp = ? AND source = ? AND %s
	`, strings.Join(emptyFields, " AND "))

		for _, p := range points {
			_, err := db.ExecContext(ctx, query,
				p.TrackerSlug,
				p.Timestamp.UTC().Format(time.DateTime),
				p.DataSource,
			)
			if err != nil {
				return err
			}
		}

		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(points), nil
}

func (r *DataPointRepository) BulkSetSource(ctx context.Context, points []domain.DataPoint, source domain.DataSource) (int, error) {
	err := r.transactor.WithinTx(ctx, func(ctx context.Context) error {
		seenDataPoints := make(map[string]bool, len(points))

		db := conn(ctx, r.db)
		query := `
			UPDATE data_points
			SET source = ?
			WHERE tracker_slug = ? AND timestamp = ? AND source = ?
		`
		for _, p := range points {
			uniqueStr := p.ToUniqueStr()
			if seenDataPoints[uniqueStr] {
				return domain.NewDataPointError(p, domain.ErrBadRequest)
			}
			result, err := db.ExecContext(ctx, query,
				source,
				p.TrackerSlug,
				p.Timestamp.UTC().Format(time.DateTime),
				p.DataSource,
			)
			if err != nil {
				if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
					if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
						slog.Warn("datapoint already exists at timestamp with that source", "error", domain.ErrConflict, "sqlite_error", err)
						return domain.NewDataPointError(p, domain.ErrConflict)
					}
				}
				return err
			}
			res, err := result.RowsAffected()
			if err != nil {
				return err
			}
			if res != 1 {
				return domain.NewDataPointError(p, domain.ErrNotFound)
			}
			seenDataPoints[uniqueStr] = true
		}

		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(points), nil
}

func (r *DataPointRepository) BulkDelete(ctx context.Context, points []domain.DataPoint) (int, error) {
	err := r.transactor.WithinTx(ctx, func(ctx context.Context) error {
		seenDataPoints := make(map[string]bool, len(points))

		db := conn(ctx, r.db)
		query := `
			DELETE FROM data_points
			WHERE tracker_slug = ? AND timestamp = ? AND source = ?
		`
		for _, p := range points {
			uniqueStr := p.ToUniqueStr()
			if seenDataPoints[uniqueStr] {
				return domain.NewDataPointError(p, domain.ErrBadRequest)
			}
			result, err := db.ExecContext(ctx, query,
				p.TrackerSlug,
				p.Timestamp.UTC().Format(time.DateTime),
				p.DataSource,
			)
			if err != nil {
				return err
			}
			res, err := result.RowsAffected()
			if err != nil {
				return err
			}
			if res != 1 {
				return domain.NewDataPointError(p, domain.ErrNotFound)
			}
			seenDataPoints[uniqueStr] = true
		}
		return nil
	})

	if err != nil {
		return 0, err
	}
	return len(points), nil
}
