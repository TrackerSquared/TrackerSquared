package handler

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type automationDTO struct {
	Name            string `json:"name"`
	IsEnabled       bool   `json:"is_enabled"`
	CooldownSeconds int    `json:"cooldown_seconds"`

	Trigger domain.Trigger  `json:"trigger"`
	Actions []domain.Action `json:"actions"`
}

func (a *automationDTO) toAutomation() (domain.Automation, error) {
	node, err := a.Trigger.ToNode()
	if err != nil {
		return domain.Automation{}, err
	}
	auto := domain.Automation{
		Name:            a.Name,
		IsEnabled:       a.IsEnabled,
		CooldownSeconds: a.CooldownSeconds,

		Trigger: node,
		Actions: a.Actions,
	}
	return auto, nil
}

type automationPatch struct {
	Name            *string `json:"name"`
	IsEnabled       *bool   `json:"is_enabled"`
	CooldownSeconds *int    `json:"cooldown_seconds"`

	Trigger *domain.Trigger  `json:"trigger"`
	Actions *[]domain.Action `json:"actions"`
}

func (p *automationPatch) applyTo(a *domain.Automation) error {
	if p.Name != nil {
		a.Name = *p.Name
	}
	if p.IsEnabled != nil {
		a.IsEnabled = *p.IsEnabled
	}
	if p.CooldownSeconds != nil {
		a.CooldownSeconds = *p.CooldownSeconds
	}
	if p.Trigger != nil {
		n, err := p.Trigger.ToNode()
		if err != nil {
			return err
		}
		a.Trigger = n
	}
	if p.Actions != nil {
		a.Actions = *p.Actions
	}
	return nil
}
