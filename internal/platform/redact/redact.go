// Package redact strips secrets from error text before it is logged or
// returned to a client.
package redact

import (
	"net/url"
	"regexp"
)

var urlPattern = regexp.MustCompile(`[a-zA-Z][a-zA-Z0-9+.-]*://[^\s"']+`)

func URLs(err error) string {
	if err == nil {
		return ""
	}
	return urlPattern.ReplaceAllStringFunc(err.Error(), func(raw string) string {
		u, parseErr := url.Parse(raw)
		if parseErr != nil || u.Host == "" {
			return "[redacted url]"
		}
		return u.Scheme + "://" + u.Host + "/[redacted]"
	})
}
