package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"golang.org/x/crypto/bcrypt"
)

const sessionLength = 24 * time.Hour

type AuthService struct {
	users      domain.UsersRepository
	sessions   domain.SessionsRepository
	apiKeys    domain.APIKeyRepository
	transactor domain.Transactor
	bcryptCost int
}

func NewAuthService(
	users domain.UsersRepository,
	sessions domain.SessionsRepository,
	apiKeys domain.APIKeyRepository,
	transactor domain.Transactor,
	bcryptCost int,
) (*AuthService, error) {
	return &AuthService{
		users:      users,
		sessions:   sessions,
		apiKeys:    apiKeys,
		transactor: transactor,
		bcryptCost: bcryptCost,
	}, nil
}

func (s *AuthService) GetUser(ctx context.Context) (domain.User, error) {
	return s.users.Get(ctx)
}

func (s *AuthService) CreateUser(ctx context.Context, user domain.UserWithPassword) error {
	if user.Username == "" {
		return fmt.Errorf("username cannot be blank: %w", domain.ErrBadRequest)
	}
	hashPass, err := s.hashPassword(user.Password)
	if err != nil {
		return err
	}

	_, err = s.users.Create(ctx, user.Username, hashPass)
	if err != nil {
		return err
	}
	return nil
}

func (s *AuthService) Login(ctx context.Context, user domain.UserWithPassword) (string, error) {
	id, err := s.checkUserCredentials(ctx, user)
	if err != nil {
		return "", err
	}

	token := rand.Text()
	hash := sha256.Sum256([]byte(token))

	now := time.Now().UTC()
	expiryTime := now.Add(sessionLength)

	session := domain.Session{
		TokenHash: hex.EncodeToString(hash[:]),
		UserID:    id,
		ExpiresAt: expiryTime,
		CreatedAt: now,
	}

	err = s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		err := s.sessions.Create(ctx, session)
		if err != nil {
			return err
		}

		if err := s.sessions.DeleteExpired(ctx); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return "", err
	}

	return token, nil
}

func (s *AuthService) Logout(ctx context.Context, token string) error {
	hashBytes := sha256.Sum256([]byte(token))
	hash := hex.EncodeToString(hashBytes[:])

	err := s.sessions.Delete(ctx, hash)
	if err != nil {
		return err
	}
	return nil
}

func (s *AuthService) ChangePassword(ctx context.Context, username string, oldPassword string, newPassword string) (string, error) {
	id, err := s.checkUserCredentials(ctx, domain.UserWithPassword{Username: username, Password: oldPassword})
	if err != nil {
		return "", err
	}
	var token string
	err = s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		err := s.SetPassword(ctx, id, username, newPassword)
		if err != nil {
			return err
		}
		token, err = s.Login(ctx, domain.UserWithPassword{
			Username: username,
			Password: newPassword,
		})
		if err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	return token, nil
}

func (s *AuthService) SetPassword(ctx context.Context, id int64, username string, password string) error {
	hashPass, err := s.hashPassword(password)
	if err != nil {
		return err
	}

	err = s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		err := s.users.Update(ctx, id, username, hashPass)
		if err != nil {
			return err
		}
		err = s.sessions.DeleteForUser(ctx, id)
		if err != nil {
			return err
		}
		return nil
	})
	return err
}

func (s *AuthService) ValidateSession(ctx context.Context, token string) (int64, error) {
	hashBytes := sha256.Sum256([]byte(token))
	hash := hex.EncodeToString(hashBytes[:])

	session, err := s.sessions.Get(ctx, hash)
	if err != nil {
		return 0, err
	}

	if session.ExpiresAt.Before(time.Now()) {
		if err := s.sessions.Delete(ctx, hash); err != nil {
			return 0, err
		}
		return 0, domain.ErrSessionExpired
	}

	if session.ExpiresAt.Sub(time.Now().UTC()) < sessionLength/2 {
		err := s.sessions.RefreshToken(ctx, hash, time.Now().UTC().Add(sessionLength))
		if err != nil {
			return 0, err
		}
	}

	return session.UserID, nil
}

