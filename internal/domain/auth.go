package domain

import (
	"context"
	"time"
)

type UsersRepository interface {
	Create(ctx context.Context, username string, passHash string) (int64, error)
	Update(ctx context.Context, id int64, username string, passHash string) error
	Get(ctx context.Context) (User, error)
	GetPasswordHash(ctx context.Context, username string) (int64, []byte, error)
}

type SessionsRepository interface {
	Create(ctx context.Context, session Session) error
	RefreshToken(ctx context.Context, hash string, expiryTime time.Time) error
	Get(ctx context.Context, hash string) (Session, error)
	Delete(ctx context.Context, hash string) error
	DeleteForUser(ctx context.Context, userID int64) error
	DeleteExpired(ctx context.Context) error
}

type User struct {
	ID        int64     `json:"id"`
	Username  string    `json:"username"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type UserWithPassword struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type Session struct {
	TokenHash string
	UserID    int64
	ExpiresAt time.Time
	CreatedAt time.Time
}
