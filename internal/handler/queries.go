package handler

func defaultValue(value, fallback string) string {
	if value == "" {
		return fallback
	}
	return value
}
