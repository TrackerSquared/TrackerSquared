package units

import (
	"encoding/json"
	"fmt"
	"strconv"

	"gopkg.in/yaml.v3"
)

type ByteSize int64

func (b *ByteSize) UnmarshalJSON(data []byte) error {
	var bytes int64
	if err := json.Unmarshal(data, &bytes); err == nil {
		*b = ByteSize(bytes)
		return nil
	}
	var formatted string
	if err := json.Unmarshal(data, &formatted); err == nil {
		bytes, err = strconv.ParseInt(formatted, 10, 64)
		if err == nil {
			*b = ByteSize(bytes)
			return nil
		}
		bytes, err = ConvertFormattedString(formatted)
		if err != nil {
			return err
		}
		*b = ByteSize(bytes)
		return nil
	}
	return fmt.Errorf("cannot unmarshal JSON %s into ByteSize", string(data))
}

func (b *ByteSize) UnmarshalYAML(value *yaml.Node) error {
	var bytes int64
	if err := value.Decode(&bytes); err == nil {
		*b = ByteSize(bytes)
		return nil
	}
	var formatted string
	if err := value.Decode(&formatted); err == nil {
		bytes, err = ConvertFormattedString(formatted)
		if err != nil {
			return err
		}
		*b = ByteSize(bytes)
		return nil
	}
	return fmt.Errorf("cannot unmarshal YAML %v into ByteSize", value)
}

type Seedsize ByteSize

func (s *Seedsize) UnmarshalJSON(data []byte) error {
	var seedsize ByteSize
	if err := json.Unmarshal(data, &seedsize); err == nil {
		*s = Seedsize(seedsize)
		return nil
	}
	var list []ByteSize
	if err := json.Unmarshal(data, &list); err == nil {
		for _, size := range list {
			seedsize += size
		}
		*s = Seedsize(seedsize)
		return nil
	}
	return fmt.Errorf("cannot unmarshal JSON %s into Seedsize", string(data))
}
