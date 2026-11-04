package repository

import (
	"context"
	"database/sql"
)

type txKey struct{}

type Transactor struct {
	db *sql.DB
}

func NewTransactor(db *sql.DB) *Transactor {
	return &Transactor{db: db}
}

func (t *Transactor) WithinTx(ctx context.Context, fn func(ctx context.Context) error) error {
	_, isOk := ctx.Value(txKey{}).(*sql.Tx)
	if isOk {
		return fn(ctx)
	}
	tx, err := t.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	ctxWithDB := context.WithValue(ctx, txKey{}, tx)

	if err := fn(ctxWithDB); err != nil {
		return err
	}
	return tx.Commit()
}

func conn(ctx context.Context, db DBTX) DBTX {
	tx, isOk := ctx.Value(txKey{}).(DBTX)
	if !isOk {
		return db
	}
	return tx
}
