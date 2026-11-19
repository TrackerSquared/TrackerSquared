package domain

import (
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

type Limits struct {
	RatioAbove  *float64        `json:"ratio_above,omitempty" yaml:"ratioAbove,omitempty"`
	UploadAbove *units.ByteSize `json:"upload_above,omitempty" yaml:"uploadAbove,omitempty"`
	MaxBuffer   *units.ByteSize `json:"max_buffer,omitempty" yaml:"maxBuffer,omitempty"`
}

type Tier struct {
	Points int64          `json:"points" yaml:"points"`
	Value  units.ByteSize `json:"value" yaml:"value"`
}

type Conversion struct {
	Note   *string `json:"note,omitempty" yaml:"note,omitempty"`
	Limits *Limits `json:"limits,omitempty" yaml:"limits,omitempty"`
	Tiers  []Tier  `json:"tiers,omitempty" yaml:"tiers,omitempty"`
}

func (c *Conversion) GetBestTier() *Tier {
	if c == nil {
		return nil
	}
	if len(c.Tiers) == 0 {
		return nil
	}
	var best *Tier
	for _, t := range c.Tiers {
		if best == nil {
			best = &t
			continue
		}
		if float64(best.Points)/float64(best.Value) > float64(t.Points)/float64(t.Value) {
			best = &t
		}
	}
	return best
}

type BonusConversion struct {
	Upload *Conversion `json:"upload,omitempty" yaml:"upload,omitempty"`
	Tokens *Conversion `json:"tokens,omitempty" yaml:"tokens,omitempty"`
}
