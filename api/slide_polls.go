package main

import (
	"encoding/json"
	"net/http"
	"strings"
)

type questionName struct {
	ID     string `json:"id"`
	Prompt string `json:"prompt"`
}

// Snapshot one saved revision so subsequent edits cannot change a vote in flight.
type slidePoll struct {
	id, title string
	revision  int
	order     []questionName
	questions map[string]question
	codes     []string
	unused    map[string]bool
}

func (s *slideStore) startPoll(w http.ResponseWriter, r *http.Request, id string) (any, error) {
	var in struct {
		Revision  int    `json:"revision"`
		SlideID   string `json:"slideId"`
		RequestID string `json:"requestId"`
		Tickets   int    `json:"tickets"`
	}
	if err := slideBody(w, r, &in); err != nil {
		return nil, err
	}
	if in.Tickets < 0 || in.Tickets > s.classroom.maxMembers {
		return nil, apiError{400, "Выберите от 1 до 250 кодов."}
	}
	s.mu.RLock()
	v, err := s.read(id, 0)
	s.mu.RUnlock()
	if err != nil {
		return nil, err
	}
	if v.Revision != in.Revision {
		return nil, apiError{409, "Лекция изменилась. Откройте свежую версию."}
	}
	if err := s.validate(v.Deck, true); err != nil {
		return nil, err
	}
	p := &slidePoll{id: id, title: v.Title, revision: v.Revision, questions: map[string]question{}, unused: map[string]bool{}}
	for _, page := range v.Deck.Slides {
		if page.Kind != "question" {
			continue
		}
		p.order = append(p.order, questionName{page.ID, page.Title})
		p.questions[page.ID] = question{ID: page.ID, Prompt: page.Title, Text: page.Text, Formula: page.Formula, Options: page.Options, Correct: *page.Correct, Explanation: page.Explanation}
	}
	for len(p.codes) < in.Tickets {
		code := strings.ToUpper(randomHex(6))
		if !p.unused[code] {
			p.unused[code] = true
			p.codes = append(p.codes, code)
		}
	}
	c := s.classroom
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	c.expire(now)
	return c.create(command{ModelID: "lecture", QuestionID: in.SlideID, Parameters: map[string]json.RawMessage{}, RequestID: &in.RequestID}, c.peer(r), now, p)
}

// Published practice is independent of classroom results. Never accept a score.
func (s *slideStore) check(w http.ResponseWriter, r *http.Request, id string) (any, error) {
	var in struct {
		Revision int    `json:"revision"`
		SlideID  string `json:"slideId"`
		Choice   *int   `json:"choice"`
	}
	if err := slideBody(w, r, &in); err != nil {
		return nil, err
	}
	s.mu.RLock()
	v, err := s.public(id)
	s.mu.RUnlock()
	if err != nil {
		return nil, err
	}
	if in.Revision != v.Revision {
		return nil, apiError{409, "Лекция обновлена. Перезагрузите страницу."}
	}
	for _, p := range v.Deck.Slides {
		if p.Kind != "question" || p.ID != in.SlideID {
			continue
		}
		if in.Choice == nil || *in.Choice < 0 || *in.Choice >= len(p.Options) || p.Correct == nil {
			return nil, apiError{400, "Выберите один вариант."}
		}
		c := s.classroom
		c.mu.Lock()
		defer c.mu.Unlock()
		c.expire(c.now())
		for _, room := range c.rooms {
			if room.poll != nil && !room.revealed && room.poll.id == id && room.questionID == p.ID {
				return nil, apiError{409, "Идёт голосование. Дождитесь разбора."}
			}
		}
		return map[string]any{"isCorrect": *in.Choice == *p.Correct, "explanation": p.Explanation}, nil
	}
	return nil, apiError{404, "Вопрос не найден."}
}
