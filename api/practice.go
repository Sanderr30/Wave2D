package main

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"sync"
	"time"
)

// Public self-assessment is a separate resource from live lecture polls.
// The start response is an outline. Only explicitly opened questions are
// returned, and no caller can grade an unseen question or a lecture slide.
type attemptStore struct {
	mu        sync.Mutex
	entries   map[string]*testAttempt
	nextSweep time.Time
}

type testAttempt struct {
	path, owner, client string
	opened              time.Time
	revision            int
	expires             time.Time
	seen                map[string]bool
	checked             map[string]int
}

type studentAnswer struct {
	SlideID string `json:"slideId"`
	Choice  *int   `json:"choice"`
}
type gradedChoice struct {
	practiceResult
	Choice int `json:"choice"`
}

type practiceResult struct {
	SlideID     string `json:"slideId"`
	IsCorrect   bool   `json:"isCorrect"`
	Answer      int    `json:"answer"`
	Explanation string `json:"explanation"`
}

// A classroom can share one NAT. Guest limits must still allow a full
// session (250 participants) and a retry each in the same minute.
func (a *attemptStore) admit(client string, verified bool, now time.Time) bool {
	if len(a.entries) >= 4096 {
		return false
	}
	burst := 600
	if verified {
		burst = 24
	}
	for _, v := range a.entries {
		if v.client == client && now.Sub(v.opened) < time.Minute {
			burst--
			if burst <= 0 {
				return false
			}
		}
	}
	return true
}

func makePractice(seed practiceSeed) deckVersion {
	data, _ := json.Marshal(seed)
	hash := sha256.Sum256(data)
	// Changes to the built-in set invalidate a saved attempt after a deploy.
	rev := int(binary.BigEndian.Uint32(hash[:])&0x3fffffff) + 1
	d := deck{Kind: "test", Title: seed.Title, Feedback: "end"}
	for i, q := range seed.Questions {
		id := q.ID
		if id == "" {
			id = fmt.Sprintf("q-%d", i+1)
		}
		d.Slides = append(d.Slides, slide{Kind: "question", ID: id, Title: q.Prompt, Options: q.Options, Correct: q.Correct, Explanation: q.Explanation})
	}
	return deckVersion{deckMeta: deckMeta{Kind: "test", Title: seed.Title, ID: seed.ID, Revision: rev, Published: rev, Count: len(d.Slides), Questions: len(d.Slides)}, Deck: d}
}

