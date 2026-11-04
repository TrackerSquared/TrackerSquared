package domain

import (
	"encoding/json"
	"strings"
	"time"
)

const invitesVersion = 0

type PathwaysStatus struct {
	Version      int       `json:"version"`
	GeneratedAt  time.Time `json:"generated_at"`
	TrackerCount int       `json:"tracker_count"`
	InvitesCount int       `json:"invites_count"`
}

type Invites struct {
	Version     int       `json:"version"`
	GeneratedAt time.Time `json:"generated_at"`

	Trackers map[string]*TrackersInvites `json:"trackers"`
}

func NewInvites() Invites {
	return Invites{
		Version:     invitesVersion,
		GeneratedAt: time.Now().UTC(),
	}
}

func (i *Invites) Status() PathwaysStatus {
	status := PathwaysStatus{
		Version:      i.Version,
		GeneratedAt:  i.GeneratedAt,
		TrackerCount: len(i.Trackers),
	}
	for _, v := range i.Trackers {
		status.InvitesCount += len(v.Invites)
	}
	return status
}

type TrackersInvites struct {
	Info         Info              `json:"info"`
	InviteGroups []UserGroup       `json:"invite_groups"`
	Invites      map[string]Invite `json:"invites"`
}

type Info struct {
	Abbr        string `json:"abbr"`
	Description string `json:"description"`
	Type        string `json:"type"`
	Country     string `json:"country"`
	Birthdate   string `json:"birthdate"`
}

type Invite struct {
	Metrics      Requirements `json:"metric_requirements"`
	InviteForums bool         `json:"invite_forums,omitempty"`
	Active       ActiveInvite `json:"active"`
	Updated      string       `json:"updated"`
	Text         string       `json:"text"`
}

type ActiveInvite string

func (i *ActiveInvite) UnmarshalJSON(data []byte) error {
	var active string
	if err := json.Unmarshal(data, &active); err != nil {
		return err
	}
	active = strings.ToLower(active)
	*i = ActiveInvite(active)
	return nil
}

type InviteGroup struct {
	Name     string `json:"name"`
	OrHigher bool   `json:"or_higher,omitempty"`
}
