package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
)

type questionName struct {
	ID     string `json:"id"`
	Prompt string `json:"prompt"`
}

// Each room owns its questions, independent of edits to the source slides.
type slidePoll struct {
	id, title, digest string
	revision          int
	order             []questionName
	questions         map[string]question
	codes             []string
	unused            map[string]bool
}

type pollRequest struct {
	SlideID   string `json:"slideId"`
	RequestID string `json:"requestId"`
	Tickets   int    `json:"tickets"`
}

// Local projectors supply only their own question slides. This path never
// reads a deck, changes its publication or blocks practice for a public ID.
func (s *slideStore) startLocalPoll(w http.ResponseWriter, r *http.Request) (any, error) {
	var in struct {
		pollRequest
		Title  string  `json:"title"`
		Slides []slide `json:"slides"`
	}
	if err := slideBody(w, r, &in); err != nil {
		return nil, err
	}
	for _, page := range in.Slides {
		if page.Kind != "question" {
			return nil, apiError{400, "Для голосования нужны только вопросы."}
		}
	}
	return s.openPoll(r, in.pollRequest, "", 0, deck{Title: in.Title, Slides: in.Slides})
}

func (s *slideStore) startPoll(w http.ResponseWriter, r *http.Request, id string) (any, error) {
	var in struct {
		Revision int `json:"revision"`
		pollRequest
	}
	if err := slideBody(w, r, &in); err != nil {
		return nil, err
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
	return s.openPoll(r, in.pollRequest, id, v.Revision, v.Deck)
}

func (s *slideStore) openPoll(r *http.Request, in pollRequest, id string, revision int, d deck) (any, error) {
	if in.Tickets < 0 || in.Tickets > s.classroom.maxMembers {
		return nil, apiError{400, "Выберите от 1 до 250 кодов."}
	}
	if err := s.validate(d, true); err != nil {
		return nil, err
	}
	raw, err := json.Marshal(d)
	if err != nil {
		return nil, err
	}
	digest := sha256.Sum256(raw)
	p := &slidePoll{id: id, title: d.Title, revision: revision, digest: hex.EncodeToString(digest[:]), questions: map[string]question{}, unused: map[string]bool{}}
	for _, page := range d.Slides {
		if page.Kind != "question" {
			continue
		}
		p.order = append(p.order, questionName{page.ID, page.Title})
		p.questions[page.ID] = question{ID: page.ID, Prompt: page.Title, Text: page.Text, Formula: page.Formula, Extras: page.Extras, Options: page.Options, Correct: *page.Correct, Explanation: page.Explanation, Experiment: page.Experiment, Parameters: page.Parameters}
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
	return c.create(command{identity: c.identityFor(r), ModelID: "lecture", QuestionID: in.SlideID, Parameters: map[string]json.RawMessage{}, RequestID: &in.RequestID}, c.peer(r), now, p)
}

// Public practice and classroom tallies are intentionally separate.
type studentAnswer struct {
	SlideID string `json:"slideId"`
	Choice  *int   `json:"choice"`
}
type practiceResult struct {
	SlideID     string `json:"slideId"`
	IsCorrect   bool   `json:"isCorrect"`
	Answer      int    `json:"answer"`
	Explanation string `json:"explanation"`
}

func (s *slideStore) check(w http.ResponseWriter, r *http.Request, id string) (any, error) {
	var in struct {
		Revision int `json:"revision"`
		studentAnswer
	}
	if err := slideBody(w, r, &in); err != nil {
		return nil, err
	}
	out, err := s.grade(id, in.Revision, []studentAnswer{in.studentAnswer}, false)
	if err != nil {
		return nil, err
	}
	return out[0], nil
}
func (s *slideStore) attempt(w http.ResponseWriter, r *http.Request, id string) (any, error) {
	var in struct {
		Revision int             `json:"revision"`
		Answers  []studentAnswer `json:"answers"`
	}
	if err := slideBody(w, r, &in); err != nil {
		return nil, err
	}
	return s.grade(id, in.Revision, in.Answers, true)
}
func (s *slideStore) grade(id string, rev int, answers []studentAnswer, all bool) ([]practiceResult, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	v, err := s.public(id)
	if err != nil {
		return nil, err
	}
	if rev != v.Revision {
		return nil, apiError{409, "Лекция обновлена. Перезагрузите страницу."}
	}
	if !all && v.Deck.Feedback == "end" {
		return nil, apiError{409, "Разбор откроется после завершения теста."}
	}
	items := map[string]slide{}
	for _, p := range v.Deck.Slides {
		if p.Kind == "question" {
			items[p.ID] = p
		}
	}
	if len(answers) == 0 || all && len(answers) != len(items) {
		return nil, apiError{400, "Ответьте на все вопросы."}
	}
	c := s.classroom
	c.mu.Lock()
	defer c.mu.Unlock()
	c.expire(c.now())
	out := make([]practiceResult, 0, len(answers))
	for _, a := range answers {
		p, ok := items[a.SlideID]
		if !ok {
			if !all {
				return nil, apiError{404, "Вопрос не найден."}
			}
			return nil, apiError{400, "Проверьте список вопросов."}
		}
		delete(items, a.SlideID)
		if a.Choice == nil || *a.Choice < 0 || *a.Choice >= len(p.Options) || p.Correct == nil {
			return nil, apiError{400, "Выберите один вариант."}
		}
		for _, room := range c.rooms {
			if room.poll != nil && !room.revealed && room.poll.id == id && room.questionID == p.ID {
				return nil, apiError{409, "Идёт голосование. Дождитесь разбора."}
			}
		}
		out = append(out, practiceResult{SlideID: p.ID, IsCorrect: *a.Choice == *p.Correct, Answer: *p.Correct, Explanation: p.Explanation})
	}
	return out, nil
}
