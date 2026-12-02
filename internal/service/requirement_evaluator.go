package service

import (
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

type RequirementEvaluator struct {
	tracker       *domain.Tracker
	latestDP      *domain.DataPoint
	customMetrics map[string]any
	now           time.Time
}

func NewRequirementEvaluator(
	tracker *domain.Tracker,
	latestDataPoint *domain.DataPoint,
	customMetrics map[string]any,
	now time.Time,
) *RequirementEvaluator {
	if customMetrics == nil {
		customMetrics = map[string]any{}
	}
	if latestDataPoint == nil {
		latestDataPoint = &domain.DataPoint{}
	}
	if tracker == nil {
		tracker = &domain.Tracker{}
	}
	return &RequirementEvaluator{
		tracker:       tracker,
		latestDP:      latestDataPoint,
		customMetrics: customMetrics,
		now:           now,
	}
}

func NewRequirementEvaluatorSnapshot(
	snapshot domain.Snapshot,
) *RequirementEvaluator {
	return NewRequirementEvaluator(snapshot.Tracker, snapshot.DataPoint, snapshot.CustomMetrics, snapshot.Taken)
}

func (e *RequirementEvaluator) EvaluateRequirement(requirement domain.Requirements) (domain.Progression, error) {
	progress := domain.Progression{IsMet: true}
	failedMap := map[string]bool{}

	if requirement.Upload != nil {
		if e.latestDP.Upload == nil {
			failedMap["upload"] = true
			progress.IsMet = false
		} else {
			if met, v := evaluateNumber(int64(*requirement.Upload), *e.latestDP.Upload); !met {
				progress.IsMet = false
				progress.Remaining.Upload = (*units.ByteSize)(&v)
			}
		}
	}

	if requirement.Download != nil {
		if e.latestDP.Download == nil {
			failedMap["download"] = true
			progress.IsMet = false
		} else {
			if met, v := evaluateNumber(int64(*requirement.Download), *e.latestDP.Download); !met {
				progress.IsMet = false
				progress.Remaining.Download = (*units.ByteSize)(&v)
			}
		}
	}

	if requirement.Seedsize != nil {
		if e.latestDP.Seedsize == nil {
			failedMap["seedsize"] = true
			progress.IsMet = false
		} else {
			if met, v := evaluateNumber(int64(*requirement.Seedsize), *e.latestDP.Seedsize); !met {
				progress.IsMet = false
				progress.Remaining.Seedsize = (*units.ByteSize)(&v)
			}
		}
	}

	if requirement.Ratio != nil {
		if e.latestDP.Upload == nil || e.latestDP.Download == nil {
			failedMap["ratio"] = true
			progress.IsMet = false
		} else {
			if *e.latestDP.Download != 0 {
				ratio := e.latestDP.Ratio()
				if ratio == nil {
					failedMap["ratio"] = true
					progress.IsMet = false
				} else {
					if met, v := evaluateNumber(*requirement.Ratio, *ratio); !met {
						progress.IsMet = false
						progress.Remaining.Ratio = &v
					}
				}
			}
		}
	}

	if requirement.MaxRatio != nil {
		if e.latestDP.Upload == nil || e.latestDP.Download == nil {
			failedMap["max_ratio"] = true
			progress.IsMet = false
		} else {
			if *e.latestDP.Download == 0 {
				progress.IsMet = false
			} else {
				ratio := e.latestDP.Ratio()
				if ratio == nil {
					failedMap["max_ratio"] = true
					progress.IsMet = false
				} else if *ratio > *requirement.MaxRatio {
					progress.IsMet = false
					progress.Remaining.MaxRatio = new(*requirement.MaxRatio - *ratio)
				}
			}
		}
	}

	if requirement.AccountAge != nil {
		if e.tracker.JoinDate == nil || e.tracker.JoinDate.IsZero() {
			failedMap["account_age"] = true
			progress.IsMet = false
		} else {
			accountAge := e.now.Sub(*e.tracker.JoinDate)
			if met, v := evaluateNumber(*requirement.AccountAge, units.Duration(accountAge.Seconds())); !met {
				progress.IsMet = false
				progress.Remaining.AccountAge = &v
			}
		}
	}

	if requirement.AvgSeedtime != nil {
		if e.latestDP.AvgSeedtime == nil {
			failedMap["average_seedtime"] = true
			progress.IsMet = false
		} else {
			if met, v := evaluateNumber(*requirement.AvgSeedtime, units.Duration(*e.latestDP.AvgSeedtime)); !met {
				progress.IsMet = false
				progress.Remaining.AvgSeedtime = &v
			}
		}
	}

	if requirement.Uploads != nil {
		if e.latestDP.Uploads == nil {
			failedMap["uploads"] = true
			progress.IsMet = false
		} else {
			if met, v := evaluateNumber(*requirement.Uploads, *e.latestDP.Uploads); !met {
				progress.IsMet = false
				progress.Remaining.Uploads = &v
			}
		}
	}

	if requirement.BonusPoints != nil {
		if e.latestDP.BonusPoints == nil {
			failedMap["bonus_points"] = true
			progress.IsMet = false
		} else {
			if met, v := evaluateNumber(*requirement.BonusPoints, *e.latestDP.BonusPoints); !met {
				progress.IsMet = false
				progress.Remaining.BonusPoints = &v
			}
		}
	}

	if requirement.Seeding != nil {
		if e.latestDP.Seeding == nil {
			failedMap["seeding"] = true
			progress.IsMet = false
		} else {
			if met, v := evaluateNumber(*requirement.Seeding, *e.latestDP.Seeding); !met {
				progress.IsMet = false
				progress.Remaining.Seeding = &v
			}
		}
	}

	if requirement.Snatched != nil {
		if e.latestDP.Snatched == nil {
			failedMap["snatched"] = true
			progress.IsMet = false
		} else {
			if met, v := evaluateNumber(*requirement.Snatched, *e.latestDP.Snatched); !met {
				progress.IsMet = false
				progress.Remaining.Snatched = &v
			}
		}
	}

	groupMet, err := e.evaluateGroup(requirement)
	if err != nil {
		if !errors.Is(err, domain.ErrNotFound) {
			return domain.Progression{}, err
		}
		failedMap["user_group"] = true
	}
	progress.IsMet = groupMet && progress.IsMet

	if len(requirement.Custom) > 0 {
		if e.customMetrics == nil {
			return domain.Progression{}, domain.ErrNotFound
		}
		progress.Remaining.Custom = map[string]any{}
		for k, want := range requirement.Custom {
			got, exists := e.customMetrics[k]
			if !exists {
				failedMap["custom."+k] = true
				progress.IsMet = false
				progress.Remaining.Custom[k] = want
				continue
			}

			met, diff, err := evaluateCustomAny(want, got)
			if err != nil {
				slog.Warn("custom metric failed comparison", "want", want, "got", got, "error", err)
				failedMap["custom."+k] = true
				progress.IsMet = false
				progress.Remaining.Custom[k] = want
				continue
			}

			if !met {
				progress.IsMet = false
				progress.Remaining.Custom[k] = diff
			}
		}
	}

	if len(requirement.AnyOf) > 0 {
		progress.Remaining.AnyOf = []domain.Requirements{}
		doAnyMatch := false
		for _, req := range requirement.AnyOf {
			anyOfProgress, err := e.EvaluateRequirement(req)
			if err != nil {
				return domain.Progression{}, err
			}
			doAnyMatch = doAnyMatch || anyOfProgress.IsMet
			for _, v := range anyOfProgress.FailedToCheck {
				failedMap[v] = true
			}
			progress.Remaining.AnyOf = append(progress.Remaining.AnyOf, anyOfProgress.Remaining)
		}
		if !doAnyMatch {
			progress.IsMet = false
		}
	}

	if len(requirement.AllOf) > 0 {
		progress.Remaining.AllOf = []domain.Requirements{}
		doAllMatch := true
		for _, req := range requirement.AllOf {
			allOfProgress, err := e.EvaluateRequirement(req)
			if err != nil {
				return domain.Progression{}, err
			}
			doAllMatch = doAllMatch && allOfProgress.IsMet
			for _, v := range allOfProgress.FailedToCheck {
				failedMap[v] = true
			}
			progress.Remaining.AllOf = append(progress.Remaining.AllOf, allOfProgress.Remaining)
		}
		if !doAllMatch {
			progress.IsMet = false
		}
	}

	for k := range failedMap {
		progress.FailedToCheck = append(progress.FailedToCheck, k)
	}

	return progress, nil
}

func (e *RequirementEvaluator) evaluateGroup(requirement domain.Requirements) (bool, error) {
	if requirement.UserGroup == nil {
		return true, nil
	}
	if e.tracker.GroupEvent == nil {
		return false, domain.ErrNotFound
	}
	currentGroupName := e.tracker.GroupEvent.ToGroup
	reqGroupName := *requirement.UserGroup
	if currentGroupName == reqGroupName {
		return true, nil
	}

	trackerGroup, err := e.tracker.Definition.FindGroup(e.tracker.GroupEvent.ToGroup)
	if err != nil {
		return false, fmt.Errorf("tracker current group not in definition: %w", err)
	}
	reqGroup, err := e.tracker.Definition.FindGroup(*requirement.UserGroup)
	if err != nil {
		return false, fmt.Errorf("required group not in definition: %w", err)
	}

	doesMeetTier := trackerGroup.Tier >= reqGroup.Tier
	if reqGroup.Track == nil || *reqGroup.Track == "" {
		return doesMeetTier, nil
	}
	if trackerGroup.Track == nil || *trackerGroup.Track == "" {
		return false, nil
	}
	reqTrack := *reqGroup.Track
	actualTrack := *trackerGroup.Track
	if reqTrack != actualTrack {
		return false, nil
	}
	return doesMeetTier, nil
}

func evaluateCustomAny(wantAny, gotAny any) (bool, any, error) {
	v1, err := toFloat64(wantAny)
	if err != nil {
		return false, nil, err
	}
	v2, err := toFloat64(gotAny)
	if err != nil {
		return false, nil, err
	}
	isOk, val := evaluateNumber(v1, v2)
	return isOk, val, nil
}

func evaluateNumber[T domain.Number](want, got T) (bool, T) {
	if want <= got {
		return true, want - got
	}
	return false, want - got
}

func toFloat64(v any) (float64, error) {
	switch n := v.(type) {
	case int:
		return float64(n), nil
	case int64:
		return float64(n), nil
	case units.Duration:
		return float64(n), nil
	case float64:
		return float64(n), nil
	default:
		return 0, fmt.Errorf("unsupported type %T: %w", v, domain.ErrMetricNotSupported)
	}
}
