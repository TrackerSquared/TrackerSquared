package domain

import "testing"

// Present reports which credentials are set, without their values.
func TestCredentialsPresent(t *testing.T) {
	cases := []struct {
		name  string
		creds Credentials
		want  CredentialsPresent
	}{
		{"none", Credentials{TrackerSlug: "aither"}, CredentialsPresent{TrackerSlug: "aither"}},
		{"api key only", Credentials{APIKey: "k"}, CredentialsPresent{APIKey: true}},
		{"username and password", Credentials{Username: "u", Password: "p"}, CredentialsPresent{Username: true, Password: true}},
		{"cookies only", Credentials{Cookies: "c=1"}, CredentialsPresent{Cookies: true}},
		{"all", Credentials{Username: "u", Password: "p", APIKey: "k", Cookies: "c=1"}, CredentialsPresent{Username: true, Password: true, APIKey: true, Cookies: true}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := c.creds.Present(); got != c.want {
				t.Errorf("Present() = %+v, want %+v", got, c.want)
			}
		})
	}
}
