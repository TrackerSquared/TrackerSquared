package main

import (
	"math"
	"math/rand"
)

type Amount interface {
	Sample(r *rand.Rand) float64
}

type Normal struct {
	Mean, SD float64
}

func (d Normal) Sample(r *rand.Rand) float64 {
	return d.Mean + d.SD*r.NormFloat64()
}

type LogNormal struct {
	Mean, SD float64
}

func (d LogNormal) Sample(r *rand.Rand) float64 {
	if d.SD == 0 {
		return d.Mean
	}
	s2 := math.Log(1 + (d.SD*d.SD)/(d.Mean*d.Mean))
	mu := math.Log(d.Mean) - s2/2
	return math.Exp(mu + math.Sqrt(s2)*r.NormFloat64())
}

type Count interface {
	Sample(r *rand.Rand) int64
}

type Events struct{ 
	Mean, SD float64 
}

func (e Events) Sample(r *rand.Rand) int64 {
	n := math.Round(e.Mean + e.SD*r.NormFloat64())
	return max(0, int64(n))
}
