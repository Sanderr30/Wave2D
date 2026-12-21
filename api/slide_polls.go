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
		if !page.hasQuestion() || page.LocalCheck {
			return nil, apiError{400, "Для голосования нужны только вопросы."}
		}
	}
	return s.openPoll(r, in.pollRequest, "", 0, deck{Title: in.Title, Slides: in.Slides})
}

func (s *slideStore) startPoll(w http.ResponseWriter, r *http.Request, id string, published bool) (any, error) {
	var in struct {
		Revision int `json:"revision"`
		pollRequest
	}
	if err := slideBody(w, r, &in); err != nil {
		return nil, err
	}
	s.mu.RLock()
	var v deckVersion
	var err error
	if published {
		v, err = s.public(id)
	} else {
		v, err = s.read(id, 0)
	}
	s.mu.RUnlock()
	if err != nil {
		return nil, err
	}
	if v.Deck.Kind == "test" {
		return nil, apiError{400, "Добавьте вопрос для аудитории в лекцию."}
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
	if err := s.media.require(r.Context(), d); err != nil {
		return nil, err
	}
	raw, err := json.Marshal(d)
	if err != nil {
		return nil, err
	}
	digest := sha256.Sum256(raw)
	p := &slidePoll{id: id, title: d.Title, revision: revision, digest: hex.EncodeToString(digest[:]), questions: map[string]question{}, unused: map[string]bool{}}
	for _, page := range d.Slides {
		if !page.hasQuestion() || page.LocalCheck {
			continue
		}
		prompt := page.questionPrompt()
		p.order = append(p.order, questionName{page.ID, prompt})
		p.questions[page.ID] = question{ID: page.ID, Prompt: prompt, Text: page.Text, Formula: page.Formula, Extras: page.Extras, Options: page.Options, Correct: *page.Correct, Explanation: page.Explanation, Experiment: page.Experiment, Parameters: page.Parameters}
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
