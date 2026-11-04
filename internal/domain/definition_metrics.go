package domain

import (
	"encoding/json"
	"fmt"

	"gopkg.in/yaml.v3"
)

type StringList []string

func (s *StringList) UnmarshalYAML(value *yaml.Node) error {
	switch value.Kind {
	case yaml.ScalarNode:
		var str string
		if err := value.Decode(&str); err != nil {
			return err
		}
		*s = []string{str}
		return nil
	case yaml.SequenceNode:
		var list []string
		if err := value.Decode(&list); err != nil {
			return err
		}
		*s = list
		return nil
	default:
		return fmt.Errorf("cannot unmarshal YAML node kind %v into []string", value.Kind)
	}
}

func (s *StringList) UnmarshalJSON(data []byte) error {
	var single string
	if err := json.Unmarshal(data, &single); err == nil {
		*s = []string{single}
		return nil
	}
	var list []string
	if err := json.Unmarshal(data, &list); err == nil {
		*s = list
		return nil
	}
	return fmt.Errorf("cannot unmarshal JSON %s into StringList", string(data))
}

type DataMetric string
type DataMetrics []DataMetric

func (m *DataMetrics) UnmarshalYAML(value *yaml.Node) error {
	switch value.Kind {
	case yaml.ScalarNode:
		var metric DataMetric
		if err := value.Decode(&metric); err != nil {
			return err
		}
		if err := metric.Validate(); err != nil {
			return err
		}
		*m = []DataMetric{metric}
		return nil
	case yaml.SequenceNode:
		var list []DataMetric
		if err := value.Decode(&list); err != nil {
			return err
		}
		for _, m := range list {
			if err := m.Validate(); err != nil {
				return err
			}
		}
		*m = list
		return nil
	default:
		return fmt.Errorf("cannot unmarshal YAML node kind %v into DataMetrics", value.Kind)
	}
}

func (m *DataMetrics) UnmarshalJSON(data []byte) error {
	var single DataMetric
	if err := json.Unmarshal(data, &single); err == nil {
		if err := single.Validate(); err == nil {
			*m = []DataMetric{single}
			return nil
		}
	}
	var list []DataMetric
	if err := json.Unmarshal(data, &list); err == nil {
		for _, m := range list {
			if err := m.Validate(); err != nil {
				return err
			}
		}
		*m = list
		return nil
	}
	return fmt.Errorf("cannot unmarshal JSON %s into DataMetrics", string(data))
}

const (
	UploadMetric        DataMetric = "upload"
	DownloadMetric      DataMetric = "download"
	BonusPointsMetric   DataMetric = "bonus_points"
	SeedingMetric       DataMetric = "seeding"
	SeedsizeMetric      DataMetric = "seedsize"
	UploadsMetric       DataMetric = "uploads"
	SnatchedMetric      DataMetric = "snatched"
	TokensMetric        DataMetric = "tokens"
	RequiredRatioMetric DataMetric = "required_ratio"
	AvgSeedtime         DataMetric = "average_seedtime"
	JoinDate            DataMetric = "join_date"
)

func (m DataMetric) Validate() error {
	supportedMetrics := map[DataMetric]bool{
		UploadMetric:        true,
		DownloadMetric:      true,
		BonusPointsMetric:   true,
		SeedingMetric:       true,
		SeedsizeMetric:      true,
		UploadsMetric:       true,
		SnatchedMetric:      true,
		TokensMetric:        true,
		RequiredRatioMetric: true,
		AvgSeedtime:         true,
		JoinDate:            true,
	}
	_, isOk := supportedMetrics[m]
	if !isOk {
		return ErrMetricNotSupported
	}
	return nil
}
