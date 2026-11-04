package units

import (
	"bytes"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

var unitMap = map[string]time.Duration{
	"h":      time.Hour,
	"H":      time.Hour,
	"hrs":    time.Hour,
	"hours":  time.Hour,
	"d":      24 * time.Hour,
	"D":      24 * time.Hour,
	"day":    24 * time.Hour,
	"days":   24 * time.Hour,
	"w":      7 * 24 * time.Hour,
	"W":      7 * 24 * time.Hour,
	"week":   7 * 24 * time.Hour,
	"weeks":  7 * 24 * time.Hour,
	"M":      30 * 24 * time.Hour,
	"month":  30 * 24 * time.Hour,
	"months": 30 * 24 * time.Hour,
	"y":      365 * 24 * time.Hour,
	"Y":      365 * 24 * time.Hour,
	"year":   365 * 24 * time.Hour,
	"years":  365 * 24 * time.Hour,
}

// Duration stored in seconds
type Duration int64

func (d *Duration) UnmarshalJSON(data []byte) error {
	if bytes.Equal(data, []byte("null")) {
		return fmt.Errorf("duration is null")
	}
	var duration int64
	if err := json.Unmarshal(data, &duration); err == nil {
		*d = Duration(duration)
		return nil
	}
	var durationString string
	if err := json.Unmarshal(data, &durationString); err == nil {
		duration, err := ParseDuration(durationString)
		if err != nil {
			return err
		}
		*d = Duration(duration / time.Second)
		return nil
	}
	return fmt.Errorf("cannot unmarshal JSON %s into Duration", string(data))
}

func (d *Duration) UnmarshalYAML(value *yaml.Node) error {
	var duration int64
	if err := value.Decode(&duration); err == nil {
		*d = Duration(duration)
		return nil
	}
	var durationString string
	if err := value.Decode(&durationString); err == nil {
		duration, err := ParseDuration(durationString)
		if err != nil {
			return err
		}
		*d = Duration(duration / time.Second)
		return nil
	}
	return fmt.Errorf("cannot unmarshal YAML %v into Duration", value)
}

func (d Duration) ToDuration() time.Duration {
	return time.Duration(d) * time.Second
}

func (d Duration) String() string {
	return fmt.Sprintf("%.0f", d.ToDuration().Seconds())
}

func GetDuration(d time.Duration) Duration {
	return Duration(d / time.Second)
}

func ParseDuration(s string) (time.Duration, error) {
	re := regexp.MustCompile(`(\d*\.?\d+)\s*(\p{L}+)[,]*`)

	leftover := strings.TrimSpace(re.ReplaceAllString(s, ""))
	if leftover != "" {
		return 0, fmt.Errorf("leftover string when parsing time duration %q: %q", s, leftover)
	}

	matches := re.FindAllStringSubmatch(s, -1)
	if len(matches) == 0 {
		return 0, fmt.Errorf("invalid duration format: %q", s)
	}
	var sumDur time.Duration
	for _, match := range matches {
		valStr := match[1]
		unit := match[2]

		if mulitplier, ok := unitMap[unit]; ok {
			val, err := strconv.ParseFloat(valStr, 64)
			if err != nil {
				return 0, err
			}
			sumDur += time.Duration(val * float64(mulitplier))
			continue
		}

		dur, err := time.ParseDuration(valStr + unit)
		if err != nil {
			return 0, err
		}

		sumDur += dur
	}

	return sumDur, nil
}
