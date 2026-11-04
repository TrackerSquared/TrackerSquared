// Package pathways contains exceptions to rules
package pathways 

import _ "embed"

//go:embed exceptions.yaml
var ExceptionsData []byte
