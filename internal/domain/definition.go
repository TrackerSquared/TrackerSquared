package domain

import (
	"fmt"
	"io/fs"
	"slices"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/web"
)

type DefinitionRegistry interface {
	Find(slug string) (*Definition, bool)
	FindURL(url string) (*Definition, bool)
	GetName(name string) (*Definition, bool)
	Get() []*Definition
	Add(definition *Definition) error
}

type CustomField struct {
	Key            string     `json:"key" yaml:"key"`
	Type           MetricType `json:"type" yaml:"type"`
	FieldExtractor `yaml:",inline"`
}

type FieldExtractor struct {
	Path StringList `json:"path" yaml:"path"`
}

type RequestDef struct {
	Path        string            `json:"path" yaml:"path"`
	Method      string            `json:"method" yaml:"method"`
	Headers     map[string]string `json:"headers,omitempty" yaml:"headers,omitempty"`
	QueryParams map[string]string `json:"query_params,omitempty" yaml:"queryParams,omitempty"`
	Body        string            `json:"body,omitempty" yaml:"body,omitempty"`
}

func (d RequestDef) Validate() error {
	if d.Path == "" {
		return fmt.Errorf("request path must not be blank: %w", ErrBadDefinition)
	}
	if d.Path[0] != '/' {
		return fmt.Errorf("request path must start with /: %w", ErrBadDefinition)
	}
	return nil
}

type ResponseDef struct {
	Uploaded      *FieldExtractor                            `json:"uploaded,omitempty" yaml:"uploaded,omitempty"`
	Downloaded    *FieldExtractor                            `json:"downloaded,omitempty" yaml:"downloaded,omitempty"`
	BonusPoints   *FieldExtractor                            `json:"bonus_points,omitempty" yaml:"bonusPoints,omitempty"`
	UserGroup     *FieldExtractor                            `json:"user_group,omitempty" yaml:"userGroup,omitempty"`
	Seeding       *FieldExtractor                            `json:"seeding,omitempty" yaml:"seeding,omitempty"`
	Seedsize      *FieldExtractor                            `json:"seedsize,omitempty" yaml:"seedsize,omitempty"`
	Uploads       *FieldExtractor                            `json:"uploads,omitempty" yaml:"uploads,omitempty"`
	Snatched      *FieldExtractor                            `json:"snatched,omitempty" yaml:"snatched,omitempty"`
	Tokens        *FieldExtractor                            `json:"tokens,omitempty" yaml:"tokens,omitempty"`
	Connectable   *FieldExtractor                            `json:"connectable,omitempty" yaml:"connectable,omitempty"`
	RequiredRatio *FieldExtractor                            `json:"required_ratio,omitempty" yaml:"requiredRatio,omitempty"`
	AvgSeedtime   *FieldExtractor                            `json:"average_seedtime,omitempty" yaml:"averageSeedtime,omitempty"`
	JoinDate      *FieldExtractor                            `json:"join_date,omitempty" yaml:"joinDate,omitempty"`
	CustomMetrics []CustomField                              `json:"custom,omitempty" yaml:"custom,omitempty"`
	TrackerEvents map[TrackerEventKind]TrackerEventExtractor `json:"tracker_events,omitempty" yaml:"trackerEvents,omitempty"`
}

type TimeExtractor struct {
	FieldExtractor `yaml:",inline"`
	Format         string `json:"format,omitempty" yaml:"format,omitempty"`
	Location       string `json:"location,omitempty" yaml:"location,omitempty"`
}

type TrackerEventExtractor struct {
	Active *FieldExtractor `json:"active,omitempty" yaml:"active,omitempty"`
	EndsAt *TimeExtractor  `json:"ends_at,omitempty" yaml:"endsAt,omitempty"`
}

type StepsDef struct {
	Name     string            `json:"name" yaml:"name"`
	Request  RequestDef        `json:"request" yaml:"request"`
	Response ResponseDef       `json:"response" yaml:"response"`
	Exports  map[string]string `json:"exports,omitempty" yaml:"exports,omitempty"`
}

type ActionDef struct {
	ID          string     `json:"id" yaml:"id"`
	Name        string     `json:"name" yaml:"name"`
	Description string     `json:"description" yaml:"description"`
	Request     RequestDef `json:"request" yaml:"request"`
}

type Definition struct {
	Name            string                     `json:"name" yaml:"name"`
	Slug            string                     `json:"slug" yaml:"slug"`
	Abbr            string                     `json:"abbr" yaml:"abbr"`
	DefaultURLs     []string                   `json:"default_urls" yaml:"defaultUrls"`
	Metrics         DataMetrics                `json:"metrics" yaml:"metrics"`
	CustomMetrics   map[string]CustomMetricDef `json:"custom_metrics,omitempty" yaml:"customMetrics,omitempty"`
	BonusConversion *BonusConversion           `json:"bonus_conversion,omitempty" yaml:"bonusConversion,omitempty"`
	BufferRatio     *float64                   `json:"buffer_ratio,omitempty" yaml:"bufferRatio,omitempty"`
	UserGroups      []UserGroup                `json:"user_groups,omitempty" yaml:"userGroups,omitempty"`
	Milestones      []Milestone                `json:"milestones,omitempty" yaml:"milestones,omitempty"`

	Steps []StepsDef `json:"steps,omitempty" yaml:"steps,omitempty"`

	Actions []ActionDef `json:"actions,omitempty" yaml:"actions,omitempty"`
}

