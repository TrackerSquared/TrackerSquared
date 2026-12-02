package domain

import (
	"errors"
	"testing"
)

// Each custom metric a step reads must be declared in the definition with the same
// type, so a mismatch is caught when the definition loads, not on every sync.
func TestDefinitionValidateCustomMetrics(t *testing.T) {
	field := func(key string, typ MetricType) CustomField {
		return CustomField{Key: key, Type: typ, FieldExtractor: FieldExtractor{Path: []string{key}}}
	}
	def := func(declared map[string]MetricType, read ...CustomField) *Definition {
		return &Definition{
			Slug:          "t",
			CustomMetrics: declared,
			Steps: []StepsDef{
				{Request: RequestDef{Path: "/api/user"}},
				{Request: RequestDef{Path: "/api/stats"}, Response: ResponseDef{CustomMetrics: read}},
			},
		}
	}

	tests := []struct {
		name    string
		def     *Definition
		wantErr bool
	}{
		{"matching types", def(map[string]MetricType{"a": IntMT, "b": FloatMT, "c": ByteMT}, field("a", IntMT), field("b", FloatMT), field("c", ByteMT)), false},
		{"declared but not read by a step", def(map[string]MetricType{"a": IntMT, "userscriptOnly": FloatMT}, field("a", IntMT)), false},
		{"no custom metrics at all", def(nil), false},
		{"read but not declared", def(map[string]MetricType{"a": IntMT}, field("a", IntMT), field("b", IntMT)), true},
		{"read with no declarations", def(nil, field("a", IntMT)), true},
		{"type differs from declaration", def(map[string]MetricType{"a": IntMT}, field("a", ByteMT)), true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.def.Validate()
			if !tt.wantErr {
				if err != nil {
					t.Errorf("Validate() = %v, want nil", err)
				}
				return
			}
			if !errors.Is(err, ErrBadDefinition) {
				t.Errorf("Validate() = %v, want ErrBadDefinition", err)
			}
		})
	}
}
