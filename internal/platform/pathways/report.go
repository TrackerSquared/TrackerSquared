package pathways

import (
	"cmp"
	"slices"
)

var report = Report{
	Issues: make([]Issue, 0),
}

type Report struct {
	Counts  counts  `json:"counts"`
	Issues  []Issue `json:"issues"`
	tracker string
	route   string
}

type counts struct {
	Trackers                int            `json:"trackers"`
	Routes                  int            `json:"routes"`
	Issues                  int            `json:"issues"`
	Manual                  int            `json:"manual_reqs"`
	ManualKnown             int            `json:"manual_known_reqs"`
	InviteForumAccess       int            `json:"invite_forum_access"`
	NoReqsForForumSpecified int            `json:"no_reqs_for_forum_specified"`
	InactiveSkipped         int            `json:"inactive_skipped"`
	PreprocessingRewrites   map[string]int `json:"preprocessing_rewrites"`
	SegmentRewrites         map[string]int `json:"segment_rewrites"`
}

type kind string

var (
	dataNotMatchingStructure kind = "data does not match expected input"
	noTrackerInfo            kind = "no tracker info was parsed"
	manualKind               kind = "metric must be manually checked"
)

type Issue struct {
	Kind    kind   `json:"kind"`
	Message string `json:"message,omitempty"`
	Tracker string `json:"tracker,omitempty"`
	Route   string `json:"route,omitempty"`
}

func (r *Report) NewReport() {
	*r = Report{
		Issues: make([]Issue, 0),
	}
	r.Counts.PreprocessingRewrites = map[string]int{}
	for _, v := range loadExceptions().Rewrites.Preprocessing {
		r.Counts.PreprocessingRewrites[v.Match] = 0
	}
	r.Counts.SegmentRewrites = map[string]int{}
	for _, v := range loadExceptions().Rewrites.Segments {
		r.Counts.SegmentRewrites[v.Match] = 0
	}
}

func (r *Report) OpenTracker(name string) {
	r.tracker = name
}

func (r *Report) CloseTracker() {
	r.tracker = ""
}

func (r *Report) OpenRoute(name string) {
	r.route = name
}

func (r *Report) CloseRoute() {
	r.route = ""
}

func (r *Report) AddIssue(kind kind, message string) {
	r.Issues = append(r.Issues, Issue{
		Kind:    kind,
		Message: message,
		Tracker: r.tracker,
		Route:   r.route,
	})
	r.Counts.Issues += 1
}

func (r *Report) Sort() {
	slices.SortFunc(r.Issues, func(a, b Issue) int {
		return cmp.Or(
			cmp.Compare(a.Tracker, b.Tracker),
			cmp.Compare(a.Route, b.Route),
			cmp.Compare(a.Kind, b.Kind),
			cmp.Compare(a.Message, b.Message),
		)
	})
}
