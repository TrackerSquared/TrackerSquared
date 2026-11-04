package units

import "testing"

func TestConvertFormattedString(t *testing.T) {
	tests := []struct {
		name      string
		input     string
		expected  int64
		expectErr bool
	}{
		// --- IEC Binary Units (base 1024) ---
		{name: "Exact 1 B", input: "1 B", expected: 1, expectErr: false},
		{name: "Exact 512 B", input: "512 B", expected: 512, expectErr: false},
		{name: "Exact 1 KiB", input: "1 KiB", expected: 1024, expectErr: false},
		{name: "Whole 10 KiB", input: "10 KiB", expected: 10240, expectErr: false},
		{name: "Decimal 1.5 KiB", input: "1.5 KiB", expected: 1536, expectErr: false},
		{name: "Exact 1 MiB", input: "1 MiB", expected: 1048576, expectErr: false},
		{name: "Decimal 1.5 MiB", input: "1.5 MiB", expected: 1572864, expectErr: false},
		{name: "Whole 64 MiB", input: "64 MiB", expected: 67108864, expectErr: false},
		{name: "Exact 1 GiB", input: "1 GiB", expected: 1073741824, expectErr: false},
		{name: "Whole 50 GiB", input: "50 GiB", expected: 53687091200, expectErr: false},
		{name: "Decimal 0.5 GiB", input: "0.5 GiB", expected: 536870912, expectErr: false},
		{name: "Decimal 2.25 GiB", input: "2.25 GiB", expected: 2415919104, expectErr: false},
		{name: "Exact 1 TiB", input: "1 TiB", expected: 1099511627776, expectErr: false},
		{name: "Decimal 2.5 TiB", input: "2.5 TiB", expected: 2748779069440, expectErr: false},
		{name: "Exact 1 PiB", input: "1 PiB", expected: 1125899906842624, expectErr: false},
		{name: "Whole 10 PiB", input: "10 PiB", expected: 11258999068426240, expectErr: false},

		// --- SI Decimal Units (base 1000) ---
		{name: "Exact 1 KB", input: "1 KB", expected: 1000, expectErr: false},
		{name: "Whole 50 KB", input: "50 KB", expected: 50000, expectErr: false},
		{name: "Decimal 1.5 KB", input: "1.5 KB", expected: 1500, expectErr: false},
		{name: "Exact 1 MB", input: "1 MB", expected: 1000000, expectErr: false},
		{name: "Whole 200 MB", input: "200 MB", expected: 200000000, expectErr: false},
		{name: "Decimal 1.25 MB", input: "1.25 MB", expected: 1250000, expectErr: false},
		{name: "Exact 1 GB", input: "1 GB", expected: 1000000000, expectErr: false},
		{name: "Whole 50 GB", input: "50 GB", expected: 50000000000, expectErr: false},
		{name: "Decimal 2.5 GB", input: "2.5 GB", expected: 2500000000, expectErr: false},
		{name: "Exact 1 TB", input: "1 TB", expected: 1000000000000, expectErr: false},
		{name: "Decimal 1.5 TB", input: "1.5 TB", expected: 1500000000000, expectErr: false},
		{name: "Exact 1 PB", input: "1 PB", expected: 1000000000000000, expectErr: false},
		{name: "Whole 5 PB", input: "5 PB", expected: 5000000000000000, expectErr: false},

		// --- Zero Values ---
		{name: "Zero Bytes", input: "0 B", expected: 0, expectErr: false},
		{name: "Zero KB", input: "0 KB", expected: 0, expectErr: false},
		{name: "Zero KiB", input: "0 KiB", expected: 0, expectErr: false},
		{name: "Zero Decimal MB", input: "0.0 MB", expected: 0, expectErr: false},
		{name: "Zero GiB", input: "0 GiB", expected: 0, expectErr: false},

		// --- Spacing Variations ---
		{name: "No space GiB", input: "50GiB", expected: 53687091200, expectErr: false},
		{name: "No space GB", input: "10GB", expected: 10000000000, expectErr: false},
		{name: "No space MiB decimal", input: "1.5MiB", expected: 1572864, expectErr: false},
		{name: "No space Bytes", input: "256B", expected: 256, expectErr: false},
		{name: "Multiple spaces", input: "50   GiB", expected: 53687091200, expectErr: false},
		{name: "Tab space", input: "1.5\tMiB", expected: 1572864, expectErr: false},
		{name: "Leading space", input: "  50 GiB", expected: 53687091200, expectErr: false},
		{name: "Trailing space", input: "50 GiB  ", expected: 53687091200, expectErr: false},
		{name: "Leading and trailing whitespace", input: " \t 50 GiB \n ", expected: 53687091200, expectErr: false},

		// --- Malformed & Invalid Inputs ---
		{name: "Empty string", input: "", expected: 0, expectErr: true},
		{name: "Spaces only", input: "   ", expected: 0, expectErr: true},
		{name: "Tabs and newlines only", input: "\t\n", expected: 0, expectErr: true},
		{name: "Number without unit", input: "100", expected: 0, expectErr: true},
		{name: "Zero without unit", input: "0", expected: 0, expectErr: true},
		{name: "Unit without number (GiB)", input: "GiB", expected: 0, expectErr: true},
		{name: "Unit without number (MB)", input: "MB", expected: 0, expectErr: true},
		{name: "Unit without number (B)", input: "B", expected: 0, expectErr: true},
		{name: "Invalid unit (Foo)", input: "100 Foo", expected: 0, expectErr: true},
		{name: "Invalid unit (XYZ)", input: "50 XYZ", expected: 0, expectErr: true},
		{name: "Truncated unit (Ki)", input: "10 Ki", expected: 0, expectErr: true},
		{name: "Unsupported prefix (ZiB)", input: "10 ZiB", expected: 0, expectErr: true},
		{name: "Non-numeric prefix", input: "abc GiB", expected: 0, expectErr: true},
		{name: "Multiple decimal points", input: "1.2.3 GiB", expected: 0, expectErr: true},
		{name: "Bare dot as number", input: ". GiB", expected: 0, expectErr: true},
		{name: "Negative value", input: "-10 GiB", expected: 0, expectErr: true},
		{name: "Reversed order (unit first)", input: "GiB 50", expected: 0, expectErr: true},
		{name: "Extra text at end", input: "50 GiB extra", expected: 0, expectErr: true},
		{name: "Rate instead of size", input: "50 GiB/s", expected: 0, expectErr: true},
		{name: "Leading text", input: "about 50 GiB", expected: 0, expectErr: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result, err := ConvertFormattedString(tt.input)
			if (err != nil) != tt.expectErr {
				t.Fatalf("ConvertFormattedString(%q) unexpected error status: got err=%v, want expectErr=%v", tt.input, err, tt.expectErr)
			}
			if !tt.expectErr && result != tt.expected {
				t.Errorf("ConvertFormattedString(%q) = %d; want %d", tt.input, result, tt.expected)
			}
		})
	}
}