func (d *Definition) FindUnlock(unlock UnlockType) ([]UserGroup, []Milestone) {
	userGroups := []UserGroup{}
	for _, g := range d.UserGroups {
		if slices.ContainsFunc(g.Unlocks, func(u Unlock) bool { return u.Type == unlock }) {
			userGroups = append(userGroups, g)
		}
	}
	milestones := []Milestone{}
	for _, m := range d.Milestones {
		if slices.ContainsFunc(m.Unlocks, func(u Unlock) bool { return u.Type == unlock }) {
			milestones = append(milestones, m)
		}
	}
	return userGroups, milestones
}

func (d *Definition) GetSteps() []StepsDef {
	if len(d.Steps) > 0 {
		return d.Steps
	}
	return []StepsDef{}
}

func (d *Definition) GetAction(id string) *ActionDef {
	if len(d.Actions) < 1 {
		return nil
	}
	for i, action := range d.Actions {
		if action.ID == id {
			return &d.Actions[i]
		}
	}
	return nil
}

func (d *Definition) FindGroup(id string) (UserGroup, error) {
	for _, group := range d.UserGroups {
		if group.Name == id {
			return group, nil
		}
		if group.ID != nil && *group.ID == id {
			return group, nil
		}
	}
	return UserGroup{}, ErrNotFound
}

func (d *Definition) FindMilestone(id string) (Milestone, error) {
	for _, milestone := range d.Milestones {
		if milestone.Name == id {
			return milestone, nil
		}
		if milestone.ID != nil && *milestone.ID == id {
			return milestone, nil
		}
	}
	return Milestone{}, ErrNotFound
}

func (d *Definition) Validate() error {
	if !ValidSlugRegex.MatchString(d.Slug) {
		return fmt.Errorf("slug in definition is malformed: %w", ErrBadDefinition)
	}
	for k, m := range d.CustomMetrics {
		if m.Name != "" && strings.TrimSpace(m.Name) == "" {
			return fmt.Errorf("custom metric (%s) name must not be blank: %w", k, ErrBadDefinition)
		}
		if m.Icon != "" {
			if _, err := fs.Stat(web.MetricIcons, "src/assets/metric-icons/"+m.Icon+".svg"); err != nil {
				return fmt.Errorf("custom metric (%s) icon (%s) is not a known icon: %w", k, m.Icon, ErrBadDefinition)
			}
		}
	}
	for _, s := range d.Steps {
		if err := s.Request.Validate(); err != nil {
			return err
		}
		for _, c := range s.Response.CustomMetrics {
			v, ok := d.CustomMetrics[c.Key]
			if !ok {
				return fmt.Errorf("custom metric (%s) listed in steps but not definition: %w", c.Key, ErrBadDefinition)
			}
			if v.Type != c.Type {
				return fmt.Errorf("custom metric (%s) type (%s) different to definition type (%s): %w", c.Key, c.Type, v.Type, ErrBadDefinition)
			}

		}
		for kind, e := range s.Response.TrackerEvents {
			if !kind.Validate() {
				return fmt.Errorf("unknown tracker event kind (%s) in step %s: %w", kind, s.Name, ErrBadDefinition)
			}
			if e.Active != nil && len(e.Active.Path) != 1 {
				return fmt.Errorf("tracker event (%s) active in step %s must have exactly one path: %w", kind, s.Name, ErrBadDefinition)
			}
			if e.EndsAt == nil {
				if e.Active == nil {
					return fmt.Errorf("tracker event (%s) in step %s needs active or endsAt: %w", kind, s.Name, ErrBadDefinition)
				}
				continue
			}
			if len(e.EndsAt.Path) != 1 {
				return fmt.Errorf("tracker event (%s) endsAt in step %s must have exactly one path: %w", kind, s.Name, ErrBadDefinition)
			}
			if _, err := time.LoadLocation(e.EndsAt.Location); err != nil {
				return fmt.Errorf("tracker event (%s) endsAt in step %s has unknown location %q: %w", kind, s.Name, e.EndsAt.Location, ErrBadDefinition)
			}
			if strings.Contains(e.EndsAt.Format, "MST") && e.EndsAt.Location == "" {
				return fmt.Errorf("tracker event (%s) endsAt in step %s reads a zone abbreviation, so it needs a location: %w", kind, s.Name, ErrBadDefinition)
			}
		}
	}
	for _, a := range d.Actions {
		if err := a.Request.Validate(); err != nil {
			return err
		}
	}
	return nil
}

type TemplateData struct {
	Credentials
	Vars map[string]string
}
