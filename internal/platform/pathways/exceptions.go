package pathways

import (
	_ "embed"
	"regexp"
	"slices"
	"strings"
	"sync"

	"github.com/TrackerSquared/TrackerSquared/pathways"
	"gopkg.in/yaml.v3"
)

type Exceptions struct {
	TrackerAliases map[string]string `yaml:"trackerAliases"`
	UserGroupAlias map[string]string `yaml:"userGroupAliases"`
	UserGroups     []string          `yaml:"userGroups"`
	CustomMetrics  []customMetric    `yaml:"customMetrics"`
	Rewrites       struct {
		Preprocessing []rewrite `yaml:"preprocessing"`
		Segments      []rewrite `yaml:"segments"`
	} `yaml:"rewrites"`
}

var loadExceptions = sync.OnceValue(func() Exceptions {
	var e Exceptions
	if err := yaml.Unmarshal(pathways.ExceptionsData, &e); err != nil {
		panic("bad embedded exceptions " + err.Error())
	}
	return e
})

func getTrackerName(name string) string {
	name = strings.TrimSpace(name)
	if mapped, ok := loadExceptions().TrackerAliases[name]; ok {
		return mapped
	}
	return name
}

func getGroupName(name string) string {
	name = strings.TrimSpace(name)
	if mapped, ok := loadExceptions().UserGroupAlias[name]; ok {
		return mapped
	}
	return name
}

func isGroupName(name string) (string, bool) {
	name = strings.TrimSpace(name)
	if slices.Contains(loadExceptions().UserGroups, name) {
		return name, true
	}
	if mapped, ok := loadExceptions().UserGroupAlias[name]; ok {
		return mapped, true
	}
	return name, false
}

func getCustomMetric(requirement string) (string, string) {
	for _, c := range loadExceptions().CustomMetrics {
		match := c.regex.FindStringSubmatch(requirement)
		if len(match) < 3 {
			continue
		}
		metricIdx := c.regex.SubexpIndex("metric")
		if metricIdx == -1 {
			break
		}
		amountIdx := c.regex.SubexpIndex("amount")
		if amountIdx == -1 {
			break
		}
		return match[metricIdx], match[amountIdx]
	}
	return "", ""
}

func getGroupsRegexInner() string {
	strs := append(loadExceptions().UserGroups, `[^:+\s]`)
	return strings.Join(strs, "|")
}

func getPreprocessingRewrite(str string) string {
	for _, r := range loadExceptions().Rewrites.Preprocessing {
		changed := false
		str, changed = r.Rewrite(str)
		if changed {
			report.Counts.PreprocessingRewrites[r.regex.String()] += 1
		}
	}
	return str
}

func getSegmentRewritten(str string) string {
	for _, r := range loadExceptions().Rewrites.Segments {
		changed := false
		str, changed = r.Rewrite(str)
		if changed {
			report.Counts.SegmentRewrites[r.regex.String()] += 1
		}
	}
	return str
}

type rewrite struct {
	Match   string `yaml:"match"`
	Replace string `yaml:"replace"`
	regex   *regexp.Regexp
}

func (r *rewrite) UnmarshalYAML(value *yaml.Node) error {
	var raw struct {
		Match   string `yaml:"match"`
		Replace string `yaml:"replace"`
	}
	if err := value.Decode(&raw); err != nil {
		return err
	}
	reg, err := regexp.Compile(raw.Match)
	if err != nil {
		return err
	}
	*r = rewrite{Match: raw.Match, Replace: raw.Replace, regex: reg}
	return nil
}

func (r rewrite) Rewrite(str string) (string, bool) {
	s := r.regex.ReplaceAllString(str, r.Replace)
	if s != str {
		return s, true
	}
	return s, false
}

type customMetric struct {
	Match string `yaml:"match"`
	regex *regexp.Regexp
}

func (r *customMetric) UnmarshalYAML(value *yaml.Node) error {
	var raw struct {
		Match string `yaml:"match"`
	}
	if err := value.Decode(&raw); err != nil {
		return err
	}
	reg, err := regexp.Compile(raw.Match)
	if err != nil {
		return err
	}
	*r = customMetric{Match: raw.Match, regex: reg}
	return nil
}