func (s *AuthService) checkUserCredentials(ctx context.Context, user domain.UserWithPassword) (int64, error) {
	id, hash, err := s.users.GetPasswordHash(ctx, user.Username)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			hash, err := s.hashPassword(rand.Text())
			if err != nil {
				return 0, err
			}
			bcrypt.CompareHashAndPassword([]byte(hash), []byte(user.Password))
			return 0, domain.ErrInvalidCredentials
		}
		return 0, err
	}

	err = bcrypt.CompareHashAndPassword(hash, []byte(user.Password))
	if err != nil {
		if errors.Is(err, bcrypt.ErrMismatchedHashAndPassword) {
			return 0, domain.ErrInvalidCredentials
		}
		slog.Error("failed to compare passwords for user", "username", user.Username)
		return 0, err
	}
	return id, nil
}

func (s *AuthService) CreateKey(ctx context.Context, name string, scopes []string) (int64, string, error) {
	if strings.TrimSpace(name) == "" {
		return 0, "", fmt.Errorf("name cannot be empty: %w", domain.ErrBadRequest)
	}

	keyScopes, err := domain.NewKeyScopes(scopes)
	if err != nil {
		return 0, "", err
	}

	key, err := generateKey()
	if err != nil {
		return 0, "", err
	}

	hash, err := hashKey(key)
	if err != nil {
		return 0, "", err
	}

	id, err := s.apiKeys.Create(ctx, domain.APIKey{
		Name:   name,
		Hash:   hash,
		Prefix: string(key[0:10]),
		Scopes: keyScopes,
	})

	return id, string(key), err
}

func (s *AuthService) CreateUserscriptKey(ctx context.Context, slug, device string) (int64, string, error) {
	if slug == "" {
		return 0, "", fmt.Errorf("slug cannot be empty: %w", domain.ErrBadRequest)
	}
	key, err := generateKey()
	if err != nil {
		return 0, "", err
	}

	hash, err := hashKey(key)
	if err != nil {
		return 0, "", err
	}

	id, err := s.apiKeys.Create(ctx, domain.APIKey{
		Name:        slug + "_userscript",
		Hash:        hash,
		Prefix:      string(key[0:10]),
		Scopes:      domain.IngestScope.Scopes(),
		TrackerSlug: &slug,
		Device:      &device,
	})

	return id, string(key), err
}

func (s *AuthService) ValidateKey(ctx context.Context, key string) (domain.KeyScopes, *string, error) {
	apiKey, err := s.GetKey(ctx, key)
	if err != nil {
		return nil, nil, err
	}

	err = s.apiKeys.UpdateUsed(ctx, apiKey.Hash)
	if err != nil {
		return nil, nil, err
	}

	return apiKey.Scopes, apiKey.TrackerSlug, nil
}

func (s *AuthService) GetKey(ctx context.Context, key string) (domain.APIKey, error) {
	hash, err := hashKey(key)
	if err != nil {
		return domain.APIKey{}, err
	}

	apiKey, err := s.apiKeys.GetFromHash(ctx, hash)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return domain.APIKey{}, domain.ErrInvalidCredentials
		}
		return domain.APIKey{}, err
	}

	return apiKey, nil
}

func (s *AuthService) DeleteKey(ctx context.Context, id int64) error {
	return s.apiKeys.DeleteKey(ctx, id)
}

func (s *AuthService) GetKeys(ctx context.Context) ([]domain.APIKey, error) {
	return s.apiKeys.List(ctx)
}

func generateKey() (string, error) {
	keyRand := make([]byte, 16)
	_, err := rand.Read(keyRand)
	if err != nil {
		return "", err
	}
	key := "t2_" + hex.EncodeToString(keyRand)
	return key, nil
}

func hashKey(key string) (string, error) {
	keyBytes := []byte(key)
	if len(keyBytes) != 35 {
		return "", fmt.Errorf("api key incorrect length: %w", domain.ErrInvalidCredentials)
	}
	hash := sha256.Sum256(keyBytes)

	return hex.EncodeToString(hash[:]), nil
}

func (s *AuthService) hashPassword(password string) (string, error) {
	passBytes := []byte(password)
	if len(passBytes) < 4 {
		return "", fmt.Errorf("password too short: %w", domain.ErrBadRequest)
	}
	if len(passBytes) > 72 {
		return "", fmt.Errorf("password too long: %w", domain.ErrBadRequest)
	}

	pass, err := bcrypt.GenerateFromPassword(passBytes, s.bcryptCost)
	if err != nil {
		return "", err
	}
	return string(pass), nil
}
