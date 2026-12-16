package domain

import "testing"

func joinOf(method string, from, note *string) Join {
	j := Join{From: from, Note: note}
	if method != "" {
		m := JoinMethod(method)
		j.Method = &m
	}
	return j
}

// Only the five fixed methods are known; anything else, including different casing, is rejected.
func TestJoinMethodValidate(t *testing.T) {
	cases := []struct {
		method JoinMethod
		want   bool
	}{
		{InviteJoin, true},
		{RecruitmentJoin, true},
		{InterviewJoin, true},
		{OpenSignupJoin, true},
		{OtherJoin, true},
		{"", false},
		{"Invite", false},
		{"open-signup", false},
		{"seedbox", false},
	}
	for _, c := range cases {
		if got := c.method.Validate(); got != c.want {
			t.Errorf("JoinMethod(%q).Validate() = %v, want %v", c.method, got, c.want)
		}
	}
}

// A join is optional. A source tracker is only meaningful for an invite or recruitment, must be a
// well-formed slug that isn't the tracker itself, but needn't be one of the user's trackers.
func TestTrackerValidateJoin(t *testing.T) {
	cases := []struct {
		name    string
		join    Join
		wantErr bool
	}{
		{"unknown join", Join{}, false},
		{"invite without a source", joinOf("invite", nil, nil), false},
		{"recruitment without a source", joinOf("recruitment", nil, nil), false},
		{"interview", joinOf("interview", nil, nil), false},
		{"open signup", joinOf("open_signup", nil, nil), false},
		{"other with a note", joinOf("other", nil, new("seedbox promotion")), false},
		{"invite from another tracker", joinOf("invite", new("red"), nil), false},
		{"recruitment from another tracker", joinOf("recruitment", new("red"), new("official thread")), false},
		{"invite from a tracker that isn't tracked", joinOf("invite", new("long-dead_1"), nil), false},
		{"note with an unknown method", joinOf("", nil, new("can't remember")), false},

		{"unknown method", joinOf("seedbox", nil, nil), true},
		{"method in the wrong case", joinOf("Invite", nil, nil), true},
		{"empty method", Join{Method: new(JoinMethod)}, true},
		{"source without a method", joinOf("", new("red"), nil), true},
		{"source with interview", joinOf("interview", new("red"), nil), true},
		{"source with open signup", joinOf("open_signup", new("red"), nil), true},
		{"source with other", joinOf("other", new("red"), nil), true},
		{"empty source", joinOf("invite", new(""), nil), true},
		{"source in upper case", joinOf("invite", new("RED"), nil), true},
		{"source with a space", joinOf("invite", new("re d"), nil), true},
		{"source is the tracker itself", joinOf("invite", new("abc"), nil), true},
		{"empty note", joinOf("other", nil, new("")), true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			tr := Tracker{Slug: "abc", Name: "ABC", URL: "https://abc.example", Join: c.join}
			err := tr.Validate()
			if gotErr := err != nil; gotErr != c.wantErr {
				t.Errorf("Validate() = %v, wantErr %v", err, c.wantErr)
			}
		})
	}
}
