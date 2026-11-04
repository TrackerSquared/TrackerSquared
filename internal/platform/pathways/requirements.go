package pathways

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

type requirementParser interface {
	Parse(requirements *domain.Requirements, str string) bool
}

var parsers = []requirementParser{
	newOrParse(),
	newAgeParse(),
	newUploadParse(),
	newDownloadParse(),
	newUploadsParse(),
	newSeedingParse(),
	newRatioParse(),
	newBonusParse(),
	newGroupParse(),
	newSeedsizeParse(),
	newSeedtimeParse(),
	newSnatchedParser(),
}
var customParser = newCustomParse()

func splitter(str string) []string {
	vals := []string{}
	depth := 0
	start := 0

	add := func(part string) {
		if part = strings.TrimSpace(part); part != "" {
			vals = append(vals, getSegmentRewritten(part))
		}
	}

	for i, r := range str {
		switch r {
		case '(':
			depth++
		case ')':
			if depth > 0 {
				depth--
			}
		case ',':
			if depth == 0 {
				add(str[start:i])
				start = i + 1
			}
		}
	}
	add(str[start:])
	return vals
}

func parseRequirements(requirementsStr string) *domain.Requirements {
	requirements := &domain.Requirements{}

	reqs := splitter(requirementsStr)

	noMatch := []string{}
	for _, v := range reqs {
		match := false
		for _, p := range parsers {
			match = match || p.Parse(requirements, v)
		}
		if !match {
			noMatch = append(noMatch, v)
		}

	}
	var includesKnownManual bool
	if len(noMatch) != 0 {
		report.Counts.Manual += 1
		for _, v := range noMatch {
			match := customParser.Parse(requirements, v)
			if match {
				includesKnownManual = true
			} else {
				report.AddIssue(manualKind, fmt.Sprintf("%v", v))
			}
		}
	}
	if includesKnownManual {
		report.Counts.ManualKnown += 1
	}

	return requirements
}

type ageParse struct {
}

func newAgeParse() ageParse {
	return ageParse{}
}

func (p ageParse) Parse(requirements *domain.Requirements, str string) bool {
	age, err := units.ParseDuration(str)
	if err != nil {
		return false
	}
	requirements.AccountAge = new(units.GetDuration(age))
	return true
}

type uploadParse struct {
	upload *regexp.Regexp
}

func newUploadParse() uploadParse {
	return uploadParse{
		upload: regexp.MustCompile(`^\s*(\d+(?:\.\d+)?[\s\p{Z}]*[KMGTP]?i?B)\s([uU]pload)\s*$`),
	}
}

func (p uploadParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.upload.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	bytes, err := units.ConvertFormattedString(match[1])
	if err != nil {
		return false
	}
	requirements.Upload = new(units.ByteSize(bytes))
	return true
}

type downloadParse struct {
	download *regexp.Regexp
}

func newDownloadParse() downloadParse {
	return downloadParse{
		download: regexp.MustCompile(`^\s*(\d+(?:\.\d+)?[\s\p{Z}]*[KMGTP]?i?B)\s(download(?:ed)?)\s*$`),
	}
}

func (p downloadParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.download.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	bytes, err := units.ConvertFormattedString(match[1])
	if err != nil {
		return false
	}
	requirements.Download = new(units.ByteSize(bytes))
	return true
}

type seedsizeParse struct {
	seedsize *regexp.Regexp
}

func newSeedsizeParse() seedsizeParse {
	return seedsizeParse{
		seedsize: regexp.MustCompile(`^\s*(\d+(?:\.\d+)?[\s\p{Z}]*[KMGTP]?i?B)\s(seed ?size|seeding)\s*$`),
	}
}

func (p seedsizeParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.seedsize.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	bytes, err := units.ConvertFormattedString(match[1])
	if err != nil {
		return false
	}
	requirements.Seedsize = new(units.ByteSize(bytes))
	return true
}

type seedtimeParse struct {
	seedtime *regexp.Regexp
}

func newSeedtimeParse() seedtimeParse {
	return seedtimeParse{
		seedtime: regexp.MustCompile(`^\s*(avg seedtime)\s*>=\s*(.*)\s*$`),
	}
}

func (p seedtimeParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.seedtime.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	duration, err := units.ParseDuration(match[2])
	if err != nil {
		return false
	}
	requirements.AvgSeedtime = new(units.GetDuration(duration))
	return true
}

type uploadsParse struct {
	uploads *regexp.Regexp
}

