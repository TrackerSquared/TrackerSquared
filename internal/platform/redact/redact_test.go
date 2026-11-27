package redact

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

func TestURLsNilIsEmpty(t *testing.T) {
	if got := URLs(nil); got != "" {
		t.Errorf("URLs(nil) = %q, want empty", got)
	}
}

func TestURLsWithoutURLUnchanged(t *testing.T) {
	msg := "dial tcp: lookup example.com: no such host"
	if got := URLs(errors.New(msg)); got != msg {
		t.Errorf("URLs = %q, want %q", got, msg)
	}
}

func TestURLsKeepsSchemeAndHostOnly(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want string
	}{
		{"path", "https://discord.com/api/webhooks/123/SECRET", "https://discord.com/[redacted]"},
		{"query", "https://tracker.example/api?api_key=SECRET", "https://tracker.example/[redacted]"},
		{"userinfo", "http://user:SECRET@tracker.example/x", "http://tracker.example/[redacted]"},
		{"port kept", "http://127.0.0.1:8080/SECRET", "http://127.0.0.1:8080/[redacted]"},
		{"fragment", "https://tracker.example/#SECRET", "https://tracker.example/[redacted]"},
		{"non-http scheme", "discord://SECRET@12345", "discord://12345/[redacted]"},
		{"bare host", "https://tracker.example", "https://tracker.example/[redacted]"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := URLs(errors.New(tt.in)); got != tt.want {
				t.Errorf("URLs(%q) = %q, want %q", tt.in, got, tt.want)
			}
		})
	}
}

// The surrounding text stays intact so the cause is still readable.
func TestURLsKeepsSurroundingText(t *testing.T) {
	in := `error sending payload: Post "https://discord.com/api/webhooks/1/SECRET": context deadline exceeded`
	want := `error sending payload: Post "https://discord.com/[redacted]": context deadline exceeded`
	if got := URLs(errors.New(in)); got != want {
		t.Errorf("URLs = %q, want %q", got, want)
	}
}

func TestURLsRedactsEveryURL(t *testing.T) {
	in := "redirect from https://a.example/SECRET1 to https://b.example/SECRET2 blocked"
	got := URLs(errors.New(in))
	want := "redirect from https://a.example/[redacted] to https://b.example/[redacted] blocked"
	if got != want {
		t.Errorf("URLs = %q, want %q", got, want)
	}
}

// A URL that can't be parsed, or has no host, is removed entirely rather than
// passed through.
func TestURLsUnparseableURLFullyRedacted(t *testing.T) {
	tests := []string{
		"bad url http://[::1/SECRET here",
		"bad url file:///SECRET here",
	}
	for _, in := range tests {
		got := URLs(errors.New(in))
		if strings.Contains(got, "SECRET") {
			t.Errorf("URLs(%q) = %q, secret leaked", in, got)
		}
		if !strings.Contains(got, "[redacted url]") {
			t.Errorf("URLs(%q) = %q, want [redacted url] marker", in, got)
		}
	}
}

// Wrapped errors are redacted through the whole chain's text.
func TestURLsWrappedError(t *testing.T) {
	inner := errors.New(`Get "https://tracker.example/api?token=SECRET": EOF`)
	err := fmt.Errorf("fetch api stats: %w", inner)
	got := URLs(err)
	if strings.Contains(got, "SECRET") {
		t.Errorf("URLs = %q, secret leaked", got)
	}
	if !strings.HasPrefix(got, "fetch api stats: ") {
		t.Errorf("URLs = %q, lost wrapping context", got)
	}
}

// A real *url.Error from net/http, which is what the clients actually pass in.
func TestURLsRealHTTPClientError(t *testing.T) {
	_, err := http.Get("http://user:PASSWORD@127.0.0.1:1/path/TOKEN?api_key=KEY")
	if err == nil {
		t.Fatal("expected a connection error")
	}
	got := URLs(err)
	for _, secret := range []string{"PASSWORD", "TOKEN", "KEY", "user"} {
		if strings.Contains(got, secret) {
			t.Errorf("URLs = %q, leaked %q", got, secret)
		}
	}
	if !strings.Contains(got, "127.0.0.1:1") {
		t.Errorf("URLs = %q, want host kept", got)
	}
}