func (s *slideStore) testRequest(w http.ResponseWriter, r *http.Request, parts []string, access identity) (any, error) {
	missing := apiError{404, "Тест не найден."}
	if len(parts) != 3 || !slideID.MatchString(parts[1]) {
		return nil, missing
	}
	kind, id, action := parts[0], parts[1], parts[2]
	if kind == "practice" && action == "template" && r.Method == "GET" {
		if !access.admin {
			return nil, adminOnly
		}
		if v, ok := s.practice[id]; ok {
			return v.Deck, nil
		}
		return nil, missing
	}
	if r.Method != "POST" {
		return nil, missing
	}
	var in struct {
		Token    string `json:"token"`
		Revision int    `json:"revision"`
		studentAnswer
		Answers []studentAnswer `json:"answers"`
	}
	if err := slideBody(w, r, &in); err != nil {
		return nil, err
	}
	if len(in.Token) > 64 || len(in.Answers) > 60 {
		return nil, apiError{400, "Проверьте параметры попытки."}
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	var v deckVersion
	if kind == "practice" {
		blocked, err := s.hiddenMaterials()
		if err != nil {
			return nil, err
		}
		if blocked["practice/"+id] {
			return nil, missing
		}
		v = s.practice[id]
	} else if s.dir != "" {
		var err error
		v, err = s.visibleDeck(id)
		if err != nil {
			return nil, err
		}
	}
	if v.Deck.Kind != "test" {
		return nil, missing
	}
	if in.Revision != 0 && in.Revision != v.Revision {
		return nil, apiError{409, "Тест обновлён. Начните новую попытку."}
	}
	path := kind + "/" + id
	now := s.classroom.now()
	reg := &s.attempts
	reg.mu.Lock()
	defer reg.mu.Unlock()
	if now.After(reg.nextSweep) {
		for key, a := range reg.entries {
			if !a.expires.After(now) {
				delete(reg.entries, key)
			}
		}
		reg.nextSweep = now.Add(time.Minute)
	}
	token := in.Token
	a := reg.entries[token]
	if action == "start" && token == "" {
		client := "peer:" + s.classroom.peer(r)
		if access.isu != "" {
			client = "isu:" + access.isu
		}
		if !reg.admit(client, access.isu != "", now) {
			return nil, apiError{429, "Слишком много попыток. Попробуйте позже."}
		}
		if reg.entries == nil {
			reg.entries = make(map[string]*testAttempt)
		}
		token = randomHex(24)
		a = &testAttempt{path: path, owner: access.isu, client: client, opened: now, revision: v.Revision, expires: now.Add(3 * time.Hour), seen: map[string]bool{}, checked: map[string]int{}}
		reg.entries[token] = a
	}
	if a == nil || !a.expires.After(now) || a.owner != access.isu || a.path != path || a.revision != v.Revision {
		return nil, apiError{410, "Попытка истекла. Начните тест заново."}
	}
	if action == "start" {
		d := v.Deck
		if d.Feedback == "" {
			d.Feedback = "end"
		}
		d.Slides = make([]slide, 0, len(v.Deck.Slides))
		checked := make([]gradedChoice, 0, len(a.checked))
		ordinal := 0
		for _, p := range v.Deck.Slides {
			if p.Kind == "question" {
				ordinal++
				if choice, ok := a.checked[p.ID]; ok && p.Correct != nil {
					checked = append(checked, gradedChoice{practiceResult{p.ID, choice == *p.Correct, *p.Correct, p.Explanation}, choice})
				}
				if !a.seen[p.ID] {
					p = slide{ID: p.ID, Kind: "question", Title: fmt.Sprintf("Вопрос %d", ordinal), Options: make([]string, len(p.Options))}
				}
			}
			p.Correct, p.Explanation = nil, ""
			d.Slides = append(d.Slides, p)
		}
		return map[string]any{"deck": d, "token": token, "revision": v.Revision, "seen": maps.Clone(a.seen), "checked": checked}, nil
	}
	if in.Revision != v.Revision {
		return nil, apiError{409, "Укажите версию теста."}
	}
	items := map[string]slide{}
	for _, p := range v.Deck.Slides {
		if p.Kind == "question" {
			items[p.ID] = p
		}
	}
	switch action {
	case "page":
		p, ok := items[in.SlideID]
		if !ok {
			return nil, missing
		}
		p.Correct, p.Explanation = nil, ""
		a.seen[p.ID] = true
		return p, nil
	case "check":
		if v.Deck.Feedback != "each" {
			return nil, apiError{409, "Разбор откроется после завершения теста."}
		}
		in.Answers = []studentAnswer{in.studentAnswer}
	case "attempt":
		if len(in.Answers) != len(items) || len(items) == 0 {
			return nil, apiError{400, "Ответьте на все вопросы."}
		}
		if v.Deck.Feedback == "each" && len(a.checked) != len(items) {
			return nil, apiError{409, "Сначала проверьте каждый ответ."}
		}
	default:
		return nil, missing
	}
	out := make([]practiceResult, 0, len(in.Answers))
	for _, answer := range in.Answers {
		p, ok := items[answer.SlideID]
		if !ok || !a.seen[p.ID] {
			return nil, apiError{400, "Проверьте список вопросов."}
		}
		delete(items, p.ID)
		if answer.Choice == nil || *answer.Choice < 0 || *answer.Choice >= len(p.Options) || p.Correct == nil {
			return nil, apiError{400, "Выберите один вариант."}
		}
		if choice, ok := a.checked[p.ID]; ok && choice != *answer.Choice {
			return nil, apiError{409, "Ответ уже проверен. Начните новую попытку."}
		}
		out = append(out, practiceResult{p.ID, *answer.Choice == *p.Correct, *p.Correct, p.Explanation})
	}
	// A failed submission cannot leave partially graded answers. Retrying
	// the same choices after a lost response returns the original breakdown.
	for _, answer := range in.Answers {
		a.checked[answer.SlideID] = *answer.Choice
	}
	if action == "check" {
		return out[0], nil
	}
	return out, nil
}