func newUploadsParse() uploadsParse {
	return uploadsParse{
		uploads: regexp.MustCompile(`^\s*(\d+)\+?\s(torrents?|uploads?|torrents upload)\s*$`),
	}
}

func (p uploadsParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.uploads.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	count, err := strconv.Atoi(match[1])
	if err != nil {
		return false
	}
	requirements.Uploads = &count
	return true
}

type ratioParse struct {
	ratio *regexp.Regexp
}

func newRatioParse() ratioParse {
	return ratioParse{
		ratio: regexp.MustCompile(`^\s*([rR]atio)\s*(>=?)?\s*(\d*\.?\d*);?\s*$`),
	}
}

func (p ratioParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.ratio.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	val, err := strconv.ParseFloat(match[3], 64)
	if err != nil {
		return false
	}
	requirements.Ratio = &val
	return true
}

type bonusParse struct {
	bonus *regexp.Regexp
}

func newBonusParse() bonusParse {
	return bonusParse{
		bonus: regexp.MustCompile(`^\s*(\d+.?\d+?)([k|m]?)\s(bp|BP|bonus points|points)\s*$`),
	}
}

func (p bonusParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.bonus.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	val, err := strconv.ParseFloat(match[1], 64)
	if err != nil {
		return false
	}
	k := match[2]
	switch k {
	case "k":
		val *= 1000
	case "m":
		val *= 1000000
	}
	requirements.BonusPoints = &val
	return true
}

type orParse struct {
	or *regexp.Regexp
}

func newOrParse() orParse {
	return orParse{
		or: regexp.MustCompile(`^\s*\(?(.*?)\)?\s+or\s+\(?(.*?)\)?\s*$`),
	}
}

func (p orParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.or.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	leftSide := match[1]
	leftReqs := parseRequirements(leftSide)
	rightSide := match[2]
	rightReqs := parseRequirements(rightSide)

	if !leftReqs.IsZero() && !rightReqs.IsZero() {
		if len(requirements.AnyOf) == 0 {
			requirements.AnyOf = append(requirements.AnyOf, *leftReqs)
			requirements.AnyOf = append(requirements.AnyOf, *rightReqs)
		} else {
			anyOf := domain.Requirements{AnyOf: []domain.Requirements{*leftReqs, *rightReqs}}
			requirements.AllOf = append(requirements.AllOf, anyOf)
		}
	} else {
		customParser.Parse(requirements, str)
	}
	return true
}

type customParse struct{}

func newCustomParse() customParse {
	return customParse{}
}

func (p customParse) Parse(requirements *domain.Requirements, str string) bool {
	metric, amount := getCustomMetric(str)
	if requirements.Custom == nil {
		requirements.Custom = map[string]any{}
	}
	if metric == "" {
		requirements.Custom["manual:"+strings.TrimSpace(str)] = true
	} else {
		requirements.Custom[metric] = strings.TrimSpace(amount)
		return true
	}
	return false
}

type groupParse struct {
	group *regexp.Regexp
}

func newGroupParse() groupParse {
	return groupParse{
		group: regexp.MustCompile(`^\s*(.+)\+\s*$`),
	}
}

func (p groupParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.group.FindStringSubmatch(str)
	if match == nil {
		if name, ok := isGroupName(str); ok {
			requirements.UserGroup = &name
			return true
		}
		return false
	}
	if strings.Contains(match[1], " or ") {
		return false
	}
	requirements.UserGroup = new(getGroupName(match[1]))
	return true
}

type seedingParse struct {
	seeding *regexp.Regexp
}

func newSeedingParse() seedingParse {
	return seedingParse{
		seeding: regexp.MustCompile(`^\s*seeding (\d+) torrents\s*$`),
	}
}

func (p seedingParse) Parse(requirements *domain.Requirements, str string) bool {
	match := p.seeding.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	count, err := strconv.Atoi(match[1])
	if err != nil {
		return false
	}
	requirements.Seeding = &count
	return true
}

type snatchedParser struct {
	snatched *regexp.Regexp
}

func newSnatchedParser() snatchedParser {
	return snatchedParser{
		snatched: regexp.MustCompile(`^\s*(\d+)\s*snatches\s*$`),
	}
}

func (p snatchedParser) Parse(requirements *domain.Requirements, str string) bool {
	match := p.snatched.FindStringSubmatch(str)
	if match == nil {
		return false
	}
	count, err := strconv.Atoi(match[1])
	if err != nil {
		return false
	}
	requirements.Snatched = &count
	return true
}
