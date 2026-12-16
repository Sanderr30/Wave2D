package main

import (
	"encoding/json"
	"strings"
	"unicode/utf8"
)

// Coordinates and widths are in thousandths of the slide width, never raw CSS.
type blockBox struct {
	X int `json:"x"`
	Y int `json:"y"`
	W int `json:"w"`
	H int `json:"h,omitempty"`
}
type slideExtra struct {
	Alt        string                     `json:"alt,omitempty"`
	ID         string                     `json:"id"`
	Kind       string                     `json:"kind"`
	Value      string                     `json:"value"`
	Parameters map[string]json.RawMessage `json:"parameters,omitempty"`
}

func (p slide) hasExtraContent() bool {
	for _, e := range p.Extras {
		if strings.TrimSpace(e.Value) != "" {
			return true
		}
	}
	return false
}
func (s *slideStore) checkBlocks(p slide, complete bool) string {
	if p.Visual != "" && (p.Kind != "text" || !s.visuals[p.Visual]) {
		return "Неизвестная иллюстрация."
	}
	if p.Reveal && (p.Kind != "text" || p.NoText || p.Visual != "") {
		return "Проверьте блок с разбором."
	}
	if p.NoTitle && (p.Title != "" || p.Kind == "question") || p.NoText && p.Text != "" || p.NoArt && p.Kind != "cover" {
		return "Скрытый блок содержит данные."
	}
	if len(p.Extras) > 10 {
		return "На слайде не более десяти дополнительных блоков."
	}
	keys := map[string]bool{"title": !p.NoTitle, "text": !p.NoText, "formula": true, "visual": p.Visual != "", "model": p.Experiment != "", "answers": p.hasQuestion(), "question": p.Question != nil}
	for _, e := range p.Extras {
		k := "extra-" + e.ID
		if !slideID.MatchString(e.ID) || keys[k] || (e.Kind != "text" && e.Kind != "formula" && e.Kind != "image" && e.Kind != "experiment") {
			return "Проверьте тип и номер блока."
		}
		if e.Kind == "image" && (!imageKey.MatchString(e.Value) || utf8.RuneCountInString(e.Alt) > 300) || e.Kind != "image" && e.Alt != "" {
			return "Проверьте изображение и его описание."
		}
		if e.Kind == "experiment" {
			if err := s.checkExperiment(e.Value, e.Parameters); err != "" {
				return err
			}
		} else if len(e.Parameters) > 0 {
			return "Параметры допустимы только в опыте."
		}
		if n := utf8.RuneCountInString(e.Value); n > 2000 || e.Kind == "formula" && n > 1000 {
			return "Слишком длинный блок."
		}
		if complete && strings.TrimSpace(e.Value) == "" {
			return "Заполните или удалите пустой блок."
		}
		keys[k] = true
	}
	for name, b := range p.Layout {
		if !keys[name] || b.X < 0 || b.X > 880 || b.W < 120 || b.W > 1000-b.X || b.Y < 0 || b.Y > 8000 || b.H < 0 || b.H > 563 {
			return "Блок выходит за границы слайда."
		}
	}
	return ""
}
