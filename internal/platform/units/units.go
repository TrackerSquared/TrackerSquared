// Package units provides byte size and duration types that can be parsed from
// human-readable strings.
package units

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
)

var r = regexp.MustCompile(`(?m)^[\s\p{Z}]*(\d+(?:\.\d+)?)[\s\p{Z}]*([KMGTP]?i?B)[\s\p{Z}]*$`)

func getMultiplier(prefix string) (int64, error) {
	switch prefix {
	case "B":
		return 1, nil
	case "KiB":
		return int64(1) << 10, nil
	case "KB":
		return 1000, nil
	case "MiB":
		return int64(1) << 20, nil
	case "MB":
		return 1000000, nil
	case "GiB":
		return int64(1) << 30, nil
	case "GB":
		return 1000000000, nil
	case "TiB":
		return int64(1) << 40, nil
	case "TB":
		return 1000000000000, nil
	case "PiB":
		return int64(1) << 50, nil
	case "PB":
		return 1000000000000000, nil
	default:
		return 0, fmt.Errorf("unknown prefix: %s", prefix)
	}

}

func ConvertFormattedString(size string) (int64, error) {
	parts := r.FindStringSubmatch(size)
	if len(parts) != 3 {
		return 0, fmt.Errorf("invalid size format: %q", size)
	}

	amount, err := strconv.ParseFloat(parts[1], 64)
	if err != nil {
		return 0, err
	}

	multiplier, err := getMultiplier(parts[2])
	if err != nil {
		return 0, err
	}

	return int64(math.Round(amount * float64(multiplier))), nil
}
