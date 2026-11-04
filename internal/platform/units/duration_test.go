package units_test

import (
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"testing"
	"time"
)

func TestParseDuration(t *testing.T) {
	tests := []struct {
		name    string
		s       string
		want    time.Duration
		wantErr bool
	}{
		// --- Standard Hours (h, H) ---
		{name: "1 hour lowercase", s: "1h", want: 1 * time.Hour, wantErr: false},
		{name: "2 hours lowercase", s: "2h", want: 2 * time.Hour, wantErr: false},
		{name: "24 hours lowercase", s: "24h", want: 24 * time.Hour, wantErr: false},
		{name: "1 hour uppercase", s: "1H", want: 1 * time.Hour, wantErr: false},
		{name: "12 hours uppercase", s: "12H", want: 12 * time.Hour, wantErr: false},
		{name: "0 hours", s: "0h", want: 0, wantErr: false},

		// --- Days (d, D) ---
		{name: "1 day lowercase", s: "1d", want: 24 * time.Hour, wantErr: false},
		{name: "2 days lowercase", s: "2d", want: 48 * time.Hour, wantErr: false},
		{name: "7 days lowercase", s: "7d", want: 7 * 24 * time.Hour, wantErr: false},
		{name: "30 days lowercase", s: "30d", want: 30 * 24 * time.Hour, wantErr: false},
		{name: "1 day uppercase", s: "1D", want: 24 * time.Hour, wantErr: false},
		{name: "3 days uppercase", s: "3D", want: 72 * time.Hour, wantErr: false},
		{name: "0 days", s: "0d", want: 0, wantErr: false},

		// --- Weeks (w, W) ---
		{name: "1 week lowercase", s: "1w", want: 7 * 24 * time.Hour, wantErr: false},
		{name: "2 weeks lowercase", s: "2w", want: 14 * 24 * time.Hour, wantErr: false},
		{name: "4 weeks lowercase", s: "4w", want: 28 * 24 * time.Hour, wantErr: false},
		{name: "1 week uppercase", s: "1W", want: 7 * 24 * time.Hour, wantErr: false},
		{name: "0 weeks", s: "0w", want: 0, wantErr: false},

		// --- Months (M - 30 days) ---
		{name: "1 month uppercase", s: "1M", want: 30 * 24 * time.Hour, wantErr: false},
		{name: "2 months uppercase", s: "2M", want: 60 * 24 * time.Hour, wantErr: false},
		{name: "6 months uppercase", s: "6M", want: 180 * 24 * time.Hour, wantErr: false},
		{name: "12 months uppercase", s: "12M", want: 360 * 24 * time.Hour, wantErr: false},
		{name: "0 months", s: "0M", want: 0, wantErr: false},

		// --- Years (y, Y - 365 days) ---
		{name: "1 year lowercase", s: "1y", want: 365 * 24 * time.Hour, wantErr: false},
		{name: "2 years lowercase", s: "2y", want: 2 * 365 * 24 * time.Hour, wantErr: false},
		{name: "1 year uppercase", s: "1Y", want: 365 * 24 * time.Hour, wantErr: false},
		{name: "0 years", s: "0y", want: 0, wantErr: false},

		// --- Decimal / Fractional Units ---
		{name: "Decimal 1.5 hours", s: "1.5h", want: 90 * time.Minute, wantErr: false},
		{name: "Decimal 0.5 hours", s: "0.5h", want: 30 * time.Minute, wantErr: false},
		{name: "Decimal 2.25 hours", s: "2.25h", want: 2*time.Hour + 15*time.Minute, wantErr: false},
		{name: "Decimal without leading zero hours", s: ".5h", want: 30 * time.Minute, wantErr: false},
		{name: "Decimal 0.5 days", s: "0.5d", want: 12 * time.Hour, wantErr: false},
		{name: "Decimal 1.5 days", s: "1.5d", want: 36 * time.Hour, wantErr: false},
		{name: "Decimal 2.25 days", s: "2.25d", want: 54 * time.Hour, wantErr: false},
		{name: "Decimal 0.5 weeks", s: "0.5w", want: 84 * time.Hour, wantErr: false},
		{name: "Decimal 1.5 weeks", s: "1.5w", want: 252 * time.Hour, wantErr: false},
		{name: "Decimal 0.5 months", s: "0.5M", want: 360 * time.Hour, wantErr: false},
		{name: "Decimal 1.5 months", s: "1.5M", want: 1080 * time.Hour, wantErr: false},
		{name: "Decimal 0.5 years", s: "0.5y", want: 4380 * time.Hour, wantErr: false},
		{name: "Decimal 1.5 years", s: "1.5y", want: 13140 * time.Hour, wantErr: false},

		// --- Standard Go Units (m, s, ms, us, ns) ---
		{name: "1 minute lowercase", s: "1m", want: 1 * time.Minute, wantErr: false},
		{name: "30 minutes lowercase", s: "30m", want: 30 * time.Minute, wantErr: false},
		{name: "90 minutes lowercase", s: "90m", want: 90 * time.Minute, wantErr: false},
		{name: "Decimal 1.5 minutes", s: "1.5m", want: 90 * time.Second, wantErr: false},
		{name: "1 second", s: "1s", want: 1 * time.Second, wantErr: false},
		{name: "45 seconds", s: "45s", want: 45 * time.Second, wantErr: false},
		{name: "500 milliseconds", s: "500ms", want: 500 * time.Millisecond, wantErr: false},
		{name: "100 microseconds", s: "100us", want: 100 * time.Microsecond, wantErr: false},
		{name: "250 microseconds unicode", s: "250µs", want: 250 * time.Microsecond, wantErr: false},
		{name: "1000 nanoseconds", s: "1000ns", want: 1000 * time.Nanosecond, wantErr: false},

		// --- Compound / Mixed Units ---
		{name: "1 day 2 hours", s: "1d2h", want: 26 * time.Hour, wantErr: false},
		{name: "1 day 2 hours 30 minutes", s: "1d2h30m", want: 26*time.Hour + 30*time.Minute, wantErr: false},
		{name: "1 week 2 days", s: "1w2d", want: (7*24 + 2*24) * time.Hour, wantErr: false},
		{name: "1 week 3 days 12 hours", s: "1w3d12h", want: (7*24 + 3*24 + 12) * time.Hour, wantErr: false},
		{name: "1 month 2 weeks", s: "1M2w", want: (30*24 + 14*24) * time.Hour, wantErr: false},
		{name: "1 year 1 month", s: "1y1M", want: (365*24 + 30*24) * time.Hour, wantErr: false},
		{name: "1 hour 30 minutes", s: "1h30m", want: 90 * time.Minute, wantErr: false},
		{name: "2 hours 15 minutes 30 seconds", s: "2h15m30s", want: 2*time.Hour + 15*time.Minute + 30*time.Second, wantErr: false},
		{name: "Decimal compound 1.5d2.5h", s: "1.5d2.5h", want: 36*time.Hour + 2*time.Hour + 30*time.Minute, wantErr: false},
		{name: "1 day 12 hours 30 minutes 45 seconds", s: "1d12h30m45s", want: 36*time.Hour + 30*time.Minute + 45*time.Second, wantErr: false},
		{
			name:    "All units compound 1y1M1w1d1h1m1s",
			s:       "1y1M1w1d1h1m1s",
			want:    (365*24+30*24+7*24+24+1)*time.Hour + 1*time.Minute + 1*time.Second,
			wantErr: false,
		},
		{name: "Mixed case 1D2h", s: "1D2h", want: 26 * time.Hour, wantErr: false},
		{name: "Mixed case 1W2d", s: "1W2d", want: 216 * time.Hour, wantErr: false},
		{name: "Reversed order 30m2h", s: "30m2h", want: 2*time.Hour + 30*time.Minute, wantErr: false},
		{name: "Repeated unit 1h2h3h", s: "1h2h3h", want: 6 * time.Hour, wantErr: false},

		// --- Error / Invalid Inputs ---
		{name: "Number without unit", s: "100", wantErr: true},
		{name: "Decimal without unit", s: "1.5", wantErr: true},
		{name: "Invalid unit suffix", s: "10x", wantErr: true},
		{name: "Invalid unit word", s: "10foo", wantErr: true},
		{name: "Full unit name hour", s: "1hour", wantErr: true},
		{name: "Full unit name days", s: "2days", want: 2 * 24 * time.Hour, wantErr: false},
		{name: "Multiple decimal points", s: "1.2.3h", wantErr: true},
		{name: "Trailing invalid text", s: "1h_extra", wantErr: true},

		// Real-world formats (synthetic values)
		{name: "BLU trimmed", s: "1M 2W 3D 4h 5m 6s", want: (30*24+14*24+3*24+4)*time.Hour + 5*time.Minute + 6*time.Second, wantErr: false},
		{name: "BLU minutes and seconds", s: "12m 34s", want: 12*time.Minute + (34 * time.Second), wantErr: false},
		{name: "BLU HTML raw", s: "\n                            1M 1W 2D 3h 4m 5s\n                        ", want: (30*24+7*24+2*24+3)*time.Hour + 4*time.Minute + 5*time.Second, wantErr: false},
		{name: "LST", s: "1M 1W 10h 20m 30s", want: (30*24+7*24+10)*time.Hour + 20*time.Minute + 30*time.Second, wantErr: false},
		{name: "Seedpool", s: "2M 3D 1h 2m 3s", want: (2*30*24+3*24+1)*time.Hour + 2*time.Minute + 3*time.Second, wantErr: false},
		{name: "orpheus", s: "1 month, 1 week", want: (30*24 + 7*24) * time.Hour, wantErr: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, gotErr := units.ParseDuration(tt.s)
			if gotErr != nil {
				if !tt.wantErr {
					t.Errorf("ParseDuration(%q) unexpected error: %v", tt.s, gotErr)
				}
				return
			}
			if tt.wantErr {
				t.Fatalf("ParseDuration(%q) succeeded unexpectedly, got %v", tt.s, got)
			}
			if got != tt.want {
				t.Errorf("ParseDuration(%q) = %v, want %v", tt.s, got, tt.want)
			}
		})
	}
}
