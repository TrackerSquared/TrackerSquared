package domain

import (
	"bytes"
	"encoding/json"
	"errors"
	"reflect"
	"testing"

	"gopkg.in/yaml.v3"
)

// Each custom metric a step reads must be declared in the definition with the same
// type, so a mismatch is caught when the definition loads, not on every sync.
func TestDefinitionValidateCustomMetrics(t *testing.T) {
	field := func(key string, typ MetricType) CustomField {
		return CustomField{Key: key, Type: typ, FieldExtractor: FieldExtractor{Path: []string{key}}}
	}
	def := func(declared map[string]MetricType, read ...CustomField) *Definition {
		var metrics map[string]CustomMetricDef
		if declared != nil {
			metrics = map[string]CustomMetricDef{}
			for k, v := range declared {
				metrics[k] = CustomMetricDef{Type: v}
			}
		}
		return &Definition{
			Slug:          "t",
			CustomMetrics: metrics,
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

// A step's tracker event mapping is checked when the definition loads, so a mistake
// shows up once at load rather than as a warning on every sync.
func TestDefinitionValidateTrackerEvents(t *testing.T) {
	path := func(p ...string) FieldExtractor { return FieldExtractor{Path: p} }
	def := func(events map[TrackerEventKind]TrackerEventExtractor) *Definition {
		return &Definition{
			Slug: "t",
			Steps: []StepsDef{
				{Name: "user", Request: RequestDef{Path: "/api/user"}},
				{Name: "events", Request: RequestDef{Path: "/api/events"}, Response: ResponseDef{TrackerEvents: events}},
			},
		}
	}
	endsAt := func(p string, format, location string) *TimeExtractor {
		return &TimeExtractor{FieldExtractor: path(p), Format: format, Location: location}
	}

	tests := []struct {
		name    string
		events  map[TrackerEventKind]TrackerEventExtractor
		wantErr bool
	}{
		{"no tracker events", nil, false},
		{"end time only", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {EndsAt: endsAt("until", "", "")}}, false},
		{"both kinds", map[TrackerEventKind]TrackerEventExtractor{
			FreeleechEvent:         {EndsAt: endsAt("site_until", "", "")},
			PersonalFreeleechEvent: {EndsAt: endsAt("personal_until", "", "")},
		}, false},
		{"flag and end time", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {Active: new(path("on")), EndsAt: endsAt("until", "", "")}}, false},
		{"flag only", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {Active: new(path("on"))}}, false},
		{"format with zone name and location", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {EndsAt: endsAt("until", "1/2/2006 3:04 PM MST", "America/New_York")}}, false},
		{"format without zone name or location", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {EndsAt: endsAt("until", "02.01.2006 15:04", "")}}, false},
		{"location without format", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {EndsAt: endsAt("until", "", "Europe/Paris")}}, false},
		{"UTC location", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {EndsAt: endsAt("until", "", "UTC")}}, false},

		{"unknown kind", map[TrackerEventKind]TrackerEventExtractor{"double_upload": {EndsAt: endsAt("until", "", "")}}, true},
		{"blank kind", map[TrackerEventKind]TrackerEventExtractor{"": {EndsAt: endsAt("until", "", "")}}, true},
		{"neither flag nor end time", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {}}, true},
		{"flag only with no path", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {Active: new(path())}}, true},
		{"end time with no path", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {Active: new(path("on")), EndsAt: &TimeExtractor{}}}, true},
		{"two end time paths", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {EndsAt: &TimeExtractor{FieldExtractor: path("a", "b")}}}, true},
		{"flag with no path", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {Active: new(path()), EndsAt: endsAt("until", "", "")}}, true},
		{"flag with two paths", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {Active: new(path("a", "b")), EndsAt: endsAt("until", "", "")}}, true},
		{"unknown location", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {EndsAt: endsAt("until", "", "Mars/Olympus_Mons")}}, true},
		{"zone name in format without location", map[TrackerEventKind]TrackerEventExtractor{FreeleechEvent: {EndsAt: endsAt("until", "1/2/2006 3:04 PM MST", "")}}, true},
		{"one bad kind among good ones", map[TrackerEventKind]TrackerEventExtractor{
			FreeleechEvent:         {EndsAt: endsAt("site_until", "", "")},
			PersonalFreeleechEvent: {},
		}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := def(tt.events).Validate()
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

// The YAML a definition file uses and the JSON the definitions API and editor use
// describe the same mapping, with path at the same level as format and location.
func TestTrackerEventExtractorDecodes(t *testing.T) {
	want := map[TrackerEventKind]TrackerEventExtractor{
		FreeleechEvent: {
			Active: &FieldExtractor{Path: StringList{"is_global_free_leech"}},
			EndsAt: &TimeExtractor{
				FieldExtractor: FieldExtractor{Path: StringList{"global_free_leech_until"}},
				Format:         "1/2/2006 3:04 PM MST",
				Location:       "America/New_York",
			},
		},
		PersonalFreeleechEvent: {
			EndsAt: &TimeExtractor{FieldExtractor: FieldExtractor{Path: StringList{"personal.until"}}},
		},
	}

	t.Run("yaml", func(t *testing.T) {
		src := `
trackerEvents:
  freeleech:
    active:
      path: "is_global_free_leech"
    endsAt:
      path: "global_free_leech_until"
      format: "1/2/2006 3:04 PM MST"
      location: "America/New_York"
  personal_freeleech:
    endsAt:
      path: "personal.until"
`
		var got ResponseDef
		if err := yaml.Unmarshal([]byte(src), &got); err != nil {
			t.Fatalf("unmarshal: %v", err)
		}
		if !reflect.DeepEqual(got.TrackerEvents, want) {
			t.Errorf("tracker events:\nGOT:  %#v\nWANT: %#v", got.TrackerEvents, want)
		}
	})

	t.Run("json", func(t *testing.T) {
		src := `{"tracker_events": {
			"freeleech": {
				"active": {"path": "is_global_free_leech"},
				"ends_at": {"path": "global_free_leech_until", "format": "1/2/2006 3:04 PM MST", "location": "America/New_York"}
			},
			"personal_freeleech": {"ends_at": {"path": "personal.until"}}
		}}`
		var got ResponseDef
		if err := json.Unmarshal([]byte(src), &got); err != nil {
			t.Fatalf("unmarshal: %v", err)
		}
		if !reflect.DeepEqual(got.TrackerEvents, want) {
			t.Errorf("tracker events:\nGOT:  %#v\nWANT: %#v", got.TrackerEvents, want)
		}
	})

	t.Run("json round trip", func(t *testing.T) {
		raw, err := json.Marshal(ResponseDef{TrackerEvents: want})
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		var got ResponseDef
		if err := json.Unmarshal(raw, &got); err != nil {
			t.Fatalf("unmarshal %s: %v", raw, err)
		}
		if !reflect.DeepEqual(got.TrackerEvents, want) {
			t.Errorf("tracker events after round trip of %s:\nGOT:  %#v\nWANT: %#v", raw, got.TrackerEvents, want)
		}
	})

	t.Run("yaml round trip", func(t *testing.T) {
		raw, err := yaml.Marshal(ResponseDef{TrackerEvents: want})
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		var got ResponseDef
		if err := yaml.Unmarshal(raw, &got); err != nil {
			t.Fatalf("unmarshal %s: %v", raw, err)
		}
		if !reflect.DeepEqual(got.TrackerEvents, want) {
			t.Errorf("tracker events after round trip of\n%s\nGOT:  %#v\nWANT: %#v", raw, got.TrackerEvents, want)
		}
	})

	t.Run("no tracker events are left out", func(t *testing.T) {
		raw, err := json.Marshal(ResponseDef{})
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		if bytes.Contains(raw, []byte("tracker_events")) {
			t.Errorf("empty response def marshals tracker_events: %s", raw)
		}
	})
}

// A custom metric's display name and icon are optional, but when given they must be
// usable: a name with some text and an icon from the bundled set.
func TestDefinitionValidateCustomMetricDisplay(t *testing.T) {
	tests := []struct {
		name    string
		metric  CustomMetricDef
		wantErr bool
	}{
		{"type only", CustomMetricDef{Type: IntMT}, false},
		{"name and icon", CustomMetricDef{Type: IntMT, Name: "Adoptions", Icon: "heart"}, false},
		{"name only", CustomMetricDef{Type: IntMT, Name: "Adoptions"}, false},
		{"icon only", CustomMetricDef{Type: IntMT, Icon: "sparkles"}, false},
		{"blank name", CustomMetricDef{Type: IntMT, Name: "   "}, true},
		{"unknown icon", CustomMetricDef{Type: IntMT, Icon: "not-an-icon"}, true},
		{"icon with extension", CustomMetricDef{Type: IntMT, Icon: "heart.svg"}, true},
		{"icon escaping the icon folder", CustomMetricDef{Type: IntMT, Icon: "../metric-icons/heart"}, true},
		{"icon in a sub folder", CustomMetricDef{Type: IntMT, Icon: "x/heart"}, true},
		{"licence file as icon", CustomMetricDef{Type: IntMT, Icon: "LICENSE"}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			def := &Definition{Slug: "t", CustomMetrics: map[string]CustomMetricDef{"m": tt.metric}}
			err := def.Validate()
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

// Custom metrics can be written as just a type or as an object with a name and icon,
// in definition files (strict YAML) and through the definitions API (strict JSON).
// Either way they are saved back as objects.
func TestCustomMetricDefDecodes(t *testing.T) {
	want := map[string]CustomMetricDef{
		"adoptions": {Type: IntMT},
		"karma":     {Type: FloatMT, Name: "Karma Points", Icon: "sparkles"},
	}

	decodeYAML := func(src string) (map[string]CustomMetricDef, error) {
		var def Definition
		dec := yaml.NewDecoder(bytes.NewReader([]byte(src)))
		dec.KnownFields(true)
		err := dec.Decode(&def)
		return def.CustomMetrics, err
	}
	decodeJSON := func(src string) (map[string]CustomMetricDef, error) {
		var def Definition
		dec := json.NewDecoder(bytes.NewReader([]byte(src)))
		dec.DisallowUnknownFields()
		err := dec.Decode(&def)
		return def.CustomMetrics, err
	}

	t.Run("yaml", func(t *testing.T) {
		got, err := decodeYAML(`
customMetrics:
  adoptions: int
  karma:
    type: float
    name: Karma Points
    icon: sparkles
`)
		if err != nil {
			t.Fatalf("decode: %v", err)
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("custom metrics:\nGOT:  %#v\nWANT: %#v", got, want)
		}
	})

	t.Run("json", func(t *testing.T) {
		got, err := decodeJSON(`{"custom_metrics": {
			"adoptions": "int",
			"karma": {"type": "float", "name": "Karma Points", "icon": "sparkles"}
		}}`)
		if err != nil {
			t.Fatalf("decode: %v", err)
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("custom metrics:\nGOT:  %#v\nWANT: %#v", got, want)
		}
	})

	t.Run("yaml unknown field", func(t *testing.T) {
		if _, err := decodeYAML("customMetrics:\n  karma:\n    type: float\n    colour: red\n"); err == nil {
			t.Error("decode succeeded, want an error for the unknown field")
		}
	})

	t.Run("json unknown field", func(t *testing.T) {
		if _, err := decodeJSON(`{"custom_metrics": {"karma": {"type": "float", "colour": "red"}}}`); err == nil {
			t.Error("decode succeeded, want an error for the unknown field")
		}
	})

	t.Run("yaml list is rejected", func(t *testing.T) {
		if _, err := decodeYAML("customMetrics:\n  karma: [float]\n"); err == nil {
			t.Error("decode succeeded, want an error")
		}
	})

	t.Run("yaml round trip writes objects", func(t *testing.T) {
		raw, err := yaml.Marshal(Definition{Slug: "t", CustomMetrics: want})
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		if bytes.Contains(raw, []byte("adoptions: int")) {
			t.Errorf("marshalled the shorthand form:\n%s", raw)
		}
		got, err := decodeYAML(string(raw))
		if err != nil {
			t.Fatalf("decode %s: %v", raw, err)
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("custom metrics after round trip of\n%s\nGOT:  %#v\nWANT: %#v", raw, got, want)
		}
	})

	t.Run("json round trip writes objects", func(t *testing.T) {
		raw, err := json.Marshal(Definition{Slug: "t", CustomMetrics: want})
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		if bytes.Contains(raw, []byte(`"adoptions":"int"`)) {
			t.Errorf("marshalled the shorthand form: %s", raw)
		}
		got, err := decodeJSON(string(raw))
		if err != nil {
			t.Fatalf("decode %s: %v", raw, err)
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("custom metrics after round trip of %s:\nGOT:  %#v\nWANT: %#v", raw, got, want)
		}
	})
}
