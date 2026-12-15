package main

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

func (s *slideStore) validate(d deck, complete bool) error {
	if d.Kind != "" && d.Kind != "lecture" && d.Kind != "test" {
		return apiError{400, "Выберите лекцию или тест."}
	}
	hasQuestion := false
	if d.Feedback != "" && d.Feedback != "each" && d.Feedback != "end" {
		return apiError{400, "Выберите время проверки ответов."}
	}
	if len(d.Slides) < 1 || len(d.Slides) > 60 || utf8.RuneCountInString(d.Title) > 160 {
		return apiError{400, "Допустимы 1–60 слайдов и название до 160 символов."}
	}
	if complete && strings.TrimSpace(d.Title) == "" {
		return apiError{400, "Укажите название лекции."}
	}
	seen := map[string]bool{}
	for i, p := range d.Slides {
		bad := func(reason string) error { return apiError{400, fmt.Sprintf("Слайд %d. %s", i+1, reason)} }
		if !slideID.MatchString(p.ID) || seen[p.ID] {
			return bad("Проверьте идентификатор слайда.")
		}
		seen[p.ID] = true
		if err := s.checkBlocks(p, complete); err != "" {
			return bad(err)
		}
		maxTitle := 300
		if p.Kind == "question" {
			maxTitle = 1000
		}
		if utf8.RuneCountInString(p.Title) > maxTitle || utf8.RuneCountInString(p.Text) > 8000 || utf8.RuneCountInString(p.Formula) > 1000 || utf8.RuneCountInString(p.Explanation) > 2000 {
			return bad("Слишком длинный текст.")
		}
		if p.Kind != "question" && (len(p.Options) > 0 || p.Correct != nil || p.Explanation != "") {
			return bad("Варианты ответа допустимы только в вопросе.")
		}
		if p.Experiment != "" || p.Kind == "experiment" || len(p.Parameters) > 0 {
			graph, ok := s.graphs[p.Experiment]
			if !ok {
				return bad("Выберите опыт из библиотеки.")
			}
			if len(p.Parameters) > 0 {
				if len(p.Parameters) != len(graph.controls) {
					return bad("Укажите все параметры опыта.")
				}
				if _, err := graph.parameters(p.Parameters); err != nil {
					return bad("Проверьте параметры опыта.")
				}
			}
		}
		switch p.Kind {
		case "text", "cover", "experiment":
			if complete && strings.TrimSpace(p.Title+p.Text+p.Formula) == "" && p.Visual == "" && p.Experiment == "" && !p.hasExtraContent() {
				return bad("Заполните или удалите пустой слайд.")
			}
		case "question":
			hasQuestion = true
			if len(p.Options) < 2 || len(p.Options) > 6 || (p.Correct != nil && (*p.Correct < 0 || *p.Correct >= len(p.Options))) {
				return bad("Нужно от двух до шести вариантов ответа.")
			}
			if complete && (strings.TrimSpace(p.Title) == "" || p.Correct == nil) {
				return bad("Введите вопрос и отметьте правильный ответ.")
			}
			options := map[string]bool{}
			for _, v := range p.Options {
				value := strings.ToLower(strings.Join(strings.Fields(v), " "))
				if utf8.RuneCountInString(v) > 500 || (complete && (value == "" || options[value])) {
					return bad("Проверьте варианты ответа. Они должны отличаться.")
				}
				options[value] = true
			}
		default:
			return bad("Неизвестный тип слайда.")
		}
	}
	if complete && d.Kind == "test" && !hasQuestion {
		return apiError{400, "Добавьте в тест хотя бы один вопрос."}
	}
	return nil
}
